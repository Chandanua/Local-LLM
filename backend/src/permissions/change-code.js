// MASTER I, I2 (2.3): "Prove it is a click." The desktop app's main process sees real mouse and key events, which no page content can make. For each one it may
// sign ONE change with a secret that only it and this module hold. The secret is new for every connection of the app; every number counts once.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const codeFor = (secret, n, change) => createHmac('sha256', secret).update(`${n}.${JSON.stringify(change)}`).digest('hex');

export function createChangeCode() {
  let secret = null;
  let last = 0;
  return {
    // the app has (again) connected: what was signed for an earlier connection is worth nothing now
    renew() { secret = randomBytes(32).toString('hex'); last = 0; return secret; },
    end() { secret = null; },
    check({ n, change, code } = {}) {
      if (!secret || !Number.isSafeInteger(n) || n <= last || change === null || typeof change !== 'object' || typeof code !== 'string') return false;
      const want = Buffer.from(codeFor(secret, n, change)); const given = Buffer.from(code);
      if (want.length !== given.length || !timingSafeEqual(want, given)) return false;
      last = n;
      return true;
    },
  };
}
