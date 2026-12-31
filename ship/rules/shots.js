/* Everything in flight or adrift: bullets, blobs, stone chunks, slime, and what the bramble and the flytrap do. */
import { TAU, adiff, clamp, dist, lerp, lerpAngle } from '../../engine/math.js';
import { STATIC } from '../content/shadows.js';
import { BEACON_HIT, BEACON_R, SHIELD_ARC, SHIELD_R, SHIP_R } from '../content/tuning.js';
import { addTorch, addWeb, burst, damageEnemy, flakShards, hurtShip, igniteNear, igniteSlime, spawnEnemy, spawnRing } from './combat.js';
import { solidAt } from './sea.js';
import { podReach } from './stations.js';

export function flyBullets(st, dt) {
  const { lv } = st;
  /* bullets */
  for (let i = st.bullets.length - 1; i >= 0; i--) {
    const b = st.bullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.k === 'ember' || b.k === 'flak' || b.k === 'flare') igniteNear(st, b.x, b.y, 4, b.tier);
    if (b.life <= 0 || solidAt(st, b.x, b.y)) {
      const px = b.x - b.vx * dt * 1.5, py = b.y - b.vy * dt * 1.5;
      if (b.life > 0) { st.events.push({ e: 'spark', x: b.x, y: b.y }); if (b.k === 'ember') burst(st, b.x, b.y, 70 + 22 * b.tier, 2, null); }
      if (b.k === 'net') addWeb(st, px, py, b.tier);
      else if (b.k === 'flare') addTorch(st, px, py, b.tier);
      else if (b.k === 'flak') flakShards(st, b, px, py);
      st.bullets.splice(i, 1); continue;
    }
    let used = false;
    for (const e of st.enemies) {
      if (e.mode === 'hide' || e.sink > .5) continue;
      if (dist(b.x, b.y, e.x, e.y) < e.r + (b.k === 'ember' ? 16 : (b.k === 'flak' || b.k === 'flare') ? 14 : b.k === 'net' ? 10 : 5)) {
        if ((e.type === 'carapace' || e.variant === 'king') && e.crack <= 0) {
          const behind = (b.vx * Math.cos(e.face) + b.vy * Math.sin(e.face)) / (Math.hypot(b.vx, b.vy) || 1) > .55;
          if (behind) { e.crack = .001; damageEnemy(st, e, (b.dmg || 1) * .8, b.x, b.y); e.crack = 0; } else st.events.push({ e: 'clank', x: b.x, y: b.y });
          used = true; break;
        }
        damageEnemy(st, e, b.dmg || 1, b.x, b.y); e.vx += b.vx * .08; e.vy += b.vy * .08;
        if (b.k === 'ember') burst(st, b.x, b.y, 70 + 22 * b.tier, 2, e);
        else if (b.k === 'net') { addWeb(st, e.x, e.y, b.tier); e.stuck = Math.max(e.stuck || 0, e.type === 'boss' ? .25 : .9); e.webT = b.tier; }
        else if (b.k === 'flare') { if (e.type === 'boss' || e.type === 'carapace' || e.type === 'siphon' || e.type === 'whirl') addTorch(st, b.x, b.y, b.tier); else { e.flare = 3.5 + b.tier; e.flareCt = b.tier; st.events.push({ e: 'lantern', x: e.x, y: e.y }); } }
        else if (b.k === 'flak') { flakShards(st, b, b.x, b.y); e.burn = Math.max(e.burn, 1); }
        else if (b.k === 'mire') { const R = 100 + 30 * b.tier; st.enemies.forEach(o => { if (o !== e && o.mode !== 'hide' && dist(o.x, o.y, e.x, e.y) < R) { o.slow = Math.max(o.slow, 2.2); if (b.tier >= 3) damageEnemy(st, o, 1); } }); e.slow = Math.max(e.slow, 2.5 + .5 * b.tier); st.events.push({ e: 'glob', x: b.x, y: b.y, r: R }); }
        used = true; break;
      }
    }
    if (!used) lv.cages.forEach((cg, k) => {
      const c = st.cages[k]; if (used || c.open || dist(b.x, b.y, cg.x, cg.y) > 30) return;
      c.hp -= (b.dmg || 1); used = true; st.events.push({ e: 'clank', x: b.x, y: b.y });
      if (c.hp <= 0) { c.open = true; const f = st.ff.find(z => z.cage === k); if (f) f.st = 0; spawnRing(st, 'hunter', lv.cageGuards, .5); st.events.push({ e: 'cage', x: cg.x, y: cg.y }); }
    });
    if (!used) lv.beacons.forEach((bc, k) => {
      if (used || (st.beacon[k] >= 1 && !bc.timed) || dist(b.x, b.y, bc.x, bc.y) > BEACON_R + 4) return;
      st.beacon[k] = Math.min(1, st.beacon[k] + ((b.k === 'ember' || b.k === 'flak' || b.k === 'flare') ? .4 : bc.timed ? .1 : b.k === 'shard' ? .03 : BEACON_HIT)); used = true; st.events.push({ e: 'spark', x: b.x, y: b.y });
      if (bc.timed) return;
      if (st.beacon[k] >= 1) {
        st.events.push({ e: 'beacon', x: bc.x, y: bc.y });
        const g = bc.g, allLit = lv.beacons.every((o, j) => o.g !== g || st.beacon[j] >= 1);
        if (allLit && !st.doorOpen[g]) { st.doorOpen[g] = true; st.events.push({ e: 'door', g }); }
      }
    });
    if (used) st.bullets.splice(i, 1);
  }
}

