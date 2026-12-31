/* Every shadow's step: what ails it, what it wants, where it moves, what it touches. And when new ones come. */
import { adiff, dist, lerp, rnd } from '../../engine/math.js';
import { GEM_KINDS } from '../content/gems.js';
import { ETYPES, STATIC } from '../content/shadows.js';
import { CUR_SPEED, FIREFLY, INVUL, SHIELD_R, SHIP_MAX, SHIP_R, WAVE_R } from '../content/tuning.js';
import { burst, damageEnemy, hurtShip, igniteNear, lureFor, pickSpawnPoint, riseBoss, spawnEnemy, spawnRing } from './combat.js';
import { guardianFindsAWay } from './guardians.js';
import { finishSea } from './log.js';
import { drawnToLight, mindOf } from './minds.js';
import { collide, curAt } from './sea.js';
import { cueStory, say } from './story.js';

// at the end of its strength: most shadows are gone, but a husk is left behind, and in the last guardian a heart
function shadowFalls(st, e, i) {
  if (e.hp <= 0 && e.type === 'barnacle' && e.husky) { e.type = 'husk'; e.hp = ETYPES.husk.hp; e.cool = 7; e.mode = ''; e.husky = false; st.events.push({ e: 'pop', x: e.x, y: e.y, big: false }); st.events.push({ e: 'husk', x: e.x, y: e.y }); return true; }
  if (e.hp <= 0 && e.variant === 'dark2' && !e.heart) {
    // the last of its strength is gone, and what is left is a heart, and the heart is someone: the lantern has to be carried in
    e.heart = 1; e.hp = 1; e.mode = 'heart'; e.heartT = 0; e.exposed = 0; e.roar = 1.1; e.tele = 0; e.cool = 2.5; e.vx = e.vy = 0; st.shake = 1; st.blobs.length = 0;
    st.enemies.forEach(z => { if (z !== e && z.type !== 'hunter') z.hp = 0; });
    st.events.push({ e: 'bossheart', x: e.x, y: e.y }); cueStory(st, 'heart'); return true;
  }
  if (e.hp <= 0) {
    // a shadow that dies in a web snaps it: the strands whip onto everything close by
    if (e.stuck > 0 && !e.faded && e.type !== 'boss') { st.events.push({ e: 'web', x: e.x, y: e.y }); for (const o of st.enemies) { if (o === e || o.hp <= 0 || o.mode === 'hide' || o.type === 'boss' || dist(o.x, o.y, e.x, e.y) > 130 + o.r) continue; o.stuck = Math.max(o.stuck || 0, 1.1); o.webT = e.webT || 1; damageEnemy(st, o, 1); } }
    if (!e.faded) st.events.push({ e: 'pop', x: e.x, y: e.y, big: e.type === 'boss' || e.type === 'spitter' || e.type === 'lurker' || e.type === 'carapace' || e.type === 'siphon' || e.type === 'brood' || e.type === 'mine' });
    st.ff.forEach(f => { if (f.status === FIREFLY.STOLEN && f.by === e.id) { f.status = FIREFLY.LOOSE; f.x = e.x; f.y = e.y; f.by = -1; } });
    if (!e.faded && e.type !== 'mine' && e.type !== 'husk') st.stats.kills++;
    if (e.type === 'boss') {
      st.bossDead = true; st.arenaClosed = false; st.events.push({ e: 'bossdead', variant: e.variant, x: e.x, y: e.y }); st.shake = 1;
      if (e.variant === 'mother') { st.phase = 'theft'; st.completeT = 16; finishSea(st); st.enemies.forEach(z => { if (z !== e) z.hp = 0; }); st.blobs.length = 0; cueStory(st, 'theft'); }
      else if (e.variant === 'dark2') { st.phase = 'victory'; st.completeT = 14; finishSea(st); st.enemies.forEach(z => { if (z !== e) z.hp = 0; }); st.blobs.length = 0; cueStory(st, 'victory'); }
      else cueStory(st, 'bossdead');
    }
    const ks = GEM_KINDS;
    if (e.type === 'boss') for (let k = 0; k < 1; k++) st.drops.push({ id: st.nextId++, x: e.x + rnd(-40, 40), y: e.y + rnd(-40, 40), k: ks[Math.floor(Math.random() * 3)], t: 0 });
    else if (e.type === 'spitter' && Math.random() < .08) st.drops.push({ id: st.nextId++, x: e.x, y: e.y, k: ks[Math.floor(Math.random() * 3)], t: 0 });
    st.enemies.splice(i, 1); return true;
  }
  return false;
}

