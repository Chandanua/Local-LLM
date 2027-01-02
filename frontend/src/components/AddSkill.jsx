// A skill from somebody else: one file (.zip, .skill) or a folder. The backend reads and judges it, this only carries it there.
import { useRef, useState } from 'react';
import { readApiError } from '../lib/apiError.js';

const TOO_BIG = 'That is too big for a skill: at most 200 files, 5 MB for one and 20 MB together.'; // (the same words and numbers as backend/src/teach/zip.js)
const MB = 1024 * 1024;
const JUNK = /(?:^|\/)(?:\.git|node_modules|__pycache__|__MACOSX|\.venv)\/|(?:^|\/)(?:\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

// onAdded(out): the new state of the page, as the backend gives it
export default function AddSkill({ onAdded }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // { reply, undo }
  const [problem, setProblem] = useState('');
  const file = useRef(null); const folder = useRef(null);
  const ask = async (url, options) => {
    let res; try { res = await fetch(url, options); } catch { throw new Error('The backend did not answer.'); }
    if (!res.ok) throw new Error((await readApiError(res)).message);
    return res.json();
  };
  const work = async (job) => { setBusy(true); setProblem(''); setDone(null); try { await job(); } catch (err) { setProblem(err.message); } finally { setBusy(false); } };
  const send = (event, whole) => {
    const name = (f) => f.webkitRelativePath || f.name;
    const files = [...event.target.files].filter((f) => !whole || !JUNK.test(name(f))); event.target.value = ''; // the same file can be chosen again
    if (!files.length) return undefined;
    if (files.length > 200 || files.some((f) => f.size > (whole ? 5 : 20) * MB) || files.reduce((n, f) => n + f.size, 0) > 20 * MB) { setDone(null); setProblem(TOO_BIG); return undefined; }
    return work(async () => {
      const form = new FormData(); if (whole) form.append('names', JSON.stringify(files.map(name))); files.forEach((f) => form.append('files', f));
      const out = await ask('/api/skills', { method: 'POST', body: form });
      setDone({ reply: out.reply.replace(/\s*Say “undo” to take it back\./, ''), undo: out.undo }); onAdded(out);
    });
  };
  const back = () => work(async () => { onAdded(await ask('/api/taught/undo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ undo: done.undo }) })); setDone({ reply: 'Taken back.', undo: null }); });
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={busy} onClick={() => file.current.click()}>Add a skill</button>
        <button type="button" className="btn" disabled={busy} onClick={() => folder.current.click()}>From a folder</button>
        <span className="hint">A .zip or .skill file from somebody else. He looks at all of it before he keeps it.</span>
        <input ref={file} type="file" hidden accept=".zip,.skill" aria-label="A skill as one file" onChange={(e) => send(e, false)} />
        <input ref={folder} type="file" hidden webkitdirectory="" aria-label="A skill as a folder" onChange={(e) => send(e, true)} />
      </div>
      {busy && <p role="status" className="hint mt-2">Looking at it…</p>}
      {done && <div role="status" className="mt-2"><p className="said">{done.reply}</p>{done.undo && <button type="button" className="btn mt-2" disabled={busy} onClick={back}>Undo</button>}</div>}
      {problem && <p role="alert" className="bad-word mt-2">{problem}</p>}
    </div>
  );
}
