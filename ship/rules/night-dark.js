/* The Big Dark in the Night Sea, in its lair, and the three lights of the lantern it keeps caged there.
   It is wrapped in the dark, and there nothing hurts it. Shoot a cage open and the light in it burns where the cage stood: in that light it
   has no cloak and its spit dies, so to get at a ship there it has to come in, and it comes head first. A charge that ends in the bark or on
   the shield leaves it reeling, and bare wherever it reels. Each light lets it be burnt down by
   a share and no further. With two lights free it learns to breathe a pall over the one the ship is in; with all three it charges twice.
   Burnt to half, it runs. */
import { clamp, dist } from '../../engine/math.js';
import { kindOf } from '../content/shadows.js';
import { FREED_R, LIGHT_MAX } from '../content/tuning.js';
import { floorOf, inFreedLight, limbsOf, seek, spawnEnemy } from './combat.js';
import { cueStory, say } from './story.js';

const REAR = 1.05, AGAIN = .6;                            // how long it rears before a charge, and before the second of two
const CHARGE = { speed: 470, lasts: .9, every: 2.6 };     // every: from the end of one thing it does at a light to the start of the next
const PALL = { breath: 1.2, lasts: 6, turn: 3 };          // every third thing it does at a light is a pall, once it has learnt to
const SPIT = { every: [3.2, 3, 2.6, 2.6], speed: 150, fan: 2 };     // how often by lights freed, and from how many freed it spits three at once and leads the ship
const LINGERS = 1.6, SHY = 185, BROOD = 3;                                         // how long it will try to walk out of a light; how near it lets a ship come in the dark; and it sends a wisp with its spit while fewer than so many small shadows are about
const EDGE = 24, TURNS_ON = 420;                          // how far outside a light it keeps; and how near a ship has to be for it to charge again from where it is

// the freed light this place is in, if it is burning
const freedLightAt = (st, x, y) => st.freed.find(f => !(f.out > 0) && dist(f.x, f.y, x, y) < FREED_R);
const still = go => { go.tx = go.ty = 0; go.lock = true; };

// a cage has been shot open: its light burns where it stood, the lantern has one of its own back, and what guarded the cage comes out
export function freeLight(st, cage) {
  const { ship } = st, A = st.arena, d = dist(cage.x, cage.y, A.x, A.y) || 1, ux = (A.x - cage.x) / d, uy = (A.y - cage.y) / d;
  st.freed.push({ x: cage.x, y: cage.y, room: cage.job, out: 0 });
  if (ship.light < LIGHT_MAX) { ship.light++; ship.regen = 0; }
  for (let k = 0; k < st.lv.cageGuards; k++) { const side = k % 2 ? 60 : -60; spawnEnemy(st, 'hunter', cage.x + ux * 70 - uy * side, cage.y + uy * 70 + ux * side); }
  st.events.push({ e: 'freed', x: cage.x, y: cage.y });
}

// a light under a pall comes back by itself
export function freedLightsBurn(st, { dt }) { for (const f of st.freed) f.out = Math.max(0, f.out - dt); }

// it has seen a light go free: it roars, and drops whatever it was about
function seesLightFreed(st, e, left, freed) {
  const D = kindOf(e);
  e.cages = left; e.roar = 1.1; e.tele = 0; e.exposed = 0; e.again = false; e.cool = 1.5; if (e.mode !== 'stun') e.mode = '';
  st.shake = Math.max(st.shake, .9); st.events.push({ e: 'phase', variant: e.variant, p: 1 + freed, x: e.x, y: e.y });
  say(st, left ? D.lines.first : D.lines.last);
}

function runs(st, e) {
  e.mode = 'flee'; e.modeT = 1.6; e.exposed = 0; e.tele = 0;
  st.events.push({ e: 'bossflee' }); cueStory(st, 'flee'); st.bossDead = true; st.dim = false; st.ship.light = LIGHT_MAX; st.freed.length = 0; st.blobs.length = 0;
}

// a charge is over, in the water, in the bark or on the shield. With every light free it turns on a ship that is still in a light, from where it is
function afterCharge(st, e, left, lit) {
  if (!left && !e.again && lit && dist(e.x, e.y, st.ship.x, st.ship.y) < TURNS_ON) { e.again = true; e.mode = 'windup'; e.modeT = AGAIN; e.tele = .05; st.events.push({ e: 'rear', x: e.x, y: e.y }); }
  else { e.again = false; e.mode = ''; e.cool = CHARGE.every; }
}

// the ship is in a freed light: it waits at the edge of that light on the side of the crossing, and from there it charges, or breathes on the light
function stalk(st, e, go, lit, freed, dt) {
  const A = st.arena, d = dist(lit.x, lit.y, A.x, A.y) || 1, R = FREED_R + e.r + EDGE, px = lit.x + (A.x - lit.x) / d * R, py = lit.y + (A.y - lit.y) / d * R;
  const away = dist(e.x, e.y, px, py), s = seek(st, e, px, py), inIt = inFreedLight(st, e.x, e.y);
  go.tx = s.x * Math.min(1, away / 50); go.ty = s.y * Math.min(1, away / 50); go.speed = inIt ? 300 : 170;
  e.blind = e.farT = e.jam = 0;   // it knows where the ship is, and how it means to get there
  e.cool -= dt;
  if ((!inIt && away > 280) || e.litT > LINGERS) { e.mode = 'blink'; e.modeT = 1; e.blinked = false; e.spot = [px, py]; }   // too far round, or caught in a light: into the dark, and out of it at the door
  else if (e.cool <= 0 && away < 80) {
    e.n = (e.n || 0) + 1;
    e.tele = .05;
    if (freed >= 2 && e.n % PALL.turn === 0) { e.mode = 'breath'; e.modeT = PALL.breath; e.pallOn = lit; st.events.push({ e: 'breath', x: e.x, y: e.y }); }
    else { e.mode = 'windup'; e.modeT = REAR; st.events.push({ e: 'rear', x: e.x, y: e.y }); }
  }
}

