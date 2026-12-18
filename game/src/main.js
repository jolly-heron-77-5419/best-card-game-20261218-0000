// Emberhand — Lantern Duel: game state, turn flow, input and shot scenes.
// You and Vesper commit cards to three lanes; lanes clash, the margin
// becomes damage, and after seven rounds (or a life total hitting zero)
// the brighter lantern wins.
import {
  SUITS, LANES, buildDeck, cardByName, seededRandom, lanePowers,
  resolveLane, comboBonus, energyForRound, MAX_ROUNDS, START_LIFE,
} from './cards.js';
import { chooseAiPlay, aiTell } from './ai.js';
import { cardElement, cardBackElement, floatNumber, statBox } from './ui.js';
import { sfx, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const rng = seededRandom(Number(params.get('seed')) || (Date.now() % 2147483647));

const DIFFICULTIES = {
  apprentice: { label: 'Apprentice', blurb: 'Vesper plays loosely. Learn the lanes.' },
  duelist: { label: 'Duelist', blurb: 'A fair, readable rival. The intended duel.' },
  master: { label: 'Master', blurb: 'Vesper searches every line. Bring your best hand.' },
};

let S = null;           // whole duel state
let selected = -1;      // index into S.myHand
let busy = false;       // AI / clash animation in progress
let paused = false;
let difficulty = 'duelist';

function freshState() {
  return {
    round: 1, myLife: START_LIFE, foeLife: START_LIFE,
    myDeck: buildDeck(rng), foeDeck: buildDeck(rng),
    myHand: [], foeHand: [], myLanes: [null, null, null], foeLanes: [null, null, null],
    myDiscard: [], foeDiscard: [],
    energy: energyForRound(1), foeEnergy: energyForRound(1),
    myLanterns: 0, foeLanterns: 0, damageDealt: 0, damageTaken: 0,
    swapped: false, over: false, phase: 'title',
    laneResults: [null, null, null],
  };
}

function draw(who, n) {
  const hand = who === 'me' ? S.myHand : S.foeHand;
  const deck = who === 'me' ? S.myDeck : S.foeDeck;
  const discard = who === 'me' ? S.myDiscard : S.foeDiscard;
  for (let i = 0; i < n && hand.length < 7; i++) {
    if (!deck.length) { deck.push(...discard.splice(0)); shuffle(deck); }
    if (deck.length) hand.push(deck.pop());
  }
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]];
  }
}

function startDuel() {
  S = freshState();
  S.phase = 'play';
  draw('me', 5); draw('foe', 5);
  selected = -1; busy = false; paused = false;
  hideOverlay();
  banner('Your move — commit cards to the lanes, then End turn.');
  sfx.turn();
  render();
}

function banner(text) { $('banner').textContent = text; }

// ---------------- rendering ----------------
function render() {
  if (!S) return;
  $('foeLife').textContent = `♥ ${Math.max(0, S.foeLife)} / ${START_LIFE}`;
  $('myLife').textContent = `♥ ${Math.max(0, S.myLife)} / ${START_LIFE}`;
  $('foeLifeFill').style.width = `${Math.max(0, S.foeLife / START_LIFE * 100)}%`;
  $('myLifeFill').style.width = `${Math.max(0, S.myLife / START_LIFE * 100)}%`;
  $('foeDeck').textContent = S.foeDeck.length;
  $('myDeck').textContent = S.myDeck.length;
  $('roundLabel').textContent = `ROUND ${Math.min(S.round, MAX_ROUNDS)} / ${MAX_ROUNDS}`;
  $('scoreLabel').textContent = `Lanterns ★ ${S.myLanterns} — ${S.foeLanterns} ★`;
  $('diffTag').textContent = DIFFICULTIES[difficulty].label;
  $('energyNow').textContent = S.energy;
  $('energyMax').textContent = energyForRound(S.round);
  $('tell').textContent = S.phase === 'play' ? aiTell(difficulty, S.round) : '';
  const combo = comboBonus(S.myLanes);
  $('comboLabel').textContent = combo.label ? `✨ ${combo.label}!` : '';
  $('swapBtn').disabled = S.swapped || busy || S.phase !== 'play' || S.myLanes.some(Boolean);
  $('endBtn').disabled = busy || S.phase !== 'play';
  $('endBtn').textContent = S.myLanes.some(Boolean) ? 'End turn ↵' : 'Pass turn ↵';

  const foeHand = $('foeHand'); foeHand.innerHTML = '';
  S.foeHand.forEach((_, i) => foeHand.appendChild(cardBackElement(i)));

  renderLanes();
  renderHand();
}

