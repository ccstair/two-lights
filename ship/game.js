/* Lantern Ship — a two-phone co-op game.
   The host phone runs the simulation; the guest sends its joystick and station choice and draws what the host sends.
   Networking is a direct WebRTC data channel via PeerJS (public signaling, no server of our own). */
(() => {
'use strict';

/* ------------------------------------------------------------------ constants */
const CELL = 64, VIEW_W = 9 * CELL;
const SHIP_R = 30, SHIP_ACC = 460, SHIP_MAX = 250, SHIP_DRAG = 1.5;
const BULLET_SPEED = 560, BULLET_LIFE = 0.95, FIRE_INTERVAL = 0.16, LANTERN_ARC = Math.PI * 1.1;
const SHIELD_R = 50, SHIELD_ARC = Math.PI * 0.62, SHIELD_TURN = 4.2;
const LIGHT_MAX = 5, REGEN_EVERY = 14, INVUL = 1.4;
const FF_PICK_R = 85, CP_R = 95, WAVE_R = 230;
const SNAP_MS = 50, INPUT_MS = 33;
const PEER_PREFIX = 'lantern-ship-v1-';
const CREW_COLORS = ['#ffb347', '#5fe3d9'];
const CREW_NAMES = ['Sun', 'Moon'];
const STATIONS = ['Helm', 'Front light', 'Back light', 'Shield'];
const ST_POS = [[22, 0], [6, -17], [-14, 15], [-25, 0]];
const ETYPES = {
  wisp:    { r: 14, hp: 1, speed: 78 },
  bat:     { r: 15, hp: 2, speed: 165 },
  spitter: { r: 21, hp: 4, speed: 62 },
  boss:    { r: 72, hp: 70, speed: 42 },
};
const LEVELS = window.LEVELS;

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const TAU = Math.PI * 2;
const norm = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const adiff = (a, b) => norm(a - b);
const lerpAngle = (a, b, t) => a + adiff(b, a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);

/* ------------------------------------------------------------------ level parsing */
function parseLevel(idx) {
  const def = LEVELS[idx];
  const grid = def.map.map(r => [...r]);
  const rows = grid.length, cols = grid[0].length;
  const lv = { idx, name: def.name, hint: def.hint, grid, rows, cols, W: cols * CELL, H: rows * CELL,
    start: null, nest: [], fireflies: [], checkpoints: [], waves: [], boss: null, open: [] };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = grid[r][c], x = (c + .5) * CELL, y = (r + .5) * CELL;
    if (ch !== '#') lv.open.push([x, y]);
    switch (ch) {
      case 'S': lv.start = { x, y }; break;
      case 'N': lv.nest.push({ c, r }); break;
      case 'f': lv.fireflies.push({ x, y }); break;
      case 'c': lv.checkpoints.push({ x, y }); break;
      case 'w': case 'b': case 'p': lv.waves.push({ x, y, type: ch }); break;
      case 'B': lv.boss = { x, y }; break;
    }
  }
  const xs = lv.nest.map(n => n.c), ys = lv.nest.map(n => n.r);
  lv.nestC = { x: (Math.min(...xs) + Math.max(...xs) + 1) / 2 * CELL, y: (Math.min(...ys) + Math.max(...ys) + 1) / 2 * CELL, r: (Math.max(...xs) - Math.min(...xs) + 1) * CELL / 2 };
  return lv;
}
const isSolid = (lv, c, r) => c < 0 || r < 0 || c >= lv.cols || r >= lv.rows || lv.grid[r][c] === '#';
const solidAt = (lv, x, y) => isSolid(lv, Math.floor(x / CELL), Math.floor(y / CELL));

function collide(lv, ent, radius) {
  let nx = 0, ny = 0, hit = false;
  for (let pass = 0; pass < 2; pass++) {
    const c0 = Math.floor(ent.x / CELL), r0 = Math.floor(ent.y / CELL);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const cc = c0 + dc, rr = r0 + dr;
      if (!isSolid(lv, cc, rr)) continue;
      const rx = cc * CELL, ry = rr * CELL;
      const px = clamp(ent.x, rx, rx + CELL), py = clamp(ent.y, ry, ry + CELL);
      let dx = ent.x - px, dy = ent.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= radius * radius) continue;
      hit = true;
      if (d2 < 1e-6) {
        const l = ent.x - rx, rgt = rx + CELL - ent.x, t = ent.y - ry, b = ry + CELL - ent.y, m = Math.min(l, rgt, t, b);
        if (m === l) { ent.x = rx - radius; nx -= 1; } else if (m === rgt) { ent.x = rx + CELL + radius; nx += 1; }
        else if (m === t) { ent.y = ry - radius; ny -= 1; } else { ent.y = ry + CELL + radius; ny += 1; }
      } else {
        const d = Math.sqrt(d2), push = radius - d; dx /= d; dy /= d;
        ent.x += dx * push; ent.y += dy * push; nx += dx; ny += dy;
      }
    }
  }
  if (!hit) return null;
  const n = Math.hypot(nx, ny) || 1; return { nx: nx / n, ny: ny / n };
}

/* ------------------------------------------------------------------ simulation (host) */
function newState(idx, keepCrew) {
  const lv = parseLevel(idx);
  return {
    idx, lv, phase: 'play', time: 0, completeT: 0, introT: 3.2, nextId: 1,
    ship: { x: lv.start.x, y: lv.start.y, vx: 0, vy: 0, a: -Math.PI / 2, shieldA: -Math.PI / 2, lan: [{ a: -Math.PI / 2, cool: 0 }, { a: Math.PI / 2, cool: 0 }], light: LIGHT_MAX, inv: 2, regen: 0 },
    crew: keepCrew || [{ st: 0, travel: 0 }, { st: 1, travel: 0 }],
    bullets: [], blobs: [], enemies: [], queue: [],
    ff: lv.fireflies.map((f, i) => ({ id: i, x: f.x, y: f.y, st: 0, ph: Math.random() * TAU })),
    cps: lv.checkpoints.map(() => false), cp: { x: lv.start.x, y: lv.start.y },
    waves: lv.waves.map(() => false), bossSpawned: false, bossDead: !lv.boss, nestOpen: false,
    ambientT: 8, shake: 0, hurtT: 0, events: [],
  };
}

function spawnEnemy(st, type, x, y) {
  const t = ETYPES[type];
  const e = { id: st.nextId++, type, x, y, vx: 0, vy: 0, hp: t.hp, r: t.r, flash: 0, stun: 0, t: Math.random() * TAU, cool: rnd(1, 2.5), wob: Math.random() * TAU, sx: x, sy: y };
  st.enemies.push(e); return e;
}
function spawnRing(st, type, n, delay) {
  for (let i = 0; i < n; i++) st.queue.push({ type, t: delay * i });
}
function pickSpawnPoint(st) {
  const { ship, lv } = st; let best = null;
  for (let i = 0; i < 40; i++) {
    const p = lv.open[Math.floor(Math.random() * lv.open.length)];
    const d = dist(p[0], p[1], ship.x, ship.y);
    if (d > 500 && d < 820) return p;
    if (d > 420 && (!best || d < best.d)) best = { p, d };
  }
  return best ? best.p : null;
}

