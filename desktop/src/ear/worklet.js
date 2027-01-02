// 16 kHz sound in pieces of 1600 samples, 16 bit.
registerProcessor('pieces', class extends AudioWorkletProcessor {
  constructor() { super(); this.piece = new Int16Array(1600); this.at = 0; }

  process(inputs) {
    const sound = inputs[0][0];
    if (!sound) return true;
    for (let i = 0; i < sound.length; i++) {
      this.piece[this.at++] = Math.max(-32768, Math.min(32767, Math.round(sound[i] * 32767)));
      if (this.at === 1600) { this.port.postMessage(this.piece.buffer, [this.piece.buffer]); this.piece = new Int16Array(1600); this.at = 0; }
    }
    return true;
  }
});
