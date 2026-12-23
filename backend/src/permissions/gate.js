// MASTER I, I2: the one place that decides about a tool call. Always in this order, in plain code, for every brain: never (mode, folder, never-rules, the five
// locks), then the two marks, then the folder's own setting and the switch (the strictest counts). One gate per job: it remembers what he said yes or no to.
import path from 'node:path';
import { neverRule } from './policy.js';
import { ASK, LINES, OFF, UNKNOWN, isBig, linesOf } from './switches.js';
import { askAbout, askForAll, offlineQuestion } from './question.js';

const CAREFUL = new Set(['edit', 'cmd', 'desk']); // in "act" these are asked at least once, whatever the switch says
const FOLDERS = new Set(['any', 'pc']); // a yes for a folder counts for what is in it
const under = (parent, child) => child === parent || child.startsWith(parent.endsWith('\\') ? parent : `${parent}\\`);
const OFFLINE = 'offline';

// run: { workspace, mode, jobFolder, practice, tools }. policy(): the live never-rules. offline(): did he choose Offline.
export function createGate({ run, policy, control, locks, registry, marks, offline = () => false, blockedDomains = [] }) {
  const yes = new Map(); // line -> [key]
  const no = new Map(); // line -> [key]
  // A big thing (and a tool nobody knows) is a yes for exactly this card: other words or numbers on it are another question.
  const keyOf = (a) => (isBig(a.line) || a.line === UNKNOWN || a.exact ? JSON.stringify([a.scope, a.question, a.details ?? '']) : a.scope);
  const has = (map, a) => (map.get(a.line) ?? []).some((k) => k === keyOf(a) || (FOLDERS.has(a.line) && under(k, keyOf(a))));
  const put = (map, a) => map.set(a.line, [...(map.get(a.line) ?? []), keyOf(a)]);
  const deny = (ruleId, reason, located = []) => ({ decision: 'deny', ruleId, reason, located, lines: [], asks: [] });

  function levelFor(line, call, located) {
    const named = [call.args?.path, call.args?.target].filter((p) => typeof p === 'string' && path.win32.isAbsolute(p) && /^[a-z]:/i.test(p));
    const folders = [run.workspace, ...located.map((l) => l.abs), ...named].filter(Boolean);
    const level = Math.min(control.level(line), ...folders.map((folder) => control.level(line, { folder })));
    return run.mode === 'act' && CAREFUL.has(line) ? Math.min(level, ASK) : level;
  }

  return {
    keyOf: (a) => `${a.line} ${keyOf(a)}`, // two questions with the same key are the same question
    // facts: what the tool itself found out about this call (registry.facts). -> { decision, ruleId, reason, located, lines, asks }
    decide(call, facts) {
      const never = neverRule(policy(), call, run, { pathArgsOf: registry.pathArgsOf, blockedDomains });
      const { located } = never;
      if (never.ruleId) return deny(never.ruleId, never.reason, located);
      const lock = locks.call(call, facts, located);
      if (lock) return deny(`lock-${lock.lock}`, lock.reason, located);
      if (run.practice && !run.tools.has(call.name)) return deny('practice', 'this is practice: only the work folder is open', located);

      // practice saves into its own folder, never to his Desktop
      const lines = linesOf(call, run, facts).filter((l) => !(run.practice && l === 'desk'));
      const marked = marks.before({ name: call.name, args: call.args, lines });
      if (marked?.decision === 'deny') return deny(marked.ruleId, marked.reason, located);

      const levels = lines.map((l) => [l, levelFor(l, call, located)]);
      const off = levels.find(([, level]) => level === OFF);
      if (off) return deny('switched-off', `“${LINES[off[0]].name}” is switched off in Control`, located);

      let asks;
      if (offline() && registry.online(call.name, call.args) && !yes.has(OFFLINE)) {
        asks = [{ line: OFFLINE, scope: 'job', question: offlineQuestion(call.name), covers: 'Counts for this job.' }];
      } else {
        asks = levels.filter(([, level]) => level === ASK).map(([l]) => askAbout(l, call, { run, facts }));
        if (marked?.decision === 'ask' && lines.length) {
          const a = askAbout(lines[0], call, { run, facts });
          asks = [...asks.filter((x) => x.line !== a.line), { ...a, exact: true, scope: `outside ${JSON.stringify([call.name, call.args])}`, details: a.details ?? JSON.stringify(call.args), covers: 'Counts for this one only.', open: true }];
        }
        asks = asks.filter((a) => !has(yes, a) && !(a.line === 'cfile' && control.shown(call.args?.project ?? run.project ?? run.workspace)));
      }
      const refused = asks.find((a) => (isBig(a.line) || a.line === OFFLINE ? no.has(a.line) : has(no, a)));
      if (refused) return { ...deny(refused.line === OFFLINE ? OFFLINE : 'said-no', 'he said no to this in this job', located), lines, no: refused };
      if (run.practice && asks.length) return deny('practice', 'this is practice: nobody is asked', located);
      const base = { reason: null, located, lines };
      if (!asks.length) return { ...base, decision: 'allow', ruleId: lines[0] ?? 'free', asks, byHim: lines.some((l) => yes.has(l)) };
      const after = marks.after();
      const sends = asks.some((a) => a.exact || ['form', 'msg', 'git'].includes(a.line));
      return { ...base, decision: 'ask', ruleId: marked?.ruleId ?? asks[0].line, asks: after && sends ? asks.map((a) => ({ ...a, after })) : asks };
    },

    // His answer to a card, for exactly the questions that stood on it.
    answered(asks, said) {
      for (const a of asks) {
        put(said ? yes : no, a);
        if (said && a.line === 'cfile') control.show(a.scope);
      }
    },
    // After a call really worked, the yes for a big thing is used up. A technical failure leaves it: trying again does not ask again.
    used(asks) {
      for (const a of asks) if (isBig(a.line) || a.exact) yes.set(a.line, (yes.get(a.line) ?? []).filter((k) => k !== keyOf(a)));
    },
    // Every yes this call stands on, to be used up by it.
    standsOn: (call, facts) => linesOf(call, run, facts).filter(isBig).map((l) => askAbout(l, call, { run, facts })),
  };
}

// What the card shows for one or several questions.
export function cardOf(asks) {
  const one = asks.length === 1 ? asks[0] : askForAll(asks);
  const after = asks.find((a) => a.after)?.after;
  return { question: one.question, details: one.details, open: one.open === true, covers: one.covers, ...(after ? { after } : {}) };
}
