// What Kit on the desktop shows of this window: a question, listening, working; done and failed are one moment. The desktop app puts the windows together
// (desktop/src/lib/kit.mjs). In a browser nothing of this happens.
import { useEffect } from 'react';
import { desktopBridge } from '../lib/desktop.js';

const reasons = new Map(); let was = null; let n = 0;
const send = (mood) => desktopBridge()?.kitState?.(mood);
function settle() { const all = [...reasons.values()]; const now = ['ask', 'listen', 'work'].find((m) => all.includes(m)) ?? null; if (now !== was) { was = now; send(now); } }

// As long as this part of the page is there and mood is set, Kit shows it.
export function useKit(mood) { useEffect(() => { if (!mood) return undefined; const id = n += 1; reasons.set(id, mood); settle(); return () => { reasons.delete(id); settle(); }; }, [mood]); }
// Done or failed: one moment. The app forgets what this window said before, so what still goes on is said again after it.
export function kitMoment(mood) { send(mood); was = null; setTimeout(settle, 3000); }
