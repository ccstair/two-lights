/* Undertow is two gyres round an eye: what the water does with a ship there, and that the sea can be finished. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { wrongWithMap } from '../check-seas.mjs';
import { layOut, seaDef } from '../../ship/content/journey.js';
import undertow from '../../ship/content/seas/undertow/sea.js';
import { CELL, SHIP_MAX, STATION } from '../../ship/content/tuning.js';
import { riseBoss } from '../../ship/rules/combat.js';
import { newState } from '../../ship/rules/state.js';
import { step } from '../../ship/rules/step.js';
import { DT, still } from './sea.mjs';

const MAP = layOut(undertow.map), ROWS = MAP.length, COLS = MAP[0].length, MID = { c: (COLS - 1) / 2, r: (ROWS - 1) / 2 };
// how far out a cell is, counted in cells from the middle: the tracks of a gyre are the cells that are equally far
const out = (c, r) => Math.max(Math.abs(c - MID.c), Math.abs(r - MID.r)), at = (c, r) => (MAP[r] || '')[c] || '#';
const cellOf = p => ({ c: Math.floor(p.x / CELL), r: Math.floor(p.y / CELL) }), outOf = p => out(cellOf(p).c, cellOf(p).r);
// Undertow with nothing in the water but the water, and the ship set down in a cell
function stream(c, r) {
  const st = newState('undertow'); for (const k of ['enemies', 'queue', 'cues', 'scene', 'events']) st[k].length = 0;
  st.waves.fill(true); st.ambientT = 1e6; st.introT = 0; st.ship.inv = 1e6; st.crew[0].station = STATION.HELM;
  Object.assign(st.ship, { x: (c + .5) * CELL, y: (r + .5) * CELL, vx: 0, vy: 0 }); return st;
}
// the sea goes on for so many seconds with the helm pushed one way, or left alone; `each` sees the ship after every step and may stop it
function drift(st, seconds, push = still, each = () => false) { for (let i = 0; i < seconds * 60; i++) { step(st, [push, still], DT); st.events.length = 0; if (each(st.ship)) return true; } return false; }
const side = p => { const u = p.x / CELL - MID.c - .5, v = p.y / CELL - MID.r - .5; return Math.abs(v) >= Math.abs(u) ? (v < 0 ? 'top' : 'bottom') : (u < 0 ? 'left' : 'right'); };
// a cell of the stream on the left of the middle, so many tracks in from the shore side of a gyre whose tracks run from `from` to `to` cells out
const leftOf = n => ({ c: MID.c - n, r: MID.r });
const OUTER = { in: 27, out: 33 }, INNER = { in: 14, out: 19 };

test('Undertow is laid out whole: every firefly, the nest and the guardian can be reached, and nothing is locked behind itself', () => {
  assert.deepEqual(wrongWithMap(MAP), []);
  assert.equal(seaDef('undertow').map.join('\n'), MAP.join('\n'));
});

test('it is two rings of current and not a field with caves', () => {
  const all = MAP.join(''), count = chars => [...all].filter(ch => chars.includes(ch)).length;
  assert.ok(count('<>^_') > 1500, `only ${count('<>^_')} cells of current`);
  for (const track of [OUTER.in, OUTER.out, INNER.in, INNER.out]) assert.match(at(MID.c - track, MID.r), /[<>^_]/, `no stream ${track} cells out`);
  assert.equal(at(MID.c, MID.r + 5), '.', 'the eye is not open water');
  assert.ok(count('fgF') >= 26 && count('fgF') <= 36, `${count('fgF')} fireflies`); assert.ok(count('c') >= 4, 'fewer than four crystals');
  assert.equal(count('ojOJ'), 0, 'a door that shuts again can shut the ship in');
});

test('a ship nobody steers is carried all the way round the outer gyre, clockwise, past its rocks, and never out of the stream', () => {
  const st = stream(leftOf(31).c, MID.r), seen = [];
  const round = drift(st, 200, still, ship => { const s = side(ship); if (seen[seen.length - 1] !== s) seen.push(s); assert.ok(outOf(ship) >= OUTER.in && outOf(ship) <= OUTER.out, `it left the stream on the ${s}`); return seen.length === 5; });
  assert.ok(round, `it got as far as ${seen.join(', ')}`); assert.deepEqual(seen, ['left', 'top', 'right', 'bottom', 'left']);
});

test('the inner gyre runs the other way', () => {
  const st = stream(leftOf(15).c, MID.r), seen = [];
  drift(st, 120, still, ship => { const s = side(ship); if (seen[seen.length - 1] !== s) seen.push(s); return seen.length === 5; });
  assert.deepEqual(seen, ['left', 'bottom', 'right', 'top', 'left']);
});

test('the inside track of the outer gyre goes down the Throat, and the outside track of the inner one out by the Spout', () => {
  const st = stream(MID.c - 12, MID.r - OUTER.in - 1);   // on the top, two tracks from the isle, before the Throat
  assert.ok(drift(st, 40, still, ship => outOf(ship) <= INNER.out), 'the Throat did not take it to the inner gyre');
  assert.ok(drift(st, 120, still, ship => outOf(ship) >= OUTER.in), 'the Spout did not bring it back out');
  assert.equal(side(st.ship), 'right');
});

test('a ship can hold against the stream and make way up it, slowly', () => {
  const st = stream(leftOf(30).c, MID.r), y0 = st.ship.y;   // here the stream runs up the map
  drift(st, 4, { ...still, y: 1 });
  const made = (st.ship.y - y0) / 4; assert.ok(made > 30 && made < SHIP_MAX * .6, `it made ${made.toFixed(0)} a second against the stream`);
});

test('the water by the shore is calm, so a crew can rest and look', () => {
  const st = stream(leftOf(35).c, MID.r), { x, y } = st.ship; drift(st, 3);
  assert.ok(Math.hypot(st.ship.x - x, st.ship.y - y) < 5);
});

test('the eye is shut until its three beacons are lit, and the guardian’s ring fits inside it', () => {
  const st = stream(MID.c, MID.r + 5), { lv } = st, gate = lv.doors.filter(d => d.g === 'u');
  assert.equal(lv.beacons.filter(b => b.g === 'u').length, 3); assert.ok(gate.length >= 3);
  // with the gate shut, no way from the start to the eye
  const shut = new Set(), todo = [[Math.floor(lv.start.x / CELL), Math.floor(lv.start.y / CELL)]];
  while (todo.length) { const [c, r] = todo.pop(), k = `${c},${r}`; if (shut.has(k) || '#U'.includes(at(c, r))) continue; shut.add(k); todo.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]); }
  assert.ok(!shut.has(`${MID.c},${MID.r + 5}`), 'the eye is open from the start');
  for (const b of lv.beacons) assert.ok(shut.has(`${Math.floor(b.x / CELL)},${Math.floor(b.y / CELL)}`), `beacon '${b.g}' is behind the gate`);
  riseBoss(st); const A = st.arena;
  for (let a = 0; a < 64; a++) { const x = A.x + Math.cos(a / 64 * Math.PI * 2) * A.r, y = A.y + Math.sin(a / 64 * Math.PI * 2) * A.r; assert.notEqual(at(Math.floor(x / CELL), Math.floor(y / CELL)), '#', 'the ring runs through rock'); }
  assert.notEqual(at(Math.floor(A.x / CELL), Math.floor((A.y + 300) / CELL)), '#');
});

// the one at the light keeps it on a beacon, as a thumb would; the one at the helm leans up the stream, or does nothing
const aimAt = (st, b) => { const d = Math.hypot(b.x - st.ship.x, b.y - st.ship.y) || 1; return { x: (b.x - st.ship.x) / d, y: (b.y - st.ship.y) / d, h: 1, d: 0 }; };
function shootFromStream(st, k, helm, seconds = 12) { st.crew[1].station = STATION.FRONT_LIGHT; const heard = []; for (let i = 0; i < seconds * 60 && st.beacon[k] < 1; i++) { step(st, [helm, aimAt(st, st.lv.beacons[k])], DT); heard.push(...st.events.map(e => e.e)); st.events.length = 0; } return heard; }
const HOLD = { ...still, y: -.7, h: 1 }, isleBeacon = st => st.lv.beacons.findIndex(b => Math.floor(b.x / CELL) === MID.c + 26 && Math.floor(b.y / CELL) === MID.r + 4);

test('two can light the beacon on the isle: one holds the ship against the stream while the other shoots across it', () => {
  const st = stream(MID.c + 28, MID.r + 4), k = isleBeacon(st); assert.ok(k >= 0, 'no beacon on the right of the isle');
  shootFromStream(st, k, HOLD); assert.ok(st.beacon[k] >= 1, `after twelve seconds it is ${(st.beacon[k] * 100).toFixed(0)}% lit`);
  // with nobody holding, the ship is carried off before the beacon is lit
  const gone = stream(MID.c + 28, MID.r + 4); shootFromStream(gone, k, still); assert.ok(gone.beacon[k] < 1, 'nobody had to hold the ship');
});

test('the third beacon opens the eye gate, and says so', () => {
  const st = stream(MID.c + 28, MID.r + 4), k = isleBeacon(st);
  st.lv.beacons.forEach((b, i) => { if (b.g === 'u' && i !== k) st.beacon[i] = 1; }); assert.equal(st.doorOpen.u, false);
  assert.ok(shootFromStream(st, k, HOLD).includes('door')); assert.equal(st.doorOpen.u, true);
});
