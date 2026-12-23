// The security review of I2, 23 December 2026, in the whole app: what must not leave the laptop, and his No that must count everywhere.
import path from 'node:path';
import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createKnownFolders } from '../../src/sandbox/known-folders.js';
import { episodeFrom, lessonFrom, candidatesFrom, autoConfirmable } from '../../src/memory/extract.js';
import { memoryRefuses, saysRemember, withoutPrivate } from '../../src/memory/guard.js';
import { createLocks } from '../../src/permissions/locks.js';
import { gatherFacts } from '../../src/briefing/facts.js';
import { leansOn, madeFromPrivate } from '../../src/brain/private.js';
import { z } from 'zod';
import { emptyRun, reduceRunEvent } from '../../../frontend/src/lib/runs.js';
import { createRunService } from '../../src/agent/runs.js';
import { openDb } from '../../src/db/index.js';
import { parsePolicy } from '../../src/permissions/policy.js';
import { createRegistry, defineTool } from '../../src/tools/registry.js';
import { ruleDeps } from '../ruleDeps.js';
import { FINISH, calls, has, toolCall, world } from './world.js';

vi.setConfig({ testTimeout: 20000 });
const onWindows = it.runIf(process.platform === 'win32'); // Control knows only folders of Windows
const box = (folder) => ({ root: folder, exec: async () => ({ exitCode: 0, status: 'ok', stdout: '', stderr: '', durationMs: 1 }) });
let w; let n = 0;
beforeAll(async () => { vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); w = await world('review-app'); });
afterAll(async () => { await w.close(); vi.restoreAllMocks(); });
const desktopOf = () => { n += 1; const dir = path.join(w.base, `Desktop${n}`); fs.mkdirSync(dir); return dir; };
const make = (desktop, env) => w.make({ boxFor: box, knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }) }, env);
const fact = (predicate, object) => { const { memory } = w.app.locals; const f = memory.addFact({ subject: 'user', predicate, object, kind: 'profile', confidence: 1, provenance: 'user_said', status: 'pending', quote: 'made up' }, 'user'); memory.confirm(f.id, 'user'); return f; };
const lastMeta = (chat) => w.app.locals.chatStore.load(chat).messages.at(-1).meta;
const agent = (...list) => { for (const [name, args] of list) w.stub.state.agentScript.push({ tool_calls: [toolCall(name, args)] }); };
const said = (r) => r.events.filter((e) => e.event === 'token').map((e) => e.data.t).join('');

describe('B4, C-H2: his Never for project files', () => {
  const SECRET = 'a room costs 1450 rupees';
  const run = async (set) => {
    n += 1; const project = path.join(w.base, `StayNet${n}`); fs.mkdirSync(project); fs.writeFileSync(path.join(project, 'plan.txt'), SECRET);
    w.make({}, { WORKSPACES: project }); await w.brain({ cloud: true, mode: 'free' });
    const { control, runs } = w.app.locals; control.show(project); set(control, project);
    w.answers.push(calls(['read_file', { path: 'plan.txt' }]), calls(['finish', FINISH])); agent(['finish', FINISH]);
    const { runId } = runs.start({ goal: 'What is the plan?', workspace: project, mode: 'auto', planFirst: false });
    let asked = 0; runs.subscribe(runId, (e, d) => { if (e === 'approval_request') setTimeout(() => runs.answer(runId, d.approvalId, 'deny'), 0); if (e === 'ask_brain') { asked += 1; setTimeout(() => { w.brain({ cloud: false, ask: d.id }).then(() => {}); }, 0); } });
    await runs.idle(); return { calls: w.sent.length, left: has(w, SECRET), asked };
  };
  onWindows('a yes from before counts', async () => { expect(await run(() => {})).toMatchObject({ left: true }); });
  onWindows.each([['Never for all projects', (c) => c.apply({ id: 'cfile', level: 0 })], ['Never for this folder', (c, p) => c.apply({ folder: p, id: 'cfile', level: 0 })], ['the big brain Off for this folder', (c, p) => c.apply({ folder: p, id: 'cloud', level: 0 })], ['the big brain Off', (c) => c.apply({ id: 'cloud', level: 0 })]])('%s: nothing leaves, and nobody asks', async (_name, set) => { expect(await run(set)).toEqual({ calls: 0, left: false, asked: 0 }); });
  onWindows('the big brain on Ask for this folder: he is asked for this job, and his No counts', async () => { expect(await run((c, p) => c.apply({ folder: p, id: 'cloud', level: 1 }))).toEqual({ calls: 0, left: false, asked: 1 }); expect(w.app.locals.control.level('cloud')).toBe(2); });
});

