# 2. Relays are rented from Cloudflare, and the site hands out the passwords

**Status: built. It does nothing until the two secrets below are set.** 2027-01-01.

## The problem

Some networks will not let two phones through to each other, most often with one on mobile data. They then need a relay. The game never had one of its own: it used the two that PeerJS names, and neither has an address any more. Whether they ever worked for our players is not known.

## What to do

A relay costs whoever runs it money, so it wants a password, and a password in the page is a password for everyone. So the site answers one address, `/relays`, with a name and password that run out after 12 hours. That is the first thing of ours that runs on a server. It has no part in the game and keeps nothing.

Cloudflare, because the game is published there already: no new account, and no machine to look after. To rent from somebody else, write another function like `rentFromCloudflare()` and name it in `functions/relays.js`. Phones see no difference.

## Setting it up

Once, by someone who can open the game's Cloudflare account:

1. In the dashboard, Realtime, TURN Server: create a key. The secret is shown only then.
2. In the repo: `npm ci --prefix deploy`, then give each of these its value when asked.

   ```bash
   deploy/node_modules/.bin/wrangler pages secret put TURN_KEY_ID --project-name lantern-ship
   deploy/node_modules/.bin/wrangler pages secret put TURN_KEY_API_TOKEN --project-name lantern-ship
   ```
3. Publish again: a secret counts from the next time. Then, in `acceptance/`, `node bench/relay.js` tries the relays.

To switch the relays off, delete the key.

## What it costs

- Cloudflare asks $0.05 a GB after the first 1,000 GB (read on 2027-01-01). Only what a relay carries counts.
- Anyone can ask `/relays`, as any phone must be able to, and use our relays for something else until the password runs out. There is no limit on that here. Look at the usage in the dashboard now and then.
- A relay sees which two addresses talk and how much. It cannot read it: the phones encrypt it for each other.

## Looked at and left

- **A relay of our own.** A machine to run, in one place only.
- **All play through the relay.** Slower for phones in one room, and every byte counted.
- **The copy on GitHub Pages.** It cannot run `/relays`, so there the game has no relays.
