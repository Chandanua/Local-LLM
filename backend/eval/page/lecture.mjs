// Part 7, lecture notes in the real page: a made-up microphone plays a made-up lecture (hidden browser, hearing and brain made up, nothing of the real app).
//   node eval/page/lecture.mjs [--shots <folder>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseWav, withSilence } from '../../src/voice/wav.js';
import { openWorld } from './world.mjs';
/* global window, navigator, document */

const at = process.argv.indexOf('--shots'); const shots = at > 0 ? process.argv[at + 1] : null; if (shots) fs.mkdirSync(shots, { recursive: true });
const own = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-lecture-')); const clip = path.join(own, 'mic.wav'); fs.writeFileSync(clip, withSilence(fs.readFileSync('D:\\sherpa\\test\\made-up\\cmd-01-bm_george.wav'), 600));
const SAID = ['The heart has four chambers. Blood from the body comes into the right atrium.', 'The valves stop the blood from flowing back. A normal heart beats about 72 times in a minute.']; const pieces = []; let down = false;
const w = await openWorld({
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${clip}`],
  deps: { stt: { transcribe: async (wav) => { pieces.push(parseWav(wav).durationMs); return { text: SAID[pieces.length - 1] ?? '', ms: 1 }; }, status: async () => ({ up: true }), stop() {} },
    lectureThink: async (p) => JSON.stringify(p.includes('notes of one lecture') ? { title: 'How the heart works', summary: 'The heart has four chambers. Its valves stop the blood from flowing back.' } : { points: ['The heart has four chambers.', 'The valves stop the blood from flowing back.'], cards: [{ question: 'How many chambers does the heart have?', answer: 'Four' }, { question: 'How often does a normal heart beat in a minute?', answer: 'About 72 times' }] }) },
});
const { page } = w; page.setDefaultTimeout(15000); let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`); };
const shot = async (name) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } }; const seen = (loc) => loc.waitFor().then(() => true, () => false);
try {
  await page.addInitScript(() => { window.tracks = []; const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => { const s = await ask(c); window.tracks.push(...s.getTracks()); return s; }; });
  await page.route('**/api/lectures/*/piece*', (r) => (down ? r.abort() : r.continue())); await page.goto(w.url); const live = () => page.evaluate(() => window.tracks.filter((t) => t.readyState === 'live').length);
  await page.locator('[data-ed="nav-lectures"]').click(); check('the page opens, nothing recorded yet', await seen(page.getByText('Nothing recorded yet.'))); await shot('1-empty');
  await page.getByRole('button', { name: 'Record', exact: true }).click(); check('the red light is on', await seen(page.locator('.recbox.on'))); check('the microphone is open', await live() === 1); await page.waitForTimeout(2500); await shot('2-recording');
  await page.locator('[data-ed="nav-library"]').click(); const sign = page.locator('.recsign'); check('on another page the recording goes on, and a sign says so', await seen(sign) && await live() === 1); await shot('3-sign'); down = true; await page.waitForTimeout(28_500);
  check('Jarvis does not answer for a moment: the recording goes on', await live() === 1); await sign.click(); check('and it is said', await seen(page.getByText('I keep the recording and send it again.'))); down = false; await page.waitForFunction(() => !document.querySelector('.recbox .bad-word')); check('the piece that waited has arrived, cut between 20 and 28 seconds', pieces.length === 1 && pieces[0] >= 20_000 && pieces[0] <= 28_000, pieces);
  await page.getByRole('switch', { name: 'Keep the recording' }).click(); await page.getByRole('button', { name: 'Stop the recording' }).click(); check('stopped: the microphone is free', await page.waitForFunction(() => window.tracks.every((t) => t.readyState === 'ended')).then(() => true, () => false));
  check('the notes stand there, with a title', await seen(page.getByRole('heading', { name: 'How the heart works' }))); check('summary, points and the whole text', await seen(page.getByText('Its valves stop the blood from flowing back.')) && await page.locator('.dots li').count() === 2 && await page.locator('.heard').count() === 2); check('no sound is lost: the pieces are as long as the recording', Math.abs(pieces.reduce((a, b) => a + b, 0) - await page.evaluate(async () => { const { lectures } = await (await window.fetch('/api/lectures')).json(); return lectures[0].seconds * 1000; })) < 1000, pieces);
  const card = page.locator('.quiz .card').first(); await card.click(); check('a quiz card turns', (await card.textContent()).includes('Four')); await shot('4-notes'); check('kept: the recording can be played', await page.locator('audio').evaluate((a) => new Promise((r) => { a.onloadedmetadata = () => r(a.duration); a.onerror = () => r(0); a.preload = 'metadata'; a.load(); })) > 25);
  await page.getByTitle('Give it another name').click(); await page.getByLabel('Name of the lecture').fill('Biology 3'); await page.keyboard.press('Enter'); check('another name', await seen(page.getByRole('heading', { name: 'Biology 3' })));
  await page.getByRole('button', { name: 'All lectures' }).click(); await page.getByRole('button', { name: 'Remove Biology 3' }).click(); check('removed', await seen(page.getByText('Nothing recorded yet.'))); await page.getByRole('button', { name: 'Undo' }).click(); check('and taken back', await seen(page.getByRole('button', { name: 'Biology 3', exact: true }))); await shot('5-list');
  const real = w.problems.filter((p) => !/piece|ERR_FAILED/.test(JSON.stringify(p))); check('no errors in the page', real.length === 0, real);
} finally { await w.close(); fs.rmSync(own, { recursive: true, force: true }); }
console.log(bad ? `${bad} NOT ok` : 'all ok'); process.exit(bad ? 1 : 0);