describe('B5, C-H6: a long job', () => {
  it('memory read first in a step of nine things: the job stays here from then on', async () => {
    make(desktopOf()); await w.brain({ cloud: true, mode: 'free' });
    const f = fact('blood_group', 'AB negative'); await w.app.locals.memoryService.embedItems([{ item: `fact:${f.id}`, text: 'user blood group: AB negative' }]);
    w.answers.push(calls(['memory_search', { query: 'blood group' }], ['write_file', { path: 'data.txt', content: 'the quick brown fox jumps over the lazy dog, again and again. '.repeat(1700) }], ...Array.from({ length: 6 }, () => ['list_dir', { path: '.' }])), calls(['list_dir', { path: '.' }]), calls(['list_dir', { path: '.' }]));
    for (let i = 0; i < 6; i += 1) agent(['finish', { ...FINISH, status: 'partial', summary: 'Stopped.' }]);
    await w.chat(await w.newChat(), 'Make a small emergency note as a text file and put it on my Desktop');
    expect(w.sent.length).toBe(1); expect(has(w, 'AB negative')).toBe(false);
  });
});

describe('B10: his No to saving', () => {
  const job = async ({ set = () => {}, answer = 'deny', saveFirst = true }) => {
    const desktop = desktopOf(); make(desktop); const { control, runs } = w.app.locals; set(control, desktop); const cards = [];
    agent(['write_file', { path: 'qr.txt', content: 'hello' }], ...(saveFirst ? [['save_to', { path: 'qr.txt', place: 'desktop' }]] : []), ['finish', { ...FINISH, summary: 'Made qr.txt.', changed_files: ['qr.txt'] }]);
    const timer = setInterval(() => { for (const a of runs.pendingApprovals()) if (!cards.some((c) => c.id === a.approvalId)) { cards.push({ id: a.approvalId, question: a.question }); runs.answer(a.runId, a.approvalId, answer); } }, 20);
    const r = await w.chat(await w.newChat(), 'Make a text file with hello and put it on my Desktop'); clearInterval(timer);
    return { files: fs.readdirSync(desktop), cards: cards.map((c) => c.question), reply: said(r) };
  };
  it('Free: a forgotten file is handed over', async () => { expect((await job({ saveFirst: false })).files).toEqual(['qr.txt']); });
  it('Ask, and he says No: nothing is saved, and the answer says so', async () => { const r = await job({ set: (c) => c.apply({ id: 'desk', level: 1 }) }); expect(r.files).toEqual([]); expect(r.cards).toHaveLength(1); expect(r.reply).toMatch(/not (?:saved|on your Desktop)/i); expect(r.reply).not.toMatch(/is on your Desktop/); });
  it('Off: nothing is saved, nobody asks, and the answer says why', async () => { const r = await job({ set: (c) => c.apply({ id: 'desk', level: 0 }) }); expect(r.files).toEqual([]); expect(r.cards).toEqual([]); expect(r.reply).toMatch(/Control/); });
  onWindows('Off for that folder only: the same', async () => { expect((await job({ set: (c, d) => c.apply({ folder: d, id: 'desk', level: 0 }) })).files).toEqual([]); });
  it('Ask, and the job forgot to save: not saved behind his back', async () => { const r = await job({ set: (c) => c.apply({ id: 'desk', level: 1 }), saveFirst: false }); expect(r.files).toEqual([]); expect(r.reply).toMatch(/Control|not saved/); });
});

