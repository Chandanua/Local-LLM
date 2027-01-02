// Part 7: "Teach Jarvis my voice" in the page, with a made-up microphone (one clip, again and again) and a made-up hearing. Nothing comes out of the speakers.
// From backend: node eval/page/teach-voice.mjs [--shots <folder>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { STEPS } from '../../src/voice/profile.js';
import { withSilence } from '../../src/voice/wav.js';
import { openWorld } from './world.mjs';

/* global window, document, navigator */
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : ''; };
const shots = arg('shots'); if (shots) fs.mkdirSync(shots, { recursive: true });
const own = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-teach-voice-')); const clip = path.join(own, 'mic.wav');
fs.writeFileSync(clip, withSilence(fs.readFileSync('D:\\sherpa\\test\\made-up\\cmd-01-bm_george.wav'), 2200));
let say = () => 'Jarvis.'; let calls = 0;
const w = await openWorld({
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${clip}`],
  deps: { stt: { transcribe: async () => { calls += 1; return { text: say(), ms: 1 }; }, status: async () => ({ up: true }), stop() {} }, earCount: async (wavs, level) => (level ? wavs.length : wavs.length - 4) },
});
const { page } = w; page.setDefaultTimeout(15000); let bad = 0; let id = '';
page.on('request', (q) => { id = /voice\/profile\/((?:name|line)-[\w-]+)$/.exec(q.url())?.[1] ?? id; }); // the made-up hearing knows which sentence it gets
const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`); };
try {
  await page.addInitScript(() => {
    window.orders = []; window.changes = []; window.tracks = []; let hear = () => {}; const state = { wake: true, muted: false, after: true, on: true, problem: '' };
    const mine = { earState: async () => ({ ...state }), onEar: (f) => { hear = f; return () => {}; }, earOrder: (o) => { window.orders.push(o); }, changeEar: async (p) => { window.changes.push(p); Object.assign(state, p); hear({ type: 'set', ...state }); return { ...state }; } };
    window.desktop = new Proxy(mine, { get: (o, k) => o[k] ?? (typeof k !== 'string' || k === 'then' ? undefined : /^on[A-Z]/.test(k) ? () => () => {} : async () => null) });
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => { const s = await ask(c); window.tracks.push(...s.getTracks()); return s; };
  });
  const open = async () => { await page.goto(w.url); await page.waitForTimeout(700); await page.keyboard.press('Control+,'); await page.locator('dialog.set').getByRole('button').filter({ hasText: /^Voice/ }).first().click(); await page.getByText('Teach Jarvis my voice').waitFor(); };
  const lesson = page.getByTestId('voice-lesson'); const button = (name) => page.getByRole('button', { name, exact: true });
  const at = (id, phase) => page.waitForFunction(([i, p]) => { const e = document.querySelector('[data-testid=voice-lesson]'); return e && e.dataset.step === i && (!p || e.dataset.phase === p); }, [id, phase], { timeout: 30000 });
  const shot = async (name) => { if (shots) { await page.waitForTimeout(250); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const live = () => page.evaluate(() => window.tracks.filter((t) => t.readyState === 'live').length);

  await open(); await shot('1-before');
  await button('Start').click(); await at('name-close-1', 'ready'); await shot('2-ready');
  check('the microphone is not open before he is ready', await live() === 0);
  await button('Start').click(); await at('name-close-1', 'now'); await shot('3-now');
  check('the ear waits meanwhile', (await page.evaluate(() => window.orders.at(-1))) === 'hold');
  await at('name-far-1', 'ready'); await shot('4-far'); check('five times the name, then a moment to walk away', calls === 5, { calls });
  await button('Stop for now').click(); await page.getByText('5 of 30 are done').waitFor(); await shot('5-part');
  check('stop lets go of the microphone and wakes the ear', await live() === 0 && (await page.evaluate(() => window.orders.at(-1))) === 'go');
  await open(); await button('Go on').click(); await at('name-far-1', 'ready'); check('after a new start he goes on where he stopped', true);
  await button('Start').click();
  for (const g of ['soft', 'music']) { await at(`name-${g}-1`, 'ready'); await button('I am ready').click(); }
  say = () => 'Something else.'; // the first sentence is not understood, three times
  await at('line-01', 'ready'); await button('I am ready').click(); await at('line-01', 'again'); await shot('6-again'); await at('line-01', 'stuck'); await shot('7-stuck');
  check('not understood three times: he may leave it out', await button('Leave this one out').isVisible());
  say = () => STEPS.find((s) => s.id === id)?.say ?? ''; const ids = STEPS.filter((s) => s.kind === 'line').map((s) => s.id);
  const begun = Date.now(); await button('Leave this one out').click();
  for (const next of ids.slice(1)) { await at(next, 'now'); if (next === 'line-03') { await button('Done').click(); await at(next, 'again'); check('"Done" before a word is said: once more', (await lesson.textContent()).includes('I heard nothing')); await at(next, 'now'); } if (next !== 'line-02') { await page.waitForTimeout(2600); if (await button('Done').isVisible()) await button('Done').click(); } }
  await page.getByText(/^I wake up at/).waitFor(); await shot('8-result');
  check('the sentences end by themselves or by "Done"', true, `${Math.round((Date.now() - begun) / 1000)} s`);
  const words = await page.getByText(/^I wake up at/).textContent(); check('the result in words', words === 'I wake up at 20 of 20 and get 100 of 100 words right.', words);
  check('the ear gets its level', (await page.evaluate(() => window.changes.at(-1)?.level)) === 1);
  const home = path.join(w.base, 'data', 'voice-profile'); const count = () => (fs.existsSync(path.join(home, 'clips')) ? fs.readdirSync(path.join(home, 'clips')).length : 0);
  check('29 recordings in his own folder', count() === 29, { count: count() });
  await button('Forget my voice').click(); await shot('9-sure'); check('he is asked first', count() === 29); await button('Yes, forget my voice').click(); await button('Start').waitFor();
  check('forgotten: no recording is left, the ear is as before', count() === 0 && (await page.evaluate(() => window.changes.at(-1)?.level)) === 0);
  await button('Start').click(); await button('Start').click(); await at('name-close-1', 'now'); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  check('closing the settings lets go of the microphone', await lesson.count() === 0 && await live() === 0 && (await page.evaluate(() => window.orders.at(-1))) === 'go');
  check('no errors in the page', w.problems.length === 0, w.problems);
} catch (e) { bad += 1; console.log(`NOT finished: ${e.message.split('\n')[0]}`); if (shots) await page.screenshot({ path: path.join(shots, 'broken.png') }).catch(() => {}); } finally { await w.close(); fs.rmSync(own, { recursive: true, force: true }); }
console.log(bad ? `${bad} NOT` : 'all ok'); process.exit(bad ? 1 : 0);
