import test from 'node:test';
import assert from 'node:assert/strict';

/* A guest makes one call at a time. The matchmaking service and the calls here are made of nothing: enough for net.js to dial. */
const listeners = () => { const on = {}; return { on(e, f) { (on[e] = on[e] || []).push(f); }, fire(e, x) { (on[e] || []).forEach(f => f(x)); } }; };
let calls = [];
const call = () => { const c = Object.assign(listeners(), { open: false, hungUp: false, close() { c.hungUp = true; } }); calls.push(c); return c; };
globalThis.Peer = function () { return Object.assign(listeners(), { destroyed: false, disconnected: false, destroy() { this.destroyed = true; }, connect: call }); };
const { net } = await import('../../engine/net.js');
net.on = { status() {}, light() {}, code() {}, open() {}, joined() {}, left() {}, message() {}, ended() {} };

// a guest whose matchmaker has answered, so its first call is ringing. The clock is the test's, and the guest leaves when the test is over
const ringing = t => { t.mock.timers.enable({ apis: ['setTimeout', 'Date'] }); calls = []; net.join('ABCD'); net.peer.fire('open'); t.after(() => net.leave()); return calls[0]; };
const answer = c => { c.open = true; c.fire('open'); };

test('a guest that is aboard does not call again when the matchmaker comes back', t => {
  const first = ringing(t); answer(first);
  net.peer.fire('open'); t.mock.timers.tick(60_000);
  assert.equal(calls.length, 1); assert.equal(net.conn, first);
});

test('a phone that comes back to the front while its call is ringing lets it ring', t => {
  const first = ringing(t);
  net.scheduleDial(500); t.mock.timers.tick(600); assert.equal(calls.length, 1, 'no second call while the first is ringing');
  answer(first); t.mock.timers.tick(60_000);
  assert.equal(calls.length, 1); assert.equal(net.conn, first);
});

test('a call nobody answers is hung up and made again', t => {
  const first = ringing(t);
  t.mock.timers.tick(20_000);
  assert.equal(first.hungUp, true); assert.equal(calls.length, 2); assert.equal(net.conn, calls[1]);
});

test('a code nobody is hosting yet is tried again, one call at a time', t => {
  const first = ringing(t);
  net.peer.fire('error', { type: 'peer-unavailable' }); t.mock.timers.tick(3000);
  assert.equal(first.hungUp, true); assert.equal(calls.length, 2);
  answer(calls[1]); first.fire('open'); assert.equal(net.conn, calls[1]);
});

// the matchmaker says this when a voice call finds nobody, too
test('a guest that is aboard keeps its link when the matchmaker finds nobody for something else', t => {
  const first = ringing(t); answer(first);
  net.peer.fire('error', { type: 'peer-unavailable' }); t.mock.timers.tick(60_000);
  assert.equal(first.hungUp, false); assert.equal(calls.length, 1); assert.equal(net.conn, first);
});

test('a call that fails before it is answered is made again', t => {
  const first = ringing(t);
  first.fire('error', { type: 'negotiation-failed' }); t.mock.timers.tick(2500);
  assert.equal(first.hungUp, true); assert.equal(calls.length, 2);
});

test('a link that drops is called again', t => {
  const first = ringing(t); answer(first);
  first.open = false; first.fire('close'); t.mock.timers.tick(1500);
  assert.equal(calls.length, 2); assert.equal(net.conn, calls[1]);
});

test('two phones that cannot reach each other are told so, until one answers', t => {
  const said = []; net.on.status = (s, isError) => said.push([s, !!isError]); t.after(() => { net.on.status = () => {}; });
  ringing(t); assert.match(said.at(-1)[0], /Looking for ABCD/);
  t.mock.timers.tick(12_100); assert.equal(calls.length, 2); assert.match(said.at(-1)[0], /same Wi-Fi/); assert.equal(said.at(-1)[1], true);
  net.peer.fire('error', { type: 'peer-unavailable' }); t.mock.timers.tick(2600); assert.match(said.at(-1)[0], /Looking for ABCD/, 'nobody there is another matter');
  t.mock.timers.tick(12_100); answer(calls.at(-1)); assert.equal(said.at(-1)[0], 'Connected');
});
