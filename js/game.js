// Rules engine for every game variant. Pure state + functions, no DOM, so it can be tested in Node.
import { newDeck, isRed } from './deck.js';

/* ---------------------------------------------------------------- variants */

// Rule families. A variant is a family plus options (draw count, suits).
export const RULES = {
  klondike: { columns: 7, cells: 0, foundations: 4, stock: true, waste: true, build: 'alt', pick: 'alt', emptyAny: false },
  yukon:    { columns: 7, cells: 0, foundations: 4, stock: false, waste: false, build: 'alt', pick: 'any', emptyAny: false },
  freecell: { columns: 8, cells: 4, foundations: 4, stock: false, waste: false, build: 'alt', pick: 'alt', emptyAny: true, supermove: true },
  spider:   { columns: 10, cells: 0, foundations: 8, stock: true, waste: false, build: 'any', pick: 'suit', emptyAny: true, autoFoundation: true },
};

export const VARIANTS = [
  {
    id: 'klondike1', rules: 'klondike', name: 'Klondike', detail: 'Draw 1', drawCount: 1,
    help: 'Build each season up from Ace to King. Stack down in alternating colors; only Kings go in empty columns.',
  },
  {
    id: 'klondike3', rules: 'klondike', name: 'Klondike', detail: 'Draw 3', drawCount: 3,
    help: 'Classic Klondike, turning three cards at a time. Build each season up from Ace to King.',
  },
  {
    id: 'freecell', rules: 'freecell', name: 'FreeCell',
    help: 'Every card is face up. Use the four free cells to park cards; stack down in alternating colors.',
  },
  {
    id: 'spider1', rules: 'spider', name: 'Spider', detail: '1 season', suits: [0], copies: 8,
    help: 'Stack down from King to Ace. A full run clears to the top. Tap the stock to deal a new row.',
  },
  {
    id: 'spider2', rules: 'spider', name: 'Spider', detail: '2 seasons', suits: [0, 1], copies: 4,
    help: 'Stack down in any season, but only same-season runs move together and clear.',
  },
  {
    id: 'yukon', rules: 'yukon', name: 'Yukon',
    help: 'No stock: any face-up card can move, along with everything on top of it. Stack down in alternating colors.',
  },
];

export const variantById = (id) => VARIANTS.find((v) => v.id === id) || VARIANTS[0];
export const rulesOf = (state) => RULES[variantById(state.variant).rules];

/* ------------------------------------------------------------------ dealing */

/** Small seeded PRNG (mulberry32) so a deal number always produces the same layout. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(cards, seed) {
  const rand = rng(seed);
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function deal(variantId = 'klondike1', seed = 1) {
  const v = variantById(variantId);
  const R = RULES[v.rules];
  const cards = shuffle(newDeck({ suits: v.suits, copies: v.copies }), seed);
  const tableau = Array.from({ length: R.columns }, () => []);
  const state = {
    variant: v.id,
    seed,
    drawCount: v.drawCount || 1,
    stock: [],
    waste: [],
    foundations: Array.from({ length: R.foundations }, () => []),
    cells: Array.from({ length: R.cells }, () => []),
    tableau,
    moves: 0,
    passes: 0,
    startedAt: null,
    elapsed: 0,
    won: false,
  };

  if (v.rules === 'klondike' || v.rules === 'yukon') {
    for (let row = 0; row < 7; row++) {
      for (let col = row; col < 7; col++) {
        const card = cards.pop();
        card.faceUp = col === row;
        tableau[col].push(card);
      }
    }
    if (v.rules === 'yukon') {
      // the other 24 go face up, four each on columns 2-7
      for (let row = 0; row < 4; row++) {
        for (let col = 1; col < 7; col++) {
          const card = cards.pop();
          card.faceUp = true;
          tableau[col].push(card);
        }
      }
    }
  } else if (v.rules === 'freecell') {
    cards.forEach((card, i) => { card.faceUp = true; tableau[i % 8].push(card); });
    cards.length = 0;
  } else if (v.rules === 'spider') {
    for (let i = 0; i < 54; i++) tableau[i % 10].push(cards.pop());
    tableau.forEach((p) => { p[p.length - 1].faceUp = true; });
  }
  state.stock = cards; // face down; top of stock is the end of the array
  return state;
}

/* ------------------------------------------------------------------- moves */

const top = (pile) => pile[pile.length - 1];

export function pileAt(state, loc) {
  switch (loc.type) {
    case 'stock': return state.stock;
    case 'waste': return state.waste;
    case 'foundation': return state.foundations[loc.index];
    case 'cell': return state.cells[loc.index];
    case 'tableau': return state.tableau[loc.index];
    default: throw new Error(`Unknown pile ${loc.type}`);
  }
}

const sameLoc = (a, b) => a.type === b.type && a.index === b.index;

