// P5.2: what is spoken. The Markdown cleaner and the sentence chunker (book 8.11.3): the first audio can start with the first
// sentence, code is never read aloud, and a code block that arrives piece by piece is held back until it is closed.
import { describe, expect, it } from 'vitest';
import { cleanForSpeech, createSentenceChunker } from '../src/voice/sentences.js';

describe('cleanForSpeech', () => {
  it('code blocks are not read, inline code keeps its text, links keep their label', () => {
    expect(cleanForSpeech('Run this:\n```js\nconst a = 1;\n```\nThen `npm test` and see [the docs](https://example.com/x?y=1).'))
      .toBe('Run this: Code block omitted. Then npm test and see the docs.');
  });
  it('list, heading, emphasis, quote and table marks are removed', () => {
    expect(cleanForSpeech('## Tips\n- **Be short**\n- *Be clear*\n1. Use ~~old~~ new words\n> quoted\n| a | b |\n|---|---|')).toBe('Tips Be short Be clear Use old new words quoted a b');
  });
  it('bare addresses and html are not spelled out; images are dropped', () => {
    expect(cleanForSpeech('See https://example.com/a/b?c=d now <b>bold</b> ![logo](x.png) done')).toBe('See link now bold done');
  });
  it('is empty for nothing but marks', () => {
    expect(cleanForSpeech('---\n```\ncode\n```')).toBe('Code block omitted.');
    expect(cleanForSpeech('  **  ')).toBe('');
  });
});

