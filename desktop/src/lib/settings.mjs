// desktop.json in the app's data folder: { backendDir?, hotkey? }. Anything else, or a wrong type, is ignored.
import fs from 'node:fs';
import { validHotkey } from './security.mjs';

export function sanitizeSettings(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    if (typeof raw.backendDir === 'string' && raw.backendDir.length > 0 && raw.backendDir.length < 500) out.backendDir = raw.backendDir;
    if (validHotkey(raw.hotkey)) out.hotkey = raw.hotkey;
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
