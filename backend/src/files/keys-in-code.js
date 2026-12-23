// MASTER I 2.2: "a push only after a search for secrets". One line of a project's file -> what kind of key stands in it, or null. Never the key itself: nobody needs to
// see it again. Stricter than the filter for the big brains (brain/outgoing.js): there a wrong hit costs nothing, here it would stop his push. So a key has to look
// like a real one: names, class names (sk-fading-circle), examples and places where it is read from the environment are none.
const entropy = (s) => { const n = {}; for (const c of s) n[c] = (n[c] ?? 0) + 1; return -Object.values(n).reduce((e, k) => e + (k / s.length) * Math.log2(k / s.length), 0); };
const EXAMPLE = /example|your|x{4,}|placeholder|dummy|sample|change.?me|redacted|fake|test[-_]?key|<|\$\{|%s|\.\.\.|(.)\1{6,}|1234567|abcdefg/i;
const real = (t, least = 3) => /\d/.test(t) && /[a-z]/i.test(t) && !EXAMPLE.test(t) && entropy(t) >= least;

const anon = (t) => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString('utf8')).role === 'anon'; } catch { return false; } };
const LOCAL_HOST = /^(?:localhost|127\.|0\.0\.0\.0|\[?::1|host\.docker\.internal|[^.]+$)/i; // a name without a dot is a neighbour in a compose file
const NO_PASSWORD = /^(?:pass(?:word)?|pwd|user(?:name)?|postgres|root|admin|secret|token|test|guest|mysql|mongo|\*+|)$/i;

// [what it is, the shape, is this one real? (the match, the file)]
const SHAPES = [
  ['a private key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|PuTTY-User-Key-File-\d/, () => true],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,})/, (m) => real(m[0])],
  ['a GitLab token', /\bglpat-[A-Za-z0-9_-]{15,}/, (m) => real(m[0])],
  ['a key of an AI service', /\b(?:sk-(?:proj-|ant-|or-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{25,}|r8_[A-Za-z0-9]{25,}|pplx-[A-Za-z0-9]{25,}|tvly-[A-Za-z0-9-]{20,})/, (m) => real(m[0], 3.5)],
  ['a Stripe key', /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|\bwhsec_[A-Za-z0-9]{20,}/, (m) => real(m[0])],
  ['an Amazon key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/, (m) => !EXAMPLE.test(m[0])],
  // the one of a Firebase page is meant to be seen
  ['a Google key', /\bAIza[A-Za-z0-9_-]{35}/, (m, file) => real(m[0]) && !/firebase|google-services/i.test(file)],
  ['a Google sign-in', /\b(?:ya29\.[A-Za-z0-9_-]{20,}|GOCSPX-[A-Za-z0-9_-]{20,}|1\/\/0[A-Za-z0-9_-]{30,})/, (m) => real(m[0])],
  ['a Slack token', /\bxox[abeoprs]-[A-Za-z0-9-]{15,}|\bxapp-[A-Za-z0-9-]{20,}/, (m) => real(m[0], 2.8)],
  ['an npm or PyPI token', /\b(?:npm_[A-Za-z0-9]{30,}|pypi-[A-Za-z0-9_-]{40,})/, (m) => real(m[0])],
  ['a key', /\b(?:SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|shpat_[a-f0-9]{24,}|dop_v1_[a-f0-9]{40,}|sbp_[a-f0-9]{30,}|lin_api_[A-Za-z0-9]{30,}|ntn_[A-Za-z0-9]{30,})/, (m) => real(m[0])],
  ['a Telegram bot’s token', /\b\d{8,10}:AA[A-Za-z0-9_-]{32,}/, (m) => real(m[0])],
  ['a secret web address of a chat', /\bhttps:\/\/(?:hooks\.slack\.com\/services\/T|(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d)[\w/-]{20,}/, (m) => !EXAMPLE.test(m[0])],
  // Supabase's "anon" key is meant to be seen
  ['a sign-in token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/, (m) => !anon(m[0])],
  ['an address with a password in it', /\b[a-z][a-z0-9+.-]{1,30}:\/\/([^\s:/@"'`<>{}$]{0,60}):([^\s:/@"'`<>{}$]{3,100})@([^\s:/@"'`<>]{3,200})/i, (m) => !NO_PASSWORD.test(m[2]) && !EXAMPLE.test(m[2]) && !LOCAL_HOST.test(m[3])],
];
// apiKey: "k3J…", TOKEN=…: a long value of mixed letters and digits behind a name that says it is one
const NAMED = /(?<![A-Za-z])([\w.-]{0,60}(?:api[_-]?key|secret|token|passw(?:or)?d|auth[_-]?key|private[_-]?key|access[_-]?key)[\w-]{0,20})["'\]\s]{0,4}(?::=|=>|[:=])\s{0,3}(["'`]?)([A-Za-z0-9+/_=.-]{20,200})\2(?=$|[\s,;)}\]])/i;
const SHOWN_ANYWAY = /public|publishable|site[_-]?key|anon|next_public|vite_|react_app_|expo_public|integrity|checksum|sha\d|hash|csrf[_-]?token[_-]?name|cancel[_-]?token/i;
const picked = (v) => ((/[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && entropy(v) >= 3.8) || (/^[a-f0-9]{32,}$/i.test(v) && entropy(v) >= 3)) && !EXAMPLE.test(v) && !/[\\/].*[\\/].*[\\/]|^[\w-]+(?:\.[\w-]+){2,}$/.test(v);

const LONGEST = 1024 * 1024; // of one line (a packed web page can be one line)
export function keyIn(line, file = '') {
  const text = line.length > LONGEST ? line.slice(0, LONGEST) : line;
  for (const [what, shape, isReal] of SHAPES) {
    for (let from = 0, n = 0; n < 50; n += 1) { // an example in front must not hide a real one behind it
      const m = shape.exec(from ? text.slice(from) : text); if (!m) break;
      if (isReal(m, file)) return what;
      from += m.index + Math.max(1, m[0].length);
    }
  }
  const m = NAMED.exec(text.length > 5000 ? text.slice(0, 5000) : text);
  return m && !SHOWN_ANYWAY.test(m[1]) && !m[3].startsWith('AIza') /* judged above */ && picked(m[3]) ? 'a key or a password' : null;
}
