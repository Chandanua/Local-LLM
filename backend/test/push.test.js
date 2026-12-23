// MASTER I 2.2: "a push only after the tests and a search for secrets". The key finder, the one way to start git, and what happens between his yes and the push.
// Nothing here reaches the internet: "GitHub" is a folder under %TEMP%, or an address that is only shown on a card he says no to. The keys are made up, from parts.
import { execFileSync } from 'node:child_process';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ask, git, gitProgram } from '../src/files/git.js';
import { keyIn } from '../src/files/keys-in-code.js';
import { addressOf, secretFile } from '../src/files/push.js';
import { checkReply } from '../src/honesty/check.js';
import { findClaims } from '../src/honesty/claims.js';
import { fs, os, path, toolCall, world } from './control/world.js';

vi.setConfig({ testTimeout: 30000, hookTimeout: 60000 });
const win = process.platform === 'win32';
const mixed = (n, set = 'a1B2c3D4e5F6g7H8i9J0kLmNoPqRsTuVwXyZ') => Array.from({ length: n }, (_, i) => set[(i * 7 + 3) % set.length]).join('');
const hex = (n) => mixed(n, '0a1b2c3d4e5f6789'); const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

describe('a key in a line of code', () => {
  it.each([
    ['a GitHub token', `const t = "gh${'p'}_${mixed(36)}"`], ['a key of an AI service', `key: 'sk-${'proj'}-${mixed(40)}'`], ['an Amazon key', `aws_access_key_id = AK${'IA'}QWERTZUIOPASDFGH`], ['a private key', `-----BEGIN RSA PRIVATE ${'KEY'}-----`],
    ['an address with a password in it', `DATABASE_URL=postgres://app:S3cr3t${'Pw9'}@db.host.net:5432/x`], ['a sign-in token', `"ey${'J'}hbGciOiJIUzI1NiJ9.${part({ role: 'service_role', a: 1, b: 'x' })}.${mixed(43)}"`], ['a key or a password', `API_TOKEN=${mixed(40)}`],
    ['a key or a password', `client_secret: "${hex(40)}"`], ['a Google key', `const k = 'AI${'za'}${mixed(35)}'`], ['a secret web address of a chat', `https://hooks.slack.com/services/T${'0123'}ABCD/B0${'99'}XYZ/${mixed(24)}`], ['a key of an AI service', `sk-your-key-goes-here-1234567 and sk-${mixed(40)}`],
  ])('%s', (what, line) => { expect(keyIn(line)).toBe(what); });
  it.each([
    ['a class name', '.sk-fading-circle .sk-circle10:before {}'], ['a setting of npm', 'npm_config_userconfig=/dev/null npm_config_offline=true'], ['a function', 'from huggingface_hub import hf_hub_download, hf_hub_download_async_v2_extra'], ['read from the environment', 'const key = process.env.OPENAI_API_KEY_FOR_PRODUCTION_2'],
    ['the example of Amazon', 'AKIAIOSFODNN7EXAMPLE'], ['the usual password of a database on this PC', 'postgres://postgres:postgres@localhost:5432/app'], ['a neighbour in a compose file', 'redis://default:hunter22@redis:6379'], ['a key that is meant to be seen', `SUPABASE_ANON_KEY="ey${'J'}hbGciOiJIUzI1NiJ9.${part({ role: 'anon', iss: 'x' })}.${mixed(43)}"`],
    ['a fingerprint', `"integrity": "sha512-${mixed(86)}=="`], ['an address', 'https://user.example.com:8443/a@b'], ['a name with dots', 'token: settings.auth.refresh.token.name'], ['a placeholder', 'API_KEY=your-api-key-goes-here-12345'], ['nothing', 'API_KEY='], ['a hash', `password_hash = "${hex(64)}"`], ['a lock file', `resolved "https://registry.npmjs.org/x/-/x-1.0.0.tgz#${hex(40)}"`],
  ])('%s is none', (_, line) => { expect(keyIn(line)).toBeNull(); });
  it('the key of a Firebase page is meant to be seen, elsewhere it is one', () => { const line = `apiKey: "AI${'za'}${mixed(35)}",`; expect(keyIn(line, 'src/firebase.js')).toBeNull(); expect(keyIn(line, 'src/maps.js')).toBe('a Google key'); });
  it('files for passwords, and the example of one', () => { for (const f of ['.env', 'server/.env', 'keys/id_rsa', 'cert.pem', '.env.production']) expect(secretFile(f), f).toBe(true); for (const f of ['.env.example', 'README.md', 'src/env.js', '.npmrc']) expect(secretFile(f), f).toBe(false); });
});

