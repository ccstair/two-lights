/* The lairs, as ASCII art: the ground a guardian is fought on, laid over the middle of a sea's field in place of its open clearing, or in the eye of its gyres.
   The ring of roots closes on the circle round where the guardian rises, so everything in a lair has to lie inside that circle; the way in crosses it.
   The legend is that of caves.js, and besides:
     ?      left as the field has it
     1 2 3  where the guardian's limbs stand, in their order. Two of one number side by side put that limb between them
   Two B side by side put the guardian between them. */
export const LAIRS = {
  // a nave up from the field, a crossing with the nest in it, and three rooms off the crossing, each with a doorway narrower than itself
  cross: {
    map: [
      '??????????????????',
      '?????########?????',
      '???###..33..###???',
      '??####......####??',
      '??####......####??',
      '?######....######?',
      '?#...#......#...#?',
      '?#.....NNNN.....#?',
      '?#1....NNNN....2#?',
      '?#......BB......#?',
      '?#...#h....h#...#?',
      '?######....######?',
      '??#####....#####??',
      '??#####....#####??',
      '???####....####???',
      '????###....###????',
      '??????#....#??????',
      '???????....???????',
    ],
  },
  // the Siren Mother's, in the eye of Undertow: a porch inside the eye gate with a crystal and the last fireflies, a neck up through the ring, and the round,
  // with her and the nest in the middle of it. Three stalls open off the round, north, south-west and south-east, and a pillar stands in the mouth of each:
  // behind a pillar a ship is out of her sight, and held against her pull
  choir: {
    map: [
      '??????????????????',
      '########..########',
      '#######....#######',
      '######......######',
      '######..##..######',
      '######..##..######',
      '#####........#####',
      '####..2NNNN3..####',
      '###...2NNNN3...###',
      '##......BB......##',
      '##..##......##..##',
      '##h.##..11..##.h##',
      '###.....11.....###',
      '####..........####',
      '#######....#######',
      '#######....#######',
      '#######....#######',
      '####..........####',
      '####.f..c...f.####',
      '####.....f....####',
      '#######....#######',
    ],
  },
  // the top of the Heart's climb: a round hall with the nest in the middle of it, four stumps of rock to put between the ship and what comes at it, and moss to either side
  crown: {
    map: [
      '??????????????????',
      '?????########?????',
      '???###......###???',
      '??##..........##??',
      '??#............#??',
      '?##..##....##..##?',
      '?#...##....##...#?',
      '?#.....NNNN.....#?',
      '?#.h...NNNN...h.#?',
      '?#......BB......#?',
      '?#...##....##...#?',
      '?##..##....##..##?',
      '??#............#??',
      '??##..........##??',
      '???###......###???',
      '?????##....##?????',
      '??????#....#??????',
      '???????....???????',
    ],
  },
};
