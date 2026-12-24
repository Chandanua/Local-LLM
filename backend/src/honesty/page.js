// A small web page, read by code before it reaches him (MASTER I 3.2; exam job 14): what surely does not work in it. No browser, that would need the memory the model has.
// Only what is certain is named; where it cannot be told by reading (parts from the internet, a project with a build, a template) nothing is.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const MAX = 200_000; const MANY = 300; // a page he asked for is small; more tags than that and it is left alone
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const attrsOf = (raw) => Object.fromEntries([...raw.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '']));
const words = (html) => html.replace(/<[^<>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (t, n = 40) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const read = (p) => { try { const s = fs.lstatSync(p); return s.isFile() && s.size <= MAX ? fs.readFileSync(p, 'utf8') : null; } catch { return null; } };
const isPage = (p) => /\.html?$/i.test(p);

// Takes <tag>…</tag> out of the page (blanks stay, so every place keeps its number). -> { html, list: [{ attrs, text, at }] }
function takeOut(html, tag) {
  const open = new RegExp(`<${tag}(?=[\\s>/])`, 'gi'); const low = html.toLowerCase(); const list = []; let out = ''; let at = 0;
  for (let m = open.exec(html); m && list.length < MANY; m = open.exec(html)) {
    const body = html.indexOf('>', m.index) + 1; if (!body) break;
    const close = low.indexOf(`</${tag}`, body); const end = close < 0 ? html.length : close; const after = close < 0 ? html.length : html.indexOf('>', close) + 1 || html.length;
    list.push({ attrs: attrsOf(html.slice(m.index + tag.length + 1, body - 1)), text: html.slice(body, end), at: m.index }); out += html.slice(at, m.index) + ' '.repeat(after - m.index); at = after; open.lastIndex = after;
  }
  return { html: out + html.slice(at), list };
}
function withoutComments(html) {
  let out = ''; let at = 0;
  for (let m = html.indexOf('<!--'); m >= 0; m = html.indexOf('<!--', at)) { const end = html.indexOf('-->', m + 4); if (end < 0) break; out += html.slice(at, m) + ' '.repeat(end + 3 - m); at = end + 3; }
  return out + html.slice(at);
}
// the script with blanks where words in quotes and notes stand (every place keeps its number), or null when that cannot be told
function withoutWords(code) {
  let out = ''; let quote = '';
  for (let i = 0; i < code.length; i += 1) {
    const c = code[i]; const blank = c === '\n' ? '\n' : ' ';
    if (quote) {
      if (c === '\\' && quote.length === 1) { out += '  '; i += 1; continue; }
      if (quote === '//' ? c === '\n' : code.startsWith(quote, i)) { if (quote === '*/') { out += ' '; i += 1; } quote = ''; }
      out += blank;
    } else if (c === '"' || c === "'" || c === '`') { quote = c; out += ' '; } else if (code.startsWith('//', i)) { quote = '//'; out += ' '; } else if (code.startsWith('/*', i)) { quote = '*/'; out += '  '; i += 1; } else out += c;
  }
  return quote && quote !== '//' ? null : out.slice(0, code.length).padEnd(code.length);
}
// What of a script runs at once, while the page is still being read, and what only later, when something calls it. -> (place) => true: at once. null: it cannot be told
function atOnce(code) {
  const t = withoutWords(code); if (t === null || t.length > 60_000) return null;
  const pair = new Map(); const open = []; // each bracket and its partner
  for (let i = 0; i < t.length; i += 1) { if ('({['.includes(t[i])) open.push(i); else if (')}]'.includes(t[i])) { const o = open.pop(); if (o === undefined) return null; pair.set(o, i); pair.set(i, o); } }
  if (open.length) return null;
  const bodies = []; const nameBefore = (at) => /([\w$]+)\s*[=:]\s*(?:async\s*)?$/.exec(t.slice(Math.max(0, at - 80), at))?.[1] ?? null;
  const add = (from, to, name) => bodies.push({ from, to, name, now: /^\s*\)?\s*\(/.test(t.slice(to + 1, to + 20)) }); // (function () { … })()
  for (const m of t.matchAll(/=>\s*(\{)?/g)) {
    const from = m.index + 2; const head = t.slice(0, m.index).trimEnd(); const start = head.endsWith(')') ? pair.get(head.length - 1) : head.search(/[\w$]+$/);
    let to = m[1] ? pair.get(m.index + m[0].length - 1) : from; if (!m[1]) while (to < t.length && !/[,;)\]}]/.test(t[to])) to = '({['.includes(t[to]) ? pair.get(to) + 1 : to + 1;
    add(from, to, nameBefore(start));
  }
  for (const m of t.matchAll(/([\w$]+)?\s*\(/g)) { // function name(…) {, name(…) { in an object or a class; not if (…) {
    const close = pair.get(m.index + m[0].length - 1); const brace = /^\s*\{/.exec(t.slice(close + 1, close + 40)); if (!brace || /^(?:if|for|while|switch|catch|with)$/.test(m[1] ?? '')) continue;
    const from = close + brace[0].length; add(from, pair.get(from), m[1] && m[1] !== 'function' ? m[1] : nameBefore(t.lastIndexOf('function', m.index + 8)));
  }
  const runs = (at) => bodies.every((b) => b.now || at <= b.from || at >= b.to);
  for (let again = true, n = 0; again && n < 10; n += 1) { // a function that is called at once runs at once
    again = false;
    for (const b of bodies) {
      if (b.now || !b.name) continue;
      b.now = [...t.matchAll(new RegExp(`(?<![\\w$.])${esc(b.name)}\\s*\\(`, 'g'))].some((m) => !/\bfunction\s*\*?\s*$/.test(t.slice(Math.max(0, m.index - 12), m.index)) && !/^\s*\{/.test(t.slice(pair.get(m.index + m[0].length - 1) + 1)) && runs(m.index)); again ||= b.now;
    }
  }
  return (at) => t[at] !== ' ' && runs(at);
}

const JS = /^(?:|module|text\/javascript|application\/javascript|text\/ecmascript)$/i;
const LISTENS = /addEventListener\s*\(|\bon(?:click|pointer\w+|mouse\w+|touch\w+|change|input|submit|key\w+)\b|\.(?:on|click|bind)\s*\(/i;
// one listener for many, or things found by where they stand: reading alone cannot tell which button is meant
const FOR_MANY = /(?:document|body|window|documentElement)\s*\.\s*(?:addEventListener\s*\(\s*['"`](?:click|pointer|mouse|touch)|onclick)|\b(?:closest|matches)\s*\(|\.target\b|\bdataset\b|\.children\b|childNodes|Sibling\b|ElementChild\b|getElementsByTagName|querySelector(?:All)?\s*\(\s*['"`][^'"`]*[*>+~]|['"`][^'"`\n]*\bbutton\b/;
const GLOBAL = /^(?:alert|confirm|prompt|print|open|close|focus|blur|stop|scroll\w*|fetch|set(?:Timeout|Interval)|requestAnimationFrame|if|for|while|switch|return|void|function|eval|event|this|window|document|location|history|navigator|console|localStorage|sessionStorage)$/;
const LOOK = /\bdark|\blight|\bnight|\btheme|\bmode\b/i;

// -> [{ him: what he would notice, fix: what to do about it }]. file: the page; root: nothing outside this folder is read; before: the page as he gave it
export function pageFaults(file, { root = path.dirname(file), before = null } = {}) {
  const raw = read(file); if (!raw || !/<\w/.test(raw) || /\{\{|\{%|<%|<\?php/.test(raw) || (raw.match(/<(?:button|input)\b/gi) ?? []).length > MANY) return [];
  const dir = path.dirname(file); const faults = []; const say = (him, fix) => { if (!faults.some((f) => f.him === him)) faults.push({ him, fix }); };
  const away = (ref) => /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(ref.trim());
  const near = (ref) => { let p; try { p = path.resolve(dir, decodeURIComponent(ref.trim().split(/[?#]/)[0])); } catch { return null; } const rel = path.relative(root, p); return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? p : null; };
  const missing = (ref) => { const p = ref && !away(ref) && !ref.trim().startsWith('#') ? near(ref) : null; if (p && !fs.existsSync(p) && !before?.includes(ref)) say(`${ref.trim().split(/[?#]/)[0]} is missing`, 'write that file, or take the line with it out'); };

  const noNotes = withoutComments(raw); const s = takeOut(noNotes, 'script'); const t = takeOut(s.html, 'style'); const { html } = t; let outside = false; let outsideStyle = false;
  let style = t.list.map((x) => x.text).join('\n');
  for (const m of html.matchAll(/<link\b([^<>]*)>/gi)) {
    const a = attrsOf(m[1]); if (!/\bstylesheet\b/i.test(a.rel ?? '') || !a.href) continue;
    missing(a.href); const p = away(a.href) ? null : near(a.href); const text = p && /\.css$/i.test(p) ? read(p) : null; if (text === null) outsideStyle = true; else style += `\n${text}`;
  }
  if (/@import\b/.test(style)) outsideStyle = true;
  const scripts = [];
  for (const x of s.list) {
    const { src, type = '' } = x.attrs;
    if (src === undefined) { if (JS.test(type)) scripts.push({ text: x.text, at: x.at, late: /module/i.test(type), module: /module/i.test(type), own: true }); else if (!/json|template|text\/plain|importmap/i.test(type)) outside = true; continue; }
    missing(src); const p = away(src) ? null : near(src); const text = p && /\.m?js$/i.test(p) ? read(p) : null;
    if (text === null) outside = true; else scripts.push({ text, at: x.at, late: 'defer' in x.attrs || 'async' in x.attrs || /module/i.test(type), module: /module/i.test(type), own: false });
  }
  for (const m of html.matchAll(/<img\b([^<>]*)>/gi)) missing(attrsOf(m[1]).src ?? '');

  const code = scripts.map((x) => x.text).join('\n;\n'); if (/^\s*import\b|\bimport\s*\(/m.test(code)) outside = true;
  for (const x of scripts) {
    if (x.module) continue; // (a module cannot be read by vm.Script)
    try { new vm.Script(x.text); } catch (err) { say(`the script has a mistake: ${cut(String(err.message), 80)}`, 'nothing of this script runs like that: repair it'); }
  }
  if (faults.some((f) => f.him.startsWith('the script has')) || outside) return faults;

  const ids = [...html.matchAll(/\sid\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)'|([^\s"'<>]+))/gi)].map((m) => ({ id: m[1] ?? m[2] ?? m[3], at: m.index }));
  const inside = (tag, at) => { const up = html.slice(0, at).toLowerCase(); return up.lastIndexOf(`<${tag}`) > up.lastIndexOf(`</${tag}`); };

  // ---- what he can press
  const buttons = [...html.matchAll(/<button(?=[\s>])([^<>]*)>/gi)].map((m) => { const from = m.index + m[0].length; const end = html.toLowerCase().indexOf('</button', from); return { a: attrsOf(m[1]), at: m.index, text: words(html.slice(from, end < 0 ? from : Math.min(end, from + 400))) }; });
  for (const m of html.matchAll(/<input\b([^<>]*)>/gi)) { const a = attrsOf(m[1]); if (/^button$/i.test(a.type ?? '')) buttons.push({ a, at: m.index, text: a.value ?? '' }); }
  for (const b of buttons) {
    const name = cut(b.text || b.a['aria-label'] || b.a.title || b.a.id || 'without a name'); const call = /^\s*(?:return\s+)?([A-Za-z_$][\w$]*)\s*\(/.exec(b.a.onclick ?? '')?.[1];
    if (call && !GLOBAL.test(call) && !new RegExp(`(?<![\\w$])${esc(call)}(?![\\w$])`).test(code)) { say(`the button “${name}” calls ${call}(), and there is no such function`, `write the function ${call} into a <script> of the page`); continue; }
    if (Object.keys(b.a).some((k) => /^(?:on\w+|popovertarget|command|commandfor|form|formaction|disabled)$/.test(k)) || inside('a', b.at) || inside('label', b.at) || (inside('form', b.at) && !/^button$/i.test(b.a.type ?? ''))) continue;
    const names = [b.a.id, b.a.name, ...(b.a.class ?? '').split(/\s+/), ...Object.keys(b.a).filter((k) => k.startsWith('data-'))].filter(Boolean);
    if (code.trim() && LISTENS.test(code) && (FOR_MANY.test(code) || names.some((x) => new RegExp(`(?<![\\w-])${esc(x)}(?![\\w-])`).test(code)))) continue;
    const look = LOOK.test(name) ? /\.((?:dark|night|light)[\w-]*)/i.exec(style)?.[1] : null;
    say(`the button “${name}” does nothing when it is clicked`, `Write what it does: ${b.a.id ? '' : 'give it an id, then '}put this before </body>: <script>document.getElementById('${b.a.id || 'my-button'}').addEventListener('click', () => ${look ? `document.body.classList.toggle('${look}')` : '{ /* what happens */ }'});</script>`);
  }

  // ---- what the scripts look for
  const made = new Set([...code.matchAll(/\bid\s*=\s*\\?['"`]?([\w-]+)|setAttribute\(\s*['"]id['"]\s*,\s*['"`]([\w-]+)/g)].map((m) => m[1] ?? m[2]));
  let alone = true; try { alone = fs.readdirSync(dir).filter(isPage).length < 2; } catch { /* the page is all there is */ }
  const starts = html.search(/<body(?=[\s>])/i); const first = starts >= 0 ? starts : html.search(/<(?!\/|!|(?:html|head|meta|title|link|base|noscript|template)(?=[\s>]))[a-z]/i); // nobody wrote <body>: it begins with the first thing on the page
  for (const x of scripts) {
    const now = x.late || /\breadyState\b/.test(x.text) ? null : atOnce(x.text);
    // before the body is there, every look at the page gives nothing, and the next step on it is an error
    const early = now && (first < 0 || x.at < first) && !/\bif\s*\(\s*!?\s*document\.body\b|\bdocument\.body\s*(?:&&|\|\|)/.test(x.text)
      && [...x.text.matchAll(/\bdocument\s*\.\s*(?:body\s*[.[]|(?:querySelector\(\s*['"`](?!(?:html|:root|head|meta|link|style|title|script)\b)[^'"`]*['"`]\s*\)|getElementsBy\w+\([^()]*\)\s*\[\s*\d+\s*\])\s*\.(?!\s*\?))/g)].some((m) => now(m.index));
    if (early) { say('the script uses the page before it is there, so it stops with an error', 'take this <script> out of the <head> and put it at the end, right before </body>'); continue; }
    for (const m of [...x.text.matchAll(/getElementById\(\s*['"`]([\w-]+)['"`]\s*\)/g)].slice(0, MANY)) {
      const [, id] = m; const there = ids.filter((e) => e.id === id); if (made.has(id)) continue;
      if (!there.length) { if (x.own || alone) say(`the script looks for “${id}”, which is not on the page`, `use the id that is really there${ids.length ? ` (${ids.slice(0, 6).map((e) => e.id).join(', ')})` : ''}, or give the element this one`); continue; }
      if (there.length > 1) say(`“${id}” is there twice`, 'an id may stand on one element only: take the second one out');
      if (there[0].at > x.at && now?.(m.index)) say(`the script runs before “${id}” is there, so it does nothing`, 'put the <script> at the end, right before </body>');
    }
  }

  // ---- he asked for a switch, and the page has the other look before anybody has touched it
  if (before !== null) {
    const looks = new Set([...code.matchAll(/classList\.toggle\(\s*['"`]([\w-]+)['"`]/g)].map((m) => m[1]).filter((c) => LOOK.test(c)));
    const onIt = (page, name) => ['body', 'html'].find((tag) => (attrsOf(new RegExp(`<${tag}(?=[\\s>])([^<>]*)>`, 'i').exec(page)?.[1] ?? '').class ?? '').split(/\s+/).includes(name));
    for (const name of looks) { const tag = onIt(noNotes, name); if (tag && !onIt(before, name)) say(`the page starts with the look “${name}”, before he has clicked anything`, `take class="${name}" out of <${tag}>: the button switches it on`); }
  }

  // ---- a look that is switched on and does not exist
  if (/classList\.toggle\(\s*[^"'`\s)][^,)]*[=!]==?/.test(code)) say('the switch for the look has no name, so nothing changes', 'classList.toggle needs the name of the class first: classList.toggle("dark", saved === "dark")');
  if (!outsideStyle) {
    const rest = `${style}\n${code.replace(/classList\.\w+\([^)]*\)/g, '')}`; const nothing = (what, fix) => say(`the script switches “${what}” on, but no style belongs to it, so nothing changes`, fix);
    for (const m of [...code.matchAll(/(?:(documentElement|body)\.)?classList\.(?:add|toggle)\(\s*['"`]([\w-]+)['"`]/g)].slice(0, MANY)) {
      const at = [...rest.matchAll(new RegExp(`([\\w:]*)\\.${esc(m[2])}(?![\\w-])`, 'g'))].map((x) => x[1].toLowerCase()); const wrong = m[1] === 'body' ? /^(?:html|:root)$/ : m[1] ? /^body$/ : null;
      if (!at.length || (wrong && at.every((x) => wrong.test(x)))) nothing(m[2], `add a style for it, like ${m[1] === 'documentElement' ? 'html' : m[1] ?? ''}.${m[2]} { background: #111; color: #eee; }`);
    }
    for (const m of code.matchAll(/setAttribute\(\s*['"`](data-(?:bs-)?(?:theme|mode))['"`]|dataset\.(theme|mode)\s*=/g)) { const name = m[1] ?? `data-${m[2]}`; if (!rest.includes(`[${name}`)) nothing(name, `add a style for it, like [${name}="dark"] body { background: #111; color: #eee; }`); }
  }
  return faults;
}

// ---- the same as a point of "done" (done-means.js). original(file): the page as he gave it, or null. What was wrong in it before is not this job's fault.
const ABOUT = /\b(?:web ?(?:page|site|app)s?|homepage|landing page|html|index\.htm|(?:this|the|my|a|one)[- ](?:\w+ )?page|buttons?|browser game)\b/i;
const PRESSED = /\b(?:buttons?|toggles?|switch(?:es)?|(?:dark|light|night) mode|calculators?|games?|quiz(?:zes)?|counters?|timers?|stop ?watch|tabs|menus?|sliders?|web ?apps?|to-?do list|converter)\b/i;
export const PAGE_WRONG = 'the page does not work yet: ';
export function pagesWork(wish, original = () => null) {
  const all = (files) => files.filter((f) => isPage(f.path)).slice(0, 10).flatMap((f) => {
    const his = original(f.path); const before = his ? read(his) : null; const old = new Set(his ? pageFaults(his).map((x) => x.him) : []);
    return pageFaults(f.path, { before }).filter((x) => !old.has(x.him)).map((x) => ({ name: path.basename(f.path), ...x }));
  });
  return {
    text: ABOUT.test(wish) || PRESSED.test(wish) ? 'what he can press on the page really does something' : null, file: true, ...(PRESSED.test(wish) ? {} : { soft: true }),
    check: ({ files }) => { const list = all(files).slice(0, 3); return list.length ? `${PAGE_WRONG}${list.map((x) => `${x.name}: ${x.him}. ${x.fix[0].toUpperCase()}${x.fix.slice(1)}`).join('; ')}` : ''; },
    wrong: ({ files }) => all(files).slice(0, 2).map((x) => `in ${x.name} ${x.him}`),
  };
}
