// MASTER I5: Kit, a small robot fox, drawn in code: an original figure. This file knows no window and no page. It gets a world (where he can stand, where the mouse is), moves him
// in it and draws him. The desktop app shows him in his own see-through window, the page shows him in Settings; both use this one file.
const clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));
const mix = (a, b, t) => a + (b - a) * t;
// Room for the drawing. (x, y) is the ground under his feet; he looks to the right.
export const boxOf = (size) => { const k = Math.max(1, size); return { w: Math.round(220 * k), h: Math.round(200 * k), x: Math.round(110 * k), y: Math.round(176 * k) }; };
export const JOBS = ['work', 'ask', 'listen', 'happy', 'bad'];

// world() -> { x0, x1, y0, y1: the screen down to the taskbar, ledges: [{ id, x0, x1, y }], busy: [{ l, t, r, b }] what he should not hide, mouse: { x, y }, idle: seconds without a key or the mouse }
// set() -> { size, speed, does: 'Roam' | 'Follow' | 'Stay', glow }; fur: the colours (--kit-* in look/tokens.css); say(text, ms) his bubble; sound(name)
export function createKit({ fur: FUR, world, set, say = () => {}, sound = () => {}, clock = () => performance.now() / 1000, random = Math.random }) {
  const rnd = (a, b) => a + random() * (b - a), sec = clock, sz = () => set().size;
  const first = world();
  const K = { x: mix(first.x0, first.x1, 0.8), y: first.y0 + 120, vx: 0, vy: 0, dir: -1, mode: 'air', until: 0, goal: 0, run: false, then: null, ph: 0, gait: 0, sit: 0, lie: 0, sq: 0, sv: 0, tilt: 0, ear: 1, lx: 0, ly: 0, blink: 0, nb: 2, hold: null, on: null, pad: null, bits: [], job: null, face: 'calm', faceTill: 0, carry: 0, told: 0 };

  // --- where he can stand
  const ledges = () => {
    const w = world(), a = [{ id: 'floor', x0: w.x0 + 18, x1: w.x1 - 18, y: w.y1 }];
    for (const l of w.ledges) if (l.x1 - l.x0 > 120 && l.y > w.y0 + 92 * sz() && l.y < w.y1 - 24) a.push({ id: l.id, x0: l.x0 + 16, x1: l.x1 - 16, y: l.y });
    if (K.pad) a.push({ id: 'pad', x0: K.pad.x - 34, x1: K.pad.x + 34, y: K.pad.y });
    return a;
  };
  const under = (L = ledges()) => L.find((l) => l.id === K.on) ?? L[0];
  // He never parks on what is being read: every place gets a cost for what it would hide.
  const hides = (x, y) => {
    const w = 62 * sz(), h = 90 * sz();
    return world().busy.reduce((n, r) => n + Math.max(0, Math.min(x + w, r.r) - Math.max(x - w, r.l)) * Math.max(0, Math.min(y - 3, r.b) - Math.max(y - h, r.t)), 0);
  };
  const spot = (l, px) => {
    let x = clamp(px, l.x0 + 26, l.x1 - 26), least = Infinity;
    for (let i = l.x0 + 26; i <= l.x1 - 26; i += 22) { const c = hides(i, l.y) * 9 + Math.abs(i - px); if (c < least) { least = c; x = i; } }
    return { l, x, cost: hides(x, l.y) };
  };
  const best = (px, stay) => ledges().filter((l) => l.id !== 'pad').map((l) => { const o = spot(l, px); o.rank = o.cost + (l.id === stay ? 0 : l.id === 'floor' ? 120 : 60); return o; }).sort((a, b) => a.rank - b.rank)[0];

  // --- what he can do
  const face = (f, ms) => { K.face = f; K.faceTill = sec() + ms / 1000; };
  const rest = (a = 1.2, b = 3.4) => { K.mode = 'idle'; K.until = sec() + rnd(a, b); };
  const walk = (x, run, then = null) => { K.mode = 'go'; K.goal = x; K.run = run; K.then = then; };
  const hop = (l, tx) => {
    const up = K.y - l.y, h = Math.max(0, up) + 52 * sz(), G = 2100, v = Math.sqrt(2 * G * h), T = v / G + Math.sqrt(2 * (h - up) / G);
    K.vy = -v; K.vx = (tx - K.x) / T; if (Math.abs(K.vx) > 20) K.dir = Math.sign(K.vx); K.mode = 'air'; K.on = null; K.sv = -5;
  };
  const toLedge = (l, tx, then = null) => {
    const here = under();
    if (here.id === l.id) return walk(tx, true, then);
    const near = clamp(tx + (K.x < tx ? -150 : 150), here.x0 + 4, here.x1 - 4);
    if (Math.abs(tx - K.x) > 330) return walk(near, true, () => { hop(l, tx); K.then = then; });
    hop(l, tx); K.then = then;
  };
  const bits = (k, n = 1) => { for (let i = 0; i < n; i += 1) K.bits.push({ k, x: k === 'z' ? 26 * K.dir : rnd(-22, 22), y: k === 'dust' ? -2 : k === 'heart' ? -88 : k === 'z' ? -46 : -56, vx: k === 'z' ? 8 * K.dir : rnd(-46, 46), vy: k === 'dust' ? rnd(-26, -6) : k === 'spark' ? rnd(-120, -30) : rnd(-52, -34), t: 0, life: k === 'z' ? 2.1 : rnd(0.55, 1.1) }); };
  const sleep = (s = 30) => { K.mode = 'sleep'; K.until = sec() + s; };

  function decide() {
    const w = world(), m = w.mouse;
    if (w.idle > 300) return sleep(5); // nobody is there: he sleeps until somebody is
    if (set().does === 'Stay') { if (random() < 0.5) rest(3, 8); else { K.mode = 'sit'; K.until = sec() + rnd(5, 14); } return; }
    if (set().does === 'Follow') {
      const l = ledges().filter((q) => q.id !== 'pad').map((q) => ({ q, d: Math.abs(q.y - m.y) + (q.y < m.y - 30 ? 90 : 0) + Math.max(0, q.x0 - m.x, m.x - q.x1) })).sort((a, b) => a.d - b.d)[0].q;
      const x = clamp(m.x + (K.x < m.x ? -78 : 78), l.x0 + 16, l.x1 - 16);
      if (l.id !== K.on || Math.abs(x - K.x) > 46) toLedge(l, x, () => rest(0.3, 0.8));
      else { K.dir = Math.sign(m.x - K.x) || 1; K.mode = 'sit'; K.until = sec() + 0.7; }
      return;
    }
    const L = ledges(), here = under(L), r = random();
    if (hides(K.x, K.y) > 160) { const o = best(K.x, K.on); if (o.cost < hides(K.x, K.y) * 0.5) { toLedge(o.l, o.x); return; } }
    if (w.idle > 40 && r < 0.4) return sleep(rnd(10, 18));
    if (r < 0.27) { K.mode = 'sit'; K.until = sec() + rnd(2.5, 6); }
    else if (r < 0.47) walk(spot(here, K.x + rnd(-190, 190)).x, false);
    else if (r < 0.7) walk(spot(here, rnd(here.x0 + 20, here.x1 - 20)).x, true);
    else {
      const o = L.filter((l) => l.id !== K.on && l.id !== 'pad').map((l) => spot(l, rnd(l.x0 + 30, l.x1 - 30))).filter((a) => a.cost < 160);
      if (o.length) { const a = o[Math.floor(random() * o.length)]; toLedge(a.l, a.x); } else if (hides(K.x, K.y) < 160) hop(here, K.x); else rest();
    }
  }

  // What Jarvis is doing decides what Kit does. In "Stay here" he shows it on his place.
  function job(name) {
    K.job = JOBS.includes(name) ? name : null;
    if (K.hold) return;
    const landed = K.mode !== 'air';
    if (K.job === 'work') { if (landed) { K.then = null; K.mode = 'work'; } }
    else if (K.job === 'ask') { if (landed) { K.then = null; K.mode = 'sit'; } face('wide', 2500); }
    else if (K.job === 'listen') { if (landed) { K.then = null; K.mode = 'idle'; } face('wide', 4000); }
    else if (K.job === 'bad') { K.job = null; K.then = null; if (landed) { K.mode = 'sit'; K.until = sec() + 5; } face('bad', 5000); K.sad = sec() + 5; }
    else if (K.job === 'happy') {
      K.job = null; face('happy', 1900); bits('spark', 10);
      if (landed && set().does !== 'Stay') { hop(under(), K.x); K.then = () => hop(under(), K.x); } else { K.sv = 5; if (landed) rest(1, 2); }
    } else if (landed) rest(0.2, 1);
  }

  // --- the mouse
  const hit = (x, y) => Math.abs(x - K.x) < 40 * sz() && y < K.y + 6 && y > K.y - (K.lie > 0.5 ? 46 : 92) * sz();
  const down = (x, y) => { K.hold = { dx: K.x - x, dy: K.y - y, x, y, t: sec(), mx: x, my: y, at: sec() }; K.then = null; K.mode = 'held'; face('wide', 9e8); };
  // straight away, not at the next picture: what hangs on the mouse must not lag behind it
  const move = (x, y) => {
    const h = K.hold; if (!h) return;
    const t = sec(), dt = Math.max(t - h.at, 0.004), nx = x + h.dx, ny = y + h.dy;
    K.vx = mix(K.vx, (nx - K.x) / dt, 0.3); K.vy = mix(K.vy, (ny - K.y) / dt, 0.3); K.x = nx; K.y = ny; h.mx = x; h.my = y; h.at = t;
  };
  const stayHere = () => { K.pad = { x: K.x, y: clamp(K.y, world().y0 + 60, world().y1) }; K.on = 'pad'; K.y = K.pad.y; K.vx = K.vy = 0; };
  const up = (x, y) => {
    const h = K.hold; if (!h) return null;
    K.hold = null; K.mode = 'air'; K.on = null;
    if (sec() - h.at > 0.09) { K.vx = 0; K.vy = 0; } // he was held still before the hand let go: no throw
    if (sec() - h.t < 0.26 && Math.hypot(x - h.x, y - h.y) < 7) {
      if (set().does === 'Stay') { stayHere(); K.mode = 'idle'; K.until = sec() + 2; K.sv = 5; } else { K.vx = 0; K.vy = -240; }
      face('happy', 1700); bits('heart', 5); sound('chirp'); return 'pet';
    }
    if (set().does === 'Stay') { stayHere(); K.sv = 4; K.mode = 'idle'; K.until = sec() + 4; face('happy', 900); sound('on'); say('I stay here', 1800); return 'put'; }
    K.vx = clamp(K.vx, -1500, 1500); K.vy = clamp(K.vy, -1500, 1200); K.thrown = true; face('wide', 700); sound('boing'); return 'throw';
  };

  // --- what he is told: the menu, the hotkey, the chat
  function does(mode) { if (mode === 'Stay') { stayHere(); K.mode = 'sit'; K.until = sec() + 9; } else { K.pad = null; if (K.on === 'pad') { K.on = null; K.mode = 'air'; } else if (K.mode !== 'air') rest(0.1, 0.3); } say({ Stay: 'I stay here', Follow: 'Coming!', Roam: 'Off I go' }[mode], 1800); }
  const settle = (s) => () => { K.mode = 'sit'; K.until = sec() + s; };
  function tell(what) {
    const w = world(), stay = set().does === 'Stay';
    const go = (l, x) => { const end = () => { if (stay) stayHere(); settle(12)(); }; K.pad = null; if (K.on === 'pad') { K.on = null; hop(l, x); K.then = end; } else toLedge(l, x, end); };
    if (what === 'sit') { if (K.mode !== 'air') { K.then = null; settle(30)(); } }
    else if (what === 'sleep') { if (K.mode !== 'air') { K.then = null; sleep(60); K.told = sec() + 60; } }
    else if (what === 'jump') { if (K.mode !== 'air') { const l = under(); hop(l, K.x); K.then = () => (stay ? settle(6)() : rest()); } }
    else if (what === 'come') { const m = w.mouse, l = ledges().filter((q) => q.id !== 'pad').sort((a, b) => Math.abs(a.y - m.y) + Math.max(0, a.x0 - m.x, m.x - a.x1) - Math.abs(b.y - m.y) - Math.max(0, b.x0 - m.x, m.x - b.x1))[0]; say('Coming!', 1500); go(l, clamp(m.x, l.x0 + 30, l.x1 - 30)); }
    else if (what === 'left' || what === 'right') { const l = ledges()[0]; say('On my way', 1500); go(l, what === 'left' ? l.x0 + 40 : l.x1 - 40); }
  }
  // another screen, or the screens changed: he drops in from the top
  const enter = () => { const w = world(); if (K.pad) { K.pad = { x: clamp(K.pad.x, w.x0 + 40, w.x1 - 40), y: clamp(K.pad.y, w.y0 + 60, w.y1) }; K.x = K.pad.x; K.y = K.pad.y; K.on = 'pad'; return; } K.x = clamp(w.mouse.x, w.x0 + 60, w.x1 - 60); K.y = w.y0 + 110; K.vx = K.vy = 0; K.on = null; K.then = null; K.mode = 'air'; };
  const place = (p) => { K.pad = { x: p.x, y: p.y }; K.x = p.x; K.y = p.y; K.on = 'pad'; K.vx = K.vy = 0; K.mode = 'idle'; K.until = sec() + 3; enter(); };

  function step(dt) {
    const now = sec(), s = sz(), w = world(), m = w.mouse;
    K.sv += (-K.sq * 190 - K.sv * 15) * dt; K.sq = clamp(K.sq + K.sv * dt, -0.5, 0.6);
    if (now > K.faceTill) K.face = K.mode === 'sleep' ? 'closed' : 'calm';
    if (now > K.nb) { K.blink = 1; K.nb = now + rnd(1.6, 4.6); } K.blink = Math.max(0, K.blink - dt * 7);
    const mx = m.x - (K.x + K.dir * 20 * s), my = m.y - (K.y - 62 * s), md = Math.hypot(mx, my) || 1, e = 1 - Math.exp(-dt * 8), care = md < 520 && K.mode !== 'sleep';
    K.lx = mix(K.lx, care ? mx / md * K.dir : 0.25, e); K.ly = mix(K.ly, care ? my / md : 0, e);
    if (K.mode === 'air') {
      const py = K.y; K.vy += 2100 * dt; K.x += K.vx * dt; K.y += K.vy * dt;
      if (K.x < w.x0 + 24) { K.x = w.x0 + 24; K.vx = Math.abs(K.vx) * 0.6; } if (K.x > w.x1 - 24) { K.x = w.x1 - 24; K.vx = -Math.abs(K.vx) * 0.6; }
      if (K.vy > 0) {
        const L = ledges(), l = L.filter((q) => py <= q.y + 3 && K.y >= q.y && K.x >= q.x0 - 12 && K.x <= q.x1 + 12).sort((a, b) => a.y - b.y)[0] ?? (K.y > w.y1 ? L[0] : null);
        if (l) {
          K.y = l.y; K.on = l.id; K.sv = clamp(K.vy / 95, 2.5, 8); if (K.vy > 520) bits('dust', 5); if (K.thrown) { sound('thud'); K.thrown = false; } K.vx = 0; K.vy = 0;
          const f = K.then; K.then = null;
          if (f) f(); else if (K.job === 'work') K.mode = 'work'; else if (K.job === 'ask') K.mode = 'sit'; else if (hides(K.x, K.y) > 160) rest(0.05, 0.2); else rest(0.25, 1.4);
        }
      }
    } else if (!K.hold) {
      const l = ledges().find((q) => q.id === K.on);
      if (!l || K.x < l.x0 - 22 || K.x > l.x1 + 22) { K.mode = 'air'; K.vy = 0; K.on = null; }
      else {
        K.y = l.y;
        if (K.mode === 'go') {
          const d = K.goal - K.x, v = (K.run ? 270 : 82) * s * set().speed;
          if (Math.abs(d) < v * dt + 3) { const f = K.then; K.then = null; if (f) f(); else rest(); }
          else { K.dir = Math.sign(d); K.x += K.dir * v * dt; if (K.run && random() < dt * 7) bits('dust'); }
        } else if (K.mode === 'sleep' && w.idle < 2 && now > K.told && !K.job) rest(0.3, 1); // somebody is there again
        else if (now > K.until && !K.job) decide();
      }
      if (K.mode === 'sleep' && random() < dt * 0.9) bits('z'); if (K.mode === 'work' && random() < dt * 9) bits('spark');
    }
    const go = K.mode === 'go', f = (k) => 1 - Math.exp(-dt * k);
    K.gait = mix(K.gait, go ? 1 : K.mode === 'work' ? 0.35 : 0, f(12)); K.ph += dt * (go ? (K.run ? 17 : 9) * set().speed : K.mode === 'work' ? 16 : 0);
    K.sit = mix(K.sit, K.mode === 'sit' || K.mode === 'work' ? 1 : 0, f(9)); K.lie = mix(K.lie, K.mode === 'sleep' ? 1 : 0, f(5));
    K.ear = mix(K.ear, K.mode === 'sleep' ? -0.2 : now < (K.sad ?? 0) ? -0.35 : K.job === 'listen' ? 1.25 : go && K.run ? 0.1 : K.mode === 'held' ? 0.2 : 0.9, f(10));
    K.tilt = mix(K.tilt, K.job === 'listen' || K.job === 'ask' ? -0.2 : now < (K.sad ?? 0) ? 0.25 : K.mode === 'sit' ? Math.sin(now * 0.9) * 0.09 : 0, f(7));
    K.bits = K.bits.filter((b) => (b.t += dt) < b.life); for (const b of K.bits) { b.x += b.vx * dt; b.y += b.vy * dt; if (b.k === 'spark') b.vy += 260 * dt; }
  }
  // how long until the next picture: 60 in a second while he moves, fewer while he sits, few while he sleeps
  const pace = () => (K.hold || K.mode === 'air' || K.mode === 'go' || Math.abs(K.sv) > 0.5 ? 0 : K.mode === 'work' || K.bits.length ? 33 : K.mode === 'sleep' ? 125 : 50);

  // the light on the floor where he is at home: strongest under him, and it fades to nothing without an edge
  const light=(c,y,rx,ry,col,a)=>{c.save();c.translate(0,y);c.scale(1,ry/rx);const q=c.createRadialGradient(0,0,0,0,0,rx);for(const[p,w]of[[0,'e6'],[.35,'b0'],[.6,'5c'],[.8,'1f'],[1,'00']])q.addColorStop(p,col+w);c.globalAlpha=a;c.fillStyle=q;c.fillRect(-rx,-rx,rx*2,rx*2);c.restore()};
  // c: the 2d context of a canvas of boxOf(size); d: real dots for one point of the screen
  function draw(c,d=1){const t=sec(),s=sz(),box=boxOf(s);c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,box.w,box.h);c.translate(box.x,box.y);
  const dot=(x,y,rx,ry,f)=>{c.fillStyle=f;c.beginPath();c.ellipse(x,y,rx,ry,0,0,7);c.fill()},free=K.mode==='air'||K.mode==='held';
  if(K.on==='pad'&&!K.hold)light(c,2,56*s,11*s,set().glow,.84+.16*Math.sin(t*1.5));else if(!free)dot(0,1,34*s,4.2*s,FUR.shade)
  c.save();c.scale(K.dir*s*(1+K.sq*.5),s*(1-K.sq*.55));if(free)c.rotate(clamp((K.mode==='held'?K.vx*.0009:K.vy*.00035)*K.dir,-.45,.45));
  const {sit,lie,gait:g,ph}=K,run=K.run&&K.mode==='go',pitch=-.62*sit*(1-lie)+(run?Math.sin(ph)*.075*g:0),by=8*sit+15*lie+(K.mode==='go'?-Math.abs(Math.sin(ph))*2.6:Math.sin(t*2.3)*.7),ox=-15,oy=-18,cp=Math.cos(pitch),sp=Math.sin(pitch),at=(x,y)=>[ox+(x-ox)*cp-(y-oy)*sp,oy+(x-ox)*sp+(y-oy)*cp+by];
  /* tail: five plates that lag behind each other */
  const wag=K.face==='happy'||K.job==='listen'?.5:.17,wf=K.face==='happy'?15:run?11:2.6;let[tx,ty]=at(-25,-37),seg=[];for(let i=0;i<5;i++){const up=3.35+i*.36+Math.sin(t*wf-i*.65)*wag*(i+1)*.3-(run?.3:0)+(free?-.4:0),curl=[2.5,1.35,.5,.08,-.12][i],an=mix(up,curl,lie),r=[6,8.6,10.2,8.8,5.6][i];tx+=Math.cos(an)*9;ty=Math.min(ty+Math.sin(an)*9,free?99:-r+1);seg.push([tx,ty,r])}
  const drawTail=()=>seg.forEach(([x,y,r],i)=>{dot(x,y,r+.7,r+.7,FUR.rim);const q=c.createRadialGradient(x-r*.35,y-r*.45,1,x,y,r*1.15);q.addColorStop(0,i>2?FUR.pure:FUR.lite);q.addColorStop(1,i>2?FUR.tip:FUR.red);dot(x,y,r,r,q);if(i===4){const p=.55+.45*Math.sin(t*(K.job?9:2.4));c.save();c.shadowColor=FUR.eye;c.shadowBlur=12*p*d;dot(x,y,2.7,2.7,FUR.eye);c.restore()}});
  if(lie<.5)drawTail();
  /* legs: hip, knee, dark stocking, paw */
  const leg=(h,o,far,back)=>{let fx,fy;if(free){fx=h[0]+(K.mode==='held'?Math.sin(t*7+o)*4:(back?-9:9));fy=h[1]+(K.mode==='held'?22:17)}else{const A=(run?17:9)*g,q=ph+o;fx=h[0]+1.5-Math.cos(q)*A;fy=-Math.max(0,Math.sin(q))*(run?10:5.5)*g-2}const kxx=(h[0]+fx)/2+(back?-4.5:2.5),ky=(h[1]+fy)/2-1;c.lineCap=c.lineJoin='round';c.lineWidth=9.5;c.strokeStyle=far?FUR.deep:FUR.red;c.beginPath();c.moveTo(h[0],h[1]);c.lineTo(kxx,ky);c.stroke();c.lineWidth=7.6;c.strokeStyle=far?FUR.far:FUR.sock;c.beginPath();c.moveTo(kxx,ky);c.lineTo(fx,fy-1.5);c.stroke();dot(fx+2,fy-1,5.4,3.2,far?FUR.far:FUR.paw)};
  const hb=at(-16,-24),hf=at(13,-25),alt=run?[0,.55,Math.PI+.2,Math.PI+.75]:[0,Math.PI,Math.PI,0];
  if(lie<.5){leg([hf[0]+5,hf[1]],alt[1],1,0);if(sit<.5)leg([hb[0]+6,hb[1]],alt[3],1,1)}
  /* body */
  c.save();c.translate(ox,oy+by);c.rotate(pitch);c.translate(-ox,-oy);const bg=c.createLinearGradient(-6,-48,0,-18);bg.addColorStop(0,FUR.lite);bg.addColorStop(.35,FUR.red);bg.addColorStop(1,FUR.deep);c.beginPath();c.roundRect(-31,-48,55,29,14.5);c.fillStyle=bg;c.fill();c.save();c.clip();dot(4,-17,27,8.5,FUR.white);c.restore();c.lineWidth=1.1;c.strokeStyle=FUR.seam;c.beginPath();c.moveTo(-3,-48);c.quadraticCurveTo(-7,-34,-3,-23);c.stroke();for(const[x,y]of[[-17,-32],[12,-33]]){dot(x,y,5.6,5.6,FUR.joint);dot(x,y,3.4,3.4,FUR.red);dot(x,y,1.3,1.3,FUR.dark)}c.save();c.shadowColor=FUR.eye;c.shadowBlur=6*d;c.fillStyle=FUR.eye;c.beginPath();c.roundRect(-24,-43.5,13,2.6,1.3);c.fill();c.restore();c.restore();
  if(lie<.5){if(sit>=.5){dot(hb[0]+2,-11,12.5,10.6,FUR.deep);dot(hb[0]+1,-12,11.4,9.6,FUR.red);dot(hb[0]+12,-2.8,7.6,3.4,FUR.paw)}else leg(hb,alt[2],0,1);leg(hf,alt[0],0,0)}else{dot(-13,-9,12.5,9.4,FUR.red);dot(27,-3,9,3.4,FUR.paw)}
  /* head */
  let[nx,ny]=at(18,-43);nx=mix(nx,17,lie);ny=mix(ny,-14,lie);c.save();c.translate(nx,ny);c.rotate(K.tilt+(run?.08:0));
  const ear=(x,y,far)=>{c.save();c.translate(x,y);c.rotate(-.95+K.ear*.85+(far?.16:-.08)+(K.job==='listen'?Math.sin(t*13+(far?1:0))*.05:0));c.beginPath();c.moveTo(-8,3);c.quadraticCurveTo(-6,-17,0,-25);c.quadraticCurveTo(7,-14,8,3);c.closePath();c.lineJoin='round';c.fillStyle=far?FUR.deep:FUR.red;c.fill();c.beginPath();c.moveTo(-3.6,0);c.quadraticCurveTo(-3,-10,0,-17);c.quadraticCurveTo(4,-9,4,0);c.closePath();c.fillStyle=FUR.dark;c.fill();c.strokeStyle=FUR.eye;c.lineWidth=1.2;c.globalAlpha=.85;c.beginPath();c.moveTo(0,-13);c.lineTo(.2,-3);c.stroke();c.restore()};
  ear(20,-31,1);
  const skull=()=>{c.beginPath();c.moveTo(-10,-14);c.bezierCurveTo(-13,-32,2,-38,12,-37);c.bezierCurveTo(25,-36,31,-26,31,-18);c.bezierCurveTo(37,-15,43,-11,41,-7);c.bezierCurveTo(38,-1,24,2,13,1.500);c.bezierCurveTo(-1,1,-9,-4,-10,-14);c.closePath()};
  c.lineWidth=5;c.strokeStyle=FUR.dark;c.lineCap='round';c.beginPath();c.moveTo(-5,-1);c.quadraticCurveTo(2,5,12,4);c.stroke();dot(9,6.5,3,3,FUR.eye);
  const hg=c.createLinearGradient(0,-38,8,2);hg.addColorStop(0,FUR.lite);hg.addColorStop(.45,FUR.red);hg.addColorStop(1,FUR.deep);skull();c.fillStyle=hg;c.fill();c.save();c.clip();c.fillStyle=FUR.white;c.beginPath();c.moveTo(-14,-7);c.quadraticCurveTo(2,-2,12,-12);c.quadraticCurveTo(24,-17,46,-14);c.lineTo(46,8);c.lineTo(-14,8);c.fill();c.restore();
  c.fillStyle=FUR.dark;c.beginPath();c.roundRect(2+K.lx*1.6,-29+K.ly*1.2,28,14.500,7);c.fill();
  const bad=K.face==='bad',ey=-21.7+K.ly*2.2,ex=[11+K.lx*3,22.5+K.lx*2.7];c.save();c.fillStyle=c.strokeStyle=bad?FUR.bad:FUR.eye;c.shadowColor=c.fillStyle;c.shadowBlur=8*d;c.lineWidth=2.5;c.lineCap='round';for(const x of ex){c.beginPath();if(K.face==='happy'){c.arc(x,ey+2,3.3,Math.PI*1.08,Math.PI*1.92);c.stroke()}else if(K.face==='closed'||lie>.6){c.moveTo(x-3,ey+1);c.quadraticCurveTo(x,ey+3,x+3,ey+1);c.stroke()}else{const h=(K.face==='wide'||free?10.500:8.6)*(1-K.blink*.88);c.roundRect(x-2.5,ey-h/2,5,h,2.5);c.fill()}}c.restore();
  dot(40,-10,3,2.5,FUR.dark);c.strokeStyle=FUR.mouth;c.lineWidth=1.2;c.beginPath();c.moveTo(37,-6);c.quadraticCurveTo(32,-2.500,27,-4.500);c.stroke();
  if(t<K.carry){c.save();c.translate(36,-1);c.rotate(-.12);c.fillStyle=FUR.white;c.strokeStyle=FUR.sock;c.lineWidth=1.2;c.beginPath();c.roundRect(-9,-3,18,23,2.5);c.fill();c.stroke();c.beginPath();for(const y of[4,8.5,13]){c.moveTo(-5,y);c.lineTo(y===13?1:5,y)}c.stroke();c.restore()}
  ear(-1,-31,0);c.restore();if(lie>=.5)drawTail();c.restore();
  for(const b of K.bits){const a=1-b.t/b.life;c.globalAlpha=a;if(b.k==='dust')dot(b.x,b.y,4*(1.4-a),3*(1.4-a),FUR.dust);else if(b.k==='spark'){c.fillStyle=Math.sin(b.x*9)>0?FUR.eye:FUR.pure;c.fillRect(b.x-1.5,b.y-1.5,3,3)}else if(b.k==='z'){c.fillStyle=FUR.dust;c.font=`600 ${10+b.t*5}px Geist,sans-serif`;c.fillText('z',b.x,b.y)}else{c.fillStyle=FUR.heart;c.save();c.translate(b.x,b.y);c.scale(.62,.62);c.beginPath();c.moveTo(0,5);c.bezierCurveTo(-13,-4,-6,-14,0,-7);c.bezierCurveTo(6,-14,13,-4,0,5);c.fill();c.restore()}}c.globalAlpha=1}

  return { K, step, draw, pace, job, hit, down, move, up, does, tell, enter, place, face, bits, carry: (s) => { K.carry = sec() + s; } };
}
