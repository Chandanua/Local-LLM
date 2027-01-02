// What the look can be set to. The same lists and the same start values as backend/src/look/index.js (a test holds the two together); no React and no page in here.
export const SKINS = { graphite: 'Graphite', paper: 'Paper', midnight: 'Midnight' };
export const ACCENTS = { cyan: 'Cyan', crimson: 'Crimson', ice: 'Ice' };
export const PACKS = ['Glass', 'Soft', 'Click'];
export const MOTIONS = ['Full', 'Soft', 'Off'];
export const FONTS = { standard: 'Standard', serif: 'Book', mono: 'Typewriter', easy: 'Easy to read' };
export const DENSITIES = { tight: 'Tight', normal: 'Normal', airy: 'Airy' };
export const SOUNDS = { tap: 'Click', open: 'Send and steps', done: 'Finished', ask: 'A question', theme: 'Theme change', wake: 'Wake up', error: 'Something failed' };
export const NAV = { new: 'New', search: 'Search', projects: 'Projects', library: 'Library', lectures: 'Lectures', routines: 'Routines', skills: 'Skills', control: 'Control' };
export const DOES = { Roam: 'Run around', Follow: 'Follow my mouse', Stay: 'Stay' }; // what Kit does on the desktop
export const KEYS = { new: 'New chat', search: 'Search', side: 'Show or hide the sidebar', settings: 'Settings', stop: 'Stop everything' };
export const PARTS = { folders: 'Pinned chats', recents: 'Recent chats', account: 'Your name below', greeting: 'The greeting', note: 'The line under the message box' }; // what can be hidden, next to the pages
export const ALWAYS = ['control', 'settings', 'stop'];
export const RANGE = { size: [0.85, 1.35], round: [0, 1.6], width: [620, 1100], side: [220, 360], speed: [0.4, 2], glow: [0.3, 1.5], vol: [0, 100], kitSize: [0.6, 2] };
export const LOOK = {
  skin: 'graphite', acc: 'cyan', own: null, size: 1, density: 'normal', round: 1, width: 760, side: 272, font: 'standard', greeting: '', ai: 'Jarvis', pet: 'Kit',
  motion: 'Full', ribbon: true, speed: 1, glow: 1, sparks: true, sound: true, vol: 40, pack: 'Glass', mute: [], hide: [], order: Object.keys(NAV), ed: {}, looks: [], kit: true, does: 'Roam', kitSize: 1,
  keys: { new: 'Ctrl+N', search: 'Ctrl+K', side: 'Ctrl+B', settings: 'Ctrl+,', stop: 'Ctrl+.' },
};

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (hex) => { const [r, g, b] = parts(hex).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
// A colour he picks, moved towards white or black only as far as words in it can be read on this background.
export function readable(hex, back, least = 4.5) {
  const end = light(back) > 0.18 ? [0, 0, 0] : [255, 255, 255]; let now = hex;
  for (let k = 0; k <= 1 && contrast(now, back) < least; k += 0.05) now = `#${parts(hex).map((v, i) => Math.round(v + (end[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
  return now;
}
export const inkOn = (hex) => (light(hex) > 0.18 ? 'var(--night)' : 'var(--spark)'); // the words on a button of this colour
