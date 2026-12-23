// MASTER I 1B.7: Settings, Brain. Who thinks (four modes), then the three layers: Ollama on this laptop, the free online brains, connected services.
import { useEffect } from 'react';
import { loadBrain, saveBrain, useBrain } from '../lib/brain.js';
import ConnectedBrains from './ConnectedBrains.jsx';
import HomeworkCard from './HomeworkCard.jsx';

const minutes = (ms) => `${Math.ceil(ms / 60000)} min`;
const Layer = ({ n, name, note, children }) => (
  <div className="mt-5">
    <h3 className="text-sm font-semibold text-[#e5e7eb]">Layer {n}: {name}</h3>
    <p className="mb-2 text-xs text-[#9ca3af]">{note}</p>
    {children}
  </div>
);

export default function BrainSettings({ visible }) {
  const { data, problem } = useBrain();
  useEffect(() => { if (visible) loadBrain(); }, [visible]);
  if (!data) return problem ? <p role="alert" className="max-w-xl text-xs text-[#fca5a5]">{problem}</p> : null;
  const allowed = data.cloud !== false;
  const toggle = (b) => saveBrain({ off: data.brains.filter((x) => (x.id === b.id ? b.on : !x.on)).map((x) => x.id) });
  return (
    <section className="mb-8 max-w-xl">
      <h2 className="mb-1 text-base font-semibold text-[#22d3ee]">Brain</h2>
      <fieldset>
        <legend className="mb-2 text-sm text-[#e5e7eb]">Who thinks?</legend>
        <div className="space-y-1">
          {data.modes.map((m) => (
            <label key={m.id} className={`flex items-baseline gap-2 text-sm ${!allowed && m.id !== 'offline' ? 'opacity-50' : ''}`}>
              <input type="radio" name="brain-mode" checked={data.mode === m.id} disabled={!allowed && m.id !== 'offline'} onChange={() => saveBrain({ mode: m.id })} />
              <span className="w-16">{m.name}</span><span className="text-xs text-[#9ca3af]">{m.does}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-sm">
        {data.cloud === false ? 'Big brains on the internet are switched off.' : data.perJob ? 'He asks you for every job that needs a big brain on the internet.' : data.cloud === true ? 'Big brains on the internet may help.' : 'He asks you once, when a job first needs a big brain on the internet.'} You change this in Control.
      </p>
      <p className="mt-1 text-xs text-[#9ca3af]">
        They see what you ask. Passwords and keys are hidden, your name is replaced, and everything with your files, your screen or your memory stays on this laptop.
      </p>

      <Layer n={1} name="Ollama on this laptop" note="Private, free, works without internet. It gets better at your jobs, it will not know more about the world.">
        <p className="text-sm">{data.laptop}</p>
        <p className="text-xs text-[#9ca3af]">
          {data.home.n > 0 ? `Done at home in the last 7 days: ${Math.round(data.home.share * 100)}% of ${data.home.n} answers and jobs` : 'Done at home in the last 7 days: nothing to count yet'}
        </p>
        <HomeworkCard homework={data.homework} />
      </Layer>

      <Layer n={2} name="free brains on the internet" note="Bigger and smarter, but each has a daily limit.">
        {data.cloud === true && !data.ready && <p className="mb-2 text-xs text-[#fbbf24]">The OmniRoute key is missing, so only this laptop answers.</p>}
        <ul className="space-y-1 text-sm">
          {data.brains.map((b) => (
            <li key={b.id}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={b.on} onChange={() => toggle(b)} /> {b.name}
                <span className="text-xs text-[#9ca3af]">{b.provider}{b.sees ? ', sees pictures' : ''}{b.trial ? ', on trial' : ''}{b.health && !b.health.alive ? ', did not answer last night' : ''}{b.restingMs > 0 ? `, resting for ${minutes(b.restingMs)}` : ''}</span>
              </label>
            </li>
          ))}
        </ul>
        <h4 className="mb-1 mt-3 text-xs font-semibold text-[#e5e7eb]">Left for today</h4>
        {data.today.map((t) => (
          <div key={t.provider} className="mb-1 flex items-center gap-3 text-xs text-[#9ca3af]">
            <span className="w-24">{t.provider}</span>
            {t.left === null
              ? <span>{t.requests} questions today, limit not known</span>
              : (<><progress value={t.left} max={1} aria-label={`${t.provider}: ${Math.round(t.left * 100)} percent left`} className="h-1.5 w-40" /><span>about {Math.round(t.left * 100)}%</span></>)}
          </div>
        ))}
      </Layer>

      <Layer n={3} name="services with your own key" note="The strongest ones. They cost your money, only inside your limit, and they see what you ask them.">
        {data.cloud !== true && (data.layer3.services.length > 0 || data.layer3.claude?.on) && <p className="mb-2 text-xs text-[#fbbf24]">They wait until “Think with a big brain on the internet” is on.</p>}
        <ConnectedBrains data={data} />
      </Layer>
      {problem && <p role="alert" className="mt-2 text-xs text-[#fca5a5]">{problem}</p>}
    </section>
  );
}
