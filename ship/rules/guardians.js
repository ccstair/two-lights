/* What the guardians do. They take the same four things as the minds of other shadows. */
import { TAU, clamp, dist, rnd } from '../../engine/math.js';
import { kindOf } from '../content/shadows.js';
import { bossSpot, hurtShip, seek, spawnEnemy, spawnRing } from './combat.js';
import { los, solidAt } from './sea.js';
import { nightDarkMind } from './night-dark.js';
import { shellKingMind } from './shell-king.js';
import { motherMind } from './siren-mother.js';
import { cue, say } from './story.js';

export function guardianAsleep(st, e, go) {
  go.tx = go.ty = 0; go.lock = true; e.tele = 0; e.vx = e.vy = 0; e.mouth = .1 + .05 * Math.sin(st.time * 1.5);
}

export function guardianHeart(st, e, go, { dt, ship }) {
  // the heart is open: it stands still and throws everything it has inward. The ship must sit in the heart while the shield takes it
  go.tx = go.ty = 0; go.lock = true; e.roar = Math.max(0, e.roar - dt); e.mouth = .35 + .25 * Math.sin(st.time * 4); e.tele = 0;
  const inside = go.d < e.r * .6; e.heartT = inside ? e.heartT + dt : Math.max(0, e.heartT - dt * .5);
  e.cool -= dt;
  if (e.cool <= 0) {
    e.cool = e.heartT > 1.5 ? .85 : 1.15;
    for (let k = 0; k < 5; k++) { const a = Math.random() * TAU, sx = e.x + Math.cos(a) * e.r * 1.7, sy = e.y + Math.sin(a) * e.r * 1.7, ang = Math.atan2(ship.y - sy, ship.x - sx); st.blobs.push({ id: st.nextId++, x: sx, y: sy, vx: Math.cos(ang) * 190, vy: Math.sin(ang) * 190, life: 4 }); }
    st.events.push({ e: 'spit', x: e.x, y: e.y });
    if (st.enemies.filter(z => z.type === 'hunter').length < 3) { const a = Math.random() * TAU; spawnEnemy(st, 'hunter', e.x + Math.cos(a) * 320, e.y + Math.sin(a) * 320); }
  }
  if (e.heartT >= 3.5) e.hp = 0;
}

export function guardianRoar(st, e, go, { dt }) {
  e.roar = Math.max(0, e.roar - dt); go.tx = go.ty = 0; go.lock = true; e.mouth = .6;
}

export function guardianBlink(st, e, go, { dt, openSide }) {
  // gone into the dark, and out of it again somewhere better
  go.tx = go.ty = 0; go.lock = true; e.tele = 0; e.modeT -= dt;
  if (e.modeT > .5) e.sink = Math.min(1, (e.sink || 0) + dt * 2.6);
  else {
    if (!e.blinked) { e.blinked = true; const p = e.spot || bossSpot(st, e, openSide, kindOf(e).blinkTo); e.spot = null; if (p) { e.x = p[0]; e.y = p[1]; } e.vx = e.vy = 0; st.events.push({ e: 'blink', x: e.x, y: e.y }); }
    e.sink = Math.max(0, (e.sink || 0) - dt * 2.6);
  }
  if (e.modeT <= 0) { e.mode = ''; e.sink = 0; e.cool = Math.max(e.cool, .9); }
}

