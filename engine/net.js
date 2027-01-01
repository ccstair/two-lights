/* Phone to phone, or phones to a TV, over WebRTC. PeerJS introduces them; nothing passes through a server of ours.
   This knows seats and messages, not what the messages mean: a game sets net.prefix and fills in net.on. */

// A flat battery or a lost signal says no goodbye: the link turns "disconnected", and PeerJS waits for "failed", which can take minutes. A link that has
// not come back by itself in LOST_MS is closed here, and everyone is told as if the phone had hung up
const LOST_MS = 2500;
function closeWhenLost(c) {
  const pc = c.peerConnection; if (!pc) return; let timer = 0;
  pc.addEventListener('iceconnectionstatechange', () => { clearTimeout(timer); if (/disconnected|failed/.test(pc.iceConnectionState)) timer = setTimeout(() => { try { c.close(); } catch (e) {} }, LOST_MS); });
}
// A guest's call that has not been answered in RING_MS is hung up and made again. A TV keeps a seat for a call for 10 s, and has let go of it by then
const RING_MS = 12000;
export const net = {
  peer: null, conn: null, conns: [null, null], code: null, role: null, wantReconnect: false, retryT: null, rangAt: 0,
  prefix: '',   // goes before every code, so games and versions that cannot talk never meet
  // what a game hears: status(text, isError), light('ok' | 'warn'), code(letters), open(), joined(), left(), message(data, seat), call(mediaCall), ended(), and for a TV padJoined(seat), padLeft(seat)
  on: {},
  status(s, isErr) { this.on.status(s, isErr); },
  genCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; },
  host(asTv) {
    this.role = asTv ? 'tv' : 'host'; this.code = this.genCode(); this.wantReconnect = true;
    this.on.code(this.code);
    this.status('Connecting to the matchmaking service…'); this.destroyPeer();
    const p = this.peer = new Peer(this.prefix + this.code, { debug: 1 });
    p.on('open', () => { if (this.peer !== p) return; this.status(asTv ? '' : 'Waiting for your partner…'); this.on.light('warn'); this.on.open(); });
    p.on('connection', c => {
      if (this.peer !== p) return;
      if (this.role === 'tv') { const i = this.conns.findIndex(x => !x); if (i < 0) { c.close(); return; } this.attachCtrl(c, i); return; }
      if (this.conn && this.conn.open) { c.close(); return; } this.attach(c);
    });
    p.on('call', mc => { if (this.peer === p && this.role !== 'tv') this.on.call(mc); });
    p.on('disconnected', () => { if (this.peer === p && this.wantReconnect) setTimeout(() => { try { if (this.peer === p && !p.destroyed) p.reconnect(); } catch (e) {} }, 800); });
    p.on('error', err => { if (this.peer !== p) return; if (err.type === 'unavailable-id') { this.host(asTv); return; } this.status(friendlyError(err), true); this.on.light('warn'); });
  },
  // the TV: up to two phones, each the controller for one player
  attachCtrl(c, i) {
    this.conns[i] = c;
    c.on('open', () => { if (this.conns[i] !== c) return; closeWhenLost(c); this.on.light('ok'); this.on.padJoined(i); });
    c.on('data', d => { if (this.conns[i] === c) this.on.message(d, i); });
    const gone = () => { if (this.conns[i] !== c) return; this.conns[i] = null; if (!this.connected) this.on.light('warn'); this.on.padLeft(i); };
    c.on('close', gone); c.on('error', gone);
    setTimeout(() => { if (this.conns[i] === c && !c.open) { try { c.close(); } catch (e) {} this.conns[i] = null; } }, 10000);   // a phone that never finished connecting frees its seat
  },
  has(i) { const c = this.conns[i]; return !!(c && c.open); },
  sendTo(i, msg) { const c = this.conns[i]; if (c && c.open) { try { c.send(msg); } catch (e) {} } },
  join(code) {
    this.role = 'guest'; this.code = code; this.wantReconnect = true; this.on.code(code);
    this.status('Connecting to the matchmaking service…'); this.destroyPeer();
    const p = this.peer = new Peer({ debug: 1 });
    p.on('open', () => { if (this.peer === p) { this.dial(); this.on.open(); } });
    p.on('call', mc => { if (this.peer === p) this.on.call(mc); });
    p.on('disconnected', () => { if (this.peer === p && this.wantReconnect) setTimeout(() => { try { if (this.peer === p && !p.destroyed) p.reconnect(); } catch (e) {} }, 800); });
    p.on('error', err => {
      if (this.peer !== p) return;
      if (err.type === 'peer-unavailable') { this.status('No game with that code yet. Is your partner on the "Your code" screen? If it is, reload both phones: one may have an older version. Trying again…', true); this.hangUp(); this.scheduleDial(2500); return; }
      this.status(friendlyError(err), true); this.on.light('warn');
    });
  },
  // A guest makes one call at a time, however often it is asked to: by the matchmaker coming back, the page coming to the front, a retry. A second call
  // takes a second seat at a TV or is refused by a host, and this side would listen to it and no longer to the link that works
  dial() {
    if (!this.peer || this.peer.destroyed || this.role !== 'guest' || this.connected) return;
    if (this.conn) { const left = RING_MS - (Date.now() - this.rangAt); if (left > 0) { this.scheduleDial(left); return; } this.hangUp(); }
    this.status('Looking for ' + this.code + '…'); this.rangAt = Date.now();
    const c = this.peer.connect(this.prefix + this.code, { serialization: 'json', reliable: true }); if (c) this.attach(c);
    this.scheduleDial(RING_MS);
  },
  scheduleDial(ms) { clearTimeout(this.retryT); if (this.wantReconnect) this.retryT = setTimeout(() => this.dial(), ms); },
  // give up a call that was never answered, and hear no more of it. A link that is up is left alone
  hangUp() { const c = this.conn; if (!c || c.open) return; this.conn = null; try { c.close(); } catch (e) {} },
  attach(c) {
    this.conn = c;
    c.on('open', () => { if (this.conn !== c) return; closeWhenLost(c); this.on.light('ok'); this.status('Connected'); this.on.joined(); });
    c.on('data', d => { if (this.conn === c) this.on.message(d); });
    c.on('close', () => { if (this.conn !== c) return; this.conn = null; this.on.light('warn'); this.on.left(); if (this.role === 'guest') this.scheduleDial(1200); });
    c.on('error', () => { if (this.conn !== c) return; this.on.light('warn'); if (this.role === 'guest') { this.hangUp(); this.scheduleDial(2000); } });
  },
  send(msg) { if (this.role === 'tv') { this.conns.forEach(c => { if (c && c.open) { try { c.send(msg); } catch (e) {} } }); return; } const c = this.conn; if (c && c.open) { try { c.send(msg); } catch (e) {} } },
  get connected() { return this.role === 'tv' ? this.conns.some(c => c && c.open) : !!(this.conn && this.conn.open); },
  destroyPeer() { clearTimeout(this.retryT); if (this.peer) { try { this.peer.destroy(); } catch (e) {} } this.peer = null; this.conn = null; this.conns = [null, null]; },
  leave() { this.wantReconnect = false; this.on.ended(); this.destroyPeer(); this.role = null; },
};

function friendlyError(err) {
  switch (err.type) {
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed': return 'Could not reach the matchmaking service. Check the connection and try again.';
    case 'browser-incompatible': return 'This browser cannot make direct connections. Try Safari or Chrome.';
    default: return 'Connection problem: ' + (err.type || err.message || 'unknown');
  }
}
