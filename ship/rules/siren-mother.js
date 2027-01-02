/* The Siren Mother, rooted in the nest of Undertow, and the three trumpets she sings through.
   While a trumpet stands her maw is shut and nothing gets through it. The trumpets sing in turn, each after a swell: one drags the ship to
   her, one lays mines in the ship's way, one spits. Shoot one off and she reels, maw open, until she has her breath back; the fewer are
   left, the faster the song. With none left she turns the water of the eye round herself, and opens her maw to do the rest alone. */
import { clamp, dist, rnd } from '../../engine/math.js';
import { kindOf } from '../content/shadows.js';
import { SHIP_R } from '../content/tuning.js';
import { floorOf, hurtShip, limbsOf, spawnEnemy, spawnRing } from './combat.js';
import { los, solidAt } from './sea.js';
import { say } from './story.js';

const SWELL = 1.1, REEL = 5.5;                       // how long a trumpet warns before it sings, and how long a fallen one leaves her open
const SONG = { pull: 3, seed: 2.4, spit: 2.4 };      // how long each sings
const EVERY = { 3: 5.3, 2: 3.1, 1: 4.2 };            // from the start of one song to the start of the next, by how many trumpets are left
const LAST = { open: 5, shut: 2.6, spit: 1.6, fan: [.6, 1, 1.4], upTo: 4 };   // with none left: her own rhythm, how far round from the ship her mines fall, and how long the eye takes to get up to speed
const MINES = 6, LEAD = 240;                         // at most so many mines; a trumpet lays each so far ahead of the ship

const mother = enemies => enemies.find(e => e.type === 'boss' && kindOf(e).turns && !e.lurk);
// the eye turns once she is awake and her last trumpet is gone. Takes the rules' shadows or a view's, so the picture can ask too
export const eyeTurns = enemies => !!mother(enemies) && !enemies.some(e => e.type === 'trumpet');

// what her water does to the ship: a singing trumpet drags it to her, and the turning eye carries it round her. Gives how it is carried
export function sirenWater(st, dt) {
  const m = mother(st.enemies), { ship } = st, none = [0, 0]; if (!m || m.hp <= 0) return none;
  const D = kindOf(m), d = dist(m.x, m.y, ship.x, ship.y); if (d < 1) return none;
  const ox = (ship.x - m.x) / d, oy = (ship.y - m.y) / d;
  if (d < D.maw.reach && limbsOf(st, m).some(t => t.job === 'pull' && t.mode === 'sing')) { ship.vx -= ox * D.maw.pull * dt; ship.vy -= oy * D.maw.pull * dt; }
  if (!eyeTurns(st.enemies)) return none;
  const carry = [-oy * D.turns * (m.turn || 0), ox * D.turns * (m.turn || 0)]; ship.x += carry[0] * dt; ship.y += carry[1] * dt; return carry;
}

function layMine(st, m, x, y) {
  const A = st.arena;
  if (st.enemies.filter(z => z.type === 'mine').length >= MINES || solidAt(st, x, y) || (A && dist(x, y, A.x, A.y) > A.r - 40) || dist(x, y, m.x, m.y) < m.r + 30) return;
  spawnEnemy(st, 'mine', x, y); st.events.push({ e: 'seed', x, y });
}

// a mine in the ship's way: ahead of where it is going, or anywhere near a ship that is going nowhere
function mineAhead(st, m, ship) {
  const a = Math.hypot(ship.vx, ship.vy) > 40 ? Math.atan2(ship.vy, ship.vx) + rnd(-.25, .25) : rnd(0, Math.PI * 2);
  layMine(st, m, ship.x + Math.cos(a) * LEAD, ship.y + Math.sin(a) * LEAD);
}

// mines on the round the turning eye is carrying the ship: a fan of them, far enough ahead to be seen coming
function minesRound(st, m, ship) {
  const d = clamp(dist(ship.x, ship.y, m.x, m.y), 200, 600), at = Math.atan2(ship.y - m.y, ship.x - m.x);
  LAST.fan.forEach(ahead => layMine(st, m, m.x + Math.cos(at + ahead) * d, m.y + Math.sin(at + ahead) * d));
}

function spitAt(st, from, ship) {
  const a = Math.atan2(ship.y - from.y, ship.x - from.x) + rnd(-.12, .12);
  st.blobs.push({ id: st.nextId++, x: from.x + Math.cos(a) * from.r, y: from.y + Math.sin(a) * from.r, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, life: 4.5 });
  from.mouth = .5; st.events.push({ e: 'spit', x: from.x, y: from.y });
}

