/* The seas in the order a crew crosses them. A sea is known by its id everywhere; its number is only its place here, for showing and counting. */
import { LEVELS } from './levels.js';

const BY_ID = new Map(LEVELS.map(sea => [sea.id, sea])), ORDER = LEVELS.map(sea => sea.id);
export const FIRST_SEA = ORDER[0], SEA_COUNT = ORDER.length;
export const isSea = id => BY_ID.has(id);
export const seaDef = id => BY_ID.get(id);
export const seaNumber = id => ORDER.indexOf(id) + 1;
export const nextSea = id => ORDER[ORDER.indexOf(id) + 1] || null;   // null after the last
