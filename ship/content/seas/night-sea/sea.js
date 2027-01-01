import { MAP } from './map.js';
import { PALETTE } from './palette.js';
import { LINES, SCENES, STORY } from './story.js';
import { TUNE } from './tune.js';

export default {
  id: 'night-sea', name: 'The Night Sea', act: 'Act IV · The Road Back',
  hint: 'The Dark took your fireflies and most of your light. They are caged in these caves. Shoot the cages, mind what guards them, and hunt the moss.',
  guardian: 'dark', dim: true,
  kit: [['ember', 'metal'], ['metal', 'mire'], ['ember'], ['mire', 'mire', 'ember']],   // the gems it gives to those who pick it: helm, front light, back light, shield
  map: MAP, palette: PALETTE, tune: TUNE, lines: LINES, story: STORY, scenes: SCENES,
};
