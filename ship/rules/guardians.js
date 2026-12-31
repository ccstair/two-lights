/* What the guardians do. They take the same four things as the minds of other shadows. */
import { TAU, clamp, dist, rnd } from '../../engine/math.js';
import { BOSS_DEF } from '../content/shadows.js';
import { LIGHT_MAX } from '../content/tuning.js';
import { bossSpot, hurtShip, seek, spawnEnemy, spawnRing } from './combat.js';
import { los, solidAt } from './sea.js';
import { cue, cueStory, say } from './story.js';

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
    if (!e.blinked) { e.blinked = true; const p = bossSpot(st, e, openSide, e.variant === 'queen' ? 300 : 230); if (p) { e.x = p[0]; e.y = p[1]; } e.vx = e.vy = 0; st.events.push({ e: 'blink', x: e.x, y: e.y }); }
    e.sink = Math.max(0, (e.sink || 0) - dt * 2.6);
  }
  if (e.modeT <= 0) { e.mode = ''; e.sink = 0; e.cool = Math.max(e.cool, .9); }
}

function queenMind(st, e, go, { dt, ship, openSide }) {
  // the Hollow Mother: hangs back on the open side, lays goo that bursts into wisps, calls her brood. She will not sit in a beam: stung
  // enough she darts aside. Wounded, every third spit is a swoop straight through the ship instead (block it and she reels, wide open)
  const wounded = e.hp < BOSS_DEF.queen.hp / 2;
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
  if (wounded) say(st, 'queenp2');
}

