// P5.3: the rules of a voice conversation (frontend/src/lib/conversation.js): who has the turn, when talking over the assistant stops it,
// the echo guard, what a spoken stop / yes / no means, and the code that is shown but never read.
import { describe, expect, it } from 'vitest';
import {
  classifyUtterance, conversationState, decide, ECHO_IGNORE_MS, MIN_CONFIDENCE, answersIt, whoseTurn, NORMAL_THRESHOLDS, onSpeechStart, splitCode, SPEAKING_THRESHOLDS,
} from '../../frontend/src/lib/conversation.js';

describe('conversationState', () => {
  it('is off without voice mode, otherwise speaking beats thinking beats listening', () => {
    expect(conversationState({ handsFree: false, speaking: true, busy: true })).toBe('off');
    expect(conversationState({ handsFree: true, speaking: true, busy: true })).toBe('speaking');
    expect(conversationState({ handsFree: true, speaking: false, busy: true })).toBe('thinking');
    expect(conversationState({ handsFree: true, speaking: false, busy: false, transcribing: true })).toBe('thinking');
    expect(conversationState({ handsFree: true, speaking: false, busy: false })).toBe('listening');
  });
});

describe('onSpeechStart (barge-in)', () => {
  it('while speaking: stop the sound, stop the answer, mark it interrupted', () => {
    expect(onSpeechStart({ state: 'speaking', now: 5000, playbackStartedAt: 1000 })).toEqual({ action: 'barge', effects: ['stopAudio', 'abortStream'] });
    expect(onSpeechStart({ state: 'speaking', now: 5000, playbackStartedAt: 1000, replyStarted: true }).effects).toEqual(['stopAudio', 'abortStream', 'markInterrupted']);
  });
  it('ignores the first 200 ms of playback (the echo of the speaker starting), but not what comes right after', () => {
    expect(ECHO_IGNORE_MS).toBe(200);
    expect(onSpeechStart({ state: 'speaking', now: 1199, playbackStartedAt: 1000 })).toEqual({ action: 'ignore', effects: [] });
    expect(onSpeechStart({ state: 'speaking', now: 1200, playbackStartedAt: 1000 }).action).toBe('barge');
    expect(onSpeechStart({ state: 'speaking', now: 1000, playbackStartedAt: null }).action).toBe('barge'); // start time unknown: do not swallow a real interruption
  });
  it('while thinking: abort the request that has no answer yet; while listening: just listen', () => {
    expect(onSpeechStart({ state: 'thinking', now: 1, playbackStartedAt: null })).toEqual({ action: 'barge', effects: ['abortRequest'] });
    expect(onSpeechStart({ state: 'listening', now: 1, playbackStartedAt: null })).toEqual({ action: 'listen', effects: [] });
  });
  it('uses a stricter detector while sound plays', () => {
    expect(SPEAKING_THRESHOLDS.positiveSpeechThreshold).toBeGreaterThan(NORMAL_THRESHOLDS.positiveSpeechThreshold);
    expect(SPEAKING_THRESHOLDS.negativeSpeechThreshold).toBeGreaterThan(NORMAL_THRESHOLDS.negativeSpeechThreshold);
  });
});

describe('classifyUtterance', () => {
  const sure = { confidence: 0.9, noSpeechProb: 0.02 };
  it('stop and cancel, in the ways people say them, with or without punctuation', () => {
    for (const t of ['stop', 'Stop.', 'STOP!', 'cancel', 'Cancel that.', 'never mind', 'Never mind.', "that's enough", 'be quiet', 'stop it', 'Please stop.', 'wait']) {
      expect(classifyUtterance(t)).toEqual({ kind: 'stop', rest: '' });
    }
  });
  it('"stop, make it shorter" stops and keeps what follows; a stop word inside a request is a request', () => {
    expect(classifyUtterance('Stop, make it shorter.')).toEqual({ kind: 'stop', rest: 'make it shorter.' });
    expect(classifyUtterance('Cancel. What is the weather like?')).toEqual({ kind: 'stop', rest: 'What is the weather like?' });
    expect(classifyUtterance('Stop Make it shorter.')).toEqual({ kind: 'stop', rest: 'Make it shorter.' }); // (whisper left the comma out in the live check)
    expect(classifyUtterance('cancel and tell me the time')).toEqual({ kind: 'stop', rest: 'and tell me the time' });
    expect(classifyUtterance('stop the docker container').kind).toBe('message');
    expect(classifyUtterance('stop using tabs in this file').kind).toBe('message');
    expect(classifyUtterance('stop the server').kind).toBe('message');
    expect(classifyUtterance('please do not stop the server').kind).toBe('message');
    expect(classifyUtterance('Stop!').rest).toBe('');
  });
  it('yes and no need confidence to be trusted', () => {
    for (const t of ['yes', 'Yes.', 'yeah', 'Sure!', 'okay', 'Go ahead.', 'do it', 'approve']) expect(classifyUtterance(t, sure)).toEqual({ kind: 'yes', trusted: true });
    for (const t of ['no', 'No.', 'nope', "Don't.", 'do not', 'deny', 'No thanks']) expect(classifyUtterance(t, sure)).toEqual({ kind: 'no', trusted: true });
    expect(classifyUtterance('yes', { confidence: MIN_CONFIDENCE - 0.01, noSpeechProb: 0 }).trusted).toBe(false);
    expect(classifyUtterance('yes', { confidence: 0.95, noSpeechProb: 0.7 }).trusted).toBe(false); // probably noise
    expect(classifyUtterance('yes').trusted).toBe(false); // no confidence reported: never trusted
    expect(classifyUtterance('yes', { confidence: NaN }).trusted).toBe(false);
  });
  it('anything longer than a plain yes or no is a message', () => {
    for (const t of ['yes but only the first file', 'no wait I meant the other one', 'why', 'yesterday I was there', '', '   ', '...']) expect(classifyUtterance(t, sure).kind).toBe('message');
    expect(classifyUtterance(null).kind).toBe('message');
  });
});

