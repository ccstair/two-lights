/* The crew's hands on the ship: walking, aiming, firing, flying, and going dark. */
import { adiff, clamp, dist, lerp, lerpAngle, norm, rnd } from '../../engine/math.js';
import { gTier } from '../content/gems.js';
import { BOSS_DEF, STATIC } from '../content/shadows.js';
import { BULLET_LIFE, BULLET_SPEED, CUR_SPEED, DASH_SPEED, DASH_T, FIREFLY, FIRE_INTERVAL, LANTERN_ARC, LIGHT_MAX, REGEN_EVERY, SHIELD_TURN, SHIP_MAX, SHIP_R, STATION, ST_POS, WALL_HURT, ZERO, dashCooldown, helmProfile } from '../content/tuning.js';
import { damageEnemy, hurtShip, igniteNear, riseBoss } from './combat.js';
import { collide, curAt, solidAt } from './sea.js';
import { say } from './story.js';

// every hand does what its station does. Says which of the helm and the shield a hand is working
export function crewWork(st, inputs, dt) {
  const held = { helm: false, shield: false };
  st.crew.forEach((cm, i) => {
    cm.travel = Math.max(0, cm.travel - dt);
    if (cm.station < 0 || cm.travel > 0) return;
    const inp = inputs[i] || ZERO, mag = Math.min(1, Math.hypot(inp.x, inp.y));
    if (cm.station === STATION.HELM) { if (steerHelm(st, inp, mag, dt)) held.helm = true; }
    else if (cm.station === STATION.FRONT_LIGHT || cm.station === STATION.BACK_LIGHT) workLight(st, cm.station, inp, mag, dt);
    else if (cm.station === STATION.SHIELD && mag > .15) { turnShield(st.ship, inp, dt); held.shield = true; }
  });
  return held;
}

function steerHelm(st, inp, mag, dt) {
  const { ship } = st, hg = st.gems[STATION.HELM], held = mag > .02;
  if (held && ship.dash <= 0) {
    const P = helmProfile(hg), want = mag * (SHIP_MAX * P.top), m0 = Math.hypot(inp.x, inp.y), k = Math.min(1, dt * P.resp);
    ship.vx = lerp(ship.vx, inp.x / m0 * want, k); ship.vy = lerp(ship.vy, inp.y / m0 * want, k);
  }
  const dasher = hg && (hg.k === 'ember' || hg.k === 'comet' || hg.k === 'phoenix');
  if (dasher && inp.d && ship.dashCool <= 0 && ship.dash <= 0) startDash(st, inp, mag);
  return held;
}

// the dash: asked for with a tap of its own, in the direction of the push (or dead ahead with the stick at rest). Never by reaching
function startDash(st, inp, mag) {
  const { ship } = st, m0 = Math.hypot(inp.x, inp.y), ux = mag > .2 ? inp.x / m0 : Math.cos(ship.a), uy = mag > .2 ? inp.y / m0 : Math.sin(ship.a);
  ship.dash = DASH_T; ship.dashCool = dashCooldown(st.gems[STATION.HELM]); ship.vx = ux * DASH_SPEED; ship.vy = uy * DASH_SPEED; ship.inv = Math.max(ship.inv, DASH_T + .1);
  st.stats.dashes++; st.events.push({ e: 'dash', x: ship.x, y: ship.y });
}

function turnShield(ship, inp, dt) {
  const want = Math.atan2(inp.y, inp.x), d = adiff(want, ship.shieldA);
  ship.shieldA = norm(ship.shieldA + clamp(d, -SHIELD_TURN * dt, SHIELD_TURN * dt));
}

function workLight(st, s, inp, mag, dt) {
  if (!(mag > .15 || inp.h)) return;
  const { ship } = st, L = ship.lan[s - 1];
  L.a = lerpAngle(L.a, withinArc(mag > .15 ? Math.atan2(inp.y, inp.x) : L.a, s === STATION.FRONT_LIGHT ? ship.a : ship.a + Math.PI), Math.min(1, dt * 14));
  L.cool -= dt;
  if (L.cool <= 0) { const g = st.gems[s]; L.cool = fireInterval(g ? g.k : ''); fireLight(st, s); }
}

