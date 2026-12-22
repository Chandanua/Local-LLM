// MASTER I 1B.11: the dot in the message box has the colour of whoever thinks: accent = this laptop, violet = a free brain online, gold = a service he
// connected. A click opens the four modes.
import { useEffect, useRef, useState } from 'react';
import { loadBrain, saveBrain, useBrain } from '../lib/brain.js';
import { firstLayer } from '../lib/brainView.js';

const COLOURS = { 1: '#22d3ee', 2: '#a78bfa', 3: '#ffc857' };
const MEANS = { smart: 1, offline: 1, free: 2, online: 3 }; // the colours in the menu; the dot itself shows who would really be asked now
export const layerColour = (layer) => COLOURS[layer] ?? COLOURS[1];
const Dot = ({ layer, live }) => <i aria-hidden="true" className={`h-2 w-2 flex-shrink-0 rounded-full ${live ? 'animate-pulse' : ''}`} style={{ background: layerColour(layer), boxShadow: `0 0 8px ${layerColour(layer)}` }} />;

// busy: an answer is being made; layer: who is at work on it, when the server said so
export default function MindDot({ busy = false, layer: atWork = null }) {
  const { data, problem } = useBrain();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => { loadBrain(); }, []);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.current?.contains(e.target)) setOpen(false); };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', away);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', away); };
  }, [open]);
  if (!data) return null;
  const mode = data.modes.find((m) => m.id === data.mode);
  const layer = (busy && atWork) || firstLayer(data);
  const who = { 1: 'Ollama on this laptop', 2: 'a free brain on the internet', 3: 'a service you connected' }[layer];
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={`Who thinks: ${mode.name}. ${busy ? 'Now' : 'First'}: ${who}`} title={`${mode.name}: ${mode.does}`} className="flex items-center gap-2 rounded-xl border border-[#374151] bg-[#0f1419] px-2 py-1 text-xs text-[#e5e7eb] hover:border-[#22d3ee]">
        <Dot layer={layer} live={busy} />{mode.name}
      </button>
      {open && (
        <div role="menu" aria-label="Who thinks" className="absolute bottom-full left-0 z-20 mb-2 w-72 rounded-2xl border border-[#374151] bg-[#0a0e14] py-2 text-xs shadow-elevated">
          {data.modes.map((m) => {
            const blocked = data.cloud === false && m.id !== 'offline';
            return (
              <button key={m.id} type="button" role="menuitemradio" aria-checked={m.id === data.mode} disabled={blocked} title={blocked ? 'Big brains on the internet are switched off in Settings, Brain' : undefined} onClick={async () => { if (await saveBrain({ mode: m.id })) setOpen(false); }} className={`flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-[#1a1f27] disabled:opacity-40 ${m.id === data.mode ? 'text-[#22d3ee]' : 'text-[#e5e7eb]'}`}>
                <Dot layer={MEANS[m.id]} /><span className="w-14 font-medium">{m.name}</span><span className="text-[#9ca3af]">{m.does}</span>
              </button>
            );
          })}
          {problem && <p role="alert" className="px-4 py-1 text-[#fca5a5]">{problem}</p>}
        </div>
      )}
    </div>
  );
}
