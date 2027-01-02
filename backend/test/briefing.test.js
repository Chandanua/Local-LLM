// P5.5: quiet hours, reminders from chat, monitors (one message per state change), the briefing facts (real git state) and the jobs.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/db/index.js';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { createBriefing, firstLineOf, spokenOf } from '../src/briefing/briefing.js';
import { fallbackBriefing, gatherFacts, gitState, parseGitStatus, renderFacts } from '../src/briefing/facts.js';
import { createMonitors } from '../src/briefing/monitors.js';
import { isQuiet, minutesSinceQuietEnd, normalizeQuiet } from '../src/briefing/quiet.js';
import { PRESENCE_EVERY_MS, textToSpeak } from '../../frontend/src/lib/useBriefing.js';
import { askWhen, confirmation, extractReminder, isReminderIntent, reminderText } from '../src/briefing/reminders.js';
import { zonedToMs } from '../src/briefing/when.js';
import { createNotificationHub } from '../src/notify/hub.js';
import { startStubOllama } from './stubOllama.js';
import { sseEvents } from '../eval/sse.mjs';

const IST = 'Asia/Kolkata';
const at = (h, mi = 0, tz = IST, d = 21) => zonedToMs({ y: 2026, m: 12, d, h, mi }, tz);
const roots = [];
const dbs = [];
const tmp = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)); roots.push(d); return d; };
afterAll(() => { for (const d of dbs) d.close(); for (const d of roots) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

describe('quiet hours', () => {
  it('default 22:00-08:00 crosses midnight, in the owner time zone', () => {
    expect(isQuiet(at(23), IST)).toBe(true);
    expect(isQuiet(at(2), IST)).toBe(true);
    expect(isQuiet(at(7, 59), IST)).toBe(true);
    expect(isQuiet(at(8), IST)).toBe(false);
    expect(isQuiet(at(14), IST)).toBe(false);
    expect(isQuiet(at(22), IST)).toBe(true);
    expect(isQuiet(at(21, 59), IST)).toBe(false);
    expect(isQuiet(at(23, 0, IST), 'America/New_York')).toBe(false); // the same instant is 12:30 in New York
  });
  it('a window inside one day, and switched off', () => {
    const q = { enabled: true, start: '13:00', end: '15:00' };
    expect(isQuiet(at(14), IST, q)).toBe(true);
    expect(isQuiet(at(15), IST, q)).toBe(false);
    expect(isQuiet(at(23), IST, { ...q, enabled: false })).toBe(false);
  });
  it('validates what the settings route accepts', () => {
    expect(normalizeQuiet({ start: '23:30' }).quiet).toEqual({ enabled: true, start: '23:30', end: '08:00' });
    for (const bad of [null, [], { enabled: 'yes' }, { start: '25:00' }, { end: '8am' }, { start: '10:00', end: '10:00' }]) expect(normalizeQuiet(bad).error).toMatch(/quietHours/);
  });
  it('minutes since the window ended', () => {
    expect(minutesSinceQuietEnd(at(9, 30), IST)).toBe(90);
    expect(minutesSinceQuietEnd(at(23), IST)).toBe(0);
    expect(minutesSinceQuietEnd(at(23), IST, { enabled: false })).toBeNull();
  });
});

describe('reminders from chat', () => {
  const now = at(14);
  const ex = (m, o = {}) => extractReminder(m, { now, tz: IST, ...o });
  it('detects the request and not other sentences', () => {
    expect(isReminderIntent('Remind me in 3 minutes to stretch')).toBe(true);
    expect(isReminderIntent('please set a reminder for 5pm')).toBe(true);
    expect(isReminderIntent('set an alarm at 7')).toBe(true);
    expect(isReminderIntent('what does the reminder job do?')).toBe(false);
    expect(isReminderIntent(undefined)).toBe(false);
  });
  it('splits the text from the time', async () => {
    expect(await ex('remind me in 3 minutes to stretch')).toMatchObject({ text: 'stretch', at: now + 180000, label: '14:03 today, in 3 minutes' });
    expect(await ex('Remind me to call the bank tomorrow at 9am')).toMatchObject({ text: 'call the bank', label: '09:00 tomorrow' });
    expect(await ex('remind me at 5pm about the invoice')).toMatchObject({ text: 'the invoice', label: '17:00 today' });
    expect(await ex('set a reminder for 5pm: call mum')).toMatchObject({ text: 'call mum', label: '17:00 today' });
    expect(reminderText('remind me to  call  the bank, please.')).toBe('call the bank');
  });
  it('no time: asks (only for a real request) or hands the sentence to the model', async () => {
    expect(await ex('remind me to call the bank')).toEqual({ needsWhen: true, text: 'call the bank' });
    expect(await ex('How do I set a reminder in Outlook?')).toBeNull();
    expect(askWhen('call the bank')).toMatch(/When should I remind you about "call the bank"/);
    const askModel = async () => ({ text: 'stretch', when: 'in 10 minutes' }); // model words go through the same parser
    expect(await ex('remind me to stretch after lunch-ish', { askModel })).toMatchObject({ text: 'stretch', at: now + 600000 });
    const guess = async () => ({ text: 'stretch', when: 'sometime soon' }); // an unparsable model answer is not a time
    expect(await ex('remind me to stretch after lunch', { askModel: guess })).toMatchObject({ needsWhen: true });
    const broken = async () => { throw new Error('model down'); };
    expect(await ex('remind me to stretch after lunch', { askModel: broken })).toMatchObject({ needsWhen: true });
  });
  it('confirmation text names the moment and the thing', () => {
    expect(confirmation({ label: '17:00 today', text: 'call the bank' })).toBe('Reminder set for 17:00 today: call the bank.');
  });
});

describe('monitors: one message per state change', () => {
  const setup = (over = {}) => {
    const db = openDb(tmp('mon-'));
    dbs.push(db);
    const sent = [];
    const state = { freeGb: 50, ollama: 'ok', jobs: [], files: [] };
    const ollama = {
      version: async () => { if (state.ollama === 'down') throw new Error('refused'); return { ok: true }; },
      ps: async () => ({ ok: true, json: async () => ({ models: state.ollama === 'cpu' ? [{ name: 'm', size: 100, size_vram: 40 }] : [{ name: 'm', size: 100, size_vram: 100 }] }) }),
    };
    const monitors = createMonitors({
      store: db, notify: async (n) => { sent.push(n); return { ok: true }; }, ollama, jobs: { list: () => state.jobs }, diskRoots: ['C:\\'],
      statfs: () => ({ bavail: state.freeGb * 1024, bsize: 1024 ** 2 }), exists: () => true, now: () => state.now ?? Date.now(), log: { warn() {} }, ...over,
    });
    return { db, sent, state, monitors };
  };

  it('a healthy start says nothing; low disk says it once, and again only when it recovers', async () => {
    const { sent, state, monitors } = setup();
    await monitors.run();
    await monitors.run();
    expect(sent).toEqual([]);
    state.freeGb = 6;
    await monitors.run();
    await monitors.run();
    await monitors.run();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: 'Disk C: is almost full', source: 'monitor' });
    expect(sent[0].body).toMatch(/6\.0 GB free/);
    state.freeGb = 30;
    await monitors.run();
    expect(sent).toHaveLength(2);
    expect(sent[1].title).toBe('Disk C: has space again');
  });
  it('the state survives a restart of the monitor (it is in the database)', async () => {
    const { db, sent, state } = setup();
    const make = () => createMonitors({ store: db, notify: async (n) => { sent.push(n); return { ok: true }; }, ollama: { version: async () => ({ ok: true }), ps: async () => ({ ok: true, json: async () => ({ models: [] }) }) }, jobs: { list: () => [] }, diskRoots: ['C:\\'], statfs: () => ({ bavail: state.freeGb * 1024, bsize: 1024 ** 2 }), exists: () => true });
    state.freeGb = 5;
    await make().run();
    await make().run();
    expect(sent).toHaveLength(1);
  });
  it('Ollama down, then on the CPU, then fine: three messages, no repeats', async () => {
    const { sent, state, monitors } = setup();
    await monitors.run();
    state.ollama = 'down';
    await monitors.run(); await monitors.run();
    state.ollama = 'cpu';
    await monitors.run(); await monitors.run();
    state.ollama = 'ok';
    await monitors.run(); await monitors.run();
    expect(sent.map((n) => n.title)).toEqual(['Ollama is not answering', 'The model runs on the CPU', 'Ollama is fine again']);
    expect(sent[1].body).toMatch(/60% on the CPU/);
  });
  it('a failing scheduled job (for example the nightly test run) is reported once, and when it is fixed', async () => {
    const { sent, state, monitors } = setup();
    state.jobs = [{ id: 'j1', type: 'eval_suite', title: 'Nightly tests', cron: '0 2 * * *', status: 'queued', lastError: 'npm test failed: 3 tests' }];
    await monitors.run(); await monitors.run();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: '1 scheduled job is failing' });
    expect(sent[0].body).toMatch(/Nightly tests: npm test failed/);
    state.jobs = [{ ...state.jobs[0], lastError: null }];
    await monitors.run();
    expect(sent.at(-1).title).toBe('No scheduled job is failing now');
  });
  it('a watched folder: the first look is the starting point; new files are news once; "no new files" is not', async () => {
    const dir = tmp('watch-');
    const { sent, state, monitors } = setup({ watchFolders: [dir], exists: () => true, statfs: () => ({ bavail: 1e9, bsize: 1024 ** 2 }), readdir: undefined, stat: undefined });
    fs.writeFileSync(path.join(dir, 'old.txt'), 'x');
    state.now = Date.now() + 2000;
    await monitors.run(); // starting point
    state.now += 2000;
    await monitors.run();
    expect(sent).toEqual([]);
    const f = path.join(dir, 'new.pdf');
    fs.writeFileSync(f, 'x');
    fs.utimesSync(f, new Date(state.now + 1000), new Date(state.now + 1000));
    state.now += 4000;
    await monitors.run(); await monitors.run();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: '1 new file in ' + path.basename(dir), body: 'new.pdf' });
  });
});

