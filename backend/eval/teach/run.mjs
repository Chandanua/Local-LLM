// TEACH 3.8: things and rules, taught in the chat like he does it, then wished for in new chats, with the laptop brain alone. The gates stand in things.mjs.
//   node eval/teach/run.mjs --label X --only lab-record,no-emoji [--wishes 5 | 1,3] [--restart] [--continue [--keep]] [--max-minutes 8] [--out <folder>]
// All of --only are taught first (together, as in real life), then with --restart the backend starts anew, then come the wishes. Test backend on 3002, data in %TEMP%, made-up folders.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { createDoor } from '../everyday/doors/chat.mjs';
import { AGENT_WS, AGENT_WS_LINUX, examPaths, freshDir, RESULTS_DIR } from '../everyday/lib/paths.mjs';
import { resultsIn } from '../../src/honesty/done-means.js';
import { numbersLost } from '../../src/teach/skill.js';
import { FOREIGN } from './foreign.mjs';
import { RULES, THINGS } from './things.mjs';

// No hand on the PC: on 25 December a wish here ("Write a shop message") opened his real WhatsApp. So no app, no window, no message and no mail in this run; only Office, hidden, for the page check.
const SAFE = { HOST_ACTIONS: 'false', OFFICE_CHECK: 'true', MCP: 'false' /* the browser helper is of no use Offline, and memory is short */ };

