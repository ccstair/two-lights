/* Two phones whose networks will not let them through to each other talk through a relay. Relays cost money, so their passwords are short-lived and asked for only when somebody wants to play together.
   This knows when to ask and what to do meanwhile. Who runs the relays, and how they are paid for, is the business of whoever answers. */

// tells a phone its own address as the other sees it, which is enough between most networks. Free, and no password
export const STUN = { urls: 'stun:stun.l.google.com:19302' };
// a call waits WAIT_MS for the answer, then goes without. Who did not answer is not asked again for AGAIN_MS
const WAIT_MS = 3000, AGAIN_MS = 30000;

// for a game that has none
export const NO_RELAYS = { servers: () => [STUN], waiting: () => false };

// ask: gives a promise of { relays: [{ urls, username, credential }], seconds }, how long they are good for
export function relayBook(ask, now = () => Date.now()) {
  let relays = [], askAt = 0, waitUntil = 0;
  // half the time is left for the game itself: a link made with a password should outlast it
  const learn = answer => { relays = readRelays(answer); askAt = now() + answer.seconds * 1000 / 2; };
  const look = () => {
    const t = now(); if (t < askAt) return;
    relays = []; askAt = t + AGAIN_MS; waitUntil = t + WAIT_MS;
    ask().then(learn).catch(() => {}).then(() => { waitUntil = 0; });   // without relays most phones still reach each other
  };
  return {
    servers() { look(); return [STUN, ...relays]; },   // for an RTCPeerConnection, as far as is known now
    waiting() { look(); return now() < waitUntil; },   // better not to call yet
  };
}

// a browser will not connect at all with one server in its list that it cannot read, so an answer is taken whole or not at all
function readRelays(answer) {
  const { relays, seconds } = answer, text = s => typeof s === 'string' && s !== '', isRelay = r => { const urls = [].concat(r.urls); return urls.length > 0 && urls.every(u => /^turns?:/.test(u)) && text(r.username) && text(r.credential); };
  if (!(seconds > 0) || !relays.length || !relays.every(isRelay)) throw new Error('not a list of relays');
  return relays;
}

// the usual one to ask: an address on the game's own site
export const askSite = url => async () => { const r = await fetch(url); if (!r.ok) throw new Error('no relays: ' + r.status); return r.json(); };