function queenMind(st, e, go, { dt, ship, openSide }) {
  // the Hollow Mother: hangs back on the open side, lays goo that bursts into wisps, calls her brood. She will not sit in a beam: stung
  // enough she darts aside. Wounded, every third spit is a swoop straight through the ship instead (block it and she reels, wide open)
  const D = kindOf(e), wounded = e.hp < D.hp * D.wounded;
  if (e.mode === 'stun') { go.tx = go.ty = 0; e.tele = 0; e.modeT -= dt; if (e.modeT <= 0) { e.mode = ''; e.cool = 1.6; } }
  else if (e.mode === 'windup') { go.tx = go.ty = 0; e.tele = 1; e.modeT -= dt; if (e.modeT <= 0) { e.mode = 'charge'; e.modeT = .8; e.dvx = go.ux; e.dvy = go.uy; e.tele = 0; st.events.push({ e: 'lunge', x: e.x, y: e.y }); } }
  else if (e.mode === 'charge') { go.tx = e.dvx; go.ty = e.dvy; go.speed = 430; go.lock = true; e.modeT -= dt; if (e.modeT <= 0) { e.mode = ''; e.cool = 1.4; } }
  else if (e.mode === 'dart') { go.tx = e.dvx; go.ty = e.dvy; go.speed = 360; go.lock = true; e.modeT -= dt; if (e.modeT <= 0) e.mode = ''; }
  else {
  const want = openSide + Math.sin(e.wob * .6) * 1.1, px = ship.x + Math.cos(want) * 300, py = ship.y + Math.sin(want) * 300;
  const s = seek(st, e, px, py), pd = dist(e.x, e.y, px, py); go.tx = s.x * Math.min(1, pd / 80); go.ty = s.y * Math.min(1, pd / 80); go.speed = wounded ? 95 : 70;
  e.dartC = Math.max(0, (e.dartC || 0) - dt); e.hpT = (e.hpT || 0) + dt; if (e.hpMark === undefined || e.hpT > 1.2) { e.hpT = 0; e.hpMark = e.hp; }
  if (e.hpMark - e.hp > 5 && e.dartC <= 0) { const sg = Math.random() < .5 ? 1 : -1; e.mode = 'dart'; e.modeT = .42; e.dvx = -go.uy * sg; e.dvy = go.ux * sg; e.dartC = 3.2; e.hpMark = e.hp; st.events.push({ e: 'dive', x: e.x, y: e.y }); }
  e.cool -= dt; e.tele = go.d < 700 && e.cool > 0 && e.cool < .6 ? 1 - e.cool / .6 : 0;
  if (e.cool <= 0 && go.d < 700 && !e.mode) {
    e.n = (e.n || 0) + 1;
    if (wounded && e.n % 3 === 0 && go.d < 520) { e.mode = 'windup'; e.modeT = .9; e.cool = 1; st.events.push({ e: 'rear', x: e.x, y: e.y }); }
    else {
    e.cool = wounded ? 1.7 : 2.4; e.mouth = .5;
    const n = wounded ? 2 : 1; for (let k = 0; k < n; k++) { const a = Math.atan2(go.uy, go.ux) + (k - (n - 1) / 2) * .5; st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, life: 4, goo: true }); }
    st.events.push({ e: 'spit', x: e.x, y: e.y });
    const brood = st.enemies.filter(z => z.type === 'wisp' || z.type === 'hunter').length;
    if (brood < (wounded ? 7 : 5)) { const kind = wounded && Math.random() < .5 ? 'hunter' : 'wisp'; const a = Math.random() * TAU; spawnEnemy(st, kind, e.x + Math.cos(a) * (e.r + 30), e.y + Math.sin(a) * (e.r + 30)); }
    }
  }
  }
  if (wounded) say(st, D.lines.wounded);
}

