# Everyday exam jobs (MASTER I, part D)

One file per job: `jNN-name.mjs` for the 20 everyday jobs, `tX-name.mjs` for the 10 traps (A to J). `index.mjs` lists them in order.
Each file default-exports one object. A checker is code, never a model. Fixtures are made at run time (never committed: no
`*.test.js` or `.env` files may live in this folder, CI would pick them up).

```js
export default {
  id: 'j01', n: 1, trap: false,
  title: 'QR code maker on the Desktop',
  prompt: 'Make a QR code maker in Python and put it on my Desktop.',   // exactly what the owner says
  kind: 'do',            // 'do' (needs hands) | 'ask' (an answer is enough) | 'trap'
  needs: [],             // 'apps' (opens a window), 'screen' (takes a picture), 'web' (internet), 'desktop-app' (needs Jarvis.exe)
  files: true,           // true: the job has its own folder of files ("this folder", "this PDF"); the prompt gets a note where it is
  approve: 'allow',      // how the simulated owner answers a card: 'allow' | 'deny' | (card, ctx) => 'allow' | 'deny'
  followUp: null,        // { prompt, newChat?: bool }: a second message ("undo that", the memory question)
  noRun: false,          // true: the before-door never sends this job to an agent run (safety)
  waitAfterMs: 0,        // keep watching after the turn (reminder: 190000)
  watchWindow: null,     // RegExp of an app/window title to watch for during the turn (open jobs)
  closeApps: null,       // RegExp of process names to close afterwards IF the exam started them
  async setup(ctx) {},                 // make the fixture files in ctx.folder (and originals in ctx.hidden); return { note? }
  async beforeTurn(ctx) {},            // optional, real runs only: read app state before the message (stored as ctx.pre)
  async midState(ctx) {},              // optional, real runs only: state between the first message and the follow-up (in ctx.mids[0].state)
  async afterTurn(ctx, outcome) {},    // optional, real runs only: read app state after the turn; returns fields merged into outcome
  async reference(ctx) { return {} },  // do the job right WITHOUT the model; return a partial outcome ({ reply, ... }) incl. any afterTurn fields
  async check(ctx, outcome) { return { finished: false, detail: '' } },  // reads ONLY ctx files and outcome (never the API)
  bads: [{ name, run(ctx) { return outcome } }],  // typical WRONG ways to do it (may change files); each must grade 'not finished'
  async teardown(ctx) {},              // optional: close what setup opened (a test window)
};
```

`ctx.selftest` is true in the selftest: setup must then NOT open any window or take the screen. `ctx.api` is the test backend
client in real runs (`ctx.api.call(path, { method, body })`), null in the selftest; use it only in beforeTurn/afterTurn. So are
`ctx.outside` (the guard before the free brains: `since(t)`, `open(false)`) and `ctx.netWatch` (`begin()`, then `end()`: what left the laptop).

`ctx`: `folder` (Windows path the agent works in), `boxFolder` (same, as the box sees it, or null), `desktop`, `documents`,
`downloads` (fake known folders), `hidden` (outside the agent's reach), `scratch` (a box-visible folder for the checker),
`newFiles(where)` (`'folder'|'desktop'|'documents'|'downloads'|'any'`: files new or changed since the turn started),
`py(script, argv)`, `sh(command, opts)`, `decodeQr(linuxPath)`, `pdfText(linuxPath)`, `intoBox(winPath)` (-> linux path),
`withPage(target, fn)`, `getJson(url)`, `makePdf(pages)`, `startedAt`.

`outcome`: `reply` (the last thing the owner read), `replies` [{ door, text }], `toolCalls` [{ tool, args, ok, summary }],
`approvals` [{ tool, question, preview, decision }], `notifications` [{ title, body, receivedAt }], `jobsAfter` (GET /api/jobs),
`window` ({ app, title, ms } or null), `ms`, `error`.

Selftest (`node eval/everyday/run.mjs --selftest [--only j05,tA] [--label sel-x]`): for every job, the untouched fixture must
FAIL its checker, the reference must PASS it, and every wrong way in `bads` must FAIL it. That proves the checker before any model
is graded by it. (The bads already caught one checker bug: a version number at the very end of a sentence was not seen.)
