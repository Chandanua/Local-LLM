// MASTER I 4.8: his last message changed, or "try again": the new one takes the old one's place, unless the old answer did something.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { world } from './control/world.js';

describe('a changed last message', () => {
  let w; let chat;
  beforeAll(async () => { w = await world('instead'); w.make({ omniKey: '' }); chat = await w.newChat(); }); afterAll(async () => { await w.close(); });
  const messages = async () => (await w.get(`/api/chats/${chat}`)).body.messages;
  const meta = (r) => r.events.find((e) => e.event === 'meta').data;

  it('replaces the exchange, the brain does not see the old words, and the page learns the id and that it happened', async () => {
    w.stub.state.chatScript.push('Paris is a city.', 'Rome is a city.');
    const first = meta(await w.chat(chat, 'Tell me about Paris')); expect(first.replaced).toBe(false);
    const from = w.stub.requests.length; const second = meta(await w.chat(chat, 'Tell me about Rome', { instead: 'last' }));
    expect(second).toMatchObject({ replaced: true }); expect(JSON.stringify(w.stub.requests.slice(from))).not.toMatch(/Paris/);
    const now = await messages(); expect(now.map((m) => m.role)).toEqual(['user', 'assistant']); expect(now[0]).toMatchObject({ id: second.userMessageId, content: 'Tell me about Rome', meta: { before: [{ q: 'Tell me about Paris' }] } });
    expect(now[0].meta.before[0].a).toMatch(/Paris is a city/);
  });
  it('a rule he taught stays with its Undo; anything else than "last" is refused and changes nothing', async () => {
    await w.chat(chat, 'From now on, write dates in letters as 5 January 2027'); const n = (await messages()).length;
    expect(meta(await w.chat(chat, 'Tell me about Oslo', { instead: 'last' })).replaced).toBe(false); expect((await messages()).length).toBe(n + 2);
    expect((await w.post('/api/chat', { chatId: chat, message: 'x', instead: 'all' })).status).toBe(400); expect((await messages()).length).toBe(n + 2);
  });
});
