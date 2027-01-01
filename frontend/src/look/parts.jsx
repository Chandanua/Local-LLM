// The small parts every page uses: a menu, a message with Undo, a window, a switch, a row of choices, and words he can change himself.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { getLook, useLook } from './look.js';
import { sfx } from './sound.js';

// A menu or a message must also show above an open window, and a window makes everything outside it dead: so they go into the window.
const home = (from) => from?.closest?.('dialog') ?? [...document.querySelectorAll('dialog[open]')].pop() ?? document.body;
const raise = (el) => { try { el.showPopover?.(); } catch { /* shown already */ } };

// at: the button it belongs to, or { x, y } for a right click.
export function Menu({ at, onClose, wide = false, label, className = '', children }) {
  const box = useRef(null); const close = useRef(onClose); close.current = onClose;
  useLayoutEffect(() => {
    const m = box.current; if (!m) return undefined; raise(m);
    const s = m.style; Object.assign(s, { animation: 'none', left: '100px', top: '100px' });
    const now = m.getBoundingClientRect(); const k = now.left / 100 || 1; // the size he chose scales the page: measured, not guessed
    const page = document.getElementById('root').getBoundingClientRect(); const b = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
    const below = page.bottom - b.bottom; const up = below < now.height + 14 && b.top > below;
    const left = Math.max(8, Math.min(b.left, page.right - now.width - 8)); const top = up ? Math.max(8, b.top - now.height - 6) : Math.max(8, Math.min(b.bottom + 6, page.bottom - now.height - 8));
    Object.assign(s, { animation: '', left: `${left / k}px`, top: `${top / k}px` });
    const first = m.querySelector('[data-first],button:not(:disabled),input,select'); first?.focus({ preventScroll: true });
    return undefined;
  }, [at]);
  useEffect(() => {
    const away = (e) => { if (!box.current?.contains(e.target) && !(at.contains?.(e.target))) close.current(); };
    const gone = () => close.current();
    document.addEventListener('pointerdown', away, true); window.addEventListener('resize', gone);
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('resize', gone); };
  }, [at]);
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); at.focus?.(); return; }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.target.matches('input,select,textarea')) return;
    const all = [...box.current.querySelectorAll('button:not(:disabled)')]; const i = all.indexOf(document.activeElement); e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };
  return createPortal(<div ref={box} popover="manual" className={`menu ${wide ? 'wide' : ''} ${className}`} role={className ? 'dialog' : 'menu'} aria-label={label} onKeyDown={key} onClick={(e) => e.stopPropagation()}>{children}</div>, home(at));
}

// A button that opens a menu. children: a function that gets `close`, or plain rows.
export function MenuButton({ icon, label, className = 'ic', wide, menuClass, children, words, ...rest }) {
  const [at, setAt] = useState(null); const close = () => setAt(null);
  return <>
    <button type="button" className={className} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!at} {...rest} onClick={(e) => { e.stopPropagation(); setAt(at ? null : e.currentTarget); }}>{words ?? <Icon name={icon} />}</button>
    {at && <Menu at={at} onClose={close} wide={wide} label={label} className={menuClass}>{typeof children === 'function' ? children(close) : children}</Menu>}
  </>;
}
export const Item = ({ icon, children, small, danger, sel, ...rest }) => <button type="button" role="menuitem" className={`it ${small ? 'two' : ''} ${sel ? 'sel' : ''}`} style={danger ? { color: 'var(--alert)' } : undefined} {...rest}>{icon && <Icon name={icon} />}<span>{children}</span>{small && <small>{small}</small>}</button>;

