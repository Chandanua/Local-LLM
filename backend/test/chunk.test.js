// Documents what the chunkers do TODAY (Master B P2.1). The retrieval fixes (P2.6-P2.10) will change some of it.
import { describe, expect, it } from 'vitest';
import {
  chunkBySourceKind, chunkCode, chunkText, cleanExtractedText, detectCodeBlockHeader, inferSourceKind,
} from '../src/rag/chunk.js';

describe('cleanExtractedText', () => {
  it('returns an empty string for anything that is not text', () => {
    for (const value of [undefined, null, 123, {}]) expect(cleanExtractedText(value)).toBe('');
  });

  it('unifies newlines, drops control characters and collapses spaces and blank lines', () => {
    expect(cleanExtractedText('  one\r\ntwo\u0007   three\t\tfour\n\n\n\nfive  ')).toBe('one\ntwo three four\n\nfive');
  });
});

describe('chunkText', () => {
  it('returns nothing for empty input', () => {
    expect(chunkText('')).toEqual([]);
    expect(chunkText(null)).toEqual([]);
  });

  it('cuts 800 characters at a time with 200 characters of overlap', () => {
    const text = Array.from({ length: 2000 }, (_, i) => String(i % 10)).join('');
    const chunks = chunkText(text);
    expect(chunks.map((c) => c.length)).toEqual([800, 800, 800]);
    expect(chunks[1]).toBe(text.slice(600, 1400));
  });

  it('honours custom sizes', () => {
    expect(chunkText('0123456789', 4, 2)).toEqual(['0123', '2345', '4567', '6789']);
  });
});

describe('code chunking', () => {
  it('recognises function and class headers', () => {
    expect(detectCodeBlockHeader('export async function load() {')).toEqual({ type: 'function', name: 'load' });
    expect(detectCodeBlockHeader('class Store {')).toEqual({ type: 'class', name: 'Store' });
    expect(detectCodeBlockHeader('def main():')).toEqual({ type: 'function', name: 'main' });
    expect(detectCodeBlockHeader('just a sentence')).toBeNull();
  });

  // KNOWN BAD (fix in P2.8): control statements are mistaken for function headers.
  it('treats "if (a) {" as a function header today', () => {
    expect(detectCodeBlockHeader('if (a) {')).toEqual({ type: 'function', name: 'if' });
  });

  it('splits a file at the headers', () => {
    const chunks = chunkCode('const a = 1;\nfunction f() {\n  return a;\n}\nif (a) {\n  f();\n}', 'x.js');
    expect(chunks.map((c) => c.functionName)).toEqual(['f', 'if']);
  });
});

describe('source kinds', () => {
  it('is decided by mime type and extension', () => {
    expect(inferSourceKind({ originalname: 'A.JS' })).toBe('code');
    expect(inferSourceKind({ originalname: 'notes.md' })).toBe('document');
    expect(inferSourceKind({ originalname: 'p.png', mimetype: 'image/png' })).toBe('ocr');
    expect(inferSourceKind({ originalname: 'x.bin' })).toBe('other');
  });

  it('gives no chunks for blank text', () => {
    expect(chunkBySourceKind('   \n ', { sourceKind: 'code', fileName: 'a.js' })).toEqual([]);
  });
});