function renderLanes() {
  const wrap = $('lanes'); wrap.innerHTML = '';
  const myPow = lanePowers(S.myLanes, S.foeLanes);
  const foePow = lanePowers(S.foeLanes, S.myLanes);
  LANES.forEach((lane, i) => {
    const el = document.createElement('div');
    el.className = `lane ${lane.suit}`;
    el.dataset.lane = i;
    if (S.laneResults[i] === 'me') el.classList.add('won-mine');
    if (S.laneResults[i] === 'foe') el.classList.add('won-foe');
    const canTarget = S.phase === 'play' && !busy && selected >= 0 && !S.myLanes[i]
      && S.myHand[selected] && S.myHand[selected].cost <= S.energy;
    if (canTarget) el.classList.add('target');

    const head = document.createElement('div');
    head.className = 'lanehead';
    head.innerHTML = `<span style="color:${SUITS[lane.suit].colour}">${SUITS[lane.suit].glyph}</span> ${lane.name} <b>[${lane.key}]</b>`;
    el.appendChild(head);

    el.appendChild(slot(S.foeLanes[i], 'foe-played', SUITS[lane.suit].glyph));
    const vs = document.createElement('div');
    vs.className = 'vs';
    vs.innerHTML =
      `<span class="pow foe ${foePow[i] > myPow[i] ? 'leading' : ''}">${foePow[i] || '–'}</span>` +
      `<span>⚔</span>` +
      `<span class="pow mine ${myPow[i] > foePow[i] ? 'leading' : ''}">${myPow[i] || '–'}</span>`;
    el.appendChild(vs);
    el.appendChild(slot(S.myLanes[i], 'played', SUITS[lane.suit].glyph));

    el.addEventListener('click', () => placeSelected(i));
    wrap.appendChild(el);
  });
}

function slot(card, cls, glyph) {
  if (!card) {
    const el = document.createElement('div');
    el.className = 'slot empty'; el.textContent = glyph;
    return el;
  }
  const wrap = document.createElement('div');
  wrap.className = 'slot';
  wrap.appendChild(cardElement(card, { className: cls }));
  return wrap;
}

function renderHand() {
  const wrap = $('myHand'); wrap.innerHTML = '';
  S.myHand.forEach((card, i) => {
    const btn = cardElement(card, { button: true, keyHint: String(i + 1) });
    if (i === selected) btn.classList.add('selected');
    if (card.cost > S.energy) btn.classList.add('unaffordable');
    btn.addEventListener('click', () => selectCard(i));
    wrap.appendChild(btn);
  });
  if (!S.myHand.length) {
    const p = document.createElement('p');
    p.textContent = 'Your hand is empty — End turn and draw.';
    p.style.cssText = 'font-style:italic;color:#cdbb93;padding-bottom:70px';
    wrap.appendChild(p);
  }
}

// ---------------- player actions ----------------
function selectCard(i) {
  if (busy || S.phase !== 'play') return;
  selected = selected === i ? -1 : i;
  sfx.select();
  render();
}

