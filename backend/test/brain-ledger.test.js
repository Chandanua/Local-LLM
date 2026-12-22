// MASTER I 1B.2, 1B.5, 1B.7: the nightly test, "what was sent", "free thinking left today".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BRAINS, pickBrains } from '../src/brain/brains.js';
import { createBrainCheck, greenPng } from '../src/brain/check.js';
import { createLedger } from '../src/brain/ledger.js';
import { openDb } from '../src/db/index.js';

let base; let store;
beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-ledger-')); store = openDb(base); });
afterAll(() => { store.close(); fs.rmSync(base, { recursive: true, force: true }); });

describe('what was sent', () => {
  const totals = { hidden: 1, replaced: 2 };
  it('a growing job is one row with the whole text; a shortened one starts a new row; pictures are only counted', () => {
    const l = createLedger({ store, brains: BRAINS });
    const m = [{ role: 'user', content: 'one', images: ['AAAA'] }];
    l.sent({ ref: 'r1', brain: 'nemotron', name: 'N', messages: m, totals });
    l.sent({ ref: 'r1', brain: 'nemotron', name: 'N', messages: [...m, { role: 'assistant', content: 'two' }], totals });
    l.sent({ ref: 'r1', brain: 'nemotron', name: 'N', messages: [{ role: 'user', content: 's' }], totals });
    const shown = l.show('r1');
    expect(shown).toHaveLength(2);
    expect(shown[0]).toMatchObject({ calls: 2, hidden: 1, replaced: 2, messages: [{ content: 'one', pictures: 1 }, { content: 'two' }] });
    expect(JSON.stringify(shown)).not.toContain('AAAA');
    expect(l.show('nobody')).toEqual([]);
  });
  it('is thrown away after 30 days', () => {
    createLedger({ store, brains: BRAINS, now: () => new Date(Date.now() + 31 * 86400000) }).tidy();
    expect(createLedger({ store, brains: BRAINS }).show('r1')).toEqual([]);
  });
});

it('free thinking left today: per provider, never below zero, null where the limit is not known', () => {
  const l = createLedger({ store, brains: BRAINS });
  l.used('nemotron', 500); for (let i = 0; i < 4; i += 1) l.used('nemotron-vl', 1);
  l.used('groq-120b', 50000); l.used('gemini-flash', 9);
  const t = Object.fromEntries(l.today().map((x) => [x.provider, x]));
  expect(t.OpenRouter).toMatchObject({ requests: 5, left: 0.9 });
  expect(t.Groq.left).toBe(0.75);
  expect(t.Google.left).toBeNull();
  l.used('groq-qwen', 900000);
  expect(l.today().find((x) => x.provider === 'Groq').left).toBe(0);
});

describe('the nightly test', () => {
  const good = { content: '5', toolCalls: [] };
  const play = (answers) => createBrainCheck({ brains: BRAINS, client: { async chat({ model, tools, messages }) {
    const a = answers[BRAINS.find((b) => b.model === model).id] ?? {};
    if (a.dead) throw Object.assign(new Error('x'), { code: 'BUSY' });
    if (tools) return { content: '', toolCalls: a.noTool ? [] : [{ function: { name: 'set_reminder', arguments: { minutes: 7, text: 'plants' } } }] };
    if (messages[0].images) return { content: a.blind ? 'Blue' : 'Green.', toolCalls: [] };
    return a.riddle ? { content: a.riddle, toolCalls: [] } : good;
  } } });
  it('grades each brain; a dead one goes last, one on trial joins only after it passed', async () => {
    const health = await play({ nemotron: { dead: true }, 'groq-120b': { riddle: '10' }, 'nemotron-vl': { blind: true }, glm: { noTool: true } })();
    expect(health.nemotron).toMatchObject({ alive: false, error: 'BUSY' });
    expect(health['groq-120b']).toMatchObject({ alive: true, tool: true, riddle: false, picture: null });
    const on = { mode: 'free', cloud: true, health };
    expect(pickBrains({ kind: 'code', doing: true }, on)).toEqual(['gemini-flash', 'gemini-hydrogen', 'groq-120b', 'nemotron', 'local']);
    expect(pickBrains({ kind: 'talk' }, on)).toEqual(['groq-qwen', 'gemini-flash', 'groq-120b', 'nemotron', 'local']);
    expect(pickBrains({ kind: 'code', doing: true }, { ...on, images: true })).toEqual(['gemini-flash', 'nemotron-vl', 'local']);
  });
  it('switched-off brains are not asked', async () => { expect(Object.keys(await play({})({ off: ['nemotron', 'glm'] }))).not.toContain('nemotron'); });
  it.each([['5', true], ['The ball is 5 rupees.', true], ['5.00', true], ['10', false], ['It is 10, not 5', false], ['55', false]])('riddle answer %j -> %s', async (riddle, right) => {
    expect((await play({ nemotron: { riddle } })({ off: BRAINS.map((b) => b.id).filter((id) => id !== 'nemotron') })).nemotron.riddle).toBe(right);
  });
  it('the picture is a real PNG', () => { expect(Buffer.from(greenPng(), 'base64').subarray(1, 4).toString()).toBe('PNG'); });
});