// what is wearing off, and what is eating at it: burning, barbs, slime
function shadowAilments(st, e, { dt }) {
  e.flash = Math.max(0, e.flash - dt); e.stun = Math.max(0, e.stun - dt); e.t += dt; e.wob += dt; e.mouth = Math.max(0, e.mouth - dt);
  e.slow = Math.max(0, e.slow - dt); e.burn = Math.max(0, e.burn - dt);
  if (e.burn > 0 && e.mode !== 'hide') { e.hp -= dt * .9; if (Math.random() < dt * 6) st.events.push({ e: 'ember', x: e.x, y: e.y }); igniteNear(st, e.x, e.y, e.r, 1); }
  if (e.barb > 0) { e.barb -= dt; if (e.mode !== 'hide' && (e.type !== 'carapace' || e.crack > 0)) { e.hp -= (.45 + .3 * (e.barbCt || 1)) * dt; e.slow = Math.max(e.slow, .2); } }
  if (e.flare > 0) { e.flare -= dt; if (e.flare <= 0) { e.flare = 0; burst(st, e.x, e.y, 90 + 30 * (e.flareCt || 1), 2 + (e.flareCt || 1), null); st.events.push({ e: 'flareburst', x: e.x, y: e.y }); } }
  if (e.mode !== 'hide' && e.type !== 'boss') for (const sl of st.slime) { const f = sl.life / sl.life0; if (dist(sl.x, sl.y, e.x, e.y) < sl.r * (.5 + .5 * f) + e.r * .5) { e.hp -= sl.dps * (sl.lit || sl.hot ? 1 : f) * dt; e.slow = Math.max(e.slow, .2); if (sl.lit || sl.hot) e.burn = Math.max(e.burn, 1); break; } }
}

function shadowDigested(st, e, { dt, ship, shieldGem, shieldTier }) {
  if (e.swallowed > 0) {
    // being digested by the flytrap
    e.swallowed += dt / (.6 - .12 * (shieldTier - 1)); e.stun = .2;
    const an = ship.shieldA + e.swallowAngle; const px = ship.x + Math.cos(an) * (SHIELD_R + 6), py = ship.y + Math.sin(an) * (SHIELD_R + 6);
    e.x = lerp(e.x, px, Math.min(1, dt * 6)); e.y = lerp(e.y, py, Math.min(1, dt * 6)); e.vx = e.vy = 0;
    if (e.swallowed >= 1) {
      e.hp = 0; ship.mass = Math.min(1, ship.mass + .14); st.events.push({ e: 'eat', x: e.x, y: e.y });
      if (shieldGem === 'gut') {
        let target = null, bestDist = 1e9; st.enemies.forEach(o => { if (o === e || o.mode === 'hide' || o.hp <= 0 || o.swallowed > 0) return; const dd = dist(o.x, o.y, ship.x, ship.y); if (dd < bestDist) { bestDist = dd; target = o; } });
        const ta = target ? Math.atan2(target.y - e.y, target.x - e.x) : an;
        st.blobs.push({ id: st.nextId++, x: ship.x + Math.cos(an) * (SHIELD_R + 14), y: ship.y + Math.sin(an) * (SHIELD_R + 14), vx: Math.cos(ta) * 320, vy: Math.sin(ta) * 320, life: 3, ref: shieldTier, hot: true });
        st.events.push({ e: 'spitfire', x: e.x, y: e.y });
      }
    }
    return true;
  }
  return false;
}

