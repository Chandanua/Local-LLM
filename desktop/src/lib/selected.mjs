// Part 7, help with selected text: he marks text in any app and presses the keys; a small window shows it with four buttons. The text is read only at that moment, never by itself.
// First the app is asked what is marked (UI Automation). An app that cannot tell gets Ctrl+Insert, and what lay on the clipboard is put back. A password field is never read.
import { createHash } from 'node:crypto';

export const SELECT_KEYS = ['Control+Alt+S', 'F9', ''];
const CAN_PUT_BACK = new Set(['text/plain', 'text/html', 'text/rtf', 'image/png']);
// Password managers put these beside what must not be kept (the history of Win + V, the cloud). Electron cannot write them back, so such a clipboard is left alone.
const DO_NOT_KEEP = ['ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard', 'Clipboard Viewer Ignore'];
const MOST = 20_000; // letters for the window; the help itself takes less and says so
const WHY = { password: 'This is a password field. I do not read those.', nothing: 'Mark some text first, then press the keys.', files: 'I cannot see the marked text in this app. Copy it with Ctrl + C, and press the keys again.' };

// What lies on the clipboard, and the way to put it back. null: something is there that we could not put back (files, for example).
export function keepClipboard(clipboard) {
  const have = clipboard.availableFormats(); if (have.some((f) => !CAN_PUT_BACK.has(f)) || DO_NOT_KEEP.some((f) => clipboard.has?.(f))) return null; if (!have.length) return () => clipboard.clear();
  const old = { text: clipboard.readText() }; if (have.includes('text/html')) old.html = clipboard.readHTML(); if (have.includes('text/rtf')) old.rtf = clipboard.readRTF(); if (have.includes('image/png')) old.image = clipboard.readImage(); return () => clipboard.write(old);
}

// show({ text, why }) opens the small window; say(words | null) = the capsule while the helper starts
export function createSelected({ hands, clipboard, show, say = () => {}, log = () => {}, slowMs = 350 }) {
  let busy = false; let seen = ''; // what lay on the clipboard when we asked him to copy the text himself (only its fingerprint)
  const print = (t) => createHash('sha256').update(t).digest('hex');
  async function read() {
    const a = await hands.selected(); if (a.is === 'text') return { text: a.text }; if (a.is === 'password') return { why: WHY.password }; if (!a.win) return { why: WHY.nothing };
    const back = keepClipboard(clipboard); if (!back) { seen = print(''); return { why: WHY.files }; } const before = clipboard.readText(); const done = await hands.copy(a.win);
    if (done === 'copied') { const text = clipboard.readText(); back(); if (text.trim()) return { text }; } if (done === 'password') return { why: WHY.password };
    if (seen && before.trim() && print(before) !== seen) return { text: before }; seen = print(before); return { why: `${WHY.nothing} If it is marked already, copy it with Ctrl + C and press the keys again.` };
  }
  return {
    busy: () => busy,
    async press() {
      if (busy) return; busy = true; const slow = setTimeout(() => say({ mode: 'think', label: 'One moment', heard: '', spoken: '' }), slowMs);
      try { const out = await read(); if (out.text) seen = ''; show({ text: (out.text ?? '').slice(0, 2 * MOST).replace(/\r\n?/g, '\n').trim().slice(0, MOST), why: out.why ?? '' }); } catch (err) { log(`selected text: ${err.message}`); show({ text: '', why: 'I could not read the marked text.' }); } finally { clearTimeout(slow); say(null); busy = false; }
    },
  };
}
