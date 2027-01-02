// Part 7, help with selected text: the small window of the desktop app (?help=1). It shows what he marked, four buttons, and the answer with a Copy button.
import { useEffect, useRef, useState } from 'react';
import { desktopBridge } from '../lib/desktop.js';
import { call } from '../lib/store.js';
import { loadLook } from '../look/look.js';

const WHAT = { explain: 'Explain', translate: 'Translate', shorten: 'Shorten', answer: 'Answer' };
const mostlyLatin = (t) => { const all = t.match(/\p{L}/gu) ?? []; return !all.length || all.filter((c) => /\p{Script=Latin}/u.test(c)).length * 2 > all.length; };
const kept = () => { try { return window.localStorage.getItem('jarvis-help-to') || 'Hindi'; } catch { return 'Hindi'; } };

export default function Help() {
  const [now, setNow] = useState(null); const [what, setWhat] = useState(''); const [out, setOut] = useState(null); const [languages, setLanguages] = useState(['English', 'Hindi']); const [to, setTo] = useState('English'); const [copied, setCopied] = useState(false); const run = useRef(null); const first = useRef(null);
  useEffect(() => {
    const d = desktopBridge(); let n = 0; const take = (m) => { if (!m || m.n <= n) return; n = m.n; run.current?.abort(); setNow(m); setWhat(''); setOut(null); setCopied(false); setTo(mostlyLatin(m.text) ? kept() : 'English'); };
    const stop = () => { run.current?.abort(); setOut(null); setWhat(''); };
    loadLook(); d?.onHelp?.(take); d?.helpNow?.().then(take, () => {}); call('/api/help').then((r) => setLanguages(r.languages), () => {}); window.addEventListener('jarvis:stop-everything', stop); return () => { window.removeEventListener('jarvis:stop-everything', stop); run.current?.abort(); };
  }, []);
  useEffect(() => { first.current?.focus(); }, [now?.n]);
  const ask = async (w, lang = to) => {
    run.current?.abort(); const mine = new AbortController(); run.current = mine; setWhat(w); setOut({ busy: true }); setCopied(false);
    try { const got = await call('/api/help', 'POST', { what: w, text: now.text, to: lang }, { signal: mine.signal }); if (run.current === mine) setOut(got); } catch (e) { if (run.current === mine && !mine.signal.aborted) setOut({ problem: e.message }); }
  };
  const into = (lang) => { setTo(lang); if (lang !== 'English') try { window.localStorage.setItem('jarvis-help-to', lang); } catch { /* only for this time */ } ask('translate', lang); };
  const copy = (text) => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setOut((o) => ({ ...o, problem: 'Windows did not let me copy it.' })));
  if (!now) return <main className="helpwin" />;
  return (
    <main className="helpwin">
      <header><b>{now.lost ? 'Your words' : 'Selected text'}</b><span className="sp" /><kbd>Esc</kbd></header>
      {now.why && <p role="alert" className={now.text ? 'hint' : 'empty'}>{now.why}</p>}
      {now.text && <blockquote>{now.text}</blockquote>}
      {now.text && now.lost && <div className="row"><button ref={first} type="button" className="btn go" onClick={() => copy(now.text)}>{copied ? 'Copied' : 'Copy'}</button></div>}
      {now.text && !now.lost && <div className="row" role="group" aria-label="What shall I do?">{Object.entries(WHAT).map(([id, name], i) => <button key={id} ref={i ? null : first} type="button" className="btn" aria-pressed={what === id} onClick={() => ask(id)}>{name}</button>)}</div>}
      {out && (
        <section aria-live="polite">
          {what === 'translate' && <label className="into">Into <select className="txt" value={to} onChange={(e) => into(e.target.value)}>{languages.map((l) => <option key={l}>{l}</option>)}</select></label>}
          {out.busy && <p className="soft wait">One moment</p>}{out.problem && <p role="alert" className="bad-word">{out.problem}</p>}
          {out.text && <p className="answer">{out.text}</p>}{out.note && <p className="hint">{out.note}</p>}
          {out.text && <div className="row"><button type="button" className="btn go" onClick={() => copy(out.text)}>{copied ? 'Copied' : 'Copy'}</button></div>}
        </section>
      )}
    </main>
  );
}
