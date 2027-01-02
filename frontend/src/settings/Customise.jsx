// MASTER I 4.9: every part of the app is his to change.
import { useEffect, useRef, useState } from 'react';
import { loadProfile, nameOf, saveProfile, useHis } from '../lib/his.js';
import { changeLook, resetLook, useLook } from '../look/look.js';
import { ALWAYS, DENSITIES, FONTS, KEYS, LOOK, NAV, PACKS, PARTS, SOUNDS } from '../look/options.js';
import { Opt, Seg, Switch, toast } from '../look/parts.jsx';
import { Icon } from '../look/icons.jsx';
import { SAMPLE, sfx } from '../look/sound.js';
import { Range, Word } from './bits.jsx';
import LookFrom from './LookFrom.jsx';

const percent = (v) => `${Math.round(v * 100)}%`; const px = (v) => `${v} px`;
const without = (list, id) => list.filter((x) => x !== id);
const noLooks = (look) => { const rest = { ...look }; delete rest.looks; return rest; };
const NAV_ICON = { new: 'plus', search: 'search', projects: 'folder', library: 'drawer', lectures: 'mic', routines: 'clock', skills: 'bolt', control: 'shield' };

function SideRows() {
  const { order, hide } = useLook();
  const move = (i, by) => { const next = [...order]; [next[i], next[i + by]] = [next[i + by], next[i]]; changeLook({ order: next }); };
  const show = (id, on) => changeLook({ hide: on ? without(hide, id) : [...hide, id] });
  return (
    <ul>
      {order.map((id, i) => (
        <li key={id} className="line tight"><Icon name={NAV_ICON[id]} /><div>{NAV[id]}</div>
          <button type="button" className="ic" aria-label={`Move ${NAV[id]} up`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="down" className="flip" /></button>
          <button type="button" className="ic" aria-label={`Move ${NAV[id]} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}><Icon name="down" /></button>
          {ALWAYS.includes(id) ? <small title="What keeps you in charge is always shown">always</small> : <Switch label={`Show ${NAV[id]}`} on={!hide.includes(id)} onChange={(on) => show(id, on)} />}
        </li>
      ))}
      {Object.entries(PARTS).map(([id, name]) => <li key={id} className="line tight"><div>{name}</div><Switch label={`Show ${name.toLowerCase()}`} on={!hide.includes(id)} onChange={(on) => show(id, on)} /></li>)}
    </ul>
  );
}

// He presses the keys he wants; nothing to type
function KeyRow({ id }) {
  const { keys } = useLook(); const [wait, setWait] = useState(false); const [problem, setProblem] = useState('');
  const take = (e) => {
    if (!wait) return; if (e.key === 'Tab') return setWait(false);
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') return setWait(false); if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    if (!e.ctrlKey && !e.altKey) return setProblem('Start with Ctrl or Alt');
    const word = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.key.length === 1 ? e.key.toUpperCase() : e.key].filter(Boolean).join('+');
    const other = Object.keys(keys).find((k) => k !== id && keys[k] === word); if (other) return setProblem(`Already used for “${KEYS[other]}”`);
    setProblem(''); setWait(false); changeLook({ keys: { ...keys, [id]: word } });
  };
  return <Opt name={KEYS[id]} small={problem || undefined}><button type="button" className={`btn ${wait ? 'go' : ''}`} aria-label={`Keys for ${KEYS[id]}: ${keys[id]}`} onClick={() => { setProblem(''); setWait(true); }} onKeyDown={take} onBlur={() => setWait(false)}>{wait ? 'Press the keys' : keys[id].replace(/\+/g, ' ')}</button></Opt>;
}

function MyLooks() {
  const look = useLook(); const [name, setName] = useState(''); const file = useRef(null);
  const save = (e) => {
    e.preventDefault(); const n = name.trim() || `My look ${look.looks.length + 1}`; const others = look.looks.filter((l) => l.name.toLowerCase() !== n.toLowerCase());
    if (others.length >= 12) return toast('Twelve looks are kept. Remove one first.');
    changeLook({ looks: [...others, { name: n, look: noLooks(look) }] }); setName(''); toast(`“${n}” is saved`);
  };
  const give = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(noLooks(look), null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'jarvis-look.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const read = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const got = JSON.parse(await f.text()); const known = Object.fromEntries(Object.entries(got).filter(([k]) => k in LOOK && k !== 'looks')); if (!Object.keys(known).length) throw new Error();
      const was = noLooks(look); changeLook(known); toast('The look from the file is on', { undo: () => changeLook(was) });
    } catch { toast('This file is not a look of Jarvis'); }
  };
  const use = (l) => { const was = noLooks(look); changeLook({ ...noLooks(LOOK), ...l.look }); toast(`“${l.name}” is on`, { undo: () => changeLook(was) }); };
  const drop = (l) => { const was = look.looks; changeLook({ looks: was.filter((x) => x !== l) }); toast(`“${l.name}” is removed`, { undo: () => changeLook({ looks: was }) }); };
  return (
    <>
      <form className="form" onSubmit={save}><input className="txt" aria-label="Name for this look" placeholder="A name, like Exam time" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button type="submit" className="btn go">Save this look</button></form>
      <ul>{look.looks.map((l) => <li key={l.name} className="line tight"><div>{l.name}</div><button type="button" className="btn" onClick={() => use(l)}>Use it</button><button type="button" className="ic" aria-label={`Remove the look ${l.name}`} onClick={() => drop(l)}><Icon name="bin" /></button></li>)}</ul>
      <Opt name="Take it with you" small="One small file with this look in it, for another computer or a friend">
        <div className="row"><button type="button" className="btn" onClick={give}>Save as a file</button><button type="button" className="btn" onClick={() => file.current.click()}>Open a file</button><input ref={file} type="file" accept=".json,application/json" hidden aria-label="Open a look from a file" onChange={read} /></div>
      </Opt>
    </>
  );
}

export default function Customise({ onEdit }) {
  const look = useLook(); const { profile, problem } = useHis(); const set = (key) => (v) => changeLook({ [key]: v });
  useEffect(() => { loadProfile(); }, []);
  const reset = async () => { const was = noLooks(look); await resetLook(); toast('Everything looks as on the first day', { undo: () => changeLook(was) }); };
  return (
    <>
      <p className="lead">Every part of the app is yours to change. You can also just say it: “make the text bigger”, “hide the library”.</p>
      <Opt name="Edit on the page" small="Click any part of the app to change its words, size or colour, or hide it"><button type="button" className="btn go" onClick={onEdit}>Start editing</button></Opt>

      <h3 className="part">Names</h3>
      <Opt name="Your name"><Word label="Your name" max={60} placeholder="Not set" value={nameOf(profile)} onSave={(name) => saveProfile({ name })} /></Opt>
      <Opt name="His name"><Word label="His name" value={look.ai} onSave={set('ai')} /></Opt>
      <Opt name="Greeting" small="Empty: by the time of day"><Word label="Greeting" max={60} mayBeEmpty placeholder="By the time of day" value={look.greeting} onSave={set('greeting')} /></Opt>
      {problem && <p role="alert" className="bad-word">{problem}</p>}

      <h3 className="part">Shape</h3>
      <Opt name="Font"><Seg label="Font" value={look.font} options={FONTS} onChange={set('font')} /></Opt>
      <Opt name="Size of everything"><Range name="size" label="Size of everything" step={0.05} words={percent} /></Opt>
      <Opt name="Space between things"><Seg label="Space between things" value={look.density} options={DENSITIES} onChange={set('density')} /></Opt>
      <Opt name="Round corners"><Range name="round" label="Round corners" step={0.1} words={percent} /></Opt>
      <Opt name="Width of the chat"><Range name="width" label="Width of the chat" step={20} words={px} /></Opt>
      <Opt name="Width of the sidebar"><Range name="side" label="Width of the sidebar" step={4} words={px} /></Opt>

      <h3 className="part">What is shown, and in which order</h3>
      <SideRows />

      <h3 className="part">Light and effects</h3>
      <Opt name="The ribbon of light" small="It moves while he listens, thinks and talks"><Switch label="The ribbon of light" on={look.ribbon} onChange={set('ribbon')} /></Opt>
      {look.ribbon && <Opt name="Its speed"><Range name="speed" label="Speed of the ribbon" step={0.1} words={percent} /></Opt>}
      {look.ribbon && <Opt name="Its brightness"><Range name="glow" label="Brightness of the ribbon" step={0.1} words={percent} /></Opt>}
      <Opt name="Click sparks" small="A ring and sparks on every click"><Switch label="Click sparks" on={look.sparks} onChange={set('sparks')} /></Opt>

      <h3 className="part">Sounds</h3>
      <Opt name="Sounds" small="Silent in full-screen apps and in quiet hours"><Switch label="Sounds" on={look.sound} onChange={set('sound')} /></Opt>
      {look.sound && (
        <>
          <Opt name="Volume"><Range name="vol" label="Volume" step={5} words={(v) => `${v}%`} onDone={() => sfx('done', true)} /></Opt>
          <Opt name="Sound pack"><Seg label="Sound pack" value={look.pack} options={PACKS} onChange={(pack) => { changeLook({ pack }); sfx('done', true); }} /></Opt>
          <ul>{Object.entries(SOUNDS).map(([id, name]) => <li key={id} className="line tight"><div>{name}</div><button type="button" className="ic" aria-label={`Hear it: ${name}`} onClick={() => sfx(SAMPLE[id], true)}><Icon name="play" /></button><Switch label={`Sound: ${name}`} on={!look.mute.includes(id)} onChange={(on) => changeLook({ mute: on ? without(look.mute, id) : [...look.mute, id] })} /></li>)}</ul>
        </>
      )}

      <h3 className="part">Shortcuts</h3>
      {Object.keys(KEYS).map((id) => <KeyRow key={id} id={id} />)}

      <h3 className="part">My looks</h3>
      <LookFrom />
      <MyLooks />
      <Opt name="Back to the start" small="Your saved looks stay"><button type="button" className="btn bad" onClick={reset}>Reset everything</button></Opt>
    </>
  );
}
