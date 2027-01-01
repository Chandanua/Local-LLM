// 4.10 Library: everything Jarvis made or changed, by job. Open it, see where it lies, go to its chat, or take it back.
import { useEffect, useState } from 'react';
import { Icon } from '../look/icons.jsx';
import { toast } from '../look/parts.jsx';
import { loadMade, openMade, showMade, undoMade, useMade } from '../lib/made.js';

const PICTURE = /\.(?:png|jpe?g|webp|gif|bmp|svg)$/i;
const KIND = { new: 'made', changed: 'changed', renamed: 'renamed', moved: 'moved' };
const day = (at) => { const d = new Date(at); const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000); return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
const folderOf = (p) => p.replace(/[\\/][^\\/]+$/, '');

export default function Library({ onOpenChat }) {
  const { made, problem, shown } = useMade(); const [find, setFind] = useState(''); const [more, setMore] = useState(40);
  useEffect(() => { loadMade(); }, []);
  const open = (path, folder) => openMade(path, folder).catch((e) => { toast(e.message); loadMade(); });
  const back = (job) => undoMade(job.id).then((r) => toast(r.reply), (e) => toast(e.message));
  const want = find.trim().toLowerCase();
  const rows = (made ?? []).flatMap((job) => job.files.map((f, i) => ({ ...f, job, first: i === 0 }))).filter((r) => !want || `${r.name} ${r.job.title}`.toLowerCase().includes(want));
  let last = '';
  return (
    <div className="stage"><div className="page">
      <h1>Library</h1><p className="lead">Everything Jarvis made for you or changed, newest first. Undo takes back the whole job.</p>
      {made?.length > 0 && <input className="txt wide" type="search" placeholder="Find a file" aria-label="Find a file" value={find} onChange={(e) => setFind(e.target.value)} />}
      {problem && <p role="alert" className="empty">{problem}</p>}
      {made && !rows.length && !problem && <p className="empty">{want ? 'Nothing with these words.' : 'Nothing yet. Ask for a letter, a table or a picture, and it will stand here.'}</p>}
      {rows.slice(0, more).map((r) => {
        const d = day(r.job.at); const head = d !== last; last = d; const undone = r.job.state !== 'done';
        return (
          <div key={`${r.job.id} ${r.path}`}>
            {head && <h3>{d}</h3>}
            <div className="line" data-testid="library-row">
              <Icon name={PICTURE.test(r.name) ? 'image' : 'file'} />
              <div><b style={{ wordBreak: 'break-word' }}>{r.there ? <button type="button" className="plain" title="Show it beside this page" aria-pressed={shown?.path === r.path} onClick={() => showMade(shown?.path === r.path ? null : r)}>{r.name}</button> : r.name}</b><small style={{ wordBreak: 'break-all' }}>{undone ? 'Taken back' : r.there ? `${KIND[r.kind] ?? 'made'} in ${folderOf(r.path)}` : 'Not there any more'}</small></div>
              {r.job.chatId && <button type="button" className="ic" aria-label={`Show the chat of ${r.name}`} title="Show the chat" onClick={() => onOpenChat(r.job.chatId)}><Icon name="chat" /></button>}
              {r.there && <button type="button" className="ic" aria-label={`Show ${r.name} in its folder`} title="Show in its folder" onClick={() => open(r.path, true)}><Icon name="folder" /></button>}
              {!undone && r.first && <button type="button" className="ic" aria-label={`Undo the job that made ${r.name}`} title="Undo this job" onClick={() => back(r.job)}><Icon name="undo" /></button>}
              {r.there && <button type="button" className="btn" onClick={() => open(r.path, false)}>Open</button>}
            </div>
          </div>
        );
      })}
      {rows.length > more && <button type="button" className="btn" style={{ marginTop: 16 }} onClick={() => setMore(more + 40)}>Show more</button>}
    </div></div>
  );
}
