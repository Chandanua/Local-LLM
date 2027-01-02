// The sound of a lecture, in pieces of a tenth of a second (1600 samples at 16 kHz, 16 bit).
/* global registerProcessor, AudioWorkletProcessor */
registerProcessor('lecture', class extends AudioWorkletProcessor {
  constructor() { super(); this.piece = new Int16Array(1600); this.at = 0; }

  process(inputs) {
    const sound = inputs[0][0];
    if (!sound) return true;
    for (let i = 0; i < sound.length; i += 1) {
      this.piece[this.at] = Math.max(-32768, Math.min(32767, Math.round(sound[i] * 32767))); this.at += 1;
      if (this.at === 1600) { this.port.postMessage(this.piece, [this.piece.buffer]); this.piece = new Int16Array(1600); this.at = 0; }
    }
    return true;
  }
});
