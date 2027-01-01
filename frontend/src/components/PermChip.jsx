// What Jarvis may do, as a chip: only there when it is not simply Free, or while a free hour runs. A click opens Control.
import { useEffect, useState } from 'react';
import { chipText } from '../lib/control.js';
import { Icon } from '../look/icons.jsx';

export default function PermChip({ onOpen }) {
  const [view, setView] = useState(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let live = true;
    const load = (e) => { if (e?.detail?.lines) { setView(e.detail); return; } fetch('/api/control').then((r) => (r.ok ? r.json() : null)).then((v) => { if (live && v) setView(v); }).catch(() => {}); };
    load(); window.addEventListener('focus', load); window.addEventListener('jarvis:control', load);
    return () => { live = false; window.removeEventListener('focus', load); window.removeEventListener('jarvis:control', load); };
  }, []);
  const until = view?.until;
  useEffect(() => { if (!until) return undefined; const t = setInterval(() => { setNow(Date.now()); if (Date.now() >= until) window.dispatchEvent(new window.Event('jarvis:control')); }, 1000); return () => clearInterval(t); }, [until]);
  const words = chipText(view, now); if (!words) return null;
  const says = `What Jarvis may do: ${words}`;
  return <button type="button" className="chip set opt-chip" aria-label={says} title={onOpen ? `${says}. Open Control` : `${says}. Open the main window to change it`} disabled={!onOpen} onClick={onOpen} data-testid="perm"><Icon name="shield" /><span>{words}</span></button>;
}
