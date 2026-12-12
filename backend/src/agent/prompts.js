// P3.3: the agent's prompt files (book 9.4, 9.5, 8.2.2). AGENT_PROMPT_VERSION goes on every run record.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillTemplate } from '../llm/prompts/index.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'prompts');
const FILES = ['run_system.md', 'planner.md', 'reask.md', 'compact.md'];
const TEXT = Object.fromEntries(FILES.map((f) => [f, fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n').trim()]));

export const AGENT_PROMPT_VERSION = FILES
  .reduce((hash, f) => hash.update(`${f}\0${TEXT[f]}\0`), createHash('sha256'))
  .digest('hex')
  .slice(0, 12);

export const agentPrompt = (file, values) => fillTemplate(TEXT[file], values);
