// A page or a program that was made with somebody else's skill: can it reach the internet when he opens or runs it? The work box has no internet, but his browser and his Python
// have. Code reads the file, no brain is asked. -> 'yes' | 'unsure' (it cannot be ruled out: dynamic, hidden, unknown, too big, not readable) | null (nothing found).
// It fails on the careful side. What it cannot do: prove that a clever hiding place is empty. A plain link that he has to click himself is not counted.
import fs from 'node:fs';
import path from 'node:path';
import { readZip } from '../teach/zip.js';
import { fileShown, shown } from '../teach/outside.js';

const MOST = 10 * 1024 * 1024; const RANK = { yes: 2, unsure: 1 }; const worse = (a, b) => ((RANK[a] ?? 0) >= (RANK[b] ?? 0) ? a : b) ?? null;
const SCHEME = '(?:(?:https?|wss?|ftp):|file:\\/\\/(?:[^/]|\\/\\/)|\\/\\/)';
const AWAY = new RegExp(`^${SCHEME}`, 'i'); const AWAY_IN = new RegExp(`(?:^|[\\s,;='"(])${SCHEME}[^\\s]`, 'i');
const NAMED = { colon: ':', sol: '/', bsol: '\\', tab: '\t', newline: '\n', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', lpar: '(', rpar: ')', period: '.', equals: '=', num: '#', comma: ',', semi: ';', quest: '?', lowbar: '_', lsqb: '[', rsqb: ']', plus: '+', grave: '`' };
const char = (n) => { try { return String.fromCodePoint(n); } catch { return ' '; } };
const plain = (t) => (t.includes('&') ? t.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]{2,7})(?=;));?/gi, (m, hex, dec, name) => (hex ? char(parseInt(hex, 16)) : dec ? char(Number(dec)) : NAMED[name.toLowerCase()] ?? m)) : t);
const address = (v) => v.replace(/[\t\n\r]/g, '').replace(/^[\0- ]+/, '').replace(/\\/g, '/'); // as a browser reads it
const isAway = (v) => AWAY.test(address(v));

// ---- style
function ofStyle(text) {
  const t = text.replace(/\\(?:([\da-f]{1,6})\s?|(\r?\n)|([^\n]))/gi, (m, hex, line, c) => (hex ? char(parseInt(hex, 16)) : line ? '' : c)).replace(/[\t\n\r\f]/g, '').replace(/\\/g, '/');
  return new RegExp(`url\\(\\s*["']?\\s*${SCHEME}|(?:@import|image-set\\(|\\bsrc\\()[^;{}]{0,500}?${SCHEME}`, 'i').test(t) ? 'yes' : null;
}

