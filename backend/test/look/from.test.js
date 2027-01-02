// MASTER I 4.9 (later list): the look from a picture or a web page. Nothing of the page is run or kept: only its colours, letters and corners are read.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { coloursOfPage, lookFrom, lookOfPage } from '../../src/look/from.js';
import { checkLook } from '../../src/look/index.js';
import { world } from '../control/world.js';

const hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min; if (!d) return null; const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
const near = (hex, want) => Math.min(Math.abs(hue(hex) - want), 360 - Math.abs(hue(hex) - want));

describe('a look from counted colours', () => {
  it('a light picture gives the light skin, a dark one graphite, a black one midnight', () => {
    expect(lookFrom({ colours: [['#f4efe6', 90], ['#c0392b', 10]] }).patch.skin).toBe('paper');
    expect(lookFrom({ colours: [['#2b2d33', 90], ['#c0392b', 10]] }).patch.skin).toBe('graphite');
    expect(lookFrom({ colours: [['#030406', 90], ['#c0392b', 10]] }).patch.skin).toBe('midnight');
  });
  it('takes the strongest colour, not the one with the most dots, and not a grey', () => {
    const { patch } = lookFrom({ colours: [['#8a8f94', 700], ['#9fa9ad', 200], ['#e67e22', 60], ['#3b5f52', 20]] });
    expect(near(patch.own, 28)).toBeLessThan(12);
  });
  it('near shades of one colour count together', () => {
    const { patch } = lookFrom({ colours: [['#1f6feb', 20], ['#2a74e6', 20], ['#1a63d8', 20], ['#e01b24', 30], ['#f2f2f2', 300]] });
    expect(near(patch.own, 215)).toBeLessThan(12);
  });
  it('red on both sides of the circle is still red, not its opposite', () => {
    const { patch } = lookFrom({ colours: [['#e0102a', 50], ['#e02410', 50], ['#111111', 100]] });
    expect(near(patch.own, 0)).toBeLessThan(15);
  });
  it('no colour at all: the quiet accent and no colour of its own', () => {
    expect(lookFrom({ colours: [['#101010', 50], ['#e0e0e0', 60], ['#8c8f90', 9]] }).patch).toMatchObject({ acc: 'ice', own: null });
  });
  it('says which colours it saw, and every patch passes the check of the look', () => {
    const got = lookFrom({ colours: [['#f4efe6', 90], ['#c0392b', 10], ['#2c7a4b', 6]], font: 'serif', round: 1.4 });
    expect(got.colours.length).toBeGreaterThan(1); expect(got.colours.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    expect(got.patch).toMatchObject({ font: 'serif', round: 1.4 }); expect(checkLook(got.patch).error).toBeUndefined();
  });
  it('nothing to count gives null', () => { expect(lookFrom({ colours: [] })).toBeNull(); });
});

const PAGE = `<!doctype html><html><head><meta name="theme-color" content="#0a7d4f"><link rel="stylesheet" href="/a.css"><link rel="alternate stylesheet" href="/other.css"><style>/* body{background:#000} */ body{margin:0;font-family:Georgia, 'Times New Roman', serif}</style></head><body><p style="color:#333">Hi</p></body></html>`;
const SHEET = ':root{--brand-primary:#0a7d4f;--ink:#222} body{background:#fffdf8;color:var(--ink)} a{color:rgb(10 125 79)} .btn{background-color:hsl(156, 85%, 26%);border-radius:14px} .card{border-radius:12px;border:1px solid #ddd} .warn{color:#d00}';

describe('a look from a web page', () => {
  it('reads background, main colour, letters and corners out of the page and its style sheet', () => {
    const got = lookFrom(coloursOfPage({ html: PAGE, css: SHEET }));
    expect(got.patch).toMatchObject({ skin: 'paper', font: 'serif', round: 1.4 }); expect(near(got.patch.own, 156)).toBeLessThan(12);
  });
  it('a dark page with square corners and typewriter letters', () => {
    const got = lookFrom(coloursOfPage({ html: '<style>html{background:#0b0d10;color:#eee;font:16px/1.5 "JetBrains Mono", monospace} button{background:#ff5c00;border-radius:0} a{color:#ff5c00}</style>', css: '' }));
    expect(got.patch).toMatchObject({ skin: 'midnight', font: 'mono', round: 0.2 }); expect(near(got.patch.own, 22)).toBeLessThan(12);
  });
  it('a background behind a variable is looked up, also through two of them', () => {
    expect(coloursOfPage({ html: '', css: ':root{--a:#101820;--bg:var(--a)} body{background:var(--bg, #fff)} a{color:#39f}' }).back).toBe('#101820');
  });
  it('the dark half of a page that has both does not win over the normal one', () => {
    expect(coloursOfPage({ html: '', css: 'body{background:#fff} a{color:#06c} @media (prefers-color-scheme: dark){body{background:#000}}' }).back).toBe('#ffffff');
  });
  it('a night dress on the page itself is not its normal one either, and very old pages count too', () => {
    expect(coloursOfPage({ html: '', css: ':root{--bg:#fff} html.theme-night{--bg:#111} body{background:var(--bg)} a{color:#06c}' }).back).toBe('#ffffff');
    expect(coloursOfPage({ html: '', css: 'html.big{--bg:#111} :root{--bg:#fff} html.huge{--bg:#222} body{background:var(--bg)}' }).back).toBe('#ffffff');
    expect(near(lookFrom(coloursOfPage({ html: '<td bgcolor="#ff6600">', css: '' })).patch.own, 24)).toBeLessThan(5);
  });
  it('a page with no colours at all: null, never a guess', () => { expect(lookFrom(coloursOfPage({ html: '<p>Hi</p>', css: '' }))).toBeNull(); });
  it('a very long, odd sheet does not hang him', () => {
    const t = Date.now(); coloursOfPage({ html: '<style>'.repeat(20_000), css: `${'a{'.repeat(200_000)}${'--x:var('.repeat(50_000)}${'/*'.repeat(100_000)}` }); expect(Date.now() - t).toBeLessThan(1500);
  });

  const site = (pages) => { const asked = []; return { asked, read: async (url, opts) => { asked.push([url, opts]); const p = pages[url]; if (!p) throw Object.assign(new Error('no such page'), { code: 'BAD_ANSWER' }); return { status: 200, headers: { 'content-type': p.type ?? 'text/html' }, url: p.url ?? url, text: p.text, cut: false }; } }; };
  it('asks for the page and its style sheets only, at most four, and adds https by itself', async () => {
    const s = site({ 'https://example.org/': { text: PAGE }, 'https://example.org/a.css': { text: SHEET, type: 'text/css' } });
    const got = await lookOfPage('example.org', { read: s.read });
    expect(got.patch.skin).toBe('paper'); expect(got.site).toBe('example.org'); expect(s.asked.map(([u]) => u)).toEqual(['https://example.org/', 'https://example.org/a.css']);
    const many = site({ 'https://example.org/': { text: `${Array.from({ length: 9 }, (_, i) => `<link rel=stylesheet href="s${i}.css">`).join('')}<style>a{color:#06c}</style>` } });
    await lookOfPage('https://example.org/', { read: many.read }); expect(many.asked.length).toBe(5);
  });
  it('a sheet that does not come is left out, the rest still counts', async () => {
    const s = site({ 'https://example.org/': { text: PAGE } });
    expect(near((await lookOfPage('https://example.org/', { read: s.read })).patch.own, 156)).toBeLessThan(12);
  });
  it('says plainly when it is no web address, no page, or has no colours', async () => {
    const s = site({ 'https://example.org/': { text: '%PDF-1.7', type: 'application/pdf' }, 'https://example.com/': { text: '<p>Hi</p>' } });
    for (const bad of ['', 'hello there', 'file:///c:/x', 'javascript:alert(1)']) await expect(lookOfPage(bad, { read: s.read })).rejects.toMatchObject({ code: 'BAD_ADDRESS' });
    await expect(lookOfPage('example.org', { read: s.read })).rejects.toMatchObject({ code: 'NO_LOOK' }); await expect(lookOfPage('example.com', { read: s.read })).rejects.toMatchObject({ code: 'NO_LOOK' });
  });
});

describe('the route', () => {
  let w; const pages = { 'https://example.org/': PAGE, 'https://example.org/a.css': SHEET }; const asked = [];
  beforeAll(async () => { w = await world('look-from'); w.make({ lookFrom: { read: async (url, opts) => { asked.push(url); const why = opts.barred(url); if (why) throw Object.assign(new Error(why), { code: 'BLOCKED_ADDRESS' }); if (!pages[url]) throw Object.assign(new Error('gone'), { code: 'NOT_REACHED' }); return { status: 200, headers: {}, url, text: pages[url], cut: false }; } } }); });
  afterAll(() => w.close());
  const ask = (body) => w.call('post', '/api/settings/look/from', body);

  it('a picture: the page sends only counted colours, and nothing changes before he sees it', async () => {
    const before = (await w.get('/api/settings/look')).body; const got = await ask({ colours: [['#f4efe6', 90], ['#c0392b', 10]] });
    expect(got.status).toBe(200); expect(got.body.patch.skin).toBe('paper'); expect((await w.get('/api/settings/look')).body).toEqual(before);
  });
  it('a web page', async () => { const got = await ask({ url: 'example.org' }); expect(got.status).toBe(200); expect(got.body).toMatchObject({ site: 'example.org', patch: { skin: 'paper', font: 'serif' } }); });
  it('wrong things are refused with a plain sentence', async () => {
    for (const bad of [{}, { colours: 'x' }, { colours: [['red', 1]] }, { colours: [['#ffffff', -1]] }, { colours: Array(5000).fill(['#ffffff', 1]) }, { url: 7 }, { url: 'no address' }]) { const got = await ask(bad); expect(got.status, JSON.stringify(bad).slice(0, 60)).toBe(400); expect(got.body.error.message).not.toMatch(/undefined|\[object/); }
  });
  it('a bank site is never opened, and a page that does not answer says so', async () => {
    expect((await ask({ url: 'https://netbanking.hdfcbank.com/' })).status).toBe(403); expect((await ask({ url: 'https://gone.example/' })).status).toBe(502);
  });
  it('offline, or with web pages switched off in Control, nothing leaves the laptop', async () => {
    asked.length = 0; await w.brain({ mode: 'offline' }); let got = await ask({ url: 'example.org' }); expect(got.status).toBe(409); expect(got.body.error.message).toMatch(/Offline/);
    await w.brain({ mode: 'smart' }); w.app.locals.control.apply({ id: 'web', level: 0 }); got = await ask({ url: 'example.org' });
    expect(got.status).toBe(409); expect(got.body.error.message).toMatch(/Control/); expect(asked).toEqual([]);
  });
});
