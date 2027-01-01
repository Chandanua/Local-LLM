// Small parts that several settings pages use.
import { useState } from 'react';
import { RANGE } from '../look/options.js';
import { changeLook, useLook } from '../look/look.js';

// A slider for one number of the look, with its value in words
export function Range({ name, label, step, words = String, onDone }) {
  const look = useLook(); const [min, max] = RANGE[name];
  return <div className="row"><small className="num">{words(look[name])}</small><input type="range" className="slide" aria-label={label} aria-valuetext={words(look[name])} min={min} max={max} step={step} value={look[name]} onChange={(e) => changeLook({ [name]: Number(e.target.value) })} onPointerUp={onDone} onKeyUp={onDone} /></div>;
}

// A field that is saved when he leaves it or presses Enter; an empty one goes back to what it was, unless empty means something
export function Word({ value, label, onSave, max = 24, placeholder, mayBeEmpty = false }) {
  const [text, setText] = useState(null);
  const save = () => { const next = (text ?? value).trim(); setText(null); if (next !== value && (next || mayBeEmpty)) onSave(next); };
  return <input className="txt" aria-label={label} placeholder={placeholder} maxLength={max} value={text ?? value} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setText(null); } }} />;
}
