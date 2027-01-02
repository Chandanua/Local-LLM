// Part 5: the desktop app's side of the ear: switches, the microphone page, the ear process, the chat page (desktop/src/lib/ear.mjs). Windows, page and process are made up here.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEarControl, frame, START, usesMic } from '../../desktop/src/lib/ear.mjs';
import { createFrames, frame as frameOfEar } from '../src/voice/frames.js';

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ear-')); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); fs.rmSync(dir, { recursive: true, force: true }); });

function world({ inCall = async () => false, noModel = false } = {}) {
  const w = { windows: [], children: [], told: [], lights: [], sounds: 0, words: [], levels: [] };
  const ipcMain = new EventEmitter();
  const powerMonitor = new EventEmitter();
  class BrowserWindow {
    constructor(options) { this.options = options; this.webContents = Object.assign(new EventEmitter(), { id: w.windows.length }); this.gone = false; w.windows.push(this); }
    loadURL() { return Promise.resolve(); }
    isDestroyed() { return this.gone; }
    destroy() { this.gone = true; }
  }
  const openProcess = (level) => {
    if (noModel) return null;
    w.levels.push(level);
    const read = createFrames((kind, body) => { if (kind === 0) w.sounds += 1; else w.words.push(body.toString()); });
    const c = Object.assign(new EventEmitter(), { killed: false, kill() { this.killed = true; }, stdout: Object.assign(new EventEmitter(), { setEncoding() {} }), stdin: Object.assign(new EventEmitter(), { writable: true, writableLength: 0, write: read, end() { this.writable = false; } }) });
    w.children.push(c);
    return c;
  };
  const file = path.join(dir, 'ear.json');
  const make = () => createEarControl({ electron: { BrowserWindow, ipcMain, powerMonitor }, file, preload: 'x', url: 'app://ear/ear.html', openProcess, inCall, tell: (e) => w.told.push(e), light: (on, how) => w.lights.push(on ? (how.call ? 'call' : 'on') : 'off') });
  w.ear = make();
  w.make = make;
  w.file = file;
  w.power = powerMonitor;
  w.out = (e) => w.children.at(-1).stdout.emit('data', `${JSON.stringify(e)}\n`);
  w.page = (channel, v, sender = w.windows.at(-1)?.webContents) => ipcMain.emit(channel, { sender }, v);
  w.ready = () => { w.out({ type: 'ready' }); w.page('ear:state', 'on'); w.told.length = 0; w.lights.length = 0; w.words.length = 0; };
  w.kinds = () => w.told.splice(0).map((e) => e.type);
  w.open = () => w.windows.filter((x) => !x.gone).length;
  return w;
}
const still = () => vi.advanceTimersByTimeAsync(0);

