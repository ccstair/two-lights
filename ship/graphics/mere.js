/* The Frozen Mere's own pictures: the pillars of ice, the marks the Winter Mother leaves on it, and the spring that comes after her. */
import { TAU, clamp, hash } from '../../engine/math.js';
import { ctx, glow } from '../../engine/screen.js';
import { FLURRIES } from '../content/winter.js';

const ICE = '214,238,255', WARM = '255,214,140';

// a shard of ice standing on the water with its foot at x, y: `k` times the usual size, and less of it the more it has thawed
function shard(g, x, y, k, heat, lit, t, i) {
  const h = 58 * k * (1 - .45 * heat), w = 17 * k * (1 - .2 * heat), foot = y + 6 * k;
  // the water it has given up
  g.fillStyle = `rgba(${ICE},.16)`; g.beginPath(); g.ellipse(x, y + 4 * k, w * (1.5 + 1.2 * heat), w * (.55 + .4 * heat), 0, 0, TAU); g.fill();
  // two faces, one in the light and one out of it
  g.beginPath(); g.moveTo(x - w, y); g.lineTo(x - w * .7, y - h * .72); g.lineTo(x, y - h); g.lineTo(x, foot); g.closePath();
  g.fillStyle = lit ? `rgba(255,236,200,${(.5 + .2 * heat).toFixed(3)})` : 'rgba(168,214,246,.62)'; g.fill();
  g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w * .8, y - h * .6); g.lineTo(x, y - h); g.lineTo(x, foot); g.closePath();
  g.fillStyle = lit ? `rgba(255,214,140,${(.42 + .2 * heat).toFixed(3)})` : 'rgba(110,160,214,.6)'; g.fill();
  g.strokeStyle = `rgba(${ICE},.85)`; g.lineWidth = 1.4; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x - w, y); g.lineTo(x - w * .7, y - h * .72); g.lineTo(x, y - h); g.lineTo(x + w * .8, y - h * .6); g.lineTo(x + w, y); g.lineTo(x, foot); g.closePath(); g.moveTo(x, y - h); g.lineTo(x, foot); g.stroke();
  g.lineJoin = 'miter';
  // and while it thaws, it drips
  if (lit) for (let d = 0; d < 3; d++) { const u = (t * (.7 + d * .23) + i * .37 + d * .31) % 1; g.fillStyle = `rgba(${ICE},${(.8 * (1 - u)).toFixed(3)})`; g.beginPath(); g.arc(x + (d - 1) * w * .8, y - h * .3 + u * h * .5, 1.8, 0, TAU); g.fill(); }
}

/* a pillar: the firefly in it is drawn by drawFly(), in the middle of the shard. Woken, it has its warmth round it, which is where the ship has to be:
   gold and turning while the ship is inside, pale and still while it is not. The arc round the shard is how far it has thawed */
