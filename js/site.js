// Site-wide helpers loaded on every page: links back to Michael Mowery Media with
// tracking tags, the share button, the home screen install button, and offline support.

export const SITE = 'https://michaelmowerymedia.com';
export const DECK_PAGE = `${SITE}/pages/discover-the-deck`;
/** Where "Get the real deck" goes. Point this at the shop's product page once the deck is for sale there. */
export const BUY_URL = DECK_PAGE;

const TAGGED_HOSTS = ['michaelmowerymedia.com', 'mountm.tech'];
const page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';

/**
 * Add campaign tags so visits from the games show up in the store's analytics
 * (Shopify: Analytics > Reports > Sessions by referrer / UTM campaign).
 * `content` says which link was used, e.g. "win-buy" or "peek-AS".
 */
export function tagLink(href, content) {
  const u = new URL(href, location.href);
  if (!TAGGED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))) return href;
  u.searchParams.set('utm_source', 'play.telluride.cards');
  u.searchParams.set('utm_medium', 'card-games');
  u.searchParams.set('utm_campaign', 'play-site');
  if (content) u.searchParams.set('utm_content', content);
  return u.toString();
}

/** Tag every outbound link on the page that isn't tagged yet. data-utm names the placement. */
export function tagLinks(root = document) {
  root.querySelectorAll('a[href^="http"]').forEach((a) => {
    if (a.href.includes('utm_source=')) return;
    a.href = tagLink(a.href, a.dataset.utm || `${page}-link`);
  });
}

function say(msg, ms = 3200) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(say.t);
  say.t = setTimeout(() => { el.hidden = true; }, ms);
}

/* ------------------------------------------------------------- share */

const SHARE_TEXT = {
  index: 'Play solitaire with the Telluride Seasons photo deck, where every card is a photo of Telluride.',
  blackjack: 'Play blackjack with the Telluride Seasons photo deck.',
  poker: 'Play Jacks or Better video poker with the Telluride Seasons photo deck.',
  concentration: 'Play Concentration with the Telluride Seasons photo deck.',
  about: 'Free card games with the Telluride Seasons photo deck.',
};

export async function share(extra = '') {
  // the solitaire link keeps #game and #deal, so a friend gets the same deal
  const url = `${location.origin}${location.pathname}${location.hash}`;
  const data = {
    title: document.title,
    text: `${extra ? `${extra} ` : ''}${SHARE_TEXT[page] || SHARE_TEXT.about}`,
    url,
  };
  try {
    if (navigator.share) { await navigator.share(data); return; }
    await navigator.clipboard.writeText(`${data.text} ${url}`);
    say('Link copied. Paste it to share.');
  } catch (e) {
    if (e?.name !== 'AbortError') say(url, 6000);
  }
}

/* ----------------------------------------------------------- install */

let deferredPrompt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function showInstall(on) {
  document.querySelectorAll('[data-install]').forEach((b) => { b.hidden = !on; });
}

async function install() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') showInstall(false);
    return;
  }
  if (isIOS()) say('Tap the Share button in Safari, then "Add to Home Screen".', 6000);
}

/* --------------------------------------------------------------- init */

function init() {
  document.querySelectorAll('a[data-buy]').forEach((a) => { a.href = BUY_URL; });
  tagLinks();
  document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', () => share(b.dataset.share)));
  document.querySelectorAll('[data-install]').forEach((b) => b.addEventListener('click', install));
  showInstall(!standalone() && isIOS());
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  showInstall(true);
});
window.addEventListener('appinstalled', () => { deferredPrompt = null; showInstall(false); });

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
