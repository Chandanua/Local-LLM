// MASTER I 1B.5: what may leave the laptop. Before every send to a big brain, code (never a model) replaces
//   - keys, tokens, passwords, card, bank and ID numbers with [hidden]: gone for good, the answer cannot bring them back;
//   - his name, mail, phone and address, and any other mail or phone number, with placeholders like [[name-1]], which restore() puts back
//     into the answer and into the arguments of tool calls.
// One object per job: the same text gets the same placeholder on every call, so the prompt keeps its start (prompt caches) and the brain
// can speak about "[[mail-2]]" across steps. When in doubt it hides: a wrongly hidden word costs a question, a leaked key cannot be undone.

export const HIDDEN = '[hidden]';
const TOKEN = /\[\[(?:name|mail|phone|address)-\d+\]\]/g;

const digits = (s) => s.replace(/\D/g, '');
export function luhn(number) {
  const d = digits(number);
  if (d.length < 13 || d.length > 19 || /^(\d)\1+$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i += 1) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}
// Shannon entropy per character: random keys are above 3.5, words and paths below
const entropy = (s) => {
  const count = {};
  for (const c of s) count[c] = (count[c] ?? 0) + 1;
  return -Object.values(count).reduce((e, n) => e + (n / s.length) * Math.log2(n / s.length), 0);
};

