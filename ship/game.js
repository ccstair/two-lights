/* Lantern Ship — a two-phone co-op game.
   The host phone runs the simulation; the guest sends its pointer and station choice and draws what the host sends.
   Networking is a direct WebRTC data channel via PeerJS (public signaling, no server of our own). */
(() => {
'use strict';

/* ------------------------------------------------------------------ constants */
/* CELL is the size of one square of a map. It was 64; at 96 every passage and cave is half as wide again for the same ship, so there is room to turn and fight.
   LAYOUT counts changes to how seas are laid out: a save from an older layout keeps its sea and its gems but starts that sea over */
const LAYOUT = 2;
const CELL = 96, CS = CELL / 64, VIEW_W = 640;
const SHIP_R = 30, SHIP_MAX = 285, SHIP_RESP = 3.2;
const BULLET_SPEED = 580, BULLET_LIFE = 1.05, FIRE_INTERVAL = 0.16, LANTERN_ARC = Math.PI * 1.1;
const SHIELD_R = 50, SHIELD_ARC = Math.PI * 0.62, SHIELD_TURN = 4.2;
const LIGHT_MAX = 5, REGEN_EVERY = 14, INVUL = 1.4;
const FF_PICK_R = 100, CP_R = 125, WAVE_R = 300, BEACON_R = 24, BEACON_HIT = 0.07;
const SNAP_MS = 50, INPUT_MS = 33;
const PEER_PREFIX = 'lantern-ship-v5-';
const SAVE_KEY = 'ls-save-v2', SLOTS = 3, WALL_HURT = 195;
/* usage counts: anonymous events for Cloudflare Web Analytics (no cookies, no ids, nothing personal: a path like /ev/sea-2/complete/10-15 and nothing else).
   cf.js loads Cloudflare's beacon only on the live Cloudflare site with a token set, and never with Do Not Track or ?nostats; page views come from the beacon
   itself. An event is counted by opening /ev/<path> in a hidden frame for a few seconds: the frame is the same small page with the same beacon, so each
   event shows in the dashboard as a view of that path. Sim events count once, from the host */
const stats = {
  get ok() { return !!window.CF_BEACON && !!document.body; },
  once: {}, live: 0,
  send(path, title, once) {
    if (!this.ok || this.live >= 6) return; if (once) { if (this.once[path]) return; this.once[path] = 1; }
    try {
      const f = document.createElement('iframe'); f.src = '/ev' + path; f.hidden = true; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
      f.style.cssText = 'position:absolute;width:0;height:0;border:0;opacity:0;pointer-events:none';
      document.body.appendChild(f); this.live++;
      setTimeout(() => { this.live--; f.remove(); }, 7000);
    } catch (e) {}
  },
};
window.addEventListener('error', e => stats.send('/error/' + String(e.message || 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60), String(e.message || ''), true));
window.addEventListener('unhandledrejection', e => stats.send('/error/promise-' + String(e.reason && e.reason.message || e.reason || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50), '', true));
window.addEventListener('pagehide', () => { if (typeof state !== 'undefined' && state && typeof running !== 'undefined' && running && !isRemote()) stats.send(`/leave/sea-${state.idx + 1}/${state.phase}`); });
const minBucket = sec => { const m = sec / 60; return m < 5 ? 'under-5' : m < 10 ? '5-10' : m < 15 ? '10-15' : m < 25 ? '15-25' : m < 40 ? '25-40' : '40-plus'; };
// what a sim event is worth counting (host side only, so a pair of phones counts once)
function statsEvent(ev) {
  if (isRemote() || !state) return; const n = state.idx + 1;
  if (ev.e === 'complete') { const S = state.stats; stats.send(`/sea-${n}/complete/${minBucket(S.time)}`); stats.send(`/sea-${n}/dark-count/${S.dark === 0 ? '0' : S.dark === 1 ? '1' : S.dark <= 3 ? '2-3' : '4-plus'}`); }
  else if (ev.e === 'dark') stats.send(ev.ring ? `/guardian-${n}/ring-death` : `/sea-${n}/dark`);
  else if (ev.e === 'gate') stats.send(`/guardian-${n}/ring`);
  else if (ev.e === 'bossdead' || ev.e === 'bossflee') { stats.send(`/guardian-${n}/down`); if (ev.variant === 'dark2') stats.send('/win'); }
  else if (ev.e === 'drop') stats.send('/gem/jettison');
  else if (ev.e === 'heart') stats.send('/guardian-5/heart');
}
const DOOR_GROUPS = ['u', 'v', 't', 'x', 'y', 'z', 'o', 'j'], TIMED = { o: 1, j: 1 }, DOOR_CH = 'UVTXYZOJ';
// the guardians: one per world, each a bigger, meaner cousin of a shadow you have already met
const BOSS_DEF = {
  queen:  { name: 'the Hollow Mother', r: 54, hp: 55,  look: 'brood',    ep: 'First brood of the Dark',           ph: { 2: 'Wounded. She calls her hunters.' } },
  king:   { name: 'the Shell King',    r: 50, hp: 75,  look: 'carapace', ep: 'A shell like a mountain',           ph: { 2: 'He charges twice now. Block, then burn.' } },
  mother: { name: 'the Siren Mother',  r: 62, hp: 95,  look: 'siphon',   ep: 'Keeper of the Dark\u2019s gate',    ph: { 2: 'She spits between the pulls. Shield up.' } },
  dark:   { name: 'the Big Dark',      r: 72, hp: 90,  look: 'boss',     ep: 'Everything the lights left behind', ph: { 2: 'It rears. Meet the charge with the shield.' } },
  dark2:  { name: 'the Big Dark',      r: 78, hp: 150, look: 'boss',     ep: 'Where it all began',                ph: { 2: 'It rears. Meet the charge with the shield.', 3: 'Everything it has, all at once. Hold on.' } },
};
// three gems of the Hollow: river Stone, hearth Ember, and the Flytrap. (Keys are older than the names: metal is Stone, mire is the Flytrap)
const GEMS = { metal: { name: 'Stone', col: '#c9c2b2', rgb: '201,194,178' }, ember: { name: 'Ember', col: '#ff9a3c', rgb: '255,154,60' }, mire: { name: 'Flytrap', col: '#8dff6a', rgb: '141,255,106' } };
const GEM_CH = { M: 'metal', E: 'ember', A: 'mire' };
const GEM_KINDS = ['metal', 'ember', 'mire'];
// two kinds in one station make a combo; a third gem of either kind raises it to II
const COMBOS = {
  barnacle: { name: 'Bramble',  pair: 'metal+mire',  at: 'shield', col: '#b8f0c8', rgb: '184,240,200', desc: 'a thorned trap prowls the shield side and bites whatever comes near' },
  gut:      { name: 'Pitcher',  pair: 'ember+mire',  at: 'shield', col: '#ffc46a', rgb: '255,196,106', desc: 'the trap digests every meal into a homing fireball' },
  forge:    { name: 'Kiln',     pair: 'ember+metal', at: 'shield', col: '#ffb08a', rgb: '255,176,138', desc: 'red-hot flint: rams burst, blocked bolts drop as slag' },
  phoenix:  { name: 'Phoenix',  pair: 'ember+mire',  at: 'helm',   col: '#ffb46a', rgb: '255,180,106', desc: 'the dash is a fireball, and every shadow it burns through feeds the lantern' },
  caltrops: { name: 'Burr',     pair: 'metal+mire',  at: 'helm',   col: '#9fe0b0', rgb: '159,224,176', desc: 'sticky burrs latch on to shadows and bleed them' },
  comet:    { name: 'Comet',    pair: 'ember+metal', at: 'helm',   col: '#ffd0a0', rgb: '255,208,160', desc: 'the dash leaves a line of burning shrapnel' },
  net:      { name: 'Web',      pair: 'metal+mire',  at: 'light',  col: '#a8f0d0', rgb: '168,240,208', desc: 'webs that hold shadows fast and sting them. A held shadow takes nearly double from everything, and snaps its web onto its neighbours when it pops' },
  flare:    { name: 'Lure',     pair: 'ember+mire',  at: 'light',  col: '#ffe08a', rgb: '255,224,138', desc: 'a lantern that draws shadows to it, keeps the dark off, then bursts' },
  flak:     { name: 'Shale',    pair: 'ember+metal', at: 'light',  col: '#ffc8a0', rgb: '255,200,160', desc: 'a bolt that shatters into hot shards' },
};
Object.keys(COMBOS).forEach(k => { GEMS[k] = { name: COMBOS[k].name, col: COMBOS[k].col, rgb: COMBOS[k].rgb, combo: true }; });
const stClass = s => s === 0 ? 'helm' : s === 3 ? 'shield' : 'light';
function comboFor(s, a, b) { const pair = [a, b].sort().join('+'), at = stClass(s); return Object.keys(COMBOS).find(k => COMBOS[k].pair === pair && COMBOS[k].at === at); }
const gTier = g => g ? (g.mix ? g.tier - 1 : g.tier) : 0;   // effective strength: pure I–III, combo I–II
// how each helm drives. resp: how quickly the ship takes up the heading under the finger. top: top speed as a share of
// SHIP_MAX. drag: how fast it coasts to a stop when the finger lifts. cur: how much currents move it.
function helmProfile(hg) {
  const T = gTier(hg), k = hg ? hg.k : '';
  switch (k) {
    case 'metal':    return { resp: 1.4 + .2 * T, top: 1.15 + .07 * T, drag: .5, cur: 1 };    // freight: slow to turn, fast once rolling, keeps rolling
    case 'ember':    return { resp: 5 + .6 * T, top: 1.02 + .03 * T, drag: 2.6, cur: 1 };     // afterburner: snaps to the finger, and dashes
    case 'mire':     return { resp: 7 + T, top: .86 + .04 * T, drag: 7, cur: .45 };            // grip: turns on a dime, stops dead, shrugs off currents
    case 'caltrops': return { resp: 2.6 + .3 * T, top: 1.05 + .05 * T, drag: 1.4, cur: .7 };
    case 'comet':    return { resp: 3.2 + .3 * T, top: 1.12 + .06 * T, drag: 1, cur: 1 };
    case 'phoenix':  return { resp: 6 + .8 * T, top: .95 + .04 * T, drag: 4, cur: .6 };
    default:         return { resp: 3.2, top: 1, drag: 1.8, cur: 1 };
  }
}
// seconds between dashes. Three Embers is meant to feel like you can dash whenever you like
function dashCooldown(hg) { const T = gTier(hg), k = hg ? hg.k : ''; return k === 'ember' ? [3.2, 3.2, 1.8, .5][Math.min(3, T)] : k === 'phoenix' ? (T >= 2 ? 1.1 : 2.2) : (T >= 2 ? 1.6 : 3); }
const HELM_FEEL = { metal: 'heavy: slow to turn, fast once it is rolling, and it keeps rolling. It drops flint behind', ember: 'snappy, and it dashes: tap Dash, or a second finger anywhere. More Embers, less wait between dashes', mire: 'turns on a dime and stops dead; currents barely move it. It leaves a trail of dew' };
const HOLD_MAX = 3, DASH_SPEED = 640, DASH_T = .32, WALK_T = .5;
const CREW_COLORS = ['#ffb347', '#5fe3d9'];
const STATIONS = ['Helm', 'Front light', 'Back light', 'Shield'];
const ST_POS = [[22, 0], [6, -17], [-14, 15], [-25, 0]];
const ETYPES = {
  wisp:    { r: 14, hp: 1,  speed: 78 },
  hunter:  { r: 15, hp: 2,  speed: 175 },
  spitter: { r: 21, hp: 4,  speed: 70 },
  magpie:  { r: 16, hp: 2,  speed: 215 },
  lurker:  { r: 20, hp: 3,  speed: 440 },
  boss:    { r: 72, hp: 80, speed: 42 },
  barnacle:{ r: 17, hp: 3,  speed: 0 },
  husk:    { r: 17, hp: 2,  speed: 0 },
  carapace:{ r: 26, hp: 9,  speed: 150 },
  siphon:  { r: 46, hp: 18, speed: 30 },
  brood:   { r: 30, hp: 10, speed: 55 },
  whirl:   { r: 22, hp: 3,  speed: 0 },
  spore:   { r: 18, hp: 4,  speed: 0 },
  mine:    { r: 11, hp: 1,  speed: 0 },
};
const STATIC = { lurker: 1, boss: 1, barnacle: 1, husk: 1, carapace: 1, siphon: 1, brood: 1, whirl: 1 };
const CUR_SPEED = 200, CUR_DIRS = { '<': [-1, 0], '>': [1, 0], '^': [0, -1], '_': [0, 1] };
const STATIC_CH = { k: 'barnacle', K: 'barnacle', C: 'carapace', Q: 'siphon', H: 'brood', W: 'whirl' };
const LEVELS = window.LEVELS;

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const TAU = Math.PI * 2;
const norm = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const adiff = (a, b) => norm(a - b);
const lerpAngle = (a, b, t) => a + adiff(b, a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);

/* ------------------------------------------------------------------ level parsing */
function parseLevel(idx) {
  const def = LEVELS[idx];
  const grid = def.map.map(r => [...r]);
  const rows = grid.length, cols = grid[0].length;
  const lv = { idx, name: def.name, hint: def.hint, act: def.act || '', bossKind: def.boss || 'dark', dim: !!def.dim, cageGuards: def.cageGuards || 3, grid, rows, cols, W: cols * CELL, H: rows * CELL,
    start: null, nest: [], fireflies: [], checkpoints: [], waves: [], lurkers: [], beacons: [], doors: [], gems: [], boss: null, open: [], cages: [], moss: [], statics: [], spores: [], cur: new Map(), curCells: [] };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = grid[r][c], x = (c + .5) * CELL, y = (r + .5) * CELL;
    if (ch !== '#') lv.open.push([x, y]);
    switch (ch) {
      case 'S': lv.start = { x, y }; break;
      case 'N': lv.nest.push({ c, r }); break;
      case 'f': lv.fireflies.push({ x, y }); break;
      case 'g': lv.fireflies.push({ x, y, heart: true }); break;
      case 'c': lv.checkpoints.push({ x, y }); break;
      case 'w': case 'b': case 'p': case 'm': lv.waves.push({ x, y, type: ch }); break;
      case 'L': lv.lurkers.push({ x, y }); break;
      case 'u': case 'v': case 't': case 'x': case 'y': case 'z': lv.beacons.push({ x, y, g: ch }); break;
      case 'o': case 'j': lv.beacons.push({ x, y, g: ch, timed: true }); break;
      case 'U': case 'V': case 'T': case 'X': case 'Y': case 'Z': case 'O': case 'J': lv.doors.push({ c, r, g: ch.toLowerCase() }); break;
      case '<': case '>': case '^': case '_': lv.cur.set(r * cols + c, CUR_DIRS[ch]); lv.curCells.push({ c, r, d: CUR_DIRS[ch] }); break;
      case 'F': lv.cages.push({ x, y }); break;
      case 'h': lv.moss.push({ x, y }); break;
      case 'k': case 'K': case 'C': case 'Q': case 'H': case 'W': lv.statics.push({ x, y, type: STATIC_CH[ch], husky: ch === 'K' }); break;
      case 'd': lv.spores.push({ x, y }); break;
      case 'B': lv.boss = { x, y }; break;
      case 'M': case 'E': case 'A': lv.gems.push({ x, y, k: GEM_CH[ch] }); break;
    }
  }
  const xs = lv.nest.map(n => n.c), ys = lv.nest.map(n => n.r);
  lv.nestC = { x: (Math.min(...xs) + Math.max(...xs) + 1) / 2 * CELL, y: (Math.min(...ys) + Math.max(...ys) + 1) / 2 * CELL, r: (Math.max(...xs) - Math.min(...xs) + 1) * CELL / 2 };
  return lv;
}
function isSolid(st, c, r) {
  const lv = st.lv;
  if (c < 0 || r < 0 || c >= lv.cols || r >= lv.rows) return true;
  const ch = lv.grid[r][c];
  if (ch === '#') return true;
  if (DOOR_CH.includes(ch)) return !st.doorOpen[ch.toLowerCase()];
  return false;
}
const curAt = (st, x, y) => st.lv.cur.get(Math.floor(y / CELL) * st.lv.cols + Math.floor(x / CELL)) || null;
function los(st, x0, y0, x1, y1) { const d = dist(x0, y0, x1, y1), n = Math.ceil(d / 14); for (let i = 1; i < n; i++) { const u = i / n; if (solidAt(st, lerp(x0, x1, u), lerp(y0, y1, u))) return false; } return true; }
const rockAdj = (st, c, r) => isSolid(st, c + 1, r) || isSolid(st, c - 1, r) || isSolid(st, c, r + 1) || isSolid(st, c, r - 1);
const solidAt = (st, x, y) => isSolid(st, Math.floor(x / CELL), Math.floor(y / CELL));

function collide(st, ent, radius) {
  let nx = 0, ny = 0, hit = false;
  for (let pass = 0; pass < 2; pass++) {
    const c0 = Math.floor(ent.x / CELL), r0 = Math.floor(ent.y / CELL);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const cc = c0 + dc, rr = r0 + dr;
      if (!isSolid(st, cc, rr)) continue;
      const rx = cc * CELL, ry = rr * CELL;
      const px = clamp(ent.x, rx, rx + CELL), py = clamp(ent.y, ry, ry + CELL);
      let dx = ent.x - px, dy = ent.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= radius * radius) continue;
      hit = true;
      if (d2 < 1e-6) {
        const l = ent.x - rx, rgt = rx + CELL - ent.x, t = ent.y - ry, b = ry + CELL - ent.y, m = Math.min(l, rgt, t, b);
        if (m === l) { ent.x = rx - radius; nx -= 1; } else if (m === rgt) { ent.x = rx + CELL + radius; nx += 1; }
        else if (m === t) { ent.y = ry - radius; ny -= 1; } else { ent.y = ry + CELL + radius; ny += 1; }
      } else {
        const d = Math.sqrt(d2), push = radius - d; dx /= d; dy /= d;
        ent.x += dx * push; ent.y += dy * push; nx += dx; ny += dy;
      }
    }
  }
  if (!hit) return null;
  const n = Math.hypot(nx, ny) || 1; return { nx: nx / n, ny: ny / n };
}

/* ------------------------------------------------------------------ simulation (host) */
function newState(idx, keepCrew, keep) {
  const lv = parseLevel(idx);
  keep = keep || {};
  const st = {
    idx, lv, phase: 'play', time: 0, completeT: 0, introT: 3.2, nextId: 1,
    ship: { x: lv.start.x, y: lv.start.y, vx: 0, vy: 0, a: -Math.PI / 2, shieldA: -Math.PI / 2, lan: [{ a: -Math.PI / 2, cool: 0 }, { a: Math.PI / 2, cool: 0 }], light: LIGHT_MAX, inv: 2, regen: 0, mass: 0, dash: 0, dashCool: 0, chaffT: 0, slimeT: 0 },
    gems: keep.gems ? keep.gems.map(g => g ? { k: g.k, tier: g.tier, mix: g.mix ? Object.assign({}, g.mix) : undefined } : null) : [null, null, null, null], hold: keep.hold ? keep.hold.slice() : [],
    drops: [], chunks: [], slime: [], webs: [], torches: [], gemTaken: lv.gems.map(() => false),
    crew: keepCrew || [{ st: 0, travel: 0 }, { st: 1, travel: 0 }],
    bullets: [], blobs: [], enemies: [], queue: [],
    ff: lv.fireflies.map((f, i) => ({ id: i, x: f.x, y: f.y, st: 0, ph: Math.random() * TAU, by: -1, heart: !!f.heart })).concat(lv.cages.map((c, i) => ({ id: 100 + i, x: c.x, y: c.y, st: 3, ph: Math.random() * TAU, by: -1, cage: i }))),
    cages: lv.cages.map(() => ({ hp: 6, open: false })), moss: lv.moss.map(() => 0), spores: lv.spores.map(() => false),
    cps: lv.checkpoints.map(() => false), cp: { x: lv.start.x, y: lv.start.y },
    waves: lv.waves.map(() => false), beacon: lv.beacons.map(() => 0), latch: {}, doorOpen: Object.fromEntries(DOOR_GROUPS.map(g => [g, false])),
    bossSpawned: false, bossDead: !lv.boss, arena: null, arenaClosed: false, nestOpen: false, dim: lv.dim, dark1: false, said: {}, cues: [], scene: [], sceneT: 0, calm: null,
    ambientT: 8, shake: 0, hurtT: 0, events: [],
    stats: { hurt: 0, dark: 0, swaps: 0, kills: 0, dashes: 0, time: 0 }, log: keep.log ? JSON.parse(JSON.stringify(keep.log)) : {},
  };
  if (lv.dim) st.ship.light = 2;
  cueStory(st, 'start');
  lv.lurkers.forEach(l => { const e = spawnEnemy(st, 'lurker', l.x, l.y); e.mode = 'hide'; e.cool = 1; });
  lv.statics.forEach(sd => { const e = spawnEnemy(st, sd.type, sd.x, sd.y); e.husky = !!sd.husky; e.mode = sd.type === 'carapace' || sd.type === 'brood' ? 'sleep' : sd.type === 'siphon' ? 'closed' : ''; e.cool = sd.type === 'siphon' ? 4 : rnd(1, 2); e.face = -Math.PI / 2; });
  if (keep.resume && keep.resume.idx === idx && keep.resume.lay === LAYOUT) {
    const r = keep.resume; if ((r.ff || []).some(Boolean) || (r.cps || []).some(Boolean)) st.cues.length = 0;   // picking a sea back up: the opening conversation has been had
    (r.cps || []).forEach((b, i) => { if (b && lv.checkpoints[i]) { st.cps[i] = true; st.cp = { x: lv.checkpoints[i].x, y: lv.checkpoints[i].y }; } });
    st.ship.x = st.cp.x; st.ship.y = st.cp.y;
    (r.ff || []).forEach((b, i) => { if (b && st.ff[i]) { st.ff[i].st = 1; st.ff[i].x = st.ship.x; st.ff[i].y = st.ship.y; } });
    (r.waves || []).forEach((b, i) => { if (b) st.waves[i] = true; });
    (r.beacon || []).forEach((v, i) => { if (i < st.beacon.length) st.beacon[i] = v; });
    if (r.doorOpen) st.doorOpen = Object.assign(st.doorOpen, r.doorOpen);
    if (r.latch) st.latch = Object.assign({}, r.latch);
    (r.gemTaken || []).forEach((b, i) => { if (b) st.gemTaken[i] = true; });
    (r.cages || []).forEach((b, i) => { if (b && st.cages[i]) { st.cages[i].open = true; st.cages[i].hp = 0; const f = st.ff.find(z => z.cage === i); if (f && f.st === 3) f.st = 0; } });
  }
  return st;
}
function shieldArc(st) {
  const g = st.gems[3];
  if (!g || (g.k !== 'mire' && g.k !== 'gut')) return SHIELD_ARC;
  const base = Math.min(SHIELD_ARC * 1.3, SHIELD_ARC * (.82 + .1 * (gTier(g) - 1)) + st.ship.mass * SHIELD_ARC * .4);
  const pod = st.ship.pod; return base * (1 - .25 * (pod ? pod.len : 0));
}
function podReach(st) { const g = st.gems[3]; return g ? 80 + 30 * gTier(g) + st.ship.mass * 50 : 0; }
// a gem that comes back out of a station goes to the hold, or into the water beside the ship if the hold is full
function dropGem(st, k) { const i = st.hold.indexOf(k); if (i < 0) return false; st.hold.splice(i, 1); st.events.push({ e: 'drop', k }); return true; }
function giveBack(st, k) { if (st.hold.length < HOLD_MAX) st.hold.push(k); else st.drops.push({ id: st.nextId++, x: st.ship.x + rnd(-30, 30), y: st.ship.y + rnd(-30, 30), k, t: 0 }); }
function fitGem(st, k, s) {
  const i = st.hold.indexOf(k); if (i < 0 || s < 0 || s > 3) return false;
  const cur = st.gems[s]; let next;
  if (!cur) next = { k, tier: 1 };
  else if (!cur.mix) {
    if (cur.k === k) { if (cur.tier >= 3) { st.events.push({ e: 'toast', m: `${GEMS[k].name} is already at full strength there` }); return false; } next = { k, tier: cur.tier + 1 }; }
    else {
      const cid = comboFor(s, cur.k, k); st.hold.splice(i, 1);
      if (cur.tier >= 3) { giveBack(st, cur.k); next = { k: cid, tier: 3, mix: { [cur.k]: 2, [k]: 1 } }; }   // one of the three makes room
      else next = { k: cid, tier: cur.tier + 1, mix: { [cur.k]: cur.tier, [k]: 1 } };
      st.gems[s] = next; if (s === 3) st.ship.mass = 0;
      st.events.push({ e: 'fit', k: cid, s, tier: next.tier, combo: true, x: st.ship.x, y: st.ship.y }); return true;
    }
  } else {
    if (cur.mix[k]) { if (cur.tier >= 3) { st.events.push({ e: 'toast', m: `The ${GEMS[cur.k].name} is already at full strength there` }); return false; } const mix = Object.assign({}, cur.mix); mix[k]++; next = { k: cur.k, tier: cur.tier + 1, mix }; }
    else {
      // a third kind: the kind with more gems in the station comes out to make way
      const ks = Object.keys(cur.mix), out = cur.mix[ks[0]] >= cur.mix[ks[1]] ? ks[0] : ks[1], keep = out === ks[0] ? ks[1] : ks[0];
      st.hold.splice(i, 1); for (let z = 0; z < cur.mix[out]; z++) giveBack(st, out);
      const cid = comboFor(s, keep, k); next = { k: cid, tier: cur.mix[keep] + 1, mix: { [keep]: cur.mix[keep], [k]: 1 } };
      st.gems[s] = next; if (s === 3) st.ship.mass = 0;
      st.events.push({ e: 'fit', k: cid, s, tier: next.tier, combo: true, x: st.ship.x, y: st.ship.y }); return true;
    }
  }
  st.hold.splice(i, 1); st.gems[s] = next;
  if (s === 3) st.ship.mass = 0;
  st.events.push({ e: 'fit', k: next.k, s, tier: next.tier, combo: !!next.mix, x: st.ship.x, y: st.ship.y });
  return true;
}
function unfitGem(st, s, k) {
  const g = st.gems[s]; if (!g || s < 0 || s > 3) return false;
  if (st.hold.length >= HOLD_MAX) { st.events.push({ e: 'toast', m: 'The hold is full — fit something first' }); return false; }
  if (!g.mix) { if (g.k !== k) return false; g.tier--; if (g.tier <= 0) st.gems[s] = null; }
  else {
    if (!g.mix[k]) return false; g.mix[k]--; g.tier--;
    if (g.mix[k] <= 0) { const other = Object.keys(g.mix).find(z => z !== k); st.gems[s] = { k: other, tier: g.mix[other] }; }
  }
  st.hold.push(k); if (s === 3) st.ship.mass = 0;
  st.events.push({ e: 'unfit', k, s }); return true;
}
function igniteSlime(st, sl, ct) { if (!sl.nap || sl.lit) return; sl.lit = true; sl.life = sl.life0 = 1.5 + .2 * (ct || 1); sl.dps = 4 + 2 * (ct || 1); sl.spread = .09; sl.r = sl.r * 1.3; st.events.push({ e: 'ignite', x: sl.x, y: sl.y }); }
function igniteNear(st, x, y, extra, ct) { for (const sl of st.slime) if (sl.nap && !sl.lit && dist(sl.x, sl.y, x, y) < sl.r + (extra || 0)) igniteSlime(st, sl, ct); }
function damageEnemy(st, e, dmg, x, y) {
  if (e.mode === 'hide' || e.hp <= 0 || e.heart || e.lurk || e.sink > .5) return;   // nothing hurts an open heart, a guardian still sunk in the nest, or one gone under
  if ((e.type === 'carapace' || e.variant === 'king') && e.crack <= 0) dmg *= .12;          // armoured until a blocked charge cracks it
  if ((e.type === 'siphon' || e.variant === 'mother') && e.mode !== 'open') dmg *= .25;       // tough while the maw is shut
  if (e.type === 'spore' && e.mode === 'bloom') return;            // too late once it has bloomed
  if (e.type === 'boss' && e.exposed > 0) dmg *= 3;
  if (e.stuck > 0) dmg *= e.type === 'boss' ? 1.25 : 1.8;                         // wrapped in web: everything bites deeper
  if (e.type === 'boss' && e.roar > 0) dmg *= .1;                                 // roaring: nothing much gets through
  e.hp -= dmg; e.flash = .14;
  if (e.type === 'magpie' && e.mode !== 'flee') { e.mode = 'flee'; e.fleeT = 1.2; }
  st.events.push({ e: 'spark', x: x === undefined ? e.x : x, y: y === undefined ? e.y : y });
}

function spawnEnemy(st, type, x, y) {
  const t = ETYPES[type];
  const e = { id: st.nextId++, type, x, y, vx: 0, vy: 0, hp: t.hp, r: t.r, flash: 0, stun: 0, t: Math.random() * TAU, cool: rnd(1, 2.5), wob: Math.random() * TAU, sx: x, sy: y, mode: '', mouth: 0, slow: 0, burn: 0, eng: 0, crack: 0, face: 0, v: 0, exposed: 0 };
  st.enemies.push(e); return e;
}
// somewhere for a guardian to come back up: near the ship, clear of the bark, in sight of it, inside the ring
function bossSpot(st, e, ang, R) {
  const sh = st.ship, A = st.arena && st.arenaClosed ? st.arena : null, q = e.r * .8;
  for (let k = 0; k < 16; k++) {
    const a = ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .42, rr = R * (k < 9 ? 1 : .72), x = sh.x + Math.cos(a) * rr, y = sh.y + Math.sin(a) * rr;
    if (A && dist(x, y, A.x, A.y) > A.r - e.r) continue;
    if (solidAt(st, x, y) || solidAt(st, x + q, y) || solidAt(st, x - q, y) || solidAt(st, x, y + q) || solidAt(st, x, y - q)) continue;
    if (!los(st, x, y, sh.x, sh.y)) continue;
    return [x, y];
  }
  return null;
}
function spawnRing(st, type, n, delay) { for (let i = 0; i < n; i++) st.queue.push({ type, t: delay * i }); }
// the guardian rises at the nest and waits there, half-sunk and untouchable, until the ship comes into the ring
function riseBoss(st) {
  const { lv } = st, kind = lv.bossKind, D = BOSS_DEF[kind];
  const e = spawnEnemy(st, 'boss', lv.boss.x, lv.boss.y); e.variant = kind; e.r = D.r; e.hp = D.hp; e.lurk = true; e.phase = 1; if (kind === 'mother') { e.mode = 'closed'; e.cool = 3; }
  st.arena = { x: lv.boss.x, y: lv.boss.y - 90, r: 720, ex: lv.boss.x, ey: lv.boss.y + 900 }; st.arenaClosed = false;
  return e;
}
function pickSpawnPoint(st, minD = 500, maxD = 820) {
  const { ship, lv } = st; let best = null;
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * TAU, d = rnd(minD, maxD), p = [ship.x + Math.cos(a) * d, ship.y + Math.sin(a) * d];
    if (p[0] < CELL || p[1] < CELL || p[0] > lv.W - CELL || p[1] > lv.H - CELL) continue;
    if (solidAt(st, p[0], p[1]) || solidAt(st, p[0] + 30, p[1]) || solidAt(st, p[0] - 30, p[1]) || solidAt(st, p[0], p[1] + 30) || solidAt(st, p[0], p[1] - 30)) continue;
    return p;
  }
  for (let i = 0; i < 40; i++) {
    const p = lv.open[Math.floor(Math.random() * lv.open.length)];
    if (solidAt(st, p[0], p[1])) continue;
    const d = dist(p[0], p[1], ship.x, ship.y);
    if (d > minD && d < maxD) return p;
    if (d > minD * .8 && (!best || Math.abs(d - (minD + maxD) / 2) < Math.abs(best.d - (minD + maxD) / 2))) best = { p, d };
  }
  return best ? best.p : null;
}
// Steer an enemy toward a point, returning a unit-ish direction. Avoids walls a little by probing ahead.
function seek(st, e, tx, ty) {
  let dx = tx - e.x, dy = ty - e.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  const ax = e.x + dx * (e.r + 40), ay = e.y + dy * (e.r + 40);
  if (solidAt(st, ax, ay)) { // slide along the wall: try the two perpendiculars
    const l = [-dy, dx], r = [dy, -dx];
    const lf = !solidAt(st, e.x + l[0] * (e.r + 40), e.y + l[1] * (e.r + 40)), rf = !solidAt(st, e.x + r[0] * (e.r + 40), e.y + r[1] * (e.r + 40));
    if (lf && (!rf || (e.id % 2))) return { x: l[0] * .9 + dx * .3, y: l[1] * .9 + dy * .3 };
    if (rf) return { x: r[0] * .9 + dx * .3, y: r[1] * .9 + dy * .3 };
  }
  return { x: dx, y: dy };
}
function addWeb(st, x, y, ct) { if (solidAt(st, x, y)) return; st.webs.push({ id: st.nextId++, x, y, life: 7 + 2.5 * (ct || 1), life0: 7 + 2.5 * (ct || 1), ct: ct || 1 }); if (st.webs.length > 14) st.webs.shift(); st.events.push({ e: 'web', x, y }); }
function addTorch(st, x, y, ct) { st.torches.push({ id: st.nextId++, x, y, life: 5 + 2 * (ct || 1), life0: 5 + 2 * (ct || 1) }); if (st.torches.length > 5) st.torches.shift(); st.events.push({ e: 'torch', x, y }); }
function flakShards(st, b, x, y) {
  const a0 = Math.atan2(b.vy, b.vx), n = 5 + 2 * (b.tier || 1);
  for (let i = 0; i < n; i++) { const a = a0 + (i - (n - 1) / 2) * (1.1 / (n - 1)) + rnd(-.05, .05); st.bullets.push({ id: st.nextId++, x, y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, life: .3 + .05 * (b.tier || 1), a, k: 'shard', tier: b.tier, dmg: .7 }); }
  st.events.push({ e: 'burst', x, y, r: 30 });
}
// the lure: shadows nearby go for a flare lantern or a wall torch instead of the ship
function lureFor(st, e) {
  let best = null, bd = 330;
  st.torches.forEach(tc => { const d = dist(tc.x, tc.y, e.x, e.y); if (d < bd) { bd = d; best = tc; } });
  st.enemies.forEach(o => { if (o !== e && o.flare > 0) { const d = dist(o.x, o.y, e.x, e.y); if (d < bd) { bd = d; best = o; } } });
  return best;
}
function lightNear(st, x, y, R) { return st.torches.some(tc => dist(tc.x, tc.y, x, y) < R) || st.enemies.some(o => o.flare > 0 && dist(o.x, o.y, x, y) < R); }
/* ------------------------------------------------------------------ the story */
// Three voices on the radio: the Keeper of the last lighthouse, Pip the first firefly who rides in the lantern, and the Dark.
const SCRIPT = {
  // Sea 1: the Shallows
  w1a: ['keeper', "Lantern Ship, this is the Keeper. I can see your light from the dock. Good."],
  w1b: ['pip', "Pip here, riding the lantern. The other fireflies hid in the caves when the Dark came."],
  w1c: ['keeper', "Five caves open off this field. Bring every firefly to the nest, and the nest will carry you deeper."],
  w1d: ['wren', "It's a very small ship, Keeper."], w1e: ['keeper', "Every light starts small. Fly."],
  f1: ['pip', "There's one! Hold still… got her. Robin, keep us steady. She's shaking."],
  half: ['keeper', "Half of them aboard. The Dark knows you're here now. Let it watch."],
  all1: ['keeper', "That's every firefly in the Shallows. Go to the nest. Something is waiting there."],
  boss_queen: ['pip', "The Hollow Mother! The Dark hollowed her out. Her brood is coming out of the goo!"],
  queenp2: ['keeper', "She's hurt, and she's calling her hunters. Stay close to each other."],
  dead_queen: ['keeper', "She isn't dead, loves. She's waking up. You lit her."], dead_queen2: ['pip', "The nest is open! Fly home!"],
  gate_again: ['keeper', "The roots threw you out, and the guardian is whole again. Breathe. Then go back in together."],
  dark_first: ['keeper', "The lantern went out. You're back at the last crystal. Breathe, both of you. Then go again."],
  nest: ['keeper', "The nest is open. Fly home, both of you."],
  // Sea 2: the Warrens
  w2a: ['keeper', "The Warrens. Tight tunnels, barnacles on the bark, doors that shut behind you. Stay close to each other."],
  w2b: ['dark', "Two small lights in my halls. Come deeper. There is room."],
  w2c: ['wren', "Did you hear that?"], w2d: ['keeper', "I heard it. It wants you frightened. Fly anyway."], w2e: ['pip', "I wasn't frightened. That was a brave noise."],
  f2: ['pip', "Got one. She says the big one down here has a shell like a mountain and a temper like a wasp."],
  all2: ['keeper', "That's all of them. The Shell King waits at the nest. In forty years I have not once seen him in a good mood."],
  boss_king: ['pip', "That's him. That's the mountain. And there's the temper."],
  king_crack: ['pip', "The shell split! He looks so surprised!"],
  king_burrow: ['pip', "He's gone under! I don't like not seeing him!"],
  kingp2: ['pip', "He's calling hunters! That's cheating! Kings cheat!"],
  dead_king: ['keeper', "The shell's open and he's blinking at you. That took both of you."], dead_king2: ['robin', "Everything does."],
  // Sea 3: Undertow
  w3a: ['keeper', "Undertow. The currents carry you where they like. Lean into them. Don't fight them."],
  w3b: ['pip', "There's a hum in the water. Like something singing under us. Badly."],
  w3c: ['dark', "The Siren Mother keeps my gate. Sing with her, little lights."],
  f3: ['pip', "One more aboard. She won't stop staring at the deep water."],
  all3: ['keeper', "Every firefly. The Siren Mother waits at the nest. Don't let her sing you to sleep."],
  boss_mother: ['pip', "She's pulling us in! And she's still singing! Still badly!"],
  motherp2: ['keeper', "She's tiring, loves. You're nearly through."],
  theft1: ['pip', "She's down! Keeper, we did it, the gate's open—"],
  theft2: ['dark', "Thank you. You gathered them so neatly."],
  theft3: ['pip', "It's got me. Keeper, it's got all of us—"],
  theft4: ['dark', "Keep your little ember. Come and find them in the Night Sea. If you can see."],
  theft5: ['keeper', "Lantern Ship? Robin? Wren? Answer me."],
  theft6: ['keeper', "Two lights left. Then two lights will do. Get up, my loves."],
  // Sea 4: the Night Sea
  w4a: ['keeper', "I can hardly see your lamp from here. It took the fireflies, and most of your light with them."],
  w4b: ['keeper', "The lantern isn't the light. You two are. Shoot the cages open, find the glow moss, keep moving."],
  w4c: ['dark', "So dim. So brave. Come closer. I will keep you warm."],
  f4: ['pip', "Is that you? I knew you'd come. The others are in cages all over this sea. Rubbish cages. I've been heckling."],
  all4: ['keeper', "That's all of them back aboard. And it's waiting at the nest. It came for them."],
  boss_dark: ['dark', "Mine. You carried them for me."],
  darkp2: ['keeper', "It's rearing up. It's frightened of you. Good."],
  flee1: ['dark', "Not yet. Not here."], flee2: ['pip', "It's running! And look, the lantern—"],
  flee3: ['keeper', "Your light's back. And now you know where it lives. Go and wake it."],
  // Sea 5: the Heartwood
  w5a: ['keeper', "The Heartwood. Every shadow it ever made is in there. So is someone I need you to bring home."],
  w5b: ['pip', "I'm not scared."], w5c: ['pip', "I'm a bit scared."], w5d: ['keeper', "Good. Scared and still flying is what brave is."],
  f5: ['pip', "She was hiding right in its halls. Brave little thing. Or lost. Brave sounds better."],
  all5: ['dark', "Enough. Come to me, lanterns. We finish where it began."],
  boss_dark2: ['keeper', "This is it, my loves. Whatever you do in there, do it together."],
  dark2p2: ['dark', "You cannot block forever."], dark2p2b: ['robin', "Watch us."],
  dark2p3: ['keeper', "It's throwing everything it has. Mines, spores, all of it. Hold on. It's almost spent."],
  heart1: ['keeper', "Stop shooting. Stop. Look. There's a heart in there, and it's one of ours."],
  heart2: ['wick', "…Linnet?"],
  heart3: ['keeper', "Carry the lantern in. One of you flies, one keeps the wind off. That's all it ever took."],
  win1: ['pip', "Is it gone?"], win2: ['keeper', "Look up."], win3: ['pip', "The lights! Keeper, the lights are coming back on!"],
  win4: ['wick', "Linnet. I'm sorry. I thought I could do it alone."], win5: ['keeper', "I know, you daft old bird. Come home."],
};
const WHO = window.CAST;   // see cast.js: who everyone is, and their faces
// Two ways to talk. say() is an aside: a subtitle in the corner while the game carries on. scene() is a conversation: the sea holds still until the line is tapped on.
function say(st, id, once) { if (!SCRIPT[id]) return; if (st.said[id]) return; st.said[id] = 1; st.events.push({ e: 'say', id }); }
function scene(st, ids) { ids.forEach(id => { if (!SCRIPT[id] || st.said[id]) return; st.said[id] = 1; if (!st.scene.length) st.sceneT = 0; st.scene.push(id); }); }
function sceneNext(st, id) { if (!st.scene.length || (id && st.scene[0] !== id)) return; st.scene.shift(); st.sceneT = 0; }
function sceneSkip(st, id) { if (!st.scene.length || (id && st.scene[0] !== id)) return; st.scene.length = 0; st.sceneT = 0; }   // the whole conversation, not just this line
const sceneHold = id => 6 + SCRIPT[id][1].length * .09;   // nobody tapped: it moves on by itself, slowly
function cue(st, lines) { let t = 0; lines.forEach(([dt, id]) => { t += dt; st.cues.push({ t, id }); }); }   // an id is an aside, a list of ids is a scene
function runCues(st, dt) { for (let i = st.cues.length - 1; i >= 0; i--) { st.cues[i].t -= dt; if (st.cues[i].t <= 0) { const id = st.cues[i].id; st.cues.splice(i, 1); if (Array.isArray(id)) scene(st, id); else say(st, id); } } }
function cueStory(st, when) {
  const w = st.idx + 1, k = st.lv.bossKind;
  if (when === 'start') {
    cue(st, [[3.7, { 1: ['w1a', 'w1b', 'w1c', 'w1d', 'w1e'], 2: ['w2a', 'w2b', 'w2c', 'w2d', 'w2e'], 3: ['w3a', 'w3b', 'w3c'], 4: ['w4a', 'w4b', 'w4c'], 5: ['w5a', 'w5b', 'w5c', 'w5d'] }[w] || []]]);
  }
  if (when === 'boss') cue(st, [[1.2, 'boss_' + k]]);
  if (when === 'bossdead') cue(st, [[1.2, ['dead_' + k, 'dead_' + k + '2']]]);
  if (when === 'theft') cue(st, [[.6, ['theft1', 'theft2']], [4.2, ['theft3', 'theft4']], [4.4, ['theft5', 'theft6']]]);
  if (when === 'flee') cue(st, [[.5, ['flee1']], [2.6, ['flee2', 'flee3']]]);
  if (when === 'heart') cue(st, [[1.7, ['heart1', 'heart2', 'heart3']]]);
  if (when === 'victory') cue(st, [[1, ['win1', 'win2']], [3.5, ['win3']], [4, ['win4', 'win5']]]);
}
// a guardian crosses into a new phase: it roars, shrugs the ship off, and for a breath nothing hurts it
function bossPhase(st, e) {
  const D = BOSS_DEF[e.variant] || BOSS_DEF.dark, final = e.variant === 'dark2', f = e.hp / D.hp;
  const ph = final && f < .3 ? 3 : f < (final ? .62 : .5) ? 2 : 1;
  if (ph <= (e.phase || 1)) return false;
  e.phase = ph; e.roar = 1.1; e.exposed = 0; e.tele = 0; if (e.mode === 'charge' || e.mode === 'windup') { e.mode = ''; e.lungeT = 0; }
  st.shake = Math.max(st.shake, .9); st.events.push({ e: 'phase', variant: e.variant, p: ph, x: e.x, y: e.y });
  const sh = st.ship, d = dist(e.x, e.y, sh.x, sh.y) || 1; sh.vx += (sh.x - e.x) / d * 240; sh.vy += (sh.y - e.y) / d * 240;
  return true;
}
function burst(st, x, y, R, dmg, except) {
  st.enemies.forEach(e => { if (e !== except && e.mode !== 'hide' && dist(e.x, e.y, x, y) < R + e.r) { damageEnemy(st, e, dmg, e.x, e.y); e.burn = Math.max(e.burn, .8); } });
  st.events.push({ e: 'burst', x, y, r: R });
}
function hurtShip(st, ax, ay, knock, force) {
  const ship = st.ship;
  if (ship.inv > 0 && !force) return;
  ship.light--; ship.inv = INVUL; ship.regen = 0; st.shake = .6; st.hurtT = .5; st.stats.hurt++; st.events.push({ e: 'hurt', x: ship.x, y: ship.y });
  ship.vx += ax * -knock; ship.vy += ay * -knock;
}

function step(st, inputs, dt) {
  if (st.scene.length) return null;   // someone is talking: the sea holds still
  st.time += dt;
  st.introT = Math.max(0, st.introT - dt);
  st.shake = Math.max(0, st.shake - dt * 2.5);
  st.hurtT = Math.max(0, st.hurtT - dt);
  runCues(st, dt);
  if (st.phase === 'complete' || st.phase === 'theft' || st.phase === 'victory') { st.completeT -= dt; if (st.phase === 'theft' && st.completeT < 12 && !st.said.theftblow) { st.said.theftblow = 1; st.ship.light = 1; st.shake = 1; st.events.push({ e: 'theftblow' }); } return st.completeT <= 0 ? 'next' : null; }
  if (st.phase !== 'play') return null;
  const { ship, lv } = st;
  ship.inv = Math.max(0, ship.inv - dt);

  /* crew at stations */
  let helmHeld = false;
  st.crew.forEach((cm, i) => {
    cm.travel = Math.max(0, cm.travel - dt);
    if (cm.st < 0 || cm.travel > 0) return;
    const inp = inputs[i] || ZERO, mag = Math.min(1, Math.hypot(inp.x, inp.y));
    if (cm.st === 0) {
      const hg = st.gems[0], hT = gTier(hg), dasher = hg && (hg.k === 'ember' || hg.k === 'comet' || hg.k === 'phoenix'), P = helmProfile(hg);
      if (mag > .02) {
        helmHeld = true;
        const top = SHIP_MAX * P.top;
        const want = mag * top, m0 = Math.hypot(inp.x, inp.y), ux = inp.x / m0, uy = inp.y / m0;
        const k = Math.min(1, dt * P.resp);
        if (ship.dash <= 0) { ship.vx = lerp(ship.vx, ux * want, k); ship.vy = lerp(ship.vy, uy * want, k); }
      }
      // the dash: asked for with a tap of its own, in the direction of the push (or dead ahead with the stick at rest). Never by reaching
      if (dasher && inp.d && ship.dashCool <= 0 && ship.dash <= 0) {
        const m0 = Math.hypot(inp.x, inp.y), ux = mag > .2 ? inp.x / m0 : Math.cos(ship.a), uy = mag > .2 ? inp.y / m0 : Math.sin(ship.a);
        ship.dash = DASH_T; ship.dashCool = dashCooldown(hg); ship.vx = ux * DASH_SPEED; ship.vy = uy * DASH_SPEED; ship.inv = Math.max(ship.inv, DASH_T + .1);
        st.stats.dashes++; st.events.push({ e: 'dash', x: ship.x, y: ship.y });
      }
    } else if (cm.st === 1 || cm.st === 2) {
      const L = ship.lan[cm.st - 1];
      if (mag > .15 || inp.h) {
        const centre = cm.st === 1 ? ship.a : ship.a + Math.PI;
        let want = mag > .15 ? Math.atan2(inp.y, inp.x) : L.a;
        const off = adiff(want, centre);
        if (Math.abs(off) > LANTERN_ARC / 2) want = centre + Math.sign(off) * LANTERN_ARC / 2;
        L.a = lerpAngle(L.a, want, Math.min(1, dt * 14));
        L.cool -= dt;
        if (L.cool <= 0) {
          const g = st.gems[cm.st], k = g ? g.k : '', tier = gTier(g);
          L.cool = k === 'metal' ? .24 : k === 'ember' ? .44 : k === 'mire' ? .17 : k === 'net' ? .22 : k === 'flare' ? .75 : k === 'flak' ? .5 : FIRE_INTERVAL;
          const [sx, sy] = ST_POS[cm.st], ca = Math.cos(ship.a), sa = Math.sin(ship.a);
          const bx = ship.x + sx * ca - sy * sa, by = ship.y + sx * sa + sy * ca;
          const shot = (a, sp, life, extra) => st.bullets.push(Object.assign({ id: st.nextId++, x: bx, y: by, vx: Math.cos(a) * sp + ship.vx * .3, vy: Math.sin(a) * sp + ship.vy * .3, life, a, k, tier, dmg: 1 }, extra));
          if (k === 'metal') { const n = 3 + tier; for (let i = 0; i < n; i++) shot(L.a + (i - (n - 1) / 2) * .17 + rnd(-.04, .04), 430, .28 + .05 * tier); }
          else if (k === 'ember') shot(L.a, 390, 1.0, { dmg: 2 });
          else if (k === 'mire') shot(L.a, 390, .9);
          else if (k === 'net') shot(L.a + rnd(-.06, .06), 380, .85, { dmg: .8 });
          else if (k === 'flare') shot(L.a, 260, 1.5, { dmg: 1 });
          else if (k === 'flak') shot(L.a, 390, 1.0, { dmg: 1.5 });
          else shot(L.a, BULLET_SPEED, BULLET_LIFE);
          st.events.push({ e: 'shoot', k });
        }
      }
    } else if (cm.st === 3 && mag > .15) {
      const want = Math.atan2(inp.y, inp.x), d = adiff(want, ship.shieldA);
      ship.shieldA = norm(ship.shieldA + clamp(d, -SHIELD_TURN * dt, SHIELD_TURN * dt));
    }
  });

  /* ship motion */
  ship.dash = Math.max(0, ship.dash - dt); ship.dashCool = Math.max(0, ship.dashCool - dt);
  const HP = helmProfile(st.gems[0]);
  if (!helmHeld && ship.dash <= 0) { const drag = Math.exp(-HP.drag * dt); ship.vx *= drag; ship.vy *= drag; }
  const sp = Math.hypot(ship.vx, ship.vy);
  const cap = ship.dash > 0 ? DASH_SPEED : SHIP_MAX * Math.max(1.35, HP.top * 1.05);
  if (sp > cap) { ship.vx *= cap / sp; ship.vy *= cap / sp; }
  {
    const hg = st.gems[0], hT = gTier(hg), hk = hg ? hg.k : '';
    if ((hk === 'metal' || hk === 'caltrops') && sp > 60) { ship.chaffT -= dt; if (ship.chaffT <= 0) { ship.chaffT = (hk === 'caltrops' ? .9 : 1.1) / hT; const a = Math.atan2(ship.vy, ship.vx) + Math.PI; st.chunks.push({ id: st.nextId++, x: ship.x + Math.cos(a) * 34, y: ship.y + Math.sin(a) * 34, vx: Math.cos(a + rnd(-.5, .5)) * 40, vy: Math.sin(a + rnd(-.5, .5)) * 40, life: hk === 'caltrops' ? 9 : 6 + 2 * hT, dmg: hk === 'caltrops' ? .5 : hT >= 3 ? 3 : 2, barb: hk === 'caltrops' ? hT : 0 }); if (st.chunks.length > 30) st.chunks.shift(); } }
    if (hk === 'mire' && sp > 40) { ship.slimeT -= dt; if (ship.slimeT <= 0) { ship.slimeT = .16; const nap = false, L0 = 2.2 + .6 * hT; st.slime.push({ id: st.nextId++, x: ship.x - ship.vx * .08, y: ship.y - ship.vy * .08, life: L0, life0: L0, r: 24 + 3 * hT, dps: nap ? 0 : .5 + .4 * hT, nap, ct: hT }); if (st.slime.length > 40) st.slime.shift(); } }
    if (ship.dash > 0) {
      const phoenix = hk === 'phoenix', dmg = (1.5 + .5 * (hg ? hT : 1)) * (phoenix ? 1.7 : 1) * dt / DASH_T;
      st.enemies.forEach(e => {
        if (e.type === 'boss' || dist(e.x, e.y, ship.x, ship.y) >= SHIP_R + e.r + (phoenix ? 26 : 14)) return;
        const was = e.hp > 0; damageEnemy(st, e, dmg); e.burn = Math.max(e.burn, 1.5);
        // the phoenix eats what it burns: every second kill (every kill at II) relights one lantern
        if (phoenix && was && e.hp <= 0) { ship.feed = (ship.feed || 0) + 1; if (ship.feed >= 3 - Math.min(2, hT)) { ship.feed = 0; if (ship.light < LIGHT_MAX) { ship.light++; ship.regen = 0; st.events.push({ e: 'feed', x: e.x, y: e.y }); } } }
      });
      st.events.push({ e: 'trail', x: ship.x, y: ship.y });
      if (hk === 'comet') { ship.chaffT -= dt; if (ship.chaffT <= 0) { ship.chaffT = .06; st.chunks.push({ id: st.nextId++, x: ship.x - ship.vx * .03, y: ship.y - ship.vy * .03, vx: rnd(-30, 30), vy: rnd(-30, 30), life: 2.6 + .6 * hT, dmg: 1.2 + .4 * hT, hot: true }); if (st.chunks.length > 30) st.chunks.shift(); } igniteNear(st, ship.x, ship.y, 20, hT); }
    }
  }
  ship.x += ship.vx * dt; ship.y += ship.vy * dt;
  { const cu = curAt(st, ship.x, ship.y); if (cu) { ship.x += cu[0] * CUR_SPEED * dt; ship.y += cu[1] * CUR_SPEED * dt; } }
  st.enemies.forEach(e => {
    if (e.type === 'whirl' && e.hp > 0) { const d = dist(e.x, e.y, ship.x, ship.y); if (d < 250 && d > 1) { const ox = (ship.x - e.x) / d, oy = (ship.y - e.y) / d, f = 1 - d / 250; ship.x += (-oy * 150 + ox * 90) * f * dt; ship.y += (ox * 150 + oy * 90) * f * dt; } }
    if ((e.type === 'siphon' || e.variant === 'mother') && e.mode === 'open') { const d = dist(e.x, e.y, ship.x, ship.y), pull = e.variant === 'mother' ? (e.hp < BOSS_DEF.mother.hp / 2 ? 470 : 390) : 330, R = e.variant === 'mother' ? 760 : 600; if (d < R && d > 1) { ship.vx += (e.x - ship.x) / d * pull * dt; ship.vy += (e.y - ship.y) / d * pull * dt; } }
  });
  const hit = collide(st, ship, SHIP_R);
  if (hit) {
    const dot = ship.vx * hit.nx + ship.vy * hit.ny;
    if (dot < 0) {
      ship.vx -= 1.4 * dot * hit.nx; ship.vy -= 1.4 * dot * hit.ny;
      // rock does not forgive: a hard hit costs a light, a dash into a wall always does
      if (-dot > WALL_HURT || (ship.dash > 0 && -dot > 140)) { const dashing = ship.dash > 0; ship.dash = 0; if (ship.inv <= 0 || dashing) { hurtShip(st, hit.nx, hit.ny, 0, dashing); st.events.push({ e: 'wallhit', x: ship.x - hit.nx * SHIP_R, y: ship.y - hit.ny * SHIP_R }); } st.shake = Math.max(st.shake, .5); }
      else if (-dot > 120) { st.events.push({ e: 'bump' }); st.shake = Math.max(st.shake, .25); }
    }
  }
  if (sp > 25) ship.a = lerpAngle(ship.a, Math.atan2(ship.vy, ship.vx), Math.min(1, dt * 5));
  ship.regen += dt;
  if (ship.regen > REGEN_EVERY * (st.dim ? 1.7 : 1) && ship.light < LIGHT_MAX) { ship.light++; ship.regen = 0; st.events.push({ e: 'regen' }); }

  /* bullets */
  for (let i = st.bullets.length - 1; i >= 0; i--) {
    const b = st.bullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.k === 'ember' || b.k === 'flak' || b.k === 'flare') igniteNear(st, b.x, b.y, 4, b.tier);
    if (b.life <= 0 || solidAt(st, b.x, b.y)) {
      const px = b.x - b.vx * dt * 1.5, py = b.y - b.vy * dt * 1.5;
      if (b.life > 0) { st.events.push({ e: 'spark', x: b.x, y: b.y }); if (b.k === 'ember') burst(st, b.x, b.y, 70 + 22 * b.tier, 2, null); }
      if (b.k === 'net') addWeb(st, px, py, b.tier);
      else if (b.k === 'flare') addTorch(st, px, py, b.tier);
      else if (b.k === 'flak') flakShards(st, b, px, py);
      st.bullets.splice(i, 1); continue;
    }
    let used = false;
    for (const e of st.enemies) {
      if (e.mode === 'hide' || e.sink > .5) continue;
      if (dist(b.x, b.y, e.x, e.y) < e.r + (b.k === 'ember' ? 16 : (b.k === 'flak' || b.k === 'flare') ? 14 : b.k === 'net' ? 10 : 5)) {
        if ((e.type === 'carapace' || e.variant === 'king') && e.crack <= 0) {
          const behind = (b.vx * Math.cos(e.face) + b.vy * Math.sin(e.face)) / (Math.hypot(b.vx, b.vy) || 1) > .55;
          if (behind) { e.crack = .001; damageEnemy(st, e, (b.dmg || 1) * .8, b.x, b.y); e.crack = 0; } else st.events.push({ e: 'clank', x: b.x, y: b.y });
          used = true; break;
        }
        damageEnemy(st, e, b.dmg || 1, b.x, b.y); e.vx += b.vx * .08; e.vy += b.vy * .08;
        if (b.k === 'ember') burst(st, b.x, b.y, 70 + 22 * b.tier, 2, e);
        else if (b.k === 'net') { addWeb(st, e.x, e.y, b.tier); e.stuck = Math.max(e.stuck || 0, e.type === 'boss' ? .25 : .9); e.webT = b.tier; }
        else if (b.k === 'flare') { if (e.type === 'boss' || e.type === 'carapace' || e.type === 'siphon' || e.type === 'whirl') addTorch(st, b.x, b.y, b.tier); else { e.flare = 3.5 + b.tier; e.flareCt = b.tier; st.events.push({ e: 'lantern', x: e.x, y: e.y }); } }
        else if (b.k === 'flak') { flakShards(st, b, b.x, b.y); e.burn = Math.max(e.burn, 1); }
        else if (b.k === 'mire') { const R = 100 + 30 * b.tier; st.enemies.forEach(o => { if (o !== e && o.mode !== 'hide' && dist(o.x, o.y, e.x, e.y) < R) { o.slow = Math.max(o.slow, 2.2); if (b.tier >= 3) damageEnemy(st, o, 1); } }); e.slow = Math.max(e.slow, 2.5 + .5 * b.tier); st.events.push({ e: 'glob', x: b.x, y: b.y, r: R }); }
        used = true; break;
      }
    }
    if (!used) lv.cages.forEach((cg, k) => {
      const c = st.cages[k]; if (used || c.open || dist(b.x, b.y, cg.x, cg.y) > 30) return;
      c.hp -= (b.dmg || 1); used = true; st.events.push({ e: 'clank', x: b.x, y: b.y });
      if (c.hp <= 0) { c.open = true; const f = st.ff.find(z => z.cage === k); if (f) f.st = 0; spawnRing(st, 'hunter', lv.cageGuards, .5); st.events.push({ e: 'cage', x: cg.x, y: cg.y }); }
    });
    if (!used) lv.beacons.forEach((bc, k) => {
      if (used || (st.beacon[k] >= 1 && !bc.timed) || dist(b.x, b.y, bc.x, bc.y) > BEACON_R + 4) return;
      st.beacon[k] = Math.min(1, st.beacon[k] + ((b.k === 'ember' || b.k === 'flak' || b.k === 'flare') ? .4 : bc.timed ? .1 : b.k === 'shard' ? .03 : BEACON_HIT)); used = true; st.events.push({ e: 'spark', x: b.x, y: b.y });
      if (bc.timed) return;
      if (st.beacon[k] >= 1) {
        st.events.push({ e: 'beacon', x: bc.x, y: bc.y });
        const g = bc.g, allLit = lv.beacons.every((o, j) => o.g !== g || st.beacon[j] >= 1);
        if (allLit && !st.doorOpen[g]) { st.doorOpen[g] = true; st.events.push({ e: 'door', g }); }
      }
    });
    if (used) st.bullets.splice(i, 1);
  }

  /* enemies */
  const unsh = norm(ship.shieldA + Math.PI);   // the side the shield is not covering
  const shielded = (x, y, extra) => {
    const d = dist(x, y, ship.x, ship.y);
    return d < SHIELD_R + extra && d > SHIELD_R - 22 && Math.abs(adiff(Math.atan2(y - ship.y, x - ship.x), ship.shieldA)) < shieldArc(st) / 2;
  };
  const hunters = st.enemies.filter(e => e.type === 'hunter');
  const followers = st.ff.filter(f => f.st === 1);
  const sg = st.gems[3], sgk = sg ? sg.k : '', sgt = gTier(sg), arc = shieldArc(st);
  ship.mass = Math.max(0, ship.mass - dt * .03);
  const shipSpeed = Math.hypot(ship.vx, ship.vy);
  // metal chunks and slime
  for (let i = st.chunks.length - 1; i >= 0; i--) {
    const c = st.chunks[i]; c.life -= dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .96; c.vy *= .96;
    if (c.life <= 0 || solidAt(st, c.x, c.y)) { st.chunks.splice(i, 1); continue; }
    if (c.hot) igniteNear(st, c.x, c.y, 6, 1);
    const hit = st.enemies.find(e => e.mode !== 'hide' && e.type !== 'boss' && dist(e.x, e.y, c.x, c.y) < e.r + 8);
    if (hit) {
      damageEnemy(st, hit, c.dmg, c.x, c.y);
      if (c.barb) { hit.barb = Math.max(hit.barb || 0, 4 + 1.5 * c.barb); hit.barbCt = c.barb; }
      if (c.hot) hit.burn = Math.max(hit.burn, 1.6);
      if (c.dmg >= 3) { const a = Math.atan2(hit.y - c.y, hit.x - c.x); hit.vx += Math.cos(a) * 260; hit.vy += Math.sin(a) * 260; hit.stun = Math.max(hit.stun, .5); }
      st.events.push({ e: 'chunk', x: c.x, y: c.y }); st.chunks.splice(i, 1);
    }
  }
  for (let i = st.slime.length - 1; i >= 0; i--) {
    const sl = st.slime[i]; sl.life -= dt; if (sl.life <= 0) { st.slime.splice(i, 1); continue; }
    if (sl.lit && sl.spread > 0) { sl.spread -= dt; if (sl.spread <= 0) { sl.spread = 0; st.slime.forEach(o => { if (o.nap && !o.lit && dist(o.x, o.y, sl.x, sl.y) < 62) igniteSlime(st, o, o.ct); }); } }
  }
  for (let i = st.webs.length - 1; i >= 0; i--) { const w = st.webs[i]; w.life -= dt; if (w.life <= 0) st.webs.splice(i, 1); }
  for (let i = st.torches.length - 1; i >= 0; i--) { const tc = st.torches[i]; tc.life -= dt; if (tc.life <= 0) st.torches.splice(i, 1); }
  if (st.webs.length) {
    const W = st.webs, segD = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1, u = clamp(((px - ax) * vx + (py - ay) * vy) / L2, 0, 1); return dist(px, py, ax + vx * u, ay + vy * u); };
    st.enemies.forEach(e => {
      if (e.mode === 'hide' || e.eng > 0 || !(e.type === 'wisp' || e.type === 'hunter' || e.type === 'spitter' || e.type === 'magpie' || e.type === 'lurker' || e.type === 'brood')) return;
      for (let a = 0; a < W.length; a++) {
        if (dist(W[a].x, W[a].y, e.x, e.y) < 30 + e.r * .5) { e.stuck = Math.max(e.stuck || 0, .2); e.webT = W[a].ct; W[a].life -= dt * 1.5; break; }
        let held = false;
        for (let b = a + 1; b < W.length; b++) { if (dist(W[a].x, W[a].y, W[b].x, W[b].y) > 130) continue; if (segD(e.x, e.y, W[a].x, W[a].y, W[b].x, W[b].y) < 10 + e.r * .5) { e.stuck = Math.max(e.stuck || 0, .2); e.webT = W[a].ct; W[a].life -= dt * .8; W[b].life -= dt * .8; held = true; break; } }
        if (held) break;
      }
    });
  }
  const eatable = e => (sgk === 'mire' || sgk === 'gut') && e.mode !== 'hide' && e.hp > 0 && e.eng <= 0 && (e.type === 'wisp' || e.type === 'hunter' || (e.type === 'magpie' && sgt >= 2) || (e.type === 'spitter' && sgt >= 3));
  // the flytrap hunts: a trap on a stalk reaches out toward a shadow near the shield and drags it in, thinning the shield meanwhile
  if (sgk === 'barnacle') {
    // the Bramble: a thorned trap that patrols the shield side and bites whatever enters its strike zone
    const dr = ship.drone || (ship.drone = { x: ship.x, y: ship.y, bite: 0 });
    dr.bite = Math.max(0, dr.bite - dt);
    const ta = ship.shieldA + Math.sin(st.time * 1.7) * .55; let R = SHIELD_R + 62;
    if (solidAt(st, ship.x + Math.cos(ta) * R, ship.y + Math.sin(ta) * R)) R = SHIELD_R + 18;
    const k = Math.min(1, dt * 7); dr.x = lerp(dr.x, ship.x + Math.cos(ta) * R, k); dr.y = lerp(dr.y, ship.y + Math.sin(ta) * R, k);
    dr.z = 48 + 14 * sgt + 40 * ship.mass;
    st.enemies.forEach(e => {
      if (e.mode === 'hide' || e.hp <= 0 || e.eng > 0 || e.type === 'whirl' || (e.type === 'spore' && e.mode === 'bloom')) return;
      const d = dist(e.x, e.y, dr.x, dr.y); if (d > dr.z + e.r * .5) return;
      if (e.type === 'mine') { e.hp = 0; st.events.push({ e: 'block', x: e.x, y: e.y }); return; }
      if (dr.bite > 0) return;
      dr.bite = .42; const ax = (e.x - dr.x) / (d || 1), ay = (e.y - dr.y) / (d || 1);
      const dmg = 1.2 + .6 * sgt; damageEnemy(st, e, e.type === 'boss' ? dmg * .4 : dmg, e.x, e.y);
      if (!STATIC[e.type]) { e.vx = ax * 380; e.vy = ay * 380; e.stun = Math.max(e.stun, .4); }
      if (e.hp <= 0) ship.mass = Math.min(1, ship.mass + .2);
      st.events.push({ e: 'bite', x: e.x, y: e.y });
    });
    for (let i = st.blobs.length - 1; i >= 0; i--) { const b = st.blobs[i]; if (!b.ref && dist(b.x, b.y, dr.x, dr.y) < dr.z) { st.events.push({ e: 'block', x: b.x, y: b.y }); st.blobs.splice(i, 1); } }
  } else ship.drone = null;
  if (sgk === 'mire' || sgk === 'gut') {
    const pod = ship.pod || (ship.pod = { a: ship.shieldA, len: 0, tid: 0, cool: 0 });
    pod.cool = Math.max(0, pod.cool - dt);
    const reach = podReach(st), baseArc = Math.min(SHIELD_ARC * 1.1, SHIELD_ARC * (.38 + .12 * (sgt - 1)) + ship.mass * SHIELD_ARC * .45);
    let tgt = pod.tid ? st.enemies.find(e => e.id === pod.tid) : null;
    if (tgt && (!eatable(tgt) || dist(tgt.x, tgt.y, ship.x, ship.y) > SHIELD_R + reach + 50 || Math.abs(adiff(Math.atan2(tgt.y - ship.y, tgt.x - ship.x), ship.shieldA)) > baseArc / 2 + .3)) tgt = null;
    if (!tgt && pod.cool <= 0 && pod.len < .05) {
      let bd = 1e9;
      st.enemies.forEach(e => { if (!eatable(e)) return; const d = dist(e.x, e.y, ship.x, ship.y); if (d > SHIELD_R + reach || d >= bd) return; if (Math.abs(adiff(Math.atan2(e.y - ship.y, e.x - ship.x), ship.shieldA)) > baseArc / 2 + .12) return; bd = d; tgt = e; });
      if (tgt) { pod.tid = tgt.id; pod.a = Math.atan2(tgt.y - ship.y, tgt.x - ship.x); }
    }
    if (tgt) {
      pod.tid = tgt.id;
      pod.a = lerpAngle(pod.a, Math.atan2(tgt.y - ship.y, tgt.x - ship.x), Math.min(1, dt * 9));
      pod.len = Math.min(1, pod.len + dt * (2.6 + .5 * sgt));
      const tipx = ship.x + Math.cos(pod.a) * (SHIELD_R + pod.len * reach), tipy = ship.y + Math.sin(pod.a) * (SHIELD_R + pod.len * reach);
      if (dist(tipx, tipy, tgt.x, tgt.y) < tgt.r + 14) { tgt.eng = .001; tgt.engA = adiff(pod.a, ship.shieldA); tgt.stun = 1; st.events.push({ e: 'grab', x: tgt.x, y: tgt.y }); pod.tid = 0; pod.hold = tgt.id; pod.cool = .7; }
    } else {
      const held = pod.hold ? st.enemies.find(e => e.id === pod.hold && e.eng > 0 && e.eng < 1) : null;
      if (held) { pod.a = Math.atan2(held.y - ship.y, held.x - ship.x); pod.len = clamp((dist(held.x, held.y, ship.x, ship.y) - SHIELD_R) / Math.max(1, reach), 0, 1); }
      else { pod.hold = 0; pod.len = Math.max(0, pod.len - dt * 3.5); }
      pod.tid = 0;
    }
  } else ship.pod = null;
  for (let i = st.enemies.length - 1; i >= 0; i--) {
    const e = st.enemies[i], T = ETYPES[e.type];
    if (e.hp <= 0 && e.type === 'barnacle' && e.husky) { e.type = 'husk'; e.hp = ETYPES.husk.hp; e.cool = 7; e.mode = ''; e.husky = false; st.events.push({ e: 'pop', x: e.x, y: e.y, big: false }); st.events.push({ e: 'husk', x: e.x, y: e.y }); continue; }
    if (e.hp <= 0 && e.variant === 'dark2' && !e.heart) {
      // the last of its strength is gone, and what is left is a heart, and the heart is someone: the lantern has to be carried in
      e.heart = 1; e.hp = 1; e.mode = 'heart'; e.heartT = 0; e.exposed = 0; e.roar = 1.1; e.tele = 0; e.cool = 2.5; e.vx = e.vy = 0; st.shake = 1; st.blobs.length = 0;
      st.enemies.forEach(z => { if (z !== e && z.type !== 'hunter') z.hp = 0; });
      st.events.push({ e: 'heart', x: e.x, y: e.y }); cueStory(st, 'heart'); continue;
    }
    if (e.hp <= 0) {
      // a shadow that dies in a web snaps it: the strands whip onto everything close by
      if (e.stuck > 0 && !e.faded && e.type !== 'boss') { st.events.push({ e: 'web', x: e.x, y: e.y }); for (const o of st.enemies) { if (o === e || o.hp <= 0 || o.mode === 'hide' || o.type === 'boss' || dist(o.x, o.y, e.x, e.y) > 130 + o.r) continue; o.stuck = Math.max(o.stuck || 0, 1.1); o.webT = e.webT || 1; damageEnemy(st, o, 1); } }
      if (!e.faded) st.events.push({ e: 'pop', x: e.x, y: e.y, big: e.type === 'boss' || e.type === 'spitter' || e.type === 'lurker' || e.type === 'carapace' || e.type === 'siphon' || e.type === 'brood' || e.type === 'mine' });
      st.ff.forEach(f => { if (f.st === 2 && f.by === e.id) { f.st = 0; f.x = e.x; f.y = e.y; f.by = -1; } });
      if (!e.faded && e.type !== 'mine' && e.type !== 'husk') st.stats.kills++;
      if (e.type === 'boss') {
        st.bossDead = true; st.arenaClosed = false; st.events.push({ e: 'bossdead', variant: e.variant, x: e.x, y: e.y }); st.shake = 1;
        if (e.variant === 'mother') { st.phase = 'theft'; st.completeT = 16; finishSea(st); st.enemies.forEach(z => { if (z !== e) z.hp = 0; }); st.blobs.length = 0; cueStory(st, 'theft'); }
        else if (e.variant === 'dark2') { st.phase = 'victory'; st.completeT = 14; finishSea(st); st.enemies.forEach(z => { if (z !== e) z.hp = 0; }); st.blobs.length = 0; cueStory(st, 'victory'); }
        else cueStory(st, 'bossdead');
      }
      const ks = GEM_KINDS;
      if (e.type === 'boss') for (let k = 0; k < 1; k++) st.drops.push({ id: st.nextId++, x: e.x + rnd(-40, 40), y: e.y + rnd(-40, 40), k: ks[Math.floor(Math.random() * 3)], t: 0 });
      else if (e.type === 'spitter' && Math.random() < .08) st.drops.push({ id: st.nextId++, x: e.x, y: e.y, k: ks[Math.floor(Math.random() * 3)], t: 0 });
      st.enemies.splice(i, 1); continue;
    }
    e.flash = Math.max(0, e.flash - dt); e.stun = Math.max(0, e.stun - dt); e.t += dt; e.wob += dt; e.mouth = Math.max(0, e.mouth - dt);
    e.slow = Math.max(0, e.slow - dt); e.burn = Math.max(0, e.burn - dt);
    if (e.burn > 0 && e.mode !== 'hide') { e.hp -= dt * .9; if (Math.random() < dt * 6) st.events.push({ e: 'ember', x: e.x, y: e.y }); igniteNear(st, e.x, e.y, e.r, 1); }
    if (e.barb > 0) { e.barb -= dt; if (e.mode !== 'hide' && (e.type !== 'carapace' || e.crack > 0)) { e.hp -= (.45 + .3 * (e.barbCt || 1)) * dt; e.slow = Math.max(e.slow, .2); } }
    if (e.flare > 0) { e.flare -= dt; if (e.flare <= 0) { e.flare = 0; burst(st, e.x, e.y, 90 + 30 * (e.flareCt || 1), 2 + (e.flareCt || 1), null); st.events.push({ e: 'flareburst', x: e.x, y: e.y }); } }
    if (e.mode !== 'hide' && e.type !== 'boss') for (const sl of st.slime) { const f = sl.life / sl.life0; if (dist(sl.x, sl.y, e.x, e.y) < sl.r * (.5 + .5 * f) + e.r * .5) { e.hp -= sl.dps * (sl.lit || sl.hot ? 1 : f) * dt; e.slow = Math.max(e.slow, .2); if (sl.lit || sl.hot) e.burn = Math.max(e.burn, 1); break; } }
    const dx = ship.x - e.x, dy = ship.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    let tx = 0, ty = 0, speed = T.speed, lock = false;
    /* a guardian that cannot get at the ship does something about it. Out of sight for a few seconds, pushing at the bark and getting nowhere,
       or left far behind: the Shell King goes under the ground and comes up at the ship; the others melt into the dark and step out of it close by */
    if (e.type === 'boss' && !e.lurk && !e.heart && e.variant !== 'mother' && e.mode !== 'flee' && !(e.roar > 0)) {
      e.blind = los(st, e.x, e.y, ship.x, ship.y) ? Math.max(0, (e.blind || 0) - dt * 2) : (e.blind || 0) + dt;
      e.farT = d > 640 ? (e.farT || 0) + dt : 0;
      e.chk = (e.chk || 0) + dt;
      if (e.chk >= 1.5) { e.jam = !e.mode && d > 400 && dist(e.x, e.y, e.jx === undefined ? e.x + 99 : e.jx, e.jy === undefined ? e.y : e.jy) < 26 ? (e.jam || 0) + 1 : 0; e.jx = e.x; e.jy = e.y; e.chk = 0; }
      if (!e.mode && e.stun <= 0 && (e.blind > 2.4 || e.jam >= 2 || e.farT > 2.5)) {
        e.blind = 0; e.jam = 0; e.farT = 0;
        if (e.variant === 'king') { e.mode = 'sink'; e.sink = 0; e.last = 'sink'; }
        else { e.mode = 'blink'; e.lungeT = 1; e.blinked = false; }
      }
    }
    if (e.eng > 0) {
      // being digested by the flytrap
      e.eng += dt / (.6 - .12 * (sgt - 1)); e.stun = .2;
      const an = ship.shieldA + e.engA; const px = ship.x + Math.cos(an) * (SHIELD_R + 6), py = ship.y + Math.sin(an) * (SHIELD_R + 6);
      e.x = lerp(e.x, px, Math.min(1, dt * 6)); e.y = lerp(e.y, py, Math.min(1, dt * 6)); e.vx = e.vy = 0;
      if (e.eng >= 1) {
        e.hp = 0; ship.mass = Math.min(1, ship.mass + .14); st.events.push({ e: 'eat', x: e.x, y: e.y });
        if (sgk === 'gut') {
          let tgt = null, bd = 1e9; st.enemies.forEach(o => { if (o === e || o.mode === 'hide' || o.hp <= 0 || o.eng > 0) return; const dd = dist(o.x, o.y, ship.x, ship.y); if (dd < bd) { bd = dd; tgt = o; } });
          const ta = tgt ? Math.atan2(tgt.y - e.y, tgt.x - e.x) : an;
          st.blobs.push({ id: st.nextId++, x: ship.x + Math.cos(an) * (SHIELD_R + 14), y: ship.y + Math.sin(an) * (SHIELD_R + 14), vx: Math.cos(ta) * 320, vy: Math.sin(ta) * 320, life: 3, ref: sgt, hot: true });
          st.events.push({ e: 'spitfire', x: e.x, y: e.y });
        }
      }
      continue;
    }
    if (e.slow > 0) speed *= .45;
    const lure = (e.type === 'wisp' || e.type === 'hunter' || e.type === 'magpie') && e.stun <= 0 && (st.torches.length || st.enemies.some(o => o.flare > 0)) ? lureFor(st, e) : null;
    if (lure) {
      // drawn to the light like a moth: circle it, forget the ship
      const ld = dist(lure.x, lure.y, e.x, e.y), s = seek(st, e, lure.x, lure.y), w = ld < 60 ? 1 : .35;
      tx = s.x * (ld < 40 ? 0 : 1) - s.y * w; ty = s.y * (ld < 40 ? 0 : 1) + s.x * w; speed = Math.min(speed, 200);
      if (e.mode === 'dive') e.mode = 'circle';
    } else if (e.stun <= 0) {
      if (e.type === 'wisp') {
        const w = Math.sin(e.wob * 1.6) * .5; const s = seek(st, e, ship.x, ship.y); tx = s.x - s.y * w; ty = s.y + s.x * w;
      } else if (e.type === 'hunter') {
        // pack: each takes a slot on the unshielded side, circles there, then dives when ready
        const k = hunters.indexOf(e), n = hunters.length;
        const slot = unsh + (k - (n - 1) / 2) * .8;
        if (e.mode === 'dive') {
          e.diveT -= dt; tx = e.dvx; ty = e.dvy; speed = 340; lock = true;
          if (e.diveT <= 0) { e.mode = 'circle'; e.cool = rnd(2.8, 4.5); }
        } else {
          e.mode = 'circle'; e.cool -= dt;
          // swing round the ship toward the slot rather than through it
          const cur = Math.atan2(e.y - ship.y, e.x - ship.x), off = adiff(slot, cur);
          const next = Math.abs(off) > .35 ? cur + Math.sign(off) * .7 : slot;
          const px = ship.x + Math.cos(next) * 230, py = ship.y + Math.sin(next) * 230;
          const s = seek(st, e, px, py); const pd = dist(e.x, e.y, ship.x + Math.cos(slot) * 230, ship.y + Math.sin(slot) * 230);
          tx = s.x * Math.min(1, pd / 80); ty = s.y * Math.min(1, pd / 80);
          e.tele = pd < 120 && e.cool > 0 && e.cool < .5 ? 1 - e.cool / .5 : 0;
          if (e.cool <= 0 && pd < 90) { e.mode = 'dive'; e.diveT = .75; e.dvx = ux; e.dvy = uy; e.tele = 0; st.events.push({ e: 'dive', x: e.x, y: e.y }); }
        }
      } else if (e.type === 'spitter') {
        // keep a middle distance on the open side; lead the shot
        const side = (e.id % 2) ? .7 : -.7, want = unsh + side;
        const cur = Math.atan2(e.y - ship.y, e.x - ship.x), off = adiff(want, cur);
        const next = Math.abs(off) > .35 ? cur + Math.sign(off) * .6 : want;
        const px = ship.x + Math.cos(next) * 290, py = ship.y + Math.sin(next) * 290;
        const s = seek(st, e, px, py); const pd = dist(e.x, e.y, px, py);
        tx = s.x * Math.min(1, pd / 60); ty = s.y * Math.min(1, pd / 60);
        e.cool -= dt; e.tele = d < 560 && e.cool > 0 && e.cool < .5 ? 1 - e.cool / .5 : 0;
        if (e.cool <= 0 && d < 560) {
          e.cool = 2.4; e.mouth = .5;
          const tt = d / 175, lx = ship.x + ship.vx * tt * .8, ly = ship.y + ship.vy * tt * .8;
          const la = Math.atan2(ly - e.y, lx - e.x);
          st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(la) * e.r, y: e.y + Math.sin(la) * e.r, vx: Math.cos(la) * 175, vy: Math.sin(la) * 175, life: 4.5 });
          st.events.push({ e: 'spit', x: e.x, y: e.y });
        }
      } else if (e.type === 'magpie') {
        const carrying = st.ff.some(f => f.st === 2 && f.by === e.id);
        if (e.mode === 'flee') {
          e.fleeT -= dt;
          if (!e.far || dist(e.x, e.y, e.far[0], e.far[1]) < 70) { if (carrying) { e.mode = 'hover'; } else if (e.fleeT <= 0) e.mode = ''; }
          else { const s = seek(st, e, e.far[0], e.far[1]); tx = s.x; ty = s.y; }
          if (e.fleeT <= 0 && !carrying) e.mode = '';
        } else if (e.mode === 'hover') {
          const w = Math.sin(e.wob * 2); tx = Math.cos(e.wob) * .3 * w; ty = Math.sin(e.wob * .7) * .3; speed = 60;
          if (!carrying) e.mode = '';
        } else if (followers.length && !carrying) {
          // sneak in from the open side
          const px = ship.x + Math.cos(unsh) * 20, py = ship.y + Math.sin(unsh) * 20;
          const s = seek(st, e, px, py); tx = s.x; ty = s.y;
        } else {
          const ang = e.wob * .8, px = ship.x + Math.cos(ang) * 260, py = ship.y + Math.sin(ang) * 260;
          const s = seek(st, e, px, py); tx = s.x * .8; ty = s.y * .8;
        }
      } else if (e.type === 'lurker') {
        if (e.mode === 'hide') {
          e.cool -= dt;
          if (e.cool <= 0 && d < 230) { e.mode = 'lunge'; e.lungeT = .55; e.dvx = ux; e.dvy = uy; st.events.push({ e: 'lunge', x: e.x, y: e.y }); }
        } else if (e.mode === 'lunge') {
          e.lungeT -= dt; tx = e.dvx; ty = e.dvy; lock = true;
          if (e.lungeT <= 0) e.mode = 'return';
        } else {
          const hd = dist(e.x, e.y, e.sx, e.sy);
          if (hd < 12) { e.mode = 'hide'; e.cool = 2.6; e.x = e.sx; e.y = e.sy; e.vx = e.vy = 0; }
          else { const s = seek(st, e, e.sx, e.sy); tx = s.x; ty = s.y; speed = 170; }
        }
      } else if (e.type === 'boss' && e.lurk) {
        tx = ty = 0; lock = true; e.tele = 0; e.vx = e.vy = 0; e.mouth = .1 + .05 * Math.sin(st.time * 1.5);
      } else if (e.type === 'boss' && e.heart) {
        // the heart is open: it stands still and throws everything it has inward. The ship must sit in the heart while the shield takes it
        tx = ty = 0; lock = true; e.roar = Math.max(0, e.roar - dt); e.mouth = .35 + .25 * Math.sin(st.time * 4); e.tele = 0;
        const inside = d < e.r * .6; e.heartT = inside ? e.heartT + dt : Math.max(0, e.heartT - dt * .5);
        e.cool -= dt;
        if (e.cool <= 0) {
          e.cool = e.heartT > 1.5 ? .85 : 1.15;
          for (let k = 0; k < 5; k++) { const a = Math.random() * TAU, sx = e.x + Math.cos(a) * e.r * 1.7, sy = e.y + Math.sin(a) * e.r * 1.7, ang = Math.atan2(ship.y - sy, ship.x - sx); st.blobs.push({ id: st.nextId++, x: sx, y: sy, vx: Math.cos(ang) * 190, vy: Math.sin(ang) * 190, life: 4 }); }
          st.events.push({ e: 'spit', x: e.x, y: e.y });
          if (st.enemies.filter(z => z.type === 'hunter').length < 3) { const a = Math.random() * TAU; spawnEnemy(st, 'hunter', e.x + Math.cos(a) * 320, e.y + Math.sin(a) * 320); }
        }
        if (e.heartT >= 3.5) e.hp = 0;
      } else if (e.type === 'boss' && (e.roar > 0 || bossPhase(st, e))) {
        e.roar = Math.max(0, e.roar - dt); tx = ty = 0; lock = true; e.mouth = .6;
      } else if (e.type === 'boss' && e.mode === 'blink') {
        // gone into the dark, and out of it again somewhere better
        tx = ty = 0; lock = true; e.tele = 0; e.lungeT -= dt;
        if (e.lungeT > .5) e.sink = Math.min(1, (e.sink || 0) + dt * 2.6);
        else {
          if (!e.blinked) { e.blinked = true; const p = bossSpot(st, e, unsh, e.variant === 'queen' ? 300 : 230); if (p) { e.x = p[0]; e.y = p[1]; } e.vx = e.vy = 0; st.events.push({ e: 'blink', x: e.x, y: e.y }); }
          e.sink = Math.max(0, (e.sink || 0) - dt * 2.6);
        }
        if (e.lungeT <= 0) { e.mode = ''; e.sink = 0; e.cool = Math.max(e.cool, .9); }
      } else if (e.type === 'boss' && e.variant === 'queen') {
        // the Hollow Mother: hangs back on the open side, lays goo that bursts into wisps, calls her brood. She will not sit in a beam: stung
        // enough she darts aside. Wounded, every third spit is a swoop straight through the ship instead (block it and she reels, wide open)
        const P2 = e.hp < BOSS_DEF.queen.hp / 2;
        if (e.mode === 'stun') { tx = ty = 0; e.tele = 0; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = ''; e.cool = 1.6; } }
        else if (e.mode === 'windup') { tx = ty = 0; e.tele = 1; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = 'charge'; e.lungeT = .8; e.dvx = ux; e.dvy = uy; e.tele = 0; st.events.push({ e: 'lunge', x: e.x, y: e.y }); } }
        else if (e.mode === 'charge') { tx = e.dvx; ty = e.dvy; speed = 430; lock = true; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = ''; e.cool = 1.4; } }
        else if (e.mode === 'dart') { tx = e.dvx; ty = e.dvy; speed = 360; lock = true; e.lungeT -= dt; if (e.lungeT <= 0) e.mode = ''; }
        else {
        const want = unsh + Math.sin(e.wob * .6) * 1.1, px = ship.x + Math.cos(want) * 300, py = ship.y + Math.sin(want) * 300;
        const s = seek(st, e, px, py), pd = dist(e.x, e.y, px, py); tx = s.x * Math.min(1, pd / 80); ty = s.y * Math.min(1, pd / 80); speed = P2 ? 95 : 70;
        e.dartC = Math.max(0, (e.dartC || 0) - dt); e.hpT = (e.hpT || 0) + dt; if (e.hpMark === undefined || e.hpT > 1.2) { e.hpT = 0; e.hpMark = e.hp; }
        if (e.hpMark - e.hp > 5 && e.dartC <= 0) { const sg = Math.random() < .5 ? 1 : -1; e.mode = 'dart'; e.lungeT = .42; e.dvx = -uy * sg; e.dvy = ux * sg; e.dartC = 3.2; e.hpMark = e.hp; st.events.push({ e: 'dive', x: e.x, y: e.y }); }
        e.cool -= dt; e.tele = d < 700 && e.cool > 0 && e.cool < .6 ? 1 - e.cool / .6 : 0;
        if (e.cool <= 0 && d < 700 && !e.mode) {
          e.n = (e.n || 0) + 1;
          if (P2 && e.n % 3 === 0 && d < 520) { e.mode = 'windup'; e.lungeT = .9; e.cool = 1; st.events.push({ e: 'rear', x: e.x, y: e.y }); }
          else {
          e.cool = P2 ? 1.7 : 2.4; e.mouth = .5;
          const n = P2 ? 2 : 1; for (let k = 0; k < n; k++) { const a = Math.atan2(uy, ux) + (k - (n - 1) / 2) * .5; st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, life: 4, goo: true }); }
          st.events.push({ e: 'spit', x: e.x, y: e.y });
          const brood = st.enemies.filter(z => z.type === 'wisp' || z.type === 'hunter').length;
          if (brood < (P2 ? 7 : 5)) { const kind = P2 && Math.random() < .5 ? 'hunter' : 'wisp'; const a = Math.random() * TAU; spawnEnemy(st, kind, e.x + Math.cos(a) * (e.r + 30), e.y + Math.sin(a) * (e.r + 30)); }
          }
        }
        }
        if (P2) say(st, 'queenp2');
      } else if (e.type === 'boss' && e.variant === 'king') {
        /* the Shell King: armoured all round. He prowls a ring round the ship instead of walking at it, and has four moves, never the same twice running:
           a charge (block it and the shell cracks); a scuttle sideways and a charge from the new angle; a burrow that comes up under the ship
           (get clear and he lands on his back, cracked); and thrown clods when the ship keeps its distance. Run him head-first into the bark and that cracks him too */
        const P2 = e.hp < BOSS_DEF.king.hp / 2;
        e.crack = Math.max(0, e.crack - dt); e.tele = 0;
        if (!e.dir) e.dir = e.id % 2 ? 1 : -1;
        if (e.mode === 'stun') e.mode = 'stunned';
        if (e.mode === 'stunned') { tx = ty = 0; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = ''; e.cool = P2 ? 1 : 1.7; } }
        else if (e.mode === 'windup') {
          tx = ty = 0; e.face = Math.atan2(uy, ux); e.lungeT -= dt;
          if (e.lungeT <= 0) { const lx = ship.x + ship.vx * .22 - e.x, ly = ship.y + ship.vy * .22 - e.y, lm = Math.hypot(lx, ly) || 1; e.mode = 'charge'; e.lungeT = .85; e.dvx = lx / lm; e.dvy = ly / lm; st.events.push({ e: 'lunge', x: e.x, y: e.y }); }
        }
        else if (e.mode === 'charge') { tx = e.dvx; ty = e.dvy; speed = 540; lock = true; e.face = Math.atan2(ty, tx); e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = ''; e.cool = P2 && !e.v ? .4 : 1.8; e.v = P2 && !e.v ? 1 : 0; if (e.v) e.last = ''; } }
        else if (e.mode === 'skitter') { tx = -uy * e.dir; ty = ux * e.dir; speed = 430; lock = true; e.face = Math.atan2(uy, ux); e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = 'windup'; e.lungeT = P2 ? .5 : .65; st.events.push({ e: 'rear', x: e.x, y: e.y }); } }
        else if (e.mode === 'throw') {
          tx = ty = 0; e.face = Math.atan2(uy, ux); e.lungeT -= dt; e.tele = clamp(1 - e.lungeT / .55, 0, 1);
          if (e.lungeT <= 0) {
            const lt = Math.min(.8, d / 240 * .6), base = Math.atan2(ship.y + ship.vy * lt - e.y, ship.x + ship.vx * lt - e.x), n = P2 ? 2 : 1;
            for (let k = -n; k <= n; k++) { const a = base + k * .22; st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240, life: 3.6 }); }
            e.mouth = .5; st.events.push({ e: 'spit', x: e.x, y: e.y }); e.mode = ''; e.cool = P2 ? 1 : 1.5;
          }
        }
        else if (e.mode === 'sink') { tx = ty = 0; lock = true; e.sink = Math.min(1, (e.sink || 0) + dt * 2.6); if (e.sink >= 1) { e.mode = 'burrow'; e.lungeT = P2 ? 1.7 : 2.3; st.events.push({ e: 'burrow', x: e.x, y: e.y }); say(st, 'king_burrow'); } }
        else if (e.mode === 'burrow') {
          // under the ground and after the ship; nothing touches him. The mound shows where he is
          tx = ty = 0; lock = true; e.sink = 1; e.vx = e.vy = 0; e.lungeT -= dt;
          const sp = Math.min(d, (P2 ? 335 : 290) * dt); e.x += ux * sp; e.y += uy * sp;
          const q = e.r * .7, free = !(solidAt(st, e.x, e.y) || solidAt(st, e.x + q, e.y) || solidAt(st, e.x - q, e.y) || solidAt(st, e.x, e.y + q) || solidAt(st, e.x, e.y - q));
          if ((d < 44 || e.lungeT <= 0) && (free || e.lungeT < -1)) { e.aimed = d < 130; e.mode = 'rumble'; e.lungeT = P2 ? .75 : .9; st.events.push({ e: 'rumble', x: e.x, y: e.y }); }
        }
        else if (e.mode === 'rumble') {
          tx = ty = 0; lock = true; e.sink = 1; e.vx = e.vy = 0; e.lungeT -= dt;
          if (e.lungeT <= 0) {
            e.sink = 0; st.shake = Math.max(st.shake, .7); st.events.push({ e: 'erupt', x: e.x, y: e.y }); e.face = Math.atan2(uy, ux);
            if (d < 112) { hurtShip(st, -ux, -uy, 380); e.mode = ''; e.cool = 1.5; }
            else if (e.aimed) { e.mode = 'stunned'; e.lungeT = 2.5; e.crack = 4; st.events.push({ e: 'crack', x: e.x, y: e.y }); say(st, 'king_crack', true); }
            else { e.mode = ''; e.cool = .8; }
          }
        }
        else {
          // the prowl: round the ship on a ring, closing or backing off to hold it; the other way round now and then, and whenever the bark is in the way
          const ringR = P2 ? 215 : 255, rad = clamp((d - ringR) / 110, -1, 1);
          let px = ux * rad - uy * e.dir * .9, py = uy * rad + ux * e.dir * .9; const pm = Math.hypot(px, py) || 1; px /= pm; py /= pm;
          if (solidAt(st, e.x + px * (e.r + 34), e.y + py * (e.r + 34))) { e.dir = -e.dir; e.turn = rnd(1.5, 3); const s2 = seek(st, e, ship.x, ship.y); px = s2.x; py = s2.y; }
          e.turn = (e.turn === undefined ? rnd(2, 4) : e.turn) - dt; if (e.turn <= 0) { e.dir = -e.dir; e.turn = rnd(1.8, 4); }
          tx = px; ty = py; speed = P2 ? 180 : 150; e.face = Math.atan2(uy, ux); e.sink = 0;
          e.cool -= dt;
          if (e.cool <= 0) {
            let pick;
            if (e.v) pick = 'windup';                                       // the second charge of a pair
            else if (d > 520) pick = 'sink';
            else if (d > 370) pick = e.last === 'throw' ? 'sink' : 'throw';
            else if (!e.n) pick = 'windup';                                 // the first is always the plain charge: it teaches the fight
            else { const o = ['windup', 'skitter', 'sink'].filter(m => m !== e.last); pick = o[Math.floor(Math.random() * o.length)]; }
            e.last = pick; e.n = (e.n || 0) + 1; e.mode = pick;
            if (pick === 'windup') { e.lungeT = P2 ? .7 : 1; st.events.push({ e: 'rear', x: e.x, y: e.y }); if (P2 && st.enemies.filter(z => z.type === 'hunter').length < 3) spawnRing(st, 'hunter', 2, .4); }
            else if (pick === 'skitter') { e.lungeT = .4; e.dir = Math.random() < .5 ? 1 : -1; st.events.push({ e: 'dive', x: e.x, y: e.y }); }
            else if (pick === 'sink') { e.sink = 0; e.stun = 0; }
            else e.lungeT = .55;
          }
        }
        if (P2) say(st, 'kingp2');
      } else if (e.type === 'boss' && e.variant === 'mother') {
        // the Siren Mother: rooted to her lair; opens her maw to drag the ship in and seed mines; shoot her while she is open
        const P2 = e.hp < BOSS_DEF.mother.hp / 2;
        tx = ty = 0; e.cool -= dt;
        if (e.mode !== 'open' && e.mode !== 'closed') { e.mode = 'closed'; e.cool = 3; }
        if (e.mode === 'closed') { e.v = Math.max(0, (e.v || 0) - dt * 2); if (e.cool <= 0 && d < 900) { e.mode = 'open'; e.cool = P2 ? 5 : 4.2; st.events.push({ e: 'maw', x: e.x, y: e.y }); } }
        else {
          e.v = Math.min(1, (e.v || 0) + dt * 2.5);
          if (Math.random() < dt * (P2 ? 1.1 : .7) && st.enemies.filter(z => z.type === 'mine').length < 10) { const tw = Math.random() < .5, a = tw ? Math.atan2(uy, ux) + rnd(-.55, .55) : Math.random() * TAU, dd = tw ? clamp(d - rnd(70, 150), e.r + 40, 400) : rnd(e.r + 40, 320); const mx = e.x + Math.cos(a) * dd, my = e.y + Math.sin(a) * dd; if (!solidAt(st, mx, my)) spawnEnemy(st, 'mine', mx, my); }
          if (Math.random() < dt * (P2 ? .8 : .3)) { const a = Math.atan2(uy, ux) + rnd(-.3, .3); st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, life: 4.5 }); e.mouth = .4; }
          if (e.cool <= 0) { e.mode = 'closed'; e.cool = P2 ? 3.2 : 4.5; }
        }
        e.farT = d > 560 || !los(st, e.x, e.y, ship.x, ship.y) ? (e.farT || 0) + dt : 0;
        if (e.farT > 5) { e.farT = 0; if (st.enemies.filter(z => z.type === 'hunter').length < 3) spawnRing(st, 'hunter', 2, .4); }
        if (P2) say(st, 'motherp2');
      } else if (e.type === 'boss') {
        const DK = BOSS_DEF[e.variant] || BOSS_DEF.dark, final = e.variant === 'dark2', P2 = e.hp < DK.hp * (final ? .62 : .5), P3 = final && e.hp < DK.hp * .3;
        if (e.variant === 'dark' && P2 && e.mode !== 'flee') { e.mode = 'flee'; e.lungeT = 3; e.exposed = 0; st.events.push({ e: 'bossflee' }); cueStory(st, 'flee'); st.bossDead = true; st.dim = false; ship.light = LIGHT_MAX; }
        if (e.mode === 'flee') { tx = -ux; ty = -uy; speed = 520; lock = true; e.lungeT -= dt; if (e.lungeT <= 0) { e.hp = 0; e.faded = true; } }
        else {
        const want = unsh + Math.sin(e.wob * .5) * .9;
        const hov = 200 + 60 * Math.sin(e.wob * .31), px = ship.x + Math.cos(want) * hov, py = ship.y + Math.sin(want) * hov;
        const s = seek(st, e, px, py); tx = s.x; ty = s.y;
        e.cool -= dt; e.tele = e.cool > 0 && e.cool < .6 ? 1 - e.cool / .6 : 0;
        if (e.cool <= 0) {
          e.cool = P3 ? 1.5 : P2 ? 2.4 : 3.2; e.mouth = .6;
          const lt = P2 ? Math.min(.8, d / 150 * .5) : 0, base = Math.atan2(ship.y + ship.vy * lt - e.y, ship.x + ship.vx * lt - e.x), spread = P3 ? 2 : 1;
          for (let k = -spread; k <= spread; k++) { const a = base + k * .32; st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, life: 5 }); }
          st.events.push({ e: 'spit', x: e.x, y: e.y });
          const minions = st.enemies.filter(z => z.type === 'wisp' || z.type === 'hunter').length;
          if (minions < (P3 ? 6 : 4)) { const kind = P2 ? 'hunter' : 'wisp'; for (let k = 0; k < 2; k++) { const a = Math.random() * TAU; spawnEnemy(st, kind, e.x + Math.cos(a) * (e.r + 30), e.y + Math.sin(a) * (e.r + 30)); } }
          if (P3 && st.enemies.filter(z => z.type === 'mine').length < 8) { for (let k = 0; k < 3; k++) { const a = Math.random() * TAU, dd = rnd(e.r + 40, 260), mx = e.x + Math.cos(a) * dd, my = e.y + Math.sin(a) * dd; if (!solidAt(st, mx, my)) spawnEnemy(st, 'mine', mx, my); } }
        }
        // second half: it rears up and charges; block the charge with the shield to leave it reeling
        e.exposed = Math.max(0, e.exposed - dt);
        if (P2) {
          if (!st.said[final ? 'dark2p2' : 'darkp2']) { say(st, final ? 'dark2p2' : 'darkp2'); if (final) cue(st, [[3.5, 'dark2p2b']]); }
          if (P3) say(st, 'dark2p3');
          e.v = (e.v || 0) - dt * (P3 ? 1.5 : 1);
          if (e.mode === 'windup') { tx = ty = 0; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = 'charge'; e.lungeT = .7; e.dvx = ux; e.dvy = uy; st.events.push({ e: 'lunge', x: e.x, y: e.y }); } }
          else if (e.mode === 'charge') { tx = e.dvx; ty = e.dvy; speed = P3 ? 520 : 470; lock = true; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = ''; e.v = 6; } }
          else if (e.mode === 'stun') { tx = ty = 0; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = ''; e.v = 7; } }
          else if (e.v <= 0 && d < 420) { e.mode = 'windup'; e.lungeT = 1; st.events.push({ e: 'rear', x: e.x, y: e.y }); }
        }
        }
      } else if (e.type === 'barnacle') {
        // clings to rock, crawls along it toward the ship, shoots down clear lines
        tx = ty = 0;
        if (d < 640) {
          e.cool -= dt;
          if (e.cool <= 0 && d < 470 && los(st, e.x, e.y, ship.x, ship.y)) { e.cool = 2.3; e.mouth = .4; const a = Math.atan2(uy, ux); st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185, life: 4 }); st.events.push({ e: 'spit', x: e.x, y: e.y }); }
          e.v -= dt;
          if (e.v <= 0) {
            e.v = 1.3; const c0 = Math.floor(e.x / CELL), r0 = Math.floor(e.y / CELL); let best = null;
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const c = c0 + dc, r = r0 + dr; if ((dr || dc) && !isSolid(st, c, r) && rockAdj(st, c, r)) { const px = (c + .5) * CELL, py = (r + .5) * CELL, dd = dist(px, py, ship.x, ship.y); if (dd < d - 20 && (!best || dd < best.dd)) best = { px, py, dd }; } }
            if (best) { e.tx = best.px; e.ty = best.py; }
          }
          if (e.tx !== undefined) { const k2 = Math.min(1, dt * 1.6); e.x = lerp(e.x, e.tx, k2); e.y = lerp(e.y, e.ty, k2); }
        }
      } else if (e.type === 'husk') {
        tx = ty = 0; e.cool -= dt;
        if (e.cool <= 0) { e.type = 'barnacle'; e.hp = ETYPES.barnacle.hp; e.flash = .3; e.cool = 1; st.events.push({ e: 'wake', x: e.x, y: e.y }); }
      } else if (e.type === 'carapace') {
        e.crack = Math.max(0, e.crack - dt);
        if (e.mode === 'sleep') { tx = ty = 0; if (d < 520) e.mode = 'stalk'; }
        else if (e.mode === 'stalk') {
          e.face = lerpAngle(e.face, Math.atan2(uy, ux), Math.min(1, dt * 4));
          const px = ship.x - ux * 250, py = ship.y - uy * 250; const sk = seek(st, e, px, py); const pd = dist(e.x, e.y, px, py); tx = sk.x * Math.min(1, pd / 80); ty = sk.y * Math.min(1, pd / 80);
          e.cool -= dt; if (e.cool <= 0 && d < 340 && los(st, e.x, e.y, ship.x, ship.y)) { e.mode = 'windup'; e.lungeT = .85; st.events.push({ e: 'rear', x: e.x, y: e.y }); }
        } else if (e.mode === 'windup') { e.face = Math.atan2(uy, ux); tx = -ux * .4; ty = -uy * .4; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = 'charge'; e.lungeT = .6; e.dvx = Math.cos(e.face); e.dvy = Math.sin(e.face); st.events.push({ e: 'lunge', x: e.x, y: e.y }); } }
        else if (e.mode === 'charge') { tx = e.dvx; ty = e.dvy; speed = 560; lock = true; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = 'stalk'; e.cool = 2.6; } }
        else if (e.mode === 'stunned') { tx = ty = 0; e.lungeT -= dt; if (e.lungeT <= 0) { e.mode = 'stalk'; e.cool = 1.5; } }
      } else if (e.type === 'siphon') {
        e.cool -= dt;
        if (e.mode === 'closed') { e.v = Math.max(0, e.v - dt * 2); if (e.cool <= 0 && d < 620) { e.mode = 'open'; e.cool = 4.2; e.lungeT = 0; st.events.push({ e: 'maw', x: e.x, y: e.y }); } }
        else { e.v = Math.min(1, e.v + dt * 3); e.lungeT -= dt; if (e.lungeT <= 0) { e.lungeT = 1; if (st.enemies.filter(z => z.type === 'mine').length < 8) { const a = Math.random() * TAU; const m = spawnEnemy(st, 'mine', e.x + Math.cos(a) * (e.r + 40), e.y + Math.sin(a) * (e.r + 40)); m.cool = 0; } } if (e.cool <= 0) { e.mode = 'closed'; e.cool = 5; } }
        if (d > 240 && d < 700) { const sk = seek(st, e, ship.x, ship.y); tx = sk.x; ty = sk.y; } else tx = ty = 0;
      } else if (e.type === 'brood') {
        if (e.mode === 'sleep') { tx = ty = 0; if (d < 540) e.mode = ''; }
        else {
          const want = d < 300 ? -1 : d > 400 ? 1 : 0; if (want) { tx = ux * want; ty = uy * want; }
          const w = Math.sin(e.wob * .9) * .5; const ox = tx; tx = tx - ty * w; ty = ty + ox * w;
          e.cool -= dt; e.tele = d < 560 && e.cool > 0 && e.cool < .6 ? 1 - e.cool / .6 : 0;
          if (e.cool <= 0 && d < 560) { e.cool = 4.4; e.mouth = .6; const a = Math.atan2(uy, ux); st.blobs.push({ id: st.nextId++, x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130, life: 3.4, goo: 1 }); st.events.push({ e: 'spit', x: e.x, y: e.y }); }
        }
      } else if (e.type === 'whirl' || e.type === 'mine') { tx = ty = 0; }
      else if (e.type === 'spore') {
        tx = ty = 0;
        if (e.mode === 'beep') { e.cool -= dt; if (e.cool <= 0) { e.mode = 'bloom'; e.lungeT = 0; e.v = 0; e.drain = 1.2; st.events.push({ e: 'bloom', x: e.x, y: e.y }); } }
        else if (e.mode === 'bloom') {
          e.lungeT += dt; e.v = e.lungeT < 10 ? 420 * (e.lungeT / 10) : e.lungeT < 16 ? 420 : Math.max(0, 420 * (1 - (e.lungeT - 16) / 3));
          if (e.lungeT > 19) { e.hp = 0; e.faded = true; }
          if (d < e.v && !lightNear(st, ship.x, ship.y, 230)) { e.drain = (e.drain || 0) - dt; if (e.drain <= 0) { e.drain = 2.4; hurtShip(st, ux, uy, 0); } }
        }
      }
    }
    if (e.mode === 'hide' || e.type === 'whirl' || e.type === 'barnacle' || e.type === 'husk' || e.variant === 'mother' || (e.type === 'spore' && e.mode === 'bloom')) continue;
    const k = Math.min(1, dt * (lock ? 12 : (e.type === 'hunter' || e.type === 'magpie') ? 4 : 2.2));
    e.vx = lerp(e.vx, tx * speed, k); e.vy = lerp(e.vy, ty * speed, k);
    if (e.stuck > 0) { e.stuck -= dt; e.vx *= .04; e.vy *= .04; if (e.type !== 'boss' && e.hp > 0) { e.hp -= dt * (1 + .6 * (e.webT || 1)); e.stingT = (e.stingT || 0) - dt; if (e.stingT <= 0) { e.stingT = .35; e.flash = .1; } } if (e.mode === 'dive') e.mode = 'circle'; if (e.mode === 'lunge') e.mode = 'return'; }
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (!STATIC[e.type] && e.type !== 'mine' && e.type !== 'spore') { const cu = curAt(st, e.x, e.y); if (cu) { e.x += cu[0] * CUR_SPEED * .5 * dt; e.y += cu[1] * CUR_SPEED * .5 * dt; } }
    if (e.sink > .5) continue;   // under the ground, or gone into the dark: nothing to bump into, nothing to touch
    const h = collide(st, e, e.r * .8);
    if (h) { const dot = e.vx * h.nx + e.vy * h.ny; if (dot < 0) { e.vx -= dot * h.nx; e.vy -= dot * h.ny; } e.vx += -h.ny * 20; e.vy += h.nx * 20; if (e.mode === 'dive') e.mode = 'circle'; if (e.mode === 'lunge') e.mode = 'return'; if (e.mode === 'charge') { if (e.type === 'carapace') { e.mode = 'stunned'; e.lungeT = 1.4; } else if (e.variant === 'king') { if (dot < -300) { e.mode = 'stunned'; e.lungeT = 2; e.crack = 3; e.v = 0; st.shake = Math.max(st.shake, .5); st.events.push({ e: 'crack', x: e.x, y: e.y }); } else if (dot < -120) { e.mode = ''; e.cool = 1; e.v = 0; } } else if (e.type === 'boss') { e.mode = 'stun'; e.lungeT = 1.2; } st.events.push({ e: 'bump' }); } }
    // contact with the ship
    const cd = dist(e.x, e.y, ship.x, ship.y);
    if (cd < SHIP_R + e.r && !e.heart && !e.lurk) {
      const ax = (e.x - ship.x) / cd, ay = (e.y - ship.y) / cd;
      if (Math.abs(adiff(Math.atan2(ay, ax), ship.shieldA)) < arc / 2) {
        if (eatable(e)) { e.eng = .001; e.engA = adiff(Math.atan2(ay, ax), ship.shieldA); e.stun = 1; st.events.push({ e: 'grab', x: e.x, y: e.y }); continue; }
        if ((e.type === 'carapace' || e.variant === 'king') && e.mode === 'charge') { e.mode = 'stunned'; e.lungeT = 2.6; e.crack = 5; st.shake = Math.max(st.shake, .5); st.events.push({ e: 'crack', x: e.x, y: e.y }); if (e.variant === 'king') say(st, 'king_crack', true); }
        if (e.type === 'boss' && e.variant !== 'king' && e.mode === 'charge') { e.mode = 'stun'; e.lungeT = 3.2; e.exposed = 3.4; st.shake = Math.max(st.shake, .7); st.events.push({ e: 'expose', x: e.x, y: e.y }); }
        if (e.type === 'mine') { e.hp = 0; st.events.push({ e: 'block', x: e.x, y: e.y }); continue; }
        e.x = ship.x + ax * (SHIELD_R + e.r + 4); e.y = ship.y + ay * (SHIELD_R + e.r + 4);
        e.vx = ax * 260; e.vy = ay * 260; e.stun = .7;
        if (e.type !== 'boss') e.hp -= .5;
        if (sgk === 'metal' || sgk === 'forge') { const ram = .6 + .5 * sgt + shipSpeed / SHIP_MAX * (1 + .6 * sgt); damageEnemy(st, e, e.type === 'boss' ? ram * .4 : ram, ship.x + ax * SHIELD_R, ship.y + ay * SHIELD_R); e.vx = ax * 360; e.vy = ay * 360; st.events.push({ e: 'spike', x: ship.x + ax * SHIELD_R, y: ship.y + ay * SHIELD_R }); if (sgk === 'forge') { burst(st, e.x, e.y, 55 + 25 * sgt, .8 + .4 * sgt, e); e.burn = Math.max(e.burn, 1.5 + .5 * sgt); } }
        else if (sgk === 'ember') { damageEnemy(st, e, .4 * sgt, e.x, e.y); e.burn = Math.max(e.burn, 1.2 + .6 * sgt); }
        if (e.mode === 'dive') e.mode = 'circle'; if (e.mode === 'lunge') e.mode = 'return';
        st.events.push({ e: 'block', x: ship.x + ax * SHIELD_R, y: ship.y + ay * SHIELD_R });
      } else if (e.type === 'magpie') {
        const f = followers.find(z => z.st === 1);
        if (f && e.mode !== 'flee' && e.mode !== 'hover') { f.st = 2; f.by = e.id; st.events.push({ e: 'steal', x: e.x, y: e.y }); e.mode = 'flee'; e.fleeT = 6; e.far = pickSpawnPoint(st, 650, 1100) || [e.sx, e.sy]; }
        e.x = ship.x + ax * (SHIP_R + e.r + 6); e.y = ship.y + ay * (SHIP_R + e.r + 6); e.vx = ax * 240; e.vy = ay * 240; e.stun = .3;
      } else {
        const charging = (e.type === 'carapace' || e.type === 'boss') && e.mode === 'charge';
        if (e.type === 'mine') { hurtShip(st, ax, ay, 200); e.hp = 0; st.events.push({ e: 'pop', x: e.x, y: e.y, big: true }); continue; }
        hurtShip(st, ax, ay, charging ? 420 : 120);
        if (charging) { if (ship.inv >= INVUL - .01) ship.light = Math.max(0, ship.light - 1); e.mode = (e.type === 'boss' && e.variant !== 'king') ? 'stun' : 'stunned'; e.lungeT = 1.2; st.shake = 1; }
        if (e.type === 'wisp') e.hp = 0;
        else { e.x = ship.x + ax * (SHIP_R + e.r + 6); e.y = ship.y + ay * (SHIP_R + e.r + 6); e.vx = ax * 220; e.vy = ay * 220; e.stun = .9; if (e.mode === 'dive') e.mode = 'circle'; if (e.mode === 'lunge') e.mode = 'return'; }
      }
    }
  }
  // stolen fireflies ride with their magpie
  st.ff.forEach(f => { if (f.st === 2) { const m = st.enemies.find(e => e.id === f.by); if (m) { f.x = lerp(f.x, m.x + Math.cos(f.ph + st.time * 3) * 14, Math.min(1, dt * 8)); f.y = lerp(f.y, m.y + Math.sin(f.ph + st.time * 3) * 14, Math.min(1, dt * 8)); } else { f.st = 0; f.by = -1; } } });

  /* enemy blobs */
  for (let i = st.blobs.length - 1; i >= 0; i--) {
    const b = st.blobs[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.goo && (b.life <= 0 || dist(b.x, b.y, ship.x, ship.y) < 100)) {
      const wisps = st.enemies.filter(z => z.type === 'wisp').length;
      for (let k = 0; k < 3 && wisps + k < 9; k++) { const a = Math.random() * TAU; spawnEnemy(st, 'wisp', b.x + Math.cos(a) * 18, b.y + Math.sin(a) * 18); }
      st.events.push({ e: 'burst', x: b.x, y: b.y, r: 40 }); st.blobs.splice(i, 1); continue;
    }
    if (b.life <= 0 || solidAt(st, b.x, b.y)) { st.blobs.splice(i, 1); continue; }
    if (b.ref) {
      // a reflected shot homes in on the nearest shadow
      let tgt = null, bd = 1e9; st.enemies.forEach(e => { if (e.mode === 'hide') return; const dd = dist(e.x, e.y, b.x, b.y); if (dd < bd) { bd = dd; tgt = e; } });
      if (tgt) { const sp = Math.hypot(b.vx, b.vy) || 300, cur = Math.atan2(b.vy, b.vx), want = Math.atan2(tgt.y - b.y, tgt.x - b.x), turn = (1.5 + 1.5 * b.ref) * dt, na = cur + clamp(adiff(want, cur), -turn, turn); b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp; }
      if (b.hot) igniteNear(st, b.x, b.y, 6, b.ref);
      const hit = st.enemies.find(e => e.mode !== 'hide' && e.eng <= 0 && dist(e.x, e.y, b.x, b.y) < e.r + 7); if (hit) { damageEnemy(st, hit, 1 + .5 * b.ref, b.x, b.y); hit.burn = Math.max(hit.burn, 1); if (b.hot) burst(st, b.x, b.y, 55 + 20 * b.ref, 1.2, hit); st.blobs.splice(i, 1); continue; } }
    else if (shielded(b.x, b.y, 8)) {
      const an = Math.atan2(b.y - ship.y, b.x - ship.x);
      if (sgk === 'ember') { let tgt = null, bd = 1e9; st.enemies.forEach(e => { if (e.mode === 'hide') return; const dd = dist(e.x, e.y, b.x, b.y); if (dd < bd) { bd = dd; tgt = e; } }); const ta = tgt ? Math.atan2(tgt.y - b.y, tgt.x - b.x) : an; b.vx = Math.cos(ta) * 300; b.vy = Math.sin(ta) * 300; b.ref = sgt; b.life = 3; b.x = ship.x + Math.cos(an) * (SHIELD_R + 12); b.y = ship.y + Math.sin(an) * (SHIELD_R + 12); st.events.push({ e: 'mirror', x: b.x, y: b.y }); continue; }
      if (sgk === 'metal') { const nx = Math.cos(an), ny = Math.sin(an), dot = b.vx * nx + b.vy * ny; b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; b.x = ship.x + nx * (SHIELD_R + 12); b.y = ship.y + ny * (SHIELD_R + 12); b.life = Math.min(b.life, 1.2); b.ref = 0.0001; st.events.push({ e: 'block', x: b.x, y: b.y }); continue; }
      if (sgk === 'forge') { st.slime.push({ id: st.nextId++, x: b.x, y: b.y, life: 2.6, life0: 2.6, r: 24 + 4 * sgt, dps: 1.4 + .5 * sgt, hot: true }); if (st.slime.length > 40) st.slime.shift(); st.events.push({ e: 'slag', x: b.x, y: b.y }); st.blobs.splice(i, 1); continue; }
      if (sgk === 'mire' || sgk === 'gut') ship.mass = Math.max(0, ship.mass - .22);
      st.events.push({ e: 'block', x: b.x, y: b.y }); st.blobs.splice(i, 1); continue;
    }
    if (dist(b.x, b.y, ship.x, ship.y) < SHIP_R + 7) { hurtShip(st, 0, 0, 0); st.blobs.splice(i, 1); }
  }

  /* going dark */
  if (ship.light <= 0) {
    const inRing = st.arena && st.arenaClosed && !st.bossDead;
    st.events.push({ e: 'dark', ring: inRing ? 1 : 0 }); st.stats.dark++; if (inRing) say(st, 'gate_again'); else if (!st.dark1) { st.dark1 = true; say(st, 'dark_first'); }
    if (inRing) { const A = st.arena, ok = !solidAt(st, A.ex, A.ey); ship.x = ok ? A.ex : A.x; ship.y = ok ? A.ey : A.y; } else { ship.x = st.cp.x; ship.y = st.cp.y; }
    ship.vx = ship.vy = 0; ship.light = LIGHT_MAX; ship.inv = 2.5; ship.regen = 0;
    st.blobs.length = 0; st.bullets.length = 0; st.queue.length = 0; st.chunks.length = 0; st.slime.length = 0; st.webs.length = 0; st.torches.length = 0; ship.drone = null; ship.mass = 0; ship.dash = 0;
    st.enemies = st.enemies.filter(e => STATIC[e.type] || (e.type === 'magpie' && st.ff.some(f => f.st === 2 && f.by === e.id)));
    st.enemies.forEach(e => { if (STATIC[e.type]) { e.x = e.sx; e.y = e.sy; e.vx = e.vy = 0; e.tx = undefined; if (e.type === 'lurker') { e.mode = 'hide'; e.cool = 3; } if (e.type === 'carapace' || e.type === 'brood') { e.mode = 'sleep'; e.crack = 0; } if (e.type === 'siphon') { e.mode = 'closed'; e.cool = 5; e.v = 0; } if (e.type === 'boss') { e.mode = ''; e.exposed = 0; e.v = 5; } } });
    st.ambientT = 10;
    if (inRing) { st.enemies = st.enemies.filter(e => e.type !== 'boss'); riseBoss(st); }   // the scenario is strung again: the guardian back in the nest, whole, the ring open
  }

  /* fireflies */
  st.ff.forEach((f, i) => {
    if (f.st === 0) {
      if (dist(f.x, f.y, ship.x, ship.y) < FF_PICK_R) { f.st = 1; st.events.push({ e: 'firefly', x: f.x, y: f.y, n: st.ff.filter(z => z.st === 1).length }); if (f.heart) st.events.push({ e: 'heart', x: f.x, y: f.y }); }
    } else if (f.st === 1) {
      // aboard: a loose swarm. Each keeps an orbit of its own (some one way round, some the other, breathing in and out) and hangs back by its own
      // amount when the ship moves, so a ship at speed trails them like a comet's tail and a ship at rest wears them like a halo
      const k = i % 5, dir = i % 2 ? 1 : -1, ang = f.ph + st.time * dir * (.9 + k * .22), rad = 46 + ((i * 7) % 5) * 7 + Math.sin(st.time * 1.7 + f.ph * 3) * 7, lag = .05 + k * .03;
      const tx = ship.x - ship.vx * lag + Math.cos(ang) * rad, ty = ship.y - ship.vy * lag + Math.sin(ang) * rad * .84;
      const s = Math.min(1, dt * (7 - k * .7)); f.x = lerp(f.x, tx, s); f.y = lerp(f.y, ty, s);
    }
  });
  const got = st.ff.filter(f => f.st === 1).length;
  if (got === 1 && !st.said.first) { st.said.first = 1; say(st, 'f' + (st.idx + 1)); }
  if (got * 2 >= st.ff.length && st.ff.length && !st.said.half && got < st.ff.length) { st.said.half = 1; say(st, 'half'); }
  if (got === st.ff.length && st.ff.length && !st.said.all) { st.said.all = 1; st.calm = { ids: ['all' + (st.idx + 1)], t: 0 }; }
  if (st.calm) { st.calm.t += dt; if (st.calm.t > .8 && (st.calm.t > 7 || !st.enemies.some(e => !e.lurk && e.hp > 0 && e.mode !== 'hide' && e.mode !== 'sleep' && e.mode !== 'closed' && dist(e.x, e.y, ship.x, ship.y) < 560))) { scene(st, st.calm.ids); st.calm = null; } }

  /* gems: placed pickups and drops */
  lv.gems.forEach((g, i) => { if (!st.gemTaken[i] && dist(g.x, g.y, ship.x, ship.y) < FF_PICK_R) { if (st.hold.length >= HOLD_MAX) return; st.gemTaken[i] = true; st.hold.push(g.k); st.events.push({ e: 'gem', k: g.k, x: g.x, y: g.y }); } });
  for (let i = st.drops.length - 1; i >= 0; i--) { const d = st.drops[i]; d.t += dt; if (dist(d.x, d.y, ship.x, ship.y) < FF_PICK_R && st.hold.length < HOLD_MAX) { st.hold.push(d.k); st.events.push({ e: 'gem', k: d.k, x: d.x, y: d.y }); st.drops.splice(i, 1); } }

  /* the closed ring: the roots will not let the ship out while the guardian stands */
  if (st.arena && st.arenaClosed && !st.bossDead) {
    const A = st.arena, lim = A.r - SHIP_R, d = dist(ship.x, ship.y, A.x, A.y);
    if (d > lim) { const nx = (ship.x - A.x) / d, ny = (ship.y - A.y) / d; ship.x = A.x + nx * lim; ship.y = A.y + ny * lim; const vn = ship.vx * nx + ship.vy * ny; if (vn > 0) { ship.vx -= vn * 1.5 * nx; ship.vy -= vn * 1.5 * ny; st.shake = Math.max(st.shake, .15); } }
  }
  /* checkpoints, waves, boss */
  lv.checkpoints.forEach((c, i) => { if (!st.cps[i] && dist(c.x, c.y, ship.x, ship.y) < CP_R) { st.cps[i] = true; st.cp = { x: c.x, y: c.y }; st.events.push({ e: 'checkpoint', x: c.x, y: c.y }); if (ship.light < LIGHT_MAX) ship.light = Math.min(LIGHT_MAX, ship.light + 1); } });
  // a timed gate the ship has made it through stays open for good: nobody gets shut in on the far side
  lv.doors.forEach(d => { if (!TIMED[d.g] || !st.doorOpen[d.g] || st.latch[d.g] || dist((d.c + .5) * CELL, (d.r + .5) * CELL, ship.x, ship.y) > CELL * .8) return; st.latch[d.g] = 1; lv.beacons.forEach((bc, k) => { if (bc.g === d.g) st.beacon[k] = 1; }); st.events.push({ e: 'doorlatch', g: d.g }); });
  lv.beacons.forEach((bc, k) => { if (!bc.timed || st.latch[bc.g]) return; st.beacon[k] = Math.max(0, st.beacon[k] - dt * .08); });
  Object.keys(TIMED).forEach(tg => { const any = lv.beacons.some(bc => bc.g === tg); if (!any) return; const o = lv.beacons.some((bc, k) => bc.g === tg && st.beacon[k] >= .6); if (o !== st.doorOpen[tg]) { st.doorOpen[tg] = o; st.events.push({ e: o ? 'door' : 'doorshut', g: tg }); } });
  lv.moss.forEach((m, i) => { st.moss[i] = Math.max(0, st.moss[i] - dt); if (st.moss[i] <= 0 && ship.light < LIGHT_MAX && dist(m.x, m.y, ship.x, ship.y) < 70) { st.moss[i] = 28; ship.light++; ship.regen = 0; st.events.push({ e: 'moss', x: m.x, y: m.y }); } });
  lv.spores.forEach((sp, i) => { if (!st.spores[i] && dist(sp.x, sp.y, ship.x, ship.y) < 280) { st.spores[i] = true; const e = spawnEnemy(st, 'spore', sp.x, sp.y); e.mode = 'beep'; e.cool = 3.2; st.events.push({ e: 'beep', x: sp.x, y: sp.y }); } });
  if (st.introT <= 0) {
    lv.waves.forEach((w, i) => {
      if (st.waves[i] || dist(w.x, w.y, ship.x, ship.y) > WAVE_R) return;
      st.waves[i] = true;
      if (w.type === 'w') spawnRing(st, 'wisp', 6, .4);
      else if (w.type === 'b') { spawnRing(st, 'hunter', 4, .55); spawnRing(st, 'wisp', 2, .5); }
      else if (w.type === 'm') { spawnRing(st, 'magpie', 2, 1); spawnRing(st, 'wisp', 3, .5); }
      else { spawnRing(st, 'spitter', 3, .7); spawnRing(st, 'wisp', 3, .5); }
      st.events.push({ e: 'wave', type: w.type });
    });
    if (lv.boss && !st.bossSpawned && got === st.ff.length && st.ff.length) { st.bossSpawned = true; riseBoss(st); st.events.push({ e: 'rising' }); st.shake = .5; }
    // the ring: once the ship is well inside, the roots close and the guardian wakes. The gate stays shut until the guardian falls
    if (st.arena && !st.arenaClosed && !st.bossDead) {
      const A = st.arena, b = st.enemies.find(e => e.type === 'boss');
      if (b && b.lurk && dist(ship.x, ship.y, A.x, A.y) < A.r - 150) {
        st.arenaClosed = true; const d = dist(ship.x, ship.y, A.x, A.y) || 1; A.ex = A.x + (ship.x - A.x) / d * (A.r + 150); A.ey = A.y + (ship.y - A.y) / d * (A.r + 150);
        b.lurk = false; b.roar = 1.1; b.tele = 0; if (b.variant === 'mother') { b.mode = 'closed'; b.cool = 2.5; }
        st.events.push({ e: 'boss', variant: b.variant }); st.events.push({ e: 'gate', x: A.x, y: A.y }); st.shake = .8; cueStory(st, 'boss');
      }
    }
    st.ambientT -= dt;
    if (st.ambientT <= 0) { st.ambientT = rnd(7, 11); if (st.enemies.filter(e => e.type !== 'lurker').length < 2 && !st.nestOpen) st.queue.push({ type: 'wisp', t: 0 }); }
  }
  for (let i = st.queue.length - 1; i >= 0; i--) {
    const q = st.queue[i]; q.t -= dt;
    if (q.t <= 0) { const p = pickSpawnPoint(st); if (p) { const e = spawnEnemy(st, q.type, p[0], p[1]); if (q.type === 'hunter') { e.mode = 'circle'; e.cool = rnd(1.5, 3); } } st.queue.splice(i, 1); }
  }

  /* nest */
  const wasOpen = st.nestOpen;
  st.nestOpen = got === st.ff.length && st.bossDead;
  if (st.nestOpen && !wasOpen) { st.events.push({ e: 'nest' }); say(st, 'nest'); }
  if (st.nestOpen) {
    const c = Math.floor(ship.x / CELL), r = Math.floor(ship.y / CELL);
    if (st.phase === 'play' && lv.nest.some(n => n.c === c && n.r === r)) { st.phase = 'complete'; st.completeT = 7; finishSea(st); st.events.push({ e: 'complete' }); }
  }
  return null;
}

// the sea is crossed: close the tally and write it into the captain's log
function finishSea(st) {
  st.stats.time = st.time;
  st.log[st.idx] = { t: Math.round(st.time), h: st.stats.hurt, d: st.stats.dark, s: st.stats.swaps, k: st.stats.kills, x: st.stats.dashes, f: st.ff.filter(f => f.st === 1).length, n: st.ff.length, when: Date.now() };
}
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function logLine(log) {
  const L = Object.values(log || {}); if (!L.length) return '';
  const sum = k => L.reduce((a, r) => a + (r[k] || 0), 0), t = sum('t');
  return `${L.length} sea${L.length === 1 ? '' : 's'} · ${sum('f')} fireflies · ${sum('h')} light${sum('h') === 1 ? '' : 's'} lost · ${sum('d') ? `${sum('d')} time${sum('d') === 1 ? '' : 's'} dark · ` : 'never went dark · '}${t >= 3600 ? `${Math.floor(t / 3600)} h ${Math.round(t % 3600 / 60)} min` : `${Math.max(1, Math.round(t / 60))} min`} at sea`;
}
function snapshot(st) {
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
  const s = st.ship;
  return {
    t: 's', idx: st.idx, ph: st.phase, ct: r1(st.completeT), it: r1(st.introT), tm: r2(st.time),
    sh: [r1(s.x), r1(s.y), r2(s.a), r1(s.vx), r1(s.vy), r2(s.shieldA), r2(s.lan[0].a), r2(s.lan[1].a), s.light, r2(s.inv), r2(s.mass), r2(s.dash), r2(shieldArc(st)), r2(s.pod ? s.pod.a : 0), r2(s.pod ? s.pod.len : 0), r1(podReach(st)), r1(s.drone ? s.drone.x : 0), r1(s.drone ? s.drone.y : 0), r1(s.drone ? s.drone.z : 0), r2(s.dashCool)],
    gm: st.gems.map(g => g ? [g.k, g.tier, g.mix || 0] : 0), hd: st.hold.slice(), gt: st.gemTaken.map(b => b ? 1 : 0).join(''),
    dp: st.drops.map(d => [d.id, r1(d.x), r1(d.y), d.k]), ck: st.chunks.map(c => [c.id, r1(c.x), r1(c.y), c.hot ? 1 : c.barb ? 2 : 0]), sl: st.slime.map(z => [z.id, r1(z.x), r1(z.y), r1(z.r), r2(z.life / z.life0), z.hot ? 2 : z.lit ? 3 : z.nap ? 1 : 0]),
    wb: st.webs.map(w => [w.id, r1(w.x), r1(w.y), r2(w.life / w.life0)]), tc: st.torches.map(z => [z.id, r1(z.x), r1(z.y), r2(z.life / z.life0)]),
    cr: st.crew.map(c => [c.st, r2(c.travel), c.travel > 0 && c.from !== undefined ? c.from : -1]),
    bl: st.bullets.map(b => [b.id, r1(b.x), r1(b.y), r2(b.a), b.k || '']),
    bb: st.blobs.map(b => [b.id, r1(b.x), r1(b.y), b.ref ? 1 : 0, b.goo ? 1 : 0]),
    en: st.enemies.map(e => [e.id, e.type, r1(e.x), r1(e.y), r2(e.hp / (e.variant ? BOSS_DEF[e.variant].hp : ETYPES[e.type].hp)), e.flash > 0 ? 1 : 0, r2(e.mouth || 0), r2(e.t), e.mode || '', r2(e.eng || 0), e.slow > 0 ? 1 : 0, e.burn > 0 ? 1 : 0, r2(e.face || 0), r1(e.v || 0), e.crack > 0 ? 1 : 0, e.exposed > 0 ? 1 : 0, e.barb > 0 ? 1 : 0, e.stuck > 0 ? 1 : 0, r1(e.flare || 0), e.variant || '', r2(e.tele || 0), r2(e.roar || 0), r2(e.heartT || 0), e.lurk ? 1 : 0, r2(e.sink || 0)]),
    cg: st.cages.map(c => c.open ? -1 : r2(c.hp / 6)), ms: st.moss.map(t => t <= 0 ? 1 : 0),
    ff: st.ff.map(f => [r1(f.x), r1(f.y), f.st]),
    cp: st.cps.map(b => b ? 1 : 0).join(''), bc: st.beacon.map(r2), dr: DOOR_GROUPS.map(g => st.doorOpen[g] ? 1 : 0), dm: st.dim ? 1 : 0,
    no: st.nestOpen ? 1 : 0, bd: st.bossDead ? 1 : 0, ar: st.arena ? [Math.round(st.arena.x), Math.round(st.arena.y), st.arena.r, st.arenaClosed ? 1 : 0] : 0,
    stt: st.phase !== 'play' ? [r1(st.stats.time), st.stats.hurt, st.stats.dark, st.stats.swaps, st.stats.kills, st.stats.dashes] : 0, jl: st.phase === 'end' ? logLine(st.log) : undefined,
    cu: cut && !cut.remote ? [cut.id, cut.i, cut.lines[cut.i][0], cut.lines[cut.i][1], cut.place, cut.lines.length] : 0,
    bi: (() => { const b = st.enemies.find(e => e.type === 'boss'); return b ? [r1(b.cool), r1(b.lungeT || 0), b.mode || '', b.variant, b.exposed > 0 ? 1 : 0, b.crack > 0 ? 1 : 0, r2(b.v || 0), r2(b.roar || 0)] : 0; })(),
    sc: st.scene[0] || 0,
    sk: r2(st.shake), ht: r2(st.hurtT), pz: !$('s-refit').hidden ? 2 : mode === 'tv' ? (!net.has(0) ? 4 : ctl.paused.some(Boolean) ? 1 : [0, 1].some(k => net.has(k) && !ctl.ready[k]) ? 3 : 0) : !$('s-menu').hidden ? 1 : 0,
    ev: st.events.splice(0),
  };
}

/* ------------------------------------------------------------------ copilot (practice alone) */
// A medium-competent partner: picks the station the human is not using by what is happening, steers along a
// grid path, aims with a little lag and scatter, and never dodges. Deliberately not optimal.
const copilot = {
  think: 0, path: null, pathT: 0, target: null, aim: 0, react: 0, idleT: 0, stuckT: 0, unstick: 0, unstickDir: null, lastDir: null,
  reset() { this.think = 0; this.path = null; this.pathT = 0; this.target = null; this.react = 0; this.idleT = 0; this.stuckT = 0; this.unstick = 0; this.lastDir = null; },
  objective(st) {
    const { ship, lv } = st;
    const near = (p) => dist(p.x, p.y, ship.x, ship.y);
    if (st.nestOpen) return { x: lv.nestC.x, y: lv.nestC.y, why: 'nest' };
    const stolen = st.ff.filter(f => f.st === 2); if (stolen.length) return { x: stolen[0].x, y: stolen[0].y, why: 'magpie' };
    let best = null;
    const cur = this.target;
    const consider = (p, why, bias) => { const d = near(p) + bias - (cur && dist(p.x, p.y, cur.x, cur.y) < 30 ? 140 : 0); if (!best || d < best.d) best = { x: p.x, y: p.y, why, d }; };   // stick with the current goal unless something is clearly better
    st.ff.forEach(f => { if (f.st === 0) consider(f, 'firefly', 0); });
    lv.gems.forEach((g, i) => { if (!st.gemTaken[i] && st.hold.length < HOLD_MAX) consider(g, 'gem', 150); });
    st.drops.forEach(d => { if (st.hold.length < HOLD_MAX) consider(d, 'gem', 0); });
    lv.beacons.forEach((b, i) => { if (st.beacon[i] < 1 && !b.timed) consider({ x: b.x, y: b.y + 120 }, 'beacon', 250); });
    lv.cages.forEach((c, i) => { if (!st.cages[i].open) consider({ x: c.x, y: c.y + 110 }, 'beacon', 200); });
    lv.moss.forEach((m, i) => { if (st.moss[i] <= 0 && ship.light <= 2) consider(m, 'firefly', -100); });
    if (best) return best;
    if (lv.boss && !st.bossDead && lv.bossKind === 'mother') return { x: lv.boss.x, y: lv.boss.y + 260, why: 'boss' };
    if (lv.boss && !st.bossDead) { const b = st.enemies.find(e => e.type === 'boss'); if (b && !b.lurk) return { x: ship.x, y: ship.y, why: 'wait' }; }
    return { x: lv.nestC.x, y: lv.nestC.y + 120, why: 'wait' };
  },
  // Dijkstra over the cells, 8-connected, with a cost for hugging walls so the route keeps to the middle of corridors
  findPath(st, tx, ty) {
    const { lv, ship } = st, cols = lv.cols, rows = lv.rows;
    const sc = clamp(Math.floor(ship.x / CELL), 0, cols - 1), sr = clamp(Math.floor(ship.y / CELL), 0, rows - 1);
    const tc = clamp(Math.floor(tx / CELL), 0, cols - 1), tr = clamp(Math.floor(ty / CELL), 0, rows - 1);
    const ok = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !isSolid(st, c, r);
    const N = cols * rows, cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const open8 = (c, r) => { let n = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && ok(c + dc, r + dr)) n++; return n; };
    const penalty = new Float32Array(N); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (ok(c, r)) penalty[r * cols + c] = (8 - open8(c, r)) * .9;
    const goal = tr * cols + tc, start = sr * cols + sc; cost[start] = 0; prev[start] = start;
    const heap = [[0, start]];
    const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    let found = -1;
    while (heap.length) {
      const [cst, cur] = pop(); if (done[cur]) continue; done[cur] = 1; if (cur === goal) { found = cur; break; }
      const c = cur % cols, r = (cur - c) / cols;
      for (const [dc, dr, L] of dirs) {
        const nc = c + dc, nr = r + dr; if (!ok(nc, nr)) continue;
        if (dc && dr && (!ok(c + dc, r) || !ok(c, r + dr))) continue;   // no squeezing through diagonal gaps
        const ni = nr * cols + nc, nc2 = cst + L * (1 + (ni === goal ? 0 : penalty[ni]));
        if (nc2 < cost[ni]) { cost[ni] = nc2; prev[ni] = cur; push([nc2, ni]); }
      }
    }
    if (found < 0) return null;
    const path = []; for (let i = found; i !== prev[i]; i = prev[i]) { const c = i % cols; path.push([(c + .5) * CELL, ((i - c) / cols + .5) * CELL]); }
    path.reverse(); if (path.length) path[path.length - 1] = [tx, ty]; else path.push([tx, ty]); return path;
  },
  // can the ship fly straight from a to b without clipping rock? three rails: the centre line and both flanks
  clear(st, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, px = -uy * SHIP_R * .85, py = ux * SHIP_R * .85, n = Math.ceil(d / 18);
    for (let i = 0; i <= n; i++) { const x = x0 + ux * d * i / n, y = y0 + uy * d * i / n; if (solidAt(st, x, y) || solidAt(st, x + px, y + py) || solidAt(st, x - px, y - py)) return false; }
    return true;
  },
  drive(st, dt, ob, combat, foes) {
    const { ship } = st, sp = Math.hypot(ship.vx, ship.vy);
    this.pathT -= dt;
    if (this.pathT <= 0 || !this.path || !this.target || dist(ob.x, ob.y, this.target.x, this.target.y) > 40) { this.target = ob; this.path = this.findPath(st, ob.x, ob.y); this.pathT = .5; }
    // string-pulling: drop waypoints we can already see past, then aim at the farthest visible point within reach
    const P = this.path || [[ob.x, ob.y]];
    let guard = 0; while (P.length > 1 && guard++ < 6 && this.clear(st, ship.x, ship.y, P[1][0], P[1][1])) P.shift();
    let k = 0; for (let i = 1; i < Math.min(P.length, 6); i++) { if (dist(P[i][0], P[i][1], ship.x, ship.y) > 230) break; if (this.clear(st, ship.x, ship.y, P[i][0], P[i][1])) k = i; else break; }
    const wx = P[k][0], wy = P[k][1], d = dist(wx, wy, ship.x, ship.y), goalD = dist(ob.x, ob.y, ship.x, ship.y);
    if (ob.why === 'beacon' && goalD < 60) return { x: 0, y: 0 };
    if (ob.why === 'wait' && goalD < 100) return { x: 0, y: 0 };
    let dx = (wx - ship.x) / (d || 1), dy = (wy - ship.y) / (d || 1);
    let mag = combat ? .62 : .82;
    // slow for a sharp corner coming up
    if (k + 1 < P.length && d < 150) { const nx = P[k + 1][0] - wx, ny = P[k + 1][1] - wy, nd = Math.hypot(nx, ny) || 1, turn = Math.acos(clamp((dx * nx + dy * ny) / nd, -1, 1)); if (turn > 1) mag *= .55; else if (turn > .5) mag *= .78; }
    if (goalD < 110) mag *= Math.max(.25, goalD / 110);
    // keep off the rock: probes around the hull push away from nearby walls
    let fx = 0, fy = 0;
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; if (solidAt(st, ship.x + Math.cos(a) * (SHIP_R + 24), ship.y + Math.sin(a) * (SHIP_R + 24))) { fx -= Math.cos(a) * .55; fy -= Math.sin(a) * .55; } }
    // and off shadows the shield is not facing, whirls, and anything charging
    const arc = shieldArc(st);
    foes.forEach(e => {
      const ed = dist(e.x, e.y, ship.x, ship.y) || 1, ex = (ship.x - e.x) / ed, ey = (ship.y - e.y) / ed;
      if (e.type === 'whirl') { if (ed < 280) { fx += ex * (1 - ed / 280) * 1.2; fy += ey * (1 - ed / 280) * 1.2; } return; }
      if (e.type === 'boss' && (e.mode === 'burrow' || e.mode === 'rumble')) { if (ed < 260) { const qx = ed < 12 ? Math.cos(ship.a) : ex, qy = ed < 12 ? Math.sin(ship.a) : ey; fx += qx * 1.8; fy += qy * 1.8; } return; }   // something is coming up under the ship: get off it
      if ((e.type === 'carapace' || e.type === 'boss') && (e.mode === 'charge' || e.mode === 'windup') && ed < 320) { const side = (ship.x - e.x) * e.dvy - (ship.y - e.y) * e.dvx > 0 ? 1 : -1; fx += -e.dvy * side * 1.1 + ex * .3; fy += e.dvx * side * 1.1 + ey * .3; return; }
      if (e.type === 'spore' || STATIC[e.type] || e.eng > 0) return;
      const covered = Math.abs(adiff(Math.atan2(e.y - ship.y, e.x - ship.x), ship.shieldA)) < arc / 2;
      if (!covered && ed < 120) { fx += ex * (1 - ed / 120) * .9; fy += ey * (1 - ed / 120) * .9; }
    });
    // lean against a current, and cancel sideways drift so corners do not throw the ship into the wall
    const cu = curAt(st, ship.x, ship.y); if (cu) { fx -= cu[0] * .5; fy -= cu[1] * .5; }
    const along = ship.vx * dx + ship.vy * dy, lx = ship.vx - along * dx, ly = ship.vy - along * dy;
    let ix = dx * mag + fx - lx / SHIP_MAX * .9, iy = dy * mag + fy - ly / SHIP_MAX * .9;
    const im = Math.hypot(ix, iy) || 1; if (im > 1) { ix /= im; iy /= im; }
    // wedged against something: back off the way we came for a moment, then replan
    if (this.unstick > 0) { this.unstick -= dt; if (this.unstick <= 0) { this.path = null; this.pathT = 0; } return this.unstickDir; }
    if (Math.hypot(ix, iy) > .3 && sp < 28 && goalD > 70) { this.stuckT += dt; if (this.stuckT > 1.1) { this.stuckT = 0; this.unstick = .55; const a = Math.atan2(iy, ix) + Math.PI + rnd(-1, 1); this.unstickDir = { x: Math.cos(a) * .7, y: Math.sin(a) * .7 }; } } else this.stuckT = Math.max(0, this.stuckT - dt);
    return { x: ix, y: iy };
  },
  update(st, dt) {
    const { ship, lv } = st, human = st.crew[0], meC = st.crew[1];
    const foes = st.enemies.filter(e => e.mode !== 'hide' && dist(e.x, e.y, ship.x, ship.y) < 380);
    const threats = st.blobs.filter(b => { const d = dist(b.x, b.y, ship.x, ship.y); return d < 260 && (b.vx * (ship.x - b.x) + b.vy * (ship.y - b.y)) > 0; });
    const beaconNear = lv.beacons.findIndex((b, i) => st.beacon[i] < 1 && dist(b.x, b.y, ship.x, ship.y) < 330);
    const nearest = foes.reduce((a, e) => (!a || dist(e.x, e.y, ship.x, ship.y) < dist(a.x, a.y, ship.x, ship.y)) ? e : a, null);
    const combat = foes.length > 0 || threats.length > 0;
    /* choose a station, but not too eagerly */
    this.think -= dt;
    if (this.think <= 0) {
      this.think = combat ? 1.4 : 2.2;
      const free = s => human.st !== s;
      const lightFor = (x, y) => Math.abs(adiff(Math.atan2(y - ship.y, x - ship.x), ship.a)) < LANTERN_ARC / 2 ? 1 : 2;
      let want = -1;
      if (this.idleT > 2.5 && free(0)) want = 0;   // nothing to shoot from here: get the ship moving instead
      else if (combat) {
        const diving = foes.some(e => e.mode === 'dive' || e.mode === 'lunge');
        if ((threats.length || diving) && free(3) && human.st !== 3) want = 3;
        else if (nearest) { const L = lightFor(nearest.x, nearest.y); want = free(L) ? L : free(L === 1 ? 2 : 1) ? (L === 1 ? 2 : 1) : free(3) ? 3 : 0; }
      } else if (beaconNear >= 0) { const b = lv.beacons[beaconNear], L = lightFor(b.x, b.y); want = free(L) ? L : free(0) ? 0 : (L === 1 ? 2 : 1); }
      else want = free(0) ? 0 : 1;
      if (want < 0 || !free(want)) want = [0, 1, 3, 2].find(free);
      if (want !== meC.st) { setStation(1, want); this.react = .3; this.idleT = 0; }
    }
    if (meC.st < 0 || meC.travel > 0) return { x: 0, y: 0 };
    this.react = Math.max(0, this.react - dt);
    if (this.react > 0) return { x: 0, y: 0 };
    /* act */
    this.idleT = meC.st === 1 || meC.st === 2 ? this.idleT : 0;
    if (meC.st === 0) {
      let ob = this.objective(st);
      const bloom = st.enemies.find(e => e.type === 'spore' && e.mode === 'bloom' && dist(e.x, e.y, ship.x, ship.y) < (e.v || 0) + 140);
      if (bloom) { const d0 = dist(bloom.x, bloom.y, ship.x, ship.y) || 1; const ax = (ship.x - bloom.x) / d0, ay = (ship.y - bloom.y) / d0; const sk = seek(st, { x: ship.x, y: ship.y, r: SHIP_R, id: 0 }, ship.x + ax * 500, ship.y + ay * 500); return { x: sk.x * .9, y: sk.y * .9 }; }
      return this.drive(st, dt, ob, combat, st.enemies.filter(e => e.mode !== 'hide' && dist(e.x, e.y, ship.x, ship.y) < 360));
    }
    if (meC.st === 3) {
      let tx = null, ty = null;
      if (threats.length) { tx = threats[0].x; ty = threats[0].y; }
      else if (nearest) { tx = nearest.x; ty = nearest.y; }
      if (tx === null) return { x: 0, y: 0 };
      const a = Math.atan2(ty - ship.y, tx - ship.x) + Math.sin(st.time * .7) * .12;
      return { x: Math.cos(a), y: Math.sin(a) };
    }
    // a light: pick something in this lantern's half, lead a little, scatter a little
    const centre = meC.st === 1 ? ship.a : ship.a + Math.PI;
    const inArc = (x, y) => Math.abs(adiff(Math.atan2(y - ship.y, x - ship.x), centre)) < LANTERN_ARC / 2 + .1;
    let tgt = null;
    const cand = foes.filter(e => inArc(e.x, e.y)).sort((a, b) => dist(a.x, a.y, ship.x, ship.y) - dist(b.x, b.y, ship.x, ship.y));
    if (cand.length) { const e = cand[0], tt = dist(e.x, e.y, ship.x, ship.y) / BULLET_SPEED; tgt = { x: e.x + e.vx * tt * .6, y: e.y + e.vy * tt * .6 }; }
    else if (beaconNear >= 0 && inArc(lv.beacons[beaconNear].x, lv.beacons[beaconNear].y)) tgt = lv.beacons[beaconNear];
    else { const ci = lv.cages.findIndex((c, i) => !st.cages[i].open && dist(c.x, c.y, ship.x, ship.y) < 380 && inArc(c.x, c.y)); if (ci >= 0) tgt = lv.cages[ci]; }
    if (!tgt) { this.idleT += dt; if (this.idleT > 2.5) this.think = Math.min(this.think, .1); return { x: 0, y: 0 }; }
    this.idleT = 0;
    const want = Math.atan2(tgt.y - ship.y, tgt.x - ship.x) + Math.sin(st.time * 2.3) * .09;
    this.aim = lerpAngle(this.aim, want, Math.min(1, dt * 6));
    return { x: Math.cos(this.aim), y: Math.sin(this.aim) };
  },
};

/* ------------------------------------------------------------------ audio */
const audio = {
  ctx: null, muted: false, quiet: false,
  init() { try { this.muted = localStorage.getItem('ls-muted') === '1'; MUSIC.setEnabled(localStorage.getItem('ls-music') !== '0'); } catch (e) {} this.updateBtn(); },
  /* Sound has to survive a phone. Three things a phone does to it:
     - the ring/silent switch mutes Web Audio on an iPhone unless the page says it is playing media. It says so (the audio session, where the browser
       has one; a silent looping clip everywhere else on iOS, which has the same effect). With the mic open the session is a call instead.
     - a call, Siri, a notification, the other app, the mic opening: the audio context is stopped ("suspended", or "interrupted" on iOS). Any state
       that is not running is resumed: on every tap, when the page comes back, when the state changes, and once a second from the frame loop.
     - a context the browser closed outright is replaced, and the music rebuilt on the new one. (music.js has its own watchdog for the graph.) */
  ensure() {
    if (this.quiet) return;
    if (this.ctx && this.ctx.state === 'closed') this.ctx = null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const fresh = !this.made; this.ctx = new AC(); this.made = true;
      MUSIC.init(this.ctx, !fresh); MUSIC.setMute(this.muted);
      this.ctx.onstatechange = () => this.wake();
      this.session(voice.on);
    }
    this.unmute();
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  },
  wake() { if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed' && document.visibilityState === 'visible') this.ctx.resume().catch(() => {}); },
  session(call) { try { if (navigator.audioSession) navigator.audioSession.type = call ? 'play-and-record' : 'playback'; } catch (e) {} },
  unmute() {
    if (this.unmuted) return;
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios) { this.unmuted = true; return; }
    try {
      if (!this.sil) {
        const n = 4000, b = new Uint8Array(44 + n), dv = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
        w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true); b.fill(128, 44);
        this.sil = document.createElement('audio'); this.sil.loop = true; this.sil.setAttribute('playsinline', ''); this.sil.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
      }
      const p = this.sil.play(); if (p && p.then) p.then(() => { this.unmuted = true; }).catch(() => {});
    } catch (e) {}
  },
  toggle() { this.muted = !this.muted; try { localStorage.setItem('ls-muted', this.muted ? '1' : '0'); } catch (e) {} this.updateBtn(); MUSIC.setMute(this.muted); if (!this.muted) { this.ensure(); this.tone(660, .15, 'sine', .05); } },
  toggleMusic() { MUSIC.setEnabled(!MUSIC.enabled); try { localStorage.setItem('ls-music', MUSIC.enabled ? '1' : '0'); } catch (e) {} this.updateBtn(); if (MUSIC.enabled) this.ensure(); },
  updateBtn() { $('btn-sound').textContent = this.muted ? '🔇' : '🔊'; $('btn-music').textContent = MUSIC.enabled ? 'Music: on' : 'Music: off'; },
  tone(freq, dur, type = 'sine', gain = .08, when = 0, slide) {
    if (this.muted || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .01); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + .05);
  },
  noise(dur = .3, gain = .06, freq = 900) {
    if (this.muted || !this.ctx) return;
    const c = this.ctx, n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = .9; g.gain.value = gain;
    s.connect(f).connect(g).connect(c.destination); s.start();
  },
  lastShot: 0,
  shoot() { const n = performance.now(); if (n - this.lastShot < 70) return; this.lastShot = n; this.tone(880, .07, 'triangle', .018, 0, 440); },
  pop(big) { this.noise(big ? .4 : .2, big ? .07 : .04, big ? 400 : 1200); this.tone(big ? 110 : 330, big ? .4 : .18, 'triangle', .04, 0, big ? 50 : 160); },
  block() { this.tone(1200, .12, 'sine', .04, 0, 1600); },
  hurt() { this.tone(120, .35, 'sawtooth', .05, 0, 60); this.noise(.3, .05, 300); },
  firefly(n) { const sc = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5]; const f = sc[(n - 1) % sc.length]; this.tone(f, .45, 'sine', .06); this.tone(f * 2, .25, 'triangle', .015); },
  checkpoint() { [659.25, 880, 1318.5].forEach((f, i) => this.tone(f, .5, 'sine', .05, i * .09)); },
  beacon() { [440, 554.37, 659.25, 880].forEach((f, i) => this.tone(f, .6, 'sine', .05, i * .08)); },
  door() { this.tone(110, 1.1, 'sine', .06, 0, 220); this.noise(.6, .04, 500); },
  nest() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, .7, 'sine', .05, i * .12)); },
  talk(who) { const f = (CAST[who] || {}).tone || 392; for (let i = 0; i < 3; i++) this.tone(f * (1 + i * .06), .07, who === 'dark' ? 'sawtooth' : 'triangle', .025, i * .09); },
  dark() { [330, 262, 196].forEach((f, i) => this.tone(f, .6, 'sine', .06, i * .2)); },
  complete() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.tone(f, .8, 'sine', .055, i * .11)); },
  wave() { this.tone(196, .5, 'sine', .04, 0, 150); },
  boss() { this.tone(80, 1.2, 'sawtooth', .05, 0, 40); this.noise(.8, .05, 150); },
  spit() { this.tone(240, .15, 'square', .015, 0, 120); },
  dive() { this.tone(900, .25, 'sine', .03, 0, 300); },
  lunge() { this.noise(.25, .06, 250); this.tone(70, .3, 'sawtooth', .04); },
  steal() { [880, 740, 620].forEach((f, i) => this.tone(f, .18, 'square', .025, i * .08)); },
  bump() { this.noise(.12, .03, 200); },
  regen() { this.tone(1046.5, .25, 'sine', .025); },
  gem() { [784, 1046.5, 1568].forEach((f, i) => this.tone(f, .35, 'triangle', .04, i * .07)); },
  fit(tier) { [523.25, 659.25, 783.99].slice(0, 1 + tier).forEach((f, i) => this.tone(f, .5, 'sine', .05, i * .1)); this.noise(.2, .03, 2000); },
  dash() { this.noise(.35, .07, 700); this.tone(200, .3, 'sawtooth', .03, 0, 600); },
  burst() { this.noise(.3, .07, 500); this.tone(160, .3, 'triangle', .05, 0, 60); },
  chunk() { this.tone(1800, .06, 'square', .02, 0, 900); this.noise(.08, .03, 3000); },
  spike() { this.tone(2200, .08, 'square', .025, 0, 400); this.noise(.12, .04, 2500); },
  grab() { this.tone(300, .25, 'sine', .04, 0, 120); },
  eat() { this.tone(140, .35, 'sine', .06, 0, 70); this.noise(.25, .03, 400); this.tone(880, .15, 'sine', .02, .2); },
  clank() { this.tone(2600, .05, 'square', .02, 0, 1200); },
  combo() { [0, .09, .18].forEach((w, i) => this.tone(520 + i * 160, .25, 'triangle', .045, w)); this.tone(1040, .5, 'sine', .03, .3); },
  ignite() { this.noise(.3, .05, 1600); this.tone(180, .25, 'sawtooth', .03, 0, 60); },
  web() { this.tone(900, .08, 'sine', .025, 0, 1500); },
  torch() { this.tone(660, .3, 'triangle', .035, 0, 990); this.noise(.2, .02, 3000); },
  cage() { this.noise(.4, .06, 2200); this.tone(330, .4, 'triangle', .04, 0, 110); },
  beep() { [0, .4, .8, 1.2, 1.6, 2, 2.3, 2.6, 2.8, 3].forEach(w => this.tone(1400, .08, 'square', .03, w)); },
  crack() { this.noise(.35, .08, 900); this.tone(220, .4, 'sawtooth', .05, 0, 80); },
  rear() { this.tone(90, .5, 'sawtooth', .04, 0, 160); },
  maw() { this.tone(60, 1.2, 'sine', .07, 0, 140); this.noise(.8, .03, 200); },
};

/* ------------------------------------------------------------------ rendering */
const canvas = $('c'), ctx = canvas.getContext('2d');
const dark = document.createElement('canvas'), dctx = dark.getContext('2d');
const mini = $('mini'), mctx = mini.getContext('2d');
let dpr = 1, scale = 1, cssW = 0, cssH = 0;
const cam = { x: 0, y: 0, init: false };
const shipScreen = { x: 0, y: 0 };
const particles = [], rings = [];
let hitStop = 0, zoom = 1, baseScale = 1, kick = 0, bossCard = null, phaseCard = null;
function ring(x, y, r0, r1, life, col, w = 2) { rings.push({ x, y, r0, r1, life, life0: life, col, w }); if (rings.length > 24) rings.shift(); }

/* how hard the picture works. The canvas keeps its place in the layout but its own resolution is dpr, and dpr is the screen's (2 at most, 1 on a TV,
   and never more than a sensible width) times a step the frame loop lowers when frames run long and raises again when there is room. A phone that is
   struggling gets a softer picture instead of a slow, hot one; steps 2 and 3 also drop the light shafts, half the motes and the lit bark */
const quality = { level: 0, base: 1, slowT: 0, fastT: 0, ema: 16.7, work: 4, cool: false };
const Q_STEPS = [1, .82, .66, .5];
try { quality.cool = localStorage.getItem('ls-cool') === '1'; } catch (e) {}
function resize() {
  const rect = $('stage').getBoundingClientRect();
  cssW = Math.max(1, rect.width); cssH = Math.max(1, rect.height);
  const screenDpr = TV ? 1 : Math.min(2, window.devicePixelRatio || 1);
  quality.base = screenDpr * Math.min(1, (TV ? 1280 : 1600) / (Math.max(cssW, cssH * .6) * screenDpr));
  dpr = quality.base * Q_STEPS[quality.level];
  pad.x = cssW / 2; pad.y = cssH * .56; pad.r = Math.round(Math.min(cssW * .33, cssH * .24));
  canvas.width = dark.width = Math.round(cssW * dpr); canvas.height = dark.height = Math.round(cssH * dpr);
  baseScale = Math.min(cssW / VIEW_W, cssH / (VIEW_W * 1.3)); scale = baseScale * zoom;
}
function qualityTick(gap, work) {
  if (gap > 120) return;                       // a tab coming back, not a slow frame
  const Q = quality, target = Q.cool ? 33.4 : 16.7;
  Q.ema += (gap - Q.ema) * .06; Q.work += (work - Q.work) * .06;
  if (Q.ema > target * 1.3) { Q.slowT += gap; Q.fastT = 0; }
  else { Q.slowT = Math.max(0, Q.slowT - gap * 2); Q.fastT = Q.work < target * .28 ? Q.fastT + gap : 0; }
  if (Q.slowT > 2500 && Q.level < Q_STEPS.length - 1) { Q.level++; Q.slowT = 0; Q.fastT = 0; resize(); }
  else if (Q.fastT > 30000 && Q.level > 0) { Q.level--; Q.fastT = 0; Q.slowT = 0; resize(); }
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 100));

function spawnParticles(x, y, color, n, speed, size = 2, life = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = speed * (.3 + Math.random());
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: (.8 + Math.random() * .8) / life, color, size: size * (.6 + Math.random() * .8) });
  }
}
// a soft round light. Each colour is painted once into a small sprite and stamped from then on: a fresh radial gradient per glow was a large part of every frame
const glowSprites = new Map();
function glow(g, x, y, r, rgb, a0) {
  if (!(a0 > 0) || !(r > 0)) return;
  const key = String(rgb); let sp = glowSprites.get(key);
  if (!sp) {
    if (glowSprites.size > 96) { const grd = g.createRadialGradient(x, y, 0, x, y, r); grd.addColorStop(0, `rgba(${rgb},${a0})`); grd.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2); return; }
    sp = document.createElement('canvas'); sp.width = sp.height = 192; const c = sp.getContext('2d'), grd = c.createRadialGradient(96, 96, 0, 96, 96, 96);
    grd.addColorStop(0, `rgba(${key},1)`); grd.addColorStop(1, `rgba(${key},0)`); c.fillStyle = grd; c.fillRect(0, 0, 192, 192); glowSprites.set(key, sp);
  }
  const ga = g.globalAlpha; g.globalAlpha = ga * Math.min(1, a0); g.drawImage(sp, x - r, y - r, r * 2, r * 2); g.globalAlpha = ga;
}
/* the fireflies: little beetles with a lit tail and a blur of wings. One that is waiting hovers about its spot in a lazy figure of eight with quick
   darts in it, and leans toward the lantern and flashes faster when the ship comes near; one aboard faces the way it flies and draws a thread of
   light behind it; a stolen one flashes in a panic and a caged one beats about its cage. Where each was last frame is kept here, for facing and trail */
const flies = [];
function drawFly(g, f, i, t, dt, v) {
  const p = i * 2.399, heart = !!(v.lv.fireflies[i] && v.lv.fireflies[i].heart), aboard = f.st === 1;
  let x = f.x, y = f.y, near = 0;
  if (f.st === 0) {
    const dx = v.ship.x - f.x, dy = v.ship.y - f.y, d = Math.hypot(dx, dy) || 1, dart = Math.pow(Math.max(0, Math.sin(t * .7 + p * 3)), 8);
    near = clamp(1 - (d - 110) / 200, 0, 1);
    x += Math.sin(t * .9 + p) * 11 + Math.sin(t * 2.7 + p * 2) * 4 + Math.cos(t * 6 + p) * 8 * dart + dx / d * 13 * near;
    y += Math.sin(t * 1.8 + p * 2) * 6 + Math.cos(t * 2.1 + p) * 3 + Math.sin(t * 6 + p) * 8 * dart + dy / d * 13 * near;
  } else if (f.st === 3) { x += Math.cos(t * 5 + p) * 5; y += Math.sin(t * 6.5 + p) * 4; }
  let fx = flies[i];
  if (!fx || Math.hypot(x - fx.x, y - fx.y) > 240) fx = flies[i] = { x, y, a: -Math.PI / 2, sp: 0, tt: 0, tr: [x, y, x, y, x, y] };
  const step = Math.max(dt, .004), vx = (x - fx.x) / step, vy = (y - fx.y) / step, sp = Math.hypot(vx, vy);
  fx.sp = lerp(fx.sp, sp, Math.min(1, dt * 8));
  if (sp > 5) fx.a = lerpAngle(fx.a, Math.atan2(vy, vx), Math.min(1, dt * (aboard ? 12 : 7)));
  fx.tt += dt; if (fx.tt > .04) { fx.tt = 0; fx.tr.unshift(fx.x, fx.y); fx.tr.length = 6; }
  fx.x = x; fx.y = y;
  // the flash: a slow swell and a quick fade, each to its own beat; never quite out, so one can always be found
  const fl = Math.pow(.5 + .5 * Math.sin(t * (f.st === 2 ? 11 : f.st === 3 ? 2.4 : 1.7 + near * 2.2) + p * 1.9), 3);
  const b = (f.st === 3 ? .55 : 1) * (heart ? .78 + .22 * fl : .5 + .5 * fl), big = aboard ? 1.1 : heart ? 2.1 : 1.7, rgb = heart ? '255,226,150' : '216,255,122';
  const ca = Math.cos(fx.a), sa = Math.sin(fx.a), tx = x - ca * 2.6 * big, ty = y - sa * 2.6 * big;
  g.globalCompositeOperation = 'lighter';
  if (fx.sp > 45 && quality.level < 2) {   // a thread of light behind one that is moving
    g.lineCap = 'round'; let px = tx, py = ty;
    for (let k = 0; k < 3; k++) { g.strokeStyle = `rgba(${rgb},${(.34 - k * .1) * b})`; g.lineWidth = (3.2 - k * .9) * big; g.beginPath(); g.moveTo(px, py); px = fx.tr[k * 2]; py = fx.tr[k * 2 + 1]; g.lineTo(px, py); g.stroke(); }
    g.lineCap = 'butt';
  }
  glow(g, tx, ty, (aboard ? 11 : 13) * big + 10 * fl, rgb, (aboard ? .5 : .6) * b);
  g.globalCompositeOperation = 'source-over';
  g.save(); g.translate(x, y); g.rotate(fx.a); g.scale(big, big);
  // wings: two pale blades, beating too fast to follow
  const beat = Math.sin(t * 47 + p * 5);
  g.fillStyle = `rgba(214,240,255,${.2 + .16 * Math.abs(beat)})`;
  for (let sgn = -1; sgn <= 1; sgn += 2) { const wa = sgn * (1.85 + .5 * beat); g.beginPath(); g.ellipse(.8 + Math.cos(wa) * 4.6, Math.sin(wa) * 4.6, 4.9, 1.8, wa, 0, TAU); g.fill(); }
  // the beetle: head and wing case, dark with a warm rim so it reads against its own light
  g.fillStyle = '#2b2314'; g.strokeStyle = 'rgba(255,214,150,.55)'; g.lineWidth = .7;
  g.beginPath(); g.ellipse(1.9, 0, 2.7, 2.1, 0, 0, TAU); g.fill(); g.stroke();
  g.beginPath(); g.arc(4.7, 0, 1.3, 0, TAU); g.fill(); g.stroke();
  // the tail: the lantern itself
  g.fillStyle = heart ? `rgba(255,240,196,${.6 + .4 * b})` : `rgba(240,255,184,${.6 + .4 * b})`;
  g.beginPath(); g.ellipse(-2.7, 0, 3.7, 2.5, 0, 0, TAU); g.fill();
  g.fillStyle = `rgba(255,255,255,${.25 + .75 * fl})`; g.beginPath(); g.arc(-3.1, 0, .9 + .8 * fl, 0, TAU); g.fill();
  g.restore();
}
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177; h ^= h >> 16; return (h >>> 0) / 4294967296; };

/* the Hollow: a flooded night forest, one palette per sea. sky top and bottom; bark body and its lit face; the rim light; moss; the far haze and the near canopy; the light shafts; the motes in the air; the darkness between lights; the water */
const PAL = [
  { sky: ['#0c1e21', '#050d0f'], bark: [36, 29, 18], lit: [112, 90, 54], rim: '222,196,140', moss: '126,206,110', haze: '70,130,120', canopy: '4,16,17', fg: '2,9,9', shaft: '190,236,206', mote: '222,255,170', dark: '3,8,8', water: '90,170,160' },
  { sky: ['#1c130c', '#0a0605'], bark: [46, 32, 18], lit: [128, 92, 50], rim: '236,196,130', moss: '196,156,72', haze: '120,90,50', canopy: '20,12,7', fg: '8,5,3', shaft: '255,206,146', mote: '255,224,150', dark: '6,4,2', water: '170,130,70' },
  { sky: ['#0b1822', '#040810'], bark: [30, 36, 42], lit: [88, 108, 120], rim: '176,214,232', moss: '96,186,206', haze: '70,110,130', canopy: '6,16,24', fg: '2,6,10', shaft: '166,214,242', mote: '196,242,255', dark: '2,5,9', water: '90,160,190' },
  { sky: ['#120c26', '#050310'], bark: [38, 28, 52], lit: [98, 76, 134], rim: '206,176,255', moss: '156,116,226', haze: '80,60,130', canopy: '12,8,28', fg: '4,2,10', shaft: '176,146,246', mote: '216,196,255', dark: '3,2,8', water: '110,90,180' },
  { sky: ['#1a0909', '#070303'], bark: [50, 24, 18], lit: [136, 64, 42], rim: '255,176,124', moss: '244,126,64', haze: '120,50,40', canopy: '26,8,6', fg: '8,3,2', shaft: '255,156,106', mote: '255,186,126', dark: '6,2,2', water: '170,70,50' },
];
const palFor = idx => PAL[Math.min(PAL.length - 1, Math.max(0, idx | 0))];
const SERIF = 'ui-rounded, "SF Pro Rounded", "Nunito", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';   // the name is older than the choice: it is a rounded sans now, the same as the page
const BRASS = '214,186,124';

// a brass frame: two hairlines and a small flourish at each corner, the way a lacquer panel is edged
// brass that catches the light: a gradient across the panel, so each corner sits in a different tone
function brassGrad(g, x, y, w, h, bright) {
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  const c = bright ? ['#fff3c8', '#d2ad5e', '#fff0bd', '#a98538', '#f3dc9c'] : ['#f3dc9c', '#a8853f', '#ecd08a', '#7a5c24', '#d9b86a'];
  [0, .26, .5, .74, 1].forEach((o, i) => gr.addColorStop(o, c[i])); return gr;
}
function brassFrame(g, x, y, w, h, a = 1, bright) {
  g.save(); g.globalAlpha *= a; g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 1; g.strokeRect(x - .5, y - .5, w + 1, h + 1);   // the dark seat the brass sits in
  const gr = brassGrad(g, x, y, w, h, bright);
  g.strokeStyle = gr; g.lineWidth = 1.5; g.strokeRect(x + .75, y + .75, w - 1.5, h - 1.5);
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; g.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
  g.strokeStyle = `rgba(${BRASS},.3)`; g.strokeRect(x + 6.5, y + 6.5, w - 13, h - 13);
  // the corners: a double bracket, two curls meeting at a bead, a leaf, a highlight
  [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([cx, cy, sx, sy]) => {
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3.2; g.beginPath(); g.moveTo(cx + sx * 2.5, cy + sy * 20); g.lineTo(cx + sx * 2.5, cy + sy * 2.5); g.lineTo(cx + sx * 20, cy + sy * 2.5); g.stroke();
    g.strokeStyle = gr; g.lineWidth = 2.2; g.beginPath(); g.moveTo(cx + sx * 2.5, cy + sy * 20); g.lineTo(cx + sx * 2.5, cy + sy * 2.5); g.lineTo(cx + sx * 20, cy + sy * 2.5); g.stroke();
    g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx + sx * 8.5, cy + sy * 8.5); g.quadraticCurveTo(cx + sx * 14, cy + sy * 8.5, cx + sx * 16.5, cy + sy * 15.5); g.stroke();
    g.beginPath(); g.moveTo(cx + sx * 8.5, cy + sy * 8.5); g.quadraticCurveTo(cx + sx * 8.5, cy + sy * 14, cx + sx * 15.5, cy + sy * 16.5); g.stroke();
    g.lineWidth = 1; g.beginPath(); g.moveTo(cx + sx * 12.5, cy + sy * 12.5); g.quadraticCurveTo(cx + sx * 14.5, cy + sy * 10.5, cx + sx * 17.5, cy + sy * 13.5); g.stroke();
    g.fillStyle = gr; g.beginPath(); g.arc(cx + sx * 8.5, cy + sy * 8.5, 2.1, 0, TAU); g.fill();
    g.fillStyle = '#fff0c0'; g.beginPath(); g.arc(cx + sx * 16.1, cy + sy * 15.9, 1.2, 0, TAU); g.fill();
    g.beginPath(); g.arc(cx + sx * 7.7, cy + sy * 7.7, .8, 0, TAU); g.fill();
  });
  g.restore();
}
// the wood under the brass: a tile of warm wavy streaks, drawn once
let woodPat = null;
function woodPattern(g) {
  if (woodPat) return woodPat;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const w = c.getContext('2d'); w.lineCap = 'round';
  for (let i = 0; i < 110; i++) {
    const h1 = hash(i * 13, 7), h2 = hash(i * 29, 3), h3 = hash(i, 11), y = h1 * 128, amp = 1.5 + 5 * h2, ph = h3 * TAU;
    w.strokeStyle = `rgba(255,200,130,${.015 + .045 * h3 * h3})`; w.lineWidth = .6 + 2.4 * h2;
    w.beginPath(); for (let x = 0; x <= 256; x += 6) w.lineTo(x, y + Math.sin(x / 256 * TAU + ph) * amp + Math.sin(x / 256 * TAU * 6 + ph * 3) * 1.3); w.stroke();
  }
  for (let i = 0; i < 5; i++) { const h = hash(i * 3, 29); w.strokeStyle = 'rgba(0,0,0,.12)'; w.lineWidth = 1.2; w.beginPath(); for (let x = 0; x <= 256; x += 6) w.lineTo(x, h * 128 + Math.sin(x / 256 * TAU + h * 9) * 4); w.stroke(); }
  return woodPat = g.createPattern(c, 'repeat');
}
// a lacquer plaque: dark wood, a sheen across the top, grain, and its brass frame
function plaque(g, x, y, w, h, a = 1) {
  g.save(); g.globalAlpha *= a;
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(28,19,11,.975)'); gr.addColorStop(1, 'rgba(9,6,4,.985)');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.fillStyle = woodPattern(g); g.fillRect(x, y, w, h);
  const sh = g.createLinearGradient(0, y, 0, y + h * .5); sh.addColorStop(0, 'rgba(255,220,160,.045)'); sh.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = sh; g.fillRect(x, y, w, h * .5);
  g.restore(); brassFrame(g, x, y, w, h, a);
}
// a title rule: a hairline either side of a brass diamond
function rule(g, cx, y, w, a = 1) {
  g.save(); g.globalAlpha *= a; const gr = brassGrad(g, cx - w / 2, y - 6, w, 12);
  g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - w / 2, y + 2); g.lineTo(cx - 14, y + 2); g.moveTo(cx + 14, y + 2); g.lineTo(cx + w / 2, y + 2); g.stroke();
  g.strokeStyle = gr; g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx - w / 2, y + .5); g.lineTo(cx - 14, y + .5); g.moveTo(cx + 14, y + .5); g.lineTo(cx + w / 2, y + .5); g.stroke();
  g.fillStyle = gr; g.beginPath(); g.moveTo(cx, y - 4.5); g.lineTo(cx + 5, y + .5); g.lineTo(cx, y + 5.5); g.lineTo(cx - 5, y + .5); g.closePath(); g.fill();
  g.fillStyle = '#fff0c0'; g.beginPath(); g.moveTo(cx, y - 2); g.lineTo(cx + 2.5, y + .5); g.lineTo(cx, y + 3); g.lineTo(cx - 2.5, y + .5); g.closePath(); g.fill();
  g.fillStyle = gr; g.beginPath(); g.arc(cx - 9.5, y + .5, 1.7, 0, TAU); g.fill(); g.beginPath(); g.arc(cx + 9.5, y + .5, 1.7, 0, TAU); g.fill();
  g.restore();
}

// a layer of trunks: tapering columns with a bend and a branch or two, seeded by their chunk, sliding with the camera
function drawTrunks(g, camx, camy, factor, chunk, count, wScale, rgb, alpha, t) {
  const ox = camx * factor, oy = camy * factor * .3;
  const c0 = Math.floor((ox - cssW / 2) / chunk) - 1, c1 = Math.floor((ox + cssW / 2) / chunk) + 1;
  g.fillStyle = `rgba(${rgb},${alpha})`; g.strokeStyle = g.fillStyle; g.lineCap = 'round';
  for (let cx = c0; cx <= c1; cx++) for (let i = 0; i < count; i++) {
    const h1 = hash(cx * 11 + i * 131, i * 17 + 3), h2 = hash(cx * 5 + i * 29, 101 + i), h3 = hash(cx + i * 7, 9 - i);
    const x = cx * chunk + h1 * chunk - ox + cssW / 2, w = wScale * (.6 + h2 * .9), bend = (h2 - .5) * w * 1.6, sway = Math.sin(t * .25 + h3 * 6) * 2, top = -40 - oy * .5, base = cssH + 40 - oy * .5;
    g.beginPath(); g.moveTo(x - w * .5 + sway, top); g.quadraticCurveTo(x - w * .8 + bend, (top + base) / 2, x - w * 1.15, base); g.lineTo(x + w * 1.15, base); g.quadraticCurveTo(x + w * .8 + bend, (top + base) / 2, x + w * .5 + sway, top); g.closePath(); g.fill();
    g.lineWidth = w * .22;
    for (let b = 0; b < 2; b++) {
      const hy = hash(cx * 3 + b, i * 13 + b), dir = hash(b, cx * 7 + i) > .5 ? 1 : -1, y = top + (base - top) * (.1 + hy * .4), L = chunk * (.22 + .28 * hash(b + 5, cx * 3 + i + 1));
      g.beginPath(); g.moveTo(x + dir * w * .5, y); g.quadraticCurveTo(x + dir * L * .5, y - L * .2, x + dir * L, y - L * .5); g.stroke();
    }
  }
}
// the motes: pollen and spore drifting in the air, rising slowly, each on its own slow breath
function drawMotes(g, camx, camy, factor, chunk, count, size, rgb, alpha, t) {
  const ox = camx * factor, oy = camy * factor;
  const c0 = Math.floor((ox - cssW / 2) / chunk) - 1, c1 = Math.floor((ox + cssW / 2) / chunk) + 1;
  const r0 = Math.floor((oy - cssH / 2) / chunk) - 1, r1 = Math.floor((oy + cssH / 2) / chunk) + 1;
  g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgb(${rgb})`; if (quality.level >= 2) count = Math.ceil(count / 2);
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) for (let i = 0; i < count; i++) {
    const h1 = hash(cx * 7 + i * 131, cy * 13 + i * 17), h2 = hash(cx * 3 + i * 29, cy * 5 + i * 101), h3 = hash(cx + i, cy - i);
    const u = ((t * (5 + 8 * h3) / chunk + h2) % 1 + 1) % 1, dx = Math.sin(t * (.25 + h3 * .3) + h1 * 9) * 14;
    const sx = cx * chunk + h1 * chunk - ox + cssW / 2 + dx, sy = cy * chunk + (1 - u) * chunk - oy + cssH / 2;
    const a = alpha * Math.sin(u * Math.PI) * (.4 + .6 * (.5 + .5 * Math.sin(t * (1 + h3 * 2) + h1 * 20)));
    if (a < .02) continue;
    g.globalAlpha = a; g.beginPath(); g.arc(sx, sy, size * (.6 + h3), 0, TAU); g.fill();
    if (h3 > .72) { g.globalAlpha = a * .22; g.beginPath(); g.arc(sx, sy, size * 3.6, 0, TAU); g.fill(); }
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
// light through gaps in the canopy: a few slanting shafts that breathe
function drawShafts(g, rgb, strength, t, camx) {
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const h = hash(i * 7, 3), x0 = cssW * (.05 + h * .9) - camx * .03 + Math.sin(t * .11 + i) * 30, w = 30 + 60 * hash(i, 11), a = strength * (.55 + .45 * Math.sin(t * .23 + i * 2)), run = cssH * .32;
    const gr = g.createLinearGradient(x0, 0, x0 + run, cssH); gr.addColorStop(0, `rgba(${rgb},${a * .22})`); gr.addColorStop(.6, `rgba(${rgb},${a * .06})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.beginPath(); g.moveTo(x0 - w, 0); g.lineTo(x0 + w, 0); g.lineTo(x0 + w * 1.4 + run, cssH); g.lineTo(x0 - w * 1.8 + run, cssH); g.closePath(); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
}
// everything behind the water: sky, the gap in the canopy, far trunks in the haze, nearer trunks dark, light, motes
function drawForest(g, P, camx, camy, t, dim) {
  const sky = g.createLinearGradient(0, 0, 0, cssH); sky.addColorStop(0, P.sky[0]); sky.addColorStop(1, P.sky[1]); g.fillStyle = sky; g.fillRect(0, 0, cssW, cssH);
  g.globalCompositeOperation = 'lighter'; glow(g, cssW * .78 - camx * .015, cssH * .04 - camy * .015, cssH * .6, P.shaft, dim ? .05 : .1); g.globalCompositeOperation = 'source-over';
  drawTrunks(g, camx, camy, .08, 140, 1, 13, P.haze, .13, t);
  drawTrunks(g, camx, camy, .16, 230, 1, 22, P.canopy, .55, t);
  drawMotes(g, camx, camy, .2, 260, 3, 1.1, P.mote, .42, t);
  drawTrunks(g, camx, camy, .3, 420, 1, 44, P.canopy, .85, t);
  if (quality.level < 2) drawShafts(g, P.shaft, dim ? .35 : 1, t, camx);
  drawMotes(g, camx, camy, .42, 320, 2, 1.7, P.mote, .6, t);
}
// leaves hanging into the top of the frame, nearer than anything: the Hollow closing over you
function drawCanopy(g, P, camx, camy, t) {
  const factor = 1.3, chunk = 230, ox = camx * factor, c0 = Math.floor((ox - cssW / 2) / chunk) - 1, c1 = Math.floor((ox + cssW / 2) / chunk) + 1;
  g.fillStyle = `rgba(${P.fg},.9)`; g.strokeStyle = g.fillStyle; g.lineCap = 'round';
  for (let cx = c0; cx <= c1; cx++) {
    const h1 = hash(cx * 17, 5), h2 = hash(cx * 3, 77), h3 = hash(cx, 31); if (h3 < .3) continue;
    const x = cx * chunk + h1 * chunk - ox + cssW / 2, L = 36 + 60 * h2, sway = Math.sin(t * .5 + h1 * 7) * 4;
    g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, -10); g.quadraticCurveTo(x + sway * 2, L * .5, x + sway, L); g.stroke();
    for (let k = 0; k < 5; k++) {
      const u = .2 + k * .19, lx = x + sway * 2 * u, ly = L * u, side = k % 2 ? 1 : -1, ls = 8 + 8 * hash(cx + k, 9);
      g.save(); g.translate(lx, ly); g.rotate(side * (.8 + .4 * h2)); g.beginPath(); g.ellipse(side * ls, 0, ls, ls * .4, 0, 0, TAU); g.fill(); g.restore();
    }
  }
}

function drawStars(g, camx, camy, factor, chunk, count, size, alpha) {
  const ox = camx * factor, oy = camy * factor;
  const c0 = Math.floor((ox - cssW / 2) / chunk) - 1, c1 = Math.floor((ox + cssW / 2) / chunk) + 1;
  const r0 = Math.floor((oy - cssH / 2) / chunk) - 1, r1 = Math.floor((oy + cssH / 2) / chunk) + 1;
  g.fillStyle = '#dfe4ff';
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) for (let i = 0; i < count; i++) {
    const h1 = hash(cx * 7 + i * 131, cy * 13 + i * 17), h2 = hash(cx * 3 + i * 29, cy * 5 + i * 101), h3 = hash(cx + i, cy - i);
    const sx = cx * chunk + h1 * chunk - ox + cssW / 2, sy = cy * chunk + h2 * chunk - oy + cssH / 2;
    g.globalAlpha = alpha * (.4 + .6 * h3);
    g.beginPath(); g.arc(sx, sy, size * (.5 + h3), 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
}
/* the banks: knotted root and bark bulging into the water, roots reaching out of it, grain and knots through the body, moss along the top.
   None of it moves, so it is painted once per tile of TILE_CELLS cells and kept. Each tile is kept twice: dim, as bark looks far from the lantern,
   and lit, as it looks beside it. Every frame the dim tiles in view are stamped, then the lit ones near the ship through a soft round mask */
const TILE_CELLS = 4, TILE = TILE_CELLS * CELL;
const terrain = { lv: null, res: 0, pal: null, dim: new Map(), lit: new Map(), budget: 0, layer: document.createElement('canvas') };
function paintBanks(g, lv, P, c0, r0, c1, r1, f) {
  const C64 = 64; g.save(); g.scale(CS, CS);   // the brushwork was made for 64-unit squares: paint in those and let the canvas scale it
  const rock = (c, r) => c < 0 || r < 0 || c >= lv.cols || r >= lv.rows || lv.grid[r][c] === '#';
  const edgeCell = (c, r) => !(rock(c - 1, r) && rock(c + 1, r) && rock(c, r - 1) && rock(c, r + 1) && rock(c - 1, r - 1) && rock(c + 1, r - 1) && rock(c - 1, r + 1) && rock(c + 1, r + 1));
  const bark = (k, a) => `rgba(${Math.round(P.bark[0] + (P.lit[0] - P.bark[0]) * k)},${Math.round(P.bark[1] + (P.lit[1] - P.bark[1]) * k)},${Math.round(P.bark[2] + (P.lit[2] - P.bark[2]) * k)},${a})`;
  c0 = Math.max(0, c0); r0 = Math.max(0, r0); c1 = Math.min(lv.cols - 1, c1); r1 = Math.min(lv.rows - 1, r1);
  let any = false; g.lineCap = 'round';
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (lv.grid[r][c] !== '#' || !edgeCell(c, r)) continue; any = true;
    const x = (c + .5) * C64, y = (r + .5) * C64, hb = hash(c, r), hc = hash(r, c);
    const bx = x + (hb - .5) * 8, by = y + (hc - .5) * 8, br = C64 * (.6 + hb * .08);
    g.fillStyle = bark(.25 + .75 * f, .6 + .4 * f); blobPath(g, bx, by, br, 0, hb * 9, 5); g.fill();
    g.strokeStyle = `rgba(${P.rim},${.05 + .3 * f})`; g.lineWidth = 1.5; g.stroke();
    const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]].filter(([dc, dr]) => !rock(c + dc, r + dr));
    if (dirs.length && hb > .3) {
      const [dc, dr] = dirs[Math.floor(hc * dirs.length)], px = -dr, py = dc; g.strokeStyle = bark(.3 + .5 * f, .8);
      for (let k = 0; k < 2; k++) {
        const hk = hash(c * 7 + k, r * 3 + k), sx = bx + dc * br * .7 + px * (hk - .5) * 30, sy = by + dr * br * .7 + py * (hk - .5) * 30, L = 16 + 22 * hk, sw = (hk - .5) * 36;
        g.lineWidth = 3 - 1.2 * k; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + dc * L * .6 + px * sw * .5, sy + dr * L * .6 + py * sw * .5, sx + dc * L + px * sw, sy + dr * L + py * sw); g.stroke();
      }
    }
  }
  g.fillStyle = bark(.45 * f, 1);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { if (lv.grid[r][c] !== '#') continue; any = true; g.fillRect(c * C64 - 2, r * C64 - 2, C64 + 4, C64 + 4); }
  if (!any) { g.restore(); return false; }
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (lv.grid[r][c] !== '#') continue;
    const h = hash(c * 3, r * 7), h2 = hash(r * 5, c * 13), x = c * C64 + 6 + h * 52, y = r * C64 + 6 + h2 * 52;
    g.strokeStyle = `rgba(${P.lit.join(',')},${.07 + .05 * h2})`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - 10 - h * 16); g.quadraticCurveTo(x + (h2 - .5) * 10, y, x + (h - .5) * 4, y + 10 + h2 * 16); g.stroke();
    if (h > .82) { g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, 5 + h2 * 5, 3 + h * 4, h * 3, 0, TAU); g.stroke(); }
    if (edgeCell(c, r) && !rock(c, r - 1)) {
      g.fillStyle = `rgba(${P.moss},${.3 + .6 * f})`;
      for (let k = 0; k < 4; k++) { const hk = hash(c * 5 + k, r * 11 - k); g.beginPath(); g.ellipse(c * C64 + 8 + k * 16 + (hk - .5) * 6, r * C64 - 2 + hk * 5, 9 + hk * 5, 4 + hk * 3, 0, 0, TAU); g.fill(); }
    }
  }
  g.restore(); return true;
}
// one tile, painted on first need (a few per frame at most, all of them on the first frame of a sea) and dropped oldest-first past the cap. null: not painted yet; false: nothing but water there
function terrainTile(lv, P, tc, tr, lit) {
  const M = lit ? terrain.lit : terrain.dim, key = tc + ',' + tr; let e = M.get(key);
  if (e !== undefined) { M.delete(key); M.set(key, e); return e; }
  if (terrain.budget <= 0) return null;
  const px = Math.max(8, Math.round(TILE * terrain.res)), cv = document.createElement('canvas'); cv.width = cv.height = px;
  const g = cv.getContext('2d'); g.setTransform(px / TILE, 0, 0, px / TILE, -tc * TILE * px / TILE, -tr * TILE * px / TILE);
  const any = paintBanks(g, lv, P, tc * TILE_CELLS - 1, tr * TILE_CELLS - 1, (tc + 1) * TILE_CELLS, (tr + 1) * TILE_CELLS, lit ? 1 : 0);
  if (any) terrain.budget--; else cv.width = cv.height = 0;
  e = any ? cv : false; M.set(key, e);
  const cap = lit ? 20 : 30; let live = 0;   // the lit disc can touch 16 tiles at once: keep fewer than that and they are repainted every frame M.forEach(x => { if (x) live++; });
  if (live > cap) for (const [k, x] of M) { if (x) { x.width = x.height = 0; M.delete(k); if (--live <= cap) break; } }
  return e;
}
function drawTerrain(lv, P, s, x0, y0, x1, y1, S, offx, offy) {
  const res = baseScale * quality.base;
  if (terrain.lv !== lv || terrain.pal !== P || Math.abs(terrain.res - res) > .01) {
    terrain.dim.forEach(x => { if (x) x.width = x.height = 0; }); terrain.lit.forEach(x => { if (x) x.width = x.height = 0; });
    terrain.dim.clear(); terrain.lit.clear(); terrain.lv = lv; terrain.pal = P; terrain.res = res; terrain.budget = 999;
  } else terrain.budget = 2;
  const tc0 = Math.max(0, Math.floor(x0 / TILE)), tc1 = Math.min(Math.ceil(lv.cols / TILE_CELLS) - 1, Math.floor(x1 / TILE)), tr0 = Math.max(0, Math.floor(y0 / TILE)), tr1 = Math.min(Math.ceil(lv.rows / TILE_CELLS) - 1, Math.floor(y1 / TILE));
  const stamp = (g, tc, tr, lit) => {
    const e = terrainTile(lv, P, tc, tr, lit);
    if (e) g.drawImage(e, tc * TILE, tr * TILE, TILE + .7, TILE + .7);
    else if (e === null && !lit) { g.fillStyle = `rgb(${P.bark})`; for (let r = tr * TILE_CELLS; r < Math.min(lv.rows, (tr + 1) * TILE_CELLS); r++) for (let c = tc * TILE_CELLS; c < Math.min(lv.cols, (tc + 1) * TILE_CELLS); c++) if (lv.grid[r][c] === '#') g.fillRect(c * CELL - 1, r * CELL - 1, CELL + 2, CELL + 2); }
  };
  for (let tr = tr0; tr <= tr1; tr++) for (let tc = tc0; tc <= tc1; tc++) stamp(ctx, tc, tr, false);
  if (quality.level >= 2) return;
  // the lit bark near the lantern: the lit tiles, cut to a soft disc around the ship on a layer of their own, laid over the dim ones
  const R = 560, L = terrain.layer, g = L.getContext('2d');
  if (L.width !== canvas.width || L.height !== canvas.height) { L.width = canvas.width; L.height = canvas.height; }
  const dx0 = Math.max(0, Math.floor((s.x - R) * S + offx)), dy0 = Math.max(0, Math.floor((s.y - R) * S + offy)), dx1 = Math.min(L.width, Math.ceil((s.x + R) * S + offx)), dy1 = Math.min(L.height, Math.ceil((s.y + R) * S + offy));
  if (dx1 <= dx0 || dy1 <= dy0) return;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(dx0, dy0, dx1 - dx0, dy1 - dy0);
  g.save(); g.beginPath(); g.rect(dx0, dy0, dx1 - dx0, dy1 - dy0); g.clip(); g.setTransform(S, 0, 0, S, offx, offy);
  const lc0 = Math.max(tc0, Math.floor((s.x - R) / TILE)), lc1 = Math.min(tc1, Math.floor((s.x + R) / TILE)), lr0 = Math.max(tr0, Math.floor((s.y - R) / TILE)), lr1 = Math.min(tr1, Math.floor((s.y + R) / TILE));
  for (let tr = lr0; tr <= lr1; tr++) for (let tc = lc0; tc <= lc1; tc++) stamp(g, tc, tr, true);
  g.globalCompositeOperation = 'destination-in'; glow(g, s.x, s.y, R, '0,0,0', 1); g.restore();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L, dx0, dy0, dx1 - dx0, dy1 - dy0, dx0, dy0, dx1 - dx0, dy1 - dy0); ctx.restore();
}
function blobPath(g, x, y, r, t, seed, k = 3) {
  g.beginPath();
  for (let i = 0; i <= 26; i++) { const an = i / 26 * TAU, rr = r * (1 + .1 * Math.sin(an * k + t * 4 + seed)); g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
  g.closePath();
}
function eyes(g, x, y, dx, dy, r, col = '#efe6ff') { g.fillStyle = col; g.beginPath(); g.arc(x - dx, y + dy, r, 0, TAU); g.fill(); g.beginPath(); g.arc(x + dx, y + dy, r, 0, TAU); g.fill(); }

// a leaf: a pointed oval with its stem at (x, y), pointing along ang
function leafPath(g, x, y, len, w, ang) { g.save(); g.translate(x, y); g.rotate(ang); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * .5, -w, len, 0); g.quadraticCurveTo(len * .5, w, 0, 0); g.closePath(); g.restore(); }
/* the creatures of the Hollow. Every one is something of the forest the Dark has hollowed out: moths, an owl, a magpie, a toadstool,
   a bark gall, a stag beetle, a pitcher plant, a pike, a leaf eddy, a puffball, a thistle burr, and the Dark itself, a cowl of smoke and root.
   Pale eyes and a violet rim mark them all as its. The telegraphs are unchanged: pink for a dive, a windup or a crack, a glowing mouth before a spit */
function drawEnemy(g, e, t, shipx, shipy) {
  const r = e.r, RIM = 'rgba(196,150,255,0.75)', INK = '#120722', PALE = '#efe6ff';
  if (e.type === 'lurker' && e.mode === 'hide') {
    // only a pair of eyes in the dark water, brighter as the ship comes near
    const d = dist(e.x, e.y, shipx, shipy), a = clamp(1 - (d - 120) / 260, 0, .9);
    if (a <= 0) return;
    const blink = Math.sin(t * 1.3 + e.id) > .92 ? .1 : 1;
    g.globalAlpha = a * blink; eyes(g, e.x, e.y, 6, -2, 2.4, '#d9c6ff'); g.globalAlpha = 1;
    return;
  }
  if (e.sink > .02) {
    // going under, or gone: the King leaves a travelling mound, the others just thin into the dark
    const k = 1 - e.sink;
    if (e.variant === 'king' && e.sink > .4) {
      const a = clamp((e.sink - .4) / .6, 0, 1), rr = r * .85, rum = e.mode === 'rumble';
      g.save(); g.globalAlpha *= a;
      g.fillStyle = 'rgba(46,32,20,.9)'; g.beginPath(); g.ellipse(e.x, e.y + 4, rr, rr * .6, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(96,70,44,.95)'; for (let j = 0; j < 7; j++) { const an = j * 2.4 + Math.floor(t * (rum ? 22 : 9) + j) * 1.3, dd = rr * (.25 + .6 * ((j * 37 % 10) / 10)); g.beginPath(); g.arc(e.x + Math.cos(an) * dd, e.y + Math.sin(an) * dd * .6, 5 + (j % 3) * 3, 0, TAU); g.fill(); }
      g.lineWidth = 2; for (let j = 0; j < 3; j++) { const ph = (t * (rum ? 2.6 : 1.3) + j / 3) % 1; g.strokeStyle = `rgba(214,186,124,${(.55 * (1 - ph)).toFixed(3)})`; g.beginPath(); g.ellipse(e.x, e.y + 4, rr * (1 + ph), rr * .6 * (1 + ph), 0, 0, TAU); g.stroke(); }
      if (rum) { g.strokeStyle = `rgba(255,120,90,${(.55 + .35 * Math.sin(t * 28)).toFixed(3)})`; g.lineWidth = 3; g.setLineDash([10, 8]); g.beginPath(); g.arc(e.x, e.y, 112, 0, TAU); g.stroke(); g.setLineDash([]); }
      g.restore();
    }
    if (k < .04) return;
    g.save(); g.globalAlpha *= k; g.translate(e.x, e.y); g.scale(.6 + .4 * k, .3 + .7 * k); g.translate(-e.x, -e.y);
    drawEnemy(g, Object.assign({}, e, { sink: 0 }), t, shipx, shipy); g.restore(); return;
  }
  if (e.type === 'boss' && e.variant && e.lurk) {
    // a guardian still sunk in the nest: low, dim, waiting
    const D = BOSS_DEF[e.variant], look = D.look, big = look === 'boss', k = big ? 1 : D.r / ETYPES[look].r;
    g.save(); g.globalAlpha *= .4; g.translate(e.x, e.y); g.scale(k * .9, k * .55); g.translate(-e.x, -e.y);
    drawEnemy(g, Object.assign({}, e, { type: big ? 'boss' : look, variant: big ? e.variant : undefined, r: big ? e.r : ETYPES[look].r, lurk: false }), t, shipx, shipy);
    g.restore(); glow(g, e.x, e.y, r * 1.4, '120,60,200', .2); return;
  }
  if (e.type === 'boss' && e.variant && BOSS_DEF[e.variant].look !== 'boss') {
    const D = BOSS_DEF[e.variant], look = D.look, k = D.r / ETYPES[look].r;
    g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y, r * 2.2, '120,60,200', .45); g.globalCompositeOperation = 'source-over';
    g.save(); g.translate(e.x, e.y); g.scale(k, k); g.translate(-e.x, -e.y);
    drawEnemy(g, Object.assign({}, e, { type: look, variant: undefined, r: ETYPES[look].r }), t, shipx, shipy);
    g.restore();
    g.strokeStyle = `rgba(255,210,122,${.3 + .2 * Math.sin(t * 3)})`; g.lineWidth = 2; g.setLineDash([6, 9]); g.lineDashOffset = -t * 30; g.beginPath(); g.arc(e.x, e.y, r + 12, 0, TAU); g.stroke(); g.setLineDash([]);
    return;
  }
  g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y, r * 2.4, '120,60,200', e.type === 'boss' ? .5 : .7); g.globalCompositeOperation = 'source-over';
  g.strokeStyle = RIM; g.lineWidth = 1.6;
  if (e.type === 'wisp') {
    // a shadow moth: two pairs of soft wings, a pale eyespot on each, feathered antennae
    const a = Math.atan2(e.vy, e.vx) || 0, flap = .4 + .6 * Math.abs(Math.sin(t * 9 + e.id));
    g.save(); g.translate(e.x, e.y); g.rotate(a); g.fillStyle = INK; g.lineWidth = 1.2;
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(2, 0); g.quadraticCurveTo(7, s * 15 * flap, -4, s * 17 * flap); g.quadraticCurveTo(-6, s * 6, -1, s * 2); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-1, s * 2); g.quadraticCurveTo(-9, s * 13 * flap, -15, s * 9 * flap); g.quadraticCurveTo(-9, s * 3, -3, s); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(239,230,255,.7)'; g.beginPath(); g.arc(0, s * 9.5 * flap, 2, 0, TAU); g.fill(); g.fillStyle = INK;
    }
    g.beginPath(); g.ellipse(-2, 0, 7, 2.6, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(239,230,255,.5)'; g.beginPath(); g.moveTo(4, -1); g.quadraticCurveTo(8, -3, 11, -6); g.moveTo(4, 1); g.quadraticCurveTo(8, 3, 11, 6); g.stroke();
    g.fillStyle = PALE; g.beginPath(); g.arc(4, 0, 1.6, 0, TAU); g.fill();
    g.restore();
  } else if (e.type === 'hunter') {
    // a shadow owl: round head with ear tufts and two great pale eyes; wings wide while it circles, swept back on the dive
    const a = Math.atan2(e.vy, e.vx), dive = e.mode === 'dive', flap = Math.sin(t * (dive ? 22 : 11) + e.id) * (dive ? .25 : .6);
    g.save(); g.translate(e.x, e.y); g.rotate(a); g.fillStyle = INK;
    for (const s of [-1, 1]) {
      const sw = dive ? -14 : 2, span = dive ? 22 : 30;
      g.beginPath(); g.moveTo(-2, s * 5); g.quadraticCurveTo(sw - 8, s * (16 + flap * 8), sw - span, s * (12 + flap * 12)); g.lineTo(sw - span + 6, s * (6 + flap * 6)); g.lineTo(sw - span + 11, s * (9 + flap * 8)); g.quadraticCurveTo(sw - 10, s * 6, -6, s * 1.5); g.closePath(); g.fill(); g.stroke();
    }
    g.beginPath(); g.moveTo(8, 0); g.quadraticCurveTo(4, -9, -8, -7); g.lineTo(-18, -4); g.lineTo(-15, 0); g.lineTo(-18, 4); g.lineTo(-8, 7); g.quadraticCurveTo(4, 9, 8, 0); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.arc(7, 0, 8.5, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(9, -7); g.lineTo(15, -12); g.lineTo(12.5, -4.5); g.closePath(); g.fill(); g.beginPath(); g.moveTo(9, 7); g.lineTo(15, 12); g.lineTo(12.5, 4.5); g.closePath(); g.fill();
    if (dive) { g.strokeStyle = 'rgba(255,120,160,0.9)'; g.beginPath(); g.arc(7, 0, 10.5, 0, TAU); g.stroke(); }
    g.fillStyle = PALE; g.beginPath(); g.arc(9, -3.6, 2.9, 0, TAU); g.fill(); g.beginPath(); g.arc(9, 3.6, 2.9, 0, TAU); g.fill();
    g.fillStyle = '#0d0419'; g.beginPath(); g.arc(10, -3.6, 1.1, 0, TAU); g.fill(); g.beginPath(); g.arc(10, 3.6, 1.1, 0, TAU); g.fill();
    g.fillStyle = '#d6ba7c'; g.beginPath(); g.moveTo(14.5, 0); g.lineTo(10.5, -1.6); g.lineTo(10.5, 1.6); g.closePath(); g.fill();
    g.restore();
  } else if (e.type === 'magpie') {
    // a magpie, as a magpie is: long tail, white shoulders and belly, a glint in the eye, and a gold beak for the thieving
    const a = Math.atan2(e.vy, e.vx), flap = Math.sin(t * 20 + e.id) * .8;
    g.save(); g.translate(e.x, e.y); g.rotate(a); g.fillStyle = '#1a1030';
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(0, s * 4); g.quadraticCurveTo(-6, s * (16 + flap * 8), -20, s * (14 + flap * 10)); g.lineTo(-14, s * (9 + flap * 6)); g.quadraticCurveTo(-8, s * 6, -4, s * 2); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(239,230,255,.85)'; g.beginPath(); g.moveTo(-3, s * 4); g.quadraticCurveTo(-7, s * 9, -12, s * 9.5); g.quadraticCurveTo(-8, s * 5, -5, s * 2.5); g.closePath(); g.fill(); g.fillStyle = '#1a1030';
    }
    g.beginPath(); g.moveTo(14, 0); g.quadraticCurveTo(6, -8, -8, -5); g.lineTo(-30, -2.5); g.lineTo(-33, 0); g.lineTo(-30, 2.5); g.lineTo(-8, 5); g.quadraticCurveTo(6, 8, 14, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(239,230,255,.9)'; g.beginPath(); g.ellipse(-2, 0, 7, 3.2, 0, 0, TAU); g.fill();
    g.fillStyle = '#d6ba7c'; g.beginPath(); g.moveTo(18, 0); g.lineTo(11, -2.5); g.lineTo(11, 2.5); g.closePath(); g.fill();
    g.fillStyle = PALE; g.beginPath(); g.arc(8, -2.5, 1.8, 0, TAU); g.fill();
    g.restore();
  } else if (e.type === 'barnacle' || e.type === 'husk') {
    // a bark gall: a knot grown on the bank with growth rings and rootlets, and a hole with something green looking out of it. A husk is the dead one
    const husk = e.type === 'husk';
    g.fillStyle = husk ? '#231d2c' : '#2a1a0f'; g.strokeStyle = husk ? 'rgba(170,165,190,0.6)' : 'rgba(214,186,124,0.55)'; g.lineWidth = 1.6;
    blobPath(g, e.x, e.y, r, 0, e.id, 5); g.fill(); g.stroke();
    g.strokeStyle = husk ? 'rgba(170,165,190,0.22)' : 'rgba(214,186,124,0.22)'; g.lineWidth = 1; for (let i = 1; i <= 2; i++) { blobPath(g, e.x, e.y, r * (1 - i * .28), 0, e.id, 5); g.stroke(); }
    g.strokeStyle = husk ? 'rgba(170,165,190,0.4)' : 'rgba(214,186,124,0.4)'; g.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) { const a = Math.PI * .55 + i * .3 + hash(e.id, i) * .2; g.beginPath(); g.moveTo(e.x + Math.cos(a) * r * .9, e.y + Math.sin(a) * r * .9); g.quadraticCurveTo(e.x + Math.cos(a) * r * 1.3, e.y + Math.sin(a) * r * 1.3 + 4, e.x + Math.cos(a + .25) * r * 1.6, e.y + Math.sin(a + .25) * r * 1.6 + 6); g.stroke(); }
    g.fillStyle = '#07030d'; g.beginPath(); g.ellipse(e.x, e.y - 3, 7, 5.5, 0, 0, TAU); g.fill();
    if (husk) { g.strokeStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.moveTo(e.x - 6, e.y - 10); g.lineTo(e.x + 2, e.y); g.lineTo(e.x - 3, e.y + 8); g.stroke(); g.globalAlpha = .5 + .5 * Math.sin(t * 6); eyes(g, e.x, e.y - 3, 3, 0, 1.3, '#c9b8ff'); g.globalAlpha = 1; }
    else { const m = e.mouth > 0; g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y - 3, 14, '141,255,106', m ? .8 : .4); g.globalCompositeOperation = 'source-over'; g.fillStyle = m ? '#d8ff7a' : '#8dff6a'; g.beginPath(); g.arc(e.x, e.y - 3, 3.6, 0, TAU); g.fill(); g.fillStyle = '#10200a'; g.beginPath(); g.ellipse(e.x, e.y - 3, 1.2, 2.4, 0, 0, TAU); g.fill(); }
  } else if (e.type === 'carapace') {
    // a stag beetle: wing cases with a seam, a thorax plate, six legs that scrabble on the charge, and a pair of pale mandibles. The crack opens along the seam
    g.save(); g.translate(e.x, e.y); g.rotate(e.face || 0);
    const cracked = e.crack, run = e.mode === 'charge' ? Math.sin(t * 30) * 3 : Math.sin(t * 4 + e.id);
    g.lineWidth = 1.4; g.strokeStyle = 'rgba(214,186,124,0.5)';
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const bx = 8 - i * 11, k = (i % 2 ? 1 : -1) * run; g.beginPath(); g.moveTo(bx, s * 12); g.lineTo(bx + 6 + k, s * 24); g.lineTo(bx + 2 + k, s * 32); g.stroke(); }
    g.fillStyle = '#1b1430'; g.strokeStyle = cracked ? 'rgba(255,150,190,0.9)' : 'rgba(201,194,178,0.85)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(-4, 0, 24, 19, 0, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-4, -17); g.lineTo(-4, 17); g.stroke();
    g.beginPath(); g.ellipse(16, 0, 9, 11, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#2a2140'; g.beginPath(); g.arc(26, 0, 7, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#e6ebf7'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(30, s * 3); g.quadraticCurveTo(44, s * 4, 46, s * 14); g.lineTo(42, s * 13); g.quadraticCurveTo(40, s * 7, 30, s * 7); g.closePath(); g.fill(); g.stroke(); }
    if (cracked) { g.globalCompositeOperation = 'lighter'; glow(g, -4, 0, 22, '255,120,170', .6 + .3 * Math.sin(t * 10)); g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#ff9ac0'; g.lineWidth = 3; g.beginPath(); g.moveTo(-4, -16); g.lineTo(-7, -6); g.lineTo(-1, 2); g.lineTo(-5, 16); g.stroke(); }
    if (e.mode === 'windup') { g.strokeStyle = `rgba(255,120,160,${.5 + .5 * Math.sin(t * 25)})`; g.lineWidth = 3; g.beginPath(); g.ellipse(2, 0, 34, 24, 0, 0, TAU); g.stroke(); }
    g.fillStyle = PALE; g.beginPath(); g.arc(28, -4, 1.8, 0, TAU); g.fill(); g.beginPath(); g.arc(28, 4, 1.8, 0, TAU); g.fill();
    g.restore();
  } else if (e.type === 'siphon') {
    // a pitcher plant rooted in the bank: vines with leaves swaying around it, a veined pitcher, and a lid that lifts as the throat opens to pull
    const open = e.v || 0;
    g.strokeStyle = 'rgba(90,160,90,0.6)'; g.lineWidth = 4; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * .15 + i * Math.PI * .14 + Math.sin(t * 2 + i) * .15, x1 = e.x + Math.cos(a) * r * .8, y1 = e.y + Math.sin(a) * r * .8, cx = e.x + Math.cos(a) * r * 1.5 + Math.sin(t * 3 + i) * 10, cy = e.y + Math.sin(a) * r * 1.5, x2 = e.x + Math.cos(a) * r * 2.1, y2 = e.y + Math.sin(a) * r * 2.1 + Math.sin(t * 2.5 + i) * 8;
      g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke();
      g.fillStyle = 'rgba(70,140,80,0.8)'; leafPath(g, x2, y2, 16, 5, a + Math.sin(t + i) * .3); g.fill(); leafPath(g, cx, cy, 12, 4, a + 1.2); g.fill();
    }
    g.lineCap = 'butt';
    g.beginPath(); g.moveTo(e.x - r * .55, e.y - r * .6); g.bezierCurveTo(e.x - r * 1.05, e.y + r * .2, e.x - r * .7, e.y + r * 1.05, e.x, e.y + r * 1.05); g.bezierCurveTo(e.x + r * .7, e.y + r * 1.05, e.x + r * 1.05, e.y + r * .2, e.x + r * .55, e.y - r * .6); g.closePath();
    g.fillStyle = '#241040'; g.fill(); g.strokeStyle = 'rgba(196,150,255,0.8)'; g.lineWidth = 2.5; g.stroke();
    g.strokeStyle = 'rgba(255,150,200,0.25)'; g.lineWidth = 1.5; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(e.x + i * r * .2, e.y - r * .5); g.quadraticCurveTo(e.x + i * r * .34, e.y + r * .3, e.x + i * r * .16, e.y + r * .95); g.stroke(); }
    if (open > 0.02) { g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y - r * .3, r * 1.6 * open, '255,150,200', .9 * open); g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(255,170,210,${.6 + .4 * open})`; g.beginPath(); g.ellipse(e.x, e.y - r * .3, r * .5 * open, r * .36 * open, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,220,240,.8)'; g.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * .5; g.beginPath(); g.moveTo(e.x + Math.cos(a) * r * .2 * open, e.y - r * .3 + Math.sin(a) * r * .15 * open); g.lineTo(e.x + Math.cos(a) * r * .5 * open, e.y - r * .3 + Math.sin(a) * r * .36 * open); g.stroke(); } }
    g.fillStyle = '#0d0419'; g.beginPath(); g.ellipse(e.x, e.y - r * .62 - open * 16, r * .7, r * .28, -open * .25, 0, TAU); g.fill(); g.strokeStyle = 'rgba(196,150,255,0.8)'; g.lineWidth = 2; g.stroke();
    eyes(g, e.x, e.y + r * .3, 11, 0, 3, PALE);
  } else if (e.type === 'brood') {
    // a great shadow moth: broad wings with hollow eyespots, a furred thorax, an abdomen swollen with glowing eggs, feathered antennae
    const m = e.mouth || 0, flap = .72 + .28 * Math.sin(t * 5 + e.id);
    g.fillStyle = '#1a0b2c'; g.lineWidth = 2;
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(e.x, e.y - r * .4); g.quadraticCurveTo(e.x + s * r * 1.3 * flap, e.y - r * 1.2, e.x + s * r * 1.6 * flap, e.y - r * .2); g.quadraticCurveTo(e.x + s * r * 1.25 * flap, e.y + r * .3, e.x + s * r * .9 * flap, e.y + r * .9); g.quadraticCurveTo(e.x + s * r * .4, e.y + r * .7, e.x, e.y + r * .3); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(239,230,255,.75)'; g.beginPath(); g.ellipse(e.x + s * r * .95 * flap, e.y - r * .35, r * .22, r * .3, s * .4, 0, TAU); g.fill();
      g.fillStyle = '#1a0b2c'; g.beginPath(); g.ellipse(e.x + s * r * .95 * flap, e.y - r * .35, r * .1, r * .15, s * .4, 0, TAU); g.fill();
    }
    g.fillStyle = '#231038'; g.beginPath(); g.ellipse(e.x, e.y + r * .35, r * .32, r * .62, 0, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(e.x, e.y - r * .25, r * .3, r * .32, 0, 0, TAU); g.fill(); g.stroke();
    for (let i = 0; i < 5; i++) { const yy = e.y + r * .05 + i * r * .17, sx = (i % 2 ? 1 : -1) * r * .12; g.fillStyle = `rgba(141,255,106,${.5 + .3 * Math.sin(t * 3 + i)})`; g.beginPath(); g.arc(e.x + sx, yy, 4, 0, TAU); g.fill(); }
    g.strokeStyle = 'rgba(239,230,255,.6)'; g.lineWidth = 1.2; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(e.x + s * 3, e.y - r * .5); g.quadraticCurveTo(e.x + s * r * .5, e.y - r * .9, e.x + s * r * .7, e.y - r * 1.1 + Math.sin(t * 3 + s) * 3); g.stroke(); }
    eyes(g, e.x, e.y - r * .3, 5, 0, 2.6, PALE);
    g.strokeStyle = `rgba(200,255,160,${.5 + m})`; g.lineWidth = 2; g.beginPath(); g.arc(e.x, e.y + r * .9, 6 + m * 8, Math.PI * .1, Math.PI * .9); g.stroke();
  } else if (e.type === 'whirl') {
    // a leaf eddy: three spiral arms of pull with dead leaves riding them inward, and a dark eye of water at the centre
    g.strokeStyle = 'rgba(159,243,236,0.12)'; g.lineWidth = 2;
    for (let i = 0; i < 3; i++) { g.beginPath(); for (let k = 0; k <= 40; k++) { const u = k / 40, a = u * TAU * 1.5 + t * 1.4 + i * TAU / 3, rr = 30 + u * 215; g.lineTo(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr); } g.stroke(); }
    for (let i = 0; i < 15; i++) { const u = ((hash(e.id, i) - t * .07) % 1 + 1) % 1, a = u * TAU * 1.5 + t * 1.4 + (i % 3) * TAU / 3, rr = 30 + u * 215; g.fillStyle = i % 3 ? 'rgba(120,160,70,.55)' : 'rgba(214,186,124,.5)'; leafPath(g, e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr, 11, 3.5, a + Math.PI / 2); g.fill(); }
    const puff = 1 + .1 * Math.sin(t * 2), gr = g.createRadialGradient(e.x, e.y, 2, e.x, e.y, r * puff); gr.addColorStop(0, '#05080f'); gr.addColorStop(1, '#1d2b3f');
    g.fillStyle = gr; g.strokeStyle = '#9ff3ec'; g.lineWidth = 2; g.beginPath(); g.arc(e.x, e.y, r * puff, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(159,243,236,.5)'; g.lineWidth = 1.2; g.beginPath(); for (let k = 0; k <= 30; k++) { const u = k / 30, a = u * TAU * 2 - t * 3, rr = r * puff * (1 - u); g.lineTo(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr); } g.stroke();
  } else if (e.type === 'spore') {
    // a puffball on a short stalk, split at the crown and leaking spores; the bloom is the cloud it lets go
    if (e.mode === 'bloom') {
      const R = e.v || 0; g.globalAlpha = .55; g.fillStyle = '#1a0530'; g.beginPath(); g.arc(e.x, e.y, R, 0, TAU); g.fill(); g.globalAlpha = 1;
      g.strokeStyle = `rgba(200,120,255,${.5 + .3 * Math.sin(t * 5)})`; g.lineWidth = 3; g.setLineDash([8, 10]); g.lineDashOffset = -t * 40; g.beginPath(); g.arc(e.x, e.y, R, 0, TAU); g.stroke(); g.setLineDash([]);
    }
    const beep = e.mode === 'beep' ? (Math.sin(t * 14) > 0 ? 1 : .3) : .6;
    g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y, 40, '255,80,120', .6 * beep); g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#2a0a28'; g.strokeStyle = `rgba(255,120,160,${beep})`; g.lineWidth = 2;
    g.beginPath(); g.moveTo(e.x - 5, e.y + r + 4); g.lineTo(e.x - 4, e.y + r * .6); g.lineTo(e.x + 4, e.y + r * .6); g.lineTo(e.x + 5, e.y + r + 4); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(e.x, e.y, r, r * .9, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = `rgba(255,120,160,${.5 * beep})`; g.lineWidth = 1; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * .5; g.beginPath(); g.moveTo(e.x + Math.cos(a) * r * .35, e.y + Math.sin(a) * r * .3); g.lineTo(e.x + Math.cos(a) * r * .95, e.y + Math.sin(a) * r * .85); g.stroke(); }
    g.fillStyle = `rgba(255,120,160,${beep})`; g.beginPath(); g.arc(e.x, e.y - r * .15, 4.5, 0, TAU); g.fill();
    for (let i = 0; i < 4; i++) { const u = (t * .5 + i * .25) % 1; g.globalAlpha = (1 - u) * .7 * beep; g.beginPath(); g.arc(e.x + Math.sin(t * 2 + i) * 6, e.y - r * .4 - u * 26, 1.6, 0, TAU); g.fill(); } g.globalAlpha = 1;
  } else if (e.type === 'mine') {
    // a thistle burr adrift: long hooked thorns around a seed that glows like a coal
    g.fillStyle = '#231a3a'; g.strokeStyle = `rgba(255,120,160,${.6 + .4 * Math.sin(t * 8 + e.id)})`; g.lineWidth = 1.3;
    g.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU + t * .3, rr = i % 2 ? r * 1.25 : r * .55; g.lineTo(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr); } g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#3a2a52'; g.beginPath(); g.arc(e.x, e.y, r * .5, 0, TAU); g.fill();
    g.fillStyle = Math.sin(t * 8 + e.id) > 0 ? '#ff6a9a' : '#5a2040'; g.beginPath(); g.arc(e.x, e.y, 3, 0, TAU); g.fill();
  } else if (e.type === 'lurker') {
    // a pike out of the dark water: a long body swinging behind a toothy snout, fins out
    const a = Math.atan2(e.vy, e.vx) || 0, wig = Math.sin(t * 18 + e.id);
    g.save(); g.translate(e.x, e.y); g.rotate(a); g.fillStyle = '#0f0620'; g.strokeStyle = 'rgba(255,120,160,0.8)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(18, 0); g.quadraticCurveTo(10, -10, -6, -8); g.quadraticCurveTo(-22, -5 + wig * 3, -34, -9 + wig * 5); g.lineTo(-28, wig * 2); g.lineTo(-34, 9 + wig * 5); g.quadraticCurveTo(-22, 5 + wig * 3, -6, 8); g.quadraticCurveTo(10, 10, 18, 0); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-2, -8); g.lineTo(-10, -16 + wig * 2); g.lineTo(-14, -7); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-2, 8); g.lineTo(-10, 16 - wig * 2); g.lineTo(-14, 7); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(255,120,160,0.5)'; g.beginPath(); g.moveTo(16, 0); g.lineTo(-4, 0); g.stroke();
    g.fillStyle = PALE; for (let k = 0; k < 5; k++) { const x = 13 - k * 4.5; g.beginPath(); g.moveTo(x - 1.4, -1); g.lineTo(x, 3.5); g.lineTo(x + 1.4, -1); g.closePath(); g.fill(); g.beginPath(); g.moveTo(x - 1.4, 1); g.lineTo(x, -3.5); g.lineTo(x + 1.4, 1); g.closePath(); g.fill(); }
    g.fillStyle = '#d9c6ff'; g.beginPath(); g.arc(6, -5.5, 2.4, 0, TAU); g.fill(); g.beginPath(); g.arc(6, 5.5, 2.4, 0, TAU); g.fill();
    g.restore();
  } else if (e.type === 'spitter') {
    // a toadstool that walks: a dark cap with pale spots and gills, a stout stalk on root toes. The cap lifts and the gap beneath glows before it spits
    const m = e.mouth || 0, lift = m * 6, wob = Math.sin(t * 3 + e.id) * 2;
    g.fillStyle = '#1c1030'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(e.x - 9, e.y + 2); g.lineTo(e.x - 7, e.y + 16); g.lineTo(e.x + 7, e.y + 16); g.lineTo(e.x + 9, e.y + 2); g.closePath(); g.fill(); g.stroke();
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(e.x + i * 6, e.y + 16); g.lineTo(e.x + i * 9 + wob * i, e.y + 21); g.stroke(); }
    if (m > 0) { g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y + 2, 18, '200,140,255', m); g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(220,160,255,${.4 + .5 * m})`; g.beginPath(); g.ellipse(e.x, e.y + 1 - lift / 2, 9, 2 + lift * .6, 0, 0, TAU); g.fill(); }
    g.strokeStyle = 'rgba(196,150,255,0.4)'; g.lineWidth = 1; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(e.x + i * 5, e.y - 1 - lift); g.lineTo(e.x + i * 6.5, e.y + 3 - lift); g.stroke(); }
    g.fillStyle = '#2b0f3a'; g.strokeStyle = RIM; g.lineWidth = 1.6; g.beginPath(); g.moveTo(e.x - 22, e.y - lift); g.quadraticCurveTo(e.x - 20, e.y - 22 - lift, e.x, e.y - 24 - lift); g.quadraticCurveTo(e.x + 20, e.y - 22 - lift, e.x + 22, e.y - lift); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(239,230,255,.55)'; for (const [dx, dy, rr] of [[-9, -12, 2.6], [3, -17, 3], [12, -9, 2.2], [-2, -8, 1.6]]) { g.beginPath(); g.arc(e.x + dx, e.y + dy - lift, rr, 0, TAU); g.fill(); }
    eyes(g, e.x, e.y + 7, 4, 0, 1.6, PALE);
  } else {
    // the Big Dark: a tattered cowl of smoke, roots trailing from its hem, a hollow where a face should be with two slit eyes and a tear of a mouth, and one ember where a heart would be
    const heart = e.mode === 'heart', m = e.mouth || 0, sway = Math.sin(t * 1.3 + e.id) * r * .04;
    const hem = []; for (let k = 0; k <= 10; k++) { const u = k / 10, h = hash(e.id, 60 + k); hem.push([e.x - r * .95 + u * r * 1.9 + sway * (1 - u), e.y + r * .72 + (k % 2 ? r * .22 : 0) + h * r * .12 + Math.sin(t * 2 + k) * r * .03]); }
    g.strokeStyle = 'rgba(28,10,48,.95)'; g.lineWidth = 4.5; g.lineCap = 'round';
    hem.forEach(([hx, hy], k) => { if (k % 2) return; const h = hash(e.id, 80 + k); g.beginPath(); g.moveTo(hx, hy - 6); g.quadraticCurveTo(hx + Math.sin(t * 1.4 + k) * 14, hy + r * .3, hx + (h - .5) * 34 + Math.sin(t + k) * 9, hy + r * (.35 + h * .45)); g.stroke(); });
    g.lineCap = 'butt';
    const cowl = () => {
      g.beginPath(); g.moveTo(hem[0][0], hem[0][1]);
      g.quadraticCurveTo(e.x - r * 1.08, e.y - r * .15, e.x - r * .5 + sway, e.y - r * .85);
      g.quadraticCurveTo(e.x - r * .12 + sway, e.y - r * 1.3, e.x + r * .12 + sway * 1.5, e.y - r * 1.45);
      g.quadraticCurveTo(e.x + r * .32 + sway, e.y - r * 1.05, e.x + r * .56 + sway, e.y - r * .8);
      g.quadraticCurveTo(e.x + r * 1.1, e.y - r * .1, hem[10][0], hem[10][1]);
      for (let k = 9; k >= 0; k--) g.lineTo(hem[k][0], hem[k][1]);
      g.closePath();
    };
    { const gr = g.createLinearGradient(0, e.y - r * 1.4, 0, e.y + r); gr.addColorStop(0, '#07020e'); gr.addColorStop(1, '#1a0a2e'); cowl(); g.fillStyle = gr; g.fill(); g.lineWidth = 3; g.strokeStyle = RIM; g.stroke(); }
    // smoke off the shoulders
    g.strokeStyle = 'rgba(120,60,200,.35)'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { const sg = i % 2 ? 1 : -1, u = (t * .4 + i * .3) % 1; g.globalAlpha = 1 - u; g.beginPath(); g.moveTo(e.x + sg * r * .6, e.y - r * .3); g.quadraticCurveTo(e.x + sg * r * (.9 + u * .4), e.y - r * (.6 + u), e.x + sg * r * (.7 + u * .6), e.y - r * (1 + u * 1.2)); g.stroke(); } g.globalAlpha = 1;
    // the hollow of the hood, and the face in it
    g.fillStyle = '#030108'; g.beginPath(); g.ellipse(e.x + sway * .5, e.y - r * .2, r * .46, r * .62, 0, 0, TAU); g.fill();
    for (const sg of [-1, 1]) { g.fillStyle = PALE; g.beginPath(); g.ellipse(e.x + sway * .5 + sg * r * .2, e.y - r * .36, r * .15, r * .055, -sg * .4, 0, TAU); g.fill(); g.fillStyle = '#07020e'; g.beginPath(); g.arc(e.x + sway * .5 + sg * r * .19, e.y - r * .36, r * .028, 0, TAU); g.fill(); }
    for (let i = 0; i < 3; i++) { const h1 = hash(e.id, 20 + i), h2 = hash(e.id, 40 + i), bl = Math.sin(t * 1.7 + i * 2) > .9 ? .2 : 1, sg = i % 2 ? 1 : -1; g.globalAlpha = .55 * bl; eyes(g, e.x + sg * r * (.55 + h1 * .3), e.y + (h2 - .3) * r * .8, r * .05, 0, r * .03, '#d9c6ff'); } g.globalAlpha = 1;
    // the mouth: a vertical tear that opens to spit
    g.fillStyle = m > 0 ? `rgba(220,160,255,${.5 + .5 * m})` : '#1a0a2e'; g.beginPath(); g.ellipse(e.x + sway * .5, e.y + r * .02, r * (.03 + .09 * m), r * (.16 + .1 * m), 0, 0, TAU); g.fill();
    if (m > 0) { g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y + r * .02, r * .6, '200,140,255', m); g.globalCompositeOperation = 'source-over'; }
    // the ember at the heart: faint until the heart is open
    g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y + r * .42, heart ? r * .9 : r * .32, '255,180,90', heart ? .9 : .22 + .08 * Math.sin(t * 2)); g.globalCompositeOperation = 'source-over';
    g.fillStyle = heart ? '#fff3cf' : 'rgba(255,200,122,.6)'; g.beginPath(); g.arc(e.x, e.y + r * .42, heart ? 7 : 3.5, 0, TAU); g.fill();
    if (e.type === 'boss' && e.exposed) { g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y, r * 1.3, '255,120,170', .5 + .3 * Math.sin(t * 9)); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#ff9ac0'; g.beginPath(); g.arc(e.x, e.y + 20, 9, 0, TAU); g.fill(); }
    if (e.mode === 'flee') { g.globalAlpha = clamp(e.lungeT / 3, 0, 1); }
    if (e.type === 'boss' && e.mode === 'windup') { g.strokeStyle = `rgba(255,120,160,${.5 + .5 * Math.sin(t * 25)})`; g.lineWidth = 4; cowl(); g.stroke(); }
  }
  if (e.slow) { g.globalAlpha = .45; g.fillStyle = '#8dff6a'; blobPath(g, e.x, e.y, r * .9, t, e.id); g.fill(); g.globalAlpha = 1; }
  if (e.burn) { g.globalCompositeOperation = 'lighter'; glow(g, e.x, e.y - r * .3, r * 1.6, '255,154,60', .35 + .25 * Math.sin(t * 30)); g.globalCompositeOperation = 'source-over'; }
  if (e.eng > 0) { g.globalAlpha = .55 + .35 * e.eng; g.fillStyle = '#8dff6a'; blobPath(g, e.x, e.y, r * (1.1 - .7 * e.eng), t * 2, e.id, 5); g.fill(); g.globalAlpha = 1; }
  if (e.flash > 0) { g.globalAlpha = .7; g.fillStyle = '#fff'; blobPath(g, e.x, e.y, r, t, e.id); g.fill(); g.globalAlpha = 1; }
}
function gemPath(g, x, y, r) { g.beginPath(); for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * TAU / 6; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }
function drawGem(g, x, y, k, t, big) {
  const G = GEMS[k], r = big ? 15 : 12, bob = Math.sin(t * 2 + x) * 3;
  g.globalCompositeOperation = 'lighter'; glow(g, x, y + bob, 46, G.rgb, .5 + .15 * Math.sin(t * 4)); g.globalCompositeOperation = 'source-over';
  g.fillStyle = G.col; g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; gemPath(g, x, y + bob, r); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(x - r * .35, y + bob - r * .45); g.lineTo(x + r * .1, y + bob - r * .7); g.lineTo(x - r * .1, y + bob - r * .1); g.closePath(); g.fill();
}

function drawShip(g, v, t) {
  const s = v.ship;
  g.save(); g.translate(s.x, s.y); g.rotate(s.a);
  // the ship is an acorn: a lacquered nut for a bow, a scaled cap astern, and the burner out of its stalk
  const nut = () => { g.beginPath(); g.moveTo(39, 0); g.bezierCurveTo(35, -19, 18, -27, -2, -27); g.lineTo(-12, -27); g.lineTo(-12, 27); g.lineTo(-2, 27); g.bezierCurveTo(18, 27, 35, 19, 39, 0); g.closePath(); };
  const cap = () => { g.beginPath(); g.moveTo(-10, -30); g.bezierCurveTo(-25, -30, -35, -19, -35, 0); g.bezierCurveTo(-35, 19, -25, 30, -10, 30); g.quadraticCurveTo(-6, 0, -10, -30); g.closePath(); };
  const stalk = () => { g.beginPath(); g.moveTo(-33, -4.5); g.lineTo(-41, -3.5); g.quadraticCurveTo(-43, 0, -41, 3.5); g.lineTo(-33, 4.5); g.closePath(); };
  const hull = () => { nut(); cap(); stalk(); };
  if (s.inv > 0 && Math.floor(t * 12) % 2 === 0) g.globalAlpha = .55;
  // the burner: a pilot flame at rest, a long tongue of fire under way, a blaze on a dash, in the helm gem's colour
  {
    const hg = v.gems && v.gems[0], G = hg ? GEMS[hg.k] : null, rgb = G ? G.rgb : '255,180,90', core = G ? G.col : '#ffe6a8';
    const spd = Math.hypot(s.vx, s.vy), thr = clamp(spd / SHIP_MAX, 0, 1.3), dash = s.dash > 0;
    const prime = v.crew[me] && v.crew[me].st === 0 ? dashPrime : 0;
    const flick = .8 + .2 * Math.sin(t * 43) * Math.sin(t * 29 + 1.7) + .25 * prime * Math.sin(t * 90), L = (15 + 30 * thr + (dash ? 26 : 0) + 22 * prime) * flick, Wd = 8 + 4 * thr + (dash ? 3 : 0) + 3 * prime;
    g.globalCompositeOperation = 'lighter'; glow(g, -43 - L * .35, 0, 20 + L * .7, rgb, .4 + .35 * thr + (dash ? .3 : 0)); g.globalCompositeOperation = 'source-over';
    const tongue = (len, wd, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(-38, -wd); g.quadraticCurveTo(-42 - len * .45, -wd * .9, -42 - len, 0); g.quadraticCurveTo(-42 - len * .45, wd * .9, -38, wd); g.closePath(); g.fill(); };
    g.globalAlpha *= .9; tongue(L, Wd, `rgba(${rgb},0.75)`); tongue(L * .55, Wd * .55, prime > .5 ? '#ffffff' : core); g.globalAlpha = s.inv > 0 && Math.floor(t * 12) % 2 === 0 ? .55 : 1;
    if (thr > .25) for (let k = 0; k < 3; k++) { const u = ((t * 6 + k * .37) % 1); g.fillStyle = `rgba(${rgb},${(1 - u) * .7})`; g.beginPath(); g.arc(-41 - u * (L + 18), Math.sin(t * 17 + k * 2.1) * Wd * .6, 1.6 + (1 - u) * 1.4, 0, TAU); g.fill(); }
  }
  // the stalk, then the nut: chestnut lacquer lit from the bow, with a glint
  stalk(); g.fillStyle = '#2a1a0e'; g.fill(); g.strokeStyle = '#d6ba7c'; g.lineWidth = 1.6; g.stroke();
  { const gr = g.createRadialGradient(12, -10, 3, 6, 0, 42); gr.addColorStop(0, '#a8743a'); gr.addColorStop(.45, '#6a4220'); gr.addColorStop(1, '#2c1a0c'); nut(); g.fillStyle = gr; g.fill(); }
  g.save(); nut(); g.clip(); g.strokeStyle = 'rgba(255,230,180,.16)'; g.lineWidth = 2; g.beginPath(); g.ellipse(14, -11, 14, 5, -.35, 0, TAU); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 3; g.beginPath(); g.ellipse(4, 6, 30, 18, 0, .2, 1.3); g.stroke(); g.restore();
  nut(); g.strokeStyle = '#d6ba7c'; g.lineWidth = 2; g.stroke();
  // the cap: dark, scaled, with a brass rim where it meets the nut
  { const gr = g.createLinearGradient(0, -30, 0, 30); gr.addColorStop(0, '#4a3018'); gr.addColorStop(.5, '#2e1d0e'); gr.addColorStop(1, '#1a1008'); cap(); g.fillStyle = gr; g.fill(); }
  g.save(); cap(); g.clip(); g.lineWidth = 1.2;
  for (let r = 0; r < 4; r++) for (let k = -3; k <= 3; k++) { const cx = -14 - r * 6.5, cy = k * 9 + (r % 2 ? 4.5 : 0); g.strokeStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(cx, cy, 4.6, -Math.PI / 2, Math.PI / 2); g.stroke(); g.strokeStyle = 'rgba(214,186,124,.16)'; g.beginPath(); g.arc(cx - 1, cy, 4.6, -Math.PI / 2, Math.PI / 2); g.stroke(); }
  g.restore();
  cap(); g.strokeStyle = '#d6ba7c'; g.lineWidth = 2; g.stroke();
  if (v.hurtT > .38) { g.globalAlpha = (v.hurtT - .38) / .12; g.fillStyle = '#ffffff'; nut(); g.fill(); cap(); g.fill(); g.globalAlpha = s.inv > 0 && Math.floor(t * 12) % 2 === 0 ? .55 : 1; }
  // the lantern at the heart: small and steady
  g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(0, 0, 4, 0, TAU); g.fill();
  // station sockets, ringed in the colour of the gem fitted there
  ST_POS.forEach(([x, y], i) => {
    const gm = v.gems && v.gems[i];
    g.fillStyle = 'rgba(8,6,20,0.9)'; g.beginPath(); g.arc(x, y, 9.5, 0, TAU); g.fill();
    g.strokeStyle = gm ? GEMS[gm.k].col : 'rgba(255,255,255,0.3)'; g.lineWidth = gm ? 2.2 : 1.2; g.beginPath(); g.arc(x, y, 9.5, 0, TAU); g.stroke();
  });
  // crew: who is where
  const at = [];
  v.crew.forEach((cm, i) => {
    if (cm.st < 0) return;
    let [x, y] = ST_POS[cm.st], sq = 0, dirx = 1, walkA = 0;
    if (cm.travel > 0 && cm.from >= 0 && cm.from !== undefined) {
      // scurry through the hull: a curve past the lantern, a bob in the step, faint ghosts behind
      const [fx, fy] = ST_POS[cm.from], tx = x, ty = y, u0 = clamp(1 - cm.travel / WALK_T, 0, 1);
      const at_ = u => { const w = 1 - u, cx = -4 + (fy + ty) * .15, cy = (fy + ty) * .5 * .3; return [w * w * fx + 2 * w * u * cx + u * u * tx, w * w * fy + 2 * w * u * cy + u * u * ty]; };
      for (let k = 3; k >= 1; k--) { const uu = u0 - k * .09; if (uu <= 0) continue; const [gx, gy] = at_(uu); g.globalAlpha *= .22; g.fillStyle = CREW_COLORS[i]; g.beginPath(); g.arc(gx, gy, 6, 0, TAU); g.fill(); g.globalAlpha /= .22; }
      [x, y] = at_(u0); const [nx, ny] = at_(Math.min(1, u0 + .05)); dirx = Math.sign(nx - x) || 1; walkA = Math.atan2(ny - y, nx - x);
      sq = Math.sin(u0 * Math.PI * 5); y += sq * 1.4;
      // where they are headed
      g.strokeStyle = `rgba(255,255,255,${.35 + .35 * Math.sin(t * 14)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(tx, ty, 12 + 2 * Math.sin(t * 14), 0, TAU); g.stroke();
    } else at[cm.st] = i;
    // a little bird head in the crew colour. The beak points where their station is aimed: ahead at the helm, along the beam at a light, where the shield faces; or the way they are walking
    const walking = cm.travel > 0 && cm.from >= 0 && cm.from !== undefined;
    const ba = walking ? walkA : cm.st === 0 ? 0 : cm.st === 3 ? s.shieldA - s.a : v.ship.lan[cm.st - 1] - s.a;
    const hr = 7.5 * (1 - .1 * Math.abs(sq));
    g.save(); g.translate(x, y); g.rotate(ba);
    g.fillStyle = CREW_COLORS[i]; g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(hr - 1.5, -3.4); g.lineTo(hr + 7, 0); g.lineTo(hr - 1.5, 3.4); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, 0, hr, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#0d0419'; g.beginPath(); g.arc(hr * .32, -hr * .3, 2, 0, TAU); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(hr * .32 + .8, -hr * .3 - .8, .8, 0, TAU); g.fill();
    g.restore();
  });
  // station icons, drawn over whoever stands there: wheel, lantern beams, shield arc
  ST_POS.forEach(([x, y], i) => {
    const occ = at[i] !== undefined; g.strokeStyle = occ ? 'rgba(8,6,20,0.9)' : 'rgba(255,255,255,0.6)'; g.fillStyle = g.strokeStyle; g.lineWidth = 1.4;
    if (i === 0) { g.beginPath(); g.arc(x, y, 4.2, 0, TAU); g.stroke(); for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; g.beginPath(); g.moveTo(x + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2); g.lineTo(x - Math.cos(a) * 4.2, y - Math.sin(a) * 4.2); g.stroke(); } }
    else if (i === 3) { g.lineWidth = 2; g.beginPath(); g.arc(x + 4, y, 6.5, Math.PI * .62, Math.PI * 1.38); g.stroke(); }
    else { const la = v.ship.lan[i - 1] - s.a; g.beginPath(); g.arc(x, y, 2.4, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,230,168,0.95)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x + Math.cos(la) * 5, y + Math.sin(la) * 5); g.lineTo(x + Math.cos(la) * 15, y + Math.sin(la) * 15); g.stroke(); }
  });
  g.restore();
}

// a one-tap rating under the tally: five brass diamonds, one event, nothing typed
const rated = {}; let rateFor = -1, rateHideT = 0;
function rateShow(v) {
  const el = $('rate'); if (!el) return;
  const want = v.phase === 'complete' && 7 - v.completeT > 1.2 && !rated[v.idx] && mode !== 'tv' && mode !== 'ctrl';
  if (want && rateFor !== v.idx) { rateFor = v.idx; rateHideT = performance.now() + 16000; el.querySelector('.rq').textContent = 'How was that sea?'; el.classList.remove('done'); el.querySelectorAll('button').forEach(b => b.classList.remove('on')); }
  const show = rateFor >= 0 && !rated[rateFor] && performance.now() < rateHideT || (rated[rateFor] && performance.now() < rateHideT);
  if (el.hidden === show) el.hidden = !show;
  if (!show && rateFor >= 0 && performance.now() >= rateHideT) rateFor = -1;
}
let lastMine = null;   // this player's last input, for drawing
// the Dash button: only at a helm whose gem can dash; it drains and refills with the cooldown
let dashBtnKey = '';
function dashButton(show, s, hg) {
  const b = $('btn-dash'); if (!b) return;
  const frac = show ? (s.dashCool <= 0 ? 1 : clamp(1 - s.dashCool / dashCooldown(hg), 0, 1)) : 0, key = show ? hg.k + ':' + Math.round(frac * 40) : '';
  if (key === dashBtnKey) return; dashBtnKey = key;
  b.hidden = !show; if (!show) return;
  b.style.setProperty('--g', GEMS[hg.k].col); b.style.setProperty('--f', (frac * 100).toFixed(1) + '%'); b.classList.toggle('ready', frac >= 1);
  b.firstElementChild.textContent = hg.k === 'phoenix' ? 'Blaze' : 'Dash';
}
let miniStatic = null, miniKey = '', dashPrime = 0;   // dashPrime: how close the helm finger is to a ready dash, for the burner
// fog of war: the minimap only shows where this ship has been. Cells near the ship are revealed as it flies; the host keeps the fog in the save
const fog = { idx: -1, cols: 0, rows: 0, seen: null, mask: null, dirty: true, pending: null };
function fogReset(lv) {
  fog.idx = lv.idx; fog.cols = lv.cols; fog.rows = lv.rows; fog.seen = new Uint8Array(lv.cols * lv.rows); fog.dirty = true;
  if (fog.pending && fog.pending.idx === lv.idx) { try { const b = atob(fog.pending.s); for (let i = 0; i < fog.seen.length; i++) fog.seen[i] = (b.charCodeAt(i >> 3) >> (i & 7)) & 1; } catch (e) {} }
  fog.pending = null;
}
function fogPack() {
  if (!fog.seen) return undefined; const out = new Uint8Array((fog.seen.length + 7) >> 3);
  for (let i = 0; i < fog.seen.length; i++) if (fog.seen[i]) out[i >> 3] |= 1 << (i & 7);
  let str = ''; for (let i = 0; i < out.length; i++) str += String.fromCharCode(out[i]); return { idx: fog.idx, s: btoa(str) };
}
function fogReveal(lv, x, y) {
  if (fog.idx !== lv.idx || fog.cols !== lv.cols || fog.rows !== lv.rows) fogReset(lv);
  const R = Math.max(4, Math.round(470 / CELL)), cc = x / CELL, cr = y / CELL;
  for (let r = Math.max(0, Math.floor(cr - R)); r <= Math.min(lv.rows - 1, Math.ceil(cr + R)); r++) for (let c = Math.max(0, Math.floor(cc - R)); c <= Math.min(lv.cols - 1, Math.ceil(cc + R)); c++) {
    const i = r * lv.cols + c; if (fog.seen[i]) continue;
    const dx = c + .5 - cc, dy = r + .5 - cr; if (dx * dx + dy * dy <= R * R) { fog.seen[i] = 1; fog.dirty = true; }
  }
}
function fogSeenAt(x, y) { if (!fog.seen) return true; const c = Math.floor(x / CELL), r = Math.floor(y / CELL); return c >= 0 && r >= 0 && c < fog.cols && r < fog.rows && !!fog.seen[r * fog.cols + c]; }
let miniT = 0;
function drawMini(v) {
  // its own small canvas, so it need not be repainted with every frame
  const nowM = performance.now(); if (nowM - miniT < 120 && miniKey && miniKey.startsWith(v.lv.idx + ':')) { fogReveal(v.lv, v.ship.x, v.ship.y); return; } miniT = nowM;
  const lv = v.lv, M = TV ? 2.2 : 1, px = Math.min(150 * M / lv.cols, 110 * M / lv.rows), w = Math.ceil(lv.cols * px), h = Math.ceil(lv.rows * px);
  if (mini.width !== w * 2 || mini.height !== h * 2) { mini.width = w * 2; mini.height = h * 2; mini.style.width = w + 'px'; mini.style.height = h + 'px'; }
  const key = lv.idx + ':' + w + ':' + DOOR_GROUPS.map(g => v.doorOpen[g] ? 1 : 0).join('');
  if (key !== miniKey) {
    miniKey = key; miniStatic = document.createElement('canvas'); miniStatic.width = w * 2; miniStatic.height = h * 2;
    const g = miniStatic.getContext('2d'); g.setTransform(2, 0, 0, 2, 0, 0);
    for (let r = 0; r < lv.rows; r++) for (let c = 0; c < lv.cols; c++) {
      const ch = lv.grid[r][c];
      if (ch === '#') continue;
      if (DOOR_CH.includes(ch)) { if (!v.doorOpen[ch.toLowerCase()]) { g.fillStyle = '#c496ff'; g.fillRect(c * px, r * px, px + .3, px + .3); continue; } }
      g.fillStyle = '<>^_'.includes(ch) ? 'rgba(159,243,236,0.4)' : 'rgba(120,130,200,0.3)'; g.fillRect(c * px, r * px, px + .3, px + .3);
    }
  }
  // what this ship has seen: reveal around it, then mask the map to the seen cells (soft-edged)
  fogReveal(lv, v.ship.x, v.ship.y);
  if (fog.dirty || !fog.mask || fog.mask.width !== w * 2) {
    fog.dirty = false; fog.mask = fog.mask && fog.mask.width === w * 2 && fog.mask.height === h * 2 ? fog.mask : Object.assign(document.createElement('canvas'), { width: w * 2, height: h * 2 });
    const m = fog.mask.getContext('2d'); m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, w * 2, h * 2); m.setTransform(2, 0, 0, 2, 0, 0); m.fillStyle = '#fff';
    for (let r = 0; r < lv.rows; r++) for (let c = 0; c < lv.cols; c++) if (fog.seen[r * lv.cols + c]) m.fillRect(c * px - .5, r * px - .5, px + 1, px + 1);
  }
  const g = mctx; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, mini.width, mini.height); g.drawImage(miniStatic, 0, 0);
  g.globalCompositeOperation = 'destination-in'; g.filter = 'blur(2px)'; g.drawImage(fog.mask, 0, 0); g.filter = 'none'; g.globalCompositeOperation = 'source-over'; g.setTransform(2, 0, 0, 2, 0, 0);
  const dot = (x, y, col, rad) => { if (!fogSeenAt(x, y)) return; g.fillStyle = col; g.beginPath(); g.arc(x / CELL * px, y / CELL * px, rad, 0, TAU); g.fill(); };
  v.ff.forEach(f => { if (f.st !== 1) dot(f.x, f.y, f.heart ? '#ffffff' : '#d8ff7a', f.heart ? 1.8 : 1.3); });
  lv.beacons.forEach((b, i) => dot(b.x, b.y, v.beacon[i] >= 1 ? '#ffd27a' : '#8a6cff', 1.6));
  lv.gems.forEach((gm, i) => { if (!v.gemTaken || !v.gemTaken[i]) dot(gm.x, gm.y, GEMS[gm.k].col, 1.6); });
  lv.checkpoints.forEach((c, i) => dot(c.x, c.y, v.cps[i] ? '#8ad7ff' : '#4a6090', 1.3));
  dot(lv.nestC.x, lv.nestC.y, v.nestOpen ? '#ffe4aa' : 'rgba(255,228,170,0.45)', 2.2);
  v.enemies.forEach(e => { if (e.mode !== 'hide' && (e.type === 'boss' || dist(e.x, e.y, v.ship.x, v.ship.y) < 900)) dot(e.x, e.y, 'rgba(220,120,255,0.8)', e.type === 'boss' ? 3 : 1); });
  fog.seen[Math.floor(v.ship.y / CELL) * lv.cols + Math.floor(v.ship.x / CELL)] = 1;
  dot(v.ship.x, v.ship.y, '#ffffff', 2.4);
}

function render(v, now, dt) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#070a18'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (mode === 'ctrl') { renderCtrl(v && v.lv ? v : null, now, dt); return; }
  if (!v || !v.lv) return;
  const lv = v.lv, s = v.ship, t = v.time;
  // the camera breathes: pulls back as the ship speeds up or a guardian is near, punches in on a hit
  {
    const spd = clamp(Math.hypot(s.vx, s.vy) / SHIP_MAX, 0, 1.3), bossNear = v.enemies.some(e => e.type === 'boss' && e.mode !== 'flee' && dist(e.x, e.y, s.x, s.y) < 760);
    const want = (1 - .09 * spd) * (bossNear ? .9 : 1);
    zoom = lerp(zoom, want, 1 - Math.exp(-dt * 2.2)); kick = Math.max(0, kick - dt * 3.5);
    scale = baseScale * zoom * (1 + kick * .35);
  }
  const tx = s.x + s.vx * .35, ty = s.y + s.vy * .35 + (TV ? 0 : cssH * .055 / scale);
  if (!cam.init || cam.lv !== lv) { cam.x = tx; cam.y = ty; cam.init = true; cam.lv = lv; }
  const k = 1 - Math.exp(-dt * 3.5); cam.x = lerp(cam.x, tx, k); cam.y = lerp(cam.y, ty, k);
  const halfW = cssW / 2 / scale, halfH = cssH / 2 / scale;
  cam.x = clamp(cam.x, halfW, lv.W - halfW); cam.y = clamp(cam.y, halfH, lv.H - halfH);
  const shx = (Math.random() - .5) * v.shake * 16, shy = (Math.random() - .5) * v.shake * 16;
  shipScreen.x = (s.x - cam.x) * scale + cssW / 2; shipScreen.y = (s.y - cam.y) * scale + cssH / 2;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const P = palFor(lv.idx);
  drawForest(ctx, P, cam.x, cam.y, t, lv.dim);

  const S = scale * dpr;
  const offx = (cssW / 2 - cam.x * scale + shx) * dpr, offy = (cssH / 2 - cam.y * scale + shy) * dpr;
  ctx.setTransform(S, 0, 0, S, offx, offy);
  const c0 = Math.max(0, Math.floor((cam.x - halfW) / CELL) - 1), c1 = Math.min(lv.cols - 1, Math.floor((cam.x + halfW) / CELL) + 1);
  const r0 = Math.max(0, Math.floor((cam.y - halfH) / CELL) - 1), r1 = Math.min(lv.rows - 1, Math.floor((cam.y + halfH) / CELL) + 1);
  const rock = (c, r) => c < 0 || r < 0 || c >= lv.cols || r >= lv.rows || lv.grid[r][c] === '#';
  // nothing outside the frame is drawn: a sea holds far more than the screen does
  const vx0 = cam.x - halfW - 20, vx1 = cam.x + halfW + 20, vy0 = cam.y - halfH - 20, vy1 = cam.y + halfH + 20;
  const seen = (x, y, r) => x + r > vx0 && x - r < vx1 && y + r > vy0 && y - r < vy1;
  const hole = (x, y, r, a) => { if (seen(x, y, r)) glow(dctx, x, y, r, '0,0,0', a); };

  // the banks of the Hollow, from the kept tiles (see drawTerrain); then the two things on them that move: ripples on the water and the moss catching the lantern
  drawTerrain(lv, P, s, cam.x - halfW, cam.y - halfH, cam.x + halfW, cam.y + halfH, S, offx, offy);
  ctx.lineCap = 'round'; ctx.lineWidth = 1;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (lv.grid[r][c] === '#') continue;
    const h = hash(c * 3, r * 7); if (h <= .86) continue; const h2 = hash(r * 5, c * 13);
    ctx.strokeStyle = `rgba(${P.water},${(.05 + .04 * Math.sin(t * 1.3 + h2 * 9)).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(c * CELL + (10 + h2 * 44) * CS, r * CELL + (10 + h * 44) * CS, (12 + 10 * h2) * CS, (4 + 3 * h) * CS, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  }
  if (quality.level < 2) {
    const sc = Math.floor(s.x / CELL), sr = Math.floor(s.y / CELL); ctx.globalCompositeOperation = 'lighter';
    for (let r = Math.max(1, sr - 6); r <= Math.min(lv.rows - 1, sr + 6); r++) for (let c = Math.max(0, sc - 6); c <= Math.min(lv.cols - 1, sc + 6); c++) {
      if (lv.grid[r][c] !== '#' || lv.grid[r - 1][c] === '#') continue;
      const f = clamp(1 - dist((c + .5) * CELL, r * CELL, s.x, s.y) / 560, 0, 1); if (f > .4) glow(ctx, (c + .5) * CELL, r * CELL, 44, P.moss, (f - .4) * .3);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // currents
  lv.curCells.forEach(cc => {
    if (cc.r < r0 || cc.r > r1 || cc.c < c0 || cc.c > c1) return;
    const x = cc.c * CELL, y = cc.r * CELL, [dx, dy] = cc.d, ph = ((t * 1.1) % 1);
    ctx.strokeStyle = 'rgba(159,243,236,0.22)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const u = ((i / 3 + ph) % 1), cx = x + CELL / 2 + dx * (u - .5) * CELL, cy = y + CELL / 2 + dy * (u - .5) * CELL, px = -dy, py = dx;
      ctx.beginPath(); ctx.moveTo(cx - dx * 7 + px * 12, cy - dy * 7 + py * 12); ctx.lineTo(cx + dx * 5, cy + dy * 5); ctx.lineTo(cx - dx * 7 - px * 12, cy - dy * 7 - py * 12); ctx.stroke();
    }
  });
  // glow moss
  lv.moss.forEach((m, i) => {
    if (!seen(m.x, m.y, 80)) return;
    const ready = v.moss && v.moss[i], b = ready ? 1 : .25, pulse = 1 + Math.sin(t * 2 + i) * .08;
    if (ready) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, m.x, m.y, 60 * pulse, '216,255,122', .45); ctx.globalCompositeOperation = 'source-over'; }
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + i, rr = 10 + (k % 2) * 6; ctx.fillStyle = `rgba(${ready ? '190,255,140' : '70,90,70'},${.9 * b + .1})`; ctx.beginPath(); ctx.arc(m.x + Math.cos(a) * rr, m.y + Math.sin(a) * rr * .6 + 6, 6 + (k % 2) * 2, 0, TAU); ctx.fill(); }
  });
  // cages
  lv.cages.forEach((cg, i) => {
    const c = v.cages && v.cages[i]; if (!c || !seen(cg.x, cg.y, 60)) return;
    const open = c.open, R = 24;
    ctx.strokeStyle = open ? 'rgba(214,220,234,0.25)' : 'rgba(214,220,234,0.85)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cg.x, cg.y - R, R, Math.PI, TAU); ctx.stroke();
    for (let k = -2; k <= 2; k++) { const x = cg.x + k * R / 2.2; if (open && (k === 0 || k === 1)) continue; ctx.beginPath(); ctx.moveTo(x, cg.y - R + (k === 0 ? 0 : 3)); ctx.lineTo(x, cg.y + R * .9); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cg.x - R, cg.y + R * .9); ctx.lineTo(cg.x + R, cg.y + R * .9); ctx.stroke();
    if (!open && c.hpf < 1) { ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; for (let k = 0; k < Math.round((1 - c.hpf) * 4); k++) { ctx.beginPath(); ctx.moveTo(cg.x - 10 + k * 7, cg.y - 5); ctx.lineTo(cg.x - 4 + k * 7, cg.y + 6); ctx.stroke(); } }
  });
  // doors
  lv.doors.forEach(d => {
    if (d.r < r0 || d.r > r1 || d.c < c0 || d.c > c1) return;
    const x = d.c * CELL, y = d.r * CELL, open = v.doorOpen[d.g];
    const horiz = rock(d.c - 1, d.r) || rock(d.c + 1, d.r);  // bar runs along the wall gap
    if (open) { ctx.strokeStyle = 'rgba(196,150,255,0.18)'; ctx.setLineDash([4, 10]); ctx.lineWidth = 2; ctx.beginPath(); if (horiz) { ctx.moveTo(x + CELL / 2, y); ctx.lineTo(x + CELL / 2, y + CELL); } else { ctx.moveTo(x, y + CELL / 2); ctx.lineTo(x + CELL, y + CELL / 2); } ctx.stroke(); ctx.setLineDash([]); return; }
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, x + CELL / 2, y + CELL / 2, CELL * .9, '140,80,255', .35); ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = `rgba(196,150,255,${.55 + .25 * Math.sin(t * 4 + d.r)})`; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const o = (i + .5) * CELL / 3; ctx.beginPath(); if (horiz) { ctx.moveTo(x + o, y + 4); ctx.lineTo(x + o, y + CELL - 4); } else { ctx.moveTo(x + 4, y + o); ctx.lineTo(x + CELL - 4, y + o); } ctx.stroke(); }
  });
  // beacons
  lv.beacons.forEach((b, i) => {
    if (!seen(b.x, b.y, 110)) return;
    const ch = v.beacon[i], lit = b.timed ? ch >= .6 : ch >= 1, pulse = 1 + Math.sin(t * 3 + i) * .06;
    const litRgb = b.timed ? '159,243,236' : '255,210,122';
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, (lit ? 90 : 40 + ch * 40) * pulse, lit ? litRgb : '138,108,255', lit ? .55 : .35); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = lit ? (b.timed ? '#dafffb' : '#fff0c8') : '#2f2a5e'; ctx.strokeStyle = lit ? (b.timed ? '#9ff3ec' : '#ffd27a') : '#8a6cff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(b.x, b.y - 24 * pulse); ctx.lineTo(b.x + 13, b.y); ctx.lineTo(b.x, b.y + 24 * pulse); ctx.lineTo(b.x - 13, b.y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(b.x, b.y, 34, 0, TAU); ctx.stroke();
    if (!lit || b.timed) { ctx.strokeStyle = b.timed && lit ? '#9ff3ec' : '#c9b8ff'; ctx.beginPath(); ctx.arc(b.x, b.y, 34, -Math.PI / 2, -Math.PI / 2 + TAU * ch); ctx.stroke(); }
    if (b.timed) { ctx.strokeStyle = 'rgba(159,243,236,0.5)'; ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.arc(b.x, b.y, 34, -Math.PI / 2, -Math.PI / 2 + TAU * .6); ctx.stroke(); ctx.setLineDash([]); }
    const label = b.g.toUpperCase();
    ctx.fillStyle = lit ? 'rgba(255,230,170,0.9)' : 'rgba(201,184,255,0.8)'; ctx.font = '700 12px -apple-system, "Segoe UI", Roboto, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, b.x, b.y + 48);
  });
  // nest
  if (v.arena && !v.bossDead && seen(v.arena.x, v.arena.y, v.arena.r + 70)) {
    // the ring: a circle of roots around the nest clearing, loose and faint while open, knotted shut and glowing once the guardian wakes
    const A = v.arena, closed = v.arenaClosed, N = 72, spin = closed ? t * .06 : 0;
    if (closed) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(140,70,220,.35)'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(A.x, A.y, A.r, 0, TAU); ctx.stroke(); ctx.globalCompositeOperation = 'source-over'; }
    ctx.strokeStyle = closed ? `rgba(${P.bark[0]},.95)` : `rgba(${P.bark[0]},.45)`; ctx.lineCap = 'round';
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU + spin, h1 = hash(i, 5), h2 = hash(i, 9), len = (closed ? 26 : 14) + 26 * h1, wob = Math.sin(t * 2 + i) * (closed ? 4 : 2);
      const r0 = A.r + 10 + wob, r1 = A.r - len + wob, bend = (h2 - .5) * .12;
      ctx.lineWidth = closed ? 3 + 2.5 * h2 : 1.5 + h2; ctx.beginPath(); ctx.moveTo(A.x + Math.cos(a) * r0, A.y + Math.sin(a) * r0); ctx.quadraticCurveTo(A.x + Math.cos(a + bend) * (r0 + r1) / 2, A.y + Math.sin(a + bend) * (r0 + r1) / 2, A.x + Math.cos(a) * r1, A.y + Math.sin(a) * r1); ctx.stroke();
      if (closed && i % 3 === 0) { ctx.fillStyle = 'rgba(196,150,255,.8)'; ctx.beginPath(); ctx.arc(A.x + Math.cos(a) * (r1 + 6), A.y + Math.sin(a) * (r1 + 6), 1.8, 0, TAU); ctx.fill(); }
    }
    if (!closed) { ctx.setLineDash([4, 14]); ctx.lineDashOffset = -t * 12; ctx.strokeStyle = 'rgba(196,150,255,.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(A.x, A.y, A.r, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    ctx.lineCap = 'butt';
  }
  if (seen(lv.nestC.x, lv.nestC.y, lv.nestC.r * 2.4 + 20)) {
    const n = lv.nestC, open = v.nestOpen, pulse = 1 + Math.sin(t * 2.5) * .05;
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, n.x, n.y, n.r * (open ? 2.2 : 1.3) * pulse, '255,214,150', open ? .5 : .12); ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = open ? 'rgba(255,224,170,0.9)' : 'rgba(255,224,170,0.3)'; ctx.lineWidth = 2; ctx.setLineDash([6, 8]); ctx.lineDashOffset = -t * 20;
    ctx.beginPath(); ctx.arc(n.x, n.y, n.r * .9, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,214,150,0.35)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(n.x, n.y + 8 + i * 5, n.r * .55 - i * 6, n.r * .22 - i * 2, 0, Math.PI * .1, Math.PI * .9); ctx.stroke(); }
    if (!open) { ctx.fillStyle = 'rgba(255,224,170,0.6)'; ctx.font = '600 13px -apple-system, "Segoe UI", Roboto, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(v.bossDead ? 'gather every firefly' : 'something waits here', n.x, n.y - n.r * .9 - 14); }
  }
  // checkpoints
  lv.checkpoints.forEach((c, i) => {
    if (!seen(c.x, c.y, 70)) return;
    const lit = v.cps[i], pulse = 1 + Math.sin(t * 3 + i) * .08;
    if (lit) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, c.x, c.y, 60 * pulse, '138,215,255', .5); ctx.globalCompositeOperation = 'source-over'; }
    ctx.fillStyle = lit ? '#e6f7ff' : '#3a4f7a'; ctx.strokeStyle = lit ? '#8ad7ff' : '#5a7ab0'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(c.x, c.y - 16 * pulse); ctx.lineTo(c.x + 9, c.y); ctx.lineTo(c.x, c.y + 16 * pulse); ctx.lineTo(c.x - 9, c.y); ctx.closePath(); ctx.fill(); ctx.stroke();
  });
  // idle / stolen fireflies
  v.ff.forEach((f, i) => { if (f.st !== 1 && seen(f.x, f.y, 60)) drawFly(ctx, f, i, t, dt, v); });
  // lantern arc hints
  v.crew.forEach((cm, i) => {
    if ((cm.st === 1 || cm.st === 2) && cm.travel <= 0) {
      const centre = cm.st === 1 ? s.a : s.a + Math.PI;
      ctx.fillStyle = i ? 'rgba(95,227,217,0.045)' : 'rgba(255,179,71,0.045)';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.arc(s.x, s.y, 150, centre - LANTERN_ARC / 2, centre + LANTERN_ARC / 2); ctx.closePath(); ctx.fill();
    }
  });
  (v.slime || []).forEach(z => {
    if (!seen(z.x, z.y, 90)) return;
    const a = clamp(z.life, 0, 1), rr = z.r * (.5 + .5 * a);
    if (z.lit || z.hot) {
      const fl = .8 + .2 * Math.sin(t * 23 + z.id);
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, z.x, z.y, rr * 2.2, '255,140,50', .55 * a * fl); ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a * .8; ctx.fillStyle = z.hot ? '#ff6a30' : '#ff9a3c'; blobPath(ctx, z.x, z.y, rr, t * 2.5, z.id, 5); ctx.fill();
      ctx.globalAlpha = a * .9; ctx.fillStyle = '#fff1c0'; blobPath(ctx, z.x, z.y - 4 * fl, rr * .45, t * 4, z.id, 3); ctx.fill(); ctx.globalAlpha = 1; return;
    }
    ctx.globalAlpha = a * .55; ctx.fillStyle = z.nap ? '#9ab83a' : '#5ad94a'; blobPath(ctx, z.x, z.y, rr, t * .3, z.id, 4); ctx.fill();
    ctx.globalAlpha = a * .7; ctx.fillStyle = '#e8ffe0'; ctx.beginPath(); ctx.arc(z.x - rr * .3, z.y - rr * .3, Math.max(1, rr * .18), 0, TAU); ctx.fill();
    ctx.globalAlpha = a * .25; ctx.fillStyle = z.nap ? '#e8ff9a' : '#c6ffb0'; ctx.beginPath(); ctx.arc(z.x - z.r * .3, z.y - z.r * .3, z.r * .3, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  });
  (v.webs || []).forEach((w, i) => {
    if (!seen(w.x, w.y, 140)) return;
    const a = .4 + .6 * clamp(w.life, 0, 1);
    for (let j = i + 1; j < v.webs.length; j++) { const o = v.webs[j]; if (dist(w.x, w.y, o.x, o.y) > 130) continue; ctx.strokeStyle = `rgba(200,255,225,${.4 * a})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(w.x, w.y); ctx.quadraticCurveTo((w.x + o.x) / 2 + Math.sin(t * 2 + i) * 4, (w.y + o.y) / 2 + 6, o.x, o.y); ctx.stroke(); }
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, w.x, w.y, 26, '168,240,208', .25 * a); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(170,240,200,${.75 * a})`; blobPath(ctx, w.x, w.y, 9, t * 1.5, w.id, 4); ctx.fill();
    for (let k = 0; k < 4; k++) { const an = k / 4 * TAU + w.id; ctx.strokeStyle = `rgba(200,255,225,${.5 * a})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(w.x + Math.cos(an) * 9, w.y + Math.sin(an) * 9); ctx.lineTo(w.x + Math.cos(an) * 22, w.y + Math.sin(an) * 22); ctx.stroke(); }
  });
  (v.torches || []).forEach(z => {
    if (!seen(z.x, z.y, 120)) return;
    const a = clamp(z.life * 3, 0, 1), fl = .85 + .15 * Math.sin(t * 17 + z.id);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, z.x, z.y, 110 * fl, '255,210,110', .55 * a); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(255,236,170,${a})`; blobPath(ctx, z.x, z.y - 5 * fl, 9, t * 5, z.id, 3); ctx.fill();
    ctx.fillStyle = `rgba(255,180,80,${.8 * a})`; ctx.beginPath(); ctx.arc(z.x, z.y + 3, 5, 0, TAU); ctx.fill();
  });
  lv.gems.forEach((gm, i) => { if ((!v.gemTaken || !v.gemTaken[i]) && seen(gm.x, gm.y, 70)) drawGem(ctx, gm.x, gm.y, gm.k, t, true); });
  (v.drops || []).forEach(d => { if (seen(d.x, d.y, 60)) drawGem(ctx, d.x, d.y, d.k, t, false); });
  (v.chunks || []).forEach(c => {
    if (!seen(c.x, c.y, 30)) return;
    if (c.hot) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, c.x, c.y, 22, '255,150,60', .6 + .2 * Math.sin(t * 20 + c.id)); ctx.globalCompositeOperation = 'source-over'; }
    if (c.barb) { ctx.globalAlpha = .35; ctx.fillStyle = '#5ad94a'; blobPath(ctx, c.x, c.y, 11, t * .5, c.id, 4); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.fillStyle = c.hot ? '#ffb070' : c.barb ? '#9fe0b0' : '#a39b8b'; ctx.strokeStyle = c.hot ? '#fff1d0' : '#e6dfd0'; ctx.lineWidth = 1; ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.id * 1.3 + t * 2);
    ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(5, -6); ctx.lineTo(7, 3); ctx.lineTo(-2, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  });
  v.blobs.forEach(b => {
    if (!seen(b.x, b.y, 34)) return;
    const rgb = b.goo ? '141,255,106' : b.ref ? '255,154,60' : '160,90,255';
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, b.goo ? 30 : 18, rgb, .6); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = b.goo ? '#1d3a12' : b.ref ? '#5a2a10' : '#2a1050'; ctx.strokeStyle = b.goo ? 'rgba(200,255,160,0.9)' : b.ref ? 'rgba(255,200,120,0.9)' : 'rgba(196,150,255,0.8)'; ctx.lineWidth = 1.5;
    if (b.goo) { blobPath(ctx, b.x, b.y, 13, t * 2, b.x, 4); ctx.fill(); ctx.stroke(); for (let k = 0; k < 3; k++) { ctx.fillStyle = '#0d0419'; ctx.beginPath(); ctx.arc(b.x + Math.cos(t * 3 + k * 2.1) * 6, b.y + Math.sin(t * 3 + k * 2.1) * 6, 2.5, 0, TAU); ctx.fill(); } }
    else { ctx.beginPath(); ctx.arc(b.x, b.y, 7, 0, TAU); ctx.fill(); ctx.stroke(); }
  });
  v.enemies.forEach(e => {
    if (!seen(e.x, e.y, e.r * 2.6 + (e.type === 'whirl' ? 260 : e.type === 'boss' ? 240 : e.type === 'siphon' || e.flare > 0 ? 130 : 40))) return;
    if (e.flare > 0) { const fl = .8 + .2 * Math.sin(t * 15); ctx.globalCompositeOperation = 'lighter'; glow(ctx, e.x, e.y, 120 * fl, '255,224,138', .6); ctx.globalCompositeOperation = 'source-over'; }
    drawEnemy(ctx, e, t, s.x, s.y);
    if (e.tele > 0) {
      // about to strike: a ring closes in on it and its glow turns hot
      const u = e.tele; ctx.strokeStyle = `rgba(255,120,160,${.25 + .65 * u})`; ctx.lineWidth = 1.5 + 2.5 * u; ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 18 - 13 * u, 0, TAU); ctx.stroke();
      if (u > .55) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, e.x, e.y, e.r * 1.8, '255,120,160', (u - .55) * 1.3); ctx.globalCompositeOperation = 'source-over'; }
    }
    if (e.type === 'boss' && e.roar > 0) {
      const u = 1 - e.roar / 1.1; ctx.strokeStyle = `rgba(230,200,255,${(1 - u) * .8})`; ctx.lineWidth = 4 * (1 - u) + 1;
      for (let k = 0; k < 3; k++) { const uu = (u + k * .33) % 1; ctx.globalAlpha = 1 - uu; ctx.beginPath(); ctx.arc(e.x, e.y, e.r + uu * 220, 0, TAU); ctx.stroke(); } ctx.globalAlpha = 1;
    }
    if (e.type === 'boss' && e.mode === 'heart') {
      // the heart: warm, and warmer the longer the lantern sits in it; a ring to sit inside, a ring that fills
      const pr = clamp((e.heartT || 0) / 3.5, 0, 1), rr = e.r * .6;
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, e.x, e.y, e.r * (.5 + pr * 1.3), '255,210,122', .35 + .5 * pr); ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = `rgba(255,224,170,${.5 + .3 * Math.sin(t * 6)})`; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 40; ctx.beginPath(); ctx.arc(e.x, e.y, rr, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      if (pr > 0) { ctx.strokeStyle = '#fff3cf'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(e.x, e.y, rr + 9, -Math.PI / 2, -Math.PI / 2 + TAU * pr); ctx.stroke(); }
      ctx.fillStyle = '#fff3cf'; ctx.font = `700 13px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(pr > 0 ? 'HOLD' : 'FLY IN', e.x, e.y - rr - 18);
    }
    if (e.type === 'boss' && !(e.roar > 0) && !(e.sink > .3) && (e.exposed || e.crack || ((e.variant === 'mother') && e.v > .5))) {
      // the weak point is open: a turning reticle and a word
      const rr = e.r + 22 + 3 * Math.sin(t * 8); ctx.strokeStyle = `rgba(255,154,192,${.6 + .3 * Math.sin(t * 8)})`; ctx.lineWidth = 2.5; ctx.setLineDash([14, 10]); ctx.lineDashOffset = -t * 60; ctx.beginPath(); ctx.arc(e.x, e.y, rr, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + t * 1.5; ctx.beginPath(); ctx.moveTo(e.x + Math.cos(a) * (rr - 6), e.y + Math.sin(a) * (rr - 6)); ctx.lineTo(e.x + Math.cos(a) * (rr + 8), e.y + Math.sin(a) * (rr + 8)); ctx.stroke(); }
      ctx.fillStyle = '#ffd3e4'; ctx.font = '800 13px -apple-system, "Segoe UI", Roboto, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('HIT IT', e.x, e.y - rr - 12);
    }
    if (e.flare > 0) { ctx.fillStyle = `rgba(255,240,190,${.7 + .3 * Math.sin(t * 15)})`; ctx.beginPath(); ctx.arc(e.x, e.y - e.r - 6, 4, 0, TAU); ctx.fill(); if (e.flare < 1) { ctx.strokeStyle = `rgba(255,120,60,${.5 + .5 * Math.sin(t * 30)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 8, 0, TAU); ctx.stroke(); } }
    if (e.barb) { ctx.strokeStyle = '#d6dcea'; ctx.lineWidth = 2; for (let k = 0; k < 3; k++) { const an = k * 2.1 + e.id; ctx.beginPath(); ctx.moveTo(e.x + Math.cos(an) * e.r * .6, e.y + Math.sin(an) * e.r * .6); ctx.lineTo(e.x + Math.cos(an) * (e.r + 7), e.y + Math.sin(an) * (e.r + 7)); ctx.stroke(); } }
    if (e.stuck) { ctx.strokeStyle = 'rgba(200,255,225,0.6)'; ctx.lineWidth = 1; for (let k = 0; k < 5; k++) { const an = k / 5 * TAU + t * .5; ctx.beginPath(); ctx.moveTo(e.x + Math.cos(an) * e.r * .8, e.y + Math.sin(an) * e.r * .8); ctx.lineTo(e.x + Math.cos(an + .4) * (e.r + 16), e.y + Math.sin(an + .4) * (e.r + 16)); ctx.stroke(); } }
  });
  ctx.lineCap = 'round';
  v.bullets.forEach(b => {
    if (!seen(b.x, b.y, 44)) return;
    if (b.k === 'metal') { ctx.fillStyle = '#e6ebf7'; ctx.beginPath(); ctx.arc(b.x, b.y, 2.6, 0, TAU); ctx.fill(); return; }
    if (b.k === 'shard') { ctx.strokeStyle = '#fff1d0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - Math.cos(b.a) * 9, b.y - Math.sin(b.a) * 9); ctx.stroke(); return; }
    if (b.k === 'flak') { ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, 28, '255,170,80', .9); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#fff1d0'; ctx.beginPath(); ctx.arc(b.x, b.y, 6, 0, TAU); ctx.fill(); ctx.fillStyle = '#d6dcea'; for (let k = 0; k < 4; k++) { const an = k / 4 * TAU + t * 8; ctx.beginPath(); ctx.arc(b.x + Math.cos(an) * 7, b.y + Math.sin(an) * 7, 1.8, 0, TAU); ctx.fill(); } return; }
    if (b.k === 'flare') { ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, 40, '255,224,138', .9); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#fff8dc'; blobPath(ctx, b.x, b.y, 6, t * 3, b.x, 3); ctx.fill(); return; }
    if (b.k === 'net') { ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, 14, '168,240,208', .6); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#c8f5de'; blobPath(ctx, b.x, b.y, 5, t * 3, b.x, 4); ctx.fill(); return; }
    if (b.k === 'ember') { ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, 26, '255,154,60', .9); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#fff1d0'; ctx.beginPath(); ctx.arc(b.x, b.y, 6, 0, TAU); ctx.fill(); return; }
    if (b.k === 'mire') { ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, 14, '141,255,106', .7); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#c6ffb0'; blobPath(ctx, b.x, b.y, 4.5, t * 3, b.x, 3); ctx.fill(); return; }
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, b.x, b.y, 12, '255,210,122', .7); ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#fff2b8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - Math.cos(b.a) * 16, b.y - Math.sin(b.a) * 16); ctx.stroke();
  });
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, s.x, s.y, 230, '255,200,120', v.dim ? .07 : .11); ctx.globalCompositeOperation = 'source-over';
  if (s.drone) {
    const d = s.drone, z = d.z || 60;
    ctx.strokeStyle = `rgba(184,240,200,${.25 + .1 * Math.sin(t * 4)})`; ctx.lineWidth = 1.5; ctx.setLineDash([4, 8]); ctx.lineDashOffset = -t * 30; ctx.beginPath(); ctx.arc(d.x, d.y, z, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(141,255,106,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(s.x + (d.x - s.x) * .45, s.y + (d.y - s.y) * .45); ctx.quadraticCurveTo((s.x + d.x) / 2 + Math.sin(t * 5) * 6, (s.y + d.y) / 2, d.x, d.y); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, d.x, d.y, 34, '141,255,106', .5); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#e6ebf7'; for (let i = 0; i < 8; i++) { const an = i / 8 * TAU + t * 1.2; ctx.beginPath(); ctx.moveTo(d.x + Math.cos(an - .18) * 12, d.y + Math.sin(an - .18) * 12); ctx.lineTo(d.x + Math.cos(an) * 22, d.y + Math.sin(an) * 22); ctx.lineTo(d.x + Math.cos(an + .18) * 12, d.y + Math.sin(an + .18) * 12); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = 'rgba(120,230,90,.9)'; blobPath(ctx, d.x, d.y, 13 + 3 * (s.mass || 0), t * 2, 7, 5); ctx.fill(); ctx.strokeStyle = 'rgba(220,255,200,.8)'; ctx.lineWidth = 1.5; ctx.stroke();
    eyes(ctx, d.x, d.y - 2, 4, 0, 2, '#10300a');
  }
  {
    const manned = v.crew.some(cm => cm.st === 3 && cm.travel <= 0), gm = v.gems && v.gems[3], gk = gm ? gm.k : '', arc = s.arc || SHIELD_ARC;
    const k = gk === 'gut' ? 'mire' : gk === 'forge' ? 'metal' : gk === 'barnacle' ? '' : gk, hot = gk === 'gut' || gk === 'forge', gtier = gTier(gm);
    const a0 = s.shieldA - arc / 2, a1 = s.shieldA + arc / 2;
    if (k === 'mire') {
      // the flytrap: a fleshy green lip hugging the shield arc, fatter with each meal
      const thick = 14 + 10 * (s.mass || 0) + 3 * gtier;
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = hot ? `rgba(255,196,106,${manned ? .4 : .22})` : `rgba(141,255,106,${manned ? .35 : .2})`; ctx.lineWidth = thick + 10; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(s.x, s.y, SHIELD_R, a0, a1); ctx.stroke(); ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = hot ? (manned ? 'rgba(230,170,70,.85)' : 'rgba(230,170,70,.55)') : manned ? 'rgba(120,230,90,.85)' : 'rgba(120,230,90,.55)'; ctx.beginPath();
      const N = 22; for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N, rr = SHIELD_R + thick / 2 + Math.sin(a * 7 + t * 6) * 3 * (1 + s.mass); ctx.lineTo(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr); }
      for (let i = N; i >= 0; i--) { const a = a0 + (a1 - a0) * i / N, rr = SHIELD_R - thick / 2 + Math.sin(a * 5 - t * 4) * 2; ctx.lineTo(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(220,255,200,.8)'; ctx.lineWidth = 1.5; ctx.stroke();
      // the trap's lining and its trigger hairs: pink inside, fine spines along the outer lip
      ctx.strokeStyle = hot ? 'rgba(255,120,90,.55)' : 'rgba(255,120,150,.55)'; ctx.lineWidth = Math.max(2, thick * .35); ctx.beginPath(); ctx.arc(s.x, s.y, SHIELD_R - 1, a0 + .08, a1 - .08); ctx.stroke();
      ctx.strokeStyle = 'rgba(220,255,200,.75)'; ctx.lineWidth = 1.2;
      for (let i = 0; i < 9; i++) { const a = a0 + (a1 - a0) * (i + .5) / 9, r0 = SHIELD_R + thick / 2 + 1, len = 6 + 3 * gtier + Math.sin(t * 5 + i * 1.7) * 1.5; ctx.beginPath(); ctx.moveTo(s.x + Math.cos(a) * r0, s.y + Math.sin(a) * r0); ctx.lineTo(s.x + Math.cos(a + .04) * (r0 + len), s.y + Math.sin(a + .04) * (r0 + len)); ctx.stroke(); }
      if (s.podLen > 0.01) {
        // the pseudopod: a tapering tongue from the shield ring to a bulb at the tip
        const L = SHIELD_R + s.podLen * (s.reach || 100), pa = s.podA, cx = Math.cos(pa), cy = Math.sin(pa), nx = -cy, ny = cx;
        const w0 = thick * .9, w1 = 7 + 4 * (s.mass || 0);
        ctx.globalCompositeOperation = 'lighter'; glow(ctx, s.x + cx * L, s.y + cy * L, 36, '141,255,106', .5); ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = manned ? 'rgba(120,230,90,.85)' : 'rgba(120,230,90,.6)'; ctx.beginPath();
        const N = 10; for (let i = 0; i <= N; i++) { const u = i / N, r = SHIELD_R - 6 + (L - SHIELD_R + 6) * u, w = lerp(w0, w1, u) + Math.sin(u * 9 + t * 8) * 2; ctx.lineTo(s.x + cx * r + nx * w, s.y + cy * r + ny * w); }
        for (let i = N; i >= 0; i--) { const u = i / N, r = SHIELD_R - 6 + (L - SHIELD_R + 6) * u, w = lerp(w0, w1, u) + Math.sin(u * 7 - t * 6) * 2; ctx.lineTo(s.x + cx * r - nx * w, s.y + cy * r - ny * w); }
        ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(220,255,200,.8)'; ctx.lineWidth = 1.5; ctx.stroke();
        // the jaws at the tip: open on the way out, snapping shut as it drags a meal back
        const jr = w1 + 5, gape = .25 + .75 * clamp(s.podLen, 0, 1) * (s.mass > 0 ? .35 : 1), hx = s.x + cx * L, hy = s.y + cy * L;
        ctx.fillStyle = 'rgba(255,120,150,.8)'; ctx.beginPath(); ctx.arc(hx, hy, jr * .8, 0, TAU); ctx.fill();
        ctx.fillStyle = manned ? 'rgba(120,230,90,.95)' : 'rgba(120,230,90,.7)'; ctx.strokeStyle = 'rgba(220,255,200,.9)'; ctx.lineWidth = 1.2;
        for (const sgn of [1, -1]) { ctx.save(); ctx.translate(hx, hy); ctx.rotate(pa + sgn * gape); ctx.beginPath(); ctx.ellipse(jr * .35, 0, jr * .95, jr * .5, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.strokeStyle = 'rgba(240,255,220,.9)'; for (let k = 0; k < 4; k++) { const ax = jr * .35 + jr * .9 * Math.cos(-.9 + k * .6), ay = jr * .5 * Math.sin(-.9 + k * .6); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax * 1.18, ay * 1.5); ctx.stroke(); } ctx.restore(); }
      }
    } else {
      const rgb = k === 'metal' ? '201,194,178' : k === 'ember' ? '255,154,60' : '159,243,236';
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(${rgb},${manned ? .35 : .18})`; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(s.x, s.y, SHIELD_R, a0, a1); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = manned ? (k === 'metal' ? '#ece6d8' : k === 'ember' ? '#ffd9a8' : '#c9fffa') : `rgba(${rgb},0.6)`; ctx.lineWidth = k === 'ember' ? 5 : 4; ctx.beginPath(); ctx.arc(s.x, s.y, SHIELD_R, a0, a1); ctx.stroke();
      if (hot) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, s.x + Math.cos(s.shieldA) * SHIELD_R, s.y + Math.sin(s.shieldA) * SHIELD_R, 60, '255,120,50', .35 + .15 * Math.sin(t * 11)); ctx.globalCompositeOperation = 'source-over'; }
      if (k === 'metal') { const n = 4 + 2 * gtier; ctx.fillStyle = hot ? '#ffb08a' : '#e6ebf7'; for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i + .5) / n, L = 10 + 3 * gtier; ctx.beginPath(); ctx.moveTo(s.x + Math.cos(a - .06) * SHIELD_R, s.y + Math.sin(a - .06) * SHIELD_R); ctx.lineTo(s.x + Math.cos(a) * (SHIELD_R + L), s.y + Math.sin(a) * (SHIELD_R + L)); ctx.lineTo(s.x + Math.cos(a + .06) * SHIELD_R, s.y + Math.sin(a + .06) * SHIELD_R); ctx.closePath(); ctx.fill(); } }
      if (k === 'ember') { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255,220,160,${.3 + .2 * Math.sin(t * 9)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y, SHIELD_R + 7, a0, a1); ctx.stroke(); ctx.globalCompositeOperation = 'source-over'; }
    }
  }
  drawShip(ctx, v, t);
  v.ff.forEach((f, i) => { if (f.st === 1) drawFly(ctx, f, i, t, dt, v); });
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt * p.decay; if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .95; p.vy *= .95;
    ctx.globalAlpha = p.life; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * p.life, 0, TAU); ctx.fill();
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const q = rings[i]; q.life -= dt; if (q.life <= 0) { rings.splice(i, 1); continue; }
    const u = 1 - q.life / q.life0, e = 1 - (1 - u) * (1 - u);
    ctx.globalAlpha = (1 - u) * .9; ctx.strokeStyle = q.col; ctx.lineWidth = q.w * (1 - u * .6); ctx.beginPath(); ctx.arc(q.x, q.y, lerp(q.r0, q.r1, e), 0, TAU); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // darkness with holes of light
  dctx.setTransform(1, 0, 0, 1, 0, 0); dctx.globalCompositeOperation = 'source-over';
  dctx.fillStyle = `rgba(${P.dark},0.52)`; dctx.fillRect(0, 0, dark.width, dark.height);
  dctx.globalCompositeOperation = 'destination-out';
  dctx.setTransform(S, 0, 0, S, offx, offy);
  hole(s.x, s.y, v.dim ? 290 : 430, 1);
  lv.checkpoints.forEach((c, i) => { if (v.cps[i]) hole(c.x, c.y, 160, .9); });
  lv.beacons.forEach((b, i) => hole(b.x, b.y, v.beacon[i] >= 1 ? 220 : 110, .9));
  lv.doors.forEach(d => { if (!v.doorOpen[d.g]) hole((d.c + .5) * CELL, (d.r + .5) * CELL, 90, .7); });
  lv.moss.forEach((m, i) => { if (v.moss && v.moss[i]) hole(m.x, m.y, 100, .8); });
  v.enemies.forEach(e => { if (e.mode === 'heart') hole(e.x, e.y, 380, .9); if ((e.type === 'siphon' || e.variant === 'mother') && e.v > .3) hole(e.x, e.y, 200 * e.v, .8); if (e.type === 'spore') hole(e.x, e.y, 80, .7); });
  hole(lv.nestC.x, lv.nestC.y, v.nestOpen ? 300 : 170, .9);
  v.ff.forEach(f => { if (f.st !== 1) hole(f.x, f.y, 70, .8); });
  v.bullets.forEach(b => hole(b.x, b.y, (b.k === 'ember' || b.k === 'flak') ? 90 : b.k === 'flare' ? 120 : 40, .8));
  (v.torches || []).forEach(z => hole(z.x, z.y, 240, .85));
  v.enemies.forEach(e => { if (e.flare > 0) hole(e.x, e.y, 240, .85); });
  (v.slime || []).forEach(z => { if (z.lit || z.hot) hole(z.x, z.y, 70, .7); });
  if (s.drone) hole(s.drone.x, s.drone.y, 70, .6);
  lv.gems.forEach((gm, i) => { if (!v.gemTaken || !v.gemTaken[i]) hole(gm.x, gm.y, 110, .85); });
  (v.drops || []).forEach(d => hole(d.x, d.y, 80, .8));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(dark, 0, 0);

  // screen-space overlays
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vg = ctx.createRadialGradient(cssW / 2, cssH / 2, cssH * .3, cssW / 2, cssH / 2, cssH * .8);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, cssW, cssH);
  drawCanopy(ctx, P, cam.x, cam.y, t);
  if (v.hurtT > 0) { const hg = ctx.createRadialGradient(cssW / 2, cssH / 2, cssH * .25, cssW / 2, cssH / 2, cssH * .75); hg.addColorStop(0, 'rgba(255,70,90,0)'); hg.addColorStop(1, `rgba(255,70,90,${v.hurtT * .9})`); ctx.fillStyle = hg; ctx.fillRect(0, 0, cssW, cssH); }
  const boss = v.enemies.find(e => e.type === 'boss' && !e.lurk);
  if (boss) {
    const UI = TV ? 1.8 : 1, w = Math.min(300 * UI, cssW - 40), x = (cssW - w) / 2, y = 10 + 4 * UI;
    plaque(ctx, x - 12, y - 8, w + 24, 36 * UI);
    const heart = boss.mode === 'heart';
    ctx.fillStyle = '#2a1538'; ctx.fillRect(x, y, w, 6 * UI);
    ctx.fillStyle = heart ? '#ffd27a' : '#c496ff'; ctx.fillRect(x, y, w * clamp(heart ? (boss.heartT || 0) / 3.5 : boss.hpf, 0, 1), 6 * UI);
    ctx.strokeStyle = `rgba(${BRASS},.5)`; ctx.lineWidth = 1; ctx.strokeRect(x - .5, y - .5, w + 1, 6 * UI + 1);
    ctx.fillStyle = 'rgba(241,230,207,0.9)'; ctx.font = `italic ${Math.round(12 * UI)}px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const BD = BOSS_DEF[boss.variant]; ctx.fillText(heart ? 'Carry the lantern in' : (BD ? BD.name : 'the Big Dark').replace(/^the /, 'The '), cssW / 2, y + 10 * UI);
  }
  {
    // a title card when a guardian rises or changes phase: letterbox bars, its name, a line about what comes next
    const card = phaseCard && now - phaseCard.t < 2800 ? phaseCard : bossCard && now - bossCard.t < 3400 ? bossCard : null;
    if (card) {
      const age = (now - card.t) / 1000, life = card.p ? 2.8 : 3.4, a = clamp(age * 4, 0, 1) * clamp((life - age) * 2.5, 0, 1), BD = BOSS_DEF[card.variant] || BOSS_DEF.dark, UI = TV ? 1.9 : 1;
      const name = card.p === 'heart' ? 'The Heart' : BD.name.replace(/^the /, 'The '), sub = card.p === 'heart' ? 'One flies the lantern in. One keeps the wind off.' : card.p ? (BD.ph && BD.ph[card.p]) || '' : BD.ep || '';
      const bar = cssH * .07 * clamp(age * 5, 0, 1) * clamp((life - age) * 3, 0, 1);
      ctx.fillStyle = 'rgba(3,4,12,.92)'; ctx.fillRect(0, 0, cssW, bar); ctx.fillRect(0, cssH - bar, cssW, bar);
      const y = cssH * .42, F = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const pw = Math.min(cssW - 28, 440 * UI); plaque(ctx, cssW / 2 - pw / 2, y - 46 * UI, pw, 94 * UI, a); rule(ctx, cssW / 2, y + 15 * UI, 120 * UI, a);
      ctx.fillStyle = card.p ? 'rgba(255,154,192,.9)' : `rgba(${BRASS},.95)`; ctx.font = `700 ${Math.round(11 * UI)}px ${SERIF}`; try { ctx.letterSpacing = '4px'; } catch (e) {} ctx.fillText(card.p === 'heart' ? 'NOT A SHOT MORE' : card.p ? `PHASE ${card.p}` : 'GUARDIAN', cssW / 2, y - 28 * UI); try { ctx.letterSpacing = '0px'; } catch (e) {}
      ctx.fillStyle = card.p ? '#ffd3e4' : '#f6ecd6'; ctx.font = `600 ${Math.round(30 * UI)}px ${SERIF}`; ctx.fillText(name, cssW / 2, y - 2 * UI);
      ctx.fillStyle = 'rgba(241,230,207,.85)'; ctx.font = `italic ${Math.round(14 * UI)}px ${SERIF}`; ctx.fillText(sub, cssW / 2, y + 31 * UI);
      ctx.globalAlpha = 1;
    }
  }
  if (v.phase === 'theft') {
    const a = clamp((16 - v.completeT) / 3, 0, 1), blow = v.completeT < 12 ? clamp((12 - v.completeT) / 1.5, 0, 1) : 0;
    ctx.fillStyle = `rgba(20,4,40,${a * .35 + blow * .3})`; ctx.fillRect(0, 0, cssW, cssH);
    if (blow > 0) { ctx.globalAlpha = blow; ctx.fillStyle = '#e0c8ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `600 26px ${SERIF}`; ctx.fillText('The Dark takes them', cssW / 2, cssH / 2 - 10); ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'; ctx.fillStyle = '#c9c2ff'; ctx.fillText('Every firefly. And most of your light.', cssW / 2, cssH / 2 + 18); ctx.globalAlpha = 1; }
  }
  if (v.phase === 'victory') {
    const a = clamp((14 - v.completeT) / 6, 0, 1);
    ctx.fillStyle = `rgba(255,236,190,${a * .35})`; ctx.fillRect(0, 0, cssW, cssH);
    if (v.completeT < 9) { ctx.globalAlpha = clamp((9 - v.completeT) / 2, 0, 1); ctx.fillStyle = '#fff3cf'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `600 28px ${SERIF}`; ctx.fillText('The Dark is lit', cssW / 2, cssH / 2 - 12); ctx.font = '15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'; ctx.fillStyle = '#5a4a2a'; ctx.fillText('The Hollow remembers itself, one lamp at a time', cssW / 2, cssH / 2 + 18); ctx.globalAlpha = 1; }
  }
  rateShow(v);
  if (v.phase === 'complete') {
    // the tally: what this sea cost and what it gave, one line at a time
    const age = 7 - v.completeT, a = clamp(age * 2, 0, 1), UI = TV ? 1.8 : 1, F = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', S = v.stats;
    ctx.fillStyle = `rgba(${P.dark},${a * .6})`; ctx.fillRect(0, 0, cssW, cssH);
    const top = cssH / 2 - 118 * UI, pw = Math.min(380 * UI, cssW - 20);
    plaque(ctx, cssW / 2 - pw / 2, top - 36 * UI, pw, 340 * UI, a);
    ctx.globalAlpha = a; ctx.fillStyle = '#fff3cf'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(28 * UI)}px ${SERIF}`; ctx.fillText('Safe in the nest', cssW / 2, top);
    ctx.font = `italic ${Math.round(14 * UI)}px ${SERIF}`; ctx.fillStyle = 'rgba(241,230,207,.75)'; ctx.fillText(LEVELS[v.idx].name + ' is behind you', cssW / 2, top + 28 * UI);
    rule(ctx, cssW / 2, top + 47 * UI, 150 * UI, a);
    if (S) {
      const got = v.ff.filter(f => f.st === 1).length;
      const rows = [['Time at sea', fmtT(S.time)], ['Fireflies', `${got} of ${v.ff.length}`], ['Lights lost', String(S.hurt)], ['Went dark', S.dark ? `${S.dark} time${S.dark === 1 ? '' : 's'}` : 'never'], ['Station swaps', String(S.swaps)], ['Shadows put out', String(S.kills)]];
      const w = Math.min(320 * UI, cssW - 48), x0 = cssW / 2 - w / 2, x1 = cssW / 2 + w / 2;
      rows.forEach(([k, val], i) => {
        const ra = clamp((age - .6 - i * .28) * 3, 0, 1); if (ra <= 0) return;
        const y = top + (66 + i * 27) * UI; ctx.globalAlpha = a * ra;
        ctx.font = `500 ${Math.round(14 * UI)}px ${F}`; ctx.fillStyle = 'rgba(241,230,207,.72)'; ctx.textAlign = 'left'; ctx.fillText(k, x0 + (1 - ra) * 14, y);
        ctx.font = `700 ${Math.round(15 * UI)}px ${F}`; ctx.fillStyle = '#fff3cf'; ctx.textAlign = 'right'; ctx.fillText(val, x1 - (1 - ra) * 14, y);
        ctx.strokeStyle = `rgba(${BRASS},.16)`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y + 13 * UI); ctx.lineTo(x1, y + 13 * UI); ctx.stroke();
      });
      const verdict = S.dark === 0 && S.hurt <= 2 ? 'Not a flicker. The Keeper will hear of this.' : S.dark === 0 ? 'The lantern never went out.' : S.swaps >= 12 ? 'You two never stopped moving.' : S.hurt >= 14 ? 'A rough crossing. The nest is warm anyway.' : 'Another sea, together.';
      const va = clamp((age - 2.6) * 2.5, 0, 1); ctx.globalAlpha = a * va; ctx.textAlign = 'center'; ctx.font = `italic ${Math.round(14 * UI)}px ${SERIF}`; ctx.fillStyle = '#e9c67c'; ctx.fillText(verdict, cssW / 2, top + (66 + rows.length * 27 + 12) * UI);
    }
    const oa = clamp((age - 3.4) * 2, 0, 1); ctx.globalAlpha = a * oa; ctx.textAlign = 'center'; ctx.font = `600 ${Math.round(13 * UI)}px ${SERIF}`; ctx.fillStyle = `rgba(${BRASS},.95)`;
    ctx.fillText(v.idx + 1 < LEVELS.length ? 'Onward: ' + LEVELS[v.idx + 1].name : 'That was the last of it', cssW / 2, top + (66 + 6 * 27 + 44) * UI);
    ctx.globalAlpha = 1;
  }
  // the thumbstick under the thumb, and the same push shown at the ship, where the eyes are
  dashPrime = 0;
  {
    const col = me ? '95,227,217' : '255,179,71', myC = v.crew[me], st = myC ? myC.st : -1, inp = lastMine;
    const hg = v.gems && v.gems[0], dasher = st === 0 && hg && (hg.k === 'ember' || hg.k === 'comet' || hg.k === 'phoenix');
    if (touch.active && steerMode === 'stick') {
      ctx.strokeStyle = `rgba(${col},.28)`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(touch.ax, touch.ay, STICK_R, 0, TAU); ctx.stroke();
      ctx.fillStyle = `rgba(${col},.1)`; ctx.fill();
      { const [kx, ky] = stickKnob(); ctx.fillStyle = `rgba(${col},.55)`; ctx.beginPath(); ctx.arc(kx, ky, 20, 0, TAU); ctx.fill(); }
    } else if (touch.active) {
      ctx.strokeStyle = `rgba(${col},0.35)`; ctx.lineWidth = 1.5; ctx.setLineDash([3, 7]); ctx.beginPath(); ctx.moveTo(shipScreen.x, shipScreen.y); ctx.lineTo(touch.x, touch.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = `rgba(${col},0.9)`; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(touch.x, touch.y, st === 0 ? 14 : 10, 0, TAU); ctx.stroke();
    }
    const m = inp ? Math.hypot(inp.x, inp.y) : 0;
    if (m > .12 && st >= 0 && myC.travel <= 0 && mode !== 'tv') {
      // a chevron out from the ship in the direction pushed, longer for harder
      const a = Math.atan2(inp.y, inp.x), R0 = (st === 3 ? SHIELD_R + 22 : 62) * scale, R1 = R0 + (8 + 16 * m) * scale;
      ctx.save(); ctx.translate(shipScreen.x, shipScreen.y); ctx.rotate(a); ctx.strokeStyle = `rgba(${col},.75)`; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(R0, -7); ctx.lineTo(R1, 0); ctx.lineTo(R0, 7); ctx.stroke(); ctx.restore();
    }
    if (dasher) {
      // the dash: a thin ring round the ship that fills as it comes back
      const G = GEMS[hg.k], ready = s.dashCool <= 0, frac = ready ? 1 : clamp(1 - s.dashCool / dashCooldown(hg), 0, 1), R = 50 * scale;
      if (ready) dashPrime = m > .5 ? .5 : .2;
      ctx.strokeStyle = `rgba(${G.rgb},${ready ? .5 + .2 * Math.sin(t * 5) : .22})`; ctx.lineWidth = ready ? 2 : 1.5; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.arc(shipScreen.x, shipScreen.y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      if (!ready) { ctx.strokeStyle = `rgba(${G.rgb},.9)`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(shipScreen.x, shipScreen.y, R, -Math.PI / 2, -Math.PI / 2 + TAU * frac); ctx.stroke(); }
    }
    dashButton(dasher, s, hg);
  }
  drawMini(v);
}

/* ------------------------------------------------------------------ the controller: what a phone shows while the TV runs the sea */
const ST_HINT = ['Thumb down anywhere, push to steer. Eyes on the TV.', 'Thumb down anywhere, push to aim. It fires while you hold.', 'Thumb down anywhere, push to aim. It fires while you hold.', 'Thumb down anywhere, push to turn the shield.'];
const CTRL_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Rounded", "Segoe UI", Roboto, sans-serif';
function gemLabel(g) { return g ? (g.mix ? `${GEMS[g.k].name}${g.tier > 2 ? ' II' : ''}` : `${GEMS[g.k].name} ${['', 'I', 'II', 'III'][g.tier]}`) : ''; }
function wrapText(g, text, x, y, maxW, lh) { let line = ''; for (const w of text.split(' ')) { const test = line ? line + ' ' + w : w; if (line && g.measureText(test).width > maxW) { g.fillText(line, x, y); y += lh; line = w; } else line = test; } if (line) g.fillText(line, x, y); }
// the guardian's tell, in words, for the lookout's phone
function bossTell(b) {
  const D = BOSS_DEF[b.variant] || BOSS_DEF.dark, name = D.name.replace(/^the /, 'The '), k = b.variant;
  if (b.lurk) return 'the guardian waits in the nest ring';
  if (b.mode === 'heart') return 'the heart is open';
  if (b.roar > 0) return `${name} roars`;
  if (b.exposed || b.crack) return `${name} is open`;
  if (b.mode === 'sink' || b.mode === 'burrow') return `${name} has gone under`;
  if (b.mode === 'rumble') return 'the ground shakes';
  if (b.mode === 'skitter') return `${name} sidesteps`;
  if (b.mode === 'throw') return `${name} throws`;
  if (b.mode === 'blink') return `${name} slips into the dark`;
  if (b.mode === 'windup') return `${name} winds up`;
  if (b.mode === 'charge') return `${name} is charging!`;
  if (b.mode === 'stun' || b.mode === 'stunned') return `${name} reels`;
  if (k === 'mother') return b.mode === 'open' ? `maw open — ${b.cool.toFixed(1)} s` : `maw opens in ${b.cool.toFixed(1)} s`;
  if (k === 'king') return b.cool > 0 ? `${name} prowls` : `${name} is about to move`;
  return b.cool > 0 ? `${name} gathers itself` : `${name} spits`;
}
function renderCtrl(v, now, dt) {
  const t = now / 1000, R = pad.r, px = pad.x, py = pad.y;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const P = v ? palFor(v.lv.idx) : PAL[0];
  const bg = ctx.createLinearGradient(0, 0, 0, cssH); bg.addColorStop(0, P.sky[0]); bg.addColorStop(1, P.sky[1]); ctx.fillStyle = bg; ctx.fillRect(0, 0, cssW, cssH);
  drawTrunks(ctx, t * 6, 0, .16, 230, 1, 20, P.canopy, .5, t);
  drawMotes(ctx, t * 6, t * 2.5, .2, 260, 3, 1.1, P.mote, .38, t);
  const myCol = CREW_COLORS[me], myRgb = me ? '95,227,217' : '255,179,71';
  if (!v) { ctx.fillStyle = '#9aa1c4'; ctx.font = `500 15px ${CTRL_FONT}`; ctx.textAlign = 'center'; ctx.fillText('Waiting for the TV…', px, py); ctx.textAlign = 'left'; return; }
  const s = v.ship, meC = v.crew[me], st = meC ? meC.st : -1, walking = !!(meC && meC.travel > 0), g = st >= 0 ? v.gems[st] : null;
  const accent = g ? GEMS[g.k].col : myCol, aRgb = g ? GEMS[g.k].rgb : myRgb;
  // a wash of red when the lantern takes a hit
  if (v.hurtT > 0) { ctx.fillStyle = `rgba(255,96,120,${.28 * clamp(v.hurtT / .5, 0, 1)})`; ctx.fillRect(0, 0, cssW, cssH); }
  // who you are, where you are
  plaque(ctx, 10, 10, cssW - 20, 108);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = myCol; ctx.font = `700 11px ${SERIF}`; try { ctx.letterSpacing = '3px'; } catch (e) {} ctx.fillText(`PLAYER ${me + 1}`, 26, 36); try { ctx.letterSpacing = '0px'; } catch (e) {}
  ctx.fillStyle = '#f1e6cf'; ctx.font = `600 28px ${SERIF}`; ctx.fillText(st >= 0 ? STATIONS[st] : 'Between stations', 26, 68);
  ctx.fillStyle = '#a79d86'; ctx.font = `500 13px ${CTRL_FONT}`;
  wrapText(ctx, (g ? gemLabel(g) + ' · ' : '') + (st >= 0 ? ST_HINT[st] : 'Tap a station below to take it.'), 26, 90, cssW - 52, 18);
  // the pad
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, px, py, R * 1.7, aRgb, .09 + .03 * Math.sin(t * 1.4)); ctx.globalCompositeOperation = 'source-over';
  const disc = ctx.createRadialGradient(px, py - R * .3, R * .1, px, py, R); disc.addColorStop(0, 'rgba(44,31,18,.97)'); disc.addColorStop(1, 'rgba(12,8,5,.97)');
  ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(px, py, R, 0, TAU); ctx.fill();
  ctx.strokeStyle = `rgba(${BRASS},.6)`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(px, py, R, 0, TAU); ctx.stroke();
  ctx.strokeStyle = `rgba(${BRASS},.2)`; ctx.beginPath(); ctx.arc(px, py, R - 5, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.setLineDash([2, 6]); ctx.beginPath(); ctx.arc(px, py, R * .5, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = `rgba(${BRASS},.4)`; ctx.lineWidth = 1.2;
  for (let k = 0; k < 36; k++) { const a = k / 36 * TAU, L = k % 9 === 0 ? 9 : 4; ctx.beginPath(); ctx.moveTo(px + Math.cos(a) * (R - 3), py + Math.sin(a) * (R - 3)); ctx.lineTo(px + Math.cos(a) * (R - 3 - L), py + Math.sin(a) * (R - 3 - L)); ctx.stroke(); }
  // what only this phone can see. Player 1 carries the sonar: fireflies, gems, the nest. Player 2 is the lookout: every shadow, and the guardian's tells.
  if (st >= 0 || walking) {
    const BR = Math.min(R * 1.18 + 30, cssW / 2 - 10);
    ctx.strokeStyle = `rgba(${BRASS},.18)`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(px, py, BR, 0, TAU); ctx.stroke();
    const mark = (wx, wy, col, size, hot) => {
      const dx = wx - s.x, dy = wy - s.y, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx), near = clamp(1 - d / 1500, .2, 1);
      const x = px + Math.cos(a) * BR, y = py + Math.sin(a) * BR;
      if (hot) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y, 24, hot, .45 + .35 * Math.sin(t * 12)); ctx.globalCompositeOperation = 'source-over'; }
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, size * (.45 + .55 * near), 0, TAU); ctx.fill(); return d;
    };
    let label = '', labelCol = '#9aa1c4';
    if (me === 0) {
      let best = 1e9;
      v.ff.forEach(f => { if (f.st === 1) return; const caged = f.st === 3, stolen = f.st === 2; const d = mark(f.x, f.y, caged ? 'rgba(214,220,234,.6)' : stolen ? '#ffb8d0' : '#d8ff7a', caged ? 4 : 5.5, stolen ? '255,150,190' : null); if (!caged && d < best) best = d; });
      (v.lv.gems || []).forEach((gm, i) => { if (!v.gemTaken || !v.gemTaken[i]) mark(gm.x, gm.y, GEMS[gm.k].col, 4); });
      (v.drops || []).forEach(d => mark(d.x, d.y, GEMS[d.k].col, 4));
      if (v.nestOpen) { mark(v.lv.nestC.x, v.lv.nestC.y, '#ffd27a', 7, '255,210,122'); label = 'sonar · the nest is open · fly home'; labelCol = '#ffd27a'; }
      else if (best < 1e9) { label = `sonar · nearest firefly ${Math.round(best / 64)} lengths off`; labelCol = '#d8ff7a'; }
      else label = 'sonar · nothing left to find here';
    } else {
      let threats = 0;
      v.enemies.forEach(e => {
        if (e.mode === 'hide' || e.type === 'whirl' || e.type === 'barnacle' || e.type === 'husk' || e.mode === 'flee') return;
        const d = dist(e.x, e.y, s.x, s.y); if (d > 1200) return; threats++;
        const hot = e.mode === 'dive' || e.mode === 'charge' || e.mode === 'windup' || e.tele > .3;
        mark(e.x, e.y, e.type === 'boss' ? '#ece0ff' : hot ? '#ff8fb0' : '#c496ff', e.type === 'boss' ? 9 : (e.type === 'mine' || e.type === 'spore') ? 3.5 : 5.5, hot ? '255,120,160' : e.type === 'boss' ? '196,150,255' : null);
      });
      if (v.boss) { label = bossTell(v.boss); labelCol = '#ffd3e4'; }
      else label = threats ? `lookout · ${threats} shadow${threats === 1 ? '' : 's'} near` : 'lookout · the water is quiet';
    }
    ctx.fillStyle = labelCol; ctx.font = `600 12px ${CTRL_FONT}`; ctx.textAlign = 'center'; ctx.fillText(label, px, py - BR - 12); ctx.textAlign = 'left';
  }
  // what the ship is actually doing, fed back from the sea
  if (walking) { ctx.fillStyle = 'rgba(243,236,216,.7)'; ctx.font = `600 14px ${CTRL_FONT}`; ctx.textAlign = 'center'; ctx.fillText('walking over…', px, py + 5); ctx.textAlign = 'left'; }
  else if (st === 0) {
    ctx.save(); ctx.translate(px, py); ctx.rotate(s.a);
    const sp = clamp(Math.hypot(s.vx, s.vy) / SHIP_MAX, 0, 1.4);
    ctx.strokeStyle = `rgba(${aRgb},.45)`; ctx.lineWidth = 2; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(R * .7, 0); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = `rgba(${aRgb},.95)`; ctx.beginPath(); ctx.moveTo(R * .7 + 7, 0); ctx.lineTo(R * .7 - 5, -5.5); ctx.lineTo(R * .7 - 5, 5.5); ctx.closePath(); ctx.fill();
    if (sp > .02) { ctx.fillStyle = `rgba(${aRgb},.85)`; ctx.beginPath(); ctx.moveTo(-12, -4); ctx.lineTo(-20 - 28 * sp, 0); ctx.lineTo(-12, 4); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#1a1727'; ctx.strokeStyle = 'rgba(214,186,124,.85)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(0, 0, 13, 9, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(2, 0, 3, 0, TAU); ctx.fill();
    ctx.restore();
  } else if (st === 1 || st === 2) {
    ctx.save(); ctx.translate(px, py); ctx.rotate(s.lan[st - 1]);
    const beam = ctx.createLinearGradient(0, 0, R * .9, 0); beam.addColorStop(0, `rgba(${aRgb},.5)`); beam.addColorStop(1, `rgba(${aRgb},0)`);
    ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R * .9, -.24, .24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(${aRgb},.95)`; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
    ctx.restore();
  } else if (st === 3) {
    ctx.strokeStyle = `rgba(${aRgb},.9)`; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(px, py, R * .86, s.shieldA - s.arc / 2, s.shieldA + s.arc / 2); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.fillStyle = '#1a1727'; ctx.strokeStyle = 'rgba(214,186,124,.85)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(px, py, 13, 9, s.a, 0, TAU); ctx.fill(); ctx.stroke();
  }
  // the dash, for a dashing helm gem: a ring round the dial that fills as it comes back
  const hg = v.gems[0], dasher = st === 0 && !walking && hg && (hg.k === 'ember' || hg.k === 'comet' || hg.k === 'phoenix');
  if (dasher) {
    const G = GEMS[hg.k], DR = 10 + R * 1.18, ready = s.dashCool <= 0, total = dashCooldown(hg), frac = ready ? 1 : clamp(1 - s.dashCool / total, 0, 1);
    ctx.strokeStyle = `rgba(${G.rgb},${ready ? .6 : .2})`; ctx.lineWidth = ready ? 2.5 : 1.5; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.arc(px, py, DR, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    if (!ready) { ctx.strokeStyle = `rgba(${G.rgb},.85)`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(px, py, DR, -Math.PI / 2, -Math.PI / 2 + TAU * frac); ctx.stroke(); }
    ctx.fillStyle = `rgba(${G.rgb},.9)`; ctx.font = `600 12px ${CTRL_FONT}`; ctx.textAlign = 'center';
    ctx.fillText(!ready ? 'dash in ' + s.dashCool.toFixed(1) : 'tap a second finger to ' + (hg.k === 'phoenix' ? 'blaze' : 'dash'), px, py + DR + 22); ctx.textAlign = 'left';
  }
  dashButton(dasher, s, hg);
  // the thumb: the stick is wherever it came down
  if (touch.active && !walking && st >= 0) {
    ctx.strokeStyle = `rgba(${aRgb},.4)`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(touch.ax, touch.ay, STICK_R, 0, TAU); ctx.stroke(); ctx.fillStyle = `rgba(${aRgb},.08)`; ctx.fill();
    const [kx, ky] = stickKnob();
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, kx, ky, 44, aRgb, .22); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(${aRgb},.7)`; ctx.beginPath(); ctx.arc(kx, ky, 20, 0, TAU); ctx.fill();
  }
}

/* ------------------------------------------------------------------ input */
const touch = { active: false, id: null, x: 0, y: 0, ax: 0, ay: 0 }; const keys = {};
let mode = null, me = 0;
// TV mode: ?tv=1 makes this page the big screen. It runs the sea; up to two phones join as controllers (mode 'ctrl')
const TV = new URLSearchParams(location.search).get('tv') === '1';
// the TV address shown in the menu follows wherever the game is served from
try { $('tv-url').textContent = location.host + location.pathname.replace(/\/(index\.html)?$/, '') + '/tv'; } catch (e) {}
const pad = { x: 0, y: 0, r: 120 };                        // the controller's pad: centre, and the radius that means full speed
const ctl = { in: [null, null], ready: [false, false], paused: [false, false], holdKey: null, hold: false };   // the TV's view of its two controllers
const ZERO = { x: 0, y: 0, h: 0, d: 0 };
let ctrlMe = 0, ctrlLobby = null, ctrlClear = -1;
const isRemote = () => mode === 'guest' || mode === 'ctrl';
function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
/* the thumbstick. Wherever a thumb comes down on the sea becomes the centre of a stick, and the drag from there is the push: a little for slow,
   STICK_R for full. The centre stays where the thumb came down until it lifts; lift and put it down again to move the stick. Nothing has to be reached for and nothing
   near the ship is covered: the thumb can live in a bottom corner. A second finger anywhere (or the Dash button, or space) is the dash.
   The older way, where the ship flies toward the finger itself, is still in the menu as Steering: follow finger */
const STICK_R = 54;
function stickKnob() { const dx = touch.x - touch.ax, dy = touch.y - touch.ay, d = Math.hypot(dx, dy) || 1, k = Math.min(1, STICK_R / d); return [touch.ax + dx * k, touch.ay + dy * k]; }
let steerMode = 'stick', dashUntil = 0;
try { if (localStorage.getItem('ls-steer') === 'point') steerMode = 'point'; } catch (e) {}
function requestDash() { dashUntil = performance.now() + 220; }
canvas.addEventListener('pointerdown', e => {
  if (!mode) return; audio.ensure();
  if (touch.active) { requestDash(); e.preventDefault(); return; }
  const r = canvas.getBoundingClientRect();
  touch.active = true; touch.id = e.pointerId; touch.x = touch.ax = e.clientX - r.left; touch.y = touch.ay = e.clientY - r.top;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  const db = $('btn-dash'); if (db) db.classList.toggle('left', touch.ax > cssW / 2);   // the Dash button sits on the side the steering thumb is not
  e.preventDefault();
});
canvas.addEventListener('pointermove', e => {
  if (!touch.active || e.pointerId !== touch.id) return;
  const r = canvas.getBoundingClientRect(); touch.x = e.clientX - r.left; touch.y = e.clientY - r.top;
  e.preventDefault();
});
const endTouch = e => { if (e.pointerId === touch.id) { touch.active = false; touch.id = null; } };
canvas.addEventListener('pointerup', endTouch); canvas.addEventListener('pointercancel', endTouch);
window.addEventListener('keydown', e => { const k = e.key.toLowerCase(); keys[k] = true; if (k.startsWith('arrow') || k === ' ') e.preventDefault(); if ((k === ' ' || k === 'enter' || k === 'escape') && running && talk.id) { if (!e.repeat) { if (k === 'escape') talkSkip(); else talkTap(); } return; } if ((k === ' ' || k === 'shift') && running && !e.repeat) requestDash(); if (/^[1-4]$/.test(k) && running) requestStation(+k - 1); });
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
// what this player is asking for: x, y the push (length 0 to 1); h a finger or key is down (a light keeps firing where it points); d a dash was asked for
function myInput() {
  let x = 0, y = 0, h = 0;
  if (touch.active) {
    h = 1;
    if (steerMode === 'stick' || mode === 'ctrl') {
      const dx = touch.x - touch.ax, dy = touch.y - touch.ay, d = Math.hypot(dx, dy);
      if (d > 7) { const mag = clamp((d - 7) / (STICK_R - 7), 0, 1); x = dx / d * mag; y = dy / d * mag; }
    } else {
      const dx = touch.x - shipScreen.x, dy = touch.y - shipScreen.y, d = Math.hypot(dx, dy);
      if (d > 6) { const mag = clamp((d - 24) / 170, 0.08, 1); x = dx / d * mag; y = dy / d * mag; }
    }
  }
  let kx = 0, ky = 0;
  if (keys['a'] || keys['arrowleft']) kx -= 1; if (keys['d'] || keys['arrowright']) kx += 1; if (keys['w'] || keys['arrowup']) ky -= 1; if (keys['s'] || keys['arrowdown']) ky += 1;
  if (kx || ky) { h = 1; x += kx; y += ky; }
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  return { x, y, h, d: performance.now() < dashUntil ? 1 : 0 };
}
const forced = [null, null];
window.__ls = { setInput(i, x, y, h, d) { forced[i] = x === null ? null : { x, y, h: h ? 1 : 0, d: d ? 1 : 0 }; }, get quality() { return quality; }, get terrain() { return terrain; }, level(i) { loadLevel(i); }, boss() { if (state) { state.bossSpawned = true; riseBoss(state); } }, get state() { return state; }, get mode() { return mode; }, station(i, s) { setStation(i, s); }, fit(k, s) { return state && fitGem(state, k, s); }, touch, shipScreen, get save() { return loadSave(); }, get voice() { return voice; }, get net() { return net; }, get audio() { return audio; }, get talk() { return talk; }, talkTap() { return talkTap(); }, talkSkip() { talkSkip(); }, scene(ids) { if (state) scene(state, ids); }, say(id) { if (state) { delete state.said[id]; say(state, id); } } };

/* ------------------------------------------------------------------ networking */
const net = {
  peer: null, conn: null, conns: [null, null], code: null, role: null, wantReconnect: false, retryT: null,
  status(s, isErr) { const el = this.role === 'host' ? $('host-status') : this.role === 'tv' ? $('tv-status') : $('join-status'); if (el) { el.textContent = s; el.classList.toggle('err', !!isErr); } },
  genCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; },
  host(asTv) {
    this.role = asTv ? 'tv' : 'host'; this.code = this.genCode(); this.wantReconnect = true;
    $('host-code').textContent = this.code; $('wait-code').textContent = this.code; $('tv-code').textContent = this.code;
    this.status('Connecting to the matchmaking service…'); this.destroyPeer();
    const p = this.peer = new Peer(PEER_PREFIX + this.code, { debug: 1 });
    p.on('open', () => { if (this.peer !== p) return; this.status(asTv ? '' : 'Waiting for your partner…'); setConn('warn'); voice.reconnected(); if (asTv) tvLobbyRender(); });
    p.on('connection', c => {
      if (this.peer !== p) return;
      if (this.role === 'tv') { const i = this.conns.findIndex(x => !x); if (i < 0) { c.close(); return; } this.attachCtrl(c, i); return; }
      if (this.conn && this.conn.open) { c.close(); return; } this.attach(c);
    });
    p.on('call', mc => { if (this.peer === p && this.role !== 'tv') voice.incoming(mc); });
    p.on('disconnected', () => { if (this.peer === p && this.wantReconnect) setTimeout(() => { try { if (this.peer === p && !p.destroyed) p.reconnect(); } catch (e) {} }, 800); });
    p.on('error', err => { if (this.peer !== p) return; if (err.type === 'unavailable-id') { this.host(asTv); return; } this.status(friendlyError(err), true); setConn('warn'); });
  },
  // the TV: up to two phones, each the controller for one player
  attachCtrl(c, i) {
    this.conns[i] = c;
    c.on('open', () => { if (this.conns[i] !== c) return; setConn('ok'); onCtrlConnected(i); });
    c.on('data', d => { if (this.conns[i] === c) onMessage(d, i); });
    const gone = () => { if (this.conns[i] !== c) return; this.conns[i] = null; if (!this.connected) setConn('warn'); onCtrlDisconnected(i); };
    c.on('close', gone); c.on('error', gone);
    setTimeout(() => { if (this.conns[i] === c && !c.open) { try { c.close(); } catch (e) {} this.conns[i] = null; } }, 10000);   // a phone that never finished connecting frees its seat
  },
  has(i) { const c = this.conns[i]; return !!(c && c.open); },
  sendTo(i, msg) { const c = this.conns[i]; if (c && c.open) { try { c.send(msg); } catch (e) {} } },
  join(code) {
    this.role = 'guest'; this.code = code; this.wantReconnect = true; $('wait-code').textContent = code;
    this.status('Connecting to the matchmaking service…'); this.destroyPeer();
    const p = this.peer = new Peer({ debug: 1 });
    p.on('open', () => { if (this.peer === p) { this.dial(); voice.reconnected(); } });
    p.on('call', mc => { if (this.peer === p) voice.incoming(mc); });
    p.on('disconnected', () => { if (this.peer === p && this.wantReconnect) setTimeout(() => { try { if (this.peer === p && !p.destroyed) p.reconnect(); } catch (e) {} }, 800); });
    p.on('error', err => {
      if (this.peer !== p) return;
      if (err.type === 'peer-unavailable') { this.status('No game with that code yet. Is your partner on the "Your code" screen? Trying again…', true); this.scheduleDial(2500); return; }
      this.status(friendlyError(err), true); setConn('warn');
    });
  },
  dial() { if (!this.peer || this.peer.destroyed || this.role !== 'guest') return; this.status('Looking for ' + this.code + '…'); const c = this.peer.connect(PEER_PREFIX + this.code, { serialization: 'json', reliable: true }); if (c) this.attach(c); },
  scheduleDial(ms) { clearTimeout(this.retryT); if (this.wantReconnect) this.retryT = setTimeout(() => this.dial(), ms); },
  attach(c) {
    this.conn = c;
    c.on('open', () => { if (this.conn !== c) return; setConn('ok'); this.status('Connected'); onConnected(); });
    c.on('data', d => { if (this.conn === c) onMessage(d); });
    c.on('close', () => { if (this.conn !== c) return; this.conn = null; setConn('warn'); onDisconnected(); if (this.role === 'guest') this.scheduleDial(1200); });
    c.on('error', () => { if (this.conn !== c) return; setConn('warn'); if (this.role === 'guest') this.scheduleDial(2000); });
  },
  send(msg) { if (this.role === 'tv') { this.conns.forEach(c => { if (c && c.open) { try { c.send(msg); } catch (e) {} } }); return; } const c = this.conn; if (c && c.open) { try { c.send(msg); } catch (e) {} } },
  get connected() { return this.role === 'tv' ? this.conns.some(c => c && c.open) : !!(this.conn && this.conn.open); },
  destroyPeer() { clearTimeout(this.retryT); if (this.peer) { try { this.peer.destroy(); } catch (e) {} } this.peer = null; this.conn = null; this.conns = [null, null]; },
  leave() { this.wantReconnect = false; voice.stop(true); this.destroyPeer(); this.role = null; },
};
/* ------------------------------------------------------------------ voice: talk over the same connection as the game */
// Tap the mic to share it. The microphone travels over the WebRTC session PeerJS already made, phone to phone, so nothing
// is stored or relayed by a server. Either of you can turn yours on or off at any time; you hear your partner whenever theirs is on.
const voice = {
  stream: null, call: null, on: false, partnerOn: false, remoteStream: null,
  async toggle() {
    if (this.on) { this.stop(); toast('Your mic is off', 1600); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('This browser cannot share the microphone', 2600); return; }
    audio.session(true);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch (e) { audio.session(false); toast(e && e.name === 'NotAllowedError' ? 'Microphone permission was refused' : 'Could not open the microphone', 2800); return; }
    this.on = true; this.updateBtn(); net.send({ t: 'voice', on: true }); setTimeout(() => audio.wake(), 400);
    toast(net.connected ? 'Your mic is on' : 'Your mic is on. You can talk once you are connected', 2000);
    if (net.connected) this.place();
  },
  // the caller: send our stream; the other side answers with theirs if it has one
  place(retry = 0) {
    if (!this.on || !net.conn || !this.stream) return;
    const p = net.peer; if (!p || p.destroyed) return;
    // a call needs the matchmaking service for its handshake; if that link dropped, bring it back and try again shortly
    if (p.disconnected || !p.open) { try { p.reconnect(); } catch (e) {} if (retry < 8) setTimeout(() => this.place(retry + 1), 1500); return; }
    this.closeCall();
    let mc = null; try { mc = p.call(net.conn.peer, this.stream); } catch (e) {}
    if (!mc) { if (retry < 8) setTimeout(() => this.place(retry + 1), 1500); return; }
    this.attach(mc);
  },
  incoming(mc) {
    this.closeCall();
    try { mc.answer(this.stream || undefined); } catch (e) { return; }
    this.attach(mc);
  },
  attach(mc) {
    this.call = mc;
    mc.on('stream', s => { if (this.call !== mc) return; this.remoteStream = s; const a = $('voice-out'); a.srcObject = s; a.muted = false; this.play(); this.updateBtn(); });
    mc.on('close', () => { if (this.call === mc) { this.call = null; this.remoteStream = null; this.updateBtn(); } });
    mc.on('error', () => { if (this.call === mc) { this.call = null; this.remoteStream = null; this.updateBtn(); } });
  },
  // browsers may refuse to start audio without a tap; if so, start it on the next one
  play() { const a = $('voice-out'); a.play().catch(() => { const go = () => { a.play().catch(() => {}); }; document.addEventListener('pointerdown', go, { once: true }); }); },
  closeCall() { if (this.call) { try { this.call.close(); } catch (e) {} this.call = null; } this.remoteStream = null; const a = $('voice-out'); if (a.srcObject) a.srcObject = null; },
  // after a reconnect, whoever has a mic on calls again (the host first, the guest a moment later if nobody did)
  reconnected() {
    if (!this.on) return;
    setTimeout(() => { if (this.on && net.connected && (net.role === 'host' || !this.call)) this.place(); }, net.role === 'host' ? 300 : 1800);
  },
  stop(quiet) {
    if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
    const was = this.on; this.on = false; this.closeCall(); if (was) { audio.session(false); setTimeout(() => audio.wake(), 400); }
    if (was && !quiet) net.send({ t: 'voice', on: false });
    if (quiet) this.partnerOn = false;
    this.updateBtn();
  },
  updateBtn() { const b = $('btn-voice'); b.classList.toggle('on', this.on); b.classList.toggle('hear', !!this.remoteStream && this.partnerOn); b.textContent = this.on ? '🎙️' : '🎤'; b.setAttribute('aria-label', this.on ? 'Mic on. Tap to turn off' : 'Share microphone'); },
};
function friendlyError(err) {
  switch (err.type) {
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed': return 'Could not reach the matchmaking service. Check the connection and try again.';
    case 'browser-incompatible': return 'This browser cannot make direct connections. Try Safari or Chrome.';
    default: return 'Connection problem: ' + (err.type || err.message || 'unknown');
  }
}
function setConn(s) { $('conn-dot').className = s; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !net.role) return;
  try { if (net.peer && net.peer.disconnected && !net.peer.destroyed) net.peer.reconnect(); } catch (e) {}
  if (net.role === 'guest' && !net.connected) net.scheduleDial(500);
  requestWakeLock();
});

/* ------------------------------------------------------------------ game flow */
let state = null, remote = null, running = false, partnerPaused = false, guestInput = { x: 0, y: 0 }, armed = null, lastSaveJson = '', saveT = 0;
let lastFrame = 0, acc = 0, lastSnapSent = 0, lastInputSent = 0, lastInput = null, toastT = null, introShownFor = -1;
const screens = ['s-title', 's-howto', 's-host', 's-join', 's-menu', 's-wait', 's-end', 's-refit', 's-tv-start', 's-tv', 's-ctrl', 's-cut'];
let cut = null, cutAfter = null, freshStart = false;
let refitArmed = null;
function jettison(k) { if (isRemote()) net.send({ t: 'cmd', c: 'drop', k }); else if (state) dropGem(state, k); }
function openRefit() { refitArmed = null; show('s-refit'); hudCache = ''; stats.send('/refit'); }
function renderRefit(v) {
  if ($('s-refit').hidden || !v) return;
  const chip = (k, cls) => { const el = document.createElement('span'); el.className = 'chip' + (cls || ''); el.style.setProperty('--g', GEMS[k].col); el.innerHTML = `<i></i>${GEMS[k].name}`; return el; };
  document.querySelectorAll('#s-refit .rrow').forEach(row => {
    const sI = +row.dataset.s, g = v.gems && v.gems[sI], box = row.querySelector('.rchips'), what = row.querySelector('.rname small');
    box.innerHTML = ''; row.classList.toggle('fit', !!refitArmed);
    what.textContent = g ? (g.mix ? `${GEMS[g.k].name}${g.tier > 2 ? ' II' : ''}` : `${GEMS[g.k].name} ${['', 'I', 'II', 'III'][g.tier]}`) : '';
    if (!g) { const e = document.createElement('span'); e.className = 'empty'; e.textContent = 'nothing fitted'; box.appendChild(e); }
    else { const kinds = g.mix ? Object.keys(g.mix).flatMap(k => Array(g.mix[k]).fill(k)) : Array(g.tier).fill(g.k); kinds.forEach(k => { const c = chip(k); c.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); audio.ensure(); refitArmed = null; if (isRemote()) net.send({ t: 'cmd', c: 'unfit', k, s: sI }); else if (state) unfitGem(state, sI, k); hudCache = ''; }); box.appendChild(c); }); }
  });
  const hold = $('refit-hold'); hold.innerHTML = '';
  if (!(v.hold || []).length) { const e = document.createElement('span'); e.className = 'empty'; e.style.cssText = 'font-size:11px;color:var(--muted)'; e.textContent = 'empty'; hold.appendChild(e); }
  (v.hold || []).forEach((k, i) => { const c = chip(k, refitArmed && refitArmed.k === k && refitArmed.i === i ? ' armed' : ''); c.addEventListener('pointerdown', e => { e.preventDefault(); audio.ensure(); refitArmed = refitArmed && refitArmed.i === i ? null : { k, i }; hudCache = ''; }); hold.appendChild(c); });
  $('refit-hint').textContent = refitArmed ? `Tap a station to fit ${GEMS[refitArmed.k].name}, or jettison it` : (v.hold || []).length ? 'Tap a gem in the hold to pick it up' : '';
  $('btn-refit-drop').hidden = !refitArmed;
}
function howtoClosed() { if (mode === 'ctrl') net.send({ t: 'cmd', c: 'ready' }); if (!isRemote() && freshStart) { freshStart = false; setTimeout(() => { if (running && state) openCut('intro'); }, 0); } }

/* ------------------------------------------------------------------ the scenes between the seas: on the dock, at the nests. The host runs them; guests and controllers mirror the line and can tap it on */
function sceneFor(id) {
  if (id === 'intro') return SCENES.intro();
  if (id === 'nest1') return SCENES.nest1(state.log[0]);
  if (id === 'nest2') return SCENES.nest2(state.log[1], state.gems);
  if (id === 'theft') return SCENES.theft();
  if (id === 'nest4') return SCENES.nest4(state.log[3]);
  if (id === 'finale') return SCENES.finale(state.log);
  return null;
}
function openCut(id, after) {
  const sc = sceneFor(id); if (!sc || !sc.lines.length) { if (after) after(); return; }
  cut = { id, lines: sc.lines, place: sc.place, i: 0, shown: 0, remote: false }; cutAfter = after || null;
  cutRender(); show('s-cut');
}
function cutRender() {
  if (!cut) return; const [who] = cut.lines[cut.i], C = CAST[who] || CAST.keeper;
  $('cut-place').textContent = cut.place; $('cut-port').innerHTML = portraitSVG(who, 160); $('cut-nm').textContent = C.name; $('cut-nm').style.color = C.col; $('cut-tx').textContent = '';
  $('cut-dots').innerHTML = cut.lines.map((_, k) => `<i class="${k === cut.i ? 'on' : k < cut.i ? 'done' : ''}"></i>`).join('');
  cut.shown = 0; $('s-cut').classList.remove('done'); audio.talk(who);
}
function cutTick(dt) {
  if (!cut || $('s-cut').hidden) return; const text = cut.lines[cut.i][1];
  if (cut.shown < text.length) { cut.shown = Math.min(text.length, cut.shown + dt * 52); $('cut-tx').textContent = text.slice(0, Math.floor(cut.shown)); if (cut.shown >= text.length) $('s-cut').classList.add('done'); }
}
function cutAdvance() {
  if (!cut || cut.remote) return; const text = cut.lines[cut.i][1];
  if (cut.shown < text.length) { cut.shown = text.length; $('cut-tx').textContent = text; $('s-cut').classList.add('done'); return; }
  cut.i++; if (cut.i >= cut.lines.length) closeCut(); else cutRender();
}
function closeCut(skipped) { if (cut && !cut.remote) stats.send(`/scene/${cut.id}/${skipped ? 'skip' : 'read'}`); cut = null; if (!$('s-cut').hidden) hideScreens(); const f = cutAfter; cutAfter = null; if (f) f(); }
function cutTap() { if (!cut) return; if (cut.remote) net.send({ t: 'cmd', c: 'cutnext' }); else cutAdvance(); }
function cutRemote(cu) {
  if (!cu) { if (cut && cut.remote) { cut = null; if (!$('s-cut').hidden) hideScreens(); } return; }
  if (!$('s-howto').hidden) return;   // finish reading first; the scene waits on the host
  const [id, i, who, text, place, n] = cu;
  if (!cut || !cut.remote || cut.id !== id || cut.i !== i) { cut = { id, lines: Array.from({ length: n }, (_, k) => k === i ? [who, text] : ['keeper', '']), place, i, shown: 0, remote: true }; cutRender(); }
  if ($('s-cut').hidden) show('s-cut');
}
function show(id) { const wasHowto = !$('s-howto').hidden; screens.forEach(s => { $(s).hidden = s !== id; }); if (wasHowto && id !== 's-howto') howtoClosed(); if (id === 's-howto' && typeof howto !== 'undefined') howto.reset(); document.body.classList.add('screen-open'); document.body.classList.toggle('screen-refit', id === 's-refit'); MUSIC.duck(running && (id === 's-menu' || id === 's-refit' || id === 's-wait')); }
function hideScreens() { const wasHowto = !$('s-howto').hidden; screens.forEach(s => { $(s).hidden = true; }); if (wasHowto) howtoClosed(); document.body.classList.remove('screen-open', 'screen-refit'); MUSIC.duck(false); }
// asides: a line of subtitle in the corner, no box, nothing to tap, never in the way
const sub = { q: [], cur: null, t: 0 };
function subSay(id) { if (SCRIPT[id]) sub.q.push({ id, at: performance.now() }); }
function subTick(dt) {
  const el = $('sub');
  if (talk.id) { if (sub.cur) { sub.cur = null; el.classList.remove('show'); } return; }   // a conversation has the floor
  if (sub.cur) { sub.t -= dt; if (sub.t <= 0) { sub.cur = null; el.classList.remove('show'); sub.t = .35; } return; }
  if (sub.t > 0) { sub.t -= dt; return; }
  if (!sub.q.length) return;
  // a line that waited too long behind others is stale: skip it
  let nx = sub.q.shift(); while (nx && performance.now() - nx.at > 9000 && sub.q.length) nx = sub.q.shift();
  const [who, text] = SCRIPT[nx.id], W = WHO[who];
  sub.cur = nx.id; sub.t = 2.6 + text.length * .055;
  el.querySelector('.who').innerHTML = portraitSVG(who, 44); el.querySelector('.nm').textContent = W.name; el.querySelector('.nm').style.color = W.col; el.querySelector('.tx').textContent = text; el.classList.add('show'); audio.talk(who);
}
// conversations: the host holds the game on a line (view.talk) until either of you taps it on
const talk = { id: null, shown: 0, at: 0 };
function talkTick(v, dt) {
  const id = (v && v.talk) || null, el = $('dlg');
  if (id !== talk.id) {
    talk.id = id; talk.shown = 0; talk.at = performance.now(); el.classList.remove('done');
    $('stage').classList.toggle('talking', !!id); el.classList.toggle('show', !!id);
    if (id) { const [who] = SCRIPT[id], W = WHO[who]; el.querySelector('.who').innerHTML = portraitSVG(who, 64); el.querySelector('.nm').textContent = W.name; el.querySelector('.nm').style.color = W.col; el.querySelector('.tx').textContent = ''; audio.talk(who); bossCard = phaseCard = null; }
  }
  if (!id) return;
  const text = SCRIPT[id][1];
  if (talk.shown < text.length) { talk.shown = Math.min(text.length, talk.shown + dt * 60); el.querySelector('.tx').textContent = text.slice(0, Math.floor(talk.shown)); if (talk.shown >= text.length) el.classList.add('done'); }
}
function talkTap() {
  if (!talk.id || performance.now() - talk.at < 320) return false;   // a thumb that was already coming down does not skip a line unread
  const text = SCRIPT[talk.id][1];
  if (talk.shown < text.length) { talk.shown = text.length; $('dlg').querySelector('.tx').textContent = text; $('dlg').classList.add('done'); return true; }
  if (isRemote()) { net.send({ t: 'cmd', c: 'talk', id: talk.id }); talk.at = performance.now(); } else if (state) sceneNext(state, talk.id);
  return true;
}
function talkSkip() {
  if (!talk.id || performance.now() - talk.at < 320) return;
  if (isRemote()) { net.send({ t: 'cmd', c: 'talkskip', id: talk.id }); talk.at = performance.now(); } else if (state) sceneSkip(state, talk.id);
}
function dlgReset() { sub.q.length = 0; sub.cur = null; sub.t = 0; $('sub').classList.remove('show'); talk.id = null; $('dlg').classList.remove('show', 'done'); $('stage').classList.remove('talking'); }
function toast(text, ms = 2200) { const el = $('toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); }
function showIntro(idx) {
  if (introShownFor === idx) return; introShownFor = idx;
  const el = $('intro'); el.querySelector('.n').textContent = LEVELS[idx].act || `World ${idx + 1} of ${LEVELS.length}`; el.querySelector('.t').textContent = LEVELS[idx].name; el.querySelector('.h').textContent = LEVELS[idx].hint;
  el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 5200);
}
let wakeLock = null;
async function requestWakeLock() { try { if ('wakeLock' in navigator && running && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) {} }

function applyCrewColors() { document.documentElement.style.setProperty('--me', CREW_COLORS[me]); document.documentElement.style.setProperty('--partner', CREW_COLORS[1 - me]); }
let hudCache = '', wallToastShown = false;
function updateHud(v) {
  if (!v || !v.lv) return;
  const got = v.ff.filter(f => f.st === 1).length;
  const key = `${v.idx}|${got}|${v.ff.length}|${v.ship.light}|${v.crew.map(c => c.st + ':' + (c.travel > 0 ? 1 : 0)).join(',')}|${(v.hold || []).join(',')}|${(v.gems || []).map(g => g ? g.k + g.tier + (g.mix ? JSON.stringify(g.mix) : '') : '-').join(',')}|${armed}|${$('s-refit').hidden ? 0 : 1}`;
  if (key === hudCache) return; hudCache = key;
  renderRefit(v);
  if (armed && !(v.hold || []).includes(armed)) armed = null;
  const hold = $('hold'); hold.classList.toggle('on', !!(v.hold && v.hold.length));
  hold.querySelectorAll('.gem,.hint,.drop').forEach(el => el.remove());
  (v.hold || []).forEach((k, i) => {
    const el = document.createElement('div'); el.className = 'gem' + (armed === k && v.hold.indexOf(k) === i ? ' armed' : ''); el.style.setProperty('--g', GEMS[k].col); el.title = GEMS[k].name;
    el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2l8.7 5v10L12 22l-8.7-5V7z"/></svg>';
    el.addEventListener('pointerdown', e => { e.preventDefault(); audio.ensure(); armed = armed === k ? null : k; hudCache = ''; });
    hold.appendChild(el);
  });
  if (armed) {
    const h = document.createElement('div'); h.className = 'hint'; h.textContent = `Tap a station to fit ${GEMS[armed].name}`; hold.appendChild(h);
    const x = document.createElement('button'); x.className = 'drop'; x.textContent = '✕'; x.title = 'Jettison'; x.setAttribute('aria-label', 'Jettison this gem');
    x.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); audio.ensure(); jettison(armed); armed = null; hudCache = ''; }); hold.appendChild(x);
  }
  $('hud-level').querySelector('.name').textContent = `${v.idx + 1} · ${v.lv.name}`;
  $('hud-ff').textContent = `✦ ${got}/${v.ff.length}`;
  const pips = $('pips'); if (pips.children.length !== LIGHT_MAX) { pips.innerHTML = ''; for (let i = 0; i < LIGHT_MAX; i++) { const d = document.createElement('span'); d.className = 'pip'; pips.appendChild(d); } }
  [...pips.children].forEach((p, i) => p.classList.toggle('on', i < v.ship.light));
  document.querySelectorAll('.st').forEach(b => {
    const st = +b.dataset.st; const mine = v.crew[me] && v.crew[me].st === st, partner = v.crew[1 - me] && v.crew[1 - me].st === st;
    b.classList.toggle('mine', mine); b.classList.toggle('partner', partner); b.classList.toggle('travel', mine && v.crew[me].travel > 0);
    b.classList.toggle('fit', !!armed);
    const gm = v.gems && v.gems[st], dot = b.querySelector('.gemdot');
    if (dot) { dot.classList.toggle('on', !!gm); if (gm) { dot.style.setProperty('--g', GEMS[gm.k].col); dot.dataset.t = gm.mix ? GEMS[gm.k].name + (gm.tier > 2 ? ' II' : '') : gm.tier > 1 ? '×' + gm.tier : ''; } }
  });
}

let slot = 0;
try { slot = clamp(parseInt(localStorage.getItem('ls-slot') || '0', 10) || 0, 0, SLOTS - 1); const legacy = localStorage.getItem(SAVE_KEY); if (legacy) { if (!localStorage.getItem(SAVE_KEY + '-0')) localStorage.setItem(SAVE_KEY + '-0', legacy); localStorage.removeItem(SAVE_KEY); } } catch (e) {}
function slotKey(i) { return `${SAVE_KEY}-${i === undefined ? slot : i}`; }
function loadSave(i) { try { const d = JSON.parse(localStorage.getItem(slotKey(i)) || 'null'); if (d && d.gems) d.gems.forEach(g => { if (g && g.k === 'napalm') g.k = 'phoenix'; }); return d && typeof d.idx === 'number' && d.idx < LEVELS.length ? d : null; } catch (e) { return null; } }
function writeSave(d, i) { try { if (d) localStorage.setItem(slotKey(i), typeof d === 'string' ? d : JSON.stringify(d)); else localStorage.removeItem(slotKey(i)); } catch (e) {} refreshSaveRow(); }
function selectSlot(i) { slot = clamp(i, 0, SLOTS - 1); try { localStorage.setItem('ls-slot', String(slot)); } catch (e) {} refreshSaveRow(); }
function ago(t) { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; }
function saveData(st) {
  return { idx: st.idx, lay: LAYOUT, gems: st.gems, hold: st.hold, log: st.log, cps: st.cps.map(b => b ? 1 : 0), ff: st.ff.map(f => f.st === 1 ? 1 : 0), waves: st.waves.map(b => b ? 1 : 0), beacon: st.beacon, latch: st.latch, doorOpen: st.doorOpen, gemTaken: st.gemTaken.map(b => b ? 1 : 0), cages: st.cages.map(c => c.open ? 1 : 0), fog: fog.idx === st.idx ? fogPack() : undefined, when: Date.now() };
}
function persistSave(force) {
  if (!state || state.phase === 'end') return;
  const d = saveData(state), j = JSON.stringify(d);
  if (j === lastSaveJson && !force) return; lastSaveJson = j;
  writeSave(j); if (mode === 'host') net.send({ t: 'save', d: j });
}
let clearArmed = -1;
function refreshSaveRow() {
  const box = $('slots'); box.innerHTML = '';
  for (let i = 0; i < SLOTS; i++) {
    const sv = loadSave(i), el = document.createElement('div'); el.className = 'slot' + (i === slot ? ' sel' : '');
    const got = sv ? (sv.ff || []).filter(Boolean).length : 0, gems = sv ? (sv.gems || []).filter(Boolean).length + (sv.hold || []).length : 0;
    const lg = sv ? logLine(sv.log) : '';
    el.innerHTML = `<span class="n">${i + 1}</span><div class="d">${sv ? `Sea ${sv.idx + 1} · ${LEVELS[sv.idx].name}` : 'New game'}<small>${sv ? `${got ? `${got} firefl${got === 1 ? 'y' : 'ies'} · ` : ''}${gems ? `${gems} gem${gems === 1 ? '' : 's'} · ` : ''}${sv.when ? ago(sv.when) : 'saved'}` : 'empty slot — starts at the Shallows'}</small>${lg ? `<small class="log">${lg}</small>` : ''}</div>${sv ? `<button class="x${clearArmed === i ? ' sure' : ''}" data-i="${i}">${clearArmed === i ? 'Sure?' : 'Clear'}</button>` : ''}`;
    el.addEventListener('click', e => { const x = e.target.closest('.x'); if (x) { e.stopPropagation(); if (clearArmed === i) { clearArmed = -1; writeSave(null, i); } else { clearArmed = i; refreshSaveRow(); } return; } clearArmed = -1; selectSlot(i); });
    box.appendChild(el);
  }
}
function startGame(asMode) {
  mode = asMode; me = asMode === 'guest' ? 1 : asMode === 'ctrl' ? ctrlMe : 0; applyCrewColors(); stats.send('/play/' + asMode);
  document.body.classList.toggle('ctrl', mode === 'ctrl');
  hideScreens(); $('hud').hidden = false; $('stations').classList.add('on'); mini.classList.toggle('on', mode !== 'ctrl'); $('btn-voice').hidden = mode === 'solo' || mode === 'tv' || mode === 'ctrl'; voice.updateBtn();
  particles.length = 0; rings.length = 0; flies.length = 0; hitStop = 0; zoom = 1; kick = 0; bossCard = phaseCard = null; cam.init = false; hudCache = ''; introShownFor = -1; armed = null; lastSaveJson = ''; saveT = 0; fog.idx = -1; fog.pending = null;
  if (!isRemote()) {
    const sv = loadSave();
    state = sv ? newState(sv.idx, null, { gems: sv.gems, hold: sv.hold, resume: sv, log: sv.log }) : newState(0);
    fog.pending = sv && sv.fog ? sv.fog : null;
    if (mode === 'solo' || (mode === 'tv' && !net.has(1))) { state.crew[1].st = -1; copilot.reset(); copilotTip = mode === 'solo'; }
    freshStart = !sv; showIntro(state.idx); if (!sv) writeSave(null); persistSave(true); stats.send(sv ? `/sea-${state.idx + 1}/resume` : '/sea-1/start');
  }
  else remote = { snaps: [], lv: null, idx: -1 };
  running = true; lastFrame = performance.now(); acc = 0;
  resize(); requestWakeLock();
  if (mode === 'solo') setConn('ok');
  requestAnimationFrame(frame);
}
function finishEnd() { state.phase = 'end'; $('end-log').textContent = logLine(state.log); show('s-end'); writeSave(null); if (mode === 'host') net.send({ t: 'save', d: null }); }
function loadLevel(idx) {
  const prev = state.phase;
  if (idx >= LEVELS.length) { if (prev === 'victory') { state.phase = 'finale'; openCut('finale', finishEnd); } else finishEnd(); return; }
  const crew = state.crew.map(c => ({ st: c.st, travel: 0 }));
  state = newState(idx, crew, { gems: state.gems, hold: state.hold, log: state.log }); cam.init = false; showIntro(idx); stats.send(`/sea-${idx + 1}/start`); copilot.reset(); dlgReset(); state.events.push({ e: 'level', idx }); armed = null; persistSave(true);
  // a scene first, when there is one: the nest after a sea, the drift after the theft, the dock on a fresh start. Then the refit
  const scene = prev === 'complete' ? { 1: 'nest1', 2: 'nest2', 4: 'nest4' }[idx] : prev === 'theft' ? 'theft' : prev === 'end' ? 'intro' : null;
  const refit = () => { if (idx > 0 && (state.gems.some(Boolean) || state.hold.length)) setTimeout(() => { if (running && state && state.idx === idx && $('s-menu').hidden && $('s-howto').hidden && $('s-wait').hidden && $('s-cut').hidden) openRefit(); }, scene ? 400 : 1200); };
  if (scene) openCut(scene, refit); else refit();
}
function teardown() {
  running = false; mode = null; state = null; remote = null; partnerPaused = false; touch.active = false; armed = null;
  $('hud').hidden = true; $('stations').classList.remove('on'); mini.classList.remove('on'); $('hold').classList.remove('on'); $('intro').classList.remove('show'); $('toast').classList.remove('show');
  document.body.classList.remove('ctrl');
}
function endGame() {
  if (net.role === 'tv') { tvLobby(); return; }
  teardown(); net.leave(); setConn(''); refreshSaveRow();
  if (audio.quiet) { audio.quiet = false; audio.init(); MUSIC.setMute(audio.muted); }
  if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
  show('s-title');
}

/* ------------------------------------------------------------------ TV: the big screen runs the sea, the phones steer */
function tvBegin() {
  if (net.role === 'tv') return;
  audio.ensure(); try { const el = document.documentElement; if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); } catch (e) {}
  show('s-tv'); net.host(true);
}
function joinLink() { return location.origin + location.pathname.replace(/[^/]*$/, '') + '?join=' + net.code; }
function tvLobbyRender() {
  if (net.role !== 'tv') return;
  const code = net.code || '····'; $('tv-code').textContent = code;
  const link = joinLink(); $('tv-url').textContent = link.replace(/^https?:\/\//, '').replace(/\?.*$/, '');
  if ($('tv-qr').dataset.code !== code && typeof qrcode === 'function') { try { const q = qrcode(0, 'M'); q.addData(link); q.make(); $('tv-qr').innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); $('tv-qr').dataset.code = code; } catch (e) {} }
  [0, 1].forEach(i => { const el = $('tvp' + i); el.classList.toggle('on', net.has(i)); el.querySelector('span').textContent = net.has(i) ? 'aboard ✦' : 'waiting…'; });
  const sv = loadSave(); $('tv-save').textContent = sv ? `Continuing from Sea ${sv.idx + 1} · ${LEVELS[sv.idx].name}` : 'A new journey, from the Shallows';
  $('tv-hint').textContent = !net.has(0) ? 'Scan the code with a phone camera, or open the address and tap Join with a code.' : net.has(1) ? 'Both aboard. Tap Set sail on a phone.' : 'One aboard. Set sail with a copilot, or wait for the second phone.';
}
function lobbyMsg() { return { t: 'lobby', slot, players: [net.has(0), net.has(1)], slots: Array.from({ length: SLOTS }, (_, i) => { const sv = loadSave(i); return sv ? { idx: sv.idx, ff: (sv.ff || []).filter(Boolean).length, gems: (sv.gems || []).filter(Boolean).length + (sv.hold || []).length, when: sv.when || 0, lg: logLine(sv.log) } : null; }) }; }
function sendLobby() { if (net.role === 'tv' && !running) net.send(lobbyMsg()); }
function tvStart() { if (running || !net.has(0)) return; ctl.in = [null, null]; ctl.ready = [false, false]; ctl.paused = [false, false]; ctl.holdKey = null; startGame('tv'); net.send({ t: 'go' }); if (freshStart) { freshStart = false; openCut('intro'); } }
function tvLobby() { teardown(); ctl.holdKey = null; ctl.hold = false; refreshSaveRow(); show('s-tv'); tvLobbyRender(); net.send(lobbyMsg()); }
function onCtrlConnected(i) {
  net.sendTo(i, { t: 'hello', v: 2, tv: true, p: i, go: running });
  if (running) { ctl.ready[i] = true; ctl.paused[i] = false; ctl.in[i] = null; if (i === 1) toast('Player 2 is aboard', 2200); }
  else { tvLobbyRender(); sendLobby(); }
}
function onCtrlDisconnected(i) {
  ctl.in[i] = null; ctl.ready[i] = false; ctl.paused[i] = false;
  if (running) { if (i === 1) { copilot.reset(); toast('Player 2 left. The copilot has their station', 2600); } }
  else { tvLobbyRender(); sendLobby(); }
}
// what the TV is waiting on, if anything: shown on the big screen, and the sea holds still meanwhile
function tvSync() {
  let title = '', sub = '', code = false;
  if (state && state.phase === 'end') { ctl.hold = false; return; }
  if (!net.has(0)) { title = 'Player 1\u2019s light flickered\u2026'; sub = 'Open Lantern Ship on a phone and join with the code'; code = true; }
  else {
    const reading = [0, 1].filter(i => net.has(i) && !ctl.ready[i]), paused = [0, 1].filter(i => net.has(i) && ctl.paused[i]);
    if (reading.length) { title = 'Reading how to play\u2026'; sub = `Waiting for ${reading.map(i => 'Player ' + (i + 1)).join(' and ')}`; }
    else if (paused.length) { title = 'Paused'; sub = `Player ${paused[0] + 1} opened the menu`; }
  }
  ctl.hold = !!title;
  const key = title + '|' + sub; if (key === ctl.holdKey) return; ctl.holdKey = key;
  if (title) { $('wait-title').textContent = title; $('wait-sub').textContent = sub; $('wait-code').style.display = code ? '' : 'none'; show('s-wait'); }
  else if (!$('s-wait').hidden) hideScreens();
}
// the phone side: a controller for one player
function ctrlHello(d) {
  ctrlMe = d.p | 0; audio.quiet = true; audio.muted = true; MUSIC.setMute(true);
  if (running) { if (mode === 'ctrl') { me = ctrlMe; applyCrewColors(); hudCache = ''; } return; }
  me = ctrlMe; applyCrewColors(); document.body.classList.add('ctrl');
  if (d.go) { startGame('ctrl'); show('s-howto'); } else show('s-ctrl');
}
function ctrlLobbyRender(d) {
  if (!d) return; ctrlLobby = d;
  $('ctrl-badge').textContent = `Player ${me + 1}`; $('ctrl-badge').style.setProperty('--c', CREW_COLORS[me]);
  const other = 1 - me; $('ctrl-partner').textContent = d.players[other] ? `Player ${other + 1} is aboard ✦` : `Player ${other + 1} hasn\u2019t joined yet. They can scan the TV, or join with the code.`;
  $('btn-ctrl-start').textContent = d.players[0] && d.players[1] ? 'Set sail together' : 'Set sail with a copilot';
  const box = $('ctrl-slots'); box.innerHTML = '';
  d.slots.forEach((sv, i) => {
    const el = document.createElement('div'); el.className = 'slot' + (i === d.slot ? ' sel' : '');
    el.innerHTML = `<span class="n">${i + 1}</span><div class="d">${sv ? `Sea ${sv.idx + 1} · ${LEVELS[sv.idx].name}` : 'New journey'}<small>${sv ? `${sv.ff ? `${sv.ff} firefl${sv.ff === 1 ? 'y' : 'ies'} · ` : ''}${sv.gems ? `${sv.gems} gem${sv.gems === 1 ? '' : 's'} · ` : ''}${sv.when ? ago(sv.when) : 'saved'}` : 'empty slot — starts at the Shallows'}</small>${sv && sv.lg ? `<small class="log">${sv.lg}</small>` : ''}</div>${sv ? `<button class="x${ctrlClear === i ? ' sure' : ''}" data-i="${i}">${ctrlClear === i ? 'Sure?' : 'Clear'}</button>` : ''}`;
    el.addEventListener('click', e => { const x = e.target.closest('.x'); if (x) { e.stopPropagation(); if (ctrlClear === i) { ctrlClear = -1; net.send({ t: 'cmd', c: 'clear', i }); } else { ctrlClear = i; ctrlLobbyRender(ctrlLobby); } return; } ctrlClear = -1; net.send({ t: 'cmd', c: 'slot', i }); });
    box.appendChild(el);
  });
}
function ctrlToLobby(d) { teardown(); document.body.classList.add('ctrl'); show('s-ctrl'); ctrlLobbyRender(d); }
function setStation(i, s) {
  if (!state) return;
  const cm = state.crew[i]; if (!cm || cm.st === s || s < 0 || s > 3) return;
  if (state.crew.some((o, j) => j !== i && o.st === s)) return;
  cm.from = cm.st; cm.st = s; cm.travel = WALK_T; if (state.stats) state.stats.swaps++;
}
function requestStation(s) {
  if (!running) return; audio.ensure();
  if (armed) { const k = armed; armed = null; hudCache = ''; if (isRemote()) net.send({ t: 'cmd', c: 'fit', k, s }); else fitGem(state, k, s); return; }
  if (isRemote()) net.send({ t: 'cmd', c: 'st', s }); else { if ((mode === 'solo' || (mode === 'tv' && !net.has(1))) && state && state.crew[1].st === s) { state.crew[1].st = -1; copilot.think = .6; } setStation(me, s); }
}

const BUZZ = { hurt: [60, 40, 60], wallhit: 50, dash: 18, firefly: 12, heart: [20, 30, 20], gem: 25, fit: 20, boss: [40, 60, 40, 60, 80], nest: [20, 40, 20], complete: [30, 30, 30, 30, 80] };
function handleEvents(evs) {
  if (mode === 'ctrl') evs.forEach(ev => { const b = BUZZ[ev.e]; if (b) buzz(b); });
  evs.forEach(ev => {
    statsEvent(ev);
    switch (ev.e) {
      case 'shoot': audio.shoot(); break;
      case 'spark': spawnParticles(ev.x, ev.y, '#ffe9a8', 5, 90, 1.6, .5); break;
      case 'pop': audio.pop(ev.big); spawnParticles(ev.x, ev.y, '#c496ff', ev.big ? 40 : 14, ev.big ? 160 : 90, ev.big ? 3 : 2, ev.big ? 1.4 : .8); ring(ev.x, ev.y, 6, ev.big ? 90 : 36, ev.big ? .5 : .3, ev.big ? '#e6d2ff' : 'rgba(196,150,255,.8)', ev.big ? 3.5 : 2); if (ev.big) hitStop = Math.max(hitStop, .06); break;
      case 'block': audio.block(); spawnParticles(ev.x, ev.y, '#c9fffa', 10, 120, 1.8, .5); break;
      case 'hurt': audio.hurt(); hitStop = Math.max(hitStop, .08); kick = .14; if (ev.x !== undefined) ring(ev.x, ev.y, SHIP_R, SHIP_R + 70, .4, 'rgba(255,120,140,.9)', 3); break;
      case 'bump': audio.bump(); break;
      case 'firefly': audio.firefly(ev.n); spawnParticles(ev.x, ev.y, '#d8ff7a', 12, 60, 1.6, .9); ring(ev.x, ev.y, 4, 46, .5, 'rgba(216,255,122,.9)', 2); { const el = $('hud-ff'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } break;
      case 'checkpoint': audio.checkpoint(); toast('✦ Crystal lit — you’ll return here'); spawnParticles(ev.x, ev.y, '#8ad7ff', 24, 110, 2, 1.2); break;
      case 'beacon': audio.beacon(); toast('Beacon charged'); spawnParticles(ev.x, ev.y, '#ffd27a', 30, 130, 2.2, 1.3); break;
      case 'door': audio.door(); toast(`Door ${ev.g.toUpperCase()} is open — check the map`, 3200); break;
      case 'nest': audio.nest(); toast('The nest is open. Fly home!', 3000); break;
      case 'dark': audio.dark(); MUSIC.stinger('dark'); toast(ev.ring ? 'The roots threw you out. The guardian is whole again.' : 'The lantern went dark… back to the last crystal', 3200); break;
      case 'complete': audio.complete(); break;
      case 'wave': audio.wave(); if (ev.type === 'b') toast('Hunters! They dive where the shield isn’t', 2600); else if (ev.type === 'm') toast('Magpies — guard the fireflies', 2600); break;
      case 'boss': audio.boss(); MUSIC.stinger('boss'); bossCard = { t: performance.now(), variant: ev.variant }; hitStop = Math.max(hitStop, .12); break;
      case 'phase': audio.rear(); audio.boss(); phaseCard = { t: performance.now(), variant: ev.variant, p: ev.p }; hitStop = Math.max(hitStop, .22); kick = .12; ring(ev.x, ev.y, 30, 260, .7, 'rgba(230,200,255,.9)', 4); break;
      case 'bossdead': if (ev.variant === 'mother') MUSIC.stinger('theft'); if (ev.variant === 'dark2') MUSIC.stinger('victory'); if (ev.variant !== 'mother' && ev.variant !== 'dark2') toast((BOSS_DEF[ev.variant] || BOSS_DEF.dark).name.replace(/^the /, 'The ') + ' is gone ✦', 3000); else audio.boss(); break;
      case 'bossflee': audio.boss(); toast('It flees… and your light comes back', 3200); break;
      case 'theftblow': audio.dark(); break;
      case 'maw': audio.spit(); break;
      case 'heart': audio.nest(); spawnParticles(ev.x, ev.y, '#ffffff', 30, 120, 2.4, 1.2); break;
      case 'say': subSay(ev.id); break;
      case 'spit': audio.spit(); break;
      case 'dive': audio.dive(); break;
      case 'lunge': audio.lunge(); spawnParticles(ev.x, ev.y, '#c496ff', 10, 120, 2, .6); break;
      case 'steal': audio.steal(); toast('A magpie took a firefly! Shoot it to get it back', 2800); break;
      case 'regen': audio.regen(); break;
      case 'feed': audio.regen(); spawnParticles(ev.x, ev.y, '#ffb46a', 16, 110, 2, .9); if (!feedToasted) { feedToasted = true; toast('The Phoenix fed the lantern', 2200); } break;
      case 'toast': toast(ev.m); break;
      case 'gem': audio.gem(); toast(`${GEMS[ev.k].name} gem in the hold — tap it, then a station`, 3000); spawnParticles(ev.x, ev.y, GEMS[ev.k].col, 18, 90, 2, 1); break;
      case 'fit':
        audio.fit(ev.tier); spawnParticles(ev.x, ev.y, GEMS[ev.k].col, 24, 120, 2, 1);
        if (ev.combo) { const c = COMBOS[ev.k], [p1, p2] = c.pair.split('+'); audio.combo(); toast(`${GEMS[p1].name} + ${GEMS[p2].name}: the ${c.name}${ev.tier > 2 ? ' II' : ''} on the ${STATIONS[ev.s].toLowerCase()} — ${c.desc}`, 5200); }
        else toast(`${GEMS[ev.k].name} ${['', 'I', 'II', 'III'][ev.tier]} fitted to the ${STATIONS[ev.s].toLowerCase()}` + (ev.s === 0 && HELM_FEEL[ev.k] ? ' — ' + HELM_FEEL[ev.k] : ''), ev.s === 0 ? 4800 : 2600);
        break;
      case 'ignite': audio.ignite(); spawnParticles(ev.x, ev.y, '#ff9a3c', 10, 90, 2.2, .6); break;
      case 'slag': audio.ignite(); spawnParticles(ev.x, ev.y, '#ff6a30', 10, 80, 2, .6); break;
      case 'web': audio.web(); spawnParticles(ev.x, ev.y, '#c8f5de', 8, 60, 1.6, .6); break;
      case 'torch': audio.torch(); spawnParticles(ev.x, ev.y, '#ffe08a', 14, 70, 2, .9); break;
      case 'lantern': audio.torch(); toast('Lantern lit — the shadows will go for it', 2200); break;
      case 'flareburst': audio.crack(); break;
      case 'bite': audio.spike(); spawnParticles(ev.x, ev.y, '#b8f0c8', 8, 110, 1.8, .5); break;
      case 'spitfire': audio.spike(); spawnParticles(ev.x, ev.y, '#ffc46a', 12, 100, 2, .6); break;
      case 'dash': audio.dash(); if (ev.x !== undefined) ring(ev.x, ev.y, 10, 60, .35, 'rgba(255,200,120,.8)', 2.5); break;
      case 'trail': spawnParticles(ev.x, ev.y, '#ff9a3c', 3, 60, 2.5, .5); break;
      case 'burst': audio.burst(); spawnParticles(ev.x, ev.y, '#ffb060', 22, 170, 2.5, .7); break;
      case 'glob': spawnParticles(ev.x, ev.y, '#8dff6a', 10, 100, 2, .6); break;
      case 'chunk': audio.chunk(); spawnParticles(ev.x, ev.y, '#d6dcea', 8, 110, 1.8, .5); break;
      case 'spike': audio.spike(); spawnParticles(ev.x, ev.y, '#ffffff', 10, 160, 1.6, .4); break;
      case 'mirror': audio.block(); spawnParticles(ev.x, ev.y, '#ffd9a8', 8, 100, 1.8, .5); break;
      case 'ember': spawnParticles(ev.x, ev.y, '#ff9a3c', 1, 40, 2, .5); break;
      case 'grab': audio.grab(); break;
      case 'clank': audio.clank(); spawnParticles(ev.x, ev.y, '#d6dcea', 4, 80, 1.4, .4); break;
      case 'cage': audio.cage(); toast('The cage is open — mind its guards', 2800); spawnParticles(ev.x, ev.y, '#d6dcea', 20, 120, 2, .9); break;
      case 'moss': audio.regen(); audio.firefly(3); toast('Glow moss: +1 light', 1600); spawnParticles(ev.x, ev.y, '#d8ff7a', 14, 70, 2, .9); break;
      case 'beep': audio.beep(); toast('Something is ticking… shoot it, or fly', 2800); break;
      case 'bloom': audio.boss(); toast('It bloomed — get out of the dark', 2600); break;
      case 'crack': audio.crack(); toast('Its armour cracked — shoot it now!', 2600); spawnParticles(ev.x, ev.y, '#ff9ac0', 24, 150, 2.2, .9); ring(ev.x, ev.y, 20, 120, .5, '#ffd3e4', 3); hitStop = Math.max(hitStop, .14); break;
      case 'expose': audio.crack(); toast('The Big Dark reels — hit it!', 2600); spawnParticles(ev.x, ev.y, '#ff9ac0', 30, 170, 2.5, 1); ring(ev.x, ev.y, 30, 150, .55, '#ffd3e4', 3); hitStop = Math.max(hitStop, .14); break;
      case 'rear': audio.rear(); break;
      case 'burrow': audio.tone(70, .7, 'sawtooth', .05, 0, 42); audio.noise(.6, .05, 180); spawnParticles(ev.x, ev.y, '#8a6a44', 16, 110, 3, .7); toast('He has gone under. Keep moving!', 2200); break;
      case 'rumble': audio.tone(55, .6, 'sawtooth', .06, 0, 90); buzz([20, 40, 20, 40, 20]); break;
      case 'erupt': audio.pop(true); audio.noise(.5, .08, 260); spawnParticles(ev.x, ev.y, '#8a6a44', 30, 230, 3.4, .9); ring(ev.x, ev.y, 30, 150, .5, 'rgba(214,186,124,.9)', 4); hitStop = Math.max(hitStop, .08); break;
      case 'blink': audio.dive(); ring(ev.x, ev.y, 110, 20, .45, 'rgba(196,150,255,.8)', 3); spawnParticles(ev.x, ev.y, '#c496ff', 14, 90, 2, .6); break;
      case 'rising': audio.boss(); toast('Something stirs at the nest. Fly in when you are ready.', 3600); break;
      case 'gate': audio.maw(); toast('The roots close. Face the guardian.', 3000); ring(ev.x, ev.y, 520, 560, .8, 'rgba(196,150,255,.7)', 6); break;
      case 'heart': audio.nest(); MUSIC.stinger('victory'); phaseCard = { t: performance.now(), variant: 'dark2', p: 'heart' }; hitStop = Math.max(hitStop, .25); ring(ev.x, ev.y, 40, 520, 1.4, 'rgba(255,224,170,.9)', 4); break;
      case 'maw': audio.maw(); toast('The siphon is open — hit it while it drags you', 2600); break;
      case 'husk': toast('It left a husk… it will wake again', 2200); break;
      case 'wake': audio.rear(); break;
      case 'doorshut': audio.door(); toast('The gate closed. Light its beacon and be quick', 2400); break;
      case 'doorlatch': audio.checkpoint(); toast('Through! That gate stays open now', 2600); break;
      case 'eat': audio.eat(); spawnParticles(ev.x, ev.y, '#8dff6a', 20, 90, 2.5, .9); break;
      case 'wallhit': audio.hurt(); audio.clank(); spawnParticles(ev.x, ev.y, '#8a7fcf', 14, 120, 2, .6); hitStop = Math.max(hitStop, .06); kick = .1; if (!wallToastShown) { wallToastShown = true; toast('Hitting rock that hard costs a light — ease off near walls', 3000); } break;
      case 'unfit': audio.fit(1); break;
      case 'drop': audio.pop(false); toast(`${GEMS[ev.k] ? GEMS[ev.k].name : ''} gem jettisoned`, 2000); break;
    }
  });
}
function setPartnerPaused(on, why) {
  partnerPaused = on; if (!running) return;
  // why: 3 = the other player is still reading how to play, 4 = the TV is waiting for Player 1 to come back
  if (on) { $('wait-title').textContent = why === 4 ? 'Player 1\u2019s light flickered\u2026' : why === 3 ? 'Waiting for your partner\u2026' : 'Your partner paused the game'; $('wait-sub').textContent = why === 4 ? 'The TV is waiting for them to join again with its code.' : why === 3 ? 'They are still reading how to play.' : 'It carries on as soon as they tap Keep playing.'; $('wait-code').style.display = 'none'; show('s-wait'); }
  else if (!$('s-wait').hidden && net.connected) hideScreens();
}
function onConnected() {
  voice.reconnected();
  partnerPaused = false;
  if (net.role === 'host') { if (!running) { startGame('host'); show('s-howto'); } else hideScreens(); }
  else if (running) hideScreens();   // a guest or controller that found its way back; a fresh guest starts when the other side says hello
  net.send({ t: 'hello', v: 2 });
}
function onDisconnected() {
  if (!running) return;
  $('wait-title').textContent = net.role === 'host' ? 'Your partner\'s light flickered…' : 'Reconnecting to your partner…';
  $('wait-sub').textContent = net.role === 'host' ? 'Waiting for them to come back. The code is still' : 'Hold on, trying to find them again.';
  $('wait-code').style.display = net.role === 'host' ? '' : 'none';
  show('s-wait');
}
function onMessage(d, i) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'voice') { voice.partnerOn = !!d.on; voice.updateBtn(); toast(d.on ? 'Your partner’s mic is on' : 'Your partner’s mic is off', 1800); if (!d.on && voice.on) setTimeout(() => { if (voice.on && net.connected) voice.place(); }, 400); return; }
  if (net.role === 'host' || net.role === 'tv') {
    const tv = net.role === 'tv', who = tv ? (i | 0) : 1;
    if (d.t === 'in') { const v = { x: clamp(+d.x || 0, -1, 1), y: clamp(+d.y || 0, -1, 1), h: d.h ? 1 : 0, d: d.d ? 1 : 0 }; if (tv) ctl.in[who] = v; else guestInput = v; }
    else if (d.t !== 'cmd') return;
    else if (d.c === 'st') { const s = d.s | 0; if (tv && state && !net.has(1) && state.crew[1].st === s) { state.crew[1].st = -1; copilot.think = .6; } setStation(who, s); }
    else if (d.c === 'fit' && state) fitGem(state, String(d.k), d.s | 0);
    else if (d.c === 'unfit' && state) unfitGem(state, d.s | 0, String(d.k));
    else if (d.c === 'drop' && state) dropGem(state, String(d.k));
    else if (d.c === 'refit') { if (running) openRefit(); }
    else if (d.c === 'refitdone') { if (!$('s-refit').hidden) hideScreens(); }
    else if (d.c === 'pause') { if (tv) ctl.paused[who] = true; else setPartnerPaused(true); }
    else if (d.c === 'resume') { if (tv) ctl.paused[who] = false; else setPartnerPaused(false); }
    else if (d.c === 'ready') ctl.ready[who] = true;
    else if (d.c === 'talk') { if (state) sceneNext(state, String(d.id)); }
    else if (d.c === 'talkskip') { if (state) sceneSkip(state, String(d.id)); }
    else if (d.c === 'cutnext') cutAdvance();
    else if (d.c === 'cutskip') closeCut(true);
    else if (tv && d.c === 'start') tvStart();
    else if (tv && d.c === 'slot' && !running) { selectSlot(d.i | 0); tvLobbyRender(); sendLobby(); }
    else if (tv && d.c === 'clear' && !running) { writeSave(null, d.i | 0); tvLobbyRender(); sendLobby(); }
    else if (tv && d.c === 'lobby') { if (running) tvLobby(); }
    else if (tv && d.c === 'music') audio.toggleMusic();
    else if (tv && d.c === 'sound') audio.toggle();
    else if (state) applyCommand(d.c);
  } else if (d.t === 'hello') { if (d.tv) ctrlHello(d); else if (!running) { startGame('guest'); show('s-howto'); } }
  else if (d.t === 'lobby') { if (running) ctrlToLobby(d); else ctrlLobbyRender(d); }
  else if (d.t === 'go') { if (!running) { startGame('ctrl'); show('s-howto'); } }
  else if (d.t === 'save') { writeSave(d.d); }
  else if (d.t === 's' && remote) {
    cutRemote(d.cu);
    { const pz = d.pz | 0;
      if (pz === 2) { if ($('s-refit').hidden && $('s-menu').hidden && $('s-howto').hidden) openRefit(); }
      else { if (!$('s-refit').hidden) hideScreens(); if (!!pz !== partnerPaused && $('s-menu').hidden && $('s-howto').hidden) setPartnerPaused(!!pz, pz); } }
    remote.snaps.push({ t: performance.now(), s: d }); if (remote.snaps.length > 6) remote.snaps.shift();
    if (d.idx !== remote.idx) { remote.idx = d.idx; remote.lv = parseLevel(d.idx); cam.init = false; showIntro(d.idx); }
    if (d.ev && d.ev.length) handleEvents(d.ev);
    if (d.ph === 'end') { if (d.jl) $('end-log').textContent = d.jl; show('s-end'); } else if (!$('s-end').hidden) hideScreens();
  }
}
function applyCommand(c) {
  if (!state) return;
  if (c === 'restart') loadLevel(state.idx);
  else if (c === 'skip') loadLevel(Math.min(LEVELS.length - 1, state.idx + 1));
  else if (c === 'again') { state.log = {}; hideScreens(); loadLevel(0); }
}

function guestView(now) {
  const sn = remote.snaps; if (!sn.length || !remote.lv) return null;
  const rt = now - SNAP_MS * 1.6;
  let a = sn[0], b = sn[0];
  for (let i = 0; i < sn.length; i++) { if (sn[i].t <= rt) a = sn[i]; if (sn[i].t >= rt) { b = sn[i]; break; } b = sn[i]; }
  const u = b.t > a.t ? clamp((rt - a.t) / (b.t - a.t), 0, 1) : 1;
  const A = a.s, B = b.s, L = sn[sn.length - 1].s;
  const byId = (arr) => { const m = new Map(); arr.forEach(x => m.set(x[0], x)); return m; };
  const Ab = byId(A.bl), Ae = byId(A.en), Abb = byId(A.bb);
  return {
    lv: remote.lv, talk: L.sc || null, idx: L.idx, phase: L.ph, completeT: L.ct, introT: L.it, time: lerp(A.tm, B.tm, u), shake: L.sk, hurtT: L.ht, nestOpen: !!L.no, bossDead: !!L.bd, arena: L.ar ? { x: L.ar[0], y: L.ar[1], r: L.ar[2] } : null, arenaClosed: !!(L.ar && L.ar[3]),
    ship: { x: lerp(A.sh[0], B.sh[0], u), y: lerp(A.sh[1], B.sh[1], u), a: lerpAngle(A.sh[2], B.sh[2], u), vx: B.sh[3], vy: B.sh[4], shieldA: lerpAngle(A.sh[5], B.sh[5], u), lan: [lerpAngle(A.sh[6], B.sh[6], u), lerpAngle(A.sh[7], B.sh[7], u)], light: L.sh[8], inv: L.sh[9], mass: L.sh[10], dash: L.sh[11], arc: L.sh[12], podA: L.sh[13], podLen: L.sh[14], reach: L.sh[15], dashCool: L.sh[19] || 0, drone: L.sh[18] > 0 ? { x: lerp(A.sh[16] || L.sh[16], L.sh[16], u), y: lerp(A.sh[17] || L.sh[17], L.sh[17], u), z: L.sh[18] } : null },
    gems: (L.gm || []).map(g => g ? { k: g[0], tier: g[1], mix: g[2] || undefined } : null), hold: L.hd || [], gemTaken: [...(L.gt || '')].map(c => c === '1'),
    drops: (L.dp || []).map(d => ({ id: d[0], x: d[1], y: d[2], k: d[3] })), chunks: (L.ck || []).map(c => ({ id: c[0], x: c[1], y: c[2], hot: c[3] === 1, barb: c[3] === 2 })), slime: (L.sl || []).map(z => ({ id: z[0], x: z[1], y: z[2], r: z[3], life: z[4], nap: z[5] === 1, hot: z[5] === 2, lit: z[5] === 3 })),
    webs: (L.wb || []).map(w => ({ id: w[0], x: w[1], y: w[2], life: w[3] })), torches: (L.tc || []).map(z => ({ id: z[0], x: z[1], y: z[2], life: z[3] })),
    crew: L.cr.map(c => ({ st: c[0], travel: c[1], from: c[2] >= 0 ? c[2] : undefined })),
    bullets: B.bl.map(x => { const p = Ab.get(x[0]); return { x: p ? lerp(p[1], x[1], u) : x[1], y: p ? lerp(p[2], x[2], u) : x[2], a: x[3], k: x[4] }; }),
    blobs: B.bb.map(x => { const p = Abb.get(x[0]); return { x: p ? lerp(p[1], x[1], u) : x[1], y: p ? lerp(p[2], x[2], u) : x[2], ref: x[3], goo: x[4] }; }),
    cages: (L.cg || []).map(c => ({ open: c < 0, hpf: c < 0 ? 0 : c })), moss: (L.ms || []).map(m => !!m),
    enemies: B.en.map(x => { const p = Ae.get(x[0]); return { id: x[0], type: x[1], x: p ? lerp(p[2], x[2], u) : x[2], y: p ? lerp(p[3], x[3], u) : x[3], hpf: x[4], flash: x[5], mouth: x[6], t: x[7], mode: x[8], eng: x[9], slow: x[10], burn: x[11], face: x[12], v: x[13], crack: x[14], exposed: x[15], barb: x[16], stuck: x[17], flare: x[18], variant: x[19] || undefined, tele: x[20] || 0, roar: x[21] || 0, heartT: x[22] || 0, lurk: !!x[23], sink: x[24] || 0, r: x[19] ? BOSS_DEF[x[19]].r : ETYPES[x[1]].r, vx: p ? x[2] - p[2] : 0, vy: p ? x[3] - p[3] : 0 }; }),
    ff: B.ff.map((x, i) => ({ x: A.ff[i] ? lerp(A.ff[i][0], x[0], u) : x[0], y: A.ff[i] ? lerp(A.ff[i][1], x[1], u) : x[1], st: x[2] })),
    cps: [...L.cp].map(c => c === '1'), beacon: L.bc, doorOpen: Object.fromEntries(DOOR_GROUPS.map((g, i) => [g, !!L.dr[i]])), dim: !!L.dm,
    stats: L.stt ? { time: L.stt[0], hurt: L.stt[1], dark: L.stt[2], swaps: L.stt[3], kills: L.stt[4], dashes: L.stt[5] } : null,
    boss: L.bi ? { cool: L.bi[0], lungeT: L.bi[1], mode: L.bi[2], variant: L.bi[3], exposed: !!L.bi[4], crack: !!L.bi[5], v: L.bi[6], roar: L.bi[7] } : null,
  };
}
function hostView(st) {
  return { lv: st.lv, talk: st.scene[0] || null, idx: st.idx, phase: st.phase, completeT: st.completeT, introT: st.introT, time: st.time, shake: st.shake, hurtT: st.hurtT, nestOpen: st.nestOpen, bossDead: st.bossDead, arena: st.arena, arenaClosed: st.arenaClosed,
    ship: { x: st.ship.x, y: st.ship.y, a: st.ship.a, vx: st.ship.vx, vy: st.ship.vy, shieldA: st.ship.shieldA, lan: [st.ship.lan[0].a, st.ship.lan[1].a], light: st.ship.light, inv: st.ship.inv, mass: st.ship.mass, dash: st.ship.dash, dashCool: st.ship.dashCool, arc: shieldArc(st), podA: st.ship.pod ? st.ship.pod.a : 0, podLen: st.ship.pod ? st.ship.pod.len : 0, reach: podReach(st), drone: st.ship.drone },
    crew: st.crew, bullets: st.bullets, blobs: st.blobs, gems: st.gems, hold: st.hold, gemTaken: st.gemTaken, drops: st.drops, chunks: st.chunks, slime: st.slime.map(z => ({ id: z.id, x: z.x, y: z.y, r: z.r, life: z.life / z.life0, nap: z.nap, hot: z.hot, lit: z.lit })),
    webs: st.webs.map(w => ({ id: w.id, x: w.x, y: w.y, life: w.life / w.life0 })), torches: st.torches.map(z => ({ id: z.id, x: z.x, y: z.y, life: z.life / z.life0 })),
    enemies: st.enemies.map(e => ({ id: e.id, type: e.type, x: e.x, y: e.y, hpf: e.hp / (e.variant ? BOSS_DEF[e.variant].hp : ETYPES[e.type].hp), flash: e.flash, mouth: e.mouth || 0, t: e.t, mode: e.mode, eng: e.eng, slow: e.slow > 0, burn: e.burn > 0, face: e.face, v: e.v || 0, crack: e.crack > 0, exposed: e.exposed > 0, barb: e.barb > 0, stuck: e.stuck > 0, flare: e.flare || 0, variant: e.variant, tele: e.tele || 0, roar: e.roar || 0, heartT: e.heartT || 0, lurk: !!e.lurk, sink: e.sink || 0, r: e.r, vx: e.vx, vy: e.vy })),
    cages: st.cages.map(c => ({ open: c.open, hpf: c.hp / 6 })), moss: st.moss.map(t => t <= 0),
    ff: st.ff, cps: st.cps, beacon: st.beacon, doorOpen: st.doorOpen, dim: st.dim, stats: st.stats, boss: null };
}

function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  // never more than 60 pictures a second (some screens offer 120), 30 with Cool running on or on a phone that is only a TV's controller
  const gap = now - lastFrame; if (gap < (quality.cool || mode === 'ctrl' ? 30 : 14)) return;
  const work0 = performance.now();
  const dt = Math.min(.067, gap / 1000); lastFrame = now;
  subTick(dt); cutTick(dt);
  let view = null;
  if (mode === 'host' || mode === 'solo' || mode === 'tv') {
    if (mode === 'tv') tvSync();
    const paused = (mode === 'host' && (!net.connected || partnerPaused)) || (mode === 'tv' && ctl.hold) || !$('s-menu').hidden || !$('s-refit').hidden || !$('s-howto').hidden || !$('s-wait').hidden || !$('s-cut').hidden;
    if (!paused && state && state.phase !== 'end') {
      if (state.scene.length) { state.sceneT += dt; if (state.sceneT > sceneHold(state.scene[0])) sceneNext(state); }
      const inputs = mode === 'tv' ? [forced[0] || ctl.in[0] || ZERO, net.has(1) ? (ctl.in[1] || ZERO) : (forced[1] || copilot.update(state, dt))]
        : [forced[0] || myInput(), mode === 'solo' ? (forced[1] || copilot.update(state, dt)) : guestInput];
      lastMine = mode === 'tv' ? null : inputs[0];
      if (hitStop > 0) hitStop -= dt;
      else {
        acc += dt;
        while (acc >= 1 / 60) {
          acc -= 1 / 60;
          if (step(state, inputs, 1 / 60) === 'next') { loadLevel(state.idx + 1); if (state.phase === 'end') break; }
        }
      }
    }
    if (state && state.events.length) { handleEvents(state.events); if (mode === 'solo' || (mode === 'tv' && !net.connected)) state.events.length = 0; }   // also while paused: refit toasts and sounds
    view = state ? hostView(state) : null;
    if (view) updateHud(view);
    saveT += dt; if (saveT > 2) { saveT = 0; persistSave(false); }
    if ((mode === 'host' || mode === 'tv') && net.connected && now - lastSnapSent >= (mode === 'tv' ? 100 : SNAP_MS)) { lastSnapSent = now; net.send(snapshot(state)); }
  } else if (isRemote()) {
    const inp = forced[me] || myInput(); lastMine = inp;
    if (now - lastInputSent >= INPUT_MS && (!lastInput || inp.x !== lastInput.x || inp.y !== lastInput.y || inp.h !== lastInput.h || inp.d !== lastInput.d || now - lastInputSent > 400)) {
      lastInputSent = now; lastInput = inp; net.send({ t: 'in', x: Math.round(inp.x * 100) / 100, y: Math.round(inp.y * 100) / 100, h: inp.h, d: inp.d });
    }
    view = guestView(now); if (view) updateHud(view);
  }
  talkTick(view, dt);
  render(view, now, dt);
  updateMusic(view, now);
  qualityTick(gap, performance.now() - work0);
}
// what the soundtrack should be doing: a fight is any two shadows close to the ship; it winds down a few seconds after they go
let musicT = 0, musicQuietSince = 0, musicMood = 'calm';
function updateMusic(v, now) {
  if (now - musicT < 250) return; musicT = now;
  if (audio.ctx && audio.ctx.state !== 'running') audio.wake();
  let m = 'calm';
  if (v && running) {
    if (v.phase === 'victory') m = 'victory';
    else if (v.phase === 'theft') m = 'theft';
    else if (v.enemies.some(e => e.type === 'boss' && e.mode !== 'flee')) m = 'boss';
    else {
      let near = 0; for (const e of v.enemies) if (!STATIC[e.type] && e.mode !== 'hide' && e.type !== 'mine' && dist(e.x, e.y, v.ship.x, v.ship.y) < 700) near++;
      if (near >= 2) { m = 'combat'; musicQuietSince = now; }
      else m = (musicMood === 'combat' && now - musicQuietSince < 4000) ? 'combat' : 'explore';
    }
    MUSIC.setWorld(v.idx, !!v.dim);
  } else MUSIC.setWorld(0, false);
  if (m !== musicMood) { musicMood = m; MUSIC.setMood(m); }
}

/* ------------------------------------------------------------------ UI wiring */
audio.init();
// any tap anywhere is a chance to start or restart the sound; so is the page coming back to the front
document.addEventListener('pointerdown', () => audio.ensure(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { audio.wake(); if (audio.sil && audio.unmuted) { try { const p = audio.sil.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} } } });
window.addEventListener('pageshow', () => audio.wake());
document.querySelectorAll('.st').forEach(b => { b.addEventListener('pointerdown', e => { e.preventDefault(); requestStation(+b.dataset.st); }); });
$('btn-host').onclick = () => { audio.ensure(); show('s-host'); net.host(); };
$('btn-join').onclick = () => { audio.ensure(); show('s-join'); $('join-status').textContent = ''; setTimeout(() => $('join-code').focus(), 50); };
$('btn-solo').onclick = () => { audio.ensure(); startGame('solo'); show('s-howto'); };
let copilotTip = false, feedToasted = false;
// the how-to: a swipeable deck of cards; Next steps through them, the last one (or Skip) starts the game
const howto = { el: $('howto-cards'), dots: $('howto-dots'), n: 0, i: 0,
  init() { this.n = this.el.children.length; this.dots.innerHTML = Array.from({ length: this.n }, () => '<i></i>').join(''); this.el.addEventListener('scroll', () => this.sync(), { passive: true }); this.sync(); },
  index() { const w = this.el.clientWidth || 1; return Math.max(0, Math.min(this.n - 1, Math.round(this.el.scrollLeft / (w + 12)))); },
  sync() { this.i = this.index(); [...this.dots.children].forEach((d, k) => d.classList.toggle('on', k === this.i)); $('btn-howto-go').textContent = this.i === this.n - 1 ? "Let's go" : 'Next'; },
  reset() { this.el.scrollTo({ left: 0 }); this.sync(); },
  next() { if (this.i >= this.n - 1) return false; this.el.scrollTo({ left: (this.i + 1) * (this.el.clientWidth + 12), behavior: 'smooth' }); return true; },
};
howto.init();
function leaveHowto() { audio.ensure(); hideScreens(); if (copilotTip) { copilotTip = false; setTimeout(() => { if (running && mode === 'solo') toast('Your copilot takes whichever station you leave free. Tap one to take it over.', 4200); }, 5200); } }
$('btn-howto-go').onclick = () => { if (!howto.next()) { stats.send('/howto/read'); leaveHowto(); } };
$('btn-howto-skip').onclick = () => { stats.send('/howto/skip'); leaveHowto(); };
$('btn-host-cancel').onclick = () => { net.leave(); setConn(''); show('s-title'); };
$('btn-join-cancel').onclick = () => { net.leave(); setConn(''); show('s-title'); };
$('btn-join-go').onclick = () => {
  const code = $('join-code').value.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { $('join-status').textContent = 'The code is 4 letters.'; return; }
  $('join-code').value = code; $('join-code').blur(); audio.ensure(); net.join(code);
};
$('join-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-join-go').click(); });
$('join-code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
$('btn-sound').onclick = () => audio.toggle();
// Dash: its own button, so nothing has to be reached for
{ const db = $('btn-dash'); db.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); audio.ensure(); requestDash(); buzz(12); }); db.addEventListener('contextmenu', e => e.preventDefault()); }
function optLabels() { $('btn-steer').textContent = steerMode === 'stick' ? 'Steering: thumbstick' : 'Steering: follow finger'; $('btn-cool').textContent = quality.cool ? 'Picture: cool running' : 'Picture: smooth'; }
$('btn-steer').onclick = () => { steerMode = steerMode === 'stick' ? 'point' : 'stick'; try { localStorage.setItem('ls-steer', steerMode); } catch (e) {} optLabels(); toast(steerMode === 'stick' ? 'Thumb down anywhere, then push' : 'The ship flies toward your finger', 2400); };
$('btn-cool').onclick = () => { quality.cool = !quality.cool; try { localStorage.setItem('ls-cool', quality.cool ? '1' : '0'); } catch (e) {} optLabels(); toast(quality.cool ? 'Cool running: half the pictures, a cooler phone' : 'Smooth: every picture', 2600); };
optLabels();
$('btn-music').onclick = () => { if (mode === 'ctrl') { net.send({ t: 'cmd', c: 'music' }); toast('Music switched on the TV', 1600); } else audio.toggleMusic(); };
$('btn-voice').onclick = () => { if (!voice.on) stats.send('/voice/on', '', true); voice.toggle(); };
$('btn-menu').onclick = () => { if (!running) return; show('s-menu'); if (isRemote()) net.send({ t: 'cmd', c: 'pause' }); };
$('btn-resume').onclick = () => { hideScreens(); if (isRemote()) net.send({ t: 'cmd', c: 'resume' }); };
$('btn-restart').onclick = () => { hideScreens(); if (isRemote()) { net.send({ t: 'cmd', c: 'restart' }); net.send({ t: 'cmd', c: 'resume' }); } else applyCommand('restart'); };
$('btn-skip').onclick = () => { hideScreens(); if (isRemote()) { net.send({ t: 'cmd', c: 'skip' }); net.send({ t: 'cmd', c: 'resume' }); } else applyCommand('skip'); };
$('btn-leave').onclick = endGame; $('btn-wait-leave').onclick = endGame; $('btn-end-leave').onclick = () => { if (mode === 'ctrl') net.send({ t: 'cmd', c: 'lobby' }); else endGame(); };
$('btn-tv-begin').onclick = tvBegin;
$('btn-ctrl-start').onclick = () => { audio.ensure(); net.send({ t: 'cmd', c: 'start' }); };
$('btn-ctrl-leave').onclick = endGame;
['dlg', 'veil'].forEach(id => $(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); audio.ensure(); talkTap(); }));
$('btn-talk-skip').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); audio.ensure(); talkSkip(); });
$('s-cut').addEventListener('pointerdown', e => { if (e.target.closest('#btn-cut-skip')) return; cutTap(); });
$('btn-cut-skip').onclick = () => { if (!cut) return; if (cut.remote) net.send({ t: 'cmd', c: 'cutskip' }); else closeCut(true); };
document.querySelectorAll('#rate button').forEach(b => b.addEventListener('pointerdown', e => {
  e.preventDefault(); if (rateFor < 0 || rated[rateFor]) return; const r = +b.dataset.r; rated[rateFor] = r; stats.send(`/rate/sea-${rateFor + 1}/${r}`);
  document.querySelectorAll('#rate button').forEach(x => x.classList.toggle('on', +x.dataset.r <= r)); $('rate').classList.add('done'); $('rate').querySelector('.rq').textContent = 'Thank you, loves.'; rateHideT = performance.now() + 1400; audio.pop(true);
}));
$('btn-again').onclick = () => { if (isRemote()) net.send({ t: 'cmd', c: 'again' }); else applyCommand('again'); };

$('btn-refit').onclick = () => { if (isRemote()) { hideScreens(); net.send({ t: 'cmd', c: 'resume' }); net.send({ t: 'cmd', c: 'refit' }); } else openRefit(); };   // the refit opens here when the sim says so
$('btn-refit-drop').onclick = () => { if (!refitArmed) return; const k = refitArmed.k; refitArmed = null; audio.ensure(); jettison(k); hudCache = ''; };
$('btn-refit-done').onclick = () => { refitArmed = null; if (isRemote()) { net.send({ t: 'cmd', c: 'refitdone' }); hideScreens(); } else hideScreens(); };
document.querySelectorAll('#s-refit .rrow').forEach(row => row.addEventListener('pointerdown', e => { if (!refitArmed) return; e.preventDefault(); const sI = +row.dataset.s, k = refitArmed.k; refitArmed = null; audio.ensure(); if (isRemote()) net.send({ t: 'cmd', c: 'fit', k, s: sI }); else if (state) fitGem(state, k, sI); hudCache = ''; }));
refreshSaveRow();
resize(); render(null, 0, 0);
if (TV) {
  document.body.classList.add('tv'); show('s-tv-start'); setTimeout(() => $('btn-tv-begin').focus(), 50);
  window.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !$('s-tv-start').hidden) tvBegin(); });
} else {
  // a phone that scanned the TV's code lands here with ?join=ABCD
  const jc = (new URLSearchParams(location.search).get('join') || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (jc.length === 4) { $('join-code').value = jc; show('s-join'); $('join-status').textContent = ''; net.join(jc); }
}
})();
