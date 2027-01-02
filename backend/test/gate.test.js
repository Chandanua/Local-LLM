// P2.7 document-directed gate (book 8.7.6). First draft by the local worker (qwen3.5:4b), fixed and checked by hand.
import { describe, expect, it } from 'vitest';
import { contextMessage, decideInjection, isDirected, onlyRealLabels, onlyRealLinks } from '../src/rag/gate.js';

describe('isDirected', () => {
  it('plain coding questions are not about the files', () => {
    expect(isDirected('write a Python function that reverses a string')).toBe(false);
    expect(isDirected('how do I upload a file to S3 with node?')).toBe(false);
    expect(isDirected('why is my listener attached to the wrong button?')).toBe(false);
  });

  it('questions about the user files are', () => {
    expect(isDirected('what does the attached document say about token refresh?')).toBe(true);
    expect(isDirected('summarise my notes')).toBe(true);
    expect(isDirected('according to the pdf, when is the deadline?')).toBe(true);
    expect(isDirected('see attached, what do you think?')).toBe(true);
    expect(isDirected('I just uploaded the logs, any errors?')).toBe(true);
  });

  it('programming phrases with document, file or attach are not', () => {
    expect(isDirected('how do I use document.querySelector')).toBe(false);
    expect(isDirected('attach an event listener to a button')).toBe(false);
    expect(isDirected('get the file path in node')).toBe(false);
    expect(isDirected('explain the document object model')).toBe(false);
    expect(isDirected('read the file system with fs')).toBe(false);
  });

  it('attachments this turn or the Ask my files toggle make any text directed', () => {
    expect(isDirected('hello world', { attachmentsThisTurn: 1 })).toBe(true);
    expect(isDirected('hello world', { askFiles: true })).toBe(true);
    expect(isDirected('hello world', { askFiles: 'yes' })).toBe(false);
  });

  it('naming an indexed file counts, with or without its extension, but not inside another word', () => {
    const fileNames = ['notes.md', 'Q3 Report.pdf'];
    expect(isDirected('what is in notes?', { fileNames })).toBe(true);
    expect(isDirected('open notes.md please', { fileNames })).toBe(true);
    expect(isDirected('what does q3 report say', { fileNames })).toBe(true);
    expect(isDirected('add footnotes to my essay', { fileNames })).toBe(false);
    expect(isDirected('add footnotes', { fileNames: ['a.md'] })).toBe(false); // stems under 4 letters are ignored
  });
});

describe('decideInjection', () => {
  const base = { threshold: 0.28, hasChunks: true };
  it('P4.3: while a file is still indexing, keyword hits count for a question about the files only', () => {
    const indexing = { ...base, confidence: null, keywordWhileIndexing: true };
    expect(decideInjection({ ...indexing, directed: true })).toBe('cite');
    expect(decideInjection({ ...indexing, directed: false })).toBe('plain');
    expect(decideInjection({ ...indexing, directed: true, hasChunks: false })).toBe('not-covered');
    expect(decideInjection({ ...base, directed: true, confidence: null })).toBe('not-covered');
  });

  it('covers the 2 x 2 table', () => {
    expect(decideInjection({ ...base, directed: true, confidence: 0.6 })).toBe('cite');
    expect(decideInjection({ ...base, directed: true, confidence: 0.1 })).toBe('not-covered');
    expect(decideInjection({ ...base, directed: false, confidence: 0.6 })).toBe('background');
    expect(decideInjection({ ...base, directed: false, confidence: 0.1 })).toBe('plain');
  });

  it('the threshold itself counts as confident', () => {
    expect(decideInjection({ ...base, directed: true, confidence: 0.28 })).toBe('cite');
  });

  it('no score or no chunks is never confident', () => {
    expect(decideInjection({ ...base, directed: true, confidence: null })).toBe('not-covered');
    expect(decideInjection({ ...base, directed: true, confidence: 0.9, hasChunks: false })).toBe('not-covered');
    expect(decideInjection({ ...base, directed: false, confidence: 0.9, hasChunks: false })).toBe('plain');
  });

  it('an exact identifier match counts as confident even with a low cosine (P2.9)', () => {
    expect(decideInjection({ ...base, directed: true, confidence: 0.1, exactMatch: true })).toBe('cite');
    expect(decideInjection({ ...base, directed: false, confidence: 0.1, exactMatch: true })).toBe('background');
    expect(decideInjection({ ...base, directed: true, confidence: 0.1, exactMatch: true, hasChunks: false })).toBe('not-covered');
  });

  it('a directed question in a chat without files is no-files; an undirected one stays plain', () => {
    expect(decideInjection({ ...base, directed: true, confidence: null, hasChunks: false, hasFiles: false })).toBe('no-files');
    expect(decideInjection({ ...base, directed: false, confidence: null, hasChunks: false, hasFiles: false })).toBe('plain');
  });
});

