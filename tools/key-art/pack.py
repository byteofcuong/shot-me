"""Turns the renders into the files the app serves. python tools/key-art/pack.py OUT (needs Pillow)"""
import pathlib
import sys

from PIL import Image, ImageDraw

pics = pathlib.Path(sys.argv[1]) / "pics"
public = pathlib.Path(__file__).parents[2] / "apps/web/public"
GREY = "#b4b8c0"  # --grey in styles.css

for name in ("cone", "plain", "slit", "lens"):
    for team in ("red", "blue"):
        for tail, size in (("", (480, 600)), ("-face", (112, 112))):
            im = Image.open(pics / f"{name}-{team}{tail}.png").convert("RGBA")
            im.resize(size, Image.LANCZOS).save(public / f"art/{name}-{team}{tail}.webp", quality=84, method=6)

# App icons: the red leaf hat on grey.
hat = Image.open(pics / "cone-red-face.png").convert("RGBA")


def icon(name, size, scale, round_corners=False):
    n = 1024
    page = Image.new("RGBA", (n, n), GREY)
    w = round(n * scale)
    page.alpha_composite(hat.resize((w, w), Image.LANCZOS), ((n - w) // 2, n - w))
    if round_corners:
        m = Image.new("L", (n, n), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, n - 1, n - 1), 220, fill=255)
        page.putalpha(m)
    else:
        page = page.convert("RGB")
    page.resize((size, size), Image.LANCZOS).save(public / f"icons/{name}.png", optimize=True)


icon("icon-192", 192, 0.96, True)
icon("icon-512", 512, 0.96, True)
icon("favicon-48", 48, 1, True)
icon("apple-touch-icon", 180, 0.96)
icon("maskable-512", 512, 0.8)
