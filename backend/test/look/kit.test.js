// MASTER I5: Kit on the desktop. The sums about the screen, the rules of his window (made-up Electron parts), and what his page may not know.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { boxOf, cleanPlace, DOES, hidesFor, isMood, kitLook, ledgesOf, near, readWatch, topMood } from '../../../desktop/src/lib/kitworld.mjs';
import { createKitWindow } from '../../../desktop/src/lib/kit.mjs';
import { boxOf as boxOfPage } from '../../../frontend/src/kit/kit.js';
import { DOES as PAGE_DOES } from '../../../frontend/src/look/options.js';
import { createLook, DOES as BACK_DOES } from '../../src/look/index.js';

const SRC = path.resolve(import.meta.dirname, '../../..'); const area = { x0: 0, y0: 0, x1: 1200, y1: 700 };

describe('what he knows about the screen', () => {
  it('reads a line of the helper, and nothing from a broken one', () => {
    expect(readWatch('{"full":null,"wins":[[10,20,300,400,77],[5,5,5,9,1],[1,2,3]]}')).toEqual({ full: null, wins: [{ id: 'w77', l: 10, t: 20, r: 300, b: 400 }] });
    expect(readWatch('{"full":[0,0,1200,739],"wins":[]}').full).toEqual({ l: 0, t: 0, r: 1200, b: 739 }); expect(readWatch('{"full":true,"wins":[]}').full).toBe(true);
    for (const bad of ['', 'no', 'null', '{}', '{"wins":3}', '[1]']) expect(readWatch(bad)).toBe(null);
    expect(readWatch(JSON.stringify({ wins: Array.from({ length: 90 }, (_, i) => [0, 0, 9, 9, i]) })).wins).toHaveLength(30);
  });
  it('stands only on the piece of a window that nothing covers', () => {
    const back = { id: 'a', l: 100, t: 300, r: 900, b: 600 }; expect(ledgesOf([back], area)).toEqual([{ id: 'a', x0: 100, x1: 900, y: 300 }]);
    expect(ledgesOf([{ id: 'b', l: 50, t: 200, r: 400, b: 500 }, back], area).at(-1)).toEqual({ id: 'a', x0: 400, x1: 900, y: 300 }); // the front one lies over its left part
    expect(ledgesOf([{ id: 'b', l: 0, t: 100, r: 1200, b: 690 }, back], area).map((l) => l.id)).toEqual(['b']); // quite covered
    expect(ledgesOf([{ ...back, t: -5 }, { ...back, t: 0 }, { ...back, r: 190 }], area)).toEqual([]); // at the top edge, or too narrow
  });
  it('hides for a full screen on his own screen only', () => {
    expect(hidesFor(null, area)).toBe(false); expect(hidesFor(true, area)).toBe(true); expect(hidesFor({ l: 0, t: 0, r: 1200, b: 739 }, area)).toBe(true); expect(hidesFor({ l: 1200, t: 0, r: 3000, b: 1000 }, area)).toBe(false);
  });
  it('a question comes before listening, listening before work', () => {
    expect(topMood(['work', 'ask', 'listen'])).toBe('ask'); expect(topMood(['work', 'listen'])).toBe('listen'); expect(topMood([])).toBe(null); expect(topMood(new Map([[1, 'work']]).values())).toBe('work'); expect(isMood(null)).toBe(true); expect(isMood('dance')).toBe(false); expect(isMood(undefined)).toBe(false);
  });
  it('takes no nonsense for a place or for the look', () => {
    expect(cleanPlace({ x: 10.4, y: 20.6, more: 1 })).toEqual({ x: 10, y: 21 }); for (const bad of [null, {}, { x: '1', y: 2 }, { x: NaN, y: 2 }, { x: 1e9, y: 2 }]) expect(cleanPlace(bad)).toBe(null);
    expect(kitLook({ kitSize: 99, does: 'Explode', speed: 'fast', own: 'red;', mute: 'all' })).toMatchObject({ on: true, size: 2, does: 'Roam', speed: 1, own: null, mute: [] }); expect(kitLook({ motion: 'Off', does: 'Roam' })).toMatchObject({ does: 'Stay', still: true }); expect(kitLook({ kit: false }).on).toBe(false);
  });
  it('the app, the page and the backend use the same lists and the same room', () => {
    expect(Object.keys(PAGE_DOES)).toEqual(DOES); expect(BACK_DOES).toEqual(DOES); for (const s of [0.6, 1, 1.35, 2]) expect(boxOfPage(s)).toMatchObject(boxOf(s));
  });
});

