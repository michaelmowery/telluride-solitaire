// Board rendering, drag and drop, and app chrome.
import { SUITS, RANK_LABELS, cardCode, cardName, isRed } from './deck.js';
import {
  VARIANTS, RULES, variantById, deal, draw, canDeal, move, movableRun, canMove, bestTarget,
  canAutoComplete, autoStep, findHint, elapsedMs, pileAt,
} from './game.js';

const CARD_DIR = 'assets/cards';
const STORE_KEY = 'telluride-solitaire:v2';
const MAX_HISTORY = 200;
// games on their own pages, listed in the same picker
const OTHER_GAMES = [
  { name: 'Blackjack', href: 'blackjack.html' },
  { name: 'Video poker · Jacks or Better', href: 'poker.html' },
  { name: 'Concentration · Match pairs', href: 'concentration.html' },
];

const board = document.getElementById('board');
const $ = (id) => document.getElementById(id);

let state;
let undoStack = [];
let settings = { variant: 'klondike1', easyRead: true };
let stats = {}; // variant id -> { played, won, bestMs }
let geo = null; // layout geometry
const cardEls = new Map(); // id -> element
let slotEls = {};
let locById = new Map(); // id -> { loc, index }
let autoTimer = null;
let builtFor = null; // variant the board's slots/cards were built for

const rules = () => RULES[variantById(state.variant).rules];
const statFor = (id) => (stats[id] ||= { played: 0, won: 0, bestMs: null });

/* ------------------------------------------------------------------ setup */

const MOUNTAIN_SVG = '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M2 38 L20 10 L28 22 L38 4 L62 38 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 19 L20 10 L25 17" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M33 12 L38 4 L44 13" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

/** Where each top-row slot sits, by column, for the current game. */
function topRow() {
  const R = rules();
  const row = {};
  if (R.stock) row.stock = 0;
  if (R.waste) row.waste = 1;
  for (let i = 0; i < R.cells; i++) row[`c${i}`] = i;
  const firstF = R.columns - R.foundations;
  for (let i = 0; i < R.foundations; i++) row[`f${i}`] = firstF + i;
  return row;
}

function buildBoard() {
  board.querySelectorAll('.slot, .card').forEach((el) => el.remove());
  slotEls = {};
  cardEls.clear();
  const R = rules();
  const make = (key, cls, inner = '') => {
    const el = document.createElement('div');
    el.className = `slot ${cls}`;
    el.innerHTML = inner;
    board.appendChild(el);
    slotEls[key] = el;
  };
  if (R.stock) make('stock', 'stock');
  if (R.waste) make('waste', 'waste');
  for (let i = 0; i < R.cells; i++) make(`c${i}`, 'cell', '<span class="lbl">Free</span>');
  for (let i = 0; i < R.foundations; i++) {
    if (R.autoFoundation) make(`f${i}`, 'foundation spider');
    else make(`f${i}`, `foundation f${i}`, `${SUITS[i].symbol}<span class="lbl">${SUITS[i].season}</span>`);
  }
  for (let i = 0; i < R.columns; i++) make(`t${i}`, 'tableau');

  const all = [...state.stock, ...state.waste, ...state.cells.flat(), ...state.foundations.flat(), ...state.tableau.flat()];
  for (const card of all) buildCard(card);
  builtFor = state.variant;
}

const photoCache = new Map(); // code -> true/false once known
let backUrl = null;