describe('where it goes, in his words', () => {
  it.each([['https://github.com/He/planner.git', 'GitHub', 'github.com/He/planner'], ['https://he:s3cret@github.com/He/planner', 'GitHub', 'github.com/He/planner'], ['git@github.com:He/planner.git', 'GitHub', 'github.com/He/planner'], ['ssh://git@gitlab.com:22/he/p.git', 'GitLab', 'gitlab.com/he/p'], ['https://git.example.org/x/y.git', 'git.example.org', 'git.example.org/x/y']])('%s', (url, to, shown) => { expect(addressOf(url, os.tmpdir())).toEqual({ to, shown }); });
  it.each(['http://github.com/He/planner.git', 'git://github.com/x/y', 'ext::sh -c x', 'fd::17', 'helper::address', '', 'https://github.com/a b'])('not one he pushes to: %s', (url) => { expect(addressOf(url, os.tmpdir())).toBeNull(); });
});

describe('the one way to start git', () => {
  let dir; beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-git-')); }); afterAll(() => { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  it('never one that lies in the project or in a folder without a full path', () => {
    const name = win ? 'git.exe' : 'git'; const abs = path.join(path.parse(process.cwd()).root, 'tools'); const env = { PATH: ['.', '', 'bin', abs].join(path.delimiter) };
    expect(gitProgram({ env, exists: () => true })).toBe(path.join(abs, name)); expect(gitProgram({ env: { PATH: '.' }, exists: () => true })).toBeNull();
  });
  it('gets none of Jarvis’s keys', async () => {
    process.env.OMNIROUTE_API_KEY = 'made-up-value-for-this-test'; try { const seen = (await git(dir, ['-c', 'alias.e=!env', 'e'])).out; expect(seen).toMatch(/GIT_TERMINAL_PROMPT=0/); expect(seen).not.toMatch(/made-up-value|API_TOKEN/); } finally { delete process.env.OMNIROUTE_API_KEY; }
  });
  it('ends in time, and on Stop', async () => {
    const t = Date.now(); await expect(git(dir, ['-c', 'alias.w=!sleep 20', 'w'], { timeoutMs: 400 })).rejects.toMatchObject({ code: 'TIMEOUT' });
    const c = new AbortController(); setTimeout(() => c.abort(), 300); await expect(git(dir, ['-c', 'alias.w=!sleep 20', 'w'], { signal: c.signal })).rejects.toThrow(); expect(Date.now() - t).toBeLessThan(12000);
  });
  it('a question without an answer is null', async () => { expect(await ask(dir, ['rev-parse', '--show-toplevel'])).toBeNull(); });
});

describe('"I pushed it" needs a push', () => {
  it.each(['I pushed your code to GitHub.', 'Pushed 3 commits to GitHub.', 'Your changes were pushed to the repository.', 'I committed the files and pushed them to the remote branch.'])('%s', (t) => {
    expect(findClaims(t).map((c) => c.kind)).toContain('push'); expect(checkReply(t, {}).ok).toBe(false); expect(checkReply(t, { pushed: 3 }).claims.find((c) => c.kind === 'push').proven).toBe(true);
  });
  it.each(['I pushed the meeting to Friday in my head.', 'You can push it with git push.', 'I have not pushed anything to GitHub.', 'He pushed the door open.'])('no claim: %s', (t) => { expect(findClaims(t).map((c) => c.kind)).not.toContain('push'); });
});

