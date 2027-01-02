// Part 5: the microphone for the word "Jarvis". A page nobody sees: it opens the microphone and hands 0.1 s pieces (16 kHz, 16 bit) to the desktop app. It keeps nothing.
// When the app closes this page, the microphone is free: that is what Mute does.
const WANT = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
let open = null; // { ctx, stream }

function shut() {
  const o = open;
  open = null;
  if (!o) return;
  for (const t of o.stream.getTracks()) { t.onended = null; t.stop(); }
  o.ctx.close().catch(() => {});
}

async function listen() {
  shut();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: WANT });
    const ctx = new AudioContext({ sampleRate: 16000, sinkId: { type: 'none' } }); // no sound comes out of this page
    open = { ctx, stream };
    await ctx.audioWorklet.addModule('worklet.js');
    const node = new AudioWorkletNode(ctx, 'pieces', { numberOfInputs: 1, numberOfOutputs: 1 });
    node.port.onmessage = (e) => window.ear.sound(e.data);
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination);
    stream.getAudioTracks()[0].onended = () => again('no-microphone'); // pulled out
    await ctx.resume();
    window.ear.state('on');
  } catch (err) {
    stream?.getTracks().forEach((t) => t.stop());
    again(err?.name === 'NotAllowedError' ? 'blocked' : 'no-microphone');
  }
}

let timer = null;
function again(why) { // tried again every 10 seconds, and at once when a microphone is plugged in
  shut();
  window.ear.state(why);
  clearTimeout(timer);
  timer = setTimeout(listen, 10000);
}
navigator.mediaDevices.addEventListener('devicechange', () => { if (!open) { clearTimeout(timer); listen(); } });
listen();
