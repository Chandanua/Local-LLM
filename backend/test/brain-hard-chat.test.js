import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { text as big, world } from './control/world.js';
// I7 in the real chat: off without the switch; with it two brains are asked and a third one only when they differ. He sees one answer.
let w; beforeAll(async () => { w = await world('hard'); }); afterAll(async () => { await w.close(); });
const said = (r) => r.events.filter((e) => e.event === 'token').map((e) => e.data.t).join('');
const ask = async (answers, wish = 'Think hard: what is 17 times 23, minus 5?') => { w.sent.length = 0; w.answers.length = 0; w.answers.push(...answers.map(big)); return w.chat(await w.newChat(), wish); };
describe('think hard in the chat', () => {
  it('without the switch it is one brain, as today', async () => { w.make({ omniKey: 'key' }, {}); await w.brain({ cloud: true, mode: 'free' }); const r = await ask(['It is 386.', 'It is 387.']); expect(said(r)).toContain('386'); expect(w.sent.length).toBe(1); });
  it('two differ: the third one decides, and only that answer is shown', async () => { w.make({ omniKey: 'key' }, { THINK_HARD: '1' }); await w.brain({ cloud: true, mode: 'free' }); const r = await ask(['17*23\nAnswer: 385', '391-5\nAnswer: 386', '17*23 = 391, minus 5.\nAnswer: 386']); expect(w.sent.length).toBe(3); const models = w.sent.map((b) => JSON.parse(b).model); expect(new Set(models).size).toBe(3); expect(said(r)).toContain('17*23 = 391'); expect(said(r)).not.toContain('385'); expect(r.events.filter((e) => e.event === 'phase').map((e) => e.data.text).join()).toContain('A third one compares them'); });
  it('other questions are not touched by it', async () => { await ask(['It is 386.', 'no', 'no'], 'What is 17 times 23, minus 5?'); expect(w.sent.length).toBeLessThan(2); });
});
