// Lantern Ship — maps. Each cell is 64 world units.
// Legend:
//   #  rock           .  open sky
//   S  start          N  nest (the exit; fly the ship into it together)
//   f  firefly        g  heart firefly (a pocket's prize)      c  checkpoint crystal
//   w  wisp wave      b  hunter pack      p  spitter wave      m  magpie wave
//   L  lurker (hides in the dark, lunges when you come close)
//   B  where the world's guardian rises
//   u v t x y z  beacons: charge one by shooting it with lantern light;  U V T X Y Z  sealed doors (open when every beacon of that letter is charged)
//   o j / O J    timed beacon and door: the door is open only while the beacon's charge is high
//   M E A  gems: Metal, Ember, Amoeba. Fly over one to take it into the hold, then fit it to a station
//   < > ^ _  currents that push the ship west, east, north, south
//   F  caged firefly: shoot the cage open, then deal with what guarded it
//   h  glow moss: fly over it to regain a light; it regrows
//   k  barnacle (crawls along rock, shoots down corridors)   K  husk barnacle (leaves a husk that wakes again)
//   C  carapace (armoured charger: block its charge with the shield to crack it)
//   Q  siphon (opens its maw to drag the ship in, seeds mines; hit it while open)
//   H  brood mother (spits goo that bursts into wisps)   W  whirl (no damage, makes a current around itself)
//   d  doom spore (wakes when you come close, blooms into a spreading dark; shoot it first or flee)
// The maps below are the pockets: single caves, flown bottom to top, that the world builder further down stitches on to each world's open field.
const POCKETS = {
"shallows": {
"name": "The Shallows",
"map": [
"##################",
"##################",
"#######NNNN#######",
"######......######",
"#####..f..f..#####",
"#####........#####",
"######..w...######",
"#######....#######",
"#######....#######",
"######......######",
"#####...f....#####",
"####.....A....####",
"####....c.....####",
"#####........#####",
"######.....#######",
"#######....#######",
"#######...########",
"######.h..########",
"#####.....########",
"####...w..########",
"####.......#######",
"####..f.....######",
"#####........#####",
"######.......#####",
"#######....f.#####",
"########.....#####",
"########....######",
"#######....#######",
"######.....#######",
"#####..w...#######",
"#####......#######",
"####..f..M.#######",
"####........######",
"#####........#####",
"######........####",
"#######..S....####",
"#######.......####",
"########.....#####",
"#########...######",
"##################"
]
},
"hunters": {
"name": "Hunters' Hollow",
"map": [
"##################",
"##################",
"#####NNNN#########",
"####......########",
"###...f....#######",
"###.........######",
"####...b.....#####",
"#####....M....####",
"#######......f####",
"########.....k####",
"########.....#####",
"#######.....######",
"######.....#######",
"#####..c...#######",
"####......########",
"####.....#########",
"###..f.L.#########",
"###.....##########",
"####....##########",
"#####....#########",
"######k...b.######",
"#######......#####",
"########......####",
"########...f...###",
"#########....L.###",
"#########.....####",
"########.....#####",
"#######.....######",
"######..c..#######",
"#####...h.########",
"####..b...########",
"####.....#########",
"###..f.E.#########",
"###......#########",
"####......########",
"#####..S...#######",
"######.....#######",
"#######...########",
"########..########",
"##################"
]
},
"spitter": {
"name": "Spitter Falls",
"map": [
"##################",
"##################",
"######NNNNN#######",
"#####.......######",
"####..f.E.f..#####",
"####.........#####",
"#####..p....######",
"######.....#######",
"######.....#######",
"#####.......######",
"####....c....#####",
"####.........#####",
"#####...m.W.######",
"######.....#######",
"######..p..#######",
"#####.......######",
"####...f..A..#####",
"####.........#####",
"#####.......######",
"######.....#######",
"######.....#######",
"#####..c..K#######",
"####.......#######",
"####..p.....######",
"#####........#####",
"######....f..#####",
"######.......#####",
"#######.....######",
"#######....#######",
"######.....#######",
"#####..wh..#######",
"####.......#######",
"####..f.....######",
"#####........#####",
"######.......#####",
"######...S...#####",
"#######......#####",
"########....######",
"#########..#######",
"##################"
]
},
"hollow": {
"name": "The Hollow",
"map": [
"##############################",
"##############################",
"############NNNN##############",
"###########......#############",
"###########.TTTT.#############",
"######.................#######",
"####.....f.........f.....#####",
"###......................#####",
"###..u.......###......u...####",
"###..........###..........####",
"####.........###......L...####",
"#######................k######",
"#...M..#####.......#####..A..#",
"#..F...#...#.......#...#..f..#",
"#......#k..#...b...#...#.....#",
"#..v...U...#.......#...V..t..#",
"#......U.......L.......V.....#",
"#..f...U...............V..f..#",
"#......#####.......#####.....#",
"########................######",
"####......m.........p.C..#####",
"###.......................####",
"###.....###.........###...####",
"###.....###....L....###...####",
"###.....###.........###...####",
"###.......................####",
"###..u...............f....####",
"####.........b............####",
"#####.........E..........#####",
"######..................######",
"#######........c.......#######",
"########..............########",
"#########....w.......#########",
"##########.........h##########",
"##########..........##########",
"###########........###########",
"###########...S....###########",
"############......############",
"#############....#############",
"##############################"
]
},
"warren": {
"name": "The Warren",
"map": [
"##################",
"##################",
"#######NNNN#######",
"######......######",
"######.f..f.######",
"#######OOO########",
"#######...########",
"#####.......######",
"####...o.....#####",
"####.........#####",
"###...####k..#####",
"###..##..##..#####",
"###..##f.##..#####",
"###..##..##..#####",
"###..##..##..#####",
"###.........######",
"####..c....K######",
"######....########",
"####......########",
"###...#.....######",
"###..##..##..#####",
"###.F##..##...####",
"###..##..##...####",
"###..##k.##...####",
"###..##..##..#####",
"###...#..##...####",
"####..#....#..####",
"#####.......h.####",
"######..k....#####",
"#####...####..####",
"####..#####...####",
"####..#####..#####",
"###..f##...c..####",
"###...##......####",
"####..........####",
"#####..S......####",
"######.......#####",
"#######.....######",
"########...#######",
"##################"
]
},
"undertow": {
"name": "Undertow",
"map": [
"######################",
"######################",
"#########NNNN#########",
"########......########",
"#######...f....#######",
"######..........######",
"######....Q.....######",
"#######........#######",
"########......########",
"########.^^...########",
"#####....^^.....######",
"####..f..^^..W...#####",
"####.....^^......#####",
"#####....^^....c.#####",
"######...^^......#####",
"#######..^^...########",
"#######..^^...########",
"####......^^.....#####",
"###...>>>>>>>>>...####",
"###...>>>>>>>>>.f.####",
"###..d............####",
"####.....####....#####",
"####.C...####....#####",
"####.....####..f.#####",
"#####.....##.....#####",
"######..........######",
"#######..c....########",
"#######..____.########",
"#######..____.########",
"######...____..#######",
"#####....____...######",
"####..f..____....#####",
"####.....____..W.#####",
"#####....____...######",
"######..........######",
"#######..S......######",
"#######.........######",
"########.......#######",
"#########.....########",
"######################"
]
},
"longdark": {
"name": "The Long Dark",
"map": [
"##################",
"##################",
"########NNNN######",
"#######......#####",
"######..f..f..####",
"######........####",
"#######..b...#####",
"########.....#####",
"########.C..######",
"#######..L..######",
"######..c...######",
"#####......#######",
"####..p...########",
"####......########",
"###..f..M.########",
"###...m...########",
"####.......#######",
"#####.......######",
"######..w....#####",
"#######.....h#####",
"#######..c...#####",
"########.....#####",
"########....f.####",
"#########..L..####",
"#########....#####",
"########..H..#####",
"#######..b..######",
"######.....#######",
"#####..f.A.#######",
"#####......#######",
"####..c....#######",
"####.......#######",
"####..w....#######",
"#####......#######",
"#####..f....######",
"######.......#####",
"######...S...#####",
"#######.....######",
"########...#######",
"##################"
]
},
"trench": {
"name": "The Big Dark",
"map": [
"##################",
"##################",
"#######NNNN#######",
"####..........####",
"###............###",
"###............###",
"###.....B......###",
"###............###",
"###..#......#..###",
"###............###",
"####..........####",
"#####...h....#####",
"######..c...######",
"######......######",
"#####..f..E..#####",
"####.........K####",
"####....p.....####",
"#####........#####",
"######...L..######",
"#######....f######",
"#######.....######",
"######..b...######",
"#####......#######",
"####..f....#######",
"####...m...#######",
"#####..c...#######",
"######.....#######",
"######.....#######",
"#####..w....######",
"####.........#####",
"####..f...A..#####",
"#####........#####",
"######..f...######",
"######......######",
"#####..w....######",
"#####........#####",
"######...S...#####",
"#######.....######",
"########...#######",
"##################"
]
},
"run": {
"name": "Barnacle Run",
"map": [
"################",
"######NNNN######",
"#####......#####",
"####..f.....####",
"####.....h..####",
"#####.......####",
"########....####",
"########..k.####",
"###.........####",
"###..f...#######",
"###......#######",
"###...k..#######",
"###......#######",
"#####.......####",
"######......####",
"#######.....####",
"#######..K..####",
"####........####",
"###.........####",
"###..f...#######",
"###......#######",
"####.....#######",
"#####....#######",
"#####..c.....###",
"#####........###",
"######..S...####",
"################"
]
},
"weir": {
"name": "The Weir",
"map": [
"##################",
"#######NNNN#######",
"######......######",
"#####..f.....#####",
"#####........#####",
"#####..W.....#####",
"#####........#####",
"####..____....####",
"####..____....####",
"####..____....####",
"####..____.f..####",
"####..........####",
"####.f..^^....####",
"####....^^....####",
"####....^^....####",
"####....^^.W..####",
"####....^^....####",
"####..........####",
"#####<<<<....#####",
"#####<<<<....#####",
"#####....f...#####",
"#####........#####",
"#####..c.....#####",
"######......######",
"######..S...######",
"##################"
]
},
"garden": {
"name": "The Cage Garden",
"map": [
"##################",
"#######NNNN#######",
"######......######",
"#####..F.....#####",
"#####........#####",
"#####...H....#####",
"#####........#####",
"######......######",
"#######....#######",
"######..h...######",
"#####........#####",
"####....F.....####",
"####..........####",
"####....b.....####",
"#####........#####",
"######......######",
"######......######",
"#####...f....#####",
"#####........#####",
"#####..c.....#####",
"#####........#####",
"######......######",
"######..S...######",
"##################"
]
},
"sporefield": {
"name": "The Spore Field",
"map": [
"####################",
"########NNNN########",
"#######......#######",
"######...f....######",
"#####..d......######",
"#####........d.#####",
"####...f......######",
"####..........######",
"####.....d....######",
"#####.........######",
"#####..f...d..######",
"######........######",
"#######..h....######",
"#######.......######",
"######.d......######",
"######........######",
"#####....f....######",
"#####.........######",
"#####..d......######",
"######.......#######",
"######..c....#######",
"#######......#######",
"#######..S...#######",
"####################"
]
},
"tidelock": {
"name": "The Tide Lock",
"map": [
"################",
"######NNNN######",
"#####......#####",
"####..f.....####",
"####........####",
"#####UUUU#######",
"####......u.####",
"####........####",
"####..k.....####",
"####........####",
"#####......#####",
"#####..f...#####",
"#####......#####",
"######OOOO######",
"######....######",
"#####......#####",
"####...o....####",
"####........####",
"####..f.....####",
"#####......#####",
"#####..c...#####",
"#####......#####",
"######..S..#####",
"################"
]
}
};

