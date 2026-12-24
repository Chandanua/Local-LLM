// What the fourth Offline exam showed on 24 December: five points in one line, a dark mode button that nothing listens to, "switched off" without what would help.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createRunService } from '../src/agent/runs.js';
import { createDoJob, jobReply, onePerLine } from '../src/chat/do-job.js';
import { openDb } from '../src/db/index.js';
import { createUndo } from '../src/files/undo.js';
import { parsePolicy } from '../src/permissions/policy.js';
import { createDeliverTools } from '../src/tools/deliver.js';
import { createFolders } from '../src/tools/folders.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { calls, finish } from './madeUpJob.js';
import { ruleDeps } from './ruleDeps.js';

const POLICY = parsePolicy(JSON.parse(fs.readFileSync(new URL('../policy.json', import.meta.url), 'utf8')));
let base; const dbs = [];
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-off6-'))); });
afterAll(() => { vi.restoreAllMocks(); for (const d of dbs) d.close(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

describe('five points are five lines', () => {
  it('"(1) ..., (2) ..." in one line is put one below the other, the words stay', () => {
    const said = 'Created a 5-point summary of the report with page numbers for each point: (1) Rs 3.85 crore income from water charges (page 7), (2) water from a river and two lakes (page 3), (3) the squad fixed 1,340 joints (page 11), (4) free smart meters from April (page 18), and (5) weak monsoons and costs (page 19).';
    expect(onePerLine(said)).toBe('Created a 5-point summary of the report with page numbers for each point:\n1. Rs 3.85 crore income from water charges (page 7)\n2. water from a river and two lakes (page 3)\n3. the squad fixed 1,340 joints (page 11)\n4. free smart meters from April (page 18)\n5. weak monsoons and costs (page 19).');
    expect(onePerLine('1. Tea 2. Milk 3. Rice')).toBe('1. Tea\n2. Milk\n3. Rice'); expect(onePerLine('Three steps: 1) open it; 2) click; 3) wait')).toBe('Three steps:\n1. open it\n2. click\n3. wait');
  });
  it.each(['1. Tea\n2. Milk\n3. Rice', 'It costs 3.5 lakh. Version 2. is out.', 'On 1. January and 2. January it is shut.', 'Read pages (3) and (4) first, then (5).', 'It took 2.5 hours, 3 people and 1 car.', 'Rooms 1, 2 and 3 are free.'])('leaves %j alone', (t) => { expect(onePerLine(t)).toBe(t); });
  it('it stands like that in the answer', () => { expect(jobReply({ status: 'finished', final: { summary: 'The plan: (1) read, (2) write, (3) rest.', finishStatus: 'done' }, proofs: { opened: [], files: [], changed: [], saved: [], sources: [] }, saved: [], open: true })).toBe('The plan:\n1. read\n2. write\n3. rest.'); });
});

const PAGE = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>Club</title>\n<link rel="stylesheet" href="style.css">\n</head>\n<body>\n<h1>Club</h1>\n<p>We meet in Room 12.</p>\n</body>\n</html>\n'; const CSS = 'body { background: #ffffff; color: #222222; }\n';
const WITH = (more) => PAGE.replace('<h1>Club</h1>', `<h1>Club</h1>\n${more}`); const BTN = '<button id="dark-mode-btn">Dark mode</button>'; const LISTEN = "<script>document.getElementById('dark-mode-btn').addEventListener('click', () => document.body.classList.toggle('dark'));</script>";

let n = 0;
function service() {
  n += 1; const root = path.join(base, `s${n}`); fs.mkdirSync(root); const his = path.join(root, 'site'); fs.mkdirSync(his); fs.writeFileSync(path.join(his, 'index.html'), PAGE); fs.writeFileSync(path.join(his, 'style.css'), CSS);
  const dirs = { desktop: path.join(root, 'Desktop'), documents: path.join(root, 'Documents'), downloads: path.join(root, 'Downloads') }; for (const d of Object.values(dirs)) fs.mkdirSync(d);
  const db = openDb(path.join(root, 'db')); dbs.push(db); const knownFolders = { get: async () => dirs }; const undo = createUndo({ dir: path.join(root, 'undo') }); const folders = createFolders({ knownFolders, undo }); const seen = []; let steps = [];
  const write = defineTool({ name: 'write_file', description: 'x', inputSchema: z.object({ path: z.string(), content: z.string() }), pathArgs: ['path'], readOnly: false, execute: async (a) => { fs.mkdirSync(path.dirname(a.pathAbs), { recursive: true }); fs.writeFileSync(a.pathAbs, a.content); return { path: a.path }; } });
  const registry = createRegistry([...folders.tools, ...createDeliverTools({ knownFolders }), write, defineTool({ name: 'finish', description: 'x', inputSchema: z.record(z.string(), z.unknown()), readOnly: true, execute: async () => ({}) })], { exposeFor: () => ['*'] });
  const llm = { chat: async ({ messages }) => { seen.push(structuredClone(messages)); return { message: steps.shift() ?? finish('I gave up.', 'blocked'), prompt_eval_count: 1, eval_count: 1 }; } };
  const runs = createRunService({ store: db, registry, policy: { get: () => ({ ...POLICY, approvalTimeoutSec: 60 }) }, llmFor: () => llm, model: 'm', promptVersion: 'p', budget: {}, jobsRoot: path.join(root, 'jobs'), patienceMs: 5000, offline: () => false, folders, help: ['tries'], ...ruleDeps() });
  const doJob = createDoJob({ runs, knownFolders, undo });
  return { his, dirs, seen, run: async (message, list, more = {}) => { steps = [...list]; const r = await doJob({ message, ...more }); return { ...r, now: fs.readFileSync(path.join(his, 'index.html'), 'utf8') }; } };
}
const w = (content, file = 'site/index.html') => calls(['write_file', { path: file, content }]);
const read = (messages) => messages.map((m) => String(m.content)).join('\n');

describe.runIf(process.platform === 'win32')('a button on his page', () => {
  const ASK = (s) => `Add a dark mode button to this web page. (The files are in ${s.his}.)`;
  it('one that does nothing goes back with what to write, and the page reaches him only when it works', async () => {
    const s = service(); const css = w(`${CSS}body.dark { background: #111; color: #eee; }\n`, 'site/style.css');
    const r = await s.run(ASK(s), [w(WITH(BTN)), css, finish('Added a dark mode button that toggles a .dark class.'), w(WITH(BTN).replace('</body>', `${LISTEN}\n</body>`)), finish('Added a dark mode button.')], { takes: [s.his] });
    expect(read(s.seen[3])).toMatch(/index\.html: the button “Dark mode” does nothing when it is clicked\. Put this before <\/body>|index\.html: the button “Dark mode” does nothing when it is clicked/); expect(read(s.seen[3])).toContain("classList.toggle('dark')");
    expect(r.status).toBe('finished'); expect(r.now).toContain('addEventListener'); expect(r.reply).not.toMatch(/not work yet/); expect(read(s.seen[0])).toContain('what he can press on the page really does something');
  });
  it('it stays dead: his page is left as it was, and he hears what is wrong', async () => {
    const s = service(); const again = finish('Added a dark mode button that toggles a .dark class.');
    const one = [w(WITH(BTN)), again, again, again]; const r = await s.run(ASK(s), [...one, ...one, ...one], { takes: [s.his] }); // (three tries)
    expect(r.now).toBe(PAGE); expect(r.reply).toMatch(/not what you asked for yet/); expect(r.reply).toMatch(/the button “Dark mode” does nothing when it is clicked/); expect(r.reply).not.toMatch(/toggles a/);
  });
  it('a button he did not ask for: said once to the brain, and to him if it stays', async () => {
    const s = service(); const shop = WITH('<button>Order now</button>'); const end = finish('Made the page for the tea shop.');
    const r = await s.run('Make a one-page website for my tea shop and put it on my Desktop', [w(shop, 'index.html'), w('body { color: #222; }', 'style.css'), end, end], { place: 'desktop' });
    expect(read(s.seen[3])).toMatch(/Order now/); expect(r.saved).toHaveLength(1); expect(fs.readFileSync(r.saved[0].path, 'utf8')).toContain('<style>\nbody { color: #222; }\n</style>'); expect(r.reply).toMatch(/\nOne thing does not work yet: in index\.html the button “Order now” does nothing when it is clicked\.$/);
  });
});
