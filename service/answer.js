/* What the game's site says to a phone that asks for relays. The phone's half is engine/relays.js. */

// longer than an evening's play. A phone asks for new ones when half of it is gone
const SECONDS = 12 * 3600;
const say = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

// rent: given how many seconds, a promise of relays as an RTCPeerConnection wants them, or of null where none were ever set up. One for each company there is to rent from
export async function answerRelays(rent) {
  let relays; try { relays = await rent(SECONDS); } catch (e) { console.error(e.message); return say(502, { error: 'the relay service does not answer' }); }
  return relays ? say(200, { relays, seconds: SECONDS }) : say(503, { error: 'no relays are set up' });
}
