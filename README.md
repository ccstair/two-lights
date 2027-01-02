# Two Lights & Lantern Ship

Play at **https://lantern-ship.pages.dev** (the old GitHub Pages address forwards there).

Two tiny real-time co-op games for two phones, hosted at the same address. **Two Lights** is at the root; **Lantern Ship** is at `/ship/`. Both use the same lobby: one phone starts a game and reads out a 4-letter code, the other joins with it, and the phones connect directly over WebRTC (PeerJS).

## Lantern Ship

Two of you crew one small lantern ship through six dark seas, in the spirit of Lovers in a Dangerous Spacetime. There are four stations but only two of you: **Helm** (steer), **Front light** and **Back light** (lantern turrets that each cover half the ship), and **Shield** (a turnable arc that blocks shadows and their blobs; left alone it stays on the side of the ship where you put it, and comes round with the ship as it turns). Tap a station to take it. Each of you is a little bird head in your colour, and the beak points where your station is aimed, or the way you are walking between stations. Controls are a floating thumbstick: put a thumb down anywhere on the sea and push. Where the thumb lands is the centre, so it can live in a bottom corner and never cover the ship; a little push is slow, a full one is fast, and the centre stays put until the thumb lifts. At the helm that steers, at a light it aims (and the light fires for as long as the thumb is down), at the shield it turns. A dash is its own action: the Dash button, a second finger anywhere, or space. The older scheme, where the ship flies toward the finger itself, is in the pause menu as Steering: follow finger. Shadows that touch the hull dim your lantern; go fully dark and you restart at the last crystal. Gather every firefly to open the nest, then fly in together.

Seas: a journey crosses them in order and is kept in one of three slots. **Choose a sea** on the title starts any of them whenever you like, alone, together or on a TV, without touching your journey. A finished journey is kept too, and sails on when a new sea comes out.

The sixth, the **Frozen Mere**, has an Ice gem that slows and then stops shadows, skaters that cross in straight lines, and a **Brace** at the shield that throws everything near back.

Gems: Stone, Ember and Flytrap gems sit in guarded corners of the caves and drop from spitters and the boss. Fly over one to take it into the hold, tap it, then tap a station to fit it. Each colour does something different at every station (flint-studded, mirror or flytrap shield; shard, bolt or dew lights; flint, afterburner or dew helm), and the helm gems drive very differently: Stone is a freight engine, slow to turn but fast once rolling and it keeps rolling, so mind the rock; Ember is snappy and dashes (the Dash button, never a far reach), and each extra Ember cuts the wait between dashes (3.2 s, 1.8 s, then 0.5 s at III, so you can chain them); Flytrap turns on a dime, stops dead and shrugs off currents. The Flytrap shield is a fleshy green lip with a pink lining and trigger hairs that eats what touches it, and its trap reaches out on a stalk, jaws open, to drag in a shadow that comes near. A second gem of the same colour in the same station raises it to tier II, then III.

Combos: two different colours in one station make a combo, and a third gem of either colour raises it to II. Shield: Stone + Flytrap is the **Bramble**, a thorned trap that prowls the shield side and bites what comes near (kills grow its strike zone); Ember + Flytrap is the **Pitcher**, which digests every meal into a homing fireball; Stone + Ember is the **Kiln**, red-hot flint whose rams burst and whose blocked bolts drop as burning slag. Helm: Ember + Flytrap is the **Phoenix**, a short-cooldown fireball dash that burns through shadows and feeds the lantern with every second kill (every kill at II); Stone + Flytrap is the **Burr**, sticky burrs that latch on and bleed; Stone + Ember is the **Comet**, a dash that leaves a line of burning shrapnel. Lights: Stone + Flytrap is the **Web**, which holds shadows fast and stings them: a held shadow takes nearly double from everything and snaps its web onto its neighbours when it pops; Ember + Flytrap is the **Lure**, a lantern that draws shadows, keeps a spore's dark off the ship, then bursts; Stone + Ember is **Shale**, a bolt that shatters into hot shards. Fitting a third colour into a full station pushes the colour with more gems back into the hold (or into the water beside the ship if the hold is full). Gems are scarce: about three a sea plus one from each guardian, so a full ship takes most of the journey, and you can jettison one you don't want (tap it in the hold, then ✕, or Jettison on the refit screen).

