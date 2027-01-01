/* What the devices say to each other, and what each does about it. */
import { $, keepAwake } from '../../engine/dom.js';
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
import { readPushMessage } from './push.js';
import { openRefit } from './refit.js';
import { selectSlot, writeSave } from './saves.js';
import { closeCut, cutAdvance, cutRemote } from './scenes.js';
import { hideScreens, show, showIntro, showWait, toast } from './screens.js';
import { ctl, session } from './session.js';
import { ctrlHello, ctrlLobbyRender, ctrlToLobby, greetCtrl, onCtrlConnected, onCtrlDisconnected, sendLobby, tvLobby, tvLobbyRender, tvStart } from './tv.js';
import { WAIT, lostLinkCard, partnerWaitCard } from './waiting.js';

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
  if (on) showWait(partnerWaitCard(why));
  else if (!$('s-wait').hidden && net.connected) hideScreens();
}

function onConnected() {
  voice.reconnected();
  session.partnerPaused = false;
  if (net.role === 'host') { if (!session.running) { startGame('host'); show('s-howto'); } else hideScreens(); return; }
  if (session.running) hideScreens();   // a guest or controller that found its way back; a fresh one starts when the other side says hello
  sayHello();
}

// The phone that called speaks first, and the device that runs the sea answers (greet, below). That device answered the call, and what the side
// that answered sends in the very turn its link opens, Chrome now and then loses: the phone then said "Connected" and stayed on the join screen.
// The phone says hello until it is answered, so a hello lost on its own way costs a second and no more
const HELLO_MS = 1000;
let helloT = 0;
function sayHello() {
  const say = () => { if (net.connected) net.send({ t: 'hello', v: 2 }); else clearInterval(helloT); };
  clearInterval(helloT); helloT = setInterval(say, HELLO_MS); say();
}

function onDisconnected() { if (session.running) showWait(lostLinkCard(net.role === 'host')); }

function onMessage(d, seat) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'voice') partnerMic(!!d.on);
  else if (net.role === 'host' || net.role === 'tv') { const who = net.role === 'tv' ? (seat | 0) : 1; if (d.t === 'hello') greet(who); else if (d.t === 'in') takePush(d, who); else if (d.t === 'cmd') obey(d, who); }
  else if (Object.hasOwn(NEWS, d.t)) NEWS[d.t](d);
}

function partnerMic(on) {
  voice.partnerOn = on; voiceButton(); toast(on ? 'Your partner’s mic is on' : 'Your partner’s mic is off', 1800);
  if (!on && voice.on) setTimeout(() => { if (voice.on && net.connected) voice.place(); }, 400);
}

/* ---- the device that runs the sea hears ---- */

// a phone said hello, so its link carries words now: say hello back, and it begins
function greet(who) { if (net.role === 'tv') greetCtrl(who); else net.send({ t: 'hello', v: 2 }); }

function takePush(d, who) { const push = readPushMessage(d, performance.now()); if (net.role === 'tv') ctl.in[who] = push; else session.guestInput = push; }

// what a guest or a controller may ask for. `who` is their place in the crew
const COMMANDS = {
  st(d, who) { takeStation(who, d.s | 0); },
  fit(d) { if (session.state) fitGem(session.state, String(d.k), d.s | 0); },
  unfit(d) { if (session.state) unfitGem(session.state, d.s | 0, String(d.k)); },
  drop(d) { if (session.state) dropGem(session.state, String(d.k)); },
  refit() { if (session.running) openRefit(); },
  refitdone() { if (!$('s-refit').hidden) hideScreens(); },
  pause(d, who) { if (net.role === 'tv') ctl.paused[who] = true; else setPartnerPaused(true); },
  resume(d, who) { if (net.role === 'tv') ctl.paused[who] = false; else setPartnerPaused(false); },
  ready(d, who) { ctl.ready[who] = true; },
  talk(d) { if (session.state) sceneNext(session.state, String(d.id)); },
  talkskip(d) { if (session.state) sceneSkip(session.state, String(d.id)); },
  cutnext() { cutAdvance(); },
  cutskip() { closeCut(true); },
};
// what only a TV's controllers may ask for
const TV_COMMANDS = {
  start() { tvStart(); },
  slot(d) { if (!session.running) { selectSlot(d.i | 0); tvLobbyRender(); sendLobby(); } },
  clear(d) { if (!session.running) { writeSave(null, d.i | 0); tvLobbyRender(); sendLobby(); } },
  lobby() { if (session.running) tvLobby(); },
  music() { audio.toggleMusic(); },
  sound() { audio.toggle(); },
};

function obey(d, who) {
  if (Object.hasOwn(COMMANDS, d.c)) COMMANDS[d.c](d, who);
  else if (net.role === 'tv' && Object.hasOwn(TV_COMMANDS, d.c)) TV_COMMANDS[d.c](d);
  else applyCommand(d.c);
}

// a lone controller may take the copilot's station; the copilot finds another
function takeStation(who, s) {
  if (net.role === 'tv' && session.state && !net.has(1) && session.state.crew[1].station === s) { session.state.crew[1].station = -1; copilot.think = .6; }
  setStation(session.state, who, s);
}

/* ---- a guest or a controller hears ---- */

const NEWS = {
  hello(d) { clearInterval(helloT); if (d.tv) ctrlHello(d); else begin('guest'); },
  lobby(d) { if (session.running) ctrlToLobby(d); else ctrlLobbyRender(d); },
  go() { begin('ctrl'); },
  save(d) { writeSave(d.d); },
  s(d) { if (session.remote) takeSnapshot(d); },
};

function begin(mode) { if (!session.running) { startGame(mode); show('s-howto'); } }

function takeSnapshot(d) {
  cutRemote(d.cu);
  followWait(d.pz | 0);
  keepSnapshot(session.remote, d);
  if (d.ev && d.ev.length) handleEvents(d.ev);
  if (d.ph === 'end') { if (d.jl) $('end-log').textContent = d.jl; show('s-end'); } else if (!$('s-end').hidden) hideScreens();
}

// the sea is held, or let go, on the device that runs it: show the same here, unless this player is busy with a screen of their own
function followWait(why) {
  const busy = !$('s-menu').hidden || !$('s-howto').hidden;
  if (why === WAIT.REFIT) { if ($('s-refit').hidden && !busy) openRefit(); return; }
  if (!$('s-refit').hidden) hideScreens();
  if (!!why !== session.partnerPaused && !busy) setPartnerPaused(!!why, why);
}

function keepSnapshot(remote, d) {
  remote.snaps.push({ t: performance.now(), s: d }); if (remote.snaps.length > 6) remote.snaps.shift();
  // a new sea, or this one again: nothing to blend with from before, and the camera starts on the ship
  if (d.idx !== remote.idx || (d.ev || []).some(e => e.e === 'level')) { remote.snaps.splice(0, remote.snaps.length - 1); remote.idx = d.idx; remote.lv = parseLevel(d.idx); cam.init = false; showIntro(d.idx); }
}
