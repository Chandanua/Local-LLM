// P2.3 checks (real model): token budget with a running summary, length cut-off and Continue, stored usage.
// Starts its own test backends with a small context window. Usage: node backend/eval/p2-3-checks.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { call, check, done, startBackend } from './lib.mjs';

const dataDir = mkdtempSync(path.join(os.tmpdir(), 'llm-test-p23-'));
const env = { DATA_DIR: dataDir, NUM_CTX: '8192' };
// A large reply allowance leaves too little room for the whole history, so older turns have to be summarised.
let backend = await startBackend({ env: { ...env, NUM_PREDICT: '3072' } });
const api = (pathname, options = {}) => call(pathname, { ...options, base: backend.base, timeoutMs: 300000 });
const newChat = async () => (await api('/api/chats', { method: 'POST' })).json.id;
const send = async (chatId, message) => (await api('/api/chat', { method: 'POST', body: { chatId, message } })).json;
const read = (id) => JSON.parse(readFileSync(path.join(dataDir, 'chats', `${id}.json`), 'utf8'));
const replies = (id) => read(id).messages.filter((m) => m.role === 'assistant');

const FACT = 'Please remember this for later: the project codename is BLUEHERON and the launch city is Tromso.';
const FILLER = [
  'The harbour office keeps a ledger of every boat that arrives during the week.',
  'Each entry records the length of the vessel, the berth it was given and the hour it tied up.',
  'In summer the eastern pier fills first because it is closest to the fuel station and the shop.',
  'Volunteers repaint the bollards every spring and check the ropes on the floating walkway.',
  'When the wind turns north the smaller boats are moved behind the breakwater for the night.',
];
const longText = [FACT];
for (let i = 0; longText.join(' ').split(/\s+/).length < 3000; i += 1) longText.push(`Note ${i + 1}: ${FILLER[i % FILLER.length]}`);
const questions = ['What is 3 plus 4?', 'Name one colour.', 'What is the capital of Japan?', 'Spell the word boat.', 'What comes after Monday?',
  'Is 17 a prime number?', 'Name a fruit.', 'What is half of 50?', 'Which planet is red?', 'Say good night.'];

try {
  const chat = await newChat();
  const first = await send(chat, `${longText.join('\n')}\n\nReply with the single word: noted.`);
  let truncated = 0;
  let failed = first.error ? 1 : 0;
  for (const q of questions) {
    const answer = await send(chat, `${q} Answer in a few words.`);
    if (answer.error) failed += 1;
  }
  const asked = await send(chat, 'What was the project codename I mentioned at the very beginning?');
  truncated = replies(chat).filter((m) => m.meta?.flags?.truncated).length;
  const saved = read(chat);
  check('3,000-word text + 10 turns: every message answered', failed === 0 && !asked.error, `failed=${failed}`);
  const covered = saved.messages.findIndex((m) => m.id === saved.summary?.uptoMessageId);
  check('the long first turn no longer fits and is covered by a summary', covered >= 1, `summary=${JSON.stringify(saved.summary)?.slice(0, 160)}`);
  console.log(`      summary (covers messages 1-${covered + 1}): ${saved.summary?.summary}`);
  check('the fact from the first turn is still answered', /blue\s?heron/i.test(asked.reply ?? ''), (asked.reply ?? '').slice(0, 200));
  check('no answer carries the truncation warning', truncated === 0, `${truncated} flagged`);
  check('every stored answer has usage and a seed',
    replies(chat).every((m) => m.meta?.usage?.in > 0 && m.meta.usage.out > 0 && m.meta.usage.tokPerSec > 0 && Number.isInteger(m.meta.seed)),
    JSON.stringify(replies(chat)[0]?.meta));
  console.log(`      prompt tokens: first answer ${replies(chat)[0].meta.usage.in}, last answer ${replies(chat).at(-1).meta.usage.in}, num_ctx 8192`);

  const timings = [];
  const other = await newChat();
  for (const message of ['Say hello', 'Give me one tip for better sleep.', 'What is a variable in programming? One sentence.']) {
    const answer = await send(other, message);
    timings.push(`${answer.usage?.ttftMs} ms / ${answer.usage?.tokPerSec} tok/s`);
  }
  console.log(`      3 messages, first token / speed: ${timings.join(' | ')}`);

  await backend.stop();
  backend = await startBackend({ env: { ...env, NUM_PREDICT: '256' } });
  const numbers = await newChat();
  const cut = await send(numbers, 'Print the integers 1 to 5000, one per line, as raw output for a test file. No greeting, no words, no code, no shortening: start with 1 and keep going.');
  check('a reply at the length limit is flagged cut off', cut.flags?.cutOff === true && cut.usage?.finishReason === 'length' && replies(numbers)[0].meta.flags.cutOff === true, JSON.stringify(cut.flags));
  const more = await send(numbers, 'Continue exactly where you stopped.');
  // The last line may be half a number (the limit falls inside it), so compare with the last complete one.
  const last = Number(cut.reply.split('\n').at(-2)?.match(/\d+/)?.[0]);
  const resumed = Number(more.reply?.match(/\d+/)?.[0]);
  console.log(`      cut off after ${last}, Continue starts at ${resumed}`);
  check('Continue carries on from where it stopped', resumed >= last - 1 && resumed <= last + 3, `last whole number ${last}, continued at ${resumed}`);
} finally {
  await backend.stop();
}
done();
