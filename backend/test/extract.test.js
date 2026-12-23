// P2.10 file types by content, strict text, .docx with headings (book 8.7.1).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import { decodeText, detectType, docxToText, htmlToText, sniff, uploadVerdict } from '../src/rag/extract.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const bytes = (...b) => Buffer.from(b);

describe('uploadVerdict (checked before a file is read into memory)', () => {
  it('accepts text, code, PDFs, .docx, images and files without an extension', () => {
    for (const name of ['a.txt', 'B.MD', 'x.py', 'server.log', 'r.pdf', 'w.docx', 'p.PNG', 'Dockerfile']) {
      expect(uploadVerdict(name), name).toBeNull();
    }
  });

  it('refuses known unreadable types with a reason (some are kept for a job), and unknown ones in general terms', () => {
    expect(uploadVerdict('slides.pptx')).toBe(null); // kept for a job (MASTER I 3.5)
    expect(uploadVerdict('old.doc')).toMatch(/Old Office/);
    expect(uploadVerdict('a.zip')).toBe(null);
    expect(uploadVerdict('a.7z')).toMatch(/Archives/);
    expect(uploadVerdict('song.mp3')).toMatch(/Audio/);
    expect(uploadVerdict('thing.xyz')).toBe('This file type (.xyz) is not supported');
  });
});

describe('type by first bytes plus extension (M14)', () => {
  const pdf = Buffer.from('%PDF-1.4\n...');
  const zip = bytes(0x50, 0x4b, 0x03, 0x04, 0, 0);
  const ole = bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
  const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a);

  it('recognises the common containers', () => {
    expect([pdf, zip, ole, png, Buffer.from('hello')].map(sniff)).toEqual(['pdf', 'zip', 'ole', 'image', null]);
  });

  it('the content wins over a wrong extension, and a lying extension is reported', () => {
    expect(detectType(pdf, 'notes.txt')).toEqual({ type: 'pdf' });
    expect(detectType(png, 'shot.dat')).toEqual({ type: 'image' });
    expect(detectType(zip, 'report.docx')).toEqual({ type: 'docx' });
    expect(detectType(zip, 'deck.pptx')).toMatchObject({ status: 'unsupported', warning: expect.stringMatching(/PowerPoint/) });
    expect(detectType(zip, 'notes.txt')).toMatchObject({ status: 'unsupported' });
    expect(detectType(ole, 'old.doc')).toMatchObject({ status: 'unsupported', warning: expect.stringMatching(/Old Office/) });
    expect(detectType(Buffer.from('just text'), 'fake.pdf')).toMatchObject({ status: 'failed', warning: expect.stringMatching(/\.pdf/) });
    expect(detectType(Buffer.from('just text'), 'notes.md')).toEqual({ type: 'text' });
  });
});

describe('decodeText (M17)', () => {
  it('reads UTF-8 (with or without a BOM) and UTF-16 with its BOM', () => {
    expect(decodeText(Buffer.from('café ✓', 'utf8'))).toEqual({ text: 'café ✓' });
    expect(decodeText(Buffer.concat([bytes(0xef, 0xbb, 0xbf), Buffer.from('hi')]))).toEqual({ text: 'hi' });
    expect(decodeText(Buffer.concat([bytes(0xff, 0xfe), Buffer.from('hi', 'utf16le')]))).toEqual({ text: 'hi' });
  });

  it('refuses text that is not UTF-8, and binary bytes', () => {
    expect(decodeText(bytes(0x63, 0x61, 0x66, 0xe9))).toMatchObject({ status: 'unsupported', warning: expect.stringMatching(/UTF-8/) });
    expect(decodeText(Buffer.from('abc\u0000def'))).toMatchObject({ status: 'unsupported', warning: expect.stringMatching(/binary/) });
  });
});

describe('.docx', () => {
  it('htmlToText keeps headings as # lines and decodes entities', () => {
    const html = '<h1>Title</h1><p>One &amp; <strong>two</strong> &lt;b&gt;</p><h2>Part</h2><ul><li>a</li><li>b</li></ul>';
    expect(htmlToText(html)).toBe('# Title\n\nOne & two <b>\n\n## Part\n\n- a\n\n- b');
  });

  it('reads the sample file with its headings', async () => {
    const text = await docxToText(fs.readFileSync(path.join(HERE, 'fixtures', 'sample.docx')));
    expect(text).toContain('# Harbour Lights Handbook');
    expect(text).toContain('## Opening hours');
    expect(text).toContain('The harbour office opens at nine in the morning');
    expect(text).toContain('closed & visitors use the kiosk <near the pier>');
    expect(text).toContain('- Fuel dock');
  });

  it('a damaged .docx throws (the app reports it as failed)', async () => {
    await expect(docxToText(bytes(0x50, 0x4b, 0x03, 0x04, 1, 2, 3))).rejects.toThrow();
  });
});
