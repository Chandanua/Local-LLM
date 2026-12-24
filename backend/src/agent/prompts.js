// P3.3: the agent's prompt files (book 9.4, 9.5, 8.2.2). AGENT_PROMPT_VERSION goes on every run record.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillTemplate, promptText } from '../llm/prompts/index.js';
import { moreTools } from './pick-tools.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'prompts');
const FILES = ['run_system.md', 'planner.md', 'reask.md', 'compact.md'];
const TEXT = Object.fromEntries(FILES.map((f) => [f, fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n').trim()]));

export const AGENT_PROMPT_VERSION = FILES
  .reduce((hash, f) => hash.update(`${f}\0${TEXT[f]}\0`), createHash('sha256'))
  .digest('hex')
  .slice(0, 12);

export const agentPrompt = (file, values) => fillTemplate(TEXT[file], values);

// MASTER I part C: his ten rules, the same for every brain, then how a job works. Nothing in it changes from job to job, so the model server can use the start again.
export const runSystem = ({ assistantName, name }) => agentPrompt('run_system.md', { rules: fillTemplate(promptText('base.md'), { assistantName, name }) });
runSystem({ assistantName: 'a', name: 'n' });
// What changes stands at the end of the first messages (3.11).
// days: what "5 to 7 January" in his wish means (briefing/days-said.js)
// "Friday, 25 December 2026": the way he writes a date, because it is copied into his letters
export const writtenDay = (d) => { const day = new Date(d); return `${day.toLocaleDateString('en-GB', { weekday: 'long' })}, ${day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`; };
export const runNow = ({ workspace, mode, date, more = [], days = [] }) => `Now: ${date}.${days.length ? ` In his words: ${days.join('; ')}.` : ''} Your work folder: ${workspace} (all paths are relative to it). Mode: ${mode}.${more.length ? `\n${moreTools(more)}` : ''}`;
