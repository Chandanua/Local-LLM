// P2.10 (book 8.7.1, findings M14, M17): what a file really is, decided by its first bytes plus its extension
// (never by the extension alone), the upload allowlist, strict UTF-8 text, and .docx via mammoth.
import mammoth from 'mammoth';

const TEXT_EXT = new Set([
  '.txt', '.md', '.markdown', '.log', '.csv', '.tsv', '.json', '.jsonl', '.yml', '.yaml', '.xml', '.html', '.htm',
  '.css', '.scss', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.py', '.java', '.kt', '.cs', '.cpp', '.cc', '.c',
  '.h', '.hpp', '.go', '.rs', '.rb', '.php', '.swift', '.sql', '.sh', '.bash', '.bat', '.ps1', '.ini', '.cfg',
  '.conf', '.toml', '.properties', '.gradle', '.vue', '.svelte', '.r', '.lua', '.pl', '.dart', '.scala',
]);
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.tif', '.tiff']);
const DOCUMENT_EXT = new Set(['.pdf', '.docx']);

// Known types we cannot read yet, with the reason the user sees.
const OLD_OFFICE = 'Old Office formats (.doc, .ppt, .xls) cannot be read; save the file as .docx or PDF';
const NOT_YET = {
  '.doc': OLD_OFFICE, '.ppt': OLD_OFFICE, '.xls': OLD_OFFICE,
  '.pptx': 'PowerPoint files cannot be read yet; save the slides as PDF',
  '.xlsx': 'Excel files cannot be read yet; save the sheet as CSV',
  '.odt': 'OpenDocument files cannot be read yet; save as .docx or PDF',
  '.ods': 'OpenDocument files cannot be read yet; save the sheet as CSV',
  '.odp': 'OpenDocument files cannot be read yet; save the slides as PDF',
  '.rtf': 'RTF files cannot be read yet; save as .docx, PDF or text',
};
for (const ext of ['.zip', '.rar', '.7z', '.gz', '.tar']) NOT_YET[ext] = 'Archives cannot be read; unpack them and upload the files';
for (const ext of ['.mp3', '.wav', '.mp4', '.mov', '.avi', '.mkv', '.flac', '.ogg']) NOT_YET[ext] = 'Audio and video cannot be read';
for (const ext of ['.exe', '.dll', '.msi', '.bin', '.iso', '.so', '.dylib']) NOT_YET[ext] = 'Programs and disk images cannot be read';

// Files a job can work on although the chat cannot read them (MASTER I 3.5): they are kept as they are.
const WORK_EXT = new Set(['.xlsx', '.pptx', '.odt', '.ods', '.odp', '.rtf', '.zip', '.skill']);
export const onlyForWork = (name) => WORK_EXT.has(extensionOf(name));

export function extensionOf(name) {
  const m = String(name ?? '').toLowerCase().match(/(\.[a-z0-9]+)$/);
  return m ? m[1] : '';
}

// Upload allowlist, checked before a file is read into memory. null = accept, else the warning to show.
// Files without an extension (Dockerfile, Makefile) are accepted and must then pass as UTF-8 text.
export function uploadVerdict(name) {
  const ext = extensionOf(name);
  if (!ext || WORK_EXT.has(ext) || TEXT_EXT.has(ext) || IMAGE_EXT.has(ext) || DOCUMENT_EXT.has(ext)) return null;
  return NOT_YET[ext] ?? `This file type (${ext}) is not supported`;
}

const startsWith = (buf, bytes) => bytes.every((b, i) => buf[i] === b);

// The container format from the first bytes.
export function sniff(buffer) {
  const b = buffer ?? Buffer.alloc(0);
  if (startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'; // %PDF-
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) return 'zip'; // docx, pptx, xlsx, odt, zip
  if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'ole'; // doc, ppt, xls
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return 'image'; // PNG
  if (startsWith(b, [0xff, 0xd8, 0xff])) return 'image'; // JPEG
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return 'image'; // GIF
  if (startsWith(b, [0x42, 0x4d]) && b.length > 26) return 'image'; // BMP
  if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a])) return 'image'; // TIFF
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image';
  return null;
}

// { type: 'pdf' | 'docx' | 'image' | 'text' } or { status: 'unsupported' | 'failed', warning }.
export function detectType(buffer, name) {
  const magic = sniff(buffer);
  const ext = extensionOf(name);
  if (magic === 'pdf') return { type: 'pdf' };
  if (magic === 'image') return { type: 'image' };
  if (magic === 'zip') {
    if (ext === '.docx') return { type: 'docx' };
    return { status: 'unsupported', warning: NOT_YET[ext] ?? 'This is a ZIP archive or an Office file that cannot be read yet' };
  }
  if (magic === 'ole') return { status: 'unsupported', warning: NOT_YET[ext] ?? OLD_OFFICE };
  if (DOCUMENT_EXT.has(ext) || IMAGE_EXT.has(ext)) {
    return { status: 'failed', warning: `The content does not match the ${ext} extension (damaged or renamed file)` };
  }
  if (NOT_YET[ext]) return { status: 'unsupported', warning: NOT_YET[ext] };
  return { type: 'text' };
}

// Text must be valid UTF-8 (or UTF-16 with its byte-order mark); anything else is reported, never indexed as
// mojibake (M17).
export function decodeText(buffer) {
  let text;
  if (buffer[0] === 0xff && buffer[1] === 0xfe) {
    text = buffer.subarray(2).toString('utf16le'); // Windows "Unicode" text files
  } else {
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(buffer);
    } catch {
      return { status: 'unsupported', warning: 'This file is not UTF-8 text; save it as UTF-8 and upload again' };
    }
  }
  const sample = text.slice(0, 8000);
  // eslint-disable-next-line no-control-regex -- counting control characters is the point here
  const control = (sample.match(/[\x00-\x08\x0E-\x1F]/g) ?? []).length;
  if (sample.includes('\u0000') || control > sample.length * 0.05) {
    return { status: 'unsupported', warning: 'This looks like a binary file, not text' };
  }
  return { text };
}

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEntity = (m, body) => {
  if (body[0] === '#') {
    const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : m;
  }
  return ENTITY[body.toLowerCase()] ?? m;
};

// mammoth's HTML -> plain text that keeps headings as "# ..." lines, so the chunker can group sections.
export function htmlToText(html) {
  return String(html ?? '')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n\n${'#'.repeat(Number(n))} ${t}\n\n`)
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<\/?(p|li|tr|table|ul|ol|blockquote)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decodeEntity)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// .docx -> text with headings. Throws on a damaged file (the caller reports it as failed).
export async function docxToText(buffer) {
  const { value } = await mammoth.convertToHtml({ buffer });
  return htmlToText(value);
}