describe('the ear in the desktop app', () => {
  it('opens the microphone page only when the ear is ready, in a session of its own, unseen', () => {
    const w = world();
    expect(w.ear.get()).toEqual({ ...START, on: false, problem: '' });
    expect(w.windows.length).toBe(0);
    w.out({ type: 'ready' });
    expect(w.windows[0].options).toMatchObject({ show: false, focusable: false, webPreferences: { partition: 'ear', sandbox: true, nodeIntegration: false } });
    w.page('ear:state', 'on');
    expect(w.ear.get().on).toBe(true);
  });
  it('only its own page brings sound', () => {
    const w = world();
    w.ready();
    w.page('ear:sound', new ArrayBuffer(3200));
    w.page('ear:sound', new ArrayBuffer(3200), { id: 99 });
    expect(w.sounds).toBe(1);
  });
  it('the name: light at once, then the sentences go to the chat page; go ends it', async () => {
    const w = world();
    w.ready();
    w.out({ type: 'said', audio: 'AAAA' }); // without the name nothing leaves
    expect(w.told).toEqual([]);
    w.out({ type: 'wake' });
    await still();
    expect(w.lights).toEqual(['on']);
    w.ear.order('here');
    w.out({ type: 'start' });
    w.out({ type: 'said', audio: Buffer.from([1, 0, 2, 0]).toString('base64') });
    expect([...w.told[2].audio]).toEqual([1, 0, 2, 0]);
    expect(w.kinds()).toEqual(['wake', 'start', 'said']);
    w.ear.order('strict');
    w.ear.order('go');
    expect(w.words).toEqual(['strict', 'go']);
    expect(w.lights.at(-1)).toBe('off');
    w.out({ type: 'said', audio: 'AAAA' });
    expect(w.told).toEqual([]);
  });
  it('a page that does not answer does not keep him awake', async () => {
    const w = world();
    w.ready();
    w.out({ type: 'wake' });
    await vi.advanceTimersByTimeAsync(5100);
    expect(w.words).toEqual(['go']);
    expect(w.kinds()).toEqual(['wake', 'end']);
    w.out({ type: 'wake' });
    w.ear.order('here');
    await vi.advanceTimersByTimeAsync(60000);
    expect(w.words).toEqual(['go']);
    w.ear.pageGone();
    expect(w.words).toEqual(['go', 'go']);
  });
  it('a more willing ear, learnt from his voice, starts again at once and is kept; anything else is no level', async () => {
    const w = world();
    w.ready();
    expect(w.ear.change({ level: 2 }).level).toBe(2);
    expect(w.children[0].stdin.writable).toBe(false);
    expect(w.levels).toEqual([0, 2]);
    expect(w.open()).toBe(0); // the page opens again when the new ear is ready
    w.ready();
    expect(w.open()).toBe(1);
    for (const level of [3, -1, '1', true, null]) expect(w.ear.change({ level }).level).toBe(2);
    expect(w.children.length).toBe(2);
    w.ear.stop();
    w.make();
    expect(w.levels).toEqual([0, 2, 2]);
  });

  it('a new level does not open a muted microphone', async () => {
    const w = world();
    w.ready();
    w.ear.change({ muted: true });
    w.ear.change({ level: 1 });
    expect(w.children.length).toBe(1);
    expect(w.open()).toBe(0);
  });

  it('Mute closes the page and the process, also in the middle of a talk, and is kept', async () => {
    const w = world();
    w.ready();
    w.out({ type: 'wake' });
    expect(w.ear.change({ muted: true, other: 1 })).toEqual({ wake: true, muted: true, after: true, level: 0, on: false, problem: '' });
    expect(w.open()).toBe(0);
    expect(w.children[0].stdin.writable).toBe(false);
    expect(w.kinds()).toEqual(['wake', 'end', 'set', 'set']);
    expect(w.lights.at(-1)).toBe('off');
    w.children[0].emit('exit', 0);
    await vi.advanceTimersByTimeAsync(60000);
    expect(w.children.length).toBe(1);
    expect(JSON.parse(fs.readFileSync(w.file, 'utf8'))).toEqual({ wake: true, muted: true, after: true, level: 0 });
    w.ear.stop();
    const again = w.make();
    expect(w.children.length).toBe(1);
    again.change({ muted: false });
    expect(w.children.length).toBe(2);
  });
  it('the PC locked: the microphone is free until it is unlocked', () => {
    const w = world();
    w.ready();
    w.power.emit('lock-screen');
    expect(w.open()).toBe(0);
    expect(w.ear.get().on).toBe(false);
    w.power.emit('unlock-screen');
    expect(w.children.length).toBe(2);
  });
  it('somebody else has the microphone: it holds, and the name is not passed on', () => {
    const w = world();
    w.ready();
    w.ear.order('hold');
    w.out({ type: 'wake' });
    expect(w.told).toEqual([]);
    w.ear.order('go');
    w.out({ type: 'wake' });
    expect(w.words).toEqual(['hold', 'go']);
    expect(w.kinds()).toEqual(['wake']);
  });
  it('in a call he is told so', async () => {
    const w = world({ inCall: async () => true });
    w.ready();
    w.out({ type: 'wake' });
    await still();
    expect(w.kinds()).toEqual(['wake', 'call']);
    expect(w.lights).toEqual(['on', 'call']);
  });
  it('a process that falls is started again, three times at most; no model and no microphone are said', async () => {
    const w = world();
    for (let i = 0; i < 4; i++) { w.out({ type: 'ready' }); w.children.at(-1).emit('exit', 1); await vi.advanceTimersByTimeAsync(10000); }
    expect(w.children.length).toBe(4);
    expect(w.ear.get().problem).toBe('stopped');
    expect(w.open()).toBe(0);
    expect(world({ noModel: true }).ear.get().problem).toBe('no-model');
    const x = world();
    x.ready();
    x.page('ear:state', 'no-microphone');
    expect(x.ear.get()).toMatchObject({ on: false, problem: 'no-microphone' });
  });
  it('the app and the ear speak the same language', () => {
    expect(frame(1, Buffer.from('go'))).toEqual(frameOfEar(1, Buffer.from('go')));
  });
  it('who has the microphone: Windows\' own list, without ourselves', () => {
    const list = ['HKEY_CURRENT_USER\\Software\\X\\microphone\\Microsoft.WindowsCamera_8wekyb3d8bbwe', '    LastUsedTimeStop    REG_QWORD    0x1dc11', '',
      'HKEY_CURRENT_USER\\Software\\X\\microphone\\NonPackaged\\C:#Zoom#bin#Zoom.exe', '    LastUsedTimeStop    REG_QWORD    0x0', '',
      'HKEY_CURRENT_USER\\Software\\X\\microphone\\NonPackaged\\E:#J#Jarvis.exe', '    LastUsedTimeStop    REG_QWORD    0x0', ''].join('\r\n');
    expect(usesMic(list, 'E:\\J\\Jarvis.exe')).toEqual(['Zoom.exe']);
  });
});