describe('the briefing facts', () => {
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' } });

  it('parses git status for a branch with an upstream, ahead, behind and a first commit', () => {
    expect(parseGitStatus('## testing-building...origin/testing-building [ahead 2]\n M a.js\n?? b.js\n')).toEqual({ branch: 'testing-building', upstream: 'origin/testing-building', ahead: 2, behind: 0, uncommitted: 2 });
    expect(parseGitStatus('## main...origin/main [ahead 1, behind 3]\n')).toMatchObject({ ahead: 1, behind: 3, uncommitted: 0 });
    expect(parseGitStatus('## No commits yet on main\n')).toMatchObject({ branch: 'main', upstream: null, ahead: 0 });
    expect(parseGitStatus('')).toMatchObject({ error: expect.any(String) });
  });

  it('reads the real state of a repository: branch, uncommitted files, unpushed commits', async () => {
    const root = tmp('repo-');
    const remote = path.join(root, 'remote.git');
    const work = path.join(root, 'work');
    fs.mkdirSync(remote); fs.mkdirSync(work);
    git(remote, 'init', '--bare', '-b', 'main');
    git(work, 'init', '-b', 'testing-building');
    git(work, 'remote', 'add', 'origin', remote);
    fs.writeFileSync(path.join(work, 'a.txt'), '1');
    git(work, 'add', '.'); git(work, 'commit', '-m', 'one');
    git(work, 'push', '-u', 'origin', 'testing-building');
    fs.writeFileSync(path.join(work, 'b.txt'), '2');
    git(work, 'add', '.'); git(work, 'commit', '-m', 'two'); // one commit not pushed
    fs.writeFileSync(path.join(work, 'c.txt'), '3'); // one file not committed
    expect(await gitState(work)).toEqual({ branch: 'testing-building', upstream: 'origin/testing-building', ahead: 1, behind: 0, uncommitted: 1 });
    expect(await gitState(path.join(root, 'nothing-here'))).toHaveProperty('error');
  });

  it('gathers the facts from the tables and the repos, and renders them without invented words', async () => {
    const db = openDb(tmp('facts-'));
    dbs.push(db);
    const now = at(8, 30);
    const iso = (ms) => new Date(ms).toISOString();
    db.run(`INSERT INTO runs (id, session_id, goal, mode, tier, model, prompt_version, policy_version, status, started_at) VALUES ('r1','s','Fix the login bug','act','local','m','v',1,'finished',?)`, iso(now - 3600000));
    db.run(`INSERT INTO runs (id, session_id, goal, mode, tier, model, prompt_version, policy_version, status, started_at) VALUES ('r0','s','Old run','act','local','m','v',1,'finished',?)`, iso(now - 3 * 86400000));
    const jobs = { list: ({ types } = {}) => (types ? [
      { type: 'reminder', status: 'queued', runAt: iso(now + 3 * 3600000), payload: { text: 'call the bank' } },
      { type: 'reminder', status: 'queued', runAt: iso(now + 20 * 3600000), payload: { text: 'tomorrow thing' } },
    ] : [{ id: 'j', type: 'eval_suite', title: 'Nightly', status: 'queued', cron: '0 2 * * *', lastError: 'failed 2 tests' }]) };
    const f = await gatherFacts({
      now, tz: IST, db, jobs, runs: { pendingApprovals: () => [{ tool: 'fs.write', question: 'Should I write the file notes.txt?' }] },
      listPendingFacts: () => [1, 2, 3], workspaces: ['E:\\nowhere'], diskRoots: ['C:\\'], exists: (p) => p === 'C:\\', statfs: () => ({ bavail: 120 * 1024, bsize: 1024 ** 2 }),
      git: async () => ({}), ollama: { version: async () => ({ ok: true }), ps: async () => ({ ok: true, json: async () => ({ models: [{ name: 'qwen3.5:4b', size: 100, size_vram: 100 }] }) }) },
      held: [{ title: 'Disk E: is almost full', body: '8.0 GB free', created_at: iso(now - 7 * 3600000) }],
      skills: [{ title: 'Lab record', night: { at: now - 5 * 3600000, right: 3, tried: 3, undo: 'lab/2' } }, { title: 'Recipe card', night: { at: now - 3 * 86400000, right: 1, tried: 3 } }, { title: 'Quotation', night: null }],
    });
    expect(f.runs).toEqual([{ goal: 'Fix the login bug', status: 'finished', summary: null }]); // the 3-day-old run is not "yesterday"
    expect(f.reminders).toHaveLength(1); // only what is due today, in the owner's time zone
    expect(f.pendingFacts).toBe(3);
    expect(f.repos).toEqual([{ name: 'E:\\nowhere', error: 'folder not found' }]);
    expect(f.disks).toEqual([{ drive: 'C:', freeGb: 120 }]);
    expect(f.ollama).toEqual({ up: true, model: 'qwen3.5:4b', onGpu: true });
    const v = renderFacts(f, IST);
    expect(v.runs).toBe('- Fix the login bug: finished');
    expect(v.reminders).toBe('- 11:30 call the bank');
    expect(v.approvals).toBe('- Should I write the file notes.txt?');
    expect(v.system).toBe('Free disk space: C: 120 GB\nOllama: running, model qwen3.5:4b is on the GPU\nPractised what he taught while he was away: Lab record 3 of 3 right (the steps are better now)');
    expect(renderFacts({ ...f, practised: undefined }, IST).system).not.toContain('Practised');
    expect(v.failed_jobs).toBe('- Nightly: failed 2 tests');
    expect(v.held).toBe('- Disk E: is almost full: 8.0 GB free');
    const text = fallbackBriefing(f, IST);
    expect(text.split('\n')[0].length).toBeLessThanOrEqual(90);
    expect(text.split('\n')[0]).toBe('1 action waits for your OK; 1 scheduled job is failing');
    expect(text).toMatch(/Reminder at 11:30: call the bank/);
    expect(text).toMatch(/Held overnight: Disk E: is almost full/);
    expect(text).toMatch(/I practised while you were away: Lab record, 3 of 3 right/);
  });
});

