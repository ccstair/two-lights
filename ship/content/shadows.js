/* Every kind of shadow and guardian: size, strength, speed, name. */

// the guardians: one per world, each a bigger, meaner cousin of a shadow you have already met
export const BOSS_DEF = {
  queen:  { name: 'the Hollow Mother', r: 54, hp: 55,  look: 'brood',    ep: 'First brood of the Dark',           ph: { 2: 'Wounded. She calls her hunters.' } },
  king:   { name: 'the Shell King',    r: 50, hp: 75,  look: 'carapace', ep: 'A shell like a mountain',           ph: { 2: 'He charges twice now. Block, then burn.' } },
  mother: { name: 'the Siren Mother',  r: 62, hp: 95,  look: 'siphon',   ep: 'Keeper of the Dark\u2019s gate',    ph: { 2: 'She spits between the pulls. Shield up.' } },
  dark:   { name: 'the Big Dark',      r: 72, hp: 90,  look: 'boss',     ep: 'Everything the lights left behind', ph: { 2: 'It rears. Meet the charge with the shield.' } },
  dark2:  { name: 'the Big Dark',      r: 78, hp: 150, look: 'boss',     ep: 'Where it all began',                ph: { 2: 'It rears. Meet the charge with the shield.', 3: 'Everything it has, all at once. Hold on.' } },
};

export const ETYPES = {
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

export const STATIC = { lurker: 1, boss: 1, barnacle: 1, husk: 1, carapace: 1, siphon: 1, brood: 1, whirl: 1 };
export const STATIC_CH = { k: 'barnacle', K: 'barnacle', C: 'carapace', Q: 'siphon', H: 'brood', W: 'whirl' };
