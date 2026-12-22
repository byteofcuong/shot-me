"""Turns the renders into the files the app serves. python tools/key-art/pack.py RENDERS_DIR (needs Pillow)

RENDERS_DIR holds squad.png, heat.png, word.png, wordheat.png and busts/*.png.
"""
import pathlib
import sys

from PIL import Image, ImageDraw

src = pathlib.Path(sys.argv[1])
public = pathlib.Path(__file__).parents[2] / "apps/web/public"
art, icons = public / "art", public / "icons"

# The poster, and the same picture through a thermal camera: every pixel lines up, so one can be cut into the other.
W, H = 900, 1000
for word, squad, out in (("word", "squad", "poster"), ("wordheat", "heat", "poster-heat")):
    page = Image.new("RGBA", (W, H))
    name = Image.open(src / f"{word}.png").convert("RGBA").crop((137, 130, 976, 592))
    name = name.resize((846, round(462 * 846 / 839)))
    page.alpha_composite(name.crop((0, 0, 846, 293)), (27, 6))
    page.alpha_composite(name.crop((466, 293, 780, name.height)), (568, 299))  # "Me", clear of the horns
    people = Image.open(src / f"{squad}.png").convert("RGBA").crop((100, 60, 1040, 1104))
    h = round(W * 1044 / 940)
    page.alpha_composite(people.resize((W, h)), (0, H - h))
    page.save(art / f"{out}.webp", quality=82, method=6)

# Portraits, and a tight crop of each face for small places.
FACE = {"tiger": (0.19, 0.54), "buffalo": (0.36, 0.5), "falcon": (0.26, 0.5), "dragon": (0.34, 0.5)}  # top and size of the crop
for kind, (fy, fs) in FACE.items():
    for team in ("red", "blue"):
        im = Image.open(src / f"busts/{kind}-{team}.png").convert("RGBA")
        n = im.width
        im.resize((480, 480)).save(art / f"{kind}-{team}.webp", quality=80, method=6)
        box = [round(v * n) for v in (0.5 - fs / 2, fy, 0.5 + fs / 2, fy + fs)]
        im.crop(box).resize((112, 112)).save(art / f"{kind}-{team}-face.webp", quality=82, method=6)

# App icons: the tiger over the heat of a thermal picture.
tiger = Image.open(src / "busts/icon.png").convert("RGBA")
tiger = tiger.crop(tiger.getbbox())


def tile(size, scale, round_corners):
    big = 1024
    stops = ((0, (255, 196, 40)), (0.2, (226, 40, 84)), (0.42, (120, 16, 110)), (0.7, (44, 12, 78)), (1, (18, 6, 36)))
    bg = Image.new("RGB", (big, big), stops[-1][1])
    d = ImageDraw.Draw(bg)
    for r in range(760, 0, -2):
        t = r / 760
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= t <= b:
                k = (t - a) / (b - a)
                d.ellipse((512 - r, 512 - r, 512 + r, 512 + r), fill=tuple(round(p + (q - p) * k) for p, q in zip(ca, cb)))
                break
    bg = bg.convert("RGBA")
    h = round(big * scale)
    t = tiger.resize((round(tiger.width * h / tiger.height), h), Image.LANCZOS)
    bg.alpha_composite(t, ((big - t.width) // 2, (big - h) // 2))
    if round_corners:
        m = Image.new("L", (big, big), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, big - 1, big - 1), 220, fill=255)
        bg.putalpha(m)
    return bg.resize((size, size), Image.LANCZOS)


tile(192, 0.86, True).save(icons / "icon-192.png", optimize=True)
tile(512, 0.86, True).save(icons / "icon-512.png", optimize=True)
tile(48, 0.94, True).save(icons / "favicon-48.png", optimize=True)
tile(180, 0.84, False).convert("RGB").save(icons / "apple-touch-icon.png", optimize=True)
tile(512, 0.68, False).convert("RGB").save(icons / "maskable-512.png", optimize=True)
