/* Sixty times a second: read the thumbs, run the rules or ask for them, draw, listen. */
import { device, isRemote } from '../../engine/device.js';
import { $ } from '../../engine/dom.js';
import { net } from '../../engine/net.js';
import { quality, qualityTick, screen } from '../../engine/screen.js';
import { steering } from '../../engine/stick.js';
import { INPUT_MS, SNAP_MS, ZERO } from '../content/tuning.js';
import { copilot } from '../rules/copilot.js';
import { guestView, hostView, snapshot } from '../rules/snapshot.js';
import { step } from '../rules/step.js';
import { sceneHold, sceneNext } from '../rules/story.js';
import { render } from '../graphics/render.js';
import { handleEvents } from './events.js';
import { gameStarted, loadLevel } from './flow.js';
import { updateHud } from './hud.js';
import { forced, myInput } from './input.js';
import { updateMusic } from './mood.js';
import { rateShow } from './rating.js';
import { persistSave } from './saves.js';
import { cutTick, sceneLine } from './scenes.js';
import { ctl, session } from './session.js';
import { subTick, talkTick } from './talk.js';
import { tvSync } from './tv.js';

// why the sea is held, for the others to show: 0 it is not, 1 the menu, 2 the refit, 3 someone is reading how to play, 4 player 1 is gone
function waitingFor() { return !$('s-refit').hidden ? 2 : device.mode === 'tv' ? (!net.has(0) ? 4 : ctl.paused.some(Boolean) ? 1 : [0, 1].some(k => net.has(k) && !ctl.ready[k]) ? 3 : 0) : !$('s-menu').hidden ? 1 : 0; }

// another device repeats its push at least every 400 ms. One not heard from for LET_GO_MS has let go, or its link is stuck
const LET_GO_MS = 1200;
const stillHeld = push => push && performance.now() - push.at < LET_GO_MS ? push : ZERO;
function frame(now) {
  if (!session.running) return;
  requestAnimationFrame(frame);
  // never more than 60 pictures a second (some screens offer 120), 30 with Cool running on or on a phone that is only a TV's controller
  const gap = now - session.lastFrame; if (gap < (quality.cool || device.mode === 'ctrl' ? 30 : 14)) return;
  const work0 = performance.now();
  const dt = Math.min(.067, gap / 1000); session.lastFrame = now;
  subTick(dt); cutTick(dt);
  let view = null;
  if (device.mode === 'host' || device.mode === 'solo' || device.mode === 'tv') {
    if (device.mode === 'tv') tvSync();
    const paused = (device.mode === 'host' && (!net.connected || session.partnerPaused)) || (device.mode === 'tv' && ctl.hold) || !$('s-menu').hidden || !$('s-refit').hidden || !$('s-howto').hidden || !$('s-wait').hidden || !$('s-cut').hidden;
    if (!paused && session.state && session.state.phase !== 'end') {
      if (session.state.scene.length) { session.state.sceneT += dt; if (session.state.sceneT > sceneHold(session.state.scene[0])) sceneNext(session.state); }
      const inputs = device.mode === 'tv' ? [forced[0] || stillHeld(ctl.in[0]), net.has(1) ? stillHeld(ctl.in[1]) : (forced[1] || copilot.update(session.state, dt))]
        : [forced[0] || myInput(), device.mode === 'solo' ? (forced[1] || copilot.update(session.state, dt)) : stillHeld(session.guestInput)];
      steering.push = device.mode === 'tv' ? null : inputs[0];
      if (screen.hitStop > 0) screen.hitStop -= dt;
      else {
        session.acc += dt;
        while (session.acc >= 1 / 60) {
          session.acc -= 1 / 60;
          if (step(session.state, inputs, 1 / 60) === 'next') { loadLevel(session.state.idx + 1); if (session.state.phase === 'end') break; }
        }
      }
    }
    if (session.state && session.state.events.length) { handleEvents(session.state.events); if (device.mode === 'solo' || (device.mode === 'tv' && !net.connected)) session.state.events.length = 0; }   // also while paused: refit toasts and sounds
    view = session.state ? hostView(session.state) : null;
    if (view) updateHud(view);
    session.saveT += dt; if (session.saveT > 2) { session.saveT = 0; persistSave(false); }
    if ((device.mode === 'host' || device.mode === 'tv') && net.connected && now - session.lastSnapSent >= (device.mode === 'tv' ? 100 : SNAP_MS)) { session.lastSnapSent = now; net.send(snapshot(session.state, sceneLine(), waitingFor())); }
  } else if (isRemote()) {
    const inp = forced[device.me] || myInput(); steering.push = inp;
    if (now - session.lastInputSent >= INPUT_MS && (!session.lastInput || inp.x !== session.lastInput.x || inp.y !== session.lastInput.y || inp.h !== session.lastInput.h || inp.d !== session.lastInput.d || now - session.lastInputSent > 400)) {
      session.lastInputSent = now; session.lastInput = inp; net.send({ t: 'in', x: Math.round(inp.x * 100) / 100, y: Math.round(inp.y * 100) / 100, h: inp.h, d: inp.d });
    }
    view = guestView(session.remote, now); if (view) updateHud(view);
  }
  talkTick(view, dt);
  render(view, now, dt);
  if (view && device.mode !== 'ctrl') rateShow(view);
  updateMusic(view, now);
  qualityTick(gap, performance.now() - work0);
}

gameStarted.push(() => requestAnimationFrame(frame));