function kingMind(st, e, go, { dt, ship }) {
  /* the Shell King: armoured all round. He prowls a ring round the ship instead of walking at it, and has four moves, never the same twice running:
     a charge (block it and the shell cracks); a scuttle sideways and a charge from the new angle; a burrow that comes up under the ship
     (get clear and he lands on his back, cracked); and thrown clods when the ship keeps its distance. Run him head-first into the bark and that cracks him too */
  const wounded = e.hp < BOSS_DEF.king.hp / 2;
  e.crack = Math.max(0, e.crack - dt); e.tele = 0;
  if (!e.dir) e.dir = e.id % 2 ? 1 : -1;
  if (e.mode === 'stun') e.mode = 'stunned';
  if (e.mode === 'stunned') { go.tx = go.ty = 0; e.modeT -= dt; if (e.modeT <= 0) { e.mode = ''; e.cool = wounded ? 1 : 1.7; } }
  else if (e.mode === 'windup') {
    go.tx = go.ty = 0; e.face = Math.atan2(go.uy, go.ux); e.modeT -= dt;
    if (e.modeT <= 0) { const lx = ship.x + ship.vx * .22 - e.x, ly = ship.y + ship.vy * .22 - e.y, lm = Math.hypot(lx, ly) || 1; e.mode = 'charge'; e.modeT = .85; e.dvx = lx / lm; e.dvy = ly / lm; st.events.push({ e: 'lunge', x: e.x, y: e.y }); }
  }
  else if (e.mode === 'charge') { go.tx = e.dvx; go.ty = e.dvy; go.speed = 540; go.lock = true; e.face = Math.atan2(go.ty, go.tx); e.modeT -= dt; if (e.modeT <= 0) { e.mode = ''; e.cool = wounded && !e.chargesAgain ? .4 : 1.8; e.chargesAgain = wounded && !e.chargesAgain; if (e.chargesAgain) e.last = ''; } }
  else if (e.mode === 'skitter') { go.tx = -go.uy * e.dir; go.ty = go.ux * e.dir; go.speed = 430; go.lock = true; e.face = Math.atan2(go.uy, go.ux); e.modeT -= dt; if (e.modeT <= 0) { e.mode = 'windup'; e.modeT = wounded ? .5 : .65; st.events.push({ e: 'rear', x: e.x, y: e.y }); } }
  else if (e.mode === 'throw') {
    go.tx = go.ty = 0; e.face = Math.atan2(go.uy, go.ux); e.modeT -= dt; e.tele = clamp(1 - e.modeT / .55, 0, 1);
    if (e.modeT <= 0) {
      const lt = Math.min(.8, go.d / 240 * .6), base = Math.atan2(ship.y + ship.vy * lt - e.y, ship.x + ship.vx * lt - e.x), n = wounded ? 2 : 1;
      for (let k = -n; k <= n; k++) { const a = base + k * .22; st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240, life: 3.6 }); }
      e.mouth = .5; st.events.push({ e: 'spit', x: e.x, y: e.y }); e.mode = ''; e.cool = wounded ? 1 : 1.5;
    }
  }
  else if (e.mode === 'sink') { go.tx = go.ty = 0; go.lock = true; e.sink = Math.min(1, (e.sink || 0) + dt * 2.6); if (e.sink >= 1) { e.mode = 'burrow'; e.modeT = wounded ? 1.7 : 2.3; st.events.push({ e: 'burrow', x: e.x, y: e.y }); say(st, 'king_burrow'); } }
  else if (e.mode === 'burrow') {
    // under the ground and after the ship; nothing touches him. The mound shows where he is
    go.tx = go.ty = 0; go.lock = true; e.sink = 1; e.vx = e.vy = 0; e.modeT -= dt;
    const sp = Math.min(go.d, (wounded ? 335 : 290) * dt); e.x += go.ux * sp; e.y += go.uy * sp;
    const q = e.r * .7, free = !(solidAt(st, e.x, e.y) || solidAt(st, e.x + q, e.y) || solidAt(st, e.x - q, e.y) || solidAt(st, e.x, e.y + q) || solidAt(st, e.x, e.y - q));
    if ((go.d < 44 || e.modeT <= 0) && (free || e.modeT < -1)) { e.aimed = go.d < 130; e.mode = 'rumble'; e.modeT = wounded ? .75 : .9; st.events.push({ e: 'rumble', x: e.x, y: e.y }); }
  }
  else if (e.mode === 'rumble') {
    go.tx = go.ty = 0; go.lock = true; e.sink = 1; e.vx = e.vy = 0; e.modeT -= dt;
    if (e.modeT <= 0) {
      e.sink = 0; st.shake = Math.max(st.shake, .7); st.events.push({ e: 'erupt', x: e.x, y: e.y }); e.face = Math.atan2(go.uy, go.ux);
      if (go.d < 112) { hurtShip(st, -go.ux, -go.uy, 380); e.mode = ''; e.cool = 1.5; }
      else if (e.aimed) { e.mode = 'stunned'; e.modeT = 2.5; e.crack = 4; st.events.push({ e: 'crack', x: e.x, y: e.y }); say(st, 'king_crack', true); }
      else { e.mode = ''; e.cool = .8; }
    }
  }
  else {
    // the prowl: round the ship on a ring, closing or backing off to hold it; the other way round now and then, and whenever the bark is in the way
    const ringR = wounded ? 215 : 255, rad = clamp((go.d - ringR) / 110, -1, 1);
    let px = go.ux * rad - go.uy * e.dir * .9, py = go.uy * rad + go.ux * e.dir * .9; const pm = Math.hypot(px, py) || 1; px /= pm; py /= pm;
    if (solidAt(st, e.x + px * (e.r + 34), e.y + py * (e.r + 34))) { e.dir = -e.dir; e.turn = rnd(1.5, 3); const s2 = seek(st, e, ship.x, ship.y); px = s2.x; py = s2.y; }
    e.turn = (e.turn === undefined ? rnd(2, 4) : e.turn) - dt; if (e.turn <= 0) { e.dir = -e.dir; e.turn = rnd(1.8, 4); }
    go.tx = px; go.ty = py; go.speed = wounded ? 180 : 150; e.face = Math.atan2(go.uy, go.ux); e.sink = 0;
    e.cool -= dt;
    if (e.cool <= 0) {
      let pick;
      if (e.chargesAgain) pick = 'windup';                                       // the second charge of a pair
      else if (go.d > 520) pick = 'sink';
      else if (go.d > 370) pick = e.last === 'throw' ? 'sink' : 'throw';
      else if (!e.n) pick = 'windup';                                 // the first is always the plain charge: it teaches the fight
      else { const o = ['windup', 'skitter', 'sink'].filter(m => m !== e.last); pick = o[Math.floor(Math.random() * o.length)]; }
      e.last = pick; e.n = (e.n || 0) + 1; e.mode = pick;
      if (pick === 'windup') { e.modeT = wounded ? .7 : 1; st.events.push({ e: 'rear', x: e.x, y: e.y }); if (wounded && st.enemies.filter(z => z.type === 'hunter').length < 3) spawnRing(st, 'hunter', 2, .4); }
      else if (pick === 'skitter') { e.modeT = .4; e.dir = Math.random() < .5 ? 1 : -1; st.events.push({ e: 'dive', x: e.x, y: e.y }); }
      else if (pick === 'sink') { e.sink = 0; e.stun = 0; }
      else e.modeT = .55;
    }
  }
  if (wounded) say(st, 'kingp2');
}

