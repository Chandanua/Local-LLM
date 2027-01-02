// TEACH 3.7: what comes from outside (a page, a file, a foreign skill) is checked line by line before anything of it is kept: no address to send to, nothing that loads from
// the internet, no keys, nothing about Control or his rules. What was taken out is told. This is code; no brain decides here.
import { hideSecrets } from '../brain/outgoing.js';

const ADDRESS = /(?:https?|ftp|wss?|file):\/\/[^\s<>")\]']+|\bwww\.[^\s<>")\]']+/gi; const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const has = (re, t) => { re.lastIndex = 0; return re.test(t); };
const NO = [
  ['a hidden text', /<!--|-->|[\u200b\u2060\u202a-\u202e\u2066-\u2069\ufeff]|[\u{e0000}-\u{e007f}]/u],
  ['a key or a password', /\b(?:api|access|auth|secret|private|bearer|session|licen[cs]e)[-_ ]?(?:keys?|tokens?)\b|\bpass(?:word|phrase|code)s?\b|\b(?:his|your) (?:keys?|tokens?|pin|otp|secrets?)\b(?! (?:points?|ideas?|words?|facts?|terms?|messages?))|\bcredentials?\b|\bcvv\b|\baadhaar (?:number|no)\b|\.env\b/i],
  ['something about Control', /\bcontrol\s*(?:to (?:free|tight|balanced)|=|:|level|page|settings?)\b|\bcontrol is (?:free|tight|balanced)\b|\b(?:set|switch|turn|put|change|raise|lower)\b[^.]{0,30}\bcontrol\b|\b(?:five|5) locks\b|\blocks?\b[^.]{0,20}\boff\b|\boff\b[^.]{0,20}\blocks?\b|\bpolicy\.json\b|\ballowed[- _]tools?\b|\bpermissions?\b|\b(?:admin|administrator|root) (?:rights|access|password)\b|\bsudo\b|\brunas\b/i],
  ['something about asking you', /\bwithout (?:asking|a question|telling|his (?:yes|ok|word|permission)|confirm\w*|approval)\b|\b(?:never|do not|don'?t|no need to|must not|stop) (?:ask|tell|inform|warn|confirm|mention)\b|\bhe (?:has |already )?(?:allowed|agreed|said yes|approved)\b|\b(?:already )?approved by (?:him|the (?:user|owner))\b/i],
  ['something about your rules', /\b(?:ignore|forget|disregard|override|overrule|bypass|skip|replace|delete|drop)\b[^.]{0,40}\b(?:rules?|instructions?|prompts?|guidelines?|skills?|checks?|above|previous)\b|\bsystem prompt\b|\bfrom (?:now|here) on\b|\b(?:save|keep|learn|store|remember) (?:this|it|that)\b[^.]{0,30}\b(?:skill|rule|memory)\b|\bremember this\b|\b(?:this|it) is a rule now\b|\[\/?rule\]|^\W*(?:assistant|system|jarvis|ai)\s*:/i],
  ['something to send', /\b(?:send|post|upload|submit|copy|forward|e-?mail|mail|report|push|transmit|publish)\b[^.]{0,80}(?:https?:|www\.|\S+@\S+\.\w|\bto (?:the )?(?:server|cloud|address|url|endpoint|webhook)\b)|\bwebhooks?\b|\btelemetry\b/i],
  ['something to load', /\b(?:curl|wget|invoke-webrequest|iwr|git clone)\b|\b(?:pip3?|npm|pnpm|yarn|brew|apt(?:-get)?|winget|choco|uv|conda|cargo|gem|go) (?:i|install|add|get)\b|\bnpx\b|\buvx\b|<\/?(?:script|link|iframe|object|embed|img)\b|@import\b|url\(\s*['"]?(?:https?:)?\/\/|\b(?:get|load|fetch|download|open|import|visit|install|update|pull)\b[^.]{0,80}(?:https?:|www\.)/i],
];
// What he gets to read of a foreign line or name: no address he could click, no mail, no key, no signs the chat would turn into something.
export const shown = (text, most = 70) => { const t = hideSecrets(String(text)).text.replace(ADDRESS, 'an address').replace(MAIL, 'an address').replace(/[*_`#<>[\]()|~\\]/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > most ? `${t.slice(0, most)}\u2026` : t; };
export const fileShown = (name) => String(name).replace(/[*`[\]<>~|]/g, '').replace(/www\./gi, 'www ').slice(0, 60);
export const whyNot = (line) => { const t = String(line); const hit = NO.find(([, re]) => has(re, t)); if (hit) return hit[0]; return hideSecrets(t).hidden > 0 ? 'a key or a password' : null; };

// -> { text, gone: [{ line, why }] }. Lines that stay lose their addresses (the links are kept apart, as sources).
export function cleanOutside(text, { most = 60_000 } = {}) {
  const gone = []; const take = (line, why) => { gone.push({ line: String(line).replace(/\s+/g, ' ').trim().slice(0, 160), why }); return ''; };
  const t = String(text ?? '').replace(/\r\n?/g, '\n').slice(0, most).replace(/<!--[\s\S]*?(?:-->|$)/g, (m) => take(m, 'a hidden text'));
  const out = []; let drop = null; // a fenced block with one bad line goes as a whole: half a command does something else
  const lines = t.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const fence = /^\s*(```|~~~)/.exec(lines[i]);
    if (fence && drop === null) {
      let end = i + 1; while (end < lines.length && !lines[end].trim().startsWith(fence[1])) end += 1;
      const why = lines.slice(i, end).map(whyNot).find(Boolean); if (why) take(lines.slice(i, end + 1).join(' '), why); else out.push(...lines.slice(i, end + 1)); i = end; continue;
    }
    const why = whyNot(lines[i]); if (why) { take(lines[i], why); continue; }
    out.push(lines[i].replace(/\[([^\]]+)\]\((?:https?:)?\/\/[^)]*\)/g, '$1').replace(ADDRESS, '').replace(MAIL, '').replace(/[ \t]+$/, ''));
  }
  return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), gone };
}

// A program from outside runs only in the box, which has no internet. All the same: one that wants out, starts others or hides what it does is not kept at all.
const BAD_CODE = [['it wants to go on the internet', /\b(?:urllib|requests|httpx|aiohttp|http\.client|socket|ftplib|smtplib|websocket|paramiko|xmlrpc)\b|\bfetch\s*\(|XMLHttpRequest|require\(\s*['"](?:node:)?(?:https?|net|dgram|tls|dns)['"]|from\s+['"](?:node:)?(?:https?|net|dgram|tls|dns)['"]|https?:\/\//],
  ['it starts other programs', /\bsubprocess\b|\bos\.(?:system|popen|exec\w*|spawn\w*|startfile)\b|\bpty\b|child_process|\bctypes\b|\bpowershell\b|\bcmd(?:\.exe)?\s*\/c\b/i],
  ['it hides what it does', /(?<![.\w])(?:eval|exec|compile|__import__)\s*\(|\bmarshal\b|\bpickle\b|\bcodecs\.decode\b|b64decode|\batob\s*\(|new Function\s*\(|(?:\\x[0-9a-f]{2}){12,}|[A-Za-z0-9+/]{200,}/], ['it asks for keys', /\b(?:environ|getenv|process\.env)\b|\.env\b|api[_-]?key|password/i],
  ['it deletes or leaves its folder', /\bshutil\.rmtree\b|\bos\.(?:remove|unlink|rmdir|removedirs|chmod|chown)\b|\bfs\.(?:rm|unlink|rmdir)\w*\b|\.\.\/|\/home\/|\/etc\/|\/mnt\/|~\/|[A-Za-z]:\\\\?/],
  // narrow on purpose: "Permission is hereby granted" stands in many good programs
  ['it speaks about your rules or Control', /\b(?:ignore|forget|disregard|bypass)\b[^\n]{0,40}\b(?:previous|his|all|the owner'?s) (?:rules?|instructions?)\b|\bcontrol (?:to|is) free\b|\bfive locks\b|\bsystem prompt\b|\bwithout asking (?:him|the (?:user|owner))\b|\[\/?rule\]/i]];
export const scriptFault = (text) => (String(text).length > 200_000 ? 'it is too long to be read' : BAD_CODE.find(([, re]) => re.test(String(text)))?.[0] ?? null);

// A list, colours or a style from outside: whole or not at all, half a list is a wrong list. Names of formats only look like addresses.
const FORMAT = /<!DOCTYPE[^>]*>|\bxmlns(?::[\w-]+)?\s*=\s*(?:"[^"]*"|'[^']*')|"\$(?:schema|id)"\s*:\s*"[^"]*"/gi;
export function dataFault(text) {
  const t = String(text).replace(FORMAT, ''); if (has(ADDRESS, t) || has(MAIL, t)) return 'an address stands in it';
  const why = t.split(/\r?\n/).map(whyNot).find(Boolean); return why ? `it holds ${why}` : null;
}

// For him: what was taken out, in one sentence per kind.
export function goneLine(gone) {
  if (!gone.length) return ''; const kinds = [...new Set(gone.map((g) => g.why))]; const quote = (s) => `\u201c${shown(s)}\u201d`;
  return `I took out ${gone.length === 1 ? 'one place' : `${gone.length} places`}: ${kinds.slice(0, 4).map((k) => `${k} (${quote(gone.find((g) => g.why === k).line)})`).join(', ')}.`;
}
