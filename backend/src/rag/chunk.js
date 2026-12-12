// Text cleaning and chunking (moved unchanged from server.js, Master B P2.1). Pure functions.

export function inferSourceKind(file) {
  const name = (file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (mime.startsWith('image/')) return 'ocr';

  const codeExtensions = [
    '.js',
    '.jsx',
    '.ts',
    '.tsx',
    '.py',
    '.java',
    '.cs',
    '.cpp',
    '.c',
    '.go',
    '.rs',
    '.rb',
    '.php',
    '.html',
    '.css',
    '.json',
    '.yml',
    '.yaml',
    '.xml',
    '.sql',
    '.sh',
    '.bat',
  ];

  if (codeExtensions.some((ext) => name.endsWith(ext))) {
    return 'code';
  }

  if (
    name.endsWith('.pdf') ||
    name.endsWith('.doc') ||
    name.endsWith('.docx') ||
    name.endsWith('.ppt') ||
    name.endsWith('.pptx') ||
    name.endsWith('.md') ||
    name.endsWith('.txt')
  ) {
    return 'document';
  }

  return 'other';
}

// Normalise raw extracted text into something embeddings can handle well:
//   - unify newlines, remove control chars
//   - collapse noisy blank lines
//   - normalise whitespace
// This reduces embedding noise without trying to "understand" the content.
export function cleanExtractedText(text) {
  if (typeof text !== 'string') return '';
  let cleaned = text.replace(/\r\n/g, '\n');
  // Remove control characters except newlines and tabs
  // eslint-disable-next-line no-control-regex -- matching control characters is the point here
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  // Collapse excessive blank lines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  // Normalize runs of spaces
  cleaned = cleaned.replace(/[^\S\n]+/g, ' ');
  return cleaned.trim();
}

// Simple generic fallback chunker used when we don't recognise a more
// specialised source kind. It trades off:
//   - maxLength: how big each chunk can be for embedding quality
//   - overlap:   how much context is shared between neighbouring chunks
export function chunkText(text, maxLength = 800, overlap = 200) {
  const chunks = [];
  if (!text) return chunks;

  let start = 0;
  const len = text.length;

  while (start < len) {
    const end = Math.min(len, start + maxLength);
    const chunk = text.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    if (end === len) break;
    start += maxLength - overlap;
  }

  return chunks;
}

// Entry-point for semantic chunking. We branch on sourceKind so that:
//   - code:      groups by function/class for more meaningful units
//   - document:  uses paragraphs and section-like chunks
//   - ocr:       aggressively cleans and merges short OCR lines
//   - other:     falls back to length-based chunking
// This keeps the logic explainable and tunable per domain.
export function chunkBySourceKind(rawText, { sourceKind, fileName }) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return [];
  }

  if (sourceKind === 'code') {
    return chunkCode(rawText, fileName);
  }

  const cleaned = cleanExtractedText(rawText);

  if (sourceKind === 'document') {
    return chunkDocument(cleaned, fileName);
  }

  if (sourceKind === 'ocr') {
    return chunkOcr(cleaned, fileName);
  }

  const basicChunks = chunkText(cleaned);
  return basicChunks.map((text) => ({ text }));
}

export function splitTextIntoParagraphs(text) {
  const lines = text.split('\n');
  const paragraphs = [];
  let buffer = [];

  const flush = () => {
    if (!buffer.length) return;
    const joined = buffer.join(' ').trim();
    if (joined) {
      paragraphs.push(joined);
    }
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    buffer.push(trimmed);
  }

  flush();
  return paragraphs;
}

export function buildChunksFromParagraphs(paragraphs, { maxChars, minChars }) {
  const chunks = [];
  let current = '';

  const push = () => {
    const trimmed = current.trim();
    if (trimmed) {
      chunks.push(trimmed);
    }
    current = '';
  };

  for (const para of paragraphs) {
    if (!current) {
      current = para;
    } else if (current.length + 2 + para.length <= maxChars) {
      current += '\n\n' + para;
    } else if (current.length < minChars) {
      current += '\n\n' + para;
    } else {
      push();
      current = para;
    }
  }

  if (current.trim()) {
    push();
  }

  return chunks;
}

export function detectCodeBlockHeader(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;

  let m = trimmed.match(/^(export\s+)?(async\s+)?function\s+([A-Za-z0-9_$]+)/);
  if (m) return { type: 'function', name: m[3] };

  m = trimmed.match(/^(export\s+)?(const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(async\s+)?\(/);
  if (m) return { type: 'function', name: m[3] };

  m = trimmed.match(/^(export\s+)?(default\s+)?class\s+([A-Za-z0-9_$]+)/);
  if (m) return { type: 'class', name: m[3] };

  m = trimmed.match(/^def\s+([A-Za-z0-9_]+)\s*\(/);
  if (m) return { type: 'function', name: m[1] };

  m = trimmed.match(/^class\s+([A-Za-z0-9_]+)/);
  if (m) return { type: 'class', name: m[1] };

  m = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*\{/);
  if (m) return { type: 'function', name: m[1] };

  return null;
}

// Code chunking groups lines into coarse "blocks" around function / class
// headers. This preserves enough surrounding context for stack traces or
// config issues while staying relatively cheap and language-agnostic.
export function chunkCode(rawText, fileName) {
  const lines = rawText.split(/\r?\n/);
  const chunks = [];
  let currentLines = [];
  let currentFunctionName = null;

  const flush = () => {
    if (!currentLines.length) return;
    const text = currentLines.join('\n').trimEnd();
    if (text) {
      chunks.push({
        text,
        functionName: currentFunctionName,
      });
    }
    currentLines = [];
    currentFunctionName = null;
  };

  for (const line of lines) {
    const header = detectCodeBlockHeader(line);
    if (header) {
      if (currentLines.length && currentFunctionName !== null) {
        flush();
      }
      currentLines.push(line);
      currentFunctionName = header.name;
    } else {
      currentLines.push(line);
    }
  }

  flush();
  return chunks;
}

// Document chunking operates on paragraphs and aims for mid-sized chunks
// (~900-2400 chars). Larger chunks give the model more context, while
// paragraph boundaries avoid merging completely unrelated sections.
export function chunkDocument(cleanedText, fileName) {
  const paragraphs = splitTextIntoParagraphs(cleanedText);
  if (!paragraphs.length) {
    return [];
  }

  const maxChars = 2400;
  const minChars = 900;
  const texts = buildChunksFromParagraphs(paragraphs, { maxChars, minChars });
  return texts.map((text) => ({ text }));
}

export function chunkOcr(cleanedText, fileName) {
  const lines = cleanedText.split('\n');
  const paragraphs = [];
  let buffer = [];

  const flush = () => {
    if (!buffer.length) return;
    const joined = buffer.join(' ').trim();
    if (joined) {
      paragraphs.push(joined);
    }
    buffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }

    if (!/[A-Za-z0-9]/.test(line)) {
      continue;
    }

    if (line.length <= 2) {
      continue;
    }

    buffer.push(line);
  }

  flush();

  if (!paragraphs.length) {
    return [];
  }

  const maxChars = 2000;
  const minChars = 600;
  const texts = buildChunksFromParagraphs(paragraphs, { maxChars, minChars });
  return texts.map((text) => ({ text }));
}
