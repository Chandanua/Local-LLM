// MASTER I 2.2, "Delete or replace AI models", and 3.6, "Models from the official places only, tested before switching". The model server and the library are stand-ins.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseDeleteModel, parseReplaceModel } from '../src/chat/big-wish.js';
import { chosenModel } from '../src/llm/replace.js';
import { countWords } from '../src/permissions/question.js';
import { path, world } from './control/world.js';

const GB = 1e9; const MODELS = () => [{ name: 'test-model:latest', size: 3.4 * GB, digest: 'a' }, { name: 'test-embed:latest', size: 0.6 * GB, digest: 'b' }, { name: 'gemma4:e2b', size: 4.3 * GB, digest: 'c' }];
// a model that can do everything he needs
const able = (body) => (body.tools ? { tool_calls: [{ function: { name: 'write_file', arguments: { path: 'hello.txt', content: 'Good morning' } } }] } : body.format ? { content: '{"day": 14, "month": "January"}' } : { content: 'Bengaluru' });

describe('what he means', () => {
  it.each([['use gemma4:e2b instead of qwen3.5:4b', 'gemma4:e2b'], ['Use gemma4 instead', 'gemma4'], ['switch your model to granite4.2:3b', 'granite4.2:3b'], ['Replace the model qwen3.5:4b with gemma4:e2b', 'gemma4:e2b'], ['please change your brain to qwen3.5:9b', 'qwen3.5:9b'], ['switch to gemma4:e2b', 'gemma4:e2b'],
    ['Replace your local model with llama4', 'llama4'], ['think with gemma4 from now on', 'gemma4'], ['use the model granite4.2:3b as your brain', 'granite4.2:3b'], ['switch the model to someone/model', 'someone/model'], ['use the model test-model as your brain', 'test-model'], ['switch your model to phi4', 'phi4']])('%s', (text, to) => { expect(parseReplaceModel(text)).toEqual({ to }); });
  it.each(['use Gemini instead', 'switch to offline', 'replace the word cat with dog', 'use python instead of java', 'switch to dark mode', 'set yourself as an offline agent', 'replace tabs with spaces', 'use a comma instead of a dot', 'change the title to Solar power', 'which model do you use?', 'move the file to E:\\models', 'change the meeting to 5:30',
    'use qwen to write a poem', 'swap a and b', 'set the alarm to 6:30', 'delete the model gemma4', 'switch your model to a better one', 'change the 3D model to blue', 'change your brain to offline'])('something else: %s', (text) => { expect(parseReplaceModel(text)).toBeNull(); });
  it('deleting one is another wish', () => { expect(parseDeleteModel('use gemma4 instead of qwen')).toBeNull(); });
  it('what he chose counts until the settings are changed', () => {
    expect(chosenModel({ model: 'b', instead: 'a' }, 'a')).toBe('b'); expect(chosenModel({ model: 'b', instead: 'a' }, 'c')).toBe('c'); expect(chosenModel(null, 'a')).toBe('a');
  });
});

