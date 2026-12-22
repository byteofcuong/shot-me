"""Portraits. blender -b --python tools/key-art/busts.py -- FIGURES_DIR OUT_DIR WIDTH SAMPLES KIND [KIND ...]
KIND is a mask (both teams are rendered) or "icon"."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
sys.dont_write_bytecode = True
import bpy

import stage as S
from figure import load

figures, out, width, samples, *kinds = sys.argv[sys.argv.index("--") + 1 :]
out = pathlib.Path(out).resolve()
RIM = {"red": ("#ff1f36", "#ff7a2a"), "blue": ("#1277ff", "#30d8ff")}
CLOAK = {"red": "#4a0a14", "blue": "#0a1c4a"}
# The helmets wear their team: warm for red, cold for blue.
PAINT = {
    "red": {"tiger": "#ff4208", "buffalo": "#b00a1c", "falcon": "#ff9a08", "dragon": "#e8123f"},
    "blue": {"tiger": "#22a8e8", "buffalo": "#2a35e8", "falcon": "#0a6cf0", "dragon": "#04a890"},
}
FRAME = {"tiger": (1.63, 112), "buffalo": (1.71, 90), "falcon": (1.68, 95), "dragon": (1.735, 90)}  # where the camera looks, and its lens


def dress(paint, cloak):
    for m in bpy.data.materials:
        if m.name.startswith("paint"):
            S.recolour(m, paint)
        if m.name.startswith("cloak"):
            m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = S.rgb(cloak)


for kind in [k for k in kinds if k != "icon"]:
    for team, (rim, top) in RIM.items():
        S.reset()
        s = 1 if team == "red" else -1
        load(figures, kind, turn=16 * s)
        dress(PAINT[team][kind], CLOAK[team])
        S.light((1.5 * s, -2.0, 2.9), (0, 0, 1.6), "#fff4e6", 230, 0.4)
        S.light((-1.6 * s, -2.2, 1.2), (0, 0, 1.5), top, 22, 1.0)
        S.light((1.6, 1.1, 1.9), (0, 0, 1.55), rim, 300, 0.4)
        S.light((-1.6, 1.1, 1.9), (0, 0, 1.55), rim, 300, 0.4)
        S.light((0, 1.5, 3.0), (0, 0, 1.6), top, 90, 0.8)
        look, lens = FRAME[kind]
        S.camera((0, -2.6, 1.5), (0, 0, look), lens)
        S.render(str(out / f"{kind}-{team}.png"), int(width), int(width), int(samples), world="#3a2f66", world_power=0.7)

if "icon" in kinds:
    # The app icon: the tiger, face on.
    S.reset()
    load(figures, "tiger")
    dress("#ff4208", "#4a0a14")
    S.light((-1.3, -2.2, 2.7), (0, 0, 1.6), "#fff2e2", 130, 0.6)
    S.light((1.7, 0.9, 1.9), (0, 0, 1.6), "#ff2f9a", 380, 0.6)
    S.light((-1.7, 0.9, 1.9), (0, 0, 1.6), "#8a4bff", 380, 0.6)
    for ob in bpy.data.objects:
        if ob.parent is None and ob.type == "EMPTY":
            for child in ob.children:
                if not child.name.startswith("helmet"):
                    for part in (child, *child.children_recursive):
                        part.hide_render = True
    S.camera((0, -2.6, 1.6), (0, 0, 1.625), 200)
    S.render(str(out / "icon.png"), 1024, 1024, 96, world="#4a3a7a", world_power=0.7)
