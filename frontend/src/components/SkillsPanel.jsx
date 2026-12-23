// MASTER I 3.7: Skills. What he does especially well, each with a switch, how often it was used, and its text to read and change. I4 gives the page its final look.
import { useCallback, useEffect, useState } from 'react';

const BTN = 'rounded-lg border border-[#374151] px-3 py-1.5 text-xs hover:bg-[#1f2937] disabled:opacity-50';
const times = (n) => (n === 0 ? 'not used yet' : n === 1 ? 'used once' : `used ${n} times`);

function Skill({ skill, onSave }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(skill.text);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState(false);
  const save = async (body) => {
    const out = await onSave(skill.name, body);
    setProblem(out.error ?? ''); setSaved(!out.error && 'text' in body);
    if (out.skill && 'text' in body) setText(out.skill.text);
  };
  const id = `skill-${skill.name}`;
  return (
    <li className="border-b border-[#1f2933] py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div id={id} className="font-medium">{skill.title}</div>
          <div className="text-xs text-[#9ca3af]">{skill.about}</div>
          <div className="mt-0.5 text-xs text-[#6b7280]">{times(skill.used)}{skill.edited ? ', with your changes' : ''}</div>
        </div>
        <button type="button" className={BTN} aria-expanded={open} aria-controls={`${id}-text`} onClick={() => { setOpen(!open); setSaved(false); }}>{open ? 'Close' : 'View and edit'}</button>
        <button type="button" role="switch" aria-checked={skill.on} aria-labelledby={id} onClick={() => save({ on: !skill.on })}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${skill.on ? 'bg-[#0891b2]' : 'bg-[#374151]'}`}>
          <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${skill.on ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      {open && (
        <div id={`${id}-text`} className="mt-3">
          <p className="mb-2 text-xs text-[#9ca3af]">This is what Jarvis reads before such a job. A big brain that helps him reads it too, so write nothing private here.</p>
          <textarea aria-label={`Text of ${skill.title}`} value={text} onChange={(e) => { setText(e.target.value); setSaved(false); }} spellCheck={false} rows={14}
            className="w-full rounded-lg border border-[#374151] bg-[#0b1120] p-3 font-mono text-xs leading-relaxed text-[#e5e7eb]" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className={BTN} disabled={text === skill.text} onClick={() => save({ text })}>Save</button>
            {skill.edited && <button type="button" className={BTN} onClick={() => save({ text: null })}>Back to the original</button>}
            {saved && <span role="status" className="text-xs text-[#86efac]">Saved</span>}
          </div>
        </div>
      )}
      {problem && <p role="alert" className="mt-2 text-xs text-[#fca5a5]">{problem}</p>}
    </li>
  );
}

export default function SkillsPanel({ visible }) {
  const [skills, setSkills] = useState(null);
  const [problem, setProblem] = useState('');
  const load = useCallback(async () => {
    try { const res = await fetch('/api/skills'); if (!res.ok) throw new Error(); setSkills((await res.json()).skills); setProblem(''); } catch { setProblem('The skills cannot be read: the backend did not answer.'); }
  }, []);
  useEffect(() => { if (visible) load(); }, [visible, load]);
  const save = async (name, body) => {
    try {
      const res = await fetch(`/api/skills/${name}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const out = await res.json();
      if (!res.ok) return { error: out.error?.message ?? 'That did not work.' };
      setSkills((list) => list.map((s) => (s.name === name ? out.skill : s)));
      return out;
    } catch { return { error: 'The backend did not answer.' }; }
  };
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 text-sm text-[#e5e7eb]">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-semibold">Skills</h1>
        <p className="mt-1 text-[#9ca3af]">What Jarvis does especially well. He takes a skill by himself when a job fits. Switch off what you do not want.</p>
        {problem && <p role="alert" className="mt-2 text-xs text-[#fca5a5]">{problem}</p>}
        {!skills && !problem && <p className="mt-4 text-[#9ca3af]">One moment…</p>}
        {skills && <ul className="mt-4">{skills.map((s) => <Skill key={s.name} skill={s} onSave={save} />)}</ul>}
      </div>
    </div>
  );
}
