// P5.2: what gets spoken. cleanForSpeech() turns the written Markdown reply into plain words; createSentenceChunker() cuts a reply that
// arrives piece by piece into speakable parts so the first audio can start on the first finished sentence (book 8.11.3).
// The written reply and the spoken reply are the same message; only the rendering differs. Code is never read aloud.

const CODE_NOTE = 'Code block omitted.';

export function cleanForSpeech(md) {
  let t = String(md ?? '').replace(/\r\n?/g, '\n');
  t = t.replace(/```[\s\S]*?(```|$)/g, ` ${CODE_NOTE} `); // a fence that never closes is dropped to the end
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, ''); // images: nothing to say
  t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'); // links keep their label
  t = t.replace(/https?:\/\/[^\s)>\]]*[^\s)>\].,;:!?]/g, 'link'); // a bare address is not spelled out
  t = t.replace(/<\/?[a-zA-Z][^>]*>/g, ''); // html tags
  t = t.replace(/`([^`\n]*)`/g, '$1'); // inline code keeps its text
  t = t.replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, ''); // table rule rows and horizontal rules
  t = t.replace(/^\s*([-*_]\s*){3,}$/gm, '');
  t = t.replace(/^\s{0,3}#{1,6}\s+/gm, ''); // headings
  t = t.replace(/^\s{0,3}>\s?/gm, ''); // quotes
  t = t.replace(/^\s*([-*+]|\d+[.)])\s+/gm, ''); // list markers
  t = t.replace(/\|/g, ' '); // table cells
  t = t.replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/~~(.+?)~~/g, '$1').replace(/(?<![\w])_(.+?)_(?![\w])/g, '$1');
  t = t.replace(/[*`]+/g, '');
  return t.replace(/\s+/g, ' ').trim();
}

// Text -> pieces of at most `max` characters, cut at a sentence end if possible, else at a comma, else at a space (never inside a word).
export function splitLong(text, max = 350) {
  const out = [];
  let rest = String(text ?? '').trim();
  while (rest.length > max) {
    const head = rest.slice(0, max + 1);
    let cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
    if (cut < max * 0.4) cut = Math.max(cut, head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': '));
    if (cut < max * 0.4) cut = head.lastIndexOf(' ');
    if (cut <= 0) cut = max - 1; // one word longer than the limit: cut it
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

// firstMinChars: the first spoken piece may end earlier (at a comma too, after 24+ characters) so that sound starts sooner; 0 turns this off.
export function createSentenceChunker(emit, { minChars = 40, firstMinChars = 24, idleMs = 1200, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let buf = '';
  let spoken = false; // has anything been emitted for this reply yet
  let inCode = false;
  let timer = null;
  const say = (raw) => { const t = cleanForSpeech(raw); if (t) { spoken = true; emit(t); } };
  const SENT = /[.!?]["')\]]*\s(?=\S)/g; // a finished sentence, followed by more text
  const FIRST = /[.!?,;:]["')\]]*\s(?=\S)/g; // for the first piece a clause end counts as well

  // The first place to cut where what is spoken so far is at least minChars long (short sentences are joined).
  const findCut = (text) => {
    const early = !spoken && firstMinChars > 0;
    const min = early ? firstMinChars : minChars;
    const re = early ? FIRST : SENT;
    let best = -1;
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const end = m.index + m[0].length;
      if (cleanForSpeech(text.slice(0, end)).length >= min) { best = end; break; }
    }
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) {
      if (best >= 0 && i + 1 >= best) break;
      if (cleanForSpeech(text.slice(0, i)).length >= min) { best = i + 1; break; }
    }
    return best;
  };

  const run = () => {
    for (;;) {
      if (inCode) {
        const j = buf.indexOf('```');
        if (j < 0) { buf = buf.slice(-2); return; } // code is thrown away as it arrives; keep 2 characters in case the fence is split
        buf = buf.slice(j + 3);
        inCode = false;
        spoken = true;
        emit(CODE_NOTE);
        continue;
      }
      const f = buf.indexOf('```');
      if (f >= 0) { say(buf.slice(0, f)); buf = buf.slice(f + 3); inCode = true; continue; }
      const hold = /`{1,2}$/.exec(buf); // might be the start of a fence that is still arriving
      const cut = findCut(hold ? buf.slice(0, hold.index) : buf);
      if (cut < 0) return;
      say(buf.slice(0, cut));
      buf = buf.slice(cut);
    }
  };

  const onIdle = () => {
    timer = null;
    if (inCode) return; // never release code that is still arriving
    say(buf);
    buf = '';
  };
  const stopTimer = () => { if (timer != null) clearTimer(timer); timer = null; };

  return {
    push(delta) {
      buf += String(delta ?? '');
      run();
      stopTimer();
      timer = setTimer(onIdle, idleMs);
      timer?.unref?.();
    },
    end() {
      stopTimer();
      if (inCode) emit(CODE_NOTE);
      else say(buf);
      buf = '';
      inCode = false;
      spoken = false;
    },
    cancel() { // barge-in: drop whatever has not been spoken yet
      stopTimer();
      buf = '';
      inCode = false;
      spoken = false;
    },
  };
}
