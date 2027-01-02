/* The Big Dark in the Night Sea: cloaked in its lair, with three of the lantern's lights in cages. Nothing hurts it but in a light the crew has freed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_DEF, ETYPES } from '../../ship/content/shadows.js';
import { FIREFLY, FREED_R, LIGHT_MAX, STATION } from '../../ship/content/tuning.js';
import { cloaked, damageEnemy, inFreedLight, riseBoss } from '../../ship/rules/combat.js';
import { copilot } from '../../ship/rules/copilot.js';
import { solidAt } from '../../ship/rules/sea.js';
import { guestView, hostView, snapshot } from '../../ship/rules/snapshot.js';
import { newState } from '../../ship/rules/state.js';
import { step } from '../../ship/rules/step.js';
import { DT, still } from './sea.mjs';

const D = BOSS_DEF.dark, ROOMS = ['west', 'east', 'north'], SHARE = D.hp * (1 - D.floor) / ROOMS.length;
const cages = st => st.enemies.filter(e => e.type === 'lightcage'), cage = (st, room) => cages(st).find(e => e.job === room);
const hunters = st => st.enemies.filter(e => e.type === 'hunter');
// the Night Sea with every firefly aboard and nothing in the water but the Big Dark: the ship in the nave, inside the ring or still outside it
function lair({ closed = true } = {}) {
  const st = newState('night-sea'); for (const k of ['enemies', 'queue', 'cues', 'scene', 'events']) st[k].length = 0;
  st.waves.fill(true); st.ambientT = 1e6; st.introT = 0; st.ship.inv = 1e6; st.crew[0].station = STATION.HELM; st.bossSpawned = true;
  st.ff.forEach(f => { f.status = FIREFLY.ABOARD; }); st.cages.forEach(c => { c.open = true; });
  const dark = riseBoss(st); Object.assign(st.ship, { x: dark.x, y: dark.y + (closed ? 420 : 900), vx: 0, vy: 0 });
  if (closed) { run(st, .1); assert.equal(st.arenaClosed, true); run(st, 1.3); }
  return { st, dark };
}
// the sea runs on with nobody at a station. `each` is called after every step; the ship is held where it is unless `drift`. Gives every event heard
function run(st, seconds, { each, drift } = {}) {
  const heard = [], at = { x: st.ship.x, y: st.ship.y };
  for (let i = 0; i < seconds * 60; i++) {
    step(st, [still], DT); if (!drift) Object.assign(st.ship, at, { vx: 0, vy: 0 }); st.scene.length = 0;   // nobody stops to talk
    heard.push(...st.events); if (each && each(st.events) === false) break; st.events.length = 0;
  }
  st.events.length = 0; return heard;
}
const names = events => events.map(e => e.e);
// a cage is shot open. Its guards are sent away unless they are wanted
function free(st, room, { guards } = {}) { cage(st, room).hp = 0; const heard = run(st, .05); if (!guards) st.enemies = st.enemies.filter(e => e.type !== 'hunter'); return heard; }
// a place in a room: so far from where its cage stood, towards the crossing
function inRoom(st, room, out = 150) { const c = st.freed.find(f => f.room === room) || cage(st, room), A = st.arena, d = Math.hypot(A.x - c.x, A.y - c.y); return { x: c.x + (A.x - c.x) / d * out, y: c.y + (A.y - c.y) / d * out }; }
const sail = (st, to) => Object.assign(st.ship, to, { vx: 0, vy: 0 });
const lit = (st, dark) => inFreedLight(st, dark.x, dark.y);

test('it rises with three of the lantern\'s lights in cages, one in each room, and nothing hurts it or them until the ring closes', () => {
  const { st, dark } = lair({ closed: false });
  assert.deepEqual(cages(st).map(e => e.job), ROOMS); assert.deepEqual(cages(st).map(e => [e.x, e.y]), st.lv.limbs.map(p => [p.x, p.y]));
  for (const c of cages(st)) { damageEnemy(st, c, 5); assert.equal(c.hp, ETYPES.lightcage.hp); }
  damageEnemy(st, dark, 5); assert.equal(dark.hp, D.hp); assert.deepEqual(st.freed, []);
});

test('in the dark nothing hurts it: shots sink into it, and fire does not take', () => {
  const { st, dark } = lair(); assert.equal(cloaked(st, dark), true);
  damageEnemy(st, dark, 5, dark.x, dark.y); assert.equal(dark.hp, D.hp); assert.deepEqual(names(st.events), ['sink']);
  dark.burn = 3; dark.barb = 3; run(st, 2); assert.equal(dark.hp, D.hp);
});

test('with no light freed it keeps to what it did in the open sea: it spits, and it never charges', () => {
  const { st, dark } = lair(), heard = names(run(st, 20));
  assert.ok(heard.filter(e => e === 'spit').length >= 4, 'it hardly spat'); assert.ok(!heard.includes('rear') && !heard.includes('lunge'));
  assert.equal(dark.hp, D.hp);
});

test('a cage shot open frees its light: it burns where the cage stood, the lantern has a light back, two hunters come from it, and the Big Dark roars', () => {
  const { st, dark } = lair(), at = { x: cage(st, 'west').x, y: cage(st, 'west').y }, light = st.ship.light;
  const heard = free(st, 'west', { guards: true });
  assert.deepEqual(st.freed.map(f => [f.x, f.y, f.room]), [[at.x, at.y, 'west']]); assert.equal(cages(st).length, 2);
  assert.equal(st.ship.light, light + 1); assert.equal(hunters(st).length, st.lv.cageGuards); for (const h of hunters(st)) assert.ok(!solidAt(st, h.x, h.y), 'a guard came out of the bark');
  assert.ok(names(heard).includes('freed')); assert.deepEqual(heard.filter(e => e.e === 'phase').map(e => e.p), [2]);
  assert.ok(dark.roar > 0); assert.equal(st.stats.kills, 0, 'a cage is not a shadow killed');
});

test('in a freed light it has no cloak, and out of that light it has it back', () => {
  const { st, dark } = lair(); free(st, 'west'); run(st, 1.3);
  Object.assign(dark, inRoom(st, 'west'), { mode: '' }); assert.equal(cloaked(st, dark), false);
  damageEnemy(st, dark, 5, dark.x, dark.y); assert.equal(dark.hp, D.hp - 5); assert.ok(names(st.events).includes('spark'));
  Object.assign(dark, { x: st.arena.x, y: st.arena.y }); damageEnemy(st, dark, 5, dark.x, dark.y); assert.equal(dark.hp, D.hp - 5);
});

test('while it reels from a charge it is bare wherever it is, light or no light', () => {
  const { st, dark } = lair(); free(st, 'west'); run(st, 1.3);
  Object.assign(dark, { x: st.arena.x, y: st.arena.y, mode: 'stun', modeT: 2 }); assert.equal(cloaked(st, dark), false);
  damageEnemy(st, dark, 5, dark.x, dark.y); assert.equal(dark.hp, D.hp - 5);
});

test('each light lets it be burnt down by a share and no further: then its cloak holds even in the light, until another is freed', () => {
  const { st, dark } = lair();
  for (const [k, room] of ROOMS.slice(0, 2).entries()) {
    free(st, room); run(st, 1.3); Object.assign(dark, inRoom(st, room), { mode: 'stun', modeT: 9 });
    damageEnemy(st, dark, 200, dark.x, dark.y); assert.equal(dark.hp, D.hp - SHARE * (k + 1));
    assert.equal(cloaked(st, dark), true); st.events.length = 0; damageEnemy(st, dark, 5, dark.x, dark.y); assert.deepEqual(names(st.events), ['sink']);
  }
});

test('its spit dies in a freed light', () => {
  const { st } = lair(); free(st, 'west'); const f = st.freed[0];
  st.blobs.push({ id: st.nextId++, x: f.x + FREED_R + 20, y: f.y, vx: -200, vy: 0, life: 4 }, { id: st.nextId++, x: st.arena.x, y: st.arena.y + 300, vx: 0, vy: 0, life: 4 });
  const heard = run(st, .4); assert.ok(names(heard).includes('fizz')); assert.equal(st.blobs.filter(b => b.vx === -200).length, 0); assert.ok(st.blobs.length >= 1);
});

test('with the ship in a freed light it waits at the edge of that light, rears for a second, and charges in: there it is bare', () => {
  const { st, dark } = lair(); free(st, 'west'); sail(st, inRoom(st, 'west'));
  let reared = 0, charged = false, inLight = false, early = false;
  run(st, 14, { each: events => {
    if (dark.mode === 'windup') { reared += DT; if (lit(st, dark)) early = true; assert.ok(dark.tele > 0, 'it rears and nothing shows'); }
    if (names(events).includes('lunge')) charged = true;
    if (charged && lit(st, dark)) { inLight = true; assert.equal(cloaked(st, dark), false); return false; }
  } });
  assert.ok(charged, 'it never charged'); assert.ok(reared >= .95, `it reared for ${reared.toFixed(2)}s`); assert.ok(!early, 'it reared inside the light'); assert.ok(inLight, 'its charge never reached the light');
});

test('a ship that steps aside leaves it head first in the bark at the back of the room, reeling', () => {
  const { st, dark } = lair(); free(st, 'west'); sail(st, inRoom(st, 'west', 60));
  let reeling = false;
  run(st, 14, { each: events => { if (names(events).includes('lunge')) sail(st, { x: st.ship.x + 40, y: st.ship.y - 190 }); if (dark.mode === 'stun' && lit(st, dark)) { reeling = true; return false; } } });
  assert.ok(reeling, 'it never reeled in the light'); assert.equal(cloaked(st, dark), false); assert.ok(!solidAt(st, st.ship.x, st.ship.y));
});

test('a charge met with the shield leaves it reeling, and wide open', () => {
  const { st, dark } = lair(); free(st, 'west'); sail(st, inRoom(st, 'west'));
  let open = false;
  run(st, 14, { each: () => { st.ship.shieldA = Math.atan2(dark.y - st.ship.y, dark.x - st.ship.x); if (dark.exposed > 0 && dark.mode === 'stun') { open = true; return false; } } });
  assert.ok(open, 'the shield never stopped it'); assert.equal(cloaked(st, dark), false); assert.ok(dark.modeT > 2.5);
});

test('it keeps out of a freed light unless it is charging, or reeling from a charge', () => {
  const { st, dark } = lair(); free(st, 'west'); sail(st, inRoom(st, 'west'));
  let loiter = 0, longest = 0;
  run(st, 40, { each: () => { loiter = lit(st, dark) && !dark.mode && !(dark.stun > 0) ? loiter + DT : 0; longest = Math.max(longest, loiter); } });
  assert.ok(longest < 2.2, `it stood ${longest.toFixed(1)}s in the light with nothing to keep it there`);
});

test('with two lights freed it learns to breathe a pall over the light the ship is in: that light goes out for a while, and comes back', () => {
  const { st, dark } = lair(); free(st, 'west'); run(st, 1.3); free(st, 'east'); sail(st, inRoom(st, 'west'));
  let breath = 0, pall = false;
  run(st, 60, { each: events => { if (dark.mode === 'breath') { breath += DT; assert.ok(dark.tele > 0, 'it draws breath and nothing shows'); } if (names(events).includes('pall')) { pall = true; return false; } } });
  assert.ok(pall, 'it never breathed on the light'); assert.ok(breath >= 1, `it drew breath for ${breath.toFixed(2)}s`);
  const west = st.freed.find(f => f.room === 'west'); assert.ok(west.out > 3); assert.equal(inFreedLight(st, st.ship.x, st.ship.y), false);
  assert.equal(st.freed.find(f => f.room === 'east').out, 0, 'the other light went out too');
  run(st, west.out + .2); assert.equal(west.out, 0); assert.equal(inFreedLight(st, st.ship.x, st.ship.y), true);
});

test('with one light freed it never breathes a pall', () => {
  const { st } = lair(); free(st, 'west'); sail(st, inRoom(st, 'west'));
  assert.ok(!names(run(st, 40)).includes('pall'));
});

// how long it leaves between one charge and the next, at the shortest, with the ship sat in the north room for half a minute
function betweenCharges(st) {
  const at = []; sail(st, inRoom(st, 'north')); run(st, 30, { each: events => { if (names(events).includes('lunge')) at.push(st.time); } });
  assert.ok(at.length >= 3, `it charged ${at.length} times`); return Math.min(...at.slice(1).map((t, i) => t - at[i]));
}

test('with every light freed it charges twice running: the second time from where the first left it, with half the warning', () => {
  const one = lair(); free(one.st, 'north'); run(one.st, 1.3); assert.ok(betweenCharges(one.st) > 4.5, 'with one light freed it already charges twice');
  const all = lair(); for (const room of ROOMS) { free(all.st, room); run(all.st, 1.3); }
  const gap = betweenCharges(all.st); assert.ok(gap < 3.6, `its charges are ${gap.toFixed(1)}s apart`);
});

test('burnt to half it runs: the sea is no longer dim, the lantern has all its light, the freed lights go home and the nest opens', () => {
  const { st, dark } = lair(); for (const room of ROOMS) { free(st, room); run(st, 1.3); }
  Object.assign(dark, inRoom(st, 'north'), { mode: 'stun', modeT: 9 }); damageEnemy(st, dark, D.hp * (1 - D.flees) + 1, dark.x, dark.y);
  const heard = names(run(st, .1)); assert.ok(heard.includes('bossflee'));
  assert.equal(st.bossDead, true); assert.equal(st.dim, false); assert.equal(st.ship.light, LIGHT_MAX); assert.deepEqual(st.freed, []); assert.ok(st.cues.length > 0, 'nobody says a word');
  st.cues.length = 0; run(st, 3); assert.ok(!st.enemies.some(e => e.type === 'boss'), 'it is still there'); assert.equal(st.nestOpen, true);
});

test('it cannot be made to run before every light is freed', () => {
  const { st, dark } = lair(); free(st, 'west'); run(st, 1.3); free(st, 'east'); run(st, 1.3);
  Object.assign(dark, inRoom(st, 'east'), { mode: 'stun', modeT: 9 }); damageEnemy(st, dark, 500, dark.x, dark.y);
  assert.ok(!names(run(st, .2)).includes('bossflee')); assert.equal(st.bossDead, false);
});

test('a ship that goes dark in the lair wakes in the water outside its door, with the Big Dark whole and every light back in its cage', () => {
  const { st } = lair(); free(st, 'west'); run(st, 1.3);
  st.ship.inv = 0; st.ship.light = 0; run(st, .05, { drift: true });
  assert.equal(st.arenaClosed, false); assert.deepEqual(st.freed, []); assert.deepEqual(cages(st).map(e => e.job), ROOMS);
  const dark = st.enemies.find(e => e.type === 'boss'); assert.equal(dark.hp, D.hp); assert.equal(dark.lurk, true);
  assert.ok(!solidAt(st, st.ship.x, st.ship.y)); assert.ok(st.ship.y > st.arena.y + st.arena.r, 'it woke inside the lair');
});

test('a ship that came up the side of the nave wakes in water too: where it last was before the ring', () => {
  const { st, dark } = lair({ closed: false }); sail(st, { x: dark.x + 150, y: dark.y + 900 }); run(st, .1);
  sail(st, { x: dark.x + 150, y: dark.y + 430 }); run(st, .1); assert.equal(st.arenaClosed, true);
  st.ship.inv = 0; st.ship.light = 0; run(st, .05, { drift: true });
  assert.ok(!solidAt(st, st.ship.x, st.ship.y), 'it woke in the bark'); assert.ok(st.ship.y > st.arena.y + st.arena.r, 'it woke inside the lair');
});

test('the other devices are told which lights are free, which of them is out, and whether the Big Dark has its cloak', () => {
  const { st, dark } = lair(); free(st, 'west'); run(st, 1.3); free(st, 'east'); st.freed[1].out = 4;
  const seen = view => ({ freed: view.freed.map(f => [f.x, f.y, f.out > 0]), cloak: view.enemies.find(e => e.type === 'boss').cloak });
  const guest = () => guestView({ lv: st.lv, snaps: [{ s: JSON.parse(JSON.stringify(snapshot(st))), at: 0, t: 0 }] }, 0);
  assert.equal(snapshot(st).fl.length, 2);
  Object.assign(dark, { x: st.arena.x, y: st.arena.y + 200, mode: '' });
  const want = { freed: st.freed.map(f => [f.x, f.y, f.out > 0]), cloak: true };
  assert.deepEqual(seen(hostView(st)), want); assert.deepEqual(seen(guest()), want);
  Object.assign(dark, inRoom(st, 'west'));
  assert.equal(seen(hostView(st)).cloak, false); assert.equal(seen(guest()).cloak, false);
});

// the copilot, alone at the front light of a ship that points at something, a second from now: where it is aiming
function copilotAims(st, at) {
  st.ship.a = Math.atan2(at.y - st.ship.y, at.x - st.ship.x); st.crew[1].station = STATION.FRONT_LIGHT; st.crew[1].travel = 0; copilot.reset(); copilot.think = 1e6;
  let aim = null; for (let i = 0; i < 60; i++) aim = copilot.update(st, DT);
  return aim;
}
const towards = (st, aim, e) => { const d = Math.hypot(e.x - st.ship.x, e.y - st.ship.y); return (aim.x * (e.x - st.ship.x) + aim.y * (e.y - st.ship.y)) / d > .98; };

test('a copilot at a light shoots a cage, not the cloak; and the Big Dark itself once it is bare', () => {
  const { st, dark } = lair(); sail(st, { x: st.arena.x - 150, y: st.arena.y + 40 }); Object.assign(dark, { x: st.arena.x + 150, y: st.arena.y + 40, mode: '', cool: 99 });
  const west = cage(st, 'west'); assert.ok(towards(st, copilotAims(st, west), west), 'not at the cage');
  free(st, 'west'); Object.assign(dark, inRoom(st, 'west', 250), { mode: '', roar: 0 }); sail(st, inRoom(st, 'west', 60));
  assert.ok(towards(st, copilotAims(st, dark), dark), 'not at the Big Dark, bare in the light');
});

test('a copilot at the helm makes for a cage it can open, and then for the light that was in it', () => {
  const { st } = lair(); copilot.reset();
  const goal = copilot.objective(st), near = cages(st).some(c => Math.hypot(goal.x - c.x, goal.y - c.y) < 480);
  assert.ok(near, 'it makes for no cage'); assert.ok(!solidAt(st, goal.x, goal.y));
  free(st, 'west'); copilot.reset(); const then = copilot.objective(st); assert.ok(inFreedLight(st, then.x, then.y), 'it does not make for the light');
});

test('in a freed light it has no bite but its charge: a ship it brushes on its way out is not hurt', () => {
  const { st, dark } = lair(); free(st, 'west'); run(st, 1.3); st.ship.inv = 0; const light = st.ship.light;
  sail(st, inRoom(st, 'west', 200)); Object.assign(dark, { x: st.ship.x + 60, y: st.ship.y, mode: '', cool: 9 }); run(st, .3);
  assert.equal(st.ship.light, light); assert.ok(Math.hypot(dark.x - st.ship.x, dark.y - st.ship.y) >= dark.r + 30, 'they are inside each other');
  sail(st, { x: st.arena.x, y: st.arena.y + 250 }); Object.assign(dark, { x: st.ship.x + 60, y: st.ship.y, mode: '', cool: 9 }); run(st, .1);
  assert.equal(st.ship.light, light - 1, 'cloaked, its touch costs nothing');
});

test('caught in a light it cannot walk out of, it goes into the dark where it stands and comes out of it somewhere else', () => {
  const { st, dark } = lair(); for (const room of ROOMS) { free(st, room); run(st, 1.3); }
  sail(st, inRoom(st, 'east')); const corner = { x: st.freed[0].x + 20, y: st.freed[0].y - 170 }; Object.assign(dark, corner, { mode: '', cool: 9 });
  let out = false; run(st, 6, { each: () => { if (!lit(st, dark) && !(dark.sink > .3)) { out = true; return false; } } });
  assert.ok(out, 'it is still in the west room, in the light');
});
