// A stand-in for the claude program (never the real one, no sign-in, no plan): it speaks the same lines on stdin and stdout and comes to the door of
// Jarvis's tools like the real one, which was watched for this (eval/claude-code/real.mjs).
//   node fakeClaude.mjs <folder> <the program's own arguments ...>
// <folder>/script.json: { init: {…}, turns: [ [step, …], … ] }, a step is { text } | { call: [name, args] } (several calls of one message: { calls: [...] })
// | { say: one line of the stream } | { hang: true } | { exit: code } | { error: { status, category, text } } | { result: {…} }.
// <folder>/seen.jsonl: what it was started with, what it was told and what came back through the door.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const [, , folder, ...args] = process.argv;
const script = JSON.parse(fs.readFileSync(path.join(folder, 'script.json'), 'utf8'));
const see = (what) => fs.appendFileSync(path.join(folder, 'seen.jsonl'), `${JSON.stringify(what)}\n`);
const out = (e) => process.stdout.write(`${JSON.stringify(e)}\n`);
const after = (flag) => args[args.indexOf(flag) + 1];
const doorFile = args.includes('--mcp-config') ? JSON.parse(fs.readFileSync(after('--mcp-config'), 'utf8')).mcpServers.jarvis : null;
see({ start: { args, cwd: process.cwd(), inCwd: fs.readdirSync('.'), env: Object.keys(process.env), pid: process.pid, system: fs.readFileSync(after('--system-prompt-file'), 'utf8'), door: doorFile } });

let client = null; let tools = [];
if (doorFile) {
  client = new Client({ name: 'claude-code', version: '0' });
  const headers = { Authorization: doorFile.headers.Authorization.replace('${JARVIS_DOOR}', process.env.JARVIS_DOOR) };
  await client.connect(new StreamableHTTPClientTransport(new URL(doorFile.url), { requestInit: { headers } }));
  ({ tools } = await client.listTools());
  see({ tools });
}
const event = (e) => out({ type: 'stream_event', event: e, parent_tool_use_id: null });
let n = 0;
async function message(step) {
  n += 1;
  const calls = (step.calls ?? (step.call ? [step.call] : [])).map(([name, input], i) => ({ id: `toolu_${n}_${i}`, name, input }));
  event({ type: 'message_start', message: { id: `msg_${n}`, usage: { input_tokens: 100, cache_read_input_tokens: 20 } } });
  let i = 0;
  if (step.text) { event({ type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } }); for (const w of step.text.match(/\S+\s*/g)) event({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: w } }); event({ type: 'content_block_stop', index: i }); i += 1; }
  for (const c of calls) { event({ type: 'content_block_start', index: i, content_block: { type: 'tool_use', id: c.id, name: c.name, input: {} } }); const j = JSON.stringify(c.input); event({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: j.slice(0, 5) } }); event({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: j.slice(5) } }); event({ type: 'content_block_stop', index: i }); i += 1; }
  event({ type: 'message_delta', delta: { stop_reason: calls.length ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 7 } });
  event({ type: 'message_stop' });
  for (const c of calls) { // one after the other, like the real one with tools that change something
    if (!c.name.startsWith('mcp__jarvis__')) { see({ refused: c.name }); continue; }
    const r = await client.callTool({ name: c.name.slice('mcp__jarvis__'.length), arguments: c.input, _meta: { 'claudecode/toolUseId': c.id } }, undefined, { timeout: 60000 });
    see({ answer: { name: c.name, content: r.content } });
  }
}
let begun = false;
const turns = [...script.turns];
for await (const line of readline.createInterface({ input: process.stdin })) {
  const told = JSON.parse(line);
  see({ told: told.message.content });
  if (!begun) out({ type: 'system', subtype: 'init', tools: tools.map((t) => `mcp__jarvis__${t.name}`), mcp_servers: doorFile ? [{ name: 'jarvis', status: 'connected' }] : [], apiKeySource: 'none', permissionMode: 'dontAsk', ...script.init });
  begun = true;
  let last = '';
  for (const step of turns.shift() ?? []) {
    if (step.hang) await new Promise((r) => { setTimeout(r, 60000); });
    if (step.exit !== undefined) { process.stderr.write('it broke\n'); process.exit(step.exit); }
    if (step.say) { out(step.say); continue; }
    if (step.error) { out({ type: 'assistant', error: step.error.category, message: { content: [{ type: 'text', text: step.error.text }] } }); out({ type: 'result', subtype: 'success', is_error: true, api_error_status: step.error.status ?? null, result: step.error.text }); break; }
    if (step.result) { out({ type: 'result', subtype: 'success', is_error: false, ...step.result }); break; }
    await message(step);
    last = step.text ?? '';
    if (!step.call && !step.calls) out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: last });
  }
}
await client?.close();