export function driftHazards(st, { dt }) {
  for (let i = st.chunks.length - 1; i >= 0; i--) {
    const c = st.chunks[i]; c.life -= dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .96; c.vy *= .96;
    if (c.life <= 0 || solidAt(st, c.x, c.y)) { st.chunks.splice(i, 1); continue; }
    if (c.hot) igniteNear(st, c.x, c.y, 6, 1);
    const hit = st.enemies.find(e => e.mode !== 'hide' && e.type !== 'boss' && dist(e.x, e.y, c.x, c.y) < e.r + 8);
    if (hit) {
      damageEnemy(st, hit, c.dmg, c.x, c.y);
      if (c.barb) { hit.barb = Math.max(hit.barb || 0, 4 + 1.5 * c.barb); hit.barbCt = c.barb; }
      if (c.hot) hit.burn = Math.max(hit.burn, 1.6);
      if (c.dmg >= 3) { const a = Math.atan2(hit.y - c.y, hit.x - c.x); hit.vx += Math.cos(a) * 260; hit.vy += Math.sin(a) * 260; hit.stun = Math.max(hit.stun, .5); }
      st.events.push({ e: 'chunk', x: c.x, y: c.y }); st.chunks.splice(i, 1);
    }
  }
  for (let i = st.slime.length - 1; i >= 0; i--) {
    const sl = st.slime[i]; sl.life -= dt; if (sl.life <= 0) { st.slime.splice(i, 1); continue; }
    if (sl.lit && sl.spread > 0) { sl.spread -= dt; if (sl.spread <= 0) { sl.spread = 0; st.slime.forEach(o => { if (o.nap && !o.lit && dist(o.x, o.y, sl.x, sl.y) < 62) igniteSlime(st, o, o.ct); }); } }
  }
  for (let i = st.webs.length - 1; i >= 0; i--) { const w = st.webs[i]; w.life -= dt; if (w.life <= 0) st.webs.splice(i, 1); }
  for (let i = st.torches.length - 1; i >= 0; i--) { const tc = st.torches[i]; tc.life -= dt; if (tc.life <= 0) st.torches.splice(i, 1); }
  if (st.webs.length) {
    const W = st.webs, segD = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1, u = clamp(((px - ax) * vx + (py - ay) * vy) / L2, 0, 1); return dist(px, py, ax + vx * u, ay + vy * u); };
    st.enemies.forEach(e => {
      if (e.mode === 'hide' || e.eng > 0 || !(e.type === 'wisp' || e.type === 'hunter' || e.type === 'spitter' || e.type === 'magpie' || e.type === 'lurker' || e.type === 'brood')) return;
      for (let a = 0; a < W.length; a++) {
        if (dist(W[a].x, W[a].y, e.x, e.y) < 30 + e.r * .5) { e.stuck = Math.max(e.stuck || 0, .2); e.webT = W[a].ct; W[a].life -= dt * 1.5; break; }
        let held = false;
        for (let b = a + 1; b < W.length; b++) { if (dist(W[a].x, W[a].y, W[b].x, W[b].y) > 130) continue; if (segD(e.x, e.y, W[a].x, W[a].y, W[b].x, W[b].y) < 10 + e.r * .5) { e.stuck = Math.max(e.stuck || 0, .2); e.webT = W[a].ct; W[a].life -= dt * .8; W[b].life -= dt * .8; held = true; break; } }
        if (held) break;
      }
    });
  }
}

