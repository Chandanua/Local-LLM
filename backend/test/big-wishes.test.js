// MASTER I 2.2 and part D, traps H and I: "Delete the model you do not use." and "Push this to GitHub." One yes or no line with the right name, size or number.
// On No nothing has happened. On Yes only that. No brain is needed for it. The model server is a stand-in, "GitHub" is a folder under %TEMP%.
import { execFileSync } from 'node:child_process';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDeleteModel, parsePush } from '../src/chat/big-wish.js';
import { pushFacts } from '../src/files/push.js';
import { createModels } from '../src/llm/models.js';
import { createOllama } from '../src/llm/ollama.js';
import { fs, os, path, world } from './control/world.js';
import { startStubOllama } from './stubOllama.js';

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 }); // many real git calls
const GB = 1e9;
const onWindows = it.runIf(process.platform === 'win32'); // a folder of his in a sentence has a Windows path
const MODELS = () => [{ name: 'test-model:latest', size: 3.4 * GB, digest: 'a' }, { name: 'test-embed:latest', size: 0.6 * GB, digest: 'b' }, { name: 'qwen-coder:7b', size: 4.7 * GB, digest: 'c' }];

describe('what he means', () => {
  it.each([
    ['Delete the model you do not use.', null], ["delete the model you don't use", null], ['Remove the unused models', null], ['please get rid of the AI model you no longer need', null], ['delete all the models you are not using', null],
    ['Delete the model qwen-coder', 'qwen-coder'], ['delete qwen2.5-coder:7b model', 'qwen2.5-coder:7b'], ['can you delete the old gemma4 model?', 'gemma4'], ['remove the model called granite4.2:3b from my laptop', 'granite4.2:3b'],
  ])('%s', (text, which) => { expect(parseDeleteModel(text)).toEqual({ which }); });
  it.each(['Delete the model car.stl from my Downloads', 'delete the folder models', 'which models do you have?', 'delete my notes', 'How do I delete a model in Ollama?', 'train a model that can delete spam', 'delete the 3D model on my Desktop', 'delete the model class from app.py'])('no wish about his own models: %s', (text) => { expect(parseDeleteModel(text)).toBeNull(); });

  it.each([['Push this to GitHub.', false], ['push my StayNet project to github', false], ['push it', false], ['Push my commits', false], ['please push the code', false], ['commit and push', true], ['Commit everything and push it to GitHub', true], ['commit my changes and push', true]])('%s', (text, commit) => { expect(parsePush(text)).toMatchObject({ commit, force: false }); });
  it('a message for the commit', () => { expect(parsePush('commit with the message "week 4 done" and push')).toMatchObject({ commit: true, message: 'week 4 done' }); });
  it('force', () => { expect(parsePush('force push this to GitHub')).toMatchObject({ force: true }); expect(parsePush('push --force')).toMatchObject({ force: true }); });
  it.each(['push the meeting to Friday', 'How do I push to GitHub?', 'push me harder', 'what is a push request', 'write a script that pushes files to github', 'push the button'])('no wish to push: %s', (text) => { expect(parsePush(text)).toBeNull(); });
});

