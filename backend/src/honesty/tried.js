// MASTER I 3.2: a failure says what was tried and what would help. Written by code from the steps of the job.
import path from 'node:path';

const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };
const HELP = {
  step_cap: 'a smaller wish, or “ask the big one: …” with the same words', token_cap: 'a smaller wish, or “ask the big one: …” with the same words', time_cap: 'a smaller wish, or “ask the big one: …” with the same words',
  format_failure: 'say it in other words, or “ask the big one: …”', no_tool_call: 'say it in other words, or “ask the big one: …”',
  provider_error: 'look if the model server is running (Docker Desktop), then say it again', sandbox_error: 'restart Jarvis; if it stays like this, the reason is under “Show details”',
  verify_failed: 'say it again, or “ask the big one: …” with the same words',
};
// the line of an error that says what is wrong
const problemIn = (r) => {
  const text = String(r?.stderr || (r?.exitCode ? r?.stdout : '') || (typeof r?.error === 'string' ? r.error : r?.error?.message) || '').trim();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return (lines.findLast((l) => /\b\w*(?:Error|Exception)\b|not found|denied|failed|cannot|refused/i.test(l)) ?? lines.at(-1) ?? '').replace(/[.\s]+$/, '').slice(0, 160);
};

export function triedAndHelp(status, steps = []) {
  if (!HELP[status]) return '';
  const rows = steps.filter((s) => s.kind === 'tool').map((s) => ({ tool: s.tool, args: parse(s.args_json) ?? {}, row: parse(s.result_json) }));
  const wrote = [...new Set(rows.filter((r) => ['write_file', 'apply_patch'].includes(r.tool) && r.row?.ok && r.args.path).map((r) => path.basename(String(r.args.path))))];
  const ran = rows.filter((r) => r.tool === 'run_shell').length;
  const did = [wrote.length && `wrote ${wrote.length > 3 ? `${wrote.length} files` : wrote.join(', ')}`, ran && `ran ${ran} command${ran > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
  const bad = rows.findLast((r) => r.tool !== 'finish' && problemIn(r.row?.result));
  return [did && `I ${did}.`, bad && `The last problem: ${problemIn(bad.row.result)}.`, `What would help: ${HELP[status]}.`].filter(Boolean).join(' ');
}
