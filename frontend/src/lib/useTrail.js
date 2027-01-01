// Back and forward between the places he was at: a page, or a chat.
import { useEffect, useState } from 'react';

const same = (a, b) => a.page === b.page && a.chat === b.chat;
export function step({ list, at }, by, there) { let i = at + by; while (list[i] && !there(list[i])) i += by; return list[i] ? i : -1; }

export function useTrail(page, chat, there, go) {
  const [trail, setTrail] = useState({ list: [], at: -1 });
  useEffect(() => {
    const now = { page, chat: page === 'chat' ? chat : null };
    setTrail((t) => (t.list[t.at] && same(t.list[t.at], now) ? t : { list: [...t.list.slice(0, t.at + 1), now].slice(-60), at: Math.min(t.at + 1, 59) }));
  }, [page, chat]);
  const move = (by) => () => { const i = step(trail, by, there); if (i < 0) return; setTrail((t) => ({ ...t, at: i })); go(trail.list[i]); };
  return { back: step(trail, -1, there) >= 0, fwd: step(trail, 1, there) >= 0, goBack: move(-1), goFwd: move(1) };
}
