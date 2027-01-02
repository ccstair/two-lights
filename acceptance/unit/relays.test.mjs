import test from 'node:test';
import assert from 'node:assert/strict';
import { STUN, relayBook } from '../../engine/relays.js';

const RELAY = { urls: 'turn:relay.example:3478', username: 'u', credential: 'p' };
const settle = () => new Promise(ok => setImmediate(ok));
// a book whose clock and whose answers are the test's
const book = answers => { const b = { at: 0, asked: 0 }; b.book = relayBook(() => { b.asked++; const a = answers.shift(); return a instanceof Error ? Promise.reject(a) : Promise.resolve(a); }, () => b.at); return b; };

test('nothing is asked until somebody wants to play together', () => { assert.equal(book([]).asked, 0); });

test('a call waits for the relays, and then has them', async () => {
  const b = book([{ relays: [RELAY], seconds: 3600 }]);
  assert.equal(b.book.waiting(), true); assert.deepEqual(b.book.servers(), [STUN]); await settle();
  assert.equal(b.book.waiting(), false); assert.deepEqual(b.book.servers(), [STUN, RELAY]); assert.equal(b.asked, 1);
});

test('a site that does not answer holds a call up for 3 s and no longer', () => {
  const b = book([new Promise(() => {})]);
  assert.equal(b.book.waiting(), true); b.at = 2900; assert.equal(b.book.waiting(), true); b.at = 3100; assert.equal(b.book.waiting(), false); assert.deepEqual(b.book.servers(), [STUN]);
});

test('relays that come late are used all the same', async () => {
  let come; const b = book([new Promise(ok => { come = ok; })]); b.book.waiting(); b.at = 5000;
  come({ relays: [RELAY], seconds: 3600 }); await settle(); assert.deepEqual(b.book.servers(), [STUN, RELAY]);
});

test('a site with no relays is not asked again at once, but is in a while', async () => {
  const b = book([new Error('404'), { relays: [RELAY], seconds: 3600 }]); b.book.waiting(); await settle();
  assert.equal(b.book.waiting(), false); assert.deepEqual(b.book.servers(), [STUN]); assert.equal(b.asked, 1);
  b.at = 31_000; assert.equal(b.book.waiting(), true); await settle(); assert.deepEqual(b.book.servers(), [STUN, RELAY]);
});

test('a password is replaced when half its time is gone', async () => {
  const b = book([{ relays: [RELAY], seconds: 3600 }, { relays: [{ ...RELAY, credential: 'new' }], seconds: 3600 }]); b.book.waiting(); await settle();
  b.at = 1_799_000; b.book.servers(); assert.equal(b.asked, 1);
  b.at = 1_801_000; assert.equal(b.book.waiting(), true); await settle(); assert.equal(b.book.servers()[1].credential, 'new');
});

// a browser refuses to connect at all when one server in the list makes no sense
test('an answer that makes no sense is no answer', async () => {
  for (const bad of [null, 'hello', {}, { relays: 'x', seconds: 9 }, { relays: [RELAY] }, { relays: [], seconds: 9 }, { relays: [null], seconds: 9 }, { relays: [{ ...RELAY, urls: 'https://x' }], seconds: 9 }, { relays: [{ urls: RELAY.urls }], seconds: 9 }, { relays: [{ ...RELAY, urls: [] }], seconds: 9 }]) {
    const b = book([bad]); b.book.waiting(); await settle(); assert.deepEqual(b.book.servers(), [STUN], JSON.stringify(bad));
  }
});