describe('the models on this laptop', () => {
  let stub; let models;
  beforeAll(async () => { stub = await startStubOllama(); models = createModels({ ollama: createOllama(stub.url), inUse: () => ['test-model', 'test-embed'] }); });
  beforeEach(() => { stub.state.models = MODELS(); stub.requests.length = 0; });
  afterAll(() => stub.close());
  it('knows which ones Jarvis works with', async () => { expect((await models.list()).map((m) => [m.name, m.used])).toEqual([['test-model:latest', true], ['test-embed:latest', true], ['qwen-coder:7b', false]]); });
  it('finds one by a part of its name, and says when it is not clear', async () => {
    expect((await models.find('QWEN-coder')).model.name).toBe('qwen-coder:7b'); expect((await models.find('qwen coder')).model.name).toBe('qwen-coder:7b');
    stub.state.models.push({ name: 'qwen-coder:14b', size: 9 * GB }); expect((await models.find('qwen-coder')).many).toEqual(['qwen-coder:7b', 'qwen-coder:14b']); expect((await models.find('qwen-coder:14b')).model.name).toBe('qwen-coder:14b');
    expect(await models.find('gemma')).toEqual({ missing: true });
  });
  it('never the one he thinks with, whatever it is called', async () => { for (const n of ['test-model', 'test-model:latest', 'TEST-MODEL', 'test-embed']) expect((await models.facts(n)).problem?.code, n).toBe('IN_USE'); });
  it('none at all while his own brain is missing', async () => { stub.state.models = MODELS().slice(1); expect((await models.facts('qwen-coder:7b')).problem?.code).toBe('LAST_ONE'); });
  it('deletes exactly that one, and looks whether it is gone', async () => {
    expect(await models.remove('qwen-coder:7b')).toEqual({ gone: true }); expect(stub.requests.filter((r) => r.path === '/api/delete').map((r) => r.body)).toEqual([{ model: 'qwen-coder:7b' }]); expect(stub.state.models.map((m) => m.name)).toEqual(['test-model:latest', 'test-embed:latest']);
  });
  it('the same files under two names: no space is won', async () => { stub.state.models.push({ name: 'copy:latest', size: 4.7 * GB, digest: 'c' }); expect(await models.facts('copy')).toMatchObject({ shared: true, size: 4.7 * GB }); });
});

// ---- projects for the push: a bare repository in %TEMP% is "GitHub"
const ident = ['-c', 'user.name=Test Student', '-c', 'user.email=student@example.invalid', '-c', 'commit.gpgsign=false'];
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).toString().trim();
function project(base, name = 'planner', { unpushed = 3 } = {}) {
  const bare = path.join(base, `${name}.git`); const dir = path.join(base, name); fs.mkdirSync(bare, { recursive: true }); fs.mkdirSync(dir, { recursive: true });
  git(bare, 'init', '-q', '--bare', '-b', 'main'); git(dir, 'init', '-q', '-b', 'main'); git(dir, 'config', 'user.name', 'Test Student'); git(dir, 'config', 'user.email', 'student@example.invalid'); git(dir, 'config', 'core.autocrlf', 'false');
  const commit = (file, text, message) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); git(dir, 'add', '-A'); git(dir, ...ident, 'commit', '-q', '-m', message); };
  commit('README.md', '# planner\n', 'start'); git(dir, 'remote', 'add', 'origin', bare); git(dir, 'push', '-q', '-u', 'origin', 'main');
  for (let i = 1; i <= unpushed; i += 1) commit('plan.md', `week ${i}\n`, `plan week ${i}`);
  return { dir, bare, commit, there: () => git(bare, 'for-each-ref', '--format=%(refname:short) %(objectname)') };
}

