// MASTER I 2.2 and 3.6: a message that is really sent, in his own chat app. Before he is asked, the person is looked up with the search field of the app, so the card names them as the app does,
// with the exact words. After his yes: the chat is opened, its title is looked at again, the words are typed and sent. "Sent" is said only when they stand in the chat afterwards.
import { z } from 'zod';
import { windowMatches } from '../sandbox/start-apps.js';
import { closedApp, kindOfApp } from '../windows/app-rules.js';
import { attached, checkFiles, namesOf } from './enclose.js';
import { defineTool, errorResult } from './registry.js';

export class MessageError extends Error { constructor(code, message, more = {}) { super(message); this.code = code; this.more = more; } }
const no = (code, message, more) => { throw new MessageError(code, message, more); };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const plain = (t) => String(t ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const oneLine = (t, n = 80) => { const s = String(t ?? '').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };
const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

// ---- what is where in a chat app. Every element has a box [x, y, width, height]: the list of chats stands under the search field, the open chat beside it, its title at the top, the field to write in at the bottom.
const FIELDS = new Set(['Edit', 'Document', 'ComboBox']); const ROWS = new Set(['ListItem', 'DataItem', 'TreeItem', 'Button', 'Hyperlink']);
const SEARCH = /\b(?:search|find|filter)\b/i; const WRITE = /\b(?:message|write|reply|type (?:a|your|here|to)|compose)\b/i;
const label = (e) => `${e.name} ${e.key ?? ''}`; const field = (e) => FIELDS.has(e.role) && !e.password && !e.off && Boolean(e.box);
const midX = (e) => e.box[0] + e.box[2] / 2; const midY = (e) => e.box[1] + e.box[3] / 2;
const inside = (e, r) => midX(e) >= r.box[0] && midX(e) <= r.box[0] + r.box[2] && midY(e) >= r.box[1] && midY(e) <= r.box[1] + r.box[3];
export const searchField = (all) => all.find((e) => field(e) && SEARCH.test(label(e))) ?? null;
export const writeField = (all) => all.filter((e) => field(e) && !SEARCH.test(label(e)) && WRITE.test(label(e))).sort((a, b) => b.box[1] - a.box[1])[0] ?? null;

// The people and groups under the search field: [{ name, row }], from top to bottom, up to the part where the app lists messages with that word in it.
const A_TIME = /^(?:\d{1,2}[:.]\d{2}(?:\s*[ap]\.?m\.?)?|yesterday|today|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,3}|\d+ unread.*)$/i;
export function peopleIn(all, search) {
  const left = search.box[0] - 60; const right = search.box[0] + search.box[2] + 60; const under = all.filter((e) => e.box && e !== search && midX(e) >= left && midX(e) <= right && e.box[1] >= search.box[1] + search.box[3] - 2);
  const stop = Math.min(...under.filter((e) => e.role === 'Text' && /^messages$/i.test(e.name.trim())).map((e) => e.box[1]), Infinity);
  const texts = under.filter((e) => e.role === 'Text' && e.name && !A_TIME.test(e.name.trim())); const found = [];
  for (const row of under.filter((e) => ROWS.has(e.role) && e.box[1] < stop && e.box[2] > search.box[2] / 2)) {
    const first = texts.filter((t) => inside(t, row)).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])[0]; const name = oneLine(first?.name || row.name, 100); if (!name) continue;
    if (!found.some((f) => Math.abs(midY(f.row) - midY(row)) < Math.max(f.row.box[3], row.box[3]) / 2)) found.push({ name, row }); // (a row, its cell and its button are one)
  }
  return found.sort((a, b) => a.row.box[1] - b.row.box[1]);
}
// "Amma" -> the one entry with that name; else the only one that has the word in its name. Two that fit are for him to tell apart.
export function whoIs(people, wanted) {
  const want = plain(wanted); const same = people.filter((p) => plain(p.name) === want);
  if (same.length === 1) return { one: same[0] }; if (same.length > 1) return { twins: same.length };
  const near = people.filter((p) => ` ${plain(p.name)} `.includes(` ${want} `)); return near.length === 1 ? { one: near[0] } : near.length ? { several: near.map((p) => p.name) } : {};
}
// Whose chat is open: one of the names at the top of the part beside the list must be this person's. "Amma Office" is not "Amma"; "Amma online" is.
const STATE = /^(?:online|last seen|typing|recording|click|tap|select|active|away|busy|available|offline|profile|contact|group|business|you\b|\d)/;
export function titleIs(all, search, write, person, frame) {
  const from = search ? search.box[0] + search.box[2] : write.box[0] - 200; const top = frame[1]; const band = top + Math.max(170, frame[3] * 0.2); const want = plain(person);
  return all.some((e) => { if (!e.box || !e.name || midX(e) < from || e.box[1] > band || e === write) return false; const t = plain(e.name); return t === want || (t.startsWith(`${want} `) && STATE.test(t.slice(want.length + 1))); });
}
const inChat = (all, write, text) => { const want = plain(text).slice(0, 60); return want ? all.filter((e) => e !== write && e.box && !FIELDS.has(e.role) && midX(e) >= write.box[0] - 250 && e.box[1] < write.box[1] && plain(e.name).includes(want)).length : 0; };
const bare = (t) => String(t ?? '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim();

// copy(paths): puts files on the clipboard (a file is pasted into the chat). open(name, signal): opens an app and says when its window was seen (sandbox/host.js openApp). stopped(ws): he pressed Esc in this job.
export function createMessageTool({ hands, open = null, stopped = () => false, onStopped = () => {}, port, pause = wait, startMs = 25000, usual = 'WhatsApp', copy = null, lock = () => null } = {}) {
  const known = new Map(); // what the card said: asked once, not looked up again after the yes (the chat itself is checked again)
  const windowOf = async (app) => { const all = (await hands.ask('windows')).filter((w) => kindOfApp(w) === 'talk' && windowMatches({ app: w.app, title: w.title }, app)); return all.find((w) => w.front) ?? all[0] ?? null; };
  const look = async (win) => { const s = await hands.ask('look', { hwnd: win.hwnd, max: 700 }); return { all: s.elements, frame: s.box ?? [0, 0, 1200, 800] }; };
  const act = (op, win, e, more = {}) => hands.ask(op, { hwnd: win.hwnd, id: e.id, name: e.name, role: e.role, ...more }, { timeoutMs: 20000 + (more.text?.length ?? 0) * 25 });

  // the window of the app with its search field in sight
  async function ready(app, signal) {
    let win = await windowOf(app);
    if (!win) { if (!open) no('NOT_OPEN', `${app} is not open.`); const r = await open(app, signal).catch((e) => ({ error: e })); if (r?.error) no(r.error.code ?? 'NOT_OPEN', `${app} did not open: ${oneLine(r.error.message, 140)}`); }
    for (let left = startMs; ; left -= 700) {
      if (signal?.aborted) no('CANCELLED', 'stopped');
      win ??= await windowOf(app); const shut = win && closedApp(win, { port }); if (shut) no('CLOSED_APP', shut);
      if (win) { const s = await look(win); const search = searchField(s.all); if (search) return { win, search, ...s }; }
      if (left <= 0) no('NO_SEARCH', win ? `${app} is open, but I see no search field in it. Is it signed in?` : `The window of ${app} did not come.`);
      await pause(700);
    }
  }
  // types the name into the search field and reads who is there; the list needs a moment
  async function find(app, to, signal) {
    const { win, search } = await ready(app, signal); await act('type', win, search, { text: to, keys: true });
    let last = {}; let before = '';
    for (let n = 0; n < 8; n += 1) {
      await pause(n ? 500 : 700); if (signal?.aborted) no('CANCELLED', 'stopped');
      const s = await look(win); const at = searchField(s.all); if (!at) continue;
      const people = peopleIn(s.all, at); last = { win, search: at, ...s, people, who: whoIs(people, to) }; const now = people.map((p) => p.name).join('|');
      if (now === before && (last.who.one || last.who.twins || last.who.several || n > 3)) break; before = now; // the same twice: the app has finished looking
    }
    if (!last.win) no('NO_SEARCH', `I lost sight of the search field in ${app}.`);
    return last;
  }
  const clear = async (win, search) => { await act('type', win, search, { text: '', keys: true }); await hands.ask('key', { hwnd: win.hwnd, key: 'backspace' }); };
  const told = (app, to, who) => (who.twins ? no('TWINS', `${app} shows ${who.twins} entries with the name ${oneLine(to, 40)}, and I cannot tell them apart. Send this one yourself.`)
    : who.several ? no('WHICH', `Several fit “${oneLine(to, 40)}” in ${app}: ${and(who.several.slice(0, 6).map((n) => oneLine(n, 40)))}${who.several.length > 6 ? ' and more' : ''}. Say the whole name.`, { several: who.several.slice(0, 6) })
      : no('NOT_FOUND', `I do not see “${oneLine(to, 40)}” in ${app}. Say the name as it stands there.`));

  const appOf = (args) => oneLine(args.app, 40) || usual; const keyOf = (args, ctx) => JSON.stringify([ctx?.workspace ?? '', appOf(args), args.to]);
  const seen = (args, { person, app, by }) => ({ person, app, ...(by === args.to ? {} : { by }), asSaid: plain(person) === plain(args.to) }); // "Amma ❤" is Amma, "Amma Office" is not
  const facts = async (args, ctx) => {
    if ((!String(args.text ?? '').trim() && !args.files?.length) || !plain(args.to)) return { problem: 'Say who gets it and the words.', code: 'BAD_ARGS' };
    const enclosed = checkFiles(args.files, { lock, may: Boolean(copy), max: 100 * 1024 * 1024 }); if (enclosed.problem) return enclosed;
    if (stopped(ctx?.workspace ?? '')) return { problem: 'He pressed Esc or moved the mouse: he took over. Do not touch any app again in this job.', code: 'STOPPED_BY_HIM' };
    const key = keyOf(args, ctx); const old = known.get(key); if (old && Date.now() - old.at < 24 * 3600_000) return seen(args, old);
    const app = appOf(args);
    try {
      await hands.ask('end'); let by = args.to; let { win, search, who } = await find(app, by, ctx?.signal);
      if (!who.one && !who.twins && !who.several && /\S\s+(?:group|chat)$/i.test(by)) { by = by.replace(/\s+(?:group|chat)$/i, ''); ({ win, search, who } = await find(app, by, ctx?.signal)); } // "the family group" is called Family
      await clear(win, search).catch(() => {}); // (his search field is left as it was, whatever he answers)
      if (!who.one) told(app, args.to, who);
      known.set(key, { person: who.one.name, app, by, at: Date.now() }); if (known.size > 50) known.delete(known.keys().next().value);
      return seen(args, { person: who.one.name, app, by });
    } catch (err) { if (err.code === 'STOPPED_BY_HIM') onStopped(ctx?.workspace ?? ''); return { problem: err.message, code: err.code ?? 'FAILED', ...(err.more ?? {}) }; } finally { await hands.ask('end').catch(() => {}); }
  };

  async function send(args, { person, app, by = args.to }, { signal, phase = () => {} }) {
    phase(`Opening the chat with ${oneLine(person, 30)}`); const found = await find(app, by, signal); const { win } = found;
    if (plain(found.who.one?.name) !== plain(person)) no('CHANGED', `${app} shows another name now, so nothing was sent.`);
    await act('click', win, found.who.one.row);
    let s; let write; let search;
    for (let n = 0; ; n += 1) {
      await pause(600); s = await look(win); search = searchField(s.all); write = writeField(s.all); if (write && titleIs(s.all, search, write, person, s.frame)) break;
      if (n >= 6) no(write ? 'NOT_THAT_CHAT' : 'NO_FIELD', write ? `I could not see that the open chat is the one with ${oneLine(person, 40)}, so nothing was typed.` : `I see no field to write in for ${oneLine(person, 40)}, so nothing was sent.`);
    }
    if (bare(write.value) && plain(write.value) !== plain(write.name)) no('HIS_DRAFT', `There is something in this chat you have not sent yet (“${oneLine(write.value, 60)}”). I left it alone and sent nothing.`);
    if (String(args.text ?? '').trim()) { const r = await words(args, { win, write, person, s }, { signal, phase }); if (!args.files?.length || !r.seen) return r; s = await look(win); write = writeField(s.all) ?? write; }
    return files(args, { win, write, person, s }, { signal, phase });
  }
  // the words: typed, compared, sent
  async function words(args, { win, write, person, s }, { signal, phase }) {
    phase('Writing it'); const before = inChat(s.all, write, args.text); const got = await act('type', win, write, { text: args.text, keys: true, soft: true });
    s = await look(win); const now = s.all.find((e) => field(e) && e.role === write.role && Math.abs(midX(e) - midX(write)) < 200 && !SEARCH.test(label(e)) && bare(e.value)) ?? writeField(s.all);
    const there = bare(got ?? now?.value); const cut = bare(now?.value); // (a long text is cut in what is seen, not in what the field says)
    if (there !== bare(args.text) || (cut && cut !== bare(args.text) && !(cut.endsWith('...') && bare(args.text).startsWith(cut.slice(0, -3))))) { await clear(win, now ?? write).catch(() => {}); no('NOT_TYPED', 'The words did not arrive in the field as you wanted them, so nothing was sent.'); }
    if (!titleIs(s.all, searchField(s.all), now ?? write, person, s.frame)) { await clear(win, now ?? write).catch(() => {}); no('NOT_THAT_CHAT', 'Another chat came up while I was writing, so nothing was sent.'); }
    if (signal?.aborted) { await clear(win, now ?? write).catch(() => {}); no('CANCELLED', 'stopped'); }
    const button = s.all.filter((e) => e.role === 'Button' && !e.off && /^send\b(?! (?:a |an |money|photo|file|document|sticker|contact|location|voice))/i.test(e.name)).sort((a, b) => b.box[1] - a.box[1])[0];
    if (button) await act('click', win, button); else await hands.ask('key', { hwnd: win.hwnd, key: 'enter' });
    for (let n = 0; n < 6; n += 1) {
      await pause(500); s = await look(win).catch(() => null); const f = s && writeField(s.all);
      if (f && bare(f.value) !== bare(args.text) && inChat(s.all, f, args.text) > before) return { sent: true, seen: true };
    }
    return { sent: true, seen: false };
  }
  // the files: copied, pasted into this chat, and sent only when their names stand there
  async function files(args, { win, write, person, s }, { signal, phase }) {
    const list = checkFiles(args.files, { lock, may: Boolean(copy), max: 100 * 1024 * 1024 }).files ?? []; const names = namesOf(list); if (!list.length || !write || !titleIs(s.all, searchField(s.all), write, person, s.frame)) no('NOT_THAT_CHAT', 'Another chat came up, so the file was not sent.');
    const count = (all) => all.filter((e) => names.some((f) => plain(e.name).includes(plain(f)))).length; const before = count(s.all); phase('Putting the file in'); await copy(list, signal); await act('click', win, write); await hands.ask('key', { hwnd: win.hwnd, key: 'ctrl+v' });
    const sending = (all) => all.filter((e) => e.role === 'Button' && !e.off && /^send\b/i.test(e.name)).sort((a, b) => b.box[1] - a.box[1])[0]; let button = null;
    for (let n = 0; n < 30 && !button; n += 1) { await pause(700); if (signal?.aborted) no('CANCELLED', 'stopped'); s = await look(win); if (count(s.all) > before && attached(s.all, list)) button = sending(s.all); }
    if (!button) no('NO_FILE', `I did not see ${names.join(', ')} in the chat with ${oneLine(person, 40)}, so nothing was sent. It may still stand there: look before you press Send.`);
    await act('click', win, button);
    for (let n = 0; n < 20; n += 1) { await pause(700); s = await look(win).catch(() => null); if (s && !sending(s.all) && count(s.all) > before) return { sent: true, seen: true, files: names }; }
    return { sent: true, seen: false, files: names };
  }

  return defineTool({
    name: 'send_message',
    description: 'Send a message to one person or group in his chat app (WhatsApp unless he names another). to: the name as it stands in the app. text: the exact words, written to that person ("I will be late", not "he will be late"). files: full paths of files on his PC that go along. He sees the name and the words and says yes or no.',
    inputSchema: z.object({ to: z.string().min(1).max(80), text: z.string().max(4000).nullish(), files: z.array(z.string().min(3).max(400)).max(5).nullish(), app: z.string().max(40).nullish() }).strict(),
    readOnly: false, risk: 'high', facts, factsNeed: 'hand', // (finding the person types into his app)
    precheck: async (args, ctx) => { const f = await facts(args, ctx); return f.problem ? errorResult(f.code, f.problem) : null; },
    preview: (args, ctx) => `To: ${ctx?.facts?.person ?? args.to}${args.files?.length ? `\nFiles: ${args.files.join(', ')}` : ''}\n\n${args.text ?? ''}`,
    execute: async (args, ctx) => {
      const f = ctx.facts?.person || ctx.facts?.problem ? ctx.facts : await facts(args, ctx); if (f.problem) return errorResult(f.code ?? 'FAILED', f.problem);
      const off = () => { hands.ask('end').catch(() => {}); }; ctx.signal?.addEventListener('abort', off, { once: true });
      try {
        await hands.ask('end'); const r = await send(args, f, ctx); known.delete(keyOf(args, ctx));
        return { ...r, to: f.person, app: f.app, ...(r.seen ? {} : { note: 'Send was pressed, but the message is not seen in the chat. Do not send it again: he looks himself.' }) };
      } catch (err) {
        known.delete(keyOf(args, ctx)); // (whatever was seen before may be old)
        if (err.code === 'STOPPED_BY_HIM') { onStopped(ctx.workspace ?? ''); return errorResult('STOPPED_BY_HIM', 'He pressed Esc or moved the mouse, so I stopped. Do not touch any app again in this job.'); }
        return errorResult(err.code ?? 'FAILED', err.message);
      } finally { ctx.signal?.removeEventListener('abort', off); await hands.ask('end').catch(() => {}); }
    },
  });
}