function moveShadow(st, e, go, { dt }) {
  const k = Math.min(1, dt * (go.lock ? 12 : (e.type === 'hunter' || e.type === 'magpie') ? 4 : 2.2));
  e.vx = lerp(e.vx, go.tx * go.speed, k); e.vy = lerp(e.vy, go.ty * go.speed, k);
  if (e.stuck > 0) { e.stuck -= dt; e.vx *= .04; e.vy *= .04; if (e.type !== 'boss' && e.hp > 0) { e.hp -= dt * (1 + .6 * (e.webT || 1)); e.stingT = (e.stingT || 0) - dt; if (e.stingT <= 0) { e.stingT = .35; e.flash = .1; } } if (e.mode === 'dive') e.mode = 'circle'; if (e.mode === 'lunge') e.mode = 'return'; }
  e.x += e.vx * dt; e.y += e.vy * dt;
  if (!STATIC[e.type] && e.type !== 'mine' && e.type !== 'spore') { const cu = curAt(st, e.x, e.y); if (cu) { e.x += cu[0] * CUR_SPEED * .5 * dt; e.y += cu[1] * CUR_SPEED * .5 * dt; } }
}

function shadowHitsRock(st, e) {
  const h = collide(st, e, e.r * .8);
  if (h) { const dot = e.vx * h.nx + e.vy * h.ny; if (dot < 0) { e.vx -= dot * h.nx; e.vy -= dot * h.ny; } e.vx += -h.ny * 20; e.vy += h.nx * 20; if (e.mode === 'dive') e.mode = 'circle'; if (e.mode === 'lunge') e.mode = 'return'; if (e.mode === 'charge') { if (e.type === 'carapace') { e.mode = 'stunned'; e.modeT = 1.4; } else if (e.variant === 'king') { if (dot < -300) { e.mode = 'stunned'; e.modeT = 2; e.crack = 3; e.chargesAgain = false; st.shake = Math.max(st.shake, .5); st.events.push({ e: 'crack', x: e.x, y: e.y }); } else if (dot < -120) { e.mode = ''; e.cool = 1; e.chargesAgain = false; } } else if (e.type === 'boss') { e.mode = 'stun'; e.modeT = 1.2; } st.events.push({ e: 'bump' }); } }
}

