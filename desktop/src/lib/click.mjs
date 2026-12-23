// MASTER I, I2: a change of Control needs a real click. Electron tells the main process about real input ('input-event'); a script in the page, a web page or a
// command cannot make one. One click is good for one change, for a moment. The backend checks the code (backend/src/permissions/change-code.js).
import { createHmac } from 'node:crypto';

export const CLICK_MS = 1500;
const REAL = (input) => input?.type === 'mouseUp' || ((input?.type === 'keyDown' || input?.type === 'rawKeyDown') && ['Enter', 'Return', 'Space', ' '].includes(input.key ?? input.keyCode));

export function createClickProof({ now = () => Date.now() } = {}) {
  let secret = null;
  let n = 0;
  let clickedAt = -Infinity;
  return {
    useSecret(s) { secret = typeof s === 'string' && s.length >= 32 ? s : null; n = 0; },
    input(event) { if (REAL(event)) clickedAt = now(); },
    // -> { n, change, code } or null: no real click just now, or no connection
    sign(change) {
      const fresh = now() - clickedAt <= CLICK_MS;
      clickedAt = -Infinity; // used up, also by a try that fails
      if (!secret || !fresh || change === null || typeof change !== 'object' || Array.isArray(change)) return null;
      n += 1;
      const plain = JSON.parse(JSON.stringify(change));
      return { n, change: plain, code: createHmac('sha256', secret).update(`${n}.${JSON.stringify(plain)}`).digest('hex') };
    },
  };
}