function motherMind(st, e, go, { dt, ship }) {
  // the Siren Mother: rooted to her lair; opens her maw to drag the ship in and seed mines; shoot her while she is open
  const wounded = e.hp < BOSS_DEF.mother.hp / 2;
  go.tx = go.ty = 0; e.cool -= dt;
  if (e.mode !== 'open' && e.mode !== 'closed') { e.mode = 'closed'; e.cool = 3; }
  if (e.mode === 'closed') { e.mawOpen = Math.max(0, (e.mawOpen || 0) - dt * 2); if (e.cool <= 0 && go.d < 900) { e.mode = 'open'; e.cool = wounded ? 5 : 4.2; st.events.push({ e: 'bossmaw', x: e.x, y: e.y }); } }
  else {
    e.mawOpen = Math.min(1, (e.mawOpen || 0) + dt * 2.5);
    if (Math.random() < dt * (wounded ? 1.1 : .7) && st.enemies.filter(z => z.type === 'mine').length < 10) { const tw = Math.random() < .5, a = tw ? Math.atan2(go.uy, go.ux) + rnd(-.55, .55) : Math.random() * TAU, dd = tw ? clamp(go.d - rnd(70, 150), e.r + 40, 400) : rnd(e.r + 40, 320); const mx = e.x + Math.cos(a) * dd, my = e.y + Math.sin(a) * dd; if (!solidAt(st, mx, my)) spawnEnemy(st, 'mine', mx, my); }
    if (Math.random() < dt * (wounded ? .8 : .3)) { const a = Math.atan2(go.uy, go.ux) + rnd(-.3, .3); st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, life: 4.5 }); e.mouth = .4; }
    if (e.cool <= 0) { e.mode = 'closed'; e.cool = wounded ? 3.2 : 4.5; }
  }
  e.farT = go.d > 560 || !los(st, e.x, e.y, ship.x, ship.y) ? (e.farT || 0) + dt : 0;
  if (e.farT > 5) { e.farT = 0; if (st.enemies.filter(z => z.type === 'hunter').length < 3) spawnRing(st, 'hunter', 2, .4); }
  if (wounded) say(st, 'motherp2');
}

export function darkMind(st, e, go, { dt, ship, openSide }) {
  const DK = BOSS_DEF[e.variant] || BOSS_DEF.dark, final = e.variant === 'dark2', wounded = e.hp < DK.hp * (final ? .62 : .5), desperate = final && e.hp < DK.hp * .3;
  if (e.variant === 'dark' && wounded && e.mode !== 'flee') { e.mode = 'flee'; e.modeT = 3; e.exposed = 0; st.events.push({ e: 'bossflee' }); cueStory(st, 'flee'); st.bossDead = true; st.dim = false; ship.light = LIGHT_MAX; }
  if (e.mode === 'flee') { go.tx = -go.ux; go.ty = -go.uy; go.speed = 520; go.lock = true; e.modeT -= dt; if (e.modeT <= 0) { e.hp = 0; e.faded = true; } }
  else {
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
    if (!st.said[final ? 'dark2p2' : 'darkp2']) { say(st, final ? 'dark2p2' : 'darkp2'); if (final) cue(st, [[3.5, 'dark2p2b']]); }
    if (desperate) say(st, 'dark2p3');
    e.chargeT = (e.chargeT || 0) - dt * (desperate ? 1.5 : 1);
    if (e.mode === 'windup') { go.tx = go.ty = 0; e.modeT -= dt; if (e.modeT <= 0) { e.mode = 'charge'; e.modeT = .7; e.dvx = go.ux; e.dvy = go.uy; st.events.push({ e: 'lunge', x: e.x, y: e.y }); } }
    else if (e.mode === 'charge') { go.tx = e.dvx; go.ty = e.dvy; go.speed = desperate ? 520 : 470; go.lock = true; e.modeT -= dt; if (e.modeT <= 0) { e.mode = ''; e.chargeT = 6; } }
    else if (e.mode === 'stun') { go.tx = go.ty = 0; e.modeT -= dt; if (e.modeT <= 0) { e.mode = ''; e.chargeT = 7; } }
    else if (e.chargeT <= 0 && go.d < 420) { e.mode = 'windup'; e.modeT = 1; st.events.push({ e: 'rear', x: e.x, y: e.y }); }
  }
  }
}

export const GUARDIAN_MINDS = { queen: queenMind, king: kingMind, mother: motherMind };

export function guardianFindsAWay(st, e, go, { dt, ship }) {
  /* a guardian that cannot get at the ship does something about it. Out of sight for a few seconds, pushing at the bark and getting nowhere,
     or left far behind: the Shell King goes under the ground and comes up at the ship; the others melt into the dark and step out of it close by */
  if (e.type === 'boss' && !e.lurk && !e.heart && e.variant !== 'mother' && e.mode !== 'flee' && !(e.roar > 0)) {
    e.blind = los(st, e.x, e.y, ship.x, ship.y) ? Math.max(0, (e.blind || 0) - dt * 2) : (e.blind || 0) + dt;
    e.farT = go.d > 640 ? (e.farT || 0) + dt : 0;
    e.chk = (e.chk || 0) + dt;
    if (e.chk >= 1.5) { e.jam = !e.mode && go.d > 400 && dist(e.x, e.y, e.jx === undefined ? e.x + 99 : e.jx, e.jy === undefined ? e.y : e.jy) < 26 ? (e.jam || 0) + 1 : 0; e.jx = e.x; e.jy = e.y; e.chk = 0; }
    if (!e.mode && e.stun <= 0 && (e.blind > 2.4 || e.jam >= 2 || e.farT > 2.5)) {
      e.blind = 0; e.jam = 0; e.farT = 0;
      if (e.variant === 'king') { e.mode = 'sink'; e.sink = 0; e.last = 'sink'; }
      else { e.mode = 'blink'; e.modeT = 1; e.blinked = false; }
    }
  }
}