function placeSelected(lane) {
  if (busy || S.phase !== 'play' || selected < 0) return;
  const card = S.myHand[selected];
  if (!card || S.myLanes[lane]) return;
  if (card.cost > S.energy) { banner(`Not enough energy — ${card.name} costs ${card.cost}⚡.`); return; }
  S.myHand.splice(selected, 1);
  S.myLanes[lane] = card;
  S.energy -= card.cost;
  selected = -1;
  sfx.play();
  if (card.ability === 'draw') { draw('me', 1); banner(`${card.name} kindles — you draw a card.`); sfx.draw(); }
  else banner(`${card.name} takes the ${LANES[lane].name}.`);
  render();
}

function swapHand() {
  if (S.swapped || busy || S.phase !== 'play' || S.myLanes.some(Boolean)) return;
  S.myDiscard.push(...S.myHand.splice(0));
  draw('me', 5);
  S.swapped = true; selected = -1;
  sfx.draw();
  banner('Fresh hand, fresh luck. The lanterns approve.');
  render();
}

const wait = (ms) => new Promise((res) => {
  const tick = () => { if (paused) setTimeout(tick, 120); else setTimeout(res, ms); };
  tick();
});

async function endTurn() {
  if (busy || S.phase !== 'play') return;
  busy = true; selected = -1;
  S.phase = 'foe';
  banner('Vesper commits her cards…');
  render();
  await wait(650);

  const play = chooseAiPlay(S.foeHand, S.myLanes, S.foeEnergy, difficulty, rng);
  for (let i = 0; i < 3; i++) {
    if (!play.lanes[i]) continue;
    S.foeLanes[i] = play.lanes[i];
    S.foeHand = S.foeHand.filter((c) => c !== play.lanes[i]);
    if (play.lanes[i].ability === 'draw') draw('foe', 1);
    sfx.foePlay();
    render();
    await wait(520);
  }
  if (!play.lanes.some(Boolean)) { banner('Vesper passes, saving her strength.'); await wait(600); }

  await clash();
}

async function clash() {
  S.phase = 'clash';
  banner('The lanes clash!');
  render();
  await wait(500);
  const myPow = lanePowers(S.myLanes, S.foeLanes);
  const foePow = lanePowers(S.foeLanes, S.myLanes);
  const laneEls = document.querySelectorAll('.lane');
  for (let i = 0; i < 3; i++) {
    if (!S.myLanes[i] && !S.foeLanes[i]) continue;
    const r = resolveLane(S.myLanes[i], S.foeLanes[i], myPow[i], foePow[i]);
    S.laneResults[i] = r.winner === 'tie' ? null : r.winner;
    sfx.clash(Math.abs(myPow[i] - foePow[i]) >= 4);
    if (r.damageToFoe) { S.foeLife -= r.damageToFoe; S.damageDealt += r.damageToFoe; }
    if (r.damageToMe) { S.myLife -= r.damageToMe; S.damageTaken += r.damageToMe; sfx.hurt(); }
    if (r.healMe) { S.myLife = Math.min(START_LIFE, S.myLife + r.healMe); sfx.heal(); }
    if (r.healFoe) { S.foeLife = Math.min(START_LIFE, S.foeLife + r.healFoe); }
    if (r.winner === 'me') S.myLanterns++;
    if (r.winner === 'foe') S.foeLanterns++;
    render();
    // render() rebuilt the lanes; shake and float numbers go on the fresh node
    const fresh = document.querySelectorAll('.lane')[i];
    if (fresh) {
      fresh.classList.add('clashing');
      if (r.damageToFoe) floatNumber(fresh, `-${r.damageToFoe} ♥`, 'hurt-foe');
      if (r.damageToMe) floatNumber(fresh, `-${r.damageToMe} ♥`, 'hurt-me');
      if (r.healMe) floatNumber(fresh, `+${r.healMe} ♥`, 'heal');
    }
    await wait(950);
  }
  await wait(450);
  nextRound();
}

