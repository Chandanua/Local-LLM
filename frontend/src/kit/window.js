// MASTER I5: the page in Kit's own small window on the desktop. No React, no key, no request: it hears about the screen and the mouse from the desktop app (window.kit,
// desktop/src/kit-preload.cjs), moves and draws him with kit.js and says where he stands; the app moves the window there.
import './window.css';
import { inkOn, readable } from '../look/options.js';
import { setSource, sfx } from '../look/tones.js';
import { furOf } from './fur.js';
import { boxOf, createKit } from './kit.js';

const api = window.kit;
const root = document.documentElement; const canvas = document.getElementById('kit'); const bubble = document.getElementById('say'); const ctx = canvas.getContext('2d');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let look = null; let set = null; let world = null; let mouse = null; let area = null; let kit = null; let box = boxOf(1);
let shown = false; let last = 0; let frame = 0; let timer = 0; let over = false; let sent = ''; let pad = 'null'; let hush = 0; let wide = 0;

setSource(() => look ?? { sound: false });

// --- what he says: above his head, and never beyond the edge of the screen
function say(text, ms) { bubble.textContent = text; bubble.hidden = false; wide = bubble.offsetWidth; clearTimeout(hush); hush = setTimeout(() => { bubble.hidden = true; }, ms); settle(); }
function settle() {
  if (bubble.hidden) return;
  const half = wide / 2; const x = Math.min(Math.max(kit.K.x, area.x0 + half + 4), area.x1 - half - 4) - kit.K.x;
  bubble.style.left = `${Math.round(Math.min(Math.max(box.x + x - half, 0), box.w - wide))}px`; bubble.style.bottom = `${Math.round(box.h - box.y + 97 * set.size)}px`;
}

// --- one picture
function step() {
  frame = 0; if (!shown || !kit) return;
  const now = performance.now();
  if (now - last < 14) { frame = requestAnimationFrame(step); return; } // sixty pictures a second are enough, also on a faster screen
  for (let left = Math.min((now - last) / 1000, 0.25); left > 0.0005; left -= 0.02) kit.step(Math.min(left, 0.02));
  last = now;
  const { K } = kit; const x = Math.round(K.x); const y = Math.round(K.y);
  if (!K.hold && `${x},${y}` !== sent) { sent = `${x},${y}`; api.place(x, y); }
  const keeps = JSON.stringify(K.pad); if (keeps !== pad) { pad = keeps; api.stays(K.pad); }
  look4(); settle(); kit.draw(ctx, window.devicePixelRatio);
  const wait = kit.pace(); if (wait) timer = setTimeout(() => { timer = 0; frame = requestAnimationFrame(step); }, wait - 8); else frame = requestAnimationFrame(step);
}
function wake() { if (timer) { clearTimeout(timer); timer = 0; } if (!frame && shown && kit) frame = requestAnimationFrame(step); }
// Is the mouse on him? Only then the window may take a click.
function look4() { const on = Boolean(kit.K.hold) || kit.hit(mouse.x, mouse.y); if (on !== over) { over = on; api.over(on); } }

function size() { box = boxOf(set.size); const d = window.devicePixelRatio; canvas.width = Math.round(box.w * d); canvas.height = Math.round(box.h * d); canvas.style.width = `${box.w}px`; canvas.style.height = `${box.h}px`; }
function paint() {
  Object.assign(root.dataset, { skin: look.skin, acc: look.acc });
  const css = (n) => window.getComputedStyle(root).getPropertyValue(n).trim(); root.style.removeProperty('--acc'); root.style.removeProperty('--on');
  if (look.own) { const c = readable(look.own, css('--main')); root.style.setProperty('--acc', c); root.style.setProperty('--on', inkOn(c)); }
  set = { size: look.size, speed: look.speed, does: calm.matches ? 'Stay' : look.does, glow: css('--acc') };
}
function takeLook(next) { const was = set; look = next; paint(); if (!was || was.size !== set.size) size(); if (kit && was.does !== set.does) kit.does(set.does); begin(); wake(); }
const put = () => { if (area && mouse) world = { ...area, mouse, idle: mouse.idle }; };
function begin() { if (!kit && set && world) { kit = createKit({ fur: furOf(root), world: () => world, set: () => set, say, sound: sfx }); wake(); } }

const WORDS = { ask: ['I have a question', 7000], happy: ['Done', 2600], bad: ['That did not work', 4200] };
api.on('set', takeLook);
api.on('world', (w) => { area = w; put(); begin(); wake(); });
api.on('mouse', (m) => { mouse = m; put(); begin(); if (!kit || !shown) return; if (kit.K.hold) kit.move(m.x, m.y); look4(); if (kit.K.hold) wake(); });
api.on('place', (p) => { kit?.place(p); wake(); });
api.on('enter', () => { sent = ''; kit?.enter(); wake(); });
api.on('tell', (what) => { kit?.tell(what); wake(); });
api.on('mood', (m) => { if (!kit) return; kit.job(m); if (WORDS[m]) say(...WORDS[m]); wake(); });
api.on('shown', (yes) => { shown = yes; if (shown) { last = performance.now(); sent = ''; over = false; wake(); } else { if (kit?.K.hold) letGo(); cancelAnimationFrame(frame); clearTimeout(timer); frame = 0; timer = 0; } });
calm.addEventListener('change', () => { if (look) takeLook(look); });
window.addEventListener('resize', () => { if (set) { size(); wake(); } }); // another screen can have finer dots

// --- the hand: he is taken where the mouse holds him; the app moves the window, its mouse messages move him
function letGo() { const h = kit.K.hold; if (!h) return; const how = kit.up(h.mx, h.my); api.hold(null); sent = ''; canvas.style.cursor = 'grab'; if (how === 'pet') api.click(); wake(); }
const inWorld = (e) => [Math.round(kit.K.x) - box.x + e.clientX, Math.round(kit.K.y) - box.y + e.clientY];
canvas.style.cursor = 'grab';
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !kit || kit.K.hold) return;
  const [x, y] = inWorld(e); if (!kit.hit(x, y)) return;
  canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; kit.down(x, y); api.hold({ x: e.clientX, y: e.clientY }); wake();
});
canvas.addEventListener('pointermove', () => { if (kit?.K.hold) api.drag(); });
for (const e of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(e, () => { if (kit?.K.hold) letGo(); });
window.addEventListener('contextmenu', (e) => { e.preventDefault(); if (kit && !kit.K.hold && kit.hit(...inWorld(e))) api.menu(); });

api.ready();
