// MASTER I 3.7 in the whole app, with a stand-in for the model: a job gets the text and the script of the skill that fits, his switch and his words count, and a folder is sorted without a copy.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { FINISH, fs, path, toolCall, world } from './control/world.js';

const win = process.platform === 'win32';
describe.runIf(win)('skills in a job', () => {
  let w; let n = 0; let down; let desk; let app;
  beforeAll(async () => { w = await world('skills'); });
  afterAll(async () => { await w.close(); });
  beforeEach(async () => {
    n += 1; const at = path.join(fs.realpathSync.native(w.base), `pc${n}`); down = path.join(at, 'Downloads'); desk = path.join(at, 'Desktop'); for (const d of [down, desk]) fs.mkdirSync(d, { recursive: true });
    app = w.make({ omniKey: '', boxFor: () => null, knownFolders: { get: async () => ({ desktop: desk, documents: desk, downloads: down }) }, drives: () => [], tidy: { now: () => Date.now() + 7200000 } /* the made-up files are not fresh */ }); await w.serious();
  });
  const say = (...list) => { for (const c of list) w.stub.state.agentScript.push({ tool_calls: [c] }); };
  const done = (summary, more = {}) => toolCall('finish', { ...FINISH, summary, ...more });
  const chatOf = async (...a) => { const r = await w.chat(...a); let text = ''; for (const e of r.events) { if (e.event === 'token') text += e.data.t; if (e.event === 'replace') text = e.data.t ?? e.data.text ?? text; } return { ...r, text }; };
  const lastRun = () => app.locals.runs.get(app.locals.runs.list({ limit: 1 })[0].id);
  const put = (name, body) => w.as(request(app).put(`/api/skills/${name}`)).send(body);

  it('the text goes to the brain, the script lies in the work folder, the page counts it', async () => {
    const before = w.stub.requests.length; let there = null;
    w.stub.state.agentScript.push(() => { try { const s = lastRun().steps.find((x) => x.kind === 'sandbox'); there = fs.readdirSync(path.join(JSON.parse(s.result_json).workspace, '.skills')); } catch (err) { there = err.message; } return { tool_calls: [done('I could not finish it.', { status: 'blocked' })] }; });
    await chatOf(await w.newChat(), 'Make an excel sheet with three expenses'); expect(there.sort()).toEqual(['excel.py', 'jarvis_say.py', 'look.py', 'said.txt', 'tz.txt']);
    const sent = JSON.stringify(w.stub.requests.slice(before)); expect(sent).toContain('.skills/excel.py from'); expect(sent).not.toContain('slides.py');
    const list = (await w.get('/api/skills')).body.skills; expect(list).toHaveLength(14); expect(list.find((s) => s.name === 'excel')).toMatchObject({ on: true, title: 'Excel tables' }); expect(list.find((s) => s.name === 'excel').used).toBeGreaterThan(0);
  });
  it('switched off: the job runs without it; his words are used; wrong requests are refused', async () => {
    expect((await put('excel', { on: false })).body.skill.on).toBe(false); let before = w.stub.requests.length; say(done('No.', { status: 'blocked' })); await chatOf(await w.newChat(), 'Make an excel sheet with three expenses'); expect(JSON.stringify(w.stub.requests.slice(before))).not.toContain('.skills/excel.py');
    await put('excel', { on: true }); expect((await put('excel', { text: 'Always add a column called Notes.' })).body.skill.edited).toBe(true); before = w.stub.requests.length; say(done('No.', { status: 'blocked' })); await chatOf(await w.newChat(), 'Make an excel sheet with three expenses'); expect(JSON.stringify(w.stub.requests.slice(before))).toContain('a column called Notes');
    expect((await put('excel', { text: null })).body.skill.edited).toBe(false); expect([(await put('excel', {})).status, (await put('excel', { on: 'yes' })).status, (await put('nothing', { on: true })).status, (await put('excel', { text: 'x'.repeat(9000) })).status]).toEqual([400, 400, 404, 400]);
  });
  it('"tidy up my downloads": moved where they are, nothing copied, one Undo', async () => {
    const old = new Date('2026-11-05T10:00:00'); for (const f of ['a.jpg', 'b.pdf']) { fs.writeFileSync(path.join(down, f), f); fs.utimesSync(path.join(down, f), old, old); }
    const make = (t) => toolCall('tidy_folder', { path: 'downloads', by: 'kind', try: t });
    say(make(true), done('Your Downloads folder is tidy.'), make(false), done('I sorted 2 files into folders.')); const chat = await w.newChat(); const r = await chatOf(chat, 'Tidy up my downloads folder');
    expect(fs.readdirSync(down).sort()).toEqual(['Documents', 'Pictures']); expect(r.text).toContain('sorted 2 files'); expect(lastRun().steps.filter((s) => s.kind === 'tool').map((s) => s.tool)).toEqual(['tidy_folder', 'finish', 'tidy_folder']);
    const u = await chatOf(chat, 'undo that'); expect(u.text).toMatch(/^Undone/); expect(fs.readdirSync(down).sort()).toEqual(['a.jpg', 'b.pdf']);
  });
});
