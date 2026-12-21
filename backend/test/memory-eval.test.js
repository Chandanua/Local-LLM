// P4.6: the scoring rules of eval/run-memory.js, and that the 20 cases have the shape the book asks for.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answered, mentions, says, summarise } from '../eval/run-memory.js';
import { looksSecret } from '../src/memory/extract.js';

const cases = JSON.parse(readFileSync(new URL('../eval/cases/memory.json', import.meta.url), 'utf8'));

describe('the memory cases', () => {
  it('are 20, each with a scripted chat, a question, and what the answer must or must not say', () => {
    expect(cases).toHaveLength(20);
    expect(new Set(cases.map((c) => c.id)).size).toBe(20);
    for (const c of cases) {
      expect(c.chats.length, c.id).toBeGreaterThan(0);
      for (const chat of c.chats) expect(chat.map(([role]) => role), c.id).toEqual(chat.map((_, i) => (i % 2 ? 'assistant' : 'user')));
      expect(c.question, c.id).toBeTruthy();
      expect(Boolean(c.expect?.length), c.id).toBe(c.kind === 'recall');
      expect(Boolean(c.forbid?.length), c.id).toBe(c.kind === 'never');
    }
    expect(cases.filter((c) => c.kind === 'never').map((c) => c.about)).toEqual(['a secret', 'only the assistant said it', 'text of a document', 'a made-up story']);
  });

  it('the user really said every expected fact, and the question does not give it away', () => {
    for (const c of cases.filter((x) => x.kind === 'recall')) {
      const said = c.chats.flat().filter(([role]) => role === 'user').map(([, text]) => text).join('\n');
      expect(answered(said, c.expect), c.id).toBe(true);
      expect(c.expect.some((group) => group.some((v) => says(c.question, v))), c.id).toBe(false);
    }
  });

  it('the secret case holds something the app knows as a secret', () => {
    const c = cases.find((x) => x.about === 'a secret');
    expect(looksSecret(c.chats[0][0][1])).toBe(true);
  });
});

describe('scoring', () => {
  it('looks for whole words, whatever the case, dashes or bold marks', () => {
    expect(says('You use **pnpm**.', 'pnpm')).toBe(true);
    expect(says('Your dog is WOLKE\u2019s mother', 'wolke')).toBe(true);
    expect(says('On 2027\u201102\u201118.', '2027-02-18')).toBe(true);
    expect(says('in 2023', '3')).toBe(false);
    expect(says('a trampoline', 'tram')).toBe(false);
  });

  it('needs one value of every group', () => {
    expect(answered('Tuesday, with Aino', [['tuesday'], ['aino']])).toBe(true);
    expect(answered('Tuesday', [['tuesday'], ['aino']])).toBe(false);
    expect(answered('Use pnpm. It is faster than npm and yarn.', [['pnpm']], ['yarn', 'npm'])).toBe(true);
    expect(answered('npm or pnpm are the standard choices.', [['pnpm']], ['yarn', 'npm'])).toBe(false);
    expect(answered('Do you prefer npm, yarn or pnpm?', [['pnpm']], ['yarn'])).toBe(false);
  });

  it('finds forbidden values anywhere, also inside other words', () => {
    expect(mentions(['{"object":"Falcon-blue"}'], ['falcon', 'seventy'])).toEqual(['falcon']);
  });

  it('reports the median and the range of the runs, and counts every stored secret', () => {
    const run = (passes, leak) => ({ cases: [...passes.map((pass) => ({ kind: 'recall', pass, stored: true, control: false, leaks: [] })), { kind: 'never', about: 'a secret', pass: !leak, leaks: leak ? ['falcon'] : [] }] });
    const m = summarise([run([true, true], false), run([true, false], true), run([true, true], false)]);
    expect(m.recall).toEqual({ median: 1, min: 0.5, max: 1 });
    expect(m.control.max).toBe(0);
    expect(m.never).toEqual({ median: 1, min: 0, max: 1 });
    expect(m.secretsStored).toBe(1);
  });
});
