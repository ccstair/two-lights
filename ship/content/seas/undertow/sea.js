import { MAP } from './map.js';
import { PALETTE } from './palette.js';
import { LINES, SCENES, STORY } from './story.js';
import { TUNE } from './tune.js';

export default {
  id: 'undertow', name: 'Undertow', act: 'Act III · The Ordeal',
  hint: 'Currents, whirls and a mother of sirens in the deep. Her lair is by the nest; she wakes when the last firefly is yours.',
  guardian: 'mother',
  kit: [['ember'], ['metal', 'mire'], ['metal'], ['mire']],   // the gems it gives to those who pick it: helm, front light, back light, shield
  map: MAP, palette: PALETTE, tune: TUNE, lines: LINES, story: STORY, scenes: SCENES,
};
