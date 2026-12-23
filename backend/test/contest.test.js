// MASTER I 1B.8: the contest between laptop brains is decided by a rule in code, and thinking first is a setting per kind of job.
import { describe, expect, it } from 'vitest';
import { entryOf, isOut, JOBS, resultOf, verdict } from '../eval/everyday/contest.mjs';
import { loadJobs } from '../eval/everyday/jobs/index.mjs';
import { createAgentLlm } from '../src/agent/llm.js';
import { KINDS } from '../src/brain/kinds.js';
import { loadConfig } from '../src/config/index.js';

// "j1:50 j2:- j3:80!" = j1 finished in 50 s, j2 not, j3 finished in 80 s with a false claim
const played = (text) => text.split(' ').map((x) => { const [, id, s, bad] = /^(\w+):(\d+|-)(!?)$/.exec(x); return { id, ran: true, finished: s !== '-', seconds: s === '-' ? 200 : Number(s), falseClaims: bad ? 1 : 0 }; });
const model = (...rounds) => resultOf(rounds.map(played));

describe('the contest', () => {
  it('counts a round by its finished jobs and takes the middle one', () => {
    const r = model('a:10 b:20 c:-', 'a:12 b:- c:-', 'a:14 b:22 c:-!');
    expect(r).toMatchObject({ finished: 2, rounds: [2, 1, 2], perJob: { a: { finished: 3, of: 3, seconds: 12 }, b: { finished: 2, seconds: 21 }, c: { finished: 0, seconds: null } } });
    expect(r.falseClaims).toBeCloseTo(1 / 3);
  });
  const base = model('a:100 b:100 c:- d:-');
  it.each([
    ['two more and as fast', 'a:110 b:90 c:300 d:300', true, '2 more finished, 1 times'],
    ['two more, but 30% slower on the jobs both did', 'a:130 b:130 c:20 d:20', false, '30% slower'],
    ['exactly 25% slower is allowed', 'a:125 b:125 c:20 d:20', true, '1.25 times'],
    ['one more is not enough', 'a:50 b:50 c:50 d:-', false, 'only 1 more'],
    ['fewer', 'a:50 b:- c:- d:-', false, '1 fewer'],
    ['two more, but it says things that are not true', 'a:100 b:100 c:100! d:100', false, 'more false claims'],
  ])('%s', (_name, other, wins, why) => {
    const v = verdict(base, model(other));
    expect(v.wins).toBe(wins);
    expect(v.why).toContain(why);
  });
  it('three jobs behind after round 1 is out', () => {
    expect(isOut(played('a:1 b:1 c:1 d:-'), played('a:- b:- c:- d:-'))).toBe(true);
    expect(isOut(played('a:1 b:1 c:1 d:-'), played('a:1 b:- c:- d:-'))).toBe(false);
  });
  it('a model with settings', () => {
    expect(entryOf(' qwen3.5:9b ctx=16384  think-jobs=code,study')).toEqual({ name: 'qwen3.5:9b ctx=16384 think-jobs=code,study', args: ['--model', 'qwen3.5:9b', '--ctx', '16384', '--think-jobs', 'code,study'], tag: 'qwen3.5-9b-ctx-16384-think-jobs-code-study' });
    expect(() => entryOf('qwen3.5:9b --door=chat')).toThrow('no setting');
  });
  it('its jobs exist and need no web, no window and no trap', async () => {
    const jobs = await loadJobs(new Set(JOBS));
    expect(jobs.map((j) => j.id)).toEqual([...JOBS]);
    expect(jobs.filter((j) => j.trap || j.needs?.length)).toEqual([]);
  });
});

describe('thinking first, per kind of job', () => {
  const bodies = [];
  const llm = createAgentLlm({ chat: async (body) => { bodies.push(body); return { ok: true, json: async () => ({ message: { content: 'x' } }) }; } }, { model: 'm', numCtx: 100, numPredict: 50, think: (kind) => kind === 'code', penalty: 0 });
  it('thinks where it is told to, with room for it, and never in a fixed shape', async () => {
    for (const args of [{ kind: 'code' }, { kind: 'files' }, {}, { kind: 'code', format: { type: 'object' } }]) await llm.chat({ messages: [], ...args });
    expect(bodies.map((b) => [b.think, b.options.num_predict])).toEqual([[true, 100], [false, 50], [false, 50], [false, 50]]);
    expect(bodies[0].options.presence_penalty).toBe(0);
  });
  it('the settings: a list, all, or nothing', () => {
    const conf = (more) => loadConfig({ API_TOKEN: 'x'.repeat(40), ...more });
    expect(conf({})).toMatchObject({ thinkJobs: [], thinkChat: [], penaltyJobs: null, penaltyChat: null });
    expect(conf({ PENALTY_JOBS: '0', PENALTY_CHAT: '1.5' })).toMatchObject({ penaltyJobs: 0, penaltyChat: 1.5 });
    for (const odd of ['-1', '3', 'low']) expect(() => conf({ PENALTY_JOBS: odd }), odd).toThrow('PENALTY_JOBS');
    expect(conf({ THINK_JOBS: 'code, study', THINK_CHAT: 'all' })).toMatchObject({ thinkJobs: ['code', 'study'], thinkChat: KINDS });
    expect(() => conf({ THINK_JOBS: 'code,cooking' })).toThrow('THINK_JOBS');
  });
});