// ---------------------------------------------------------------- worlds
// A world is one wide open field (the hub) with five pockets attached to its sides. Each pocket is a whole cave
// of its own: fly in from the field, work the puzzle, reach its heart, come back out. The field holds the nest and the
// world's guardian. Pockets are stamped from the maps above, rotated so their entrance faces the field.
const WORLDS = [
  { id: 'shallows', name: 'The Shallows', act: 'Act I · The Last Light', seed: 1101, rock: .6, hubFF: 4, waves: 'wwwwbwwbw', gems: 'M', moss: 2, spores: 0, whirls: 0, carapace: 0, brood: 0, lurkers: 1, boss: 'queen', grade: 0, cageGuards: 2,
    hint: 'A wide field with five caves off it. Every cave hides fireflies; gather them all and the guardian will come for you.',
    pockets: [{ p: 'shallows', side: 'L', at: .24, reward: 'A' }, { p: 'hunters', side: 'L', at: .76 }, { p: 'run', side: 'T', at: .5 }, { p: 'spitter', side: 'R', at: .24, reward: 'E' }, { p: 'garden', side: 'R', at: .76 }] },
  { id: 'warrens', name: 'The Warrens', act: 'Act II · Trials', seed: 2202, rock: .58, hubFF: 4, waves: 'wbbwpbwbp', gems: '', moss: 2, spores: 1, whirls: 0, carapace: 2, brood: 0, lurkers: 2, boss: 'king', grade: 1,
    hint: 'Honeycomb caves, tight tunnels, and at the bottom of them a guardian with a shell and a temper.',
    pockets: [{ p: 'warren', side: 'L', at: .24, reward: 'E' }, { p: 'longdark', side: 'L', at: .76 }, { p: 'tidelock', side: 'T', at: .5, reward: 'A' }, { p: 'hollow', side: 'R', at: .3 }, { p: 'run', side: 'R', at: .8 }] },
  { id: 'undertow', name: 'Undertow', act: 'Act III · The Ordeal', seed: 3303, rock: .6, hubFF: 4, waves: 'bpbwpmbwp', gems: 'A', moss: 3, spores: 2, whirls: 3, carapace: 1, brood: 1, lurkers: 2, boss: 'mother', grade: 2,
    hint: 'Currents, whirls and a mother of sirens in the deep. Her lair is by the nest; she wakes when the last firefly is yours.',
    pockets: [{ p: 'undertow', side: 'L', at: .24, reward: 'M' }, { p: 'weir', side: 'L', at: .76 }, { p: 'spitter', side: 'T', at: .5 }, { p: 'hunters', side: 'R', at: .24 }, { p: 'trench', side: 'R', at: .76, reward: 'A' }] },
  { id: 'night-sea', name: 'The Night Sea', act: 'Act IV · The Road Back', seed: 4404, rock: .58, hubFF: 4, waves: 'bbpmbpwbp', gems: '', moss: 4, spores: 3, whirls: 1, carapace: 2, brood: 1, lurkers: 3, boss: 'dark', grade: 3, dim: true, caged: true, cageGuards: 2,
    hint: 'The Dark took your fireflies and most of your light. They are caged in these caves. Shoot the cages, mind what guards them, and hunt the moss.',
    pockets: [{ p: 'hollow', side: 'L', at: .3, reward: 'E' }, { p: 'garden', side: 'L', at: .8 }, { p: 'sporefield', side: 'T', at: .5 }, { p: 'warren', side: 'R', at: .24 }, { p: 'shallows', side: 'R', at: .76, reward: 'A' }] },
  { id: 'heartwood', name: 'The Heart of the Dark', act: 'Act V · The Return', seed: 5505, rock: .57, hubFF: 5, waves: 'pbpmbbpwbp', gems: 'E', moss: 3, spores: 4, whirls: 2, carapace: 2, brood: 2, lurkers: 4, boss: 'dark2', grade: 4,
    hint: 'Its lair. Every shadow it ever made lives here. Gather the last fireflies and finish it, together.',
    pockets: [{ p: 'longdark', side: 'L', at: .24, reward: 'M' }, { p: 'weir', side: 'L', at: .76 }, { p: 'tidelock', side: 'T', at: .5 }, { p: 'sporefield', side: 'R', at: .24, reward: 'A' }, { p: 'trench', side: 'R', at: .76 }] },
];
const HUB_W = 44, HUB_H = 48, POCKET_L = 41, POCKET_T = 27, PAD_B = 6;
const DOOR_GROUPS = ['u', 'v', 't', 'x', 'y', 'z'], TIMED_GROUPS = ['o', 'j'];
const CUR_ROT = { '^': '>', '>': '_', '_': '<', '<': '^' };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function valueNoise(seed) {
  const h = (x, y) => { let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 97)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; };
  const sm = u => u * u * (3 - 2 * u);
  return (x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = sm(x - x0), fy = sm(y - y0); const a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1); return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy; };
}
function rotCW(g) { const H = g.length, W = g[0].length, n = []; for (let c = 0; c < W; c++) { const row = []; for (let r = H - 1; r >= 0; r--) { const ch = g[r][c]; row.push(CUR_ROT[ch] || ch); } n.push(row); } return n; }
function prepPocket(def, W, groups) {
  let g = def.map.map(r => [...r]);
  const H = g.length, Wd = g[0].length;
  // the nest becomes the pocket's heart: a crystal, a firefly and the reward
  const ns = []; for (let r = 0; r < H; r++) for (let c = 0; c < Wd; c++) if (g[r][c] === 'N') { ns.push([c, r]); g[r][c] = '.'; }
  if (ns.length) {
    const cx = Math.round(ns.reduce((s, p) => s + p[0], 0) / ns.length), cy = Math.round(ns.reduce((s, p) => s + p[1], 0) / ns.length);
    g[cy][cx] = W.caged ? 'F' : 'g';
  }
  // door groups: give each pocket its own letters so two pockets never share a door
  const map = {};
  for (let r = 0; r < H; r++) for (let c = 0; c < Wd; c++) {
    const ch = g[r][c];
    if (ch === 'B' || ch === 'M' || ch === 'E' || ch === 'A') g[r][c] = '.';   // a pocket's only gem is the reward at its heart
    else if ('uvt'.includes(ch) || 'UVT'.includes(ch)) { const lo = ch.toLowerCase(); if (!map[lo]) map[lo] = groups.reg.shift() || lo; g[r][c] = ch === lo ? map[lo] : map[lo].toUpperCase(); }
    else if (ch === 'o' || ch === 'O') { if (!map.o) map.o = groups.timed.shift() || 'o'; g[r][c] = ch === 'o' ? map.o : map.o.toUpperCase(); }
    else if (ch === 'w' && W.grade >= 2 && (r + c) % 2 === 0) g[r][c] = 'b';
    else if (ch === 'b' && W.grade >= 3 && (r + c) % 3 === 0) g[r][c] = 'p';
  }
  if (ns.length && def.reward) { const cx = Math.round(ns.reduce((s, p) => s + p[0], 0) / ns.length), cy = Math.round(ns.reduce((s, p) => s + p[1], 0) / ns.length); if (g[cy][cx + 1] === '.') g[cy][cx + 1] = def.reward; else if (g[cy][cx - 1] === '.') g[cy][cx - 1] = def.reward; }
  return g;
}
function composeWorld(W) {
  const rng = mulberry32(W.seed), noise = valueNoise(W.seed);
  const cols = POCKET_L * 2 + HUB_W, rows = POCKET_T + HUB_H + PAD_B, hx0 = POCKET_L, hy0 = POCKET_T;
  const g = Array.from({ length: rows }, () => Array(cols).fill('#'));
  const cx = HUB_W / 2, cy = HUB_H / 2;
  for (let r = 0; r < HUB_H; r++) for (let c = 0; c < HUB_W; c++) {
    const u = (c + .5 - cx) / (HUB_W / 2), v = (r + .5 - cy) / (HUB_H / 2), e = u * u + v * v; if (e > .97) continue;
    const n = noise(c / 3.3 + 10, r / 3.3 + 10);
    if (n > W.rock + (e > .72 ? .2 : 0)) continue;
    g[hy0 + r][hx0 + c] = '.';
  }
  const clear = (c0, r0, c1, r1) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (g[r] && g[r][c] !== undefined) g[r][c] = '.'; };
  const ncx = hx0 + Math.floor(cx), ncy = hy0 + Math.floor(cy) - 2;
  clear(ncx - 6, ncy - 5, ncx + 5, ncy + 6); for (let c = ncx - 2; c <= ncx + 1; c++) { g[ncy - 1][c] = 'N'; g[ncy][c] = 'N'; }
  g[ncy + 4][ncx] = 'B';
  const sx = hx0 + Math.floor(cx), sy = hy0 + HUB_H - 4; clear(sx - 4, sy - 3, sx + 3, sy + 2); g[sy][sx] = 'S';
  // what the ship can reach from the start before any pocket is attached: channels must end in this
  const open = (c, r) => { const ch = g[r] && g[r][c]; return !!ch && ch !== '#'; };
  const wide = (c, r) => [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([dc, dr]) => open(c + dc, r + dr) && open(c + dc + 1, r + dr) && open(c + dc, r + dr + 1) && open(c + dc + 1, r + dr + 1));
  const bfs = () => { const seen = new Uint8Array(cols * rows), q = [[sx, sy]]; seen[sy * cols + sx] = 1; while (q.length) { const [c, r] = q.shift(); for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nc = c + dc, nr = r + dr; if (!open(nc, nr) || !wide(nc, nr) || seen[nr * cols + nc]) continue; seen[nr * cols + nc] = 1; q.push([nc, nr]); } } return seen; };
  const core = bfs();
  // pockets
  const groups = { reg: DOOR_GROUPS.slice(), timed: TIMED_GROUPS.slice() }, entrances = [];
  W.pockets.forEach(pd => {
    let pg = prepPocket(Object.assign({ map: POCKETS[pd.p].map }, pd), W, groups);
    const k = pd.side === 'L' ? 3 : pd.side === 'R' ? 1 : pd.side === 'B' ? 2 : 0;
    for (let i = 0; i < k; i++) pg = rotCW(pg);
    const h = pg.length, w = pg[0].length; let ec = -1, er = -1;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (pg[r][c] === 'S') { ec = c; er = r; pg[r][c] = '.'; }
    let x0, y0;
    if (pd.side === 'L') { x0 = hx0 - 1 - ec; y0 = hy0 + Math.round(pd.at * HUB_H) - er; }
    else if (pd.side === 'R') { x0 = hx0 + HUB_W - ec; y0 = hy0 + Math.round(pd.at * HUB_H) - er; }
    else { y0 = hy0 - 1 - er; x0 = hx0 + Math.round(pd.at * HUB_W) - ec; }
    x0 = Math.max(0, Math.min(cols - w, x0)); y0 = Math.max(0, Math.min(rows - h, y0));
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (pg[r][c] !== '#') g[y0 + r][x0 + c] = pg[r][c] === 'c' ? '.' : pg[r][c];
    const E = { c: x0 + ec, r: y0 + er, side: pd.side }; entrances.push(E);
    // a channel from the mouth into the field: carve inward until the field itself is open, then a crystal just inside
    const dc = pd.side === 'L' ? 1 : pd.side === 'R' ? -1 : 0, dr = pd.side === 'T' ? 1 : 0;
    let c = E.c, r = E.r, crystal = false;
    for (let i = 0; i < 40; i++) {
      c += dc; r += dr; if (c < 1 || r < 1 || c >= cols - 1 || r >= rows - 1) break;
      const reached = core[r * cols + c];
      clear(c - (dr ? 1 : 0), r - (dc ? 1 : 0), c + (dr ? 1 : 0), r + (dc ? 1 : 0));
      if (i === 3 || (reached && !crystal)) { g[r][c] = 'c'; crystal = true; }   // one crystal per cave, just inside its mouth, even when the mouth opens straight onto the field
      if (reached) break;
    }
  });
  // keep only what the ship can reach (two cells wide) from the start; the rest becomes rock
  const seen = bfs();
  for (let r = hy0; r < hy0 + HUB_H; r++) for (let c = hx0; c < hx0 + HUB_W; c++) if (g[r][c] === '.' && !seen[r * cols + c]) g[r][c] = '#';
  // features scattered over the field
  const spots = []; for (let r = hy0 + 1; r < hy0 + HUB_H - 1; r++) for (let c = hx0 + 1; c < hx0 + HUB_W - 1; c++) if (g[r][c] === '.' && seen[r * cols + c] && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dc, dr]) => open(c + dc, r + dr))) spots.push([c, r]);
  const taken = [];
  const far = (c, r, d, sd = 5) => taken.every(p => Math.hypot(p[0] - c, p[1] - r) >= d) && Math.hypot(c - sx, r - sy) > sd && Math.hypot(c - ncx, r - ncy) > 5 && entrances.every(E => Math.hypot(E.c - c, E.r - r) > 5);
  const place = (ch, d, needRock) => { for (let i = 0; i < 400; i++) { const [c, r] = spots[Math.floor(rng() * spots.length)]; if (g[r][c] !== '.' || !far(c, r, d, 'FbpmLCHd'.includes(ch) ? 11 : 5)) continue; if (needRock && ![[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dc, dr]) => !open(c + dc, r + dr) || !open(c + 2 * dc, r + 2 * dr))) continue; g[r][c] = ch; taken.push([c, r]); return true; } return false; };
  for (let i = 0; i < W.hubFF; i++) place(W.caged ? 'F' : 'f', 7);
  [...W.waves].forEach(ch => place(ch, 6));
  [...W.gems].forEach(ch => place(ch, 8));
  for (let i = 0; i < W.moss; i++) place('h', 6);
  for (let i = 0; i < W.spores; i++) place('d', 7);
  for (let i = 0; i < W.whirls; i++) place('W', 8);
  for (let i = 0; i < W.carapace; i++) place('C', 8);
  for (let i = 0; i < W.brood; i++) place('H', 9);
  for (let i = 0; i < W.lurkers; i++) place('L', 7, true);
  return Object.assign({}, W, { map: g.map(r => r.join('')) });
}
export const LEVELS = WORLDS.map(composeWorld);
