// MASTER I 3.5: the folder a message is about. A new one is chosen in Windows' own window (desktop app); the list has the ones used before, pinned first.
import { useEffect, useState } from 'react';
import { isQuick } from '../lib/desktop.js';

const ROW = 'flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-acc/10';
const MAY = { read: 'only read', edit: 'read and edit' };

export default function FolderPicker({ chosen, onChoose, onError }) {
  const [folders, setFolders] = useState([]);
  const canAdd = typeof window.desktop?.chooseFolder === 'function' && !isQuick(); // (Windows' own window opens only from a click in the main window)
  useEffect(() => {
    let live = true;
    fetch('/api/folders').then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) setFolders(d.folders); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const change = async (body) => { const r = await fetch('/api/folders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null); if (r?.ok) setFolders((await r.json()).folders); };
  const add = async () => {
    const out = await window.desktop.chooseFolder();
    if (out?.ok) onChoose(out.folder); else if (out?.error) onError(out.error);
  };
  return (
    <div role="group" aria-label="Work in a folder" className="mt-1 border-t border-line pt-1">
      <p className="px-4 py-1 text-xs text-soft">Work in a folder</p>
      {folders.filter((f) => f.there).slice(0, 6).map((f) => (
        <div key={f.path} className="flex items-center pr-2">
          <button type="button" role="menuitemradio" aria-checked={chosen === f.path} title={f.path} className={`${ROW} min-w-0`} onClick={() => onChoose(chosen === f.path ? '' : f.path)}>
            <span aria-hidden="true" className="w-4">{chosen === f.path ? '✓' : ''}</span>
            <span className="min-w-0"><span className="block truncate font-medium">{f.name}</span>{f.may && <span className="block text-xs text-soft">{MAY[f.may]}</span>}</span>
          </button>
          <button type="button" aria-pressed={f.pinned} aria-label={f.pinned ? `Unpin ${f.name}` : `Pin ${f.name}`} title={f.pinned ? 'Unpin' : 'Pin'} onClick={() => change({ path: f.path, pinned: !f.pinned })} className={`h-7 w-7 flex-shrink-0 rounded ${f.pinned ? 'text-acc' : 'text-soft'} hover:text-acc`}>{f.pinned ? '★' : '☆'}</button>
        </div>
      ))}
      {canAdd ? <button type="button" className={ROW} onClick={add}><span aria-hidden="true" className="w-4">+</span><span className="font-medium">Choose a folder…</span></button>
        : folders.length === 0 && <p className="px-4 py-1.5 text-xs text-soft">Just name it in your message, like “in my StayNet folder”.</p>}
    </div>
  );
}
