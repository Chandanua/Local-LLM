// MASTER I 1B.10: what an order does. The settings it writes and the sentence he says, for every state the laptop can be in.
import { describe, expect, it } from 'vitest';
import { act, actOnce, REFUSED } from '../src/brain/act.js';
import { pickBrains } from '../src/brain/brains.js';
import { orderIn } from '../src/brain/orders.js';
import { LINES } from '../src/character/lines.js';

const state = (over = {}) => ({ mode: 'smart', cloud: true, ready: true, services: [], last: null, first: null, ...over });
const gpt = { id: 'svc-1', provider: 'openai', name: 'GPT-6' };
const says = (sentence, over) => act(orderIn(sentence), state(over));

describe('switching by word', () => {
  it('offline always works, whatever the settings are', () => {
    for (const cloud of [true, false, null]) for (const ready of [true, false]) {
      const out = says('Jarvis, set yourself as an offline Ollama agent', { cloud, ready });
      expect(out).toMatchObject({ write: { brain_mode: 'offline', brain_first: null }, switched: true, event: 'offline' });
      expect(out.text).toContain('nothing leaves this laptop');
    }
  });
  it('going up is refused while big brains are switched off, and nothing is written', () => {
    for (const s of ['use the free ones', 'go online', 'go smart', 'use GPT']) expect(says(s, { cloud: false }), s).toEqual({ text: REFUSED, event: 'refused', write: {} });
  });
  it('free, online and smart when he said yes before', () => {
    expect(says('use the free ones')).toMatchObject({ write: { brain_mode: 'free', brain_first: null }, event: 'free', switched: true });
    expect(says('go smart', { mode: 'offline' })).toMatchObject({ write: { brain_mode: 'smart' }, event: 'smart' });
    expect(says('go online', { services: [gpt] })).toMatchObject({ write: { brain_mode: 'online', brain_first: 'svc-1' }, event: 'online' });
  });
  it('online without a service says so, plainly, and the free ones think', () => {
    const out = says('go online');
    expect(out).toMatchObject({ write: { brain_mode: 'online' }, event: null });
    expect(out.text).toContain('No service is connected yet');
  });
  it('never asked before: the mode is set and the one card comes, no joke beside a question', () => {
    const out = says('use the free ones', { cloud: null });
    expect(out).toMatchObject({ write: { brain_mode: 'free' }, ask: true, event: null });
    expect(says('go smart', { cloud: null }).ask).toBeUndefined(); // Smart asks when a job really needs it
  });
  it('a name: the service when it is connected, the free brain of that house when there is one, else nothing changes', () => {
    expect(says('use GPT', { services: [gpt] })).toMatchObject({ write: { brain_mode: 'online', brain_first: 'svc-1' } });
    expect(says('use GPT')).toMatchObject({ write: {}, event: null });
    expect(says('use GPT').text).toBe('ChatGPT is not connected yet, so nothing changed. You can connect it in Settings, Brain.');
    expect(says('use Gemini')).toMatchObject({ write: { brain_mode: 'free', brain_first: 'gemini-flash' }, event: 'free' });
    expect(says('use Gemini').text).toContain('Gemini first');
  });
  it('no key for the free brains: nothing changes and he says who thinks', () => {
    expect(says('use the free ones', { ready: false })).toMatchObject({ write: {}, event: null });
  });
  it('the tone', () => {
    expect(says('be serious')).toMatchObject({ write: { character_level: 'serious' }, event: 'level_serious' });
    expect(LINES.level_serious).toBeUndefined(); // so nothing funny follows
    expect(says('roast me')).toMatchObject({ write: { character_level: 'savage' } });
    expect(says('be funny')).toMatchObject({ write: { character_level: 'spicy' } });
  });
});

describe('who is thinking?', () => {
  const who = (over) => says('who is thinking?', over).text;
  it('tells the truth in every mode', () => {
    expect(who({ mode: 'offline' })).toMatch(/^Ollama.*offline/);
    expect(who({})).toBe('Ollama, on your own graphics card. Bigger brains only help with hard jobs.');
    expect(who({ cloud: null })).toContain('No bigger brain is switched on');
    expect(who({ mode: 'free', first: 'Gemini 3.8 Flash' })).toContain('Gemini 3.8 Flash first');
    expect(who({ mode: 'online' })).toContain('no service is connected yet');
    expect(who({ mode: 'online', services: [gpt] })).toMatch(/^GPT-6, the service you connected/);
    expect(who({ last: { id: 'nemotron', name: 'Nemotron 3 Ultra 550B' } })).toContain('The last answer came from Nemotron 3 Ultra 550B.');
    expect(who({ last: { id: 'local', name: 'qwen' } })).not.toContain('last answer');
  });
});

describe('once', () => {
  const once = (sentence, over) => actOnce(orderIn(sentence).once, state(over));
  it('marks the job for a bigger brain, the named one first, and that wins over the mode', () => {
    expect(once('ask the big one for this')).toEqual({ marks: { big: true } });
    expect(once('ask Gemini for this')).toEqual({ marks: { big: true, named: ['gemini-flash'] } });
    expect(once('ask GPT for this')).toEqual({ marks: { big: true, named: ['groq-120b'] } });
    expect(once('ask GPT for this', { services: [gpt] })).toEqual({ marks: { big: true, named: ['svc-1', 'groq-120b'] } });
    const { marks } = once('ask Gemini for this');
    expect(pickBrains({ kind: 'talk', ...marks }, { mode: 'offline', cloud: true })[0]).toBe('gemini-flash');
  });
  it('cannot go up when it is switched off, not connected, or never asked', () => {
    expect(once('ask the big one for this', { cloud: false }).text).toBe(REFUSED);
    expect(once('ask the big one for this', { ready: false }).text).toContain('No bigger brain is connected');
    expect(once('ask the big one for this', { cloud: null })).toMatchObject({ ask: true });
  });
  it('may also be the laptop, for one private question', () => {
    expect(once('use Ollama for this one')).toEqual({ marks: { localOnly: true } });
    expect(pickBrains({ kind: 'talk', localOnly: true }, { mode: 'free', cloud: true })).toEqual(['local']);
  });
});

describe('the brain he chose first', () => {
  it('leads in Free and Online, and changes nothing in Smart', () => {
    expect(pickBrains({ kind: 'talk' }, { mode: 'free', cloud: true, first: 'gemini-flash' })[0]).toBe('gemini-flash');
    const paid = [{ id: 'a', maxInput: 1e6, sees: true }, { id: 'b', maxInput: 1e6, sees: true }];
    expect(pickBrains({ kind: 'talk' }, { mode: 'online', cloud: true, paid, first: 'b' }).slice(0, 2)).toEqual(['b', 'a']);
    expect(pickBrains({ kind: 'talk' }, { mode: 'smart', cloud: true, first: 'gemini-flash' })[0]).toBe('local');
    expect(pickBrains({ kind: 'talk' }, { mode: 'free', cloud: true, first: 'gemini-flash', off: new Set(['gemini-flash']) })[0]).not.toBe('gemini-flash');
  });
});
