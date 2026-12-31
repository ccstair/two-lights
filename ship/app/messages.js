/* What the devices say to each other, and what each does about it. */
import { $, keepAwake } from '../../engine/dom.js';
import { clamp } from '../../engine/math.js';
import { net } from '../../engine/net.js';
import { cam } from '../../engine/screen.js';
import { voice } from '../../engine/voice.js';
import { PEER_PREFIX } from '../content/tuning.js';
import { copilot } from '../rules/copilot.js';
import { parseLevel } from '../rules/sea.js';
import { dropGem, fitGem, setStation, unfitGem } from '../rules/stations.js';
import { sceneNext, sceneSkip } from '../rules/story.js';
import { audio } from './audio.js';
import { handleEvents } from './events.js';
import { applyCommand, startGame } from './flow.js';
import { setConn, voiceButton } from './hud.js';
import { openRefit } from './refit.js';
import { selectSlot, writeSave } from './saves.js';
import { closeCut, cutAdvance, cutRemote } from './scenes.js';
import { hideScreens, show, showIntro, toast } from './screens.js';
import { ctl, session } from './session.js';
import { ctrlHello, ctrlLobbyRender, ctrlToLobby, onCtrlConnected, onCtrlDisconnected, sendLobby, tvLobby, tvLobbyRender, tvStart } from './tv.js';

net.prefix = PEER_PREFIX;

net.on = {
  status(s, isErr) { const el = net.role === 'host' ? $('host-status') : net.role === 'tv' ? $('tv-status') : $('join-status'); if (el) { el.textContent = s; el.classList.toggle('err', !!isErr); } },
  light: setConn,
  code(c) { $('wait-code').textContent = c; if (net.role !== 'guest') { $('host-code').textContent = c; $('tv-code').textContent = c; } },
  open() { voice.reconnected(); if (net.role === 'tv') tvLobbyRender(); },
  joined: onConnected, left: onDisconnected, message: onMessage, padJoined: onCtrlConnected, padLeft: onCtrlDisconnected,
  call(mc) { voice.incoming(mc); }, ended() { voice.stop(true); },
};

voice.say = toast;
voice.session = busy => audio.session(busy);
voice.wake = () => audio.wake();
voice.changed = voiceButton;

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !net.role) return;
  try { if (net.peer && net.peer.disconnected && !net.peer.destroyed) net.peer.reconnect(); } catch (e) {}
  if (net.role === 'guest' && !net.connected) net.scheduleDial(500);
  if (session.running) keepAwake();
});

function setPartnerPaused(on, why) {
  session.partnerPaused = on; if (!session.running) return;
  // why: 3 = the other player is still reading how to play, 4 = the TV is waiting for Player 1 to come back
  if (on) { $('wait-title').textContent = why === 4 ? 'Player 1\u2019s light flickered\u2026' : why === 3 ? 'Waiting for your partner\u2026' : 'Your partner paused the game'; $('wait-sub').textContent = why === 4 ? 'The TV is waiting for them to join again with its code.' : why === 3 ? 'They are still reading how to play.' : 'It carries on as soon as they tap Keep playing.'; $('wait-code').style.display = 'none'; show('s-wait'); }
  else if (!$('s-wait').hidden && net.connected) hideScreens();
}

function onConnected() {
  voice.reconnected();
  session.partnerPaused = false;
  if (net.role === 'host') { if (!session.running) { startGame('host'); show('s-howto'); } else hideScreens(); }
  else if (session.running) hideScreens();   // a guest or controller that found its way back; a fresh guest starts when the other side says hello
  net.send({ t: 'hello', v: 2 });
}

function onDisconnected() {
  if (!session.running) return;
  $('wait-title').textContent = net.role === 'host' ? 'Your partner\'s light flickered…' : 'Reconnecting to your partner…';
  $('wait-sub').textContent = net.role === 'host' ? 'Waiting for them to come back. The code is still' : 'Hold on, trying to find them again.';
  $('wait-code').style.display = net.role === 'host' ? '' : 'none';
  show('s-wait');
}

