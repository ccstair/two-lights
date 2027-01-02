/* The Siren Mother: three trumpets that sing in turn, a maw that only a fallen trumpet opens, and at the last an eye that turns. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_DEF, ETYPES } from '../../ship/content/shadows.js';
import { FIREFLY, STATION } from '../../ship/content/tuning.js';
import { damageEnemy, riseBoss } from '../../ship/rules/combat.js';
import { copilot } from '../../ship/rules/copilot.js';
import { flyBullets } from '../../ship/rules/shots.js';
import { eyeTurns } from '../../ship/rules/siren-mother.js';
import { guestView, hostView, snapshot } from '../../ship/rules/snapshot.js';
import { newState } from '../../ship/rules/state.js';
import { step } from '../../ship/rules/step.js';
import { DT, still } from './sea.mjs';

const D = BOSS_DEF.mother, JOBS = ['pull', 'seed', 'spit'];
const trumpets = st => st.enemies.filter(e => e.type === 'trumpet'), trumpet = (st, job) => trumpets(st).find(e => e.job === job);
const mines = st => st.enemies.filter(e => e.type === 'mine');
// Undertow with every firefly aboard and nothing in the water but her: the ship below her, inside the ring or still outside it
function nest({ closed = true, below = 420 } = {}) {
  const st = newState('undertow'); for (const k of ['enemies', 'queue', 'cues', 'scene', 'events']) st[k].length = 0;
  st.waves.fill(true); st.ambientT = 1e6; st.introT = 0; st.ship.inv = 1e6; st.crew[0].station = STATION.HELM; st.bossSpawned = true;
  const mother = riseBoss(st); Object.assign(st.ship, { x: mother.x, y: mother.y + (closed ? below : 900), vx: 0, vy: 0 });
  if (closed) { run(st, .1); assert.equal(st.arenaClosed, true); }
  return { st, mother };
}
// the sea runs on with nobody at a station, or with the ship held where it is. Gives every event heard
function run(st, seconds, { hold } = {}) {
  const heard = [], at = hold && { x: st.ship.x, y: st.ship.y };
  for (let i = 0; i < seconds * 60; i++) { step(st, [still], DT); if (at) Object.assign(st.ship, at, { vx: 0, vy: 0 }); heard.push(...st.events); st.events.length = 0; }
  return heard;
}
const fell = (st, t) => { t.hp = 0; run(st, .05); };
const round = (st, m) => Math.atan2(st.ship.y - m.y, st.ship.x - m.x);

test('she rises with three trumpets round her, in open water, and nothing hurts her or them until the ring closes', () => {
  const { st, mother } = nest({ closed: false });
  assert.deepEqual(trumpets(st).map(e => e.job), JOBS);
  for (const t of trumpets(st)) { const d = Math.hypot(t.x - mother.x, t.y - mother.y); assert.ok(d > mother.r + t.r + 60 && d < 320, `a trumpet is ${d.toFixed(0)} from her`); damageEnemy(st, t, 5); assert.equal(t.hp, ETYPES.trumpet.hp); }
  run(st, 6); assert.ok(trumpets(st).every(t => !t.mode), 'a trumpet sang to nobody'); assert.equal(mines(st).length, 0);
});

test('while a trumpet stands her maw is shut, and shots glance off her', () => {
  const { st, mother } = nest(); run(st, 1.5);
  damageEnemy(st, mother, 5, mother.x, mother.y); assert.equal(mother.hp, D.hp); assert.ok(st.events.some(e => e.e === 'clank'));
  run(st, 20, { hold: true }); assert.equal(mother.mode, 'closed'); assert.equal(mother.hp, D.hp);
});

test('the trumpets sing one at a time, each after a swell the crew can see, and the first to sing is the one that pulls', () => {
  const { st } = nest(); const sang = [], swelled = new Map(); let most = 0;
  for (let i = 0; i < 24 * 60; i++) {
    step(st, [still], DT); Object.assign(st.ship, { vx: 0, vy: 0 }); st.events.length = 0; st.enemies = st.enemies.filter(e => e.type !== 'mine'); st.blobs.length = 0;
    const singing = trumpets(st).filter(t => t.mode === 'sing'); most = Math.max(most, singing.length);
    for (const t of trumpets(st)) {
      if (t.mode === 'swell') { swelled.set(t.job, (swelled.get(t.job) || 0) + DT); assert.ok(t.tele > 0 && t.tele <= 1); }
      if (t.mode === 'sing' && sang.at(-1) !== t.job) { sang.push(t.job); assert.ok(swelled.get(t.job) >= 1, `${t.job} sang after ${(swelled.get(t.job) || 0).toFixed(2)}s of warning`); swelled.set(t.job, 0); }
    }
  }
  assert.equal(most, 1); assert.deepEqual(sang.slice(0, 4), ['pull', 'seed', 'spit', 'pull']);
});

test('a trumpet is tough until it sings', () => {
  const { st } = nest(), t = trumpet(st, 'spit');
  damageEnemy(st, t, 4); const shut = ETYPES.trumpet.hp - t.hp; t.hp = ETYPES.trumpet.hp; t.mode = 'sing'; t.modeT = 2; damageEnemy(st, t, 4);
  assert.equal(ETYPES.trumpet.hp - t.hp, 4); assert.ok(shut > 0 && shut <= 1, `shut, four took ${shut}`);
});

test('one trumpet drags the ship to her, one lays mines in the ship’s way, one spits at it', () => {
  const pull = nest(), was = pull.st.ship.y - pull.mother.y; Object.assign(trumpet(pull.st, 'pull'), { mode: 'sing', modeT: 3 }); run(pull.st, 2);
  assert.ok(pull.st.ship.y - pull.mother.y < was - 100, 'the ship was not dragged in'); assert.equal(mines(pull.st).length, 0); assert.equal(pull.st.blobs.length, 0);
  const seed = nest(); seed.st.ship.vx = 200; Object.assign(trumpet(seed.st, 'seed'), { mode: 'sing', modeT: 3 }); run(seed.st, .5);
  assert.ok(mines(seed.st).length >= 1); for (const m of mines(seed.st)) assert.ok(m.x > seed.st.ship.x + 40 && Math.hypot(m.x - seed.st.ship.x, m.y - seed.st.ship.y) < 400, 'a mine is not ahead of the ship');
  const spit = nest(); Object.assign(trumpet(spit.st, 'spit'), { mode: 'sing', modeT: 3 }); run(spit.st, .5, { hold: true });
  const b = spit.st.blobs[0], t = trumpet(spit.st, 'spit'); assert.ok(b, 'nothing was spat');
  assert.ok(b.vx * (spit.st.ship.x - t.x) + b.vy * (spit.st.ship.y - t.y) > 0, 'it was not spat at the ship');
});

test('a ship dragged into her shut maw is bitten and thrown back out', () => {
  const { st, mother } = nest(); run(st, 1.5, { hold: true }); st.ship.inv = 0; const light = st.ship.light;   // she has roared, and is awake
  st.ship.y = mother.y + mother.r; const heard = run(st, .2);
  assert.equal(st.ship.light, light - 1); assert.ok(heard.some(e => e.e === 'hurt')); assert.ok(st.ship.vy > 100, 'it was not thrown out');
});

test('shooting a trumpet off throws her maw open: now she can be hurt, and nothing sings while she reels', () => {
  const { st, mother } = nest(); run(st, 1.5); fell(st, trumpet(st, 'seed'));
  assert.equal(trumpets(st).length, 2); assert.equal(mother.mode, 'open');
  const heard = run(st, 3, { hold: true }); assert.ok(trumpets(st).every(t => !t.mode), 'a trumpet sang over her scream');
  assert.ok(!heard.some(e => e.e === 'phase' && e.p !== 2)); damageEnemy(st, mother, 5, mother.x, mother.y); assert.equal(mother.hp, D.hp - 5 * D.maw.soft);   // her open throat is soft
  run(st, 4, { hold: true }); assert.equal(mother.mode, 'closed'); damageEnemy(st, mother, 5, mother.x, mother.y); assert.equal(mother.hp, D.hp - 5 * D.maw.soft);
});

test('losing a trumpet is told once, as a new phase of the fight', () => {
  const { st } = nest(); run(st, 1.5); const t = trumpet(st, 'pull'); t.hp = 0;
  assert.deepEqual(run(st, 2).filter(e => e.e === 'phase').map(e => e.p), [2]);
});

test('each trumpet is worth a share of her strength and no more: once it is taken she shuts, and the song goes on', () => {
  const { st, mother } = nest(), share = D.hp * (1 - D.floor) / 3; run(st, 1.5);
  for (const [k, job] of JOBS.entries()) {
    fell(st, trumpet(st, job)); damageEnemy(st, mother, 500, mother.x, mother.y); run(st, .1, { hold: true });
    assert.ok(Math.abs(mother.hp - (D.hp - share * (k + 1))) < .001, `with ${2 - k} left she has ${mother.hp}`); assert.equal(st.bossDead, false); assert.equal(mother.mode, 'closed'); assert.ok(!(mother.reel > 0));
    if (k < 2) { run(st, 2.2, { hold: true }); assert.ok(trumpets(st).some(t => t.mode), 'nothing sang after she shut'); }
  }
});

test('with two trumpets left the song comes faster: one sings over the other', () => {
  const { st } = nest(); run(st, 1.5); fell(st, trumpet(st, 'seed')); let over = 0;
  for (let i = 0; i < 24 * 60; i++) { step(st, [still], DT); Object.assign(st.ship, { vx: 0, vy: 0 }); st.events.length = 0; st.blobs.length = 0; if (trumpets(st).filter(t => t.mode).length === 2) over += DT; }
  assert.ok(over > 2, `they overlapped for ${over.toFixed(1)}s`);
});

test('when the last trumpet falls the eye begins to turn, and carries a ship nobody steers round her', () => {
  const { st, mother } = nest(); run(st, 1.5); assert.equal(eyeTurns(st.enemies), false);
  for (const job of JOBS) { fell(st, trumpet(st, job)); if (trumpets(st).length) run(st, 7, { hold: true }); }
  assert.equal(eyeTurns(st.enemies), true); assert.equal(mother.mode, 'open');
  let turned = 0, back = 0, was = round(st, mother);
  for (let i = 0; i < 5 * 60; i++) { step(st, [still], DT); st.events.length = 0; let d = round(st, mother) - was; if (d < -Math.PI) d += 2 * Math.PI; turned += d; back = Math.min(back, d); was = round(st, mother); }
  assert.ok(turned > .6, `it was carried ${turned.toFixed(2)} of a turn's radians`); assert.ok(back > -.001, 'it went backwards');
});

test('with no trumpet left she opens and shuts by herself, pulls, spits and lays mines, and can be finished', () => {
  const { st, mother } = nest(); run(st, 1.5); for (const job of JOBS) fell(st, trumpet(st, job));
  const modes = new Set(); let spat = 0, laid = 0, pulled = false;
  for (let i = 0; i < 20 * 60; i++) {
    step(st, [still], DT); modes.add(mother.mode); spat += st.blobs.length; laid += mines(st).length; st.blobs.length = 0; st.enemies = st.enemies.filter(e => e.type !== 'mine');
    if (mother.mode === 'open' && !(mother.reel > 0) && st.ship.vy < -5) pulled = true;
    Object.assign(st.ship, { x: mother.x, y: mother.y + 420, vx: 0, vy: 0 }); st.events.length = 0;
  }
  assert.deepEqual([...modes].sort(), ['closed', 'open']); assert.ok(spat > 2 && laid > 2 && pulled, `spat ${spat}, laid ${laid}, pulled ${pulled}`);
  while (mother.mode !== 'open') run(st, .1, { hold: true });
  damageEnemy(st, mother, 500, mother.x, mother.y); run(st, .1); assert.equal(st.bossDead, true); assert.equal(st.phase, 'theft'); assert.equal(eyeTurns(st.enemies), false);
});

test('a lantern that goes dark in her ring finds her back in the nest, whole, with three trumpets', () => {
  const { st } = nest(); run(st, 1.5); fell(st, trumpet(st, 'pull')); fell(st, trumpet(st, 'spit'));
  st.ship.inv = 0; st.ship.light = 0; run(st, .1);
  const mother = st.enemies.find(e => e.type === 'boss'); assert.equal(mother.lurk, true); assert.equal(mother.hp, D.hp); assert.deepEqual(trumpets(st).map(e => e.job), JOBS);
  assert.equal(st.enemies.filter(e => e.type === 'boss').length, 1);
});

test('the other phone sees which trumpet is which, whether it swells or sings, and that the eye turns', () => {
  const { st } = nest(); run(st, 1.5); Object.assign(trumpet(st, 'spit'), { mode: 'swell', modeT: 1, tele: .5 });
  const seen = guestView({ lv: st.lv, snaps: [{ s: JSON.parse(JSON.stringify(snapshot(st, 0, 0))), at: 0, t: 0 }] }, 0);
  for (const view of [seen, hostView(st)]) {
    assert.deepEqual(view.enemies.filter(e => e.type === 'trumpet').map(e => e.job), JOBS);
    const t = view.enemies.find(e => e.job === 'spit'); assert.equal(t.mode, 'swell'); assert.equal(t.tele, .5); assert.equal(eyeTurns(view.enemies), false);
  }
  for (const job of JOBS) fell(st, trumpet(st, job));
  const after = guestView({ lv: st.lv, snaps: [{ s: JSON.parse(JSON.stringify(snapshot(st, 0, 0))), at: 0, t: 0 }] }, 0);
  assert.equal(eyeTurns(after.enemies), true); assert.equal(eyeTurns(hostView(st).enemies), true);
});

// the copilot, alone at the front light of a ship that points at her, a second from now: where it is aiming
function copilotAims(st, mother) {
  st.ship.a = Math.atan2(mother.y - st.ship.y, mother.x - st.ship.x); st.crew[1].station = STATION.FRONT_LIGHT; st.crew[1].travel = 0; copilot.reset(); copilot.think = 1e6;
  let aim = null; for (let i = 0; i < 60; i++) aim = copilot.update(st, DT);
  return aim;
}
const towards = (st, aim, e) => { const d = Math.hypot(e.x - st.ship.x, e.y - st.ship.y); return (aim.x * (e.x - st.ship.x) + aim.y * (e.y - st.ship.y)) / d > .98; };

test('a copilot at a light shoots the trumpet that sings, then her when she reels, and never her shut maw', () => {
  const { st, mother } = nest(); run(st, 1.5); Object.assign(st.ship, { x: mother.x + 150, y: mother.y + 250 });
  Object.assign(trumpet(st, 'spit'), { mode: 'sing', modeT: 9 }); assert.ok(towards(st, copilotAims(st, mother), trumpet(st, 'spit')), 'not at the one that sings');
  trumpet(st, 'spit').mode = ''; const aim = copilotAims(st, mother); assert.ok(trumpets(st).some(t => towards(st, aim, t)) && !towards(st, aim, mother), 'at her shut maw');
  mother.mode = 'open'; mother.reel = 5; assert.ok(towards(st, copilotAims(st, mother), mother), 'not at her open maw');
});

test('a copilot at the helm waits for her well clear of her trumpets', () => {
  const { st, mother } = nest({ closed: false }); st.ff.forEach(f => { f.status = FIREFLY.ABOARD; }); st.gemTaken.fill(true); st.beacon.fill(1); copilot.reset();
  const goal = copilot.objective(st); for (const t of trumpets(st)) assert.ok(Math.hypot(goal.x - t.x, goal.y - t.y) > 150, `it waits ${Math.hypot(goal.x - t.x, goal.y - t.y).toFixed(0)} from a trumpet`);
  assert.ok(Math.hypot(goal.x - mother.x, goal.y - mother.y) < 500);
});

test('a copilot stays at its light while her maw is open, though she spits: an opening is worth a hit', () => {
  const { st, mother } = nest(); run(st, 1.5); for (const job of JOBS) fell(st, trumpet(st, job)); Object.assign(st.ship, { x: mother.x, y: mother.y + 300, a: -Math.PI / 2 });
  const spat = () => { st.blobs.length = 0; st.blobs.push({ id: st.nextId++, x: st.ship.x, y: st.ship.y - 150, vx: 0, vy: 190, life: 4 }); };
  st.crew[1].station = STATION.FRONT_LIGHT; st.crew[1].travel = 0; copilot.reset(); mother.mode = 'open'; spat(); copilot.update(st, DT); assert.equal(st.crew[1].station, STATION.FRONT_LIGHT);
  mother.mode = 'closed'; mother.reel = 0; st.enemies = st.enemies.filter(e => e.type !== 'mine'); copilot.reset(); spat(); copilot.update(st, DT); assert.equal(st.crew[1].station, STATION.SHIELD);
});

test('shots do not push what is rooted, so a copilot that leads its target keeps its aim on her', () => {
  const { st, mother } = nest(); run(st, 1.5); const t = trumpet(st, 'spit');
  for (const e of [t, mother]) { for (let i = 0; i < 40; i++) { st.bullets.push({ id: st.nextId++, x: e.x - 5, y: e.y, vx: 580, vy: 0, a: 0, life: 1, k: '' }); flyBullets(st, DT); } assert.equal(e.vx, 0, `${e.type} was pushed to ${e.vx}`); }
});
