// Shared pieces for the Blackjack, Video poker and Concentration pages:
// card elements with the deck photos, the Easy read look, press-and-hold preview,
// the play-chip bank and the game menu.
import { SUITS, RANK_LABELS, cardCode, cardName, isRed } from './deck.js';
import { VARIANTS } from './game.js';

const CARD_DIR = 'assets/cards';
const STORE_KEY = 'telluride-tables:v1';
export const START_CHIPS = 1000;
export const $ = (id) => document.getElementById(id);

/* ------------------------------------------------------------- storage */

const store = (() => {
  let data = { bank: START_CHIPS, pending: 0, easyRead: true, stats: {} };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) data = { ...data, ...JSON.parse(raw) };
    else {
      // follow the solitaire page's Easy read choice the first time
      const sol = JSON.parse(localStorage.getItem('telluride-solitaire:v2') || 'null');
      if (sol?.settings && 'easyRead' in sol.settings) data.easyRead = !!sol.settings.easyRead;
    }
  } catch { /* storage may be unavailable */ }
  // chips staked on a hand that was never finished (page closed mid-hand) come back
  if (data.pending) { data.bank += data.pending; data.pending = 0; }
  return data;
})();

export function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* ignore */ }
}
export const data = store;
export const statFor = (game) => (store.stats[game] ||= {});

/* ---------------------------------------------------------------- chips */

export const bank = () => store.bank;

/** Take chips for a bet. They count as pending until the hand settles. */
export function stake(n) {
  if (n > store.bank) return false;
  store.bank -= n;
  store.pending += n;
  save();
  showBank();
  return true;
}

/** Settle a hand: `back` chips (stake included) return to the bank. */
export function settle(back) {
  store.pending = 0;
  store.bank += back;
  save();
  showBank();
}

export function refill() {
  store.bank = START_CHIPS;
  save();
  showBank();
}

export function showBank(flash) {
  const el = $('bank');
  if (!el) return;
  el.textContent = store.bank.toLocaleString();
  if (flash) el.animate([{ color: flash }, { color: 'inherit' }], { duration: 900 });
}

/* ---------------------------------------------------------------- cards */

const MOUNTAIN_SVG = '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M2 38 L20 10 L28 22 L38 4 L62 38 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 19 L20 10 L25 17" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M33 12 L38 4 L44 13" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

const photoOk = new Map(); // code -> Promise<boolean>
function photo(code) {
  if (!photoOk.has(code)) {
    photoOk.set(code, new Promise((res) => {
      const img = new Image();
      img.onload = () => res(true);
      img.onerror = () => res(false);
      img.src = `${CARD_DIR}/${code}.jpg`;
    }));
  }
  return photoOk.get(code);
}
let backOk = null;

/**
 * A card element in the same style as the solitaire cards. It starts face down;
 * add the class "up" to flip it over.
 */
export function cardEl(card) {
  const s = SUITS[card.suit];
  const el = document.createElement('div');
  el.className = `card s-${s.key}`;
  el.dataset.id = card.id;
  el.dataset.code = cardCode(card);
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
  const code = cardCode(card);
  photo(code).then((ok) => {
    if (!ok) return;
    el.querySelector('.photo').style.backgroundImage = `url("${CARD_DIR}/${code}.jpg")`;
    el.classList.add('has-photo');
  });
  backOk ||= photo('back');
  backOk.then((ok) => {
    if (!ok) return;
    el.querySelector('.back').style.backgroundImage = `url("${CARD_DIR}/back.jpg")`;
    el.classList.add('has-back');
  });
  return el;
}

/** A face-down card with no face, for the dealer's shoe or empty spots. */
export function backEl() {
  return cardEl({ id: -1, suit: 0, rank: 1 });
}

/* ------------------------------------------------------------ Easy read */

export function applyLook() {
  document.documentElement.classList.toggle('easy', !!store.easyRead);
  const b = $('btnLook');
  if (!b) return;
  b.setAttribute('aria-pressed', String(!!store.easyRead));
  b.title = store.easyRead ? 'Easy read is on: large numbers across the top of each card (E)' : 'Easy read is off: full photo cards (E)';
}

export function toggleLook() {
  store.easyRead = !store.easyRead;
  save();
  applyLook();
}

/* ------------------------------------------------- press-and-hold preview */

let captions = {};
fetch('assets/captions.json').then((r) => (r.ok ? r.json() : {})).then((c) => { captions = c; }).catch(() => {});
export const captionFor = (code) => captions[code] || '';

export function showPeek(card) {
  const code = cardCode(card);
  const s = SUITS[card.suit];
  const peek = $('peek');
  peek.querySelector('img').src = `${CARD_DIR}/${code}.jpg`;
  peek.querySelector('img').alt = cardName(card);
  peek.querySelector('.cap').textContent = `${cardName(card)} · ${s.season}`;
  const story = captionFor(code);
  peek.querySelector('.story').textContent = story;
  peek.querySelector('.story').hidden = !story;
  peek.hidden = false;
  navigator.vibrate?.(8);
}
export const hidePeek = () => { $('peek').hidden = true; };

/**
 * Pointer handling for a container of cards: a tap calls onTap(el), holding a
 * face-up card shows its photo large. `cardOf(el)` returns the card for an element.
 */
export function bindCards(container, { onTap, cardOf }) {
  let press = null;
  container.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const el = e.target.closest('.card');
    if (!el) return;
    press = { el, x: e.clientX, y: e.clientY, peeking: false };
    if (el.classList.contains('up')) {
      press.timer = setTimeout(() => {
        const card = cardOf(el);
        if (card && press) { press.peeking = true; showPeek(card); }
      }, 380);
    }
  });
  container.addEventListener('pointermove', (e) => {
    if (press && !press.peeking && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) clearTimeout(press.timer);
  });
  const end = (e, cancel) => {
    if (!press) return;
    clearTimeout(press.timer);
    const p = press;
    press = null;
    if (p.peeking) { hidePeek(); return; }
    if (!cancel && onTap && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 12) onTap(p.el);
  };
  container.addEventListener('pointerup', (e) => end(e, false));
  container.addEventListener('pointercancel', (e) => end(e, true));
  container.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* ------------------------------------------------------------ game menu */

export const TABLE_GAMES = [
  { id: 'blackjack', name: 'Blackjack', href: 'blackjack.html' },
  { id: 'poker', name: 'Video poker', detail: 'Jacks or Better', href: 'poker.html' },
  { id: 'memory', name: 'Concentration', detail: 'Match pairs', href: 'concentration.html' },
];

/** Fill a <select> with every game on the site; picking one goes to its page. */
export function gameMenu(sel, current) {
  const sol = VARIANTS.map((v) => `<option value="index.html#game=${v.id}">${v.name}${v.detail ? ` · ${v.detail}` : ''}</option>`).join('');
  const other = TABLE_GAMES.map((g) => `<option value="${g.href}"${g.id === current ? ' selected' : ''}>${g.name}${g.detail ? ` · ${g.detail}` : ''}</option>`).join('');
  sel.innerHTML = `<optgroup label="Solitaire">${sol}</optgroup><optgroup label="More games">${other}</optgroup>`;
  sel.onchange = () => { location.href = sel.value; };
}

/* ------------------------------------------------------------- toast */

let toastTimer = null;
export function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

/** Flip a freshly added card face up on the next frame so the 3D turn shows. */
export function flipUp(el, delay = 0) {
  setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('up'))), delay);
}

export const wait = (ms) => new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms));
