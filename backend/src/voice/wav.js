// P5.1: the audio that reaches /api/stt. whisper-server reads 16 kHz, 16-bit PCM WAV (no ffmpeg here), so anything else is
// refused with a clear message instead of being forwarded and failing inside the server.
export const MAX_AUDIO_SECONDS = 60;
export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

// -> { ok: true, rate, channels, bits, durationMs } or { ok: false, error }
export function parseWav(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) return { ok: false, error: 'not a WAV file (too short)' };
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return { ok: false, error: 'not a WAV file (no RIFF/WAVE header)' };
  let pos = 12;
  let fmt = null;
  let dataBytes = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    let size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ' && body + 16 <= buf.length) {
      fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    } else if (id === 'data') {
      if (size > buf.length - body) size = buf.length - body; // a streamed file may state a size that is too large
      dataBytes = size;
      break;
    }
    pos = body + size + (size % 2);
  }
  if (!fmt) return { ok: false, error: 'WAV has no fmt chunk' };
  if (dataBytes === null) return { ok: false, error: 'WAV has no data chunk' };
  if (fmt.format !== 1) return { ok: false, error: 'WAV must be PCM (uncompressed)' };
  if (fmt.rate !== 16000 || fmt.bits !== 16 || fmt.channels !== 1) {
    return { ok: false, error: `WAV must be 16 kHz, 16-bit, mono (this one is ${fmt.rate} Hz, ${fmt.bits}-bit, ${fmt.channels} channel${fmt.channels === 1 ? '' : 's'})` };
  }
  const durationMs = Math.round((dataBytes / 2 / fmt.rate) * 1000);
  if (durationMs > MAX_AUDIO_SECONDS * 1000) return { ok: false, error: `audio is longer than ${MAX_AUDIO_SECONDS} seconds` };
  if (durationMs < 100) return { ok: false, error: 'audio is shorter than 0.1 seconds' };
  return { ok: true, rate: fmt.rate, channels: fmt.channels, bits: fmt.bits, durationMs };
}

// The same WAV with ms of silence in front (16-bit PCM). Anything it cannot read comes back unchanged.
export function withSilence(wav, ms) {
  const at = wav.indexOf('data', 12, 'ascii');
  if (at < 0 || wav.length < at + 8 || wav.toString('ascii', 0, 4) !== 'RIFF') return wav;
  const fmt = wav.indexOf('fmt ', 12, 'ascii');
  const bytesPerSecond = wav.readUInt32LE(fmt + 16);
  const frame = wav.readUInt16LE(fmt + 20);
  const quiet = Buffer.alloc(Math.round((bytesPerSecond * ms) / 1000 / frame) * frame);
  const out = Buffer.concat([wav.subarray(0, at + 8), quiet, wav.subarray(at + 8)]);
  out.writeUInt32LE(out.length - 8, 4);
  out.writeUInt32LE(wav.length - at - 8 + quiet.length, at + 4);
  return out;
}

// 16-bit mono PCM -> WAV (used by tests and by the voice eval to make small clips).
export function makeWav(samples, rate = 16000) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s))), i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'ascii'); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8, 'ascii');
  head.write('fmt ', 12, 'ascii'); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36, 'ascii'); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
