// Part 7, lecture notes: the recorder. It lives here and not in the page, so the recording goes on while he looks at something else.
// The sound goes to Jarvis on this laptop in pieces of about half a minute, cut where it is quiet. A piece that does not arrive waits here and is sent again.
/* global AudioContext, AudioWorkletNode */
import { readApiError } from './apiError.js';
import { ear, mutedNow, order } from './ear.js';
import { call, createStore } from './store.js';
import { encodeWav16k } from './wav.js';

export const MOST_S = 4 * 3600; // one lecture
const SOONEST = 200; const LATEST = 280; // tenths of a second: where a piece may end
export const recorder = createStore({ on: false, id: '', seconds: 0, loud: 0, keep: false, waiting: 0, problem: '' });
export const useRecorder = recorder.use;
let now = null; // { id, n, from, sound: [Int16Array], stream, ctx, queue, sending, over }

const level = (a) => { let sum = 0; for (let i = 0; i < a.length; i += 4) sum += a[i] * a[i]; return Math.sqrt(sum / (a.length / 4)) / 32768; };
function cut(me, all = false) {
  let end = me.sound.length; if (!end) return;
  if (!all) { let quiet = Infinity; for (let i = SOONEST; i < me.sound.length; i += 1) { const l = level(me.sound[i]); if (l <= quiet) { quiet = l; end = i + 1; } } }
  const part = me.sound.splice(0, end); const samples = new Float32Array(part.length * 1600); part.forEach((p, i) => { for (let j = 0; j < 1600; j += 1) samples[i * 1600 + j] = p[j] / 32768; });
  me.queue.push({ n: me.n, at: me.from / 10, wav: encodeWav16k(samples) }); me.n += 1; me.from += end; send(me);
}
function send(me) {
  me.sending ??= (async () => {
    while (me.queue.length) {
      const p = me.queue[0]; let left = '';
      try {
        const form = new FormData(); form.append('audio', new Blob([p.wav], { type: 'audio/wav' }), 'piece.wav'); const res = await fetch(`/api/lectures/${me.id}/piece?n=${p.n}&at=${p.at}`, { method: 'POST', body: form });
        if (res.ok) me.queue.shift(); else if ([400, 404, 409].includes(res.status)) { left = (await readApiError(res)).message; me.queue.length = 0; } else left = 'again';
      } catch { left = 'again'; }
      if (now === me) recorder.set({ waiting: me.queue.length, problem: left === 'again' ? 'Jarvis does not answer right now. I keep the recording and send it again.' : left });
      if (left && left !== 'again') { if (now === me) stopRecording(); break; } if (left) await new Promise((r) => { setTimeout(r, 3000); });
    }
  })().finally(() => { me.sending = null; });
  return me.sending;
}

export async function startRecording() {
  if (now || mutedNow()) return false; const me = { id: '', n: 0, from: 0, sound: [], queue: [], sending: null, over: false }; now = me; order('hold'); // the ear needs the microphone as little as he needs to be woken in a lecture
  try {
    me.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); // (a teacher far away sounds like noise to the filter)
    me.ctx = new AudioContext({ sampleRate: 16000 }); await me.ctx.audioWorklet.addModule('/lecture-worklet.js'); me.id = (await call('/api/lectures', 'POST')).id;
    const node = new AudioWorkletNode(me.ctx, 'lecture', { numberOfOutputs: 0 }); let tenths = 0;
    node.port.onmessage = ({ data }) => {
      if (me.over) return; me.sound.push(data); tenths += 1; if (me.sound.length >= LATEST) { order('hold'); cut(me); }
      if (tenths % 2 === 0) recorder.set({ seconds: Math.floor(tenths / 10), loud: Math.min(1, level(data) * 12) }); if (ear.get().muted || tenths >= MOST_S * 10) stopRecording();
    };
    me.ctx.createMediaStreamSource(me.stream).connect(node); me.stream.getTracks().forEach((t) => { t.onended = () => { if (!me.over) stopRecording(); }; });
    recorder.set({ on: true, id: me.id, seconds: 0, loud: 0, keep: false, waiting: 0, problem: '' }); return true;
  } catch (err) { now = null; letGo(me); recorder.set({ on: false, problem: err?.name === 'NotAllowedError' ? 'Windows does not let me use the microphone. Allow it in Windows Settings, Privacy, Microphone.' : err?.name === 'NotFoundError' ? 'I find no microphone.' : err.message }); return false; }
}
function letGo(me) { me.over = true; me.stream?.getTracks().forEach((t) => t.stop()); me.ctx?.close().catch(() => {}); order('go'); }
// Gives the id of the lecture when everything has arrived.
export async function stopRecording() {
  const me = now; if (!me?.id) return ''; now = null; const { keep } = recorder.get(); letGo(me); recorder.set({ on: false, id: '', loud: 0 }); cut(me, true); await send(me);
  await call(`/api/lectures/${me.id}/end`, 'POST', { keep }).catch((e) => recorder.set({ problem: e.message })); return me.id;
}
export const keepRecording = (keep) => recorder.set({ keep });
export const clock = (s) => `${s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
