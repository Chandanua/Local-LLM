// MASTER I 1B.8: homework. A job a bigger brain had to do becomes a recipe, the laptop brain practises it alone, and jobs like it stay at home.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { sseEvents } from '../eval/sse.mjs';
import { loadConfig } from '../src/config/index.js';
import { openDb } from '../src/db/index.js';
import { createHomework, goodVariation, judge } from '../src/homework/practice.js';
import { otherFiles, readThing, sameWords, thingKey, thingPrompt } from '../src/homework/alike.js';
import { createRecipes, recipeFrom, recipeText } from '../src/homework/recipes.js';
import { createForeground } from '../src/lib/foreground.js';
import { createKnownFolders } from '../src/sandbox/known-folders.js';
import { createCaptureBridge } from '../src/screen/bridge.js';
import { startStubOllama, toolCall } from './stubOllama.js';

let base;
beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-homework-'));
});
afterAll(() => { vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true }); });

const WISH = 'Make a QR code maker in Python and put it on my Desktop';
const recipe = (more = {}) => ({ runId: 'r1', wish: WISH, kind: 'code', place: 'desktop', madeBy: 'Big', steps: [{ do: 'write', path: 'qr.py' }, { do: 'run', command: 'python qr.py hi' }, { do: 'save', path: 'qr.py', place: 'desktop', name: 'qr.py' }], files: [{ path: 'qr.py', text: 'print("qr")\n' }], results: ['qr.py'], ...more });

// the rows of a run as the steps table has them
const row = (tool, args, result, ok = true) => ({ kind: 'tool', tool, args_json: JSON.stringify(args), result_json: JSON.stringify({ toolCallId: 't', ok, result }) });
const ran = (command, exitCode = 0, more = {}) => row('run_shell', { command, ...more }, { exitCode, status: exitCode ? 'failed' : 'ok' });
// the file names of a "does it open?" command of box.js
const namesIn = (command) => (command.startsWith('python -I -c') ? [...command.slice(command.lastIndexOf('\n') + 2).matchAll(/'([^']+)'/g)].map((m) => m[1]) : []);
let folders = 0;
function finishedRun(rows, { files = {}, saved = [], status = 'finished', final = {} } = {}) {
  const workspace = path.join(base, 'jobs', `2026-12-23-${folders += 1}`);
  const desk = path.join(workspace, '.saved');
  fs.mkdirSync(desk, { recursive: true });
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(workspace, name)), { recursive: true }); fs.writeFileSync(path.join(workspace, name), text); }
  const saves = saved.map((name) => { fs.writeFileSync(path.join(desk, name), 'x'); return row('save_to', { path: name, place: 'desktop' }, { saved: true, name, path: path.join(desk, name), place: 'desktop' }); });
  const steps = [...rows, ...saves, { kind: 'final', result_json: JSON.stringify({ workspace, changedFiles: Object.keys(files), ...final }) }];
  return { id: `run${folders}`, status, steps, workspace };
}