Music: an original soundtrack is synthesized live in the browser (`engine/music.js` plays each sea's `tune.js`, no audio files): drums, a growling bass, plucked modal leads and a dark pad in Greek-flavoured modes, a different key, tempo, riff and pair of motifs for every world. It follows the game: calm on the title, pulsing while you explore, full drums when two or more shadows are close, a heavier riff and tremolo lead for a guardian, hushed and low in the Night Sea, and it ducks while paused. Stingers mark a guardian rising, the lantern going out, the theft and the victory. Music: on/off lives in the pause menu; the speaker button still mutes everything.

On a TV: open **lantern-ship.pages.dev/ship/tv** in the TV's browser (the menu shows the address for whichever site you are on) (or a laptop plugged into it), press Begin, and the TV shows a code and a QR code. Each phone scans it (or opens the game and taps Join with a code) and becomes a controller for one player: a pad in your station's colour where a thumb down anywhere is a stick that steers, aims the beam or turns the shield (turn the phone sideways and the stations move under the right thumb, gamepad-style), with a Dash button, the dash ring, the heading or beam angle fed back from the sim, light haptics, the station bar, the hold and the refit screen, while the TV draws the sea wide, with the music, the story and the minimap. One phone can set sail with the copilot, the second can join mid-journey, and the TV holds the sea whenever a phone drops or reads the briefing. The TV runs the simulation and keeps the saves; the phone-to-phone game is unchanged. Apple TV has no browser; Fire TV, Android TV, Samsung and LG sets do, and any laptop on HDMI works.

Room: a square of the map is 96 units (it was 64), so every passage and cave is half as wide again for the same ship, the guardian's ring is wider, and waves are about half as big again. A timed door that the ship gets through stays open for good, so nobody is shut in on the far side.

Beacons and doors: shoot a beacon to light it. Some doors need several. When a beacon is lit but its door needs more, a gold arrow at the edge of the screen points to the nearest one still dark; when a door opens, the arrow points to the door. The same place rings on the small map, even where the ship has not been yet. The arrow goes once the ship gets there. Shadows arrive without a word: nothing on screen names them or says how to fight them.

Running cool: the banks are painted once into tiles and stamped, glows are cached sprites, nothing off screen is drawn, the picture is capped at 60 a second and at twice the screen's point size, and if frames run slow the resolution steps down by itself and back up when there is headroom. Picture: cool running in the pause menu halves the frame rate for a cooler phone. Sound survives a phone: the page declares itself media so an iPhone's silent switch does not mute it, a stopped audio context is restarted on any tap and when the page returns, and a watchdog rebuilds the music if it ever falls silent.

Feel: hits stop the sea for a breath and punch the camera in, the ship flashes white, kills and dashes throw shockwave rings, the camera pulls back as you speed up and when a guardian is near. Every shadow telegraphs a shot or a dive with a ring that closes in on it. Crew visibly scurry through the hull when they trade stations. Guardians get a title card when they rise, a roar and a card at each phase, and a turning reticle that says HIT IT when their weak point is open. Each sea ends with a tally (time, fireflies, lights lost, times dark, swaps, shadows) and a captain's log of every sea crossed lives on the save slot and the end screen.

Counting: on the Cloudflare site the game can count anonymous usage with Cloudflare Web Analytics (Cloudflare's own beacon, served by the host; no cookies, no identifiers). A game event is a view of a path such as `/ev/sea-2/complete/10-15`, `/ev/guardian-3/ring-death` or `/ev/rate/sea-1/4`, opened for a moment in a hidden frame, so the whole funnel reads in the Web Analytics dashboard under Paths. After each sea a row of five diamonds under the tally takes a one-tap rating. Counting is off until a beacon token is set in cf.js, and off anyway with Do Not Track, with `?nostats` on the address, or when the page is not served from the Cloudflare site.

Look: the seas are the Hollow, a flooded night forest in the spirit of Ori and the Blind Forest. Each sea has its own palette (moonlit teal shallows, umber warrens, misty blue undertow, violet night, ember heartwood); behind the water stand hazy far trunks and dark near ones that slide with the camera, light comes down through the canopy in slow shafts, pollen drifts and rises, and leaves hang into the top of the frame. The banks are knotted bark and root, with roots reaching into the water, grain and knots through the body, and moss where the light falls. The minimap is fogged: it shows only where your ship has been, so a sea has to be explored but a place you have flown stays on the map, and the host keeps the fog in the save. The shadows are the forest's own creatures hollowed out: shadow moths, an owl that dives, a thieving magpie, a toadstool that walks and spits, bark galls on the banks, a stag beetle that charges, a pitcher plant that pulls, a pike in the dark water, a leaf eddy, a puffball, a thistle burr, and the Big Dark itself, a tattered cowl of smoke with a hollow face and an ember where its heart would be. The ship is an acorn: a lacquered chestnut nut for a bow, a scaled cap astern with a brass rim, and the burner out of its stalk. The interface is lacquered wood edged in brass, in the spirit of Hades: every panel, button, card, dialogue box and canvas title card is a dark plaque with two hairlines and a flourish at each corner, all text is the system's rounded sans (nothing is downloaded), titles sit under a brass rule, and lantern lights are brass diamonds.

On the TV controllers the phones know different things: Player 1's phone carries the sonar (fireflies, gems and the open nest as bearings on a ring around the pad) and Player 2's is the lookout (every shadow near the ship, hot when it is about to strike, plus the guardian's tells in words). You have to talk.

Voice: when you play apart, tap the mic in the top bar to talk. The microphone travels phone to phone over the same WebRTC session as the game (PeerJS media call), so nothing passes through or is stored on a server; either of you can turn yours on or off at any time and you hear your partner whenever theirs is on. Browsers only allow the microphone on https, which GitHub Pages is.

Practice alone comes with a copilot: it takes whichever station you leave free, switches by what is happening (a light when shadows are near, the shield when shots or dives are coming, the helm otherwise), steers along a path through the cave, and shoots beacons. It is deliberately only medium competent. Tap its station to take it over; it moves to another.

Saved games: three slots. The title screen lists them; tap one to pick it (an empty slot starts at cave 1, a used one continues where it left off) and Clear wipes it. The host phone saves progress (cave, gems, lit crystals, fireflies) within a couple of seconds of any change to the chosen slot and sends the same save to the guest, which stores it in its own chosen slot.

Rock hurts: scraping a wall is free, but hitting one hard costs a light, and a dash into a wall always does.

Refitting: at the start of every cave after the first, and from the pause menu at any time, the Refit screen lets either of you take gems out of stations and fit them elsewhere. The game pauses while it is open.

Six seas, one story. Undertow is two rings of current round a still eye: the outer one runs clockwise and the inner one the other way, pools open off their banks, and three beacons open the gate to the middle, where the Siren Mother waits. Each of the others is a wide open field with five caves off it; every cave is its own puzzle (the eight original caves plus Barnacle Run, The Weir, The Cage Garden, The Spore Field and The Tide Lock), flown in from the field and back out, with a heart firefly and often a gem at the end. Gather every firefly in a sea and its guardian rises at the nest and waits there, half-sunk, inside a loose ring of roots; fly into the ring and the roots knot shut behind you until the guardian falls, and if the lantern goes dark in there the roots throw you out and the guardian is whole again, so the fight is always taken from the top, as in Lovers. The guardians: the Hollow Mother (goo and brood), the Shell King (armoured; block his charge with the shield, then shoot the crack), the Siren Mother (rooted by the nest, with three trumpets round her: shoot one off and her maw falls open), and the Big Dark twice. The story: the lantern is Linnet the Keeper's, an old owl who loves her crew out loud over the radio; forty years ago her partner Wick, a nightjar, took the lantern into the Dark alone and never came back, and the Dark is what grew around him. The crew are Robin and Wren, little bird-people with Rito-like faces (every character has a brass-medallion portrait, drawn in ship/cast.js), and Pip the firefly rides in the lantern. The tale is told three ways: over the radio, where a conversation (the start of a sea, a guardian rising or falling, the last firefly) holds the whole sea still behind a veil until either of you taps the line on (or taps Skip to drop the rest of the conversation), and a one-line aside in the middle of things is only a subtitle beside the minimap that covers nothing and needs no tap, scenes with portraits on the Keeper's dock before the first sea and at the nests between seas (the Moth Mother remembering wings, the Shell King minding the gems, the drift after the theft, the Heron who says nothing until the end), and the ending, where the Big Dark cannot be shot down: when its strength is gone a heart opens and the lantern has to be carried into it, one of you flying and one holding the shield, until Wick comes home. Scenes are reactive to how the sea went (lights lost, station swaps) and to the gem on the helm. Caves also hold caged fireflies (shoot the cage open, then fight its guards), timed doors that only stay open while their beacon is lit, currents and glow moss that restores a light.

Guardians do not just walk at you. The Shell King prowls a ring round the ship and picks from four moves, never the same twice running: a charge (block it and the shell cracks), a scuttle sideways and a charge from the new angle, a burrow that comes up under the ship (get clear and he lands on his back, cracked) and thrown clods when you keep your distance; run him head-first into the bark and that cracks him too. The Hollow Mother darts out of a beam and, wounded, swoops. The Siren Mother sings through three trumpets, one at a time and each after a swell you can see: one drags the ship to her, one lays mines where you are heading, one spits. A trumpet is tough until it sings, and while one stands nothing gets through her shut maw. Shoot one off and she reels, maw open and soft, until you have taken what that trumpet was worth; the fewer are left, the faster the song. With none left she sets the still eye turning, carries the ship round her, and opens her maw to pull, spit and lay mines herself. She sends hunters after a ship that hides. The Big Dark leads its shots. Any guardian that cannot reach the ship (out of sight, wedged, left behind) goes under the ground or into the dark and comes up beside it.

Enemies: wisps drift at you; **hunters** work as a pack, circling to whichever side your shield is not covering before diving; **spitters** keep their distance on your open side and lead their shots; **magpies** sneak in from your open side to steal a following firefly and flee with it (shoot them down to drop it); **lurkers** hide in the dark and lunge when you come close; **barnacles** cling to rock, crawl toward you and shoot down clear corridors (some leave a husk that wakes again unless you finish it); **carapaces** are armoured chargers: block the charge with the shield to crack the armour, then shoot; the **siphon** opens its maw to drag the ship in and seeds mines behind it, and only takes real damage while open; **brood mothers** spit goo that bursts into wisps; **whirls** do no damage but spin a current around themselves; **doom spores** wake when you come near, tick, and bloom into a spreading dark that drains your light, so shoot them first or fly; and the **Big Dark** waits in the last cave, charging in its second half: block the charge to leave it reeling. Cave 4, The Hollow, is a wide cavern with sealed doors: charge the beacons with lantern light to open them, and use the minimap in the corner.

Files: `ship/index.html` is the page. The code is in layers, each using only the ones before it: `engine/` (what any game needs), `ship/content/` (maps as ASCII art, gems, shadows, words, tunes), `ship/rules/` (what happens), `ship/graphics/` (what it looks like) and `ship/app/` (screens, devices, saves). `vendor/` holds PeerJS and a QR encoder, `ship/tv/` is a redirect to `?tv=1`, and `examples/two-dots/` is the smallest game the engine can carry, to copy when starting another.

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
- `vendor/peerjs.min.js` – PeerJS 1.5.4

## Working on it

- [docs/architecture.md](docs/architecture.md) – how it works, with diagrams
- [GLOSSARY.md](GLOSSARY.md) – what things are called
- [acceptance/README.md](acceptance/README.md) – tests that play the game on two phones and a TV, and the benchmarks
- [AGENTS.md](AGENTS.md) – the working rules, shared by Claude, Codex, Copilot and Gemini

## Running locally

Any static file server works:

```
cd two-lights
python3 -m http.server 8765
```

then open `http://localhost:8765/ship/` for Lantern Ship (`http://localhost:8765/` is Two Lights: only the published site sends the front door to the ship). To play on two phones you need it served over HTTPS somewhere (GitHub Pages works: `./deploy.sh`).
