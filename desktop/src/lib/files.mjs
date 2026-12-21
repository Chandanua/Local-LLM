// Serving the built frontend from a folder: which file a URL path means, and which content type it gets.
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
export const mimeOf = (file) => TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';

// URL path -> absolute file inside root, or null when the path tries to leave it (or is not a real path at all).
export function resolveStatic(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(String(urlPath ?? '/'));
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\') || /(^|\/)\.\.(\/|$)/.test(decoded)) return null;
  const rel = decoded === '/' || decoded === '' ? '/index.html' : decoded;
  const base = path.resolve(root);
  const file = path.resolve(base, `.${rel}`);
  if (file !== base && !file.startsWith(base + path.sep)) return null;
  return file;
}