describe('a recipe from a finished job', () => {
  it('holds the steps that worked, once each, and the files as they were at the end', () => {
    const run = finishedRun([
      ran('ls -la'), ran('python make.py', 1), row('write_file', { path: 'make.py' }, { path: 'make.py' }), ran('python make.py'), row('apply_patch', { path: 'make.py' }, { path: 'make.py' }),
      row('write_file', { path: 'site/index.html' }, { path: 'site/index.html' }), ran('pip install qrcode'), ran('python make.py'), ran('test -f index.html', 0, { cwd: 'site' }), row('write_file', { path: 'gone.txt' }, { path: 'gone.txt' }),
      row('write_file', { path: 'no.txt' }, { error: { code: 'X' } }), row('memory_search', { query: 'x' }, { hits: [] }),
    ], { files: { 'make.py': 'print("the last version")\n', 'site/index.html': '<p>hi</p>' }, saved: ['out.xlsx'] });
    const r = recipeFrom(run, { wish: `  ${WISH} `, kind: 'code', place: 'desktop', madeBy: 'Big' });
    expect(r).toMatchObject({ runId: run.id, wish: WISH, results: ['out.xlsx'], files: [{ path: 'make.py', text: 'print("the last version")\n' }, { path: 'site/index.html' }] });
    expect(r.steps).toEqual([
      { do: 'write', path: 'make.py' }, { do: 'write', path: 'site/index.html' }, { do: 'run', command: 'python make.py' }, { do: 'run', command: 'test -f index.html', cwd: 'site' },
      { do: 'save', path: 'out.xlsx', place: 'desktop', name: 'out.xlsx' },
    ]);
  });
  it('3.11: after a fresh start only the steps of the last try count', () => {
    const at = (n, r) => ({ ...r, n });
    const run = finishedRun([at(1, row('write_file', { path: 'old.py' }, { path: 'old.py' })), at(2, ran('python old.py --x')), at(5, row('write_file', { path: 'new.py' }, { path: 'new.py' })), at(6, ran('python new.py'))],
      { files: { 'old.py': 'left over', 'new.py': 'works' }, saved: [], final: { tries: [{ why: 'stuck', step: 4 }], changedFiles: ['new.py'] } });
    expect(recipeFrom(run, { wish: WISH, kind: 'code', place: 'desktop', madeBy: 'x' })).toMatchObject({ steps: [{ do: 'write', path: 'new.py' }, { do: 'run', command: 'python new.py' }], files: [{ path: 'new.py' }] });
  });
  it('the old work folder by its full name becomes "here"', () => {
    const run = finishedRun([], { files: { 'a.py': 'x' }, saved: ['a.py'] });
    run.steps.unshift(row('write_file', { path: 'a.py' }, { path: 'a.py' }), ran(`python /home/agent/ws/jobs/${path.basename(run.workspace)}/a.py && cd "/home/agent/ws/jobs/${path.basename(run.workspace)}"`));
    expect(recipeFrom(run, { wish: WISH, kind: 'code', place: 'desktop', madeBy: 'Big' }).steps[1].command).toBe('python ./a.py && cd "."');
  });
  it('no recipe from what cannot be repeated', () => {
    const of = (rows, o, more = {}) => recipeFrom(finishedRun(rows, o), { wish: WISH, kind: 'code', place: 'desktop', madeBy: 'Big', ...more });
    const write = (p) => row('write_file', { path: p }, { path: p });
    expect(of([write('a.py')], { files: { 'a.py': 'x' }, saved: ['a.py'] })).not.toBeNull();
    expect(of([write('a.py')], { files: { 'a.py': 'x'.repeat(40001) }, saved: ['a.py'] })).toBeNull(); // too long
    expect(of([write('a.py')], { files: { 'a.py': 'x\0y' }, saved: ['a.py'] })).toBeNull(); // not text
    expect(of([write('../a.py')], { files: { 'b.py': 'x' }, saved: ['b.py'] })).toBeNull(); // outside
    expect(of([ran('python x.py', 0, { cwd: '..' })], { files: { 'b.py': 'x' }, saved: ['b.py'] })).toBeNull();
    expect(of([ran('python x.py')], {})).toBeNull(); // nothing came out
    expect(of([write('a.py')], { files: { 'a.py': 'x' }, saved: ['a.py'] }, { wish: ' ' })).toBeNull();
  });
  it('what the laptop brain reads: the old wish, the steps, the program that ran first, never more than about 2,000 tokens', () => {
    const r = recipe({ files: [{ path: 'notes.md', text: 'n'.repeat(9000) }, { path: 'qr.py', text: 'print("qr")\n' }] });
    const t = recipeText(r);
    expect(t).toContain(`The old wish: "${WISH}"`);
    expect(t).toContain('1. wrote qr.py\n2. ran: python qr.py hi\n3. saved qr.py to the Desktop');
    expect(t.indexOf('qr.py:\n<<<\nprint("qr")\n>>>')).toBeLessThan(t.indexOf('notes.md:'));
    expect(t).toContain('(the rest is not shown)');
    expect(t.length).toBeLessThan(7300);
  });
});

