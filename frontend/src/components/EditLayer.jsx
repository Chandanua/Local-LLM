// "Edit on the page": while this is on, a click on any part of the app changes that part instead of using it. Every change can be taken back.
import { useEffect, useRef, useState } from 'react';
import { changeLook, getLook, token, useLook } from '../look/look.js';
import { RANGE } from '../look/options.js';
import { Menu, Switch, toast } from '../look/parts.jsx';

const ALL = ['text', 'color', 'size'];
const PARTS_ON_PAGE = {
  hi: ['Greeting', ALL], core: ['Ribbon of light', ['size']], ask: ['Message box', ['text', 'width']], note: ['Small line', ALL],
  hey: ['Talk button', ['text', 'color']], me: ['Your account', []], 'head-pinned': ['Heading', ALL], 'head-recents': ['Heading', ALL],
};
const partOf = (id) => PARTS_ON_PAGE[id] ?? ['Sidebar button', ALL];
// What is hidden here is the same thing that Customise shows as hidden
const HIDES = { hi: 'greeting', note: 'note', me: 'account', 'head-pinned': 'folders', 'head-recents': 'recents' };
const hideKey = (id) => HIDES[id] ?? (id.startsWith('nav-') ? id.slice(4) : null);

const kept = () => { const { ed, hide, ribbon, width } = getLook(); return { ed, hide, ribbon, width }; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function change(id, patch) {
  const { ed } = getLook(); const next = { ...ed[id], ...patch };
  for (const k of Object.keys(next)) if (next[k] === '' || next[k] === undefined || next[k] === false || (k === 'size' && next[k] === 1)) delete next[k];
  const rest = { ...ed }; delete rest[id];
  changeLook({ ed: Object.keys(next).length ? { ...rest, [id]: next } : rest });
}

function Hide({ id, close }) {
  const key = hideKey(id);
  if (key === 'control') return <p className="hint">Control always stays where you can find it.</p>;
  const hide = () => {
    if (id === 'core') changeLook({ ribbon: false }); else if (key) changeLook({ hide: [...new Set([...getLook().hide, key])] }); else change(id, { hide: true });
    close(); toast('Hidden. Settings, Customise brings it back');
  };
  return <button type="button" className="btn" onClick={hide}>Hide it</button>;
}

function Fields({ id, words, close }) {
  const look = useLook(); const [name, can] = partOf(id); const v = look.ed[id] ?? {};
  const clear = () => { const ed = { ...look.ed }; delete ed[id]; changeLook({ ed }); close(); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); close(); }}>
      <b>{name}</b>
      {can.includes('text') && <label>Words<input className="txt" maxLength={80} value={v.text ?? ''} placeholder={words} onChange={(e) => change(id, { text: e.target.value })} /></label>}
      {can.includes('color') && <label>Colour<input type="color" className="hue" value={v.color ?? (token('--acc') || undefined)} onChange={(e) => change(id, { color: e.target.value })} /></label>}
      {can.includes('size') && <label>Size<input type="range" className="slide" min={0.7} max={1.6} step={0.05} value={v.size ?? 1} onChange={(e) => change(id, { size: Number(e.target.value) })} /></label>}
      {can.includes('width') && <label>Width of the chat<input type="range" className="slide" min={RANGE.width[0]} max={RANGE.width[1]} step={10} value={look.width} onChange={(e) => changeLook({ width: Number(e.target.value) })} /></label>}
      {id === 'core' && <label className="row">Moves<Switch on={look.motion !== 'Off'} label="The ribbon moves" onChange={(on) => changeLook({ motion: on ? 'Full' : 'Off' })} /></label>}
      <div className="row"><Hide id={id} close={close} />{look.ed[id] && <button type="button" className="btn" onClick={clear}>As it was</button>}<i className="sp" /><button type="submit" className="btn go">OK</button></div>
    </form>
  );
}

const wordsOf = (el) => (el.querySelector('textarea')?.placeholder ?? el.querySelector('span')?.textContent ?? el.textContent ?? '').trim().slice(0, 80);

export default function EditLayer({ onDone }) {
  const [at, setAt] = useState(null); // { el, id, words, was }
  const [steps, setSteps] = useState([]); // what the look was before each change
  const now = useRef(null);
  const settle = () => { const open = now.current; now.current = null; setAt(null); if (open && !same(open.was, kept())) setSteps((s) => [...s, open.was].slice(-30)); };
  const doing = useRef(settle); doing.current = settle;
  useEffect(() => {
    document.body.classList.add('edit');
    const mine = (e) => e.target.closest?.('.ed,.edbar,.toast');
    const hold = (e) => { if (!mine(e)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    const pick = (e) => {
      if (mine(e)) return;
      e.preventDefault(); e.stopImmediatePropagation(); doing.current();
      const el = e.target.closest?.('[data-ed]'); if (!el) return;
      now.current = { el, id: el.dataset.ed, words: wordsOf(el), was: kept() }; setAt(now.current);
    };
    const held = ['pointerdown', 'mousedown', 'dblclick', 'contextmenu'];
    held.forEach((n) => window.addEventListener(n, hold, true)); window.addEventListener('click', pick, true);
    return () => { document.body.classList.remove('edit'); held.forEach((n) => window.removeEventListener(n, hold, true)); window.removeEventListener('click', pick, true); };
  }, []);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !now.current) { e.preventDefault(); onDone(); } };
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [onDone]);
  const back = () => { settle(); const last = steps.at(-1); if (!last) return; changeLook(last); setSteps(steps.slice(0, -1)); };
  const reset = () => { settle(); const was = kept(); changeLook({ ed: {}, hide: [], ribbon: true }); setSteps((s) => [...s, was]); };
  return (
    <>
      <div className="edbar" role="toolbar" aria-label="Edit on the page">
        <span>Click anything to change it</span>
        <button type="button" className="btn" disabled={!steps.length} onClick={back}>Undo</button>
        <button type="button" className="btn" onClick={reset}>Reset all</button>
        <button type="button" className="btn go" onClick={() => { settle(); onDone(); }}>Done</button>
      </div>
      {at && <Menu key={at.id} at={at.el} className="ed" label={`Change: ${partOf(at.id)[0]}`} onClose={settle}><Fields id={at.id} words={at.words} close={settle} /></Menu>}
    </>
  );
}
