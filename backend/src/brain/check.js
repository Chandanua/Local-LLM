// MASTER I 1B.2: at night, which free brains are alive and any good? One tool call, one riddle, and a picture for those that see. Made-up questions,
// nothing of his. A brain on trial is used only after it passed.
import zlib from 'node:zlib';

const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
// a plain green 64x64 PNG, made here so no picture file is needed
export function greenPng(size = 64) {
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(size).fill(Buffer.from([0, 170, 60])))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(size).fill(row)))), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
const TOOL = [{ type: 'function', function: { name: 'set_reminder', description: 'Set a reminder', parameters: { type: 'object', properties: { minutes: { type: 'integer' }, text: { type: 'string' } }, required: ['minutes', 'text'] } } }];

export function createBrainCheck({ client, brains, used = () => {} }) {
  const ask = async (brain, body, signal) => {
    const started = Date.now();
    try {
      const r = await client.chat({ model: brain.model, temperature: 0, maxTokens: 1500, firstMs: 30000, stallMs: 20000, signal, ...body });
      used(brain.id, (r.usage?.prompt_tokens ?? 0) + (r.usage?.completion_tokens ?? 0));
      return { r, ms: Date.now() - started };
    } catch (err) { if (signal?.aborted) throw err; used(brain.id); return { error: err.code ?? 'ERROR' }; }
  };
  // -> { [id]: { at, alive, tool, riddle, picture (null when it cannot see), ms, error? } }
  return async function check({ off = [], signal } = {}) {
    const out = {};
    for (const brain of brains.filter((b) => !off.includes(b.id))) {
      const a = await ask(brain, { messages: [{ role: 'user', content: 'Remind me in 7 minutes to water the plants. Use the tool.' }], tools: TOOL }, signal);
      const b = await ask(brain, { messages: [{ role: 'user', content: 'A bat and a ball cost 110 rupees together. The bat costs 100 rupees more than the ball. How many rupees is the ball? Answer with the number only.' }] }, signal);
      const c = brain.sees ? await ask(brain, { messages: [{ role: 'user', content: 'Which colour fills this picture? One word.', images: [greenPng()] }] }, signal) : null;
      const call = a.r?.toolCalls[0]?.function;
      const ms = [a.ms, b.ms].filter(Number.isFinite);
      out[brain.id] = {
        at: new Date().toISOString(), alive: !a.error || !b.error,
        tool: call?.name === 'set_reminder' && Number(call.arguments.minutes) === 7,
        riddle: /(?:^|\D)5(?:\.0+)?(?:\D|$)/.test(b.r?.content ?? '') && !/\b(?:10|55)\b/.test(b.r?.content ?? ''),
        picture: c ? /\bgreen\b/i.test(c.r?.content ?? '') : null,
        ms: ms.length ? Math.round(ms.reduce((x, y) => x + y, 0) / ms.length) : null,
        ...(a.error || b.error ? { error: a.error ?? b.error } : {}),
      };
    }
    return out;
  };
}