function buildCard(card) {
  const s = SUITS[card.suit];
  const el = document.createElement('div');
  el.className = `card s-${s.key} instant`;
  el.dataset.id = card.id;
  el.setAttribute('aria-label', cardName(card));
  const idx = `<span class="r">${RANK_LABELS[card.rank]}</span><span class="s">${s.symbol}</span>`;
  el.innerHTML = `
    <div class="flip">
      <div class="back">${MOUNTAIN_SVG}</div>
      <div class="face ${isRed(card) ? 'red' : ''}">
        <div class="photo"></div>
        <div class="pip">${s.symbol}<small>${s.season}</small></div>
        <div class="eb"><span class="r">${RANK_LABELS[card.rank]}</span><span class="s">${s.symbol}</span></div>
        <div class="idx tl">${idx}</div>
        <div class="idx br">${idx}</div>
        <div class="season-band"></div>
      </div>
    </div>`;
  board.appendChild(el);
  cardEls.set(card.id, el);

  // Use the deck photo when assets/cards/<code>.jpg exists; otherwise the styled face stays.
  const code = cardCode(card);
  const url = `${CARD_DIR}/${code}.jpg`;
  const applyPhoto = () => {
    el.querySelector('.photo').style.backgroundImage = `url("${url}")`;
    el.classList.add('has-photo');
  };
  if (photoCache.get(code) === true) applyPhoto();
  else if (!photoCache.has(code)) {
    const img = new Image();
    img.onload = () => {
      photoCache.set(code, true);
      document.querySelectorAll('.card').forEach((c) => {
        const id = Number(c.dataset.id);
        if (c.classList.contains('has-photo')) return;
        const info = cardById(id);
        if (info && cardCode(info) === code) {
          c.querySelector('.photo').style.backgroundImage = `url("${url}")`;
          c.classList.add('has-photo');
        }
      });
    };
    img.onerror = () => photoCache.set(code, false);
    photoCache.set(code, undefined);
    img.src = url;
  }
  if (backUrl) applyBack(el);
}

function cardById(id) {
  return { suit: Math.floor((id % 52) / 13), rank: (id % 13) + 1 };
}

function applyBack(el) {
  el.querySelector('.back').style.backgroundImage = `url("${backUrl}")`;
  el.classList.add('has-back');
}

function loadBack() {
  const back = new Image();
  back.onload = () => {
    backUrl = back.src;
    cardEls.forEach(applyBack);
  };
  back.src = `${CARD_DIR}/back.jpg`;
}

/* ----------------------------------------------------------------- layout */

function computeGeometry() {
  const R = rules();
  const cols = R.columns;
  const W = board.clientWidth;
  const H = Math.max(board.clientHeight, 320);
  const pad = W < 500 ? 6 : 14;
  const gapRatio = W < 500 ? 0.08 : 0.16;
  let cw = (W - pad * 2) / (cols + (cols - 1) * gapRatio);
  cw = Math.min(cw, 118, (H - 24) / (1.4 * 3.3)); // leave room for a fanned tableau
  cw = Math.floor(cw);
  const ch = Math.round(cw * 1.4);
  const gap = cw * gapRatio;
  const left = (W - (cols * cw + (cols - 1) * gap)) / 2;
  const top = pad + 2;
  const tabTop = top + ch + Math.max(gap * 1.5, 14);
  document.documentElement.style.setProperty('--cw', `${cw}px`);
  document.documentElement.style.setProperty('--ch', `${ch}px`);
  return { W, H, cw, ch, gap, left, top, tabTop, row: topRow(), colX: (i) => left + i * (cw + gap) };
}

function slotPos(key) {
  const g = geo;
  if (key[0] === 't') return [g.colX(Number(key.slice(1))), g.tabTop];
  return [g.colX(g.row[key]), g.top];
}

function tableauOffsets(pile) {
  const { ch, H, tabTop } = geo;
  let down = ch * 0.1;
  // small cards need more room to show rank and suit; Easy read shows its whole band
  let up = ch * (settings.easyRead ? 0.42 : geo.cw < 70 ? 0.4 : 0.28);
  const n = pile.length;
  if (n <= 1) return { down, up };
  const avail = H - tabTop - ch - 8;
  const downs = pile.slice(0, -1).filter((c) => !c.faceUp).length;
  const ups = n - 1 - downs;
  const need = downs * down + ups * up;
  if (need > avail && need > 0) {
    const f = avail / need;
    down = Math.max(ch * 0.04, down * f);
    up = Math.max(ch * 0.11, up * f);
  }
  return { down, up };
}

/* ----------------------------------------------------------------- render */

function place(el, x, y, z) {
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.zIndex = z;
}