// the ship is in the dark with it: it hangs off the ship's open side and spits, and sends a wisp. It will not follow into a light
function prowl(st, e, go, freed, { dt, ship, openSide }) {
  const want = openSide + Math.sin(e.wob * .5) * .9, hover = 250 + 40 * Math.sin(e.wob * .31), keep = FREED_R + e.r + EDGE;
  let px = ship.x + Math.cos(want) * hover, py = ship.y + Math.sin(want) * hover;
  const f = st.freed.find(z => !(z.out > 0) && dist(z.x, z.y, px, py) < keep); if (f) { const d = dist(f.x, f.y, px, py) || 1; px = f.x + (px - f.x) / d * keep; py = f.y + (py - f.y) / d * keep; }
  const s = seek(st, e, px, py), inIt = inFreedLight(st, e.x, e.y); go.tx = s.x; go.ty = s.y; go.speed = inIt ? 300 : 70;
  if (e.litT > LINGERS) { e.mode = 'blink'; e.modeT = 1; e.blinked = false; }   // caught in a light it cannot walk out of
  if (go.d < SHY && !inIt) { go.tx = -go.ux; go.ty = -go.uy; go.speed = 130; }   // it spits from a distance: a ship that comes at it, it backs away from
  e.cool -= dt; e.tele = e.cool > 0 && e.cool < .6 && !inIt ? 1 - e.cool / .6 : 0;
  if (e.cool > 0 || inIt) return;
  e.cool = SPIT.every[freed]; e.mouth = .6;
  const fan = freed >= SPIT.fan ? 1 : 0, ahead = fan ? Math.min(.8, go.d / SPIT.speed * .5) : 0, base = Math.atan2(ship.y + ship.vy * ahead - e.y, ship.x + ship.vx * ahead - e.x);
  for (let k = -fan; k <= fan; k++) { const a = base + k * .32; st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * SPIT.speed, vy: Math.sin(a) * SPIT.speed, life: 5 }); }
  st.events.push({ e: 'spit', x: e.x, y: e.y });
  if (st.enemies.filter(z => z.type === 'wisp' || z.type === 'hunter').length < BROOD) { const a = Math.random() * Math.PI * 2; spawnEnemy(st, 'wisp', e.x + Math.cos(a) * (e.r + 30), e.y + Math.sin(a) * (e.r + 30)); }
}

export function nightDarkMind(st, e, go, near) {
  const D = kindOf(e), { dt, ship } = near, left = limbsOf(st, e).length, freed = D.limbs.jobs.length - left;
  e.tele = 0; e.exposed = Math.max(0, e.exposed - dt);
  if (e.cages === undefined) e.cages = left;
  if (left < e.cages) seesLightFreed(st, e, left, freed);
  e.hp = Math.max(e.hp, floorOf(st, e));
  if (e.mode !== 'flee' && e.hp < D.hp * D.flees) runs(st, e);
  const lit = freedLightAt(st, ship.x, ship.y);
  e.litT = !e.mode && inFreedLight(st, e.x, e.y) ? (e.litT || 0) + dt : 0;   // how long it has stood in a light with nothing to keep it there
  if (e.mode === 'flee') { still(go); e.sink = Math.min(1, (e.sink || 0) + dt * 1.2); e.modeT -= dt; if (e.modeT <= 0) { e.hp = 0; e.faded = true; } }   // it melts into the dark where it stands
  else if (e.mode === 'windup') { still(go); e.modeT -= dt; e.tele = clamp(1 - e.modeT / REAR, .05, 1); if (e.modeT <= 0) { e.mode = 'charge'; e.modeT = CHARGE.lasts; e.dvx = go.ux; e.dvy = go.uy; e.tele = 0; st.events.push({ e: 'lunge', x: e.x, y: e.y }); } }
  else if (e.mode === 'charge') { go.tx = e.dvx; go.ty = e.dvy; go.speed = CHARGE.speed; go.lock = true; e.modeT -= dt; if (e.modeT <= 0) afterCharge(st, e, left, lit); }
  else if (e.mode === 'stun') { still(go); e.modeT -= dt; if (e.modeT <= 0) afterCharge(st, e, left, lit); }
  else if (e.mode === 'breath') { still(go); e.modeT -= dt; e.tele = clamp(1 - e.modeT / PALL.breath, .05, 1); if (e.modeT <= 0) { e.pallOn.out = PALL.lasts; st.events.push({ e: 'pall', x: e.pallOn.x, y: e.pallOn.y }); e.pallOn = null; e.mode = ''; e.cool = 1.2; } }
  else if (lit) stalk(st, e, go, lit, freed, dt);
  else prowl(st, e, go, freed, near);
}
