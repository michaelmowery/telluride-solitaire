// Video poker page: Jacks or Better, 9/6 pay table. One coin = 5 chips.
import { PAYTABLE, evaluatePoker, pokerPays, pokerDeal, pokerDraw } from './casino.js';
import {
  $, data, save, statFor, bank, stake, settle, refill, showBank, cardEl, applyLook, toggleLook,
  bindCards, gameMenu, toast, wait,
} from './table.js';

const COIN = 5;
const tableEl = $('table');
const handEl = $('pokerHand');
let coins = data.vpCoins || 5;
let p = null; // current hand, phase 'hold' or 'done'
let busy = false;
const slots = [];

function size() {
  const W = tableEl.clientWidth - 24;
  const H = window.innerHeight - tableEl.getBoundingClientRect().top - 420;
  const cw = Math.max(54, Math.floor(Math.min(170, W / 5.3, H / 1.4)));
  tableEl.style.setProperty('--cw', `${cw}px`);
  tableEl.style.setProperty('--ch', `${Math.round(cw * 1.4)}px`);
}

function paytable(hitKey) {
  $('paytable').innerHTML = PAYTABLE.map((row) => `<tr class="${row.key === hitKey ? 'hit' : ''}"><td>${row.name}</td>${
    row.pays.map((n, i) => `<td class="${i + 1 === coins ? 'col' : ''}">${n * COIN}</td>`).join('')}</tr>`).join('');
}

function buildSlots() {
  handEl.innerHTML = '';
  for (let i = 0; i < 5; i++) {
    const w = document.createElement('div');
    w.className = 'slot-wrap';
    w.innerHTML = '<div class="held-tag">HELD</div>';
    handEl.appendChild(w);
    slots.push(w);
  }
}

async function showHand(fresh) {
  // fresh: indexes of cards that are new and should be dealt in
  for (let i = 0; i < 5; i++) {
    const w = slots[i];
    w.classList.toggle('held', !!(p && p.phase === 'hold' && p.held[i]));
    if (!p || !fresh.includes(i)) continue;
    w.querySelector('.card')?.remove();
    const el = cardEl(p.hand[i]);
    el.dataset.i = i;
    w.appendChild(el);
  }
  for (const [k, i] of fresh.entries()) {
    const el = slots[i].querySelector('.card');
    setTimeout(() => el.classList.add('up'), 60 + k * 110);
  }
  await wait(fresh.length * 110 + 420);
}

function render(hitKey = null) {
  size();
  paytable(hitKey);
  const holding = p?.phase === 'hold';
  $('btnDraw').textContent = holding ? 'Draw' : 'Deal';
  $('btnDraw').disabled = busy || (!holding && coins * COIN > bank());
  $('btnBetOne').disabled = $('btnBetMax').disabled = busy || holding;
  $('betAmt').textContent = coins * COIN;
  $('coinNote').textContent = `(${coins} coin${coins > 1 ? 's' : ''})`;
  $('btnRefill').hidden = holding || bank() >= COIN;
  slots.forEach((w, i) => w.classList.toggle('held', !!(holding && p.held[i])));
  applyLook();
}

async function dealOrDraw() {
  if (busy) return;
  if (p?.phase === 'hold') return draw();
  if (!stake(coins * COIN)) { toast('Not enough chips for that bet.'); return; }
  data.vpCoins = coins;
  busy = true;
  // turn the old cards face down before the new deal
  slots.forEach((w) => w.querySelector('.card')?.classList.remove('up'));
  $('banner').textContent = 'Tap the cards to hold, then Draw';
  $('banner').className = 'banner';
  render();
  await wait(slots[0].querySelector('.card') ? 300 : 0);
  p = pokerDeal();
  await showHand([0, 1, 2, 3, 4]);
  busy = false;
  const now = evaluatePoker(p.hand);
  render(now);
  if (now) $('banner').textContent = `${PAYTABLE.find((r) => r.key === now).name}. Hold, then Draw`;
}

async function draw() {
  busy = true;
  render();
  const swap = [0, 1, 2, 3, 4].filter((i) => !p.held[i]);
  swap.forEach((i) => slots[i].querySelector('.card').classList.remove('up'));
  if (swap.length) await wait(320);
  pokerDraw(p);
  await showHand(swap);
  const key = evaluatePoker(p.hand);
  const win = pokerPays(key, coins) * COIN;
  settle(win);
  const st = statFor('poker');
  st.hands = (st.hands || 0) + 1;
  if (key) st[key] = (st[key] || 0) + 1;
  save();
  const b = $('banner');
  if (key) {
    b.textContent = `${PAYTABLE.find((r) => r.key === key).name}! You win ${win}`;
    b.className = 'banner good';
    showBank('#9be3a8');
  } else {
    b.textContent = 'No win. Deal again';
    b.className = 'banner bad';
  }
  busy = false;
  if (coins * COIN > bank()) coins = Math.max(1, Math.floor(bank() / COIN));
  render(key);
}

function toggleHold(i) {
  if (busy || p?.phase !== 'hold') return;
  p.held[i] = !p.held[i];
  render(evaluatePoker(p.hand));
}

function boot() {
  gameMenu($('variant'), 'poker');
  showBank();
  buildSlots();
  for (let i = 0; i < 5; i++) slots[i].appendChild(Object.assign(cardEl({ id: -1 - i, suit: i % 4, rank: 1 }), { ariaLabel: 'Face-down card' }));
  bindCards(handEl, {
    cardOf: (el) => (p ? p.hand[Number(el.dataset.i)] : null),
    onTap: (el) => { if (el.dataset.i !== undefined) toggleHold(Number(el.dataset.i)); },
  });
  $('btnDraw').onclick = dealOrDraw;
  $('btnBetOne').onclick = () => { coins = coins % 5 + 1; render(); };
  $('btnBetMax').onclick = () => {
    coins = 5;
    render();
    if (coins * COIN <= bank()) dealOrDraw();
  };
  $('btnRefill').onclick = () => { refill(); render(); };
  $('btnLook').onclick = toggleLook;
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' '))) return;
    if (e.key >= '1' && e.key <= '5') toggleHold(Number(e.key) - 1);
    else if (e.key === 'Enter' || e.key === ' ') { dealOrDraw(); e.preventDefault(); }
    else if (e.key.toLowerCase() === 'e') toggleLook();
  });
  new ResizeObserver(() => render(p ? evaluatePoker(p.hand) : null)).observe(tableEl);
  render();
}

boot();

window.__poker = { get hand() { return p; }, set hand(v) { p = v; showHand([0, 1, 2, 3, 4]).then(() => render(evaluatePoker(p.hand))); } };
