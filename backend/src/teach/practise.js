// TEACH 3.4: he practises before he says that he can do it. Three different wishes of that kind, done by the laptop brain alone in the box; code judges what comes out.
import fs from 'node:fs';
import path from 'node:path';
import { proofsOfRun } from '../honesty/proofs.js';
import { jobGoal } from '../chat/do-job.js';
import { fitsWish, meansOf, sumsIn } from './skill.js';

export const WISHES_FORMAT = { type: 'object', properties: { wishes: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 4 } }, required: ['wishes'] }; // when the brain gives too few: a meeting, money that was paid, anything else
const PLAIN = { met: ['The school library, 12 March: Asha and Mr Rao were there, we buy 40 new books, Asha makes the list by 20 March', 'The bakery, 5 April: Imran and Tara, we open one hour earlier, Tara tells the customers, again on 12 April', 'The cricket club, 20 June: 9 people came, we repair the nets first, Kiran asks for prices, again on 4 July'],
  paid: ['Asha paid Mr Rao 6500 rupees in cash on 3 March, for the shop in Mysuru', 'Imran gave Tara 12000 rupees by bank transfer on 5 April, for two months', 'Kiran paid Meena 900 rupees on 20 June, for the hall of the cricket club'],
  other: ['Asha, on 12 March, for the school library', 'Imran and Tara, on 5 April, for the bakery', 'Kiran, on 20 June, for the cricket club'] };
