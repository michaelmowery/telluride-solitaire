import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VARIANTS, deal, draw, move, canMove, canDeal, bestTarget, canAutoComplete, autoStep, movableRun, maxRunLength, findHint,
} from '../js/game.js';

const all = (s) => [...s.stock, ...s.waste, ...s.cells.flat(), ...s.foundations.flat(), ...s.tableau.flat()];
const sortedIds = (s) => all(s).map((c) => c.id).sort((a, b) => a - b);
const card = (suit, rank, faceUp = true, copy = 0) => ({ id: copy * 52 + suit * 13 + rank - 1, suit, rank, faceUp });
const T = (i) => ({ type: 'tableau', index: i });
const F = (i) => ({ type: 'foundation', index: i });
const C = (i) => ({ type: 'cell', index: i });

test('every variant deals a full, unique deck and is repeatable', () => {
  for (const v of VARIANTS) {
    const s = deal(v.id, 42);
    const size = v.rules === 'spider' ? 104 : 52;
    assert.equal(all(s).length, size, v.id);
    assert.equal(new Set(all(s).map((c) => c.id)).size, size, v.id);
    assert.deepEqual(deal(v.id, 42), s, v.id);
  }
});

test('Klondike layout, draw 3 and recycling the waste', () => {
  const k = deal('klondike1', 42);
  assert.equal(k.stock.length, 24);
  k.tableau.forEach((p, i) => { assert.equal(p.length, i + 1); assert.ok(p[i].faceUp); });
  let s = deal('klondike3', 1);
  s = draw(s);
  assert.equal(s.waste.length, 3);
  for (let i = 0; i < 7; i++) s = draw(s);
  assert.equal(s.stock.length, 0);
  s = draw(s);
  assert.equal(s.stock.length, 24);
  assert.ok(s.stock.every((c) => !c.faceUp));
});

test('Klondike rules: foundations, alternating colors, kings to empty columns', () => {
  const s = deal('klondike1', 7);
  s.tableau = [[card(1, 1)], [card(0, 13)], [card(1, 12)], [], [], [], []];
  s.foundations = [[], [], [], []];
  assert.ok(canMove(s, T(0), 0, F(1)));
  assert.ok(!canMove(s, T(0), 0, F(0)));
  assert.ok(canMove(s, T(2), 0, T(1)));
  assert.ok(canMove(s, T(1), 0, T(3)));
  assert.ok(!canMove(s, T(2), 0, T(3)));
  assert.deepEqual(bestTarget(s, T(0), 0), F(1));
});

test('moving the last face-up card flips the one beneath', () => {
  const s = deal('klondike1', 7);
  s.tableau = [[card(2, 5, false), card(1, 1)], [], [], [], [], [], []];
  s.foundations = [[], [], [], []];
  const n = move(s, T(0), 1, F(1));
  assert.ok(n.tableau[0][0].faceUp);
  assert.equal(n.moves, 1);
});

test('FreeCell: 8 face-up columns, free cells, and the supermove limit', () => {
  const s = deal('freecell', 3);
  assert.deepEqual(s.tableau.map((p) => p.length), [7, 7, 7, 7, 6, 6, 6, 6]);
  assert.ok(all(s).every((c) => c.faceUp));
  assert.equal(s.stock.length, 0);
  s.tableau = [[card(0, 9), card(1, 8), card(3, 7), card(2, 6)], [card(2, 10)], [card(0, 2)], [card(0, 3)], [card(0, 4)], [card(0, 5)], [card(3, 11)], [card(3, 12)]];
  s.cells = [[card(3, 1)], [card(3, 2)], [card(3, 3)], []];
  assert.equal(maxRunLength(s, T(1)), 2);
  assert.ok(!canMove(s, T(0), 0, T(1)), 'four cards need more free space');
  s.cells[1] = [];
  assert.equal(maxRunLength(s, T(1)), 3);
  s.cells[2] = [];
  assert.ok(canMove(s, T(0), 0, T(1)), 'four cards with three free cells');
  assert.ok(canMove(s, T(2), 0, C(1)));
  assert.ok(!canMove(s, T(0), 0, C(1)), 'only one card in a cell');
  s.tableau[5] = [];
  assert.ok(canMove(s, T(2), 0, T(5)), 'any card goes in an empty column');
});

