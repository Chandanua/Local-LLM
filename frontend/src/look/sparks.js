// The click effect: a ring and a few sparks. Only transform and opacity move.
import { calm, getLook } from './look.js';
import { sfx } from './sound.js';

const between = (a, b) => a + Math.random() * (b - a);
export function sparks(x, y, n = 11, far = 44, big = 1) {
  if (!getLook().sparks || calm()) return;
  const f = document.createElement('div'); f.className = 'fx'; f.style.transform = `translate(${x}px,${y}px)`;
  const add = (kind, style, frames, o) => { const i = document.createElement('i'); i.className = kind; i.style.cssText = style; f.append(i); i.animate(frames, { easing: 'cubic-bezier(.12,.75,.3,1)', fill: 'both', ...o }); };
  add('ring', '', [{ transform: 'scale(.12)', opacity: 1 }, { opacity: 1, offset: 0.4 }, { transform: `scale(${1.35 * big})`, opacity: 0 }], { duration: 400 });
  if (big === 1) add('ring', 'border-width:1px', [{ transform: 'scale(.1)', opacity: 0.7 }, { transform: 'scale(2)', opacity: 0 }], { duration: 420, delay: 50 });
  add('', 'width:16px;height:16px;margin:-8px;border-radius:50%', [{ transform: 'scale(1)', opacity: 0.75 }, { transform: 'scale(2.1)', opacity: 0 }], { duration: 240 });
  const a0 = between(0, 6);
  for (let i = 0; i < n; i += 1) {
    const a = a0 + (i / n) * 6.283; const d = far * between(0.65, 1.25);
    add('', `width:${between(8, 15)}px;height:2.5px;margin:-1.25px 0;transform-origin:0 50%`, [{ transform: `rotate(${a}rad) translateX(9px) scaleX(1)`, opacity: 1 }, { opacity: 1, offset: 0.55 }, { transform: `rotate(${a}rad) translateX(${d}px) scaleX(.3)`, opacity: 0 }], { duration: between(300, 420) });
  }
  (document.querySelector('dialog[open]') || document.body).append(f); setTimeout(() => f.remove(), 520);
}
export function startSparks() {
  const down = (e) => {
    const b = e.target.closest?.('button,summary,input,select,a'); sparks(e.clientX, e.clientY, b ? 11 : 5, b ? 44 : 24, b ? 1 : 0.6);
    if (b && !b.disabled && !b.matches('.sw,.send,[data-quiet]')) sfx('tap');
  };
  window.addEventListener('pointerdown', down); return () => window.removeEventListener('pointerdown', down);
}