function step(st, inputs, dt) {
  st.time += dt;
  st.introT = Math.max(0, st.introT - dt);
  st.shake = Math.max(0, st.shake - dt * 2.5);
  st.hurtT = Math.max(0, st.hurtT - dt);
  if (st.phase === 'complete') { st.completeT -= dt; return st.completeT <= 0 ? 'next' : null; }
  if (st.phase !== 'play') return null;
  const { ship, lv } = st;
  ship.inv = Math.max(0, ship.inv - dt);

  /* crew at stations */
  let helmUsed = false;
  st.crew.forEach((cm, i) => {
    cm.travel = Math.max(0, cm.travel - dt);
    if (cm.st < 0 || cm.travel > 0) return;
    const inp = inputs[i] || { x: 0, y: 0 }, mag = Math.hypot(inp.x, inp.y);
    if (cm.st === 0) {
      ship.vx += inp.x * SHIP_ACC * dt; ship.vy += inp.y * SHIP_ACC * dt; helmUsed = mag > .1;
    } else if (cm.st === 1 || cm.st === 2) {
      const L = ship.lan[cm.st - 1];
      if (mag > .3) {
        const centre = cm.st === 1 ? ship.a : ship.a + Math.PI;
        let want = Math.atan2(inp.y, inp.x);
        const off = adiff(want, centre);
        if (Math.abs(off) > LANTERN_ARC / 2) want = centre + Math.sign(off) * LANTERN_ARC / 2;
        L.a = lerpAngle(L.a, want, Math.min(1, dt * 14));
        L.cool -= dt;
        if (L.cool <= 0) {
          L.cool = FIRE_INTERVAL;
          const [sx, sy] = ST_POS[cm.st], ca = Math.cos(ship.a), sa = Math.sin(ship.a);
          const bx = ship.x + sx * ca - sy * sa, by = ship.y + sx * sa + sy * ca;
          st.bullets.push({ id: st.nextId++, x: bx, y: by, vx: Math.cos(L.a) * BULLET_SPEED + ship.vx * .3, vy: Math.sin(L.a) * BULLET_SPEED + ship.vy * .3, life: BULLET_LIFE, a: L.a });
          st.events.push({ e: 'shoot' });
        }
      }
    } else if (cm.st === 3 && mag > .3) {
      const want = Math.atan2(inp.y, inp.x), d = adiff(want, ship.shieldA);
      ship.shieldA = norm(ship.shieldA + clamp(d, -SHIELD_TURN * dt, SHIELD_TURN * dt));
    }
  });

  /* ship motion */
  const drag = Math.exp(-SHIP_DRAG * dt); ship.vx *= drag; ship.vy *= drag;
  const sp = Math.hypot(ship.vx, ship.vy);
  if (sp > SHIP_MAX) { ship.vx *= SHIP_MAX / sp; ship.vy *= SHIP_MAX / sp; }
  ship.x += ship.vx * dt; ship.y += ship.vy * dt;
  const hit = collide(lv, ship, SHIP_R);
  if (hit) { const dot = ship.vx * hit.nx + ship.vy * hit.ny; if (dot < 0) { ship.vx -= 1.4 * dot * hit.nx; ship.vy -= 1.4 * dot * hit.ny; if (-dot > 120) { st.events.push({ e: 'bump' }); st.shake = Math.max(st.shake, .25); } } }
  if (sp > 25) ship.a = lerpAngle(ship.a, Math.atan2(ship.vy, ship.vx), Math.min(1, dt * 5));
  ship.regen += dt;
  if (ship.regen > REGEN_EVERY && ship.light < LIGHT_MAX) { ship.light++; ship.regen = 0; st.events.push({ e: 'regen' }); }

  /* bullets */
  for (let i = st.bullets.length - 1; i >= 0; i--) {
    const b = st.bullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.life <= 0 || solidAt(lv, b.x, b.y)) { if (b.life > 0) st.events.push({ e: 'spark', x: b.x, y: b.y }); st.bullets.splice(i, 1); continue; }
    for (const e of st.enemies) {
      if (dist(b.x, b.y, e.x, e.y) < e.r + 5) {
        e.hp--; e.flash = .14; e.vx += b.vx * .08; e.vy += b.vy * .08;
        st.events.push({ e: 'spark', x: b.x, y: b.y }); st.bullets.splice(i, 1);
        break;
      }
    }
  }

  /* enemies */
  const inShield = (x, y, extra) => {
    const d = dist(x, y, ship.x, ship.y);
    return d < SHIELD_R + extra && d > SHIELD_R - 22 && Math.abs(adiff(Math.atan2(y - ship.y, x - ship.x), ship.shieldA)) < SHIELD_ARC / 2;
  };
  for (let i = st.enemies.length - 1; i >= 0; i--) {
    const e = st.enemies[i], T = ETYPES[e.type];
    if (e.hp <= 0) {
      st.events.push({ e: 'pop', x: e.x, y: e.y, big: e.type === 'boss' || e.type === 'spitter' });
      if (e.type === 'boss') { st.bossDead = true; st.events.push({ e: 'bossdead' }); st.shake = 1; }
      st.enemies.splice(i, 1); continue;
    }
    e.flash = Math.max(0, e.flash - dt); e.stun = Math.max(0, e.stun - dt); e.t += dt; e.wob += dt;
    const dx = ship.x - e.x, dy = ship.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    let tx = 0, ty = 0;
    if (e.stun <= 0) {
      if (e.type === 'wisp') { const w = Math.sin(e.wob * 1.6) * .5; tx = ux - uy * w; ty = uy + ux * w; }
      else if (e.type === 'bat') { // swoop: circle the ship, then dive
        const ph = e.t % 3.2;
        if (ph < 2.1) { const side = (e.id % 2) ? 1 : -1; tx = ux * .5 + -uy * side * 1.1; ty = uy * .5 + ux * side * 1.1; if (d < 150) { tx -= ux * .9; ty -= uy * .9; } }
        else { tx = ux * 1.4; ty = uy * 1.4; }
      } else if (e.type === 'spitter') {
        if (d > 330) { tx = ux; ty = uy; } else if (d < 240) { tx = -ux; ty = -uy; } else { tx = -uy * .6; ty = ux * .6; }
        e.cool -= dt;
        if (e.cool <= 0 && d < 520) { e.cool = 2.4; st.blobs.push({ id: st.nextId++, x: e.x + ux * e.r, y: e.y + uy * e.r, vx: ux * 165, vy: uy * 165, life: 4.5 }); st.events.push({ e: 'spit', x: e.x, y: e.y }); e.mouth = .5; }
      } else if (e.type === 'boss') {
        const w = Math.sin(e.wob * .7) * .6; tx = ux - uy * w; ty = uy + ux * w;
        e.cool -= dt;
        if (e.cool <= 0) {
          e.cool = 3.2; e.mouth = .6;
          const base = Math.atan2(uy, ux);
          for (let k = -1; k <= 1; k++) { const a = base + k * .32; st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, life: 5 }); }
          st.events.push({ e: 'spit', x: e.x, y: e.y });
          if (st.enemies.filter(z => z.type === 'wisp').length < 4) { for (let k = 0; k < 2; k++) { const a = Math.random() * TAU; spawnEnemy(st, 'wisp', e.x + Math.cos(a) * (e.r + 30), e.y + Math.sin(a) * (e.r + 30)); } }
        }
      }
    }
    e.mouth = Math.max(0, (e.mouth || 0) - dt);
    const k = Math.min(1, dt * (e.type === 'bat' ? 3.5 : 2.2));
    e.vx = lerp(e.vx, tx * T.speed, k); e.vy = lerp(e.vy, ty * T.speed, k);
    e.x += e.vx * dt; e.y += e.vy * dt;
    const h = collide(lv, e, e.r * .8);
    if (h) { const dot = e.vx * h.nx + e.vy * h.ny; if (dot < 0) { e.vx -= dot * h.nx; e.vy -= dot * h.ny; } e.vx += -h.ny * 20; e.vy += h.nx * 20; }
    // contact with the ship
    const cd = dist(e.x, e.y, ship.x, ship.y);
    if (cd < SHIP_R + e.r) {
      if (inShield(e.x, e.y, e.r + 2) || (cd > SHIELD_R - 22 && Math.abs(adiff(Math.atan2(e.y - ship.y, e.x - ship.x), ship.shieldA)) < SHIELD_ARC / 2)) {
        const ax = (e.x - ship.x) / cd, ay = (e.y - ship.y) / cd;
        e.x = ship.x + ax * (SHIELD_R + e.r + 4); e.y = ship.y + ay * (SHIELD_R + e.r + 4);
        e.vx = ax * 260; e.vy = ay * 260; e.stun = .7;
        if (e.type !== 'boss') e.hp -= .5; else { e.x = ship.x + ax * (SHIELD_R + e.r + 4); e.y = ship.y + ay * (SHIELD_R + e.r + 4); }
        st.events.push({ e: 'block', x: ship.x + ax * SHIELD_R, y: ship.y + ay * SHIELD_R });
      } else {
        const ax = (e.x - ship.x) / cd, ay = (e.y - ship.y) / cd;
        if (ship.inv <= 0) { ship.light--; ship.inv = INVUL; ship.regen = 0; st.shake = .6; st.hurtT = .5; st.events.push({ e: 'hurt' }); ship.vx += ax * -120; ship.vy += ay * -120; }
        if (e.type === 'wisp') { e.hp = 0; }
        else { e.x = ship.x + ax * (SHIP_R + e.r + 6); e.y = ship.y + ay * (SHIP_R + e.r + 6); e.vx = ax * 220; e.vy = ay * 220; e.stun = .9; }
      }
    }
  }

  /* enemy blobs */
  for (let i = st.blobs.length - 1; i >= 0; i--) {
    const b = st.blobs[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.life <= 0 || solidAt(lv, b.x, b.y)) { st.blobs.splice(i, 1); continue; }
    if (inShield(b.x, b.y, 8)) { st.events.push({ e: 'block', x: b.x, y: b.y }); st.blobs.splice(i, 1); continue; }
    if (dist(b.x, b.y, ship.x, ship.y) < SHIP_R + 7) {
      if (ship.inv <= 0) { ship.light--; ship.inv = INVUL; ship.regen = 0; st.shake = .5; st.hurtT = .5; st.events.push({ e: 'hurt' }); }
      st.blobs.splice(i, 1);
    }
  }

  /* going dark */
  if (ship.light <= 0) {
    st.events.push({ e: 'dark' });
    ship.x = st.cp.x; ship.y = st.cp.y; ship.vx = ship.vy = 0; ship.light = LIGHT_MAX; ship.inv = 2.5; ship.regen = 0;
    st.blobs.length = 0; st.bullets.length = 0; st.queue.length = 0;
    st.enemies = st.enemies.filter(e => e.type === 'boss');
    st.enemies.forEach(e => { e.x = e.sx; e.y = e.sy; e.vx = e.vy = 0; });
    st.ambientT = 10;
  }

  /* fireflies */
  st.ff.forEach((f, i) => {
    if (f.st === 0) {
      if (dist(f.x, f.y, ship.x, ship.y) < FF_PICK_R) { f.st = 1; st.events.push({ e: 'firefly', x: f.x, y: f.y, n: st.ff.filter(z => z.st).length }); }
    } else {
      const k = i % 3, ang = f.ph + st.time * (1.1 + k * .2), rad = 40 + k * 9;
      const tx = ship.x + Math.cos(ang) * rad, ty = ship.y + Math.sin(ang) * rad;
      const s = Math.min(1, dt * 5); f.x = lerp(f.x, tx, s); f.y = lerp(f.y, ty, s);
    }
  });
  const got = st.ff.filter(f => f.st).length;

  /* checkpoints, waves, boss */
  lv.checkpoints.forEach((c, i) => { if (!st.cps[i] && dist(c.x, c.y, ship.x, ship.y) < CP_R) { st.cps[i] = true; st.cp = { x: c.x, y: c.y }; st.events.push({ e: 'checkpoint', x: c.x, y: c.y }); if (ship.light < LIGHT_MAX) { ship.light = Math.min(LIGHT_MAX, ship.light + 1); } } });
  if (st.introT <= 0) {
    lv.waves.forEach((w, i) => {
      if (st.waves[i] || dist(w.x, w.y, ship.x, ship.y) > WAVE_R) return;
      st.waves[i] = true;
      if (w.type === 'w') spawnRing(st, 'wisp', 4, .5);
      else if (w.type === 'b') spawnRing(st, 'bat', 3, .6);
      else { spawnRing(st, 'spitter', 2, .8); spawnRing(st, 'wisp', 2, .6); }
      st.events.push({ e: 'wave' });
    });
    if (lv.boss && !st.bossSpawned && dist(lv.boss.x, lv.boss.y, ship.x, ship.y) < 560) {
      st.bossSpawned = true; spawnEnemy(st, 'boss', lv.boss.x, lv.boss.y); st.events.push({ e: 'boss' }); st.shake = .8;
    }
    st.ambientT -= dt;
    if (st.ambientT <= 0) { st.ambientT = rnd(7, 11); if (st.enemies.length < 2 && !st.nestOpen) st.queue.push({ type: 'wisp', t: 0 }); }
  }
  for (let i = st.queue.length - 1; i >= 0; i--) {
    const q = st.queue[i]; q.t -= dt;
    if (q.t <= 0) { const p = pickSpawnPoint(st); if (p) spawnEnemy(st, q.type, p[0], p[1]); st.queue.splice(i, 1); }
  }

  /* nest */
  const wasOpen = st.nestOpen;
  st.nestOpen = got === st.ff.length && st.bossDead;
  if (st.nestOpen && !wasOpen) st.events.push({ e: 'nest' });
  if (st.nestOpen) {
    const c = Math.floor(ship.x / CELL), r = Math.floor(ship.y / CELL);
    if (lv.nest.some(n => n.c === c && n.r === r)) { st.phase = 'complete'; st.completeT = 3.2; st.events.push({ e: 'complete' }); }
  }
  return null;
}

