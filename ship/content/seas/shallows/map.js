/* The lie of the Shallows: an open field, what is scattered over it, and the caves round its sides. What each setting does: ship/content/compose.js. */
export const MAP = {
  seed: 1101, rock: .6, grade: 0, cageGuards: 2,
  hubFF: 4, waves: 'wwwwbwwbw', gems: 'M', moss: 2, spores: 0, whirls: 0, carapace: 0, brood: 0, lurkers: 1,
  caves: [
    { cave: 'shallows', side: 'L', at: .24, reward: 'A' },
    { cave: 'hunters', side: 'L', at: .76 },
    { cave: 'run', side: 'T', at: .5 },
    { cave: 'spitter', side: 'R', at: .24, reward: 'E' },
    { cave: 'garden', side: 'R', at: .76 },
  ],
};
