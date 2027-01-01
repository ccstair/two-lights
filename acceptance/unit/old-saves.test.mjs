/* Journeys that players already have on their phones. fixtures/saves-v6.json was written by the game as published on 31 December 2026, one save in each
   of the five seas. Never write it again with newer code: it is there to stay old. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readSave } from '../../ship/app/save-data.js';
import { JOURNEY } from '../../ship/content/journey.js';
import { LAYOUT } from '../../ship/content/tuning.js';
import { logLine } from '../../ship/rules/log.js';
import { newState } from '../../ship/rules/state.js';

const SAVES = JSON.parse(readFileSync(new URL('fixtures/saves-v6.json', import.meta.url), 'utf8'));
const NAMES = ['The Shallows', 'The Warrens', 'Undertow', 'The Night Sea', 'The Heart of the Dark'];
const ABOARD = 1, resumed = text => { const sv = readSave(text); return newState(sv.sea, null, { gems: sv.gems, hold: sv.hold, resume: sv, log: sv.log }); };

SAVES.forEach((old, i) => test(`a journey saved in ${NAMES[i]} goes on from where it was`, () => {
  const st = resumed(JSON.stringify(old)), crystal = st.lv.checkpoints[1];
  assert.equal(st.lv.name, NAMES[i]);
  assert.deepEqual([st.ship.x, st.ship.y], [crystal.x, crystal.y], 'it wakes at its last crystal');
  assert.deepEqual(st.ff.map(f => f.status === ABOARD ? 1 : 0), old.ff, 'with its fireflies aboard');
  assert.deepEqual(JSON.parse(JSON.stringify(st.gems)), old.gems); assert.deepEqual(st.hold, old.hold);
  assert.deepEqual(st.waves.map(Number), old.waves); assert.equal(st.doorOpen.u, true);
  assert.equal(logLine(st.log), logLine(old.log), 'and its log');
}));

// a save says "the second crystal", so a map that moves one cell puts an old ship somewhere else. Meant to change a sea? Then raise LAYOUT, and put its new shape here
test('the seas have the shape that saves were made in', () => {
  const shape = sea => createHash('sha256').update(sea.map.join('\n')).digest('hex').slice(0, 12);
  assert.equal(LAYOUT, 2);
  assert.deepEqual(JOURNEY.slice(0, 5).map(shape), ['a8a3a564ca8f', '9a48d4622072', 'da347f1f56f4', 'a171ef7068ca', '08dca4b9b504']);
});
