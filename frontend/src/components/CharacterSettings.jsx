// MASTER I 1B.12: Settings, Character.
import { useEffect } from 'react';
import { loadCharacter, saveCharacter, useCharacter } from '../lib/character.js';

const PLAIN = ['you are sad, stressed or unwell', 'something is lost, broken or costs money', 'he writes a letter, a mail or a file for somebody else', 'he asks you Yes or No'];

export default function CharacterSettings({ visible }) {
  const { data, problem } = useCharacter();
  useEffect(() => { if (visible) loadCharacter(); }, [visible]);
  if (!data) return problem ? <p role="alert" className="max-w-xl text-xs text-[#fca5a5]">{problem}</p> : null;
  return (
    <section className="mb-8 max-w-xl">
      <h2 className="mb-1 text-base font-semibold text-[#22d3ee]">Character</h2>
      <p className="mb-3 text-xs text-[#9ca3af]">Useful first, funny second. The facts never change, only the tone. Or just say “be serious” or “roast me”.</p>
      <div role="radiogroup" aria-label="Spice" className="inline-flex overflow-hidden rounded-lg border border-[#374151] text-sm">
        {data.levels.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={data.level === l.id} onClick={() => saveCharacter({ level: l.id })} className={`px-3 py-1.5 ${data.level === l.id ? 'bg-[#0891b2] text-white' : 'hover:bg-[#1a1f27]'}`}>{l.name}</button>
        ))}
      </div>
      <p className="mt-3 rounded-lg border-l-2 border-[#22d3ee] bg-[#0b1120] px-3 py-2 text-sm">{data.levels.find((l) => l.id === data.level).sample}</p>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={data.aboutMe} onChange={(e) => saveCharacter({ aboutMe: e.target.checked })} /> Jokes about me too: my open tabs, my sleep, my file names</label>
      <label className="mt-1 flex items-center gap-2 text-sm"><input type="checkbox" checked={data.local} onChange={(e) => saveCharacter({ local: e.target.checked })} /> A little Kannada or Hindi, in writing, now and then</label>
      <h3 className="mt-4 text-sm font-semibold">He stops joking by himself when</h3>
      <ul className="mt-1 list-disc pl-5 text-xs text-[#9ca3af]">{PLAIN.map((t) => <li key={t}>{t}</li>)}</ul>
      {problem && <p role="alert" className="mt-2 text-xs text-[#fca5a5]">{problem}</p>}
    </section>
  );
}
