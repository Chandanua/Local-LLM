// Part 7, dictate anywhere: the desktop app says when the keys are down and when he lets go; this page has the microphone and turns the sound into words, on this laptop.
import { desktopBridge } from './desktop.js';
import { order } from './ear.js';
import { startPushToTalk, transcribe } from './voice.js';

let now = null; // { id, talk, over }
const say = (m) => desktopBridge()?.dictated(m);

async function open(id) {
  const me = { id, talk: null, over: false }; now = me; order('hold'); // the microphone is needed here: the ear waits
  try {
    const talk = await startPushToTalk(); if (me.over) { talk.cancel(); return; } // he let go before it was open
    me.talk = talk; say({ id, on: true });
  } catch (err) { if (now === me) now = null; order('go'); say({ id, error: err?.name === 'NotAllowedError' ? 'Windows does not let me use the microphone.' : 'I find no microphone.' }); }
}
async function close(id, keep) {
  const me = now; if (!me || me.id !== id) return; now = null; me.over = true;
  if (!keep || !me.talk) { me.talk?.cancel(); order('go'); if (keep) say({ id, text: '' }); return; }
  try { const samples = await me.talk.stop(); order('go'); say({ id, text: samples ? (await transcribe(samples)).text : '' }); } catch (err) { order('go'); say({ id, error: err.message || 'I could not listen.' }); }
}

let begun = false;
export function startDictate() {
  const d = desktopBridge(); if (begun || !d?.onDictate) return; begun = true;
  d.onDictate((m) => { if (m?.go === 'open') open(m.id); else close(m?.id, m?.go === 'stop'); });
}