export function drawPillars({ v, s, t, seen }) {
  (v.pillars || []).forEach((p, i) => {
    if (!seen(p.x, p.y, p.warmth + 24)) return;
    const big = p.great ? 1.5 : 1, inside = Math.hypot(s.x - p.x, s.y - p.y) < p.warmth;
    if (p.free) { ctx.strokeStyle = `rgba(${ICE},.22)`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p.x, p.y + 14, 26 * big, 11 * big, 0, 0, TAU); ctx.stroke(); return; }   // meltwater, where it stood
    if (p.lit) {
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, p.x, p.y, p.warmth, WARM, inside ? .16 : .07); glow(ctx, p.x, p.y, 70 * big, WARM, .5 + .2 * Math.sin(t * 5 + i)); ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = inside ? `rgba(${WARM},.75)` : `rgba(${ICE},${(.4 + .25 * Math.sin(t * 6)).toFixed(3)})`; ctx.lineWidth = inside ? 2.5 : 2; ctx.setLineDash([12, 10]); ctx.lineDashOffset = inside ? -t * 26 : 0;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.warmth, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    if (p.great !== 2) {   // the last pillar is the Winter Mother, and she is drawn as herself
      ctx.globalAlpha = p.asleep ? .55 : 1; shard(ctx, p.x, p.y + 22 * big, big, p.heat, p.lit, t, i); ctx.globalAlpha = 1;
      if (p.great) { const b = p.lit ? 1 : p.asleep ? .35 : .6; ctx.globalCompositeOperation = 'lighter'; glow(ctx, p.x, p.y - 4, 30, WARM, .55 * b); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(255,243,207,${b})`; ctx.beginPath(); ctx.arc(p.x, p.y - 4, 4.5, 0, TAU); ctx.fill(); }   // a keeper's light, in a great one
    }
    if (p.lit) {
      const rr = p.great === 2 ? 92 : 46 * big;
      ctx.strokeStyle = 'rgba(8,14,30,.55)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.stroke();
      ctx.strokeStyle = inside ? '#fff3cf' : `rgb(${ICE})`; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(p.x, p.y, rr, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(p.heat, .004, 1)); ctx.stroke(); ctx.lineCap = 'butt';
    }
  });
}

/* what the Winter Mother leaves on the ice before a move lands. Each is its own shape, so no two moves warn alike:
   a line from her, as wide as she is, where she will glide; a small ring where a skater will come up; and a wide circle of rings where flurries will */
export function drawMarks({ v, t, seen }) {
  (v.marks || []).forEach(m => {
    const u = clamp(m.u, 0, 1);
    if (m.k === 'line') {
      const reach = Math.min(1, u * 2.4), ex = m.x + Math.cos(m.a) * m.len * reach, ey = m.y + Math.sin(m.a) * m.len * reach;
      ctx.lineCap = 'butt'; ctx.strokeStyle = `rgba(${ICE},${(.05 + .1 * u).toFixed(3)})`; ctx.lineWidth = 112; ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = u > .7 ? `rgba(255,255,255,${(.65 + .35 * Math.sin(t * 40)).toFixed(3)})` : `rgba(${ICE},${(.45 + .4 * u).toFixed(3)})`; ctx.lineWidth = 2 + 2 * u; ctx.setLineDash([18, 12]); ctx.lineDashOffset = -t * 90;
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
    } else if (m.k === 'rise') {
      if (!seen(m.x, m.y, 40)) return;
      ctx.strokeStyle = `rgba(${ICE},${(.35 + .55 * u).toFixed(3)})`; ctx.lineWidth = 1.5 + 2 * u; ctx.beginPath(); ctx.arc(m.x, m.y, 32 - 14 * u, 0, TAU); ctx.stroke();
      for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + .5; ctx.beginPath(); ctx.moveTo(m.x + Math.cos(a) * 4, m.y + Math.sin(a) * 4); ctx.lineTo(m.x + Math.cos(a) * (8 + 12 * u), m.y + Math.sin(a) * (8 + 12 * u)); ctx.stroke(); }
    } else if (m.k === 'snow') {
      ctx.strokeStyle = `rgba(255,255,255,${(.18 + .3 * u).toFixed(3)})`; ctx.lineWidth = 1.5; ctx.setLineDash([4, 14]); ctx.lineDashOffset = t * 40; ctx.beginPath(); ctx.arc(m.x, m.y, m.len, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      for (let k = 0; k < FLURRIES; k++) { const a = m.a + k * TAU / FLURRIES, x = m.x + Math.cos(a) * m.len, y = m.y + Math.sin(a) * m.len; ctx.strokeStyle = `rgba(255,255,255,${(.3 + .6 * u).toFixed(3)})`; ctx.lineWidth = 1.5 + 1.5 * u; ctx.beginPath(); ctx.arc(x, y, 20 - 9 * u, 0, TAU); ctx.stroke(); }
    }
  });
}

// a flurry: a burr of ice that spins as it comes, with the Dark's pale eyes in the middle of it
export function drawFlurry(g, e, t) {
  g.save(); g.translate(e.x, e.y); g.rotate(t * 5 + e.id); g.strokeStyle = 'rgba(232,244,255,.9)'; g.lineWidth = 1.6; g.lineCap = 'round';
  for (let k = 0; k < 6; k++) { const a = k * TAU / 6, c = Math.cos(a), s = Math.sin(a); g.beginPath(); g.moveTo(c * 3, s * 3); g.lineTo(c * 12, s * 12); g.moveTo(c * 8 - s * 3, s * 8 + c * 3); g.lineTo(c * 8, s * 8); g.lineTo(c * 8 + s * 3, s * 8 - c * 3); g.stroke(); }
  g.lineCap = 'butt'; g.restore();
  g.fillStyle = '#120722'; g.strokeStyle = 'rgba(196,150,255,.75)'; g.lineWidth = 1.2; g.beginPath(); g.arc(e.x, e.y, 4.5, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = '#efe6ff'; g.beginPath(); g.arc(e.x - 1.8, e.y - .5, 1, 0, TAU); g.arc(e.x + 1.8, e.y - .5, 1, 0, TAU); g.fill();
}

// the spring: lights rise out of the ice all round, and a small white moth keeps to the lantern
export function drawSpring({ v, s, t }) {
  if (!v.spring) return;
  const on = clamp(v.spring / 2.5, 0, 1);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const u = (t * (.06 + .05 * hash(i, 3)) + hash(i, 4)) % 1, x = s.x + (hash(i, 1) - .5) * 1500 + Math.sin(t * .8 + i) * 14, y = s.y + (hash(i, 2) - .5) * 1100 - u * 260;
    glow(ctx, x, y, 9 + 6 * hash(i, 5), WARM, on * .8 * Math.sin(u * Math.PI));
  }
  ctx.globalCompositeOperation = 'source-over';
  // the moth: she comes up from the meltwater and circles the lantern, as moths do
  const come = clamp((v.spring - 1.2) / 2, 0, 1); if (come <= 0) return;
  const a = t * 1.25, mx = s.x + Math.cos(a) * 66, my = s.y + Math.sin(a * 1.31) * 44 - 8, flap = .35 + .65 * Math.abs(Math.sin(t * 13)), face = Math.sin(a) < 0 ? 1 : -1;
  ctx.globalCompositeOperation = 'lighter'; glow(ctx, mx, my, 26, '255,250,235', .35 * come); ctx.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.translate(mx, my); ctx.scale(face, 1); ctx.globalAlpha = come; ctx.fillStyle = '#fbfdff'; ctx.strokeStyle = 'rgba(150,180,214,.8)'; ctx.lineWidth = 1;
  for (const w of [-1, 1]) { ctx.beginPath(); ctx.moveTo(1, 0); ctx.quadraticCurveTo(6, w * 13 * flap, -4, w * 15 * flap); ctx.quadraticCurveTo(-9, w * 6 * flap, -2, w * 1.5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  ctx.beginPath(); ctx.ellipse(-1, 0, 6, 2.2, 0, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.restore();
}
