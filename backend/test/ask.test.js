// MASTER I 3.9: one yes or no question with his best guess in it, a second only after a No, then "Tell me how you want it."
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { isAnswer } from '../src/chat/note.js';
import { createQuestions, readAnswer, yesNoQuestion } from '../src/tools/ask.js';
import { FINISH, fs, path, toolCall, world } from './control/world.js';

describe('a question he can answer with one word', () => {
  it.each(['Save it on your Desktop as qr_maker.py?', 'Should the page be in Kannada?', 'Do you mean the folder Uni notes?'])('%s', (q) => { expect(yesNoQuestion(q)).toEqual({ question: q }); });
  it.each(['What colour do you want?', 'Which folder?', 'Please, how big should it be?', 'Red or blue?', 'Is it red? Is it blue?', 'Tell me the name', '1. Name?\n2. Colour?', 'Is your password hunter2?',
    'Should I make the page with a big blue heading and a small red footer and three pictures in it?'])('refused, with an example: %s', (q) => { expect(yesNoQuestion(q).problem).toBeTruthy(); });
  it('no hidden signs, no markup', () => { expect(yesNoQuestion('Save **it** \u202Ehere?')).toEqual({ question: 'Save it here?' }); });
});
describe('what he types while it waits', () => {
  it.each(['yes', 'Yes please', 'ok', 'sure, go ahead', 'Exactly!'])('%s = yes', (t) => { expect(readAnswer(t)).toEqual({ yes: true }); });
  it.each(['no', 'Nope.', 'no thanks'])('%s = no', (t) => { expect(readAnswer(t)).toEqual({ yes: false }); });
  it.each(['no, call it codes.py', 'in Documents', 'yes but in red'])('%s = his own words', (t) => { expect(readAnswer(t)).toEqual({ yes: false, words: t }); });
  it.each([['yes', true], ['in Documents', true], ['no, call it codes.py', true], ['stop', false], ['what is it for?', false], ['make a new page about cats', false], ['open Spotify', false], ['remind me at 5 to call mum', false]])('"%s" is an answer: %s', (t, is) => { expect(isAnswer(t)).toBe(is); });
});
describe('how often', () => {
  it('after a Yes, an answer in words or no answer: never again in this job', () => {
    for (const how of [['yes'], ['no', 'in red'], ['none']]) { const q = createQuestions(); expect(q.look('Is it blue?')).toEqual({ question: 'Is it blue?' }); q.answered('Is it blue?', ...how); expect(q.look('Is it big?').problem).toMatch(/Decide yourself/); }
  });
  it('after a No one more; the same one is not asked twice; after two Noes: tell me', () => {
    const q = createQuestions(); q.answered('Is it blue?', 'no'); expect(q.look('is it BLUE ?').known).toMatchObject({ he_said: 'no' });
    expect(q.look('Is it red?')).toEqual({ question: 'Is it red?' }); expect(q.answered('Is it red?', 'no')).toMatchObject({ tell_me: true }); expect(q.look('Is it green?').problem).toMatch(/Tell me how you want it/);
  });
  it('not after a card for a permission, and not in practice', () => { expect(createQuestions().look('Is it blue?', { cards: 1 }).problem).toBeTruthy(); expect(createQuestions().look('Is it blue?', { practice: true }).problem).toBeTruthy(); });
});

describe('in the whole app', () => {
  let w; let n = 0; let app; let desk;
  beforeAll(async () => { w = await world('ask'); });
  afterAll(async () => { await w.close(); });
  beforeEach(async () => {
    n += 1; desk = path.join(w.base, `desk${n}`); fs.mkdirSync(desk, { recursive: true });
    app = w.make({ omniKey: '', boxFor: () => null, knownFolders: { get: async () => ({ desktop: desk, documents: desk, downloads: desk }) }, drives: () => [] }); await w.serious();
  });
  const say = (...list) => { for (const c of list) w.stub.state.agentScript.push({ tool_calls: [c] }); };
  const ask = (question) => toolCall('ask_him', { question });
  const write = toolCall('write_file', { path: 'qr.py', content: 'print(1)' });
  const done = (more = {}) => toolCall('finish', { ...FINISH, summary: 'It is ready.', ...more });
  const textOf = (r) => { let t = ''; for (const e of r.events) { if (e.event === 'token') t += e.data.t; if (e.event === 'replace') t = e.data.t ?? e.data.text ?? t; } return t; };
  const card = async (not = []) => { for (let k = 0; k < 200; k += 1) { const c = app.locals.runs.pendingApprovals?.() ?? (await w.get('/api/approvals/pending')).body.pending ?? (await w.get('/api/approvals/pending')).body.approvals ?? []; const hit = c.find((x) => !not.includes(x.approvalId)); if (hit) return hit; await new Promise((r) => { setTimeout(r, 20); }); } throw new Error('no card'); };
  const tap = (c, decision) => w.post(`/api/runs/${c.runId}/approve`, { approvalId: c.approvalId, decision });
  const WISH = 'Make a QR code maker in Python and put it on my Desktop';
  const steps = () => app.locals.runs.get(app.locals.runs.list({ limit: 1 })[0].id).steps;

  it('Yes: one card with exactly that question; it is no permission', async () => {
    say(ask('Save it as qr.py?'), write, done()); const job = w.chat(await w.newChat(), WISH);
    const c = await card(); expect(c).toMatchObject({ question: 'Save it as qr.py?', yesNo: true }); expect(c.card.details).toMatch(/allows nothing else/); await tap(c, 'allow');
    expect(textOf(await job)).toMatch(/qr\.py/); expect(fs.readdirSync(desk)).toEqual(['qr.py']); expect(JSON.stringify(w.stub.requests)).toContain('he_said');
  });
  it('two Noes: "Tell me how you want it.", and no third card', async () => {
    say(ask('In blue?'), ask('In red?'), ask('In green?'), done({ status: 'blocked', summary: 'You said no.' })); const job = w.chat(await w.newChat(), WISH);
    const a = await card(); await tap(a, 'deny'); await tap(await card([a.approvalId]), 'deny');
    expect(textOf(await job)).toBe('Tell me how you want it.'); expect(steps().filter((s) => s.kind === 'approval').length).toBe(4); // two cards, asked and answered
  });
  it('he types how he wants it: that is the answer, in the same job', async () => {
    say(ask('Save it as qr.py?'), write, done()); const chat = await w.newChat(); const job = w.chat(chat, WISH);
    await card(); expect(textOf(await w.chat(chat, 'no, call it codes.py'))).toBe('Okay.'); await job;
    expect(JSON.stringify(w.stub.requests)).toContain('no, call it codes.py'); expect(app.locals.runs.list({ limit: 9 })).toHaveLength(1);
  });
  it('a bad question reaches the model, not him', async () => {
    say(ask('What colour do you want?'), write, done()); await w.chat(await w.newChat(), WISH);
    expect(steps().filter((s) => s.kind === 'approval')).toHaveLength(0); expect(fs.readdirSync(desk)).toEqual(['qr.py']);
  });
});
