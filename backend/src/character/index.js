// MASTER I 1B.12: his character. Useful first, funny second. The plain sentence is always the same, whatever the level; a joke only ever stands behind
// it. So a joke cannot change a fact, a number, a name or a step: it is never part of them.
import { DEFAULT_LEVEL, isLevel } from './levels.js';
import { LINES } from './lines.js';

// What he said without the joke behind it: what other brains, the memory and the next answer get to read.
export const withoutJoke = (m) => (m.meta?.joke && m.content.endsWith(m.meta.joke) ? m.content.slice(0, -m.meta.joke.length).trimEnd() : m.content);

const KEEP = 30; // "none twice within 30"
const aboutHim = /\b(?:you|your|yours|yourself|you're)\b/i;

// read(key, fallback) / write(key, value): app_settings. random and now: for tests.
export function createCharacter({ read, write, random = Math.random, now = () => new Date() }) {
  const settings = () => {
    const level = read('character_level', DEFAULT_LEVEL);
    return { level: isLevel(level) ? level : DEFAULT_LEVEL, aboutMe: read('character_about_me', true) !== false, local: read('character_local', false) === true };
  };
  // A line nobody heard within the last 30, or '' (then the plain sentence stands alone). spoken: read aloud, so no Kannada or Hindi words.
  const joke = (event, { spoken = false } = {}) => {
    const { level, aboutMe, local } = settings();
    const lines = Object.hasOwn(LINES, event) ? LINES[event] : null;
    if (!lines || level === 'serious' || (level === 'mild' && random() < 0.5)) return '';
    const pool = level === 'mild' ? lines.mild : level === 'spicy' ? lines.spicy : [...lines.savage, ...lines.savage, ...lines.spicy]; // savage ones twice as likely
    const recent = read('character_recent', []);
    const fresh = [...pool, ...(local && !spoken ? lines.local : [])].filter((l) => !recent.includes(l) && (aboutMe || !aboutHim.test(l)));
    if (!fresh.length) return '';
    const line = fresh[Math.floor(random() * fresh.length)];
    write('character_recent', [...recent, line].slice(-KEEP));
    return line;
  };
  return {
    settings,
    joke,
    // Mild jokes now and then, Spicy and Savage whenever something comes to mind
    inTheMood: () => { const { level } = settings(); return level !== 'serious' && (level !== 'mild' || random() < 0.5); },
    // plain: the sentence with the facts. serious: this moment is no moment for jokes.
    say: (event, plain, { serious = false, spoken = false } = {}) => {
      const line = serious ? '' : joke(event, { spoken });
      return { text: line ? `${plain}${/[.!?…:]$/.test(plain) ? '' : '.'} ${line}` : plain, plain, joke: line };
    },
    // what the start screen says: "Good morning, Chandan" and one line under it
    greeting: ({ name, timeZone }) => {
      const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(now()));
      const part = hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
      return { hi: `${part === 'night' ? 'Hello' : `Good ${part}`}${name ? `, ${name}` : ''}`, line: joke(part), part };
    },
    set: ({ level, aboutMe, local }) => {
      if (level !== undefined) write('character_level', level);
      if (aboutMe !== undefined) write('character_about_me', aboutMe);
      if (local !== undefined) write('character_local', local);
      return settings();
    },
    recent: () => read('character_recent', []),
    remember: (line) => write('character_recent', [...read('character_recent', []), line].slice(-KEEP)),
  };
}
