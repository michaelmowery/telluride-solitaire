// The enlarged card: press and hold a card to see its photo and story. When you let
// go it stays open with a link to that card's page on Michael Mowery Media; tap
// anywhere else to close it.
import { SUITS, cardCode, cardName } from './deck.js';
import { SITE, tagLink } from './site.js';

const CARD_DIR = 'assets/cards';
const $peek = () => document.getElementById('peek');
let captions = {};
let pages = {};
fetch('assets/captions.json').then((r) => (r.ok ? r.json() : {})).then((c) => { captions = c; }).catch(() => {});
fetch('assets/card-pages.json').then((r) => (r.ok ? r.json() : {})).then((c) => { pages = c; }).catch(() => {});

export const captionFor = (code) => captions[code] || '';

let pinnedAt = 0;

function parts(peek) {
  if (!peek.querySelector('.more')) {
    const a = document.createElement('a');
    a.className = 'more';
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'See this photo on Michael Mowery Media ›';
    const hint = document.createElement('div');
    hint.className = 'close-hint';
    hint.textContent = 'Tap anywhere to close';
    peek.append(a, hint);
    peek.addEventListener('click', (e) => {
      if (e.target.closest('a')) { setTimeout(hidePeek, 0); return; }
      if (performance.now() - pinnedAt < 300) return; // the release that pinned it
      hidePeek();
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !peek.hidden) hidePeek(); });
  }
  return { img: peek.querySelector('img'), cap: peek.querySelector('.cap'), story: peek.querySelector('.story'), more: peek.querySelector('.more') };
}

/** Show the card large while it is held. */
export function showPeek(card) {
  const peek = $peek();
  const code = cardCode(card);
  const p = parts(peek);
  p.img.src = `${CARD_DIR}/${code}.jpg`;
  p.img.alt = cardName(card);
  p.cap.textContent = `${cardName(card)} · ${SUITS[card.suit].season}`;
  const story = captionFor(code);
  p.story.textContent = story;
  p.story.hidden = !story;
  const path = pages[code];
  p.more.hidden = !path;
  if (path) p.more.href = tagLink(`${SITE}${path}`, `peek-${code}`);
  peek.classList.remove('pinned');
  peek.hidden = false;
  navigator.vibrate?.(8);
}

/** Keep it open after the finger lifts, so the link can be tapped. */
export function pinPeek() {
  const peek = $peek();
  if (peek.hidden) return;
  pinnedAt = performance.now();
  peek.classList.add('pinned');
}

export function hidePeek() {
  const peek = $peek();
  peek.hidden = true;
  peek.classList.remove('pinned');
}

export const peekOpen = () => !$peek().hidden;
