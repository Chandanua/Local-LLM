// Part 5: a talk that begins with "Jarvis", on the real page with the real backend: the app's ear and the speech model are made up, nothing is heard or played.
// node eval/page/talk.mjs [--port 3012]. Gate (written before the first run): every line below is ok, 0 errors in the page.
/* global document, window, Event, KeyboardEvent */
import { openWorld } from './world.mjs';

const arg = (name, or) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : or);
const port = Number(arg('--port', 3012)); const log = console.log; console.log = () => {}; console.warn = () => {};
const w = await openWorld({ port, pagePort: port + 2200, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const { page } = w; page.setDefaultTimeout(6000); const wait = (ms) => page.waitForTimeout(ms);
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad += 1; log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`); };

await page.addInitScript(() => {
  window.orders = []; window.glows = []; window.changes = []; let hear = () => {};
  const state = { wake: true, muted: false, after: true, on: true, problem: '' };
  const own = {
    earState: async () => ({ ...state }), onEar: (f) => { hear = f; return () => {}; }, earOrder: (o) => { window.orders.push(o); },
    changeEar: async (p) => { window.changes.push(p); Object.assign(state, p); hear({ type: 'set', ...state }); return { ...state }; }, glow: (g) => { window.glows.push(g); },
  };
  window.desktop = new Proxy(own, { get: (o, k) => o[k] ?? (typeof k !== 'string' || k === 'then' ? undefined : /^on[A-Z]/.test(k) ? () => () => {} : async () => null) });
  window.say = (type, seconds = 1) => hear({ type, ...(type === 'said' ? { audio: new Uint8Array(32000 * seconds) } : {}) });
});
const hears = []; const asked = []; const sent = []; const warm = []; // what the made-up speech model answers next; how it was asked; what the page sent to the chat
await page.route('**/api/stt*', async (r) => { asked.push(r.request().url().includes('name=1')); const a = hears.shift() ?? { text: '' }; await new Promise((ok) => { setTimeout(ok, a.slow ?? 60); }); await r.fulfill(a.status ? { status: a.status, json: { error: { message: 'whisper is not there' } } } : { json: { ms: 50, audioMs: 1000, confidence: 0.9, noSpeechProb: 0.01, ...a } }); });
const wav = Buffer.alloc(44 + 4800); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 4800, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(4800, 40);
await page.route('**/api/tts', (r) => r.fulfill({ contentType: 'audio/wav', body: wav }));
page.on('request', (q) => { if (q.method() !== 'POST') return; if (q.url().endsWith('/api/chat')) sent.push(q.postDataJSON()); if (q.url().includes('/api/ready')) warm.push(q.url()); });

const overlay = () => page.locator('[data-testid="voice-overlay"]').count();
const orders = () => page.evaluate(() => window.orders.splice(0));
const talk = async (...list) => { for (const a of list) { hears.push(a); await page.evaluate(() => { window.say('start'); }); await wait(80); await page.evaluate(() => { window.say('said'); }); } };
const until = async (what, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await what()) return Date.now() - t; await wait(50); } return -1; };
const lastText = () => { const m = sent.at(-1); return m ? (m.message ?? m.messages?.at(-1)?.content ?? m.text ?? JSON.stringify(m).slice(0, 200)) : ''; };

try {
  await page.goto(w.url); await page.waitForSelector('textarea', { timeout: 60_000 }); await wait(600);
  check('the side says Say “Jarvis”', (await page.locator('.hey').innerText()).includes('Say “Jarvis”'));

  // 1. it only sounded like his name
  await page.evaluate(() => window.say('wake')); await wait(50);
  check('the light is asked for at once, the page itself stays as it is', (await page.evaluate(() => window.glows.at(-1)?.label)) === 'Listening' && (await overlay()) === 0);
  await talk({ text: 'the service was good', named: false }); await until(async () => (await page.evaluate(() => window.orders.includes('go'))), 2000);
  const o1 = await orders();
  check('not his name: nothing is sent, nothing is shown, he waits for the word again', o1.join() === 'here,go' && sent.length === 0 && (await overlay()) === 0 && (await page.evaluate(() => window.glows.at(-1))) === null && (await page.locator('[data-testid="voice-state"]').count()) === 0, o1);
  check('the first words are read for his name, and the voice is warmed up', asked.every(Boolean) && warm.some((u) => u.includes('voice=1')));

  // 2. a talk: on another page of the app, two sentences, then silence
  await page.evaluate(() => { [...document.querySelectorAll('nav button, aside button')].find((b) => /Projects/.test(b.textContent))?.click(); }); await wait(300);
  await page.evaluate(() => window.say('wake')); await talk({ text: 'what is the capital of France', named: true });
  const seen = await until(async () => (await overlay()) === 1); check('his name: the voice screen comes', seen >= 0, `${seen} ms`);
  const a1 = await until(() => sent.length === 1); check('the words are sent without his name, as a talk', a1 >= 0 && lastText() === 'what is the capital of France' && sent[0].voiceMode === true, lastText());
  check('the chat is in front', await page.locator('.chatpage').evaluate((el) => !el.hidden));
  await wait(1500); await talk({ text: 'and of Spain', named: false }); await until(() => sent.length === 2);
  check('the next sentence needs no name', lastText() === 'and of Spain', lastText());
  await wait(1000); const quiet = await until(async () => (await overlay()) === 0, 15_000); const o2 = await orders();
  check('after 8 seconds of silence the talk is over', quiet > 5000 && quiet < 10_500 && o2[0] === 'here' && o2.at(-1) === 'go', `${quiet} ms, ${[...new Set(o2)]}`);

  // 3. "Keep listening after an answer" is off
  await page.evaluate(() => window.desktop.changeEar({ after: false })); await page.evaluate(() => window.say('wake')); await talk({ text: 'say hello', named: true }); await until(() => sent.length === 3);
  const short = await until(async () => (await overlay()) === 0, 9000); check('with the switch off he stops listening right after the answer', short > 0 && short < 5000, `${short} ms`);
  await page.evaluate(() => window.desktop.changeEar({ after: true })); await orders();

  // 4. not sure about a name
  await page.evaluate(() => window.say('wake')); await talk({ text: 'open what sap better', named: true, maybe: { name: 'WhatsApp Beta', text: 'open WhatsApp Beta' } });
  const q = await until(async () => (await page.locator('[data-yesno]').count()) > 0 && (await page.locator('[data-yesno]').first().innerText()).includes('Did you say WhatsApp Beta?')); check('not sure: he asks, and nothing was sent', q >= 0 && sent.length === 3);
  await wait(1800); await talk({ text: 'yes', named: false }); await until(() => sent.length === 4);
  check('a spoken yes sends the right name', lastText() === 'open WhatsApp Beta', lastText());

  // 5. only his name, then the words
  await wait(700); await page.evaluate(() => window.say('end')); await wait(200); check('the app ends the talk: the voice screen goes', (await overlay()) === 0); await orders();
  await page.evaluate(() => window.say('wake')); await talk({ text: '', named: true }); await until(async () => (await overlay()) === 1);
  await wait(300); check('only “Jarvis”: he listens on, without an error', (await overlay()) === 1 && !/did not hear/i.test(await page.locator('[data-testid="voice-overlay"]').innerText()));
  await talk({ text: 'tell me a story', named: false }); await until(() => sent.length === 5); check('and the words after it count', lastText() === 'tell me a story', lastText());

  // 6. mute in the middle of a talk, and the button while muted
  await wait(700); await page.evaluate(() => window.desktop.changeEar({ muted: true })); await wait(300);
  check('Mute ends the talk', (await overlay()) === 0 && (await page.locator('.hey').innerText()).includes('muted'));
  await page.evaluate(() => window.say('said')); await wait(300); check('words that come after that are dropped', sent.length === 5);
  await page.evaluate(() => window.dispatchEvent(new Event('jarvis:voice-mode'))); await wait(500);
  check('muted: the voice button opens no microphone and offers Unmute', (await overlay()) === 0 && (await page.getByRole('button', { name: 'Unmute' }).count()) === 1);
  await page.getByRole('button', { name: 'Unmute' }).click(); await wait(200); check('Unmute works', (await page.evaluate(() => window.changes.at(-1)?.muted)) === false && (await page.locator('.hey').innerText()).includes('Say')); await orders();

  // 7. in a call
  await page.evaluate(() => { window.say('wake'); window.say('call'); }); await talk({ text: 'delete everything', named: true }); await wait(600);
  check('in a call nothing said there is for him', (await overlay()) === 0 && sent.length === 5 && hears.length === 1); hears.length = 0;
  const over = await until(async () => (await page.evaluate(() => window.orders.includes('go'))), 6000); check('and he goes back to waiting', over >= 0); await orders();

  // 8. the ears do not work
  await page.evaluate(() => window.say('wake')); await talk({ status: 503 }); await wait(500);
  check('no speech model: said once in the capsule', (await page.evaluate(() => window.glows.at(-1)))?.bad === true); await until(async () => (await page.evaluate(() => window.orders.includes('go'))), 6000); await orders();

  // 9. the button's own hands-free talk borrows the microphone from the ear
  await page.evaluate(() => window.dispatchEvent(new Event('jarvis:voice-mode'))); await until(async () => (await overlay()) === 1, 15_000); const o9 = await orders();
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))); await wait(400); if (await overlay()) await page.locator('[data-testid="voice-overlay"] button').last().click(); await wait(600); const o9b = await orders();
  check('the voice button: the ear lets the microphone go and gets it back', o9[0] === 'hold' && o9b.at(-1) === 'go', [o9, o9b]);
  const ugly = w.problems.filter((x) => !/503/.test(x)); check('no errors in the page', ugly.length === 0, ugly.slice(0, 3));
} catch (err) { bad += 1; log(`NOT finished: ${err.message.split('\n')[0]}`); log(w.problems.slice(0, 5).join('\n')); if (arg('--shot')) await page.screenshot({ path: arg('--shot') }); } finally { await w.close(); }
log(bad ? `${bad} not ok` : 'all ok'); process.exit(bad ? 1 : 0);
