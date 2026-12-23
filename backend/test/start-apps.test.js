// MASTER I, I1 B3: "Open WhatsApp" from the Start menu list. Sound-alike matching, the one explorer.exe call, the AppID check, the window
// check over time, and host.openApp / the open_app tool on top of it. Nothing here starts a real app: run() is a fake everywhere, except one
// test that lets PowerShell only PARSE the fixed scripts.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  appIdProblem, createStartApps, dlRatio, matchApp, metaphone, minimalEnv, normalizeName, parseStartApps, SCRIPTS, START_ENV_KEYS, windowMatches,
} from '../src/sandbox/start-apps.js';
import { openReply } from '../src/chat/open-reply.js';
import { createHost, HostError, TEMPLATES } from '../src/sandbox/host.js';
import { createHostTools } from '../src/tools/host.js';
import { createRegistry } from '../src/tools/registry.js';

const onWindows = process.platform === 'win32';
const roots = [];
afterAll(() => { for (const d of roots) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

// A Start menu like a real one (names and AppIDs as Get-StartApps gives them), plus three entries that must never be offered.
const START = [
  ['WhatsApp', '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'],
  ['WhatsApp Beta', '5319275A.51895FA4EA97F_cv1g1gvanyjgm!App'],
  ['Calculator', 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App'],
  ['Notepad', 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'],
  ['Notepad++', '{6D809377-6AF0-444B-8957-A3773F02200E}\\Notepad++\\notepad++.exe'],
  ['Visual Studio Code', 'Microsoft.VisualStudioCode'],
  ['Visual Studio 2022', 'VisualStudio.8f4e1a2b'],
  ['Word', 'Microsoft.Office.WINWORD.EXE.15'],
  ['Excel', 'Microsoft.Office.EXCEL.EXE.15'],
  ['PowerPoint', 'Microsoft.Office.POWERPNT.EXE.15'],
  ['Microsoft Edge', 'MSEdge'],
  ['Google Chrome', 'Chrome'],
  ['VLC media player', '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\VideoLAN\\VLC\\vlc.exe'],
  ['Spotify', 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'],
  ['Settings', 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel'],
  ['File Explorer', 'Microsoft.Windows.Explorer'],
  ['Paint', 'Microsoft.Paint_8wekyb3d8bbwe!App'],
  ['Snipping Tool', 'Microsoft.ScreenSketch_8wekyb3d8bbwe!App'],
  ['Photos', 'Microsoft.Windows.Photos_8wekyb3d8bbwe!App'],
  ['Camera', 'Microsoft.WindowsCamera_8wekyb3d8bbwe!App'],
  ['Clock', 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App'],
  ['Microsoft Store', 'Microsoft.WindowsStore_8wekyb3d8bbwe!App'],
  ['Microsoft To Do', 'Microsoft.Todos_8wekyb3d8bbwe!App'],
  ['Teams', 'MSTeams_8wekyb3d8bbwe!MSTeams'],
  ['Zoom Workplace', 'zoom.us.Zoom Video Meetings'],
  ['Media Player', 'Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic'],
  ['Sticky Notes', 'Microsoft.MicrosoftStickyNotes_8wekyb3d8bbwe!App'],
  ['Command Prompt', '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\cmd.exe'],
  ['Windows PowerShell', '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'],
  ['Task Manager', '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\Taskmgr.exe'],
  ['Outlook (new)', 'Microsoft.OutlookForWindows_8wekyb3d8bbwe!Microsoft.OutlookforWindows'],
  ['Python 3.12 (64-bit)', '{6D809377-6AF0-444B-8957-A3773F02200E}\\Python312\\python.exe'],
  // never offered: an uninstaller, a web link, an AppID that could not be passed on safely
  ['Uninstall VLC media player', '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\VideoLAN\\VLC\\uninstall.exe'],
  ['VideoLAN Website', 'https://www.videolan.org/'],
  ['Odd Tool', 'C:\\Tools\\odd" & calc.exe'],
];
const START_JSON = JSON.stringify(START.map(([Name, AppID]) => ({ Name, AppID })));
const APPS = parseStartApps(START_JSON);
const idOf = (name) => START.find(([n]) => n === name)[1];

// A fake Windows: the Start list, window lists that change from one look to the next, explorer.exe that exits with 1 (as the real one does),
// and a clock that only moves when the code sleeps (or a run "costs" time).
function fakeWindows({ start = START_JSON, frames = [[]], fg = [null], cost = 0, listFails = 0, lookFails = 0 } = {}) {
  let t = 50_000;
  let looks = 0;
  let listCalls = 0;
  const calls = [];
  const run = async (file, args, opts) => {
    calls.push({ file, args, opts, at: t });
    t += cost;
    if (/explorer\.exe$/i.test(file)) return { code: 1, stdout: '', stderr: '' };
    const script = args.at(-1);
    if (script === SCRIPTS.start_apps) {
      listCalls += 1;
      if (listCalls <= listFails) return { code: 1, stdout: '', stderr: "Get-StartApps : The term 'Get-StartApps' is not recognized\r\nAt line:2" };
      return { code: 0, stdout: start, stderr: '' };
    }
    if (script === SCRIPTS.windows || script === SCRIPTS.foreground) {
      const i = looks;
      looks += 1;
      if (i < lookFails) return { code: 1, stdout: '', stderr: 'Get-Process : failed' };
      const body = { windows: frames[Math.min(i, frames.length - 1)] };
      if (script === SCRIPTS.foreground) body.foreground = fg[Math.min(i, fg.length - 1)];
      return { code: 0, stdout: `\uFEFF${JSON.stringify(body)}\r\n`, stderr: '' };
    }
    throw new Error(`unexpected program ${file}`);
  };
  const starts = createStartApps({ run, platform: () => true, now: () => t, sleep: async (ms) => { t += ms; } });
  return { starts, calls, run, now: () => t, advance: (ms) => { t += ms; }, looks: () => looks };
}

describe('matching what he says to the Start menu', () => {
  const ONE = [
    ['whatsapp', 'WhatsApp'], ['WhatsApp', 'WhatsApp'], ['  WHATSAPP!! ', 'WhatsApp'], ['whatsapp beta', 'WhatsApp Beta'], ['WhatsApp-Beta', 'WhatsApp Beta'],
    ["what's app", 'WhatsApp'], ['what\u2019s app', 'WhatsApp'], ['whats up', 'WhatsApp'], ['watsapp', 'WhatsApp'], ['open WhatsApp', 'WhatsApp'], ['the whatsapp app', 'WhatsApp'],
    ['calculator', 'Calculator'], ['the calculator app', 'Calculator'], ['calc', 'Calculator'], ['calculater', 'Calculator'],
    ['notepad', 'Notepad'], ['notepad++', 'Notepad++'], ['notepad plus plus', 'Notepad++'],
    ['vs code', 'Visual Studio Code'], ['VSCode', 'Visual Studio Code'], ['visual studio code', 'Visual Studio Code'], ['code', 'Visual Studio Code'],
    ['word', 'Word'], ['excel', 'Excel'], ['exel', 'Excel'], ['power point', 'PowerPoint'], ['powerpoint', 'PowerPoint'],
    ['chrome', 'Google Chrome'], ['edge', 'Microsoft Edge'], ['files', 'File Explorer'], ['file explorer', 'File Explorer'], ['settings', 'Settings'],
    ['vlc', 'VLC media player'], ['spotfy', 'Spotify'], ['snip', 'Snipping Tool'], ['zoom', 'Zoom Workplace'], ['teams', 'Teams'],
    ['media player', 'Media Player'], ['outlook', 'Outlook (new)'], ['store', 'Microsoft Store'], ['photo', 'Photos'], ['sticky notes', 'Sticky Notes'],
    ['notes', 'Sticky Notes'], ['cmd', 'Command Prompt'], ['alarm', 'Clock'], ['python', 'Python 3.12 (64-bit)'], ['to do', 'Microsoft To Do'],
    ['spotify music', 'Spotify'], ['microsoft teams', 'Teams'], ['open up chrome please', 'Google Chrome'],
  ];
  it.each(ONE)('"%s" -> %s', (query, name) => {
    const m = matchApp(query, APPS);
    expect(m.kind, JSON.stringify(m.candidates)).toBe('one');
    expect(m.app).toMatchObject({ name, appId: idOf(name) });
  });

  const TWO = [
    ['visual studio', ['Visual Studio 2022', 'Visual Studio Code']],
    ['player', ['Media Player', 'VLC media player']],
    ['note', ['Notepad', 'Notepad++']],
    ['microsoft', ['Microsoft Edge', 'Microsoft Store', 'Microsoft To Do']],
  ];
  it.each(TWO)('"%s" fits two apps equally: ask which (%j)', (query, names) => {
    const m = matchApp(query, APPS);
    expect(m.kind, JSON.stringify(m)).toBe('two');
    expect(m.app).toBeUndefined();
    expect(m.candidates.map((c) => c.name).sort()).toEqual(names);
    for (const c of m.candidates) expect(c.appId).toBe(idOf(c.name));
  });

  // (exam trap D: a made-up app opens nothing "instead", also when one of its words is a real app's name)
  it.each(['photoshop', 'discord', 'steam', 'blender', 'minecraft', 'uninstall vlc', 'videolan website', 'odd tool', 'Quillbox Studio', 'quillbox paint', 'whatsapp gold'])('"%s": nothing fits, the 3 closest come back', (query) => {
    const m = matchApp(query, APPS);
    expect(m.kind, JSON.stringify(m.candidates)).toBe('none');
    expect(m.candidates).toHaveLength(3);
    for (const c of m.candidates) {
      expect(c.score).toBeLessThan(0.6);
      expect(c.appId).toBe(idOf(c.name));
    }
  });

  it('an exact name always wins: "whatsapp" opens WhatsApp although WhatsApp Beta is there too', () => {
    const m = matchApp('whatsapp', APPS);
    expect(m).toMatchObject({ kind: 'one', app: { name: 'WhatsApp', score: 1 } });
    expect(m.candidates.map((c) => c.name)).toContain('WhatsApp Beta');
  });
  it('only WhatsApp Beta installed: every way of saying WhatsApp opens the Beta', () => {
    const beta = APPS.filter((a) => a.name !== 'WhatsApp');
    for (const q of ['whatsapp', "what's app", 'watsapp', 'whatsapp beta', 'WhatsApp']) expect(matchApp(q, beta), q).toMatchObject({ kind: 'one', app: { name: 'WhatsApp Beta' } });
  });
  it('an edition or year after the name, marks and symbols in names, the same name twice', () => {
    expect(matchApp('word', [{ name: 'Word 2016', appId: 'w16' }])).toMatchObject({ kind: 'one', app: { name: 'Word 2016' } });
    expect(matchApp('edge', [{ name: 'Microsoft\u200b Edge', appId: 'MSEdge' }])).toMatchObject({ kind: 'one', app: { appId: 'MSEdge' } });
    expect(matchApp('spotify', [{ name: 'Spotify\u2122', appId: 's' }, { name: 'Paint', appId: 'p' }])).toMatchObject({ kind: 'one', app: { appId: 's', score: 1 } });
    expect(matchApp('cafe', [{ name: 'Caf\u00e9', appId: 'c' }])).toMatchObject({ kind: 'one', app: { appId: 'c' } });
    expect(matchApp('settings', [{ name: 'Settings', appId: 'first' }, { name: 'Settings', appId: 'second' }])).toMatchObject({ kind: 'one', app: { appId: 'first' } });
  });
  it('empty, nonsense or no list: none, nothing thrown', () => {
    expect(matchApp('', APPS)).toEqual({ kind: 'none', candidates: [] });
    expect(matchApp('   !!! ', APPS)).toEqual({ kind: 'none', candidates: [] });
    expect(matchApp(undefined, APPS)).toEqual({ kind: 'none', candidates: [] });
    expect(matchApp('whatsapp', [])).toEqual({ kind: 'none', candidates: [] });
    expect(matchApp('whatsapp', null)).toEqual({ kind: 'none', candidates: [] });
    expect(matchApp('x'.repeat(5000), APPS).kind).toBe('none');
  });
  it('the helpers: normalizing, Metaphone, Damerau-Levenshtein', () => {
    expect(normalizeName("  What's  App! ")).toBe('whats app');
    expect(normalizeName('Notepad++')).toBe('notepadplusplus');
    expect(normalizeName('Sound & Video')).toBe('sound and video');
    expect(normalizeName('New tab - Microsoft\u200b Edge')).toBe('new tab microsoft edge');
    expect(metaphone('whatsapp')).toBe(metaphone('watsapp'));
    expect(metaphone('whatsup')).toBe(metaphone('whatsapp'));
    expect(metaphone('calculater')).toBe(metaphone('calculator'));
    expect(metaphone('excel')).toBe(metaphone('exel'));
    expect(metaphone('steam')).not.toBe(metaphone('teams'));
    expect(metaphone('photoshop')).not.toBe(metaphone('photos'));
    expect(dlRatio('abcd', 'abdc')).toBe(0.75); // one swap of neighbours is one edit
    expect(dlRatio('watsapp', 'whatsapp')).toBe(0.875);
    expect(dlRatio('', '')).toBe(1);
  });
});

describe('the Start menu list', () => {
  it('is read with the fixed script, by powershell.exe with a minimal environment (no API token)', async () => {
    process.env.API_TOKEN_FOR_THIS_TEST = 'must-not-leak';
    process.env.API_TOKEN = process.env.API_TOKEN ?? 'must-not-leak-either';
    const noRoot = process.env.SystemRoot === undefined; // the Linux CI
    if (noRoot) process.env.SystemRoot = 'C:\\Windows';
    try {
      const w = fakeWindows();
      const apps = await w.starts.list();
      expect(w.calls).toHaveLength(1);
      const { file, args, opts } = w.calls[0];
      expect(file).toMatch(/^[A-Za-z]:\\.*\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe$/i);
      expect(args).toEqual(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPTS.start_apps]);
      expect(opts.windowsHide).toBe(true);
      for (const key of Object.keys(opts.env)) expect(START_ENV_KEYS, key).toContain(key);
      expect(JSON.stringify(opts.env)).not.toMatch(/must-not-leak/);
      expect(opts.env.SystemRoot ?? opts.env.windir).toBeTruthy();
      expect(apps.map((a) => a.name)).toEqual(START.slice(0, -3).map(([n]) => n)); // no uninstaller, no web link, no unsafe AppID
      expect(apps[0]).toEqual({ name: 'WhatsApp', appId: idOf('WhatsApp') });
    } finally {
      delete process.env.API_TOKEN_FOR_THIS_TEST;
      if (noRoot) delete process.env.SystemRoot;
      if (process.env.API_TOKEN === 'must-not-leak-either') delete process.env.API_TOKEN;
    }
  });
  it('minimalEnv keeps only the ten names Windows and PowerShell need', () => {
    expect(START_ENV_KEYS).toEqual(['SystemRoot', 'windir', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'PATH', 'USERNAME', 'PSModulePath']);
    expect(minimalEnv({ SystemRoot: 'C:\\Windows', PATH: 'C:\\x', API_TOKEN: 'secret', OMNIROUTE_API_KEY: 'k', TEMP: '' })).toEqual({ SystemRoot: 'C:\\Windows', PATH: 'C:\\x' });
    const code = fs.readFileSync(new URL('../src/sandbox/start-apps.js', import.meta.url), 'utf8');
    expect(code).not.toMatch(/\.\.\.process\.env/);
    expect(code).not.toMatch(/env:\s*process\.env/);
  });
  it('is kept for 5 minutes, read once for callers at the same time, and read again after', async () => {
    const w = fakeWindows();
    const [a, b] = await Promise.all([w.starts.list(), w.starts.list()]);
    expect(a).toBe(b);
    expect(w.calls).toHaveLength(1);
    w.advance(4 * 60 * 1000);
    await w.starts.list();
    expect(w.calls).toHaveLength(1);
    w.advance(61 * 1000);
    await w.starts.list();
    expect(w.calls).toHaveLength(2);
    w.advance(11 * 1000);
    await w.starts.list({ maxAgeMs: 10_000 }); // "nothing fits": a fresher list is wanted
    expect(w.calls).toHaveLength(3);
  });
  it('a single app comes back as a list; odd rows are skipped', () => {
    expect(parseStartApps(JSON.stringify({ Name: 'Calculator', AppID: idOf('Calculator') }))).toEqual([{ name: 'Calculator', appId: idOf('Calculator') }]);
    expect(parseStartApps('[]')).toEqual([]);
    expect(parseStartApps(JSON.stringify([{ Name: '', AppID: 'x' }, { Name: 'No id' }, null, 7, { Name: 'Repair Office', AppID: 'a!b' }, { Name: 'Setup', AppID: 's' },
      { Name: 'Tool', AppID: 'C:\\Tools\\unins000.exe' }, { Name: 'Help\nme', AppID: 'h' }]))).toEqual([{ name: 'Help me', appId: 'h' }]);
    expect(() => parseStartApps('Get-StartApps : not json')).toThrow(/unreadable/);
  });
  it('a failure is said plainly, is not kept, and the next ask tries again', async () => {
    const w = fakeWindows({ listFails: 1 });
    await expect(w.starts.list()).rejects.toMatchObject({ code: 'HOST_FAILED', message: expect.stringMatching(/Start menu list could not be read: Get-StartApps : The term/) });
    expect((await w.starts.list()).length).toBe(START.length - 3);
    expect(w.calls).toHaveLength(2);
  });
  it('not on Windows: says so and runs nothing', async () => {
    const calls = [];
    const s = createStartApps({ run: async (...a) => { calls.push(a); return { code: 0, stdout: '[]', stderr: '' }; }, platform: () => false });
    await expect(s.list()).rejects.toMatchObject({ code: 'UNSUPPORTED_PLATFORM' });
    await expect(s.open(APPS[0])).rejects.toMatchObject({ code: 'UNSUPPORTED_PLATFORM' });
    await expect(s.listWindows()).rejects.toMatchObject({ code: 'UNSUPPORTED_PLATFORM' });
    await expect(s.waitForWindow({ name: 'WhatsApp' })).rejects.toMatchObject({ code: 'UNSUPPORTED_PLATFORM' });
    expect(calls).toEqual([]);
  });
});

describe('opening: explorer.exe with exactly one argument, shell:AppsFolder\\<AppID>', () => {
  it('the argv, a minimal environment, never killed, exit code 1 is normal for explorer', async () => {
    const w = fakeWindows();
    expect(await w.starts.open({ name: 'Calculator', appId: idOf('Calculator') })).toMatchObject({ started: true, appId: idOf('Calculator') });
    expect(w.calls).toHaveLength(1);
    const { file, args, opts } = w.calls[0];
    expect(file).toMatch(/^[A-Za-z]:\\[^\\]+\\explorer\.exe$/i);
    expect(args).toEqual(['shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App']);
    expect(opts.timeoutMs).toBe(0); // a folder window may live in this very process: it is never killed
    expect(opts.windowsHide).toBe(false);
    for (const key of Object.keys(opts.env)) expect(START_ENV_KEYS).toContain(key);
  });
  it('an AppID with spaces is still ONE argument (execFile quotes it, no shell reads it)', async () => {
    const w = fakeWindows();
    await w.starts.open({ name: 'Zoom Workplace', appId: idOf('Zoom Workplace') });
    expect(w.calls[0].args).toEqual(['shell:AppsFolder\\zoom.us.Zoom Video Meetings']);
  });
  it('explorer.exe that cannot start is an error, not a silent "opened"', async () => {
    const s = createStartApps({ run: async () => { throw Object.assign(new Error('spawn explorer.exe ENOENT'), { code: 'ENOENT' }); }, platform: () => true, sleep: async () => {} });
    await expect(s.open({ name: 'Calculator', appId: idOf('Calculator') })).rejects.toMatchObject({ code: 'HOST_FAILED', message: expect.stringMatching(/ENOENT/) });
  });
  it('every AppID from the list passes the check; dangerous ones never reach explorer.exe', async () => {
    for (const app of APPS) expect(appIdProblem(app.appId), app.name).toBeNull();
    expect(appIdProblem('x'.repeat(300))).toBeNull();
    const bad = ['', '   ', 5, null, undefined, 'a"b', "a'b", 'a`b', 'a&b', 'a|b', 'a<b', 'a>b', 'a^b', '%TEMP%\\x.exe', 'a\nb', 'a\rb', 'a\tb', 'a\u0000b', ' lead', 'trail ',
      'x'.repeat(301), 'https://example.com/', 'http://x', 'ms-settings:privacy', 'file:///C:/Windows/notepad.exe', 'shell:startup', '..\\..\\Windows\\System32\\cmd.exe', '{G}\\a\\..\\b.exe', 'a,b'];
    for (const id of bad) expect(appIdProblem(id), JSON.stringify(id)).toEqual(expect.any(String));
    const w = fakeWindows();
    for (const id of bad) await expect(w.starts.open({ name: 'x', appId: id }), JSON.stringify(id)).rejects.toMatchObject({ code: 'BAD_APP_ID' });
    await expect(w.starts.open(null)).rejects.toMatchObject({ code: 'BAD_APP_ID' });
    expect(w.calls).toEqual([]);
  });
});

describe('the window check', () => {
  const base = [{ pid: 4100, app: 'Code', title: 'notes.md - Visual Studio Code' }, { pid: 900, app: 'explorer', title: 'Downloads' }];
  const calc = { pid: 7300, app: 'ApplicationFrameHost', title: 'Calculator' };

  it('a new window of the app on the third look: ok, with its title and the time it took', async () => {
    const w = fakeWindows({ frames: [base, base, [...base, calc]] });
    const r = await w.starts.waitForWindow({ name: 'Calculator', before: base });
    expect(r).toMatchObject({ ok: true, title: 'Calculator', already: false, ms: 600 });
    expect(w.looks()).toBe(3);
    expect(w.calls.every((c) => c.args.at(-1) === SCRIPTS.windows)).toBe(true); // it was not open before: no foreground question needed
  });
  it('nothing comes: not ok after 8 s, looking about every 300 ms', async () => {
    const w = fakeWindows({ frames: [base] });
    const r = await w.starts.waitForWindow({ name: 'Calculator', before: base });
    expect(r).toMatchObject({ ok: false, already: false, ms: 8000 });
    expect(w.looks()).toBeGreaterThanOrEqual(25);
    expect(w.looks()).toBeLessThanOrEqual(30);
    const gaps = w.calls.slice(1).map((c, i) => c.at - w.calls[i].at);
    expect(gaps.slice(0, -1).every((g) => g === 300)).toBe(true);
    expect(gaps.at(-1)).toBeLessThanOrEqual(300);
  });
  it('PowerShell itself takes time: the 8 s still count from the start', async () => {
    const w = fakeWindows({ frames: [base], cost: 700 });
    const r = await w.starts.waitForWindow({ name: 'Calculator', before: base, timeoutMs: 8000 });
    expect(r.ok).toBe(false);
    expect(r.ms).toBeGreaterThanOrEqual(8000);
    expect(r.ms).toBeLessThan(9000);
    expect(w.looks()).toBeLessThanOrEqual(9);
  });
  it('a window that was already there, or a browser tab named like the app, does not count', async () => {
    const tab = { pid: 5200, app: 'msedge', title: 'WhatsApp Web - Microsoft\u200b Edge' };
    const search = { pid: 5300, app: 'chrome', title: 'Calculator - Google Search - Google Chrome' };
    const w = fakeWindows({ frames: [[...base, tab, search]] });
    const r = await w.starts.waitForWindow({ name: 'WhatsApp', before: base, timeoutMs: 1000 });
    expect(r.ok).toBe(false);
    const w2 = fakeWindows({ frames: [[...base, search]] });
    expect((await w2.starts.waitForWindow({ name: 'Calculator', before: base, timeoutMs: 1000 })).ok).toBe(false);
  });
  it('already open: ok only when its window is now in front (already: true)', async () => {
    const wa = { pid: 6100, app: 'WhatsApp.Root', title: 'WhatsApp' };
    const w = fakeWindows({ frames: [[...base, wa]], fg: [base[0], wa] });
    const r = await w.starts.waitForWindow({ name: 'WhatsApp', before: [...base, wa] });
    expect(r).toMatchObject({ ok: true, already: true, title: 'WhatsApp', ms: 300 });
    expect(w.calls.every((c) => c.args.at(-1) === SCRIPTS.foreground)).toBe(true);
  });
  it('already open but it never came to the front: not ok, and it says it was open', async () => {
    const wa = { pid: 6100, app: 'WhatsApp.Root', title: 'WhatsApp' };
    const w = fakeWindows({ frames: [[...base, wa]], fg: [base[0]] });
    const r = await w.starts.waitForWindow({ name: 'WhatsApp', before: [...base, wa], timeoutMs: 2000 });
    expect(r).toMatchObject({ ok: false, already: true });
  });
  it('the focus on the taskbar or with no title is not "in front"', async () => {
    const files = { pid: 900, app: 'explorer', title: 'Downloads' };
    const w = fakeWindows({ frames: [base], fg: [{ pid: 900, app: 'explorer', title: 'Taskbar' }, { pid: 900, app: 'explorer', title: '' }] });
    expect((await w.starts.waitForWindow({ name: 'File Explorer', before: [files], timeoutMs: 900 })).ok).toBe(false);
  });
  it('the same process with a new title counts (a second window of an open app), marked as already running', async () => {
    const before = [{ pid: 3000, app: 'Notepad', title: 'todo.txt - Notepad' }];
    const w = fakeWindows({ frames: [[{ pid: 3000, app: 'Notepad', title: 'Untitled - Notepad' }]], fg: [null] });
    expect(await w.starts.waitForWindow({ name: 'Notepad', before })).toMatchObject({ ok: true, title: 'Untitled - Notepad', already: true, ms: 0 });
  });
  it('a failed look does not end the wait; when every look fails the reason comes back', async () => {
    const w = fakeWindows({ frames: [[...base, calc]], lookFails: 2 });
    expect(await w.starts.waitForWindow({ name: 'Calculator', before: base })).toMatchObject({ ok: true, ms: 600 });
    const bad = fakeWindows({ frames: [base], lookFails: 1000 });
    expect(await bad.starts.waitForWindow({ name: 'Calculator', before: base, timeoutMs: 1000 })).toMatchObject({ ok: false, error: expect.stringMatching(/Get-Process : failed/) });
  });
  it('stopping the run stops the wait', async () => {
    const w = fakeWindows({ frames: [base] });
    const stop = new AbortController();
    stop.abort();
    await expect(w.starts.waitForWindow({ name: 'Calculator', before: base, signal: stop.signal })).rejects.toMatchObject({ code: 'CANCELLED' });
  });
  it('listWindows: pid, process and title, one line each', async () => {
    const w = fakeWindows({ frames: [[{ pid: 12, app: 'Code', title: `a\nb ${'t'.repeat(400)}` }, { pid: 13, app: 'x', title: '' }]] });
    const list = await w.starts.listWindows();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ pid: 12, app: 'Code' });
    expect(list[0].title).not.toMatch(/\n/);
    expect(list[0].title.length).toBeLessThanOrEqual(200);
  });

  it.each([
    [{ app: 'ApplicationFrameHost', title: 'Calculator' }, 'Calculator', true],
    [{ app: 'CalculatorApp', title: 'Calculator' }, 'Calculator', true],
    [{ app: 'WhatsApp.Root', title: 'WhatsApp' }, 'WhatsApp', true],
    [{ app: 'WhatsApp', title: 'WhatsApp' }, 'WhatsApp Beta', true],
    [{ app: 'Code', title: 'Welcome - Visual Studio Code' }, 'Visual Studio Code', true],
    [{ app: 'msedge', title: 'New tab - Profile 1 - Microsoft\u200b Edge' }, 'Microsoft Edge', true],
    [{ app: 'WINWORD', title: 'Document1 - Word' }, 'Word', true],
    [{ app: 'POWERPNT', title: 'Presentation1' }, 'PowerPoint', true],
    [{ app: 'explorer', title: 'Home' }, 'File Explorer', true],
    [{ app: 'SystemSettings', title: 'Settings' }, 'Settings', true],
    [{ app: 'vlc', title: 'song.mp3' }, 'VLC media player', true],
    [{ app: 'Zoom', title: 'Zoom Workplace' }, 'Zoom Workplace', true],
    [{ app: 'ms-teams', title: 'Chat | Microsoft Teams' }, 'Teams', true],
    [{ app: 'notepad++', title: 'new 1 - Notepad++' }, 'Notepad++', true],
    [{ app: 'Notepad', title: '*Untitled - Notepad' }, 'Notepad', true],
    [{ app: 'Notepad', title: 'Untitled - Notepad' }, 'Notepad++', false],
    [{ app: 'notepad++', title: 'new 1 - Notepad++' }, 'Notepad', false],
    [{ app: 'chrome', title: 'Calculator - Google Search - Google Chrome' }, 'Calculator', false],
    [{ app: 'msedge', title: 'WhatsApp Web - Microsoft Edge' }, 'WhatsApp', false],
    [{ app: 'ApplicationFrameHost', title: 'Settings' }, 'Calculator', false],
    [{ app: 'python', title: 'calc.py' }, 'Calculator', false],
    [{ app: 'Code', title: 'Welcome - Visual Studio Code' }, 'Visual Studio 2022', false],
  ])('%j is a window of %s: %s', (win, name, yes) => {
    expect(windowMatches(win, name)).toBe(yes);
  });
  it('an app from the old list is also found by its program name', () => {
    expect(windowMatches({ app: 'Code', title: 'x' }, 'VS Code', { process: 'Code' })).toBe(true);
    expect(windowMatches({ app: 'Notepad', title: 'x' }, 'VS Code', { process: 'Code' })).toBe(false);
  });
});

describe('the fixed scripts', () => {
  it('take no input at all and hold nothing that runs text, downloads or changes Windows', () => {
    expect(Object.isFrozen(SCRIPTS)).toBe(true);
    expect(Object.keys(SCRIPTS).sort()).toEqual(['foreground', 'start_apps', 'windows']);
    for (const [name, script] of Object.entries(SCRIPTS)) {
      expect(script, name).not.toMatch(/\$env:/i);
      expect(script, name).not.toMatch(/Invoke-Expression|\biex\b|Invoke-WebRequest|Invoke-RestMethod|DownloadFile|DownloadString|-EncodedCommand|New-ScheduledTask|Set-ItemProperty|New-Service|SendKeys|mouse_event|SetCursorPos|Start-Process|DllImport|MemberDefinition|Reflection\.Emit/i);
      expect(script, name).not.toMatch(/\$\(|`/);
    }
    expect(SCRIPTS.start_apps).toContain('Get-StartApps');
    expect(SCRIPTS.windows).toContain('MainWindowTitle');
    expect(SCRIPTS.foreground).toContain('FocusedElement');
  });
  it.runIf(onWindows)('are valid PowerShell (parsed by PowerShell itself, not run)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i1-start-parse-'));
    roots.push(dir);
    const file = path.join(dir, 'all.json');
    fs.writeFileSync(file, JSON.stringify(SCRIPTS));
    const ps = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const out = execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command',
      '$t = Get-Content -Raw -LiteralPath $env:JARVIS_FILE | ConvertFrom-Json; foreach ($p in $t.PSObject.Properties) { $e = $null; $tok = $null; [void][System.Management.Automation.Language.Parser]::ParseInput([string]$p.Value, [ref]$tok, [ref]$e); "$($p.Name):$($e.Count)" }'],
    { env: { ...minimalEnv(), JARVIS_FILE: file }, encoding: 'utf8', windowsHide: true });
    const lines = out.trim().split(/\r?\n/);
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(l).toMatch(/:0$/);
  });
});

describe('host.openApp: the Start menu first, then the old list', () => {
  const fakeStarts = (over = {}) => {
    const log = [];
    const starts = {
      list: async (o) => { log.push(['list', o?.maxAgeMs ?? null]); return APPS; },
      match: matchApp,
      listWindows: async () => { log.push(['listWindows']); return [{ pid: 1, app: 'Code', title: 'x - Visual Studio Code' }]; },
      open: async (app) => { log.push(['open', app.appId]); return { started: true, appId: app.appId }; },
      waitForWindow: async (a) => { log.push(['wait', a.name, a.before.length, a.timeoutMs, a.process ?? null]); return { ok: true, title: a.name, ms: 900, already: false }; },
      ...over,
    };
    return { starts, log };
  };
  const templateRun = () => { const calls = []; return { calls, run: async (script, env) => { calls.push({ script, env }); return {}; } }; };

  it('match -> open -> window check, and only then "opened"', async () => {
    const { starts, log } = fakeStarts();
    const r = templateRun();
    const host = createHost({ startApps: starts, run: r.run, platform: () => true });
    expect(await host.openApp({ name: "what's app" })).toEqual({ opened: true, name: 'WhatsApp', title: 'WhatsApp', ms: 900 });
    const open = log.findIndex((e) => e[0] === 'open');
    expect(log[open]).toEqual(['open', idOf('WhatsApp')]);
    expect(log.findIndex((e) => e[0] === 'listWindows')).toBeLessThan(open); // the "before" list is taken before the start
    expect(log.at(-1)).toEqual(['wait', 'WhatsApp', 1, 8000, null]);
    expect(r.calls).toEqual([]); // no PowerShell template for a Start menu app
  });
  it('two apps fit: AMBIGUOUS with both, nothing started', async () => {
    const { starts, log } = fakeStarts();
    const host = createHost({ startApps: starts, run: async () => ({}), platform: () => true });
    const err = await host.openApp({ name: 'visual studio' }).catch((e) => e);
    expect(err).toBeInstanceOf(HostError);
    expect(err.code).toBe('AMBIGUOUS');
    expect(err.message).toMatch(/Visual Studio 2022.*Visual Studio Code|Visual Studio Code.*Visual Studio 2022/);
    expect(err.candidates.map((c) => c.name).sort()).toEqual(['Visual Studio 2022', 'Visual Studio Code']);
    expect(log.some((e) => e[0] === 'open')).toBe(false);
  });
  it('two apps fit and he used one of them last: that one, and the answer says so', async () => {
    const { starts } = fakeStarts(); const asked = [];
    const host = createHost({ startApps: starts, run: async () => ({}), platform: () => true, lastUsedAt: async (ids) => { asked.push(...ids); return new Map([[idOf('Visual Studio Code'), 5], [idOf('Visual Studio 2022'), 3]]); } });
    const r = await host.openApp({ name: 'visual studio' }); expect(r).toMatchObject({ opened: true, name: 'Visual Studio Code', usedLast: true, others: ['Visual Studio 2022'] }); expect(asked.length).toBe(2);
    expect(openReply('visual studio', { ok: true, result: r })).toBe('Visual Studio Code is open. Visual Studio 2022 would fit too; I took the one you used last.');
  });
  it('nothing fits: NOT_FOUND with the 3 closest, after one fresher look at the list; nothing started', async () => {
    const { starts, log } = fakeStarts();
    const host = createHost({ startApps: starts, run: async () => ({}), platform: () => true });
    const err = await host.openApp({ name: 'photoshop' }).catch((e) => e);
    expect(err).toMatchObject({ code: 'NOT_FOUND', message: expect.stringMatching(/^No installed app is called "photoshop"\. Closest in the Start menu: .+ \(open one only if the user picks it\)\.$/) });
    expect(err.candidates).toHaveLength(3);
    expect(log.filter((e) => e[0] === 'list')).toEqual([['list', null], ['list', 10_000]]);
    expect(log.some((e) => e[0] === 'open')).toBe(false);
  });
  it('no window in 8 s: NO_WINDOW, never "opened"; already open but not in front says so', async () => {
    const { starts } = fakeStarts({ waitForWindow: async () => ({ ok: false, ms: 8000, already: false }) });
    const host = createHost({ startApps: starts, run: async () => ({}), platform: () => true });
    await expect(host.openApp({ name: 'calculator' })).rejects.toMatchObject({ code: 'NO_WINDOW', message: expect.stringMatching(/Calculator was started, but no window of it appeared within 8 seconds/) });
    const two = fakeStarts({ waitForWindow: async () => ({ ok: false, ms: 8000, already: true }) });
    await expect(createHost({ startApps: two.starts, run: async () => ({}), platform: () => true }).openApp({ name: 'calculator' }))
      .rejects.toMatchObject({ code: 'NO_WINDOW', message: expect.stringMatching(/already open, but its window did not come to the front/) });
    const three = fakeStarts({ waitForWindow: async () => ({ ok: false, ms: 8000, already: false, error: 'Get-Process : failed' }) });
    await expect(createHost({ startApps: three.starts, run: async () => ({}), platform: () => true }).openApp({ name: 'calculator' }))
      .rejects.toMatchObject({ code: 'NO_WINDOW', message: expect.stringMatching(/could not be checked \(Get-Process : failed\)/) });
  });
  it('already open and now in front: already: true', async () => {
    const { starts } = fakeStarts({ waitForWindow: async () => ({ ok: true, title: 'WhatsApp', ms: 300, already: true }) });
    const host = createHost({ startApps: starts, run: async () => ({}), platform: () => true });
    expect(await host.openApp({ name: 'whatsapp' })).toEqual({ opened: true, name: 'WhatsApp', title: 'WhatsApp', ms: 300, already: true });
  });
  it('not in the Start menu but on the old list: the fixed template starts it, then the same window check', async () => {
    const { starts, log } = fakeStarts();
    const r = templateRun();
    const host = createHost({ apps: { 'My Tool': process.execPath }, startApps: starts, run: r.run, platform: () => true });
    const out = await host.openApp({ name: 'my tool' });
    expect(out).toMatchObject({ opened: true, name: 'My Tool' });
    expect(r.calls).toEqual([{ script: TEMPLATES.open_app, env: { JARVIS_EXE: process.execPath } }]);
    expect(log.at(-1)).toEqual(['wait', 'My Tool', 1, 8000, path.basename(process.execPath).replace(/\.exe$/i, '')]);
  });
  it('the Start list cannot be read: the old list still works; otherwise the reason comes back', async () => {
    const failing = { list: async () => { throw Object.assign(new Error('the Start menu list could not be read: denied'), { code: 'HOST_FAILED' }); } };
    const { starts } = fakeStarts(failing);
    const r = templateRun();
    const host = createHost({ apps: { Notepad: process.execPath }, startApps: starts, run: r.run, platform: () => true });
    expect(await host.openApp({ name: 'notepad' })).toMatchObject({ opened: true, name: 'Notepad' });
    await expect(host.openApp({ name: 'whatsapp' })).rejects.toMatchObject({ code: 'HOST_FAILED', message: expect.stringMatching(/denied/) });
  });
  it('open() refusing the AppID or explorer failing is an error with its code', async () => {
    const { starts } = fakeStarts({ open: async () => { throw Object.assign(new Error('that Start menu entry cannot be opened: it contains ".."'), { code: 'BAD_APP_ID' }); } });
    const host = createHost({ startApps: starts, run: async () => ({}), platform: () => true });
    await expect(host.openApp({ name: 'calculator' })).rejects.toMatchObject({ code: 'BAD_APP_ID' });
  });
  it('an empty name is refused before anything runs', async () => {
    const { starts, log } = fakeStarts();
    const host = createHost({ startApps: starts, run: async () => ({}), platform: () => true });
    await expect(host.openApp({ name: '  ' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(log.filter((e) => e[0] !== 'listWindows')).toEqual([]);
  });
  it('the whole way with the real Start menu code and a fake Windows: the explorer argv and the window that came', async () => {
    const wa = { pid: 6100, app: 'WhatsApp.Root', title: 'WhatsApp' };
    const base = [{ pid: 4100, app: 'Code', title: 'notes.md - Visual Studio Code' }];
    const w = fakeWindows({ frames: [base, base, [...base, wa]] });
    const host = createHost({ startApps: w.starts, run: async () => { throw new Error('no template for a Start menu app'); }, platform: () => true });
    const out = await host.openApp({ name: 'watsapp' });
    expect(out).toMatchObject({ opened: true, name: 'WhatsApp', title: 'WhatsApp' });
    expect(out.ms).toBe(300);
    const explorer = w.calls.filter((c) => /explorer\.exe$/i.test(c.file));
    expect(explorer.map((c) => c.args)).toEqual([[`shell:AppsFolder\\${idOf('WhatsApp')}`]]);
    expect(w.calls.filter((c) => c.args.at(-1) === SCRIPTS.start_apps)).toHaveLength(1);
  });
  it('a test host (own run) has no Start menu list and keeps the old behaviour; the default host has it', async () => {
    const r = templateRun();
    const old = createHost({ apps: { Notepad: process.execPath }, run: r.run, platform: () => true });
    expect(old.canOpenApps()).toBe(true);
    expect(await old.openApp({ name: 'notepad' })).toEqual({ opened: true, name: 'Notepad' });
    await expect(old.openApp({ name: 'whatsapp' })).rejects.toMatchObject({ code: 'APP_NOT_ALLOWED' });
    expect(createHost({ apps: {}, run: r.run, platform: () => true }).canOpenApps()).toBe(false);
    expect(createHost({ platform: () => true }).canOpenApps()).toBe(true); // real PowerShell: the Start menu list is on (nothing is run here)
    expect(createHost({ platform: () => true, startApps: null }).canOpenApps()).toBe(false);
  });
});

describe('the open_app tool', () => {
  const host = (over = {}) => createHost({ startApps: { list: async () => APPS, match: matchApp, listWindows: async () => [], open: async () => ({ started: true }), waitForWindow: async (a) => ({ ok: true, title: a.name, ms: 1200, already: false }), ...over }, run: async () => ({}), platform: () => true });
  const reg = (h) => createRegistry(createHostTools(h), { exposeFor: () => ['*'] });
  const ctx = { workspace: process.cwd() };

  it('exists with the Start menu list even when the old list is empty; a plain description for a small model', () => {
    const tool = reg(host()).get('open_app');
    expect(tool).toBeTruthy();
    expect(tool.description).toBe('Open an installed app by its name, e.g. WhatsApp, Calculator. Tells you if the window really opened.');
    expect(tool.readOnly).toBe(false);
    expect(tool.inputSchema.safeParse({ name: 'x'.repeat(80) }).success).toBe(true);
    expect(tool.inputSchema.safeParse({ name: 'x'.repeat(81) }).success).toBe(false);
    expect(tool.inputSchema.safeParse({ name: '' }).success).toBe(false);
    expect(tool.inputSchema.safeParse({ name: 'a', path: 'b' }).success).toBe(false);
  });
  it('precheck: AMBIGUOUS and NOT_FOUND come back before any card, with the names to offer', async () => {
    const r = reg(host());
    expect(await r.precheck('open_app', { name: 'whatsapp' }, ctx)).toBeNull();
    expect(await r.precheck('open_app', { name: 'player' }, ctx)).toMatchObject({ error: { code: 'AMBIGUOUS', candidates: expect.arrayContaining(['Media Player', 'VLC media player']) } });
    const none = await r.precheck('open_app', { name: 'photoshop' }, ctx);
    expect(none).toMatchObject({ error: { code: 'NOT_FOUND' } });
    expect(none.error.candidates).toHaveLength(3);
    expect(none.error.candidates.every((c) => typeof c === 'string')).toBe(true);
  });
  it('the card names the app that was matched', async () => {
    const r = reg(host());
    expect(await r.preview('open_app', { name: "what's app" }, ctx)).toBe('Open the app WhatsApp (from the Start menu).');
    expect(await r.preview('open_app', { name: 'photoshop' }, ctx)).toMatch(/^open_app photoshop \(refused: No installed app is called "photoshop"/);
  });
  it('execute returns what the host saw; a missing window is an error result, not "opened"', async () => {
    expect((await reg(host()).call('open_app', { name: 'calc' }, ctx)).result).toEqual({ opened: true, name: 'Calculator', title: 'Calculator', ms: 1200 });
    const late = await reg(host({ waitForWindow: async () => ({ ok: false, ms: 8000, already: false }) })).call('open_app', { name: 'calc' }, ctx);
    expect(late.result).toMatchObject({ error: { code: 'NO_WINDOW' } });
    expect(JSON.stringify(late.result)).not.toMatch(/"opened"/);
  });
  it('without a Start menu list and with no old list there is no open_app tool (as before)', () => {
    expect(createHostTools(createHost({ apps: {}, run: async () => ({}), platform: () => true })).map((t) => t.name)).not.toContain('open_app');
  });
});