function snapshot(st) {
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
  const s = st.ship;
  return {
    t: 's', idx: st.idx, ph: st.phase, ct: r1(st.completeT), it: r1(st.introT), tm: r2(st.time),
    sh: [r1(s.x), r1(s.y), r2(s.a), r1(s.vx), r1(s.vy), r2(s.shieldA), r2(s.lan[0].a), r2(s.lan[1].a), s.light, r2(s.inv)],
    cr: st.crew.map(c => [c.st, r2(c.travel)]),
    bl: st.bullets.map(b => [b.id, r1(b.x), r1(b.y), r2(b.a)]),
    bb: st.blobs.map(b => [b.id, r1(b.x), r1(b.y)]),
    en: st.enemies.map(e => [e.id, e.type, r1(e.x), r1(e.y), r2(e.hp / ETYPES[e.type].hp), e.flash > 0 ? 1 : 0, r2(e.mouth || 0), r2(e.t)]),
    ff: st.ff.map(f => [r1(f.x), r1(f.y), f.st]),
    cp: st.cps.map(b => b ? 1 : 0).join(''), no: st.nestOpen ? 1 : 0, bd: st.bossDead ? 1 : 0,
    sk: r2(st.shake), ht: r2(st.hurtT), pz: $('s-menu').hidden ? 0 : 1,
    ev: st.events.splice(0),
  };
}

/* ------------------------------------------------------------------ audio */
const audio = {
  ctx: null, muted: false,
  init() { try { this.muted = localStorage.getItem('ls-muted') === '1'; } catch (e) {} this.updateBtn(); },
  ensure() { if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ctx = new AC(); } if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); },
  toggle() { this.muted = !this.muted; try { localStorage.setItem('ls-muted', this.muted ? '1' : '0'); } catch (e) {} this.updateBtn(); if (!this.muted) { this.ensure(); this.tone(660, .15, 'sine', .05); } },
  updateBtn() { $('btn-sound').textContent = this.muted ? '🔇' : '🔊'; },
  tone(freq, dur, type = 'sine', gain = .08, when = 0, slide) {
    if (this.muted || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .01); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + .05);
  },
  noise(dur = .3, gain = .06, freq = 900) {
    if (this.muted || !this.ctx) return;
    const c = this.ctx, n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = .9; g.gain.value = gain;
    s.connect(f).connect(g).connect(c.destination); s.start();
  },
  lastShot: 0,
  shoot() { const n = performance.now(); if (n - this.lastShot < 70) return; this.lastShot = n; this.tone(880, .07, 'triangle', .018, 0, 440); },
  spark() { },
  pop(big) { this.noise(big ? .4 : .2, big ? .07 : .04, big ? 400 : 1200); this.tone(big ? 110 : 330, big ? .4 : .18, 'triangle', .04, 0, big ? 50 : 160); },
  block() { this.tone(1200, .12, 'sine', .04, 0, 1600); },
  hurt() { this.tone(120, .35, 'sawtooth', .05, 0, 60); this.noise(.3, .05, 300); },
  firefly(n) { const sc = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5]; const f = sc[(n - 1) % sc.length]; this.tone(f, .45, 'sine', .06); this.tone(f * 2, .25, 'triangle', .015); },
  checkpoint() { [659.25, 880, 1318.5].forEach((f, i) => this.tone(f, .5, 'sine', .05, i * .09)); },
  nest() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, .7, 'sine', .05, i * .12)); },
  dark() { [330, 262, 196].forEach((f, i) => this.tone(f, .6, 'sine', .06, i * .2)); },
  complete() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.tone(f, .8, 'sine', .055, i * .11)); },
  wave() { this.tone(196, .5, 'sine', .04, 0, 150); },
  boss() { this.tone(80, 1.2, 'sawtooth', .05, 0, 40); this.noise(.8, .05, 150); },
  spit() { this.tone(240, .15, 'square', .015, 0, 120); },
  bump() { this.noise(.12, .03, 200); },
  regen() { this.tone(1046.5, .25, 'sine', .025); },
};

/* ------------------------------------------------------------------ rendering */
const canvas = $('c'), ctx = canvas.getContext('2d');
const dark = document.createElement('canvas'), dctx = dark.getContext('2d');
let dpr = 1, scale = 1, cssW = 0, cssH = 0;
const cam = { x: 0, y: 0, init: false };
const particles = [];

