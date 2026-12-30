// Blackjack page.
import {
  BJ, newTable, startRound, hit, stand, double, split, canDouble, canSplit, handValue, isBlackjack,
  roundPayout, activeHand,
} from './casino.js';
import { cardCode } from './deck.js';
import {
  $, data, save, statFor, bank, stake, settle, refill, showBank, cardEl, applyLook, toggleLook,
  bindCards, gameMenu, toast, wait,
} from './table.js';

const tableEl = $('table');
let t = newTable();
let bet = data.lastBet && data.lastBet <= bank() ? data.lastBet : 25;
const els = new Map(); // card id -> element
let busy = false;

/* ---------------------------------------------------------------- sizing */

function size() {
  const W = tableEl.clientWidth - 24;
  const H = window.innerHeight - tableEl.getBoundingClientRect().top - 250;
  let cw = Math.min(150, W / 3.6, H / (2 * 1.4));
  cw = Math.max(58, Math.floor(cw));
  tableEl.style.setProperty('--cw', `${cw}px`);
  tableEl.style.setProperty('--ch', `${Math.round(cw * 1.4)}px`);
  return cw;
}

/** Overlap cards only as much as the row needs. */
function lay(row, cards, maxW) {
  const cw = parseFloat(tableEl.style.getPropertyValue('--cw')) || 110;
  const n = cards.length;
  const step = n > 1 ? Math.min(cw * 1.06, (maxW - cw) / (n - 1)) : 0;
  let fresh = 0;
  cards.forEach((c, i) => {
    let el = els.get(c.id);
    if (!el) {
      el = cardEl(c);
      el.classList.add('deal-in');
      el.style.animationDelay = `${fresh * 140}ms`;
      els.set(c.id, el);
      if (c.faceUp) setTimeout(() => el.classList.add('up'), 120 + fresh * 140);
      fresh++;
    } else if (c.faceUp && !el.classList.contains('up')) {
      el.classList.add('up');
    }
    el.style.marginLeft = i ? `${step - cw}px` : '0';
    row.appendChild(el);
  });
  return fresh;
}

/* ---------------------------------------------------------------- render */

