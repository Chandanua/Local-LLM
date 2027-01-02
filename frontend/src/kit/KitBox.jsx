// Kit in a small box on the page, the same Kit as on the desktop: to try his size and what he does without leaving the settings.
import { useEffect, useRef } from 'react';
import { calm, getLook } from '../look/look.js';
import { sfx } from '../look/sound.js';
import { furOf } from './fur.js';
import { boxOf, createKit } from './kit.js';

export default function KitBox() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current; const room = canvas.parentElement; const ctx = canvas.getContext('2d'); const dots = window.devicePixelRatio || 1;
    let frame = 0; let timer = 0; let last = performance.now(); let mouse = { x: 0, y: 0 }; let box = null; let was = null; let set = null;
    const world = () => ({ x0: 0, x1: room.clientWidth, y0: -140, y1: room.clientHeight - 10, ledges: [], busy: [], mouse, idle: 0 }); // he falls in from above
    const read = () => { const l = getLook(); set = { size: l.kitSize, speed: l.speed, does: calm() ? 'Stay' : l.does, glow: window.getComputedStyle(room).getPropertyValue('--acc').trim() }; };
    read();
    const kit = createKit({ fur: furOf(room), world, set: () => set, say: () => {}, sound: sfx });
    const inRoom = (e) => { const r = room.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const step = () => {
      frame = 0; read(); if (was !== set.size) { was = set.size; box = boxOf(was); canvas.width = Math.round(box.w * dots); canvas.height = Math.round(box.h * dots); canvas.style.width = `${box.w}px`; canvas.style.height = `${box.h}px`; }
      const now = performance.now(); for (let left = Math.min((now - last) / 1000, 0.25); left > 0.0005; left -= 0.02) kit.step(Math.min(left, 0.02)); last = now;
      canvas.style.transform = `translate(${Math.round(kit.K.x) - box.x}px,${Math.round(kit.K.y) - box.y}px)`; kit.draw(ctx, dots);
      const wait = kit.pace(); if (wait) timer = setTimeout(() => { timer = 0; frame = requestAnimationFrame(step); }, wait - 8); else frame = requestAnimationFrame(step);
    };
    const wake = () => { clearTimeout(timer); timer = 0; if (!frame && !document.hidden) frame = requestAnimationFrame(step); };
    const move = (e) => { const [x, y] = inRoom(e); mouse = { x, y }; if (kit.K.hold) { kit.move(x, y); wake(); } else canvas.style.cursor = kit.hit(x, y) ? 'grab' : ''; };
    const down = (e) => { const [x, y] = inRoom(e); if (e.button === 0 && kit.hit(x, y)) { room.setPointerCapture(e.pointerId); kit.down(x, y); wake(); } };
    const up = (e) => { if (kit.K.hold) { kit.up(...inRoom(e)); wake(); } };
    const hidden = () => { if (document.hidden) { cancelAnimationFrame(frame); clearTimeout(timer); frame = 0; } else { last = performance.now(); wake(); } };
    const painted = () => { read(); kit.does(set.does); wake(); };
    const all = [[room, 'pointermove', move], [room, 'pointerdown', down], [room, 'pointerup', up], [room, 'pointercancel', up], [document, 'visibilitychange', hidden], [window, 'jarvis:painted', painted]];
    for (const [el, name, fn] of all) el.addEventListener(name, fn);
    wake();
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); for (const [el, name, fn] of all) el.removeEventListener(name, fn); };
  }, []);
  return <div className="kitbox" aria-hidden="true"><canvas ref={ref} /></div>;
}