function resize() {
  const rect = $('stage').getBoundingClientRect();
  cssW = Math.max(1, rect.width); cssH = Math.max(1, rect.height);
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = dark.width = Math.round(cssW * dpr); canvas.height = dark.height = Math.round(cssH * dpr);
  scale = Math.min(cssW / VIEW_W, cssH / (VIEW_W * 1.3));
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 100));

function spawnParticles(x, y, color, n, speed, size = 2, life = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = speed * (.3 + Math.random());
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: (.8 + Math.random() * .8) / life, color, size: size * (.6 + Math.random() * .8) });
  }
}
function glow(g, x, y, r, rgb, a0) {
  const grd = g.createRadialGradient(x, y, 0, x, y, r);
  grd.addColorStop(0, `rgba(${rgb},${a0})`); grd.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
}
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177; h ^= h >> 16; return (h >>> 0) / 4294967296; };

function drawStars(g, camx, camy, factor, chunk, count, size, alpha) {
  const ox = camx * factor, oy = camy * factor;
  const c0 = Math.floor((ox - cssW / 2) / chunk) - 1, c1 = Math.floor((ox + cssW / 2) / chunk) + 1;
  const r0 = Math.floor((oy - cssH / 2) / chunk) - 1, r1 = Math.floor((oy + cssH / 2) / chunk) + 1;
  g.fillStyle = '#dfe4ff';
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) for (let i = 0; i < count; i++) {
    const h1 = hash(cx * 7 + i * 131, cy * 13 + i * 17), h2 = hash(cx * 3 + i * 29, cy * 5 + i * 101), h3 = hash(cx + i, cy - i);
    const sx = cx * chunk + h1 * chunk - ox + cssW / 2, sy = cy * chunk + h2 * chunk - oy + cssH / 2;
    g.globalAlpha = alpha * (.4 + .6 * h3);
    g.beginPath(); g.arc(sx, sy, size * (.5 + h3), 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
}

function blobPath(g, x, y, r, t, seed, k = 3) {
  g.beginPath();
  for (let i = 0; i <= 26; i++) { const an = i / 26 * TAU, rr = r * (1 + .1 * Math.sin(an * k + t * 4 + seed)); g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
  g.closePath();
}

function drawEnemy(g, e, t) {
  const T = ETYPES[e.type], r = e.r;
  g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y, r * 2.4, '120,60,200', e.type === 'boss' ? .5 : .7); g.globalCompositeOperation = 'source-over';
  if (e.type === 'bat') {
    const flap = Math.sin(t * 16 + e.id) * .6, a = Math.atan2(e.vy, e.vx);
    g.save(); g.translate(e.x, e.y); g.rotate(a);
    g.fillStyle = '#120722'; g.strokeStyle = 'rgba(196,150,255,0.75)'; g.lineWidth = 1.5;
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(-2, s * 6); g.quadraticCurveTo(-14, s * (18 + flap * 10), -30, s * (10 + flap * 14)); g.quadraticCurveTo(-18, s * 8, -8, s * 2); g.closePath(); g.fill(); g.stroke();
    }
    g.beginPath(); g.ellipse(0, 0, 13, 10, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#efe6ff'; g.beginPath(); g.arc(4, -3.5, 2, 0, TAU); g.arc(4, 3.5, 2, 0, TAU); g.fill();
    g.restore();
  } else {
    g.fillStyle = e.type === 'boss' ? '#0d0419' : '#120722';
    blobPath(g, e.x, e.y, r, t, e.id, e.type === 'boss' ? 5 : 3); g.fill();
    g.strokeStyle = 'rgba(196,150,255,0.75)'; g.lineWidth = e.type === 'boss' ? 3 : 1.6; g.stroke();
    const es = e.type === 'boss' ? 7 : 2.2, ex = e.type === 'boss' ? 22 : 4.5, ey = e.type === 'boss' ? -10 : -2;
    g.fillStyle = '#efe6ff';
    g.beginPath(); g.arc(e.x - ex, e.y + ey, es, 0, TAU); g.fill(); g.beginPath(); g.arc(e.x + ex, e.y + ey, es, 0, TAU); g.fill();
    if (e.type === 'spitter' || e.type === 'boss') {
      const m = e.mouth || 0, mw = e.type === 'boss' ? 26 : 8, my = e.type === 'boss' ? 18 : 6;
      g.strokeStyle = m > 0 ? `rgba(220,160,255,${.5 + m})` : 'rgba(196,150,255,0.6)'; g.lineWidth = 2;
      g.beginPath(); g.arc(e.x, e.y + my, mw, Math.PI * .15, Math.PI * .85); g.stroke();
      if (m > 0) { g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y + my + 4, mw * 1.6, '200,140,255', m); g.globalCompositeOperation = 'source-over'; }
    }
  }
  if (e.flash > 0) { g.globalAlpha = .7; g.fillStyle = '#fff'; blobPath(g, e.x, e.y, r, t, e.id); g.fill(); g.globalAlpha = 1; }
}

function drawShip(g, v, t) {
  const s = v.ship;
  g.save(); g.translate(s.x, s.y); g.rotate(s.a);
  // hull
  const hull = () => { g.beginPath(); g.moveTo(38, 0); g.quadraticCurveTo(26, -28, -10, -27); g.quadraticCurveTo(-34, -26, -34, 0); g.quadraticCurveTo(-34, 26, -10, 27); g.quadraticCurveTo(26, 28, 38, 0); g.closePath(); };
  if (s.inv > 0 && Math.floor(t * 12) % 2 === 0) g.globalAlpha = .55;
  hull(); g.fillStyle = '#2b2550'; g.fill(); g.strokeStyle = '#9a8fe0'; g.lineWidth = 2; g.stroke();
  g.save(); g.scale(.78, .74); hull(); g.strokeStyle = 'rgba(255,255,255,0.09)'; g.lineWidth = 1.5; g.stroke(); g.restore();
  // station rings
  ST_POS.forEach(([x, y], i) => { g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, 7, 0, TAU); g.stroke(); });
  // lantern turrets
  for (let k = 0; k < 2; k++) {
    const [x, y] = ST_POS[k + 1], la = v.ship.lan[k] - s.a;
    g.fillStyle = '#ffe6a8'; g.beginPath(); g.arc(x, y, 3.5, 0, TAU); g.fill();
    g.strokeStyle = '#ffe6a8'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(la) * 12, y + Math.sin(la) * 12); g.stroke();
  }
  // mast lantern
  g.globalCompositeOperation = 'lighter'; glow(g, 0, 0, 30, '255,210,122', .8); g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(0, 0, 7.5, 0, TAU); g.fill();
  g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(-2, -2.5, 3, 0, TAU); g.fill();
  // crew
  v.crew.forEach((cm, i) => {
    if (cm.st < 0) return;
    let [x, y] = ST_POS[cm.st];
    if (cm.travel > 0 && cm.from >= 0 && cm.from !== undefined) { const [fx, fy] = ST_POS[cm.from]; const u = 1 - cm.travel / .3; x = lerp(fx, x, u); y = lerp(fy, y, u); }
    g.globalCompositeOperation = 'lighter'; glow(g, x, y, 16, i ? '95,227,217' : '255,179,71', .7); g.globalCompositeOperation = 'source-over';
    g.fillStyle = CREW_COLORS[i]; g.beginPath(); g.arc(x, y, 5.5, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(x - 1.8, y - 2, 2, 0, TAU); g.fill();
  });
  g.restore();
}