const RESULT = { blackjack: 'Blackjack!', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' };

function totalText(cards) {
  const v = handValue(cards);
  if (isBlackjack(cards)) return 'Blackjack';
  if (v.total > 21) return `${v.total} bust`;
  return v.soft && v.total < 21 ? `${v.total - 10} or ${v.total}` : String(v.total);
}

function render() {
  size();
  const W = tableEl.clientWidth - 24;
  // dealer
  const dRow = $('dealerHand');
  const shown = t.dealer.filter((c) => c.faceUp);
  lay(dRow, t.dealer, W);
  $('dealerLabel').textContent = t.dealer.length
    ? `Dealer · ${t.phase === 'done' ? totalText(t.dealer) : totalText(shown)}` : 'Dealer';

  // player hands
  const wrap = $('playerHands');
  const hands = t.hands.length ? t.hands : [];
  const perHand = hands.length > 1 ? Math.max(W / Math.min(hands.length, 2) - 30, 120) : W;
  const keep = new Set();
  hands.forEach((h, i) => {
    let pw = wrap.children[i];
    if (!pw) {
      pw = document.createElement('div');
      pw.className = 'pw';
      pw.innerHTML = '<div class="hand"></div><div class="label"></div><div class="res"></div>';
      wrap.appendChild(pw);
    }
    keep.add(pw);
    pw.classList.toggle('active', t.phase === 'play' && i === t.active && hands.length > 1);
    lay(pw.querySelector('.hand'), h.cards, perHand);
    pw.querySelector('.label').textContent = `${totalText(h.cards)} · bet ${h.bet}${h.doubled ? ' (doubled)' : ''}`;
    const res = pw.querySelector('.res');
    res.className = `res ${h.result ? `r-${h.result}` : ''}`;
    res.textContent = t.phase === 'done' && h.result
      ? `${RESULT[h.result]}${h.payout > h.bet ? ` +${h.payout - h.bet}` : h.result === 'push' ? '' : ` −${h.bet}`}` : '';
  });
  [...wrap.children].forEach((c) => { if (!keep.has(c)) c.remove(); });

  // controls
  const playing = t.phase === 'play';
  $('betPanel').hidden = playing;
  $('playPanel').hidden = !playing;
  $('betAmt').textContent = bet;
  $('btnDeal').textContent = t.phase === 'done' ? `Deal again (${bet})` : 'Deal';
  $('btnDeal').disabled = busy || bet < BJ.minBet || bet > bank();
  $('btnDouble').disabled = busy || !canDouble(t, bank());
  $('btnSplit').disabled = busy || !canSplit(t, bank());
  $('btnHit').disabled = $('btnStand').disabled = busy;
  $('btnRefill').hidden = playing || bank() >= BJ.minBet;
  applyLook();
}

/* ------------------------------------------------------------------ flow */

function clearTable() {
  els.forEach((el) => el.remove());
  els.clear();
  $('playerHands').innerHTML = '';
  $('banner').textContent = '';
  $('banner').className = 'banner';
}

async function deal() {
  if (busy) return;
  if (bet > bank()) { toast('Not enough chips for that bet.'); return; }
  if (bet < BJ.minBet) { toast(`The smallest bet is ${BJ.minBet}.`); return; }
  clearTable();
  stake(bet);
  data.lastBet = bet;
  t.settled = false;
  t = startRound(t, bet);
  if (t.shuffled) toast('Fresh six-deck shoe, shuffled.');
  busy = true;
  render();
  await wait(700);
  busy = false;
  after();
}

async function act(fn, cost = 0) {
  if (busy || t.phase !== 'play') return;
  if (cost && !stake(cost)) { toast('Not enough chips.'); return; }
  const before = t.dealer.length;
  fn(t);
  busy = true;
  render();
  // let the dealer's cards land one at a time
  await wait(t.phase === 'done' ? 450 + (t.dealer.length - before) * 140 : 250);
  busy = false;
  after();
}

function after() {
  if (t.phase === 'done' && !t.settled) {
    t.settled = true;
    const back = roundPayout(t);
    const staked = t.hands.reduce((s, h) => s + h.bet, 0);
    settle(back);
    const net = back - staked;
    const st = statFor('blackjack');
    st.rounds = (st.rounds || 0) + 1;
    if (net > 0) st.won = (st.won || 0) + 1;
    if (t.hands.some((h) => h.result === 'blackjack')) st.blackjacks = (st.blackjacks || 0) + 1;
    save();
    const b = $('banner');
    const bj = t.hands.some((h) => h.result === 'blackjack');
    if (t.hands.length === 1 && isBlackjack(t.dealer) && !bj) b.textContent = 'Dealer has blackjack';
    else if (bj && net > 0) b.textContent = `Blackjack! You win ${net}`;
    else if (net > 0) b.textContent = `You win ${net}`;
    else if (net < 0) b.textContent = `You lose ${-net}`;
    else b.textContent = 'Push. Your bet comes back';
    b.className = `banner ${net > 0 ? 'good' : net < 0 ? 'bad' : ''}`;
    showBank(net > 0 ? '#9be3a8' : net < 0 ? '#f0a0a0' : undefined);
    if (bet > bank()) bet = Math.max(BJ.minBet, Math.floor(bank() / 5) * 5);
  }
  render();
}

/* ----------------------------------------------------------------- boot */

function cardOf(el) {
  const id = Number(el.dataset.id);
  return [...t.dealer, ...t.hands.flatMap((h) => h.cards)].find((c) => c.id === id);
}

function boot() {
  gameMenu($('variant'), 'blackjack');
  showBank();
  document.querySelectorAll('.chip').forEach((b) => {
    b.onclick = () => {
      if (t.phase === 'done') { clearTable(); t.phase = 'bet'; t.hands = []; t.dealer = []; bet = 0; }
      const add = Number(b.dataset.chip);
      if (bet + add > bank()) { toast('That is more chips than you have.'); return; }
      bet += add;
      render();
    };
  });
  $('btnClear').onclick = () => {
    if (t.phase === 'done') { clearTable(); t.phase = 'bet'; t.hands = []; t.dealer = []; }
    bet = 0; render();
  };
  $('btnDeal').onclick = deal;
  $('btnHit').onclick = () => act(hit);
  $('btnStand').onclick = () => act(stand);
  $('btnDouble').onclick = () => act(double, activeHand(t)?.bet);
  $('btnSplit').onclick = () => act(split, activeHand(t)?.bet);
  $('btnRefill').onclick = () => { refill(); bet = 25; render(); };
  $('btnLook').onclick = toggleLook;
  bindCards(tableEl, { cardOf });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' '))) return;
    const k = e.key.toLowerCase();
    if (k === 'h') $('btnHit').click();
    else if (k === 's') $('btnStand').click();
    else if (k === 'd') $('btnDouble').click();
    else if (k === 'p') $('btnSplit').click();
    else if (k === 'e') toggleLook();
    else if (k === 'enter' && t.phase !== 'play') { deal(); e.preventDefault(); }
  });
  new ResizeObserver(() => render()).observe(tableEl);
  render();
}

boot();

window.__blackjack = { get table() { return t; }, set table(v) { t = v; render(); }, cardCode, after, render };
