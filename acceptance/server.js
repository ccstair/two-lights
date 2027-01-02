/* The whole world a test needs, on two free ports: the game's files straight from the working tree, and a matchmaking service of its own. */
const http = require('http'), fs = require('fs'), path = require('path');
const { PeerServer } = require('peer');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg' };

// The game uses PeerJS's public service. Here the same library is pointed at the local one, and needs no STUN or TURN on one machine.
// Two devices that are `apart` may use nothing but the relays the game asked for, as on two networks that do not let them through to each other
const localPeer = (port, apart) => `
;(() => { const Real = window.Peer, here = { host: '127.0.0.1', port: ${port}, path: '/', secure: false };
  const ways = asked => ${apart} ? { iceTransportPolicy: 'relay', get iceServers() { return (asked ? asked.iceServers : []).filter(s => /^turn/.test(s.urls)); } } : { iceServers: [] };
  window.Peer = class extends Real { constructor(id, opts) { const o = typeof id === 'string' ? opts : id, mine = { ...o, ...here, config: ways(o.config) }; if (typeof id === 'string') super(id, mine); else super(mine); } };
})();`;

const listen = s => new Promise((ok, no) => { s.once('error', no); s.listen(0, '127.0.0.1', () => ok(s.address().port)); });

// the matchmaking service. It can be killed, open connections and all, and brought back on the same port
function matchmaker() {
  let http, sockets;
  return {
    port: 0,
    start() { return new Promise(ok => { PeerServer({ port: this.port, host: '127.0.0.1', path: '/' }, s => { http = s; this.port = s.address().port; sockets = new Set(); s.on('connection', k => { sockets.add(k); k.on('close', () => sockets.delete(k)); }); ok(); }); }); },
    stop() { return new Promise(ok => { if (!http) return ok(); http.close(() => ok()); sockets.forEach(k => k.destroy()); http = null; }); },
  };
}

async function startWorld() {
  const peers = matchmaker(), world = { matchmaker: peers, apart: false, relays: null }; await peers.start();   // relays: what the site answers when asked for some. null: it has none
  const files = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'); let f = path.join(ROOT, decodeURIComponent(url.pathname));
    if (f !== ROOT && !f.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    if (url.pathname === '/relays' && world.relays) { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ relays: world.relays, seconds: 3600 })); return; }
    if (url.pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
      if (!url.pathname.endsWith('/')) { res.writeHead(302, { location: url.pathname + '/' + url.search }).end(); return; }
      f = path.join(f, 'index.html');
    }
    if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
    let body = fs.readFileSync(f); if (path.basename(f) === 'peerjs.min.js') body = body + localPeer(peers.port, world.apart);
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  });
  const port = await listen(files);
  return Object.assign(world, { url: `http://127.0.0.1:${port}/ship/`, stop: () => Promise.all([peers.stop(), new Promise(ok => { files.close(() => ok()); files.closeAllConnections(); })]) });
}
module.exports = { startWorld };
