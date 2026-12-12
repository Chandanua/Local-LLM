// P2.5 checks (real model): the code reviewer is direct and uses fenced code, a changed profile reaches the next
// reply, and an unknown mode is refused. Starts its own test backend. Usage: node backend/eval/p2-5-checks.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { call, check, done, startBackend } from './lib.mjs';

const dataDir = mkdtempSync(path.join(os.tmpdir(), 'llm-test-p25-'));
const backend = await startBackend({ env: { DATA_DIR: dataDir } });
const api = (pathname, options = {}) => call(pathname, { ...options, base: backend.base, timeoutMs: 300000 });
const newChat = async () => (await api('/api/chats', { method: 'POST' })).json.id;
const send = async (chatId, message, mode) => api('/api/chat', { method: 'POST', body: { chatId, message, mode } });
const read = (id) => JSON.parse(readFileSync(path.join(dataDir, 'chats', `${id}.json`), 'utf8'));
const trim = (text) => text.replace(/\s+/g, ' ').slice(0, 420);
const FLIRT = /\b(sweetie|darling|honey|gorgeous|handsome|cutie|babe)\b|😘|😍|😉/i;

try {
  let sample = '';
  const results = [];
  for (let i = 0; i < 3; i += 1) {
    const chat = await newChat();
    const answer = (await send(chat, 'Review this: function add(a, b) { return a - b }', 'code_reviewer')).json;
    const text = answer.reply ?? '';
    sample ||= text;
    results.push({
      fenced: /```[a-z]+\n/i.test(text),
      bug: /subtract|minus|a\s*\+\s*b/i.test(text),
      direct: !/^\s*(hey|hi|hello|sure|great|awesome|alright|absolutely|of course|nice)\b/i.test(text),
      plain: !FLIRT.test(text) && !/chandan/i.test(text),
      version: read(chat).messages[1]?.meta?.prompt_version,
    });
  }
  const all = (key) => results.every((r) => r[key]);
  console.log(`      reviewer sample: ${trim(sample)}`);
  check('code_reviewer names the bug (3 of 3)', all('bug'), JSON.stringify(results));
  check('code_reviewer uses fenced code with a language (3 of 3)', all('fenced'), JSON.stringify(results));
  check('code_reviewer starts without small talk (3 of 3)', all('direct'), JSON.stringify(results));
  check('no flirting and no hard-coded name (3 of 3)', all('plain'), JSON.stringify(results));
  check('every answer records the prompt version', results.every((r) => /^[0-9a-f]{12}$/.test(r.version ?? '')), JSON.stringify(results.map((r) => r.version)));

  const before = (await api('/api/profile')).json;
  check('GET /api/profile has the default name and assistant name', before?.name === 'the user' && before?.assistantName === 'Jarvis', JSON.stringify(before));
  const patched = await api('/api/profile', { method: 'PATCH', body: { name: 'Priya' } });
  check('PATCH /api/profile changes the name', patched.status === 200 && patched.json?.name === 'Priya', patched.text.slice(0, 120));
  const named = (await send(await newChat(), 'Greet me by my name in one short sentence.', 'dev_buddy')).json;
  console.log(`      after PATCH: ${trim(named.reply ?? '')}`);
  check('the next reply uses the new name, without a restart', /priya/i.test(named.reply ?? ''), trim(named.reply ?? ''));
  const who = (await send(await newChat(), 'What is your name?', 'dev_buddy')).json;
  console.log(`      own name: ${trim(who.reply ?? '')}`);
  check('the assistant calls itself Jarvis', /jarvis/i.test(who.reply ?? ''), trim(who.reply ?? ''));

  const bad = await api('/api/profile', { method: 'PATCH', body: { timezone: 'Mars/Olympus' } });
  check('a bad profile value -> 400', bad.status === 400 && bad.json?.error?.code === 'BAD_REQUEST', bad.text.slice(0, 120));
  const odd = await send(await newChat(), 'hi', 'pirate');
  check('unknown mode -> 400', odd.status === 400, `status=${odd.status}`);
} finally {
  await backend.stop();
}
done();
