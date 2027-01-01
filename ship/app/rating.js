/* How was that sea? */
import { device } from '../../engine/device.js';
import { $ } from '../../engine/dom.js';
import { stats } from '../../engine/stats.js';
import { audio } from './audio.js';

// a one-tap rating under the tally: five brass diamonds, one event, nothing typed. It comes with the tally and goes with it
const rated = {}, THANKS_MS = 1400;
let rateFor = -1, thanksUntil = 0;

// may the question be on this device's screen? Only on a phone that plays, and only while the tally is up
export function ratingAsked(view, mode) { return view.phase === 'complete' && 7 - view.completeT > 1.2 && mode !== 'tv' && mode !== 'ctrl'; }

export function rateShow(v) {
  const el = $('rate'); if (!el) return;
  const asked = ratingAsked(v, device.mode);
  if (asked && rateFor !== v.idx && !rated[v.idx]) { rateFor = v.idx; el.querySelector('.rq').textContent = 'How was that sea?'; el.classList.remove('done'); el.querySelectorAll('button').forEach(b => b.classList.remove('on')); }
  if (!asked) rateFor = -1;
  // unanswered it stays as long as the tally does; answered it says thank you, and goes
  const show = asked && rateFor === v.idx && (!rated[v.idx] || performance.now() < thanksUntil);
  if (el.hidden === show) el.hidden = !show;
}

document.querySelectorAll('#rate button').forEach(b => b.addEventListener('pointerdown', e => {
  e.preventDefault(); if (rateFor < 0 || rated[rateFor]) return; const r = +b.dataset.r; rated[rateFor] = r; stats.send(`/rate/sea-${rateFor + 1}/${r}`);
  document.querySelectorAll('#rate button').forEach(x => x.classList.toggle('on', +x.dataset.r <= r)); $('rate').classList.add('done'); $('rate').querySelector('.rq').textContent = 'Thank you, loves.'; thanksUntil = performance.now() + THANKS_MS; audio.pop(true);
}));
