import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  handValue, isBlackjack, newTable, startRound, hit, stand, double, split, canSplit, roundPayout, rng,
  evaluatePoker, pokerPays, pokerDeal, pokerDraw, memoryDeal, memoryFlip, memoryHide, isMatch,
} from '../js/casino.js';

const C = (rank, suit = 0) => ({ id: suit * 13 + rank - 1, rank, suit, faceUp: true });
const hand = (...rs) => rs.map((r, i) => C(r, i % 4));

test('hand values count aces as 1 or 11', () => {
  assert.deepEqual(handValue(hand(1, 6)), { total: 17, soft: true });
  assert.deepEqual(handValue(hand(1, 6, 10)), { total: 17, soft: false });
  assert.equal(handValue(hand(1, 1, 9)).total, 21);
  assert.equal(handValue(hand(13, 12, 2)).total, 22);
  assert.ok(isBlackjack(hand(1, 13)));
  assert.ok(!isBlackjack(hand(7, 7, 7)));
});

/** A table whose shoe deals the given ranks in order: player, dealer up, player, dealer hole, then hits. */
function rigged(...ranks) {
  const t = newTable(rng(1));
  t.shoe = ranks.map((r, i) => ({ id: 1000 + i, rank: r, suit: i % 4, faceUp: false })).reverse();
  t.shoe.unshift(...Array.from({ length: 300 }, (_, i) => ({ id: 2000 + i, rank: 10, suit: 0 })));
  return t;
}

test('player blackjack pays 3 to 2', () => {
  const t = startRound(rigged(1, 9, 13, 8), 10);
  assert.equal(t.phase, 'done');
  assert.equal(t.hands[0].result, 'blackjack');
  assert.equal(roundPayout(t), 25);
});

test('dealer blackjack ends the round and beats 20', () => {
  const t = startRound(rigged(10, 1, 10, 13), 10);
  assert.equal(t.phase, 'done');
  assert.equal(t.hands[0].result, 'lose');
  assert.equal(roundPayout(t), 0);
});

test('dealer draws to 17 and busts', () => {
  const t = startRound(rigged(10, 6, 8, 10, 9), 10); // player 18, dealer 16 then 9
  stand(t);
  assert.equal(handValue(t.dealer).total, 25);
  assert.equal(t.hands[0].result, 'win');
  assert.equal(roundPayout(t), 20);
});

test('hitting past 21 busts and loses even when the dealer busts', () => {
  const t = startRound(rigged(10, 6, 5, 10, 9, 9), 10);
  hit(t); // 24
  assert.equal(t.phase, 'done');
  assert.equal(t.hands[0].result, 'bust');
});

test('double down takes one card and doubles the bet', () => {
  const t = startRound(rigged(6, 10, 5, 7, 10), 10); // 11, dealer 17
  double(t);
  assert.equal(t.hands[0].bet, 20);
  assert.equal(t.hands[0].cards.length, 3);
  assert.equal(t.hands[0].result, 'win');
  assert.equal(roundPayout(t), 40);
});

test('split pairs play as two hands; 21 after a split is not blackjack', () => {
  const t = startRound(rigged(8, 10, 8, 8, 3, 13), 10); // 8,8 vs 18
  assert.ok(canSplit(t, 100));
  split(t); // first hand 8+3
  assert.equal(t.hands.length, 2);
  assert.equal(handValue(t.hands[0].cards).total, 11);
  stand(t); // second hand gets 13 → 18
  assert.equal(handValue(t.hands[1].cards).total, 18);
  stand(t);
  assert.equal(t.phase, 'done');
  assert.deepEqual(t.hands.map((h) => h.result), ['lose', 'push']);
  const t2 = startRound(rigged(1, 9, 1, 7, 13, 12), 10);
  split(t2);
  assert.equal(t2.phase, 'done'); // split aces take one card each
  assert.deepEqual(t2.hands.map((h) => h.result), ['win', 'win']);
  assert.equal(roundPayout(t2), 40);
});