describe('which jobs are alike', () => {
  it.each([
    ['QR code maker', 'qr code generator program'], ['invoice', 'PDF bill'], ['slides', 'a presentation'], ['timetable', 'schedule'], ['money sheet', 'budget spreadsheet'], ['CSV to JSON', 'convert csv to json'], ['resize pictures', 'shrink images'],
  ])('%s = %s', (a, b) => { expect(thingKey(a)).toBe(thingKey(b)); expect(thingKey(a)).not.toBe(''); });
  it.each([['leave letter', 'complaint letter'], ['merge pdfs', 'rotate pdf'], ['word to pdf', 'picture to pdf'], ['QR code maker', 'QR code reader'], ['money sheet', 'marks sheet']])('%s is not %s', (a, b) => expect(thingKey(a)).not.toBe(thingKey(b)));
  it('a name that says too little fits nothing', () => { for (const t of ['', 'game', 'script', 'a program', 'App', 'pdf', 'website', 'Excel sheet', null, undefined, '???']) expect(thingKey(t), String(t)).toBe(''); });
  it('the same words in another order, and other kinds of files', () => {
    expect(sameWords(WISH, 'make a QR-code maker in python, put it on my desktop!')).toBe(true);
    expect(sameWords(WISH, 'Make a QR code maker in Java')).toBe(false);
    expect(sameWords('make a file', 'put it here please')).toBe(false); // no word that says anything
    expect(otherFiles('a list in Excel', 'a list as PDF')).toBe(true);
    expect(otherFiles('turn this csv into a chart', 'turn this csv into excel')).toBe(false);
    expect(otherFiles('a list', 'a list as PDF')).toBe(false);
  });
  it('what comes back from the model is read with care', () => {
    expect(readThing('{"thing":" leave letter "}')).toBe('leave letter');
    for (const odd of ['', 'leave letter', '[]', '{"other":1}', null, undefined]) expect(readThing(odd), String(odd)).toBe('');
    expect(thingPrompt('make\na   thing')).toMatch(/\nmake a thing ->$/);
  });
});

describe('the recipes he has', () => {
  let store; let time; let recipes; let names;
  beforeEach(() => {
    folders += 1; time = new Date('2026-12-23T18:00:00'); names = {};
    store = openDb(path.join(base, `db${folders}`));
    recipes = createRecipes({ store, now: () => time, name: async (wish) => { if (names[wish]) return names[wish]; throw new Error('the model is off'); } });
    return () => store.close();
  });
  const later = (hours) => { time = new Date(time.getTime() + hours * 3600000); };
  it('only a recipe that worked again in the box is used', async () => {
    const id = await recipes.add(recipe());
    expect(await recipes.match(WISH)).toBeNull();
    recipes.tested(id, { ok: false, note: 'no' });
    expect(await recipes.match(WISH)).toBeNull();
    recipes.tested(id, { ok: true });
    expect(await recipes.match('make a python qr code maker')).toMatchObject({ id, status: 'ready', files: [{ path: 'qr.py' }] });
    expect(await recipes.match('Make a snake game in Python')).toBeNull();
  });
  it('by the name of the thing; without the model only the same wish finds its recipe', async () => {
    names[WISH] = 'QR code maker'; names['a thing that turns links into squares'] = 'qr code generator'; names['Make a qr reader'] = 'QR code reader'; names['a program for my shop'] = 'program'; names['a qr code in my Excel sheet'] = 'qr code';
    const id = await recipes.add(recipe());
    recipes.tested(id, { ok: true });
    expect(await recipes.match('a thing that turns links into squares')).toMatchObject({ id, thing: 'QR code maker' });
    for (const other of ['Make a qr reader', 'a program for my shop', 'a qr code in my Excel sheet', 'the model is off for this one']) expect(await recipes.match(other), other).toBeNull();
    expect(await recipes.match('make a python qr code maker')).toMatchObject({ id }); // the same words need no model
    const learned = await recipes.add(recipe({ wish: 'QR code maker for wifi', madeBy: 'Other' })); names['QR code maker for wifi'] = 'qr code';
    recipes.tested(learned, { ok: true }); recipes.tried(id, { ok: true });
    expect(await recipes.match('a thing that turns links into squares')).toMatchObject({ id }); // the one it has learned comes first
  });
  it('the same wish again takes the place of the old way', async () => {
    const id = await recipes.add(recipe());
    recipes.tested(id, { ok: true }); recipes.tried(id, { ok: true });
    expect(await recipes.add(recipe({ wish: 'make a QR-code maker in python, put it on my desktop!', madeBy: 'Other' }))).toBe(id);
    expect(recipes.list()).toMatchObject([{ id, madeBy: 'Other', status: 'new', tries: 0 }]);
  });
  it('learned after one pass; after three failed tries a bigger brain keeps it', async () => {
    const a = await recipes.add(recipe()); const b = await recipes.add(recipe({ wish: 'Make a snake game' }));
    expect(recipes.tried(a, { ok: true })).toBe('learned');
    expect([1, 2, 3].map(() => recipes.tried(b, { ok: false, note: 'no .py file came out' }))).toEqual(['ready', 'ready', 'not_yet']);
    expect(recipes.get(b)).toMatchObject({ tries: 3, note: 'no .py file came out', learnedAt: null });
    recipes.used(a, { ok: true });
    expect(recipes.get(a)).toMatchObject({ status: 'learned', used: 1 });
    recipes.used(a, { ok: false }); // it failed in a job of his
    expect(recipes.get(a)).toMatchObject({ status: 'ready', used: 2, tries: 0, learnedAt: null, note: expect.stringContaining('practised again') });
  });
  it('waits for the next night, and 12 hours after a try', async () => {
    const id = await recipes.add(recipe());
    recipes.tested(id, { ok: true });
    expect([recipes.due(), recipes.due(true)].map((l) => l.length)).toEqual([0, 1]);
    later(7);
    expect(recipes.due()).toHaveLength(1);
    recipes.tried(id, { ok: false });
    expect(recipes.due()).toHaveLength(0);
    later(13);
    expect(recipes.due()).toHaveLength(1);
    recipes.tried(id, { ok: true }); later(48);
    expect(recipes.due(true)).toHaveLength(0);
  });
  it('keeps 60, the learned ones longest', async () => {
    const first = await recipes.add(recipe()); recipes.tried(first, { ok: true });
    for (let i = 0; i < 65; i += 1) { later(1); await recipes.add(recipe({ wish: `Make thing${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} for me` })); }
    expect(recipes.list()).toHaveLength(60);
    expect(recipes.get(first)).not.toBeNull();
    expect(recipes.remove(first)).toBe(true);
    expect(recipes.remove(first)).toBe(false);
  });
});

