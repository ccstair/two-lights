/* The TV and its controllers. The big screen runs the sea, the phones steer. */
import { device } from '../../engine/device.js';
import { $ } from '../../engine/dom.js';
import { net } from '../../engine/net.js';
import { LEVELS } from '../content/levels.js';
import { CREW_COLORS, SLOTS } from '../content/tuning.js';
import { copilot } from '../rules/copilot.js';
import { logLine } from '../rules/log.js';
import { MUSIC, audio } from './audio.js';
import { startGame, teardown } from './flow.js';
import { applyCrewColors } from './hud.js';
import { ago, loadSave, refreshSaveRow, slot } from './saves.js';
import { openCut } from './scenes.js';
import { hideScreens, show, toast } from './screens.js';
import { ctl, session } from './session.js';

// the TV address shown in the menu follows wherever the game is served from
try { $('tv-url').textContent = location.host + location.pathname.replace(/\/(index\.html)?$/, '') + '/tv'; } catch (e) {}
let ctrlLobby = null, ctrlClear = -1;

export function tvBegin() {
  if (net.role === 'tv') return;
  audio.ensure(); try { const el = document.documentElement; if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); } catch (e) {}
  show('s-tv'); net.host(true);
}

function joinLink() { return location.origin + location.pathname.replace(/[^/]*$/, '') + '?join=' + net.code; }

export function tvLobbyRender() {
  if (net.role !== 'tv') return;
  const code = net.code || '····'; $('tv-code').textContent = code;
  const link = joinLink(); $('tv-url').textContent = link.replace(/^https?:\/\//, '').replace(/\?.*$/, '');
  if ($('tv-qr').dataset.code !== code && typeof qrcode === 'function') { try { const q = qrcode(0, 'M'); q.addData(link); q.make(); $('tv-qr').innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); $('tv-qr').dataset.code = code; } catch (e) {} }
  [0, 1].forEach(i => { const el = $('tvp' + i); el.classList.toggle('on', net.has(i)); el.querySelector('span').textContent = net.has(i) ? 'aboard ✦' : 'waiting…'; });
  const sv = loadSave(); $('tv-save').textContent = sv ? `Continuing from Sea ${sv.idx + 1} · ${LEVELS[sv.idx].name}` : 'A new journey, from the Shallows';
  $('tv-hint').textContent = !net.has(0) ? 'Scan the code with a phone camera, or open the address and tap Join with a code.' : net.has(1) ? 'Both aboard. Tap Set sail on a phone.' : 'One aboard. Set sail with a copilot, or wait for the second phone.';
}

function lobbyMsg() { return { t: 'lobby', slot, players: [net.has(0), net.has(1)], slots: Array.from({ length: SLOTS }, (_, i) => { const sv = loadSave(i); return sv ? { idx: sv.idx, ff: (sv.ff || []).filter(Boolean).length, gems: (sv.gems || []).filter(Boolean).length + (sv.hold || []).length, when: sv.when || 0, lg: logLine(sv.log) } : null; }) }; }
export function sendLobby() { if (net.role === 'tv' && !session.running) net.send(lobbyMsg()); }
export function tvStart() { if (session.running || !net.has(0)) return; ctl.in = [null, null]; ctl.ready = [false, false]; ctl.paused = [false, false]; ctl.holdKey = null; startGame('tv'); net.send({ t: 'go' }); if (session.freshStart) { session.freshStart = false; openCut('intro'); } }
export function tvLobby() { teardown(); ctl.holdKey = null; ctl.hold = false; refreshSaveRow(); show('s-tv'); tvLobbyRender(); net.send(lobbyMsg()); }

export function onCtrlConnected(i) {
  net.sendTo(i, { t: 'hello', v: 2, tv: true, p: i, go: session.running });
  if (session.running) { ctl.ready[i] = true; ctl.paused[i] = false; ctl.in[i] = null; if (i === 1) toast('Player 2 is aboard', 2200); }
  else { tvLobbyRender(); sendLobby(); }
}

export function onCtrlDisconnected(i) {
  ctl.in[i] = null; ctl.ready[i] = false; ctl.paused[i] = false;
  if (session.running) { if (i === 1) { copilot.reset(); toast('Player 2 left. The copilot has their station', 2600); } }
  else { tvLobbyRender(); sendLobby(); }
}

