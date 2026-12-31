"""Turns the renders into the files the app serves. python tools/key-art/pack.py OUT (needs Pillow)"""
import pathlib
import sys

from PIL import Image, ImageDraw

pics = pathlib.Path(sys.argv[1]) / "pics"
public = pathlib.Path(__file__).parents[2] / "apps/web/public"
MASKS = ("cone", "plain", "slit", "lens")
RED = "#ff2408"  # --red in styles.css
HEAD_END = 0.45  # the heads of the home screen take the top of the page only; .home-head in screens.css


def save(im, name, size, quality=84):
    im.resize(size, Image.LANCZOS).save(public / f"art/{name}.webp", quality=quality, method=6)


def pic(name):
    return Image.open(pics / f"{name}.png").convert("RGBA")


for old in (public / "art").glob("*.webp"):
    old.unlink()
for m in MASKS:
    for team in ("red", "blue"):
        save(pic(f"{m}-{team}"), f"{m}-{team}", (528, 660))
        save(pic(f"{m}-{team}-over"), f"{m}-{team}-over", (780, 1688), 80)
        bust = pic(f"{m}-{team}-bust")
        save(bust, f"{m}-{team}-bust", (420, 420))
        # The helmet alone, for lists.
        n = bust.width
        x, y, w = (0.04, 0.04, 0.92) if m == "cone" else (0.17, 0.06, 0.7)
        save(bust.crop([round(n * v) for v in (x, y, x + w, y + w)]), f"{m}-{team}-face", (128, 128))
    head = pic(f"home-{m}")
    save(head.crop((0, 0, head.width, round(head.height * HEAD_END))), f"home-{m}", (1092, round(1688 * HEAD_END)), 88)
save(pic("home-gun"), "home-gun", (1092, 1688), 88)
save(pic("home-body"), "home-body", (1404, 1688), 88)


def icon(name, size, ring, round_corners=False):
    """The barrel end, seen from the front: the O of SHOT."""
    n = 1024
    page = Image.new("RGBA", (n, n), RED)
    d = ImageDraw.Draw(page)
    for r, colour in ((ring, "#ffffff"), (ring * 0.63, "#060607")):
        d.ellipse([n / 2 - r * n, n / 2 - r * n, n / 2 + r * n, n / 2 + r * n], fill=colour)
    if round_corners:
        m = Image.new("L", (n, n), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, n - 1, n - 1), 220, fill=255)
        page.putalpha(m)
    else:
        page = page.convert("RGB")
    page.resize((size, size), Image.LANCZOS).save(public / f"icons/{name}.png", optimize=True)


# The number is part of the name: an installed app only fetches an icon under a new name (apps/web/vite.config.ts).
REV = "-2"
icon("icon-192" + REV, 192, 0.36, True)
icon("icon-512" + REV, 512, 0.36, True)
icon("favicon-48" + REV, 48, 0.4, True)
icon("apple-touch-icon" + REV, 180, 0.36)
icon("maskable-512" + REV, 512, 0.31)
