# 1. Snapshots and pushes get a lane that never waits

**Status: proposed.** Nothing here is built yet. Measured on 2027-01-01.

## The problem

Everything between two phones goes down one channel that is complete and in order. When a packet is lost, every snapshot behind it waits until it has been sent again. By then they are old, and the newest was the only one worth having. The guest sees the sea stop, then jump.

A snapshot is also about 2.2 KB, which is two packets, twenty times a second. Half of that is the shadows, written as JSON; a fifth is the fireflies, which mostly have not moved.

## What was measured

Two browsers through a relay that drops packets, 40 ms each way, twelve shadows about, the guest at the helm (`node bench/lossy-link.js`, in `acceptance/`). "Frozen" is the share of the guest's pictures with nothing new to show.

| Packets lost | Today | Two lanes | Two lanes, snapshot in one packet |
|---|---|---|---|
| none | 0% frozen | 0% | not run |
| 3% (4, 3 and 2 runs) | 12 to 17% | 3 to 4% | about 3% |
| 6% (1 run) | 27% | 8% | 4% |

On a good link there is no difference. The guest's push is answered in about 130 ms at 40 ms each way in all three, and its screen adds 80 ms of smoothing. Lanes do not change that; only the third step below does.

These are headless browsers on one laptop, and the lost packets were evenly spread. Real Wi-Fi loses them in bursts. How much real players lose is not known.

## Proposal, in this order

1. **Two lanes.** Snapshots and pushes go on a second channel, unordered and never sent again; a number on each lets the other side drop what is older than what it has. Events, commands, saves and `hello` stay on the channel there is now. A changed push is sent three times, since a lost one otherwise waits 400 ms for its repeat.
2. **A snapshot in one packet**, under 1.1 KB. Leave out what has not changed, and the zeros at the end of each shadow. The prototype got to about 0.8 KB this way, still as JSON.
3. **The guest's own hand answers at once.** Lights and shield turn on the guest's screen straight away, and the ship starts to move there before the host has agreed, then eases to where the host says it is. This is what takes away the last 200 ms. It is also the hardest, because the guess can be wrong at walls and in currents. Lights and shield first, since they cannot be wrong for long.

The first two are one release. The third is another, and is worth trying on two real phones first.

## Looked at and left

- **A game server.** Two trips instead of one for phones in the same room, and something to run and pay for.
- **More snapshots a second.** More to lose on a bad link, nothing gained on a good one.
- **Binary messages.** Smaller again, but one packet is enough and JSON can be read while hunting a fault.

## Still to find out

- Phones that cannot reach each other directly go through PeerJS's free relays. Whether those are quick, or there at all, was not tested.
