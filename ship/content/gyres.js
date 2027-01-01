/* A sea's map, built from its settings, for a sea that is gyres round an eye: two square rings of current, one inside the other and running opposite ways,
   and calm water in the middle with the nest and the guardian. The rock between the two is the isle; the rock outside is the shore.
   Everything is counted in cells out from the middle. A track is every cell equally far out, so a ship the stream carries stays in its track all the way round.

       shore | calm 34-35 | outer gyre 27-33, clockwise | isle 20-26 | inner gyre 14-19, the other way | wall | eye, 11 across each way

   The Throat, at the top, takes the inside tracks of the outer gyre down to the inner one. The Spout, on the right, takes the outside tracks of the inner
   gyre back out. The eye gate, at the bottom of the eye, is shut until every 'u' beacon is lit.
   The same settings always give the same map. Saves count on that: a change here, or to a sea's map.js once it is out, needs a new `layout` in that map.js.

   layout   which laying-out this is: a save made in another starts the sea again
   seed     the dice for the ragged shore
   pools    which pool (pools.js), on which bank (shore, isle-out: the isle from the outer gyre, isle-in: the isle from the inner one), on which side
            (T, R, B, L) and how far along it: -1 to 1, going clockwise, 0 the middle. holds: what goes where the pool has a '?'
   stream   what is put in a gyre's own water: the letter (caves.js has the legend; '#' is a rock two cells each way), the gyre, the side, how far
            along it, and the track, counted from the inside bank */
import { valueNoise } from './compose.js';
import { POOLS } from './pools.js';

const EYE = 11, INNER = { in: 14, out: 19, turn: -1 }, OUTER = { in: 27, out: 33, turn: 1 }, CALM = 35, EDGE = 43;
const THROAT = [-2, 1], SPOUT = [-2, 1], EYE_GATE = 1;   // how far either side of the middle each reaches
// the four sides: which way is out, and which way is along, going clockwise
const SIDES = { T: { out: [0, -1], along: [1, 0] }, R: { out: [1, 0], along: [0, 1] }, B: { out: [0, 1], along: [-1, 0] }, L: { out: [-1, 0], along: [0, -1] } };
const ARROW = { '1,0': '>', '-1,0': '<', '0,-1': '^', '0,1': '_' }, WAY = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], '_': [0, 1] };
// a bank is where a pool's mouth goes, and whether the pool runs outward from there or inward. `reach` is half the length of that side a pool may use
const BANKS = { shore: { at: CALM + 1, grows: 1, reach: 24 }, 'isle-out': { at: OUTER.in - 1, grows: -1, reach: 24 }, 'isle-in': { at: INNER.out + 1, grows: 1, reach: 12 } };

// which way a gyre's water goes in a cell u across and v down from the middle, n cells out: round the square, turning at each corner
function flow(u, v, n, turn) {
  if (turn > 0) return v === -n && u < n ? '>' : u === n && v < n ? '_' : v === n && u > -n ? '<' : '^';
  return v === -n && u > -n ? '<' : u === -n && v < n ? '_' : v === n && u < n ? '>' : '^';
}