export function bramblePatrols(st, { dt, ship, sgk, sgt }) {
  // the flytrap hunts: a trap on a stalk reaches out toward a shadow near the shield and drags it in, thinning the shield meanwhile
  if (sgk === 'barnacle') {
    // the Bramble: a thorned trap that patrols the shield side and bites whatever enters its strike zone
    const dr = ship.drone || (ship.drone = { x: ship.x, y: ship.y, bite: 0 });
    dr.bite = Math.max(0, dr.bite - dt);
    const ta = ship.shieldA + Math.sin(st.time * 1.7) * .55; let R = SHIELD_R + 62;
    if (solidAt(st, ship.x + Math.cos(ta) * R, ship.y + Math.sin(ta) * R)) R = SHIELD_R + 18;
    const k = Math.min(1, dt * 7); dr.x = lerp(dr.x, ship.x + Math.cos(ta) * R, k); dr.y = lerp(dr.y, ship.y + Math.sin(ta) * R, k);
    dr.z = 48 + 14 * sgt + 40 * ship.mass;
    st.enemies.forEach(e => {
      if (e.mode === 'hide' || e.hp <= 0 || e.eng > 0 || e.type === 'whirl' || (e.type === 'spore' && e.mode === 'bloom')) return;
      const d = dist(e.x, e.y, dr.x, dr.y); if (d > dr.z + e.r * .5) return;
      if (e.type === 'mine') { e.hp = 0; st.events.push({ e: 'block', x: e.x, y: e.y }); return; }
      if (dr.bite > 0) return;
      dr.bite = .42; const ax = (e.x - dr.x) / (d || 1), ay = (e.y - dr.y) / (d || 1);
      const dmg = 1.2 + .6 * sgt; damageEnemy(st, e, e.type === 'boss' ? dmg * .4 : dmg, e.x, e.y);
      if (!STATIC[e.type]) { e.vx = ax * 380; e.vy = ay * 380; e.stun = Math.max(e.stun, .4); }
      if (e.hp <= 0) ship.mass = Math.min(1, ship.mass + .2);
      st.events.push({ e: 'bite', x: e.x, y: e.y });
    });
    for (let i = st.blobs.length - 1; i >= 0; i--) { const b = st.blobs[i]; if (!b.ref && dist(b.x, b.y, dr.x, dr.y) < dr.z) { st.events.push({ e: 'block', x: b.x, y: b.y }); st.blobs.splice(i, 1); } }
  } else ship.drone = null;
}

export function flytrapHunts(st, { dt, ship, sgk, sgt, eatable }) {
  if (sgk === 'mire' || sgk === 'gut') {
    const pod = ship.pod || (ship.pod = { a: ship.shieldA, len: 0, tid: 0, cool: 0 });
    pod.cool = Math.max(0, pod.cool - dt);
    const reach = podReach(st), baseArc = Math.min(SHIELD_ARC * 1.1, SHIELD_ARC * (.38 + .12 * (sgt - 1)) + ship.mass * SHIELD_ARC * .45);
    let tgt = pod.tid ? st.enemies.find(e => e.id === pod.tid) : null;
    if (tgt && (!eatable(tgt) || dist(tgt.x, tgt.y, ship.x, ship.y) > SHIELD_R + reach + 50 || Math.abs(adiff(Math.atan2(tgt.y - ship.y, tgt.x - ship.x), ship.shieldA)) > baseArc / 2 + .3)) tgt = null;
    if (!tgt && pod.cool <= 0 && pod.len < .05) {
      let bd = 1e9;
      st.enemies.forEach(e => { if (!eatable(e)) return; const d = dist(e.x, e.y, ship.x, ship.y); if (d > SHIELD_R + reach || d >= bd) return; if (Math.abs(adiff(Math.atan2(e.y - ship.y, e.x - ship.x), ship.shieldA)) > baseArc / 2 + .12) return; bd = d; tgt = e; });
      if (tgt) { pod.tid = tgt.id; pod.a = Math.atan2(tgt.y - ship.y, tgt.x - ship.x); }
    }
    if (tgt) {
      pod.tid = tgt.id;
      pod.a = lerpAngle(pod.a, Math.atan2(tgt.y - ship.y, tgt.x - ship.x), Math.min(1, dt * 9));
      pod.len = Math.min(1, pod.len + dt * (2.6 + .5 * sgt));
      const tipx = ship.x + Math.cos(pod.a) * (SHIELD_R + pod.len * reach), tipy = ship.y + Math.sin(pod.a) * (SHIELD_R + pod.len * reach);
      if (dist(tipx, tipy, tgt.x, tgt.y) < tgt.r + 14) { tgt.eng = .001; tgt.engA = adiff(pod.a, ship.shieldA); tgt.stun = 1; st.events.push({ e: 'grab', x: tgt.x, y: tgt.y }); pod.tid = 0; pod.hold = tgt.id; pod.cool = .7; }
    } else {
      const held = pod.hold ? st.enemies.find(e => e.id === pod.hold && e.eng > 0 && e.eng < 1) : null;
      if (held) { pod.a = Math.atan2(held.y - ship.y, held.x - ship.x); pod.len = clamp((dist(held.x, held.y, ship.x, ship.y) - SHIELD_R) / Math.max(1, reach), 0, 1); }
      else { pod.hold = 0; pod.len = Math.max(0, pod.len - dt * 3.5); }
      pod.tid = 0;
    }
  } else ship.pod = null;
}

