// P4.5: what a page looks like to the model. Playwright's snapshot (an indented accessibility tree) becomes short lines:
// the main content first, menus and footers last, and a [ref] only on what can be clicked.
const SIDE = new Set(['navigation', 'banner', 'contentinfo', 'complementary', 'search']);
const CLICKABLE = new Set(['link', 'button', 'tab', 'menuitem', 'option', 'switch', 'checkbox', 'radio', 'treeitem']);

const unquote = (t) => { if (/^".*"$/s.test(t)) { try { return JSON.parse(t); } catch { return t.slice(1, -1); } } return t; };

// "- link "Docs" [ref=e4] [cursor=pointer]: text" -> { depth, role, name, ref, level, text }, or null.
function parseLine(line) {
  const m = /^(\s*)- (.*)$/.exec(line);
  if (!m) return null;
  const depth = m[1].length;
  const url = /^\/url: (.*)$/.exec(m[2]);
  if (url) return { depth, role: '/url', text: unquote(url[1]) };
  let body = m[2];
  if (/^'.*'(:.*)?$/.test(body)) body = body.replace(/^'(.*)'(:.*)?$/, (all, inner, tail = '') => inner.replace(/''/g, "'") + tail);
  const head = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"|\/.*?\/))?((?: \[[^\]]*\])*)(?::(?: (.*))?)?$/s.exec(body);
  if (!head) return { depth, role: 'text', text: body };
  const flags = head[3] ?? '';
  return {
    depth, role: head[1], name: head[2] ? unquote(head[2]) : '', text: head[4] ? unquote(head[4]) : '',
    ref: /\[ref=(\w+)\]/.exec(flags)?.[1], level: Number(/\[level=(\d)\]/.exec(flags)?.[1] ?? 0), clickable: /\[cursor=pointer\]/.test(flags),
  };
}

const clip = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
const squash = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

// -> { lines, refs }: lines of text, and refs: Map(ref -> the line it is shown on) for the approval card.
export function readSnapshot(yaml) {
  const main = [];
  const side = [];
  const refs = new Map();
  let sideDepth = -1; // inside a menu or footer until a line at this depth or less
  let skipDepth = -1; // below something whose name already says it all
  let last = null; // the clickable the next /url line belongs to
  for (const raw of String(yaml).split('\n')) {
    const n = parseLine(raw);
    if (!n) continue;
    if (sideDepth >= 0 && n.depth <= sideDepth) sideDepth = -1;
    if (sideDepth < 0 && SIDE.has(n.role)) sideDepth = n.depth;
    const out = sideDepth >= 0 ? side : main;
    if (n.role === '/url') {
      if (last && last.depth < n.depth) {
        if (n.text.startsWith('#')) { last.out[last.at] = null; refs.delete(last.ref); } // a jump inside this page
        else { last.out[last.at] += ` (${clip(n.text, 150)})`; refs.set(last.ref, last.out[last.at]); }
        last = null;
      }
      continue;
    }
    if (skipDepth >= 0 && n.depth > skipDepth && !CLICKABLE.has(n.role)) continue;
    skipDepth = -1;
    const said = squash([n.name, n.text].filter(Boolean).join(': '));
    if (n.ref && (CLICKABLE.has(n.role) || (n.clickable && said))) {
      out.push(`${n.role} "${clip(said, 200)}" [${n.ref}]`);
      refs.set(n.ref, out.at(-1));
      last = { ref: n.ref, depth: n.depth, out, at: out.length - 1 };
      if (said) skipDepth = n.depth;
      continue;
    }
    if (!said) continue;
    if (n.role === 'heading') out.push(`${'#'.repeat(n.level || 2)} ${said}`);
    else if (n.role === 'textbox' || n.role === 'searchbox' || n.role === 'combobox') out.push(`(input field: ${clip(said, 100)})`);
    else if (n.role === 'img') out.push(`(image: ${clip(said, 100)})`);
    else out.push(said);
    if (n.name && ['row', 'heading', 'cell', 'columnheader'].includes(n.role)) skipDepth = n.depth;
  }
  const lines = main.filter((l) => l !== null);
  const menus = side.filter((l) => l !== null);
  return { lines: menus.length ? [...lines, '--- menus and footer ---', ...menus] : lines, refs };
}

// The sections of a Playwright MCP answer. Only the first "### Page" counts, and only its first line: page titles and
// page text are written by the site and may imitate this format.
export function readAnswer(text) {
  const t = String(text);
  const page = /(?:^|\n)### Page\n- Page URL: ([^\n]*)(?:\n- Page Title: ([^\n]*))?/.exec(t);
  const beforePage = page ? t.slice(0, page.index + 1) : t;
  const tabs = /(?:^|\n)### Open tabs\n((?:- \d+:[^\n]*\n?)*)/.exec(beforePage)?.[1] ?? '';
  const afterPage = page ? t.slice(page.index) : t;
  const start = afterPage.indexOf('```yaml\n');
  const end = afterPage.lastIndexOf('\n```');
  const beforeSnapshot = start >= 0 ? afterPage.slice(0, start) : afterPage;
  return {
    url: page?.[1]?.trim() ?? null,
    title: page?.[2]?.trim() ?? '',
    tabs: tabs ? tabs.trim().split('\n').length : 1,
    dialog: /### Modal state\n[^\n]*browser_handle_dialog/.test(beforeSnapshot),
    fileChooser: /### Modal state\n[^\n]*browser_file_upload/.test(beforeSnapshot),
    snapshot: start >= 0 && end > start ? afterPage.slice(start + 8, end) : '',
  };
}
