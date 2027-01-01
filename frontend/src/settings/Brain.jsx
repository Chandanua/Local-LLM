// MASTER I 1B.10: who thinks. Four modes, three layers, what is left for today, and his own connected services.
import { useEffect } from 'react';
import ConnectedBrains from '../components/ConnectedBrains.jsx';
import HomeworkCard from '../components/HomeworkCard.jsx';
import { loadBrain, saveBrain, useBrain } from '../lib/brain.js';
import { Opt, Seg, Switch } from '../look/parts.jsx';

const ALLOWED = (cloud) => (cloud === false ? 'Big brains on the internet are switched off.'
  : cloud === 'perJob' ? 'He asks you for every job that needs a big brain on the internet.'
    : cloud === true ? 'Big brains on the internet may help.' : 'He asks you once, when a job first needs a big brain on the internet.');

const Layer = ({ n, name, children }) => (
  <h3 className={`part lay lay-${n}`}><i className="dot" aria-hidden="true" />Layer {n}: {name}{children}</h3>
);

const trouble = (b) => [b.sees && 'sees pictures', b.trial && 'on trial', b.health && !b.health.alive && 'did not answer last night', b.restingMs > 0 && `resting for ${Math.max(1, Math.round(b.restingMs / 60000))} min`];

export default function Brain() {
  const { data, problem } = useBrain();
  useEffect(() => { loadBrain(); }, []);
  if (!data) return <p className="empty">{problem || 'Looking up the brains'}</p>;
  const allowed = data.cloud !== false;
  const mode = data.modes.find((m) => m.id === data.mode);
  const toggle = (b) => saveBrain({ off: data.brains.filter((x) => (x.id === b.id ? b.on : !x.on)).map((x) => x.id) });
  return (
    <>
      {problem && <p role="alert" className="bad-word">{problem}</p>}
      <Opt name="Who thinks?" small={mode?.does}>
        <Seg label="Who thinks?" value={data.mode} options={Object.fromEntries(data.modes.map((m) => [m.id, m.name]))} disabled={(id) => id !== 'offline' && !allowed} onChange={(id) => saveBrain({ mode: id })} />
      </Opt>
      <p className="hint">Or just say “go offline”. {ALLOWED(data.cloud)} You change this in Control.</p>
      <p className="hint">They see what you ask. Passwords and keys are hidden, your name is replaced, and everything with your files, your screen or your memory stays on this laptop.</p>

      <Layer n={1} name="Ollama on this laptop" />
      <p className="hint">Private, free, works without internet. It gets better at your jobs, it will not know more about the world.</p>
      <Opt name={data.laptop} small={`Done at home in the last 7 days: ${data.home.n > 0 ? `${Math.round(data.home.share * 100)}% of ${data.home.n} answers and jobs` : 'nothing to count yet'}`}>
        {data.home.n > 0 && <div className="gauge" role="img" aria-label={`${Math.round(data.home.share * 100)}% at home`}><i style={{ width: `${Math.round(data.home.share * 100)}%` }} /></div>}
      </Opt>
      <HomeworkCard homework={data.homework} />

      <Layer n={2} name="free brains on the internet" />
      <p className="hint">Bigger and smarter, but each has a daily limit. When one is used up, he takes the next.</p>
      {data.cloud === true && !data.ready && <p className="hint text-warn">The OmniRoute key is missing, so only this laptop answers.</p>}
      {data.brains.map((b) => (
        <Opt key={b.id} name={b.name} small={[b.provider, ...trouble(b)].filter(Boolean).join(', ')}><Switch on={b.on} onChange={() => toggle(b)} label={b.name} /></Opt>
      ))}
      {data.today?.length > 0 && (
        <>
          <h3 className="part">Left for today</h3>
          {data.today.map((t) => (
            <Opt key={t.provider} name={t.provider} small={t.left == null ? `${t.requests} questions today, limit not known` : undefined}>
              {t.left != null && <><div className="gauge" role="img" aria-label={`about ${Math.round(t.left * 100)}% left`}><i style={{ width: `${Math.round(t.left * 100)}%` }} /></div><small className="num">{Math.round(t.left * 100)}%</small></>}
            </Opt>
          ))}
        </>
      )}

      <Layer n={3} name="services with your own key" />
      <p className="hint">The strongest ones. They cost your money, only inside your limit, and they see what you ask them.</p>
      {data.cloud !== true && (data.layer3.services.length > 0 || data.layer3.claude?.on) && <p className="hint text-warn">They wait until “Think with a big brain on the internet” is on.</p>}
      <ConnectedBrains data={data} />
    </>
  );
}
