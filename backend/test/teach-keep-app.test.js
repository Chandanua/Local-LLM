// FINISH 2c: the same kind of paper twice without a skill. He asks once, behind the answer: "Keep “weekly report” as a skill?" Yes learns it from the finished file, No is for good.
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FINISH, toolCall, world } from './control/world.js';
import { createKinds } from '../src/teach/twice.js';
const LOOK = { kind: 'docx', body: { font: 'Georgia', size: 12 }, parts: ['Done', 'Next week'], outline: [{ part: 'Done' }, { part: 'Next week' }] };
const boxFor = (at) => ({ exec: async () => { fs.mkdirSync(path.join(at, 'out'), { recursive: true }); fs.writeFileSync(path.join(at, 'out', 'look.json'), JSON.stringify(LOOK)); return { exitCode: 0, stdout: '', stderr: '' }; } });
let w; let n = 0; beforeAll(async () => { w = await world('keep'); }); afterAll(() => w.close());
beforeEach(async () => { w.make({ boxFor, omniKey: '' }); await w.serious(); w.stub.state.thing = (wish) => (/weekly report/i.test(wish) ? 'weekly report' : /letter/i.test(wish) ? 'letter' : ''); });
const replyOf = (r) => r.events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''); const skills = () => w.app.locals.teacher.skills().map((s) => s.name);
const everyFolder = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => path.join(dir, d.name));
// one finished job: a Word file appears in the work folder and is saved on the (test) Desktop
const job = async (chat, wish, file = `paper${n += 1}.docx`) => {
  w.stub.state.agentScript.push(() => { for (const d of everyFolder(path.join(w.base, 'ws'))) { fs.writeFileSync(path.join(d, file), 'PK a word file'); for (const e of everyFolder(d)) fs.writeFileSync(path.join(e, file), 'PK a word file'); } return { tool_calls: [toolCall('save_to', { path: file, place: 'desktop' })] }; }, { tool_calls: [toolCall('save_to', { path: file, place: 'desktop' })] } /* (the first time it is refused: the box of this test reads no text in it) */, { tool_calls: [toolCall('finish', { ...FINISH, summary: 'The paper is made.' })] });
  return w.chat(chat, wish);
};
const ASKS = 'Keep “weekly report” as a skill? Then I make the next ones the same way. Say “yes” or “no”.';

describe('the same kind of job twice', () => {
  it('asks the second time only, and yes learns it from the finished file, with undo', async () => {
    const a = await w.newChat(); expect(replyOf(await job(a, 'Make my weekly report as a Word file on the desktop'))).not.toMatch(/as a skill/);
    const b = await w.newChat(); const second = replyOf(await job(b, 'Create the weekly report for team blue in Word on my desktop')); expect(second).toContain(ASKS);
    const yes = replyOf(await w.chat(b, 'yes')); expect(yes).toMatch(/^Learned: weekly report, like your file\./); expect(skills()).toEqual(['weekly-report']);
    expect(replyOf(await w.chat(b, 'undo'))).toMatch(/^Undone/); expect(skills()).toEqual([]);
  });
  it('no is no, and he never asks for it again', async () => {
    const a = await w.newChat(); await job(a, 'Make my weekly report as a Word file on the desktop'); expect(replyOf(await job(a, 'Create the weekly report of May in Word on my desktop'))).toContain(ASKS);
    expect(replyOf(await w.chat(a, 'No, thanks'))).toBe('Okay, I do not keep it.'); expect(skills()).toEqual([]);
    for (const m of ['June', 'July']) expect(replyOf(await job(a, `Create the weekly report of ${m} in Word on my desktop`))).not.toMatch(/as a skill/);
  });
  it('a word that says too little, or something else he says, is no yes', async () => {
    const a = await w.newChat(); for (const m of ['May', 'June']) expect(replyOf(await job(a, `Write the letter of ${m} as a Word file on my desktop`))).not.toMatch(/as a skill/);
    await job(a, 'Make my weekly report as a Word file on the desktop'); expect(replyOf(await job(a, 'Create the weekly report of May in Word on my desktop'))).toContain(ASKS);
    w.stub.state.chatScript.push('A stack is a pile.'); await w.chat(a, 'What is a stack?'); w.stub.state.chatScript.push('Good.'); await w.chat(a, 'yes'); expect(skills()).toEqual([]);
  });
});

describe('createKinds', () => {
  const make = (names) => { let list = null; let asked = 0; const k = createKinds({ get: () => list, set: (v) => { list = v; }, name: async () => { asked += 1; const x = names.shift(); if (x instanceof Error) throw x; return x; } }); return { k, asked: () => asked, list: () => list }; };
  it('the same job done again after "no, I meant" is not the second time', async () => { const { k } = make(['lab record', 'lab records']); expect(await k.again('lab record for physics', 'm1')).toBeNull(); expect(await k.again('No, I meant the lab record for chemistry', 'm2')).toBeNull(); expect(await k.again('lab record for biology', 'm3')).toBe('lab record'); });
  it('no answer of the brain: no question and nothing kept', async () => { const { k, list } = make([new Error('down'), '']); expect(await k.again('x', 'm1')).toBeNull(); expect(await k.again('y', 'm2')).toBeNull(); expect(list()).toBeNull(); });
  it('the list stays short and his words are not in it', async () => { const { k, list } = make(Array.from({ length: 80 }, (_, i) => `plan ${String.fromCharCode(97 + (i % 26))}${i}`)); for (let i = 0; i < 80; i += 1) await k.again(`secret wish ${i}`, `m${i}`); expect(list().length).toBeLessThanOrEqual(60); expect(JSON.stringify(list())).not.toMatch(/secret/); });
});