// --- the window, with made-up parts
const open = []; afterEach(() => { for (const k of open.splice(0)) k.stop(); });
function world({ look = {}, kept, screens } = {}) {
  const displays = screens ?? [{ id: 1, bounds: { x: 0, y: 0, width: 1200, height: 740 }, workArea: { x: 0, y: 0, width: 1200, height: 700 } }]; const at = { x: 5, y: 5 }; const wins = []; const calls = []; const ipcMain = new EventEmitter(); const powerMonitor = Object.assign(new EventEmitter(), { getSystemIdleTime: () => 0 });
  class BrowserWindow {
    constructor(o) { this.o = o; this.ignores = null; this.bounds = { x: o.x, y: o.y, width: o.width, height: o.height }; this.sent = []; this.webContents = Object.assign(new EventEmitter(), { send: (w, v) => this.sent.push([w, v]), setWindowOpenHandler: (f) => { this.opens = f; } }); wins.push(this); this.ons = {}; }
    on(w, f) { this.ons[w] = f; } setAlwaysOnTop(...a) { this.top = a; } setIgnoreMouseEvents(y) { this.ignores = y; } setBounds(b) { this.bounds = b; } showInactive() { this.shown = true; } hide() { this.shown = false; } isDestroyed() { return this.dead === true; } destroy() { this.dead = true; } loadURL(u) { this.url = u; return Promise.resolve(); }
  }
  const inside = (d, p) => p.x >= d.bounds.x && p.x < d.bounds.x + d.bounds.width; const screen = Object.assign(new EventEmitter(), { getCursorScreenPoint: () => ({ ...at }), getAllDisplays: () => displays, getPrimaryDisplay: () => displays[0], getDisplayNearestPoint: (p) => displays.find((d) => inside(d, p)) ?? displays[0], screenToDipRect: (_w, r) => r });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kit-')), 'kit.json'); if (kept) fs.writeFileSync(file, kept); let see = null; let stopped = 0;
  const note = (name) => (...a) => calls.push([name, ...a]);
  const kit = createKitWindow({ electron: { BrowserWindow, Menu: { buildFromTemplate: (t) => t }, screen, powerMonitor, ipcMain }, file, preload: 'p', url: 'app://kit/kit.html', openMain: note('main'), openSettings: note('settings'), saveLook: note('save'), popUp: note('menu'), watch: (o) => { see = o.see; return () => { stopped += 1; }; } });
  open.push(kit); kit.look(look); const win = () => wins.at(-1); const says = (what, v, sender = win().webContents) => ipcMain.emit(`kit:${what}`, { sender }, v);
  return { kit, win, wins, says, at, calls, file, powerMonitor, screen, displays, see: (v) => see(v), stopped: () => stopped, heard: (what) => win().sent.filter(([w]) => w === `kit:${what}`).map(([, v]) => v) };
}
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