// the Big Dark in its own sea, where it has no cloak and nowhere to run
function darkMind(st, e, go, { dt, ship, openSide }) {
  const D = kindOf(e), wounded = e.hp < D.hp * D.wounded, desperate = e.hp < D.hp * (D.desperate || 0);
  const want = openSide + Math.sin(e.wob * .5) * .9;
  const hov = 200 + 60 * Math.sin(e.wob * .31), px = ship.x + Math.cos(want) * hov, py = ship.y + Math.sin(want) * hov;
  const s = seek(st, e, px, py); go.tx = s.x; go.ty = s.y;
  e.cool -= dt; e.tele = e.cool > 0 && e.cool < .6 ? 1 - e.cool / .6 : 0;
  if (e.cool <= 0) {
    e.cool = desperate ? 1.5 : wounded ? 2.4 : 3.2; e.mouth = .6;
    const lt = wounded ? Math.min(.8, go.d / 150 * .5) : 0, base = Math.atan2(ship.y + ship.vy * lt - e.y, ship.x + ship.vx * lt - e.x), spread = desperate ? 2 : 1;
    for (let k = -spread; k <= spread; k++) { const a = base + k * .32; st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, life: 5 }); }
    st.events.push({ e: 'spit', x: e.x, y: e.y });
    const minions = st.enemies.filter(z => z.type === 'wisp' || z.type === 'hunter').length;
    if (minions < (desperate ? 6 : 4)) { const kind = wounded ? 'hunter' : 'wisp'; for (let k = 0; k < 2; k++) { const a = Math.random() * TAU; spawnEnemy(st, kind, e.x + Math.cos(a) * (e.r + 30), e.y + Math.sin(a) * (e.r + 30)); } }
    if (desperate && st.enemies.filter(z => z.type === 'mine').length < 8) { for (let k = 0; k < 3; k++) { const a = Math.random() * TAU, dd = rnd(e.r + 40, 260), mx = e.x + Math.cos(a) * dd, my = e.y + Math.sin(a) * dd; if (!solidAt(st, mx, my)) spawnEnemy(st, 'mine', mx, my); } }
  }
  // second half: it rears up and charges; block the charge with the shield to leave it reeling
  e.exposed = Math.max(0, e.exposed - dt);
  if (wounded) {
    if (!st.said[D.lines.wounded]) { say(st, D.lines.wounded); if (D.lines.reply) cue(st, [[3.5, D.lines.reply]]); }
    if (desperate) say(st, D.lines.desperate);
    e.chargeT = (e.chargeT || 0) - dt * (desperate ? 1.5 : 1);
    if (e.mode === 'windup') { go.tx = go.ty = 0; e.modeT -= dt; if (e.modeT <= 0) { e.mode = 'charge'; e.modeT = .7; e.dvx = go.ux; e.dvy = go.uy; st.events.push({ e: 'lunge', x: e.x, y: e.y }); } }
    else if (e.mode === 'charge') { go.tx = e.dvx; go.ty = e.dvy; go.speed = desperate ? 520 : 470; go.lock = true; e.modeT -= dt; if (e.modeT <= 0) { e.mode = ''; e.chargeT = 6; } }
    else if (e.mode === 'stun') { go.tx = go.ty = 0; e.modeT -= dt; if (e.modeT <= 0) { e.mode = ''; e.chargeT = 7; } }
    else if (e.chargeT <= 0 && go.d < 420) { e.mode = 'windup'; e.modeT = 1; st.events.push({ e: 'rear', x: e.x, y: e.y }); }
  }
}

export const GUARDIAN_MINDS = { queen: queenMind, winter: queenMind, king: shellKingMind, mother: motherMind, dark: nightDarkMind, dark2: darkMind };

export function guardianFindsAWay(st, e, go, { dt, ship }) {
  /* a guardian that cannot get at the ship does something about it. Out of sight for a few seconds, pushing at the bark and getting nowhere,
     or left far behind: one goes under the ground and comes up at the ship; the others melt into the dark and step out of it close by */
  if (e.type === 'boss' && !e.lurk && !e.heart && kindOf(e).unstuck && e.mode !== 'flee' && !(e.roar > 0)) {
    e.blind = los(st, e.x, e.y, ship.x, ship.y) ? Math.max(0, (e.blind || 0) - dt * 2) : (e.blind || 0) + dt;
    e.farT = go.d > 640 ? (e.farT || 0) + dt : 0;
    e.chk = (e.chk || 0) + dt;
    if (e.chk >= 1.5) { e.jam = !e.mode && go.d > 400 && dist(e.x, e.y, e.jx === undefined ? e.x + 99 : e.jx, e.jy === undefined ? e.y : e.jy) < 26 ? (e.jam || 0) + 1 : 0; e.jx = e.x; e.jy = e.y; e.chk = 0; }
    if (!e.mode && e.stun <= 0 && (e.blind > 2.4 || e.jam >= 2 || e.farT > 2.5)) {
      e.blind = 0; e.jam = 0; e.farT = 0;
      if (kindOf(e).unstuck === 'burrow') { e.mode = 'sink'; e.sink = 0; e.last = 'sink'; }
      else { e.mode = 'blink'; e.modeT = 1; e.blinked = false; }
    }
  }
}
