// The way a picture of the screen gets from the desktop app to the backend. The capture is made by Electron's desktopCapturer in the desktop
// app's main process (no script, nothing for an antivirus to flag). The desktop app keeps one stream open (GET /api/desktop/capture/stream);
// the screenshot tool asks over it, ONLY after you pressed Allow on the card, and the app answers with POST /api/desktop/capture/:id.
// The picture lives in memory from the answer until the model has seen it. It is never written to disk. The page of the desktop app
// cannot use these routes (its proxy refuses /api/desktop/), and in a plain browser nobody listens: then screen questions say so.
import { randomUUID } from 'node:crypto';

export const MAX_PICTURE_BYTES = 12 * 1024 * 1024;

export function createCaptureBridge({ timeoutMs = 20000 } = {}) {
  let conn = null; // { send(event, data), close() }
  const pending = new Map(); // id -> { resolve, reject, timer, cleanup }

  const failAll = (error) => {
    for (const [id, p] of pending) { clearTimeout(p.timer); p.cleanup?.(); pending.delete(id); p.reject(error); }
  };

  // the desktop app is asked and answers with POST /api/desktop/capture/:id
  const ask = (event, data, { signal, wait, pc = false }) => {
    if (!conn) return Promise.reject(Object.assign(new Error('no desktop app'), { code: 'NO_DESKTOP' }));
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(Object.assign(new Error('the desktop app did not answer in time'), { code: 'TIMEOUT' })); }, wait);
      const onAbort = () => { clearTimeout(timer); pending.delete(id); reject(Object.assign(new Error('cancelled'), { code: 'CANCELLED' })); };
      if (signal?.aborted) { clearTimeout(timer); return onAbort(); }
      signal?.addEventListener('abort', onAbort, { once: true });
      pending.set(id, { resolve, reject, timer, pc, cleanup: () => signal?.removeEventListener('abort', onAbort) });
      conn.send(event, { id, ...data });
      return undefined;
    });
  };

  return {
    available: () => conn !== null,

    // The desktop app's stream. A second one replaces the first (the app restarted).
    attach(sse) {
      if (conn) { const old = conn; conn = null; failAll(new Error('another desktop app took over')); old.close?.(); }
      conn = sse;
      sse.send('ready', {});
      return () => { if (conn === sse) { conn = null; failAll(new Error('the desktop app went away')); } };
    },

    // one word to the desktop app that needs no answer
    tell(event) { conn?.send(event, {}); },

    // -> { jpeg: Buffer, png?: Buffer, width, height, monitors }
    request({ monitor = 0, ocr = false, maxWidth = 1280 } = {}, { signal } = {}) {
      return ask('capture', { monitor, ocr: ocr === true, maxWidth }, { signal, wait: timeoutMs });
    },

    // MASTER I 1B.8: is the PC in use? -> { idleSeconds, battery }. No picture, nothing about what he does.
    pc: () => ask('pc', {}, { wait: Math.min(timeoutMs, 5000), pc: true }),

    // What the desktop app sent back. -> false when nobody waits for this id (late, repeated or invented).
    answer(id, body) {
      const p = pending.get(id);
      if (!p) return false;
      clearTimeout(p.timer); p.cleanup?.(); pending.delete(id);
      if (p.pc) {
        const idle = body?.idleSeconds;
        if (body?.ok === true && Number.isFinite(idle) && idle >= 0 && typeof body.battery === 'boolean') p.resolve({ idleSeconds: idle, battery: body.battery });
        else p.reject(Object.assign(new Error('the desktop app did not say whether the PC is in use'), { code: 'NO_ANSWER' }));
        return true;
      }
      if (body?.ok !== true) { p.reject(Object.assign(new Error(String(body?.message ?? 'the capture failed').slice(0, 200)), { code: 'CAPTURE_FAILED' })); return true; }
      const jpeg = Buffer.from(String(body.jpeg ?? ''), 'base64');
      const png = body.png ? Buffer.from(String(body.png), 'base64') : undefined;
      if (!jpeg.length || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) { p.reject(Object.assign(new Error('the desktop app sent something that is not a picture'), { code: 'CAPTURE_FAILED' })); return true; }
      if (png && (png.length < 8 || png[0] !== 0x89 || png[1] !== 0x50)) { p.reject(Object.assign(new Error('the desktop app sent something that is not a picture'), { code: 'CAPTURE_FAILED' })); return true; }
      p.resolve({ jpeg, png, width: Number(body.width) || 0, height: Number(body.height) || 0, monitors: Number(body.monitors) || 1 });
      return true;
    },
  };
}
