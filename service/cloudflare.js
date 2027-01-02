/* Relays from Cloudflare: https://developers.cloudflare.com/realtime/turn/generate-credentials/
   env holds the two secrets of a TURN key. They stay on the site; phones get a name and password that run out. */
// it names six ways in to the same relay. Each one costs a phone time, so: the quick one, and the one that looks like any web page, for networks that let nothing else out
const WAYS = [/:3478\?transport=udp$/, /^turns:.*:443\?transport=tcp$/];

export async function rentFromCloudflare(env, seconds) {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return null;
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
    method: 'POST', headers: { authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: seconds }),
  });
  if (!r.ok) throw new Error(`Cloudflare gives no relays: ${r.status}`);
  const { iceServers } = await r.json(), relays = iceServers.filter(s => s.credential).map(s => ({ ...s, urls: s.urls.filter(u => WAYS.some(w => w.test(u))) })).filter(s => s.urls.length);
  if (!relays.length) throw new Error('Cloudflare names no relay the game can use');
  return relays;
}
