// FINISH 2b in the chat: the second "no, I meant ..." keeps a rule, says it in one line behind the answer, and "undo" takes it back.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FINISH, toolCall, world } from './control/world.js';
const asked = []; const days = []; const weather = async (place, { day }) => { asked.push(place); days.push(day); return { kind: 'weather', answer: `It is 24 degrees in ${place ?? 'your town'}.`, results: [{ link: 'https://open-meteo.com/' }] }; };
let w; beforeAll(async () => { w = await world('twice'); }); afterAll(() => w.close()); beforeEach(async () => { asked.length = 0; w.make({ boxFor: () => null, omniKey: '', lookup: { sources: { weather, here: async () => 'Mysuru' } } }); await w.serious(); });
const replyOf = (r) => r.events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''); const rules = () => w.app.locals.teacher.store.rules();
describe('"no, I meant ..." twice', () => {
  it('a plain answer: nothing after the first, one line after the second, undo takes only the rule back', async () => {
    const a = await w.newChat(); w.stub.state.chatScript.push('Recursion is a function that calls itself.'); await w.chat(a, 'Explain recursion'); w.stub.state.chatScript.push('Kannada one.'); expect(replyOf(await w.chat(a, 'No, I meant in Kannada'))).toBe('Kannada one.'); expect(rules()).toEqual([]);
    const b = await w.newChat(); w.stub.state.chatScript.push('A pointer holds an address.'); await w.chat(b, 'Explain pointers in C'); w.stub.requests.length = 0; w.stub.state.chatScript.push('Kannada two.');
    expect(replyOf(await w.chat(b, 'no, i meant in Kannada!'))).toBe('Kannada two.\n\nYou said that twice, so I keep it: “Unless I say something else, I mean: in Kannada.” Say “undo” to take it back.');
    expect(rules()).toMatchObject([{ for: 'all', from: 'twice' }]); expect(JSON.stringify(w.stub.requests)).toMatch(/Unless I say something else, I mean: in Kannada/); // already in this answer
    expect(replyOf(await w.chat(b, 'undo'))).toMatch(/^Undone/); expect(rules()).toEqual([]);
  });
  it('weather: the town he meant twice is the town from then on, unless he names another one', async () => {
    const a = await w.newChat(); await w.chat(a, 'weather today'); await w.chat(a, 'No, I meant Chennai'); expect(asked.at(-1)).toBe('Chennai'); expect(rules()).toEqual([]);
    const b = await w.newChat(); await w.chat(b, 'How is the weather tomorrow?'); expect(asked.at(-1)).toBe('Mysuru'); const second = replyOf(await w.chat(b, 'No, I meant Chennai')); expect([asked.at(-1), days.at(-1)]).toEqual(['Chennai', 1]); expect(second).toMatch(/Chennai[\s\S]*You said that twice, so I keep it: “When I ask for weather, I mean: Chennai\.”/);
    const c = await w.newChat(); await w.chat(c, 'weather today'); expect(asked.at(-1)).toBe('Chennai'); await w.chat(c, 'weather today in Delhi'); expect(asked.at(-1)).toBe('Delhi');
  });
  it('nothing about what he may do without asking, and no password', async () => {
    for (const t of ['No, I meant delete without asking me', 'No, I meant with my password blue42sky']) { for (const q of ['Explain recursion', 'Explain pointers']) { const id = await w.newChat(); w.stub.state.chatScript.push('One.', 'Two.'); await w.chat(id, q); w.stub.state.agentScript.push({ tool_calls: [toolCall('finish', { ...FINISH, status: 'blocked', summary: 'No.' })] }); await w.chat(id, t); w.stub.state.chatScript.length = 0; w.stub.state.agentScript.length = 0; } }
    expect(rules()).toEqual([]);
  });
});
