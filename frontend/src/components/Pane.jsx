// The panel beside the chat (4.7): what Jarvis made, without leaving the talk. A web page and a Word file stand in a locked frame: no scripts, nothing from the internet,
// nothing of this app in reach.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../look/icons.jsx';
import { toast } from '../look/parts.jsx';
import { openMade, showMade } from '../lib/made.js';
import { call } from '../lib/store.js';
import MessageMarkdown from './MessageMarkdown.jsx';

const LOCK = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:">';
const PAPER = '<style>body{font:16px/1.6 Georgia,serif;max-width:720px;margin:32px auto;padding:0 28px}table{border-collapse:collapse}td,th{border:1px solid;padding:5px 9px}img{max-width:100%}</style>';
const FENCE = '`'.repeat(12); const LONG = 30_000; // above this, code is shown without colours: colouring it takes too long
const has = { page: 'Buttons and scripts are off here. Open shows it in your browser.', table: (d) => (d.more ? `The first sheet. There ${d.more.length === 1 ? 'is one more' : `are ${d.more.length} more`}: ${d.more.join(', ')}.` : '') };
const noteOf = (d) => [d.note, typeof has[d.kind] === 'function' ? has[d.kind](d) : d.kind === 'page' && /<script|<button|<form|\son\w+=/i.test(d.html) ? has.page : '', d.cut && 'This is the first part. Open shows all of it.'].filter(Boolean).join(' ');

function Table({ rows }) {
  const wide = Math.max(...rows.map((r) => r.length)); const cells = (r) => Array.from({ length: wide }, (_, i) => r[i] ?? ''); const num = (x) => /^[-+]?[\d.,]+%?$/.test(x.trim()); const side = (c) => (num(c) ? 'n' : undefined);
  return <div className="cells"><table><thead><tr>{cells(rows[0]).map((c, i) => <th key={i} className={side(cells(rows[1] ?? [])[i])}>{c}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, n) => <tr key={n}>{cells(r).map((c, i) => <td key={i} className={side(c)}>{c}</td>)}</tr>)}</tbody></table></div>;
}
function Inside({ data, name }) {
  if (data.kind === 'none') return <p className="empty">{data.why}</p>;
  if (data.kind === 'picture') return <div className="pic"><img src={data.data} alt={name} /></div>;
  if (data.kind === 'page' || data.kind === 'document') return <iframe title={name} sandbox="" srcDoc={`${LOCK}${data.kind === 'document' ? PAPER : ''}${data.html}`} />;
  if (data.kind === 'table') return <Table rows={data.rows} />;
  if (data.kind === 'notes') return <div className="words"><MessageMarkdown content={data.text} /></div>;
  if (data.kind === 'code' && data.text.length < LONG) return <div className="words"><MessageMarkdown content={`${FENCE}${data.ext}\n${data.text}\n${FENCE}`} /></div>;
  return <pre className={`words${data.kind === 'code' ? ' mono' : ''}`}>{data.text}</pre>;
}

export default function Pane({ file }) {
  const [got, setGot] = useState(null); const box = useRef(null); const { path, name } = file;
  useEffect(() => {
    let on = true; setGot(null); call('/api/library/show', 'POST', { path }).then((d) => on && setGot(d), (e) => on && setGot({ kind: 'none', why: e.message })); return () => { on = false; };
  }, [path]);
  useEffect(() => { const from = document.activeElement; box.current.focus({ preventScroll: true }); return () => from?.isConnected && from.focus?.({ preventScroll: true }); }, []); // back to the chip it came from
  const open = (folder) => openMade(path, folder).catch((e) => toast(e.message));
  const text = got?.text ?? got?.rows?.map((r) => r.join('\t')).join('\n');
  const copy = () => navigator.clipboard.writeText(text).then(() => toast('Copied.'), () => toast('Windows did not let me copy.'));
  const note = got ? noteOf(got) : '';
  return (
    <aside className="pane" aria-label={name} ref={box} tabIndex={-1} data-testid="pane" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); showMade(null); } }}>
      <header className="bar">
        <span className="title">{name}</span><span className="sp" />
        {text && <button type="button" className="ic" aria-label="Copy what it says" title="Copy" onClick={copy}><Icon name="copy" /></button>}
        <button type="button" className="ic" aria-label="Show in its folder" title="Show in its folder" onClick={() => open(true)}><Icon name="folder" /></button>
        <button type="button" className="btn" onClick={() => open(false)}>Open</button>
        <button type="button" className="ic" aria-label="Close the panel" title="Close (Esc)" onClick={() => showMade(null)}><Icon name="x" /></button>
      </header>
      {note && <p className="hint">{note}</p>}
      <div className="in">{got && <Inside data={got} name={name} />}</div>
    </aside>
  );
}
