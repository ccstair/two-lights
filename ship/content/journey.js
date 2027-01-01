/* The seas that are out, in the order a crew crosses them. A new sea is a folder in seas/ and a line in this list.
   A sea is known by its id everywhere; its number is only its place here, for showing and counting. */
import { composeWorld } from './compose.js';
import frozenMere from './seas/frozen-mere/sea.js';
import heartwood from './seas/heartwood/sea.js';
import nightSea from './seas/night-sea/sea.js';
import shallows from './seas/shallows/sea.js';
import undertow from './seas/undertow/sea.js';
import warrens from './seas/warrens/sea.js';

const SEAS = [shallows, warrens, undertow, nightSea, heartwood, frozenMere];

export const JOURNEY = SEAS.map(sea => ({ ...sea, ...sea.map, map: composeWorld(sea.map) }));
const BY_ID = new Map(JOURNEY.map(sea => [sea.id, sea])), ORDER = JOURNEY.map(sea => sea.id);
export const FIRST_SEA = ORDER[0], SEA_COUNT = ORDER.length;
export const isSea = id => BY_ID.has(id);
export const seaDef = id => BY_ID.get(id);
export const seaNumber = id => ORDER.indexOf(id) + 1;
export const nextSea = id => ORDER[ORDER.indexOf(id) + 1] || null;   // null after the last
