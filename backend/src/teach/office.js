// Word, PowerPoint and Excel files that somebody else, or a program of somebody else, made: what would they do when he opens them? Read by code, nothing is run.
import { LIMITS, readZip } from './zip.js';

export const SHUT = 'it cannot be opened'; export const AWAY_FROM = 'it gets something from elsewhere when it is opened'; const PROGRAM_IN = 'a program or another file sits inside it';
const letters = (data) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return null; } };
const plain = (data) => { const t = letters(data); return t === null || t.includes('\0') ? null : t.replace(/&#(?:x([0-9a-f]{1,6})|(\d{1,7}));/gi, (_, h, d) => { const n = h ? parseInt(h, 16) : Number(d); return n <= 0x10ffff ? String.fromCodePoint(n) : ''; }); };

// Every search below walks a file once: none may begin again from each "<", or a small file could keep him busy for hours. What a link IS counts, not what the file is called.
const LINK = /<(?:[\w.-]{1,40}:)?Relationship\s(?:[^<>"']|"[^"<]*"|'[^'<]*'){0,3000}>/g; const LINKS = /<(?:[\w.-]{1,40}:)?Relationship\s/g;
const PARTS = /(?:^|\/)(?:vbaProject|vbaProjectSignature|oleObject|package|externalLink\w*|externalReference|connections|queryTable|control|activeX\w*|attachedToolbars|extensibility|keyMapCustomizations|wordVbaData)$/i; // the last word of the Type of a link
const FIELD = /<(?:[\w.-]{1,40}:)?instrText\b[^<>]*>([^<]*)/g; const SIMPLE = /\s(?:[\w.-]{1,40}:)?instr\s{0,9}=\s{0,9}(?:"([^"<]*)|'([^'<]*))/g; const SUM = /<(?:[\w.-]{1,40}:)?(?:f|definedName|formula\d?)(?=[\s>])[^<>]*>([^<]*)/g;
const FETCHES = /DDE(?:AUTO)?\b|INCLUDE(?:TEXT|PICTURE)|WEBSERVICE|\bRTD\b|\|[^!|]{0,200}!/i;
const naked = (xml) => xml.replace(/<!--[\s\S]*?(?:-->|$)/g, '').replace(/<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)/g, (_, x) => x.replaceAll('<', ' ')); // without remarks; what stood in CDATA is plain text
// limits: how big it may be to be looked at. -> null or what is wrong, in words for him
// A file he is about to get: 'away' = it goes to another computer or starts something when he opens it, 'odd' = a macro, or it cannot be looked at, else null. Links of his own to files on this PC are no fault.
export const onOpening = (data) => { const why = officeFault(data, { ...LIMITS, entries: 20_000, one: 100 * 1024 * 1024, all: 200 * 1024 * 1024 }, true); return why === AWAY_FROM ? 'away' : why ? 'odd' : null; };
const ON_THIS_PC = /^(?:file:\/\/\/(?![\\/])|[a-z]:[\\/]|(?![\\/]{2})[^:|]*$)/i;
export function officeFault(data, limits = LIMITS, his = false) { // a Word, PowerPoint or Excel file is a zip with programs, links and other files in it
  let inside = null; let parts; try { parts = readZip(data, limits, { names: false }); } catch { return SHUT; } if (!parts.some((p) => p.name === '[Content_Types].xml')) return SHUT;
  if (parts.some((p) => /vbaProject|activeX|(?:^|\/)embeddings\/|externalLink|connections\.xml|customUI/i.test(p.name) || (/\.bin$/i.test(p.name) && !/printerSettings\d*\.bin$/i.test(p.name)))) { if (!his) return PROGRAM_IN; if (parts.some((p) => /vbaProject|activeX|customUI/i.test(p.name))) inside = PROGRAM_IN; }
  for (const p of parts.filter((x) => /\.(?:rels|xml)$/i.test(x.name))) {
    const raw = plain(p.data); if (raw === null) return SHUT; const xml = naked(raw); if (/<!(?:DOCTYPE|ENTITY)/i.test(xml)) return SHUT;
    if (/\.rels$/i.test(p.name)) {
      const all = xml.match(LINK) ?? []; if (all.length !== (xml.match(LINKS) ?? []).length) return SHUT;
      for (const tag of all) { const at = (k) => new RegExp(`\\s${k}\\s{0,9}=\\s{0,9}(?:"([^"]*)"|'([^']*)')`).exec(tag)?.slice(1).find((v) => v !== undefined) ?? ''; if (/external/i.test(at('TargetMode')) && !(/\/hyperlink$/.test(at('Type')) && /^(?:https?:|mailto:|#)/i.test(at('Target'))) && !(his && ON_THIS_PC.test(at('Target')))) return AWAY_FROM; if (PARTS.test(at('Type'))) { if (!his) return PROGRAM_IN; if (/vbaProject|control|activeX|customiz/i.test(at('Type').split('/').at(-1))) inside = PROGRAM_IN; } }
      continue;
    }
    if (p.name === '[Content_Types].xml' && /macroEnabled|vbaProject|oleObject|activeX/i.test(xml)) { if (!his) return PROGRAM_IN; if (!/oleObject/i.test(xml) || /macroEnabled|vbaProject|activeX/i.test(xml)) inside = PROGRAM_IN; }
    if (FETCHES.test([...xml.matchAll(FIELD)].map((m) => m[1]).join('')) || [...xml.matchAll(SIMPLE)].some((m) => FETCHES.test(m[1] ?? m[2])) || [...xml.matchAll(SUM)].some((m) => FETCHES.test(m[1]))) return AWAY_FROM;
  }
  return inside;
}