describe('the briefing service', () => {
  const profile = { name: 'Chandan' };
  const make = (over = {}) => {
    const chats = [];
    const replies = [];
    const sent = [];
    const cleared = [];
    const heldRows = [{ id: 1, title: 'Disk', body: 'low', created_at: 'x' }];
    const facts = { date: 'Monday', runs: [], approvals: [], reminders: [], pendingFacts: 0, repos: [], disks: [], ollama: { up: false }, failedJobs: [], held: [] };
    const svc = createBriefing({
      gather: async () => facts, askModel: async () => '**Two actions wait for your OK**\n- first\n- second\nStart with the login bug.',
      chatStore: { list: () => chats, create: () => { const c = { id: 'c1' }; chats.push({ id: 'c1', title: 'x' }); return c; }, rename: (id, t) => { chats.find((c) => c.id === id).title = t; }, addUserMessage: () => ({ messageId: 'm1' }), addReply: (id, mid, text, meta) => { replies.push({ id, text, meta }); return { replyId: 'r1' }; } },
      notify: async (n) => { sent.push(n); return { ok: true }; }, getProfile: () => profile, held: { list: () => heldRows, clear: (ids) => cleared.push(...ids) }, presence: () => null, tz: () => IST, log: { warn() {} }, ...over,
    });
    return { svc, chats, replies, sent, cleared };
  };
  it('first line, one chat, notification, held notifications cleared', async () => {
    const { svc, chats, replies, sent, cleared } = make();
    const r = await svc.run();
    expect(r.firstLine).toBe('Two actions wait for your OK');
    expect(chats).toEqual([{ id: 'c1', title: 'Briefings' }]);
    expect(replies[0].meta).toMatchObject({ briefing: true, usedModel: true });
    expect(sent).toEqual([{ title: 'Morning briefing', body: 'Two actions wait for your OK', chatId: 'c1', urgent: true }]);
    expect(cleared).toEqual([1]);
    await svc.run();
    expect(chats).toHaveLength(1); // the same Briefings chat is used again
  });
  it('one dry line at the end (1B.12), marked as a joke, spoken last, and none when something failed', async () => {
    const now = 1_000_000_000_000;
    const good = make({ joke: () => 'I read it so you can pretend you did.', presence: () => now, now: () => now });
    await good.svc.run();
    expect(good.replies[0].text.endsWith('login bug.\n\nI read it so you can pretend you did.')).toBe(true);
    expect(good.replies[0].meta.joke).toBe('I read it so you can pretend you did.');
    expect(good.sent[0].speak).toBe('Two actions wait for your OK. first. second. I read it so you can pretend you did.');
    expect(good.sent[0].body).toBe('Two actions wait for your OK');
    const bad = make({ joke: () => 'Ha.', gather: async () => ({ date: 'Monday', runs: [], approvals: [], reminders: [], pendingFacts: 0, repos: [], disks: [], ollama: { up: false }, failedJobs: [{ title: 'x', error: 'y' }], held: [] }) });
    await bad.svc.run();
    expect(bad.replies[0].text).not.toContain('Ha.');
    expect(bad.replies[0].meta).not.toHaveProperty('joke');
  });
  it('speaks only when the app was in front of you in the last 10 minutes', async () => {
    const now = 1_000_000_000_000;
    const near = make({ presence: () => now - 5 * 60000, now: () => now });
    expect((await near.svc.run()).spoken).toBe(true);
    expect(near.sent[0].speak).toBe('Two actions wait for your OK. first. second');
    const far = make({ presence: () => now - 11 * 60000, now: () => now });
    expect((await far.svc.run()).spoken).toBe(false);
    expect(far.sent[0]).not.toHaveProperty('speak');
  });
  it('when the model fails or says nothing, the plain fact list is the briefing', async () => {
    const { svc, replies } = make({ askModel: async () => { throw new Error('Ollama is down'); } });
    const r = await svc.run();
    expect(r.usedModel).toBe(false);
    expect(replies[0].meta.usedModel).toBe(false);
    expect(r.firstLine).toMatch(/Ollama is not running/);
    const short = make({ askModel: async () => '<think>hmm</think> ok' });
    expect((await short.svc.run()).usedModel).toBe(false);
  });
  it('strips a thinking block and a markdown fence from the model text', async () => {
    const { svc } = make({ askModel: async () => '<think>plan</think>```\nBank call at 11:30 is the one thing today\n- more things here\n```' });
    expect((await svc.run()).firstLine).toBe('Bank call at 11:30 is the one thing today');
  });
  it('helpers', () => {
    expect(firstLineOf('## **Hello** there\nx')).toBe('Hello there');
    expect(firstLineOf('')).toBe('');
    expect(spokenOf('a\n- b\n- c\n- d')).toBe('a. b. c');
  });
});

