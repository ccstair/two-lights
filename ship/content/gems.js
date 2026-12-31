/* The gems, and what two kinds in one station make. */

// three gems of the Hollow: river Stone, hearth Ember, and the Flytrap. (Keys are older than the names: metal is Stone, mire is the Flytrap)
export const GEMS = { metal: { name: 'Stone', col: '#c9c2b2', rgb: '201,194,178' }, ember: { name: 'Ember', col: '#ff9a3c', rgb: '255,154,60' }, mire: { name: 'Flytrap', col: '#8dff6a', rgb: '141,255,106' } };
export const GEM_CH = { M: 'metal', E: 'ember', A: 'mire' };
export const GEM_KINDS = ['metal', 'ember', 'mire'];

// two kinds in one station make a combo; a third gem of either kind raises it to II
export const COMBOS = {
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
export function comboFor(s, a, b) { const pair = [a, b].sort().join('+'), at = stClass(s); return Object.keys(COMBOS).find(k => COMBOS[k].pair === pair && COMBOS[k].at === at); }
export const gTier = g => g ? (g.mix ? g.tier - 1 : g.tier) : 0;   // effective strength: pure I–III, combo I–II