function linked(upper, lower, mode) {
  if (lower.rank !== upper.rank - 1) return false;
  if (mode === 'alt') return isRed(upper) !== isRed(lower);
  if (mode === 'suit') return upper.suit === lower.suit;
  return true;
}

/** Cards that would move if the player picks up the card at `cardIndex` in `from`. */
export function movableRun(state, from, cardIndex) {
  const R = rulesOf(state);
  if (from.type === 'stock') return null;
  const pile = pileAt(state, from);
  if (cardIndex < 0 || cardIndex >= pile.length) return null;
  if (from.type !== 'tableau') {
    if (cardIndex !== pile.length - 1) return null;
    if (from.type === 'foundation' && R.autoFoundation) return null;
    return [pile[cardIndex]];
  }
  const run = pile.slice(cardIndex);
  if (!run[0].faceUp) return null;
  if (R.pick === 'any') return run;
  for (let i = 1; i < run.length; i++) if (!linked(run[i - 1], run[i], R.pick)) return null;
  return run;
}

/** FreeCell: how many cards can move at once with the free space available. */
export function maxRunLength(state, to) {
  const R = rulesOf(state);
  if (!R.supermove) return Infinity;
  const freeCells = state.cells.filter((c) => c.length === 0).length;
  const emptyCols = state.tableau.filter((p, i) => p.length === 0 && !(to.type === 'tableau' && to.index === i)).length;
  return (freeCells + 1) * 2 ** emptyCols;
}

export function canPlaceOnFoundation(state, card, index) {
  if (rulesOf(state).autoFoundation) return false;
  if (card.suit !== index) return false;
  const pile = state.foundations[index];
  return pile.length === 0 ? card.rank === 1 : top(pile).rank === card.rank - 1;
}

export function canMove(state, from, cardIndex, to) {
  const R = rulesOf(state);
  const run = movableRun(state, from, cardIndex);
  if (!run || sameLoc(from, to)) return false;
  if (to.type === 'foundation') return run.length === 1 && canPlaceOnFoundation(state, run[0], to.index);
  if (to.type === 'cell') return R.cells > 0 && run.length === 1 && state.cells[to.index].length === 0;
  if (to.type !== 'tableau') return false;
  if (run.length > maxRunLength(state, to)) return false;
  const pile = state.tableau[to.index];
  if (pile.length === 0) return R.emptyAny || run[0].rank === 13;
  const t = top(pile);
  return t.faceUp && t.rank === run[0].rank + 1 && (R.build !== 'alt' || isRed(t) !== isRed(run[0]));
}

const clone = (s) => JSON.parse(JSON.stringify(s));

function touch(state) {
  if (state.startedAt === null) state.startedAt = Date.now();
  state.moves++;
}

function flipExposed(state) {
  for (const pile of state.tableau) {
    const t = top(pile);
    if (t && !t.faceUp) t.faceUp = true;
  }
}

/** Spider: a finished King-to-Ace run of one suit clears to a foundation. */
function clearCompletedRuns(state) {
  if (!rulesOf(state).autoFoundation) return;
  for (const pile of state.tableau) {
    if (pile.length < 13) continue;
    const run = pile.slice(-13);
    const done = run.every((c, i) => c.faceUp && c.rank === 13 - i && c.suit === run[0].suit);
    if (!done) continue;
    const slot = state.foundations.find((f) => f.length === 0);
    slot.push(...pile.splice(pile.length - 13).reverse());
  }
}

function checkWin(state) {
  state.won = state.foundations.every((f) => f.length === 13);
  if (state.won && state.startedAt !== null) {
    state.elapsed += Date.now() - state.startedAt;
    state.startedAt = null;
  }
}

function settle(state) {
  clearCompletedRuns(state);
  flipExposed(state);
  checkWin(state);
}

/** Returns a new state with the move applied, or null if illegal. */
export function move(state, from, cardIndex, to) {
  if (!canMove(state, from, cardIndex, to)) return null;
  const next = clone(state);
  const run = pileAt(next, from).splice(cardIndex);
  pileAt(next, to).push(...run);
  touch(next);
  settle(next);
  return next;
}

/** Spider only deals a new row when no column is empty. */
export function canDeal(state) {
  const R = rulesOf(state);
  if (!R.stock) return false;
  if (variantById(state.variant).rules === 'spider') {
    return state.stock.length > 0 && state.tableau.every((p) => p.length > 0);
  }
  return state.stock.length > 0 || state.waste.length > 0;
}

/** Tap on the stock. Klondike draws 1 or 3 (or recycles the waste); Spider deals a row. */
export function draw(state) {
  if (!canDeal(state)) return null;
  const next = clone(state);
  if (variantById(state.variant).rules === 'spider') {
    for (const pile of next.tableau) {
      const c = next.stock.pop();
      c.faceUp = true;
      pile.push(c);
    }
  } else if (next.stock.length === 0) {
    next.stock = next.waste.reverse().map((c) => ({ ...c, faceUp: false }));
    next.waste = [];
    next.passes++;
  } else {
    const n = Math.min(next.drawCount, next.stock.length);
    for (let i = 0; i < n; i++) {
      const c = next.stock.pop();
      c.faceUp = true;
      next.waste.push(c);
    }
  }
  touch(next);
  settle(next);
  return next;
}