describe('C-H3 to C-H5, C-M5: what was made from private things stays here', () => {
  for (const mode of ['smart', 'free']) {
    const next = mode === 'smart' ? 'Ask the big one: why is the sky blue?' : 'Why is the sky blue?';
    const later = async (chat, needle) => { await w.chat(chat, 'What is the capital of Peru?'); await w.chat(chat, next); expect(has(w, needle)).toBe(false); expect(w.sent.length).toBeGreaterThan(0); };
    it(`the answer to "Forget ...", ${mode}`, async () => { w.make(); await w.brain({ cloud: true, mode }); const f = fact('exam_date', '12 March at 9 in Mysuru'); await w.app.locals.memoryService.embedItems([{ item: `fact:${f.id}`, text: 'my exam date' }]); const c = await w.newChat(); expect(said(await w.chat(c, 'Forget my exam date'))).toMatch(/12 March/); expect(madeFromPrivate(lastMeta(c))).toBe(true); await later(c, '12 March at 9'); });
    it(`the answer of a job that read his memory, ${mode}`, async () => {
      make(desktopOf()); await w.brain({ cloud: true, mode }); fact('blood_group', 'AB negative'); const c = await w.newChat();
      if (mode === 'free') w.answers.push(calls(['memory_search', { query: 'blood group' }])); else agent(['memory_search', { query: 'blood group' }]);
      agent(['finish', { ...FINISH, status: 'partial', summary: 'I need the name of your doctor. Your blood group is AB negative.' }]);
      await w.chat(c, 'Make a small emergency card with my blood group as a text file and put it on my Desktop'); expect(madeFromPrivate(lastMeta(c))).toBe(true); await later(c, 'AB negative');
    });
  }
  it('a job that read nothing private is an ordinary answer', async () => { make(desktopOf()); await w.brain({ cloud: true, mode: 'smart' }); const c = await w.newChat(); agent(['write_file', { path: 'a.txt', content: 'x' }], ['save_to', { path: 'a.txt', place: 'desktop' }], ['finish', { ...FINISH, changed_files: ['a.txt'] }]); await w.chat(c, 'Make a text file with x and put it on my Desktop'); expect(lastMeta(c).private).toBe(false); });
  it('the morning briefing, and answers from before this rule', () => { expect(madeFromPrivate({ briefing: true })).toBe(true); expect(madeFromPrivate({ job: { runId: 'x' } })).toBe(true); expect(madeFromPrivate({ memoryForgot: null })).toBe(true); expect(madeFromPrivate({ job: { runId: 'x' }, private: false })).toBe(false); expect(madeFromPrivate({})).toBe(false); });
  it('a question that leans on a private answer', () => { for (const q of ['How much is that in dollars?', 'And in euros?', 'Why?', 'Explain it again', 'What about the second one?']) expect(leansOn(q), q).toBe(true); for (const q of ['thanks a lot', 'What is the capital of Peru?', 'Write a function that reverses a string in Python']) expect(leansOn(q), q).toBe(false); });
});

describe('C-M4: a yes goes to the job that asked', () => {
  it('in Ask, two questions, two answers', async () => {
    make(desktopOf()); w.app.locals.control.apply({ id: 'cloud', level: 1 }); await w.brain({ mode: 'free' }); const { runs } = w.app.locals; const asks = [];
    const start = (goal) => { const { runId } = runs.start({ goal, workspace: null, mode: 'auto', planFirst: false }); runs.subscribe(runId, (e, d) => { if (e === 'ask_brain') asks.push(d); }); return runId; };
    for (let i = 0; i < 6; i += 1) agent(['finish', { ...FINISH, status: 'blocked', summary: 'I cannot.' }]);
    const id = start('Make a file'); for (let i = 0; i < 100 && !asks.length; i += 1) await new Promise((r) => { setTimeout(r, 50); });
    expect(asks[0]).toMatchObject({ runId: id }); expect(typeof asks[0].id).toBe('string');
    await w.brain({ cloud: true }); await new Promise((r) => { setTimeout(r, 200); }); expect(w.sent).toHaveLength(0); // the card of the chat is not the card of this job
    await w.brain({ cloud: false, ask: asks[0].id }); await runs.idle(); expect(w.sent).toHaveLength(0);
  });
});