// a light swings only so far to either side of its own end of the ship
function withinArc(want, centre) { const off = adiff(want, centre); return Math.abs(off) > LANTERN_ARC / 2 ? centre + Math.sign(off) * LANTERN_ARC / 2 : want; }

// seconds between shots
const LIGHT_INTERVAL = { metal: .24, ember: .44, mire: .17, net: .22, flare: .75, flak: .5 };
const fireInterval = k => LIGHT_INTERVAL[k] || FIRE_INTERVAL;

// one shot, or a spread of them, as the gem in that light has it
function fireLight(st, s) {
  const { ship } = st, L = ship.lan[s - 1], g = st.gems[s], k = g ? g.k : '', tier = gTier(g);
  const [sx, sy] = ST_POS[s], ca = Math.cos(ship.a), sa = Math.sin(ship.a), bx = ship.x + sx * ca - sy * sa, by = ship.y + sx * sa + sy * ca;
  const shot = (a, sp, life, extra) => st.bullets.push(Object.assign({ id: st.nextId++, x: bx, y: by, vx: Math.cos(a) * sp + ship.vx * .3, vy: Math.sin(a) * sp + ship.vy * .3, life, a, k, tier, dmg: 1 }, extra));
  if (k === 'metal') { const n = 3 + tier; for (let i = 0; i < n; i++) shot(L.a + (i - (n - 1) / 2) * .17 + rnd(-.04, .04), 430, .28 + .05 * tier); }
  else if (k === 'ember') shot(L.a, 390, 1.0, { dmg: 2 });
  else if (k === 'mire') shot(L.a, 390, .9);
  else if (k === 'net') shot(L.a + rnd(-.06, .06), 380, .85, { dmg: .8 });
  else if (k === 'flare') shot(L.a, 260, 1.5, { dmg: 1 });
  else if (k === 'flak') shot(L.a, 390, 1.0, { dmg: 1.5 });
  else shot(L.a, BULLET_SPEED, BULLET_LIFE);
  st.events.push({ e: 'shoot', k });
}

// held: which of the helm and the shield a hand is working, as crewWork() says
export function moveShip(st, dt, held) {
  const { ship } = st;
  ship.dash = Math.max(0, ship.dash - dt); ship.dashCool = Math.max(0, ship.dashCool - dt);
  const sp = easeSpeed(ship, helmProfile(st.gems[STATION.HELM]), dt, held.helm);
  leaveWake(st, sp, dt);
  if (ship.dash > 0) burnThrough(st, dt);
  ship.x += ship.vx * dt; ship.y += ship.vy * dt;
  driftInWater(st, dt);
  hitWalls(st);
  if (sp > 25) comeRound(ship, dt, held.shield);
  regenLight(st, dt);
}

// the bow comes round to the way the ship is going. A shield nobody is turning comes round with it, so it stays on the side it was put
function comeRound(ship, dt, shieldHeld) {
  const was = ship.a; ship.a = lerpAngle(ship.a, Math.atan2(ship.vy, ship.vx), Math.min(1, dt * 5));
  if (!shieldHeld) ship.shieldA = norm(ship.shieldA + adiff(ship.a, was));
}

// coasts when nobody steers, and never goes over the top speed. Gives the speed before the cap
function easeSpeed(ship, profile, dt, helmHeld) {
  if (!helmHeld && ship.dash <= 0) { const drag = Math.exp(-profile.drag * dt); ship.vx *= drag; ship.vy *= drag; }
  const sp = Math.hypot(ship.vx, ship.vy), cap = ship.dash > 0 ? DASH_SPEED : SHIP_MAX * Math.max(1.35, profile.top * 1.05);
  if (sp > cap) { ship.vx *= cap / sp; ship.vy *= cap / sp; }
  return sp;
}

function dropChunk(st, chunk) { st.chunks.push({ id: st.nextId++, ...chunk }); if (st.chunks.length > 30) st.chunks.shift(); }

