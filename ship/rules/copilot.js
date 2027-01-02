/* The copilot, for playing alone: a medium-competent partner. Picks the station the human is not using by what is happening, steers along a
   grid path, aims with a little lag and scatter, and never dodges. Deliberately not optimal. */
import { TAU, adiff, clamp, dist, lerpAngle, rnd } from '../../engine/math.js';
import { BOSS_DEF, STATIC, kindOf } from '../content/shadows.js';
import { BULLET_SPEED, CELL, FIREFLY, HOLD_MAX, LANTERN_ARC, SHIP_MAX, SHIP_R, STATION } from '../content/tuning.js';
import { beyondLock } from './climb.js';
import { cloaked, floorOf, limbsOf, seek } from './combat.js';
import { curAt, isSolid, los, solidAt } from './sea.js';
import { setStation, shieldArc } from './stations.js';

const otherLight = s => s === STATION.FRONT_LIGHT ? STATION.BACK_LIGHT : STATION.FRONT_LIGHT;

// A medium-competent partner: picks the station the human is not using by what is happening, steers along a
// grid path, aims with a little lag and scatter, and never dodges. Deliberately not optimal.
// what is not worth a shot: a guardian still sunk in the nest, or anything of its, a maw shut so tight that nothing gets through, and a cloak
const cannotBeHurt = (st, e) => e.lurk || (!!kindOf(e).maw && kindOf(e).maw.shut === 0 && e.mode !== 'open') || cloaked(st, e) || (kindOf(e).shut === 0 && e.mode !== 'sing') || wrapped(st, e);
// a guardian that wears its limbs, with one of them still on it and shut round it
const wears = e => e.type === 'boss' && !e.lurk && !e.heart && !!(kindOf(e).limbs || {}).worn;
const wrapped = (st, e) => wears(e) && !(e.reel > 0) && limbsOf(st, e).length > 0;
// what is: something that is open only for a while comes before whatever is nearest
const openNow = e => (kindOf(e).shut !== undefined && e.mode === 'sing') || (e.type === 'boss' && ((!!kindOf(e).maw && e.mode === 'open') || !!kindOf(e).cloak || !!e.bare));   // a cloaked guardian that can be hurt at all is bare
// and a cage is the way to get at what keeps it: worth more than whatever is not right on top of the ship
const prized = e => openNow(e) || !!kindOf(e).cage;
const worth = (e, ship) => dist(e.x, e.y, ship.x, ship.y) - (openNow(e) ? 400 : kindOf(e).cage ? 250 : 0);