const plainFor = (skill) => PLAIN[/\b(?:meeting|minutes)\b/i.test(skill.title) ? 'met' : /\b(?:receipt|paid|payment|rent|voucher)\b/i.test([skill.title, ...skill.parts].join(' ')) ? 'paid' : 'other'];
const told = (skill) => ` It is a record of what happened, so each request tells in the person's own plain words everything that belongs in it${skill.parts.length ? `: ${skill.parts.filter((p) => !/^sign/i.test(p)).map((p) => meansOf(p) ?? p.toLowerCase()).join('; ')}` : ''}. Each one names a day${/\b(?:receipt|paid|payment|rent|voucher|bill)\b/i.test(skill.title) ? ', both persons and the sum in rupees' : ''}.`;
export const wishesPrompt = (skill, n = 3) => `An assistant can make this for people: ${skill.title}${skill.parts.length ? `, with ${skill.parts.join(', ')}` : ''}. Write ${n} requests that ${n} different people would type to get one. They are students, teachers, shop owners and families in India. Each request is one or two plain sentences, uses the words "${skill.when[0]}", is about another everyday subject, and tells what the person knows of it: who (Asha, Mr Rao), when (12 March), what happened or what it is about.${skill.record ? told(skill) : ''} Do not name the parts of the paper, no file names, no places to save it, nothing about how it looks. Say it as done, not as a question what could be done. English.`;
const good = (w, skill) => w.length >= 15 && w.length <= 420 && !/[[\]<>{}`]|https?:|\.\.\./.test(w) && w.split(/\s+/).length >= skill.when[0].split(' ').length + (skill.record ? 9 : 3); // "minutes of a meeting" alone tells nothing, and a paper made from it proves nothing
// A bill: everyday goods, and code knows what has to come out. -> [{ wish, figures }]
const GOODS = [['school bags', 650, 18], ['water filters', 1200, 18], ['cotton shirts', 480, 5], ['wall clocks', 350, 18], ['boxes of pencils', 90, 12], ['ceiling fans', 1850, 18], ['packets of tea', 220, 5], ['study lamps', 540, 12]]; const BUYERS = ['Meena Stores', 'the city library', 'Mr Rao', 'Sunrise School', 'Imran', 'the cricket club'];
export function goodsWishes(skill, n = 3, random = Math.random) {
  const sums = sumsIn(skill.text); const heads = Object.keys(sums?.columns ?? {}); if (!heads.length || !heads.some((h) => /Quantity\]\*\[Unit price/.test(sums.columns[h]))) return null; const taxed = heads.includes('Taxable value'); const half = heads.includes('CGST');
  const from = Math.floor(random() * GOODS.length); const what = skill.when[0]; const an = /^[aeiou]/i.test(what) ? 'an' : 'a';
  return Array.from({ length: n }, (_, i) => { const [goods, price, rate] = GOODS[(from + i * 3) % GOODS.length]; const many = 2 + Math.floor(random() * 11); const to = BUYERS[(from + i) % BUYERS.length]; const value = many * price; const tax = taxed ? value * rate / 100 : 0; const at = taxed ? `, ${rate} percent tax` : '';
    return { wish: [`Make ${an} ${what} for ${many} ${goods} at ${price} rupees each${at}, for ${to}.`, `I need ${an} ${what}: ${many} ${goods}, ${price} rupees a piece${at}, the buyer is ${to}.`, `${what[0].toUpperCase()}${what.slice(1)} for ${to} please, ${many} ${goods} at ${price} rupees${at}.`][i % 3], figures: [...new Set([value, ...(half ? [tax / 2] : []), value + tax])] }; });
}
const plainNumbers = (t) => String(t).replace(/(?<=\d),(?=\d)/g, ''); const stands = (t, n) => new RegExp(`(?<![\\d.])${String(Math.round(n * 100) / 100).replace('.', '\\.')}(?:0|\\.00)?(?![\\d])`).test(plainNumbers(t));

// three wishes that this skill is really for. Too few came: the plain wish with another subject
export function readWishes(raw, skill, n = 3) {
  let j; try { j = JSON.parse(raw); } catch { j = {}; } const seen = new Set(); const all = (Array.isArray(j.wishes) ? j.wishes : []).map((w) => String(w).replace(/\s+/g, ' ').replace(/^["'\d.)\s]+|["'\s]+$/g, '').trim()).filter((w) => { const k = w.toLowerCase(); if (!good(w, skill) || seen.has(k) || !fitsWish(skill, w)) return false; seen.add(k); return true; });
  const what = skill.when[0]; const an = /s$|^(?:minutes|notes|questions) /i.test(what) ? '' : /^[aeiou]/i.test(what) ? 'an ' : 'a '; for (const about of plainFor(skill)) if (all.length < n) all.push(skill.record ? `Make ${an}${what}. ${about}.` : `Make ${an}${what} about ${about.split(/[,:]/)[0].toLowerCase()}.`); return all.slice(0, n);
}

// runs, foreground: app.js. trial(skill) -> { forJob, checker }: the teacher with this skill, kept or not. write(prompt, { format, ... }) asks the laptop brain.
export function createPractice({ runs, foreground, boxFor, trial, write, log = () => {}, now = () => Date.now() }) {
  async function one(skill, { wish, figures = [] }, { signal }) { // -> { ok, wish, wrong: [sentence], seconds, folder, file }
    const since = now(); const by = trial(skill);
    if (skill.makes === 'text' || !skill.makes) { // a text is an answer and no job
      const text = await write(`${by.text}\n\nHis request: ${wish}`, { signal, temperature: 0.3, most: 700 }); const wrong = by.lacks(text); return { ok: !wrong.length, wish, wrong, seconds: Math.round((now() - since) / 1000), folder: null, file: null, text };
    }
    const { runId } = runs.start({ goal: jobGoal(wish, 'desktop'), workspace: null, mode: 'auto', planFirst: false, kind: 'make', marks: { localOnly: true }, practice: true, wish, place: 'desktop', trial: by });
    const stop = () => runs.cancel(runId); if (signal?.aborted) stop(); signal?.addEventListener('abort', stop, { once: true });
    try { await new Promise((resolve) => { runs.subscribe(runId, () => {}, resolve); }); } finally { signal?.removeEventListener('abort', stop); }
    signal?.throwIfAborted(); const run = runs.get(runId); const { saved, final } = proofsOfRun(run); const folder = final.workspace; const seconds = Math.round((now() - since) / 1000);
    const files = saved.map((s) => s.path).filter((p) => fs.existsSync(p)).map((p) => ({ path: p })); const out = (wrong, file = null, text = '') => ({ ok: !wrong.length, wish, wrong, seconds, folder, file, text });
    if (!folder || run.status !== 'finished' || final.finishStatus === 'partial' || !files.length) return out([files.length ? 'he gave up before it was finished' : 'no file came out'], files[0]?.path);
    const got = await by.checker({ folder, wish, skill, rules: by.rules(wish), signal })(files, boxFor(folder, { alone: true })); const text = got.files.map((f) => f.text ?? '').join('\n'); return out([...got.wrong, ...figures.filter((n) => !stands(text, n)).map((n) => `the sum ${n} is not in it`)], files[0].path, text);
  }
  // -> { right, tried, results }
  async function round(skill, wishes, { signal, phase = () => {}, label = '' } = {}) {
    const results = [];
    for (const [i, wish] of wishes.entries()) {
      phase(`Practising ${skill.title}${label}: ${i + 1} of ${wishes.length}`);
      const r = await foreground.background('practice', (s) => one(skill, wish, { signal: s }), { stop: signal, maxYields: 6 }); // steps aside for whatever he wants in the meantime
      results.push(r); log(`[practice] ${skill.name}: ${r.ok ? 'good' : `not yet (${r.wrong.slice(0, 3).join('; ')})`} ${r.seconds} s: ${wish.wish.slice(0, 90)}`);
    }
    return { right: results.filter((r) => r.ok).length, tried: results.length, results };
  }
  async function wishesFor(skill, { signal, n = 3 } = {}) { // -> [{ wish, figures }]
    const goods = goodsWishes(skill, n); if (goods) return goods;
    const raw = await foreground.background('practice', (s) => write(wishesPrompt(skill, n), { signal: s, format: WISHES_FORMAT, temperature: 0.8, most: 700 }), { stop: signal, maxYields: 20 }).catch((err) => { if (signal?.aborted) throw err; return ''; }); return readWishes(raw, skill, n).map((wish) => ({ wish }));
  }
  // page 1 of the best one as a small picture, for the card and the Skills page
  async function picture(result, { signal } = {}) {
    if (!result?.file || !result.folder) return null; const name = path.basename(result.file); const pdf = name.toLowerCase().endsWith('.pdf') ? path.relative(result.folder, result.file).split(path.sep).join('/') : `.skills/${name}.pdf`; if (!fs.existsSync(path.join(result.folder, pdf))) return null;
    const r = await boxFor(result.folder, { alone: true }).exec(`python .skills/look.py picture '${pdf.replace(/'/g, "'\\''")}' .skills/example.png 560`, { timeoutSec: 30, signal }).catch(() => null); const at = path.join(result.folder, '.skills', 'example.png'); return r?.exitCode === 0 && fs.existsSync(at) ? fs.readFileSync(at) : null;
  }
  return { round, wishesFor, picture };
}
