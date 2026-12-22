// MASTER I 1B.7: Settings, Brain. Big brains or this laptop only, and a switch for each of them.
import { useEffect, useState } from 'react';
import { readApiError } from '../lib/apiError.js';

export default function BrainSettings({ visible }) {
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!visible) return undefined;
    let alive = true;
    fetch('/api/settings/brain')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => { if (alive) { setData(d); setProblem(''); } })
      .catch((err) => { if (alive) setProblem(`The brain settings could not be read: ${err.message}`); });
    return () => { alive = false; };
  }, [visible]);
  const put = async (body) => {
    setProblem('');
    try {
      const res = await fetch('/api/settings/brain', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error((await readApiError(res)).message);
      setData(await res.json());
    } catch (err) { setProblem(`Not saved: ${err.message}`); }
  };
  if (!data) return problem ? <p role="alert" className="max-w-xl text-xs text-[#fca5a5]">{problem}</p> : null;
  const toggle = (b) => put({ off: data.brains.filter((x) => (x.id === b.id ? b.on : !x.on)).map((x) => x.id) });
  return (
    <section className="mb-8 max-w-xl">
      <h2 className="mb-1 text-base font-semibold text-[#22d3ee]">Brain</h2>
      <p className="mb-3 text-xs text-[#9ca3af]">
        Big brains on the internet think better and faster. They see what you ask. Passwords and keys are hidden, your name is replaced, and chats with your files, your screen or your memory stay on this laptop.
      </p>
      {[[true, 'Big brains'], [false, 'This laptop only']].map(([value, label]) => (
        <label key={label} className="mr-6 inline-flex items-center gap-2 text-sm">
          <input type="radio" name="brain" checked={(data.cloud === true) === value} onChange={() => put({ cloud: value })} /> {label}
        </label>
      ))}
      {data.cloud === true && !data.ready && <p className="mt-2 text-xs text-[#fbbf24]">The OmniRoute key is missing, so only this laptop answers.</p>}
      {data.cloud === true && (
        <ul className="mt-3 space-y-1 text-sm">
          {data.brains.map((b) => (
            <li key={b.id}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={b.on} onChange={() => toggle(b)} /> {b.name}
                <span className="text-xs text-[#9ca3af]">{b.provider}{b.sees ? ', sees pictures' : ''}{b.trial ? ', on trial' : ''}{b.health && !b.health.alive ? ', did not answer last night' : ''}{b.restingMs > 0 ? `, resting for ${Math.ceil(b.restingMs / 60000)} min` : ''}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {data.cloud === true && (
        <div className="mt-4">
          <h3 className="mb-1 text-xs font-semibold text-[#e5e7eb]">Free thinking left today</h3>
          {data.today.map((t) => (
            <div key={t.provider} className="mb-1 flex items-center gap-3 text-xs text-[#9ca3af]">
              <span className="w-24">{t.provider}</span>
              {t.left === null
                ? <span>{t.requests} questions today, limit not known</span>
                : (<><progress value={t.left} max={1} aria-label={`${t.provider}: ${Math.round(t.left * 100)} percent left`} className="h-1.5 w-40" /><span>about {Math.round(t.left * 100)}%</span></>)}
            </div>
          ))}
        </div>
      )}
      {problem && <p role="alert" className="mt-2 text-xs text-[#fca5a5]">{problem}</p>}
    </section>
  );
}