// what the helm's gem leaves behind a moving ship: flint, burrs or dew
function leaveWake(st, sp, dt) {
  const { ship } = st, hg = st.gems[STATION.HELM], hT = gTier(hg), hk = hg ? hg.k : '';
  if ((hk === 'metal' || hk === 'caltrops') && sp > 60) {
    ship.chaffT -= dt;
    if (ship.chaffT <= 0) {
      const burr = hk === 'caltrops', a = Math.atan2(ship.vy, ship.vx) + Math.PI; ship.chaffT = (burr ? .9 : 1.1) / hT;
      dropChunk(st, { x: ship.x + Math.cos(a) * 34, y: ship.y + Math.sin(a) * 34, vx: Math.cos(a + rnd(-.5, .5)) * 40, vy: Math.sin(a + rnd(-.5, .5)) * 40, life: burr ? 9 : 6 + 2 * hT, dmg: burr ? .5 : hT >= 3 ? 3 : 2, barb: burr ? hT : 0 });
    }
  }
  if (hk === 'mire' && sp > 40) {
    ship.slimeT -= dt;
    if (ship.slimeT <= 0) { ship.slimeT = .16; const life = 2.2 + .6 * hT; st.slime.push({ id: st.nextId++, x: ship.x - ship.vx * .08, y: ship.y - ship.vy * .08, life, life0: life, r: 24 + 3 * hT, dps: .5 + .4 * hT, nap: false, ct: hT }); if (st.slime.length > 40) st.slime.shift(); }
  }
}

// a dash burns what it passes; a Comet's leaves hot stones too
function burnThrough(st, dt) {
  const { ship } = st, hg = st.gems[STATION.HELM], hT = gTier(hg), hk = hg ? hg.k : '', phoenix = hk === 'phoenix', dmg = (1.5 + .5 * (hg ? hT : 1)) * (phoenix ? 1.7 : 1) * dt / DASH_T;
  st.enemies.forEach(e => {
    if (e.type === 'boss' || dist(e.x, e.y, ship.x, ship.y) >= SHIP_R + e.r + (phoenix ? 26 : 14)) return;
    const was = e.hp > 0; damageEnemy(st, e, dmg); e.burn = Math.max(e.burn, 1.5);
    if (phoenix && was && e.hp <= 0) feedPhoenix(st, e, hT);
  });
  st.events.push({ e: 'trail', x: ship.x, y: ship.y });
  if (hk !== 'comet') return;
  ship.chaffT -= dt; if (ship.chaffT <= 0) { ship.chaffT = .06; dropChunk(st, { x: ship.x - ship.vx * .03, y: ship.y - ship.vy * .03, vx: rnd(-30, 30), vy: rnd(-30, 30), life: 2.6 + .6 * hT, dmg: 1.2 + .4 * hT, hot: true }); }
  igniteNear(st, ship.x, ship.y, 20, hT);
}

// the phoenix eats what it burns: every second kill (every kill at II) relights one lantern
function feedPhoenix(st, e, tier) {
  const { ship } = st; ship.feed = (ship.feed || 0) + 1; if (ship.feed < 3 - Math.min(2, tier)) return;
  ship.feed = 0; if (ship.light < LIGHT_MAX) { ship.light++; ship.regen = 0; st.events.push({ e: 'feed', x: e.x, y: e.y }); }
}

// currents carry the ship; a whirl swings it round, and an open maw drags it in
function driftInWater(st, dt) {
  const { ship } = st, cu = curAt(st, ship.x, ship.y); if (cu) { ship.x += cu[0] * CUR_SPEED * dt; ship.y += cu[1] * CUR_SPEED * dt; }
  st.enemies.forEach(e => {
    if (e.type === 'whirl' && e.hp > 0) { const d = dist(e.x, e.y, ship.x, ship.y); if (d < 250 && d > 1) { const ox = (ship.x - e.x) / d, oy = (ship.y - e.y) / d, f = 1 - d / 250; ship.x += (-oy * 150 + ox * 90) * f * dt; ship.y += (ox * 150 + oy * 90) * f * dt; } }
    if ((e.type === 'siphon' || e.variant === 'mother') && e.mode === 'open') { const d = dist(e.x, e.y, ship.x, ship.y), pull = e.variant === 'mother' ? (e.hp < BOSS_DEF.mother.hp / 2 ? 470 : 390) : 330, R = e.variant === 'mother' ? 760 : 600; if (d < R && d > 1) { ship.vx += (e.x - ship.x) / d * pull * dt; ship.vy += (e.y - ship.y) / d * pull * dt; } }
  });
}

