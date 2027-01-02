// Part 5: the light round the screen and the capsule (desktop/src/lib/glow.mjs). The window is made up here.
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanWords, createGlow } from '../../desktop/src/lib/glow.mjs';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function world() {
  const w = { windows: [], front: false, did: [], sent: [] };
  const ipcMain = new EventEmitter();
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options; this.gone = false; w.windows.push(this);
      this.webContents = Object.assign(new EventEmitter(), { send: (c, v) => w.sent.push([c, v]), setWindowOpenHandler() {} });
    }
    setAlwaysOnTop(_on, level) { this.level = level; }
    setIgnoreMouseEvents(v) { this.through = v; }
    setBounds(b) { this.bounds = b; }
    showInactive() { w.did.push('show'); }
    hide() { w.did.push('hide'); }
    loadURL() { return Promise.resolve(); }
    isDestroyed() { return this.gone; }
    destroy() { this.gone = true; }
  }
  const screen = { getCursorScreenPoint: () => ({ x: 2000, y: 5 }), getDisplayNearestPoint: () => ({ bounds: { x: 1920, y: 0, width: 1280, height: 800 } }) };
  w.glow = createGlow({ electron: { BrowserWindow, screen, ipcMain }, preload: 'x', url: 'app://glow/glow.html', inFront: () => w.front });
  w.ready = (sender = w.windows.at(-1).webContents) => ipcMain.emit('glow:ready', { sender });
  w.state = () => w.sent.filter(([c]) => c === 'glow:state').at(-1)?.[1];
  return w;
}

describe('the light round the screen', () => {
  it('never takes a click or the keyboard, lies over everything, and is loaded before it is needed', () => {
    const w = world();
    const one = w.windows[0];
    expect(one.options).toMatchObject({ show: false, transparent: true, focusable: false, webPreferences: { partition: 'glow', sandbox: true, nodeIntegration: false } });
    expect([one.through, one.level]).toEqual([true, 'screen-saver']);
    expect(w.did).toEqual([]);
  });
  it('comes at the word, on the screen with the mouse, and goes after it has faded', () => {
    const w = world();
    w.ready();
    w.glow.light(true);
    expect(w.did).toEqual(['show']);
    expect(w.windows[0].bounds).toEqual({ x: 1920, y: 0, width: 1280, height: 800 });
    expect(w.state()).toEqual({ on: true, call: false, capsule: true, words: null });
    w.glow.light(false);
    expect(w.state().on).toBe(false);
    expect(w.did).toEqual(['show']);
    vi.advanceTimersByTime(500);
    expect(w.did).toEqual(['show', 'hide']);
  });
  it('a word said while the page still loads is not lost', () => {
    const w = world();
    w.glow.light(true);
    expect(w.did).toEqual([]);
    w.ready();
    expect(w.did).toEqual(['show']);
  });
  it('shows the words only while the main window does not show them itself', () => {
    const w = world();
    w.ready();
    w.glow.light(true);
    w.glow.words({ mode: 'listen', label: 'Listening', heard: 'open  my notes' });
    expect(w.state()).toMatchObject({ capsule: true, words: { heard: 'open my notes' } });
    w.front = true;
    w.glow.again();
    expect(w.state().capsule).toBe(false);
    w.glow.light(false); // the page still talks
    expect(w.state().on).toBe(true);
    w.glow.words(null);
    expect(w.state().on).toBe(false);
  });
  it('in a call there is the light and a silent capsule, no words', () => {
    const w = world();
    w.ready();
    w.glow.light(true, { call: true });
    w.glow.words({ mode: 'speak', spoken: 'secret' });
    expect(w.state()).toEqual({ on: true, call: true, capsule: true, words: null });
  });
  it('another page cannot say that it is ready; words are cut and cleaned', () => {
    const w = world();
    w.ready({});
    w.glow.light(true);
    expect(w.did).toEqual([]);
    expect(cleanWords({ mode: 'evil', label: 5, heard: 'x'.repeat(900), bad: 'yes' })).toEqual({ mode: 'listen', label: '', heard: 'x'.repeat(200), spoken: '', bad: false });
    expect(cleanWords('hello')).toBe(null);
  });
  it('wears the look of the page, also when it was told before the page was ready; opens again after a crash', () => {
    const w = world();
    w.glow.look({ skin: 'paper', acc: 'rose', glow: 60 });
    w.ready();
    expect(w.sent.find(([c]) => c === 'glow:look')[1]).toMatchObject({ motion: 'On', own: '' });
    w.windows[0].webContents.emit('render-process-gone', {}, { reason: 'crashed' });
    vi.advanceTimersByTime(5000);
    expect(w.windows.length).toBe(2);
    w.ready();
    expect(w.sent.filter(([c]) => c === 'glow:look').length).toBe(2);
    w.glow.stop();
    expect(w.windows[1].gone).toBe(true);
  });
});
