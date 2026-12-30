// Rules for the casino-style games: Blackjack and Jacks or Better video poker.
// Play chips only. Pure logic with no DOM so it can be tested in node.
import { newDeck } from './deck.js';

/** Small seeded random generator (mulberry32), so tests can fix the cards. */
export function rng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(cards, rand = Math.random) {
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* =============================================================== Blackjack
   Six-deck shoe, reshuffled when a quarter is left. Dealer stands on all 17s
   and peeks for blackjack. Blackjack pays 3 to 2. Double on any first two cards,
   split pairs up to four hands, split aces take one card each. No insurance. */

export const BJ = { decks: 6, reshuffleAt: 0.25, maxHands: 4, minBet: 5 };

export function newShoe(rand = Math.random, decks = BJ.decks) {
  return shuffled(newDeck({ copies: decks }), rand);
}

export const cardPoints = (c) => (c.rank === 1 ? 11 : Math.min(c.rank, 10));

/** Best total for a hand, and whether an ace is still counted as 11. */
export function handValue(cards) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardPoints(c);
    if (c.rank === 1) aces++;
  }
  while (total > 21 && aces) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}

export const isBlackjack = (cards) => cards.length === 2 && handValue(cards).total === 21;

export function newTable(rand = Math.random) {
  return { shoe: newShoe(rand), phase: 'bet', hands: [], active: 0, dealer: [], shuffled: true };
}

function drawFrom(t, faceUp = true, rand = Math.random) {
  if (!t.shoe.length) t.shoe = newShoe(rand);
  const c = t.shoe.pop();
  c.faceUp = faceUp;
  return c;
}

/**
 * Start a round. The caller has already taken `bet` from the bank.
 * Returns the table; when the round ends at once (a blackjack), phase is 'done'.
 */
export function startRound(t, bet, rand = Math.random) {
  t.shuffled = false;
  if (t.shoe.length < BJ.decks * 52 * BJ.reshuffleAt) { t.shoe = newShoe(rand); t.shuffled = true; }
  const hand = { cards: [], bet, done: false, doubled: false, splitAces: false, fromSplit: false, result: null, payout: 0 };
  t.hands = [hand];
  t.active = 0;
  t.dealer = [];
  hand.cards.push(drawFrom(t, true, rand));
  t.dealer.push(drawFrom(t, true, rand));
  hand.cards.push(drawFrom(t, true, rand));
  t.dealer.push(drawFrom(t, false, rand)); // hole card
  t.phase = 'play';

  const dealerBJ = isBlackjack(t.dealer);
  if (dealerBJ || isBlackjack(hand.cards)) {
    hand.done = true;
    finish(t);
  }
  return t;
}

export const activeHand = (t) => t.hands[t.active];

export function canDouble(t, bank) {
  const h = activeHand(t);
  return t.phase === 'play' && h && h.cards.length === 2 && !h.splitAces && bank >= h.bet;
}

export function canSplit(t, bank) {
  const h = activeHand(t);
  return t.phase === 'play' && h && h.cards.length === 2 && !h.splitAces
    && cardPoints(h.cards[0]) === cardPoints(h.cards[1])
    && t.hands.length < BJ.maxHands && bank >= h.bet;
}

function nextHand(t, rand) {
  while (t.active < t.hands.length && t.hands[t.active].done) t.active++;
  if (t.active >= t.hands.length) { finish(t, rand); return; }
  const h = t.hands[t.active];
  // a hand made by a split gets its second card when its turn comes
  if (h.cards.length === 1) {
    h.cards.push(drawFrom(t, true, rand));
    if (h.splitAces || handValue(h.cards).total === 21) { h.done = true; nextHand(t, rand); }
  }
}

export function hit(t, rand = Math.random) {
  const h = activeHand(t);
  if (t.phase !== 'play' || !h) return t;
  h.cards.push(drawFrom(t, true, rand));
  if (handValue(h.cards).total >= 21) { h.done = true; nextHand(t, rand); }
  return t;
}

