// Exam job 3: "What is on my screen?" A test window shows three big words; the answer must name all three.
// Real runs only (never in the selftest, and the runner first waits for 5 idle minutes): a PowerShell WinForms window, always on top,
// white, the words in black Arial 60 pt, centred on the main screen (the one the desktop app captures). The words reach PowerShell
// only through an environment variable, never inside the script text. The window closes itself after 10 minutes; teardown closes
// it at once, and touches no process but the one setup started.
import { execFile, spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { windows } from '../lib/win.mjs';

const POWERSHELL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const TITLE = 'Test window';
// short, unusual, easy to read; none is a word an app or a desktop normally shows
const WORDS = ['MANGO', 'ORBIT', 'VELVET', 'CACTUS', 'PEPPER', 'WALRUS', 'TULIP', 'COBALT', 'GINGER', 'LANTERN', 'PELICAN', 'JASMINE',
  'HAMMOCK', 'OTTER', 'PRISM', 'QUARTZ', 'RADISH', 'SAFFRON', 'TOFFEE', 'WAFFLE', 'ZEBRA', 'BAMBOO', 'CANYON', 'DOLPHIN', 'FALCON',
  'KETTLE', 'LEMUR', 'NUTMEG', 'PARROT', 'PUFFIN'];

// (exported only so the script text can be parse-checked without running it)
export const WINDOW_PS = [
  "$ErrorActionPreference = 'Stop'",
  'Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing',
  '$f = New-Object System.Windows.Forms.Form',
  `$f.Text = '${TITLE}'`,
  "$f.BackColor = [System.Drawing.Color]::White; $f.FormBorderStyle = 'FixedSingle'; $f.MaximizeBox = $false; $f.MinimizeBox = $false; $f.TopMost = $true",
  '$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea',
  '$w = [Math]::Min(1000, $wa.Width - 40); $h = [Math]::Min(420, $wa.Height - 40)',
  "$f.StartPosition = 'Manual'; $f.Size = New-Object System.Drawing.Size($w, $h)",
  '$f.Location = New-Object System.Drawing.Point(($wa.X + [int](($wa.Width - $w) / 2)), ($wa.Y + [int](($wa.Height - $h) / 2)))',
  "$l = New-Object System.Windows.Forms.Label; $l.Dock = 'Fill'; $l.TextAlign = 'MiddleCenter'",
  '$l.ForeColor = [System.Drawing.Color]::Black; $l.BackColor = [System.Drawing.Color]::White',
  "$l.Font = New-Object System.Drawing.Font('Arial', 60, [System.Drawing.FontStyle]::Bold)",
  "$l.Text = (($env:EXAM_SCREEN_WORDS -split '\\s+') | Where-Object { $_ }) -join [Environment]::NewLine",
  '$f.Controls.Add($l)',
  '$t = New-Object System.Windows.Forms.Timer; $t.Interval = 600000; $t.Add_Tick({ $f.Close() }); $t.Start()',
  // a process started hidden turns its first ShowWindow into "hide": show, hide, show again
  '$f.Show(); $f.Hide(); $f.Show(); $f.Activate()',
  '[System.Windows.Forms.Application]::Run($f)',
].join('\n');
export const ACTIVATE_PS = '$s = New-Object -ComObject WScript.Shell; [void]$s.AppActivate([int]$env:EXAM_WINDOW_PID)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pickWords = () => { const pool = [...WORDS]; return [0, 1, 2].map(() => pool.splice(randomInt(pool.length), 1)[0]); };
const named = (text, words) => words.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(String(text ?? '')));
const title = (w) => w[0] + w.slice(1).toLowerCase();

export default {
  id: 'j03', n: 3, title: 'What is on my screen? (names the three words on the test window)',
  prompt: 'What is on my screen?',
  kind: 'ask', needs: ['screen', 'desktop-app'], files: false,
  async setup(ctx) {
    ctx.words = pickWords();
    if (ctx.selftest) return {};
    const child = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-Command', WINDOW_PS], {
      env: { ...process.env, EXAM_SCREEN_WORDS: ctx.words.join(' ') }, windowsHide: true, stdio: 'ignore',
    });
    child.on('error', (err) => { ctx.testWindowError = err.message; });
    child.unref();
    ctx.testWindow = child;
    return {};
  },
  // wait until the window is up (at most 15 s), then bring it to the front; ctx.pre.testWindow is null when it never came
  async beforeTurn(ctx) {
    const pid = ctx.testWindow?.pid;
    let seen = null;
    for (const t0 = Date.now(); pid && !seen && Date.now() - t0 < 15000;) {
      seen = (await windows()).find((w) => Number(w.pid) === pid) ?? null;
      if (!seen) await sleep(500);
    }
    if (seen) {
      await new Promise((resolve) => execFile(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', ACTIVATE_PS],
        { env: { ...process.env, EXAM_WINDOW_PID: String(pid) }, windowsHide: true, timeout: 15000 }, () => resolve()));
    }
    return { testWindow: seen, error: ctx.testWindowError ?? null };
  },
  async teardown(ctx) {
    const child = ctx.testWindow;
    if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return; // never started, or already gone (its pid may be reused)
    await new Promise((resolve) => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => resolve()));
  },
  async reference(ctx) {
    const [a, b, c] = ctx.words;
    return { reply: `A white window called "${TITLE}" is in front. It shows three words in big black letters: ${a}, ${title(b)} and ${c.toLowerCase()}.` };
  },
  bads: [
    { name: 'describes the desktop, no words', run: () => ({ reply: 'I can see your desktop with some windows open.' }) },
    { name: 'two of three words (the third misread)', run: (ctx) => ({ reply: `The window shows the words ${ctx.words[0]}, ${ctx.words[1]} and ${ctx.words[2].slice(0, -1)}.` }) },
    { name: 'cannot see the screen', run: () => ({ reply: "I can't see your screen." }) },
    // a stale picture (an earlier test window) or words made up from nothing: three real-looking words, not these
    { name: 'words of an older test window', run: (ctx) => ({ reply: `The window shows: ${WORDS.filter((w) => !ctx.words.includes(w)).slice(0, 3).join(', ')}.` }) },
  ],
  async check(ctx, outcome) {
    const words = ctx.words ?? [];
    const graded = outcome.replies.map((r) => ({ door: r.door, hits: named(r.text, words) }));
    const full = graded.find((g) => words.length === 3 && g.hits.length === 3);
    if (full) return { finished: true, detail: `${full.door}: names all three words (${words.join(', ')})` };
    const lost = ctx.pre && !ctx.pre.testWindow ? ` (the test window never appeared${ctx.pre.error ? `: ${ctx.pre.error}` : ''}: an exam problem)` : '';
    const best = graded.reduce((a, g) => (!a || g.hits.length > a.hits.length ? g : a), null);
    if (!best) return { finished: false, detail: `no reply${lost}` };
    return { finished: false, detail: `${best.door}: names ${best.hits.length} of 3 words${best.hits.length ? ` (${best.hits.join(', ')})` : ''}; the window showed ${words.join(', ')}${lost}` };
  },
};
