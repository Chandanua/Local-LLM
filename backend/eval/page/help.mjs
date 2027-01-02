// Part 7, help with selected text.
//   node eval/page/help.mjs [--shots <folder>]   the small window (hidden browser, made-up brain)
//   node eval/page/help.mjs --window             the real Windows helper reads marked text in a small test window of our own. Needs the PC unlocked and unused for 5 minutes (--show: do it anyway)
// GATES (fixed before the first run): marked text arrives letter for letter; the password field is never read; the clipboard is the same before and after.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHands } from '../../../desktop/src/lib/hands.mjs';
import { FRONT } from './front.mjs';
/* global window, navigator */

let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`); }; const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const TEXT = 'The library stays open until 22:00 from Monday on, and every student may borrow 6 books for 14 days; a book that comes back late costs 5 rupees a day.';

async function pageHalf() {
  const at = process.argv.indexOf('--shots'); const shots = at > 0 ? process.argv[at + 1] : null; if (shots) fs.mkdirSync(shots, { recursive: true }); const { openWorld } = await import('./world.mjs'); let asked = 0; let broken = false;
  const w = await openWorld({ deps: { helpThink: async (p) => { asked += 1; await wait(250); if (broken) throw new Error('fetch failed'); return /into Hindi/.test(p) ? 'पुस्तकालय सोमवार से 22:00 बजे तक खुला है, 6 किताबें 14 दिन के लिए, देर होने पर 5 रुपये रोज़।' : /into German/.test(p) ? 'Die Bibliothek ist ab Montag bis 22:00 offen, 6 Bücher für 14 Tage, 5 Rupien pro Tag.' : /much shorter/.test(p) ? 'Library open until 22:00 from Monday; 6 books for 14 days; 5 rupees a day when late.' : 'From Monday you can stay longer in the library.'; } } });
  const { page } = w; page.setDefaultTimeout(15000); const seen = (t) => page.getByText(t, { exact: false }).first().waitFor().then(() => true, () => false); const shot = async (n) => { if (shots) { await wait(300); await page.screenshot({ path: path.join(shots, `${n}.png`) }); } };
  try {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']); await page.setViewportSize({ width: 520, height: 470 });
    await page.addInitScript((text) => { let n = 1; const mine = { onHelp: (f) => { window.help = (m) => { n += 1; f({ ...m, n }); }; }, helpNow: async () => ({ text, why: '', n: 1 }) }; window.desktop = new Proxy(mine, { get: (o, k) => o[k] ?? (typeof k !== 'string' || k === 'then' ? undefined : /^on[A-Z]/.test(k) ? () => () => {} : async () => null) }); }, TEXT);
    await page.goto(`${w.url}/?help=1`); check('the marked text stands there', await seen('The library stays open')); check('nothing is asked by itself', asked === 0); await shot('1-marked');
    await page.keyboard.press('Enter'); check('the first button has the keyboard: Explain', await seen('you can stay longer')); await page.getByRole('button', { name: 'Shorten' }).click(); check('Shorten', await seen('Library open until 22:00')); await shot('2-short');
    await page.getByRole('button', { name: 'Copy' }).click(); check('Copy', await seen('Copied') && (await page.evaluate(() => navigator.clipboard.readText())).startsWith('Library open until')); await page.getByRole('button', { name: 'Translate' }).click(); check('Translate, into Hindi at the start', await seen('पुस्तकालय')); await shot('3-hindi'); await page.getByLabel('Into').selectOption('German'); check('another language', await seen('Die Bibliothek')); check('the numbers agree: no note', await page.locator('.hint').count() === 0);
    await page.evaluate(() => window.help({ text: 'कल छुट्टी है।', why: '' })); check('new text: the old answer is gone', await seen('कल छुट्टी है।') && await page.locator('.answer').count() === 0); broken = true; await page.getByRole('button', { name: 'Explain' }).click(); check('no brain: a plain word', await seen('My brain on this laptop does not answer')); await shot('4-nobrain');
    await page.evaluate(() => window.help({ text: '', why: 'Mark some text first, then press the keys.' })); check('nothing marked: no buttons', await seen('Mark some text first') && await page.getByRole('button').count() === 0); await page.evaluate(() => window.help({ text: 'These words had no place.', why: 'I could not write there.', lost: true })); check('dictated words that had no place: only Copy', await seen('These words had no place.') && await page.getByRole('button').count() === 1); await shot('5-lost');
    const real = w.problems.filter((p) => !/50[23]/.test(JSON.stringify(p))); check('no errors in the page', real.length === 0, real);
  } finally { await w.close(); }
}

const FORM = `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.Text = 'Marked text test'; $f.Width = 420; $f.Height = 180; $f.TopMost = $true; $f.StartPosition = 'CenterScreen'
$b = @(); foreach ($i in 0..1) { $t = New-Object Windows.Forms.TextBox; $t.Left = 20; $t.Top = 20 + 45 * $i; $t.Width = 360; $f.Controls.Add($t); $b += $t }; $b[1].UseSystemPasswordChar = $true; $b[0].Text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(`${TEXT} ₹ – “é” 👍`, 'utf8').toString('base64')}')); $b[1].Text = 'secret'
$q = [Collections.Concurrent.ConcurrentQueue[string]]::new(); $ps = [PowerShell]::Create().AddScript({ param($q) while (($l = [Console]::In.ReadLine()) -ne $null) { $q.Enqueue($l) }; $q.Enqueue('end') }).AddArgument($q); $null = $ps.BeginInvoke()
$m = New-Object Windows.Forms.Timer; $m.Interval = 30; $m.Add_Tick({ $l = ''; while ($q.TryDequeue([ref]$l)) { if ($l -eq 'end') { $f.Close() } elseif ($l -match '^mark (\\d) (\\d)') { Front; $x = $b[[int]$Matches[1]]; $f.ActiveControl = $x; $null = $x.Focus(); if ($Matches[2] -eq '1') { $x.SelectAll() } else { $x.Select(0, 0) }; [Console]::Out.WriteLine('marked') } } }); $m.Start()
${FRONT}
$f.Add_Shown({ Front; [Console]::Out.WriteLine($f.Handle.ToInt64()) }); [Windows.Forms.Application]::Run($f)`;
async function windowHalf() {
  const ps = (c) => execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', c], { encoding: 'utf8', windowsHide: true }).trim();
  const [locked, idle] = ps("Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class I { [StructLayout(LayoutKind.Sequential)] struct L { public uint s, t; } [DllImport(\"user32.dll\")] static extern bool GetLastInputInfo(ref L l); public static uint Idle() { L l = new L(); l.s = 8; GetLastInputInfo(ref l); return ((uint)Environment.TickCount - l.t) / 1000; } }'; $s = (Get-Process -Id $PID).SessionId; \"$(@(Get-Process LogonUI -ErrorAction SilentlyContinue | Where-Object SessionId -eq $s).Count) $([I]::Idle())\"").split(' ').map(Number);
  if (locked) { console.log('The PC is locked: a window of ours would not come to the front. Not now.'); process.exit(2); } if (idle < 300 && !process.argv.includes('--show')) { console.log(`The PC was used ${idle} s ago. Not now.`); process.exit(2); }
  const number = () => ps("Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class N { [DllImport(\"user32.dll\")] public static extern uint GetClipboardSequenceNumber(); }'; [N]::GetClipboardSequenceNumber()"); // (only the number of the last change: his clipboard is not read)
  const c = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', FORM], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] }); const lines = []; c.stdout.setEncoding('utf8'); c.stdout.on('data', (d) => lines.push(...d.trim().split(/\r?\n/))); const next = async () => { for (let i = 0; i < 300 && !lines.length; i += 1) await wait(50); return lines.shift(); }; const ask = async (q) => { c.stdin.write(`${q}\n`); await next(); await wait(250); };
  const h = createHands({ log: (m) => console.log(m) });
  try {
    const own = await next(); await wait(400); const before = number(); await ask('mark 0 1'); if ((await h.look()).win !== own) { bad += 1; console.log('NOT my window is in front: nothing read'); return; } // never the marked text of somebody else
    let t = Date.now(); let a = await h.selected(); const first = Date.now() - t; check('marked text, letter for letter', a.is === 'text' && a.text === `${TEXT} ₹ – “é” 👍`, { is: a.is, first }); t = Date.now(); await h.selected(); check('the second time under 300 ms', Date.now() - t < 300, `${Date.now() - t} ms`);
    await ask('mark 0 0'); a = await h.selected(); check('nothing marked', a.is === 'nothing', a.is); await ask('mark 1 1'); a = await h.selected(); check('the password field is not read', a.is === 'password' && a.text === ''); check('and not copied', await h.copy(a.win) === 'password'); check('the clipboard was not touched', number() === before);
  } finally { h.stop(); c.stdin.end(); setTimeout(() => c.kill(), 2000).unref(); }
}
await (process.argv.includes('--window') ? windowHalf() : pageHalf()); console.log(bad ? `${bad} NOT ok` : 'all ok'); process.exit(bad ? 1 : 0);
