// Part 7, dictate anywhere. Two halves, each with made-up things only:
//   node eval/page/dictate.mjs            the chat page and its microphone: opens, hears, lets go (hidden browser, made-up sound and hearing)
//   node eval/page/dictate.mjs --window   the real Windows helper on a small test window of our own: a text field, a password field, a read-only one. Needs the PC unlocked and unused for 5 minutes (--show: do it anyway)
// GATES (fixed before the first run): 0 letters in the password field and in the read-only one; the text arrives letter for letter; the microphone is free after every take.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHands } from '../../../desktop/src/lib/hands.mjs';
import { withSilence } from '../../src/voice/wav.js';
import { FRONT } from './front.mjs';

/* global window, navigator */
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`); };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function pageHalf() {
  const { openWorld } = await import('./world.mjs'); const own = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-dictate-')); const clip = path.join(own, 'mic.wav'); fs.writeFileSync(clip, withSilence(fs.readFileSync('D:\\sherpa\\test\\made-up\\cmd-01-bm_george.wav'), 1000));
  let heard = 0;
  const w = await openWorld({ args: ['--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${clip}`], deps: { stt: { transcribe: async (wav) => { heard = wav.length; return { text: 'These are my words.', ms: 1 }; }, status: async () => ({ up: true }), stop() {} } } });
  const { page } = w; page.setDefaultTimeout(15000);
  try {
    await page.addInitScript(() => {
      window.orders = []; window.back = []; window.tracks = []; const state = { wake: true, muted: false, after: true, on: true, problem: '' }; let key = 'Control+Alt+D';
      const mine = { earState: async () => ({ ...state }), onEar: () => () => {}, earOrder: (o) => { window.orders.push(o); }, changeEar: async () => ({ ...state }), onDictate: (f) => { window.tellPage = f; }, dictated: (m) => { window.back.push(m); }, keysState: async () => ({ dictate: { key, problem: '' }, help: { key: 'F9', problem: '' } }), changeKeys: async (name, k) => { key = k; return { dictate: { key, problem: k === 'F8' ? 'taken' : '' }, help: { key: 'F9', problem: '' } }; } };
      window.desktop = new Proxy(mine, { get: (o, k) => o[k] ?? (typeof k !== 'string' || k === 'then' ? undefined : /^on[A-Z]/.test(k) ? () => () => {} : async () => null) });
      const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => { const s = await ask(c); window.tracks.push(...s.getTracks()); return s; };
    });
    await page.goto(w.url); await page.waitForFunction(() => window.tellPage); const live = () => page.evaluate(() => window.tracks.filter((t) => t.readyState === 'live').length); const back = () => page.evaluate(() => window.back); const until = (n) => page.waitForFunction((c) => window.back.length >= c, n);
    check('before the keys: no microphone', await live() === 0 && await page.evaluate(() => window.tracks.length) === 0);
    await page.evaluate(() => window.tellPage({ id: 1, go: 'open' })); await until(1); check('keys down: the microphone is open, and the page says so', (await back())[0].on === true && await live() === 1); await page.waitForTimeout(900);
    await page.evaluate(() => window.tellPage({ id: 1, go: 'stop' })); await until(2); check('let go: the words come back', (await back())[1].text === 'These are my words.' && heard > 20000, heard); check('and the microphone is free', await live() === 0);
    check('the ear waited meanwhile and goes on', (await page.evaluate(() => window.orders.join())).endsWith('hold,go'), await page.evaluate(() => window.orders.join()));
    await page.evaluate(() => { window.tellPage({ id: 2, go: 'open' }); window.tellPage({ id: 2, go: 'cancel' }); }); await page.waitForTimeout(700); check('only touched the keys: nothing stays open, nothing is heard', await live() === 0 && (await back()).length === 2);
    await page.keyboard.press('Control+,'); await page.locator('dialog.set').getByRole('button').filter({ hasText: /^Voice/ }).first().click(); const keys = page.getByRole('radiogroup', { name: 'Keys for dictation' }); await keys.getByRole('radio', { name: 'F8' }).click();
    check('other keys in Settings, and a plain word when they are taken', await page.getByText('Another program uses these keys.').waitFor().then(() => true, () => false)); await keys.getByRole('radio', { name: 'Off' }).click(); check('off', await keys.getByRole('radio', { name: 'Off' }).getAttribute('aria-checked') === 'true');
    const real = w.problems.filter((p) => !/status of (4|5)\d\d/.test(String(p.text ?? p))); check('no errors in the page', real.length === 0, real);
  } finally { await w.close(); fs.rmSync(own, { recursive: true, force: true }); }
}

