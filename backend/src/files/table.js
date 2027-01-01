// The cells of a CSV or the first sheet of an Excel file, only to look at (the panel beside the chat, MASTER I 4.7). No formula is worked out: a cell shows the value
// Excel saved, or the formula itself when nobody has opened the file in Excel yet.
import { zipNames, zipText } from '../honesty/done-means.js';

export const ROWS = 300; export const COLUMNS = 40;
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&(lt|gt|quot|apos|amp);/g, (_, x) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[x]);
const cut = (rows, all = rows.length) => ({ rows: rows.slice(0, ROWS).map((r) => r.slice(0, COLUMNS)), ...(all > ROWS || rows.some((r) => r.length > COLUMNS) ? { cut: true } : {}) });

export function fromCsv(text) {
  const first = text.split('\n', 1)[0]; const sep = ['\t', ';', ','].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [[]]; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length && rows.length <= ROWS + 1; i += 1) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell);
  return cut(rows.filter((r) => r.some((x) => x.trim())));
}

const column = (ref) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const two = (n) => String(n).padStart(2, '0');
// Excel counts days from 30 December 1899
const date = (n) => { const d = new Date(Math.round((n - 25569) * 86400) * 1000); const day = `${two(d.getUTCDate())}-${two(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`; const time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; return n < 1 ? time : n % 1 ? `${day} ${time}` : day; };

// -> { rows, cut?, more? (the names of the other sheets) } or null when it is no Excel file
export function fromXlsx(buf) {
  const names = zipNames(buf) ?? []; const sheets = names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1])); if (!sheets.length) return null;
  const part = (n) => (names.includes(n) ? zipText(buf, n) ?? '' : '');
  const shared = (part('xl/sharedStrings.xml').match(/<si>[\s\S]*?<\/si>|<si\/>/g) ?? []).map((s) => plain((s.match(/<t[ >][\s\S]*?<\/t>/g) ?? []).join('')));
  const styles = part('xl/styles.xml'); const own = new Map([...styles.matchAll(/<numFmt [^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map((m) => [Number(m[1]), m[2]]));
  const isDate = ((/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? '').match(/<xf [^>]*>/g) ?? []).map((x) => { const id = Number(/numFmtId="(\d+)"/.exec(x)?.[1] ?? 0); return (id >= 14 && id <= 22) || /[dy]|h:m/i.test((own.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]/g, '')); });
  const all = part(sheets[0]).match(/<row[ >][\s\S]*?<\/row>/g) ?? [];
  const rows = all.slice(0, ROWS + 1).map((row) => {
    const out = [];
    for (const [, head, inside = ''] of row.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = column(/r="([A-Z]+\d+)"/.exec(head)?.[1] ?? `A${out.length}`); if (at < 0 || at > COLUMNS) continue;
      const type = /t="(\w+)"/.exec(head)?.[1]; const v = /<v>([\s\S]*?)<\/v>/.exec(inside)?.[1]; const f = /<f[^>]*>([\s\S]*?)<\/f>/.exec(inside)?.[1];
      while (out.length < at) out.push('');
      out[at] = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? plain((inside.match(/<t[ >][\s\S]*?<\/t>/g) ?? []).join('')) : v === undefined || v === '' ? (f ? `=${plain(f)}` : '')
        : type === 'b' ? (v === '1' ? 'Yes' : 'No') : type === 'str' || type === 'e' ? plain(v) : isDate[Number(/s="(\d+)"/.exec(head)?.[1] ?? -1)] ? date(Number(v)) : String(Number(Number(v).toPrecision(12)));
    }
    return out;
  });
  while (rows.length && !rows.at(-1).some(Boolean)) rows.pop();
  const others = [...part('xl/workbook.xml').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => plain(m[1])).slice(1);
  return { ...cut(rows, all.length), ...(others.length ? { more: others } : {}) };
}
