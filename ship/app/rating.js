/* How was that sea? */
import { device } from '../../engine/device.js';
import { $ } from '../../engine/dom.js';
import { stats } from '../../engine/stats.js';
import { audio } from './audio.js';

// a one-tap rating under the tally: five brass diamonds, one event, nothing typed
const rated = {};
let rateFor = -1, rateHideT = 0;

export function rateShow(v) {
  const el = $('rate'); if (!el) return;
  const want = v.phase === 'complete' && 7 - v.completeT > 1.2 && !rated[v.idx] && device.mode !== 'tv' && device.mode !== 'ctrl';
  if (want && rateFor !== v.idx) { rateFor = v.idx; rateHideT = performance.now() + 16000; el.querySelector('.rq').textContent = 'How was that sea?'; el.classList.remove('done'); el.querySelectorAll('button').forEach(b => b.classList.remove('on')); }
  const show = rateFor >= 0 && !rated[rateFor] && performance.now() < rateHideT || (rated[rateFor] && performance.now() < rateHideT);
  if (el.hidden === show) el.hidden = !show;
  if (!show && rateFor >= 0 && performance.now() >= rateHideT) rateFor = -1;
}

document.querySelectorAll('#rate button').forEach(b => b.addEventListener('pointerdown', e => {
  e.preventDefault(); if (rateFor < 0 || rated[rateFor]) return; const r = +b.dataset.r; rated[rateFor] = r; stats.send(`/rate/sea-${rateFor + 1}/${r}`);
  document.querySelectorAll('#rate button').forEach(x => x.classList.toggle('on', +x.dataset.r <= r)); $('rate').classList.add('done'); $('rate').querySelector('.rq').textContent = 'Thank you, loves.'; rateHideT = performance.now() + 1400; audio.pop(true);
}));
