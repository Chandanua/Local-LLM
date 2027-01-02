// Kit on the desktop: show him, what he does, how big he is. The same choices are in his own menu (right-click him) and in the tray.
import KitBox from '../kit/KitBox.jsx';
import { desktopBridge } from '../lib/desktop.js';
import { changeLook, useLook } from '../look/look.js';
import { DOES } from '../look/options.js';
import { Opt, Seg, Switch } from '../look/parts.jsx';
import { Range } from './bits.jsx';

export default function Kit() {
  const look = useLook(); const name = look.pet || 'Kit';
  return (
    <>
      <p className="lead">{desktopBridge() ? `${name} lives on your desktop. Click to pet, drag to carry, let go fast to throw.` : `${name} lives on your desktop when Jarvis runs as an app. Here you can try him.`}</p>
      <KitBox />
      <Opt name={`Show ${name}`} small="Hides by itself in full-screen games and videos"><Switch label={`Show ${name}`} on={look.kit} onChange={(kit) => changeLook({ kit })} /></Opt>
      <Opt name={`What ${name} does`} small={`Right-click ${name} for the same choices. With Stay he keeps the place you drag him to, even in the air.`}><Seg label={`What ${name} does`} value={look.does} options={DOES} disabled={!look.kit} onChange={(does) => changeLook({ does })} /></Opt>
      <Opt name="Size"><Range name="kitSize" label={`Size of ${name}`} step="0.1" words={(v) => `${Math.round(v * 100)}%`} /></Opt>
      <h3 className="part">What he shows</h3>
      <ul>
        <li className="opt"><div>Jarvis has a question for you</div></li>
        <li className="opt"><div>Jarvis listens, or works on something</div></li>
        <li className="opt"><div>Something is done, or did not work</div></li>
      </ul>
    </>
  );
}