test('Spider: same-season runs move, deals need every column filled, full runs clear', () => {
  let s = deal('spider2', 5);
  assert.deepEqual(s.tableau.map((p) => p.length), [6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
  assert.equal(s.stock.length, 50);
  assert.equal(s.foundations.length, 8);
  const dealt = draw(s);
  assert.equal(dealt.stock.length, 40);
  assert.ok(dealt.tableau.every((p) => p.at(-1).faceUp));
  s.tableau[3] = [];
  assert.ok(!canDeal(s));
  assert.equal(draw(s), null);

  s = deal('spider1', 5);
  const run = [];
  for (let r = 13; r >= 2; r--) run.push(card(0, r, true, 1));
  s.tableau[0] = [card(0, 9, false, 2), ...run];
  s.tableau[1] = [card(0, 5, true, 3), card(0, 1, true, 1)];
  assert.ok(movableRun(s, T(0), 1), 'K..2 same suit is one run');
  assert.ok(!canMove(s, T(1), 1, F(0)), 'no manual foundation moves');
  const n = move(s, T(1), 1, T(0));
  assert.equal(n.foundations[0].length, 13, 'completed run cleared');
  assert.equal(n.tableau[0].length, 1);
  assert.ok(n.tableau[0][0].faceUp, 'card under the run flipped');

  s = deal('spider2', 6);
  s.tableau[0] = [card(0, 9), card(1, 8)];
  assert.equal(movableRun(s, T(0), 0), null, 'mixed seasons do not move together');
  assert.ok(movableRun(s, T(0), 1));
});

test('Yukon: any face-up card moves with everything on top of it', () => {
  const s = deal('yukon', 9);
  assert.deepEqual(s.tableau.map((p) => p.length), [1, 6, 7, 8, 9, 10, 11]);
  assert.equal(s.stock.length, 0);
  s.tableau = [[card(0, 9), card(3, 2), card(1, 13)], [card(1, 10)], [], [], [], [], []];
  assert.ok(movableRun(s, T(0), 0));
  assert.ok(canMove(s, T(0), 0, T(1)), 'black 9 onto red 10, carrying unsorted cards');
});

test('auto-complete only when every column already runs downward', () => {
  const s = deal('yukon', 9);
  s.foundations = [[], [], [], []];
  s.tableau = [[card(0, 2), card(0, 1)], [card(1, 1), card(1, 2)], [], [], [], [], []];
  assert.ok(!canAutoComplete(s));
  s.tableau[1] = [card(1, 2), card(1, 1)];
  assert.ok(canAutoComplete(s));
});

// Simple greedy player: plays to foundations, reveals hidden cards, otherwise draws.
function playOut(variantId, seed) {
  let s = deal(variantId, seed);
  const size = all(s).length;
  for (let step = 0; step < 600 && !s.won; step++) {
    if (canAutoComplete(s)) { while (!s.won) s = autoStep(s); break; }
    const h = findHint(s);
    let next = h && h.priority <= 3 ? move(s, h.from, h.index, h.to) : null;
    if (!next) next = draw(s);
    if (!next && h) next = move(s, h.from, h.index, h.to);
    if (!next) break;
    s = next;
    assert.equal(all(s).length, size);
  }
  return s;
}

test('greedy play never loses or duplicates a card in any game', () => {
  let wins = 0;
  for (const v of VARIANTS) {
    for (let seed = 1; seed <= 40; seed++) {
      const s = playOut(v.id, seed);
      const size = v.rules === 'spider' ? 104 : 52;
      assert.equal(new Set(sortedIds(s)).size, size, `${v.id} #${seed}`);
      if (s.won) wins++;
    }
  }
  assert.ok(wins > 0, 'the greedy player should win at least a few deals');
});
