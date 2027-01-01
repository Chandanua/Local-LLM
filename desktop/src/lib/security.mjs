// Decisions about what a window may navigate to, open, or ask permission for.
import { APP_ORIGIN } from './proxy.mjs';

// url is one of our own pages: app://jarvis/..., or (development only) the Vite dev server origin.
export function isOwnUrl(url, devOrigin = null) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.origin === 'null') return u.protocol === 'app:' && u.host === 'jarvis'; // standard custom schemes can report an opaque origin
  return u.origin === APP_ORIGIN || (devOrigin !== null && u.origin === devOrigin);
}

// A link the person clicked may open in the normal browser only if it is a plain web address.
export function safeExternalUrl(url) {
  if (typeof url !== 'string' || url.length > 2048) return null;
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  return u.href;
}

// Only the microphone, only for our own pages, never the camera or the screen.
export function allowPermission(permission, details, devOrigin = null) {
  if (permission !== 'media') return false;
  if (!isOwnUrl(details?.requestingUrl ?? details?.securityOrigin ?? '', devOrigin)) return false;
  const types = details?.mediaTypes;
  return Array.isArray(types) ? types.length > 0 && types.every((t) => t === 'audio') : true;
}

// The colours for Windows' own buttons in the title row: two plain #rrggbb or nothing.
export function titleColours(wish) {
  const hex = (x) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
  return hex(wish?.back) && hex(wish?.ink) ? { color: wish.back, symbolColor: wish.ink } : null;
}

// Hotkey text Electron accepts, kept strict because it comes from a settings file.
export const validHotkey = (text) => typeof text === 'string'
  && /^(?:(?:Ctrl|Control|Alt|Shift|Super|CommandOrControl|CmdOrCtrl)\+){1,3}(?:[A-Za-z0-9]|F(?:[1-9]|1\d|2[0-4])|Space|Tab|Enter|Backspace|Up|Down|Left|Right|Home|End|PageUp|PageDown)$/.test(text);
