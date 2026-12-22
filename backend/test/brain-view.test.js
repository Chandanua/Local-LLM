// MASTER I 1B.9, 1B.11: what the page says about who thinks and what it cost (frontend/src/lib/brainView.js).
import { describe, expect, it } from 'vitest';
import { answeredBy, firstLayer, rupees } from '../../frontend/src/lib/brainView.js';
import { rupeeText } from '../src/brain/money.js';

describe('money on the page', () => {
  it('is written the same way as in the backend', () => { for (const n of [0, 0.004, 0.01, 0.42, 1, 9.99, 10, 12.4, 250, 1999.6]) expect(rupees(n)).toBe(rupeeText(n)); });
  it('every paid answer shows its price', () => {
    expect(answeredBy({ id: 'svc-1', name: 'Claude Opus 5.6', layer: 3, cost: 0.42 })).toBe('Answered by Claude Opus 5.6, ₹0.42');
    expect(answeredBy({ id: 'groq-120b', name: 'GPT-OSS 120B', layer: 2 })).toBe('Answered by GPT-OSS 120B');
    expect(answeredBy({ id: 'local', name: 'qwen', layer: 1 })).toBe('Answered at home');
    expect(answeredBy({ id: 'local', name: 'qwen', layer: 1, cost: 1.5 })).toBe('Answered at home, after ₹1.50 for a try that broke off');
    expect([answeredBy(undefined), answeredBy({})]).toEqual(['', '']);
  });
});

describe('the colour of the dot: who would be asked first, as things are now', () => {
  const claude = { on: true, here: false, problem: '' };
  const data = (over = {}) => ({ mode: 'online', cloud: true, ready: true, layer3: { services: [claude] }, ...over });
  it.each([
    [{}, 3], [{ mode: 'smart' }, 1], [{ mode: 'offline' }, 1], [{ mode: 'free' }, 2], [{ mode: 'free', ready: false }, 1],
    [{ cloud: null }, 1], [{ cloud: false }, 1], // without his yes nothing leaves, whatever the mode is called
    [{ layer3: { services: [] } }, 2], [{ layer3: { services: [{ ...claude, on: false }] } }, 2], [{ layer3: { services: [{ ...claude, problem: 'limit' }] }, ready: false }, 1], [{ layer3: { services: [{ ...claude, here: true }] } }, 2],
  ])('%j: layer %i', (over, layer) => expect(firstLayer(data(over))).toBe(layer));
});
