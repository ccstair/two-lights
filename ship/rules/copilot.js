/* The copilot, for playing alone: a medium-competent partner. Picks the station the human is not using by what is happening, steers along a
   grid path, aims with a little lag and scatter, and never dodges. Deliberately not optimal. */
import { TAU, adiff, clamp, dist, lerpAngle, rnd } from '../../engine/math.js';
import { BOSS_DEF, STATIC, kindOf } from '../content/shadows.js';
import { BULLET_SPEED, CELL, FIREFLY, HOLD_MAX, LANTERN_ARC, SHIP_MAX, SHIP_R, STATION } from '../content/tuning.js';
import { cloaked, floorOf, limbsOf, seek } from './combat.js';
import { curAt, isSolid, solidAt } from './sea.js';
import { looseSide, shellTurns, wearsPlates } from './shell-king.js';
import { setStation, shieldArc } from './stations.js';

const otherLight = s => s === STATION.FRONT_LIGHT ? STATION.BACK_LIGHT : STATION.FRONT_LIGHT;

// A medium-competent partner: picks the station the human is not using by what is happening, steers along a
// grid path, aims with a little lag and scatter, and never dodges. Deliberately not optimal.
// what is not worth a shot: a guardian still sunk in the nest, or anything of its, a maw shut so tight that nothing gets through, and a cloak
const cannotBeHurt = (st, e) => e.lurk || (!!kindOf(e).maw && kindOf(e).maw.shut === 0 && e.mode !== 'open') || cloaked(st, e) || !!kindOf(e).loosens || (wearsPlates(e) && shellTurns(st, e, st.ship.x, st.ship.y));   // nor a plate: the shot is for whoever wears it, from a side where it will not be turned
// what is: something that is open only for a while comes before whatever is nearest
const openNow = e => (kindOf(e).shut !== undefined && e.mode === 'sing') || (e.type === 'boss' && ((!!kindOf(e).maw && e.mode === 'open') || !!kindOf(e).cloak || (wearsPlates(e) && e.crack > 0)));   // a cloaked guardian that can be hurt at all is bare
// and a cage is the way to get at what keeps it: worth more than whatever is not right on top of the ship
const prized = e => openNow(e) || !!kindOf(e).cage;
const worth = (e, ship) => dist(e.x, e.y, ship.x, ship.y) - (openNow(e) ? 400 : kindOf(e).cage ? 250 : 0);

