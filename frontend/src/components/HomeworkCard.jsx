// MASTER I 1B.8: what the laptop brain practises. A job a bigger brain had to do is kept as a recipe, repeated at night, and stays at home once it works.
import { forgetRecipe, practiseNow, saveBrain, writeExamples } from '../lib/brain.js';

const TRIES = 3;
const STATE = {
  new: () => 'waits for its first night',
  broken: () => 'does not work a second time, so it is not used',
  ready: (r) => (r.tries ? `practised ${r.tries} of ${TRIES} times, not there yet` : 'practises tonight'),
  learned: (r) => `learned${r.used ? `, used ${r.used === 1 ? 'once' : `${r.used} times`}` : ''}`,
  not_yet: () => 'too hard at home, a bigger brain keeps doing it',
};
const BTN = 'rounded-lg border border-[#1f2933] px-2 py-0.5 text-xs text-[#e5e7eb] hover:border-[#22d3ee] disabled:opacity-40';

export default function HomeworkCard({ homework }) {
  const { on, atWork, recipes, examples } = homework;
  const waiting = recipes.some((r) => r.status === 'new' || r.status === 'ready');
  return (
    <div className="mt-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={on} onChange={(e) => saveBrain({ homework: e.target.checked })} /> Practise at night
      </label>
      <p className="mt-1 text-xs text-[#9ca3af]">
        When a bigger brain had to do a job, this laptop keeps how it was done and practises it while you are away. That makes it better at your jobs, not as clever as a brain a hundred times its size. A job it did well by itself is kept as an example too.
      </p>
      {atWork && <p role="status" className="mt-2 text-xs text-[#22d3ee]">Practising now: {atWork.wish}</p>}
      {recipes.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label="Jobs it practises">
          {recipes.map((r) => (
            <li key={r.id} className="flex items-baseline gap-3 text-xs">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[#e5e7eb]" title={r.wish}>{r.wish}</span>
                <span className="text-[#9ca3af]">{STATE[r.status]?.(r) ?? r.status}. {r.madeBy === 'the laptop brain' ? 'It did this one by itself.' : `Shown by ${r.madeBy}.`}{r.note && r.status !== 'learned' ? ` ${r.note}` : ''}</span>
              </span>
              <button type="button" className={BTN} onClick={() => forgetRecipe(r.id)} aria-label={`Forget how to do: ${r.wish}`}>Forget</button>
            </li>
          ))}
        </ul>
      )}
      {waiting && !atWork && <button type="button" className={`mt-2 ${BTN}`} onClick={practiseNow}>Practise now</button>}
      {examples?.good > 0 && (
        <p className="mt-2 text-xs text-[#9ca3af]">
          Good examples for a real training: {examples.good} of {examples.enough}.{' '}
          {examples.folder ? <>They are in {examples.folder}. Read README.md there first.</> : examples.good >= examples.enough && <button type="button" className={BTN} onClick={writeExamples}>Write the examples into a folder</button>}
        </p>
      )}
    </div>
  );
}