describe('in the chat', () => {
  let w; let app; let asked; let size; let free;
  let n = 0; const start = (data = path.join(w.base, `models${n += 1}`)) => { app = w.make({ boxFor: () => null, replace: { library: async (url) => { asked.push(url); return size === null ? null : { layers: [{ size: size - 1000 }, { size: 1000 }] }; }, room: async () => free } }, { AGENT_MODEL: 'test-model', DATA_DIR: data }); return data; };
  beforeAll(async () => { w = await world('replace-model'); }); afterAll(() => w.close());
  let data; beforeEach(async () => { asked = []; size = 4.3 * GB; free = 100 * GB; data = start(); await w.serious(); await w.brain({ mode: 'smart' }); w.stub.state.models = MODELS(); w.stub.state.trial = able; w.stub.state.pull = null; w.stub.requests.length = 0; app.locals.db.run("DELETE FROM app_settings WHERE key = 'laptop_model'"); });
  const ask = async (text, decision) => {
    const cards = []; let over = false;
    const watching = (async () => { while (!over) { for (const a of (await w.get('/api/approvals/pending')).body.approvals) if (!cards.some((c) => c.approvalId === a.approvalId)) { cards.push(a); await w.post(`/api/runs/${a.runId}/approve`, { approvalId: a.approvalId, decision }); } await new Promise((r) => { setTimeout(r, 15); }); } })();
    const out = await w.chat(await w.newChat(), text).finally(() => { over = true; }); await watching; return { reply: out.events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''), phases: out.events.filter((e) => e.event === 'phase').map((e) => e.data.text), cards };
  };
  const chosen = () => { const r = app.locals.db.get("SELECT value FROM app_settings WHERE key = 'laptop_model'"); return r ? JSON.parse(r.value) : null; };
  const pulled = () => w.stub.requests.filter((r) => r.path === '/api/pull').map((r) => r.body.model);

  it('one that is here: one question, tried first, used from the next start on, and the old one stays', async () => {
    const r = await ask('Use gemma4 instead of test-model', 'allow'); expect(r.cards.map((c) => c.question)).toEqual(['Think with gemma4:e2b instead of test-model:latest from now on?'.replace(':latest', '')]);
    expect(r.reply).toBe('gemma4:e2b passed my small test (about 30 words a second). I think with it from the next start on. test-model stays on the disk; say “delete the model test-model” after that if you want the space.');
    expect(chosen()).toEqual({ model: 'gemma4:e2b', instead: 'test-model' }); expect(pulled()).toEqual([]); expect(asked).toEqual([]); expect(r.phases).toContain('Trying gemma4:e2b');
    expect((await ask('delete the model gemma4:e2b', 'allow')).reply).toMatch(/so it stays/); expect(w.stub.state.models).toHaveLength(3); // the one he will think with
    await app.locals.shutdown(); start(data); await w.serious(); w.stub.state.trial = null; await w.chat(await w.newChat(), 'Tell me something about the moon and its sea'); expect(w.stub.requests.filter((q) => q.path === '/api/chat').at(-1).body.model).toBe('gemma4:e2b');
  });
  it('one that has to be fetched: its size stands on the card, then it is downloaded and tried', async () => {
    const r = await ask('switch your model to granite4.2:3b', 'allow'); expect(r.cards.map((c) => c.question)).toEqual(['Download granite4.2:3b, 4.3 GB, and think with it from now on?']); expect(countWords(r.cards[0].question)).toBeLessThanOrEqual(12);
    expect(asked[0]).toBe('https://registry.ollama.ai/v2/library/granite4.2/manifests/3b'); expect(pulled()).toEqual(['granite4.2:3b']); expect(r.phases.join('|')).toMatch(/Downloading granite4\.2:3b: 40%.*100%.*Trying granite4\.2:3b/); expect(chosen()?.model).toBe('granite4.2:3b');
  });
  it('No: nothing is fetched, nothing changes', async () => { const r = await ask('switch your model to granite4.2:3b', 'deny'); expect(r.reply).toBe('OK, I think as before.'); expect(pulled()).toEqual([]); expect(chosen()).toBeNull(); });
  it.each([['cannot use tools', () => ({ error: 'does not support tools' }), /it cannot use my tools/], ['wrong answers', (b) => (b.tools ? { content: 'I wrote it.' } : able(b)), /it could not use my tools/], ['too slow', (b) => ({ ...able(b), ns: 8e9 }), /too slow on this laptop \(about 2 words a second\)/]])('it does not pass the small test (%s): he thinks as before', async (_n, trial, why) => {
    w.stub.state.trial = (b) => (b.tools || _n !== 'cannot use tools' ? trial(b) : able(b)); const r = await ask('use gemma4 instead', 'allow'); expect(r.reply).toMatch(/^I stay with test-model: gemma4:e2b did not pass my small test/); expect(r.reply).toMatch(why); expect(chosen()).toBeNull();
    expect(w.stub.requests.filter((q) => q.path === '/api/chat').at(-1).body).toMatchObject({ model: 'gemma4:e2b', keep_alive: 0 }); // it is put away again
  });
  it('only from the official library, only what is there, and only when the drive has room', async () => {
    const other = await ask('switch the model to someone/model', 'allow'); expect(other.reply).toMatch(/only from the official Ollama library/); size = null; expect((await ask('switch your model to granite9:3b', 'allow')).reply).toMatch(/has no model “granite9:3b”/);
    size = 4.3 * GB; free = 20 * GB; const full = await ask('switch your model to granite4.2:3b', 'allow'); expect(full.reply).toMatch(/only 20 GB are free/); expect([other, full].flatMap((r) => r.cards)).toEqual([]); expect(pulled()).toEqual([]);
  });
  it('the one he thinks with already', async () => { const r = await ask('use the model test-model as your brain', 'allow'); expect(r.cards).toEqual([]); expect(chosen()).toBeNull(); });
  it('offline by choice: nothing is looked up before his yes, and the card says that it goes to the internet', async () => {
    await w.brain({ mode: 'offline' }); const no = await ask('switch your model to granite4.2:3b', 'deny'); expect(asked).toEqual([]); expect(no.cards).toHaveLength(1); expect(no.cards[0].details ?? JSON.stringify(no.cards[0])).toMatch(/offline by choice/);
    const here = await ask('use gemma4 instead', 'allow'); expect(here.cards).toHaveLength(1); expect(asked).toEqual([]); expect(chosen()?.model).toBe('gemma4:e2b');
  });
  it('Never in Control: not asked, not done', async () => { app.locals.control.apply({ id: 'mdl', level: 0 }); const r = await ask('use gemma4 instead', 'allow'); expect(r.cards).toEqual([]); expect(chosen()).toBeNull(); expect(r.reply).toMatch(/not allowed|switched off/); app.locals.control.apply({ id: 'mdl', level: 1 }); });
  it('the download breaks off: he hears it, and nothing changes', async () => { w.stub.state.pull = () => [{ status: 'pulling manifest' }, { error: 'no space left on device' }]; const r = await ask('switch your model to granite4.2:3b', 'allow'); expect(chosen()).toBeNull(); expect(r.reply).not.toMatch(/passed/); expect(r.reply.length).toBeGreaterThan(10); });
});
