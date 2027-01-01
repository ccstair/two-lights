/* What each action does when it is asked for and ready. Says whether it happened: then it has to rest. Names and times are in ship/content/actions.js. */
import { actionAt, actionRest } from '../content/actions.js';
import { DASH_SPEED, DASH_T, STATION } from '../content/tuning.js';

// in the direction of the push, or dead ahead with the stick at rest
function dash(st, inp, mag) {
  const { ship } = st; if (ship.dash > 0) return false;
  const m0 = Math.hypot(inp.x, inp.y), ux = mag > .2 ? inp.x / m0 : Math.cos(ship.a), uy = mag > .2 ? inp.y / m0 : Math.sin(ship.a);
  ship.dash = DASH_T; ship.vx = ux * DASH_SPEED; ship.vy = uy * DASH_SPEED; ship.inv = Math.max(ship.inv, DASH_T + .1);
  st.stats.dashes++; st.events.push({ e: 'dash', x: ship.x, y: ship.y }); return true;
}

export const ACTS = { dash, blaze: dash };

// asked for with a tap of its own, never by reaching
export function act(st, s, inp, mag) {
  const A = actionAt(st.lv, st.gems, s), { ship } = st; if (!A || actionRest(ship, s) > 0 || !ACTS[A.id](st, inp, mag, s)) return;
  if (s === STATION.HELM) ship.dashCool = A.every; else { ship.rests = ship.rests || [0, 0, 0, 0]; ship.rests[s] = A.every; }
}
export function restActions(ship, dt) { ship.dashCool = Math.max(0, ship.dashCool - dt); if (ship.rests) ship.rests = ship.rests.map(t => Math.max(0, t - dt)); }
