/* What came out, and when in the order of things: the newest first. Players read it under "What's new".
   Every release is a new entry here. Phones compare its number before they say anything else, so two that differ never play together (see `hello` in ship/app/messages.js). */
export const RELEASES = [
  { n: 2, name: 'Any sea you like', seas: [], news: ['Choose a sea: start any of them whenever you like. Your journey stays where it is.', 'A finished journey is kept, and sails on when a new sea comes.', 'Two phones with different versions now say which one to reload.'] },
  { n: 1, name: 'The first five seas', seas: ['shallows', 'warrens', 'undertow', 'night-sea', 'heartwood'], news: ['The Shallows, the Warrens, Undertow, the Night Sea and the Heart of the Dark.'] },
];
export const RELEASE = RELEASES[0].n;