// ---- scripts
const NODE_IN = new Set(['fs', 'fs/promises', 'path', 'os', 'util', 'readline', 'readline/promises', 'url', 'querystring', 'crypto', 'zlib', 'events', 'assert', 'stream', 'buffer', 'string_decoder', 'timers', 'timers/promises', 'perf_hooks', 'test']);
const NODE_OUT = /^(?:https?|http2|net|dgram|tls|dns|undici|axios|got|ws|node-fetch|request|superagent|express|koa|fastify|socket\.io.*|nodemailer|puppeteer.*|playwright.*)(?:\/|$)/;
const ofModule = (name) => { const n = name.replace(/^node:/, ''); return isAway(name) || NODE_OUT.test(n) ? 'yes' : /^\.{0,2}\//.test(n) || NODE_IN.has(n) ? null : 'unsure'; };
const SAFE_VALUE = /^(?:(?:window\s*\.\s*)?URL\s*\.\s*createObjectURL\s*\(|[\w$.]{1,80}\.\s*toDataURL\s*\(|(?:[\w$]{1,40}\s*\.\s*){1,4}result\b|null\b|undefined\b)/;
function ofScript(text, { links = false } = {}) {
  // as the browser reads it: \u0066etch is fetch, 'fe' + 'tch' is put together, and x['src'] is x.src
  const s = text.replace(/\\(?:u\{([\da-f]{1,6})\}|u([\da-f]{4})|x([\da-f]{2}))/gi, (m, a, b, c) => char(parseInt(a ?? b ?? c, 16))).replace(/\\\r?\n/g, '').replace(/\/\*[^*'"`\n]{0,80}\*\//g, '').replace(/['"`]\s*\+\s*['"`]/g, '').replace(/(?:\?\.)?\[\s*(['"`])([A-Za-z_$][\w$]{0,60})\1\s*\]/g, '.$2');
  let found = ofStyle(s); const note = (v) => { found = worse(found, v); }; const known = new Map(); let looks = 0;
  // what stands behind "src =": an address, something of this page, or nobody knows
  function value(at, deep = 0) {
    if ((looks += 1) > 400) return 'unsure';
    const t = s.slice(at, at + 300).trimStart(); const words = /^(['"`])([^'"`]*)/.exec(t);
    if (words) { const v = words[2].split('${')[0]; if (isAway(v)) return 'yes'; const open = words[2].includes('${') || /^['"`]\s*\+/.test(t.slice(words[0].length)); return open && /^(?:h(?:t(?:tp?s?)?)?|w(?:ss?)?|f(?:tp?)?|\/)?:?$/i.test(v.trim()) ? 'unsure' : null; }
    if (SAFE_VALUE.test(t)) return null;
    const name = /^([A-Za-z_$][\w$]*)\s*(?:[;,)}\n]|$)/.exec(t)?.[1]; if (!name || deep > 1) return 'unsure';
    if (!known.has(name)) {
      known.set(name, 'unsure'); let all = null; let n = 0;
      for (const m of s.matchAll(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\s*=(?![=>])`, 'g'))) { if ((n += 1) > 20) { all = 'unsure'; break; } all = worse(all, value(m.index + m[0].length, deep + 1)); }
      known.set(name, n ? all : 'unsure');
    }
    return known.get(name);
  }
  const each = (re, f) => { for (const m of s.matchAll(re)) { if (found === 'yes' || looks > 400) break; f(m, m.index + m[0].length); } if (looks > 400) note('unsure'); };
  if (/\b(?:XMLHttpRequest|XDomainRequest|WebSocket(?:Stream)?|EventSource|sendBeacon|(?:webkit|moz)?RTCPeerConnection|WebTransport|importScripts|serviceWorker|ActiveXObject)\b/.test(s)) return 'yes';
  each(/[=.(,[{:!&|?]\s*fetch\b|\bfetch\b(?![ \t]+[a-z])/g, (m, at) => { const call = /^\s*\(/.exec(s.slice(at, at + 50)); note(call && /^\s*['"`]/.test(s.slice(at + call[0].length, at + call[0].length + 50)) ? value(at + call[0].length) : 'yes'); });
  each(/\b(?:from|import)\s*(['"])([^'"\n]{1,300})\1/g, (m) => note(ofModule(m[2])));
  each(/(?<![\w$.])(?:import|require)\s*\(\s*/g, (m, at) => { const name = /^(['"`])([^'"`$]{1,300})\1\s*\)/.exec(s.slice(at, at + 320))?.[2]; note(name ? ofModule(name) : 'unsure'); });
  if (found === 'yes') return found;
  // going somewhere else
  each(/(?:(?<![\w$.])(?<!\b(?:const|let|var)\s)|\b(?:window|document|self|top|parent|globalThis|frames|opener)\s*\.\s*)location\s*(?:\.\s*href\s*)?=(?![=>])/g, (m, at) => note(value(at)));
  each(/\blocation\s*\.\s*(?:assign|replace)\s*\(/g, (m, at) => note(value(at)));
  const ownOpen = /\bfunction\s+open\b|\bopen\s*=/.test(s); each(/(?:\b(?:window|self|globalThis)\s*\.\s*|(?<![\w$.]))open\s*\(/g, (m, at) => { if ((ownOpen && /^open/.test(m[0])) || /^\s*\)/.test(s.slice(at, at + 20))) return; note(value(at)); });
  // getting a picture, a script, a style
  const goes = /\.\s*(?:click|submit|requestSubmit|dispatchEvent)\s*\(|createElement(?:NS)?\s*\([^)]{0,80}['"`](?:link|base|image|use|feImage)['"`]/.test(s);
  if (links && /\.\s*(?:click|submit|requestSubmit|dispatchEvent)\s*\(/.test(s)) return 'yes';
  const put = (name, v) => { if (v === 'yes' || /^(?:src|srcset|srcdoc|poster|formaction)$/i.test(name) || (goes && /^(?:(?:xlink:)?href|action)$/i.test(name))) note(v); };
  each(/\.\s*(src|srcset|srcdoc|poster|formAction|href|action|data|background|ping)\s*=(?![=>])/g, (m, at) => put(m[1], value(at)));
  each(/\.\s*setAttribute(NS)?\s*\(\s*/g, (m, at) => { const from = m[1] ? /^[^,]{0,80},\s*/.exec(s.slice(at, at + 100))?.[0].length ?? 0 : 0; const name = /^(['"`])([\w:-]{1,30})\1\s*,/.exec(s.slice(at + from, at + from + 50)); if (name) put(name[2], value(at + from + name[0].length)); else if (/(?:https?|wss?):\/\/(?!www\.w3\.org\/)/i.test(s)) note('unsure'); });
  const given = /\bObject\s*\.\s*assign\b/.test(s); each(/(?<![\w$.])['"]?(src|srcset|srcdoc|poster|formAction|href|action)['"]?\s*:\s*/g, (m, at) => { const v = value(at); if (v === 'yes') note(/^href$/i.test(m[1]) && !given ? null : 'yes'); else if (given) note(v); });
  each(/\b(?:https?|wss?):\/\/(?!(?:www\.w3|schema)\.org\b)/gi, (m, at) => { // an address in a script that no line above understood; in a note or in a link it is quiet
    if (found) return;
    const before = s.slice(Math.max(0, m.index - 300), m.index).split('\n').at(-1); if (/\/[/*][^'"`]*$|^\s*\*[^'"`]*$/.test(before) && !/^[^\n'"`]{0,300}['"`]/.test(s.slice(at, at + 301))) return; if (!/\bhref\s*[=:]\s*\\?["'`]?$/i.test(before)) note('unsure');
  });
  each(/\bnew\s+(?:Shared)?Worker\s*\(/g, (m, at) => { if (value(at) === 'yes') note('yes'); });
  if (/url\(\s*\\?["']?\s*(?:["'`]\s*\+|\$\{)/.test(s)) note('unsure');
  if (/\b(?:innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|DOMParser|setHTML\w*|srcdoc|cssText|background(?:Image)?|insertRule|replaceSync|setProperty|setAttribute\w*)\b|\bdocument\s*\.\s*write/.test(s)
    && (/\b(?:atob|unescape|decodeURI(?:Component)?|fromCodePoint)\b|\bfromCharCode\b(?!\s*\(\s*(?:65|97)\s*\+)|\bsplit\s*\([^)]{0,20}\)\s*\.\s*reverse\b/.test(s) || /\b(?:src|srcset|poster|background|action)\s*=\s*\\?["']?\s*(?:["'`]\s*\+|\$\{)/i.test(s))) note('unsure');
  // doing what nobody can read
  if (/(?<![\w$.])eval\b(?![ \t]+[a-z])|\bFunction\s*\(|\.\s*constructor\s*(?:\(|\[|\.\s*constructor)|['"`]constructor['"`]|\bset(?:Timeout|Interval)\s*\(\s*['"`]|\bexecScript\b/.test(s)) note('unsure');
  if (/\b(?:window|globalThis|self|document|navigator|frames)\s*(?:\?\s*\.)?\s*\[(?!\s*(?:(['"`])[\w$ -]{0,60}\1|\d{1,9})\s*\])/.test(s) || /=\s*(?:window|globalThis|self)\s*(?:[;,)}\n]|$)|\bReflect\s*\.\s*(?:get|apply|construct)\b|\bfor\s*\([^)]{0,60}\bin\s+(?:window|globalThis|self)\b|\bObject\s*\.\s*(?:keys|entries|values|getOwnPropertyNames)\s*\(\s*(?:window|globalThis|self)\b/.test(s)) note('unsure');
  if (/\bprocess\s*\.\s*(?:binding|mainModule|getBuiltinModule|dlopen)\b/.test(s)) note('unsure');
  return found;
}

// ---- pages. Every "<x" is read as a tag, also in notes and in words of a script: nothing can hide behind a trick with quotes or notes.
const QUIET = /^(?:xmlns(?::.*)?|xsi:schemalocation|cite|item(?:type|id|prop|ref)|title|alt|placeholder|value|aria-.*|data-.*|class|id|name|lang|about|typeof|property|vocab|prefix|resource|rel|label|summary|for|type)$/;
function parts(text, tag) { // what stands between <tag and </tag
  const out = []; const low = text.toLowerCase(); const re = new RegExp(`<(?:[\\w-]{1,40}:)?${tag}(?![\\w-])`, 'gi');
  for (let m = re.exec(text); m; m = re.exec(text)) { const end = low.indexOf(`</${tag}`, m.index); out.push(text.slice(m.index + m[0].length, end < 0 ? text.length : end)); if (end < 0) break; re.lastIndex = end; }
  return out;
}
function ofPage(text, deep = 0) {
  let found = /<!ENTITY/i.test(text) ? 'unsure' : null; let links = false; const note = (v) => { found = worse(found, v); }; const code = []; let work = 0;
  const NAME = /[^\s/>]*/y; const SKIP = /[\s/]*/y; const ATTR = /=?[^\s/>=]*/y; const IS = /\s*=\s*/y; const BARE = /[^\s>]*/y;
  const take = (re, at) => { re.lastIndex = at; const m = re.exec(text); work += (m?.[0].length ?? 0) + 8; return m; };
  for (const tag of text.matchAll(/<(?=[a-z])/gi)) {
    if (found === 'yes') return found; if (work > 6_000_000) return 'unsure';
    let at = tag.index + 1; const name = take(NAME, at)[0].toLowerCase().replace(/^.*:/, ''); at += name.length ? NAME.lastIndex - at : 0; const attrs = [];
    for (;;) {
      at += take(SKIP, at)[0].length; if (at >= text.length || text[at] === '>' || work > 6_000_000) break;
      const key = take(ATTR, at)[0]; at += key.length || 1; const is = take(IS, at); let v = '';
      if (is) { at += is[0].length; const q = text[at]; if (q === '"' || q === "'") { const end = text.indexOf(q, at + 1); const to = end < 0 ? text.length : end; work += (to - at) >> 2; v = text.slice(at + 1, to); at = to + 1; } else { v = take(BARE, at)[0]; at += v.length; } }
      attrs.push([key.toLowerCase(), v]);
    }
    const refresh = name === 'meta' && attrs.some(([k, v]) => k === 'http-equiv' && /refresh/i.test(plain(v)));
    const tells = name === 'link' && /^\s*(?:(?:canonical|author|license|me|help|bookmark)\s*)+$/i.test(attrs.find(([k]) => k === 'rel')?.[1] ?? ''); // says where something is and loads nothing
    for (const [k, raw] of attrs) {
      if (QUIET.test(k) || (tells && k === 'href')) continue; const v = plain(raw); const a = address(v);
      if (k.startsWith('on')) code.push(v); else if (/^(?:javascript|vbscript):/i.test(a)) { code.push(a); let open = a; try { open = decodeURIComponent(a); } catch { /* not written that way */ } if (open !== a) code.push(open); } else if (k === 'style') note(ofStyle(v));
      else if (k === 'srcdoc') note(deep > 2 ? 'unsure' : ofPage(v, deep + 1));
      else if (k === 'content') { if (refresh && AWAY_IN.test(a)) note('yes'); } else if (/^data:/i.test(a)) { if (/^(?:iframe|frame|object|embed|script)$/.test(name) || (name === 'link' && !/^data:image\//i.test(a))) note('unsure'); } else if (AWAY_IN.test(a) || AWAY_IN.test(v)) { if (/(?:^|:)href$/.test(k) && (name === 'a' || name === 'area')) links = true; else note('yes'); }
    }
  }
  for (const css of parts(text, 'style')) { note(ofStyle(css)); if (css.includes('&')) note(ofStyle(plain(css))); }
  const scripts = [...parts(text, 'script'), ...code]; const map = /importmap/i.test(text);
  for (const js of scripts) {
    if (found === 'yes') return found; note(ofScript(js, { links })); if (js.includes('&')) { const p = plain(js); if (p !== js) note(ofScript(p, { links })); }
    if (map && /["']\s*(?:https?:)?\/\//i.test(js)) note('yes');
  }
  return found;
}

// ---- Python
const PY_IN = new Set(('__future__ abc argparse array ast base64 binascii bisect calendar cmath collections colorsys concurrent configparser contextlib copy csv dataclasses datetime decimal difflib enum errno filecmp fileinput fnmatch fractions functools '
  + 'gc getopt getpass gettext glob graphlib gzip hashlib heapq hmac html inspect io itertools json keyword linecache locale logging lzma math mimetypes msvcrt numbers operator os pathlib platform pprint queue random re sched secrets select shelve shlex shutil signal sqlite3 '
  + 'statistics string struct sys tarfile tempfile textwrap threading time timeit tkinter token tokenize tomllib traceback turtle types typing unicodedata unittest uuid warnings wave weakref winsound xml zipfile zlib zoneinfo bz2 curses asyncio '
  + 'qrcode PIL openpyxl docx pptx pypdf PyPDF2 reportlab matplotlib mpl_toolkits pandas numpy scipy sympy pygame colorama rich tabulate customtkinter segno bs4 yaml markdown jinja2 fitz seaborn sklearn xlsxwriter barcode cv2 lxml dateutil tqdm').split(' '));
const PY_OUT = new Set(('urllib http requests httpx aiohttp urllib3 socket socketserver ssl ftplib smtplib imaplib poplib nntplib telnetlib xmlrpc websocket websockets paramiko webbrowser selenium playwright flask fastapi uvicorn django tornado bottle streamlit dash gradio yfinance pytube yt_dlp '
  + 'tweepy openai anthropic google ollama boto3 mechanize scrapy feedparser dns zmq pika redis pymongo psycopg2 mysql wget pycurl praw telegram discord gtts googletrans edge_tts').split(' '));
const S = '[^\\S\\n]'; const MOD = `[\\w.]+(?:${S}+as${S}+\\w+)?`;
const IMPORT = new RegExp(`(?:^|[;:])${S}*import${S}+(${MOD}(?:${S}*,${S}*${MOD})*)${S}*(?=$|[;#\\n])`, 'gm'); const FROM = new RegExp(`(?:^|[;:])${S}*from(?=[ \\t.])${S}*([\\w.]+)${S}+import\\b`, 'gm');
const CLEAR = '\\(\\s*[\'"](?:cls|clear|pause)[\'"](?:\\s*if\\s+os\\.name\\s*==\\s*[\'"]nt[\'"]\\s*else\\s*[\'"](?:cls|clear)[\'"])?\\s*\\)';
const PY_HIDES = new RegExp(`(?<![\\w.])(?:exec|eval|compile|__import__)\\s*\\(|\\bglobals\\s*\\(\\s*\\)\\s*\\[|\\bgetattr\\s*\\(\\s*(?:os|sys|builtins|__builtins__|importlib)\\b|__(?:import|builtins|loader|globals|subclasses|getattribute|bases?|mro|code)__|\\bsys\\s*\\.\\s*modules\\b|\\bf_(?:globals|builtins)\\b|\\b(?:popen|startfile|spawn[lv]\\w*|exec[lv]\\w*|posix_spawn\\w*|create_subprocess_\\w+)\\b|(?<!\\bplatform)\\.\\s*system\\b(?!\\s*${CLEAR})|\\bimport\\b[^\\n]{0,200}\\bsystem\\b|\\bfrom\\s+os\\s+import\\s*\\*|\\bos\\s*\\.\\s*__dict__|\\bvars\\s*\\(\\s*os\\b|\\.\\s*tk\\s*\\.\\s*(?:eval|call)\\b`);
const PY_GOES = /\b(?:open_connection|create_connection|create_datagram_endpoint|start_server|create_server)\b|\b(?:HTTP|Socket|Datagram|SMTP|SysLog)Handler\b|\bload_dataset\b|\bfetch_(?:openml|california|20newsgroups|lfw|covtype|kddcup|rcv1|species|olivetti)\w*|['"](?:\\{2,4}|\/\/)[A-Za-z0-9][\w.-]*[\\/]/;
function ofPython(text, file, seen) {
  const t = text.normalize('NFKC').replace(/\\\r?\n/g, ' '); let found = PY_GOES.test(t) ? 'yes' : PY_HIDES.test(t) ? 'unsure' : null; const mods = new Set();
  for (const m of t.matchAll(IMPORT)) for (const one of m[1].split(',')) mods.add(one.trim().split(/\s/)[0]); for (const m of t.matchAll(FROM)) mods.add(m[1]);
  if (['pandas', 'numpy', 'lxml', 'cv2', 'reportlab', 'seaborn'].some((n) => [...mods].some((m) => m.split('.')[0] === n)) && /['"](?:https?|ftp):\/\//i.test(t)) return 'yes'; // (these take an address where a file name stands)
  for (const mod of mods) {
    const top = mod.replace(/^\.+/, '').split('.')[0]; if (found === 'yes') break; if (mod === 'urllib.parse' || PY_IN.has(top)) continue; if (PY_OUT.has(top)) { found = 'yes'; break; }
    const beside = top && file ? path.join(path.dirname(file), `${top}.py`) : null; found = worse(found, beside && fs.existsSync(beside) ? reaches(beside, seen) : 'unsure');
  }
  return found;
}

// ---- programs of Windows and others
const SHELL_OUT = new RegExp(`\\b(?:curl|wget|bitsadmin|certutil|t?ftp|ssh|scp|sftp|ncat|telnet|nslookup|mshta|iwr|irm|invoke-webrequest|invoke-restmethod|start-bitstransfer|resolve-dnsname|test-(?:net)?connection|winget|choco|pip3?|npm|npx|git)\\b|\\bnet\\s+use\\b|\\bping\\b(?![^\\n]*(?:127\\.0\\.0\\.1|localhost))|webclient|httpclient|\\bnet\\.(?:http|sockets|webrequest)|xmlhttp|winhttp|internetexplorer|download(?:string|file|data)|\\/dev\\/tcp|(?:https?|ftp|wss?):\\/\\/|(?:^|[\\s"'=])\\\\\\\\[a-z0-9][\\w.-]*\\\\`, 'im');
const QUIET_COMMAND = /^(?:@?echo\b.*|@?(?:rem|set|setlocal|endlocal|pause|cls|cd|chdir|dir|copy|move|mkdir|md|ren|rename|exit|title|color|type|timeout|chcp|pushd|popd|goto)\b.*|::.*|:\w+|#.*|@?(?:python3?|pythonw|py)\s+"?(?:%~dp0\\?)?[\w .-]{1,80}\.pyw?"?(?:\s+(?:%[*\d]|"\$@"|"%~?\d"))*|)$/i;
function ofShell(text, ext) {
  const t = text.replace(/[\^`]\r?\n/g, ' ').replace(/[\^`]/g, ''); if (SHELL_OUT.test(t)) return 'yes';
  return ['.bat', '.cmd', '.sh'].includes(ext) && !/[$%]\(|%\w{1,40}:[~=]/.test(t) && t.split(/[&|;\n\r()]/).every((l) => QUIET_COMMAND.test(l.trim())) ? null : 'unsure';
}

const PAGES = /\.(?:html?|xhtml?|xht|shtml|svg|xml)$/i; const OTHER = /\.(?:ps1|psm1|bat|cmd|sh|bash|vbs|wsf|hta|ahk|rb|pl|php|lua)$/i;
const CLOSED = /\.(?:exe|msi|msix\w*|appx\w*|com|scr|cpl|jar|dll|apk|pyz|pyc|vbe|jse|mht|mhtml|svgz|7z|rar|gz|tgz|tar|ipynb|reg|chm)$/i;
function words(data) { // as text, in the way the file says; null: no text
  const t = data[0] === 0xff && data[1] === 0xfe ? data.toString('utf16le') : data[0] === 0xfe && data[1] === 0xff ? Buffer.from(data.subarray(0, data.length & ~1)).swap16().toString('utf16le') : data.toString('utf8'); return t.includes('\0') ? null : t.replace(/^\ufeff/, '');
}
function judge(name, data, file, seen) {
  const ext = path.extname(name).toLowerCase(); if (CLOSED.test(name) || (!ext && /^(?:#!|MZ)/.test(data.subarray(0, 2).toString('latin1')))) return 'unsure';
  if (ext === '.zip') { let all = null; for (const f of readZip(data, undefined, { names: false })) if (looksAt(f.name)) all = worse(all, judge(f.name, f.data, null, seen)); return all; }
  if (!looksAt(name)) return null; const t = words(data); if (t === null) return 'unsure';
  if (ext === '.xml') return /1999\/xhtml|2000\/svg|xml-stylesheet/i.test(t) ? ofPage(t) : null; if (PAGES.test(name)) return ofPage(t); if (ext === '.css') return ofStyle(t);
  if (/\.(?:[cm]?[jt]s|[jt]sx)$/.test(ext)) return ofScript(t); if (/\.pyw?$/.test(ext)) return ofPython(t, file, seen); return ofShell(t, ext);
}
const looksAt = (name) => PAGES.test(name) || OTHER.test(name) || CLOSED.test(name) || /\.(?:css|[cm]?[jt]s|[jt]sx|pyw?|zip)$/i.test(name) || !path.extname(name);
export function reaches(file, seen = new Set()) {
  if (!looksAt(path.basename(file)) || seen.has(file)) return null; seen.add(file);
  try { if (fs.statSync(file).size > MOST) return 'unsure'; return judge(path.basename(file), fs.readFileSync(file), file, seen); } catch { return 'unsure'; }
}

// The one line he gets with the files. title: the skill of somebody else that led the job; without one there is nothing to say.
const and = (names) => (names.length > 4 ? `${names.length} files` : names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
export function reachLine(files, title) {
  if (!title) return ''; const all = [...new Set(files)].map((f) => ({ name: fileShown(path.basename(f)), is: reaches(f), page: PAGES.test(f) || /\.(?:css|zip)$/i.test(f) })); const of = (is) => all.filter((f) => f.is === is);
  const yes = of('yes'); const maybe = of('unsure'); const told = [...yes, ...maybe]; if (!told.length) return ''; const main = yes.length ? yes : maybe; const names = (l) => and([...new Set(l.map((f) => f.name))]);
  const when = `when you ${main.some((f) => f.page) ? 'open' : 'run'} ${main.length > 1 ? 'them' : 'it'}`; const from = `${told.length > 1 ? 'They were' : 'It was'} made with a skill from somebody else (\u201c${shown(title)}\u201d).`;
  return yes.length ? `Careful: ${names(yes)} can reach the internet ${when}${maybe.length ? `, and I cannot rule it out for ${names(maybe)}` : ''}. ${from}` : `Careful: ${names(maybe)} may reach the internet ${when}, I cannot rule it out. ${from}`;
}