export const copilot = {
  think: 0, path: null, pathT: 0, target: null, aim: 0, react: 0, idleT: 0, stuckT: 0, unstick: 0, unstickDir: null, lastDir: null, reach: {},
  reset() { this.think = 0; this.path = null; this.pathT = 0; this.target = null; this.react = 0; this.idleT = 0; this.stuckT = 0; this.unstick = 0; this.lastDir = null; this.reach = {}; },
  objective(st) {
    const { ship, lv } = st;
    const near = (p) => dist(p.x, p.y, ship.x, ship.y);
    if (st.nestOpen) return { x: lv.nestC.x, y: lv.nestC.y, why: 'nest' };
    const stolen = st.ff.filter(f => f.status === FIREFLY.STOLEN); if (stolen.length) return { x: stolen[0].x, y: stolen[0].y, why: 'magpie' };
    const b = lv.boss && !st.bossDead && st.enemies.find(e => e.type === 'boss' && !e.lurk);
    if (b && kindOf(b).cloak) return this.inItsLair(st, b);   // where the ship stands is the whole of that fight: no errands
    if (b && b.heart) return { x: b.x, y: b.y, why: 'heart' };   // the lantern is carried in
    if (b && wears(b)) return this.standOff(st, b);
    let best = null;
    const cur = this.target;
    const consider = (p, why, bias) => { if (beyondLock(st, p) || (why !== 'beacon' && this.shutIn(st, p))) return; const d = near(p) + bias - (cur && dist(p.x, p.y, cur.x, cur.y) < 30 ? 140 : 0); if (!best || d < best.d) best = { x: p.x, y: p.y, why, d }; };   // stick with the current goal unless something is clearly better
    for (let tries = 0; tries < 8; tries++) {   // the nearest thing worth having that is not shut in
      best = null;
      st.ff.forEach(f => { if (f.status === FIREFLY.LOOSE) consider(f, 'firefly', 0); });
      lv.gems.forEach((g, i) => { if (!st.gemTaken[i] && st.hold.length < HOLD_MAX) consider(g, 'gem', 150); });
      st.drops.forEach(d => { if (st.hold.length < HOLD_MAX) consider(d, 'gem', 0); });
      lv.beacons.forEach((b, i) => { if (st.beacon[i] < 1 && !b.timed) consider({ x: b.x, y: b.y + 120 }, 'beacon', 250); });
      lv.cages.forEach((c, i) => { if (!st.cages[i].open) consider({ x: c.x, y: c.y + 110 }, 'beacon', 200); });
      lv.moss.forEach((m, i) => { if (st.moss[i] <= 0 && ship.light <= 2) consider(m, 'firefly', -100); });
      if (!best || best.why === 'beacon' || !this.shutIn(st, best, true)) break;
    }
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
  // against a guardian that wears its limbs: a little way off it, nearer while something of it drags the ship, and to the moss when the lantern is low
  standOff(st, b) {
    const { ship, lv } = st, A = st.arena, d = dist(b.x, b.y, ship.x, ship.y) || 1, here = { x: ship.x, y: ship.y, why: 'wait' };
    const moss = ship.light <= 2 && lv.moss.find((m, i) => st.moss[i] <= 0 && dist(m.x, m.y, A.x, A.y) < A.r - 60); if (moss) return { x: moss.x, y: moss.y, why: 'firefly' };
    const drags = st.enemies.some(e => e.drags), want = drags ? 240 : 330;   // what drags opens for a ship that is near it
    if (Math.abs(d - want) < (drags ? 30 : 70)) return here;
    const x = b.x + (ship.x - b.x) / d * want, y = b.y + (ship.y - b.y) / d * want;
    return solidAt(st, x, y) || dist(x, y, A.x, A.y) > A.r - 60 ? here : { x, y, why: 'boss' };
  },
  // Dijkstra over the cells, 8-connected, with a cost for hugging walls so the route keeps to the middle of corridors
  // a firefly or a gem shut in behind a door is not worth making for. Asked about once a second, and only of the one it would make for
  shutIn(st, p, ask) {
    const key = Math.round(p.x / 24) + ',' + Math.round(p.y / 24), known = this.reach[key]; if (known && Math.abs(st.time - known.t) < 1) return known.shut;
    if (!ask) return false;
    const shut = !this.findPath(st, p.x, p.y); this.reach[key] = { t: st.time, shut }; return shut;
  },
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
    if (ob.why === 'wait' && goalD < 100 && !foes.some(e => e.drags)) return { x: 0, y: 0 };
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
      if (e.drags) { const hold = clamp((250 - ed) / 60, 0, 1.6); fx += ex * hold; fy += ey * hold; return; }   // something is dragging the ship in: near it, pull against it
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
    const foes = st.enemies.filter(e => e.mode !== 'hide' && !cannotBeHurt(st, e) && dist(e.x, e.y, ship.x, ship.y) < (e.type === 'boss' || e.of !== undefined ? 560 : 380) && (e.type === 'boss' || e.of !== undefined || los(st, ship.x, ship.y, e.x, e.y)));   // a shadow behind rock is nothing to shoot at
    const threats = st.blobs.filter(b => { const d = dist(b.x, b.y, ship.x, ship.y); return d < 260 && (b.vx * (ship.x - b.x) + b.vy * (ship.y - b.y)) > 0; }).sort((p, q) => dist(p.x, p.y, ship.x, ship.y) - dist(q.x, q.y, ship.x, ship.y));   // the nearest first
    const beaconNear = lv.beacons.findIndex((b, i) => st.beacon[i] < 1 && dist(b.x, b.y, ship.x, ship.y) < 330);
    const cageNear = lv.cages.find((c, i) => !st.cages[i].open && dist(c.x, c.y, ship.x, ship.y) < 380 && human.station === STATION.HELM);
    const nearest = foes.reduce((a, e) => (!a || worth(e, ship) < worth(a, ship)) ? e : a, null);
    const combat = foes.length > 0 || threats.length > 0;
    // a guardian wrapped in what it wears: there is nothing to shoot at, and when it rears only the shield will do
    const worn = st.enemies.find(e => wrapped(st, e) && dist(e.x, e.y, ship.x, ship.y) < 700), rears = worn && (worn.mode === 'windup' || worn.mode === 'charge');
    const helmNeeded = st.enemies.some(e => e.drags || e.heart);   // and when something drags the ship in, somebody has to hold it off; and somebody has to carry the lantern into a heart
    const needed = rears ? STATION.SHIELD : helmNeeded ? STATION.HELM : -1;
    /* choose a station, but not too eagerly */
    this.think -= dt; if (needed >= 0 && me.station !== needed && human.station !== needed) this.think = Math.min(this.think, .12);
    if (this.think <= 0) {
      this.think = combat ? 1.4 : 2.2;
      const free = s => human.station !== s && lv.stations.includes(s);
      const lightFor = (x, y) => Math.abs(adiff(Math.atan2(y - ship.y, x - ship.x), ship.a)) < LANTERN_ARC / 2 ? STATION.FRONT_LIGHT : STATION.BACK_LIGHT;
      let want = -1;
      if (needed >= 0 && free(needed)) want = needed;
      else if (worn && !combat && free(STATION.SHIELD)) want = STATION.SHIELD;
      else if (this.idleT > 2.5 && free(STATION.HELM)) want = STATION.HELM;   // nothing to shoot from here: get the ship moving instead
      else if (combat) {
        const diving = foes.some(e => e.mode === 'dive' || e.mode === 'lunge');
        if ((threats.length || diving) && free(STATION.SHIELD) && !(nearest && prized(nearest))) want = STATION.SHIELD;   // but an opening is worth a hit
        else if (nearest) { const L = lightFor(nearest.x, nearest.y); want = free(L) ? L : free(otherLight(L)) ? otherLight(L) : free(STATION.SHIELD) ? STATION.SHIELD : STATION.HELM; }
      } else if (beaconNear >= 0) { const b = lv.beacons[beaconNear], L = lightFor(b.x, b.y); want = free(L) ? L : free(STATION.HELM) ? STATION.HELM : otherLight(L); }
      else if (cageNear) { const L = lightFor(cageNear.x, cageNear.y); want = free(L) ? L : free(otherLight(L)) ? otherLight(L) : STATION.HELM; }   // a cage to open, and the ship may have its back to it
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
      if (rears) { tx = worn.x; ty = worn.y; }
      else if (threats.length) { tx = threats[0].x; ty = threats[0].y; }
      else if (nearest) { tx = nearest.x; ty = nearest.y; }
      else if (worn) { tx = worn.x; ty = worn.y; }
      if (tx === null) return { x: 0, y: 0 };
      const a = Math.atan2(ty - ship.y, tx - ship.x) + Math.sin(st.time * .7) * .12;
      return { x: Math.cos(a), y: Math.sin(a) };
    }
    // a light: pick something in this lantern's half, lead a little, scatter a little
    const centre = me.station === STATION.FRONT_LIGHT ? ship.a : ship.a + Math.PI;
    const inArc = (x, y) => Math.abs(adiff(Math.atan2(y - ship.y, x - ship.x), centre)) < LANTERN_ARC / 2 + .1;
    let aimAt = null;
    const cand = foes.filter(e => inArc(e.x, e.y)).sort((a, b) => worth(a, ship) - worth(b, ship));
    if (cand.length) { const e = cand[0], tt = dist(e.x, e.y, ship.x, ship.y) / BULLET_SPEED; aimAt = { x: e.x + e.vx * tt * .6, y: e.y + e.vy * tt * .6 }; }
    else if (beaconNear >= 0 && inArc(lv.beacons[beaconNear].x, lv.beacons[beaconNear].y)) aimAt = lv.beacons[beaconNear];
    else { const ci = lv.cages.findIndex((c, i) => !st.cages[i].open && dist(c.x, c.y, ship.x, ship.y) < 380 && inArc(c.x, c.y)); if (ci >= 0) aimAt = lv.cages[ci]; }
    if (!aimAt) { this.idleT += dt; if (this.idleT > 2.5) this.think = Math.min(this.think, .1); return { x: 0, y: 0 }; }
    this.idleT = 0;
    const want = Math.atan2(aimAt.y - ship.y, aimAt.x - ship.x) + Math.sin(st.time * 2.3) * .09;
    this.aim = lerpAngle(this.aim, want, Math.min(1, dt * 6));
    return { x: Math.cos(this.aim), y: Math.sin(this.aim) };
  },
};
