// desktop.json in the app's data folder: { backendDir?, hotkey?, dictate? }. Anything else, or a wrong type, is ignored.
import fs from 'node:fs';
import { DICTATE_KEYS } from './dictate.mjs';
import { SELECT_KEYS } from './selected.mjs';
import { validHotkey } from './security.mjs';

export function sanitizeSettings(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    if (typeof raw.backendDir === 'string' && raw.backendDir.length > 0 && raw.backendDir.length < 500) out.backendDir = raw.backendDir;
    if (validHotkey(raw.hotkey)) out.hotkey = raw.hotkey;
    if (DICTATE_KEYS.includes(raw.dictate)) out.dictate = raw.dictate; // '' = off
    if (SELECT_KEYS.includes(raw.help)) out.help = raw.help;
  }
  return out;
}
export function loadSettings(file, readFile = fs.readFileSync) {
  try {
    return sanitizeSettings(JSON.parse(readFile(file, 'utf8')));
  } catch {
    return {};
  }
}
export function saveSettings(file, settings, writeFile = fs.writeFileSync) {
  writeFile(file, JSON.stringify(sanitizeSettings(settings), null, 2));
}