function render() {
  if (builtFor !== state.variant) { buildBoard(); geo = null; }
  if (!geo) geo = computeGeometry();
  for (const [key, el] of Object.entries(slotEls)) {
    const [x, y] = slotPos(key);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }
  locById = new Map();
  const set = (card, loc, index, x, y, z, grabbable) => {
    const el = cardEls.get(card.id);
    el.classList.toggle('up', card.faceUp);
    el.classList.toggle('grab', grabbable);
    place(el, x, y, z);
    locById.set(card.id, { loc, index });
  };
  const R = rules();

  // stock
  if (R.stock) {
    const [sx, sy] = slotPos('stock');
    const spider = R.autoFoundation;
    state.stock.forEach((c, i) => {
      // Spider shows one small stack per remaining deal
      const off = spider ? Math.floor(i / 10) * geo.cw * 0.09 : Math.min(i, 6) * -0.4;
      set(c, { type: 'stock' }, i, sx + off, sy - (spider ? 0 : Math.min(i, 6) * 0.4), 10 + i, false);
    });
    slotEls.stock.classList.toggle('recycle', !spider && state.stock.length === 0 && state.waste.length > 0);
    slotEls.stock.classList.toggle('empty', state.stock.length === 0 && state.waste.length === 0);
  }

  // waste: show the last 1 (draw 1) or fan the last 3 (draw 3)
  if (R.waste) {
    const [wx, wy] = slotPos('waste');
    const fan = state.drawCount === 3 ? 3 : 1;
    const firstFanned = Math.max(0, state.waste.length - fan);
    state.waste.forEach((c, i) => {
      const off = i >= firstFanned ? (i - firstFanned) * geo.cw * 0.24 : 0;
      set(c, { type: 'waste' }, i, wx + off, wy, 100 + i, i === state.waste.length - 1);
    });
  }

  // free cells
  state.cells.forEach((cell, i) => {
    const [cx, cy] = slotPos(`c${i}`);
    cell.forEach((c) => set(c, { type: 'cell', index: i }, 0, cx, cy, 150, true));
  });

  // foundations
  state.foundations.forEach((pile, f) => {
    const [fx, fy] = slotPos(`f${f}`);
    pile.forEach((c, i) => set(c, { type: 'foundation', index: f }, i, fx, fy, 200 + i, !R.autoFoundation && i === pile.length - 1));
  });

  // tableau
  state.tableau.forEach((pile, t) => {
    const [tx, ty] = slotPos(`t${t}`);
    const { down, up } = tableauOffsets(pile);
    let y = ty;
    pile.forEach((c, i) => {
      set(c, { type: 'tableau', index: t }, i, tx, y, 300 + i, c.faceUp && !!movableRun(state, { type: 'tableau', index: t }, i));
      y += c.faceUp ? up : down;
    });
  });

  const v = variantById(state.variant);
  $('moves').textContent = state.moves;
  let label = `Deal #${state.seed}`;
  if (R.autoFoundation) label += ` · ${state.stock.length / 10} deals left`;
  $('dealLabel').textContent = label;
  $('btnUndo').disabled = undoStack.length === 0;
  $('variant').value = v.id;
  $('rulesText').textContent = v.help;
  applyLook();
  tickTime();
}

function applyLook() {
  document.documentElement.classList.toggle('easy', !!settings.easyRead);
  const b = $('btnLook');
  b.setAttribute('aria-pressed', String(!!settings.easyRead));
  b.title = settings.easyRead ? 'Easy read is on: large numbers across the top of each card (E)' : 'Easy read is off: full photo cards (E)';
}

function relayout() {
  geo = null;
  for (const el of cardEls.values()) el.classList.add('instant');
  render();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const el of cardEls.values()) el.classList.remove('instant');
  }));
}

/* ------------------------------------------------------------ game flow */

function commit(next) {
  if (!next) return false;
  undoStack.push(state);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  state = next;
  render();
  save();
  afterChange();
  return true;
}

function afterChange() {
  clearTimeout(autoTimer);
  if (state.won) {
    onWin();
  } else if (canAutoComplete(state)) {
    autoTimer = setTimeout(() => {
      const next = autoStep(state);
      if (next) { state = next; render(); save(); afterChange(); }
    }, 110);
  }
}

function newGame(seed = randomSeed(), variant = settings.variant) {
  clearTimeout(autoTimer);
  settings.variant = variantById(variant).id;
  state = deal(settings.variant, seed);
  undoStack = [];
  statFor(settings.variant).played++;
  setHash();
  $('win').hidden = true;
  relayout();
  save();
}

