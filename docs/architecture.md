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

Nearly everything is in [ship/game.js](../ship/game.js), and `frame()` ties it together.

```mermaid
flowchart LR
  L["levels.js"] -->|"sea maps"| S
  subgraph GJ["ship/game.js"]
    I["input"] -->|"stick, dash"| F["frame()"]
    N["net"] -->|"guest input"| F
    F -->|"both inputs, 60/s"| S["step()"]
    S -->|"state"| R["render()"]
    S -->|"snapshot"| N
    F -->|"talkTick()"| D["dialogue"]
  end
  C["cast.js"] -->|"faces, voices"| D
  F -->|"mood"| M["music.js"]
```

This is the host's view. A guest never runs `step()`.

| To change | Look at |
|---|---|
| a rule: movement, shadows, gems, winning | `step()` |
| what gems and combos do | `fitGem()`, `helmProfile()`, and the `COMBOS` table |
| a guardian | `riseBoss()`, `bossPhase()`, and the `BOSS_DEF` table |
| what a guest is told | `snapshot()`, then `guestView()` and `hostView()` |
| controls | `myInput()` |
| what is drawn | `render()`; `renderCtrl()` on a controller |
| joining and messages | the `net` object, `onMessage()` |
| the TV | `tvStart()`, `tvSync()` |
| saves | `saveData()`, `persistSave()` |
| what happens between seas | `loadLevel()`, `openCut()` |
| the maps | [ship/levels.js](../ship/levels.js): caves as ASCII art, `composeWorld()` builds the sea |
| portraits and scenes | [ship/cast.js](../ship/cast.js) |
| the soundtrack | [ship/music.js](../ship/music.js) |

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

**Known gap:** this starts when the link *closes*. A phone that vanishes without closing it, from a flat battery or a lost signal, is not noticed; a TV was still sailing 60 seconds later. A test in [acceptance/specs/tv.spec.js](../acceptance/specs/tv.spec.js) shows it and is marked as expected to fail.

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

The rules cannot be tested without a browser yet, because `step()` is closed inside `ship/game.js`.