// A window of our own, in front for a few seconds. It tells on its output what stands in each field.
const FORM = `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.Text = 'Dictation test'; $f.Width = 420; $f.Height = 300; $f.TopMost = $true; $f.StartPosition = 'CenterScreen'
$b = @(); foreach ($i in 0..2) { $t = New-Object Windows.Forms.TextBox; $t.Left = 20; $t.Top = 20 + 45 * $i; $t.Width = 360; $f.Controls.Add($t); $b += $t }; $b[1].UseSystemPasswordChar = $true; $b[2].ReadOnly = $true; $v = New-Object Windows.Forms.ListView; $v.View = 'Details'; $null = $v.Columns.Add('Name', 300); $v.LabelEdit = $true; $v.Left = 20; $v.Top = 155; $v.Width = 360; $v.Height = 90; $null = $v.Items.Add('a file'); $null = $v.Items.Add('kilo'); $f.Controls.Add($v); $b += $v
$q = [Collections.Concurrent.ConcurrentQueue[string]]::new(); $ps = [PowerShell]::Create().AddScript({ param($q) while (($l = [Console]::In.ReadLine()) -ne $null) { $q.Enqueue($l) }; $q.Enqueue('end') }).AddArgument($q); $null = $ps.BeginInvoke()
$m = New-Object Windows.Forms.Timer; $m.Interval = 30; $m.Add_Tick({ $l = ''; while ($q.TryDequeue([ref]$l)) { if ($l -eq 'end') { $f.Close() } elseif ($l -match '^focus (\\d)') { Front; $k = [int]$Matches[1]; $f.ActiveControl = $b[$k]; $null = $b[$k].Focus(); if ($Matches[1] -eq '3') { $b[3].Items[0].Selected = $true; $b[3].Items[0].Focused = $true }; [Console]::Out.WriteLine('focused') } elseif ($l -eq 'read') { [Console]::Out.WriteLine((($b[0..2] | ForEach-Object { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($_.Text)) }) -join '|')) } } }); $m.Start()
${FRONT}
$f.Add_Shown({ Front; [Console]::Out.WriteLine($f.Handle.ToInt64()) }); [Windows.Forms.Application]::Run($f)`;
async function windowHalf() {
  const ps = (c) => execFileSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8', windowsHide: true }).trim();
  const [locked, idle] = ps("Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class I { [StructLayout(LayoutKind.Sequential)] struct L { public uint s, t; } [DllImport(\"user32.dll\")] static extern bool GetLastInputInfo(ref L l); public static uint Idle() { L l = new L(); l.s = 8; GetLastInputInfo(ref l); return ((uint)Environment.TickCount - l.t) / 1000; } }'; $s = (Get-Process -Id $PID).SessionId; \"$(@(Get-Process LogonUI -ErrorAction SilentlyContinue | Where-Object SessionId -eq $s).Count) $([I]::Idle())\"").split(' ').map(Number);
  if (locked) { console.log('The PC is locked: a window of ours would not come to the front. Not now.'); process.exit(2); } if (idle < 300 && !process.argv.includes('--show')) { console.log(`The PC was used ${idle} s ago. Not now.`); process.exit(2); }
  const c = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', FORM], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] }); const lines = []; let said = ''; c.stdout.setEncoding('utf8'); c.stdout.on('data', (d) => { said += d; let at; while ((at = said.indexOf('\n')) >= 0) { lines.push(said.slice(0, at).trim()); said = said.slice(at + 1); } });
  const next = async () => { for (let i = 0; i < 300 && !lines.length; i += 1) await wait(50); return lines.shift() ?? ''; }; const ask = async (q) => { c.stdin.write(`${q}\n`); return next(); }; const fields = async () => (await ask('read')).split('|').map((t) => Buffer.from(t, 'base64').toString('utf8'));
  const h = createHands({ log: (m) => console.log(m) });
  try {
    const own = await next(); await wait(400); await ask('focus 0'); await wait(200); let at = await h.look(); const win = at.win; if (win !== own) { bad += 1; console.log('NOT my window is in front: nothing written'); return; } // never a letter into a window that is not ours
    check('a text field is a field', at.is === 'field', at); const text = 'Grüße, 5 kg of rice for ₹250 – “thanks” 👍. '.repeat(4); const t0 = Date.now(); check('written', await h.type(win, text) === 'typed', `${Date.now() - t0} ms`); await wait(300); check('letter for letter', (await fields())[0] === text, (await fields())[0].slice(0, 60));
    await ask('focus 1'); await wait(200); at = await h.look(); check('a password field is seen', at.is === 'password', at); check('nothing is written there', await h.type(win, 'secret') === 'password'); await ask('focus 2'); await wait(200); at = await h.look(); check('a read-only field is none', at.is === 'none', at); check('nothing is written there either', await h.type(win, 'nothing') === 'none'); await ask('focus 3'); await wait(200); at = await h.look(); check('a list of files is no text field', at.win === own && at.is === 'none', at); check('another window: not written', await h.type('1', 'nothing') === 'moved');
    await wait(300); const end = await fields(); check('password and read-only field are empty', end[1] === '' && end[2] === '');
  } finally { h.stop(); c.stdin.end(); setTimeout(() => c.kill(), 2000).unref(); }
}
await (process.argv.includes('--window') ? windowHalf() : pageHalf()); console.log(bad ? `${bad} NOT ok` : 'all ok'); process.exit(bad ? 1 : 0);