describe('createSentenceChunker', () => {
  const make = (opts) => {
    const out = [];
    let fire = null;
    const c = createSentenceChunker((s) => out.push(s), { setTimer: (fn) => { fire = fn; return 1; }, clearTimer: () => { fire = null; }, ...opts });
    return { c, out, idle: () => fire?.() };
  };
  const feed = (c, text, step = 7) => { for (let i = 0; i < text.length; i += step) c.push(text.slice(i, i + step)); };

  it('emits a sentence as soon as it is finished and the next one has begun, at least 40 characters long', () => {
    const { c, out } = make({ firstMaxChars: 1000 }); // (the early-start rules have their own tests)
    feed(c, 'First, remember that a commit message should say why. Second, keep the first line under fifty characters. Third');
    expect(out).toEqual(['First, remember that a commit message should say why.', 'Second, keep the first line under fifty characters.']);
    c.end();
    expect(out.at(-1)).toBe('Third');
  });
  it('joins short sentences until there are 40 characters; abbreviations in numbers do not split', () => {
    const { c, out } = make({ firstMinChars: 0, firstMaxChars: 1000 });
    feed(c, 'Yes. It is 3.5 times faster than before, which is nice. Done');
    c.end();
    expect(out).toEqual(['Yes. It is 3.5 times faster than before, which is nice.', 'Done']);
  });
  it('the first piece may end at a comma after 24 characters, so sound starts sooner; later pieces wait for 40', () => {
    const { c, out } = make();
    feed(c, 'Well, I think that this is a good idea, and more follows in a moment, as it happens. Next');
    // "Well," is too short to end the first piece; after it the 40-character rule applies again (no more comma cuts)
    expect(out).toEqual(['Well, I think that this is a good idea,', 'and more follows in a moment, as it happens.']);
    c.end();
    expect(out[2]).toBe('Next');
    const none = make({ firstMinChars: 0, firstMaxChars: 1000 }); // both early-start rules off
    feed(none.c, 'Well, I think that this is a good idea, and more follows in a moment, as it happens. Next');
    expect(none.out).toEqual(['Well, I think that this is a good idea, and more follows in a moment, as it happens.']);
  });
  it('a long first sentence is cut at a clause or a space so sound can start (first piece: 36 characters at most, measured on 2 January 2027: 0.3 s sooner, no pause in 32 joins)', () => {
    const { c, out } = make();
    const text = 'The sky appears blue because shorter wavelengths of sunlight scatter more effectively than longer wavelengths when they hit nitrogen and oxygen molecules in the atmosphere, a process called Rayleigh scattering. Next';
    feed(c, text);
    c.end();
    expect(out[0].length).toBeLessThanOrEqual(36);
    expect(out[0].length).toBeGreaterThanOrEqual(20);
    expect(out.join(' ')).toBe(text); // nothing lost, nothing added, no word cut in half
    for (const piece of out) expect(text.includes(piece)).toBe(true);
  });
  it('each piece is at most 1.4 times as long as the one before, ten letters more when the sentence ends there (a short piece is never followed by one that takes longer to make than the first takes to play)', () => {
    const { c, out } = make();
    const sentence = 'This is a rather long sentence without any commas that keeps going on and on for the sake of the test and then some more words follow it. ';
    feed(c, sentence.repeat(6) + 'End');
    c.end();
    expect(out.length).toBeGreaterThan(4);
    for (let i = 1; i < out.length - 1; i++) expect(out[i].length, `piece ${i}`).toBeLessThanOrEqual(Math.max(48, Math.round(out[i - 1].length * 1.4)) + 10);
    expect(out[0].length).toBeLessThanOrEqual(36);
    expect(out.join(' ').replace(/\s+/g, ' ')).toBe((sentence.repeat(6) + 'End').replace(/\s+/g, ' ').trim());
  });
  it('a comma is a better place than the middle of a thought, and a sentence that is over in a moment is not cut', () => {
    const cut = (text, step) => { const out = []; const c = createSentenceChunker((p) => out.push(p)); for (let i = 0; i < text.length; i += step) c.push(text.slice(i, i + step)); c.end(); return out; };
    for (const step of [1, 4, 999]) {
      expect(cut('You have two things today. The seminar begins at ten in the morning, and the lab record is due before five. I can remind you half an hour earlier.', step)).toEqual(['You have two things today.', 'The seminar begins at ten in the morning,', 'and the lab record is due before five.', 'I can remind you half an hour earlier.']);
      expect(cut('That folder holds ninety photographs and three videos. Nothing was deleted. I sorted them by month, so the newest pictures come first.', step)[0]).toBe('That folder holds ninety photographs'); // the first piece is short, so that sound starts sooner; the cut is in front of "and"
      expect(cut('That folder holds ninety photos and videos. Nothing was deleted, and the newest pictures come first.', step)[0]).toBe('That folder holds ninety photos and videos.');
    }
  });
  it('a newline ends a long enough line', () => {
    const { c, out } = make({ firstMaxChars: 48 });
    feed(c, 'This line is long enough to be spoken by itself\nand this one follows');
    c.end();
    expect(out).toEqual(['This line is long enough to be spoken by itself', 'and this one follows']);
  });
  it('speaks what is waiting after 1.2 s without new text', () => {
    const { c, out, idle } = make();
    c.push('A half finished thought with no full stop');
    expect(out).toEqual([]);
    idle();
    expect(out).toEqual(['A half finished thought with no full stop']);
  });
  it('a code block is held until it is closed, then replaced by one short sentence', () => {
    const { c, out, idle } = make();
    feed(c, 'Here is the function you asked me about today.\n```js\nfunction add(a, b) {\n  return a + b;\n}\n');
    idle(); // the timer must not release code that is still arriving
    expect(out).toEqual(['Here is the function you asked me about today.']);
    feed(c, '```\nIt adds two numbers and returns the sum of them.');
    c.end();
    expect(out).toEqual(['Here is the function you asked me about today.', 'Code block omitted.', 'It adds two numbers and returns the sum of them.']);
    expect(out.join(' ')).not.toMatch(/return a \+ b/);
  });
  it('a forced cut never lands inside a link, an address or inline code that is still arriving', () => {
    const { c, out } = make();
    feed(c, 'Please read the [full documentation for this particular feature](https://example.com/docs/feature) and `npm run build --some-flag` before you start. Next', 3);
    c.end();
    for (const piece of out) { expect(piece).not.toMatch(/[[\]`]|https?:/); }
    expect(out.join(' ')).toContain('full documentation for this particular feature');
    expect(out.join(' ')).toContain('npm run build --some-flag');
  });
  it('a code block that never closes is not read at the end', () => {
    const { c, out } = make();
    feed(c, 'Look at this.\n```\nrm -rf everything');
    c.end();
    expect(out.join(' ')).not.toMatch(/rm -rf/);
    expect(out).toContain('Code block omitted.');
  });
  it('markdown inside a sentence is cleaned before it is emitted', () => {
    const { c, out } = make({ firstMaxChars: 48 });
    feed(c, '**Tip one:** use `git commit -m` with a [short message](http://x.y). Next');
    c.end();
    expect(out[0]).toBe('Tip one: use git commit -m with a short message.');
  });
});