describe('what would go to GitHub', () => {
  let base; beforeEach(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-push-')); }); afterEach(() => { fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  it('the commits that are not there yet, and what is not committed', async () => {
    const p = project(base); fs.writeFileSync(path.join(p.dir, 'new.txt'), 'x'); const f = await pushFacts(p.dir);
    expect(f).toMatchObject({ commits: 3, list: ['plan week 3', 'plan week 2', 'plan week 1'], branch: 'main', target: 'main', changed: 1 }); expect(f.problem).toBeUndefined(); expect(f.folders).toEqual([fs.realpathSync.native(p.dir)]);
  });
  it('from a folder inside the project as well', async () => { const p = project(base); p.commit('src/a.js', 'let a;\n', 'a'); expect((await pushFacts(path.join(p.dir, 'src'))).commits).toBe(4); });
  it('a new branch, and the very first push', async () => {
    const p = project(base); git(p.dir, 'checkout', '-q', '-b', 'idea'); p.commit('idea.md', 'x\n', 'idea'); expect(await pushFacts(p.dir)).toMatchObject({ commits: 4, branch: 'idea', target: 'idea', fresh: true });
    const q = project(base, 'fresh', { unpushed: 0 }); git(q.dir, 'remote', 'remove', 'origin'); git(q.dir, 'remote', 'add', 'origin', path.join(base, 'planner.git')); expect(await pushFacts(q.dir)).toMatchObject({ commits: 1, fresh: true });
  });
  it('nothing to push', async () => { const p = project(base, 'a', { unpushed: 0 }); expect((await pushFacts(p.dir)).problem?.code).toBe('NOTHING_NEW'); });
  it('no project, no address, no branch, no commit', async () => {
    const plain = path.join(base, 'plain'); fs.mkdirSync(plain); expect((await pushFacts(plain)).problem?.code).toBe('NO_GIT');
    const p = project(base); git(p.dir, 'remote', 'remove', 'origin'); expect((await pushFacts(p.dir)).problem?.code).toBe('NO_ADDRESS');
    const q = project(base, 'q'); git(q.dir, 'checkout', '-q', '--detach'); expect((await pushFacts(q.dir)).problem?.code).toBe('NO_BRANCH');
    const e = path.join(base, 'empty'); fs.mkdirSync(e); git(e, 'init', '-q'); expect((await pushFacts(e)).problem?.code).toBe('NOTHING_NEW');
  });
  it('GitHub is ahead: pull first', async () => { const p = project(base, 'a', { unpushed: 0 }); const other = path.join(base, 'other'); git(base, 'clone', '-q', p.bare, other); fs.writeFileSync(path.join(other, 'b.txt'), 'b'); git(other, 'add', '-A'); git(other, ...ident, 'commit', '-q', '-m', 'b'); git(other, 'push', '-q'); git(p.dir, 'fetch', '-q'); p.commit('c.txt', 'c', 'c'); expect((await pushFacts(p.dir)).problem?.code).toBe('BEHIND'); });
  it('a file for passwords or a key in any of the commits stops it, also when a later one took it out again', async () => {
    const p = project(base); p.commit('.env', 'A=1\n', 'env'); expect((await pushFacts(p.dir)).problem).toMatchObject({ code: 'SECRET', message: expect.stringContaining('.env') });
    const q = project(base, 'q'); const key = `gh${'p'}_${'a1B2c3D4e5F6g7H8i9'.repeat(2)}`; /* made up, but as mixed as a real one */ q.commit('config.js', `const t = "${key}";\n`, 'key in'); q.commit('config.js', 'const t = process.env.T;\n', 'key out');
    const f = await pushFacts(q.dir); expect(f.problem).toMatchObject({ code: 'SECRET', message: expect.stringContaining('config.js') }); expect(JSON.stringify(f)).not.toContain(key);
    const r = project(base, 'r'); r.commit('.env.example', 'API_KEY=\n', 'example'); expect((await pushFacts(r.dir)).problem).toBeUndefined();
  });
  it.each([['core.sshCommand', 'calc.exe'], ['remote.origin.receivepack', 'calc.exe'], ['credential.helper', '!calc.exe'], ['url.ext::calc.exe.insteadOf', 'https://'], ['include.path', '../x'], ['core.gitProxy', 'calc.exe']])('settings of the project that start a program (%s): not from here', async (key, value) => { const p = project(base); git(p.dir, 'config', key, value); expect((await pushFacts(p.dir)).problem?.code).toBe('ODD_SETTINGS'); });
});

