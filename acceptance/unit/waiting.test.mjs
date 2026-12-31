import test from 'node:test';
import assert from 'node:assert/strict';
import { WAIT, lostLinkCard, partnerWaitCard, tvWaitCard, tvWaitReason } from '../../ship/app/waiting.js';

const both = { seats: [true, true], ready: [true, true], paused: [false, false] };

test('the TV waits for nobody when both are aboard and playing', () => { assert.equal(tvWaitCard(both), null); assert.equal(tvWaitReason(both), WAIT.NO); });

test('the TV waits for Player 1, but sails on without Player 2', () => {
  assert.equal(tvWaitReason({ ...both, seats: [false, true] }), WAIT.PLAYER_GONE); assert.equal(tvWaitCard({ ...both, seats: [false, true] }).code, true);
  assert.equal(tvWaitCard({ ...both, seats: [true, false], ready: [true, false] }), null);
});

test('the TV says who is reading and who paused', () => {
  assert.equal(tvWaitCard({ ...both, ready: [false, false] }).sub, 'Waiting for Player 1 and Player 2');
  assert.equal(tvWaitCard({ ...both, paused: [false, true] }).sub, 'Player 2 opened the menu'); assert.equal(tvWaitReason({ ...both, paused: [false, true] }), WAIT.MENU);
});

test('only a host is shown the code when the link is lost', () => { assert.equal(lostLinkCard(true).code, true); assert.equal(lostLinkCard(false).code, false); });

test('a pause with no reason given is the partner’s menu', () => { assert.equal(partnerWaitCard().title, 'Your partner paused the game'); assert.notEqual(partnerWaitCard(WAIT.READING).title, partnerWaitCard().title); });