function hitWalls(st) {
  const { ship } = st, hit = collide(st, ship, SHIP_R); if (!hit) return;
  const dot = ship.vx * hit.nx + ship.vy * hit.ny; if (dot >= 0) return;
  ship.vx -= 1.4 * dot * hit.nx; ship.vy -= 1.4 * dot * hit.ny;
  // rock does not forgive: a hard hit costs a light, a dash into a wall always does
  if (-dot > WALL_HURT || (ship.dash > 0 && -dot > 140)) {
    const dashing = ship.dash > 0; ship.dash = 0;
    if (ship.inv <= 0 || dashing) { hurtShip(st, hit.nx, hit.ny, 0, dashing); st.events.push({ e: 'wallhit', x: ship.x - hit.nx * SHIP_R, y: ship.y - hit.ny * SHIP_R }); }
    st.shake = Math.max(st.shake, .5);
  } else if (-dot > 120) { st.events.push({ e: 'bump' }); st.shake = Math.max(st.shake, .25); }
}

function regenLight(st, dt) {
  const { ship } = st; ship.regen += dt;
  if (ship.regen > REGEN_EVERY * (st.dim ? 1.7 : 1) && ship.light < LIGHT_MAX) { ship.light++; ship.regen = 0; st.events.push({ e: 'regen' }); }
}

export function goDark(st, { ship }) {
  if (ship.light <= 0) {
    const inRing = st.arena && st.arenaClosed && !st.bossDead;
    st.events.push({ e: 'dark', ring: inRing ? 1 : 0 }); st.stats.dark++; if (inRing) say(st, 'gate_again'); else if (!st.dark1) { st.dark1 = true; say(st, 'dark_first'); }
    if (inRing) { const A = st.arena, ok = !solidAt(st, A.ex, A.ey); ship.x = ok ? A.ex : A.x; ship.y = ok ? A.ey : A.y; } else { ship.x = st.cp.x; ship.y = st.cp.y; }
    ship.vx = ship.vy = 0; ship.light = LIGHT_MAX; ship.inv = 2.5; ship.regen = 0;
    st.blobs.length = 0; st.bullets.length = 0; st.queue.length = 0; st.chunks.length = 0; st.slime.length = 0; st.webs.length = 0; st.torches.length = 0; ship.drone = null; ship.mass = 0; ship.dash = 0;
    st.enemies = st.enemies.filter(e => STATIC[e.type] || (e.type === 'magpie' && st.ff.some(f => f.status === FIREFLY.STOLEN && f.by === e.id)));
    st.enemies.forEach(e => { if (STATIC[e.type]) { e.x = e.sx; e.y = e.sy; e.vx = e.vy = 0; e.tx = undefined; if (e.type === 'lurker') { e.mode = 'hide'; e.cool = 3; } if (e.type === 'carapace' || e.type === 'brood') { e.mode = 'sleep'; e.crack = 0; } if (e.type === 'siphon') { e.mode = 'closed'; e.cool = 5; e.mawOpen = 0; } if (e.type === 'boss') { e.mode = ''; e.exposed = 0; if (e.variant === 'mother') e.mawOpen = 0; else if (e.variant === 'king') e.chargesAgain = true; else e.chargeT = 5; } } });
    st.ambientT = 10;
    if (inRing) { st.enemies = st.enemies.filter(e => e.type !== 'boss'); riseBoss(st); }   // the scenario is strung again: the guardian back in the nest, whole, the ring open
  }
}

export function holdInRing(st, { ship }) {
  /* the closed ring: the roots will not let the ship out while the guardian stands */
  if (st.arena && st.arenaClosed && !st.bossDead) {
    const A = st.arena, lim = A.r - SHIP_R, d = dist(ship.x, ship.y, A.x, A.y);
    if (d > lim) { const nx = (ship.x - A.x) / d, ny = (ship.y - A.y) / d; ship.x = A.x + nx * lim; ship.y = A.y + ny * lim; const vn = ship.vx * nx + ship.vy * ny; if (vn > 0) { ship.vx -= vn * 1.5 * nx; ship.vy -= vn * 1.5 * ny; st.shake = Math.max(st.shake, .15); } }
  }
}
