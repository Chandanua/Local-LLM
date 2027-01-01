// One ribbon of light. Knot = resting, ring = listening, tight and fast = thinking, waves = speaking. Its colour says who thinks.
import React, { useEffect, useRef } from 'react';
import { calm, getLook, token } from './look.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)); const mix = (a, b, k) => a + (b - a) * k;
const MODES = { idle: [0.46, 0.22, 0], listen: [0.03, 0.5, 0.15], think: [0.58, 2.7, 0.02], speak: [0.2, 0.6, 0.17], bad: [0.3, 0.2, 0.05] };
const COLOUR = { 1: '--acc', 2: '--layer2', 3: '--layer3', bad: '--alert' };
const cores = new Set(); let frame = 0; let last = 0; let touched = performance.now();
// it rests when nobody looks: hidden page, or half a minute without mouse and keys
const REST_MS = 30000;
function loop(now) {
  frame = 0; const dt = Math.min(0.05, (now - last) / 1000); const quiet = now - touched > REST_MS; let more = false;
  if (now - last >= (quiet ? 0 : 15)) { last = now; for (const c of cores) if (c.live && (c.mode !== 'idle' || !quiet)) { c.draw(dt); more = true; } } else more = true;
  if (more && !document.hidden && !calm()) frame = requestAnimationFrame(loop);
}
const wake = () => { if (!frame && cores.size && !document.hidden && !calm()) { last = performance.now(); frame = requestAnimationFrame(loop); } };
for (const e of ['pointermove', 'keydown', 'pointerdown', 'focus']) window.addEventListener(e, () => { touched = performance.now(); wake(); }, { passive: true });
document.addEventListener('visibilitychange', wake);
window.addEventListener('jarvis:painted', () => { for (const c of cores) { c.ink = null; c.draw(0); } wake(); });

class Ribbon {
  constructor(canvas, strands) { Object.assign(this, { cv: canvas, c: canvas.getContext('2d'), n: strands, mode: 'idle', layer: 1, k: 0.44, sp: 0.35, am: 0, a: Math.random() * 6, t: Math.random() * 9, ink: null, live: true }); }
  draw(dt) {
    const d = Math.min(2, window.devicePixelRatio || 1); const w = Math.floor((this.cv.clientWidth || 30) * d); if (this.cv.width !== w) { this.cv.width = w; this.cv.height = w; }
    const c = this.c; const W = w; if (!W) return; const { speed, glow, skin } = getLook(); const M = MODES[this.mode]; const e = 1 - Math.exp(-dt * 6);
    this.k = mix(this.k, M[0], e); this.sp = mix(this.sp, M[1], e); this.am = mix(this.am, M[2], e); this.a += dt * this.sp * speed; this.t += dt * speed; c.clearRect(0, 0, W, W);
    this.ink ??= { col: token(this.mode === 'bad' ? COLOUR.bad : COLOUR[this.layer]), mid: token('--spark') };
    const small = W < 100; const day = skin === 'paper'; const N = small ? 96 : 216; const step = small ? 4 : 3; const t = this.t;
    const ax = Math.sin(t * 0.37) * 0.5; const ay = Math.cos(t * 0.29) * 0.5; const cx = Math.cos(ax); const sx = Math.sin(ax); const cy = Math.cos(ay); const sy = Math.sin(ay);
    const z0 = W * 0.305; const v = t * 5.2; const beat = 0.65 + 0.35 * Math.sin(t * 2.3) * Math.sin(t * 5.1 + 1); const mid = this.n >> 1;
    c.globalCompositeOperation = day ? 'source-over' : 'lighter'; c.lineCap = 'butt'; c.lineJoin = 'round';
    for (let s = 0; s < this.n; s += 1) {
      const f = (s - mid) * 0.115; const p = [];
      for (let i = 0; i <= N; i += 1) {
        const h = (i / N) * 6.283185; const q = 3 * h + f + t * 0.2; const wave = this.am * beat * (Math.sin(h * 10 + v + s * 0.45) * 0.55 + Math.sin(h * 6 - v * 1.4 + s) * 0.45);
        const r = 1 + this.k * Math.cos(q) + wave; const g = 2 * h + this.a; const x = r * Math.cos(g); const y = r * Math.sin(g); const z = this.k * Math.sin(q) * 1.15 + wave * 0.4;
        const y1 = y * cx - z * sx; const z1 = z * cx + y * sx; const x1 = x * cy + z1 * sy; const z2 = z1 * cy - x * sy; const o = 5 / (5 - z2); p.push(W / 2 + x1 * z0 * o, W / 2 + y1 * z0 * o, z2);
      }
      for (let i = 0; i < N; i += step) {
        const near = clamp((p[i * 3 + 2] + 1.1) / 2.2, 0, 1); const white = !day && s === mid && near > 0.35;
        c.beginPath(); c.moveTo(p[i * 3], p[i * 3 + 1]); for (let j = i + 1; j <= Math.min(N, i + step); j += 1) c.lineTo(p[j * 3], p[j * 3 + 1]);
        c.strokeStyle = white ? this.ink.mid : this.ink.col; c.globalAlpha = clamp((small ? 0.45 + near * 0.55 : (day ? 0.3 : 0.13) + near * near * (day ? 0.7 : 0.75)) * glow, 0, 1);
        c.lineWidth = small ? W * (0.022 + near * 0.034) : W * (0.0035 + near * 0.0085); c.stroke();
        if (!day && s === mid && !small) { c.strokeStyle = this.ink.col; c.globalAlpha = clamp(0.09 * near * glow, 0, 1); c.lineWidth = W * 0.05; c.stroke(); }
      }
    }
    c.globalAlpha = 1;
  }
}

// live = it moves; a finished answer keeps a still one.
export default function Core({ size = 30, strands = 5, mode = 'idle', layer = 1, live = true, className = '', ...rest }) {
  const canvas = useRef(null); const core = useRef(null);
  useEffect(() => { const c = new Ribbon(canvas.current, strands); core.current = c; cores.add(c); c.draw(0); return () => { cores.delete(c); }; }, [strands]);
  useEffect(() => { const c = core.current; Object.assign(c, { mode, layer: COLOUR[layer] ? layer : 1, live, ink: null }); if (!live || calm()) { const M = MODES[mode]; [c.k, c.sp, c.am] = M; c.draw(0); } else { touched = performance.now(); wake(); } }, [mode, layer, live]);
  return <canvas ref={canvas} aria-hidden="true" className={className} style={{ width: size, height: size }} {...rest} />;
}
