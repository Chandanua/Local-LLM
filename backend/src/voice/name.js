// MASTER I, I6: what the speech model wrote, read by sound. Three small jobs, no model:
//  callOf    the second check of the wake word: is his name in the sentence, and what comes after it?
//  appSaid   "open order beta" -> Open WhatsApp Beta. Sure: the right name goes into the sentence. Not sure: "Did you say …?", never a guess.
//  hisWords  the words the speech model should expect (his apps, folders, projects), as its prompt.
import { dlRatio, matchApp, tokenSim } from '../sandbox/start-apps.js';

const words = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
const big = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const HELLO = new Set(['hey', 'hi', 'hello', 'ok', 'okay', 'so', 'yo']);
export const LOOSE = 0.65; // his name in the first place of the sentence, after the detector already said "maybe": "Javas," "Charvis," count

// names: ['Jarvis', his own name for him]. -> { named, text }: text is what follows the name ('' when it was only the name).
export function callOf(text, names = ['Jarvis']) {
  const parts = [...String(text ?? '').matchAll(/\S+/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, w: words(m[0]).join('') })).filter((p) => p.w);
  const wanted = names.map((n) => words(n).join('')).filter((n) => n.length >= 2);
  const first = parts.findIndex((p) => !HELLO.has(p.w));
  let best = null;
  const see = (i, n, like) => { if (like && (!best || i < best.i || (i === best.i && like > best.like))) best = { i, n, like }; };
  parts.forEach((p, i) => {
    for (const name of wanted) {
      for (const n of [1, 2]) { // "Jar vis, open …" is two words for the speech model
        const said = parts.slice(i, i + n).map((x) => x.w).join('');
        if (i + n > parts.length || (n === 2 && Math.abs(said.length - name.length) > 1)) continue;
        const like = said === name ? 2 : Math.max(tokenSim(said, name) >= 0.8 ? tokenSim(said, name) : 0, i === first && n === 1 && name.length >= 5 && dlRatio(said, name) >= LOOSE ? LOOSE : 0);
        see(i, n, like);
      }
    }
  });
  if (!best) return { named: false, text: String(text ?? '').trim() };
  const rest = String(text).slice(parts[best.i + best.n - 1].end).replace(/^[\s,.;:!?…-]+/, '').trim();
  return { named: true, text: words(rest).length ? big(rest) : '' };
}

const OPEN = /^((?:(?:can|could|would|will) you |please |now |just )*)(open|launch|start|close|quit|switch to)((?: up)?(?: the| my)?) (.+?)((?: app| for me| now| please)*)([.!?]*)$/i;
const NOT_AN_APP = /\b(folders?|files?|documents?|reports?|pages?|websites?|site|link|chats?|mails?|tabs?|windows|songs?|videos?|it|that|this|them|an?|and|then|with|in|on|from|timer|download|downloads|desktop)\b|[./\\]/i;
export const MAYBE = 0.3; // under it nothing on his PC sounds like what was heard ("vias code" 0.34, "order beta" 0.43; a name he does not have: 0)

// apps: [{ name }] of the Start menu. -> { text } | { text, maybe: { name, text } }
export function appSaid(text, apps) {
  const m = OPEN.exec(String(text ?? '').trim());
  if (!m || NOT_AN_APP.test(m[4]) || words(m[4]).length > 5 || !apps?.length) return { text };
  const found = matchApp(m[4], apps);
  const as = (name) => big(`${m[1]}${m[2]} ${name}${m[5]}${m[6]}`);
  if (found.kind === 'one') return { text: as(found.app.name) };
  const [one, two] = found.candidates ?? [];
  if (found.kind === 'none' && one?.score >= MAYBE && one.score - (two?.score ?? 0) >= 0.03) return { text, maybe: { name: one.name, text: as(one.name) } };
  return { text };
}

const DULL = /\b(uninstall|readme|read me|help|documentation|manual|website|release notes|license|faq|about|setup|install|wizard|tools?|x86|x64|administrat\w+|odbc|iscsi|debuggable|module docs|command prompt for)\b/i;
export const PROMPT_CHARS = 600; // the speech model reads at most about 220 tokens before the sound
export function hisWords({ apps = [], folders = [], projects = [], names = [] } = {}) {
  const seen = new Set(); const out = []; let length = 0;
  for (const raw of [...names, ...projects, ...folders, ...apps.filter((a) => !DULL.test(a))]) {
    const name = String(raw ?? '').replace(/[^\p{L}\p{N} .+&'-]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (name.length < 3 || name.length > 40 || seen.has(name.toLowerCase())) continue;
    if (length + name.length + 2 > PROMPT_CHARS) break;
    seen.add(name.toLowerCase()); out.push(name); length += name.length + 2;
  }
  return out.length ? `${out.join(', ')}.` : '';
}
