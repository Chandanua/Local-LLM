// 4.10 Projects: the folders he named, and the ones Jarvis has read all of (the index for questions about them).
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../look/icons.jsx';
import { Item, MenuButton, toast } from '../look/parts.jsx';
import { addFolder, forgetFolder, loadFolders, pinFolder, useHis } from '../lib/his.js';
import { forgetWorkspaceIndex, indexWorkspace, listWorkspaceIndex } from '../lib/jobs.js';

export const baseName = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() ?? p;
const IN_APP = 'Choosing a folder works in the Jarvis app. You can also drop one into the message box there, or name it in a chat.';

function Index({ one, onChanged }) {
  const busy = one.active?.status === 'running' || one.active?.status === 'queued'; const { done, total } = one.active?.progress ?? {};
  const act = (work) => work.then(onChanged, (e) => toast(e.message));
  return (
    <div className="line" data-testid="project-row">
      <Icon name="search" />
      <div><b>{baseName(one.workspace)}</b><small data-testid="project-status">{busy ? `Reading it now${total ? `: ${done} of ${total}` : ''}` : one.indexed ? `${one.files} files known${one.watching ? ', changes are seen by themselves' : ''}` : 'Not read yet'}</small></div>
      <button type="button" className="btn" disabled={busy} onClick={() => act(indexWorkspace(one.workspace, false))}>{one.indexed ? 'Read again' : 'Read it all'}</button>
      {(one.indexed || one.enrolled) && <MenuButton icon="more" label={`More for ${baseName(one.workspace)}`}>{(close) => <>
        <Item icon="again" disabled={busy} onClick={() => { close(); act(indexWorkspace(one.workspace, true)); }}>Read everything new</Item>
        <Item icon="bin" danger onClick={() => { close(); toast(`Jarvis forgets what stands in ${baseName(one.workspace)}. The files stay.`, { undo: () => {}, after: () => act(forgetWorkspaceIndex(one.workspace)) }); }}>Forget what was read</Item></>}</MenuButton>}
    </div>
  );
}

export default function Projects({ onWorkIn }) {
  const { folders, problem } = useHis(); const [read, setRead] = useState(null); const [gone, setGone] = useState([]); const [say, setSay] = useState('');
  const look = useCallback(() => listWorkspaceIndex().then((d) => setRead(d.workspaces), () => setRead([])), []);
  useEffect(() => { loadFolders(); look(); }, [look]);
  const busy = read?.some((w) => w.active); useEffect(() => { const t = setInterval(look, busy ? 2000 : 15000); return () => clearInterval(t); }, [busy, look]);
  const choose = async () => { const r = window.desktop?.chooseFolder ? await addFolder() : IN_APP; setSay(r === 'ok' || r === 'closed' ? '' : r); };
  const forget = (f) => { setGone((g) => [...g, f.path]); const back = () => setGone((g) => g.filter((p) => p !== f.path)); toast(`${f.name} is off the list. The folder itself stays.`, { undo: back, after: () => forgetFolder(f.path).then(back) }); };
  const list = folders.filter((f) => !gone.includes(f.path));
  return (
    <div className="stage"><div className="page">
      <h1>Projects</h1><p className="lead">Any folder on this PC can be a project. Jarvis works inside it and remembers it.</p>
      <button type="button" className="btn go" onClick={choose}><Icon name="folder" />Choose a folder</button>
      {(say || problem) && <p role="alert" className="empty">{say || problem}</p>}
      {list.map((f) => (
        <div key={f.path} className="line" data-testid="folder-row">
          <Icon name="folder" />
          <div><b>{f.name}</b><small style={{ wordBreak: 'break-all' }}>{f.there === false ? 'Not there any more: ' : ''}{f.path}{f.may === 'read' ? ', only reading' : ''}</small></div>
          <button type="button" className={`ic ${f.pinned ? 'on' : ''}`} aria-pressed={f.pinned} aria-label={f.pinned ? `Take ${f.name} out of the sidebar` : `Keep ${f.name} in the sidebar`} title={f.pinned ? 'In the sidebar' : 'Keep in the sidebar'} onClick={() => pinFolder(f.path, !f.pinned)}><Icon name="pin" /></button>
          <button type="button" className="ic" aria-label={`Take ${f.name} off the list`} title="Take off the list" onClick={() => forget(f)}><Icon name="x" /></button>
          <button type="button" className="btn" disabled={f.there === false} onClick={() => onWorkIn(f)}>Use</button>
        </div>
      ))}
      {!list.length && <p className="empty">No folder yet. Choose one, or just name it in a chat: “fix the README in my project folder”.</p>}
      {read?.length > 0 && <><h3>Folders Jarvis can search by meaning</h3>{read.map((w) => <Index key={w.workspace} one={w} onChanged={look} />)}</>}
    </div></div>
  );
}
