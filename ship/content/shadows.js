/* Every kind of shadow and guardian: how big, how strong, and what is true of it. The rules ask about a trait, never for a kind by name, so a new kind is a line here,
   a mind (ship/rules/minds.js or guardians.js) and a portrait (ship/graphics/shadows.js).

   stays      it has a place of its own: it is there from the start and goes back when the ship goes dark      rooted   it never moves at all
   starts     how it is at the start (without a cool, the dice say)                 rests    how it is when the ship has gone dark
   shell      armoured until a blocked charge cracks it                             maw      an open mouth that drags the ship in: how hard, harder when wounded, from how far
   lured      goes to a light instead of the ship                                   agile    turns quickly
   heavy      a Lure shot stands beside it, not on it                               eatenAt  the tier of Flytrap shield that can swallow it
   big        it goes with a bang                                                   webbed   a web holds it
   letter     on a map                                                              cage     shot open, the light in it burns where it stood */
export const ETYPES = {
  wisp:    { r: 14, hp: 1,  speed: 78,  webbed: true, lured: true, eatenAt: 1 },
  hunter:  { r: 15, hp: 2,  speed: 175, webbed: true, lured: true, agile: true, eatenAt: 1 },
  spitter: { r: 21, hp: 4,  speed: 70,  webbed: true, big: true, eatenAt: 3 },
  magpie:  { r: 16, hp: 2,  speed: 215, webbed: true, lured: true, agile: true, eatenAt: 2 },
  lurker:  { r: 20, hp: 3,  speed: 440, webbed: true, big: true, stays: true, rests: { mode: 'hide', cool: 3 } },
  boss:    { r: 72, hp: 80, speed: 42,  big: true, heavy: true, stays: true },
  barnacle:{ r: 17, hp: 3,  speed: 0,   stays: true, rooted: true, letter: 'k' },
  husk:    { r: 17, hp: 2,  speed: 0,   stays: true, rooted: true },
  carapace:{ r: 26, hp: 9,  speed: 150, big: true, heavy: true, stays: true, shell: true, starts: { mode: 'sleep' }, rests: { mode: 'sleep', crack: 0 }, letter: 'C' },
  siphon:  { r: 46, hp: 18, speed: 30,  big: true, heavy: true, stays: true, maw: { pull: 330, reach: 600 }, starts: { mode: 'closed', cool: 4 }, rests: { mode: 'closed', cool: 5, mawOpen: 0 }, letter: 'Q' },
  brood:   { r: 30, hp: 10, speed: 55,  webbed: true, big: true, stays: true, starts: { mode: 'sleep' }, rests: { mode: 'sleep', crack: 0 }, letter: 'H' },
  whirl:   { r: 22, hp: 3,  speed: 0,   heavy: true, stays: true, rooted: true, letter: 'W' },
  spore:   { r: 18, hp: 4,  speed: 0 },
  skater:  { r: 17, hp: 3,  speed: 60,  lured: true, webbed: true, eatenAt: 2 },
  mine:    { r: 11, hp: 1,  speed: 0,   big: true },
  trumpet: { r: 26, hp: 18, speed: 0,   big: true, stays: true, rooted: true, shut: .2, rests: { mode: '', tele: 0 } },   // a limb of the Siren Mother: tough until it sings
  lightcage: { r: 24, hp: 8, speed: 0,  big: true, stays: true, rooted: true, cage: true },   // a limb of the Big Dark in the Night Sea: one of the lantern's lights, caged
  sac:     { r: 18, hp: 20, speed: 0,   big: true, stays: true, rooted: true, rests: { mode: '', tele: 0 } },   // a limb of the Hollow Mother: a sac of the Dark's brood, hung on her. She carries it
};

/* The guardians: each a bigger, meaner cousin of a shadow the crew has already met. Besides the traits above:
   look       the shadow it is drawn as; 'boss' is the Big Dark                     ph       what its card says at each phase
   wounded, desperate   the share of its strength at which it changes              unstuck  how it gets to a ship it cannot reach: 'burrow', 'blink'
   blinkTo    how near the ship it steps out of the dark                            flees    the share of its strength at which it runs rather than dies
   heart      at the end a heart is left, for the lantern to be carried into        ending   the phase its fall brings instead of an open nest, and how long that lasts
   limbs      the shadows that stand round it and are shot off one by one: which, the job of each, how far out
   floor      the share of its strength that is left for when its limbs are gone: each limb lost frees an equal share of the rest
   turns      how fast it turns the water round itself at the last            maw      shut, soft: how much of a shot gets through it shut, and while it reels
   cloak      wrapped in the dark: nothing hurts it but in a freed light
   basks      its wings are shut round its limbs, and a shot on it or on them only warms it. Warm through, it opens them, and then its limbs can be shot off
   wakes      it does not die when it falls: it wakes, and every shadow about goes with the Dark that was in it
   gentle     its charge, when it lands, costs the lantern one light and not two, and it does not reel from it: it goes on as it was
   lines      what is said of it, by id */