function setHash() {
  window.history.replaceState(null, '', `#game=${state.variant}&deal=${state.seed}`);
}

function randomSeed() {
  return 1 + Math.floor(Math.random() * 999999);
}

function undo() {
  if (!undoStack.length) return;
  clearTimeout(autoTimer);
  const { startedAt, elapsed } = state;
  state = undoStack.pop();
  // undo doesn't rewind the clock
  if (state.moves > 0) Object.assign(state, { startedAt, elapsed });
  render();
  save();
}

/* ------------------------------------------------------------ persistence */

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ state, history: undoStack.slice(-50), settings, stats }));
  } catch { /* storage may be unavailable */ }
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    settings = { ...settings, ...data.settings };
    stats = data.stats || {};
    if (data.state && !data.state.won && VARIANTS.some((v) => v.id === data.state.variant)) {
      state = data.state;
      undoStack = data.history || [];
      // the clock pauses while the tab is closed
      if (state.startedAt !== null) state.startedAt = Date.now();
      return true;
    }
  } catch { /* ignore corrupt storage */ }
  return false;
}

/* ---------------------------------------------------------------- input */

let press = null; // active pointer interaction

function targetsFor(fromLoc) {
  const list = [
    ...state.foundations.map((_, i) => ({ type: 'foundation', index: i })),
    ...state.cells.map((_, i) => ({ type: 'cell', index: i })),
    ...state.tableau.map((_, i) => ({ type: 'tableau', index: i })),
  ];
  return list.filter((t) => !(t.type === fromLoc.type && t.index === fromLoc.index));
}

const slotKey = (loc) => ({ foundation: 'f', cell: 'c', tableau: 't' }[loc.type] + loc.index);

function dropPoint(loc) {
  if (loc.type !== 'tableau') return slotPos(slotKey(loc));
  const pile = pileAt(state, loc);
  const topCard = pile[pile.length - 1];
  if (!topCard) return slotPos(slotKey(loc));
  const el = cardEls.get(topCard.id);
  return [parseFloat(el.style.left), parseFloat(el.style.top) + geo.ch * 0.25];
}

function onPointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  if (press) return;
  const cardEl = e.target.closest('.card');
  const slotEl = e.target.closest('.slot.stock');
  if (!cardEl && !slotEl) return;
  if (slotEl || (cardEl && locById.get(Number(cardEl.dataset.id))?.loc.type === 'stock')) {
    press = { kind: 'stock', x: e.clientX, y: e.clientY };
    return;
  }
  const id = Number(cardEl.dataset.id);
  const info = locById.get(id);
  if (!info) return;
  const run = movableRun(state, info.loc, info.index);
  if (!run) {
    // not movable, but a face-up card can still be held for a closer look
    if (cardEl.classList.contains('up')) {
      press = { kind: 'look', el: cardEl, x: e.clientX, y: e.clientY };
      armPeek(id);
      board.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
    return;
  }
  const els = run.map((c) => cardEls.get(c.id));
  armPeek(id);
  press = {
    kind: 'card',
    from: info.loc,
    index: info.index,
    els,
    origin: els.map((el) => [parseFloat(el.style.left), parseFloat(el.style.top)]),
    x: e.clientX,
    y: e.clientY,
    dragging: false,
  };
  board.setPointerCapture(e.pointerId);
  e.preventDefault();
}

function onPointerMove(e) {
  if (!press || press.kind === 'stock') return;
  const dx = e.clientX - press.x;
  const dy = e.clientY - press.y;
  if (peeking) return;
  if (Math.hypot(dx, dy) >= 6) disarmPeek();
  if (press.kind !== 'card') return;
  if (!press.dragging) {
    if (Math.hypot(dx, dy) < 6) return;
    press.dragging = true;
    press.els.forEach((el, i) => { el.classList.add('dragging'); el.style.zIndex = 2000 + i; });
  }
  press.els.forEach((el, i) => {
    el.style.left = `${press.origin[i][0] + dx}px`;
    el.style.top = `${press.origin[i][1] + dy}px`;
  });
  highlightDrop(dx, dy);
}