function nextRound() {
  S.myDiscard.push(...S.myLanes.filter(Boolean));
  S.foeDiscard.push(...S.foeLanes.filter(Boolean));
  S.myLanes = [null, null, null]; S.foeLanes = [null, null, null];
  S.laneResults = [null, null, null];
  busy = false;
  if (S.myLife <= 0 || S.foeLife <= 0 || S.round >= MAX_ROUNDS) return finish();
  S.round++;
  S.energy = energyForRound(S.round);
  S.foeEnergy = energyForRound(S.round);
  draw('me', 2); draw('foe', 2);
  S.phase = 'play';
  banner(`Round ${S.round} — ${S.energy}⚡ energy. Your move.`);
  sfx.turn();
  render();
}

function finish() {
  S.over = true; S.phase = 'over';
  let won;
  if (S.foeLife <= 0 && S.myLife > 0) won = true;
  else if (S.myLife <= 0) won = false;
  else if (S.myLife !== S.foeLife) won = S.myLife > S.foeLife;
  else won = S.myLanterns >= S.foeLanterns;
  render();
  showEnd(won);
  if (won) { sfx.win(); confetti(); } else sfx.lose();
}

// ---------------- overlays ----------------
function showOverlay(html) { $('panel').innerHTML = html; $('overlay').classList.add('show'); }
function hideOverlay() { $('overlay').classList.remove('show'); }

function showTitle() {
  S = freshState();
  // A lively table behind the title panel.
  draw('me', 5); draw('foe', 5);
  S.myLanes = [cardByName('Lantern Fox'), null, cardByName('Fern Archer')];
  S.foeLanes = [cardByName('Shell Warden'), cardByName('Tide Caller'), null];
  render();
  banner('The lanterns are lit. Choose your rival.');
  const fan = ['Sunforge Titan', 'Pearl Oracle', 'Elder Treant'].map((n) => cardByName(n));
  showOverlay(`
    <h1>EMBERHAND</h1>
    <h2>— Lantern Duel —</h2>
    <p>Three lanes, three suits, seven rounds. Commit your cards, read Vesper's
       hand, and let the clash margins burn her life total down before yours.</p>
    <div class="fan" id="titleFan"></div>
    <p><b>▲ Ember</b> beats <b>✦ Thorn</b> · <b>✦ Thorn</b> beats <b>● Tide</b> · <b>● Tide</b> beats <b>▲ Ember</b> (+2 power).
       Home lane +1. Three of a suit: Flush +2 each. One of each: Harmony +1 each.</p>
    <div class="diffrow" id="diffRow"></div>
    <button class="bigbtn" id="startBtn" type="button">Light the lanterns ↵</button>
    <p style="font-size:14px;color:#b9a5d6">Mouse: click card → click lane · Keys: 1–7 select, Q/W/E place,
       Enter end turn, P pause, M mute, H help</p>`);
  const fanEl = $('titleFan');
  fan.forEach((c) => fanEl.appendChild(cardElement(c)));
  const row = $('diffRow');
  Object.entries(DIFFICULTIES).forEach(([key, d]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'diffbtn' + (key === difficulty ? ' picked' : '');
    b.innerHTML = `<b>${d.label}</b>${d.blurb}`;
    b.addEventListener('click', () => { difficulty = key; sfx.select(); showTitle(); });
    row.appendChild(b);
  });
  $('startBtn').addEventListener('click', startDuel);
}