describe('B8, B11: what memory keeps', () => {
  const summary = 'The user asked for a QR code maker. The user has diabetes, takes insulin, and their salary is 80,000 rupees a month. Their Aadhaar number is 2345 6789 0123. It was saved on the Desktop.';
  it('a summary loses the sentences it may not keep, and only those', () => {
    expect(episodeFrom({ summary, outcome: 'success', lessons: 'The user has diabetes.' })).toMatchObject({ summary: 'The user asked for a QR code maker. It was saved on the Desktop.', lessons: null });
    expect(lessonFrom({ summary, outcome: 'success', lesson: 'His card is 4111 1111 1111 1111.' })).toMatchObject({ summary: 'The user asked for a QR code maker. It was saved on the Desktop.', lesson: null });
    expect(withoutPrivate('Built a health app with a salary calculator. Use pnpm in this project.')).toBe('Built a health app with a salary calculator. Use pnpm in this project.');
  });
  it.each([['salary', '80,000 rupees a month at his company'], ['takes', 'anxiety tablets before every exam'], ['condition', 'PCOS'], ['takes', 'Metformin'], ['had', 'a fever last week'], ['has', 'a heart problem'], ['rent', '18k'], ['ctc', '12 LPA'], ['sees', 'a counsellor']])('%s %s only when he says remember', (predicate, object) => { expect(memoryRefuses({ predicate, object })).toMatch(/remember/); expect(memoryRefuses({ predicate, object }, { asked: true })).toBeNull(); });
  it.each([['project', 'is building a salary calculator app'], ['studies', 'a course on chronic disease models'], ['health_app', 'is building a health app']])('%s %s is his work', (predicate, object) => { expect(memoryRefuses({ predicate, object })).toBeNull(); });
  it.each(['Remember that I take insulin', 'Please remember my blood group is O+', 'I take insulin. Remember that.', "Don't forget: I am allergic to nuts", 'Can you remember that my salary is 80000?', 'Jarvis, remember my exam', 'Make a note that I have asthma'])('“%s” asks him to remember', (t) => { expect(saysRemember(t)).toBe(true); });
  it.each(["I can't remember if I took my insulin today", 'Do you remember my salary? It is 80,000', 'My salary is 80,000. I do not want you to remember my salary', "Don't remember this: I have diabetes", 'Can you remember what my salary was?', 'I remember that I had asthma'])('“%s” does not', (t) => { expect(saysRemember(t)).toBe(false); });
  it('health and money wait for his click, also when he asked', () => { const messages = [{ id: 'm1', role: 'user', content: 'Remember that I take insulin. I like filter coffee.' }]; const f = (object, quote) => candidatesFrom({ facts: [{ subject: 'user', predicate: 'takes', object, quote, kind: 'profile', confidence: 1 }] }, messages).kept[0]; expect(autoConfirmable(f('insulin', 'I take insulin'))).toBe(false); expect(autoConfirmable(f('filter coffee', 'I like filter coffee'))).toBe(true); });
});

describe('A4, A5: his own program, and folders the box can write to', () => {
  it('A4 the program he is running is never changed by a tool; a copy in the work box is', () => {
    const locks = createLocks({ ownCode: ['E:\\Projects\\Local-LLM'], realOf: (p) => p }); const write = (p) => locks.path(p, { write: true });
    expect(write('E:\\Projects\\Local-LLM\\backend\\app.js')).toMatchObject({ lock: 'rules' }); expect(write('e:/projects/local-llm/backend/mcp.json')).toMatchObject({ lock: 'rules' }); expect(locks.path('E:\\Projects\\Local-LLM\\backend\\app.js')).toBeNull(); expect(write('E:\\AgentWS\\Local-LLM\\backend\\app.js')).toBeNull(); expect(write('E:\\Projects\\Local-LLM-notes\\a.txt')).toBeNull();
  });
  onWindows('A4 the app knows its own folder', () => { w.make(); expect(w.app.locals.locks.path(path.resolve('app.js'), { write: true })).toMatchObject({ lock: 'rules' }); });
  it('A5 the briefing starts no git of Windows in a folder of the work box', async () => {
    const boxed = path.join(w.base, 'ws'); const own = path.join(w.base, 'own'); for (const d of [path.join(boxed, 'Copy'), own]) fs.mkdirSync(d, { recursive: true }); const seen = [];
    const facts = await gatherFacts({ db: { all: () => [], get: () => null }, jobs: { list: () => [] }, runs: { pendingApprovals: () => [] }, workspaces: [path.join(boxed, 'Copy'), own], boxed, diskRoots: [], ollama: { version: async () => ({ ok: false }) }, git: async (d) => { seen.push(d); return { branch: 'main', ahead: 0, behind: 0, uncommitted: 0 }; } });
    expect(seen).toEqual([own]); expect(facts.repos.map((r) => r.name)).toEqual(['own']);
  });
});

