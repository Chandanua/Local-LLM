// MASTER I, I2: the one place that decides about a tool call. Always in this order, in plain code, for every brain: never (mode, folder, never-rules, the five
// locks), then the two marks, then the folder's own setting and the switch (the strictest counts). One gate per job: it remembers what he said yes or no to.
import { neverRule } from './policy.js';
import { ASK, LINES, FREE, OFF, UNKNOWN, isBig, linesOf } from './switches.js';
import { askAbout, askForAll, folderKey, offlineQuestion } from './question.js';

const CAREFUL = new Set(['edit', 'cmd', 'desk']); // in "act" these are asked at least once, whatever the switch says
const FOLDERS = new Set(['any', 'pc']); // a yes for a folder counts for what is in it
// a yes for a whole drive ("E:\\") is a yes for what lies directly in it, not for every folder there
const under = (parent, child) => child === parent || (!parent.endsWith('\\') && child.startsWith(`${parent}\\`));
const PLACES = /^(?:path|paths|file|files|folder|cwd|source|destination|target|project|from|to)$/;
// every folder and file of his PC that a call names, and those the tool says it will touch (facts.folders)
const placesOf = (args, facts) => [...Object.entries(args ?? {}).filter(([k]) => PLACES.test(k)).flatMap(([, v]) => v), ...(Array.isArray(facts?.folders) ? facts.folders : [])]
  .filter((p) => typeof p === 'string' && /^[a-z]:[\\/]/i.test(p));
const OFFLINE = 'offline';