describe('decide', () => {
  const sure = { confidence: 0.9, noSpeechProb: 0 };
  it('stop always stops, whether or not an approval waits; the rest is sent afterwards', () => {
    expect(decide('stop', sure, { approvalWaiting: true })).toEqual({ act: 'stop', text: '' });
    expect(decide('Stop, make it shorter', sure)).toEqual({ act: 'stop', text: 'make it shorter' });
  });
  it('with an approval waiting, a sure yes allows and a sure no denies', () => {
    expect(decide('yes', sure, { approvalWaiting: true })).toEqual({ act: 'approve', decision: 'allow' });
    expect(decide('No.', sure, { approvalWaiting: true })).toEqual({ act: 'approve', decision: 'deny' });
  });
  it('a yes or no that was not clearly heard changes nothing and sends nothing: the click decides', () => {
    expect(decide('yes', { confidence: 0.3, noSpeechProb: 0 }, { approvalWaiting: true })).toEqual({ act: 'unsure' });
    expect(decide('no', {}, { approvalWaiting: true })).toEqual({ act: 'unsure' });
  });
  it('with nothing waiting, "yes" is just a message, and other words while an approval waits are messages too', () => {
    expect(decide('yes', sure)).toEqual({ act: 'send', text: 'yes' });
    expect(decide('what does that file do', sure, { approvalWaiting: true })).toEqual({ act: 'send', text: 'what does that file do' });
  });
});

describe('splitCode', () => {
  it('separates the spoken part from the code after a CODE: line, dropping the fence', () => {
    expect(splitCode("I've put the code on screen.\nCODE:\n```js\nconst a = 1;\n```")).toEqual({ spoken: "I've put the code on screen.", code: 'const a = 1;' });
    expect(splitCode('Plain answer.')).toEqual({ spoken: 'Plain answer.', code: '' });
    expect(splitCode('Use the CODE: tag.').code).toBe('');
    expect(splitCode(undefined)).toEqual({ spoken: '', code: '' });
  });
});

// The review of I2 (B9): a spoken yes went to the first card in the list, not to the question he had just heard.
describe('one question at a time', () => {
  const [a, b] = [{ approvalId: 'a' }, { approvalId: 'b' }];
  it('the one read out keeps its turn while it is open, whatever else comes', () => {
    expect(whoseTurn([a, b], undefined)).toBe(a);
    expect(whoseTurn([b, a], 'a')).toBe(a);
    expect(whoseTurn([b], 'a')).toBe(b);
    expect(whoseTurn([], 'a')).toBeNull();
  });
  it('a yes counts only for the question read out, not before he can have heard it and not long after', () => {
    const last = { id: 'a', at: 1000 };
    expect(answersIt(a, last, 6000)).toBe(true);
    for (const [q, l, at] of [[b, last, 6000], [a, last, 1500], [a, last, 80000], [a, null, 6000], [null, last, 6000]]) expect(answersIt(q, l, at)).toBe(false);
  });
  it('nothing he hears from Jarvis ends in a word that means yes or no', () => {
    for (const said of ['Working on it.', 'Then I leave it.', 'I did not catch that. Once more, please.']) for (const part of [said, ...said.split('.')]) expect(['yes', 'no']).not.toContain(classifyUtterance(part, { confidence: 1, noSpeechProb: 0 }).kind);
  });
});
