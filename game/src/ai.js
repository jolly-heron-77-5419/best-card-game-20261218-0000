// The rival, Vesper the Lantern-Keeper: readable, counterable placement.
// Apprentice plays loosely, Duelist greedily, Master searches every legal
// assignment of hand cards to lanes and picks the best expected swing.
import { lanePowers, resolveLane } from './cards.js';

// Score a full board from the AI's point of view: net damage is king,
// healing and unspent energy are worth a little, empty lanes facing a
// strong card are punished through the damage term already.
export function evaluateBoard(aiLanes, playerLanes, energyLeft) {
  const ap = lanePowers(aiLanes, playerLanes);
  const pp = lanePowers(playerLanes, aiLanes);
  let score = energyLeft * 0.15;
  for (let i = 0; i < 3; i++) {
    const r = resolveLane(aiLanes[i], playerLanes[i], ap[i], pp[i]);
    score += (r.damageToFoe - r.damageToMe) * 2 + (r.healMe - r.healFoe);
    if (r.winner === 'me') score += 0.6;
    if (r.winner === 'foe') score -= 0.6;
  }
  return score;
}

function* assignments(hand, energy) {
  // Every way to fill a subset of the 3 lanes with distinct affordable cards.
  const lanes = [null, null, null];
  function* rec(lane, spent, used) {
    if (lane === 3) { yield { lanes: [...lanes], spent }; return; }
    yield* rec(lane + 1, spent, used);
    for (let h = 0; h < hand.length; h++) {
      if (used.has(h) || spent + hand[h].cost > energy) continue;
      lanes[lane] = hand[h]; used.add(h);
      yield* rec(lane + 1, spent + hand[h].cost, used);
      lanes[lane] = null; used.delete(h);
    }
  }
  yield* rec(0, 0, new Set());
}

export function chooseAiPlay(hand, playerLanes, energy, difficulty, rng) {
  const options = [...assignments(hand, energy)]
    .filter((o) => o.lanes.some(Boolean))
    .map((o) => ({ ...o, score: evaluateBoard(o.lanes, playerLanes, energy - o.spent) }));
  if (!options.length) return { lanes: [null, null, null], spent: 0 };
  options.sort((a, b) => b.score - a.score);
  if (difficulty === 'master') return options[0];
  if (difficulty === 'duelist') {
    // Mostly sharp, occasionally the second-best line: beatable, not random.
    return options[rng() < 0.25 && options[1] ? 1 : 0];
  }
  // Apprentice: spends most of her energy, but places almost at random —
  // she fills lanes without reading suit triangles or combos.
  const committed = options.filter((o) => o.spent >= Math.ceil(energy / 2));
  const pool = committed.length ? committed : options;
  return pool[Math.floor(rng() * pool.length)];
}

// One readable tell shown to the player before the rival commits.
export function aiTell(difficulty, round) {
  const tells = {
    apprentice: 'Vesper hums and shuffles, barely glancing at your lanes.',
    duelist: 'Vesper studies your strongest lane, thumb on a card edge.',
    master: 'Vesper goes very still. She is counting suit advantages.',
  };
  return `${tells[difficulty]} (Round ${round})`;
}
