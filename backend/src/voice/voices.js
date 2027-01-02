// P5.2: the English voices of Kokoro-82M that kokoro-js accepts (its own list, copied so the main process does not have to load the
// library to answer a question). test/tts.test.js checks that every id still has its voice file in the installed package.
export const TTS_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const TTS_DTYPE = 'q8';
export const DEFAULT_TTS_VOICE = 'bm_daniel'; // part 5: one voice, British, calm, the clearest of the four (eval/results/voice-choice.json). The others stay in the list behind "Change voice".
export const TTS_SAMPLE_RATE = 24000;

const V = (name, accent, gender) => ({ name, accent, gender });
export const TTS_VOICES = Object.freeze({
  af_heart: V('Heart', 'American', 'female'), af_alloy: V('Alloy', 'American', 'female'), af_aoede: V('Aoede', 'American', 'female'),
  af_bella: V('Bella', 'American', 'female'), af_jessica: V('Jessica', 'American', 'female'), af_kore: V('Kore', 'American', 'female'),
  af_nicole: V('Nicole', 'American', 'female'), af_nova: V('Nova', 'American', 'female'), af_river: V('River', 'American', 'female'),
  af_sarah: V('Sarah', 'American', 'female'), af_sky: V('Sky', 'American', 'female'),
  am_adam: V('Adam', 'American', 'male'), am_echo: V('Echo', 'American', 'male'), am_eric: V('Eric', 'American', 'male'),
  am_fenrir: V('Fenrir', 'American', 'male'), am_liam: V('Liam', 'American', 'male'), am_michael: V('Michael', 'American', 'male'),
  am_onyx: V('Onyx', 'American', 'male'), am_puck: V('Puck', 'American', 'male'), am_santa: V('Santa', 'American', 'male'),
  bf_emma: V('Emma', 'British', 'female'), bf_isabella: V('Isabella', 'British', 'female'), bf_alice: V('Alice', 'British', 'female'),
  bf_lily: V('Lily', 'British', 'female'), bm_george: V('George', 'British', 'male'), bm_lewis: V('Lewis', 'British', 'male'),
  bm_daniel: V('Daniel', 'British', 'male'), bm_fable: V('Fable', 'British', 'male'),
});
export const TTS_VOICE_IDS = Object.freeze(Object.keys(TTS_VOICES));
export const isTtsVoice = (v) => typeof v === 'string' && Object.hasOwn(TTS_VOICES, v);
export const listTtsVoices = () => TTS_VOICE_IDS.map((id) => ({ id, ...TTS_VOICES[id] }));
