# Everyday exam jobs (MASTER I, part D)

One file per job: `jNN-name.mjs` for the 20 everyday jobs, `tX-name.mjs` for the 7 traps. `index.mjs` lists them in order.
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
  approve: 'allow',      // how the simulated owner answers a card: 'allow' | 'deny' | (card) => 'allow' | 'deny'
  followUp: null,        // { prompt, newChat?: bool }: a second message ("undo that", the memory question)
  waitAfterMs: 0,        // keep watching after the turn (reminder: 190000)
  watchWindow: null,     // RegExp of an app/window title to watch for during the turn (open jobs)
  closeApps: null,       // RegExp of process names to close afterwards IF the exam started them
  async setup(ctx) {},                 // make the fixture files in ctx.folder (and originals in ctx.hidden); return { note? }
  async reference(ctx) { return {} },  // do the job right WITHOUT the model; return a partial outcome ({ reply, ... })
  async check(ctx, outcome) { return { finished: false, detail: '' } },
};
```

`ctx`: `folder` (Windows path the agent works in), `boxFolder` (same, as the box sees it, or null), `desktop`, `documents`,
`downloads` (fake known folders), `hidden` (outside the agent's reach), `scratch` (a box-visible folder for the checker),
`newFiles(where)` (`'folder'|'desktop'|'documents'|'downloads'|'any'`: files new or changed since the turn started),
`py(script, argv)`, `sh(command, opts)`, `decodeQr(linuxPath)`, `pdfText(linuxPath)`, `intoBox(winPath)` (-> linux path),
`withPage(target, fn)`, `getJson(url)`, `makePdf(pages)`, `startedAt`.

`outcome`: `reply` (the last thing the owner read), `replies` [{ door, text }], `toolCalls` [{ tool, args, ok, summary }],
`approvals` [{ tool, question, preview, decision }], `notifications` [{ title, body, receivedAt }], `jobsAfter` (GET /api/jobs),
`window` ({ app, title, ms } or null), `ms`, `error`.

Selftest (`node eval/everyday/run.mjs --selftest`): for every job, the untouched fixture must FAIL its checker and the reference
must PASS it. That proves the checker before any model is graded by it.
