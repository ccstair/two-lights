import test from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_DEF } from '../../ship/content/shadows.js';
import { spawnEnemy } from '../../ship/rules/combat.js';
import { mindOf } from '../../ship/rules/minds.js';
import { DT, quietSea } from './sea.mjs';

// the Shell King in open water, a little way from the ship, about to make its first move
function readyKing(health) {
  const st = quietSea(), { ship } = st, king = spawnEnemy(st, 'boss', ship.x + 200, ship.y); Object.assign(king, { variant: 'king', hp: BOSS_DEF.king.hp * health, r: BOSS_DEF.king.r, phase: 3, cool: 0 });
  const think = () => { const go = { d: 200, ux: -1, uy: 0, tx: 0, ty: 0, speed: 0, lock: false }; mindOf(st, king)(st, king, go, { dt: DT, ship, openSide: 0 }); };
  return { king, think, until: mode => { for (let i = 0; i < 600; i++) { think(); if (king.mode === mode) return i * DT; } assert.fail(`the king never got to "${mode}"`); } };
}

test('a wounded Shell King charges twice in a row, then rests', () => {
  const { king, until } = readyKing(.4);
  until('charge'); until(''); assert.equal(king.cool, .4); until('charge'); until(''); assert.equal(king.cool, 1.8);
});

test('a healthy Shell King rests after one charge', () => { const { king, until } = readyKing(1); until('charge'); until(''); assert.equal(king.cool, 1.8); });
