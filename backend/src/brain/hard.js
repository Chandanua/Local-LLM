// I7, think hard: two different big brains answer alone, a third compares them. Shown as one answer.
// It is off (THINK_HARD=1 turns it on) until eval/brain/hard.mjs has shown that it beats one brain on 20 hard questions. Without that number it stays out.
export const wantsHard = (text) => /\bthink (?:really |very )?(?:hard(?:er)?|deep(?:ly|er)?|twice|carefully)\b/i.test(String(text ?? ''));

// What an answer comes down to: the number or words behind its last "Answer:", without signs around them. null: it does not say.
export function endOf(text) {
  const all = [...String(text ?? '').matchAll(/(?:^|\n)[\s>*_#]*(?:final )?answer[\s*_]*[:：][\s*_]*([^\n]+)/gi)]; if (!all.length) return null;
  const t = all.at(-1)[1].replace(/[*_`$\\]/g, '').replace(/(?<=\d),(?=\d)/g, '').trim().toLowerCase().replace(/[.\s]+$/, ''); const n = /^(?:₹|rs\.?|about|≈|=)?\s*(-?\d+(?:\.\d+)?)(?:\s*(?:%|[a-z]+))?$/.exec(t); return n ? String(Number(n[1])) : t || null;
}
export const sameEnd = (a, b) => { const x = endOf(a); return x !== null && x === endOf(b); };

const LAST = 'If it has one result (a number, a name, a yes or no), write it alone on the last line as "Answer: ...".';
const compare = (question, a, b) => `Question:\n${question}\n\nTwo people answered it alone.\n\n<first>\n${a}\n</first>\n\n<second>\n${b}\n</second>\n\nOne of them may be wrong, or both. Solve it yourself step by step, find where they differ and who is right, and then write one complete answer for the person who asked. Do not mention the two answers. ${LAST}`;

// think: brain.think of socket.js; base: what every call gets ({ messages, typed, signal, job, ... }). phase(text): the line he sees.
// -> { handOver: true } when no big brain is free, else the reply of the last brain, with text, parts (1, 2 or 3 answers used), first (what one brain alone said) and cost
export async function thinkHard({ think, phase = () => {} }, { question, messages, job, ...base }) {
  const up = { ...job, up: 1 }; let cost = 0; const go = async (more) => { const r = await think({ ...base, messages, job: up, handOver: true, ...more }); cost += r.cost ?? 0; return { ...r, text: String(r.message?.content ?? '').trim() }; };
  const asked = [...messages.slice(0, -1), { ...messages.at(-1), content: `${messages.at(-1).content}\n\nThink step by step. ${LAST}` }]; const all = (r, parts, first) => ({ ...r, parts, first, ...(cost ? { cost } : {}) });
  phase('The first brain thinks'); const a = await go({ messages: asked }); if (a.handOver || !a.text) return { ...a, handOver: true };
  phase('A second one thinks, alone'); let b = null; try { b = await go({ messages: asked, avoid: [a.brain] }); } catch (err) { if (base.signal?.aborted) throw err; } if (!b || b.handOver || !b.text) return all(a, 1, a.text);
  if (sameEnd(a.text, b.text)) return all(a, 2, a.text); // both say the same: there is nothing to compare
  phase('A third one compares them'); const last = [...messages.slice(0, -1), { role: 'user', content: compare(question, a.text, b.text) }]; let c = null;
  for (const avoid of [[a.brain, b.brain], [a.brain]]) { try { c = await go({ messages: last, avoid }); } catch (err) { if (base.signal?.aborted) throw err; c = null; } if (c?.text && !c.handOver) break; }
  return c?.text && !c.handOver ? all(c, 3, a.text) : all(a, 2, a.text);
}