// run: { workspace, mode, jobFolder, practice, tools }. policy(): the live never-rules. offline(): did he choose Offline.
export function createGate({ run, policy, control, locks, registry, marks, offline = () => false, blockedDomains = [] }) {
  const yes = new Map(); // line -> [key]
  const no = new Map(); // line -> [key]
  const noTools = new Map(); // a tool nobody knows -> how often he said no to it; after three he is not asked about it again
  // A big thing (and a tool nobody knows) is a yes for exactly this card: other words or numbers on it are another question.
  const keyOf = (a) => (a.exact ? a.scope : isBig(a.line) || a.line === UNKNOWN ? JSON.stringify([a.scope, a.question, a.details ?? '']) : a.scope);
  const has = (map, a) => (map.get(a.line) ?? []).some((k) => k === keyOf(a) || (FOLDERS.has(a.line) && under(k, keyOf(a))));
  const put = (map, a) => map.set(a.line, [...(map.get(a.line) ?? []), keyOf(a)]);
  const deny = (ruleId, reason, located = []) => ({ decision: 'deny', ruleId, reason, located, lines: [], asks: [] });

  // A yes for this one address or text only, whatever the switch says (marks.js). Said before anybody could know how big it is, it does not count for a very big one.
  const thisOne = (line, call, facts, marked) => {
    const a = askAbout(line, call, { run, facts, letters: marked?.letters });
    return { ...a, exact: true, scope: `outside ${JSON.stringify([call.name, call.args, facts?.mustAsk === true])}`, details: a.details ?? JSON.stringify(call.args), covers: 'Counts for this one only.', open: true };
  };
  function levelFor(line, call, located, facts) {
    const folders = new Set([run.workspace, ...located.map((l) => l.abs), ...placesOf(call.args, facts).map(folderKey)].filter(Boolean));
    const level = Math.min(control.level(line), ...[...folders].map((folder) => control.level(line, { folder })));
    return run.mode === 'act' && CAREFUL.has(line) ? Math.min(level, ASK) : level;
  }

  return {
    // What no yes can open (never-rules, locks), told before a tool has looked at anything for its facts. -> null or a deny
    closed(call) {
      const never = neverRule(policy(), call, run, { pathArgsOf: registry.pathArgsOf, blockedDomains });
      if (never.ruleId) return deny(never.ruleId, never.reason, never.located);
      const lock = locks.call(call, undefined, never.located);
      return lock ? deny(`lock-${lock.lock}`, lock.reason, never.located) : null;
    },
    // Finding out the facts already uses something of his, the line `needs` (tools/registry.js factsNeed). -> null: go on, or what he has to hear first
    first(call, needs) { const d = this.decide(call); return d.decision === 'deny' || (d.decision === 'ask' && levelFor(needs, call, d.located) === ASK) ? d : null; },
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

      // the tool itself found something he should look at (a package nobody uses, a very big file): even on Free he is asked
      const levels = lines.map((l) => [l, levelFor(l, call, located, facts)]).map(([l, level]) => [l, level === FREE && facts?.mustAsk === true && ['pkg', 'dl', 'cmd'].includes(l) ? ASK : level]);
      const off = levels.find(([, level]) => level === OFF);
      if (off) return deny('switched-off', `“${LINES[off[0]].name}” is switched off in Control`, located);

      let asks;
      // (a push says on its own card that it goes out although he is offline; one into a folder on this PC does not go out at all)
      if (offline() && registry.online(call.name, call.args) && !yes.has(OFFLINE) && !facts?.offline && !facts?.local) {
        asks = [{ line: OFFLINE, scope: 'job', question: offlineQuestion(call.name), covers: call.name === 'plan_lookup' ? 'Counts for this plan.' : 'Counts for this job.' }];
      } else {
        asks = levels.filter(([, level]) => level === ASK).map(([l]) => askAbout(l, call, { run, facts }));
        if (call.name === 'send_message' && asks.some((a) => a.line === 'msg')) asks = asks.filter((a) => a.line !== 'hand'); // (typing it into his chat app belongs to sending it: one question)
        if (marked?.decision === 'ask' && lines.length) {
          asks = [...asks.filter((x) => x.line !== lines[0]), thisOne(lines[0], call, facts, marked)];
        }
        // (facts.asSaid: the tool found just what the card said before it could look)
        asks = asks.filter((a) => (FOLDERS.has(a.line) && has(no, a)) || !(has(yes, a) || (facts?.asSaid === true && has(yes, askAbout(a.line, call, { run }))))).filter((a) => !(a.line === 'cfile' && control.shown(call.args?.project ?? run.project ?? run.workspace)));
      }
      const refused = asks.find((a) => (isBig(a.line) || a.line === OFFLINE ? no.has(a.line) : has(no, a) || (a.line === UNKNOWN && (noTools.get(call.name) ?? 0) >= 3)));
      if (refused) return { ...deny(refused.line === OFFLINE ? OFFLINE : 'said-no', 'he said no to this in this job', located), lines, no: refused };
      if (run.practice && asks.length) return deny('practice', 'this is practice: nobody is asked', located);
      const base = { reason: null, located, lines };
      if (!asks.length) return { ...base, decision: 'allow', ruleId: lines[0] ?? 'free', asks, byHim: lines.some((l) => yes.get(l)?.length) };
      const after = marks.after();
      const sends = asks.some((a) => a.exact || ['form', 'msg', 'git'].includes(a.line));
      return { ...base, decision: 'ask', ruleId: marked?.ruleId ?? asks[0].line, asks: after && sends ? asks.map((a) => ({ ...a, after })) : asks };
    },

    // His answer to a card, for exactly the questions that stood on it.
    answered(asks, said) {
      for (const a of asks) {
        put(said ? yes : no, a);
        if (!said && a.line === UNKNOWN) noTools.set(a.tool, (noTools.get(a.tool) ?? 0) + 1);
        // he may have set it to Never while the card was open
        if (said && a.line === 'cfile' && control.level('cfile', { folder: a.scope }) > OFF) control.show(a.scope);
      }
    },
    // After a call really worked, the yes for a big thing is used up. A technical failure leaves it: trying again does not ask again.
    used(asks) {
      for (const a of asks) if (isBig(a.line) || a.exact || a.line === UNKNOWN) yes.set(a.line, (yes.get(a.line) ?? []).filter((k) => k !== keyOf(a)));
    },
    // Every yes this call stands on, to be used up by it.
    standsOn: (call, facts) => {
      const lines = linesOf(call, run, facts);
      return [...lines.filter((l) => isBig(l) || l === UNKNOWN).flatMap((l) => [askAbout(l, call, { run, facts }), ...(facts?.asSaid ? [askAbout(l, call, { run })] : [])]), ...lines.slice(0, 1).flatMap((l) => [thisOne(l, call), thisOne(l, call, facts)])];
    },
  };
}

// What the card shows for one or several questions.
export function cardOf(asks) {
  const one = asks.length === 1 ? asks[0] : askForAll(asks);
  const after = asks.find((a) => a.after)?.after;
  return { question: one.question, details: one.details, open: one.open === true, covers: one.covers, ...(after ? { after } : {}) };
}
