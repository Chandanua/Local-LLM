// The files of a job under its answer (4.7). A click shows the file in the panel beside the chat.
import { useEffect } from 'react';
import { Icon } from '../look/icons.jsx';
import { needMade, showMade, useMade } from '../lib/made.js';

const MOST = 6; const PICTURE = /\.(?:png|jpe?g|webp|gif|bmp|svg)$/i;
export default function FileChips({ runId }) {
  const { made, shown } = useMade(); const files = made?.find((m) => m.id === runId)?.files.filter((f) => f.there) ?? [];
  useEffect(() => { needMade(runId); }, [runId]);
  if (!files.length) return null;
  return (
    <div className="files made" data-testid="file-chips">
      {files.slice(0, MOST).map((f) => <button key={f.path} type="button" aria-pressed={shown?.path === f.path} title={f.path} onClick={() => showMade(shown?.path === f.path ? null : f)}><Icon name={PICTURE.test(f.name) ? 'image' : 'file'} /><span>{f.name}</span></button>)}
      {files.length > MOST && <span>and {files.length - MOST} more in the Library</span>}
    </div>
  );
}