export const copilot = {
  think: 0, path: null, pathT: 0, target: null, aim: 0, react: 0, idleT: 0, stuckT: 0, unstick: 0, unstickDir: null, lastDir: null, opened: false,
  reset() { this.think = 0; this.path = null; this.pathT = 0; this.target = null; this.aim = 0; this.react = 0; this.idleT = 0; this.stuckT = 0; this.unstick = 0; this.unstickDir = null; this.lastDir = null; this.opened = false; },
  objective(st) {
    const { ship, lv } = st;
    const near = (p) => dist(p.x, p.y, ship.x, ship.y);
    if (st.nestOpen) return { x: lv.nestC.x, y: lv.nestC.y, why: 'nest' };
    const stolen = st.ff.filter(f => f.status === FIREFLY.STOLEN); if (stolen.length) return { x: stolen[0].x, y: stolen[0].y, why: 'magpie' };
    const b = lv.boss && !st.bossDead && st.enemies.find(e => e.type === 'boss' && !e.lurk);
    if (b && kindOf(b).cloak) return this.inItsLair(st, b);   // where the ship stands is the whole of that fight: no errands
    if (b && wearsPlates(b)) return this.inHisHall(st, b);
    let best = null;
    const cur = this.target;
    const consider = (p, why, bias) => { const d = near(p) + bias - (cur && dist(p.x, p.y, cur.x, cur.y) < 30 ? 140 : 0); if (!best || d < best.d) best = { x: p.x, y: p.y, why, d }; };   // stick with the current goal unless something is clearly better
    st.ff.forEach(f => { if (f.status === FIREFLY.LOOSE) consider(f, 'firefly', 0); });
    lv.gems.forEach((g, i) => { if (!st.gemTaken[i] && st.hold.length < HOLD_MAX) consider(g, 'gem', 150); });
    st.drops.forEach(d => { if (st.hold.length < HOLD_MAX) consider(d, 'gem', 0); });
    lv.beacons.forEach((b, i) => { if (st.beacon[i] < 1 && !b.timed && b.g !== BOSS_DEF[lv.bossKind].den) consider({ x: b.x, y: b.y + 120 }, 'beacon', 250); });   // the lamps of a guardian's den are no errand: they matter only while it is shut in
    lv.cages.forEach((c, i) => { if (!st.cages[i].open) consider({ x: c.x, y: c.y + 110 }, 'beacon', 200); });
    lv.moss.forEach((m, i) => { if (st.moss[i] <= 0 && ship.light <= 2) consider(m, 'firefly', -100); });
    if (best) return best;
    if (lv.boss && !st.bossDead && BOSS_DEF[lv.bossKind].rooted) return { x: lv.boss.x, y: lv.boss.y + 400, why: 'boss' };   // clear of anything that stands round it
    if (b) return { x: ship.x, y: ship.y, why: 'wait' };
    return { x: lv.nestC.x, y: lv.nestC.y + 120, why: 'wait' };
  },
  // against a cloaked guardian: into a freed light while that light can still hurt it, and otherwise to where the next cage can be shot at
  inItsLair(st, b) {
    const { ship } = st, A = st.arena, near = p => dist(p.x, p.y, ship.x, ship.y), nearest = ps => ps.reduce((a, p) => !a || near(p) < near(a) ? p : a, null);
    const towardsTheMiddle = (p, by) => { const d = dist(p.x, p.y, A.x, A.y) || 1; return { x: p.x + (A.x - p.x) / d * by, y: p.y + (A.y - p.y) / d * by }; };
    const light = nearest(st.freed.filter(f => !(f.out > 0))), cage = nearest(limbsOf(st, b));
    if (light && (!cage || b.hp > floorOf(st, b) + .01)) return { ...towardsTheMiddle(light, 140), why: 'wait' };
    if (cage) return { ...towardsTheMiddle(cage, 330), why: 'wait' };
    return { x: ship.x, y: ship.y, why: 'wait' };
  },
  // against a guardian in plates: round to the side of the loose plate while he is dazed, to a dark lamp while he is shut in his den, and otherwise no errands
  inHisHall(st, b) {
    const { ship, lv } = st, side = [200, 150].map(out => looseSide(st, b, out)).find(p => p && !solidAt(st, p.x, p.y));
    if (side) return { ...side, why: 'wait' };
    const lamps = b.mode === 'den' ? lv.beacons.filter((l, i) => l.g === kindOf(b).den && st.beacon[i] < 1).sort((p, q) => dist(p.x, p.y, ship.x, ship.y) - dist(q.x, q.y, ship.x, ship.y)) : [];
    if (lamps.length) return { x: lamps[0].x, y: lamps[0].y + (solidAt(st, lamps[0].x, lamps[0].y + 120) ? -120 : 120), why: 'beacon' };
    return { x: ship.x, y: ship.y, why: 'wait' };
  },
  // Dijkstra over the cells, 8-connected, with a cost for hugging walls so the route keeps to the middle of corridors
  findPath(st, tx, ty) {
    const { lv, ship } = st, cols = lv.cols, rows = lv.rows;
    const sc = clamp(Math.floor(ship.x / CELL), 0, cols - 1), sr = clamp(Math.floor(ship.y / CELL), 0, rows - 1);
    const tc = clamp(Math.floor(tx / CELL), 0, cols - 1), tr = clamp(Math.floor(ty / CELL), 0, rows - 1);
    const ok = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !isSolid(st, c, r);
    const N = cols * rows, cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const open8 = (c, r) => { let n = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && ok(c + dc, r + dr)) n++; return n; };
    const penalty = new Float32Array(N); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (ok(c, r)) penalty[r * cols + c] = (8 - open8(c, r)) * .9;
    const goal = tr * cols + tc, start = sr * cols + sc; cost[start] = 0; prev[start] = start;
    const heap = [[0, start]];
    const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    let found = -1;
    while (heap.length) {
      const [cst, cur] = pop(); if (done[cur]) continue; done[cur] = 1; if (cur === goal) { found = cur; break; }
      const c = cur % cols, r = (cur - c) / cols;
      for (const [dc, dr, L] of dirs) {
        const nc = c + dc, nr = r + dr; if (!ok(nc, nr)) continue;
        if (dc && dr && (!ok(c + dc, r) || !ok(c, r + dr))) continue;   // no squeezing through diagonal gaps
        const ni = nr * cols + nc, nc2 = cst + L * (1 + (ni === goal ? 0 : penalty[ni]));
        if (nc2 < cost[ni]) { cost[ni] = nc2; prev[ni] = cur; push([nc2, ni]); }
      }
    }
    if (found < 0) return null;
    const path = []; for (let i = found; i !== prev[i]; i = prev[i]) { const c = i % cols; path.push([(c + .5) * CELL, ((i - c) / cols + .5) * CELL]); }
    path.reverse(); if (path.length) path[path.length - 1] = [tx, ty]; else path.push([tx, ty]); return path;
  },
  // can the ship fly straight from a to b without clipping rock? three rails: the centre line and both flanks
  clear(st, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, px = -uy * SHIP_R * .85, py = ux * SHIP_R * .85, n = Math.ceil(d / 18);
    for (let i = 0; i <= n; i++) { const x = x0 + ux * d * i / n, y = y0 + uy * d * i / n; if (solidAt(st, x, y) || solidAt(st, x + px, y + py) || solidAt(st, x - px, y - py)) return false; }
    return true;
  },
  drive(st, dt, ob, combat, foes) {
    const { ship } = st, sp = Math.hypot(ship.vx, ship.vy);
    this.pathT -= dt;
    if (this.pathT <= 0 || !this.path || !this.target || dist(ob.x, ob.y, this.target.x, this.target.y) > 40) { this.target = ob; this.path = this.findPath(st, ob.x, ob.y); this.pathT = .5; }
    // string-pulling: drop waypoints we can already see past, then aim at the farthest visible point within reach
    const P = this.path || [[ob.x, ob.y]];
    let guard = 0; while (P.length > 1 && guard++ < 6 && this.clear(st, ship.x, ship.y, P[1][0], P[1][1])) P.shift();
    let k = 0; for (let i = 1; i < Math.min(P.length, 6); i++) { if (dist(P[i][0], P[i][1], ship.x, ship.y) > 230) break; if (this.clear(st, ship.x, ship.y, P[i][0], P[i][1])) k = i; else break; }
    const wx = P[k][0], wy = P[k][1], d = dist(wx, wy, ship.x, ship.y), goalD = dist(ob.x, ob.y, ship.x, ship.y);
    if (ob.why === 'beacon' && goalD < 60) return { x: 0, y: 0 };
    if (ob.why === 'wait' && goalD < 100) return { x: 0, y: 0 };
    let dx = (wx - ship.x) / (d || 1), dy = (wy - ship.y) / (d || 1);
    let mag = combat ? .62 : .82;
    // slow for a sharp corner coming up
    if (k + 1 < P.length && d < 150) { const nx = P[k + 1][0] - wx, ny = P[k + 1][1] - wy, nd = Math.hypot(nx, ny) || 1, turn = Math.acos(clamp((dx * nx + dy * ny) / nd, -1, 1)); if (turn > 1) mag *= .55; else if (turn > .5) mag *= .78; }
    if (goalD < 110) mag *= Math.max(.25, goalD / 110);
    // keep off the rock: probes around the hull push away from nearby walls
    let fx = 0, fy = 0;
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; if (solidAt(st, ship.x + Math.cos(a) * (SHIP_R + 24), ship.y + Math.sin(a) * (SHIP_R + 24))) { fx -= Math.cos(a) * .55; fy -= Math.sin(a) * .55; } }
    // and off shadows the shield is not facing, whirls, and anything charging
    const arc = shieldArc(st);
    foes.forEach(e => {
      const ed = dist(e.x, e.y, ship.x, ship.y) || 1, ex = (ship.x - e.x) / ed, ey = (ship.y - e.y) / ed;
      if (e.type === 'whirl') { if (ed < 280) { fx += ex * (1 - ed / 280) * 1.2; fy += ey * (1 - ed / 280) * 1.2; } return; }
      if (e.type === 'boss' && (e.mode === 'burrow' || e.mode === 'rumble')) { if (ed < 260) { const qx = ed < 12 ? Math.cos(ship.a) : ex, qy = ed < 12 ? Math.sin(ship.a) : ey; fx += qx * 1.8; fy += qy * 1.8; } return; }   // something is coming up under the ship: get off it
      if ((kindOf(e).shell || e.type === 'boss') && (e.mode === 'charge' || e.mode === 'windup') && ed < 320) { const side = (ship.x - e.x) * e.dvy - (ship.y - e.y) * e.dvx > 0 ? 1 : -1; fx += -e.dvy * side * 1.1 + ex * .3; fy += e.dvx * side * 1.1 + ey * .3; return; }
      if (e.type === 'spore' || STATIC[e.type] || e.swallowed > 0) return;
      const covered = Math.abs(adiff(Math.atan2(e.y - ship.y, e.x - ship.x), ship.shieldA)) < arc / 2;
      if (!covered && ed < 120) { fx += ex * (1 - ed / 120) * .9; fy += ey * (1 - ed / 120) * .9; }
    });
    // lean against a current, and cancel sideways drift so corners do not throw the ship into the wall
    const cu = curAt(st, ship.x, ship.y); if (cu) { fx -= cu[0] * .5; fy -= cu[1] * .5; }
    const along = ship.vx * dx + ship.vy * dy, lx = ship.vx - along * dx, ly = ship.vy - along * dy;
    let ix = dx * mag + fx - lx / SHIP_MAX * .9, iy = dy * mag + fy - ly / SHIP_MAX * .9;
    const im = Math.hypot(ix, iy) || 1; if (im > 1) { ix /= im; iy /= im; }
    // wedged against something: back off the way we came for a moment, then replan
    if (this.unstick > 0) { this.unstick -= dt; if (this.unstick <= 0) { this.path = null; this.pathT = 0; } return this.unstickDir; }
    if (Math.hypot(ix, iy) > .3 && sp < 28 && goalD > 70) { this.stuckT += dt; if (this.stuckT > 1.1) { this.stuckT = 0; this.unstick = .55; const a = Math.atan2(iy, ix) + Math.PI + rnd(-1, 1); this.unstickDir = { x: Math.cos(a) * .7, y: Math.sin(a) * .7 }; } } else this.stuckT = Math.max(0, this.stuckT - dt);
    return { x: ix, y: iy };
  },
  update(st, dt) {
    const { ship, lv } = st, human = st.crew[0], me = st.crew[1];
    const foes = st.enemies.filter(e => e.mode !== 'hide' && !cannotBeHurt(st, e) && dist(e.x, e.y, ship.x, ship.y) < (e.type === 'boss' || e.of !== undefined ? 560 : 380) && (e.type === 'boss' || e.of !== undefined || this.clear(st, ship.x, ship.y, e.x, e.y)));   // a small shadow behind rock is nothing to leave the helm for
    const threats = st.blobs.filter(b => { const d = dist(b.x, b.y, ship.x, ship.y); return d < 260 && (b.vx * (ship.x - b.x) + b.vy * (ship.y - b.y)) > 0; });
    const beaconNear = lv.beacons.findIndex((b, i) => st.beacon[i] < 1 && dist(b.x, b.y, ship.x, ship.y) < 330);
    const nearest = foes.reduce((a, e) => (!a || worth(e, ship) < worth(a, ship)) ? e : a, null);
    const ram = st.enemies.find(e => kindOf(e).shell && (e.mode === 'windup' || e.mode === 'charge') && dist(e.x, e.y, ship.x, ship.y) < 420);   // something armoured is about to charge: that is for the shield
    const shutIn = st.enemies.find(e => e.mode === 'den' && !!kindOf(e).den), lamp = shutIn ? lv.beacons.filter((b, i) => b.g === kindOf(shutIn).den && st.beacon[i] < 1 && dist(b.x, b.y, ship.x, ship.y) < 430).sort((p, q) => dist(p.x, p.y, ship.x, ship.y) - dist(q.x, q.y, ship.x, ship.y))[0] : null;   // a guardian shut in its den: its lamps come before its hunters, unless one is on top of the ship
    const opening = foes.some(openNow) || !!lamp; if ((ram && me.station !== STATION.SHIELD) || (opening && !this.opened)) this.think = Math.min(this.think, .12);   // something to block, or something that is open only for a while: no dawdling
    this.opened = opening;
    const combat = foes.length > 0 || threats.length > 0 || !!ram;
    /* choose a station, but not too eagerly */
    this.think -= dt;
    if (this.think <= 0) {
      this.think = combat ? 1.4 : 2.2;
      const free = s => human.station !== s && lv.stations.includes(s);
      const lightFor = (x, y) => Math.abs(adiff(Math.atan2(y - ship.y, x - ship.x), ship.a)) < LANTERN_ARC / 2 ? STATION.FRONT_LIGHT : STATION.BACK_LIGHT;
      let want = -1;
      if (this.idleT > 2.5 && free(STATION.HELM)) want = STATION.HELM;   // nothing to shoot from here: get the ship moving instead
      else if (combat) {
        const diving = foes.some(e => e.mode === 'dive' || e.mode === 'lunge');
        if (lamp && !ram && !(nearest && dist(nearest.x, nearest.y, ship.x, ship.y) < 120)) { const L = lightFor(lamp.x, lamp.y); want = free(L) ? L : otherLight(L); }
        else if ((threats.length || diving || ram) && free(STATION.SHIELD) && !(nearest && prized(nearest))) want = STATION.SHIELD;   // but an opening is worth a hit
        else if (nearest) { const L = lightFor(nearest.x, nearest.y); want = free(L) ? L : free(otherLight(L)) ? otherLight(L) : free(STATION.SHIELD) ? STATION.SHIELD : STATION.HELM; }
      } else if (beaconNear >= 0) { const b = lv.beacons[beaconNear], L = lightFor(b.x, b.y); want = free(L) ? L : free(STATION.HELM) ? STATION.HELM : otherLight(L); }
      else want = free(STATION.HELM) ? STATION.HELM : STATION.FRONT_LIGHT;
      if (want < 0 || !free(want)) want = [STATION.HELM, STATION.FRONT_LIGHT, STATION.SHIELD, STATION.BACK_LIGHT].find(free);
      if (want !== me.station) { setStation(st, 1, want); this.react = .3; this.idleT = 0; }
    }
    if (me.station < 0 || me.travel > 0) return { x: 0, y: 0 };
    this.react = Math.max(0, this.react - dt);
    if (this.react > 0) return { x: 0, y: 0 };
    /* act */
    this.idleT = me.station === STATION.FRONT_LIGHT || me.station === STATION.BACK_LIGHT ? this.idleT : 0;
    if (me.station === STATION.HELM) {
      let ob = this.objective(st);
      const bloom = st.enemies.find(e => e.type === 'spore' && e.mode === 'bloom' && dist(e.x, e.y, ship.x, ship.y) < (e.bloomR || 0) + 140);
      if (bloom) { const d0 = dist(bloom.x, bloom.y, ship.x, ship.y) || 1; const ax = (ship.x - bloom.x) / d0, ay = (ship.y - bloom.y) / d0; const sk = seek(st, { x: ship.x, y: ship.y, r: SHIP_R, id: 0 }, ship.x + ax * 500, ship.y + ay * 500); return { x: sk.x * .9, y: sk.y * .9 }; }
      return this.drive(st, dt, ob, combat, st.enemies.filter(e => e.mode !== 'hide' && dist(e.x, e.y, ship.x, ship.y) < 360));
    }
    if (me.station === STATION.SHIELD) {
      let tx = null, ty = null;
      if (ram) { tx = ram.x; ty = ram.y; }
      else if (threats.length) { tx = threats[0].x; ty = threats[0].y; }
      else if (nearest) { tx = nearest.x; ty = nearest.y; }
      if (tx === null) return { x: 0, y: 0 };
      const a = Math.atan2(ty - ship.y, tx - ship.x) + Math.sin(st.time * .7) * .12;
      return { x: Math.cos(a), y: Math.sin(a) };
    }
    // a light: pick something in this lantern's half, lead a little, scatter a little
    const centre = me.station === STATION.FRONT_LIGHT ? ship.a : ship.a + Math.PI;
    const inArc = (x, y) => Math.abs(adiff(Math.atan2(y - ship.y, x - ship.x), centre)) < LANTERN_ARC / 2 + .1;
    let aimAt = null;
    const cand = foes.filter(e => inArc(e.x, e.y)).sort((a, b) => worth(a, ship) - worth(b, ship));
    if (lamp && inArc(lamp.x, lamp.y) && !(cand.length && dist(cand[0].x, cand[0].y, ship.x, ship.y) < 120)) aimAt = lamp;
    else if (cand.length) { const e = cand[0], tt = dist(e.x, e.y, ship.x, ship.y) / BULLET_SPEED; aimAt = { x: e.x + e.vx * tt * .6, y: e.y + e.vy * tt * .6 }; }
    else if (beaconNear >= 0 && inArc(lv.beacons[beaconNear].x, lv.beacons[beaconNear].y)) aimAt = lv.beacons[beaconNear];
    else { const ci = lv.cages.findIndex((c, i) => !st.cages[i].open && dist(c.x, c.y, ship.x, ship.y) < 380 && inArc(c.x, c.y)); if (ci >= 0) aimAt = lv.cages[ci]; }
    if (!aimAt) { this.idleT += dt; if (this.idleT > 2.5) this.think = Math.min(this.think, .1); return { x: 0, y: 0 }; }
    this.idleT = 0;
    const want = Math.atan2(aimAt.y - ship.y, aimAt.x - ship.x) + Math.sin(st.time * 2.3) * .09;
    this.aim = lerpAngle(this.aim, want, Math.min(1, dt * 6));
    return { x: Math.cos(this.aim), y: Math.sin(this.aim) };
  },
};
