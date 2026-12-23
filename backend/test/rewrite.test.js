// MASTER I 3.2: a claim without proof is rewritten once, then replaced by an honest sentence.
import { describe, expect, it } from 'vitest';
import { honestReply } from '../src/honesty/reply.js';
import { rewriteOnce } from '../src/honesty/rewrite.js';

const reply = 'I have saved the file to your Desktop. Tell me if you want more.';
const run = async (answer) => { const asked = []; const text = await rewriteOnce({ reply, checked: honestReply(reply), ask: async (r) => { asked.push(r); if (answer instanceof Error) throw answer; return answer; } }); return { text, asked }; };
describe('rewriteOnce', () => {
  const plain = honestReply(reply).text;
  it('takes a new version that says it was not done', async () => {
    const r = await run('I have not saved a file yet. Say "make it a file" and I do it.'); expect(r.text).toMatch(/^I have not saved a file yet/); expect(r.asked).toHaveLength(1); expect(r.asked[0]).toContain('I have saved the file to your Desktop.');
  });
  it.each([['the same claim again', 'I did not wait: I have saved the file to your Desktop.'], ['silence about it', 'Tell me if you want more.'], ['nothing', ''], ['much too long', `It is not saved. ${'word '.repeat(200)}`], ['an error', new Error('gone')]])('%s: the honest sentence', async (_n, answer) => {
    const r = await run(answer); expect(r.text).toBe(plain); expect(r.asked).toHaveLength(1);
  });
});
