# Two Lights

A tiny real-time co-op game for two phones. One of you is **Sun** (amber), the other is **Moon** (teal), and a thread ties you together. Light every lantern on a level, then meet in the nest.

Eight short levels teach one idea each:

1. **First Light** – moving, lanterns, and a twin lantern you both have to touch at once.
2. **Hold the Door** – pressure plates open gates; hold one for your partner, then trade.
3. **Shadows** – shadows drift toward you; pull the thread tight and sweep it through them.
4. **Two Colors** – amber doors only let Sun through, teal doors only Moon.
5. **The Lighthouse** – a locked room that needs a door-holder on each side.
6. **Switchback** – leapfrogging two gate groups.
7. **Mirror** – each side opens the other side's gate.
8. **Homecoming** – everything at once; the nest opens when every lantern is lit.

## Playing

1. Both phones open the game's web address.
2. One taps **Start a game** and reads out the 4-letter code.
3. The other taps **Join with a code** and types it in.
4. Drag anywhere on the screen to move your light. The ☰ button pauses for both of you (restart or skip a level from there).

There is also **Practice on one phone**: left thumb moves Sun, right thumb moves Moon.

Phones talk to each other directly over WebRTC (PeerJS). The only outside service is PeerJS's free public signaling/relay server, used to find each other and, if a network is strict, to relay. If a connection will not come up on hospital wifi, switch both phones to cellular and try again.

If a phone locks or the app goes to the background, the game pauses and reconnects by itself when you come back. The host phone keeps the game state, so if the host reloads the page the level restarts.

## Files

- `index.html` – page and styles
- `game.js` – simulation, rendering, input, networking
- `levels.js` – levels as ASCII maps (easy to edit or add to; the legend is at the top of the file)
- `peerjs.min.js` – PeerJS 1.5.4

## Running locally

Any static file server works:

```
cd two-lights
python3 -m http.server 8765
```

then open `http://localhost:8765/`. To play on two phones you need it served over HTTPS somewhere (GitHub Pages works: `./deploy.sh`).
