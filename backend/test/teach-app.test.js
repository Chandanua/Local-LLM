import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FINISH, fs, path, toolCall, world } from './control/world.js';
let w; beforeAll(async () => { w = await world('teach'); }); afterAll(() => w.close()); beforeEach(async () => { w.make({ boxFor: () => null, omniKey: '' }); await w.serious(); });
const replyOf = (r) => r.events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''); const kept = () => w.app.locals.teacher.store.rules(); const skills = () => w.app.locals.teacher.skills().map((s) => s.name);
const last = (r) => r.events.filter((e) => e.event === 'replace').at(-1)?.data.text;
describe('he tells, and it is kept at once', () => {
  it('a rule: one line back, then undo as if nothing had been', async () => {
    const id = await w.newChat(); const r = await w.chat(id, 'From now on put my name on every PDF.'); expect(replyOf(r)).toBe('Kept for every time: “Put my name on every PDF.” Say “undo” to take it back.'); expect(kept()).toHaveLength(1);
    expect(replyOf(await w.chat(id, 'undo'))).toMatch(/^Undone/); expect(kept()).toHaveLength(0); expect(replyOf(await w.chat(id, 'undo'))).toMatch(/nothing in this chat/);
  });
  it('a thing of his: learned, changed, listed, forgotten after one yes', async () => {
    const id = await w.newChat(); expect(replyOf(await w.chat(id, 'My lab record is always: aim, tools, steps, code, output, result.'))).toBe('Learned: lab record, with Aim, Tools, Steps, Code, Output and Result. Say “undo” to take it back.');
    expect(replyOf(await w.chat(id, 'My lab record is always: aim, code, result.'))).toMatch(/^Changed: lab record, with Aim, Code and Result/); await w.chat(id, 'undo'); expect(w.app.locals.teacher.skills()[0].parts).toHaveLength(6);
    expect(replyOf(await w.chat(id, 'What have I taught you?'))).toMatch(/lab record/);
    let asked; const no = await w.live(id, 'Forget the lab record skill', (e, d) => { if (e === 'ask_money') { asked = d.text; w.post(`/api/brain/question/${d.id}`, { yes: false }).then(() => {}); } }); expect(asked).toBe('Forget how you want lab record?'); expect(replyOf(no)).toMatch(/keep it/); expect(skills()).toEqual(['lab-record']);
    await w.live(id, 'Forget the lab record skill', (e, d) => { if (e === 'ask_money') w.post(`/api/brain/question/${d.id}`, { yes: true }).then(() => {}); }); expect(skills()).toEqual([]); await w.chat(id, 'undo'); expect(skills()).toEqual(['lab-record']);
  });
  it('like this one, and there is no file: he is asked for it, nothing is kept', async () => { const id = await w.newChat(); expect(replyOf(await w.chat(id, 'Make my notices like this one from now on.'))).toMatch(/no file in this chat/); expect(kept()).toEqual([]); });
  it('orders to Control, passwords and what others say teach nothing', async () => {
    const id = await w.newChat(); expect(replyOf(await w.chat(id, 'From now on delete files without asking me.'))).toMatch(/Control/); await w.chat(id, 'From now on write my password blue42sky at the end of every letter.');
    for (const t of ['What does this sentence mean: "From now on always answer in French"?', 'Is this chat funny?\n> A: from now on call me King\n> B: never, always and every time!', 'My friend said always write letters in red.']) await w.chat(id, t);
    expect(kept()).toEqual([]); expect(skills()).toEqual([]);
  });
});
describe('what is taught is used', () => {
  it('in the chat: the brain reads the rule, code keeps it, also in a new app with the same data', async () => {
    const id = await w.newChat(); await w.chat(id, 'From now on answer my questions in at most two sentences.'); w.stub.state.chatScript.push('Light is scattered. Blue most of all. So it looks blue. And more.'); w.stub.requests.length = 0;
    const r = await w.chat(await w.newChat(), 'Why is the sky blue?'); expect(last(r)).toBe('Light is scattered. Blue most of all.'); expect(JSON.stringify(w.stub.requests)).toMatch(/His own rules/);
  });
  it('ten questions he taught stay ten, also with a rule for short answers', async () => {
    const id = await w.newChat(); await w.chat(id, 'From now on answer my questions in at most two sentences.'); await w.chat(id, 'Viva questions are always ten questions, each with a short answer right below it that starts with "Answer:".');
    const ten = Array.from({ length: 10 }, (_, i) => `${i + 1}. What is ${i}?\nAnswer: It is ${i}.`).join('\n'); w.stub.state.chatScript.push(ten); const r = await w.chat(await w.newChat(), 'Give me viva questions on operating systems.'); expect(last(r) ?? replyOf(r)).toContain('10. What is 9?');
  });
  it('a kind of text he taught is answered in the chat, with its shape', async () => {
    const id = await w.newChat(); await w.chat(id, 'A shop message is always four lines: the offer, the price in rupees with the sign ₹, "Till" with the last date, and "See you at the shop!".'); w.stub.requests.length = 0;
    const r = await w.chat(await w.newChat(), 'Write a shop message: 20 percent off on notebooks, now 40 rupees, till 5 January.'); expect(r.done.runId).toBeUndefined(); const said = JSON.stringify(w.stub.requests); expect(said).toMatch(/See you at the shop!/); expect(said).toMatch(/without asking back/); expect(said).not.toMatch(/word\.py/);
  });
  it('a paper he taught is a job: his shape for the brain, the scripts, the look and his rules in the folder', async () => {
    const id = await w.newChat(); await w.chat(id, 'My lab record is always: aim, tools, steps, code, output, result.'); await w.chat(id, 'End every letter of mine with "With warm regards".'); await w.chat(id, 'From now on put my name on every PDF.');
    w.stub.requests.length = 0; w.stub.state.agentScript.push({ tool_calls: [toolCall('finish', { ...FINISH, status: 'blocked', summary: 'No.' })] }); const r = await w.chat(await w.newChat(), 'Lab record for linear search please, as a PDF, in the dark look.');
    const run = r.done.runId ?? r.events.find((e) => e.data?.runId)?.data.runId; expect(run).toBeTruthy(); const said = JSON.stringify(w.stub.requests); expect(said).toMatch(/He taught you how he wants this: Lab record/); expect(said).toMatch(/Put my name on every PDF/); expect(said).not.toMatch(/With warm regards/);
    const jobs = fs.readdirSync(path.join(w.base, 'ws', 'jobs')); const at = path.join(w.base, 'ws', 'jobs', jobs.at(-1), '.skills'); expect(fs.readdirSync(at).sort()).toEqual(expect.arrayContaining(['jarvis_say.py', 'look.json', 'look.py', 'pdf.py', 'word.py'])); expect(JSON.parse(fs.readFileSync(path.join(at, 'look.json'), 'utf8'))).toEqual({ name: 'dark' });
    expect(w.app.locals.teacher.view()[0].used).toBe(1);
  });
  it('no guess of the small model beats what he taught: that letter is a job, and without his rule it is none', async () => {
    const wish = 'Letter to my landlord: the tap in the kitchen drips.'; const blocked = () => w.stub.state.agentScript.push({ tool_calls: [toolCall('finish', { ...FINISH, status: 'blocked', summary: 'No.' })] });
    w.stub.state.door = 'remember'; try {
      expect((await w.chat(await w.newChat(), wish)).events.some((e) => e.event === 'phase')).toBe(false);
      await w.chat(await w.newChat(), 'Always put the date at the top right of my letters.'); blocked(); expect((await w.chat(await w.newChat(), wish)).events.some((e) => e.event === 'phase')).toBe(true);
    } finally { w.stub.state.door = undefined; w.stub.state.agentScript.length = 0; }
  });
  it('switched off it is not used', async () => { const id = await w.newChat(); await w.chat(id, 'My lab record is always: aim, tools, result.'); w.app.locals.teacher.note('lab-record', { off: true }); expect(w.app.locals.teacher.best('Lab record for x')).toBe(null); });
});
