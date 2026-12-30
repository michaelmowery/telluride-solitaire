#!/usr/bin/env python3
"""Download the Telluride Seasons card images into assets/cards/.

Source: https://michaelmowerymedia.com/pages/discover-the-deck
Each image there is a printer mock-up showing the card front (upright, left) and the
back (tilted, right). This crops out the front as <code>.jpg and, from one image,
straightens the back into back.jpg.

Needs Pillow and numpy:  pip install pillow numpy
Run from the repo root:  python3 scripts/fetch-cards.py
"""
import io
import pathlib
import urllib.request

import numpy as np
from PIL import Image

BASE = "https://michaelmowerymedia.com/cdn/shop/files"
OUT = pathlib.Path(__file__).resolve().parent.parent / "assets" / "cards"
RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]
SUITS = ["S", "H", "D", "C"]
FILE_NAMES = {"QD": "QD-1"}  # the store's file name differs for a few cards
FRONT_BOX = (13, 67, 259, 411)  # card front inside the 550x461 mock-up (246x344, 5:7)
# corners of the tilted back in the mock-up: top-left, top-right, bottom-right, bottom-left
BACK_CORNERS = [(352.5, 69), (531, 172.5), (384, 426), (261, 357.5)]
BACK_INSET = 0.05  # trim inside the printer's guide line


def fetch(name):
    with urllib.request.urlopen(f"{BASE}/{name}.jpg") as r:
        return Image.open(io.BytesIO(r.read())).convert("RGB")


def straighten_back(mockup, w=246, h=344):
    i = BACK_INSET
    dst = [(-w * i, -h * i), (w * (1 + i), -h * i), (w * (1 + i), h * (1 + i)), (-w * i, h * (1 + i))]
    a, b = [], []
    for (x, y), (X, Y) in zip(dst, BACK_CORNERS):
        a += [[x, y, 1, 0, 0, 0, -X * x, -X * y], [0, 0, 0, x, y, 1, -Y * x, -Y * y]]
        b += [X, Y]
    coeffs = np.linalg.solve(np.array(a, float), np.array(b, float))
    return mockup.transform((w, h), Image.PERSPECTIVE, tuple(coeffs), Image.BICUBIC)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    codes = [r + s for s in SUITS for r in RANKS] + ["JOB", "JOR"]
    first = None
    for code in codes:
        try:
            img = fetch(FILE_NAMES.get(code, code))
        except Exception as e:  # noqa: BLE001
            print(f"missing {code}: {e}")
            continue
        first = first or img
        img.crop(FRONT_BOX).save(OUT / f"{code}.jpg", quality=88)
        print(f"ok   {code}")
    if first is not None:
        straighten_back(first).save(OUT / "back.jpg", quality=90)
        print("ok   back")


if __name__ == "__main__":
    main()
