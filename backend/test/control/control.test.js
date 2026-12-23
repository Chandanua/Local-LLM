// MASTER I, I2, 2.1, 2.2 and 2.5: what he set in Control. Kept in the database, true at once, also after a restart; a folder can be stricter; a free hour ends by
// itself; a big thing never gets above "Ask".
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createControl } from '../../src/permissions/control.js';
import { ASK, BIG, FREE, OFF, SWITCHES, levelsOf } from '../../src/permissions/switches.js';

let saved; let time; let control; const log = { warn: vi.fn() };
const open = () => createControl({ get: () => saved, set: (v) => { saved = JSON.parse(JSON.stringify(v)); }, now: () => time, log });
beforeEach(() => { saved = undefined; time = 1_000_000; control = open(); log.warn.mockClear(); });
const HOUR = 3600_000;

describe('the start', () => {
  it('is Free: all fifteen switches Free, the nine big things Ask', () => {
    expect(control.view()).toMatchObject({ dial: 'free', until: null, folders: [], shown: [] });
    for (const id of Object.keys(SWITCHES)) expect(control.level(id), id).toBe(FREE);
    for (const id of Object.keys(BIG)) expect(control.level(id), id).toBe(ASK);
  });
  it('nothing is written before he changes something', () => { control.view(); control.level('web'); expect(saved).toBeUndefined(); });
  it('a line nobody knows is Ask', () => { for (const id of ['unknown', 'x', '__proto__', 'constructor', undefined, null]) expect(control.level(id), String(id)).toBe(ASK); });
});

describe('changes', () => {
  it.each(['tight', 'balanced', 'free'])('the dial: %s', (dial) => {
    expect(control.apply({ dial })).toMatchObject({ ok: true });
    expect(control.view()).toMatchObject({ dial, levels: levelsOf(dial) });
    expect(open().view()).toMatchObject({ dial, levels: levelsOf(dial) }); // after a restart
  });
  it('one switch makes an own mix, and putting it back makes it the dial again', () => {
    control.apply({ id: 'web', level: OFF });
    expect(control.view()).toMatchObject({ dial: 'own', levels: { web: OFF, click: FREE } });
    expect(open().level('web')).toBe(OFF);
    control.apply({ id: 'web', level: FREE });
    expect(control.view().dial).toBe('free');
  });
  it('a big thing: Never or Ask, never Free', () => {
    for (const id of Object.keys(BIG)) {
      expect(control.apply({ id, level: FREE }), id).toMatchObject({ ok: false });
      expect(control.level(id)).toBe(ASK);
      expect(control.apply({ id, level: OFF })).toMatchObject({ ok: true });
      expect(control.level(id)).toBe(OFF);
    }
  });
  it('nonsense changes nothing', () => {
    for (const bad of [null, undefined, 7, 'free', [], {}, { dial: 'root' }, { dial: 'own' }, { id: 'web' }, { id: 'web', level: 3 }, { id: 'web', level: -1 }, { id: 'web', level: '2' }, { id: 'web', level: 1.5 }, { id: 'nope', level: 1 }, { id: '__proto__', level: 2 },
      { id: 'constructor', level: 2 }, { dial: 'free', id: 'web', level: 0 }, { dial: 'tight', extra: 1 }, { hour: 1 }, { folder: 'E:\\x' }, { folder: '', id: 'web', level: 1 }, { folder: 'relative', id: 'edit', level: 1 }, { folder: 'E:\\x', id: 'del', level: 2 }]) {
      expect(control.apply(bad), JSON.stringify(bad)).toMatchObject({ ok: false, reason: expect.any(String) });
    }
    expect(saved).toBeUndefined();
  });
  it('tells who listens, with the new view', () => {
    const seen = []; const off = control.onChange((v) => seen.push(v.dial));
    control.apply({ dial: 'tight' }); control.apply({ dial: 'nope' }); off(); control.apply({ dial: 'free' });
    expect(seen).toEqual(['tight']);
  });
});