/** Best destination for a tapped card: foundation, then a matching column, an empty column, a free cell. */
export function bestTarget(state, from, cardIndex) {
  const R = rulesOf(state);
  const run = movableRun(state, from, cardIndex);
  if (!run) return null;
  if (run.length === 1 && from.type !== 'foundation' && !R.autoFoundation) {
    const f = { type: 'foundation', index: run[0].suit };
    if (canMove(state, from, cardIndex, f)) return f;
  }
  const filled = [];
  const empty = [];
  state.tableau.forEach((pile, i) => {
    const t = { type: 'tableau', index: i };
    if (!canMove(state, from, cardIndex, t)) return;
    (pile.length ? filled : empty).push(t);
  });
  // Spider: prefer landing on the same season so the run can keep growing.
  filled.sort((a, b) => {
    const sa = top(state.tableau[a.index]).suit === run[0].suit ? 0 : 1;
    const sb = top(state.tableau[b.index]).suit === run[0].suit ? 0 : 1;
    return sa - sb;
  });
  if (filled.length) return filled[0];
  // Moving a whole column into another empty column achieves nothing.
  const wholeColumn = from.type === 'tableau' && cardIndex === 0;
  if (empty.length && !wholeColumn) return empty[0];
  if (run.length === 1 && from.type !== 'cell') {
    const c = state.cells.findIndex((cell) => cell.length === 0);
    if (c >= 0) return { type: 'cell', index: c };
  }
  return null;
}

/* ------------------------------------------------------------ auto-finish */

/**
 * True when the rest is a formality: nothing hidden, no stock, and every column already
 * runs downward, so the lowest remaining card is always on top and can go home.
 */
export function canAutoComplete(state) {
  if (state.won || rulesOf(state).autoFoundation) return false;
  if (state.stock.length || state.waste.length) return false;
  return state.tableau.every((p) => p.every((c, i) => c.faceUp && (i === 0 || p[i - 1].rank >= c.rank)));
}

/** One auto-complete step: move the lowest available card to its foundation. */
export function autoStep(state) {
  let best = null;
  const sources = [
    { type: 'waste' },
    ...state.cells.map((_, i) => ({ type: 'cell', index: i })),
    ...state.tableau.map((_, i) => ({ type: 'tableau', index: i })),
  ];
  for (const from of sources) {
    const pile = pileAt(state, from);
    if (!pile.length) continue;
    const card = top(pile);
    const to = { type: 'foundation', index: card.suit };
    if (canMove(state, from, pile.length - 1, to) && (!best || card.rank < best.card.rank)) {
      best = { from, idx: pile.length - 1, to, card };
    }
  }
  return best ? move(state, best.from, best.idx, best.to) : null;
}

/* -------------------------------------------------------------------- hint */

/** A useful move, or null (then the UI points at the stock). */
export function findHint(state) {
  const cands = [];
  const add = (from, index, base) => {
    const t = bestTarget(state, from, index);
    if (!t) return;
    let priority = base;
    if (t.type === 'foundation') priority = 0;
    else if (t.type === 'cell') priority = 6;
    else if (t.type === 'tableau' && state.tableau[t.index].length === 0 && base >= 3) priority = 5;
    cands.push({ from, index, to: t, priority });
  };
  state.tableau.forEach((pile, i) => {
    const from = { type: 'tableau', index: i };
    pile.forEach((card, k) => {
      if (!card.faceUp || !movableRun(state, from, k)) return;
      const last = k === pile.length - 1;
      if (k > 0 && !pile[k - 1].faceUp) add(from, k, 1); // reveals a hidden card
      else if (k === 0) add(from, k, 2); // empties a column
      else if (last) {
        // only worth it if it goes home, or (Spider) joins a same-season run
        const t = bestTarget(state, from, k);
        if (t?.type === 'foundation') add(from, k, 0);
        else if (t?.type === 'tableau' && state.tableau[t.index].length
          && top(state.tableau[t.index]).suit === card.suit && pile[k - 1].suit !== card.suit) add(from, k, 2);
      }
    });
  });
  state.cells.forEach((cell, i) => { if (cell.length) add({ type: 'cell', index: i }, 0, 3); });
  if (state.waste.length) add({ type: 'waste' }, state.waste.length - 1, 3);
  cands.sort((a, b) => a.priority - b.priority);
  return cands[0] || null;
}

export function elapsedMs(state) {
  return state.elapsed + (state.startedAt !== null ? Date.now() - state.startedAt : 0);
}
