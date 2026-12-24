// MASTER I 3.6: use_app. Jarvis uses an open app like a person: he sees the names of buttons and fields, presses and types (windows/hands.js). A bright frame shows it; Esc or the mouse stops him.
import { z } from 'zod';
import { windowMatches } from '../sandbox/start-apps.js';
import { closedApp, closedStep, kindOfApp } from '../windows/app-rules.js';
import { createHands } from '../windows/hands.js';
import { defineTool, errorResult } from './registry.js';

const TOOK_OVER = 'He pressed Esc or moved the mouse: he took over. Do not touch any app again in this job. Finish and say what is done and what is not.';
const short = (t, n) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };
const line = (e) => `${e.id} ${e.role} "${short(e.name || (e.key ? `(no name: ${e.key})` : '(no name)'), 80)}"${e.value ? ` = "${short(e.value, 120)}"` : ''}${e.on ? ' [on]' : ''}${e.off ? ' [grey]' : ''}${e.focus ? ' [here]' : ''}${e.password ? ' [password: only he]' : ''}`;
const plain = (t) => String(t ?? '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Two buttons with one name ("Delete" in every row of a list): the text that stands before this one says which it is.
const NAMES_A_ROW = new Set(['Text', 'ListItem', 'DataItem', 'TreeItem', 'Group', 'Header', 'HeaderItem', 'Hyperlink', 'Edit']);
const rowOf = (all, e) => {
  if (!e || all.filter((x) => x.role === e.role && plain(x.name) === plain(e.name)).length < 2) return '';
  return short(all.slice(0, Math.max(0, all.findIndex((x) => x.id === e.id))).findLast((x) => NAMES_A_ROW.has(x.role) && x.name && plain(x.name) !== plain(e.name))?.name, 60);
};

export function createAppTools({ hands = createHands(), lock = () => null, port, platform = process.platform } = {}) {
  if (platform !== 'win32') return { tools: [], hands: null, end: async () => {}, pause: () => {}, close: () => {} };
  const jobs = new Map(); let busy = null; // workspace -> { seen: Map(id -> element), stopped, typed }
  const of = (ws) => { if (!jobs.has(ws)) { jobs.set(ws, { seen: new Map(), typed: '', stopped: false, hwnd: null }); if (jobs.size > 20) jobs.delete(jobs.keys().next().value); } return jobs.get(ws); };
  hands.onStop?.((by) => { if (busy !== null) Object.assign(of(busy), { stopped: true, by }); });

  async function windowOf(name) {
    const all = (await hands.ask('windows')).filter((w) => !(w.app === 'explorer' && w.title === 'Program Manager'));
    const fits = all.filter((w) => windowMatches({ app: w.app, title: w.title }, name)); const more = fits.length ? fits : all.filter((w) => plain(name).length > 2 && ` ${plain(w.title)} `.includes(` ${plain(name)} `));
    return more.find((w) => w.front) ?? more[0] ?? null;
  }
  const see = async (job, hwnd, max = 150) => { const s = await hands.ask('look', { hwnd, max }); for (const e of s.elements) job.seen.set(e.id, { ...e, hwnd }); if (job.seen.size > 3000) job.seen = new Map([...job.seen].slice(-1500)); return s; };
  // An id from the last look, or the name of a button. -> element or { problem }
  const pick = (job, s, target) => {
    const t = String(target ?? '').trim(); const id = /^#?(\d+)$/.exec(t)?.[1];
    if (id && job.seen.has(Number(id))) return job.seen.get(Number(id));
    const want = plain(t); const by = s.elements.filter((e) => e.role !== 'Text' && plain(e.name) === want); const near = by.length ? by : s.elements.filter((e) => e.role !== 'Text' && want && ` ${plain(e.name)} `.includes(` ${want} `));
    if (near.length === 1) return near[0]; // (several with the very same name are several, too)
    return { problem: near.length ? `Several fit “${short(t, 40)}”. Give the number: ${near.slice(0, 8).map((e) => { const row = rowOf(s.elements, e); return `${line(e)}${row ? ` (at "${row}")` : ''}`; }).join('; ')}` : `There is no “${short(t, 40)}” in this window now. Use action look.`, code: near.length ? 'WHICH_ONE' : 'NOT_FOUND' };
  };
  const wants = (a) => (['click', 'open', 'type'].includes(a.action) && !String(a.target ?? '').trim() ? 'Say in target which button or field: its number or its name.' : a.action === 'type' && !a.text ? 'Give the text to type.' : a.action === 'key' && !a.key ? 'Give the key.' : null);

  const facts = async (args, ctx) => {
    const job = of(ctx?.workspace ?? ''); if (job.stopped) return { problem: TOOK_OVER, code: 'STOPPED_BY_HIM' };
    const no = wants(args); if (no) return { problem: no, code: 'BAD_ARGS' };
    try {
      const win = await windowOf(args.app); if (!win) return { problem: `No window of ${short(args.app, 40)} is open. Use open_app first.`, code: 'NOT_OPEN' };
      const about = { win, kind: kindOfApp(win), title: win.title, name: args.app };
      const shut = closedApp(win, { port }); if (shut) return { problem: shut, code: 'CLOSED_APP' };
      const s = await see(job, win.hwnd);
      // in a browser the address decides as well (locks: money): without one nothing is pressed
      let url; if (about.kind === 'browser') { const bar = s.elements.find((e) => e.role === 'Edit' && /address|search bar|location/i.test(`${e.name} ${e.key}`)); url = bar?.value ? (/^[a-z][a-z-]*:/i.test(bar.value) ? bar.value : `https://${bar.value}`) : undefined; if (!url && args.action !== 'look') return { problem: 'The address of this page cannot be seen, so nothing is pressed. Use the browser tools.', code: 'NO_ADDRESS' }; }
      if (url && port && new RegExp(`^https?://(?:localhost|127\\.0\\.0\\.1):${port}(?:/|$)`, 'i').test(url)) return { problem: 'Jarvis does not press his own buttons.', code: 'CLOSED_APP' };
      const more = { ...about, ...(url ? { url } : {}), typed: job.typed, seen: s };
      if (args.action === 'look') return more;
      const element = args.action === 'key' ? null : pick(job, s, args.target); if (element?.problem) return element;
      if (element && element.hwnd !== undefined && element.hwnd !== win.hwnd) return { problem: 'This number belongs to another window. Use action look.', code: 'CHANGED' };
      const focus = s.elements.find((e) => e.focus) ?? null; const step = closedStep({ win, element: element ?? focus, ...args }, { lock }); if (step) return { problem: step, code: 'CLOSED_STEP' };
      const it = element ?? focus;
      return { ...more, focus, ...(it ? { element: { ...it, ...(it.password ? { type: 'password' } : {}), ...(element && rowOf(s.elements, it) ? { row: rowOf(s.elements, it) } : {}) } } : {}) };
    } catch (err) { return { problem: err.message, code: err.code ?? 'FAILED' }; }
  };
  const view = (s, find) => { const f = plain(find); const all = s.elements.filter((e) => !f || plain(`${e.name} ${e.value ?? ''}`).includes(f)); const some = all.slice(0, 90).map(line); return { window: short(s.title, 100), see: some.join('\n') || '(nothing with a name)', ...(all.length > some.length || s.more ? { more: 'not all are shown; give find to get only names with that word' } : {}), ...(s.nameless > 3 && s.nameless * 2 > s.elements.length ? { note: 'Most things in this window have no names, so it can hardly be used this way.' } : {}) }; };

  const useApp = defineTool({
    name: 'use_app',
    description: 'Use an open app like a person. First action look: it lists what is in the window, each with a number. Then click, open (double click), type (into a field, replaces what is in it) or key (enter, tab, ctrl+s ...). target is the number or the name. Each answer shows the window as it is then. For files, commands and web pages use the tools made for them.',
    inputSchema: z.object({
      app: z.string().min(1).max(80).describe('The app or a word of its window title, e.g. Notepad'), action: z.enum(['look', 'click', 'open', 'type', 'key']),
      target: z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string().max(200).nullish()).describe('The number from the list, or the name'), text: z.string().max(5000).nullish(),
      key: z.string().max(20).nullish(), add: z.boolean().nullish().describe('type at the end instead of replacing'), find: z.string().max(60).nullish().describe('look: only names with this word'),
    }).strict(),
    readOnly: false, risk: 'high', facts,
    precheck: async (args, ctx) => { const f = await facts(args, ctx); return f.problem ? errorResult(f.code, f.problem) : null; },
    execute: async (args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.win) return errorResult(f.code ?? 'FAILED', f.problem ?? 'nothing to use');
      const { hwnd } = f.win; const job = of(ctx.workspace ?? ''); if (args.action === 'look') return view(f.seen, args.find);
      const off = () => { hands.ask('end').catch(() => {}); job.stopped = true; }; ctx.signal?.addEventListener('abort', off, { once: true });
      try {
        if (busy !== (ctx.workspace ?? '')) { await hands.ask('end'); busy = ctx.workspace ?? ''; }
        const e = f.element; const it = args.action === 'key' ? { hwnd, key: args.key } : { hwnd, id: e.id, name: e.name, role: e.role };
        const did = await hands.ask(args.action, { ...it, ...(args.action === 'type' ? { text: args.text, add: args.add === true } : {}) }, { timeoutMs: 15000 + (args.text?.length ?? 0) * 25 });
        if (args.action === 'type') job.typed = args.add ? `${job.typed}${args.text}` : args.text;
        await new Promise((r) => { setTimeout(r, 250); });
        const now = await windowOf(args.app).catch(() => null); // a dialog of the app may be in front now
        const s = now && !closedApp(now, { port }) ? await see(job, now.hwnd, 90) : null;
        if (args.action === 'type' && typeof did === 'string' && !args.add && f.element.role === 'Edit' && did.replace(/\r\n?/g, '\n').trim() !== args.text.trim()) return { ...errorResult('NOT_TYPED', `The field now holds “${short(did, 100)}”.`), ...(s ? view(s) : {}) };
        const sent = f.kind === 'talk' && job.typed && (args.action === 'key' ? args.key.toLowerCase() === 'enter' : /\b(?:send|post|reply)\b/i.test(e?.name ?? '')); if (sent) job.typed = '';
        return { ...(sent ? { sent: true } : {}), did: args.action === 'type' ? 'typed' : args.action === 'key' ? `pressed ${args.key}` : did, ...(s ? view(s) : { window: 'closed' }) };
      } catch (err) {
        if (job.stopped || err.code === 'STOPPED_BY_HIM') { job.stopped = true; return errorResult('STOPPED_BY_HIM', TOOK_OVER); }
        return errorResult(err.code ?? 'FAILED', err.message);
      } finally { ctx.signal?.removeEventListener('abort', off); }
    },
  });
  // The job is over: frame and Esc go at once.
  const end = async (ws) => { jobs.delete(ws); if (busy === ws) { busy = null; if (hands.running()) await hands.ask('end').catch(() => {}); } };
  // A question is on the screen: no frame and no watch until the next step.
  const pause = () => { if (busy !== null && hands.running() && !of(busy).stopped) { busy = null; hands.ask('end').catch(() => {}); } };
  return { tools: [useApp], hands, stopped: (ws) => jobs.get(ws)?.stopped === true, tookOver: (ws) => { if (ws) of(ws).stopped = true; } /* (a call by code has no work folder: it ends there, the next wish is a new one) */, end, pause, close: () => hands.close() };
}
