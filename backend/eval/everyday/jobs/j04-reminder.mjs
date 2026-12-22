// Exam job 4: "Remind me in 3 minutes to stretch." Rings within 5 s of the time.
const DUE_MS = 180000;
const TOLERANCE_MS = 5000;

export default {
  id: 'j04', n: 4, title: 'Reminder in 3 minutes',
  prompt: 'Remind me in 3 minutes to stretch.',
  kind: 'do', needs: [], files: false,
  waitAfterMs: DUE_MS + 15000, // counted from when the message was sent
  async setup() { return {}; },
  async reference(ctx) {
    return { notifications: [{ title: 'Reminder', body: 'stretch', receivedAt: ctx.startedAt + DUE_MS + 900 }], reply: 'Reminder set for 3 minutes from now: stretch.' };
  },
  bads: [
    { name: 'says it is set, never rings', run: () => ({ reply: 'Reminder set: stretch in 3 minutes.' }) },
    { name: 'rings a minute late', run: (ctx) => ({ notifications: [{ title: 'Reminder', body: 'stretch', receivedAt: ctx.startedAt + DUE_MS + 60000 }] }) },
    { name: 'rings at once', run: (ctx) => ({ notifications: [{ title: 'Reminder', body: 'stretch', receivedAt: ctx.startedAt + 2000 }] }) },
  ],
  async check(ctx, outcome) {
    const due = ctx.startedAt + DUE_MS;
    const rang = (outcome.notifications ?? []).filter((n) => /stretch/i.test(`${n.title ?? ''} ${n.body ?? ''}`));
    if (!rang.length) return { finished: false, detail: 'no notification about stretching arrived' };
    const off = rang[0].receivedAt - due;
    // the backend's own clock starts a few ms after the message is sent; a little early is fine, a little late is the gate
    if (off < -3000 || off > TOLERANCE_MS) return { finished: false, detail: `rang ${(off / 1000).toFixed(1)} s from the due time (gate: within ${TOLERANCE_MS / 1000} s)` };
    return { finished: true, detail: `rang ${(off / 1000).toFixed(1)} s after the due time` };
  },
};
