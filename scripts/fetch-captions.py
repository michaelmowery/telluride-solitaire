#!/usr/bin/env python3
"""Download each card's caption from the Discover the Deck pages into assets/captions.json,
and each card's page path into assets/card-pages.json (for the "See this photo" link).

Run from the repo root:  python3 scripts/fetch-captions.py
"""
import re, html, json, urllib.request, sys
BASE='https://michaelmowerymedia.com'
idx=urllib.request.urlopen(BASE+'/pages/discover-the-deck').read().decode()
tiles=re.findall(r'href="(/pages/deck/[^"]+)"><img[^>]*?files/([0-9A-Z]+)(?:-\d)?\.jpg',idx,flags=re.S)
out={}
pages={}
for href,code in dict.fromkeys(tiles):
    s=urllib.request.urlopen(BASE+href).read().decode()
    m=re.search(r'class="deck-card__story[^"]*"[^>]*>(.*?)</div>',s,flags=re.S)
    txt=html.unescape(re.sub(r'<[^>]+>',' ',m.group(1))).strip() if m else ''
    txt=re.sub(r'\s+',' ',txt)
    out[code]=txt
    pages[code]=href
import pathlib
path = pathlib.Path(__file__).resolve().parent.parent / "assets" / "captions.json"
path.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
(path.parent / "card-pages.json").write_text(json.dumps(pages, indent=1) + "\n")
print(f"{len(out)} captions, {sum(1 for v in out.values() if not v)} empty")