describe('Free for 1 hour', () => {
  it('goes back by itself to what it was', () => {
    control.apply({ dial: 'balanced' }); control.apply({ id: 'web', level: OFF });
    control.apply({ hour: true });
    expect(control.view()).toMatchObject({ dial: 'free', until: time + HOUR });
    expect(control.level('del')).toBe(ASK); // also in this hour
    time += HOUR - 1; expect(control.level('web')).toBe(FREE);
    time += 1; expect(control.level('web')).toBe(OFF);
    expect(control.view()).toMatchObject({ dial: 'own', until: null, levels: { ...levelsOf('balanced'), web: OFF } });
  });
  it('also when the app was closed in between', () => {
    control.apply({ dial: 'tight' }); control.apply({ hour: true });
    time += HOUR + 5; expect(open().view()).toMatchObject({ dial: 'tight', until: null });
  });
  it('a clock that was set back does not make it longer than an hour', () => {
    control.apply({ dial: 'tight' }); control.apply({ hour: true });
    time -= 5 * HOUR; expect(control.view()).toMatchObject({ dial: 'tight', until: null });
  });
  it('a switch he touches in that hour stays as he set it; the dial and "no more" end the hour', () => {
    control.apply({ dial: 'balanced' }); control.apply({ hour: true }); control.apply({ id: 'mem', level: OFF });
    expect(control.level('mem')).toBe(OFF); expect(control.level('apps')).toBe(FREE);
    time += HOUR; expect(control.level('mem')).toBe(OFF); expect(control.level('apps')).toBe(ASK);
    control.apply({ hour: true }); control.apply({ dial: 'tight' }); expect(control.view()).toMatchObject({ dial: 'tight', until: null });
    control.apply({ dial: 'balanced' }); control.apply({ hour: true }); control.apply({ hour: false }); expect(control.view()).toMatchObject({ dial: 'balanced', until: null });
  });
  it('a second press starts the hour again and still knows where to go back to', () => {
    control.apply({ dial: 'tight' }); control.apply({ hour: true }); time += HOUR / 2; control.apply({ hour: true });
    expect(control.view().until).toBe(time + HOUR); time += HOUR; expect(control.view().dial).toBe('tight');
  });
});

describe('a folder with its own, stricter setting', () => {
  beforeEach(() => { control.apply({ folder: 'E:\\Projects\\StayNet', id: 'edit', level: ASK }); control.apply({ folder: 'E:\\Projects\\StayNet', id: 'cmd', level: OFF }); });
  it('counts for that folder and everything in it, however the path is written', () => {
    for (const folder of ['E:\\Projects\\StayNet', 'e:\\projects\\staynet\\', 'E:/Projects/StayNet/src', 'E:\\Projects\\Other\\..\\StayNet']) { expect(control.level('edit', { folder }), folder).toBe(ASK); expect(control.level('cmd', { folder }), folder).toBe(OFF); }
    for (const folder of ['E:\\Projects', 'E:\\Projects\\StayNet2', 'D:\\Projects\\StayNet', undefined]) expect(control.level('edit', { folder }), String(folder)).toBe(FREE);
    expect(control.view().folders).toEqual([{ folder: 'E:\\Projects\\StayNet', levels: { edit: ASK, cmd: OFF } }]);
  });
  it('never makes anything freer', () => { control.apply({ folder: 'E:\\Projects\\StayNet', id: 'web', level: FREE }); control.apply({ dial: 'tight' }); expect(control.level('web', { folder: 'E:\\Projects\\StayNet' })).toBe(ASK); });
  it('a setting of the folder above counts too, the strictest wins', () => {
    control.apply({ folder: 'E:\\Projects', id: 'edit', level: OFF }); expect(control.level('edit', { folder: 'E:\\Projects\\StayNet' })).toBe(OFF);
  });
  it('null takes one setting away, and the last one the folder; the free hour leaves it alone', () => {
    control.apply({ hour: true }); expect(control.level('cmd', { folder: 'E:\\Projects\\StayNet' })).toBe(OFF);
    control.apply({ folder: 'E:\\Projects\\StayNet', id: 'edit', level: null }); control.apply({ folder: 'e:\\projects\\staynet', id: 'cmd', level: null });
    expect(control.view().folders).toEqual([]);
  });
});

describe('Stop everything', () => {
  it('puts the dial on Tight and ends a free hour', () => { control.apply({ hour: true }); control.stop(); expect(control.view()).toMatchObject({ dial: 'tight', until: null }); expect(open().view().dial).toBe('tight'); time += 2 * HOUR; expect(control.view().dial).toBe('tight'); });
});

describe('projects whose files the big brain may see', () => {
  it('one yes per project, until he takes it back', () => {
    expect(control.shown('E:\\Projects\\StayNet')).toBe(false);
    control.show('E:\\Projects\\StayNet'); expect(control.shown('e:/projects/staynet/src')).toBe(true); expect(control.shown('E:\\Projects\\Other')).toBe(false);
    expect(open().view().shown).toEqual(['E:\\Projects\\StayNet']);
    expect(control.apply({ project: 'e:\\projects\\staynet', show: true })).toMatchObject({ ok: false }); // a yes comes from the card only
    control.apply({ project: 'e:\\projects\\staynet', show: false }); expect(control.shown('E:\\Projects\\StayNet')).toBe(false);
  });
});

describe('a broken entry in the database', () => {
  it.each([['text', 'free'], ['a list', []], ['no levels', { until: 5 }], ['a level that does not exist', { levels: { ...levelsOf('free'), web: 9 } }], ['a missing line', { levels: { web: 2 } }], ['a big thing on Free', { levels: { ...levelsOf('free'), del: 2 } }]])('%s: everything is asked, nothing is free', (_n, broken) => {
    saved = broken; control = open();
    for (const id of [...Object.keys(SWITCHES), ...Object.keys(BIG)]) expect(control.level(id), id).toBe(ASK);
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(control.apply({ dial: 'balanced' }).ok).toBe(true); expect(control.view().dial).toBe('balanced');
  });
});
