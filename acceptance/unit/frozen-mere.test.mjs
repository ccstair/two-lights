/* The sixth sea's three new things: Ice, the skater, and the brace. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { STATION } from '../../ship/content/tuning.js';
import { spawnEnemy } from '../../ship/rules/combat.js';
import { newState } from '../../ship/rules/state.js';
import { crewWork, moveShip } from '../../ship/rules/ship.js';
import { step } from '../../ship/rules/step.js';
import { DT, heard, quietSea, still } from './sea.mjs';

const mere = () => { const st = newState('frozen-mere'); for (const k of ['enemies', 'queue', 'cues', 'scene', 'events']) st[k].length = 0; st.waves.fill(true); st.spores.fill(true); st.ambientT = 1e6; st.introT = 0; return st; };
const tap = { ...still, d: 1 };

test('a shot of Ice slows a shadow, and the third one stops it', () => {
  const st = quietSea(), e = spawnEnemy(st, 'carapace', st.ship.x + 60, st.ship.y); e.crack = 9; e.hp = 9;
  const hit = () => { st.bullets.push({ id: st.nextId++, x: e.x, y: e.y, vx: 0, vy: 0, life: 1, a: 0, k: 'ice', tier: 1, dmg: .1 }); step(st, [still, still], DT); };
  hit(); assert.ok(e.slow > 0); assert.ok(!(e.stun > 0)); hit(); hit(); assert.ok(e.stun > .5); assert.ok(heard(st).includes('freeze'));
  const thawed = spawnEnemy(st, 'carapace', st.ship.x - 90, st.ship.y); thawed.chill = 2; thawed.slow = 0; st.bullets.push({ id: st.nextId++, x: thawed.x, y: thawed.y, vx: 0, vy: 0, life: 1, a: 0, k: 'ice', tier: 1, dmg: .1 }); thawed.crack = 9; step(st, [still, still], DT); assert.ok(!(thawed.stun > 0));   // it warmed up in between
});

test('an Ice helm glides on when the thumb lifts', () => {
  const far = k => { const st = quietSea(); st.gems[0] = k && { k, tier: 1 }; st.ship.vx = 200; for (let i = 0; i < 30; i++) moveShip(st, DT, { helm: false, shield: false }); return st.ship.vx; };
  assert.ok(far('ice') > far(null) * 1.3);
});

test('the shield’s brace throws back what is near, and only in this sea', () => {
  const brace = st => { st.crew[1].station = STATION.SHIELD; const e = spawnEnemy(st, 'wisp', st.ship.x + 100, st.ship.y); st.blobs.push({ id: 9, x: st.ship.x, y: st.ship.y - 120, vx: 0, vy: 100, life: 3 }); crewWork(st, [still, tap], DT); return e; };
  const there = mere(), e = brace(there); assert.ok(e.vx > 200); assert.ok(there.blobs[0].vy < 0); assert.ok(heard(there).includes('brace')); assert.ok(there.ship.rests[STATION.SHIELD] > 0);
  const here = quietSea(); assert.equal(brace(here).vx, 0);
});

test('a skater warns, then crosses in a straight line and cannot turn', () => {
  const st = mere(), e = spawnEnemy(st, 'skater', st.ship.x + 220, st.ship.y); st.ship.inv = 99; let warned = false;
  for (let i = 0; i < 300 && e.mode !== 'glide'; i++) { step(st, [still, still], DT); warned = warned || e.tele > 0; }
  assert.ok(warned); assert.equal(e.mode, 'glide'); const { dvx, dvy } = e; st.ship.y += 200; for (let i = 0; i < 10; i++) step(st, [still, still], DT); assert.deepEqual([e.dvx, e.dvy], [dvx, dvy]);
});