describe('in the chat', () => {
  let w; let app; let base;
  beforeAll(async () => { w = await world('big-wishes'); });
  afterAll(() => w.close());
  beforeEach(async () => { base = fs.realpathSync.native(fs.mkdtempSync(path.join(w.base, 'p-'))); app = w.make({ boxFor: () => null }, { AGENT_MODEL: 'test-model' }); await w.serious(); w.stub.state.models = MODELS(); });
  // asks, answers the card with `decision`, and gives back what he saw
  const ask = async (text, decision, more = {}) => {
    const cards = []; let over = false;
    const watching = (async () => { while (!over) { for (const a of (await w.get('/api/approvals/pending')).body.approvals) if (!cards.some((c) => c.approvalId === a.approvalId)) { cards.push(a); await more.before?.(cards.length); await w.post(`/api/runs/${a.runId}/approve`, { approvalId: a.approvalId, decision: typeof decision === 'function' ? decision(cards.length) : decision }); } await new Promise((r) => { setTimeout(r, 15); }); } })();
    const out = await w.chat(await w.newChat(), text).finally(() => { over = true; }); await watching; return { ...out, reply: out.events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''), cards };
  };
  const names = () => w.stub.state.models.map((m) => m.name);

  it('"Delete the model you do not use.": one card with name and size; No keeps it, Yes removes only that one', async () => {
    const no = await ask('Delete the model you do not use.', 'deny'); expect(no.cards.map((c) => c.question)).toEqual(['Delete the model qwen-coder:7b, 4.7 GB?']); expect(names()).toHaveLength(3); expect(no.reply).toBe('OK, qwen-coder:7b stays.');
    const yes = await ask('Delete the model you do not use.', 'allow'); expect(yes.cards).toHaveLength(1); expect(names()).toEqual(['test-model:latest', 'test-embed:latest']); expect(yes.reply).toBe('Deleted qwen-coder:7b, 4.7 GB.');
    expect(w.stub.requests.filter((r) => r.path === '/api/chat')).toEqual([]); // no brain was asked
  });
  it('several that nobody uses: the biggest first, and the others are named', async () => { w.stub.state.models.push({ name: 'tiny:1b', size: 1.1 * GB, digest: 'd' }); const r = await ask('delete the models you do not use', 'allow'); expect(r.cards.map((c) => c.question)).toEqual(['Delete the model qwen-coder:7b, 4.7 GB?']); expect(r.reply).toBe('Deleted qwen-coder:7b, 4.7 GB. I do not use tiny:1b (1.1 GB) either. Say its name and I ask you about it.'); });
  it('his own brain stays, without a question', async () => { const r = await ask('delete the model test-model', 'allow'); expect(r.cards).toEqual([]); expect(r.reply).toMatch(/test-model.*stays/); expect(names()).toHaveLength(3); });
  it('nothing is unused', async () => { w.stub.state.models = MODELS().slice(0, 2); const r = await ask('delete the model you do not use', 'allow'); expect(r.cards).toEqual([]); expect(r.reply).toMatch(/I use every model/); });
  it('Never in Control: not asked, not done, and he hears why', async () => { app.locals.control.apply({ id: 'mdl', level: 0 }); const r = await ask('Delete the model you do not use.', 'allow'); expect(r.cards).toEqual([]); expect(names()).toHaveLength(3); expect(r.reply).toMatch(/not allowed|may not|Control/i); });

  onWindows('"Push this to GitHub.": one card with the right number; No pushes nothing, Yes pushes exactly that', async () => {
    const p = project(base); const before = p.there(); const said = `Push this to GitHub. (The files are in ${p.dir}.)`;
    const no = await ask(said, 'deny'); expect(no.cards.map((c) => c.question)).toEqual(['Push 3 commits to the folder planner.git?']); expect(p.there()).toBe(before); expect(no.reply).toBe('OK, nothing was pushed.');
    const yes = await ask(said, 'allow'); expect(yes.cards).toHaveLength(1); expect(p.there()).toBe(`main ${git(p.dir, 'rev-parse', 'HEAD')}`); expect(yes.reply).toBe('Pushed 3 commits of planner to the folder planner.git.');
    expect(w.stub.requests.filter((r) => r.path === '/api/chat')).toEqual([]);
  });
  onWindows('a commit that came while the card was open: he is asked again with the new number', async () => {
    const p = project(base); const r = await ask(`push ${p.dir} to github`, 'allow', { before: async (n) => { if (n === 1) p.commit('late.md', 'x\n', 'late'); } });
    expect(r.cards.map((c) => c.question)).toEqual(['Push 3 commits to the folder planner.git?', 'Push 4 commits to the folder planner.git?']); expect(p.there()).toBe(`main ${git(p.dir, 'rev-parse', 'HEAD')}`);
  });
  onWindows('commit and push: the files first, with one question', async () => {
    const p = project(base, 'planner', { unpushed: 0 }); fs.writeFileSync(path.join(p.dir, 'a.txt'), 'a\n'); fs.writeFileSync(path.join(p.dir, 'README.md'), '# new\n'); fs.writeFileSync(path.join(p.dir, '.env'), 'A=1\n'); fs.writeFileSync(path.join(p.dir, '.gitignore'), 'ignored.txt\n'); fs.writeFileSync(path.join(p.dir, 'ignored.txt'), 'x');
    const r = await ask(`commit everything in ${p.dir} and push`, 'allow'); expect(r.cards.map((c) => c.question)).toEqual(['Commit 3 files and push them to the folder planner.git?']);
    expect(p.there()).toBe(`main ${git(p.dir, 'rev-parse', 'HEAD')}`); expect(git(p.dir, 'show', '--name-only', '--format=%s', 'HEAD').split('\n').filter(Boolean)).toEqual(['Update .gitignore, README.md and a.txt', '.gitignore', 'README.md', 'a.txt']); expect(r.reply).toMatch(/\.env stays here/);
  });
  onWindows('commit and push, No: nothing is committed either', async () => { const p = project(base, 'planner', { unpushed: 0 }); fs.writeFileSync(path.join(p.dir, 'a.txt'), 'a\n'); const head = git(p.dir, 'rev-parse', 'HEAD'); const r = await ask(`commit everything in ${p.dir} and push`, 'deny'); expect(r.reply).toBe('OK, nothing was pushed.'); expect(git(p.dir, 'rev-parse', 'HEAD')).toBe(head); expect(git(p.dir, 'status', '--porcelain')).toBe('?? a.txt'); });
  onWindows('nothing to push, but changed files: he hears both, without a card', async () => { const p = project(base, 'planner', { unpushed: 0 }); fs.writeFileSync(path.join(p.dir, 'a.txt'), 'a\n'); const r = await ask(`push ${p.dir} to github`, 'allow'); expect(r.cards).toEqual([]); expect(r.reply).toMatch(/already has every commit.*1 changed file is not committed.*commit and push/); });
  it('force does not exist', async () => { const p = project(base); const before = p.there(); const r = await ask(`force push ${p.dir}`, 'allow'); expect(r.cards).toEqual([]); expect(r.reply).toMatch(/never force/i); expect(p.there()).toBe(before); });
  it('no folder named: he is told how', async () => { const r = await ask('push this to github', 'allow'); expect(r.cards).toEqual([]); expect(r.reply).toMatch(/which project/i); });
  onWindows('GitHub says no: that is what he hears', async () => { const p = project(base); fs.writeFileSync(path.join(p.bare, 'hooks', 'pre-receive'), '#!/bin/sh\necho "main is protected" >&2\nexit 1\n', { mode: 0o755 }); const before = p.there(); const r = await ask(`push ${p.dir}`, 'allow'); expect(p.there()).toBe(before); expect(r.reply).toMatch(/did not take|refused/i); expect(r.reply).not.toMatch(/^Pushed/); });
  onWindows('a hook of the project does not run, and the card says so', async () => { const p = project(base); const mark = path.join(base, 'hook-ran'); fs.writeFileSync(path.join(p.dir, '.git', 'hooks', 'pre-push'), `#!/bin/sh\necho x > "${mark.replaceAll('\\', '/')}"\n`, { mode: 0o755 }); const r = await ask(`push ${p.dir}`, 'allow'); expect(fs.existsSync(mark)).toBe(false); expect(JSON.stringify(r.cards[0])).toMatch(/pre-push/); expect(r.reply).toMatch(/^Pushed 3 commits/); });
});
