// His short spelling and his typos, written out for the rules; and what has to stay letter by letter.
import { describe, expect, it } from 'vitest';
import { longhand, oneOff } from '../src/chat/short.js';

describe('his short spelling', () => {
  it.each([
    ['wats in my downloads', "what's in my downloads"], ['whats on my dekstop', "what's on my desktop"], ['wat is the biggest file in downlods', 'what is the biggest file in downloads'],
    ['remind me tmrw 9am exam', 'remind me tomorrow 9am exam'], ['remaind me 2moro', 'remind me tomorrow'], ['opn calc', 'open calculator'], ['open yt', 'open youtube'], ['pls del the 2nd file', 'please delete the 2nd file'],
    ['diff between process and thread in short', 'difference between process and thread in short'], ['whats the diff bw ram n rom', "what's the difference between ram and rom"], ['can u make a ppt', 'can you make a ppt'], ['hw r u', 'how are you'],
    ['dont do that', "don't do that"], ['i wanna learn kannada', 'i want to learn kannada'], ['sumarize the os assigment', 'summarize the os assignment'], ['make a presentaion on dbms', 'make a presentation on dbms'], ['move it to documnets', 'move it to documents'],
    ['take a ss', 'take a screenshot'], ['wen is my exam', 'when is my exam'], ['gm', 'good morning'], ['Gn!', 'good night'], ['Wats the time', "What's the time"], ['make it shortr', 'make it shorter'], ['open wa', 'open whatsapp'], ['y is the sky blue', 'why is the sky blue'],
    ['show me my expnses', 'show me my expenses'], ['rename the foler', 'rename the folder'], ['bread n butter recipe', 'bread and butter recipe'],
  ])('%s', (said, full) => { expect(longhand(said)).toBe(full); });

  it.each([
    'find the remainder of 17 by 5', 'rewind the song', 'cut it in slices', 'what are the sides of a triangle', 'I created a folder', 'the deleted files', 'a folded paper', 'preservation of food', 'shorten it', 'open the downloaded file',
    'v = u + at, what is u', 'for n in range(5): print(n)', 'write code: for n in items', 'n numbers', 'what does TMR mean', 'who is Cuz Parry', 'send "wat u doing" to mom', 'make a note that says call u tmrw', 'write a file called wats new.txt', 'open C:\\Users\\me\\wat u did\\a.txt',
    'read wats.txt', 'https://x.org/wat/u', 'mail to pls@example.org', 'git diff', 'what is a diff', 'E = mc^2, n = 5', 'the U shaped table', 'plan B', 'Del Mar', 'columns and rows', 'every minute', 'compute the expense', 'minutes of the meeting', 'my resumes',
  ])('stays: %s', (said) => { expect(longhand(said)).toBe(said); });

  it('one letter off', () => {
    expect(oneOff('dekstop', 'desktop')).toBe(true); expect(oneOff('desktp', 'desktop')).toBe(true); expect(oneOff('desktopp', 'desktop')).toBe(true); expect(oneOff('deskt', 'desktop')).toBe(false); expect(oneOff('desktop', 'desktop')).toBe(false); expect(oneOff('abcdef', 'badcfe')).toBe(false);
  });
  it('no text, much text', () => { expect(longhand('')).toBe(''); expect(longhand(null)).toBe(''); const long = 'wat '.repeat(600); expect(longhand(long)).toBe(long); });
});