function render(v, now, dt) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#070a18'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!v || !v.lv) return;
  const lv = v.lv, s = v.ship, t = v.time;
  // camera
  const tx = s.x + s.vx * .35, ty = s.y + s.vy * .35;
  if (!cam.init || cam.lv !== lv) { cam.x = tx; cam.y = ty; cam.init = true; cam.lv = lv; }
  const k = 1 - Math.exp(-dt * 3.5); cam.x = lerp(cam.x, tx, k); cam.y = lerp(cam.y, ty, k);
  const halfW = cssW / 2 / scale, halfH = cssH / 2 / scale;
  cam.x = clamp(cam.x, halfW, lv.W - halfW); cam.y = clamp(cam.y, halfH, lv.H - halfH);
  const shx = (Math.random() - .5) * v.shake * 12, shy = (Math.random() - .5) * v.shake * 12;

  // sky
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, cssH); bg.addColorStop(0, '#0a0d24'); bg.addColorStop(1, '#070a18');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, cssW, cssH);
  drawStars(ctx, cam.x, cam.y, .12, 220, 5, 1.1, .55);
  drawStars(ctx, cam.x, cam.y, .3, 300, 2, 1.8, .35);

  // world transform
  const S = scale * dpr;
  const offx = (cssW / 2 - cam.x * scale + shx) * dpr, offy = (cssH / 2 - cam.y * scale + shy) * dpr;
  ctx.setTransform(S, 0, 0, S, offx, offy);
  const c0 = Math.max(0, Math.floor((cam.x - halfW) / CELL) - 1), c1 = Math.min(lv.cols - 1, Math.floor((cam.x + halfW) / CELL) + 1);
  const r0 = Math.max(0, Math.floor((cam.y - halfH) / CELL) - 1), r1 = Math.min(lv.rows - 1, Math.floor((cam.y + halfH) / CELL) + 1);

  // cave: rim pass, then body pass
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (lv.grid[r][c] !== '#') continue;
    const edge = !isSolid(lv, c - 1, r) || !isSolid(lv, c + 1, r) || !isSolid(lv, c, r - 1) || !isSolid(lv, c, r + 1) || !isSolid(lv, c - 1, r - 1) || !isSolid(lv, c + 1, r - 1) || !isSolid(lv, c - 1, r + 1) || !isSolid(lv, c + 1, r + 1);
    if (!edge) continue;
    const x = (c + .5) * CELL, y = (r + .5) * CELL, d = dist(x, y, s.x, s.y), f = clamp(1 - d / 560, 0, 1);
    ctx.fillStyle = `rgba(${Math.round(70 + 90 * f)},${Math.round(72 + 70 * f)},${Math.round(140 + 60 * f)},${.5 + .5 * f})`;
    const hb = hash(c, r);
    ctx.beginPath(); ctx.arc(x + (hb - .5) * 8, y + (hash(r, c) - .5) * 8, CELL * (.6 + hb * .08), 0, TAU); ctx.fill();
  }
  // soft highlight along the scalloped edge
  ctx.lineWidth = 1.5;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (lv.grid[r][c] !== '#') continue;
    if (isSolid(lv, c - 1, r) && isSolid(lv, c + 1, r) && isSolid(lv, c, r - 1) && isSolid(lv, c, r + 1) && isSolid(lv, c - 1, r - 1) && isSolid(lv, c + 1, r - 1) && isSolid(lv, c - 1, r + 1) && isSolid(lv, c + 1, r + 1)) continue;
    const x = (c + .5) * CELL, y = (r + .5) * CELL, f = clamp(1 - dist(x, y, s.x, s.y) / 560, 0, 1), hb = hash(c, r);
    ctx.strokeStyle = `rgba(200,205,255,${.06 + .22 * f})`;
    ctx.beginPath(); ctx.arc(x + (hb - .5) * 8, y + (hash(r, c) - .5) * 8, CELL * (.6 + hb * .08), 0, TAU); ctx.stroke();
  }
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (lv.grid[r][c] !== '#') continue;
    const f = clamp(1 - dist((c + .5) * CELL, (r + .5) * CELL, s.x, s.y) / 600, 0, 1);
    ctx.fillStyle = `rgb(${Math.round(22 + 26 * f)},${Math.round(25 + 24 * f)},${Math.round(58 + 40 * f)})`;
    ctx.fillRect(c * CELL - 2, r * CELL - 2, CELL + 4, CELL + 4);
  }
  // a little inner texture on rock
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (lv.grid[r][c] === '#') { const h = hash(c * 3, r * 7); ctx.beginPath(); ctx.arc(c * CELL + 12 + h * 40, r * CELL + 12 + hash(r, c) * 40, 6 + h * 10, 0, TAU); ctx.fill(); }

  // nest
  {
    const n = lv.nestC, open = v.nestOpen, pulse = 1 + Math.sin(t * 2.5) * .05;
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, n.x, n.y, n.r * (open ? 2.2 : 1.3) * pulse, '255,214,150', open ? .5 : .12); ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = open ? 'rgba(255,224,170,0.9)' : 'rgba(255,224,170,0.3)'; ctx.lineWidth = 2; ctx.setLineDash([6, 8]); ctx.lineDashOffset = -t * 20;
    ctx.beginPath(); ctx.arc(n.x, n.y, n.r * .9, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,214,150,0.35)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(n.x, n.y + 8 + i * 5, n.r * .55 - i * 6, n.r * .22 - i * 2, 0, Math.PI * .1, Math.PI * .9); ctx.stroke(); }
    if (!open) { ctx.fillStyle = 'rgba(255,224,170,0.6)'; ctx.font = '600 13px -apple-system, "Segoe UI", Roboto, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(v.bossDead ? 'gather every firefly' : 'something waits here', n.x, n.y - n.r * .9 - 14); }
  }
  // checkpoints
  lv.checkpoints.forEach((c, i) => {
    const lit = v.cps[i], pulse = 1 + Math.sin(t * 3 + i) * .08;
    if (lit) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, c.x, c.y, 60 * pulse, '138,215,255', .5); ctx.globalCompositeOperation = 'source-over'; }
    ctx.fillStyle = lit ? '#e6f7ff' : '#3a4f7a'; ctx.strokeStyle = lit ? '#8ad7ff' : '#5a7ab0'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(c.x, c.y - 16 * pulse); ctx.lineTo(c.x + 9, c.y); ctx.lineTo(c.x, c.y + 16 * pulse); ctx.lineTo(c.x - 9, c.y); ctx.closePath(); ctx.fill(); ctx.stroke();
  });
  // idle fireflies
  v.ff.forEach((f, i) => {
    if (f.st) return;
    const b = .6 + .4 * Math.sin(t * 4 + i * 1.7), bob = Math.sin(t * 1.5 + i) * 4;
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, f.x, f.y + bob, 22, '216,255,122', .55 * b); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(240,255,190,${.6 + .4 * b})`; ctx.beginPath(); ctx.arc(f.x, f.y + bob, 3, 0, TAU); ctx.fill();
  });
  // lantern arc hints for manned lights
  v.crew.forEach((cm, i) => {
    if ((cm.st === 1 || cm.st === 2) && cm.travel <= 0) {
      const centre = cm.st === 1 ? s.a : s.a + Math.PI;
      ctx.fillStyle = i ? 'rgba(95,227,217,0.05)' : 'rgba(255,179,71,0.05)';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.arc(s.x, s.y, 150, centre - LANTERN_ARC / 2, centre + LANTERN_ARC / 2); ctx.closePath(); ctx.fill();
    }
  });
  // blobs
  v.blobs.forEach(b => {
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, 18, '160,90,255', .6); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#2a1050'; ctx.strokeStyle = 'rgba(196,150,255,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(b.x, b.y, 7, 0, TAU); ctx.fill(); ctx.stroke();
  });
  // enemies
  v.enemies.forEach(e => drawEnemy(ctx, e, t));
  // bullets
  ctx.lineCap = 'round';
  v.bullets.forEach(b => {
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, 12, '255,210,122', .7); ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#fff2b8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - Math.cos(b.a) * 16, b.y - Math.sin(b.a) * 16); ctx.stroke();
  });
  // ship light on the cave
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, s.x, s.y, 230, '255,200,120', .2); ctx.globalCompositeOperation = 'source-over';
  // shield
  {
    const manned = v.crew.some(cm => cm.st === 3 && cm.travel <= 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(159,243,236,${manned ? .35 : .18})`; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(s.x, s.y, SHIELD_R, s.shieldA - SHIELD_ARC / 2, s.shieldA + SHIELD_ARC / 2); ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = manned ? '#c9fffa' : 'rgba(159,243,236,0.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(s.x, s.y, SHIELD_R, s.shieldA - SHIELD_ARC / 2, s.shieldA + SHIELD_ARC / 2); ctx.stroke();
  }
  drawShip(ctx, v, t);
  // following fireflies
  v.ff.forEach((f, i) => {
    if (!f.st) return;
    const b = .6 + .4 * Math.sin(t * 5 + i * 1.3);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, f.x, f.y, 14, '216,255,122', .6 * b); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(240,255,190,${.7 + .3 * b})`; ctx.beginPath(); ctx.arc(f.x, f.y, 2.5, 0, TAU); ctx.fill();
  });
  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt * p.decay; if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .95; p.vy *= .95;
    ctx.globalAlpha = p.life; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * p.life, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // darkness with holes of light
  dctx.setTransform(1, 0, 0, 1, 0, 0); dctx.globalCompositeOperation = 'source-over';
  dctx.fillStyle = 'rgba(4,6,16,0.5)'; dctx.fillRect(0, 0, dark.width, dark.height);
  dctx.globalCompositeOperation = 'destination-out';
  dctx.setTransform(S, 0, 0, S, offx, offy);
  glow(dctx, s.x, s.y, 430, '0,0,0', 1);
  lv.checkpoints.forEach((c, i) => { if (v.cps[i]) glow(dctx, c.x, c.y, 160, '0,0,0', .9); });
  glow(dctx, lv.nestC.x, lv.nestC.y, v.nestOpen ? 300 : 170, '0,0,0', .9);
  v.ff.forEach(f => { if (!f.st) glow(dctx, f.x, f.y, 70, '0,0,0', .8); });
  v.bullets.forEach(b => glow(dctx, b.x, b.y, 40, '0,0,0', .8));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(dark, 0, 0);

  // screen-space overlays
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vg = ctx.createRadialGradient(cssW / 2, cssH / 2, cssH * .3, cssW / 2, cssH / 2, cssH * .8);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, cssW, cssH);
  if (v.hurtT > 0) { const hg = ctx.createRadialGradient(cssW / 2, cssH / 2, cssH * .25, cssW / 2, cssH / 2, cssH * .75); hg.addColorStop(0, 'rgba(255,70,90,0)'); hg.addColorStop(1, `rgba(255,70,90,${v.hurtT * .9})`); ctx.fillStyle = hg; ctx.fillRect(0, 0, cssW, cssH); }
  // boss bar
  const boss = v.enemies.find(e => e.type === 'boss');
  if (boss) {
    const w = Math.min(300, cssW - 40), x = (cssW - w) / 2, y = 14;
    ctx.fillStyle = 'rgba(7,10,24,0.7)'; ctx.beginPath(); ctx.roundRect(x - 4, y - 4, w + 8, 16, 8); ctx.fill();
    ctx.fillStyle = '#3a1a66'; ctx.beginPath(); ctx.roundRect(x, y, w, 8, 4); ctx.fill();
    ctx.fillStyle = '#c496ff'; ctx.beginPath(); ctx.roundRect(x, y, w * clamp(boss.hpf, 0, 1), 8, 4); ctx.fill();
  }
  if (v.phase === 'complete') {
    const a = clamp((3.2 - v.completeT) * 2, 0, 1);
    ctx.fillStyle = `rgba(7,10,24,${a * .55})`; ctx.fillRect(0, 0, cssW, cssH);
    ctx.globalAlpha = a; ctx.fillStyle = '#fff3cf'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('✦  Safe in the nest  ✦', cssW / 2, cssH / 2 - 14);
    ctx.font = '15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'; ctx.fillStyle = '#c9c2ff';
    ctx.fillText(v.idx + 1 < LEVELS.length ? 'Next: ' + LEVELS[v.idx + 1].name : 'That was the last cave', cssW / 2, cssH / 2 + 18);
    ctx.globalAlpha = 1;
  }
  // joysticks
  for (const j of Object.values(sticks)) {
    ctx.globalAlpha = .9;
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(j.bx, j.by, 46, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
    ctx.fillStyle = (j.orb === 1 ? 'rgba(95,227,217,' : 'rgba(255,179,71,') + '0.75)';
    ctx.beginPath(); ctx.arc(j.bx + j.dx * 46, j.by + j.dy * 46, 20, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

/* ------------------------------------------------------------------ input */
const sticks = {}; const keys = {};
let mode = null, me = 0;
canvas.addEventListener('pointerdown', e => {
  if (!mode) return; audio.ensure();
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (Object.keys(sticks).length) return;
  sticks[e.pointerId] = { bx: x, by: y, dx: 0, dy: 0, orb: me };
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  e.preventDefault();
});
canvas.addEventListener('pointermove', e => {
  const j = sticks[e.pointerId]; if (!j) return;
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let dx = x - j.bx, dy = y - j.by; const d = Math.hypot(dx, dy), max = 46;
  if (d > max) { j.bx = x - dx / d * max; j.by = y - dy / d * max; dx = dx / d * max; dy = dy / d * max; }
  j.dx = dx / max; j.dy = dy / max; e.preventDefault();
});
const endStick = e => { delete sticks[e.pointerId]; };
canvas.addEventListener('pointerup', endStick); canvas.addEventListener('pointercancel', endStick);
window.addEventListener('keydown', e => { const k = e.key.toLowerCase(); keys[k] = true; if (k.startsWith('arrow') || k === ' ') e.preventDefault(); if (/^[1-4]$/.test(k) && running) requestStation(+k - 1); });
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
function myInput() {
  let x = 0, y = 0;
  for (const j of Object.values(sticks)) { x += j.dx; y += j.dy; }
  if (keys['a'] || keys['arrowleft']) x -= 1; if (keys['d'] || keys['arrowright']) x += 1; if (keys['w'] || keys['arrowup']) y -= 1; if (keys['s'] || keys['arrowdown']) y += 1;
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  return { x, y };
}
const forced = [null, null];
window.__ls = { setInput(i, x, y) { forced[i] = x === null ? null : { x, y }; }, get state() { return state; }, get mode() { return mode; }, station(i, s) { setStation(i, s); } };

/* ------------------------------------------------------------------ networking */
const net = {
  peer: null, conn: null, code: null, role: null, wantReconnect: false, retryT: null,
  status(s, isErr) { const el = this.role === 'host' ? $('host-status') : $('join-status'); if (el) { el.textContent = s; el.classList.toggle('err', !!isErr); } },
  genCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; },
  host() {
    this.role = 'host'; this.code = this.genCode(); this.wantReconnect = true;
    $('host-code').textContent = this.code; $('wait-code').textContent = this.code;
    this.status('Connecting to the matchmaking service…'); this.destroyPeer();
    const p = this.peer = new Peer(PEER_PREFIX + this.code, { debug: 1 });
    p.on('open', () => { if (this.peer !== p) return; this.status('Waiting for your partner…'); setConn('warn'); });
    p.on('connection', c => { if (this.peer !== p) return; if (this.conn && this.conn.open) { c.close(); return; } this.attach(c); });
    p.on('disconnected', () => { if (this.peer === p && this.wantReconnect) setTimeout(() => { try { if (this.peer === p && !p.destroyed) p.reconnect(); } catch (e) {} }, 800); });
    p.on('error', err => { if (this.peer !== p) return; if (err.type === 'unavailable-id') { this.host(); return; } this.status(friendlyError(err), true); setConn('warn'); });
  },
  join(code) {
    this.role = 'guest'; this.code = code; this.wantReconnect = true; $('wait-code').textContent = code;
    this.status('Connecting to the matchmaking service…'); this.destroyPeer();
    const p = this.peer = new Peer({ debug: 1 });
    p.on('open', () => { if (this.peer === p) this.dial(); });
    p.on('disconnected', () => { if (this.peer === p && this.wantReconnect) setTimeout(() => { try { if (this.peer === p && !p.destroyed) p.reconnect(); } catch (e) {} }, 800); });
    p.on('error', err => {
      if (this.peer !== p) return;
      if (err.type === 'peer-unavailable') { this.status('No game with that code yet. Is your partner on the "Your code" screen? Trying again…', true); this.scheduleDial(2500); return; }
      this.status(friendlyError(err), true); setConn('warn');
    });
  },
  dial() { if (!this.peer || this.peer.destroyed || this.role !== 'guest') return; this.status('Looking for ' + this.code + '…'); const c = this.peer.connect(PEER_PREFIX + this.code, { serialization: 'json', reliable: true }); if (c) this.attach(c); },
  scheduleDial(ms) { clearTimeout(this.retryT); if (this.wantReconnect) this.retryT = setTimeout(() => this.dial(), ms); },
  attach(c) {
    this.conn = c;
    c.on('open', () => { if (this.conn !== c) return; setConn('ok'); this.status('Connected'); onConnected(); });
    c.on('data', d => { if (this.conn === c) onMessage(d); });
    c.on('close', () => { if (this.conn !== c) return; this.conn = null; setConn('warn'); onDisconnected(); if (this.role === 'guest') this.scheduleDial(1200); });
    c.on('error', () => { if (this.conn !== c) return; setConn('warn'); if (this.role === 'guest') this.scheduleDial(2000); });
  },
  send(msg) { const c = this.conn; if (c && c.open) { try { c.send(msg); } catch (e) {} } },
  get connected() { return !!(this.conn && this.conn.open); },
  destroyPeer() { clearTimeout(this.retryT); if (this.peer) { try { this.peer.destroy(); } catch (e) {} } this.peer = null; this.conn = null; },
  leave() { this.wantReconnect = false; this.destroyPeer(); this.role = null; },
};
function friendlyError(err) {
  switch (err.type) {
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed': return 'Could not reach the matchmaking service. Check the connection and try again.';
    case 'browser-incompatible': return 'This browser cannot make direct connections. Try Safari or Chrome.';
    default: return 'Connection problem: ' + (err.type || err.message || 'unknown');
  }
}
function setConn(s) { $('conn-dot').className = s; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !net.role) return;
  try { if (net.peer && net.peer.disconnected && !net.peer.destroyed) net.peer.reconnect(); } catch (e) {}
  if (net.role === 'guest' && !net.connected) net.scheduleDial(500);
  requestWakeLock();
});

/* ------------------------------------------------------------------ game flow */
let state = null, remote = null, running = false, partnerPaused = false, guestInput = { x: 0, y: 0 };
let lastFrame = 0, acc = 0, lastSnapSent = 0, lastInputSent = 0, lastInput = null, toastT = null, introShownFor = -1;
const screens = ['s-title', 's-howto', 's-host', 's-join', 's-menu', 's-wait', 's-end'];
function show(id) { screens.forEach(s => { $(s).hidden = s !== id; }); }
function hideScreens() { screens.forEach(s => { $(s).hidden = true; }); }
function toast(text, ms = 2200) { const el = $('toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); }
function showIntro(idx) {
  if (introShownFor === idx) return; introShownFor = idx;
  const el = $('intro'); el.querySelector('.n').textContent = `Cave ${idx + 1} of ${LEVELS.length}`; el.querySelector('.t').textContent = LEVELS[idx].name; el.querySelector('.h').textContent = LEVELS[idx].hint;
  el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 3400);
}
let wakeLock = null;
async function requestWakeLock() { try { if ('wakeLock' in navigator && running && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) {} }

function applyCrewColors() {
  document.documentElement.style.setProperty('--me', CREW_COLORS[me]);
  document.documentElement.style.setProperty('--partner', CREW_COLORS[1 - me]);
}
let hudCache = '';
function updateHud(v) {
  if (!v || !v.lv) return;
  const got = v.ff.filter(f => f.st).length;
  const key = `${v.idx}|${got}|${v.ff.length}|${v.ship.light}|${v.crew.map(c => c.st + ':' + (c.travel > 0 ? 1 : 0)).join(',')}`;
  if (key === hudCache) return; hudCache = key;
  $('hud-level').querySelector('.name').textContent = `${v.idx + 1} · ${v.lv.name}`;
  $('hud-ff').textContent = `✦ ${got}/${v.ff.length}`;
  const pips = $('pips'); if (pips.children.length !== LIGHT_MAX) { pips.innerHTML = ''; for (let i = 0; i < LIGHT_MAX; i++) { const d = document.createElement('span'); d.className = 'pip'; pips.appendChild(d); } }
  [...pips.children].forEach((p, i) => p.classList.toggle('on', i < v.ship.light));
  document.querySelectorAll('.st').forEach(b => {
    const st = +b.dataset.st; const mine = v.crew[me] && v.crew[me].st === st, partner = v.crew[1 - me] && v.crew[1 - me].st === st;
    b.classList.toggle('mine', mine); b.classList.toggle('partner', partner); b.classList.toggle('travel', mine && v.crew[me].travel > 0);
  });
}

function startGame(asMode) {
  mode = asMode; me = asMode === 'guest' ? 1 : 0; applyCrewColors();
  hideScreens(); $('hud').hidden = false; $('stations').classList.add('on');
  particles.length = 0; cam.init = false; hudCache = ''; introShownFor = -1;
  if (mode !== 'guest') { state = newState(0); if (mode === 'solo') state.crew[1].st = -1; showIntro(0); }
  else remote = { snaps: [], lv: null, idx: -1 };
  running = true; lastFrame = performance.now(); acc = 0;
  resize(); requestWakeLock();
  if (mode === 'solo') setConn('ok');
  requestAnimationFrame(frame);
}
function loadLevel(idx) {
  if (idx >= LEVELS.length) { state.phase = 'end'; show('s-end'); return; }
  const crew = state.crew.map(c => ({ st: c.st, travel: 0 }));
  state = newState(idx, crew); cam.init = false; showIntro(idx); state.events.push({ e: 'level', idx });
}
function endGame() {
  running = false; mode = null; state = null; remote = null; partnerPaused = false;
  for (const k in sticks) delete sticks[k];
  net.leave(); setConn('');
  $('hud').hidden = true; $('stations').classList.remove('on'); $('intro').classList.remove('show'); $('toast').classList.remove('show');
  if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
  show('s-title');
}

function setStation(i, s) { // host-side
  if (!state) return;
  const cm = state.crew[i]; if (!cm || cm.st === s || s < 0 || s > 3) return;
  if (state.crew.some((o, j) => j !== i && o.st === s)) return;
  cm.from = cm.st; cm.st = s; cm.travel = .3;
}
function requestStation(s) {
  if (!running) return; audio.ensure();
  if (mode === 'guest') net.send({ t: 'cmd', c: 'st', s }); else setStation(me, s);
}

function handleEvents(evs) {
  evs.forEach(ev => {
    switch (ev.e) {
      case 'shoot': audio.shoot(); break;
      case 'spark': spawnParticles(ev.x, ev.y, '#ffe9a8', 5, 90, 1.6, .5); break;
      case 'pop': audio.pop(ev.big); spawnParticles(ev.x, ev.y, '#c496ff', ev.big ? 40 : 14, ev.big ? 160 : 90, ev.big ? 3 : 2, ev.big ? 1.4 : .8); break;
      case 'block': audio.block(); spawnParticles(ev.x, ev.y, '#c9fffa', 10, 120, 1.8, .5); break;
      case 'hurt': audio.hurt(); break;
      case 'bump': audio.bump(); break;
      case 'firefly': audio.firefly(ev.n); spawnParticles(ev.x, ev.y, '#d8ff7a', 12, 60, 1.6, .9); break;
      case 'checkpoint': audio.checkpoint(); toast('✦ Crystal lit — you’ll return here'); spawnParticles(ev.x, ev.y, '#8ad7ff', 24, 110, 2, 1.2); break;
      case 'nest': audio.nest(); toast('The nest is open. Fly home!', 3000); break;
      case 'dark': audio.dark(); toast('The lantern went dark… back to the last crystal', 3200); break;
      case 'complete': audio.complete(); break;
      case 'wave': audio.wave(); break;
      case 'boss': audio.boss(); toast('The Big Dark wakes', 3000); break;
      case 'bossdead': toast('The Big Dark is gone ✦', 3000); break;
      case 'spit': audio.spit(); break;
      case 'regen': audio.regen(); break;
      case 'level': break;
    }
  });
}

function setPartnerPaused(on) {
  partnerPaused = on; if (!running) return;
  if (on) { $('wait-title').textContent = 'Your partner paused the game'; $('wait-sub').textContent = 'It carries on as soon as they tap Keep playing.'; $('wait-code').style.display = 'none'; show('s-wait'); }
  else if (!$('s-wait').hidden && net.connected) hideScreens();
}
function onConnected() {
  partnerPaused = false;
  if (!running) { startGame(net.role === 'host' ? 'host' : 'guest'); show('s-howto'); }
  else hideScreens();
  net.send({ t: 'hello', v: 1 });
}
function onDisconnected() {
  if (!running) return;
  $('wait-title').textContent = net.role === 'host' ? 'Your partner\'s light flickered…' : 'Reconnecting to your partner…';
  $('wait-sub').textContent = net.role === 'host' ? 'Waiting for them to come back. The code is still' : 'Hold on, trying to find them again.';
  $('wait-code').style.display = net.role === 'host' ? '' : 'none';
  show('s-wait');
}
function onMessage(d) {
  if (!d || typeof d !== 'object') return;
  if (net.role === 'host') {
    if (d.t === 'in') guestInput = { x: clamp(+d.x || 0, -1, 1), y: clamp(+d.y || 0, -1, 1) };
    else if (d.t === 'cmd' && d.c === 'st') setStation(1, d.s | 0);
    else if (d.t === 'cmd' && d.c === 'pause') setPartnerPaused(true);
    else if (d.t === 'cmd' && d.c === 'resume') setPartnerPaused(false);
    else if (d.t === 'cmd' && state) applyCommand(d.c);
  } else if (d.t === 's' && remote) {
    if (!!d.pz !== partnerPaused && $('s-menu').hidden) setPartnerPaused(!!d.pz);
    remote.snaps.push({ t: performance.now(), s: d }); if (remote.snaps.length > 6) remote.snaps.shift();
    if (d.idx !== remote.idx) { remote.idx = d.idx; remote.lv = parseLevel(d.idx); cam.init = false; showIntro(d.idx); }
    if (d.ev && d.ev.length) handleEvents(d.ev);
    if (d.ph === 'end') show('s-end'); else if (!$('s-end').hidden) hideScreens();
  }
}
function applyCommand(c) {
  if (!state) return;
  if (c === 'restart') loadLevel(state.idx);
  else if (c === 'skip') loadLevel(Math.min(LEVELS.length - 1, state.idx + 1));
  else if (c === 'again') { loadLevel(0); hideScreens(); }
}

function guestView(now) {
  const sn = remote.snaps; if (!sn.length || !remote.lv) return null;
  const rt = now - SNAP_MS * 1.6;
  let a = sn[0], b = sn[0];
  for (let i = 0; i < sn.length; i++) { if (sn[i].t <= rt) a = sn[i]; if (sn[i].t >= rt) { b = sn[i]; break; } b = sn[i]; }
  const u = b.t > a.t ? clamp((rt - a.t) / (b.t - a.t), 0, 1) : 1;
  const A = a.s, B = b.s, L = sn[sn.length - 1].s;
  const byId = (arr) => { const m = new Map(); arr.forEach(x => m.set(x[0], x)); return m; };
  const Ab = byId(A.bl), Ae = byId(A.en), Abb = byId(A.bb);
  return {
    lv: remote.lv, idx: L.idx, phase: L.ph, completeT: L.ct, introT: L.it, time: lerp(A.tm, B.tm, u), shake: L.sk, hurtT: L.ht, nestOpen: !!L.no, bossDead: !!L.bd,
    ship: { x: lerp(A.sh[0], B.sh[0], u), y: lerp(A.sh[1], B.sh[1], u), a: lerpAngle(A.sh[2], B.sh[2], u), vx: B.sh[3], vy: B.sh[4], shieldA: lerpAngle(A.sh[5], B.sh[5], u), lan: [lerpAngle(A.sh[6], B.sh[6], u), lerpAngle(A.sh[7], B.sh[7], u)], light: L.sh[8], inv: L.sh[9] },
    crew: L.cr.map((c, i) => ({ st: c[0], travel: c[1], from: (A.cr[i] && A.cr[i][0] !== c[0]) ? A.cr[i][0] : undefined })),
    bullets: B.bl.map(x => { const p = Ab.get(x[0]); return { x: p ? lerp(p[1], x[1], u) : x[1], y: p ? lerp(p[2], x[2], u) : x[2], a: x[3] }; }),
    blobs: B.bb.map(x => { const p = Abb.get(x[0]); return { x: p ? lerp(p[1], x[1], u) : x[1], y: p ? lerp(p[2], x[2], u) : x[2] }; }),
    enemies: B.en.map(x => { const p = Ae.get(x[0]); return { id: x[0], type: x[1], x: p ? lerp(p[2], x[2], u) : x[2], y: p ? lerp(p[3], x[3], u) : x[3], hpf: x[4], flash: x[5], mouth: x[6], t: x[7], r: ETYPES[x[1]].r, vx: p ? x[2] - p[2] : 0, vy: p ? x[3] - p[3] : 0 }; }),
    ff: B.ff.map((x, i) => ({ x: A.ff[i] ? lerp(A.ff[i][0], x[0], u) : x[0], y: A.ff[i] ? lerp(A.ff[i][1], x[1], u) : x[1], st: x[2] })),
    cps: [...L.cp].map(c => c === '1'),
  };
}
function hostView(st) {
  // same shape the renderer expects
  return { lv: st.lv, idx: st.idx, phase: st.phase, completeT: st.completeT, introT: st.introT, time: st.time, shake: st.shake, hurtT: st.hurtT, nestOpen: st.nestOpen, bossDead: st.bossDead,
    ship: { x: st.ship.x, y: st.ship.y, a: st.ship.a, vx: st.ship.vx, vy: st.ship.vy, shieldA: st.ship.shieldA, lan: [st.ship.lan[0].a, st.ship.lan[1].a], light: st.ship.light, inv: st.ship.inv },
    crew: st.crew, bullets: st.bullets, blobs: st.blobs,
    enemies: st.enemies.map(e => ({ id: e.id, type: e.type, x: e.x, y: e.y, hpf: e.hp / ETYPES[e.type].hp, flash: e.flash, mouth: e.mouth || 0, t: e.t, r: e.r, vx: e.vx, vy: e.vy })),
    ff: st.ff, cps: st.cps };
}

function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - lastFrame) / 1000); lastFrame = now;
  let view = null;
  if (mode === 'host' || mode === 'solo') {
    const paused = (mode === 'host' && (!net.connected || partnerPaused)) || !$('s-menu').hidden;
    if (!paused && state && state.phase !== 'end') {
      const inputs = [forced[0] || myInput(), mode === 'solo' ? (forced[1] || { x: 0, y: 0 }) : guestInput];
      acc += dt;
      while (acc >= 1 / 60) {
        acc -= 1 / 60;
        if (step(state, inputs, 1 / 60) === 'next') { loadLevel(state.idx + 1); if (state.phase === 'end') break; }
      }
      if (state.events.length) { handleEvents(state.events); if (mode === 'solo') state.events.length = 0; }
    }
    view = state ? hostView(state) : null;
    if (view) updateHud(view);
    if (mode === 'host' && net.connected && now - lastSnapSent >= SNAP_MS) { lastSnapSent = now; net.send(snapshot(state)); }
  } else if (mode === 'guest') {
    const inp = forced[1] || myInput();
    if (now - lastInputSent >= INPUT_MS && (!lastInput || inp.x !== lastInput.x || inp.y !== lastInput.y || now - lastInputSent > 400)) {
      lastInputSent = now; lastInput = inp; net.send({ t: 'in', x: Math.round(inp.x * 100) / 100, y: Math.round(inp.y * 100) / 100 });
    }
    view = guestView(now); if (view) updateHud(view);
  }
  render(view, now, dt);
}

/* ------------------------------------------------------------------ UI wiring */
audio.init();
document.querySelectorAll('.st').forEach(b => { b.addEventListener('pointerdown', e => { e.preventDefault(); requestStation(+b.dataset.st); }); });
$('btn-host').onclick = () => { audio.ensure(); show('s-host'); net.host(); };
$('btn-join').onclick = () => { audio.ensure(); show('s-join'); $('join-status').textContent = ''; setTimeout(() => $('join-code').focus(), 50); };
$('btn-solo').onclick = () => { audio.ensure(); startGame('solo'); show('s-howto'); };
$('btn-howto-go').onclick = () => { audio.ensure(); hideScreens(); };
$('btn-host-cancel').onclick = () => { net.leave(); setConn(''); show('s-title'); };
$('btn-join-cancel').onclick = () => { net.leave(); setConn(''); show('s-title'); };
$('btn-join-go').onclick = () => {
  const code = $('join-code').value.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { $('join-status').textContent = 'The code is 4 letters.'; return; }
  $('join-code').value = code; $('join-code').blur(); audio.ensure(); net.join(code);
};
$('join-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-join-go').click(); });
$('join-code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
$('btn-sound').onclick = () => audio.toggle();
$('btn-menu').onclick = () => { if (!running) return; show('s-menu'); if (mode === 'guest') net.send({ t: 'cmd', c: 'pause' }); };
$('btn-resume').onclick = () => { hideScreens(); if (mode === 'guest') net.send({ t: 'cmd', c: 'resume' }); };
$('btn-restart').onclick = () => { hideScreens(); if (mode === 'guest') { net.send({ t: 'cmd', c: 'restart' }); net.send({ t: 'cmd', c: 'resume' }); } else applyCommand('restart'); };
$('btn-skip').onclick = () => { hideScreens(); if (mode === 'guest') { net.send({ t: 'cmd', c: 'skip' }); net.send({ t: 'cmd', c: 'resume' }); } else applyCommand('skip'); };
$('btn-leave').onclick = endGame; $('btn-wait-leave').onclick = endGame; $('btn-end-leave').onclick = endGame;
$('btn-again').onclick = () => { if (mode === 'guest') net.send({ t: 'cmd', c: 'again' }); else applyCommand('again'); };

resize(); render(null, 0, 0);
})();
