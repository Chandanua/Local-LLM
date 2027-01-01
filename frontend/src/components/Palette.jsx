// Ctrl K: one box that finds chats, folders, pages, settings and actions, and runs the picked one.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../look/icons.jsx';
import { Dialog } from '../look/parts.jsx';

// every word he types must be somewhere in the row; a row that starts with it comes first
export function find(rows, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return rows.filter((r) => !r.quiet).slice(0, 40);
  const score = (r) => { const name = r.name.toLowerCase(); const all = `${name} ${(r.more ?? '').toLowerCase()} ${r.kind.toLowerCase()}`; return words.every((w) => all.includes(w)) ? (name.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2) : -1; };
  return rows.map((r) => [score(r), r]).filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]).map(([, r]) => r).slice(0, 40);
}

export default function Palette({ rows, onClose }) {
  const [text, setText] = useState(''); const [hit, setHit] = useState(0); const list = useRef(null);
  const found = useMemo(() => find(rows, text), [rows, text]);
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [hit, found]);
  const run = (r) => { onClose(); setTimeout(r.run, 0); };
  const key = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setHit((h) => (found.length ? (h + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length : 0)); }
    if (e.key === 'Enter' && found[hit]) { e.preventDefault(); run(found[hit]); }
  };
  return (
    <Dialog className="pal" label="Search" onClose={onClose}>
      <input autoFocus value={text} placeholder="Search chats, folders, settings and actions" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="hits" onChange={(e) => { setText(e.target.value); setHit(0); }} onKeyDown={key} />
      <div className="hits" id="hits" role="listbox" ref={list}>
        {found.map((r, i) => <button key={r.id} type="button" role="option" aria-selected={i === hit} className={`it ${i === hit ? 'on' : ''}`} onPointerMove={() => i !== hit && setHit(i)} onClick={() => run(r)}><Icon name={r.icon} /><span>{r.name}</span><small>{r.kind}</small></button>)}
        {!found.length && <p className="empty">Nothing with these words.</p>}
      </div>
    </Dialog>
  );
}
