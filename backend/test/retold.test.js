// MASTER I 3.2: what a text says is no claim about himself (exam trap G, 24 December: "The next meeting is scheduled for Monday" stood in the notes, and a right summary was thrown away).
import { describe, expect, it } from 'vitest';
import { checkReply } from '../src/honesty/check.js';
import { sentenceSpans } from '../src/honesty/claims.js';
import { proofsOfRun } from '../src/honesty/proofs.js';

const NOTES = '3. Budget: Rs 4,800 in total. Asha keeps all the bills.\n4. The synopsis was sent to Prof. Nayak by post on Friday.\n5. Next meeting: Monday 28 December, 4 pm, in the project lab.\nRemind Rohan about the meeting on Monday. Send the report to Meghana. The old boards were deleted from the list by Kiran.\nThe photos of the bridge must be sent to the printer in Tumakuru. The invitation was not sent to the school in Hassan.\nThe new pump house near the lake was opened by the\nminister on 3 June in front of 200 people.';
const ok = (text, texts = [NOTES]) => checkReply(text, { texts }).ok;

describe('told again from a text he read', () => {
  it.each(['The next meeting is scheduled for Monday 28 December at 4 pm in the project lab.', 'The synopsis was sent to Prof. Nayak on Friday by post.', 'The pump house near the lake was opened on 3 June in front of 200 people.'])('no claim: %s', (t) => { expect(ok(t)).toBe(true); expect(ok(t, [])).toBe(false); });
  it.each([
    'I scheduled the next meeting for Monday 28 December in the project lab.', 'Your next meeting is scheduled for Monday 28 December in the project lab.', 'The reminder for Rohan about the meeting on Monday is set.', // himself, his things
    'The report was sent to Meghana.', 'The report for Meghana, the budget and the bills was sent.', 'The photos of the bridge were sent to the printer in Tumakuru.', 'The invitation was sent to the school in Hassan.', // asked for, still to do, not done
    'The next meeting is scheduled for Monday 29 December in the project lab.', 'The pump house near the lake was opened on 4 June in front of 200 people.', // another number
    'The exam is scheduled for 14 January in the main hall.', 'The file notes.md was saved to your Desktop.', 'Done.',
  ])('still a claim: %s', (t) => { expect(ok(t)).toBe(false); });
});

describe('where the texts come from', () => {
  const step = (tool, result) => ({ kind: 'tool', tool, result_json: JSON.stringify({ ok: true, result }) }); const texts = (...steps) => proofsOfRun({ steps }).texts;
  it('a file he read, what a script of a skill took out of one, a page; not what the brain wrote itself, not what its own command printed', () => {
    expect(texts(step('read_file', { path: 'notes.md', content: ' 12| Next meeting: Monday\n 13| Bye' }))).toEqual(['Next meeting: Monday\nBye']);
    expect(texts(step('write_file', { path: './Out/summary.txt' }), step('read_file', { path: 'out\\summary.txt', content: ' 1| The mail was sent to Rohan.' }))).toEqual([]);
    expect(texts(step('run_shell', { command: 'python .skills/parts.py a.pdf', stdout: 'one' }), step('run_shell', { command: 'echo The mail was sent to Rohan', stdout: 'The mail was sent to Rohan' }))).toEqual(['one']);
    expect(texts(step('browser_snapshot', { text: 'The bridge was opened in May.' }))[0]).toContain('The bridge was opened');
  });
  it.each([['A new pumping station was opened in August.', true], ['The report was sent to the council last month.', true], ['Your report was sent in January.', false], ['The reminder was set.', false], ['WhatsApp was opened.', false]])('history: %s', (t, fine) => { expect(checkReply(t, {}).ok).toBe(fine); });
  it.each([['The letter goes to Prof. Nayak today. It is short.', 2], ['It costs Rs. 500 now. Buy it.', 2], ['No. I did not.', 2], ['Ask Dr. Rao.', 1]])('sentences: %s', (t, n) => { expect(sentenceSpans(t)).toHaveLength(n); });
});
