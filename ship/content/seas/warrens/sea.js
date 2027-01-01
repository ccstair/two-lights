import { MAP } from './map.js';
import { PALETTE } from './palette.js';
import { LINES, SCENES, STORY } from './story.js';
import { TUNE } from './tune.js';

export default {
  id: 'warrens', name: 'The Warrens', act: 'Act II · Trials',
  hint: 'Honeycomb caves, tight tunnels, and at the bottom of them a guardian with a shell and a temper.',
  guardian: 'king',
  map: MAP, palette: PALETTE, tune: TUNE, lines: LINES, story: STORY, scenes: SCENES,
};
