# Two Lights & Lantern Ship: guide for AI agents

Two browser co-op games with no build step and no game server. Lantern Ship (`ship/`) is the active one; Two Lights (the root files) is the finished original.

This file is the only copy. `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` are symlinks to it, and Codex reads it by name. Edit `AGENTS.md`.

## Read first

- [GLOSSARY.md](GLOSSARY.md): the names of things. Use them in code, tests, commits and chat.
- [docs/architecture.md](docs/architecture.md): the parts, who runs what, and where to look.
- [acceptance/README.md](acceptance/README.md): how the tests work, and what they cannot see.
- [README.md](README.md): what the games do, for players.

## Commands

```bash
cd acceptance && npm install   # once
npm run lint                   # mistakes in the code, broken links and stale names in the docs
npm test                       # everything, as Android and as iPhone
npm test -- tv -g "copilot"    # one spec, one test
npm run loop -- --passes 5     # again and again, new dice each pass, stops at the first failure
npm run bench                  # frame cost, slow devices, lag, upload; run it alone
python3 -m http.server 8765    # from the repo root, to play: http://localhost:8765/ship/
```

## How to work

1. **Test first.** Write the acceptance test for what a player should see, and watch it fail for the right reason. A bug gets a test that shows it before it gets a fix.
2. **Make it pass** with the smallest change that does.
3. **Tidy while green.** Refactor what you touched, in its own commit, with no change in behaviour. Leave code you did not need to touch.
4. **Lint and test** before saying it is done. Report what failed or was skipped.

A flaky test is a finding: replay its seed and find the cause. Never add a retry or a longer wait to hide it.

## Rules of the code

- The game has no dependencies, no build and no downloads at run time. npm packages belong in `acceptance/` only.
- Only the device that runs the sea calls `step()`. Guests and controllers send input and draw snapshots.
- A new piece of state that guests must see goes in three places: `snapshot()`, `guestView()` and `hostView()`.
- A change to the messages between devices needs a new `PEER_PREFIX`, so old and new versions never meet.
- A change to how seas are laid out needs a new `LAYOUT`. Old saves must still load.
- After changing a script in `ship/`, raise every `?v=` in `ship/index.html`, or phones keep the old file.
- Usage counts stay anonymous: no cookies, no identifiers.

## Names

- Use the glossary's word. If a thing has no word yet, add one there in the same change.
- Functions are verbs (`fitGem`), state is a noun (`doorOpen`), constants are `UPPER_SNAKE`, files are `kebab-case`.
- Say what it is for, not how it is made. Short names are fine in a few lines of maths, not across a function.
- One name for one thing, and one thing for one name.
- A test's name is a sentence about the player.

## Lint

`acceptance/eslint-suppressions.json` lists what the code already had when lint arrived. It only shrinks: fix an entry, then run `npm run lint:code -- --prune-suppressions`. Never add to it.

## Git

Commit, push or deploy only when asked. `deploy-cf.sh` publishes to players at once. Commit messages say what changed for the player, as in `Lantern Ship: skip a conversation`.
