// MASTER I 3.2: a failure says what was tried and what would help. Written by code from the steps of the job.
import path from 'node:path';

const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };
const HELP = {
  step_cap: 'a smaller wish, or “ask the big one: …” with the same words', token_cap: 'a smaller wish, or “ask the big one: …” with the same words', time_cap: 'a smaller wish, or “ask the big one: …” with the same words',
  format_failure: 'say it in other words, or “ask the big one: …”', no_tool_call: 'say it in other words, or “ask the big one: …”',
  provider_error: 'look if the model server is running (Docker Desktop), then say it again', sandbox_error: 'restart the PC, start Docker as always, then say it again; the reason is under “Show details”',
  stuck: '“ask the big one: …” with the same words, or tell me another way to do it',
  verify_failed: 'say it again, or “ask the big one: …” with the same words',
};
// the line of an error that says what is wrong
const problemIn = (r) => {
  const text = String(r?.stderr || (r?.exitCode ? r?.stdout : '') || (typeof r?.error === 'string' ? r.error : r?.error?.message) || '').trim();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return (lines.findLast((l) => /\b\w*(?:Error|Exception)\b|not found|denied|failed|cannot|refused/i.test(l)) ?? lines.at(-1) ?? '').replace(/[.\s]+$/, '').slice(0, 160);
};

// A rule or his No stopped something (3.8): what would allow it, in one line.
export function allowLine(steps = []) {
  const rows = steps.filter((s) => s.kind === 'tool' && ['deny', 'rejected', 'timeout'].includes(s.decision)).map((s) => parse(s.result_json)?.result).filter(Boolean);
  const r = rows.at(-1);
  if (!r) return '';
  if (r.rule === 'switched-off') return `${r.reason}. Switch it on there and say it again.`;
  if (r.rule) return 'That is one of my fixed rules, so nobody can switch it off in a chat. If you want it, you have to do it yourself.';
  if (/offline/i.test(String(r.note ?? ''))) return 'I am offline. Say “smart mode” and then say it again, if I may look things up.';
  return r.error === 'approval timed out' ? 'I had no answer from you. Say it again and tap Yes, if I may.' : 'You said no, so I left it. Say it again if you change your mind.';
}

// "I tried: downloading report.pdf and a web search." For an honest end in the brain's own words, when something did not work and it does not say itself what it did.
const last = (u) => { try { const x = new URL(u); return decodeURIComponent(x.pathname.split('/').filter(Boolean).at(-1) ?? '') || x.hostname; } catch { return 'it'; } };
const WAY = {
  download: (a) => `downloading ${last(a.url)}`, web_search: () => 'a web search', browser_open: (a) => `opening ${last(a.url)}`, look_in_folder: (a) => `looking in ${path.win32.basename(String(a.path ?? '')) || 'the folder'}`, work_on: (a) => `a copy of ${path.win32.basename(String(a.path ?? '')) || 'it'}`,
  add_package: (a) => `adding the package ${[a.names ?? a.name ?? []].flat().join(', ')}`, open_app: (a) => `opening ${a.name}`, open_path: (a) => `opening ${path.win32.basename(String(a.target ?? ''))}`, run_in_project: (a) => `running ${a.run}`, install_program: (a) => `installing ${a.name ?? 'it'}`,
};
export function triedWays(own, steps = []) {
  const rows = steps.filter((s) => s.kind === 'tool').map((s) => ({ tool: s.tool, args: parse(s.args_json) ?? {}, row: parse(s.result_json) }));
  if (/\btried\b|\battempt/i.test(own) || !rows.some((r) => r.tool !== 'finish' && r.row && (r.row.ok === false || problemIn(r.row.result)))) return '';
  const ran = rows.filter((r) => r.tool === 'run_shell').length;
  const ways = [...new Set(rows.map((r) => WAY[r.tool]?.(r.args)).filter(Boolean))].slice(0, 4).map((w) => w.replace(/\s+/g, ' ').slice(0, 60)); if (ran) ways.push(ran > 1 ? `${ran} commands` : 'a command');
  return ways.length ? `I tried: ${ways.length > 1 ? `${ways.slice(0, -1).join(', ')} and ${ways.at(-1)}` : ways[0]}.` : '';
}

export function triedAndHelp(status, steps = []) {
  if (!HELP[status]) return '';
  const rows = steps.filter((s) => s.kind === 'tool').map((s) => ({ tool: s.tool, args: parse(s.args_json) ?? {}, row: parse(s.result_json) }));
  const wrote = [...new Set(rows.filter((r) => ['write_file', 'apply_patch'].includes(r.tool) && r.row?.ok && r.args.path).map((r) => path.basename(String(r.args.path))))];
  const ran = rows.filter((r) => r.tool === 'run_shell').length;
  const did = [wrote.length && `wrote ${wrote.length > 3 ? `${wrote.length} files` : wrote.join(', ')}`, ran && `ran ${ran} command${ran > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
  const bad = rows.findLast((r) => r.tool !== 'finish' && problemIn(r.row?.result));
  return [did && `I ${did}.`, bad && `The last problem: ${problemIn(bad.row.result)}.`, `What would help: ${HELP[status]}.`].filter(Boolean).join(' ');
}
