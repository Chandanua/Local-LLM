// The sidebar of the new look: his pages, pinned folders and chats, recent chats, his name. It slides away completely; the button to bring it back stands in the title bar.
import React, { useRef, useState } from 'react';
import { Icon } from '../look/icons.jsx';
import { useLook } from '../look/look.js';
import { NAV } from '../look/options.js';
import { Ed, Item, Menu, keyName } from '../look/parts.jsx';

const ICON = { new: 'plus', search: 'search', projects: 'folder', library: 'drawer', lectures: 'mic', routines: 'clock', skills: 'bolt', control: 'shield' };
const SHOWN = 30;

function ChatRow({ chat, sel, onSelect, onRename, onPin, onDelete }) {
  const [at, setAt] = useState(null); const [name, setName] = useState(null); const more = useRef(null);
  const save = () => { const next = name?.trim(); setName(null); if (next && next !== chat.title) onRename(chat, next); };
  if (name !== null) return <div className="rec"><input autoFocus value={name} maxLength={120} aria-label="New name of this chat" onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.stopPropagation(); setName(null); } }} /></div>;
  const pick = (f) => () => { setAt(null); f(); };
  return (
    <div className="rec" data-testid="chat-row" onContextMenu={(e) => { e.preventDefault(); setAt({ x: e.clientX, y: e.clientY }); }}>
      <button type="button" className={`it ${sel ? 'sel' : ''}`} aria-current={sel ? 'page' : undefined} onClick={() => onSelect(chat.id)} onDoubleClick={() => !chat.isDraft && setName(chat.title ?? '')}><Icon name="chat" /><span>{chat.title || 'New chat'}</span></button>
      <button ref={more} type="button" className="ic" aria-label={`More for ${chat.title || 'this chat'}`} title="Rename, pin, delete" aria-haspopup="menu" aria-expanded={!!at} onClick={() => setAt(at ? null : more.current)}><Icon name="more" /></button>
      {at && <Menu at={at} label="This chat" onClose={() => setAt(null)}>
        {!chat.isDraft && <Item icon="pen" onClick={pick(() => setName(chat.title ?? ''))}>Rename</Item>}
        {!chat.isDraft && <Item icon="pin" onClick={pick(() => onPin(chat, !chat.pinned))}>{chat.pinned ? 'Unpin' : 'Pin'}</Item>}
        <Item icon="bin" danger onClick={pick(() => onDelete(chat))}>Delete</Item>
      </Menu>}
    </div>
  );
}

export default function Sidebar({ chats, activeId, page, folders = [], history, name, heyWords, heyOn, onHey, onNew, onSearch, onPage, onSelect, onRename, onPin, onDelete, onFolder, onSettings, onFold }) {
  const look = useLook(); const plate = useRef(null); const shown = (id) => !look.hide.includes(id);
  const glide = (e) => {
    const p = plate.current; const row = e.target.closest?.('.it'); if (!p) return;
    if (!row || row.classList.contains('sel') || e.type === 'pointerleave') { p.style.opacity = 0; return; }
    let top = 0; for (let n = row; n && n !== p.offsetParent; n = n.offsetParent) top += n.offsetTop;
    Object.assign(p.style, { opacity: 1, height: `${row.offsetHeight}px`, transform: `translateY(${top}px)` });
  };
  const go = (id) => (id === 'new' ? onNew() : id === 'search' ? onSearch() : onPage(id));
  const pinned = chats.filter((c) => c.pinned); const recent = chats.filter((c) => !c.pinned); const row = (c) => <ChatRow key={c.localKey ?? c.id} chat={c} sel={page === 'chat' && c.id === activeId} onSelect={onSelect} onRename={onRename} onPin={onPin} onDelete={onDelete} />;
  return (
    <aside className="side" aria-label="Sidebar" id="side">
      <div className="row top">
        <button type="button" className="ic" aria-label="Hide the sidebar" title={`Hide the sidebar (${keyName('side')})`} onClick={onFold}><Icon name="side" /></button>
        <button type="button" className="ic" aria-label="Back" title="Back" disabled={!history.back} onClick={history.goBack}><Icon name="back" /></button>
        <button type="button" className="ic" aria-label="Forward" title="Forward" disabled={!history.fwd} onClick={history.goFwd}><Icon name="fwd" /></button>
        <span className="sp" />
        <button type="button" className={`hey ${heyOn ? '' : 'off'}`} data-ed="hey" onClick={onHey}><i className="dot" /><span>{look.ed.hey?.text || heyWords}</span></button>
      </div>
      <div className="scroll" onPointerOver={glide} onPointerLeave={glide}>
        <div className="glide" ref={plate} />
        <nav aria-label="Main">
          {look.order.filter((id) => NAV[id] && shown(id)).map((id) => <button key={id} type="button" className={`it ${page === id ? 'sel' : ''}`} data-ed={`nav-${id}`} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}><Icon name={ICON[id]} /><span>{look.ed[`nav-${id}`]?.text || NAV[id]}</span>{look.keys[id] && <kbd>{keyName(id)}</kbd>}</button>)}
        </nav>
        {shown('folders') && (folders.length > 0 || pinned.length > 0) && <><Ed as="h2" id="head-pinned">Pinned</Ed>
          {folders.map((f) => <div className="rec" key={f.path}><button type="button" className="it" title={f.path} onClick={() => onFolder(f)}><Icon name="folder" /><span>{f.name}</span></button></div>)}
          {pinned.map(row)}</>}
        {shown('recents') && <><Ed as="h2" id="head-recents">Recents</Ed>
          {recent.slice(0, SHOWN).map(row)}
          {!recent.length && <p className="empty" style={{ padding: '4px 12px', fontSize: 14 }}>Your chats will stand here.</p>}
          {recent.length > SHOWN && <button type="button" className="it" onClick={onSearch}><Icon name="search" /><span>All {recent.length} chats</span></button>}</>}
      </div>
      {shown('account')
        ? <button type="button" className="me" data-ed="me" aria-label="Settings and themes" onClick={() => onSettings()}><span className="av">{(name || 'You').slice(0, 1).toUpperCase()}</span><span><b>{look.ed.me?.text || name || 'You'}</b><small>Settings and themes</small></span><span className="sp" /><Icon name="sliders" /></button>
        : <button type="button" className="me" aria-label="Settings" onClick={() => onSettings()}><Icon name="sliders" /><span>Settings</span></button>}
    </aside>
  );
}