describe('the page: what is said aloud', () => {
  it('only a text that the backend marked to speak, and only with speech on', () => {
    expect(textToSpeak({ title: 'Morning briefing', body: 'x', speak: ' Hello. World ' }, { speechOn: true })).toBe('Hello. World');
    expect(textToSpeak({ title: 'Morning briefing', body: 'x', speak: 'Hello.' }, { speechOn: false })).toBe('');
    expect(textToSpeak({ title: 'Reminder', body: 'stretch' }, { speechOn: true })).toBe('');
    expect(textToSpeak(null, { speechOn: true })).toBe('');
    expect(textToSpeak({ speak: 5 }, { speechOn: true })).toBe('');
    expect(PRESENCE_EVERY_MS).toBeLessThan(10 * 60 * 1000); // well inside the 10 minutes the backend counts as "at the desk"
  });
});

describe('the hub carries a text to speak and lets a passive page listen', () => {
  it('passive listeners get the item but do not count as a listener', () => {
    const hub = createNotificationHub();
    const seen = [];
    const stop = hub.subscribe((i) => seen.push(i), { passive: true });
    expect(hub.listeners).toBe(0);
    const item = hub.publish({ title: 'Morning briefing', body: 'x', speak: 'Hello.\nWorld' });
    expect(item.speak).toBe('Hello. World');
    expect(seen).toHaveLength(1);
    stop();
    hub.publish({ title: 't', body: 'y' });
    expect(seen).toHaveLength(1);
  });
});

