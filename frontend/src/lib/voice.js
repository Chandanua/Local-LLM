/* global AudioContext, OfflineAudioContext, MediaRecorder */
// P5.1: voice in. Push-to-talk records while a button or the Space key is held; hands-free uses the Silero voice activity
// detector (in this browser, no network) to cut one segment per sentence. Both end as a 16 kHz mono WAV posted to /api/stt.
import { readApiError } from './apiError.js';
import { encodeWav16k } from './wav.js';

const SILENCE_MS = 400; // hands-free: a segment ends after this much silence
const FRAME_MS = 32; // Silero v5 works on 512 samples at 16 kHz

// name: the words began with "Jarvis" (the answer then says with `named` whether that is true, and its text comes without the name)
export async function transcribe(samples16k, { signal, name = false } = {}) {
  const form = new FormData();
  form.append('audio', new Blob([encodeWav16k(samples16k)], { type: 'audio/wav' }), 'speech.wav');
  const res = await fetch(name ? '/api/stt?name=1' : '/api/stt', { method: 'POST', body: form, signal });
  if (!res.ok) throw new Error((await readApiError(res)).message);
  return res.json(); // { text, ms, audioMs, named?, maybe? }
}

const MIC = { audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } };

// Any decoded recording -> mono 16 kHz samples (the browser's resampler does the work).
async function to16kMono(arrayBuffer) {
  const decoder = new AudioContext();
  try {
    const decoded = await decoder.decodeAudioData(arrayBuffer);
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 16000)), 16000);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0);
  } finally {
    decoder.close();
  }
}

// Push-to-talk. -> { stop(): Promise<Float32Array | null> } (null = nothing was recorded). Throws if the microphone is refused.
export async function startPushToTalk() {
  const stream = await navigator.mediaDevices.getUserMedia(MIC);
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.start();
  const release = () => stream.getTracks().forEach((t) => t.stop());
  return {
    stop: () => new Promise((resolve, reject) => {
      recorder.onstop = async () => {
        release();
        try { resolve(chunks.length ? await to16kMono(await new Blob(chunks).arrayBuffer()) : null); } catch (err) { reject(err); }
      };
      if (recorder.state === 'inactive') { release(); resolve(null); } else recorder.stop();
    }),
    cancel: () => { try { recorder.onstop = null; if (recorder.state !== 'inactive') recorder.stop(); } finally { release(); } },
  };
}

// "Teach Jarvis my voice": the microphone stays open for the whole lesson. one({ ms }) records that long; without ms it ends by itself one second after he has finished,
// at the latest after 12 seconds. end() ends the running piece now, close() lets go of the microphone.
export async function startLesson() {
  const stream = await navigator.mediaDevices.getUserMedia(MIC);
  const ctx = new AudioContext(); const meter = ctx.createAnalyser(); meter.fftSize = 2048; ctx.createMediaStreamSource(stream).connect(meter);
  const wave = new Float32Array(meter.fftSize); const loud = () => { meter.getFloatTimeDomainData(wave); let sum = 0; for (const v of wave) sum += v * v; return Math.sqrt(sum / wave.length); };
  let now = null; // { recorder, tick }
  const end = () => { if (!now) return; clearInterval(now.tick); if (now.recorder.state !== 'inactive') now.recorder.stop(); now = null; };
  return {
    end,
    one({ ms = 0, onLevel } = {}) {
      end();
      return new Promise((resolve) => {
        const recorder = new MediaRecorder(stream); const chunks = []; const begun = performance.now(); let spoke = 0; let last = begun; let floor = 1;
        const tick = setInterval(() => {
          const t = performance.now(); const v = loud(); floor = Math.min(floor * 1.01, Math.max(v, 0.001)); onLevel?.(v);
          if (v > Math.max(0.006, floor * 3)) { spoke += 1; last = t; }
          if (ms ? t - begun >= ms : (spoke >= 4 && t - last >= 1000) || t - begun >= 12000) end();
        }, 50);
        recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = async () => { if (!chunks.length) return resolve(null); try { return resolve(await to16kMono(await new Blob(chunks).arrayBuffer())); } catch { return resolve(null); } }; // "Done" pressed at once leaves a piece that cannot be read: nothing was said
        recorder.start(); now = { recorder, tick };
      });
    },
    close() { end(); stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); },
  };
}

// Hands-free: speech starts a segment, 400 ms of silence ends it. -> { stop() }
// P5.3: the returned setThresholds({ positiveSpeechThreshold, negativeSpeechThreshold }) makes the detector harder or easier to trigger while the
// speaker plays (echo guard).
export async function startHandsFree({ onSpeechStart, onSegment, onMisfire }) {
  const { MicVAD } = await import('@ricky0123/vad-web');
  const vad = await MicVAD.new({
    model: 'v5',
    baseAssetPath: '/vad/',
    onnxWASMBasePath: '/vad/',
    redemptionFrames: Math.round(SILENCE_MS / FRAME_MS),
    getStream: () => navigator.mediaDevices.getUserMedia(MIC),
    onSpeechStart,
    onSpeechEnd: onSegment,
    onVADMisfire: onMisfire,
  });
  await vad.start();
  return { stop: () => vad.destroy(), setThresholds: (t) => vad.setOptions(t) };
}
