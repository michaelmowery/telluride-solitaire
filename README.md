# Telluride Card Games

Solitaire, blackjack, video poker and Concentration played with the **Telluride Seasons** photo deck ([Discover the deck](https://michaelmowerymedia.com/pages/discover-the-deck)), for **play.telluride.cards**.

Each suit is a season: ♠ Winter · ♥ Spring · ♦ Summer · ♣ Fall.

## Run it

It's a static site with no build step.

```sh
npm start          # or: python3 -m http.server 8080
open http://localhost:8080
npm test           # rules-engine tests (Node 18+)
```

## Card art

Put one image per card in `assets/cards/` (`AS.jpg`, `10H.jpg`, `KD.jpg`, …, plus `back.jpg`). See `assets/cards/README.md`.
Any card without an image is drawn as a styled season card, so the game works before the art is added.

The card images in `assets/cards/` come from the deck page. `python3 scripts/fetch-cards.py` downloads them again: it crops each card front out of the store's mock-up images and straightens the card back from one of them. Full-resolution exports would look sharper.

## Games

Pick a game from the menu in the header:

- **Klondike**, draw 1 or draw 3
- **FreeCell**: four free cells, every card face up
- **Spider**, 1 season (all Winter) or 2 seasons, played with two decks' worth of cards
- **Yukon**: no stock, move any face-up card with everything on it

Links carry the game and deal number (`#game=freecell&deal=1234`). Older `#deal=1234` links open Klondike.

The same menu also leads to the other games, each on its own page:

- **Blackjack** (`blackjack.html`): six-deck shoe, dealer stands on 17, blackjack pays 3 to 2, double on any two cards, split up to four hands (split aces get one card), no insurance
- **Video poker** (`poker.html`): Jacks or Better with the full-pay 9/6 table; one coin is 5 chips, 5 coins for the 4,000-coin Royal Flush
- **Concentration** (`concentration.html`): find pairs of the same rank and colour (7♥ with 7♦). Small (16 cards), Medium (30) or Full deck (52). Tap a matched card to see its photo and story

Blackjack and video poker use play chips only: 1,000 to start, a free refill when you run out, nothing to buy or cash out. Chips and scores are kept in the browser (`localStorage`). Their rules live in `js/casino.js` (tested in `tests/casino.test.mjs`); `js/table.js` holds the shared card, chip and preview code. `about.html` links to Michael Mowery Media and Mount M Technologies.

## Features

- Cards flip over with a 3D turn when they're revealed, drawn or dealt
- Press and hold any face-up card to see its photo large, with its name and season
- **Easy read** (on by default, `E` toggles): a white band with a large rank and suit across the top of each card, so fanned columns read like a list. Turn it off for full photo cards
- Drag and drop, or tap a card to send it to the best spot
- Undo, hints, auto-finish once everything is face up
- Numbered deals so a deal can be shared or replayed
- Saves the game in progress, and win stats per game, in the browser
- Works on phones (touch) and desktop (mouse; keys: `U` undo, `H` hint, `N` new, `Space` draw or deal)
- After a press and hold, the enlarged card stays open with a **See this photo** link to that card's page on michaelmowerymedia.com (`assets/card-pages.json`, refreshed with `scripts/fetch-captions.py`)
- **Get the real deck** on the win screens, footers and About page. Its address is `BUY_URL` in `js/site.js`; point it at the shop's product page once the deck is for sale
- **Share** button (phone share sheet, or copies the link); share preview image `assets/og-image.jpg`
- Every link to michaelmowerymedia.com and mountm.tech gets `utm_source=play.telluride.cards&utm_medium=card-games&utm_campaign=play-site&utm_content=<where>` added, so Shopify analytics shows visits from the games and which link they used (`win-buy`, `footer-buy`, `peek-AS`, ...)
- Installable: `manifest.webmanifest` + `sw.js` let players add it to their home screen (full screen, card-back icon) and play offline. Bump `VERSION` in `sw.js` when the list of files changes

## Layout

```
index.html, styles.css
js/deck.js   suits, seasons, card names and image codes
js/game.js   rules for every game (pure functions, tested in tests/)
js/ui.js     rendering, drag and drop, timer, win screen
js/peek.js   the enlarged card and its link
js/site.js   tagged links, share, install button, offline (loaded on every page)
sw.js        offline cache
```

## Deploy

The game is served by GitHub Pages straight from `main` (root folder). The `CNAME` file sets the address to `play.telluride.cards`; `.nojekyll` tells Pages to serve the files as they are.

One-time setup:

1. Repo **Settings → Pages**: Source *Deploy from a branch*, branch `main`, folder `/ (root)`. Custom domain `play.telluride.cards`.
2. DNS at Porkbun for `telluride.cards`: remove the URL forward on `play`, then add `CNAME play → michaelmowery.github.io`.
3. Once the DNS check passes in Settings → Pages, tick **Enforce HTTPS**.

After that, every merge to `main` goes live within a minute or two.