function shadowTouchesShip(st, e, { ship, followers, shieldGem, shieldTier, arc, shipSpeed, eatable }) {
  // contact with the ship
  const distance = dist(e.x, e.y, ship.x, ship.y) || 1;
  if (distance < SHIP_R + e.r && !e.heart && !e.lurk) {
    const ax = (e.x - ship.x) / distance, ay = (e.y - ship.y) / distance;
    if (Math.abs(adiff(Math.atan2(ay, ax), ship.shieldA)) < arc / 2) {
      if (eatable(e)) { e.swallowed = .001; e.swallowAngle = adiff(Math.atan2(ay, ax), ship.shieldA); e.stun = 1; st.events.push({ e: 'grab', x: e.x, y: e.y }); return; }
      if ((e.type === 'carapace' || e.variant === 'king') && e.mode === 'charge') { e.mode = 'stunned'; e.modeT = 2.6; e.crack = 5; st.shake = Math.max(st.shake, .5); st.events.push({ e: 'crack', x: e.x, y: e.y }); if (e.variant === 'king') say(st, 'king_crack', true); }
      if (e.type === 'boss' && e.variant !== 'king' && e.mode === 'charge') { e.mode = 'stun'; e.modeT = 3.2; e.exposed = 3.4; st.shake = Math.max(st.shake, .7); st.events.push({ e: 'expose', x: e.x, y: e.y }); }
      if (e.type === 'mine') { e.hp = 0; st.events.push({ e: 'block', x: e.x, y: e.y }); return; }
      e.x = ship.x + ax * (SHIELD_R + e.r + 4); e.y = ship.y + ay * (SHIELD_R + e.r + 4);
      e.vx = ax * 260; e.vy = ay * 260; e.stun = .7;
      if (e.type !== 'boss') e.hp -= .5;
      if (shieldGem === 'metal' || shieldGem === 'forge') { const ram = .6 + .5 * shieldTier + shipSpeed / SHIP_MAX * (1 + .6 * shieldTier); damageEnemy(st, e, e.type === 'boss' ? ram * .4 : ram, ship.x + ax * SHIELD_R, ship.y + ay * SHIELD_R); e.vx = ax * 360; e.vy = ay * 360; st.events.push({ e: 'spike', x: ship.x + ax * SHIELD_R, y: ship.y + ay * SHIELD_R }); if (shieldGem === 'forge') { burst(st, e.x, e.y, 55 + 25 * shieldTier, .8 + .4 * shieldTier, e); e.burn = Math.max(e.burn, 1.5 + .5 * shieldTier); } }
      else if (shieldGem === 'ember') { damageEnemy(st, e, .4 * shieldTier, e.x, e.y); e.burn = Math.max(e.burn, 1.2 + .6 * shieldTier); }
      if (e.mode === 'dive') e.mode = 'circle'; if (e.mode === 'lunge') e.mode = 'return';
      st.events.push({ e: 'block', x: ship.x + ax * SHIELD_R, y: ship.y + ay * SHIELD_R });
    } else if (e.type === 'magpie') {
      const f = followers.find(z => z.status === FIREFLY.ABOARD);
      if (f && e.mode !== 'flee' && e.mode !== 'hover') { f.status = FIREFLY.STOLEN; f.by = e.id; st.events.push({ e: 'steal', x: e.x, y: e.y }); e.mode = 'flee'; e.fleeT = 6; e.far = pickSpawnPoint(st, 650, 1100) || [e.sx, e.sy]; }
      e.x = ship.x + ax * (SHIP_R + e.r + 6); e.y = ship.y + ay * (SHIP_R + e.r + 6); e.vx = ax * 240; e.vy = ay * 240; e.stun = .3;
    } else {
      const charging = (e.type === 'carapace' || e.type === 'boss') && e.mode === 'charge';
      if (e.type === 'mine') { hurtShip(st, ax, ay, 200); e.hp = 0; st.events.push({ e: 'pop', x: e.x, y: e.y, big: true }); return; }
      hurtShip(st, ax, ay, charging ? 420 : 120);
      if (charging) { if (ship.inv >= INVUL - .01) ship.light = Math.max(0, ship.light - 1); e.mode = (e.type === 'boss' && e.variant !== 'king') ? 'stun' : 'stunned'; e.modeT = 1.2; st.shake = 1; }
      if (e.type === 'wisp') e.hp = 0;
      else { e.x = ship.x + ax * (SHIP_R + e.r + 6); e.y = ship.y + ay * (SHIP_R + e.r + 6); e.vx = ax * 220; e.vy = ay * 220; e.stun = .9; if (e.mode === 'dive') e.mode = 'circle'; if (e.mode === 'lunge') e.mode = 'return'; }
    }
  }
}

export function moveShadows(st, near) {
  const { ship } = near;
  for (let i = st.enemies.length - 1; i >= 0; i--) {
    const e = st.enemies[i], T = ETYPES[e.type];
    if (shadowFalls(st, e, i)) continue;
    shadowAilments(st, e, near);
    const dx = ship.x - e.x, dy = ship.y - e.y, d = Math.hypot(dx, dy) || 1;
    const go = { d, ux: dx / d, uy: dy / d, tx: 0, ty: 0, speed: T.speed, lock: false };   // where the ship is from here, and where this shadow wants to go
    guardianFindsAWay(st, e, go, near);
    if (shadowDigested(st, e, near)) continue;
    if (e.slow > 0) go.speed *= .45;
    const lure = (e.type === 'wisp' || e.type === 'hunter' || e.type === 'magpie') && e.stun <= 0 && (st.torches.length || st.enemies.some(o => o.flare > 0)) ? lureFor(st, e) : null;
    if (lure) drawnToLight(st, e, go, lure, near);
    else if (e.stun <= 0) { const mind = mindOf(st, e); if (mind) mind(st, e, go, near); }
    if (e.mode === 'hide' || e.type === 'whirl' || e.type === 'barnacle' || e.type === 'husk' || e.variant === 'mother' || (e.type === 'spore' && e.mode === 'bloom')) continue;
    moveShadow(st, e, go, near);
    if (e.sink > .5) continue;   // under the ground, or gone into the dark: nothing to bump into, nothing to touch
    shadowHitsRock(st, e);
    shadowTouchesShip(st, e, near);
  }
}

