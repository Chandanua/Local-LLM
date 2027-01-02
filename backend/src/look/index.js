// MASTER I 4.9: every part of the page is his to change. The look is plain data that is checked here, key by key: nothing in it is ever run as code, and what
// keeps him in charge (Control, Stop, Settings) can not be hidden, whatever asks for it.
export const SKINS = ['graphite', 'paper', 'midnight'];
export const ACCENTS = ['cyan', 'crimson', 'ice'];
export const PACKS = ['Glass', 'Soft', 'Click'];
export const MOTIONS = ['Full', 'Soft', 'Off'];
export const FONTS = ['standard', 'serif', 'mono', 'easy'];
export const DENSITIES = ['tight', 'normal', 'airy'];
export const SOUNDS = ['tap', 'open', 'done', 'ask', 'theme', 'wake', 'error'];
export const NAV = ['new', 'search', 'projects', 'library', 'lectures', 'routines', 'skills', 'control'];
export const DOES = ['Roam', 'Follow', 'Stay']; // what Kit does on the desktop
export const KEYS = ['new', 'search', 'side', 'settings', 'stop'];
export const ALWAYS = ['control', 'settings', 'stop']; // never hidden

export const LOOK = Object.freeze({
  skin: 'graphite', acc: 'cyan', own: null, size: 1, density: 'normal', round: 1, width: 760, side: 272, font: 'standard', greeting: '', ai: 'Jarvis', pet: 'Kit',
  motion: 'Full', ribbon: true, speed: 1, glow: 1, sparks: true, sound: true, vol: 40, pack: 'Glass', mute: [], hide: [], order: NAV, ed: {}, looks: [], kit: true, does: 'Roam', kitSize: 1,
  keys: { new: 'Ctrl+N', search: 'Ctrl+K', side: 'Ctrl+B', settings: 'Ctrl+,', stop: 'Ctrl+.' },
});

const HEX = /^#[0-9a-f]{6}$/i;
const oneOf = (list) => (v) => (list.includes(v) ? v : undefined);
const num = (lo, hi) => (v) => (typeof v === 'number' && v >= lo && v <= hi ? Math.round(v * 100) / 100 : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
// words on the page: no control signs, not too long
const words = (max, empty = false) => (v) => { if (typeof v !== 'string') return undefined; const t = v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim(); return t.length <= max && (t || empty) ? t : undefined; };
const some = (list) => (v) => (Array.isArray(v) && v.every((x) => list.includes(x)) ? [...new Set(v)] : undefined);
const key = (v) => (typeof v === 'string' && /^(?:(?:Ctrl|Alt|Shift)\+){1,3}(?:[A-Z0-9]|F(?:[1-9]|1[0-2])|[,./;[\]-])$/.test(v) ? v : undefined);
const plainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const PART = { text: words(80), color: (v) => (HEX.test(v) ? v.toLowerCase() : undefined), size: num(0.7, 1.6), hide: bool, width: num(520, 1100) };
const parts = (v) => {
  if (!plainObject(v) || Object.keys(v).length > 60) return undefined;
  const out = {};
  for (const [id, part] of Object.entries(v)) {
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(id) || !plainObject(part)) return undefined;
    const kept = {};
    for (const [k, x] of Object.entries(part)) { const ok = Object.hasOwn(PART, k) ? PART[k](x) : undefined; if (ok === undefined) return undefined; kept[k] = ok; }
    if (kept.hide && ALWAYS.includes(id)) return undefined;
    if (Object.keys(kept).length) out[id] = kept;
  }
  return out;
};
const keys = (v) => {
  if (!plainObject(v) || Object.keys(v).some((k) => !KEYS.includes(k))) return undefined;
  const all = { ...LOOK.keys, ...v };
  return Object.values(all).every((k) => key(k)) && new Set(Object.values(all)).size === KEYS.length ? all : undefined; // (one shortcut can not do two things)
};
const looks = (v) => {
  if (!Array.isArray(v) || v.length > 12) return undefined;
  const out = v.map((l) => { const name = words(40)(l?.name); const look = name && checkLook(l.look); return look?.value ? { name, look: withoutLooks(look.value) } : null; });
  return out.every(Boolean) && new Set(out.map((l) => l.name.toLowerCase())).size === out.length ? out : undefined;
};
const CHECK = {
  skin: oneOf(SKINS), acc: oneOf(ACCENTS), own: (v) => (v === null ? null : PART.color(v)), size: num(0.85, 1.35), density: oneOf(DENSITIES), round: num(0, 1.6), width: num(620, 1100), side: num(220, 360),
  font: oneOf(FONTS), greeting: words(60, true), ai: words(24), pet: words(24), motion: oneOf(MOTIONS), ribbon: bool, speed: num(0.4, 2), glow: num(0.3, 1.5), sparks: bool, sound: bool, vol: num(0, 100), kit: bool, does: oneOf(DOES), kitSize: num(0.6, 2),
  pack: oneOf(PACKS), mute: some(SOUNDS), hide: some([...NAV.filter((n) => !ALWAYS.includes(n)), 'folders', 'recents', 'account', 'greeting', 'note']), order: (v) => { const l = some(NAV)(Array.isArray(v) && v.length === NAV.length - 1 && !v.includes('lectures') ? v.flatMap((n) => (n === 'library' ? [n, 'lectures'] : [n])) : v); return l?.length === NAV.length ? l : undefined; }, ed: parts, keys, looks,
};
export const withoutLooks = (look) => { const rest = { ...look }; delete rest.looks; return rest; };

// What the page (or a file he imports) asks for. -> { value: only good keys } or { error: which one was wrong }
export function checkLook(patch) {
  if (!plainObject(patch)) return { error: 'a look is an object' };
  const value = {};
  for (const [k, v] of Object.entries(patch)) {
    const ok = Object.hasOwn(CHECK, k) ? CHECK[k](v) : undefined;
    if (ok === undefined) return { error: `“${String(k).slice(0, 40)}” is not a setting of the look, or its value is not allowed` };
    value[k] = ok;
  }
  return { value };
}

// read(key, fallback) / write(key, value): app_settings. changed(): the desktop app is told, Kit wears the look too. Only what differs from the start is kept, so a better start later reaches him too.
export function createLook({ read, write, changed = () => {} }) {
  const get = () => {
    const kept = read('look', {}); const out = { ...LOOK };
    for (const [k, v] of Object.entries(plainObject(kept) ? kept : {})) { const ok = checkLook({ [k]: v }).value; if (ok) Object.assign(out, ok); }
    return out;
  };
  const set = (patch) => {
    const { value, error } = checkLook(patch); if (error) return { error };
    const now = { ...get(), ...value };
    write('look', Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(LOOK[k]))));
    changed();
    return { look: get() };
  };
  return { get, set, reset: () => set({ ...LOOK, looks: get().looks }) }; // (the looks he saved stay)
}