test('poker hands are named and paid from the 9/6 table', () => {
  const h = (...cs) => cs.map(([r, s], i) => ({ id: i, rank: r, suit: s }));
  assert.equal(evaluatePoker(h([1, 0], [13, 0], [12, 0], [11, 0], [10, 0])), 'royal');
  assert.equal(evaluatePoker(h([9, 1], [13, 1], [12, 1], [11, 1], [10, 1])), 'sflush');
  assert.equal(evaluatePoker(h([1, 0], [2, 1], [3, 2], [4, 3], [5, 0])), 'straight');
  assert.equal(evaluatePoker(h([1, 0], [13, 1], [12, 2], [11, 3], [10, 0])), 'straight');
  assert.equal(evaluatePoker(h([12, 0], [13, 1], [1, 2], [2, 3], [3, 0])), null); // no wrap-around
  assert.equal(evaluatePoker(h([7, 0], [7, 1], [7, 2], [7, 3], [3, 0])), 'quads');
  assert.equal(evaluatePoker(h([7, 0], [7, 1], [7, 2], [3, 3], [3, 0])), 'full');
  assert.equal(evaluatePoker(h([2, 0], [7, 0], [9, 0], [4, 0], [12, 0])), 'flush');
  assert.equal(evaluatePoker(h([7, 0], [7, 1], [7, 2], [3, 3], [4, 0])), 'trips');
  assert.equal(evaluatePoker(h([7, 0], [7, 1], [3, 2], [3, 3], [4, 0])), 'twopair');
  assert.equal(evaluatePoker(h([11, 0], [11, 1], [3, 2], [5, 3], [4, 0])), 'jacks');
  assert.equal(evaluatePoker(h([1, 0], [1, 1], [3, 2], [5, 3], [4, 0])), 'jacks');
  assert.equal(evaluatePoker(h([10, 0], [10, 1], [3, 2], [5, 3], [4, 0])), null);
  assert.equal(pokerPays('royal', 5), 4000);
  assert.equal(pokerPays('full', 1), 9);
  assert.equal(pokerPays(null, 5), 0);
});

test('poker draw keeps held cards and replaces the rest from the deck', () => {
  const p = pokerDeal(rng(7));
  const before = p.hand.slice();
  p.held = [true, false, true, false, false];
  pokerDraw(p);
  assert.equal(p.hand[0].id, before[0].id);
  assert.equal(p.hand[2].id, before[2].id);
  const ids = new Set(p.hand.map((c) => c.id));
  assert.equal(ids.size, 5);
  assert.ok(!before.some((c, i) => !p.held[i] && ids.has(c.id)));
});

test('concentration pairs match on rank and colour', () => {
  assert.ok(isMatch(C(7, 1), C(7, 2)));
  assert.ok(isMatch(C(13, 0), C(13, 3)));
  assert.ok(!isMatch(C(7, 0), C(7, 1)));
  assert.ok(!isMatch(C(7, 1), C(8, 1)));
  const g = memoryDeal(26, rng(3));
  assert.equal(g.cards.length, 52);
  assert.equal(new Set(g.cards.map((c) => c.id)).size, 52);
  const small = memoryDeal(8, rng(3));
  assert.equal(small.cards.length, 16);
  // every card has exactly one partner
  for (const c of small.cards) assert.equal(small.cards.filter((d) => isMatch(c, d)).length, 1);
});

test('concentration play: miss, match and win', () => {
  const g = memoryDeal(2, rng(5));
  const partner = (i) => g.cards.findIndex((d) => isMatch(g.cards[i], d));
  const other = g.cards.findIndex((d, k) => k !== 0 && k !== partner(0));
  assert.equal(memoryFlip(g, 0), 'open');
  assert.equal(memoryFlip(g, 0), false); // already face up
  assert.equal(memoryFlip(g, other), 'miss');
  assert.equal(memoryFlip(g, partner(0)), 'open'); // hides the two missed cards first
  assert.ok(!g.cards[other].faceUp);
  memoryHide(g);
  memoryFlip(g, 0);
  assert.equal(memoryFlip(g, partner(0)), 'match');
  const rest = g.cards.map((c, k) => k).filter((k) => !g.cards[k].matched);
  memoryFlip(g, rest[0]);
  assert.equal(memoryFlip(g, partner(rest[0])), 'match');
  assert.ok(g.won);
  assert.equal(g.turns, 3);
});

test('a blackjack on an odd bet pays whole chips', () => {
  const t = startRound(rigged(1, 9, 13, 8), 25);
  assert.equal(roundPayout(t), 62);
});