function showEnd(won) {
  const title = won ? '🏮 THE LANTERNS ARE YOURS' : '☾ VESPER KEEPS THE FLAME';
  const line = won
    ? `Vesper bows over the table. “Well read, Emberhand. The night market is yours.”`
    : `Vesper trims her lanterns. “Again, when your hand is braver.”`;
  showOverlay(`
    <h1 style="font-size:46px">${title}</h1>
    <h2>${won ? 'Victory' : 'Defeat'} on ${DIFFICULTIES[difficulty].label} · Round ${Math.min(S.round, MAX_ROUNDS)} of ${MAX_ROUNDS}</h2>
    <p>${line}</p>
    <div class="stats">
      ${statBox(`${Math.max(0, S.myLife)} ♥`, 'Your life')}
      ${statBox(`${Math.max(0, S.foeLife)} ♥`, "Vesper's life")}
      ${statBox(`★ ${S.myLanterns}—${S.foeLanterns}`, 'Lanes won')}
      ${statBox(S.damageDealt, 'Damage dealt')}
    </div>
    <button class="bigbtn" id="againBtn" type="button">Duel again ↵</button>
    <button class="bigbtn" id="titleBtn" type="button" style="margin-left:10px">Title</button>`);
  $('againBtn').addEventListener('click', startDuel);
  $('titleBtn').addEventListener('click', showTitle);
}

function showHelp() {
  paused = true;
  showOverlay(`
    <h1 style="font-size:42px">HOW TO DUEL</h1>
    <ul class="rules">
      <li>Each round you get energy (3, growing to 7) and draw 2 cards. Play cards into the three lanes — one per lane — paying their ⚡ cost.</li>
      <li>Press <b>End turn</b> and Vesper commits her own cards, face-up, against yours.</li>
      <li>Lanes clash: higher effective power wins, and the <b>margin is damage</b> to the loser's life (20 each).</li>
      <li><b>Suit triangle:</b> ▲ Ember &gt; ✦ Thorn &gt; ● Tide &gt; ▲ Ember, worth +2. A card in its home lane gets +1.</li>
      <li><b>Combos:</b> three of one suit = Flush (+2 each); one of each suit = Harmony (+1 each).</li>
      <li><b>Abilities:</b> Aegis blocks 2, Spark adds 1 damage on a win, Mend heals, Thorns reflects 1, Rally boosts neighbours, Kindle draws.</li>
      <li>Reduce Vesper to 0 ♥, or lead on life after round 7 (lanterns ★ break ties). You may swap your opening hand once.</li>
      <li>Keys: 1–7 select card · Q/W/E place in lane · Enter end turn · P pause · M mute · H help · Esc deselect.</li>
    </ul>
    <button class="bigbtn" id="resumeBtn" type="button">Back to the duel ↵</button>`);
  $('resumeBtn').addEventListener('click', resume);
}

function resume() {
  paused = false;
  if (S.phase === 'title') showTitle();
  else if (S.phase === 'over') finish();
  else hideOverlay();
}

function showPause() {
  paused = true;
  showOverlay(`
    <h1 style="font-size:46px">⏸ PAUSED</h1>
    <p>The lanterns hold their breath. Round ${S.round}, life ♥ ${Math.max(0, S.myLife)} — ${Math.max(0, S.foeLife)}.</p>
    <button class="bigbtn" id="resumeBtn" type="button">Resume ↵</button>
    <button class="bigbtn" id="quitBtn" type="button" style="margin-left:10px">Abandon duel</button>`);
  $('resumeBtn').addEventListener('click', resume);
  $('quitBtn').addEventListener('click', () => { paused = false; busy = false; showTitle(); });
}

// ---------------- ambience ----------------
function confetti() {
  const canvas = $('embers'); const g = canvas.getContext('2d');
  const bits = Array.from({ length: 160 }, () => ({
    x: Math.random() * canvas.width, y: -20 - Math.random() * 200,
    vx: (Math.random() - .5) * 2, vy: 2 + Math.random() * 3,
    c: ['#ffd98a', '#ff7a3c', '#35c4d8', '#7ed957'][Math.floor(Math.random() * 4)],
    r: 3 + Math.random() * 5,
  }));
  const t0 = performance.now();
  (function frame(t) {
    g.clearRect(0, 0, canvas.width, canvas.height);
    bits.forEach((b) => { b.x += b.vx; b.y += b.vy; g.fillStyle = b.c; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill(); });
    if (t - t0 < 3200) requestAnimationFrame(frame);
    else startEmbers();
  })(t0);
}

