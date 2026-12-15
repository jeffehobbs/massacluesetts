#!/usr/bin/env python3
"""Build PWA icons + og image for Massacluesetts (PIL only, no deps).

Design: deep-pine square (#123B27) with a white map pin whose head carries
a "?" knockout in the background color. Maskable variant keeps the pin
inside the central 80% safe zone.
"""

import os
from PIL import Image, ImageDraw, ImageFont

BG = (18, 59, 39)  # #123B27
FG = (255, 255, 255)
OUT = os.path.join(os.path.dirname(__file__), "img")
os.makedirs(OUT, exist_ok=True)

FONT_CANDIDATES = [
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/System/Library/Fonts/SFNS.ttf",
]


def find_font(size):
    for p in FONT_CANDIDATES:
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def draw_pin(d, s, qfont):
    """Map pin on a 512-unit grid scaled by s; '?' knockout via qfont (scaled)."""
    hx, hy, hr = 256 * s, 200 * s, 118 * s
    d.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=FG)
    d.polygon([(161 * s, 270 * s), (351 * s, 270 * s), (256 * s, 440 * s)], fill=FG)
    d.text((hx, hy + 8 * s), "?", font=qfont, fill=BG, anchor="mm")


def make_icon(size, maskable=False):
    img = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(img)
    if maskable:
        # Pin scaled to ~78% and centered so it survives any mask crop.
        s = (size * 0.78) / 512
        off = (size - 512 * s) / 2
        qfont = find_font(max(8, int(170 * s)))
        # draw on a temp layer offset by `off`
        layer = Image.new("RGB", (size, size), BG)
        ld = ImageDraw.Draw(layer)
        draw_pin(ld, s, qfont)
        img = layer
    else:
        s = size / 512
        qfont = find_font(max(8, int(170 * s)))
        draw_pin(d, s, qfont)
    return img


# Core 512 render, resized down for the smaller sizes (LANCZOS).
icon512 = make_icon(512)
icon512.save(os.path.join(OUT, "icon-512.png"))
make_icon(512, maskable=True).save(os.path.join(OUT, "icon-512-maskable.png"))
icon512.resize((192, 192), Image.LANCZOS).save(os.path.join(OUT, "icon-192.png"))
icon512.resize((180, 180), Image.LANCZOS).save(
    os.path.join(OUT, "apple-touch-icon.png")
)
icon512.resize((64, 64), Image.LANCZOS).save(os.path.join(OUT, "favicon.png"))

# OG image: 1200x630, bg color, pin left-of-center, title + tagline.
og = Image.new("RGB", (1200, 630), BG)
ogd = ImageDraw.Draw(og)
pin = icon512.resize((360, 360), Image.LANCZOS)
og.paste(pin, (150, 135))
TX = 560
MAXW = 1200 - TX - 40


def fit_font(text, start):
    """Shrink the font until `text` fits the remaining width."""
    size = start
    f = find_font(size)
    while size > 18 and ogd.textlength(text, font=f) > MAXW:
        size -= 4
        f = find_font(size)
    return f


title = "Massacluesetts"
tag1 = "Which Massachusetts town is it?"
tag2 = "Three towns. One at a time."
try:
    ogd.text((TX, 250), title, font=fit_font(title, 96), fill=FG, anchor="lm")
    gf = fit_font(tag1, 44)
    ogd.text((TX + 2, 350), tag1, font=gf, fill=(214, 228, 219), anchor="lm")
    ogd.text((TX + 2, 415), tag2, font=gf, fill=(214, 228, 219), anchor="lm")
except OSError:
    pass  # no usable font — ship the pin-only card
og.convert("RGB").save(os.path.join(OUT, "og-image.jpg"), quality=88)

print("wrote:", sorted(os.listdir(OUT)))
