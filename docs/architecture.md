# Architecture

How Lantern Ship works, from the outside in. Words in this page are defined in the [glossary](../GLOSSARY.md). Two Lights, in the root folder, is a separate and smaller game built the same way.

**The one idea:** there is no game server. One device runs the game; every other device sends it input and draws what comes back.

## 1. Purpose

```mermaid
flowchart LR
  CF["Cloudflare Pages"] -->|"static files"| H["host phone"]
  CF -->|"static files"| G["guest phone"]
  P["PeerJS public service"] -.->|"matches the 4-letter code"| H
  P -.->|"matches the 4-letter code"| G
  G -->|"input"| H
  H -->|"snapshots"| G
```

Cloudflare only delivers files. PeerJS only introduces the phones, or relays for them on a strict network. With a TV, the TV takes the host's place and both phones send it input.

| Mode | Runs the sea | Second player |
|---|---|---|
| `solo` | this phone | copilot |
| `host` and `guest` | the host | the guest |
| `tv` and `ctrl` | the TV | second controller, or the copilot |

## 2. Parts

Five layers. Each may use the ones before it and none of the ones after; `npm run lint` refuses anything else.

```mermaid
flowchart LR
  E["engine/<br/>any game"] --> C["ship/content/<br/>what there is"]
  C --> R["ship/rules/<br/>what happens"]
  R --> G["ship/graphics/<br/>what it looks like"]
  G --> A["ship/app/<br/>screens, devices, saves"]
  A --> M["ship/main.js<br/>buttons"]
```

| Layer | Holds | Never |
|---|---|---|
| `engine/` | the canvas, the thumbstick, the connection, voice, sound, music, usage counts | knows what game it is in |
| `ship/content/` | maps, gems, shadows, lines, tunes, numbers to tune | does anything |
| `ship/rules/` | the state of a sea and how it changes, `step()` by `step()` | touches the page, the network or the sound |
| `ship/graphics/` | one picture from one view of the sea, `render()` | changes the sea |
| `ship/app/` | this device's part in it: `frame()`, screens, saves, messages, the TV | decides a rule |

Everything is a native ES module, so there is still no build step. The page lists every module, so that a phone asks for all of them at once; `node acceptance/check-modules.js --write` updates the list.

| To change | Look at |
|---|---|
| a number: speed, size, time | `ship/content/tuning.js` |
| a map | `ship/content/levels.js`: caves as ASCII art, `composeWorld()` builds the sea |
| what gems and combos do | `ship/content/gems.js`, `fitGem()`, `helmProfile()` |
| how a shadow behaves | `ship/rules/minds.js`; a guardian, `ship/rules/guardians.js` and `BOSS_DEF` |
| how a shadow looks | `ship/graphics/shadows.js` |
| what a guest is told | `ship/rules/snapshot.js`: `snapshot()`, `guestView()`, `hostView()` |
| controls | `engine/stick.js`, `myInput()` |
| joining and messages | `engine/net.js`, `onMessage()` |
| the TV | `ship/app/tv.js`: `tvStart()`, `tvSync()` |
| saves | `saveData()`, `persistSave()` |
| what happens between seas | `loadLevel()`, `openCut()`; the words are in `ship/content/cast.js` |

### A new kind of shadow

One line in `ETYPES` (size, strength, speed), a mind in `ship/rules/minds.js` with its line in `MINDS`, a drawing in `ship/graphics/shadows.js` with its line in `PORTRAITS`, and something that sends it: `sendShadows()`, or a letter on a map.

### Another game

[examples/two-dots](../examples/two-dots/main.js) is a whole two-phone game in about 50 lines: content, rules, graphics and app, on nothing but the engine. A test plays it. Copy the folder and grow it the same way. Two Lights is older than the engine and does not use it.

## 3. Flow: one push by the guest at the helm

The guest asks and the host decides. The guest's ship moves only after the push has gone to the host and come back.

```mermaid
sequenceDiagram
  participant T as thumb
  participant G as guest frame()
  participant H as host frame()
  participant S as host step()
  T->>G: myInput() gives x, y, h, d
  G->>H: "in" message, at most every 33 ms
  Note over H: onMessage() clamps it into guestInput
  loop 60 times a second
    H->>S: host input and guestInput
    S->>S: ease ship speed toward the push
  end
  H->>G: snapshot, every 50 ms (100 ms from a TV)
  Note over G: guestView() blends two snapshots, 80 ms behind
  G->>T: render() draws the ship
```

## 4. Part: dropping out and coming back

A lost phone does not end the game, because the state is in the host's memory. A host that reloads loses it: the save remains, but the new game has a new code.

```mermaid
stateDiagram-v2
  [*] --> Playing: onConnected()
  Playing --> Waiting: link closes, onDisconnected()
  Waiting --> Dialing: guest waits 1.2 s
  Dialing --> Playing: same code answers
  Dialing --> Dialing: no such code, retry in 2.5 s
```

A link counts as closed when the other side says so, or when it has been silent for a few seconds (`closeWhenLost()`): a flat battery says no goodbye. A link that is up but stuck is a separate case. Every device repeats its push at least every 400 ms, and one not heard from for 1.2 s has let go of its station.

## 5. Part: the acceptance tests

Each test builds a world of its own and throws it away. How to run them: [acceptance/README.md](../acceptance/README.md).

```mermaid
flowchart LR
  T["a test"] -->|"starts"| W["server.js"]
  W -->|"game files from the working tree"| B["fresh browsers: host, guest, TV"]
  W -->|"matches codes locally"| B
  B <-->|"input and snapshots, real WebRTC"| B
  T -->|"taps and pushes"| B
  T -->|"reads and arranges the sea through window.__ls"| B
```

The rules need no page, so [acceptance/rules.test.mjs](../acceptance/rules.test.mjs) plays them in plain Node: half an hour of careless sailing in a few seconds. And `npm run same` holds a refactor against the last commit, frame by frame.