describe('another wish of the same kind', () => {
  it('keeps the kind of thing and the kind of file', () => {
    const wish = 'Create an Excel sheet of my monthly expenses with a total and put it in Documents';
    expect(goodVariation('"Create an Excel sheet of the sports club\'s costs in March with a total and put it in Documents."', wish)).toContain('sports club');
    for (const bad of ['', 'ok', wish, 'Create a Word letter about the sports club and put it in Documents', 'Sure! ```python\nprint(1)```', 'See https://example.com for an Excel sheet', `Create an Excel sheet ${'of things '.repeat(60)}`, 'What is an Excel sheet?']) expect(goodVariation(bad, wish), bad).toBeNull();
  });
});

describe('did the laptop brain do it?', () => {
  const sandbox = (problem = '') => ({ root: '/x', exec: async (command) => ({ status: 'ok', stdout: JSON.stringify(namesIn(command).map((f) => [path.basename(f), problem])) }) });
  const prog = [row('write_file', { path: 'qr.py' }, { path: 'qr.py' }), ran('python qr.py hi')];
  it.each([
    ['yes', finished(prog), '', null],
    ['another file type', finished(prog, { saved: ['qr.txt'] }), '', 'no .py file came out'],
    ['it does not open', finished(prog), 'it does not open (SyntaxError)', 'qr.py: it does not open'],
    ['never run after the last change', finished([...prog, row('apply_patch', { path: 'qr.py' }, { path: 'qr.py' })]), '', 'never run after the last change'],
    ['it gave up', finished(prog, { final: { finishStatus: 'partial', summary: 'too hard' } }), '', 'it gave up: too hard'],
    ['it did not end well', finished(prog, { status: 'step_cap' }), '', 'it did not finish (step_cap)'],
    ['the checks failed', finished(prog, { final: { verified: { passed: false } } }), '', 'the checks failed'],
  ])('%s', async (name, make, problem, why) => {
    const said = await judge(make(), recipe(), { sandbox: sandbox(problem) });
    if (why) expect(said).toContain(why); else expect(said).toBeNull();
  });
  function finished(rows, o = {}) { return () => finishedRun(rows, { files: { 'qr.py': 'print(1)' }, saved: ['qr.py'], ...o }); }
});