export function trumpetMind(st, e, go, { dt, ship }) {
  go.tx = go.ty = 0; if (e.lurk) return;
  if (e.mode === 'swell') { e.modeT -= dt; e.tele = clamp(1 - e.modeT / SWELL, .05, 1); if (e.modeT <= 0) { e.mode = 'sing'; e.modeT = SONG[e.job]; e.cool = 0; e.tele = 0; st.events.push({ e: 'sing', x: e.x, y: e.y, job: e.job }); } }
  else if (e.mode === 'sing') {
    e.modeT -= dt; e.cool -= dt;
    if (e.cool <= 0 && e.job !== 'pull') { e.cool = .8; const m = st.enemies.find(z => z.id === e.of); if (e.job === 'spit') spitAt(st, e, ship); else if (m) mineAhead(st, m, ship); }
    if (e.modeT <= 0) e.mode = '';
  }
}

// the next trumpet in the round that is not already at it
function nextToSing(e, left) {
  const { jobs } = kindOf(e).limbs;
  for (let k = 0; k < jobs.length; k++) { const i = (e.next + k) % jobs.length, t = left.find(z => z.job === jobs[i] && !z.mode); if (t) { e.next = i + 1; return t; } }
  return null;
}

function conduct(st, e, go, left, dt) {
  e.mode = 'closed'; e.mawOpen = Math.max(0, (e.mawOpen || 0) - dt * 2); e.songT -= dt;
  if (e.songT > 0 || go.d > 900) return;
  const t = nextToSing(e, left); if (!t) return;
  t.mode = 'swell'; t.modeT = SWELL; t.tele = .05; e.songT = EVERY[left.length]; st.events.push({ e: 'swell', x: t.x, y: t.y, job: t.job });
}

// a trumpet has fallen: she screams, the others fall silent, and her maw hangs open
function reel(st, e, left) {
  const D = kindOf(e);
  e.voices = left.length; e.reel = REEL; e.mode = 'open'; e.tele = 0; e.songT = REEL + .8; e.cool = 0; left.forEach(t => { t.mode = ''; t.tele = 0; });
  st.shake = Math.max(st.shake, .9); st.events.push({ e: 'phase', variant: e.variant, p: 1 + D.limbs.jobs.length - left.length, x: e.x, y: e.y }); st.events.push({ e: 'bossmaw', x: e.x, y: e.y });
  say(st, left.length ? D.lines.first : D.lines.last);
}

// no trumpet left: she opens her maw and does all three things herself, and shuts it to get her breath
function lastStand(st, e, go, { dt, ship }) {
  e.cool -= dt;
  if (e.mode === 'open') {
    e.mawOpen = Math.min(1, (e.mawOpen || 0) + dt * 2.5); e.spitT = (e.spitT || 0) - dt;
    if (e.spitT <= 0) { e.spitT = LAST.spit; spitAt(st, e, ship); }
    if (e.cool <= 0) { e.mode = 'closed'; e.cool = LAST.shut; }
  } else {
    e.mawOpen = Math.max(0, (e.mawOpen || 0) - dt * 2); e.tele = e.cool < 1 ? 1 - e.cool : 0;
    if (e.cool <= 0 && go.d < 900) { e.mode = 'open'; e.cool = LAST.open; e.tele = 0; e.spitT = .8; minesRound(st, e, ship); st.events.push({ e: 'bossmaw', x: e.x, y: e.y }); }
  }
}

// a ship in her mouth is bitten, and pushed back out of it whether it felt the bite or not
function bite(st, e, go, { dt, ship }) {
  if (go.d > e.r + SHIP_R * .5) return;
  hurtShip(st, -go.ux, -go.uy, 320); ship.vx += go.ux * 900 * dt; ship.vy += go.uy * 900 * dt;
}

export function motherMind(st, e, go, near) {
  const left = limbsOf(st, e), { dt, ship } = near;
  go.tx = go.ty = 0;
  if (e.voices === undefined) { e.voices = left.length; e.songT = 1.4; e.next = 0; }
  if (left.length < e.voices) reel(st, e, left);
  if (!left.length) e.turn = Math.min(1, (e.turn || 0) + dt / LAST.upTo);
  bite(st, e, go, near);
  // she reels until she has her breath back, or until the crew has taken all that this trumpet was worth
  const reeled = e.reel > 0; e.hp = Math.max(e.hp, floorOf(st, e)); e.reel = e.hp <= floorOf(st, e) ? 0 : Math.max(0, (e.reel || 0) - dt); if (reeled && !e.reel) e.songT = .8;
  if (e.reel > 0) e.mawOpen = Math.min(1, (e.mawOpen || 0) + dt * 2.5);
  else if (left.length) conduct(st, e, go, left, dt);
  else lastStand(st, e, go, near);
  // a ship that hides from her is sent for
  e.farT = go.d > 560 || !los(st, e.x, e.y, ship.x, ship.y) ? (e.farT || 0) + dt : 0;
  if (e.farT > 5) { e.farT = 0; if (st.enemies.filter(z => z.type === 'hunter').length < 3) spawnRing(st, 'hunter', 2, .4); }
}
