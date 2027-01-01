/* The lie of the Warrens: an open field, what is scattered over it, and the caves round its sides. What each setting does: ship/content/compose.js. */
export const MAP = {
  seed: 2202, rock: .58, grade: 1,
  hubFF: 4, waves: 'wbbwpbwbp', gems: '', moss: 2, spores: 1, whirls: 0, carapace: 2, brood: 0, lurkers: 2,
  caves: [
    { cave: 'warren', side: 'L', at: .24, reward: 'E' },
    { cave: 'longdark', side: 'L', at: .76 },
    { cave: 'tidelock', side: 'T', at: .5, reward: 'A' },
    { cave: 'hollow', side: 'R', at: .3 },
    { cave: 'run', side: 'R', at: .8 },
  ],
};
