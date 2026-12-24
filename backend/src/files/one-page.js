// A web page that is handed over stands alone (MASTER I 3.7): its own style, scripts and small pictures go into the one file, so it opens with a double click wherever it lies.
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from '../permissions/secret-names.js';

const MAX_PAGE = 2 * 1024 * 1024; const MAX_TEXT = 1024 * 1024; const MAX_PICTURE = 1.5 * 1024 * 1024; const MAX_ALL = 8 * 1024 * 1024;
const PICTURE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag); return m ? m[1] ?? m[2] ?? m[3] : null; };
const away = (ref) => /^(?:[a-z][a-z0-9+.-]*:|[/#])/i.test(ref.trim());

// file: the page in the work folder, root: the work folder. -> { html, took: [names that are in it now], left: [names it still needs beside it] }, or null: it needs nothing
export function onePage(file, root) {
  if (!/\.html?$/i.test(file)) return null;
  const load = (ref, from, max) => { // -> { full, data } of a plain file inside the work folder
    try {
      const full = path.resolve(from, decodeURIComponent(ref.trim().split(/[?#]/)[0])); const rel = path.relative(root, full); const s = fs.lstatSync(full);
      return !rel || rel.startsWith('..') || path.isAbsolute(rel) || isSecretPath(rel) || !s.isFile() ? null : s.size > max ? { full } : { full, data: fs.readFileSync(full) };
    } catch { return null; }
  };
  let src; try { const s = fs.lstatSync(file); if (!s.isFile() || s.size > MAX_PAGE) return null; src = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const dir = path.dirname(file); const took = new Set(); const left = new Set(); let total = 0; const nameOf = (full) => path.relative(dir, full).split(path.sep).join('/');
  const picture = (ref, from) => {
    const type = PICTURE[path.extname(ref.split(/[?#]/)[0]).toLowerCase()]; const f = type && !away(ref) ? load(ref, from, MAX_PICTURE) : null; if (!f) return null;
    if (!f.data || total + f.data.length > MAX_ALL) { left.add(nameOf(f.full)); return from === dir ? null : nameOf(f.full); }
    total += f.data.length; took.add(nameOf(f.full)); return `data:${type};base64,${f.data.toString('base64')}`;
  };
  const late = [];
  let html = src.replace(/<link\b[^<>]*>/gi, (tag) => {
    const href = attr(tag, 'href'); if (!/\bstylesheet\b/i.test(attr(tag, 'rel') ?? '') || !href || away(href)) return tag;
    const f = load(href, dir, MAX_TEXT); if (!f) return tag; const css = f.data?.toString('utf8'); if (!css || /<\/style/i.test(css) || /@import\b/i.test(css)) { left.add(nameOf(f.full)); return tag; }
    took.add(nameOf(f.full)); const media = attr(tag, 'media');
    return `<style${media ? ` media="${media}"` : ''}>\n${css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, q, ref) => { const to = away(ref) ? null : picture(ref, path.dirname(f.full)); return to ? `url("${to}")` : whole; }).trim()}\n</style>`;
  });
  html = html.replace(/<script\b([^<>]*)>\s*<\/script\s*>/gi, (tag, more) => {
    const ref = attr(` ${more}`, 'src'); if (!ref || away(ref)) return tag; const f = load(ref, dir, MAX_TEXT); if (!f) return tag;
    const js = f.data?.toString('utf8'); const module = /module/i.test(attr(` ${more}`, 'type') ?? '');
    if (js === undefined || !/\.m?js$/i.test(f.full) || (module && /^\s*(?:import|export)\b/m.test(js))) { left.add(nameOf(f.full)); return tag; }
    took.add(nameOf(f.full)); const text = `<script${module ? ' type="module"' : ''}>\n${js.trim().replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')}\n</script>`;
    if (!module && /\s(?:defer|async)\b/i.test(` ${more}`)) { late.push(text); return ''; } // it waited for the page: now it stands at its end
    return text;
  });
  if (late.length) { const at = html.toLowerCase().lastIndexOf('</body'); html = at < 0 ? `${html}\n${late.join('\n')}\n` : `${html.slice(0, at)}${late.join('\n')}\n${html.slice(at)}`; }
  html = html.replace(/(<img\b[^<>]*?\ssrc\s*=\s*)(?:"([^"<>]*)"|'([^'<>]*)')/gi, (whole, before, a, b) => { const to = picture(a ?? b, dir); return to ? `${before}"${to}"` : whole; });
  return took.size || left.size ? { html, took: [...took], left: [...left] } : null;
}
