// MASTER I 3.5: the folder a message is about, as a chip in the message box. A new one is chosen in Windows' own window (desktop app); the list has the ones used before, pinned first.
import { useEffect } from 'react';
import { isQuick } from '../lib/desktop.js';
import { loadFolders, pinFolder, useHis } from '../lib/his.js';
import { Icon } from '../look/icons.jsx';
import { Item, MenuButton } from '../look/parts.jsx';

const MAY = { read: 'Only read', edit: 'Read and edit' };
const nameOf = (dir) => String(dir).split(/[\\/]/).filter(Boolean).pop() ?? dir;

function Rows({ chosen, onChoose, onError, close }) {
  const folders = useHis().folders.filter((f) => f.there).slice(0, 6);
  const canAdd = typeof window.desktop?.chooseFolder === 'function' && !isQuick(); // (Windows' own window opens only from a click in the main window)
  useEffect(() => { loadFolders(); }, []);
  const take = (path) => { onChoose(path); close(); };
  const add = async () => { close(); const r = await window.desktop.chooseFolder().catch((e) => ({ error: e.message })); if (r?.ok) { onChoose(r.folder); loadFolders(); } else if (r?.error) onError(r.error); };
  return <>
    {folders.map((f) => (
      <div className="rec" key={f.path}>
        <Item icon="folder" role="menuitemradio" aria-checked={chosen === f.path} sel={chosen === f.path} title={f.path} small={MAY[f.may]} onClick={() => take(chosen === f.path ? '' : f.path)}>{f.name}</Item>
        <button type="button" className={`ic ${f.pinned ? 'on' : ''}`} aria-pressed={f.pinned} aria-label={f.pinned ? `Unpin ${f.name}` : `Pin ${f.name}`} title={f.pinned ? 'Unpin' : 'Pin'} onClick={() => pinFolder(f.path, !f.pinned)}><Icon name="pin" /></button>
      </div>
    ))}
    {chosen && <Item icon="x" onClick={() => take('')}>No folder</Item>}
    {canAdd ? <Item icon="plus" onClick={add}>Choose a folder…</Item> : folders.length === 0 && <p className="hint">Just name it in your message, like “in my StayNet folder”.</p>}
  </>;
}

export default function FolderPicker({ chosen, onChoose, onError }) {
  return (
    <MenuButton className={`chip ${chosen ? 'set' : ''}`} label={chosen ? `Working in ${nameOf(chosen)}` : 'Choose a folder'} title={chosen || 'Choose a folder'} data-testid="folder-chip" words={<><Icon name="folder" /><span>{chosen ? nameOf(chosen) : 'Choose a folder'}</span></>}>
      {(close) => <Rows chosen={chosen} onChoose={onChoose} onError={onError} close={close} />}
    </MenuButton>
  );
}
