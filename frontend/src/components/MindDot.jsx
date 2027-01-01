// MASTER I 1B.11: the chip in the message box has the colour of whoever thinks: accent = this laptop, violet = a free brain online, gold = a service he
// connected. A click opens the four modes.
import { useEffect } from 'react';
import { loadBrain, saveBrain, useBrain } from '../lib/brain.js';
import { firstLayer } from '../lib/brainView.js';
import { MenuButton } from '../look/parts.jsx';

const COLOURS = { 1: 'var(--acc)', 2: 'var(--layer2)', 3: 'var(--layer3)' };
const MEANS = { smart: 1, offline: 1, free: 2, online: 3 }; // the colours in the menu; the dot itself shows who would really be asked now
export const layerColour = (layer) => COLOURS[layer] ?? COLOURS[1];

// busy: an answer is being made; layer: who is at work on it, when the server said so
export default function MindDot({ busy = false, layer: atWork = null }) {
  const { data, problem } = useBrain();
  useEffect(() => { loadBrain(); }, []);
  if (!data) return null;
  const mode = data.modes.find((m) => m.id === data.mode);
  const layer = (busy && atWork) || firstLayer(data);
  const who = { 1: 'Ollama on this laptop', 2: 'a free brain on the internet', 3: 'a service you connected' }[layer];
  return (
    <MenuButton className="chip set firm" wide label={`Who thinks: ${mode.name}. ${busy ? 'Now' : 'First'}: ${who}`} title={`${mode.name}: ${mode.does}`} data-testid="mind"
      words={<><i aria-hidden="true" className="dot" style={{ '--mind': layerColour(layer) }} /><span>{mode.name}</span></>}>
      {(close) => <>
        {data.modes.map((m) => {
          const blocked = data.cloud === false && m.id !== 'offline';
          return (
            <button key={m.id} type="button" role="menuitemradio" aria-checked={m.id === data.mode} disabled={blocked} className={`it two ${m.id === data.mode ? 'sel' : ''}`} data-first={m.id === data.mode ? '' : undefined}
              title={blocked ? 'Big brains on the internet are switched off in Settings, Brain' : undefined} onClick={async () => { if (await saveBrain({ mode: m.id })) close(); }}>
              <i aria-hidden="true" className="dot" style={{ '--mind': layerColour(MEANS[m.id]) }} /><span>{m.name}</span><small>{m.does}</small>
            </button>
          );
        })}
        {problem && <p role="alert" className="hint bad-word">{problem}</p>}
      </>}
    </MenuButton>
  );
}