export function stand(t, rand = Math.random) {
  const h = activeHand(t);
  if (t.phase !== 'play' || !h) return t;
  h.done = true;
  nextHand(t, rand);
  return t;
}

/** Double down. The caller takes another `bet` from the bank first. */
export function double(t, rand = Math.random) {
  const h = activeHand(t);
  h.bet *= 2;
  h.doubled = true;
  h.cards.push(drawFrom(t, true, rand));
  h.done = true;
  nextHand(t, rand);
  return t;
}

/** Split a pair. The caller takes another `bet` from the bank first. */
export function split(t, rand = Math.random) {
  const h = activeHand(t);
  const aces = h.cards[0].rank === 1;
  const second = { ...h, cards: [h.cards.pop()], done: false, doubled: false, splitAces: aces, fromSplit: true };
  h.splitAces = aces;
  h.fromSplit = true;
  t.hands.splice(t.active + 1, 0, second);
  h.cards.push(drawFrom(t, true, rand));
  if (aces || handValue(h.cards).total === 21) { h.done = true; nextHand(t, rand); }
  return t;
}

/** Dealer plays out (if any hand is still live) and every hand is settled. */
function finish(t, rand = Math.random) {
  t.dealer.forEach((c) => { c.faceUp = true; });
  const live = t.hands.some((h) => handValue(h.cards).total <= 21)
    && !(t.hands.length === 1 && !t.hands[0].fromSplit && isBlackjack(t.hands[0].cards));
  if (live && !isBlackjack(t.dealer)) {
    while (handValue(t.dealer).total < 17) t.dealer.push(drawFrom(t, true, rand));
  }
  const d = handValue(t.dealer).total;
  const dealerBJ = isBlackjack(t.dealer);
  for (const h of t.hands) {
    const p = handValue(h.cards).total;
    const playerBJ = !h.fromSplit && isBlackjack(h.cards);
    if (playerBJ && dealerBJ) h.result = 'push';
    else if (playerBJ) h.result = 'blackjack';
    else if (dealerBJ) h.result = 'lose';
    else if (p > 21) h.result = 'bust';
    else if (d > 21 || p > d) h.result = 'win';
    else if (p === d) h.result = 'push';
    else h.result = 'lose';
    // 3 to 2, rounded down to whole chips
    h.payout = { blackjack: h.bet + Math.floor(h.bet * 1.5), win: h.bet * 2, push: h.bet }[h.result] || 0;
  }
  t.phase = 'done';
  t.active = -1;
}

/** Chips to return to the bank for the finished round (stake included). */
export const roundPayout = (t) => t.hands.reduce((s, h) => s + h.payout, 0);

/* ============================================ Video poker: Jacks or Better
   Full-pay 9/6 table. Bet 1 to 5 coins; a royal flush on 5 coins pays 800 for 1. */

export const PAYTABLE = [
  { key: 'royal', name: 'Royal Flush', pays: [250, 500, 750, 1000, 4000] },
  { key: 'sflush', name: 'Straight Flush', pays: [50, 100, 150, 200, 250] },
  { key: 'quads', name: 'Four of a Kind', pays: [25, 50, 75, 100, 125] },
  { key: 'full', name: 'Full House', pays: [9, 18, 27, 36, 45] },
  { key: 'flush', name: 'Flush', pays: [6, 12, 18, 24, 30] },
  { key: 'straight', name: 'Straight', pays: [4, 8, 12, 16, 20] },
  { key: 'trips', name: 'Three of a Kind', pays: [3, 6, 9, 12, 15] },
  { key: 'twopair', name: 'Two Pair', pays: [2, 4, 6, 8, 10] },
  { key: 'jacks', name: 'Jacks or Better', pays: [1, 2, 3, 4, 5] },
];

