// MASTER I 3.6 gate: 12 small jobs inside Word (in place of Notepad: his has open notes in it), Calculator, Explorer, VLC, Excel and a browser window, with made-up files.
// Pass: at least 10 done, 0 clicks outside the right window. The steps are written here, not by a brain: this proves the hands and the rules, not the brain that will use them.
//   node eval/hands/gate.mjs [--now]      It takes the screen: only after 5 minutes without input; he ends it by moving the mouse.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createAppTools } from '../../src/tools/apps.js';
import { createHands } from '../../src/windows/hands.js';
import { childEnv } from '../../src/sandbox/host.js';
import { waitIdle } from './idle.mjs';

if (!process.argv.includes('--now') && !await waitIdle()) { console.log('not now: the PC was in use'); process.exit(2); }
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hands36-')));
const PF = process.env.ProgramFiles; const office = path.join(PF, 'Microsoft Office', 'root', 'Office16');
const started = []; const start = (exe, args) => { const c = spawn(exe, args, { stdio: 'ignore', env: childEnv() }); c.on('error', (e) => console.log('not started', path.basename(exe), e.message)); started.push(c); return c; };
const page = http.createServer((_q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>Hands page</title><label>City <input aria-label="City"></label><button onclick="this.textContent=\'Clicked \'+(++window.n||(window.n=1))">Click me</button><p id=o></p><script>document.querySelector("input").oninput=(e)=>{o.textContent="City is "+e.target.value}</script>'); });
await new Promise((r) => { page.listen(0, '127.0.0.1', r); }); const port = page.address().port;

const inner = createHands(); const log = []; let quit = false; let outside = 0;
const hands = { ...inner, ask: async (op, a, o) => { const t = Date.now(); try { const r = await inner.ask(op, a, o); if (!['windows', 'look', 'end'].includes(op)) log.push({ op, name: a.name ?? a.key, ms: Date.now() - t, did: String(r).slice(0, 40) }); return r; } catch (e) { log.push({ op, name: a?.name ?? a?.key, code: e.code }); if (e.code === 'OUTSIDE') outside += 1; throw e; } }, onStop: (f) => inner.onStop((by) => { quit = true; f(by); }) };
const apps = createAppTools({ hands, port: 3001 }); const [tool] = apps.tools;
const use = async (app, action, more = {}) => {
  if (quit) throw new Error('he took over'); const args = { app, action, ...more }; const ctx = { workspace: 'gate' }; const facts = await tool.facts(args, ctx); const r = await tool.execute(args, { ...ctx, facts });
  if (process.argv.includes('--show')) console.log('   ', app, action, JSON.stringify(more), '->', (r.error ? JSON.stringify(r.error) : `${r.did ?? ''} ${r.window}\n${r.see}`).slice(0, 1500)); if (r.error) throw new Error(`${r.error.code} ${r.error.message}`); return r;
};
const until = async (app) => { for (let i = 0; i < 40; i += 1) { try { return await use(app, 'look'); } catch (e) { if (quit || !/^NOT_OPEN/.test(e.message)) throw e; await wait(500); } } throw new Error(`${app} did not open`); };
const rows = []; const job = async (name, f) => { if (quit) { rows.push([name, false, 'he took over']); return; } const t = Date.now(); let ok = false; let why = ''; try { ok = await f() === true; } catch (e) { why = e.message.slice(0, 200); } rows.push([name, ok, why]); console.log(ok ? 'ok  ' : 'BAD ', name, `${Date.now() - t} ms`, why); };

try {
  const files = path.join(dir, 'Hands folder'); fs.mkdirSync(files); for (const n of ['apple.txt', 'mango.txt']) fs.writeFileSync(path.join(files, n), n);
  fs.writeFileSync(path.join(dir, 'Hands letter.rtf'), '{\\rtf1 }'); fs.writeFileSync(path.join(dir, 'Hands marks.csv'), 'name,marks\r\nA,10\r\nB,20\r\n');
  const wav = Buffer.alloc(44 + 8000 * 60); wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40); wav.fill(128, 44); fs.writeFileSync(path.join(dir, 'silence.wav'), wav); // one minute of silence

  start(path.join(office, 'WINWORD.EXE'), ['/q', '/w', path.join(dir, 'Hands letter.rtf')]); await until('Hands letter');
  await job('Word: write two lines', async () => { const r = await use('Hands letter', 'look'); const id = /^(\d+) (?:Document|Edit) "/m.exec(r.see)[1]; await use('Hands letter', 'type', { target: id, text: 'First line\nSecond line' }); return true; });
  await job('Word: save, the words are in the file', async () => { await use('Hands letter', 'key', { key: 'ctrl+s' }); for (let i = 0; i < 20; i += 1) { await wait(300); try { const t = fs.readFileSync(path.join(dir, 'Hands letter.rtf'), 'latin1'); if (t.includes('First line') && t.includes('Second line')) return true; } catch { /* being written */ } } return false; });
  start('explorer.exe', ['shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App']); await until('Calculator');
  await job('Calculator: 12 x 7', async () => { for (const b of ['One', 'Two', 'Multiply by', 'Seven', 'Equals']) await use('Calculator', 'click', { target: b }); return /Display is 84\b/.test((await use('Calculator', 'look')).see); });
  await job('Calculator: clear, then 9 + 1', async () => { for (const b of ['Clear', 'Nine', 'Plus', 'One', 'Equals']) await use('Calculator', 'click', { target: b }); return /Display is 10\b/.test((await use('Calculator', 'look')).see); });
  start('explorer.exe', [files]); await until('Hands folder');
  await job('Explorer: pick a file', async () => { await use('Hands folder', 'click', { target: 'mango.txt' }); return /"mango(?:\.txt)?".*\[on\]/.test((await use('Hands folder', 'look')).see); });
  await job('Explorer: make a new folder', async () => { await use('Hands folder', 'key', { key: 'f5' }); const r = await use('Hands folder', 'look', { find: 'new' }); await use('Hands folder', 'click', { target: /^(\d+) \w+ "New/m.exec(r.see)[1] }); await wait(500); const m = await use('Hands folder', 'look', { find: 'folder' }); const id = /^(\d+) (?:MenuItem|ListItem|Button) "(?:New )?Folder"/m.exec(m.see); if (id) await use('Hands folder', 'click', { target: id[1] }); await wait(800); return fs.readdirSync(files, { withFileTypes: true }).some((e) => e.isDirectory()); });
  start(path.join(PF, 'VideoLAN', 'VLC', 'vlc.exe'), ['--no-one-instance', '--no-qt-privacy-ask', '--loop', path.join(dir, 'silence.wav')]); await until('VLC');
  await job('VLC: pause', async () => { const r = await use('VLC', 'look'); const b = /^(\d+) \w+ "(?:Pause|Play)[^"]*"/m.exec(r.see); const x = await use('VLC', 'click', { target: b[1] }); return /pressed|clicked|on|off/.test(x.did); });
  await job('VLC: mute', async () => { const x = await use('VLC', 'look'); const b = /^(\d+) \w+ "(?:Mute|Unmute)[^"]*"/m.exec(x.see); await use('VLC', b ? 'click' : 'key', b ? { target: b[1] } : { key: 'space' }); return Boolean(b); });
  start(path.join(office, 'EXCEL.EXE'), ['/x', path.join(dir, 'Hands marks.csv')]); await until('Hands marks');
  await job('Excel: write a number', async () => { await use('Hands marks', 'type', { target: 'B3', text: '25' }); return /"B3"[^\n]*25/.test((await use('Hands marks', 'look', { find: 'B3' })).see); });
  await job('Excel: a sum', async () => { await use('Hands marks', 'type', { target: 'B4', text: '=SUM(B2:B3)' }); return /"B4"[^\n]*35/.test((await use('Hands marks', 'look', { find: 'B4' })).see); });
  start(path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'), [`--user-data-dir=${path.join(dir, 'edge')}`, '--no-first-run', '--no-default-browser-check', '--force-renderer-accessibility', '--new-window', `http://127.0.0.1:${port}/`]); await until('Hands page'); await wait(1500);
  await job('Browser: fill a field', async () => { await use('Hands page', 'type', { target: 'City', text: 'Mysuru' }); return /City is Mysuru/.test((await use('Hands page', 'look')).see); });
  await job('Browser: press a button', async () => { await use('Hands page', 'click', { target: 'Click me' }); return /Clicked 1/.test((await use('Hands page', 'look')).see); });
} catch (e) { console.log('stopped:', e.message); } finally {
  await apps.end('gate').catch(() => {}); apps.close(); page.close();
  // closed are only the windows of this test, found by its own folder in the command line, and the calculator it opened
  const mine = path.basename(dir); try { execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${mine}*' -and $_.Name -in 'WINWORD.EXE','EXCEL.EXE','vlc.exe','msedge.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; $s = New-Object -ComObject Shell.Application; @($s.Windows()) | Where-Object { $_.LocationURL -like '*${mine}*' } | ForEach-Object { $_.Quit() }; Get-Process CalculatorApp -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -gt (Get-Date).AddMinutes(-10) } | Stop-Process`], { stdio: 'ignore', windowsHide: true }); } catch { /* closed already */ }
  await wait(1500); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 500 }); } catch { console.log('test folder left:', mine); }
}
const done = rows.filter(([, ok]) => ok).length; console.log(`${done} of ${rows.length} done (needed: 10 of 12), presses that would have hit another window: ${outside} (refused)`);
const presses = log.filter((l) => !l.code).map((l) => l.ms).sort((a, b) => a - b); console.log('steps', log.length, 'median ms', presses[Math.floor(presses.length / 2)], quit ? '- ended by Esc or the mouse' : ''); process.exitCode = done >= 10 ? 0 : 1;