function startEmbers() {
  const canvas = $('embers'); const g = canvas.getContext('2d');
  const resize = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
  resize(); addEventListener('resize', resize);
  const motes = Array.from({ length: 70 }, () => ({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight,
    s: .6 + Math.random() * 1.8, v: .15 + Math.random() * .45, ph: Math.random() * 7,
  }));
  (function frame(t) {
    g.clearRect(0, 0, canvas.width, canvas.height);
    motes.forEach((m) => {
      m.y -= m.v; m.x += Math.sin(t / 900 + m.ph) * .25;
      if (m.y < -6) { m.y = canvas.height + 6; m.x = Math.random() * canvas.width; }
      g.fillStyle = 'rgba(255,190,90,.55)';
      g.beginPath(); g.arc(m.x, m.y, m.s, 0, 7); g.fill();
    });
    requestAnimationFrame(frame);
  })(0);
}

// ---------------- input ----------------
$('endBtn').addEventListener('click', endTurn);
$('swapBtn').addEventListener('click', swapHand);
$('muteBtn').addEventListener('click', toggleMute);
$('pauseBtn').addEventListener('click', () => { if (S.phase === 'play' || busy) showPause(); });
function toggleMute() {
  setMuted(!isMuted());
  $('muteBtn').textContent = isMuted() ? '♪ Muted' : '♪ Sound';
}

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'm') return toggleMute();
  if ($('overlay').classList.contains('show')) {
    if (k === 'enter' || k === ' ') {
      e.preventDefault();
      if (S.phase === 'title' && !paused) startDuel();
      else if (S.phase === 'over' && !paused) startDuel();
      else resume();
    }
    if (k === 'p' || k === 'escape') resume();
    return;
  }
  if (k >= '1' && k <= '7') selectCard(Number(k) - 1);
  else if (k === 'q') placeSelected(0);
  else if (k === 'w') placeSelected(1);
  else if (k === 'e') placeSelected(2);
  else if (k === 'enter') endTurn();
  else if (k === 'escape') { selected = -1; render(); }
  else if (k === 'p') showPause();
  else if (k === 'h') showHelp();
});

// ---------------- deterministic screenshot scenes ----------------
function shotScene(name) {
  S = freshState();
  S.phase = 'play';
  S.round = 4; S.myLife = 16; S.foeLife = 13;
  S.myLanterns = 4; S.foeLanterns = 3;
  S.energy = 3; S.foeEnergy = 5;
  S.damageDealt = 9; S.damageTaken = 6;
  S.myHand = ['Sunforge Titan', 'Mist Minnow', 'Thorn Matriarch', 'Puddle Newt', 'Ash Duelist'].map(cardByName);
  S.foeHand = ['Coal Sprite', 'Moonlit Eel', 'Briar Cub', 'Pearl Oracle', 'Kiln Golem'].map(cardByName);
  S.myDeck = S.myDeck.slice(0, 11); S.foeDeck = S.foeDeck.slice(0, 12);
  S.myLanes = [cardByName('Lantern Fox'), cardByName('Tide Caller'), null];
  S.foeLanes = [cardByName('Shell Warden'), cardByName('Nightshade'), cardByName('Fern Archer')];
  selected = 2;
  banner('Your move — place Thorn Matriarch, then End turn.');
  hideOverlay();
  render();
  if (name === 'title') showTitle();
  if (name === 'win') {
    S.foeLife = 0; S.myLife = 9; S.round = 6; S.myLanterns = 9; S.foeLanterns = 6;
    S.damageDealt = 23; render(); showEnd(true);
  }
  if (name === 'loss') {
    S.myLife = 0; S.foeLife = 7; S.round = 7; S.myLanterns = 5; S.foeLanterns = 10;
    S.damageDealt = 14; render(); showEnd(false);
  }
}

startEmbers();
const shot = params.get('shot');
if (shot) shotScene(shot);
else showTitle();