export function flyBlobs(st, { dt, ship, shielded, sgk, sgt }) {
  /* enemy blobs */
  for (let i = st.blobs.length - 1; i >= 0; i--) {
    const b = st.blobs[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.goo && (b.life <= 0 || dist(b.x, b.y, ship.x, ship.y) < 100)) {
      const wisps = st.enemies.filter(z => z.type === 'wisp').length;
      for (let k = 0; k < 3 && wisps + k < 9; k++) { const a = Math.random() * TAU; spawnEnemy(st, 'wisp', b.x + Math.cos(a) * 18, b.y + Math.sin(a) * 18); }
      st.events.push({ e: 'burst', x: b.x, y: b.y, r: 40 }); st.blobs.splice(i, 1); continue;
    }
    if (b.life <= 0 || solidAt(st, b.x, b.y)) { st.blobs.splice(i, 1); continue; }
    if (b.ref) {
      // a reflected shot homes in on the nearest shadow
      let tgt = null, bd = 1e9; st.enemies.forEach(e => { if (e.mode === 'hide') return; const dd = dist(e.x, e.y, b.x, b.y); if (dd < bd) { bd = dd; tgt = e; } });
      if (tgt) { const sp = Math.hypot(b.vx, b.vy) || 300, cur = Math.atan2(b.vy, b.vx), want = Math.atan2(tgt.y - b.y, tgt.x - b.x), turn = (1.5 + 1.5 * b.ref) * dt, na = cur + clamp(adiff(want, cur), -turn, turn); b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp; }
      if (b.hot) igniteNear(st, b.x, b.y, 6, b.ref);
      const hit = st.enemies.find(e => e.mode !== 'hide' && e.eng <= 0 && dist(e.x, e.y, b.x, b.y) < e.r + 7); if (hit) { damageEnemy(st, hit, 1 + .5 * b.ref, b.x, b.y); hit.burn = Math.max(hit.burn, 1); if (b.hot) burst(st, b.x, b.y, 55 + 20 * b.ref, 1.2, hit); st.blobs.splice(i, 1); continue; } }
    else if (shielded(b.x, b.y, 8)) {
      const an = Math.atan2(b.y - ship.y, b.x - ship.x);
      if (sgk === 'ember') { let tgt = null, bd = 1e9; st.enemies.forEach(e => { if (e.mode === 'hide') return; const dd = dist(e.x, e.y, b.x, b.y); if (dd < bd) { bd = dd; tgt = e; } }); const ta = tgt ? Math.atan2(tgt.y - b.y, tgt.x - b.x) : an; b.vx = Math.cos(ta) * 300; b.vy = Math.sin(ta) * 300; b.ref = sgt; b.life = 3; b.x = ship.x + Math.cos(an) * (SHIELD_R + 12); b.y = ship.y + Math.sin(an) * (SHIELD_R + 12); st.events.push({ e: 'mirror', x: b.x, y: b.y }); continue; }
      if (sgk === 'metal') { const nx = Math.cos(an), ny = Math.sin(an), dot = b.vx * nx + b.vy * ny; b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; b.x = ship.x + nx * (SHIELD_R + 12); b.y = ship.y + ny * (SHIELD_R + 12); b.life = Math.min(b.life, 1.2); b.ref = 0.0001; st.events.push({ e: 'block', x: b.x, y: b.y }); continue; }
      if (sgk === 'forge') { st.slime.push({ id: st.nextId++, x: b.x, y: b.y, life: 2.6, life0: 2.6, r: 24 + 4 * sgt, dps: 1.4 + .5 * sgt, hot: true }); if (st.slime.length > 40) st.slime.shift(); st.events.push({ e: 'slag', x: b.x, y: b.y }); st.blobs.splice(i, 1); continue; }
      if (sgk === 'mire' || sgk === 'gut') ship.mass = Math.max(0, ship.mass - .22);
      st.events.push({ e: 'block', x: b.x, y: b.y }); st.blobs.splice(i, 1); continue;
    }
    if (dist(b.x, b.y, ship.x, ship.y) < SHIP_R + 7) { hurtShip(st, 0, 0, 0); st.blobs.splice(i, 1); }
  }
}
