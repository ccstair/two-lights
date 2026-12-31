/* Three journeys, kept on this device. */
import { device } from '../../engine/device.js';
import { $ } from '../../engine/dom.js';
import { clamp } from '../../engine/math.js';
import { net } from '../../engine/net.js';
import { LEVELS } from '../content/levels.js';
import { LAYOUT, SAVE_KEY, SLOTS } from '../content/tuning.js';
import { logLine } from '../rules/log.js';
import { fog, fogPack } from '../graphics/map.js';
import { session } from './session.js';

export let slot = 0;
try { slot = clamp(parseInt(localStorage.getItem('ls-slot') || '0', 10) || 0, 0, SLOTS - 1); const legacy = localStorage.getItem(SAVE_KEY); if (legacy) { if (!localStorage.getItem(SAVE_KEY + '-0')) localStorage.setItem(SAVE_KEY + '-0', legacy); localStorage.removeItem(SAVE_KEY); } } catch (e) {}
function slotKey(i) { return `${SAVE_KEY}-${i === undefined ? slot : i}`; }
export function loadSave(i) { try { const d = JSON.parse(localStorage.getItem(slotKey(i)) || 'null'); if (d && d.gems) d.gems.forEach(g => { if (g && g.k === 'napalm') g.k = 'phoenix'; }); return d && typeof d.idx === 'number' && d.idx < LEVELS.length ? d : null; } catch (e) { return null; } }
export function writeSave(d, i) { try { if (d) localStorage.setItem(slotKey(i), typeof d === 'string' ? d : JSON.stringify(d)); else localStorage.removeItem(slotKey(i)); } catch (e) {} refreshSaveRow(); }
export function selectSlot(i) { slot = clamp(i, 0, SLOTS - 1); try { localStorage.setItem('ls-slot', String(slot)); } catch (e) {} refreshSaveRow(); }
export function ago(t) { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; }

function saveData(st) {
  return { idx: st.idx, lay: LAYOUT, gems: st.gems, hold: st.hold, log: st.log, cps: st.cps.map(b => b ? 1 : 0), ff: st.ff.map(f => f.st === 1 ? 1 : 0), waves: st.waves.map(b => b ? 1 : 0), beacon: st.beacon, latch: st.latch, doorOpen: st.doorOpen, gemTaken: st.gemTaken.map(b => b ? 1 : 0), cages: st.cages.map(c => c.open ? 1 : 0), fog: fog.idx === st.idx ? fogPack() : undefined, when: Date.now() };
}

export function persistSave(force) {
  if (!session.state || session.state.phase === 'end') return;
  const d = saveData(session.state), was = JSON.stringify({ ...d, when: 0 }), j = JSON.stringify(d);   // the time alone is not news
  if (was === session.lastSaveJson && !force) return; session.lastSaveJson = was;
  writeSave(j); if (device.mode === 'host') net.send({ t: 'save', d: j });
}

let clearArmed = -1;

export function refreshSaveRow() {
  const box = $('slots'); box.innerHTML = '';
  for (let i = 0; i < SLOTS; i++) {
    const sv = loadSave(i), el = document.createElement('div'); el.className = 'slot' + (i === slot ? ' sel' : '');
    const got = sv ? (sv.ff || []).filter(Boolean).length : 0, gems = sv ? (sv.gems || []).filter(Boolean).length + (sv.hold || []).length : 0;
    const lg = sv ? logLine(sv.log) : '';
    el.innerHTML = `<span class="n">${i + 1}</span><div class="d">${sv ? `Sea ${sv.idx + 1} · ${LEVELS[sv.idx].name}` : 'New game'}<small>${sv ? `${got ? `${got} firefl${got === 1 ? 'y' : 'ies'} · ` : ''}${gems ? `${gems} gem${gems === 1 ? '' : 's'} · ` : ''}${sv.when ? ago(sv.when) : 'saved'}` : 'empty slot — starts at the Shallows'}</small>${lg ? `<small class="log">${lg}</small>` : ''}</div>${sv ? `<button class="x${clearArmed === i ? ' sure' : ''}" data-i="${i}">${clearArmed === i ? 'Sure?' : 'Clear'}</button>` : ''}`;
    el.addEventListener('click', e => { const x = e.target.closest('.x'); if (x) { e.stopPropagation(); if (clearArmed === i) { clearArmed = -1; writeSave(null, i); } else { clearArmed = i; refreshSaveRow(); } return; } clearArmed = -1; selectSlot(i); });
    box.appendChild(el);
  }
}