describe('P5.5 through the API (stub model)', () => {
  const TOKEN = 'test-token-briefing-0123456789abcdef-xyz';
  const HOST = 'localhost:3995';
  let stub; let app; let dataDir; let repo;
  const shown = [];
  const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const chat = async (message, extra = {}) => {
    const chatId = extra.chatId ?? (await as(request(app).post('/api/chats')).send({})).body.id;
    const res = await as(request(app).post('/api/chat')).send({ chatId, message, ...extra });
    return { res, events: sseEvents(res.text) };
  };
  const settle = async () => { await app.locals.jobs.idle(); await new Promise((r) => setTimeout(r, 80)); await app.locals.jobs.idle(); };
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' } });

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    dataDir = tmp('p55-api-');
    repo = tmp('p55-repo-');
    git('init', '-b', 'testing-building');
    fs.writeFileSync(path.join(repo, 'a.txt'), '1');
    git('add', '.'); git('commit', '-m', 'one');
    fs.writeFileSync(path.join(repo, 'dirty.txt'), '2');
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3995', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false',
      JOBS: 'true', JOBS_POLL_SECONDS: '3600', DEFAULT_JOBS: 'false', WORKSPACES: repo,
    }), { notify: async (n) => { shown.push(n); return { ok: true, method: 'balloon' }; } });
    await as(request(app).patch('/api/profile')).send({ timezone: IST });
    await as(request(app).put('/api/settings/character')).send({ level: 'serious' }); // the facts are checked here, his jokes in character.test.js
  });
  afterAll(async () => {
    await app.locals.shutdown();
    await stub.close();
    vi.restoreAllMocks();
  });

  it('"remind me in 3 minutes to stretch" is answered without the model and creates a reminder job that is due in 3 minutes', async () => {
    const before = Date.now();
    const { events } = await chat('remind me in 3 minutes to stretch');
    const meta = events.find((e) => e.event === 'meta').data;
    expect(meta.model).toBe('reminders');
    const text = events.filter((e) => e.event === 'token').map((e) => e.data.t).join('');
    const done = events.find((e) => e.event === 'done').data;
    expect(done.reminderJobId).toBeTruthy();
    const job = (await as(request(app).get(`/api/jobs/${done.reminderJobId}`))).body.job;
    // three minutes before midnight the right word is "tomorrow" (the CI run of 22 December, 23:57)
    const day = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(ms);
    const word = day(Date.parse(job.runAt)) === day(before) ? 'today' : 'tomorrow';
    expect(text).toMatch(new RegExp(`^Reminder set for \\d\\d:\\d\\d ${word}, in 3 minutes: stretch\\.$`));
    expect(job).toMatchObject({ type: 'reminder', status: 'queued', payload: { text: 'stretch' } });
    expect(Date.parse(job.runAt) - before).toBeGreaterThan(179000);
    expect(Date.parse(job.runAt) - before).toBeLessThan(185000);
    // the reply is stored in the chat
    const stored = (await as(request(app).get(`/api/chats/${meta.chatId}`))).body;
    expect(JSON.stringify(stored)).toContain('Reminder set for');
  });

  it('a reminder with no time is asked about, with no job; a question about reminders goes to the model', async () => {
    const jobsBefore = (await as(request(app).get('/api/jobs'))).body.jobs.length;
    const ask = await chat('remind me to call the bank');
    expect(ask.events.filter((e) => e.event === 'token').map((e) => e.data.t).join('')).toMatch(/When should I remind you about "call the bank"\?/);
    expect((await as(request(app).get('/api/jobs'))).body.jobs.length).toBe(jobsBefore);
    const q = await chat('How do I set a reminder in Outlook?');
    expect(q.events.find((e) => e.event === 'meta').data.model).toBe('test-model');
  });

  it('a due reminder reaches the notifier at once (urgent), also in quiet hours', async () => {
    await as(request(app).put('/api/settings/notifications')).send({ quietHours: { enabled: true, start: '00:00', end: '23:59' } }); // quiet nearly all day
    shown.length = 0;
    const made = await as(request(app).post('/api/jobs')).send({ type: 'reminder', payload: { text: 'drink water' }, runAt: new Date(Date.now() + 1000).toISOString() });
    await as(request(app).post(`/api/jobs/${made.body.jobId}/run-now`));
    await settle();
    expect(shown).toContainEqual({ title: 'Reminder', body: 'drink water', urgent: true });
  });

  it('quiet hours: a normal notification is held (not shown), counted, and read out in the briefing, which then clears it', async () => {
    shown.length = 0;
    const r = await app.locals.notify({ title: 'Disk E: is almost full', body: '8.0 GB free', source: 'monitor' });
    expect(r.method).toBe('held');
    expect(shown).toEqual([]);
    const s = await as(request(app).get('/api/settings/notifications'));
    expect(s.body).toMatchObject({ quietHours: { enabled: true, start: '00:00', end: '23:59' }, held: 1, timezone: IST });
    const made = await as(request(app).post('/api/jobs')).send({ type: 'briefing', payload: {} });
    expect(made.status).toBe(201);
    await as(request(app).post(`/api/jobs/${made.body.jobId}/run-now`));
    await settle();
    const job = (await as(request(app).get(`/api/jobs/${made.body.jobId}`))).body.job;
    expect(job).toMatchObject({ status: 'done', lastResult: { held: 1, usedModel: false } }); // the stub model's answer is too short: the fact list is used
    const note = shown.find((n) => n.title === 'Morning briefing');
    expect(note).toMatchObject({ urgent: true });
    const list = (await as(request(app).get('/api/chats'))).body;
    const briefings = (list.chats ?? list).find((c) => c.title === 'Briefings');
    expect(briefings).toBeTruthy();
    const body = JSON.stringify((await as(request(app).get(`/api/chats/${briefings.id}`))).body);
    expect(body).toContain('testing-building'); // the real repo state is in the briefing
    expect(body).toContain('1 uncommitted file');
    expect(body).toContain('Disk E: is almost full'); // what was held overnight
    expect((await as(request(app).get('/api/settings/notifications'))).body.held).toBe(0);
  });

  it('validates the quiet hours setting and the presence call', async () => {
    expect((await as(request(app).put('/api/settings/notifications')).send({ quietHours: { start: 'late' } })).status).toBe(400);
    expect((await as(request(app).put('/api/settings/notifications')).send({})).status).toBe(400);
    expect((await as(request(app).post('/api/presence')).send({ focused: true })).status).toBe(204);
    expect((await request(app).post('/api/presence').set('Host', HOST).send({ focused: true })).status).toBe(401); // the token is needed
  });

  it('the monitor job runs and checks (stub Ollama is fine: nothing to report)', async () => {
    const made = await as(request(app).post('/api/jobs')).send({ type: 'monitor', payload: {} });
    expect(made.status).toBe(201);
    await as(request(app).post(`/api/jobs/${made.body.jobId}/run-now`));
    await settle();
    const job = (await as(request(app).get(`/api/jobs/${made.body.jobId}`))).body.job;
    expect(job.status).toBe('done');
    expect(job.lastResult.checked).toBeGreaterThanOrEqual(2);
  });
});

