// A chat app that does not exist, for tests: nobody's real chats are ever used for one.
import { HandsError } from '../src/windows/hands.js';

// ---- the made-up chat app: a search field, the list under it, the open chat beside it with its title, its messages and the field to write in
export function chatApp({ people = ['Amma ❤', 'Amma Office', 'Appa', 'Rohan', 'BCA second year'], open = 'Rohan', drafts = {}, more = {} } = {}) {
  const s = { people, open, drafts: { ...drafts }, chats: Object.fromEntries(people.map((p) => [p, []])), query: '', focus: null, log: [], up: true, late: 0, clip: [], pasted: [], ...more }; // clip: files on the clipboard; pasted: those that wait in the open chat
  const at = (id, role, name, box, rest = {}) => ({ id, role, name, key: '', box, ...rest });
  const shown = () => s.people.filter((p) => !s.query || p.toLowerCase().includes(s.query.toLowerCase()) || s.chats[p].some((m) => m.toLowerCase().includes(s.query.toLowerCase())));
  const elements = () => {
    const list = [at(1, 'Button', 'Chats', [0, 60, 50, 40]), at(2, 'Edit', 'Search input textbox', [70, 60, 300, 40], s.query ? { value: s.query } : {}), at(3, 'Text', 'Chats', [70, 110, 100, 20])];
    shown().forEach((p, i) => { const y = 140 + i * 70; list.push(at(10 + i, 'DataItem', `${p} 10:45 ${s.chats[p].at(-1) ?? 'Hello'}`, [60, y, 340, 66]), at(40 + i, 'Text', p, [120, y + 8, 120, 20]), at(70 + i, 'Text', '10:45', [340, y + 8, 40, 16]), at(100 + i, 'Text', s.chats[p].at(-1) ?? 'Amma: see you', [120, y + 36, 200, 18])); });
    if (s.open) {
      list.push(at(200, 'Button', s.open, [420, 50, 400, 50]), at(201, 'Text', s.state ?? 'online', [480, 80, 100, 16]));
      s.chats[s.open].forEach((m, i) => list.push(at(300 + i, 'Text', m, [700, 200 + i * 40, 300, 30])));
      s.pasted.forEach((f, i) => list.push(at(420 + i, 'Text', f, [600, 400 + i * 40, 300, 30])));
      list.push(at(400, 'Edit', 'Type a message', [500, 740, 500, 40], s.drafts[s.open] ? { value: s.drafts[s.open] } : {})); if (s.drafts[s.open] || s.pasted.length) list.push(at(401, 'Button', 'Send', [1010, 740, 40, 40])); else list.push(at(402, 'Button', 'Voice message', [1010, 740, 40, 40]));
    }
    return list;
  };
  const sendIt = () => { if (s.pasted.length && !s.stuck) { s.chats[s.open].push(...s.pasted); s.pasted = []; return; } const d = s.drafts[s.open]; if (d && !s.stuck) { s.chats[s.open].push(d); delete s.drafts[s.open]; } };
  s.hands = {
    ask: async (op, a = {}) => {
      if (op === 'windows') return s.up ? [{ hwnd: 7, pid: 1, app: 'WhatsApp.Root', title: 'WhatsApp', front: true }] : [];
      if (op === 'look') { if (s.late > 0) { s.late -= 1; return { title: 'WhatsApp', box: [0, 0, 1100, 800], elements: [] }; } return { title: 'WhatsApp', box: [0, 0, 1100, 800], elements: elements() }; }
      s.log.push([op, a.name ?? a.key ?? null, a.text ?? null]); if (s.stop?.(op, a)) throw new HandsError('STOPPED_BY_HIM', 'he took over');
      if (op === 'end') return true;
      if (op === 'type') { s.focus = a.id; if (a.id === 2) { s.query = a.text; return a.text; } if (a.text) s.drafts[s.open] = s.garble ? `${a.text}x` : a.text; return s.drafts[s.open] ?? ''; }
      if (op === 'key') { if (a.key === 'backspace') { if (s.focus === 2) s.query = ''; else delete s.drafts[s.open]; } if (a.key === 'enter') sendIt(); if (a.key === 'ctrl+v' && !s.noPaste) s.pasted = s.clip.map((f) => f.split(/[\\/]/).pop()); return 'pressed'; }
      if (op === 'click') { if (a.id === 401) sendIt(); else if (a.id >= 10 && a.id < 40 && !s.deaf) s.open = shown()[a.id - 10]; return 'pressed'; }
      throw new Error(op);
    },
  };
  return s;
}