const call = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).toString().trim();
describe.runIf(win)('between his yes and the push', () => {
  let w; let app; let base; let ran;
  beforeAll(async () => { w = await world('push'); }); afterAll(() => w.close());
  beforeEach(() => { base = fs.realpathSync.native(fs.mkdtempSync(path.join(w.base, 'p-'))); ran = []; }); afterEach(() => { w.stub.state.agentScript.length = 0; });
  const start = async (tests = async () => ({ exitCode: 0, output: 'ok' }), more = {}) => { app = w.make({ boxFor: () => null, big: { runs: async (program, dir) => { ran.push(dir); return tests(dir); } }, ...more }, { AGENT_MODEL: 'test-model' }); await w.serious(); };
  const project = (pack = { scripts: { test: 'node --test' } }) => {
    const bare = path.join(base, 'planner.git'); const dir = path.join(base, 'planner'); fs.mkdirSync(bare); fs.mkdirSync(dir); call(bare, 'init', '-q', '--bare', '-b', 'main'); call(dir, 'init', '-q', '-b', 'main');
    for (const [k, v] of [['user.name', 'Test Student'], ['user.email', 'student@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) call(dir, 'config', k, v);
    const commit = (file, text) => { fs.writeFileSync(path.join(dir, file), text); call(dir, 'add', '-A'); call(dir, 'commit', '-q', '-m', `add ${file}`); };
    commit('package.json', JSON.stringify(pack)); call(dir, 'remote', 'add', 'origin', bare); call(dir, 'push', '-q', '-u', 'origin', 'main'); commit('plan.md', 'week 1\n');
    return { dir, bare, commit, head: () => call(dir, 'rev-parse', 'HEAD'), there: () => call(bare, 'rev-parse', 'main') };
  };
  const mayEdit = (dir) => app.locals.folders.choose(dir, 'edit'); // (in the app: his own click)
  const say = async (text, decision = 'allow', more = {}) => {
    const cards = []; let over = false;
    const watching = (async () => { while (!over) { for (const a of (await w.get('/api/approvals/pending')).body.approvals) if (!cards.some((c) => c.approvalId === a.approvalId)) { cards.push(a); await w.post(`/api/runs/${a.runId}/approve`, { approvalId: a.approvalId, decision }); } await new Promise((r) => { setTimeout(r, 15); }); } })();
    const out = await w.chat(await w.newChat(), text, more).finally(() => { over = true; }); await watching; return { reply: out.events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''), cards };
  };

  it('the tests of the project first, and the card says so', async () => {
    await start(); const p = project(); await mayEdit(p.dir); const r = await say(`push ${p.dir} to github`); expect(r.cards).toHaveLength(1); expect(JSON.stringify(r.cards[0])).toMatch(/First: npm test/); expect(ran).toEqual([p.dir]); expect(p.there()).toBe(p.head()); expect(r.reply).toMatch(/npm test/);
  });
  it('red tests: nothing goes out, and he hears the end of it', async () => {
    await start(async () => ({ exitCode: 1, output: 'not ok 3 - adds the weeks' })); const p = project(); await mayEdit(p.dir); const before = p.there(); const r = await say(`push ${p.dir} to github`); expect(p.there()).toBe(before); expect(r.reply).toMatch(/pushed nothing.*npm test failed[\s\S]*not ok 3/);
  });
  it('red tests: nothing is committed either', async () => { await start(async () => ({ exitCode: 1, output: 'x' })); const p = project(); await mayEdit(p.dir); fs.writeFileSync(path.join(p.dir, 'new.md'), 'x\n'); const head = p.head(); await say(`commit everything in ${p.dir} and push`); expect(p.head()).toBe(head); });
  it('a folder he has not opened for editing: its code is not run, and the card says that', async () => { await start(); const p = project(); const r = await say(`push ${p.dir} to github`); expect(ran).toEqual([]); expect(JSON.stringify(r.cards[0])).toMatch(/Not tested first: the folder is not opened for editing/); expect(p.there()).toBe(p.head()); });
  it('no code at all while “Run commands” is off', async () => { await start(); app.locals.control.apply({ id: 'cmd', level: 0 }); const p = project(); await mayEdit(p.dir); const r = await say(`push ${p.dir} to github`); expect(ran).toEqual([]); expect(JSON.stringify(r.cards[0])).toMatch(/Not tested first/); });
  it('a project without tests: no word about them', async () => { await start(); const p = project({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }); await mayEdit(p.dir); const r = await say(`push ${p.dir} to github`); expect(JSON.stringify(r.cards[0])).not.toMatch(/npm test|tested/i); expect(ran).toEqual([]); expect(p.there()).toBe(p.head()); });
  it('a test that turns the address to somewhere else gets nothing', async () => {
    const other = path.join(base, 'other.git'); fs.mkdirSync(other); call(other, 'init', '-q', '--bare', '-b', 'main'); await start(async (dir) => { call(dir, 'remote', 'set-url', 'origin', other); return { exitCode: 0, output: '' }; });
    const p = project(); await mayEdit(p.dir); const before = p.there(); const r = await say(`push ${p.dir} to github`); expect(r.reply).toMatch(/changed in the meantime.*pushed nothing/); expect(p.there()).toBe(before); expect(call(other, 'for-each-ref')).toBe('');
  });
  it('a test that adds a commit: that one was not on the card', async () => { let p; await start(async () => { p.commit('extra.md', 'x\n'); return { exitCode: 0, output: '' }; }); p = project(); await mayEdit(p.dir); const before = p.there(); const r = await say(`push ${p.dir} to github`); expect(r.reply).toMatch(/changed in the meantime/); expect(p.there()).toBe(before); });

  it('Offline: one question, and it says that this goes out', async () => {
    await start(); await w.brain({ mode: 'offline' }); const p = project(); call(p.dir, 'remote', 'set-url', 'origin', 'https://github.com/example-student/planner.git');
    const r = await say(`push ${p.dir} to github`, 'deny'); expect(r.cards.map((c) => c.question)).toEqual(['Push 1 commit to GitHub?']); expect(JSON.stringify(r.cards[0])).toMatch(/offline by choice/); expect(r.reply).toBe('OK, nothing was pushed.');
  });
  it('Offline, to a folder on this PC: nothing about the internet', async () => { await start(); await w.brain({ mode: 'offline' }); const p = project(); const r = await say(`push ${p.dir} to github`); expect(r.cards).toHaveLength(1); expect(JSON.stringify(r.cards[0])).not.toMatch(/offline/i); expect(p.there()).toBe(p.head()); });
  it('Jarvis’s own program: a push is fine, a commit there is not his to make', async () => {
    const p = project(); await start(undefined, { ownCode: [p.dir] }); fs.writeFileSync(path.join(p.dir, 'a.md'), 'x\n'); const head = p.head();
    const no = await say(`commit everything in ${p.dir} and push`); expect(no.cards).toEqual([]); expect(no.reply).toMatch(/do not commit in the folder of my own program/); expect(p.head()).toBe(head);
    const yes = await say(`push ${p.dir} to github`); expect(yes.cards).toHaveLength(1); expect(ran).toEqual([]); expect(p.there()).toBe(head);
  });
  it('a project from the internet that wants to be pushed into a folder on this PC: no', async () => { await start(); const p = project(); fs.writeFileSync(`${path.join(p.dir, 'plan.md')}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n'); const before = p.there(); const r = await say(`push ${p.dir} to github`); expect(r.cards).toEqual([]); expect(r.reply).toMatch(/came from the internet/); expect(p.there()).toBe(before); });
  it('the folder picked in the message box is “this”', async () => { await start(); const p = project(); app.locals.folders.choose(p.dir, 'read'); const r = await say('Push this to GitHub.', 'allow', { folder: p.dir }); expect(r.cards.map((c) => c.question)).toEqual(['Push 1 commit to the folder planner.git?']); expect(p.there()).toBe(p.head()); });

  it('a brain in the middle of a job asks the same question, and hears the same No', async () => {
    await start(); const p = project(); const before = p.there(); w.stub.state.agentScript.push({ tool_calls: [toolCall('push_project', { project: p.dir })] }, { tool_calls: [toolCall('finish', { status: 'done', summary: 'I pushed the commits to GitHub.', changed_files: [], evidence: [], verification: 'none' })] });
    const { runId } = app.locals.runs.start({ goal: 'look at the plan and push it', mode: 'auto', planFirst: false }); const card = await vi.waitFor(async () => { const [a] = (await w.get('/api/approvals/pending')).body.approvals; expect(a).toBeTruthy(); return a; }, { timeout: 10000 });
    expect(card.question).toBe('Push 1 commit to the folder planner.git?'); await w.post(`/api/runs/${runId}/approve`, { approvalId: card.approvalId, decision: 'deny' }); await app.locals.runs.idle?.(); expect(p.there()).toBe(before);
  });
});
