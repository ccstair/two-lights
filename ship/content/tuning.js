/* How it all feels: sizes, speeds, times. Numbers to turn while playing. */
import { gTier } from './gems.js';

export const LAYOUT = 2;
export const CELL = 96, CS = CELL / 64, VIEW_W = 640;
export const SHIP_R = 30, SHIP_MAX = 285, SHIP_RESP = 3.2;
export const BULLET_SPEED = 580, BULLET_LIFE = 1.05, FIRE_INTERVAL = 0.16, LANTERN_ARC = Math.PI * 1.1;
export const SHIELD_R = 50, SHIELD_ARC = Math.PI * 0.62, SHIELD_TURN = 4.2;
export const LIGHT_MAX = 5, REGEN_EVERY = 14, INVUL = 1.4;
export const FF_PICK_R = 100, CP_R = 125, WAVE_R = 300, BEACON_R = 24, BEACON_HIT = 0.07;
export const SNAP_MS = 50, TV_SNAP_MS = 100, INPUT_MS = 33;   // the least time between two messages: a snapshot, one from a TV, a push
export const PEER_PREFIX = 'lantern-ship-v7-';
export const SAVE_KEY = 'ls-save-v2', SLOTS = 3, WALL_HURT = 195;
export const DOOR_GROUPS = ['u', 'v', 't', 'x', 'y', 'z', 'o', 'j'], TIMED = { o: 1, j: 1 }, DOOR_CH = 'UVTXYZOJ';

// how each helm drives. resp: how quickly the ship takes up the heading under the finger. top: top speed as a share of
// SHIP_MAX. drag: how fast it coasts to a stop when the finger lifts. cur: how much currents move it.
export function helmProfile(hg) {
  const T = gTier(hg), k = hg ? hg.k : '';
  switch (k) {
    case 'metal':    return { resp: 1.4 + .2 * T, top: 1.15 + .07 * T, drag: .5, cur: 1 };    // freight: slow to turn, fast once rolling, keeps rolling
    case 'ember':    return { resp: 5 + .6 * T, top: 1.02 + .03 * T, drag: 2.6, cur: 1 };     // afterburner: snaps to the finger, and dashes
    case 'mire':     return { resp: 7 + T, top: .86 + .04 * T, drag: 7, cur: .45 };            // grip: turns on a dime, stops dead, shrugs off currents
    case 'caltrops': return { resp: 2.6 + .3 * T, top: 1.05 + .05 * T, drag: 1.4, cur: .7 };
    case 'comet':    return { resp: 3.2 + .3 * T, top: 1.12 + .06 * T, drag: 1, cur: 1 };
    case 'phoenix':  return { resp: 6 + .8 * T, top: .95 + .04 * T, drag: 4, cur: .6 };
    default:         return { resp: 3.2, top: 1, drag: 1.8, cur: 1 };
  }
}

// seconds between dashes. Three Embers is meant to feel like you can dash whenever you like
export function dashCooldown(hg) { const T = gTier(hg), k = hg ? hg.k : ''; return k === 'ember' ? [3.2, 3.2, 1.8, .5][Math.min(3, T)] : k === 'phoenix' ? (T >= 2 ? 1.1 : 2.2) : (T >= 2 ? 1.6 : 3); }
export const HELM_FEEL = { metal: 'heavy: slow to turn, fast once it is rolling, and it keeps rolling. It drops flint behind', ember: 'snappy, and it dashes: tap Dash, or a second finger anywhere. More Embers, less wait between dashes', mire: 'turns on a dime and stops dead; currents barely move it. It leaves a trail of dew' };
export const HOLD_MAX = 3, DASH_SPEED = 640, DASH_T = .32, WALK_T = .5;
export const CREW_COLORS = ['#ffb347', '#5fe3d9'];
export const STATION = { HELM: 0, FRONT_LIGHT: 1, BACK_LIGHT: 2, SHIELD: 3 };   // a crew member between stations has -1
export const FIREFLY = { LOOSE: 0, ABOARD: 1, STOLEN: 2, CAGED: 3 };
export const STATIONS = ['Helm', 'Front light', 'Back light', 'Shield'];
export const ST_POS = [[22, 0], [6, -17], [-14, 15], [-25, 0]];
export const CUR_SPEED = 200, CUR_DIRS = { '<': [-1, 0], '>': [1, 0], '^': [0, -1], '_': [0, 1] };
export const ZERO = { x: 0, y: 0, h: 0, d: 0 };
