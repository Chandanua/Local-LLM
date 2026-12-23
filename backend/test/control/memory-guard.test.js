// MASTER I, I2 (2.3b): both ways into memory go past the guard, and "remember" only counts when he said it himself.
import { describe, expect, it, vi } from 'vitest';
import { candidatesFrom } from '../../src/memory/extract.js';
import { createMemoryTools } from '../../src/tools/memory.js';

const chat = (text) => [{ id: 'm1', role: 'user', content: text }];
const fact = (predicate, object, quote) => ({ facts: [{ subject: 'user', predicate, object, quote, kind: 'profile', confidence: 0.95 }] });

describe('facts found in a chat', () => {
  it('health and money: dropped, unless he said remember in that very message', () => {
    expect(candidatesFrom(fact('condition', 'has diabetes', 'I have diabetes'), chat('I have diabetes, what can I eat?'))).toMatchObject({ kept: [], dropped: [{ why: expect.stringMatching(/remember/) }] });
    expect(candidatesFrom(fact('condition', 'has diabetes', 'I have diabetes'), chat('Remember that I have diabetes')).kept).toHaveLength(1);
    expect(candidatesFrom(fact('condition', 'has diabetes', 'made up'), chat('Remember that I like tea')).kept).toHaveLength(0); // no such words of his
  });
  it('ID numbers: never', () => { expect(candidatesFrom(fact('aadhaar', '2345 6789 0123', 'my aadhaar is 2345 6789 0123'), chat('Remember my aadhaar is 2345 6789 0123')).kept).toEqual([]); });
  it('ordinary facts stay', () => { expect(candidatesFrom(fact('likes', 'filter coffee', 'I like filter coffee'), chat('I like filter coffee')).kept).toHaveLength(1); });
});

describe('the tool', () => {
  const remember = vi.fn(async () => ({ id: 'f1' })); const tool = createMemoryTools({ remember, search: async () => [] })[1];
  const run = (object, wish) => tool.execute({ subject: 'user', predicate: 'fact', object, kind: 'profile' }, { wish });
  it('asks the same guard with his own words', async () => {
    expect(await run('has diabetes', 'Plan my week')).toMatchObject({ saved: false }); expect(await run('has diabetes', undefined)).toMatchObject({ saved: false }); expect(remember).not.toHaveBeenCalled();
    expect(await run('has diabetes', 'Remember that I have diabetes')).toMatchObject({ saved: 'pending' }); expect(await run('card 4111 1111 1111 1111', 'Remember my card')).toMatchObject({ saved: false });
  });
});
