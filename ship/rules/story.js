/* When people speak: conversations hold the sea still, asides do not. */
import { seaNumber } from '../content/journey.js';
import { SCRIPT } from '../content/script.js';

// Two ways to talk. say() is an aside: a subtitle in the corner while the game carries on. scene() is a conversation: the sea holds still until the line is tapped on.
export function say(st, id, once) { if (!SCRIPT[id]) return; if (st.said[id]) return; st.said[id] = 1; st.events.push({ e: 'say', id }); }
export function scene(st, ids) { ids.forEach(id => { if (!SCRIPT[id] || st.said[id]) return; st.said[id] = 1; if (!st.scene.length) st.sceneT = 0; st.scene.push(id); }); }
export function sceneNext(st, id) { if (!st.scene.length || (id && st.scene[0] !== id)) return; st.scene.shift(); st.sceneT = 0; }
export function sceneSkip(st, id) { if (!st.scene.length || (id && st.scene[0] !== id)) return; st.scene.length = 0; st.sceneT = 0; }   // the whole conversation, not just this line
export const sceneHold = id => 6 + SCRIPT[id][1].length * .09;   // nobody tapped: it moves on by itself, slowly
export function cue(st, lines) { let t = 0; lines.forEach(([dt, id]) => { t += dt; st.cues.push({ t, id }); }); }   // an id is an aside, a list of ids is a scene
export function runCues(st, dt) { for (let i = st.cues.length - 1; i >= 0; i--) { st.cues[i].t -= dt; if (st.cues[i].t <= 0) { const id = st.cues[i].id; st.cues.splice(i, 1); if (Array.isArray(id)) scene(st, id); else say(st, id); } } }

export function cueStory(st, when) {
  const w = seaNumber(st.sea), k = st.lv.bossKind;
  if (when === 'start') {
    cue(st, [[3.7, { 1: ['w1a', 'w1b', 'w1c', 'w1d', 'w1e'], 2: ['w2a', 'w2b', 'w2c', 'w2d', 'w2e'], 3: ['w3a', 'w3b', 'w3c'], 4: ['w4a', 'w4b', 'w4c'], 5: ['w5a', 'w5b', 'w5c', 'w5d'] }[w] || []]]);
  }
  if (when === 'boss') cue(st, [[1.2, 'boss_' + k]]);
  if (when === 'bossdead') cue(st, [[1.2, ['dead_' + k, 'dead_' + k + '2']]]);
  if (when === 'theft') cue(st, [[.6, ['theft1', 'theft2']], [4.2, ['theft3', 'theft4']], [4.4, ['theft5', 'theft6']]]);
  if (when === 'flee') cue(st, [[.5, ['flee1']], [2.6, ['flee2', 'flee3']]]);
  if (when === 'heart') cue(st, [[1.7, ['heart1', 'heart2', 'heart3']]]);
  if (when === 'victory') cue(st, [[1, ['win1', 'win2']], [3.5, ['win3']], [4, ['win4', 'win5']]]);
}