describe('is the PC in use? (the desktop app answers)', () => {
  it('two numbers and nothing else; no app, no answer or a strange one: nobody knows', async () => {
    const bridge = createCaptureBridge({ timeoutMs: 30 }); const asked = [];
    await expect(bridge.pc()).rejects.toThrow('no desktop app');
    bridge.attach({ send: (event, data) => asked.push({ event, ...data }), close() {} });
    const reply = async (body) => { const p = bridge.pc(); p.catch(() => {}); bridge.answer(asked.at(-1).id, body); return p; };
    expect(await reply({ ok: true, idleSeconds: 700, battery: false, title: 'his window' })).toEqual({ idleSeconds: 700, battery: false });
    expect(asked.at(-1)).toEqual({ event: 'pc', id: expect.any(String) });
    for (const odd of [{ ok: true }, { ok: true, idleSeconds: -1, battery: false }, { ok: true, idleSeconds: 5, battery: 'no' }, { ok: false, idleSeconds: 5, battery: false }, null]) await expect(reply(odd)).rejects.toThrow('did not say');
    await expect(bridge.pc()).rejects.toThrow('in time');
  });
});

describe('the quiet hour', () => {
  const due = [{ id: 'x', status: 'ready', wish: WISH }];
  const at = (hour, state, more = {}) => createHomework({ recipes: { due: () => due, get: () => due[0] }, runs: {}, scores: {}, foreground: createForeground(), generate: async () => { throw new Error('not now'); }, pc: async () => state, now: () => new Date(2026, 11, 24, hour), freeBytes: () => 8 * 2 ** 30, ...more }).quietHour();
  it('practises only when the PC is on the mains, unused and has memory to spare', async () => {
    const why = async (...a) => (await at(...a)).skipped;
    expect(await why(2, null)).toContain('desktop app is not open');
    expect(await why(2, { idleSeconds: 9999, battery: true })).toContain('battery');
    expect(await why(2, { idleSeconds: 300, battery: false })).toBe('he is using the PC');
    expect(await why(14, { idleSeconds: 900, battery: false })).toBe('he is using the PC'); // in the day it waits for half an hour
    expect(await why(2, { idleSeconds: 900, battery: false }, { freeBytes: () => 2 * 2 ** 30 })).toBe('too little free memory');
    expect(await why(2, { idleSeconds: 900, battery: false }, { enabled: () => false })).toBe('switched off');
    expect(await why(2, { idleSeconds: 900, battery: false }, { recipes: { due: () => [] } })).toBe('nothing to practise');
    await expect(at(2, { idleSeconds: 900, battery: false })).rejects.toThrow('not now'); // here it begins
  });
});

