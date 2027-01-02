/* A relay for the tests: as much of TURN (RFC 8656, over UDP) as two browsers on this machine need, with a name and password they must get right. */
const dgram = require('dgram'), crypto = require('crypto');

const COOKIE = 0x2112a442, REALM = 'test', USER = 'sailor', PASSWORD = crypto.randomBytes(8).toString('hex');
const KEY = crypto.createHash('md5').update(`${USER}:${REALM}:${PASSWORD}`).digest();
const ASK = { binding: 1, allocate: 3, refresh: 4, permit: 8, channel: 9 }, SEND = 0x16, DATA = 0x17, YES = 0x100, NO = 0x110;
const HAS = { user: 6, proof: 8, error: 9, channel: 0xc, lifetime: 0xd, peer: 0x12, data: 0x13, realm: 0x14, nonce: 0x15, relayed: 0x16, mapped: 0x20 };

const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const attribute = (type, value) => { const b = Buffer.alloc(4 + Math.ceil(value.length / 4) * 4); b.writeUInt16BE(type, 0); b.writeUInt16BE(value.length, 2); value.copy(b, 4); return b; };
const proof = (head, body) => { const h = Buffer.from(head); h.writeUInt16BE(body.length + 24, 2); return crypto.createHmac('sha1', KEY).update(h).update(body).digest(); };
// an address goes over the wire mixed with the cookie, so that no router on the way rewrites it
const address = ({ address, port }) => { const b = Buffer.alloc(8); b[1] = 1; b.writeUInt16BE(port ^ (COOKIE >>> 16), 2); b.writeUInt32BE((address.split('.').reduce((n, x) => n * 256 + +x, 0) ^ COOKIE) >>> 0, 4); return b; };
const readAddress = b => { const ip = (b.readUInt32BE(4) ^ COOKIE) >>> 0; return { port: b.readUInt16BE(2) ^ (COOKIE >>> 16), address: [24, 16, 8, 0].map(s => (ip >>> s) & 255).join('.') }; };
const name = a => `${a.address}:${a.port}`;

function read(msg) {
  const has = {}; let proven = false;
  for (let i = 20; i + 4 <= msg.length;) {
    const type = msg.readUInt16BE(i), size = msg.readUInt16BE(i + 2), value = msg.subarray(i + 4, i + 4 + size);
    if (type === HAS.proof) proven = value.equals(proof(msg.subarray(0, 20), msg.subarray(20, i)));
    has[type] = has[type] || value; i += 4 + Math.ceil(size / 4) * 4;
  }
  return { type: msg.readUInt16BE(0), id: msg.subarray(4, 20), has, proven };
}
function write(type, id, parts, signed) {
  const head = Buffer.concat([Buffer.alloc(4), id]); let body = Buffer.concat(parts); head.writeUInt16BE(type, 0);
  if (signed) body = Buffer.concat([body, attribute(HAS.proof, proof(head, body))]);
  head.writeUInt16BE(body.length, 2); return Buffer.concat([head, body]);
}

async function startRelay() {
  const door = dgram.createSocket('udp4'), places = new Map(), relay = { carried: 0 };   // carried: packets passed on, so a test can tell that the relay was used
  const bound = s => new Promise((ok, no) => { s.once('error', no); s.bind(0, '127.0.0.1', ok); });
  const carry = (place, to, data) => { relay.carried++; place.out.send(data, to.port, to.address); };

  async function allocate(from) {
    const out = dgram.createSocket('udp4'), place = { out, channels: new Map(), numbers: new Map() }; await bound(out); places.set(name(from), place);
    out.on('message', (data, peer) => {
      const number = place.numbers.get(name(peer)), head = Buffer.alloc(4); head.writeUInt16BE(number || 0, 0); head.writeUInt16BE(data.length, 2);
      door.send(number ? Buffer.concat([head, data]) : write(DATA, Buffer.concat([u32(COOKIE), crypto.randomBytes(12)]), [attribute(HAS.peer, address(peer)), attribute(HAS.data, data)]), from.port, from.address);
    });
    return place;
  }

  door.on('message', async (msg, from) => {
    let place = places.get(name(from)); const answer = (...a) => door.send(write(...a), from.port, from.address);
    if (msg[0] >> 6 === 1) { const to = place && place.channels.get(msg.readUInt16BE(0)); if (to) carry(place, to, msg.subarray(4, 4 + msg.readUInt16BE(2))); return; }
    if (msg.length < 20) return;
    const { type, id, has, proven } = read(msg);
    if (type === SEND) { if (place) carry(place, readAddress(has[HAS.peer]), has[HAS.data]); return; }
    if (type === ASK.binding) { answer(type | YES, id, [attribute(HAS.mapped, address(from))]); return; }
    if (!Object.values(ASK).includes(type)) return;
    if (!proven || String(has[HAS.user]) !== USER) { answer(type | NO, id, [attribute(HAS.error, Buffer.from([0, 0, 4, 1])), attribute(HAS.realm, Buffer.from(REALM)), attribute(HAS.nonce, Buffer.from('once'))]); return; }
    const parts = [];
    if (type === ASK.allocate) { place = place || await allocate(from); parts.push(attribute(HAS.relayed, address(place.out.address())), attribute(HAS.mapped, address(from))); }
    if (type === ASK.allocate || type === ASK.refresh) parts.push(attribute(HAS.lifetime, u32(600)));
    if (type === ASK.channel && place) { const to = readAddress(has[HAS.peer]), number = has[HAS.channel].readUInt16BE(0); place.channels.set(number, to); place.numbers.set(name(to), number); }
    answer(type | YES, id, parts, true);
  });
  await bound(door);
  return Object.assign(relay, {
    list: [{ urls: `turn:127.0.0.1:${door.address().port}?transport=udp`, username: USER, credential: PASSWORD }],
    stop() { door.close(); places.forEach(p => p.out.close()); },
  });
}
module.exports = { startRelay };
