// Emberhand card catalogue and pure duel rules: suits, decks, lane maths.
// No DOM here, so the same rules can be unit-tested under Node.

export const SUITS = {
  ember: { name: 'Ember', glyph: '▲', colour: '#ff7a3c', beats: 'thorn', motto: 'burns the briar' },
  tide:  { name: 'Tide',  glyph: '●', colour: '#35c4d8', beats: 'ember', motto: 'drowns the flame' },
  thorn: { name: 'Thorn', glyph: '✦', colour: '#7ed957', beats: 'tide',  motto: 'drinks the river' },
};

export const LANES = [
  { key: 'Q', name: 'Ember Lane', suit: 'ember' },
  { key: 'W', name: 'Tide Lane', suit: 'tide' },
  { key: 'E', name: 'Thorn Lane', suit: 'thorn' },
];

export const ABILITIES = {
  none:   { label: 'Steady', text: 'No trick. Just honest power.' },
  shield: { label: 'Aegis 2', text: 'Blocks 2 damage if this lane is lost.' },
  draw:   { label: 'Kindle', text: 'Draw a card when played.' },
  spark:  { label: 'Spark 1', text: 'Win this lane: 1 extra damage.' },
  mend:   { label: 'Mend 1', text: 'Win or tie this lane: heal 1 life.' },
  thorns: { label: 'Thorns 1', text: 'Lose this lane: rival takes 1 back.' },
  rally:  { label: 'Rally', text: 'Neighbouring friendly lanes get +1 power.' },
};

// name, suit, cost, power, ability, flavour glyph for the card art
const CATALOGUE = [
  ['Cinder Imp', 'ember', 1, 3, 'spark', '♨'], ['Coal Sprite', 'ember', 1, 2, 'draw', '✺'],
  ['Lantern Fox', 'ember', 2, 4, 'rally', '♞'], ['Ash Duelist', 'ember', 2, 5, 'none', '⚔'],
  ['Kiln Golem', 'ember', 3, 6, 'shield', '♜'], ['Flare Dancer', 'ember', 3, 5, 'spark', '♛'],
  ['Sunforge Titan', 'ember', 4, 8, 'none', '☀'], ['Ember Phoenix', 'ember', 4, 7, 'mend', '♝'],
  ['Puddle Newt', 'tide', 1, 3, 'mend', '≈'], ['Mist Minnow', 'tide', 1, 2, 'draw', '∿'],
  ['Reed Heron', 'tide', 2, 4, 'rally', '♟'], ['Tide Caller', 'tide', 2, 5, 'none', '♆'],
  ['Shell Warden', 'tide', 3, 6, 'shield', '◎'], ['Moonlit Eel', 'tide', 3, 5, 'thorns', '☾'],
  ['Abyss Leviathan', 'tide', 4, 8, 'none', '♠'], ['Pearl Oracle', 'tide', 4, 7, 'draw', '◉'],
  ['Briar Cub', 'thorn', 1, 3, 'thorns', '❀'], ['Seed Sower', 'thorn', 1, 2, 'draw', '✿'],
  ['Fern Archer', 'thorn', 2, 4, 'spark', '➶'], ['Moss Knight', 'thorn', 2, 5, 'shield', '♣'],
  ['Thorn Matriarch', 'thorn', 3, 6, 'rally', '♕'], ['Nightshade', 'thorn', 3, 5, 'thorns', '✧'],
  ['Elder Treant', 'thorn', 4, 8, 'mend', '♣'], ['Verdant Wyrm', 'thorn', 4, 7, 'none', '§'],
];

let nextId = 1;
export function makeCard([name, suit, cost, power, ability, art]) {
  return { id: nextId++, name, suit, cost, power, ability, art };
}

export function seededRandom(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildDeck(rng) {
  const deck = CATALOGUE.map(makeCard);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function cardByName(name) {
  return makeCard(CATALOGUE.find((c) => c[0] === name));
}

// +2 when your suit beats the opposing card's suit (Ember>Thorn>Tide>Ember).
export function suitBonus(card, foe) {
  if (!card || !foe) return 0;
  return SUITS[card.suit].beats === foe.suit ? 2 : 0;
}

// Three cards of one suit: +2 each (Flush). One of each suit: +1 each (Harmony).
export function comboBonus(lanes) {
  const suits = lanes.filter(Boolean).map((c) => c.suit);
  if (suits.length < 3) return { per: 0, label: '' };
  if (suits.every((s) => s === suits[0])) return { per: 2, label: 'Flush +2 each' };
  if (new Set(suits).size === 3) return { per: 1, label: 'Harmony +1 each' };
  return { per: 0, label: '' };
}

// Effective power of every lane card for one side, facing the other side.
export function lanePowers(mine, theirs) {
  const combo = comboBonus(mine);
  return mine.map((card, i) => {
    if (!card) return 0;
    let p = card.power + suitBonus(card, theirs[i]) + combo.per;
    if (mine[i - 1]?.ability === 'rally') p += 1;
    if (mine[i + 1]?.ability === 'rally') p += 1;
    // A card standing in its home lane burns a little brighter.
    if (LANES[i].suit === card.suit) p += 1;
    return p;
  });
}

// Resolve one lane: returns damage each side takes plus heal amounts.
export function resolveLane(myCard, foeCard, myPower, foePower) {
  const out = { damageToMe: 0, damageToFoe: 0, healMe: 0, healFoe: 0, winner: 'tie' };
  if (!myCard && !foeCard) return out;
  if (myPower > foePower) {
    out.winner = 'me';
    out.damageToFoe = myPower - foePower + (myCard?.ability === 'spark' ? 1 : 0);
    if (foeCard?.ability === 'shield') out.damageToFoe = Math.max(0, out.damageToFoe - 2);
    if (foeCard?.ability === 'thorns') out.damageToMe += 1;
    if (myCard?.ability === 'mend') out.healMe += 1;
  } else if (foePower > myPower) {
    out.winner = 'foe';
    out.damageToMe = foePower - myPower + (foeCard?.ability === 'spark' ? 1 : 0);
    if (myCard?.ability === 'shield') out.damageToMe = Math.max(0, out.damageToMe - 2);
    if (myCard?.ability === 'thorns') out.damageToFoe += 1;
    if (foeCard?.ability === 'mend') out.healFoe += 1;
  } else {
    if (myCard?.ability === 'mend') out.healMe += 1;
    if (foeCard?.ability === 'mend') out.healFoe += 1;
  }
  return out;
}

export function energyForRound(round) { return Math.min(7, 2 + round); }
export const MAX_ROUNDS = 7;
export const START_LIFE = 20;
