// MASTER I 4.3 and 4.9: the theme, the colour and how much moves.
import { ACCENTS, MOTIONS, SKINS } from '../look/options.js';
import { changeLook, changeSkin, token, useLook } from '../look/look.js';
import { Opt, Seg } from '../look/parts.jsx';
import { Range } from './bits.jsx';

export default function Appearance() {
  const look = useLook();
  return (
    <>
      <p className="lead">The theme opens from where you click.</p>
      <div className="skins" role="radiogroup" aria-label="Theme">
        {Object.entries(SKINS).map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={look.skin === id} data-testid={`skin-${id}`} className={`skin ${look.skin === id ? 'on' : ''}`} onClick={(e) => changeSkin({ skin: id }, e)}><div data-skin={id}><i /><i /></div>{name}</button>)}
      </div>
      <Opt name="Accent" small="Buttons, light and the ribbon">
        <div className="row" role="radiogroup" aria-label="Accent">
          {Object.entries(ACCENTS).map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={!look.own && look.acc === id} aria-label={name} title={name} data-acc={id} className={`swatch ${!look.own && look.acc === id ? 'on' : ''}`} onClick={() => changeLook({ acc: id, own: null })} />)}
        </div>
      </Opt>
      <Opt name="A colour of your own" small={look.own ? 'In use. Pick one of the three above to leave it' : 'If words in it would be hard to read, it is made a little lighter or darker'}>
        <input type="color" className="hue" aria-label="A colour of your own" value={look.own || token('--acc')} onChange={(e) => changeLook({ own: e.target.value })} />
      </Opt>
      <Opt name="Motion" small="Soft is slower and smaller, Off keeps everything still"><Seg label="Motion" value={look.motion} options={MOTIONS} onChange={(motion) => changeLook({ motion })} /></Opt>
      <Opt name="Size of everything"><Range name="size" label="Size of everything" step={0.05} words={(v) => `${Math.round(v * 100)}%`} /></Opt>
    </>
  );
}
