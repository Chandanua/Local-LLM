import { describe, expect, it } from 'vitest';
import { createTwice, meansBy, meant } from '../src/teach/twice.js';
const make = () => { let kept = null; return { ...createTwice({ get: () => kept, set: (v) => { kept = v; } }), kept: () => kept }; };
describe('FINISH 2b: the same "no, I meant ..." twice', () => {
  it('hears what he meant, in his own words', () => {
    for (const [said, is] of [['No, I meant Chennai', 'Chennai'], ['no i meant in kannada!', 'in kannada'], ['No, sorry, I meant a one-page letter, please.', 'a one-page letter'], ['I meant the planet.', 'the planet'], ['Nope. I wanted it in rupees', 'in rupees'], ['No, I mean that you should write it short with a table', 'write it short with a table']]) expect([said, meant(said)]).toEqual([said, is]);
  });
  it('what only points at something, asks or quotes is none', () => {
    for (const t of ['No, I meant the other one', 'no, i meant that', 'No, I meant the second file', 'No, I meant what you said before', 'No, I meant how old is he?', 'No.', 'I mean it', 'He said: no, I meant Chennai', 'no, I meant "Chennai"', 'No, I meant the one above', 'No, I meant tomorrow', 'What does mean mean', `No, I meant ${'very '.repeat(50)}long`]) expect([t, meant(t)]).toEqual([t, null]);
  });
  it('twice for two wishes is a rule for that kind of wish, once or twice for the same wish is none', () => {
    const t = make(); expect(t.heard('No, I meant Chennai', { wish: 'weather today', id: 'a' })).toBeNull(); expect(t.heard('NO! I meant Chennai', { wish: 'weather today', id: 'a' })).toBeNull();
    expect(t.heard('no, i meant the weather in Chennai', { wish: 'How is the weather tomorrow?', id: 'b' })).toMatchObject({ what: 'Chennai', text: 'When I ask for weather, I mean: Chennai.', scope: { for: 'wish', only: ['weather'] } });
    expect(t.kept()).toEqual([]); // it starts again: after an undo the same words must come twice again
  });
  it('two different ones are no pair; without a word in common it holds for everything', () => {
    const t = make(); t.heard('No, I meant Chennai', { wish: 'weather today', id: 'a' }); expect(t.heard('No, I meant Mysuru', { wish: 'weather tomorrow', id: 'b' })).toBeNull();
    t.heard('No, I meant in Kannada', { wish: 'Explain recursion', id: 'c' }); expect(t.heard('No, I meant in Kannada.', { wish: 'What is a pointer?', id: 'd' })).toMatchObject({ text: 'Unless I say something else, I mean: in Kannada.', scope: { for: 'all', only: [] } });
  });
  it('two words that stand together stay together; the list stays small', () => {
    const t = make(); t.heard('No, I meant with the output table', { wish: 'Write my lab record for stacks', id: 'a' }); expect(t.heard('No, I meant with the output table', { wish: 'Lab records for queues please', id: 'b' }).scope).toEqual({ for: 'wish', only: ['lab record'] });
    for (let i = 0; i < 60; i += 1) t.heard(`No, I meant thing${i}x`, { wish: 'weather', id: `w${i}` }); expect(t.kept()).toHaveLength(30);
  });
  it('gives back what he means by such a rule', () => { expect(meansBy({ from: 'twice', text: 'When I ask for weather, I mean: Chennai.' })).toBe('Chennai'); expect(meansBy({ from: 'told', text: 'When I ask for weather, I mean: Chennai.' })).toBeNull(); });
});