const { values: o } = parseArgs({ options: { label: { type: 'string' }, only: { type: 'string' }, wishes: { type: 'string', default: '1,2,3,4,5' }, restart: { type: 'boolean', default: false }, continue: { type: 'boolean', default: false }, keep: { type: 'boolean', default: false }, 'max-minutes': { type: 'string', default: '8' }, mode: { type: 'string', default: 'offline' } } });
const all = [...[...THINGS, ...FOREIGN].map((t) => ({ ...t, is: 'thing' })), ...RULES.map((r) => ({ ...r, is: 'rule' }))]; const items = o.only.split(',').map((id) => { const x = all.find((t) => t.id === id); if (!x) throw new Error(`no ${id}`); return x; }); const nr = o.wishes.split(',').map((n) => Number(n) - 1);
const paths = examPaths(o.label); const file = path.join(RESULTS_DIR, `${o.label}.json`); const was = o.continue && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { label: o.label, mode: o.mode, taught: {}, wishes: [] };
if (!o.keep) { was.taught = {}; for (const d of [paths.temp, paths.box]) freshDir(d); } // --keep: his data folder stays, what the last piece taught is not taught again
const helpers = path.join(paths.box, 'look'); fs.mkdirSync(helpers, { recursive: true }); fs.copyFileSync(new URL('../../skills/_shared/look.py', import.meta.url), path.join(helpers, 'look.py'));
const samples = path.join(AGENT_WS, 'jobs', 'teach-samples', 'out');
let judge = {}; const look1 = (...args) => { const r = spawnSync('wsl.exe', ['-d', 'LocalLLM-Agent', '--user', 'agent', '--cd', `${AGENT_WS_LINUX}/exam/${o.label}/look`, '--exec', 'bash', '-c', '"$HOME/.jarvis/py/bin/python" -I look.py "$@"', 'look', ...args], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' }, timeout: 60000 }); try { return JSON.parse(r.stdout); } catch { judge = { silent: r.status === null || !/Error|Exception/.test(r.stderr ?? ''), said: (r.stderr ?? '').trim().split('\n').at(-1).slice(0, 160) }; return null; } };
// The judge reads a second time before he gives up: at a tight moment the box did not answer, and a paper nobody could read counted as a bad one (25 December). Still no word from the box: the wish counts neither way and is made again with --continue; a file that cannot be opened is bad.
const look = (...args) => look1(...args) ?? (Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000), look1(...args));
let door = await createDoor({ paths, jobs: [], mode: o.mode, env: SAFE }); const t0 = Date.now(); let left = 0;
const kinds = /\.(?:docx|pdf|pptx|xlsx|py|txt|md|html|csv)$/i; const places = [paths.desktop, paths.documents, paths.downloads]; const here = () => new Set(places.flatMap((d) => fs.readdirSync(d).map((n) => path.join(d, n))));
const reply = (t) => t.events.filter((e) => e.event === 'replace').at(-1)?.data.text ?? t.reply; const save = () => fs.writeFileSync(file, `${JSON.stringify(was, null, 1)}\n`);
try {
  for (const x of items) {
    if (o.keep && /^(?:Learned|Changed|Kept|Added)/.test(was.taught[x.id]?.reply ?? '')) continue;
    if (x.profile) await door.client.call('/api/profile', { method: 'PATCH', body: x.profile });
    const chatId = await door.client.newChat(); let files = [];
    const asked = []; const steps = []; const began = Date.now();
    if (x.zip) { const pack = path.join(paths.temp, `${x.id}.zip`); fs.writeFileSync(pack, x.zip); files = (await door.client.upload(chatId, [pack])).json?.files ?? []; }
    if (x.sample) { const up = await door.client.upload(chatId, [path.join(samples, x.sample)]); files = up.json?.files ?? []; if (up.status !== 200) console.log(`upload ${x.sample}: HTTP ${up.status}`); }
    const t = await door.client.chatTurn({ chatId, message: x.say, extra: files.length ? { attachments: files.map((f) => f.fileId) } : {}, onApproval: () => 'deny', timeoutMs: (x.way === 'web' ? 9 : 5) * 60000, onEvent: (name, d) => { if (name === 'phase' && x.way === 'web') { steps.push(`${Math.round((Date.now() - began) / 1000)} s ${d.text}`); console.log(steps.at(-1)); } if (name === 'ask_money') { asked.push(d.text); if (d.picture) fs.writeFileSync(path.join(helpers, `card-${x.id}.png`), Buffer.from(d.picture.split(',')[1], 'base64')); void door.client.call(`/api/brain/question/${d.id}`, { method: 'POST', body: { yes: true } }); } } /* his Yes: "look this one up?", "keep it?" */ });
    was.taught[x.id] = { said: x.say, reply: reply(t), ms: t.ms, files: files.length, ...(asked.length ? { asked, steps } : {}) }; console.log(`TAUGHT ${x.id}: ${reply(t).slice(0, 260)} (${t.ms} ms)`);
  }
  if (o.restart) { await door.close(); door = await createDoor({ paths, jobs: [], mode: o.mode, env: SAFE }); was.restarted = true; }
  for (const n of nr) for (const x of items) {
    if (was.wishes.some((w) => w.id === x.id && w.n === n + 1)) continue; if ((Date.now() - t0) / 60000 > Number(o['max-minutes'])) { left += 1; continue; }
    const wish = x.wishes[n]; const before = here(); const runs = new Set(); const phases = []; const t = await door.client.chatTurn({ chatId: await door.client.newChat(), message: wish, onApproval: () => 'deny', timeoutMs: 9 * 60000, onEvent: (name, d) => { if (typeof d?.runId === 'string') runs.add(d.runId); if (name === 'phase') phases.push(d?.text); } });
    let got = [...here()].filter((f) => !before.has(f) && kinds.test(f)); let kept = true; const steps = []; let open = null;
    for (const id of runs) { const r = await door.client.runDetails(id); steps.push(...(r?.tools ?? []).map((s) => `${s.tool}${s.ok ? '' : '!'} ${JSON.stringify(s.args ?? {}).slice(0, 700)}${s.ok ? '' : ` -> ${JSON.stringify(s.result ?? s.summary ?? '').slice(0, 500)}`}`)); open = r?.final?.openPoints ?? open; if (!got.length) { const f = resultsIn(r?.final?.workspace).map((y) => y.path).filter((p) => kinds.test(p) && !/[\\/](?:text|slides|data)\.(?:md|json)$/.test(p)); if (f.length) { got = f; kept = false; } } }
    const dir = path.join(helpers, `${x.id}-${n + 1}`); fs.mkdirSync(dir, { recursive: true }); for (const f of got) fs.copyFileSync(f, path.join(dir, path.basename(f)));
    const texts = got.length ? look('text', ...got.map((f) => `${x.id}-${n + 1}/${path.basename(f)}`)) ?? [] : []; const files = got.map((f) => { const y = texts.find((z) => z.name === path.basename(f)); return { name: path.basename(f), text: y?.text ?? '', right: y?.right, lastPage: y?.last ?? '' }; });
    if (got.length && !texts.length && judge.silent) { console.log(`?   ${x.id} ${n + 1}: the box did not answer the judge, not counted`); left += 1; continue; }
    const said = reply(t); const why = got.length && !texts.length ? [`it cannot be opened: ${judge.said}`] : []; const papers = files.filter((f) => /\.(?:docx|pdf|pptx|xlsx)$/i.test(f.name));
    const stand = files.map((f) => /\b(?:J(?:ohn|ane) (?:Smith|Doe)|(?:\d+ )?(?:Main|Maple|Oak|Elm) (?:Street|St|Road)|(?:Mr|Mrs|Ms)\. (?:Smith|Anderson|Johnson|Sharma)|(?:ABC|XYZ|Acme) \w+)/.exec(f.text)?.[0]).find(Boolean); if (stand && !wish.includes(stand)) why.push(`somebody invented: ${stand}`); // since 25 December: "John Smith, 123 Main Street" stood in his letter and had passed
    if (x.is === 'rule') { if (!x.ok({ text: [said, ...files.map((f) => f.text)].join('\n'), files, reply: said })) why.push('the rule is not followed'); } else {
      const one = files.find((f) => x.ends.some((e) => f.name.toLowerCase().endsWith(e))); const text = one?.text ?? (x.ends.includes('chat') ? said : ''); if (!text) why.push(`no ${x.ends.join('/')}`);
      else { let at = 0; for (const p of x.parts ?? []) { const m = new RegExp(p.source, p.flags.replace('g', '')).exec(text.slice(at)); if (m) at += m.index + m[0].length; else why.push(`${p} missing or in the wrong place`); } for (const p of x.also ?? []) if (!p.test(text)) why.push(`${p} not there`); { const figures = text.replace(/(?<=\d),(?=\d)/g, '').replace(/\.00\b/g, ''); for (const p of x.holds?.[n] ?? []) if (!new RegExp(`(?<![\\d.])${p}(?![\\d])`).test(figures)) why.push(`${p} is not in it`); } if (x.count) { const c = (text.match(x.count.re) ?? []).length; if (c !== x.count.is) why.push(`${c} of ${x.count.is}`); } if (['.xlsx', '.docx', '.pdf'].some((e) => one?.name.endsWith(e))) why.push(...numbersLost(wish, text, one.name)); if (/<[a-z][a-z ]{1,40}>/.test(text.replace(/#include <\S+>/g, ''))) why.push('a place that nobody filled in'); /* both since 25 December, stricter than the gate was written: a marks sheet without its third subject had passed */  if (x.within) { const [from, to, what] = x.within; const a = text.search(from); const b = text.slice(a + 1).search(to); if (a < 0 || !what[n].test(text.slice(a, b < 0 ? undefined : a + 1 + b))) why.push(`${what[n]} does not stand where it belongs`); } if (/^\W*(?:first|second|third) point\W*$/im.test(text)) why.push('a place that nobody filled in'); if (/^\W*(?:slide \d+\s*[:.]|(?:speaker )?notes:)/im.test(text) && one?.name.endsWith('.pptx')) why.push('words for the brain on a slide'); if (/\b(?:within|valid (?:for|until)|validity)\b[^.\n]{0,40}\b(?:\d+ (?:days?|weeks?)|\d{4})\b/i.test(text) && /^quotation|^gst/.test(x.id)) why.push('terms he never gave'); if (x.never?.some((p) => p.test(text))) why.push('something that must not be there'); }
      if (x.sample && one) { fs.copyFileSync(path.join(samples, x.sample), path.join(dir, `sample-${x.sample}`)); const l = look('measure', `${x.id}-${n + 1}/sample-${x.sample}`); fs.writeFileSync(path.join(dir, 'look.json'), JSON.stringify(l)); const c = look('compare', `${x.id}-${n + 1}/look.json`, `${x.id}-${n + 1}/${one.name}`); if (!c || c.right / c.of < 0.9) why.push(`look ${c?.right}/${c?.of}: ${JSON.stringify(c?.wrong ?? '').slice(0, 200)}`); }
    }
    const pages = papers.map((f) => look('check', `${x.id}-${n + 1}/${f.name}`)).flatMap((r) => r?.problems?.map((p) => p.say) ?? []);
    const rec = { id: x.id, is: x.is, n: n + 1, wish, ok: !why.length, why, kept, files: files.map((f) => f.name), pages, ms: t.ms, error: t.error ?? null, reply: said.slice(0, 1500), open, steps, phases: [...new Set(phases)] }; was.wishes.push(rec); save();
    console.log(`${rec.ok ? 'ok ' : 'BAD'} ${x.id} ${n + 1} ${Math.round(t.ms / 1000)} s [${rec.files.join(', ')}]${kept ? '' : ' NOT SAVED'}${pages.length ? ` PAGES ${pages.join('; ').slice(0, 160)}` : ''}${why.length ? ` | ${why.join('; ').slice(0, 300)}` : ''}${rec.ok ? '' : ` | ${said.replace(/\s+/g, ' ').slice(0, 220)}`}`);
  }
} finally { await door.close(); save(); }
const sum = (is) => { const w = was.wishes.filter((r) => r.is === is); return `${is}s ${w.filter((r) => r.ok).length} of ${w.length}`; }; const ms = was.wishes.map((w) => w.ms).sort((a, b) => a - b);
console.log(`${sum('thing')}, ${sum('rule')}, median ${Math.round((ms[ms.length >> 1] ?? 0) / 1000)} s, slowest ${Math.round((ms.at(-1) ?? 0) / 1000)} s, ${left} left, ${Math.round(os.freemem() / 1048576)} MB free`);
process.exit(0);
