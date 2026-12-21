// What the app:// protocol may pass on to the backend, and what it adds on the way. The API token is added here, in the main
// process, and nowhere else: the page never sees it, never sends it, and cannot read it back.
export const APP_ORIGIN = 'app://jarvis';

// Only these methods and only paths under /api/ (exact lower case; the backend router is case-blind, so a looser test could hide a path).
export const FORWARD_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
// /api/desktop/ is the backend's line to this app (the screen capture): the page may never use it, in any spelling.
const decoded = (p) => { try { return decodeURIComponent(p); } catch { return p; } };
const isDesktopOnly = (p) => [p, decoded(p), decoded(decoded(p))].some((v) => /^\/+api\/+desktop(\/|$)/i.test(v));
export const isApiPath = (pathname) => typeof pathname === 'string' && pathname.startsWith('/api/') && !pathname.includes('\0') && !/(^|\/)\.\.(\/|$)/.test(pathname) && !isDesktopOnly(pathname);

export const proxyTarget = (port, pathname, search = '') => `http://127.0.0.1:${port}${pathname}${search}`;

// Request headers the backend needs. Everything else (Origin, Referer, Cookie, Host, anything the page invents) is dropped.
const PASS = ['content-type', 'accept', 'accept-language', 'cache-control', 'last-event-id', 'x-request-id'];
export function forwardHeaders(incoming, token) {
  const out = {};
  for (const name of PASS) {
    const v = incoming?.get?.(name);
    if (v) out[name] = v;
  }
  out.authorization = `Bearer ${token}`;
  return out;
}

// The page may load scripts, styles, images and fetch only from itself. WebAssembly (the voice detector) needs 'wasm-unsafe-eval';
// the microphone code uses blob: workers and audio.
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
