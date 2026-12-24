// The prompts. The texts are the .md files next to this module; it loads them once at start and fills the {{placeholders}}.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TONE } from '../../character/levels.js';
import { defaultProfile } from '../../profile.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));

// A plain talk may be a little freer, everything that has to be right gets a low temperature (kind: src/brain/kinds.js).
export const temperatureFor = (kind) => (kind === 'talk' ? 0.6 : 0.3);

// Line endings are normalised so the text and its version do not depend on how git checked the files out.
const read = (file) => readFileSync(path.join(DIR, file), 'utf8').replace(/\r\n/g, '\n').trim();

const FILES = readdirSync(DIR, { recursive: true })
  .map((file) => String(file).split(path.sep).join('/'))
  .filter((file) => file.endsWith('.md'))
  .sort();
const TEXT = Object.fromEntries(FILES.map((file) => [file, read(file)]));

// Changes whenever any prompt file changes, so an answer can be traced to the prompts that produced it.
export const PROMPT_VERSION = FILES.reduce((hash, file) => hash.update(`${file}\0${TEXT[file]}\0`), createHash('sha256'))
  .digest('hex')
  .slice(0, 12);

export const promptText = (file) => {
  if (!Object.hasOwn(TEXT, file)) throw new Error(`No prompt file ${file}`);
  return TEXT[file];
};

// Fills {{name}} style placeholders in one pass. A value is never searched for placeholders itself.
export function fillTemplate(text, values) {
  return text.replace(/\{\{([^{}]+)\}\}/g, (_, key) => {
    const name = key.trim();
    if (!Object.hasOwn(values, name)) throw new Error(`No value for the prompt placeholder {{${name}}}`);
    return String(values[name]);
  });
}

const formatDate = (now, timeZone) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(now);

// MASTER I part C: his ten rules, the same for every brain, then what this kind of answer needs, and last what changes (so the start stays the same
// and the model server does not have to read it again). tone: always one of character/levels.js, in a serious moment the serious one.
// voice: the answer is spoken (the voice speaks English only). care: he may be in danger (character/mood.js).
export function buildSystemPrompt(profile, now = new Date(), { voice = false, care = false, tone = TONE.serious } = {}) {
  const wants = !profile.style || profile.style === defaultProfile().style ? [] : profile.style.split('; ').filter((p) => !(voice && /^in (?!English\b)[A-Z]/.test(p))); // "make your answers shorter" (chat/about-me.js)
  const parts = ['base.md', 'chat.md', voice ? 'voice_mode.md' : 'text.md', ...(care ? ['care.md'] : []), ...(wants.length ? ['style.md'] : []), 'last.md'];
  return fillTemplate(parts.map(promptText).join('\n\n'), {
    assistantName: profile.assistantName,
    name: profile.name,
    tone,
    style: wants.join('; '),
    timezone: profile.timezone,
    date: formatDate(now, profile.timezone),
  });
}

// P5.5 (book 9.12): the morning briefing prompt. values = the strings of renderFacts() (runs, approvals, reminders, pending_facts, workspaces, system, failed_jobs, held).
export function buildBriefingPrompt(profile, date, values) {
  return fillTemplate(promptText('briefing.md'), { name: profile.name, date, ...values });
}
const BRIEFING_KEYS = ['runs', 'approvals', 'reminders', 'pending_facts', 'workspaces', 'system', 'failed_jobs', 'held'];
buildBriefingPrompt({ name: 'n' }, 'd', Object.fromEntries(BRIEFING_KEYS.map((k) => [k, 'x'])));

// A prompt file with a placeholder nobody fills must stop the server at start, not reach the model.
for (const voice of [true, false]) buildSystemPrompt({ assistantName: 'a', name: 'n', timezone: 'UTC', style: 's' }, new Date(0), { voice, care: true });