describe('contextMessage', () => {
  it('adds nothing for plain', () => {
    expect(contextMessage('plain', 'some text')).toBeNull();
  });

  it('carries the material for cite and background, and asks for citations only when citing', () => {
    const cite = contextMessage('cite', 'CONTEXT-123');
    expect(cite).toContain('CONTEXT-123');
    expect(cite).toMatch(/Cite the label/);
    const background = contextMessage('background', 'CONTEXT-123');
    expect(background).toContain('CONTEXT-123');
    expect(background).not.toMatch(/Cite the label/);
  });

  it('cite or background with no material adds nothing', () => {
    expect(contextMessage('cite', '')).toBeNull();
    expect(contextMessage('background', '')).toBeNull();
  });

  it('not-covered and no-files tell the model what happened, without any material', () => {
    expect(contextMessage('not-covered', 'ignored')).toMatch(/none of them cover it/);
    expect(contextMessage('not-covered', 'ignored')).not.toContain('ignored');
    expect(contextMessage('no-files', 'ignored')).toMatch(/no files are attached/);
  });

  it('not-covered names the searched files, at most five', () => {
    expect(contextMessage('not-covered', '', { fileNames: ['a.pdf', 'b.md'] })).toContain('(a.pdf, b.md)');
    const many = ['1', '2', '3', '4', '5', '6', '7'].map((n) => `${n}.txt`);
    expect(contextMessage('not-covered', '', { fileNames: many })).toContain('5.txt and 2 more');
  });
});

describe('labels of sources that do not exist (seen in the packed app on 25 December)', () => {
  const context = '[notes.pdf p.2] Bengaluru is the capital.';
  it.each([
    ['Bangalore [no sources needed].', '', 'Bangalore.'], ['Bangalore [geography-facts.pdf p.1]', '', 'Bangalore'], ['It is Bengaluru [notes.pdf p.2].', context, 'It is Bengaluru [notes.pdf p.2].'],
    ['It is Bengaluru [notes.pdf p.2] [other.docx p.9].', context, 'It is Bengaluru [notes.pdf p.2].'], ['Open [index.html] first.', '', 'Open [index.html] first.'], ['Use a[0] and [x, y], see [the guide](https://a.example/g.pdf).', '', 'Use a[0] and [x, y], see [the guide](https://a.example/g.pdf).'],
    ['```js\nopen("[a.pdf p.1]")\n```', '', '```js\nopen("[a.pdf p.1]")\n```'],
  ])('%s', (reply, given, clean) => expect(onlyRealLabels(reply, given)).toBe(clean));
});

describe('labels the brain made up', () => {
  it('a site nobody looked up, a topic behind an answer; a place to fill in stays', () => {
    expect(onlyRealLabels('About 384,400 km [moon-distance.org].')).toBe('About 384,400 km.'); expect(onlyRealLabels('See [who.int] and [nasa.gov].', 'read: nasa.gov')).toBe('See [who.int] and [nasa.gov].');
    expect(onlyRealLabels('It is blue [physics]. So it is.', '', { fact: true })).toBe('It is blue. So it is.'); expect(onlyRealLabels('405,000 km at apogee [NASA Fact Sheet].', '', { fact: true })).toBe('405,000 km at apogee.'); expect(onlyRealLabels('I live at [your address].')).toBe('I live at [your address].'); expect(onlyRealLabels('`a[index]`. x [link](http://a.b)', '', { fact: true })).toBe('`a[index]`. x [link](http://a.b)');
  });
});

describe('links out of his head (5 of 24 simple questions, 2 January 2027)', () => {
  it.each([
    ['a sentence that only points to a page goes', 'The Pacific Ocean is the largest. You can read more about it at [NOAA](https://www.noaa.gov/).', '', '', 'The Pacific Ocean is the largest.'],
    ['also in the middle', 'Jupiter is the largest planet. You can find more details at [NASA](https://solarsystem.nasa.gov/planets/). You could have asked me that.', '', '', 'Jupiter is the largest planet. You could have asked me that.'],
    ['also with a bare address as its name, on its own line', 'In **1947**.\n\nRead more here: [https://b.example/x](https://b.example/x)', '', '', 'In **1947**.'],
    ['words with a made-up address keep the words', 'The [Pacific Ocean](https://p.example/) covers a third of the Earth.', '', '', 'The Pacific Ocean covers a third of the Earth.'],
    ['a page from this talk stays', 'Read more at [NOAA](https://www.noaa.gov/).', 'he sent https://www.noaa.gov/ before', '', 'Read more at [NOAA](https://www.noaa.gov/).'],
    ['he asks for a page: nothing is touched', 'It is [NPTEL](https://nptel.ac.in/).', '', 'What is the website of NPTEL?', 'It is [NPTEL](https://nptel.ac.in/).'],
    ['code stays as it is', '```md\nRead more at [a](https://a.example/).\n```', '', '', '```md\nRead more at [a](https://a.example/).\n```'],
    ['an answer that is only a pointer keeps its words', 'Look at [NOAA](https://www.noaa.gov/).', '', '', 'Look at NOAA.'],
    ['nothing to do', 'It is 4.5 km.  Fine.\n', '', '', 'It is 4.5 km.  Fine.\n'],
  ])('%s', (_what, reply, given, asked, clean) => expect(onlyRealLinks(reply, given, asked)).toBe(clean));
  it('a made-up label behind the full stop, or in front of "says", goes too; a place to fill in stays', () => {
    const fact = { fact: true };
    expect(onlyRealLabels('February has 29 days in a leap year. [General Fact]\n\nOld story.', '', fact)).toBe('February has 29 days in a leap year.\n\nOld story.');
    expect(onlyRealLabels('[battery.org] says: "Keep it cool."', '', fact)).toBe('"Keep it cool."'); expect(onlyRealLabels('[a.pdf p.1] says: "Yes."', '[a.pdf p.1] Yes.', fact)).toBe('[a.pdf p.1] says: "Yes."');
    expect(onlyRealLabels('Thank you.\n[your name]', '', {})).toBe('Thank you.\n[your name]');
  });
});
