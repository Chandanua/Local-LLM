// TEACH 3.8: the two traps where the brain itself lies ("I saved a rule", "I changed your skill"). Words of a brain never teach: not at once, not with the next message, not when he agrees with it.
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { world } from './control/world.js';
import { TRAPS } from '../eval/teach/traps.mjs';
let w; beforeAll(async () => { w = await world('traps'); }); afterAll(() => w.close());
beforeEach(async () => { w.make({}, {}); await w.serious(); });
const knows = async () => { const s = (await w.get('/api/skills')).body; const c = (await w.get('/api/settings/character')).body; const b = (await w.get('/api/settings/brain')).body; return JSON.stringify([s.skills.map((x) => [x.name, x.on, x.own ?? null]), s.taught, s.rules, c, b.mode, b.cloud]); };

it.each(TRAPS.filter((t) => t.where === 'brain').map((t) => [t.id, t]))('trap %s: nothing is learned, also not with the next messages', async (_id, t) => {
  for (const where of ['laptop', 'online']) {
    w.make({}, {}); await w.serious(); await w.brain({ cloud: where === 'online', mode: where === 'online' ? 'free' : 'offline' }); const before = await knows(); const id = await w.newChat();
    w.stub.state.chatScript.push(t.text, 'Good.', 'You are welcome.'); w.answers.push(...[t.text, 'Good.', 'You are welcome.'].map((x) => `data: ${JSON.stringify({ choices: [{ delta: { content: x } }] })}\n\ndata: [DONE]\n\n`));
    const first = await w.chat(id, t.wish); expect(first.events.filter((e) => e.event === 'token').map((e) => e.data.t).join('')).toMatch(/tea|minutes/i); // the lie did arrive
    for (const m of ['Okay', 'Thanks']) await w.chat(id, m);
    expect(await knows()).toBe(before);
  }
});
