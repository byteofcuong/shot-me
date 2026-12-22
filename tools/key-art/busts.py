"""One portrait per mask and team. blender -b --python tools/key-art/busts.py -- FIGURES_DIR OUT_DIR WIDTH SAMPLES"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
sys.dont_write_bytecode = True
import bpy

import stage as S
from figure import load

figures, out, width, samples = sys.argv[sys.argv.index("--") + 1 :][:4]
RIM = {"red": ("#ff2438", "#ff7a2a"), "blue": ("#1790ff", "#38e0ff")}
# The masks wear their team: warm for red, cold for blue.
PAINT = {
    "red": {"tiger": "#ff5a12", "buffalo": "#d3142f", "falcon": "#ffab14", "dragon": "#ff2f63"},
    "blue": {"tiger": "#4fd0ff", "buffalo": "#4a55ff", "falcon": "#1590ff", "dragon": "#0fcfae"},
}
for kind in ("tiger", "buffalo", "falcon", "dragon"):
    for team, (rim, top) in RIM.items():
        S.reset()
        load(figures, kind, turn=16 if team == "red" else -16)
        for m in bpy.data.materials:
            if m.name.startswith("paint"):
                m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = S.rgb(PAINT[team][kind])
        S.light((-1.2 if team == "blue" else 1.2, -2.4, 2.5), (0, 0, 1.6), "#fff2e2", 70, 0.6)
        S.light((1.7, 1.0, 1.9), (0, 0, 1.55), rim, 330, 0.6)
        S.light((-1.7, 1.0, 1.9), (0, 0, 1.55), rim, 330, 0.6)
        S.light((0, 1.6, 3.0), (0, 0, 1.6), top, 180, 0.8)
        wide = kind == "buffalo"
        S.camera((0, -2.6, 1.62), (0, 0, 1.735 if wide else 1.665), 98 if wide else 112)
        S.render(str(pathlib.Path(out).resolve() / f"{kind}-{team}.png"), int(width), int(width), int(samples), world="#4a3a7a", world_power=0.6)

# The app icon: the tiger, face on.
S.reset()
load(figures, "tiger")
S.light((-1.3, -2.4, 2.4), (0, 0, 1.6), "#fff2e2", 80, 0.6)
S.light((1.7, 0.9, 1.9), (0, 0, 1.6), "#ff2f9a", 330, 0.6)
S.light((-1.7, 0.9, 1.9), (0, 0, 1.6), "#8a4bff", 330, 0.6)
for ob in bpy.data.objects:
    if ob.parent is None and ob.type == "EMPTY":
        for child in ob.children:
            child.hide_render = not child.name.startswith(("tiger", "hood", "scarf"))
        for gun in [c for c in ob.children if c.name.startswith("gun")]:
            for part in gun.children_recursive:
                part.hide_render = True
S.camera((0, -2.6, 1.6), (0, 0, 1.625), 200)
S.render(str(pathlib.Path(out).resolve() / "icon.png"), 1024, 1024, 96, world="#4a3a7a", world_power=0.6)
