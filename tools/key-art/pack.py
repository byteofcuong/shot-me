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
    page.alpha_composite(name.resize((846, round(462 * 846 / 839))), (27, 6))
    people = Image.open(src / f"{squad}.png").convert("RGBA").crop((152, 110, 1024, 1026))
    k = 0.92
    page.alpha_composite(people.resize((round(872 * k), round(916 * k))), (0, H - round(916 * k)))
    page.save(art / f"{out}.webp", quality=82, method=6)

# Portraits, and a tight crop of each face for small places.
FACE = {"tiger": (0.29, 0.31, 0.38), "buffalo": (0.27, 0.36, 0.46), "falcon": (0.29, 0.31, 0.38), "dragon": (0.26, 0.28, 0.48)}
for kind, (fx, fy, fs) in FACE.items():
    for team in ("red", "blue"):
        im = Image.open(src / f"busts/{kind}-{team}.png").convert("RGBA")
        n = im.width
        im.resize((480, 480)).save(art / f"{kind}-{team}.webp", quality=80, method=6)
        x = fx if team == "red" else 1 - fx - fs
        x = 0.5 - fs / 2 + (x + fs / 2 - 0.5) * 0.4
        im.crop((round(x * n), round(fy * n), round((x + fs) * n), round((fy + fs) * n))).resize((112, 112)).save(
            art / f"{kind}-{team}-face.webp", quality=82, method=6
        )

# App icons: the tiger over the heat of a thermal picture.
tiger = Image.open(src / "busts/icon.png").convert("RGBA")
tiger = tiger.crop(tiger.getbbox())


def tile(size, scale, round_corners):
    big = 1024
    stops = ((0, (255, 233, 138)), (0.3, (255, 170, 30)), (0.55, (240, 60, 60)), (0.8, (150, 20, 120)), (1, (52, 14, 92)))
    bg = Image.new("RGB", (big, big), stops[-1][1])
    d = ImageDraw.Draw(bg)
    for r in range(760, 0, -2):
        t = r / 760
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= t <= b:
                k = (t - a) / (b - a)
                d.ellipse((512 - r, 470 - r, 512 + r, 470 + r), fill=tuple(round(p + (q - p) * k) for p, q in zip(ca, cb)))
                break
    bg = bg.convert("RGBA")
    h = round(big * scale)
    t = tiger.resize((round(tiger.width * h / tiger.height), h), Image.LANCZOS)
    bg.alpha_composite(t, ((big - t.width) // 2, big - h) if t.width <= big else (0, big - h), (max(0, (t.width - big) // 2), 0))
    if round_corners:
        m = Image.new("L", (big, big), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, big - 1, big - 1), 220, fill=255)
        bg.putalpha(m)
    return bg.resize((size, size), Image.LANCZOS)


tile(192, 0.9, True).save(icons / "icon-192.png", optimize=True)
tile(512, 0.9, True).save(icons / "icon-512.png", optimize=True)
tile(48, 1.0, True).save(icons / "favicon-48.png", optimize=True)
tile(180, 0.9, False).convert("RGB").save(icons / "apple-touch-icon.png", optimize=True)
tile(512, 0.76, False).convert("RGB").save(icons / "maskable-512.png", optimize=True)
