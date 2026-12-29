/* The cast of Lantern Ship: who they are, what they look like, and the scenes between the seas.
   Portraits are drawn here as SVG so every face shares one hand: bird-people of the Hollow, in a brass medallion. */
(function () {
  const BR0 = '#f3dc9c', BR1 = '#a8853f', BR2 = '#ecd08a', BR3 = '#7a5c24';
  const CAST = {
    keeper: { name: 'The Keeper', col: '#ffd27a', tone: 392, kind: 'bird', body: '#8a6a40', dark: '#5a4226', belly: '#efdcb0', beak: '#e2a94c', eye: '#3b2a12', iris: '#c98a2c', cloak: '#3b2a4a', collar: '#5a4470', crest: 'owl', extra: 'glasses', brow: 'kind' },
    wick:   { name: 'Wick', col: '#c9b6ff', tone: 262, kind: 'bird', body: '#4e4260', dark: '#2e2640', belly: '#a79ac2', beak: '#2a2130', eye: '#ffd27a', iris: '#ffb347', cloak: '#241c38', collar: '#3a2f52', crest: 'nightjar', brow: 'tired' },
    robin:  { name: 'Robin', col: '#ffb347', tone: 520, kind: 'bird', body: '#6a5236', dark: '#46351f', belly: '#ff8a4a', beak: '#3a2a1a', eye: '#1b120a', iris: '#4a2e12', cloak: '#2f5a4a', collar: '#3f7a62', crest: 'robin', brow: 'bright' },
    wren:   { name: 'Wren', col: '#5fe3d9', tone: 600, kind: 'bird', body: '#7a5a3a', dark: '#50391f', belly: '#e9d3a8', beak: '#3a2a1a', eye: '#1b120a', iris: '#4a2e12', cloak: '#2a4a5a', collar: '#3a6a7a', crest: 'wren', brow: 'keen' },
    heron:  { name: 'The Heron', col: '#b8c8d8', tone: 262, kind: 'bird', body: '#6f7f90', dark: '#4a5868', belly: '#d8e0e8', beak: '#d6b060', eye: '#101418', iris: '#ffd27a', cloak: '#2a3340', collar: '#3a4858', crest: 'heron', brow: 'flat' },
    moth:   { name: 'The Moth Mother', col: '#f0d8ff', tone: 330, kind: 'bird', body: '#cdbfd6', dark: '#9a8aa8', belly: '#f4ecf8', beak: '#6a5a78', eye: '#2a1a3a', iris: '#5a3a7a', cloak: '#4a3a5a', collar: '#6a587a', crest: 'moth', brow: 'kind' },
    king:   { name: 'The Shell King', col: '#d8b070', tone: 180, kind: 'bird', body: '#6a4a2a', dark: '#46301a', belly: '#b89060', beak: '#2a1a0a', eye: '#1a0e04', iris: '#8a5a1a', cloak: '#3a2a18', collar: '#5a4228', crest: 'shell', brow: 'stern' },
    siren:  { name: 'The Siren Mother', col: '#9ff3ec', tone: 460, kind: 'bird', body: '#2f7a86', dark: '#1e5660', belly: '#9fe8e0', beak: '#1a3a40', eye: '#06161a', iris: '#5fe3d9', cloak: '#1a3a48', collar: '#245a6a', crest: 'fin', brow: 'kind' },
    pip:    { name: 'Pip', col: '#d8ff7a', tone: 740, kind: 'pip' },
    dark:   { name: 'The Dark', col: '#c496ff', tone: 110, kind: 'dark' },
  };

  const esc = s => String(s);
  function portraitSVG(who, px) {
    const C = CAST[who] || CAST.keeper, id = 'p' + who;
    let fig = '';
    if (C.kind === 'bird') {
      const crest = {
        owl: `<path d="M34 30 L 26 8 L 46 24 Z" fill="${C.body}"/><path d="M68 28 L 78 6 L 58 22 Z" fill="${C.body}"/><path d="M36 27 L 31 14 L 43 24 Z" fill="${C.belly}" opacity=".5"/><path d="M66 26 L 73 12 L 60 23 Z" fill="${C.belly}" opacity=".5"/>`,
        robin: `<path d="M40 24 Q 46 10, 52 22 Q 55 12, 61 23 Q 50 18, 40 24 Z" fill="${C.body}"/>`,
        wren: `<path d="M32 32 Q 16 22, 22 6 Q 32 16, 42 24 Z" fill="${C.body}"/><path d="M30 30 Q 22 20, 25 12" stroke="${C.dark}" stroke-width="1.2" fill="none"/>`,
        nightjar: `<path d="M44 30 Q 60 24, 74 32" stroke="${C.belly}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M30 44 Q 26 30, 36 22" stroke="${C.belly}" stroke-width="1.4" fill="none" opacity=".6"/>`,
        heron: `<path d="M34 30 Q 8 24, 4 40" stroke="${C.dark}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M36 26 Q 14 16, 10 30" stroke="${C.body}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
        moth: `<path d="M46 24 Q 38 6, 22 4" stroke="${C.dark}" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M60 22 Q 66 4, 84 2" stroke="${C.dark}" stroke-width="2" fill="none" stroke-linecap="round"/>` + [0, 1, 2, 3, 4].map(i => `<path d="M${42 - i * 4} ${18 - i * 3} l -6 -2" stroke="${C.dark}" stroke-width="1.2" stroke-linecap="round"/><path d="M${64 + i * 4} ${16 - i * 3} l 6 -2" stroke="${C.dark}" stroke-width="1.2" stroke-linecap="round"/>`).join(''),
        shell: `<path d="M24 44 C 22 10, 82 8, 80 44 Z" fill="#8a6a3a"/><path d="M24 44 C 22 10, 82 8, 80 44 Z" fill="url(#${id}_sh)"/><path d="M34 42 C 36 20, 68 18, 70 42 M 44 42 C 44 16, 60 16, 60 42" stroke="#46301a" stroke-width="1.4" fill="none"/><path d="M26 42 L 78 42" stroke="#46301a" stroke-width="2"/>`,
        fin: `<path d="M34 28 L 38 4 L 46 22 L 52 2 L 58 22 L 66 6 L 68 28 Z" fill="${C.belly}" opacity=".85"/><path d="M38 6 L 44 24 M 52 4 L 54 24 M 66 8 L 62 26" stroke="${C.dark}" stroke-width="1" fill="none"/>`,
      }[C.crest] || '';
      const brow = { kind: 'M55 35 Q 63 30, 71 34', bright: 'M55 34 Q 63 29, 71 33', keen: 'M55 36 Q 63 33, 71 33', stern: 'M55 33 Q 63 37, 71 35', tired: 'M55 36 Q 63 34, 71 36', flat: 'M56 36 L 70 36' }[C.brow] || 'M55 35 Q 63 30, 71 34';
      const beak = C.crest === 'heron' ? `<path d="M71 45 L 99 50 L 71 55 C 69 51, 69 49, 71 45 Z" fill="${C.beak}"/><path d="M72 50 L 97 50" stroke="rgba(0,0,0,.45)" stroke-width="1"/>`
        : C.crest === 'shell' ? `<path d="M70 44 C 80 42, 90 46, 93 50 C 90 54, 80 58, 70 56 C 68 52, 68 48, 70 44 Z" fill="${C.beak}"/><path d="M78 50 L 90 50" stroke="rgba(0,0,0,.5)" stroke-width="1.2"/><path d="M84 54 l 3 5 M 88 52 l 4 4" stroke="${C.beak}" stroke-width="2" stroke-linecap="round"/>`
        : `<path d="M71 44 C 81 43, 90 47, 94 50 C 90 53, 81 57, 71 55 C 69 51, 69 48, 71 44 Z" fill="${C.beak}"/><path d="M72 50 L 91 50" stroke="rgba(0,0,0,.45)" stroke-width="1"/>`;
      const lid = C.brow === 'tired' ? `<path d="M56 41 Q 64 37, 72 42 L 72 36 Q 64 31, 56 36 Z" fill="${C.body}"/>` : '';
      const extra = C.extra === 'glasses' ? `<circle cx="63.5" cy="43.5" r="9" fill="none" stroke="${BR2}" stroke-width="1.4"/><path d="M54.5 43 L 44 41" stroke="${BR2}" stroke-width="1.4" stroke-linecap="round"/><circle cx="63.5" cy="43.5" r="9" fill="none" stroke="rgba(0,0,0,.3)" stroke-width=".6"/>` : '';
      const breast = C.crest === 'robin' ? `<path d="M36 70 C 40 60, 60 60, 64 70 C 62 82, 38 82, 36 70 Z" fill="${C.belly}"/>` : `<ellipse cx="50" cy="69" rx="15" ry="11" fill="${C.belly}"/>`;
      const faceR = C.crest === 'owl' ? 17 : 14;
      fig = `<path d="M2 102 C 12 74, 32 66, 50 66 C 68 66, 88 74, 98 102 Z" fill="${C.cloak}"/>
      <path d="M28 80 C 38 70, 62 70, 72 80 L 68 86 C 60 79, 40 79, 32 86 Z" fill="${C.collar}"/>
      ${breast}
      <ellipse cx="52" cy="44" rx="24" ry="23" fill="${C.body}"/>
      <ellipse cx="60" cy="47" rx="${faceR}" ry="${faceR - 1}" fill="${C.belly}" opacity="${C.crest === 'owl' ? .85 : .55}"/>
      ${crest}${beak}
      <circle cx="63.5" cy="43.5" r="7" fill="#fff6e0"/><circle cx="64.8" cy="43.8" r="4.6" fill="${C.iris}"/><circle cx="65.6" cy="43.8" r="2.6" fill="${C.eye}"/><circle cx="66.8" cy="41.6" r="1.5" fill="#fff"/>
      ${lid}<path d="${brow}" stroke="${C.dark}" stroke-width="2" fill="none" stroke-linecap="round"/>${extra}`;
    } else if (C.kind === 'pip') {
      fig = `<circle cx="50" cy="64" r="26" fill="url(#${id}_gl)"/>
      <ellipse cx="34" cy="50" rx="7" ry="17" fill="#ffffff" opacity=".22" transform="rotate(-22 34 50)"/><ellipse cx="66" cy="50" rx="7" ry="17" fill="#ffffff" opacity=".22" transform="rotate(22 66 50)"/>
      <ellipse cx="50" cy="52" rx="15" ry="19" fill="#3a3a26"/><ellipse cx="50" cy="63" rx="12" ry="11" fill="#d8ff7a"/><ellipse cx="50" cy="66" rx="7" ry="6" fill="#f6ffd0"/>
      <path d="M38 48 Q 50 46, 62 48 M 38 56 Q 50 54, 62 56" stroke="#2a2a18" stroke-width="1.2" fill="none"/>
      <circle cx="50" cy="35" r="13" fill="#2b2b1c"/>
      <path d="M44 24 Q 36 10, 26 10 M 56 24 Q 64 10, 74 10" stroke="#2b2b1c" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="26" cy="10" r="2.2" fill="#d8ff7a"/><circle cx="74" cy="10" r="2.2" fill="#d8ff7a"/>
      <circle cx="44.5" cy="34" r="5" fill="#fff6e0"/><circle cx="55.5" cy="34" r="5" fill="#fff6e0"/><circle cx="45.5" cy="34.5" r="3" fill="#1a1a0a"/><circle cx="56.5" cy="34.5" r="3" fill="#1a1a0a"/><circle cx="46.6" cy="33.2" r="1.1" fill="#fff"/><circle cx="57.6" cy="33.2" r="1.1" fill="#fff"/>
      <path d="M46 41 Q 50 44, 54 41" stroke="#d8ff7a" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
    } else {
      fig = `<path d="M50 6 C 22 18, 12 58, 16 102 L 84 102 C 88 58, 78 18, 50 6 Z" fill="#160c28"/>
      <path d="M50 10 C 30 22, 22 54, 24 100 M 50 10 C 70 22, 78 54, 76 100" stroke="#3a2660" stroke-width="1" fill="none"/>
      <path d="M26 64 Q 50 40, 74 64 M 30 78 Q 50 58, 70 78 M 36 90 Q 50 74, 64 90" stroke="#5e3f9a" stroke-width="1.1" fill="none" opacity=".8"/>
      <path d="M50 20 Q 42 34, 50 48 Q 58 34, 50 20 Z" fill="none" stroke="#6b4aa8" stroke-width=".9" opacity=".8"/>
      <ellipse cx="40" cy="44" rx="4.2" ry="2.3" fill="#efe6ff"/><ellipse cx="58" cy="38" rx="5.2" ry="2.9" fill="#efe6ff"/><ellipse cx="50" cy="57" rx="3" ry="1.6" fill="#efe6ff"/><ellipse cx="66" cy="54" rx="3.6" ry="2" fill="#efe6ff"/><ellipse cx="33" cy="62" rx="2.4" ry="1.3" fill="#efe6ff"/><ellipse cx="44" cy="70" rx="2" ry="1.1" fill="#efe6ff" opacity=".7"/>
      <circle cx="58" cy="38" r="1.1" fill="#160c28"/><circle cx="40" cy="44" r=".9" fill="#160c28"/>
      <circle cx="50" cy="82" r="9" fill="url(#${id}_gl)"/><circle cx="50" cy="82" r="2.6" fill="#ffd27a" opacity=".85"/>`;
    }
    const glow = C.kind === 'pip' ? '216,255,122' : '255,210,122';
    return `<svg viewBox="0 0 100 100" width="${px || 100}" height="${px || 100}" aria-hidden="true"><defs>
      <radialGradient id="${id}_bg" cx="50%" cy="30%" r="70%"><stop offset="0" stop-color="${C.kind === 'dark' ? '#2a1848' : '#2b2416'}"/><stop offset="1" stop-color="#0a0806"/></radialGradient>
      <radialGradient id="${id}_gl"><stop offset="0" stop-color="rgba(${glow},.9)"/><stop offset="1" stop-color="rgba(${glow},0)"/></radialGradient>
      <linearGradient id="${id}_br" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${BR0}"/><stop offset=".3" stop-color="${BR1}"/><stop offset=".5" stop-color="${BR2}"/><stop offset=".75" stop-color="${BR3}"/><stop offset="1" stop-color="${BR2}"/></linearGradient>
      <linearGradient id="${id}_sh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="rgba(255,230,180,.35)"/><stop offset="1" stop-color="rgba(0,0,0,.35)"/></linearGradient>
      <clipPath id="${id}_cp"><circle cx="50" cy="50" r="46"/></clipPath></defs>
      <circle cx="50" cy="50" r="48" fill="#0a0704"/><circle cx="50" cy="50" r="47" fill="url(#${id}_bg)"/>
      <g clip-path="url(#${id}_cp)">${fig}</g>
      <circle cx="50" cy="50" r="47" fill="none" stroke="url(#${id}_br)" stroke-width="2.6"/><circle cx="50" cy="50" r="44" fill="none" stroke="rgba(214,186,124,.35)" stroke-width=".8"/>
      ${[[50, 3], [97, 50], [50, 97], [3, 50]].map(([x, y]) => `<path d="M${x} ${y - 3} l 3 3 -3 3 -3 -3 z" fill="${BR2}"/>`).join('')}
    </svg>`;
  }

  /* ------------------------------------------------------------------ the scenes between the seas
     Each takes what the crew just did and returns [who, line] pairs. L is the log of the sea just crossed:
     { t time, h lights lost, d times dark, s swaps, k shadows, f fireflies, n of }. G is the gems fitted by station, H the hold. */
  const helmKind = G => { const g = G && G[0]; return g ? g.k : ''; };
  const SCENES = {
    intro() { return { place: "The Keeper's dock, at the edge of the Hollow", lines: [
      ['keeper', "Come in, come in. Mind the step, it's wet. You're the two Pip found?"],
      ['pip', "They were sitting on the bank with one candle between them. I thought: those two will do."],
      ['keeper', "I'm the Keeper. Linnet, if you like. I used to light the shrines of this forest. There were two of us. There have to be two."],
      ['robin', "What happened to the other one?"],
      ['keeper', "The forest went dark, and someone I love went into it alone to put that right. That was a long night ago. Now the Dark keeps the fireflies, and without them the Hollow can't remember itself."],
      ['wren', "And you want us to go and get them."],
      ['keeper', "I want you to take my lantern ship, and bring every firefly home, and not do it alone. Not for one minute. One of you carries the flame. The other keeps the wind off it. Promise me that."],
      ['robin', "Promise."], ['wren', "…Promise."],
      ['pip', "I'll ride on the lantern. I'm good at being warm."],
    ] }; },
    nest1(L) { return { place: 'The nest at the Shallows', lines: [
      ['keeper', "You made it. The Heron will carry the ship deeper, they always have. They don't talk. Don't take it personally."],
      ['moth', "…I remember wings. I remember being warm. Was that you, little lights?"],
      ['pip', "The Hollow Mother! She's… she's a moth. She's lovely."],
      ['moth', "I was the lantern-bearer of the Shallows, before the Dark hollowed me out. I'll tend this nest while you're gone. Bring me news of the others."],
      !L ? ['keeper', "You went dark, and you got up. That's the whole job, honestly."] : L.d === 0 ? ['keeper', "And not once dark. Not once! Linnet's lantern, you two."] : L.d >= 3 ? ['keeper', "You went dark more than once. I counted. And every time, you got up. That's the only part I mind about."] : ['keeper', "You went dark, and you got up. That's the whole job, honestly."],
      ...(L && L.s >= 15 ? [['wren', "We swapped stations about a hundred times."], ['robin', "Ninety. I counted."]] : [['robin', "We barely moved. Should we have moved more?"], ['keeper', "You'll know when. The ship tells you."]]),
      ['keeper', "Now. There's an old shellback in the Warrens who used to mend the shrine lamps. Be gentle with him. He bites."],
    ] }; },
    nest2(L, G) { const hk = helmKind(G); return { place: 'The nest at the Warrens', lines: [
      ['king', "Ow. Ow. My shell. Who— oh. You're the ones with the lantern. I'd have opened up if you'd knocked."],
      ['keeper', "Horace. You charged them four times."],
      ['king', "I was hollow, Linnet! You know what that's like. Everything looks like a thing to crush."],
      hk === 'metal' ? ['king', "That's a freight helm you've fitted. Good. You'll want the weight where you're going."] : hk === 'ember' ? ['king', "An Ember helm. Snappy. Don't dash into anything with a face."] : hk === 'mire' ? ['king', "Amoeba on the helm? That slime gets everywhere. Suits you, somehow."] : hk ? ['king', "A mixed helm. Clever. Clever gets you killed, but it's clever."] : ['king', "No helm gem at all? Brave. Or broke. I'll come to the nests and mind your gems, since someone has to."],
      ['king', "Tap a gem, tap a station. Don't make me explain it twice, I've a headache the size of a cave."],
      L && L.h >= 12 ? ['king', "And stop hitting the bark. I felt every single one of those."] : ['king', "Not a scratch on my tunnels, either. Thank you for that."],
      ['keeper', "Undertow next, loves. Lean into the current. And listen for singing."],
      ['pip', "I like singing."], ['keeper', "Not this singing, pet."],
    ] }; },
    theft() { return { place: 'Adrift, somewhere in the Night Sea', lines: [
      ['wren', "Robin? Robin, say something."],
      ['robin', "I'm here. I'm here. The lantern's… it's nearly out."],
      ['keeper', "Lantern Ship. Oh, thank the stars. Listen to me. It took the fireflies. It took most of your light. It did not take you."],
      ['wren', "It took Pip."],
      ['keeper', "…I know. Pip's braver than all of us, and that's saying something. I've met you two."],
      ['keeper', "Here's what I didn't tell you at the dock. The Dark isn't a monster. It's what the forest became when the lamps went out, and it hoards the warm things because it's cold. I think it still remembers how to be something else."],
      ['robin', "How do you know?"],
      ['keeper', "Because I know who went into it. Fly dim. Shoot the cages. Hunt the moss. I'm right here the whole way."],
    ] }; },
    nest4(L) { return { place: 'The nest at the Night Sea', lines: [
      ['pip', "I'm back! Did you miss me? Don't answer. I could tell."],
      ['siren', "Hmmm. That song I sang at you. It wasn't mine. The Dark put it in my throat. The real one is quieter. You'll hear it on the water from now on."],
      ['keeper', "Robin. Wren. Sit down a moment. I owe you a name."],
      ['keeper', "The other keeper was Wick. A nightjar, the kind that sings at dusk. We lit the shrines together for forty years. The night the lamps went out I was afraid, and he wasn't, and he went to do it alone."],
      ['keeper', "What's in the Heartwood is what's left of him, wrapped in every cold thing the forest had. When it spoke to you in the Warrens, that was his voice. I'd know it anywhere."],
      ...(L && L.d === 0 ? [['robin', "We didn't go dark once in there."], ['keeper', "I saw. I had my wings over my eyes the whole time, but I saw."]] : [['wren', "We went dark in there. More than once."], ['keeper', "And you got up. You always get up. That's why it's you."]]),
      ['wren', "So we're not going to end it."],
      ['keeper', "No, love. You're going to light it. Carry the lantern into the heart. One flies, one keeps the wind off. The thing I couldn't do. The thing he couldn't do alone."],
      ['pip', "And then Linnet gets her Wick back, and the forest remembers, and I get a very long nap."],
    ] }; },
    finale(all) { const dark = Object.values(all || {}).reduce((a, l) => a + (l.d || 0), 0); return { place: "The Keeper's dock, in the morning", lines: [
      ['heron', "…Well done."],
      ['pip', "THE HERON TALKS?"],
      ['keeper', "Only when it matters. Hello, Wick."],
      ['wick', "Hello, Linnet. You've gone grey."], ['keeper', "You've gone forty years. Sit down."],
      ['wick', "I thought one of us could do it. I was wrong about that, and about most things. Not about you."],
      ['king', "If you two are quite finished, there's a lamp on every shrine in this forest wants lighting, and I've only got the one shell."],
      dark === 0 ? ['wick', "Not once dark, Linnet says. In forty years I never managed that."] : ['keeper', "Every time it went out, you lit it again. I counted. I'll always count."],
      ['keeper', "Robin. Wren. You carried a light through the whole dark and never once set it down. That's the only thing a keeper is. Go home. Sleep. Come back when the fireflies are restless."],
      ['pip', "One small ship."], ['keeper', "That's how every light starts."],
    ] }; },
  };
  window.CAST = CAST; window.portraitSVG = portraitSVG; window.SCENES = SCENES;
})();