export function composeGyres(W) {
  const size = EDGE * 2 + 1, g = Array.from({ length: size }, () => Array(size).fill('#')), noise = valueNoise(W.seed), taken = new Set();
  const set = (u, v, ch) => { g[EDGE + v][EDGE + u] = ch; }, get = (u, v) => (g[EDGE + v] || [])[EDGE + u] || '#', far = (u, v) => Math.max(Math.abs(u), Math.abs(v));
  const each = f => { for (let v = -EDGE + 1; v < EDGE; v++) for (let u = -EDGE + 1; u < EDGE; u++) f(u, v, far(u, v)); };
  const gyreOf = n => n >= OUTER.in && n <= OUTER.out ? OUTER : n >= INNER.in && n <= INNER.out ? INNER : null;

  // the water: the eye, the two gyres, and the calm tracks under a ragged shore. The outer corners are rock, so the calm water does not go all the way round
  each((u, v, n) => {
    const gyre = gyreOf(n), corner = Math.min(Math.abs(u), Math.abs(v)) > OUTER.in + 2;
    if (u * u + v * v <= EYE * EYE) set(u, v, '.');
    else if (gyre && Math.abs(u) + Math.abs(v) < OUTER.out * 2 - 1) set(u, v, flow(u, v, n, gyre.turn));
    else if (n > OUTER.out && n <= CALM && !corner) set(u, v, '.');
    else if (n === CALM + 1 && !corner && noise(u / 2.7 + 40, v / 2.7 + 40) > .56) set(u, v, '.');
  });
  // the Throat and the Spout, each with the tracks it drinks from; the eye gate, its door, and still water in front of it to stop in
  for (let u = THROAT[0]; u <= THROAT[1]; u++) for (let n = INNER.out + 1; n <= OUTER.in + 2; n++) set(u, -n, '_');
  for (let v = SPOUT[0]; v <= SPOUT[1]; v++) for (let n = INNER.out - 1; n < OUTER.in; n++) set(n, v, '>');
  for (let u = -EYE_GATE; u <= EYE_GATE; u++) for (let v = EYE; v < INNER.in; v++) set(u, v, v === EYE + 1 ? 'U' : '.');
  for (let u = -EYE_GATE - 2; u <= EYE_GATE + 2; u++) set(u, INNER.in, '.');
  // the eye: the nest, the guardian under it, a crystal inside the eye gate, and the last fireflies round the rim, out of the guardian's reach
  for (let u = -2; u <= 1; u++) { set(u, -3, 'N'); set(u, -2, 'N'); }
  set(0, 1, 'B'); set(0, 9, 'c'); set(-8, 2, 'h'); set(8, 2, 'h'); [[-6, -6], [6, -6], [0, -9]].forEach(([u, v]) => set(u, v, 'f'));

  const claim = (u, v, what) => { const k = `${u},${v}`; if (taken.has(k) || far(u, v) >= EDGE) throw new Error(`${what} does not fit where it is put`); taken.add(k); };
  // the pools: turned so that the bottom row of each is on its bank
  (W.pools || []).forEach(({ pool, bank, side, at, holds = '' }) => {
    const rows = POOLS[pool], { out, along } = SIDES[side], B = BANKS[bank], t0 = Math.round(at * B.reach) - (rows[0].length - 1) / 2, up = [out[0] * B.grows, out[1] * B.grows];
    const turned = ch => { const w = WAY[ch]; return w ? ARROW[[along[0] * w[0] - up[0] * w[1], along[1] * w[0] - up[1] * w[1]].join()] : ch; };
    let held = 0;
    rows.forEach((row, k) => [...row].forEach((ch, i) => {
      const n = B.at + B.grows * (rows.length - 1 - k), t = t0 + i, u = out[0] * n + along[0] * t, v = out[1] * n + along[1] * t;
      claim(u, v, `the ${pool} on the ${side} of the ${bank}`); set(u, v, ch === '?' ? holds[held++] : turned(ch));
    }));
  });
  // what is in the stream itself
  (W.stream || []).forEach(({ put, gyre, side, at, track }) => {
    const G = gyre === 'inner' ? INNER : OUTER, { out, along } = SIDES[side], t = Math.round(at * (gyre === 'inner' ? 12 : 24));
    for (const [dn, dt] of put === '#' ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]) { const n = G.in + track + dn, u = out[0] * n + along[0] * (t + dt), v = out[1] * n + along[1] * (t + dt); claim(u, v, `'${put}' in the ${gyre} gyre`); set(u, v, put); }
  });
  // water that would run into rock turns aside: to the side where the way on is clear, and of two such, toward the middle of its gyre
  const blocked = []; each((u, v, n) => { const w = WAY[get(u, v)]; if (w && gyreOf(n) && get(u + w[0], v + w[1]) === '#') blocked.push([u, v, w, gyreOf(n)]); });
  const stuck = new Set(blocked.map(([u, v]) => `${u},${v}`));
  blocked.forEach(([u, v, w, gyre]) => {
    const mid = (gyre.in + gyre.out) / 2, clear = ([du, dv]) => get(u + du, v + dv) !== '#', cost = ([du, dv]) => (stuck.has(`${u + du},${v + dv}`) ? 100 : 0) + Math.abs(far(u + du, v + dv) - mid);
    const ways = [[w[1], w[0]], [-w[1], -w[0]]].filter(clear).sort((a, b) => cost(a) - cost(b));
    set(u, v, ways.length ? ARROW[ways[0].join()] : '.');
  });
  return g.map(r => r.join(''));
}
