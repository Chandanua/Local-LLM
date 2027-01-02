// Part 7: a look from a picture or a web page. The picture is counted here and stays here; only the list of its colours goes to Jarvis on this PC.
import { useRef, useState } from 'react';
import { call } from '../lib/store.js';
import { changeLook, useLook } from '../look/look.js';
import { Opt, toast } from '../look/parts.jsx';

/* global createImageBitmap */
const SIDE = 64; // 64 x 64 points are enough to see the colours of a picture
async function coloursOfPicture(file) {
  const picture = await createImageBitmap(file, { resizeWidth: SIDE, resizeHeight: SIDE, resizeQuality: 'medium' });
  const draw = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }).getContext('2d', { willReadFrequently: true });
  draw.drawImage(picture, 0, 0); picture.close();
  const { data } = draw.getImageData(0, 0, SIDE, SIDE); const count = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue; // see-through
    const hex = `#${[data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`; count.set(hex, (count.get(hex) ?? 0) + 1);
  }
  return [...count];
}

export default function LookFrom() {
  const look = useLook(); const file = useRef(null); const [address, setAddress] = useState(''); const [busy, setBusy] = useState(''); const [problem, setProblem] = useState(null); const [colours, setColours] = useState([]);
  const take = async (from, ask, text) => {
    const was = { ...look }; delete was.looks; setBusy(from); setProblem(null);
    try {
      const got = await call('/api/settings/look/from', 'POST', await ask());
      changeLook(got.patch); setColours(got.colours); toast(text(got), { undo: () => { changeLook(was); setColours([]); } });
    } catch (error) { setProblem({ from, text: error.message }); } finally { setBusy(''); }
  };
  const picture = (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    take('picture', async () => {
      const list = await coloursOfPicture(f).catch(() => { throw new Error('I cannot open this picture. A PNG or JPG works'); });
      if (!list.length) throw new Error('This picture is empty'); return { colours: list };
    }, () => 'The colours of the picture are on');
  };
  const page = (e) => { e.preventDefault(); if (address.trim() && !busy) take('page', async () => ({ url: address.trim() }), (got) => `The colours of ${got.site} are on`); };
  const wrong = (from) => problem?.from === from && <p className="bad-word" role="alert">{problem.text}.</p>;
  return (
    <>
      <Opt name="From a picture" small="Jarvis takes the colours of it. The picture stays on this PC">
        <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => file.current.click()}>{busy === 'picture' ? 'Looking…' : 'Choose a picture'}</button><input ref={file} type="file" accept="image/*" hidden aria-label="A picture for the colours" onChange={picture} />
      </Opt>
      {wrong('picture')}
      <form className="form" onSubmit={page}><input className="txt" aria-label="Address of a web page for the colours" placeholder="Or a web page, like python.org" maxLength={500} value={address} onChange={(e) => setAddress(e.target.value)} /><button type="submit" className="btn" disabled={Boolean(busy)}>{busy === 'page' ? 'Looking…' : 'Take its colours'}</button></form>
      {wrong('page')}
      {colours.length > 1 && (
        <Opt name="The colours I found" small="Click another one to make it the main colour">
          <div className="row" role="group" aria-label="The colours I found">{colours.map((hex) => <button key={hex} type="button" className={`swatch ${look.own === hex ? 'on' : ''}`} style={{ background: hex }} aria-label={`Main colour ${hex}`} aria-pressed={look.own === hex} title={hex} onClick={() => changeLook({ own: hex })} />)}</div>
        </Opt>
      )}
    </>
  );
}
