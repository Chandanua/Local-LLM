// The Chapter 9 prompt set (P2.5, audit M19 interim, M20). The texts are the .md files next to this module,
// copied from the build book; this module loads them once at start and fills the {{placeholders}}.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));

export const MODES = Object.freeze(['dev_buddy', 'mentor', 'code_reviewer', 'debugger', 'optimizer']);
export const DEFAULT_MODE = 'dev_buddy';
export const isMode = (mode) => MODES.includes(mode);

// Section 9.3 of the build book: careful work gets a low temperature, chatting a higher one.
export const TEMPERATURE_BY_MODE = Object.freeze({
  dev_buddy: 0.6,
  mentor: 0.5,
  code_reviewer: 0.2,
  debugger: 0.2,
  optimizer: 0.3,
});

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

// The base prompt followed by the mode's addition (section 9.3). profile also carries the model name.
// voice: true (P5.3, section 9.11) adds the voice-mode rules after the mode: short spoken sentences, no Markdown, code after a CODE: line, ask before acting.
export function buildSystemPrompt(mode, profile, now = new Date(), { voice = false } = {}) {
  const delta = promptText(`modes/${isMode(mode) ? mode : DEFAULT_MODE}.md`);
  return fillTemplate(`${promptText('base.md')}\n\n${delta}${voice ? `\n\n${promptText('voice_mode.md')}` : ''}`, {
    assistantName: profile.assistantName,
    name: profile.name,
    tone: profile.tone,
    model: profile.model,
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
for (const mode of MODES) {
  buildSystemPrompt(mode, { assistantName: 'a', name: 'n', tone: 't', model: 'm', timezone: 'UTC' }, new Date(0));
  buildSystemPrompt(mode, { assistantName: 'a', name: 'n', tone: 't', model: 'm', timezone: 'UTC' }, new Date(0), { voice: true });
}
