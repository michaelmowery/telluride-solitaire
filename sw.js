// Offline support. Pages, code and card photos are saved on first visit, so the
// games open and play without a connection. Pages and code are fetched fresh when
// online (so a new version shows up right away); photos come from the saved copy.
// Bump VERSION when the list of files changes.
const VERSION = 'v1';
const CACHE = `telluride-cards-${VERSION}`;
const FILES = [
  './',
  'index.html',
  'blackjack.html',
  'poker.html',
  'concentration.html',
  'about.html',
  'styles.css',
  'tables.css',
  'manifest.webmanifest',
  'assets/captions.json',
  'assets/card-pages.json',
  'assets/icon.png',
  'assets/icon-192.png',
  'assets/apple-touch-icon.png',
  'js/blackjack.js',
  'js/casino.js',
  'js/concentration.js',
  'js/deck.js',
  'js/game.js',
  'js/peek.js',
  'js/poker.js',
  'js/site.js',
  'js/table.js',
  'js/ui.js',
  'assets/cards/10C.jpg',
  'assets/cards/10D.jpg',
  'assets/cards/10H.jpg',
  'assets/cards/10S.jpg',
  'assets/cards/2C.jpg',
  'assets/cards/2D.jpg',
  'assets/cards/2H.jpg',
  'assets/cards/2S.jpg',
  'assets/cards/3C.jpg',
  'assets/cards/3D.jpg',
  'assets/cards/3H.jpg',
  'assets/cards/3S.jpg',
  'assets/cards/4C.jpg',
  'assets/cards/4D.jpg',
  'assets/cards/4H.jpg',
  'assets/cards/4S.jpg',
  'assets/cards/5C.jpg',
  'assets/cards/5D.jpg',
  'assets/cards/5H.jpg',
  'assets/cards/5S.jpg',
  'assets/cards/6C.jpg',
  'assets/cards/6D.jpg',
  'assets/cards/6H.jpg',
  'assets/cards/6S.jpg',
  'assets/cards/7C.jpg',
  'assets/cards/7D.jpg',
  'assets/cards/7H.jpg',
  'assets/cards/7S.jpg',
  'assets/cards/8C.jpg',
  'assets/cards/8D.jpg',
  'assets/cards/8H.jpg',
  'assets/cards/8S.jpg',
  'assets/cards/9C.jpg',
  'assets/cards/9D.jpg',
  'assets/cards/9H.jpg',
  'assets/cards/9S.jpg',
  'assets/cards/AC.jpg',
  'assets/cards/AD.jpg',
  'assets/cards/AH.jpg',
  'assets/cards/AS.jpg',
  'assets/cards/JC.jpg',
  'assets/cards/JD.jpg',
  'assets/cards/JH.jpg',
  'assets/cards/JOB.jpg',
  'assets/cards/JOR.jpg',
  'assets/cards/JS.jpg',
  'assets/cards/KC.jpg',
  'assets/cards/KD.jpg',
  'assets/cards/KH.jpg',
  'assets/cards/KS.jpg',
  'assets/cards/QC.jpg',
  'assets/cards/QD.jpg',
  'assets/cards/QH.jpg',
  'assets/cards/QS.jpg',
  'assets/cards/back.jpg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('telluride-cards-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const isImage = (url) => /\.(jpg|jpeg|png|svg|webp)$/i.test(url.pathname);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (isImage(url)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })
    .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
