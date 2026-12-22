"""Renders the gun pictures in public/weapons from the 3D models (src/fx/weaponModels.ts).

Run it again when a gun model changes. Needs `pip install playwright`, Edge or Chrome, and the dev server (`pnpm dev:web`):

    python apps/web/scripts/make-weapon-images.py
"""
import base64
import pathlib
import sys

from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
out = pathlib.Path(__file__).resolve().parent.parent / "public" / "weapons"
out.mkdir(exist_ok=True)

with sync_playwright() as p:
    # The browser already on the machine: Playwright's own build need not be downloaded.
    channel = "msedge" if sys.platform == "win32" else "chrome"
    browser = p.chromium.launch(channel=channel, args=["--enable-unsafe-swiftshader"])
    page = browser.new_page()
    page.goto(url)
    pictures = page.evaluate("async () => (await import('/src/fx/weaponPictures.ts')).renderPictures()")
    browser.close()

for name, data in pictures.items():
    raw = base64.b64decode(data.split(",", 1)[1])
    (out / f"{name}.webp").write_bytes(raw)
    print(f"wrote {name}.webp {len(raw) // 1024} KB")
