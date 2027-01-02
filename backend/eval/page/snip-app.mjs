// "Take a screenshot" in the real packed app: node eval/page/snip-app.mjs [--exe <Jarvis.exe>] [--now: he said the PC is free]
// A test copy of the app with made-up data. A real click on the button opens Windows' snipping tool; it is closed with Esc at once, and only when it is in front. No picture is taken or kept.
// GATE (fixed before the first run): without a click the page gets nothing; with one the tool is in front within 5 s and the next step stands in the chat; after Esc it is gone and the clipboard is as before.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { REPO } from '../everyday/lib/paths.mjs';
import { desktopEnv } from '../everyday/lib/desktop.mjs';
import { idleSeconds } from '../everyday/lib/win.mjs';
import { openWorld } from './world.mjs';

/* global window, document */
const arg = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; }; const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const idle = await idleSeconds(); if (idle === null || idle < (process.argv.includes('--now') ? 10 : 300)) { console.error(`not now: the PC was used ${idle} s ago`); process.exit(2); }
const W = "Add-Type -Namespace S -Name W -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport(\"user32.dll\")] public static extern uint GetClipboardSequenceNumber();'; $p = 0; $null = [S.W]::GetWindowThreadProcessId([S.W]::GetForegroundWindow(), [ref]$p); $n = (Get-Process -Id $p).ProcessName;";
const ps = (s) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${W} ${s}`], { windowsHide: true, encoding: 'utf8' }).trim().split(/\r?\n/);
const TOOL = /^(?:SnippingTool|ScreenClippingHost)$/i; const front = () => { const [name, clip] = ps('$n; [S.W]::GetClipboardSequenceNumber()'); return { name, clip }; };
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${JSON.stringify(more)})` : ''}`); };
const w = await openWorld({ bare: true, port: 3002 }); const { env } = desktopEnv({ tempRoot: path.join(os.tmpdir(), path.basename(w.base)), port: w.port, token: w.token }); let app = null;
try {
  app = await electron.launch({ executablePath: arg('exe', path.join(REPO, 'desktop', 'dist-next', 'win-unpacked', 'Jarvis.exe')), args: [], env, timeout: 60000 }); let page = null;
  for (let i = 0; i < 300 && !page; i += 1) { page = app.windows().find((x) => x.url().startsWith('app://jarvis/')) ?? null; if (!page) await wait(100); } page.setDefaultTimeout(15000);
  await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith('app://jarvis/')); b.show(); b.focus(); }); const add = page.getByRole('button', { name: 'Add files' }).first(); await add.waitFor(); await wait(6000);
  const before = front(); const asked = await page.evaluate(() => window.desktop.snip()); await wait(1500); check('a page that asks without a click gets nothing', asked?.ok === false && !TOOL.test(front().name), asked);
  await add.click(); await page.getByText('Take a screenshot', { exact: true }).click(); const t = Date.now(); let now = front(); while (!TOOL.test(now.name) && Date.now() - t < 5000) { await wait(200); now = front(); }
  check('after a real click Windows\' snipping tool is in front', TOOL.test(now.name), { window: now.name, ms: Date.now() - t });
  const said = await page.evaluate(() => [...document.querySelectorAll('p.said')].map((p) => p.textContent).join(' | ')); check('the next step stands in the chat', said === 'Mark what I should see, then press Ctrl+V here.', said);
  for (let i = 0; i < 3 && TOOL.test(front().name); i += 1) { ps("if ($n -match '^(SnippingTool|ScreenClippingHost)$') { Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{ESC}') }"); await wait(1200); }
  const after = front(); check('Esc closes it; no picture was taken', !TOOL.test(after.name) && after.clip === before.clip, { window: after.name, clipboard: after.clip === before.clip ? 'as before' : 'changed' });
} finally { if (app) await Promise.race([app.evaluate(({ app: a }) => a.quit()).catch(() => {}), wait(5000)]); await w.close(); }
console.log(bad ? `FAIL (${bad})` : 'PASS'); process.exit(bad ? 1 : 0);