export const BOSS_DEF = {
  queen:  { name: 'the Hollow Mother', r: 54, hp: 100, look: 'boss',     ep: 'First brood of the Dark',           ph: { 2: 'One sac gone.', 3: 'Two sacs gone.', 4: 'The last sac. Only the hollow is left in her.' },
    basks: true, wakes: true, gentle: true, limbs: { type: 'sac', jobs: ['spit', 'wisps', 'hunters'], out: 34 }, floor: .4, lines: { first: 'queen_sac', last: 'queen_hollow' } },
  winter: { name: 'the Winter Mother', r: 56, hp: 120, look: 'brood',    ep: 'The cold the Dark left behind',      ph: { 2: 'She swoops now. Block her, then burn.' },
    wounded: .5, unstuck: 'blink', blinkTo: 300, rests: { chargeT: 5 }, lines: { wounded: 'winterp2' } },
  king:   { name: 'the Shell King',    r: 50, hp: 75,  look: 'carapace', ep: 'A shell like a mountain',           ph: { 2: 'He charges twice now. Block, then burn.' },
    wounded: .5, unstuck: 'burrow', blinkTo: 230, shell: true, rests: { chargesAgain: true }, lines: { wounded: 'kingp2', burrow: 'king_burrow', crack: 'king_crack' } },
  mother: { name: 'the Siren Mother',  r: 62, hp: 100,  look: 'siphon',   ep: 'Keeper of the Dark\u2019s gate',    ph: { 2: 'One voice gone.', 3: 'Two voices gone.', 4: 'No voice left. She turns the sea itself.' },
    rooted: true, limbs: { type: 'trumpet', jobs: ['pull', 'seed', 'spit'], out: 230 }, floor: .4, turns: 130, maw: { pull: 390, reach: 760, shut: 0, soft: 2 }, rests: { mawOpen: 0 }, ending: { phase: 'theft', lasts: 16 }, lines: { first: 'mother_voice', last: 'motherp2' } },
  dark:   { name: 'the Big Dark',      r: 72, hp: 90,  look: 'boss',     ep: 'Everything the lights left behind', ph: { 2: 'One light freed.', 3: 'Two lights freed.', 4: 'The last light. It has nowhere to hide.' },
    cloak: true, limbs: { type: 'lightcage', jobs: ['west', 'east', 'north'], out: 560 }, floor: .5, flees: .5, unstuck: 'blink', blinkTo: 230, lines: { first: 'darkp2', last: 'dark_bare' } },
  dark2:  { name: 'the Big Dark',      r: 78, hp: 150, look: 'boss',     ep: 'Where it all began',                ph: { 2: 'It rears.', 3: 'Everything it has, all at once.' },
    wounded: .62, desperate: .3, unstuck: 'blink', blinkTo: 230, heart: true, rests: { chargeT: 5 }, ending: { phase: 'victory', lasts: 14 }, lines: { wounded: 'dark2p2', reply: 'dark2p2b', desperate: 'dark2p3' } },
};

// what is true of this shadow: a guardian's own traits, or its kind's
export const kindOf = e => BOSS_DEF[e.variant] || ETYPES[e.type];

export const STATIC = Object.fromEntries(Object.keys(ETYPES).filter(k => ETYPES[k].stays).map(k => [k, 1]));
export const STATIC_CH = { ...Object.fromEntries(Object.keys(ETYPES).filter(k => ETYPES[k].letter).map(k => [ETYPES[k].letter, k])), K: 'barnacle' };   // K is a barnacle that leaves a husk

// what comes when the ship crosses a wave's place, by its letter on the map: [kind, how many, seconds between them]
export const WAVES = {
  w: [['wisp', 6, .4]],
  b: [['hunter', 4, .55], ['wisp', 2, .5]],
  m: [['magpie', 2, 1], ['wisp', 3, .5]],
  p: [['spitter', 3, .7], ['wisp', 3, .5]],
  s: [['skater', 3, .9], ['wisp', 2, .5]],
  a: [['wisp', 1, 0]],   // one, alone
};
