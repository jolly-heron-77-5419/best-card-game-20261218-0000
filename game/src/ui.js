// DOM builders for cards and panels: every card face is drawn from data,
// so cost, suit, power and ability stay readable at thumbnail size.
import { SUITS, ABILITIES } from './cards.js';

export function cardElement(card, opts = {}) {
  const el = document.createElement(opts.button ? 'button' : 'div');
  el.className = `card ${card.suit}` + (opts.className ? ` ${opts.className}` : '');
  if (opts.button) el.type = 'button';
  const suit = SUITS[card.suit];
  const ability = ABILITIES[card.ability];
  el.innerHTML =
    `<span class="cost" title="Cost ${card.cost} energy">${card.cost}</span>` +
    `<span class="suitmark" style="color:${suit.colour}" title="${suit.name} suit">${suit.glyph}</span>` +
    `<div class="cname">${card.name}</div>` +
    `<div class="art" style="color:${suit.colour}">${card.art}</div>` +
    `<div class="ability">${suit.glyph} ${suit.name} · ${ability.label}</div>` +
    `<div class="atext">${ability.text}</div>` +
    `<span class="power" title="Power ${card.power}">${card.power}</span>` +
    (opts.keyHint ? `<span class="keyhint">${opts.keyHint}</span>` : '');
  el.setAttribute('aria-label',
    `${card.name}, ${suit.name} suit, cost ${card.cost}, power ${card.power}, ${ability.label}: ${ability.text}`);
  return el;
}

export function cardBackElement(index) {
  const el = document.createElement('div');
  el.className = 'cardback';
  el.style.animationDelay = `${index * 70}ms`;
  el.textContent = '✦';
  el.title = "One of Vesper's face-down cards";
  return el;
}

export function floatNumber(laneEl, text, kind) {
  const el = document.createElement('div');
  el.className = `floatnum ${kind}`;
  el.textContent = text;
  laneEl.appendChild(el);
  setTimeout(() => el.remove(), 1350);
}

export function statBox(value, label) {
  return `<div class="stat"><b>${value}</b><span>${label}</span></div>`;
}
