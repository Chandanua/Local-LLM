// P5.3: the rules of a voice conversation, without any browser objects, so they can be tested (book 8.11.4).
//
// Three states: listening (the microphone waits for you), thinking (you spoke, the answer is not talking yet) and speaking (sound is
// coming out). One event matters most: the voice detector says you started to speak.
//   speaking -> stop the sound, stop the answer being written, mark the reply interrupted, listen.
//   thinking -> stop the request that has no answer yet, listen.
// The microphone also hears the speaker. So while sound plays the detector is made harder to trigger, and its first 200 ms of
// playback are ignored altogether; a segment that started while ignored is dropped, never sent to speech to text.

export const ECHO_IGNORE_MS = 200;
// The detector's normal sensitivity (the library's own defaults) and the stricter one used while sound plays.
export const NORMAL_THRESHOLDS = Object.freeze({ positiveSpeechThreshold: 0.3, negativeSpeechThreshold: 0.25 });
export const SPEAKING_THRESHOLDS = Object.freeze({ positiveSpeechThreshold: 0.75, negativeSpeechThreshold: 0.6 });
// A spoken yes or no resolves an approval only when speech to text was this sure (e^mean logprob) and heard speech, not noise.
export const MIN_CONFIDENCE = 0.6;
export const MAX_NO_SPEECH = 0.5;

// 'off' (voice mode is not on) | 'speaking' | 'thinking' | 'listening'
export function conversationState({ handsFree, speaking, busy, transcribing }) {
  if (!handsFree) return 'off';
  if (speaking) return 'speaking';
  if (busy || transcribing) return 'thinking';
  return 'listening';
}

// What a "speech started" event means right now. -> { action: 'listen' | 'ignore' | 'barge', effects: [...] }
//   effects, in this order: stopAudio, abortStream (the same controller as the Stop button), markInterrupted (a reply that had begun), abortRequest.
export function onSpeechStart({ state, now, playbackStartedAt, replyStarted = false }) {
  if (state === 'speaking') {
    if (playbackStartedAt != null && now - playbackStartedAt < ECHO_IGNORE_MS) return { action: 'ignore', effects: [] };
    return { action: 'barge', effects: ['stopAudio', 'abortStream', ...(replyStarted ? ['markInterrupted'] : [])] };
  }
  if (state === 'thinking') return { action: 'barge', effects: ['abortRequest'] };
  return { action: 'listen', effects: [] };
}

