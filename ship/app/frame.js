/* Sixty times a second: read the thumbs, run the rules or ask for them, draw, listen. */
import { evenClock } from '../../engine/clock.js';
import { device, isRemote } from '../../engine/device.js';
import { $ } from '../../engine/dom.js';
import { net } from '../../engine/net.js';
import { quality, qualityTick, screen } from '../../engine/screen.js';
import { steering } from '../../engine/stick.js';
import { SNAP_MS, TV_SNAP_MS } from '../content/tuning.js';
import { copilot } from '../rules/copilot.js';
import { guestView, hostView, snapshot } from '../rules/snapshot.js';
import { step } from '../rules/step.js';
import { sceneHold, sceneNext } from '../rules/story.js';
import { render } from '../graphics/render.js';
import { handleEvents } from './events.js';
import { gameStarted, loadLevel, seaAfter } from './flow.js';
import { updateHud } from './hud.js';
import { forced, myInput } from './input.js';
import { updateMusic } from './mood.js';
import { pushIsDue, pushMessage, stillHeld } from './push.js';
import { rateShow } from './rating.js';
import { persistSave } from './saves.js';
import { cutTick, sceneLine } from './scenes.js';
import { ctl, session } from './session.js';
import { subTick, talkTick } from './talk.js';
import { controllers, tvSync } from './tv.js';
import { WAIT, tvWaitReason } from './waiting.js';

const runsTheSea = () => !isRemote() && !!device.mode;
const anyOpen = (...ids) => ids.some(id => !$(id).hidden);
// why the sea is held, for the others to show
function waitingFor() { return anyOpen('s-refit') ? WAIT.REFIT : device.mode === 'tv' ? tvWaitReason(controllers()) : anyOpen('s-menu') ? WAIT.MENU : WAIT.NO; }
function seaIsHeld() { return (device.mode === 'host' && (!net.connected || session.partnerPaused)) || (device.mode === 'tv' && ctl.hold) || anyOpen('s-menu', 's-refit', 's-howto', 's-wait', 's-cut'); }

const evenly = evenClock();
function frame(now) {
  if (!session.running) return;
  requestAnimationFrame(frame);
  // never more than 60 pictures a second (some screens offer 120), 30 with Cool running on or on a phone that is only a TV's controller
  const gap = now - session.lastFrame; if (gap < (quality.cool || device.mode === 'ctrl' ? 30 : 14)) return;
  const work0 = performance.now();
  const dt = Math.min(.067, evenly(gap) / 1000); session.lastFrame = now;
  subTick(dt); cutTick(dt);
  const view = runsTheSea() ? runSea(now, dt) : isRemote() ? followSea(now) : null;
  talkTick(view, dt);
  render(view, now, dt);
  if (view && device.mode !== 'ctrl') rateShow(view);
  updateMusic(view, now);
  qualityTick(gap, performance.now() - work0);
}

// this device runs the sea: play it on, tell the others, and give what there is to see
function runSea(now, dt) {
  if (device.mode === 'tv') tvSync();
  if (!seaIsHeld() && session.state && session.state.phase !== 'end') playOn(dt);
  if (session.state && session.state.events.length) { handleEvents(session.state.events); if (device.mode === 'solo' || (device.mode === 'tv' && !net.connected)) session.state.events.length = 0; }   // also while held: refit toasts and sounds
  const view = session.state ? hostView(session.state) : null; if (view) updateHud(view);
  session.saveT += dt; if (session.saveT > 2) { session.saveT = 0; persistSave(false); }
  sendSnapshot(now);
  return view;
}

function playOn(dt) {
  const st = session.state;
  if (st.scene.length) { st.sceneT += dt; if (st.sceneT > sceneHold(st.scene[0])) sceneNext(st); }
  const inputs = crewInputs(dt); steering.push = device.mode === 'tv' ? null : inputs[0];
  if (screen.hitStop > 0) { screen.hitStop -= dt; return; }
  session.acc += dt;
  while (session.acc >= 1 / 60 - 1e-6) {   // sixtieths do not add up exactly
    session.acc -= 1 / 60;
    if (step(session.state, inputs, 1 / 60) === 'next') { loadLevel(seaAfter(session.state)); if (session.state.phase === 'end') break; }
  }
}

// both players' pushes, wherever their thumbs are; the copilot's where there is no second player
function crewInputs(dt) {
  const now = performance.now(), second = () => forced[1] || copilot.update(session.state, dt);
  if (device.mode === 'tv') return [forced[0] || stillHeld(ctl.in[0], now), net.has(1) ? stillHeld(ctl.in[1], now) : second()];
  return [forced[0] || myInput(), device.mode === 'solo' ? second() : stillHeld(session.guestInput, now)];
}

function sendSnapshot(now) {
  if (device.mode === 'solo' || !net.connected || now - session.lastSnapSent < (device.mode === 'tv' ? TV_SNAP_MS : SNAP_MS)) return;
  session.lastSnapSent = now; net.send(snapshot(session.state, sceneLine(), waitingFor()));
}

// another device runs the sea: send it this player's push, and give what it last showed
function followSea(now) {
  const push = forced[device.me] || myInput(); steering.push = push;
  if (pushIsDue(push, session.lastInput, now - session.lastInputSent)) { session.lastInputSent = now; session.lastInput = push; net.send(pushMessage(push)); }
  const view = guestView(session.remote, now); if (view) updateHud(view);
  return view;
}

gameStarted.push(() => requestAnimationFrame(frame));