describe('his window', () => {
  it('is see-through, takes no keyboard, lets clicks through, leads nowhere', () => {
    const w = world(); const { o } = w.win(); expect(o).toMatchObject({ transparent: true, frame: false, focusable: false, skipTaskbar: true, show: false, webPreferences: { partition: 'kit', contextIsolation: true, nodeIntegration: false, sandbox: true } }); expect(w.win()).toMatchObject({ ignores: true, top: [true, 'screen-saver'] }); expect(w.win().opens()).toEqual({ action: 'deny' });
    let stopped = false; w.win().webContents.emit('will-navigate', { preventDefault: () => { stopped = true; } }); expect(stopped).toBe(true);
  });
  it('takes clicks only while the mouse is on him, whatever the page says', async () => {
    const w = world(); w.says('ready'); w.says('place', { x: 600, y: 700 }); expect(w.win()).toMatchObject({ shown: true, bounds: { x: 490, y: 524, width: 220, height: 200 } });
    w.at.x = 600; w.at.y = 660; w.says('over', true); expect(w.win().ignores).toBe(false); w.at.x = 300; await wait(80); expect(w.win().ignores).toBe(true); // the mouse left, the page has not said so yet
    w.says('over', true); expect(w.win().ignores).toBe(true); w.at.x = 600; await wait(80); expect(w.win().ignores).toBe(false); w.says('over', false); expect(w.win().ignores).toBe(true); expect(near({ x: 600, y: 660 }, { x: 600, y: 700 }, 1)).toBe(true);
  });
  it('listens to his own page only', () => { const w = world(); w.says('ready', undefined, {}); expect(w.win().shown).toBeUndefined(); w.says('ready'); const was = w.win().bounds; w.says('place', { x: 1, y: 1 }, {}); w.says('place', { x: 'a', y: 2 }); w.says('place', { x: 1e9, y: 2 }); w.says('place', null); expect(w.win().bounds).toEqual(was); });
  it('is carried by the hand that holds him, and put down', () => {
    const w = world(); w.says('ready'); w.says('place', { x: 600, y: 700 }); w.at.x = 600; w.at.y = 660; w.says('hold', { x: 110, y: 136 }); w.at.x = 450; w.at.y = 300; w.says('drag'); expect(w.win().bounds).toMatchObject({ x: 340, y: 164 }); w.says('place', { x: 9, y: 9 }); expect(w.win().bounds.x).toBe(340); // his own steps do not count now
    w.says('hold', null); w.says('place', { x: 450, y: 700 }); expect(w.win().bounds).toMatchObject({ x: 340, y: 524 });
  });
  it('hides in full screen, behind the lock, and comes back', () => {
    const w = world(); w.says('ready'); expect(w.win().shown).toBe(true); w.see({ full: { l: 0, t: 0, r: 1200, b: 740 }, wins: [] }); expect(w.win().shown).toBe(false); w.see({ full: null, wins: [] }); expect(w.win().shown).toBe(true);
    w.powerMonitor.emit('lock-screen'); expect(w.win().shown).toBe(false); w.powerMonitor.emit('unlock-screen'); expect(w.win().shown).toBe(true); expect(w.heard('shown')).toEqual([true, false, true, false, true]);
  });
  it('hears about the windows he can stand on, each picture of the screen once', () => { const w = world(); w.says('ready'); const wins = [{ id: 'w1', l: 100, t: 300, r: 900, b: 600 }]; w.see({ full: null, wins }); w.see({ full: null, wins }); expect(w.heard('world').map((x) => x.ledges.length)).toEqual([0, 1]); });
  it('keeps the place of “Stay here” and goes back to it', () => {
    const w = world({ look: { does: 'Stay' } }); w.says('ready'); w.says('stays', { x: 333, y: 444 }); const kept = fs.readFileSync(w.file, 'utf8'); expect(JSON.parse(kept)).toEqual({ stay: { x: 333, y: 444 } });
    const again = world({ look: { does: 'Stay' }, kept }); again.says('ready'); expect(again.heard('place')).toEqual([{ x: 333, y: 444 }]); for (const bad of ['{', '{"stay":{"x":9000,"y":1}}', '{"stay":5}']) { const b = world({ look: { does: 'Stay' }, kept: bad }); b.says('ready'); expect(b.heard('place')).toEqual([]); }
  });
  it('shows a question before work, and one moment of joy does not end the question of the other window', () => {
    const w = world(); w.says('ready'); w.kit.mood(1, 'work'); w.kit.mood(2, 'ask'); w.kit.mood(1, 'nonsense'); w.says('click'); expect(w.calls).toEqual([['main']]); w.kit.mood(1, 'happy'); w.kit.forget(2); expect(w.heard('mood')).toEqual([null, 'work', 'ask', 'ask', 'happy', null]); w.says('click'); expect(w.calls).toHaveLength(1);
  });
  it('the menu has every order, and a choice is kept', () => {
    const w = world({ look: { kitSize: 1.95 } }); w.says('ready'); w.says('menu'); const [, items] = w.calls[0]; const pick = (l) => items.find((i) => i.label === l); expect(items.map((i) => i.label).filter(Boolean)).toEqual(['Stay here', 'Follow my mouse', 'Run around freely', 'Sit', 'Sleep', 'Jump', 'Bigger', 'Smaller', 'Hide', 'All settings']);
    pick('Sleep').click(); expect(w.heard('tell')).toEqual(['sleep']); pick('Stay here').click(); expect(w.heard('set').at(-1).does).toBe('Stay'); pick('Bigger').click(); expect(w.heard('set').at(-1).size).toBe(2); pick('Hide').click(); expect(w.win().dead).toBe(true); expect(w.stopped()).toBe(1); expect(w.kit.isOn()).toBe(false); expect(w.calls.filter(([c]) => c === 'save').map(([, p]) => p)).toEqual([{ does: 'Stay' }, { kitSize: 2 }, { kit: false }]);
    w.kit.change({ kit: true }); expect(w.wins).toHaveLength(2);
  });
  it('goes home when his screen is taken away', () => { const two = { id: 2, bounds: { x: 1200, y: 0, width: 1000, height: 800 }, workArea: { x: 1200, y: 0, width: 1000, height: 760 } }; const w = world({ look: { does: 'Stay' }, kept: '{"stay":{"x":1500,"y":760}}', screens: [{ id: 1, bounds: { x: 0, y: 0, width: 1200, height: 740 }, workArea: { x: 0, y: 0, width: 1200, height: 700 } }, two] }); w.says('ready'); expect(w.heard('world').at(-1).x0).toBe(1200); w.displays.pop(); w.screen.emit('display-removed'); expect(w.heard('world').at(-1).x0).toBe(0); expect(w.heard('enter')).toHaveLength(1); });
});

describe('what his page may not know', () => {
  const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
  it('no key, no request, no other door', () => { for (const f of ['frontend/src/kit/window.js', 'frontend/src/kit/kit.js', 'frontend/src/kit/fur.js', 'frontend/kit.html', 'desktop/src/kit-preload.cjs']) expect(read(f).replace(/^\s*\/\/.*$/gm, ''), f).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|token\b.*=|authorization|localStorage|window\.desktop/i); });
});

describe('his wishes in the look', () => {
  it('are checked, kept and told to the desktop app', () => { let kept = {}; let told = 0; const look = createLook({ read: () => kept, write: (_k, v) => { kept = v; }, changed: () => { told += 1; } }); look.set({ does: 'Follow', kitSize: 1.5 }); expect(look.get()).toMatchObject({ kit: true, does: 'Follow', kitSize: 1.5 }); expect(told).toBe(1); for (const bad of [{ does: 'Fly' }, { kitSize: 9 }, { kit: 'yes' }]) expect(look.set(bad).error).toBeTruthy(); expect(look.get().does).toBe('Follow'); expect(told).toBe(1); });
});
