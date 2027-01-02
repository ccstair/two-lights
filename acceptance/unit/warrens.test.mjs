/* The Warrens: a honeycomb flown from the top to the bottom. Its one idea is the door that becomes a shortcut: a door first met shut, opened
   later from its far side, so that the long way round is flown once and never again. At the bottom is the hall of the Shell King. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP } from '../../ship/content/seas/warrens/map.js';
import { CELL, WAVE_R } from '../../ship/content/tuning.js';
import { riseBoss } from '../../ship/rules/combat.js';
import { isSolid, solidAt } from '../../ship/rules/sea.js';
import { newState } from '../../ship/rules/state.js';
import { doorMiddle } from '../../ship/rules/world.js';
import { wrongWithMap } from '../check-seas.mjs';

const RING = 720;
const warrens = () => newState('warrens');
// the middle of a chamber, by the name its map gives it
const chamber = name => { const [c, r] = MAP.chambers[name].at; return { x: (c + .5) * CELL, y: (r + .5) * CELL }; };
const cellOf = p => `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`;
const from = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const open = (st, ...doors) => { for (const g of doors) st.doorOpen[g] = true; return st; };
// how many cells the ship must cross from one place to each cell it can get to, through no cell that `shut` names
function ways(st, p, shut = () => false) {
  const far = new Map([[cellOf(p), 0]]), todo = [cellOf(p)];
  while (todo.length) {
    const at = todo.shift(), [c, r] = at.split(',').map(Number);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const to = `${c + dc},${r + dr}`; if (far.has(to) || isSolid(st, c + dc, r + dr) || shut(c + dc, r + dr)) continue; far.set(to, far.get(at) + 1); todo.push(to); }
  }
  return far;
}
// is this cell in that chamber? All of it, and the mouths of its tunnels
const inChamber = name => (c, r) => Math.abs((c + .5) * CELL - chamber(name).x) < 5.6 * CELL && Math.abs((r + .5) * CELL - chamber(name).y) < 4.6 * CELL;
const beacons = (lv, g) => lv.beacons.filter(b => b.g === g);

test('the Warrens are flown from the top to the bottom: the sea is taller than it is wide, the start is at the top and the Shell King at the bottom', () => {
  const { lv } = warrens();
  assert.equal(MAP.plan, 'honeycomb'); assert.ok(lv.rows > lv.cols * 1.5, `${lv.cols} across and ${lv.rows} down`);
  assert.ok(lv.start.y < lv.H * .12, 'the start is not at the top'); assert.ok(lv.boss.y > lv.H * .8, 'the Shell King is not at the bottom');
  assert.deepEqual(wrongWithMap(lv.grid.map(r => r.join(''))), []);
});

test('the first door is met where nothing can hurt: its beacon is on the near side, a few cells from the start, and no wave is near it', () => {
  const st = warrens(), { lv } = st, [lamp] = beacons(lv, 'u'), reach = ways(st, lv.start);
  assert.equal(beacons(lv, 'u').length, 1); assert.ok(reach.has(cellOf(lamp)), 'its beacon is behind it'); assert.ok(reach.get(cellOf(lamp)) < 9);
  assert.ok(!reach.has(cellOf(chamber('fork'))), 'the way down is open without it');
  assert.ok(lv.waves.every(w => from(w, lamp) > WAVE_R + 2 * CELL && from(w, lv.start) > WAVE_R + 2 * CELL), 'a wave comes while the crew learns the door');
});

test('from the fork there are two ways down, and each gets to the chamber below without the other', () => {
  const st = open(warrens(), 'u'), down = cellOf(chamber('hive'));
  assert.ok(ways(st, chamber('fork'), inChamber('west')).has(down), 'with the west way shut there is no way down');
  assert.ok(ways(st, chamber('fork'), inChamber('east')).has(down), 'with the east way shut there is no way down');
  assert.ok(!ways(st, chamber('fork'), (c, r) => inChamber('west')(c, r) || inChamber('east')(c, r)).has(down), 'the door between them is no door');
});

test('the door under the fork opens only from below, and once open the way back up is much the shorter', () => {
  const st = open(warrens(), 'u'), { lv } = st, [lamp] = beacons(lv, 'v'), fork = chamber('fork'), hive = chamber('hive');
  assert.equal(beacons(lv, 'v').length, 1); assert.ok(from(lamp, chamber('heart')) < 4.5 * CELL, 'its beacon is not in the heart of the comb'); assert.ok(ways(st, hive).has(cellOf(lamp)), 'and the heart is not open from below');
  const round = ways(st, hive).get(cellOf(fork)), short = ways(open(st, 'v'), hive).get(cellOf(fork));
  assert.ok(short * 1.7 < round, `${short} cells through the door, ${round} round`);
});

test('whichever way down the crew takes, it comes back up the other and down through the door: no chamber is crossed twice', () => {
  const st = open(warrens(), 'u', 'v'), fork = chamber('fork'), hive = chamber('hive');
  // down the west, up the east, and down the middle: the middle is a way of its own
  const middle = ways(st, fork, (c, r) => inChamber('west')(c, r) || inChamber('east')(c, r) || inChamber('west-low')(c, r) || inChamber('east-low')(c, r));
  assert.ok(middle.has(cellOf(hive)), 'the door leads back through a chamber already crossed'); assert.ok(middle.has(cellOf(chamber('heart'))), 'the heart of the comb is not on the way through the door');
});

test('the second comb twists it: its door takes three beacons, one on each way round and one at the bottom, so it opens only when both ways are flown', () => {
  const st = open(warrens(), 'u', 'v'), { lv } = st, lamps = beacons(lv, 'x');
  assert.equal(lamps.length, 3);
  for (const name of ['west-deep', 'east-deep', 'rest']) assert.ok(lamps.some(b => from(b, chamber(name)) < 4.5 * CELL), `no beacon in the ${name} chamber`);
  const reach = ways(st, chamber('hive')); for (const b of lamps) assert.ok(reach.has(cellOf(b)), 'a beacon of the door is behind the door');
  assert.ok(ways(open(st, 'x'), chamber('hive')).get(cellOf(chamber('rest'))) * 1.7 < reach.get(cellOf(chamber('rest'))), 'the door saves no water');
});

test('in the second comb the water runs down one side and up the other', () => {
  const { lv } = warrens(), runs = (name, d) => lv.curCells.filter(cu => from({ x: (cu.c + .5) * CELL, y: (cu.r + .5) * CELL }, chamber(name)) < 7 * CELL && cu.d[1] === d).length;
  assert.ok(runs('west-deep', 1) >= 6, 'nothing runs down the west side'); assert.ok(runs('east-deep', -1) >= 6, 'nothing runs up the east side');
});

test('each comb has a gem at its heart, which a crew comes up into from below', () => {
  const st = open(warrens(), 'u'), { lv } = st, down = ways(st, chamber('fork'), (c, r) => inChamber('heart')(c, r) && r < chamber('heart').y / CELL - 3);
  assert.equal(lv.gems.length, 2);
  assert.ok(lv.gems.some(g => from(g, chamber('heart')) < 4 * CELL) && lv.gems.some(g => from(g, chamber('heart-deep')) < 4 * CELL));
  for (const g of lv.gems.filter(g => g.y < chamber('hive').y)) assert.ok(down.has(cellOf(g)), 'the gem of the first comb is not reached from the hive');
});

test('the last chamber before the hall is calm: a crystal and moss in it, and no wave within reach', () => {
  const { lv } = warrens(), rest = chamber('rest'), near = p => from(p, rest) < 4.5 * CELL;
  assert.ok(lv.checkpoints.some(near), 'no crystal'); assert.ok(lv.moss.some(near), 'no moss');
  assert.ok(lv.waves.every(w => from(w, rest) > WAVE_R + 4 * CELL)); assert.ok(lv.statics.every(s => !near(s)) && lv.lurkers.every(l => !near(l)));
});

test('no firefly is in the hall, so the Shell King rises while the crew is still outside it', () => {
  const { lv } = warrens(), ring = { x: lv.boss.x, y: lv.boss.y - 90 };
  assert.ok(lv.fireflies.length >= 20); assert.ok(lv.fireflies.every(f => from(f, ring) > RING + 2 * CELL));
});

test('the hall of the Shell King is his own: round, the nest in the middle, four pillars to lead him into, three lamps, and a den behind a door', () => {
  const st = warrens(), { lv } = st, ring = { x: lv.boss.x, y: lv.boss.y - 90 };
  assert.ok(from(lv.nestC, ring) < 2.5 * CELL, 'the nest is not in the middle');
  // pillars: rock inside the ring with water all round it
  const rock = []; for (let r = 0; r < lv.rows; r++) for (let c = 0; c < lv.cols; c++) { const p = { x: (c + .5) * CELL, y: (r + .5) * CELL }; if (lv.grid[r][c] === '#' && from(p, ring) < RING - CELL) rock.push(p); }
  assert.equal(rock.length, 16, 'four pillars, each two cells by two');
  for (const q of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) assert.equal(rock.filter(p => Math.sign(p.x - ring.x) === q[0] && Math.sign(p.y - ring.y) === q[1]).length, 4, 'a quarter of the hall has no pillar');
  const lamps = beacons(lv, 'z'), door = doorMiddle(lv, 'z');
  assert.equal(lamps.length, 3); for (const b of lamps) assert.ok(from(b, ring) < RING - 60, 'a lamp is out of the ring');
  assert.ok(from(door, ring) > RING + 30, 'the ship can reach the door of the den'); assert.ok(from(door, ring) < RING + 2 * CELL);
  const den = ways(open(st, 'z'), ring); assert.ok([...den.keys()].some(at => { const [c, r] = at.split(',').map(Number); return from({ x: (c + .5) * CELL, y: (r + .5) * CELL }, ring) > from(door, ring) + CELL; }), 'nothing is behind the door');
});

test('a ship that goes dark in the hall wakes in water: in the tunnel it came down', () => {
  const st = warrens(); riseBoss(st); const A = st.arena;
  assert.ok(!solidAt(st, A.ex, A.ey), 'it would wake in the bark'); assert.ok(A.ey < A.y - A.r, 'it would wake below the hall, where nothing leads');
});