// ---- the whole way through the real app: a stub for Ollama, a fake OmniRoute, a fake box
const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
describe('through the app', () => {
  let stub; let omni; let sent; let answers; let app; let desktop; let commands; let reached; let deps; let n = 0;
  const as = (r) => r.set('Host', 'localhost:3994').set('Authorization', `Bearer ${TOKEN}`);
  const say = async (message) => {
    const chatId = (await as(request(app).post('/api/chats')).send({})).body.id;
    const events = sseEvents((await as(request(app).post('/api/chat')).send({ message, chatId })).text);
    let reply = '';
    for (const e of events) { if (e.event === 'token') reply += e.data.t; if (e.event === 'replace') reply = e.data.text; }
    return { reply, done: events.find((e) => e.event === 'done')?.data };
  };
  const piece = (delta, finish = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\n`;
  const text = (t) => `${piece({ content: t })}${piece({}, 'stop')}data: [DONE]\n\n`;
  const call = (name, args) => `${piece({ tool_calls: [{ index: 0, id: 'c1', function: { name, arguments: JSON.stringify(args) } }] })}${piece({}, 'tool_calls')}data: [DONE]\n\n`;
  const local = (...calls) => stub.state.agentScript.push(...calls.map(([name, args]) => ({ tool_calls: [toolCall(name, args)] })));
  const finish = (more = {}) => ['finish', { status: 'done', summary: 'A QR code maker.', changed_files: ['qr.py'], evidence: [], verification: 'ran it', ...more }];
  const work = (content) => [['write_file', { path: 'qr.py', content }], ['run_shell', { command: 'python qr.py hi' }], ['save_to', { path: 'qr.py', place: 'desktop' }], finish()];
  const brainView = async () => (await as(request(app).get('/api/settings/brain'))).body;
  const { homework: later, recipes } = { homework: () => app.locals.homework, recipes: () => app.locals.recipes };
  const onDesk = () => fs.readdirSync(desktop);

  beforeAll(async () => {
    stub = await startStubOllama();
    omni = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => { sent.push(body); res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(answers.shift() ?? text('big answer')); });
    });
    await new Promise((r) => { omni.listen(0, '127.0.0.1', r); });
  });
  afterAll(async () => { await stub.close(); omni.closeAllConnections(); await new Promise((r) => { omni.close(r); }); });
  beforeEach(async () => {
    sent = []; answers = []; commands = []; reached = []; n += 1; stub.state.thing = null; stub.state.agentScript.length = 0; stub.state.chatScript.length = 0;
    desktop = path.join(base, `Desktop${n}`); fs.mkdirSync(desktop);
    deps = {
      omniKey: 'k', knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }),
      host: { appNames: () => [], canOpenApps: () => true, checkTarget: () => ({}), checkApp: () => ({}), resolveApp: async (name) => ({ source: 'start', name }), openApp: async (x) => { reached.push(x); return {}; } },
      boxFor: (folder) => ({
        root: '/job', toLinux: (p) => p,
        exec: async (command, { cwd } = {}) => {
          commands.push({ command, cwd, folder });
          const names = namesIn(command);
          return { exitCode: 0, status: 'ok', stderr: '', durationMs: 1, stdout: names.length ? JSON.stringify(names.map((f) => [path.basename(f), fs.existsSync(path.join(folder, f)) ? '' : 'it is not there'])) : '' };
        },
      }),
    };
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, `data${n}`), AGENT_WS_WINDOWS: path.join(base, `ws${n}`), OLLAMA_HOST: stub.url, OMNIROUTE_URL: `http://127.0.0.1:${omni.address().port}`,
      CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false',
    }), deps);
    await as(request(app).put('/api/settings/character')).send({ level: 'serious' });
    await as(request(app).put('/api/settings/brain')).send({ cloud: true, mode: 'smart' });
    return () => app.locals.shutdown();
  });
  // the laptop brain gives up, a bigger one does it: -> the recipe that came out of it
  const taught = async () => {
    local(finish({ status: 'blocked', summary: 'too hard for me' }));
    answers.push(...work('print("made by the big one")\n').slice(0, 3).map(([name, args]) => call(name, args)), text('{"ok": true, "problems": []}'), call(...finish()));
    const r = await say(WISH);
    expect(r.reply).toContain('qr.py is on your Desktop.');
    await vi.waitFor(() => expect(recipes().list()).toHaveLength(1));
    return recipes().list()[0];
  };

  it('a job the laptop could not do and a bigger brain could: a recipe, repeated in the box, shown in Settings', async () => {
    const r = await taught();
    expect(r).toMatchObject({ wish: WISH, kind: 'code', place: 'desktop', madeBy: 'Nemotron 3 Ultra 550B', status: 'new', results: ['qr.py'], files: [{ path: 'qr.py', text: 'print("made by the big one")\n' }] });
    expect(r.steps).toEqual([{ do: 'write', path: 'qr.py' }, { do: 'run', command: 'python qr.py hi' }, { do: 'save', path: 'qr.py', place: 'desktop', name: 'qr.py' }]);
    expect((await brainView()).homework).toMatchObject({ on: true, atWork: null, recipes: [{ id: r.id, wish: WISH, status: 'new' }] });
    expect(JSON.stringify((await brainView()).homework)).not.toContain('made by the big one');
  });

  it('at night the laptop brain does a job like it alone: nothing reaches his Desktop or the internet, and it counts', async () => {
    const r = await taught();
    const before = { desk: onDesk(), sent: sent.length, runs: (await as(request(app).get('/api/runs'))).body.runs.length };
    local(...work('print("made at home")\n'));
    const out = await later().quietHour({ force: true });
    expect(out).toEqual({ practised: [{ wish: expect.any(String), ok: true, note: null }] });
    expect(recipes().get(r.id)).toMatchObject({ status: 'learned', tries: 1 });
    expect(onDesk()).toEqual(before.desk);
    expect(sent).toHaveLength(before.sent);
    expect((await as(request(app).get('/api/runs'))).body.runs).toHaveLength(before.runs); // not one of his jobs
    expect(app.locals.db.all("SELECT kind, brain, ok, source FROM brain_scores WHERE source = 'homework'")).toEqual([{ kind: 'code', brain: 'local', ok: 1, source: 'homework' }]);
    const practice = stub.requests.filter((q) => q.body?.tools?.length).at(-1).body;
    expect(practice.tools.map((t) => t.function.name).sort()).toEqual(['apply_patch', 'finish', 'grep', 'list_dir', 'read_file', 'run_shell', 'save_to', 'write_file']);
    expect(practice.messages.some((m) => m.role === 'user' && m.content.includes('made by the big one'))).toBe(true);
    expect(app.locals.db.get("SELECT COUNT(*) AS n FROM approvals").n).toBe(0);
    expect(commands.filter((c) => c.command === 'python qr.py hi').length).toBeGreaterThanOrEqual(3); // the big one, the repeat in the box, the practice
  });

  it('from then on a job like it stays at home, with the recipe in hand, even where the table says no', async () => {
    stub.state.thing = (wish) => (/qr code/i.test(wish) ? 'QR code maker' : 'snake game');
    const r = await taught();
    for (let i = 0; i < 6; i += 1) app.locals.scores.add({ kind: 'code', brain: 'local', ok: false });
    local(...work('print("made at home")\n'));
    await later().quietHour({ force: true });
    for (let i = 0; i < 6; i += 1) app.locals.scores.add({ kind: 'code', brain: 'local', ok: false });
    const already = sent.length;
    answers.push(text('{"ok": true, "problems": []}'));
    local(...work('print("again")\n'));
    const again = await say('Create a python program that makes a QR code from my links, on my desktop');
    expect(again.done.brain).toMatchObject({ id: 'local' });
    expect(sent.slice(already)).toEqual([]);
    expect(recipes().get(r.id)).toMatchObject({ used: 1, status: 'learned' });
    // another kind of program has no recipe: the table decides, a bigger brain begins, and the recipe never leaves the laptop
    answers.push(...work('print("snake")\n').slice(0, 3).map(([name, args]) => call(name, args)), text('{"ok": true, "problems": []}'), call(...finish()));
    const other = await say('Make a snake game in Python and put it on my Desktop');
    expect(other.done.brain.id).toBe('nemotron');
    expect(sent.length).toBeGreaterThan(already);
    expect(sent.slice(already).join()).not.toContain('made by the big one');
  });

  it('it is practice only: no window, no memory, no question, whatever the model tries', async () => {
    await taught();
    const desk = onDesk();
    local(['open_app', { name: 'notepad' }], ['memory_remember', { subject: 'user', predicate: 'likes', object: 'tea', kind: 'preference' }], ['memory_search', { query: 'exam' }], finish({ status: 'blocked', summary: 'I may not' }));
    const out = await later().quietHour({ force: true });
    expect(out.practised[0]).toMatchObject({ ok: false, note: 'it gave up: I may not' });
    expect(app.locals.db.all("SELECT tool, decision FROM audit WHERE rule_id = 'practice' ORDER BY id")).toEqual(['open_app', 'memory_remember', 'memory_search'].map((tool) => ({ tool, decision: 'deny' })));
    expect(reached).toEqual([]);
    expect(onDesk()).toEqual(desk);
    expect(app.locals.db.get('SELECT COUNT(*) AS n FROM facts').n).toBe(0);
    expect(app.locals.db.get('SELECT COUNT(*) AS n FROM approvals').n).toBe(0);
    expect(recipes().list()[0]).toMatchObject({ status: 'ready', tries: 1 });
  });

  it('he writes something: practice ends at once and does not count as a try', async () => {
    const r = await taught();
    let asked; const began = new Promise((resolve) => { asked = resolve; });
    stub.state.agentScript.push(() => { asked(); return 'HANG'; });
    const night = later().quietHour({ force: true });
    await began;
    expect((await brainView()).homework.atWork).toMatchObject({ wish: expect.any(String) });
    stub.state.chatScript.push('Four.');
    expect((await say('What is two plus two?')).reply).toBe('Four.');
    expect(await night).toEqual({ practised: [], stopped: 'he needed the laptop' });
    expect(recipes().get(r.id)).toMatchObject({ status: 'ready', tries: 0 });
    expect((await brainView()).homework.atWork).toBeNull();
  });

  it('3.11: a job it finished alone is kept as an example, run again in the box, and given to the next job like it; nothing to practise', async () => {
    stub.state.thing = (wish) => (/qr code/i.test(wish) ? 'QR code maker' : 'snake game');
    local(...work('print("made at home")\n'));
    const first = await say(WISH);
    expect(first.done.brain).toMatchObject({ id: 'local' });
    await vi.waitFor(() => expect(recipes().list()).toMatchObject([{ madeBy: 'the laptop brain', status: 'new' }]));
    expect(await later().quietHour({ force: true })).toEqual({ practised: [] }); // only run again in the box (in the real app right after the job)
    expect(recipes().list()[0]).toMatchObject({ status: 'learned', tries: 1 });
    expect(commands.filter((c) => c.command === 'python qr.py hi')).toHaveLength(2);
    expect(await later().quietHour({ force: true })).toEqual({ skipped: 'nothing to practise' });
    local(...work('print("again")\n'));
    await say('Create a python program that makes a QR code from my links, on my desktop');
    const asked = stub.requests.filter((q) => q.body?.tools?.length).at(-1).body.messages;
    expect(asked.some((m) => m.role === 'user' && m.content.includes('print("made at home")'))).toBe(true);
    expect(recipes().list()).toHaveLength(1); // the second one was done with the first one's help: no example of its own
    expect(sent).toEqual([]);
    // he takes it back: nothing to learn from
    expect((await as(request(app).post(`/api/runs/${first.done.runId}/undo`)).send({})).status).toBe(200);
    expect(recipes().list()).toEqual([]);
  });
  it('3.11: what is no example: a file of his in it, a private or an open job, one with a recipe, practice', async () => {
    local(...work('print("made at home")\n'));
    const { done } = await say(WISH);
    await vi.waitFor(() => expect(recipes().list()).toHaveLength(1));
    const run = { id: done.runId, wish: WISH, kind: 'code', place: 'desktop', marks: {} };
    const info = { status: 'finished', final: { finishStatus: 'done', brains: [{ id: 'local', name: 'x', steps: 4 }] } };
    for (const odd of [{ his: true }, { recipeId: 'r' }, { marks: { private: true } }, { place: null }, { practice: true }]) expect(later().learn({ run: { ...run, ...odd }, ...info }), JSON.stringify(odd)).toBeNull();
    for (const status of ['failed', 'cancelled', 'verify_failed']) expect(later().learn({ run, ...info, status })).toBeNull();
    const again = later().learn({ run, ...info });
    expect(again).not.toBeNull();
    await again;
    expect(recipes().list()).toHaveLength(1); // the same wish: the newest way stays
  });
  it('the examples for a training are counted, and written only when there are enough', async () => {
    const view = (await as(request(app).get('/api/settings/brain'))).body.homework.examples;
    expect(view).toEqual({ good: expect.any(Number), enough: 500 });
    const no = await as(request(app).post('/api/brain/examples')).send({});
    expect(no.status).toBe(409);
    expect(no.body.error.code).toBe('TOO_FEW');
    expect(fs.existsSync(path.join(base, `data${n}`, 'training'))).toBe(false);
  });
  it('his switch, his "forget", and "practise now"', async () => {
    const r = await taught();
    expect((await as(request(app).put('/api/settings/brain')).send({ homework: 'yes' })).status).toBe(400);
    expect((await as(request(app).put('/api/settings/brain')).send({ homework: false })).body.homework.on).toBe(false);
    expect(await later().quietHour()).toEqual({ skipped: 'switched off' });
    expect((await as(request(app).post('/api/brain/homework')).send({})).status).toBe(202);
    expect((await as(request(app).post('/api/brain/homework')).send({})).status).toBe(409); // one at a time
    expect((await as(request(app).delete(`/api/brain/recipes/${r.id}`))).body.homework.recipes).toEqual([]);
    expect((await as(request(app).delete(`/api/brain/recipes/${r.id}`))).status).toBe(404);
    // switched off: the next job of a bigger brain is not kept
    local(finish({ status: 'blocked', summary: 'too hard for me' }));
    answers.push(...work('print("x")\n').slice(0, 3).map(([name, args]) => call(name, args)), text('{"ok": true, "problems": []}'), call(...finish()));
    await say(WISH);
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    expect(recipes().list()).toEqual([]);
  });
});
