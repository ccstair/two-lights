import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, readSave, saveData, saveSummary, slotHtml } from '../../ship/app/save-data.js';
import { newState } from '../../ship/rules/state.js';
import { quietSea } from './sea.mjs';

test('a sea comes back from its save with its fireflies, gems and crystal', () => {
  const st = quietSea(); st.ff[0].status = 1; st.cps[0] = true; st.gems[0] = { k: 'ember', tier: 2 }; st.hold.push('mire');
  const save = readSave(JSON.stringify(saveData(st, undefined, 5))), back = newState(save.idx, null, { gems: save.gems, hold: save.hold, resume: save, log: save.log });
  assert.equal(back.ff[0].status, 1); assert.equal(back.cps[0], true); assert.equal(back.gems[0].tier, 2); assert.deepEqual(back.hold, ['mire']); assert.equal(back.ship.x, st.lv.checkpoints[0].x);
});

test('what is not a save is no save, and an old gem gets its new name', () => {
  for (const text of [null, '', 'null', '{', '{}', '{"idx":99}']) assert.equal(readSave(text), null, String(text));
  assert.equal(readSave('{"idx":0,"gems":[{"k":"napalm"}]}').gems[0].k, 'phoenix');
});

test('a slot says how far it got, and an empty one says so', () => {
  const row = (sv, more) => slotHtml(0, saveSummary(sv), { sure: false, empty: 'New game', now: 3600e3, ...more });
  const html = row({ idx: 0, ff: [1, 0], gems: [{ k: 'ember' }, null], hold: ['mire'], when: 1 }); for (const words of ['Sea 1', '1 firefly', '2 gems', '1 h ago', 'Clear']) assert.ok(html.includes(words), words);
  assert.ok(row({ idx: 0 }, { sure: true }).includes('Sure?')); assert.ok(row(null).includes('New game')); assert.ok(!row(null).includes('button'));
});

test('ago counts in minutes, hours and days', () => { const min = 60000; assert.deepEqual([0, 5, 120, 2880].map(m => ago(0, m * min)), ['just now', '5 min ago', '2 h ago', '2 d ago']); });