function bestDrop(p, dx, dy) {
  const cx = p.origin[0][0] + dx + geo.cw / 2;
  const cy = p.origin[0][1] + dy + geo.ch / 2;
  let best = null;
  for (const t of targetsFor(p.from)) {
    if (!canMove(state, p.from, p.index, t)) continue;
    const [px, py] = dropPoint(t);
    const d = Math.hypot(px + geo.cw / 2 - cx, py + geo.ch / 2 - cy);
    if (d < geo.cw * 1.25 && (!best || d < best.d)) best = { t, d };
  }
  return best?.t || null;
}

function highlightDrop(dx, dy) {
  Object.values(slotEls).forEach((el) => el.classList.remove('drop-ok'));
  const t = bestDrop(press, dx, dy);
  if (t) slotEls[slotKey(t)].classList.add('drop-ok');
}

function onPointerUp(e) {
  if (!press) return;
  const p = press;
  press = null;
  Object.values(slotEls).forEach((el) => el.classList.remove('drop-ok'));
  const wasPeeking = peeking;
  hidePeek();
  if (p.kind === 'look') { if (!wasPeeking) nudge([p.el]); return; }
  if (wasPeeking) { if (p.els) p.els.forEach((el) => el.classList.remove('dragging')); render(); return; }
  if (p.kind === 'stock') {
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 10) tapStock();
    return;
  }
  p.els.forEach((el) => el.classList.remove('dragging'));
  if (!p.dragging) {
    const t = bestTarget(state, p.from, p.index);
    if (t) commit(move(state, p.from, p.index, t));
    else nudge(p.els);
    return;
  }
  const t = bestDrop(p, e.clientX - p.x, e.clientY - p.y);
  if (!(t && commit(move(state, p.from, p.index, t)))) render(); // snap back
}

function tapStock() {
  if (commit(draw(state))) return;
  if (rules().autoFoundation && state.stock.length) toast('Fill every empty column before dealing a new row.');
}

function nudge(els) {
  els.forEach((el) => el.animate(
    [{ translate: '0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0' }],
    { duration: 220 },
  ));
}

/* ------------------------------------------------- press-and-hold preview */

const PEEK_DELAY = 380;
let captions = {};
fetch('assets/captions.json').then((r) => (r.ok ? r.json() : {})).then((c) => { captions = c; }).catch(() => {});
let peekTimer = null;
let peeking = false;

function armPeek(id) {
  disarmPeek();
  peekTimer = setTimeout(() => showPeek(id), PEEK_DELAY);
}

function disarmPeek() {
  clearTimeout(peekTimer);
  peekTimer = null;
}

function showPeek(id) {
  const card = cardById(id);
  const code = cardCode(card);
  const s = SUITS[card.suit];
  const peek = $('peek');
  const img = peek.querySelector('img');
  if (photoCache.get(code) !== true) return; // nothing bigger to show without a photo
  img.src = `${CARD_DIR}/${code}.jpg`;
  img.alt = cardName(card);
  peek.querySelector('.cap').textContent = `${cardName(card)} · ${s.season}`;
  const story = captions[code] || '';
  peek.querySelector('.story').textContent = story;
  peek.querySelector('.story').hidden = !story;
  peek.hidden = false;
  peeking = true;
  navigator.vibrate?.(8);
}

function hidePeek() {
  disarmPeek();
  if (!peeking) return;
  peeking = false;
  $('peek').hidden = true;
}

let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ----------------------------------------------------------------- hint */

function showHint() {
  const h = findHint(state);
  let els;
  if (h) els = pileAt(state, h.from).slice(h.index).map((c) => cardEls.get(c.id));
  else if (canDeal(state) && state.stock.length) els = [cardEls.get(state.stock[state.stock.length - 1].id)];
  else if (canDeal(state)) els = [slotEls.stock];
  else { toast('No helpful moves left. Try Undo or a new deal.'); return; }
  els.forEach((el) => { el.classList.remove('hint'); void el.offsetWidth; el.classList.add('hint'); });
  setTimeout(() => els.forEach((el) => el.classList.remove('hint')), 1900);
}

/* ------------------------------------------------------------- timer/win */

