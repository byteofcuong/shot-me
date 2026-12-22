"""Writes the game's own 3D guns as .glb for the Blender scenes. Needs the dev server and `pip install playwright`.

    python tools/key-art/export_guns.py OUT_DIR
"""
import base64
import pathlib
import sys

from playwright.sync_api import sync_playwright

out = pathlib.Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
JS = """async (ids) => {
  const { buildGun, gunMaterials } = await import('/src/fx/weaponModels.ts');
  const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
  const res = {};
  for (const id of ids) {
    const m = gunMaterials(id, 0x222222);
    for (const [k, v] of Object.entries(m)) { v.name = k; v.roughnessMap = null; }
    const g = buildGun(id, m);
    const buf = await new GLTFExporter().parseAsync(g.root, { binary: true });
    let s = ''; const b = new Uint8Array(buf);
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    res[id] = btoa(s);
  }
  return res;
}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge" if sys.platform == "win32" else "chrome", args=["--enable-unsafe-swiftshader"])
    page = b.new_page()
    page.goto("http://localhost:5173")
    for name, data in page.evaluate(JS, ["heavy-rifle", "lmg", "marksman", "auto-shotgun", "rifle", "pistol"]).items():
        (out / f"{name}.glb").write_bytes(base64.b64decode(data))
        print(name, len(data) * 3 // 4096, "KB")
    b.close()
