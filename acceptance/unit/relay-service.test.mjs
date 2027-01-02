import test from 'node:test';
import assert from 'node:assert/strict';
import { answerRelays } from '../../service/answer.js';
import { rentFromCloudflare } from '../../service/cloudflare.js';

const ENV = { TURN_KEY_ID: 'key', TURN_KEY_API_TOKEN: 'secret' };
// what Cloudflare's documentation shows
const ANSWER = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }, { username: 'u', credential: 'p', urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:3478?transport=tcp', 'turns:turn.cloudflare.com:5349?transport=tcp', 'turn:turn.cloudflare.com:443?transport=udp', 'turn:turn.cloudflare.com:80?transport=tcp', 'turns:turn.cloudflare.com:443?transport=tcp'] }] };
const cloudflare = (t, status, body) => { const calls = []; t.mock.method(globalThis, 'fetch', async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status }); }); return calls; };

test('Cloudflare is asked with the secret, and two ways in are enough', async t => {
  const calls = cloudflare(t, 201, ANSWER), relays = await rentFromCloudflare(ENV, 600);
  assert.equal(calls[0].url, 'https://rtc.live.cloudflare.com/v1/turn/keys/key/credentials/generate-ice-servers');
  assert.equal(calls[0].init.headers.authorization, 'Bearer secret'); assert.deepEqual(JSON.parse(calls[0].init.body), { ttl: 600 });
  assert.deepEqual(relays, [{ username: 'u', credential: 'p', urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'] }]);
});

test('a site without the secret has no relays, and asks nobody', async t => { const calls = cloudflare(t, 201, ANSWER); assert.equal(await rentFromCloudflare({}, 600), null); assert.equal(calls.length, 0); });

test('a phone gets the relays, how long they are good for, and nothing is kept on the way', async () => {
  const r = await answerRelays(async () => [{ urls: 'turn:x' }]); assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store');
  const { relays, seconds } = await r.json(); assert.deepEqual(relays, [{ urls: 'turn:x' }]); assert.ok(seconds >= 3600);
});

test('no relays, or a service that is down, is said and the secret is not', async t => {
  assert.equal((await answerRelays(async () => null)).status, 503);
  t.mock.method(console, 'error', () => {}); cloudflare(t, 403, { error: 'secret' });
  const r = await answerRelays(s => rentFromCloudflare(ENV, s)); assert.equal(r.status, 502); assert.doesNotMatch(await r.text(), /secret/);
});