// Only the plain words matter, so "Yes." "yes!" and "Don't" all compare the same.
const plain = (text) => String(text ?? '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

const STOP = new Set([
  'stop', 'stop it', 'stop that', 'stop talking', 'stop please', 'please stop', 'cancel', 'cancel that', 'cancel it', 'cancel please',
  'be quiet', 'quiet', 'never mind', 'nevermind', 'enough', 'thats enough', 'shut up', 'hold on', 'wait',
]);
const YES = new Set([
  'yes', 'yes please', 'yes do it', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'o k', 'go ahead', 'do it', 'please do', 'approve',
  'approved', 'allow', 'allow it', 'correct', 'affirmative', 'sounds good', 'go for it', 'yes go ahead', 'sure go ahead',
]);
const NO = new Set([
  'no', 'nope', 'nah', 'dont', 'do not', 'dont do it', 'do not do it', 'deny', 'denied', 'decline', 'negative', 'no thanks', 'no thank you',
  'no dont', 'no do not', 'absolutely not', 'not now',
]);

// "Stop everything" (MASTER I 2.5): every answer and job, and Control goes to Tight. Same words as backend/src/permissions/stop-words.js.
const EVERYTHING = /^(?:stop (?:everything|it all|all|all of it|all jobs|everything (?:you are|youre) doing)|everything stop|emergency stop)$/;
const called = (words) => words.replace(/^(?:(?:hey|ok|okay) )?jarvis /, '');
export const saysStopEverything = (text) => EVERYTHING.test(called(plain(text)).replace(/^please /, '').replace(/(?: (?:please|now|right now|at once|jarvis))+$/, ''));

// "Stop, make it shorter." -> stop, and "make it shorter" is the next thing to say. The comma (or another mark) right after the stop word
// is required: "stop the docker container" is a request, not an interruption.
const STOP_THEN = /^\s*(stop|cancel|wait|hold on)(\s+(it|that|please))?\s*[,.;:!?-]+\s*(\S[\s\S]*)$/i;
// Speech to text often leaves the comma out ("Stop make it shorter"). Without a mark, the stop word only splits off when what follows is plainly
// an instruction about the reply, so "stop the docker container" is still a request.
const STOP_THEN_PLAIN = /^\s*(stop|cancel)(\s+(it|that|please))?\s+((?:make|be|keep|say|try|give|speak|talk|but|and|now|can|could|tell|explain|summari[sz]e|repeat|shorter|simpler|slower|faster|shorten)\b[\s\S]*)$/i;

// text: a transcript; meta: { confidence, noSpeechProb } as /api/stt sent them. -> { kind, rest?, trusted? }
//   kind 'stop_everything': every answer and every job.
//   kind 'stop'   : cancel the current reply or run. rest = what was said after it (may be empty).
//   kind 'yes' | 'no' : only meaningful while an approval waits. trusted = speech to text was sure enough to act on it.
//   kind 'message': everything else.
export function classifyUtterance(text, { confidence = null, noSpeechProb = null } = {}) {
  const raw = String(text ?? '').trim();
  const words = called(plain(raw)); // "Jarvis, yes"
  if (!words) return { kind: 'message' };
  if (saysStopEverything(raw)) return { kind: 'stop_everything' };
  if (STOP.has(words)) return { kind: 'stop', rest: '' };
  const m = STOP_THEN.exec(raw) ?? STOP_THEN_PLAIN.exec(raw);
  if (m && STOP.has(plain(m[1] + (m[2] ?? '')))) {
    const rest = m[4].trim();
    return plain(rest) ? { kind: 'stop', rest } : { kind: 'stop', rest: '' };
  }
  const trusted = Number.isFinite(confidence) && confidence >= MIN_CONFIDENCE && (noSpeechProb == null || noSpeechProb < MAX_NO_SPEECH);
  if (YES.has(words)) return { kind: 'yes', trusted };
  if (NO.has(words)) return { kind: 'no', trusted };
  return { kind: 'message' };
}

// What to do with a transcript, given whether an approval waits. -> { act, ... }
//   act 'send'     : say it to the assistant (text).
//   act 'stop'     : cancel the reply (and the run that waits, if any); then send `text` when it is not empty.
//   act 'stop_everything' : the same as the button in Control.
//   act 'approve'  : answer the waiting approval with decision 'allow' or 'deny'.
//   act 'unsure'   : it sounded like a yes or no but was not clear: leave the approval to the click, send nothing.
export function decide(text, meta, { approvalWaiting = false } = {}) {
  const c = classifyUtterance(text, meta);
  if (c.kind === 'stop_everything') return { act: 'stop_everything' };
  if (c.kind === 'stop') return { act: 'stop', text: c.rest ?? '' };
  if (approvalWaiting && (c.kind === 'yes' || c.kind === 'no')) {
    return c.trusted ? { act: 'approve', decision: c.kind === 'yes' ? 'allow' : 'deny' } : { act: 'unsure' };
  }
  return { act: 'send', text: String(text ?? '').trim() };
}

// The lines after a "CODE:" line in a reply: shown in the overlay, never spoken. -> { spoken, code } (code '' when there is none)
export function splitCode(reply) {
  const text = String(reply ?? '');
  const m = /(?:^|\n)[ \t]*CODE:[ \t]*\n?/i.exec(text);
  if (!m) return { spoken: text.trim(), code: '' };
  return { spoken: text.slice(0, m.index).trim(), code: text.slice(m.index + m[0].length).replace(/^```[a-z0-9]*\n?|\n?```\s*$/gi, '').trim() };
}

// Several questions can wait at once, but a spoken "yes" has no name on it. So one is read out at a time, and only that one hears the answer.
// -> the question whose turn it is: the one read out last while it is still open, else the first one
export const whoseTurn = (open, lastId) => open.find((q) => q.approvalId === lastId) ?? open[0] ?? null;
// A yes that comes before he can have heard the question belongs to something else, and so does one long after it: then it is asked again.
export const HEARD_AFTER_MS = 1500;
export const FORGOTTEN_AFTER_MS = 45000;
// last: { id, at } of the question read out last -> does an answer now belong to it?
export const answersIt = (question, last, now) => Boolean(question && last && question.approvalId === last.id && now - last.at >= HEARD_AFTER_MS && now - last.at <= FORGOTTEN_AFTER_MS);