export function magpiesCarry(st, { dt }) {
  // stolen fireflies ride with their magpie
  st.ff.forEach(f => { if (f.status === FIREFLY.STOLEN) { const m = st.enemies.find(e => e.id === f.by); if (m) { f.x = lerp(f.x, m.x + Math.cos(f.ph + st.time * 3) * 14, Math.min(1, dt * 8)); f.y = lerp(f.y, m.y + Math.sin(f.ph + st.time * 3) * 14, Math.min(1, dt * 8)); } else { f.status = FIREFLY.LOOSE; f.by = -1; } } });
}

export function sendShadows(st, got, { dt, ship, lv }) {
  if (st.introT <= 0) {
    lv.waves.forEach((w, i) => {
      if (st.waves[i] || dist(w.x, w.y, ship.x, ship.y) > WAVE_R) return;
      st.waves[i] = true;
      if (w.type === 'w') spawnRing(st, 'wisp', 6, .4);
      else if (w.type === 'b') { spawnRing(st, 'hunter', 4, .55); spawnRing(st, 'wisp', 2, .5); }
      else if (w.type === 'm') { spawnRing(st, 'magpie', 2, 1); spawnRing(st, 'wisp', 3, .5); }
      else { spawnRing(st, 'spitter', 3, .7); spawnRing(st, 'wisp', 3, .5); }
      st.events.push({ e: 'wave', type: w.type });
    });
    if (lv.boss && !st.bossSpawned && got === st.ff.length && st.ff.length) { st.bossSpawned = true; riseBoss(st); st.events.push({ e: 'rising' }); st.shake = .5; }
    // the ring: once the ship is well inside, the roots close and the guardian wakes. The gate stays shut until the guardian falls
    if (st.arena && !st.arenaClosed && !st.bossDead) {
      const A = st.arena, b = st.enemies.find(e => e.type === 'boss');
      if (b && b.lurk && dist(ship.x, ship.y, A.x, A.y) < A.r - 150) {
        st.arenaClosed = true; const d = dist(ship.x, ship.y, A.x, A.y) || 1; A.ex = A.x + (ship.x - A.x) / d * (A.r + 150); A.ey = A.y + (ship.y - A.y) / d * (A.r + 150);
        b.lurk = false; b.roar = 1.1; b.tele = 0; if (b.variant === 'mother') { b.mode = 'closed'; b.cool = 2.5; }
        st.events.push({ e: 'boss', variant: b.variant }); st.events.push({ e: 'gate', x: A.x, y: A.y }); st.shake = .8; cueStory(st, 'boss');
      }
    }
    st.ambientT -= dt;
    if (st.ambientT <= 0) { st.ambientT = rnd(7, 11); if (st.enemies.filter(e => e.type !== 'lurker').length < 2 && !st.nestOpen) st.queue.push({ type: 'wisp', t: 0 }); }
  }
  for (let i = st.queue.length - 1; i >= 0; i--) {
    const q = st.queue[i]; q.t -= dt;
    if (q.t <= 0) { const p = pickSpawnPoint(st); if (p) { const e = spawnEnemy(st, q.type, p[0], p[1]); if (q.type === 'hunter') { e.mode = 'circle'; e.cool = rnd(1.5, 3); } } st.queue.splice(i, 1); }
  }
}
