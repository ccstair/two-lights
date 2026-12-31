/* Starting, and moving on to the next sea. */
import { device, isRemote } from '../../engine/device.js';
import { $, keepAwake } from '../../engine/dom.js';
import { net } from '../../engine/net.js';
import { cam, particles, resize, rings, screen } from '../../engine/screen.js';
import { stats } from '../../engine/stats.js';
import { touch } from '../../engine/stick.js';
import { LEVELS } from '../content/levels.js';
import { copilot } from '../rules/copilot.js';
import { logLine } from '../rules/log.js';
import { newState } from '../rules/state.js';
import { fog, mini } from '../graphics/map.js';
import { flies } from '../graphics/sea.js';
import { applyCrewColors, setConn, voiceButton } from './hud.js';
import { openRefit } from './refit.js';
import { loadSave, persistSave, writeSave } from './saves.js';
import { openCut } from './scenes.js';
import { hideScreens, show, showIntro } from './screens.js';
import { session } from './session.js';
import { dlgReset } from './talk.js';
import { titles } from '../graphics/overlay.js';

export const gameStarted = [];   // called when a game begins on this device

export function startGame(asMode) {
  device.mode = asMode; device.me = asMode === 'guest' ? 1 : asMode === 'ctrl' ? session.ctrlMe : 0; applyCrewColors(); stats.send('/play/' + asMode);
  document.body.classList.toggle('ctrl', device.mode === 'ctrl');
  hideScreens(); $('hud').hidden = false; $('stations').classList.add('on'); mini.classList.toggle('on', device.mode !== 'ctrl'); $('btn-voice').hidden = device.mode === 'solo' || device.mode === 'tv' || device.mode === 'ctrl'; voiceButton();
  particles.length = 0; rings.length = 0; flies.length = 0; screen.hitStop = 0; screen.zoom = 1; screen.kick = 0; titles.guardian = titles.phase = null; cam.init = false; session.hudCache = ''; session.introShownFor = -1; session.armed = null; session.lastSaveJson = ''; session.saveT = 0; fog.idx = -1; fog.pending = null;
  if (!isRemote()) {
    const sv = loadSave();
    session.state = sv ? newState(sv.idx, null, { gems: sv.gems, hold: sv.hold, resume: sv, log: sv.log }) : newState(0);
    fog.pending = sv && sv.fog ? sv.fog : null;
    if (device.mode === 'solo' || (device.mode === 'tv' && !net.has(1))) { session.state.crew[1].station = -1; copilot.reset(); session.copilotTip = device.mode === 'solo'; }
    session.freshStart = !sv; showIntro(session.state.idx); if (!sv) writeSave(null); persistSave(true); stats.send(sv ? `/sea-${session.state.idx + 1}/resume` : '/sea-1/start');
  }
  else session.remote = { snaps: [], lv: null, idx: -1 };
  session.running = true; session.lastFrame = performance.now(); session.acc = 0;
  resize(); keepAwake();
  if (device.mode === 'solo') setConn('ok');
  gameStarted.forEach(f => f());
}

function finishEnd() { session.state.phase = 'end'; $('end-log').textContent = logLine(session.state.log); show('s-end'); writeSave(null); if (device.mode === 'host') net.send({ t: 'save', d: null }); }

export function loadLevel(idx) {
  const prev = session.state.phase;
  if (idx >= LEVELS.length) { if (prev === 'victory') { session.state.phase = 'finale'; openCut('finale', finishEnd); } else finishEnd(); return; }
  const crew = session.state.crew.map(c => ({ station: c.station, travel: 0 }));
  session.state = newState(idx, crew, { gems: session.state.gems, hold: session.state.hold, log: session.state.log }); cam.init = false; showIntro(idx); stats.send(`/sea-${idx + 1}/start`); copilot.reset(); dlgReset(); session.state.events.push({ e: 'level', idx }); session.armed = null; persistSave(true);
  // a scene first, when there is one: the nest after a sea, the drift after the theft, the dock on a fresh start. Then the refit
  const scene = prev === 'complete' ? { 1: 'nest1', 2: 'nest2', 4: 'nest4' }[idx] : prev === 'theft' ? 'theft' : prev === 'end' ? 'intro' : null;
  const refit = () => { if (idx > 0 && (session.state.gems.some(Boolean) || session.state.hold.length)) setTimeout(() => { if (session.running && session.state && session.state.idx === idx && $('s-menu').hidden && $('s-howto').hidden && $('s-wait').hidden && $('s-cut').hidden) openRefit(); }, scene ? 400 : 1200); };
  if (scene) openCut(scene, refit); else refit();
}

export function teardown() {
  session.running = false; device.mode = null; session.state = null; session.remote = null; session.partnerPaused = false; touch.active = false; session.armed = null;
  $('hud').hidden = true; $('stations').classList.remove('on'); mini.classList.remove('on'); $('hold').classList.remove('on'); $('intro').classList.remove('show'); $('toast').classList.remove('show');
  document.body.classList.remove('ctrl');
}

export function applyCommand(c) {
  if (!session.state) return;
  if (c === 'restart') loadLevel(session.state.idx);
  else if (c === 'skip') loadLevel(Math.min(LEVELS.length - 1, session.state.idx + 1));
  else if (c === 'again') { session.state.log = {}; hideScreens(); loadLevel(0); }
}