// what the TV is waiting on, if anything: shown on the big screen, and the sea holds still meanwhile
export function tvSync() {
  let title = '', sub = '', code = false;
  if (session.state && session.state.phase === 'end') { ctl.hold = false; return; }
  if (!net.has(0)) { title = 'Player 1\u2019s light flickered\u2026'; sub = 'Open Lantern Ship on a phone and join with the code'; code = true; }
  else {
    const reading = [0, 1].filter(i => net.has(i) && !ctl.ready[i]), paused = [0, 1].filter(i => net.has(i) && ctl.paused[i]);
    if (reading.length) { title = 'Reading how to play\u2026'; sub = `Waiting for ${reading.map(i => 'Player ' + (i + 1)).join(' and ')}`; }
    else if (paused.length) { title = 'Paused'; sub = `Player ${paused[0] + 1} opened the menu`; }
  }
  ctl.hold = !!title;
  const key = title + '|' + sub; if (key === ctl.holdKey) return; ctl.holdKey = key;
  if (title) { $('wait-title').textContent = title; $('wait-sub').textContent = sub; $('wait-code').style.display = code ? '' : 'none'; show('s-wait'); }
  else if (!$('s-wait').hidden) hideScreens();
}

// the phone side: a controller for one player
export function ctrlHello(d) {
  session.ctrlMe = d.p | 0; audio.quiet = true; audio.muted = true; MUSIC.setMute(true);
  if (session.running) { if (device.mode === 'ctrl') { device.me = session.ctrlMe; applyCrewColors(); session.hudCache = ''; } return; }
  device.me = session.ctrlMe; applyCrewColors(); document.body.classList.add('ctrl');
  if (d.go) { startGame('ctrl'); show('s-howto'); } else show('s-ctrl');
}

export function ctrlLobbyRender(d) {
  if (!d) return; ctrlLobby = d;
  $('ctrl-badge').textContent = `Player ${device.me + 1}`; $('ctrl-badge').style.setProperty('--c', CREW_COLORS[device.me]);
  const other = 1 - device.me; $('ctrl-partner').textContent = d.players[other] ? `Player ${other + 1} is aboard ✦` : `Player ${other + 1} hasn\u2019t joined yet. They can scan the TV, or join with the code.`;
  $('btn-ctrl-start').textContent = d.players[0] && d.players[1] ? 'Set sail together' : 'Set sail with a copilot';
  const box = $('ctrl-slots'); box.innerHTML = '';
  d.slots.forEach((sv, i) => {
    const el = document.createElement('div'); el.className = 'slot' + (i === d.slot ? ' sel' : '');
    el.innerHTML = `<span class="n">${i + 1}</span><div class="d">${sv ? `Sea ${sv.idx + 1} · ${LEVELS[sv.idx].name}` : 'New journey'}<small>${sv ? `${sv.ff ? `${sv.ff} firefl${sv.ff === 1 ? 'y' : 'ies'} · ` : ''}${sv.gems ? `${sv.gems} gem${sv.gems === 1 ? '' : 's'} · ` : ''}${sv.when ? ago(sv.when) : 'saved'}` : 'empty slot — starts at the Shallows'}</small>${sv && sv.lg ? `<small class="log">${sv.lg}</small>` : ''}</div>${sv ? `<button class="x${ctrlClear === i ? ' sure' : ''}" data-i="${i}">${ctrlClear === i ? 'Sure?' : 'Clear'}</button>` : ''}`;
    el.addEventListener('click', e => { const x = e.target.closest('.x'); if (x) { e.stopPropagation(); if (ctrlClear === i) { ctrlClear = -1; net.send({ t: 'cmd', c: 'clear', i }); } else { ctrlClear = i; ctrlLobbyRender(ctrlLobby); } return; } ctrlClear = -1; net.send({ t: 'cmd', c: 'slot', i }); });
    box.appendChild(el);
  });
}

export function ctrlToLobby(d) { teardown(); document.body.classList.add('ctrl'); show('s-ctrl'); ctrlLobbyRender(d); }