function onMessage(d, i) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'voice') { voice.partnerOn = !!d.on; voiceButton(); toast(d.on ? 'Your partner’s mic is on' : 'Your partner’s mic is off', 1800); if (!d.on && voice.on) setTimeout(() => { if (voice.on && net.connected) voice.place(); }, 400); return; }
  if (net.role === 'host' || net.role === 'tv') {
    const tv = net.role === 'tv', who = tv ? (i | 0) : 1;
    if (d.t === 'in') { const v = { x: clamp(+d.x || 0, -1, 1), y: clamp(+d.y || 0, -1, 1), h: d.h ? 1 : 0, d: d.d ? 1 : 0, at: performance.now() }; if (tv) ctl.in[who] = v; else session.guestInput = v; }
    else if (d.t !== 'cmd') return;
    else if (d.c === 'st') { const s = d.s | 0; if (tv && session.state && !net.has(1) && session.state.crew[1].st === s) { session.state.crew[1].st = -1; copilot.think = .6; } setStation(session.state, who, s); }
    else if (d.c === 'fit' && session.state) fitGem(session.state, String(d.k), d.s | 0);
    else if (d.c === 'unfit' && session.state) unfitGem(session.state, d.s | 0, String(d.k));
    else if (d.c === 'drop' && session.state) dropGem(session.state, String(d.k));
    else if (d.c === 'refit') { if (session.running) openRefit(); }
    else if (d.c === 'refitdone') { if (!$('s-refit').hidden) hideScreens(); }
    else if (d.c === 'pause') { if (tv) ctl.paused[who] = true; else setPartnerPaused(true); }
    else if (d.c === 'resume') { if (tv) ctl.paused[who] = false; else setPartnerPaused(false); }
    else if (d.c === 'ready') ctl.ready[who] = true;
    else if (d.c === 'talk') { if (session.state) sceneNext(session.state, String(d.id)); }
    else if (d.c === 'talkskip') { if (session.state) sceneSkip(session.state, String(d.id)); }
    else if (d.c === 'cutnext') cutAdvance();
    else if (d.c === 'cutskip') closeCut(true);
    else if (tv && d.c === 'start') tvStart();
    else if (tv && d.c === 'slot' && !session.running) { selectSlot(d.i | 0); tvLobbyRender(); sendLobby(); }
    else if (tv && d.c === 'clear' && !session.running) { writeSave(null, d.i | 0); tvLobbyRender(); sendLobby(); }
    else if (tv && d.c === 'lobby') { if (session.running) tvLobby(); }
    else if (tv && d.c === 'music') audio.toggleMusic();
    else if (tv && d.c === 'sound') audio.toggle();
    else if (session.state) applyCommand(d.c);
  } else if (d.t === 'hello') { if (d.tv) ctrlHello(d); else if (!session.running) { startGame('guest'); show('s-howto'); } }
  else if (d.t === 'lobby') { if (session.running) ctrlToLobby(d); else ctrlLobbyRender(d); }
  else if (d.t === 'go') { if (!session.running) { startGame('ctrl'); show('s-howto'); } }
  else if (d.t === 'save') { writeSave(d.d); }
  else if (d.t === 's' && session.remote) {
    cutRemote(d.cu);
    { const pz = d.pz | 0;
      if (pz === 2) { if ($('s-refit').hidden && $('s-menu').hidden && $('s-howto').hidden) openRefit(); }
      else { if (!$('s-refit').hidden) hideScreens(); if (!!pz !== session.partnerPaused && $('s-menu').hidden && $('s-howto').hidden) setPartnerPaused(!!pz, pz); } }
    session.remote.snaps.push({ t: performance.now(), s: d }); if (session.remote.snaps.length > 6) session.remote.snaps.shift();
    // a new sea, or this one again: nothing to blend with from before, and the camera starts on the ship
    if (d.idx !== session.remote.idx || (d.ev || []).some(e => e.e === 'level')) { session.remote.snaps.splice(0, session.remote.snaps.length - 1); session.remote.idx = d.idx; session.remote.lv = parseLevel(d.idx); cam.init = false; showIntro(d.idx); }
    if (d.ev && d.ev.length) handleEvents(d.ev);
    if (d.ph === 'end') { if (d.jl) $('end-log').textContent = d.jl; show('s-end'); } else if (!$('s-end').hidden) hideScreens();
  }
}
