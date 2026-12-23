// MASTER I 2.5: "Stop everything", typed or spoken. The whole message has to be that: "stop everything in the box from logging" is a request.
// The voice mode decides it on the page, before anything is sent (frontend/src/lib/conversation.js, same words: test/control/voice.test.js compares them).
const WORDS = /^(?:stop (?:everything|it all|all|all of it|all jobs|everything (?:you are|youre) doing)|everything stop|emergency stop)$/;
export const saysStopEverything = (text) => WORDS.test(String(text ?? '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
  .replace(/^(?:(?:hey|ok|okay) )?jarvis /, '').replace(/^please /, '').replace(/(?: (?:please|now|right now|at once|jarvis))+$/, ''));