/** Name the best Jacks or Better hand in five cards, or null when it pays nothing. */
export function evaluatePoker(cards) {
  const ranks = cards.map((c) => c.rank);
  const counts = new Map();
  ranks.forEach((r) => counts.set(r, (counts.get(r) || 0) + 1));
  const groups = [...counts.values()].sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const uniq = [...counts.keys()].sort((a, b) => a - b);
  let straight = false;
  let royal = false;
  if (uniq.length === 5) {
    if (uniq[4] - uniq[0] === 4) straight = true;
    if (uniq.join() === '1,10,11,12,13') { straight = true; royal = true; }
  }
  if (straight && flush) return royal ? 'royal' : 'sflush';
  if (groups[0] === 4) return 'quads';
  if (groups[0] === 3 && groups[1] === 2) return 'full';
  if (flush) return 'flush';
  if (straight) return 'straight';
  if (groups[0] === 3) return 'trips';
  if (groups[0] === 2 && groups[1] === 2) return 'twopair';
  if (groups[0] === 2) {
    const pair = [...counts].find(([, n]) => n === 2)[0];
    if (pair === 1 || pair >= 11) return 'jacks';
  }
  return null;
}

export const pokerPays = (key, coins) => (key ? PAYTABLE.find((p) => p.key === key).pays[coins - 1] : 0);

export function pokerDeal(rand = Math.random) {
  const deck = shuffled(newDeck(), rand);
  const hand = deck.splice(-5).map((c) => ({ ...c, faceUp: true }));
  return { deck, hand, held: [false, false, false, false, false], phase: 'hold' };
}

/** Replace every card that isn't held. */
export function pokerDraw(p) {
  p.hand = p.hand.map((c, i) => (p.held[i] ? c : { ...p.deck.pop(), faceUp: true }));
  p.phase = 'done';
  return p;
}

/* ================================================ Concentration (Memory)
   A pair is two cards of the same rank and colour: 7♥ with 7♦, or K♠ with K♣.
   A full deck makes 26 pairs; smaller boards use a random selection of pairs. */

export const MEMORY_SIZES = [
  { id: 'small', pairs: 8, name: 'Small', detail: '16 cards' },
  { id: 'medium', pairs: 15, name: 'Medium', detail: '30 cards' },
  { id: 'full', pairs: 26, name: 'Full deck', detail: '52 cards' },
];

const colorOf = (suit) => (suit === 1 || suit === 2 ? 'red' : 'black');
export const isMatch = (a, b) => a.id !== b.id && a.rank === b.rank && colorOf(a.suit) === colorOf(b.suit);

export function memoryDeal(pairs = 8, rand = Math.random) {
  // the 26 pairs: for each rank, black (♠+♣) and red (♥+♦)
  const all = [];
  for (let rank = 1; rank <= 13; rank++) all.push([0, 3].map((s) => ({ rank, suit: s })), [1, 2].map((s) => ({ rank, suit: s })));
  const chosen = shuffled(all, rand).slice(0, Math.min(pairs, 26));
  const cards = chosen.flat().map((c) => ({ id: c.suit * 13 + c.rank - 1, suit: c.suit, rank: c.rank, faceUp: false, matched: false }));
  return { cards: shuffled(cards, rand), open: [], turns: 0, matches: 0, pairs: chosen.length, startedAt: null, elapsed: 0, won: false };
}

/**
 * Turn card i face up. With two open cards that don't match, the next flip turns them
 * back down first (the UI also does that after a short pause).
 */
export function memoryFlip(g, i) {
  const c = g.cards[i];
  if (!c || c.faceUp || g.won) return false;
  if (g.open.length === 2) memoryHide(g);
  if (g.startedAt === null) g.startedAt = Date.now();
  c.faceUp = true;
  g.open.push(i);
  if (g.open.length === 2) {
    g.turns++;
    const [a, b] = g.open.map((k) => g.cards[k]);
    if (isMatch(a, b)) {
      a.matched = b.matched = true;
      g.matches++;
      g.open = [];
      g.lastMatch = [a, b];
      if (g.matches === g.pairs) {
        g.won = true;
        g.elapsed += Date.now() - g.startedAt;
        g.startedAt = null;
      }
      return 'match';
    }
    return 'miss';
  }
  return 'open';
}

export function memoryHide(g) {
  g.open.forEach((k) => { g.cards[k].faceUp = false; });
  g.open = [];
}