describe('A12, B19, C-L1, the page', () => {
  const locks = createLocks({ realOf: (p) => p });
  it.each(['cat .{e,x}nv', 'cat .[!a]nv', 'cat .[^a]nv', 'cat .*', 'cp .??* out/', 'tar cf a.tar .e*', 'cat .{ssh,x}/id_rsa', 'head -1 config/.{env,envrc}'])('A12 “%s” reaches a secret file', (c) => { expect(locks.command(c)).toMatchObject({ lock: 'secrets' }); });
  it.each(['ls -d .*', 'find . -name ".*"', 'cat src/*.js', 'cp {a,b}.txt out/', 'cat [!a]bc.txt', 'mkdir -p src/{lib,test}', 'constructor', 'toString x', '__proto__'])('A12, A13 “%s” does not', (c) => { expect(locks.command(c)).toBeNull(); });
  it('B19 a call that is never allowed is refused before a tool looks at anything', async () => {
    const looked = []; const store = openDb(path.join(w.base, 'b19')); const raw = JSON.parse(fs.readFileSync(path.resolve('policy.json'), 'utf8')); const policy = parsePolicy(raw);
    const registry = createRegistry([defineTool({ name: 'delete_files', description: 'x', inputSchema: z.object({ paths: z.array(z.string()) }), readOnly: false, risk: 'high', facts: async ({ paths }) => { looked.push(...paths); return { count: 1 }; }, execute: () => ({ ok: true }) })], { exposeFor: () => ['delete_files'] });
    const script = [['delete_files', { paths: ['C:\\Windows\\System32\\x.dll'] }], ['finish', FINISH]]; const llm = { chat: async () => ({ message: { role: 'assistant', content: '', tool_calls: [toolCall(...script.shift())] } }) };
    const runs = createRunService({ store, registry, llmFor: () => llm, model: 'fake', promptVersion: 't', budget: {}, policy: { get: () => policy }, ...ruleDeps(), jobsRoot: path.join(w.base, 'jobs19') });
    const { runId } = runs.start({ goal: 'x', workspace: null, mode: 'auto', planFirst: false }); await runs.idle();
    expect(runs.audit(runId)[0]).toMatchObject({ rule_id: 'lock-windows' }); expect(looked).toEqual([]); store.close();
  });
  it('C-L1 the brain hears the place and the name, not the path with his account in it', async () => {
    const desktop = desktopOf(); make(desktop); await w.brain({ cloud: true, mode: 'free' });
    w.answers.push(calls(['write_file', { path: 'a.txt', content: 'x' }]), calls(['save_to', { path: 'a.txt', place: 'desktop' }]), calls(['finish', { ...FINISH, changed_files: ['a.txt'] }]), (await import('./world.js')).text('{"ok": true, "problems": []}'));
    agent(['finish', { ...FINISH, changed_files: ['a.txt'] }]); await w.chat(await w.newChat(), 'Make a text file with x and put it on my Desktop');
    expect(fs.readdirSync(desktop)).toEqual(['a.txt']); expect(w.sent.length).toBeGreaterThan(2); expect(has(w, path.basename(desktop))).toBe(false);
  });
  it('C-M1 no other page may put Jarvis in a frame', async () => { w.make(); expect((await w.get('/api/settings/brain')).headers['x-frame-options']).toBe('DENY'); });
  it('C-M4 the runs page shows the question of its own job, and takes it away', () => { let s = reduceRunEvent(emptyRun(), 'ask_brain', { runId: 'r', id: 'q1' }); s = reduceRunEvent(s, 'ask_brain', { runId: 'r', id: 'q1' }); expect(s.questions).toEqual([{ id: 'q1', kind: 'ask_brain', text: undefined }]); expect(reduceRunEvent(s, 'ask_brain_done', { id: 'q1' }).questions).toEqual([]); });
});
