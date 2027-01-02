/* What came out, and when in the order of things: the newest first. Players read it under "What's new".
   Every release is a new entry here. Phones compare its number before they say anything else, so two that differ never play together (see `hello` in ship/app/messages.js). */
export const RELEASES = [
  { n: 11, name: 'The choir', seas: [], news: ['The Siren Mother now waits in her choir, a walled round in the eye with pillars to hide behind. A trumpet shot off leaves its stump, and at the last it is the stumps that open her maw.', 'Alone with the copilot at the helm, the ship no longer stalls in Undertow’s streams.', 'A journey that was part-way through Undertow starts that sea again, with its gems.'] },
  { n: 10, name: 'Three lights', seas: [], news: ['The Big Dark of the Night Sea has a lair now, and a cloak: nothing hurts it until you free the lights it keeps caged there.', 'A journey that was part-way through the Night Sea starts that sea again, with its gems.'] },
  { n: 9, name: 'Three voices', seas: [], news: ['The Siren Mother is a new fight: three trumpets sing for her, and her maw only opens when one falls.', 'Alone, your copilot aims truer at anything rooted, her most of all.'] },
  { n: 8, name: 'Undertow turns', seas: [], news: ['Undertow is a new sea: two rings of current round a still eye. Ride them, cross them, and light three beacons to open her gate.', 'A journey that was part-way through the old Undertow starts that sea again, with its gems.'] },
  { n: 7, name: 'An even keel', seas: [], news: ['On uneven Wi-Fi, the ship and the shadows move evenly on the other phone.', 'After a short gap in the connection, the other phone catches up sooner.'] },
  { n: 6, name: 'Back in your seat', seas: [], news: ['When one of you puts the phone away, the other is told, and the sea waits.', 'A phone that died gets its own place back as soon as it joins again.'] },
  { n: 5, name: 'Your own hand', seas: [], news: ['On the phone that joined, the ship, the lights and the shield answer your thumb at once.', 'Two phones that cannot reach each other now say so, and what to do.'] },
  { n: 4, name: 'Calmer waters for two', seas: [], news: ['On a poor connection the other phone’s sea stands still far less often.', 'Two phones together use less data.'] },
  { n: 3, name: 'The Frozen Mere', seas: ['frozen-mere'], news: ['A sixth sea, past the Heart of the Dark. A finished journey sails straight on into it.', 'Ice: a new gem that slows shadows, and stops them.', 'Brace: in this sea, a tap at the shield throws everything near you back.', 'Skaters cross the ice in straight lines. Watch for the ring, then move.'] },
  { n: 2, name: 'Any sea you like', seas: [], news: ['Choose a sea: start any of them whenever you like. Your journey stays where it is.', 'A finished journey is kept, and sails on when a new sea comes.', 'Two phones with different versions now say which one to reload.'] },
  { n: 1, name: 'The first five seas', seas: ['shallows', 'warrens', 'undertow', 'night-sea', 'heartwood'], news: ['The Shallows, the Warrens, Undertow, the Night Sea and the Heart of the Dark.'] },
];
export const RELEASE = RELEASES[0].n;
