/* The lie of the Night Sea: an open field with the Big Dark's lair in the middle of it, what is scattered over it, and the caves round its sides. What each setting does: ship/content/compose.js. */
export const MAP = {
  layout: 3, lair: 'cross', seed: 4404, rock: .58, grade: 3, caged: true, cageGuards: 2,
  hubFF: 4, waves: 'bbpmbpwbp', gems: '', moss: 4, spores: 3, whirls: 1, carapace: 2, brood: 1, lurkers: 3,
  caves: [
    { cave: 'hollow', side: 'L', at: .3, reward: 'E' },
    { cave: 'garden', side: 'L', at: .8 },
    { cave: 'sporefield', side: 'T', at: .5 },
    { cave: 'warren', side: 'R', at: .24 },
    { cave: 'shallows', side: 'R', at: .76, reward: 'A' },
  ],
};
