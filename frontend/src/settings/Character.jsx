// MASTER I 1B.12: how he talks. The facts never change.
import { useEffect } from 'react';
import { loadCharacter, saveCharacter, useCharacter } from '../lib/character.js';
import { Opt, Seg, Switch } from '../look/parts.jsx';

const PLAIN = ['you are sad, stressed or unwell', 'something is lost, broken or costs money', 'he writes a letter, a mail or a file for somebody else', 'he asks you Yes or No'];

export default function Character() {
  const { data, problem } = useCharacter();
  useEffect(() => { loadCharacter(); }, []);
  const now = data?.levels.find((l) => l.id === data.level);
  return (
    <>
      <p className="lead">Useful first, funny second. The facts never change, only the tone.</p>
      {problem && <p role="alert" className="bad-word">{problem}</p>}
      {data && (
        <>
          <Opt name="Spice" small="Or just say “be serious” or “roast me”"><Seg label="Spice" value={data.level} options={Object.fromEntries(data.levels.map((l) => [l.id, l.name]))} onChange={(level) => saveCharacter({ level })} /></Opt>
          <p className="quote" data-testid="character-sample">{now?.sample}</p>
          <Opt name="Jokes about me too" small="Your open tabs, your sleep, your file names"><Switch label="Jokes about me too" on={data.aboutMe} onChange={(aboutMe) => saveCharacter({ aboutMe })} /></Opt>
          <Opt name="A little Kannada or Hindi" small="In writing, now and then"><Switch label="A little Kannada or Hindi" on={data.local} onChange={(local) => saveCharacter({ local })} /></Opt>
          <h3 className="part">He stops joking by himself when</h3>
          <ul>{PLAIN.map((t) => <li key={t} className="opt"><div>{t}</div></li>)}</ul>
        </>
      )}
    </>
  );
}
