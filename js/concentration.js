// Concentration: find pairs of the same rank and colour.
import { MEMORY_SIZES, memoryDeal, memoryFlip, memoryHide } from './casino.js';
import { cardName } from './deck.js';
import {
  $, data, save, statFor, cardEl, applyLook, toggleLook, bindCards, gameMenu, toast, showPeek, hidePeek,
} from './table.js';

const tableEl = $('table');
const grid = $('grid');
let sizeId = MEMORY_SIZES.some((s) => s.id === data.memorySize) ? data.memorySize : 'small';
let g = null;
let els = [];
let hideTimer = null;
let peekOpen = false;

function fmt(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
const elapsed = () => (g ? g.elapsed + (g.startedAt ? Date.now() - g.startedAt : 0) : 0);

/** Pick the column count that gives the biggest cards for this screen. */
function layout() {
  const n = els.length;
  if (!n) return;
  const W = tableEl.clientWidth - 24;
  const H = Math.max(240, window.innerHeight - tableEl.getBoundingClientRect().top - 70);
  const gap = W < 500 ? 5 : 8;
  let best = { cw: 0, cols: 4 };
  for (let cols = 2; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = Math.min((W - gap * (cols - 1)) / cols, ((H - gap * (rows - 1)) / rows) / 1.4, 150);
    if (cw > best.cw) best = { cw, cols };
  }
  const cw = Math.max(34, Math.floor(best.cw));
  tableEl.style.setProperty('--cw', `${cw}px`);
  tableEl.style.setProperty('--ch', `${Math.round(cw * 1.4)}px`);
  grid.style.setProperty('--gap', `${gap}px`);
  grid.style.gridTemplateColumns = `repeat(${best.cols}, var(--cw))`;
}

function stats() {
  $('turns').textContent = g.turns;
  $('pairs').textContent = `${g.matches}/${g.pairs}`;
  $('time').textContent = fmt(elapsed());
}

function newGame(id = sizeId) {
  clearTimeout(hideTimer);
  sizeId = id;
  data.memorySize = id;
  save();
  g = memoryDeal(MEMORY_SIZES.find((s) => s.id === id).pairs);
  grid.innerHTML = '';
  els = g.cards.map((c, i) => {
    const el = cardEl(c);
    el.dataset.i = i;
    el.classList.add('deal-in');
    el.style.animationDelay = `${Math.min(i * 18, 600)}ms`;
    grid.appendChild(el);
    return el;
  });
  $('size').value = id;
  $('win').hidden = true;
  layout();
  stats();
  applyLook();
}

function sync() {
  g.cards.forEach((c, i) => {
    els[i].classList.toggle('up', c.faceUp);
    els[i].classList.toggle('matched', !!c.matched);
  });
  stats();
}

function tap(el) {
  if (peekOpen) { hidePeek(); peekOpen = false; return; }
  const i = Number(el.dataset.i);
  const c = g.cards[i];
  if (c.matched) { showPeek(c); peekOpen = true; return; }
  if (g.open.length === 2) { clearTimeout(hideTimer); els.forEach((e) => e.classList.remove('miss')); }
  const r = memoryFlip(g, i);
  if (!r) return;
  sync();
  if (r === 'miss') {
    g.open.forEach((k) => els[k].classList.add('miss'));
    hideTimer = setTimeout(() => {
      g.open.forEach((k) => els[k].classList.remove('miss'));
      memoryHide(g);
      sync();
    }, 1200);
  } else if (r === 'match') {
    const [a, b] = g.lastMatch;
    const pair = els.filter((e) => [a.id, b.id].includes(Number(e.dataset.id)));
    pair.forEach((e) => { e.classList.remove('just'); void e.offsetWidth; e.classList.add('just'); });
    setTimeout(() => pair.forEach((e) => e.classList.remove('just')), 1400);
    if (!data.memoryTipShown) {
      toast('A pair! Tap a matched card any time to see its photo and story.', 3600);
      data.memoryTipShown = true;
      save();
    } else {
      toast(`${cardName(a)} and ${cardName(b)}`, 1600);
    }
    if (g.won) win();
  }
}

function win() {
  const st = statFor(`memory-${sizeId}`);
  st.won = (st.won || 0) + 1;
  const ms = elapsed();
  if (!st.bestTurns || g.turns < st.bestTurns) st.bestTurns = g.turns;
  if (!st.bestMs || ms < st.bestMs) st.bestMs = ms;
  save();
  const size = MEMORY_SIZES.find((s) => s.id === sizeId);
  $('winStats').textContent = `${size.name} board: ${g.pairs} pairs in ${g.turns} turns and ${fmt(ms)}. `
    + `Best ${st.bestTurns} turns, ${fmt(st.bestMs)}.`;
  setTimeout(() => { $('win').hidden = false; confetti(); }, 700);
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

function boot() {
  gameMenu($('variant'), 'memory');
  const sel = $('size');
  sel.innerHTML = MEMORY_SIZES.map((s) => `<option value="${s.id}">${s.name} · ${s.detail}</option>`).join('');
  sel.onchange = () => { newGame(sel.value); sel.blur(); };
  $('btnNew').onclick = () => newGame();
  $('btnAgain').onclick = () => newGame();
  $('btnLook').onclick = toggleLook;
  bindCards(grid, { onTap: tap, cardOf: (el) => g.cards[Number(el.dataset.i)] });
  document.addEventListener('pointerdown', (e) => {
    if (peekOpen && !e.target.closest('.card')) { hidePeek(); peekOpen = false; }
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'BUTTON') return;
    if (e.key === 'n') newGame();
    else if (e.key === 'e') toggleLook();
    else if (e.key === 'Escape') { hidePeek(); peekOpen = false; }
  });
  new ResizeObserver(layout).observe(tableEl);
  setInterval(() => g && stats(), 1000);
  newGame();
}

boot();

window.__memory = { get game() { return g; }, tap: (i) => tap(els[i]) };