describe('default jobs', () => {
  it('are created once with DEFAULT_JOBS on: briefing 30 8 * * 1-5 and monitor every 5 minutes; deleting them keeps them deleted', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const dir = tmp('p55-def-');
    const cfg = () => loadConfig({ API_TOKEN: 'test-token-defaults-0123456789abcdef-xyz', PORT: '3994', DATA_DIR: dir, OLLAMA_HOST: 'http://127.0.0.1:9', CHAT_MODEL: 'm', EMBED_MODEL: 'e', TTS: 'false', JOBS: 'true', JOBS_POLL_SECONDS: '3600', DEFAULT_JOBS: 'true' });
    let app = createApp(cfg());
    const defs = app.locals.jobs.list().filter((j) => ['briefing', 'monitor'].includes(j.type));
    expect(defs.map((j) => [j.type, j.cron]).sort()).toEqual([['briefing', '30 8 * * 1-5'], ['monitor', '*/5 * * * *']]);
    for (const j of defs) app.locals.jobs.remove?.(j.id);
    await app.locals.shutdown();
    app = createApp(cfg());
    const again = app.locals.jobs.list().filter((j) => ['briefing', 'monitor'].includes(j.type));
    expect(again).toHaveLength(defs.length && app.locals.jobs.remove ? 0 : 2); // created only the first time
    await app.locals.shutdown();
    vi.restoreAllMocks();
  });
});
