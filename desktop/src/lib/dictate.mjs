// Part 7, dictate anywhere: he holds the keys and speaks, and the words appear in the app he is using. The microphone is open only while the keys are down.
// Never in a password field: looked at before the microphone opens, and again before the words are written. Who cannot be asked counts as no.
export const DICTATE_KEYS = ['Control+Alt+D', 'F8', ''];
export const MOST_MS = 55_000; // the backend takes up to 60 seconds
const SHORT_MS = 300;

// one line, no keys hidden in it: a line break would send a message in many apps
export const oneLine = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
const WHY = { password: 'Not in a password field.', none: 'Click into a text field first. Then hold the keys and speak.', unknown: 'I cannot see what this field is, so I write nothing there.' };
const NOT = { ...WHY, moved: 'You went to another window, so I did not write it.', keys: 'A key was still down, so I did not write it.', blocked: 'Windows does not let me write in this app.', part: 'I could write only a part of it.', failed: 'I could not write it.' };

// hands: see hands.mjs. page.open() -> { on, stop(), cancel() }: on fulfils when the microphone is open, stop() -> the words.
// show(words | null): the light with the capsule. lost(text, why): words that were not written, so that he still has them.
export function createDictate({ hands, page, show, lost, muted = () => false, keys, now = Date.now, log = () => {}, wait = (ms) => new Promise((r) => { setTimeout(r, ms); }) }) {
  let busy = false; let up = null; // up: he has let go
  const line = (label, more = {}) => show({ mode: 'listen', label, heard: '', spoken: '', bad: false, ...more });
  const tell = async (text) => { line('', { spoken: text, bad: true }); await wait(3500); show(null); };
  async function one() {
    if (muted()) return tell('The microphone is muted.');
    const began = now(); up = hands.held(keys(), MOST_MS); const at = await hands.look(); if (at.is !== 'field') return tell(WHY[at.is] ?? WHY.unknown);
    const talk = page.open(); let end; let open = false;
    try {
      await Promise.race([talk.on.then(() => { open = true; line('Listening'); }), up]); end = await up;
      if (!open || now() - began < SHORT_MS) { talk.cancel(); return tell(now() - began < SHORT_MS ? 'Hold the keys while you speak.' : 'I was not ready yet. Speak when you see the light.'); }
      show({ mode: 'think', label: 'Writing', heard: '', spoken: '', bad: false }); const text = oneLine(await talk.stop()); if (!text) return tell('I heard nothing.');
      const done = await hands.type(at.win, `${text} `); if (done !== 'typed') { show(null); return lost(text, NOT[done] ?? NOT.failed); }
      if (end === 'long') return tell('That was the longest I can take at once. Hold the keys again to go on.');
      return show(null);
    } catch (err) { talk.cancel(); log(`dictation: ${err.message}`); return tell(err.message || 'I could not listen.'); }
  }
  // pressed again while it works (a held key repeats): nothing
  return { busy: () => busy, async press() { if (busy) return; busy = true; up = null; try { await one(); await up; } finally { busy = false; } } };
}

// The microphone belongs to the chat page. send({ id, go: 'open' | 'stop' | 'cancel' }) tells it what to do, heard(m) takes its word: { id, on: true }, { id, text } or { id, error }.
export function createDictatePage({ send, mostMs = 30_000 }) {
  let n = 0; let current = null;
  return {
    heard(m) { const me = current; if (!me || m?.id !== me.id) return; if (m.on === true) me.on(); else if (typeof m.text === 'string') me.end({ text: m.text.slice(0, 4000) }); else me.fail(new Error(typeof m.error === 'string' && m.error ? m.error.slice(0, 200) : 'I could not listen.')); },
    open() {
      n += 1; const me = { id: n }; current = me; const isOn = new Promise((r) => { me.on = r; }); const done = new Promise((resolve, reject) => { me.end = resolve; me.fail = reject; }); done.catch(() => {});
      const on = Promise.race([isOn, done.then(() => {})]); on.catch(() => {}); send({ id: me.id, go: 'open' });
      return {
        on, cancel() { if (current === me) { current = null; send({ id: me.id, go: 'cancel' }); } },
        async stop() { send({ id: me.id, go: 'stop' }); const late = setTimeout(() => me.fail(new Error('That took too long.')), mostMs); try { return (await done).text; } finally { clearTimeout(late); if (current === me) current = null; } },
      };
    },
  };
}