// One message at a time. With `undo` the real work waits in `after` until the message is gone, so taking it back costs nothing.
export const toast = (text, more = {}) => window.dispatchEvent(new CustomEvent('jarvis:toast', { detail: { text, ...more } }));
export function Toast() {
  const [now, setNow] = useState(null); const box = useRef(null); const last = useRef(null);
  const end = useRef((undone) => { const t = last.current; if (!t) return; last.current = null; setNow(null); (undone ? t.undo : t.after)?.(); });
  useEffect(() => {
    const show = (e) => { end.current(false); last.current = { ms: 6000, ...e.detail, at: Date.now() }; setNow(last.current); };
    const leave = () => end.current(false);
    window.addEventListener('jarvis:toast', show); window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('jarvis:toast', show); window.removeEventListener('pagehide', leave); };
  }, []);
  useEffect(() => { if (!now) return undefined; raise(box.current); const t = setTimeout(() => end.current(false), now.ms); return () => clearTimeout(t); }, [now]);
  if (!now) return null;
  return createPortal(<div key={now.at} ref={box} popover="manual" className="toast" role="status" data-testid="toast"><span>{now.text}</span>{now.undo && <button type="button" className="btn" onClick={() => end.current(true)}>{now.label ?? 'Undo'}</button>}<button type="button" className="ic" aria-label="Close this message" title="Close" onClick={() => end.current(false)}><Icon name="x" /></button></div>, home(null));
}

export function Dialog({ onClose, label, className = '', children }) {
  const box = useRef(null);
  useEffect(() => { const d = box.current; const from = document.activeElement; if (!d.open) d.showModal(); d.querySelector('nav [aria-current]')?.focus(); return () => { d.close(); from?.focus?.({ preventScroll: true }); }; }, []);
  return createPortal(<dialog ref={box} className={`dlg ${className}`} aria-label={label} onCancel={(e) => { if (e.target !== box.current) return; e.preventDefault(); onClose(); }} onPointerDown={(e) => { if (e.target === box.current) { const r = box.current.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose(); } }}>{children}</dialog>, document.body);
}

export const Switch = ({ on, onChange, label, ...rest }) => <button type="button" role="switch" className="sw" aria-checked={on === true} aria-label={label} {...rest} onClick={() => { sfx(on ? 'off' : 'on'); onChange(!on); }} />;
// options: a list of words, or { value: words }
export const Seg = ({ value, options, onChange, label, disabled = false, className = '' }) => <div className={`seg ${className}`} role="radiogroup" aria-label={label}>{(Array.isArray(options) ? options.map((o) => [o, o]) : Object.entries(options)).map(([v, words]) => <button key={v} type="button" role="radio" data-v={v} aria-checked={String(value) === v} disabled={typeof disabled === 'function' ? disabled(v) : disabled} className={String(value) === v ? 'on' : ''} onClick={(e) => onChange(v, e)}>{words}</button>)}</div>;
export const Opt = ({ name, small, children, ...rest }) => <div className="opt" {...rest}><div><b>{name}</b>{small && <small>{small}</small>}</div>{children}</div>;

// Words he can change on the page itself. Colour, size, width and hiding come from the style sheet below.
export function Ed({ as: As = 'span', id, children, ...rest }) { const mine = useLook().ed[id]?.text; return <As data-ed={id} {...rest}>{mine || children}</As>; }
export const sheetOf = (ed) => Object.entries(ed).map(([id, e]) => {
  const at = `[data-ed="${id}"]`;
  return [e.color && `${at}{color:${e.color}}`, e.size && `${at}{zoom:${e.size}}`, e.width && `${at}{width:${e.width}px;max-width:100%}`, e.hide && `body:not(.edit) ${at}{display:none}body.edit ${at}{opacity:.35}`].filter(Boolean).join('');
}).join('\n');
export function EdSheet() { const { ed } = useLook(); return <style>{sheetOf(ed)}</style>; }

// 'Ctrl+Shift+K' against a pressed key
export function pressed(e, keys) {
  const want = String(keys ?? '').split('+'); const key = want.pop().toLowerCase(); const has = (w) => want.some((x) => x.toLowerCase() === w);
  return !!key && e.key.toLowerCase() === key && (e.ctrlKey || e.metaKey) === has('ctrl') && e.altKey === has('alt') && (e.shiftKey === has('shift') || (!has('shift') && key.length === 1 && !/[a-z0-9]/.test(key)));
}
export const keyName = (id) => (getLook().keys[id] ?? '').replace(/\+/g, ' ');
