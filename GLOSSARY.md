# Glossary: Lantern Ship

The word on the left is the one to use. Some of the code is older than the words; where they differ, the code's name is given. How the pieces fit: [docs/architecture.md](docs/architecture.md).

## Who is playing

**Host**: the phone that started the game. It runs the sea. _Avoid_: server.
**Guest**: the phone that joined with the code. It sends input and draws snapshots. _Avoid_: client.
**TV**: a page opened with `?tv=1`. It runs the sea in the host's place.
**Controller**: a phone that joined a TV. In code: `ctrl`.
**Copilot**: the computer partner, when one person plays. In code: `copilot`. _Avoid_: bot, AI.
**Code**: the four letters that join two devices.

## The code

**Engine**: what any game can use, in `engine/`. It knows no game.
**Content**, **rules**, **graphics**, **app**: the four layers of Lantern Ship. What there is, what happens, what it looks like, and what this device has to do with it.
**Mind**: what a shadow does with itself. In code: `MINDS`. _Avoid_: AI.
**View**: the sea as `render()` wants it, from `hostView()` or `guestView()`.
**Push**: where a thumb asks a station to go or point. In code: `x`, `y`, `h`, `d`.

## The place

**Sea**: one of the five levels. In code: `LEVELS`, `WORLDS`, `idx`; the intro card says "World". _Avoid_: level, world.
**Field**: the wide open middle of a sea, laid out by `composeWorld()`.
**Cave**: a small hand-drawn map stitched on to the field. In code: `POCKETS`. _Avoid_: pocket, level.
**Nest**: where a sea ends, and where its guardian rises.
**Ring**: the roots that close round the nest for the fight. In code: `arena`.
**Crystal**: where the ship wakes after going dark. In code: `checkpoint`, `cps`.
**Beacon** and **door**: shoot the one to open the other. A **timed door** shuts again unless the ship gets through.

## The ship

**Station**: Helm, Front light, Back light or Shield. In code: `st` on a crew member, 0 to 3. (In simulation functions `st` is the state, not a station.)
**Lights**: the lantern's five points of health. In code: `ship.light`. _Avoid_: health, lives.
**Front light** and **Back light**: the two turrets. In code: `ship.lan`. Say "a light" for a turret only when the sentence leaves no doubt.
**Going dark**: running out of lights.
**Hold**: where gems wait before they are fitted.
**Refit**: the screen for moving gems between stations.

**Gem**: **Stone** (`metal`), **Ember** (`ember`) or **Flytrap** (`mire`).
**Tier**: how many gems of a kind a station has, I to III.
**Combo**: two kinds of gem in one station.

| | Shield | Helm | Lights |
|---|---|---|---|
| Stone + Flytrap | Bramble (`barnacle`) | Burr (`caltrops`) | Web (`net`) |
| Ember + Flytrap | Pitcher (`gut`) | Phoenix (`phoenix`) | Lure (`flare`) |
| Stone + Ember | Kiln (`forge`) | Comet (`comet`) | Shale (`flak`) |

`barnacle` is also a shadow. Check which one you are looking at.

## What is out there

**Shadow**: anything hostile. In code: `enemies`, `ETYPES`. _Avoid_: enemy, monster, mob.
**Guardian**: the great shadow of a sea. In code: `boss`, `BOSS_DEF`. _Avoid_: boss.
**Firefly**: gather them all to raise the guardian. In code: `ff`. A **heart firefly** is a cave's prize; a **caged firefly** has to be shot free.
**Heart**: what the last Big Dark leaves, for the lantern to be carried into. Its event is `bossheart`; the heart firefly's is `heart`.

## How people talk

**Aside**: one line of subtitle while the game goes on. In code: `say()`.
**Conversation**: lines that hold the sea still until tapped on. In code: `scene()`, `talk`.
**Scene**: portraits on the dock or at a nest, between seas. In code: `SCENES`, `openCut()`, `cut`. The function `scene()` starts a conversation, not a scene.
