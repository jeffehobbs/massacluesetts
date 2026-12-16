#!/usr/bin/env python3
"""Derive the Massacluesetts icons + social image from the committed source art.

Sources (img/src/, committed so the build is reproducible):
  ogimage.png — landscape logo card (navy bg, wordmark + MA-map scenery)
  icon.png    — square app icon (red map pin over the MA silhouette)

Outputs (img/): og-image.jpg (1200x630), icon-512.png, icon-512-maskable.png,
icon-192.png, apple-touch-icon.png (180), favicon.png (64).
PIL only — no other dependencies. Run: python3 build-icons.py
"""

import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "img", "src")
OUT = os.path.join(HERE, "img")

# Fraction of the canvas the art fills on the maskable icon. Maskable icons
# get cropped to circles/teardrops/squares by launchers, and only the middle
# 80% is guaranteed on-screen — 0.78 keeps every element inside that safe zone
# on a background-matched canvas so the padding is invisible.
MASKABLE_SCALE = 0.78


def corner_bg(im):
    """Mean of the four corner pixels — the art's flat background color."""
    w, h = im.size
    pts = [(2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3)]
    px = [im.getpixel(p)[:3] for p in pts]
    n = len(px)
    return tuple(round(sum(c[i] for c in px) / n) for i in range(3))


def cover_resize(im, tw, th):
    """Scale to cover tw x th, then center-crop — never distorts."""
    s = max(tw / im.width, th / im.height)
    nw, nh = round(im.width * s), round(im.height * s)
    im = im.resize((nw, nh), Image.LANCZOS)
    left, top = (nw - tw) // 2, (nh - th) // 2
    return im.crop((left, top, left + tw, top + th))


og_src = Image.open(os.path.join(SRC, "ogimage.png")).convert("RGB")
icon_src = Image.open(os.path.join(SRC, "icon.png")).convert("RGB")

# Social image: 1200x630 JPG — the size every crawler renders, and the format
# all of them decode (PNG would be heavier with no quality win on flat art).
cover_resize(og_src, 1200, 630).save(
    os.path.join(OUT, "og-image.jpg"), quality=88, optimize=True, progressive=True
)

# Core 512 render; every smaller size is a LANCZOS downscale of it.
icon512 = cover_resize(icon_src, 512, 512)
icon512.save(os.path.join(OUT, "icon-512.png"), optimize=True)

# Maskable: art shrunk to 78% and centered on a canvas of the icon's own navy,
# so any launcher mask shape lands on background, never on the artwork.
navy = corner_bg(icon_src)
canvas = Image.new("RGB", (512, 512), navy)
side = round(512 * MASKABLE_SCALE)
art = cover_resize(icon_src, side, side)
canvas.paste(art, ((512 - side) // 2, (512 - side) // 2))
canvas.save(os.path.join(OUT, "icon-512-maskable.png"), optimize=True)

icon512.resize((192, 192), Image.LANCZOS).save(
    os.path.join(OUT, "icon-192.png"), optimize=True
)
icon512.resize((180, 180), Image.LANCZOS).save(
    os.path.join(OUT, "apple-touch-icon.png"), optimize=True
)
icon512.resize((64, 64), Image.LANCZOS).save(
    os.path.join(OUT, "favicon.png"), optimize=True
)

print("sampled navy: #%02X%02X%02X" % navy)
for name in sorted(os.listdir(OUT)):
    path = os.path.join(OUT, name)
    if os.path.isfile(path):
        print(f"  {name:28s} {os.path.getsize(path) / 1024:7.1f} KB")
