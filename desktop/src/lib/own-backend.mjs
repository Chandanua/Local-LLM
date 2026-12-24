// The app in desktop/dist-next carries a backend of its own (scripts/pack-next.mjs), so work in the project folder cannot break it. The settings file with
// the token stays in the project folder: made-from.json, written when the app was packed, says where that is.
import path from 'node:path';

// -> { dir, source, envFile } or null (an app without a backend of its own, or the app started from the project folder)
export function ownBackend(resources, { exists, read }) {
  const dir = path.join(resources ?? '', 'backend');
  if (!resources || !exists(path.join(dir, 'server.js'))) return null;
  let source = null;
  try { source = JSON.parse(read(path.join(resources, 'made-from.json'))).source; } catch { /* no note: it is told below */ }
  if (typeof source !== 'string' || !path.isAbsolute(source)) return { dir, source: null, envFile: path.join(dir, '.env') };
  return { dir, source, envFile: path.join(source, 'backend', '.env') };
}