const SECRET_WORD = '(?:api[\\s_-]{0,3}key|(?:access|secret|private|auth|refresh|session|client|bearer|bot|app|encryption|signing|webhook)[\\s_-]{0,3}(?:key|token|secret|id)|token(?!s)|secret(?!\\s+(?:of|to)\\b|s\\b)|pass[\\s_-]{0,3}(?:word|wd|phrase|code|key)|pas+w(?:or|ro|o|r)?d|passwd|pwd|credentials?|recovery (?:code|key|phrase)|seed phrase|otp|one[- ]time (?:code|password)|2fa code|verification code|cvv2?|cvc|(?:upi|atm|card|login|sim|mpin)?[\\s_-]{0,3}pin(?: code| number)?|mpin|wi-?fi (?:key|code))';
// a word that is only talked about: "the password field", "a token limit", "password is required"
const NOT_A_VALUE = /^(?:changed:?|reset|wrong|stored|saved|sent|used|what|which|where|who|how|why|when|if|as|by|from|at|be|can|will|must|should|has|have|no|yes|new|old|same|hai|he|is|are|was|the|a|an|and|or|not|of|for|to|in|on|with|required|missing|wrong|invalid|expired|empty|null|none|undefined|true|false|string|number|field|here|there|set|unset|optional|needed|too|very|it|that|this|my|your|his|\[hidden\]|\*+|x+|\.+|<[^>]*>|\$\{?[A-Za-z_]\w*\}?|%\w+%|process\.env\.\w+|[A-Za-z_$][\w.$]*\(.*|os\.environ.*)$/i;

// a name like PASSWORD_2 or token1: the word itself, no value
const SECRET_ONLY = new RegExp(`^(?<![\\w.-])[\\w.-]{0,50}${SECRET_WORD}[\\w.-]{0,50}$`, 'i');

const RULES = [
  // whole blocks and well-known key shapes
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----|$)/g,
  /PuTTY-User-Key-File[\s\S]*?(?:Private-MAC:.*|$)/g,
  /\b(?:sk|pk|rk)[-_](?:live|test|proj|ant|or|svcacct|admin)?[-_]?[A-Za-z0-9_-]{12,}/g,
  /\b(?:gh[pousr]_|github_pat_|glpat-|gsk_|hf_|npm_|pypi-|xox[abeoprs]-|xapp-|shpat_|dop_v1_|sbp_|r8_|tvly-|pplx-|lin_api_|ntn_|secret_|whsec_|SG\.|ya29\.|1\/\/0|EAAC?)[A-Za-z0-9._-]{10,}/g,
  /\b(?:AKIA|ASIA|AGPA|AIDA|AROA)[A-Z0-9]{12,}\b/g,
  /\bAIza[A-Za-z0-9_-]{20,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g, // JWT
  /\b\d{8,10}:[A-Za-z0-9_-]{30,}/g, // Telegram bot
  /\bssh-(?:rsa|ed25519|dss)\s+[A-Za-z0-9+/=]{20,}/g,
  /\bhttps:\/\/(?:hooks\.slack\.com\/services|(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks)\/\S+/g,
  /\bdata:[\w/+.-]+;base64,[A-Za-z0-9+/=]{40,}/g,
  /\b[A-Z]{5}\d{4}[A-Z]\b/gi, // PAN
  /\b[A-Z]{4}0[A-Z0-9]{6}\b/g, // IFSC
  /(?<![\d.-])[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?![\d-]|\.\d)/g, // Aadhaar
];
const USERPASS = /\b((?<![a-z0-9+.-])[a-z][a-z0-9+.-]{0,30}:\/\/)([^\s:/@]*):([^\s@/]+)@/gi;
const AUTH_HEADER = /\b((?:proxy-)?authorization\s*["']?\s*[:=]\s*["']?\s*(?:bearer|basic|token|digest)?|(?:bearer|basic)|x-api-key\s*["']?\s*[:=]\s*["']?|(?:set-)?cookie\s*:)(\s*)([A-Za-z0-9+/=._~;%-][A-Za-z0-9+/=._~;% -]{7,})/gi;
const QUERY = /([?&#](?:[\w-]*(?:token|key|secret|sig(?:nature)?|password|pwd|auth|code|session)[\w-]*)=)([^\s&#"'<>]+)/gi;
// NAME_KEY=value, "password": "value", password: value
const ASSIGN = new RegExp(`((?:["'\`]?)(?<![\\w.-])[\\w.-]{0,50}${SECRET_WORD}[\\w.-]{0,50}["'\`]?\\s{0,12}(?::|=(?!=)>?|:=)\\s{0,12})("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`[^\`\\n]*\`|[^\\s,;)}\\]]+)`, 'gi');
// "my password is hunter2", "the PIN for my card is 4821", "OTP 482913"
const SPOKEN = new RegExp(`(\\b${SECRET_WORD}\\b(?:\\s{1,12}(?:for|of|to|on)\\s{1,12}[^.\\n]{1,40}?)?\\s{1,12}(?:is|was|=|will be|changed to|set to|are)\\s{0,12}:?\\s{0,12})("[^"\\n]+"|'[^'\\n]+'|[^\\s,;]+)`, 'gi');
const CODE_AFTER = /(\b(?:otp|cvv2?|cvc|mpin|pin(?: code)?|passcode|verification code)\b[\s:#-]{0,3})(\d{3,8})\b/gi;
const ACCOUNT = /(\b(?:a\/?c|acct?|account|bank account|passport|licen[cs]e|voter(?: id)?|epic|gstin?|uan|pf|policy|customer id|crn)\b[^\n\d]{0,20}?)([A-Z]{0,3}\d[\dA-Z -]{5,20}\d)/gi;
const CARD = /(?<![\d.])(?:\d(?:[ -]?\d){12,18}|\d{4}([._/])\d{4}\1\d{4}\1\d{1,7})(?![\d])/g;
const IP = /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d]|\.\d)/g;
const RANDOM = /(?<![A-Za-z0-9+/_=-])[A-Za-z0-9+/_=-]{24,}(?![A-Za-z0-9+/_=-])/g;
const MAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const UPI = /(?<![A-Za-z0-9._-])[A-Za-z0-9._-]{2,64}@(?:ok(?:axis|hdfcbank|icici|sbi)|ybl|ibl|axl|paytm|pt(?:yes|axis|hdfc|sbi)|upi|apl|yapl|fbl|sbi|hdfcbank|icici|axisbank|kotak|waicici|waaxis|wahdfcbank|wasbi|jupiteraxis|freecharge|airtel|postbank)\b/gi;
// A line that speaks about a password, PIN or code: every word on it that LOOKS like one goes, wherever it stands ("Mango77 is my login",
// "| password | Mango77 |", "changed from A1b2c to D3e4f"). "key" and "token" are left out here: they are everyday words in code.
const PASS_LINE = /pass[\s_-]*(?:word|wd|phrase|code|key)|pas+w(?:or|ro|o|r)?d|\/user:|passwd|\b(?:pwd?|pass|login|log[- ]?in|sign[- ]?in|credentials?|creds|sshpass|mysql|recovery|backup codes?|(?:api|access|secret|private|license|product|activation)[\s_-]+key|key (?:to|for|of) (?:my|the|our)|admin|router|safe|locker)\b/i;
const CODE_LINE = /\b(?:otp|m?pin|cvv2?|cvc|passcode|(?:one[- ]time|verification|security|login|2fa|auth(?:entication)?|unlock|pattern|sms|whatsapp|google|bank|access|confirmation|activation) (?:code|password|pin)|code (?:they|you|he|she|we|i|from|that|on|in|via|by)\b[^\n]{0,30}?\b(?:text|sms|sent|got|received|mail|phone|app)\w*|(?:un)?lock (?:my|the|his|her) (?:phone|laptop|pc|door|tablet|bag|locker))\b/i;
const WORDS = /[^\s"'`|<>,;()[\]{}=]+/g;
const FILEISH = /^(?:[\w.-]*[\\/][\w./\\-]*|[\w-]+\.(?:[a-z]{2,5}|js|ts|py|md|mp[34]|h|c|7z))$/i;
const PLAIN_NUMBERED = /^(?:v?\d+(?:\.\d+)+|\d{1,4}(?:st|nd|rd|th|px|pt|em|rem|ms|s|m|h|kb|mb|gb|x|k|am|pm|d|cm|mm|kg)|\d{1,4}[-/:]\d{1,2}(?:[-/:]\d{1,4})?|(?:sha|md|utf|base|aes|rsa|oauth|http|ipv|es|h|win|x|web|p)-?\d{1,4}|(?:windows|office|python|step|phase|line|chapter|class|room|version|level|day|week|page|part|section)-?\d+)$/i;
const looksPicked = (raw) => {
  const w = raw.replace(/[.!?:]+$/, '');
  if (w.length < 4 || w.length > 128 || w.includes(HIDDEN) || (FILEISH.test(w) && !/^(?:admin|root|user)\//i.test(w)) || PLAIN_NUMBERED.test(w) || /^https?:/i.test(w)) return false;
  return (/[a-z]/i.test(w) && /\d/.test(w)) || (/[a-z]/i.test(w) && /[!@#$%^&*~+?]/.test(w.slice(0, -1)) && !/^@?[\w.-]+(?:@[\w.-]+)?$/.test(w));
};
// a word alone, then the value on the next line; or a line that is only "password tiger"; or password "blue moon"
const NEXT_LINE = new RegExp(`(^[ \\t#*-]{0,12}(?:my |the |your )?${SECRET_WORD}[ \\t]{0,12}[:=-]?[ \\t]{0,12}\\r?\\n[ \\t]{0,12})(\\S+)(?=[ \\t]{0,12}(?:\\r?\\n|$))`, 'gim');
const SAME_LINE = new RegExp(`(^[ \\t]{0,12}(?:my |the |your )?${SECRET_WORD}[ \\t]{1,12})(\\S+)(?=[ \\t]{0,12}$)`, 'gim');
const QUOTED = new RegExp(`(\\b${SECRET_WORD}[ \\t]{1,12})("[^"\\n]+"|'[^'\\n]+')`, 'gi');
// "ravi@x.com / Sunset2024"
const AFTER_MAIL = /((?<![\w.%+-])[\w.%+-]{1,64}@[\w-]{1,63}(?:\.[\w-]+)+[ \t]*(?:[/|:,;-]|\band\b)?[ \t]*)([^\s]+)/gi;
// Google's app passwords: four groups of four letters; "password was changed, now it is Tiger"
const APP_PASS = /(pass\w{0,20}["']?\s{0,5}(?:is|:|=)?\s{0,5}["']?)([a-z]{4}(?: [a-z]{4}){3})\b/gi;
const NOW_IS = /(\bpass(?:word|code|phrase)\b[^\n]{0,60}?\b(?:now|new one)\s+(?:it\s+is|it's|is)\s+)(\S+)/gi;
const MANY = /(\b(?:seed phrase|recovery (?:phrase|codes?|keys?)|backup (?:codes?|phrase)|secret phrase)\b\s*(?:is|are|:|=|-)\s*)([^\n]+)/gi;
const OWNED = /(^|[\s"'(])([^\s"'(]{3,})(\s+(?:is|was)\s+(?:my|the|our|his|her|your)\s+(?:\w+\s+){0,2}(?:password|passcode|passphrase|pin|otp|pw|login|secret|api key|token)\b)/gi;
const TAGGED = new RegExp(`(<((?<![\\w.-])[\\w.-]{0,50}${SECRET_WORD}[\\w.-]{0,50})[^>]{0,200}>)([^<]+)(</)`, 'gi');
const CLI = /((?:\bcurl\b[^\n]{0,200}?\s(?:-u|--user)\s{1,12}["']?[^\s:"']{0,100}:)|(?:\bsshpass\s{1,12}-p\s{0,12})|(?:\b(?:mysql|mysqldump|mariadb)\b[^\n]{0,200}?\s-p)|(?:\s--?(?:password|passwd|pass|token|secret|api-key|apikey)(?:=|\s{1,12})))(["']?[^\s"']+["']?)/gi;
const KEY_IS = /(\bkey["']?\s*(?:is|:|=)\s*["']?)([A-Za-z0-9+/_-]{10,})/gi;
const HINDI = /(\b(?:password|pin|otp|passcode)\s+)(\S+)(\s+(?:hai|he|tha|rakha|rakho)\b)/gi;
const LANDLINE = /(?<![\w.-])0\d{2,4}[ -]\d{6,8}(?![\w-])/g;
const PHONE = /(?<![\w.+-])(?:\+\d{1,3}[ -]?)?(?:\(?\d{2,5}\)?[ -]?)?[6-9]\d{4}[ -]?\d{5}(?![\w-]|\.\d)|(?<![\w.])\+\d{1,3}[ -]?(?:\(?\d{2,4}\)?[ -]?){2,4}\d{2,4}(?![\w])/g;
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;

const LOCAL_IP = /^(?:127\.|0\.0\.0\.0$)/;
const unquote = (v) => v.replace(/^["'`]|["'`]$/g, '');
const isValue = (v) => { const u = unquote(v).replace(/[.!?]+$/, ''); return u.length > 0 && !NOT_A_VALUE.test(u); };
const keepQuotes = (v) => (/^["'`]/.test(v) ? `${v[0]}${HIDDEN}${v[0]}` : `${HIDDEN}${/[.!?]+$/.exec(v)?.[0] ?? ''}`);

const SHORT_ASSIGN = /((?:^|[\s;,{("'?&])(?:[\w.-]{0,40}[_.-])?(?:pass|pw|pat|x-auth[\w-]{0,20})["']?\s{0,5}(?:=(?!=)|:)\s{0,5})("[^"\n]{1,200}"|'[^'\n]{1,200}'|[^\s,;)}\]]{1,200})/gim;
const CLI_SHORT = /(\b(?:openssl\b[^\n]{0,200}?\s-(?:k|pass(?:in|out)?)|redis-cli\b[^\n]{0,200}?\s-a|(?:un)?zip\b[^\n]{0,200}?\s-P|7z\b[^\n]{0,200}?\s-p)\s{0,5})(\S{1,200})/g;
const IDENTIFIED = /(\bidentified\s{1,5}by\s{1,5}(?:password\s{1,5})?)('[^'\n]{1,200}'|"[^"\n]{1,200}"|\S{1,200})/gi;

// The second line of defence. Patterns cannot know every way to write a secret in plain words (unseen phrasings still slipped through in
// about a third of the probes). So: when a text SPEAKS about a secret and something that could be its value is still there, the caller keeps
// this turn on the laptop brain. A wrong "yes" only costs speed; a wrong "no" cannot be taken back.
const TOPIC = /^\s*key["']?\s*[:=]|\b(?:atm|combo|combination|basic auth|password used)\b|\b(?:opens?|unlocks?|get into)\b|pass\s?(?:word|code|phrase|key)|pas+w(?:or|ro|o|r)?d|\b(?:pw|pwd|pass|m?pin|otp|cvv|cvc|log-?in|sign(?:ed|ing)?[ -]?in|credentials?|creds|secret|api[ _-]?key|auth\w*|wi-?fi|router|locker|vault|safe|lock|unlock\w*|(?:gate|door|entry|access|security|backup|recovery|verification|sms|alarm|bank|sim|atm|card) ?(?:code|number|pin)|net ?banking|aadhaar|aadhar|passport|licen[cs]e|pan (?:card|number)|account (?:number|no)|private key|seed)\b/i;
const OWN = /\b(?:my|our|his|her|their|mine|amma'?s|appa'?s|mom'?s|dad'?s|i|we|he|she|they)\b/i;
const GIVES = /\b(?:is|was|are|=|with|using|use|remember|note|save|still|answer|one|now)\b|[:=/"']/i;
// "the code 102938", "code: 4471", "102938 is the code": a code somebody sent him. An error, postal, product or course code is none.
const SENT_CODE = /(?<!\b(?:error|status|http|exit|return|postal|post|pin|zip|area|country|std|isd|product|item|qr|bar|hsn|ifsc|course|subject|colou?r|dress|stock|train|flight|branch)[ -])\bcode\s{0,3}(?:is|was|are|:|=|-)?\s{0,3}\d{4,8}\b|\b\d{4,8}\s+(?:is|was)\s+(?:the|my|our|your)\s+code\b/i;
export function mayHoldSecret(cleaned) {
  const lines = String(cleaned ?? '').split(/\n/);
  if (SENT_CODE.test(cleaned)) return true;
  return lines.some((line, i) => {
    if (!TOPIC.test(line)) return false;
    const near = `${line} ${lines[i + 1] ?? ''}`.replaceAll(HIDDEN, ' ').replace(TOKEN, ' ');
    const words = near.match(WORDS) ?? [];
    if (words.some((w) => looksPicked(w) || /^\d{3,}$/.test(w.replace(/[.!?:]+$/, '')))) return true; // a number or a mixed word next to it
    return OWN.test(line) ? GIVES.test(near) : /\b(?:login|log-in|answer|secret|key|lock|code)\b[^\n]{0,20}[:=]\s*\S/i.test(line);
  });
}

export function hideSecrets(input) {
  let hidden = 0;
  const hide = () => { hidden += 1; return HIDDEN; };
  let text = String(input ?? '').replace(ZERO_WIDTH, '');
  for (const re of RULES) text = text.replace(re, hide);
  text = text.replace(USERPASS, (m, scheme, user) => `${scheme}${user ? hide() : ''}:${hide()}@`);
  text = text.replace(AUTH_HEADER, (m, head, gap, value) => (/^(?:auth|tokens?|access|realm|and|is|in|of|to|the)\b/i.test(value) || value.includes(HIDDEN) || (!/[:=]/.test(head) && !/\d/.test(value.split(/\s/)[0]) && !/[:=]/.test(value)) ? m : `${head}${gap}${hide()}`));
  text = text.replace(QUERY, (m, head) => `${head}${hide()}`);
  text = text.replace(CLI_SHORT, (m, head) => `${head}${hide()}`);
  text = text.replace(IDENTIFIED, (m, head) => `${head}${hide()}`);
  text = text.replace(APP_PASS, (m, head) => `${head}${hide()}`);
  text = text.replace(SHORT_ASSIGN, (m, head, value) => (isValue(value) ? (hide(), `${head}${keepQuotes(value)}`) : m));
  text = text.replace(ASSIGN, (m, head, value) => (isValue(value) ? (hide(), `${head}${keepQuotes(value)}`) : m));
  text = text.replace(SPOKEN, (m, head, value) => (isValue(value) ? (hide(), `${head}${keepQuotes(value)}`) : m));
  for (const re of [NEXT_LINE, SAME_LINE, QUOTED]) text = text.replace(re, (m, head, value) => (isValue(value) ? `${head}${hide()}` : m));
  text = text.replace(AFTER_MAIL, (m, head, value) => (looksPicked(value) && !value.includes('@') ? `${head}${hide()}` : m));
  text = text.replace(MANY, (m, head) => `${head}${hide()}`);
  text = text.replace(TAGGED, (m, open, name, value, close) => (value.trim() ? `${open}${hide()}${close}` : m));
  text = text.replace(CLI, (m, head, value) => (isValue(value) ? `${head}${hide()}` : m));
  text = text.replace(OWNED, (m, gap, value, rest) => (isValue(value) ? `${gap}${hide()}${rest}` : m));
  text = text.replace(HINDI, (m, head, value, rest) => (isValue(value) ? `${head}${hide()}${rest}` : m));
  text = text.replace(KEY_IS, (m, head, value) => (/\d/.test(value) && /[a-z]/i.test(value) ? `${head}${hide()}` : m));
  text = text.split('\n').map((line) => {
    let l = line;
    if (CODE_LINE.test(l)) l = l.replace(/(?<![\w.,:/-])\d{3,8}(?![\w:/-]|[.,]\d)|(?<![\w.])\d(?:[ -]\d){3,7}(?![\w])|(?<=\b(?:pin|otp|code)\b[^\n]{0,12})\b(?:(?:zero|one|two|three|four|five|six|seven|eight|nine)(?:[ ,-]+|\b)){3,8}/gi, hide);
    if (/\b(?:safe|locker|lock|combination)\b/i.test(l)) l = l.replace(/(?<![\w])\d{1,2}(?:-\d{1,2}){2,4}(?![\w-])/g, hide);
    l = l.replace(NOW_IS, (m, head, value) => (isValue(value) ? `${head}${hide()}` : m));
    if (PASS_LINE.test(l) || CODE_LINE.test(l)) l = l.replace(WORDS, (w) => (looksPicked(w) && (!SECRET_ONLY.test(w) || /[a-z]\d{3,}$/i.test(w)) ? hide() : w));
    return l;
  }).join('\n');
  text = text.replace(CODE_AFTER, (m, head) => `${head}${hide()}`);
  text = text.replace(ACCOUNT, (m, head) => `${head}${hide()}`);
  text = text.replace(CARD, (m) => (luhn(m) ? hide() : m));
  text = text.replace(IP, (m) => (LOCAL_IP.test(m) ? m : hide()));
  text = text.replace(UPI, hide);
  // a long random string nobody named: letters and digits mixed, high entropy; hex of 32+ too
  text = text.replace(RANDOM, (m) => {
    if (/^[0-9a-f]{32,}$/i.test(m)) return hide();
    if (!/\d/.test(m) || !/[a-z]/i.test(m) || entropy(m) < 3.6) return m;
    const words = m.split(/[/_=-]+/).filter(Boolean);
    return words.some((w) => w.length >= 16 && /\d/.test(w) && /[a-z]/i.test(w) && entropy(w) >= 3.3) ? hide() : m;
  });
  return { text, hidden };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// owner: { name, emails, phones, address } (strings or lists; whatever his profile knows).
export function createOutgoing({ owner = {} } = {}) {
  const toToken = new Map(); // original text -> token
  const toText = new Map(); // token -> original text
  const counts = {};
  const totals = { hidden: 0, replaced: 0 };
  const token = (kind, original) => {
    totals.replaced += 1;
    if (!toToken.has(original)) {
      counts[kind] = (counts[kind] ?? 0) + 1;
      const t = `[[${kind}-${counts[kind]}]]`;
      toToken.set(original, t);
      toText.set(t, original);
    }
    return toToken.get(original);
  };
  const many = (v) => (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string' && x.trim().length >= 3).map((x) => x.trim());
  const names = many(owner.name).flatMap((n) => [n, ...n.split(/\s+/).filter((w) => w.length >= 4)]);
  const known = (list, kind) => {
    const all = [...new Set(list)].sort((a, b) => b.length - a.length);
    return all.length ? { kind, re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${all.map((n) => escapeRe(n).replace(/\s+/g, '\\s+')).join('|')})(?![\\p{L}\\p{N}])`, 'giu') } : null;
  };
  const people = [known(many(owner.address), 'address'), known(many(owner.phones), 'phone'), known(names, 'name')].filter(Boolean);

  function cleanText(input) {
    const src = String(input ?? '');
    if (!src) return src;
    const { text: safe, hidden } = hideSecrets(src);
    totals.hidden += hidden;
    let text = safe.replace(MAIL, (m) => token('mail', m));
    text = text.replace(LANDLINE, (m) => token('phone', m));
    text = text.replace(PHONE, (m) => (digits(m).length >= 10 && digits(m).length <= 14 ? token('phone', m) : m));
    for (const { kind, re } of people) text = text.replace(re, (m) => token(kind, m));
    return text;
  }
  // Every string in a message, tool definition or result. Pictures (images: base64) are the caller's decision, never text.
  const deep = (v, fn) => (typeof v === 'string' ? fn(v) : Array.isArray(v) ? v.map((x) => deep(x, fn)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'images' ? x : deep(x, fn)])) : v);
  const restoreText = (text) => String(text ?? '').replace(TOKEN, (t) => toText.get(t) ?? t);

  return {
    clean: (value) => deep(value, cleanText),
    // the same text without counting it: it is only looked at, not sent ("What was sent" shows what left)
    seen(value) { const before = { ...totals }; const r = deep(value, cleanText); Object.assign(totals, before); return r; },
    restore: (value) => deep(value, restoreText),
    totals: () => ({ ...totals }),
    // For a streamed answer: push(piece) -> the text that is safe to show; a half-arrived "[[na" waits for its end.
    stream() {
      let held = '';
      return {
        push(piece) {
          held += piece;
          const open = held.lastIndexOf('[');
          const from = open > 0 && held[open - 1] === '[' ? open - 1 : open;
          const wait = from >= 0 && held.length - from < 24 && /^\[(?:\[[a-z]*-?\d*\]?)?$/.test(held.slice(from)) ? from : held.length;
          const ready = held.slice(0, wait);
          held = held.slice(wait);
          return restoreText(ready);
        },
        end() { const rest = restoreText(held); held = ''; return rest; },
      };
    },
  };
}