function fmt(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function tickTime() { if (state) $('time').textContent = fmt(elapsedMs(state)); }

function onWin() {
  const st = statFor(state.variant);
  st.won++;
  const ms = elapsedMs(state);
  if (!st.bestMs || ms < st.bestMs) st.bestMs = ms;
  save();
  const v = variantById(state.variant);
  $('winTitle').textContent = v.rules === 'spider' ? 'Every run cleared' : 'All four seasons complete';
  $('winStats').textContent = `${v.name}${v.detail ? ` (${v.detail})` : ''}: ${state.moves} moves in ${fmt(ms)}. `
    + `${st.won} won of ${st.played} played, best ${fmt(st.bestMs)}.`;
  setTimeout(() => { $('win').hidden = false; confetti(); }, 450);
}

function confetti() {
  const c = $('confetti');
  const ctx = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);
  const colors = ['#6fa3c9', '#e07a8f', '#e2a92c', '#c8642b', '#f4f1e8'];
  const bits = Array.from({ length: 140 }, () => ({
    x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.6,
    vx: (Math.random() - 0.5) * 1.2, vy: 1.5 + Math.random() * 2.5,
    r: 4 + Math.random() * 5, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.2,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
  const end = performance.now() + 4500;
  const frame = (now) => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.a += b.va;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
      ctx.fillStyle = b.color; ctx.fillRect(-b.r / 2, -b.r / 4, b.r, b.r / 2);
      ctx.restore();
    }
    if (now < end && !$('win').hidden) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  requestAnimationFrame(frame);
}

/* ----------------------------------------------------------------- boot */

/** #game=freecell&deal=123, or the older #deal=123 (Klondike). */
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const seed = Number(p.get('deal')) || null;
  const game = p.get('game');
  const variant = game && VARIANTS.some((v) => v.id === game) ? game : null;
  return { seed, variant };
}

function boot() {
  const sel = $('variant');
  sel.innerHTML = `<optgroup label="Solitaire">${
    VARIANTS.map((v) => `<option value="${v.id}">${v.name}${v.detail ? ` · ${v.detail}` : ''}</option>`).join('')
  }</optgroup><optgroup label="More games">${
    OTHER_GAMES.map((g) => `<option value="${g.href}">${g.name}</option>`).join('')
  }</optgroup>`;

  const hash = readHash();
  const restored = load();
  const wanted = hash.variant || (hash.seed ? 'klondike1' : null);
  if (!restored || (hash.seed && (hash.seed !== state.seed || (wanted && wanted !== state.variant)))) {
    newGame(hash.seed || randomSeed(), wanted || settings.variant);
  } else {
    setHash();
    relayout();
  }
  loadBack();

  board.addEventListener('pointerdown', onPointerDown);
  board.addEventListener('pointermove', onPointerMove);
  board.addEventListener('pointerup', onPointerUp);
  board.addEventListener('pointercancel', () => { press = null; hidePeek(); render(); });
  // a long press shows the card preview, not the browser's menu
  board.addEventListener('contextmenu', (e) => e.preventDefault());
  new ResizeObserver(relayout).observe(board);

  $('btnNew').onclick = () => newGame();
  $('btnAgain').onclick = () => newGame();
  $('btnUndo').onclick = undo;
  $('btnHint').onclick = showHint;
  $('btnLook').onclick = () => {
    settings.easyRead = !settings.easyRead;
    save();
    relayout();
  };
  sel.onchange = () => {
    if (sel.value.endsWith('.html')) { location.href = sel.value; return; }
    newGame(randomSeed(), sel.value);
    sel.blur();
  };
  window.addEventListener('keydown', (e) => {
    if (e.target === sel) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') { undo(); e.preventDefault(); return; }
    if (e.key === 'u') undo();
    else if (e.key === 'n') newGame();
    else if (e.key === 'h') showHint();
    else if (e.key === 'e') $('btnLook').click();
    else if (e.key === ' ') { tapStock(); e.preventDefault(); }
  });
  window.addEventListener('hashchange', () => {
    const h = readHash();
    if (h.seed && (h.seed !== state.seed || (h.variant && h.variant !== state.variant))) {
      newGame(h.seed, h.variant || state.variant);
    }
  });
  setInterval(tickTime, 1000);
  afterChange();
}

boot();

// Exposed for debugging and automated tests.
window.__solitaire = {
  get state() { return state; },
  set state(s) { state = s; render(); afterChange(); },
  newGame,
};
