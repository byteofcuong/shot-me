"""The name in folded paper. blender -b --python tools/key-art/wordmark.py -- FONT.ttf OUT.png WIDTH SAMPLES [heat]

FONT.ttf is Chakra Petch 700 italic (SIL OFL), unpacked from @fontsource/chakra-petch with fontTools.
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
sys.dont_write_bytecode = True
import bpy

import stage as S

font, out, width, samples = sys.argv[sys.argv.index("--") + 1 :][:4]
S.reset()
face = bpy.data.fonts.load(font)
paper = S.principled("paper", "#ffcf2e", 0.45)
edge = S.principled("edge", "#e0211c", 0.5)


def letter(ch, x, y, tilt, size=1.0):
    c = bpy.data.curves.new(ch, "FONT")
    c.body, c.font, c.size = ch, face, size
    c.extrude, c.bevel_depth, c.bevel_resolution, c.resolution_u = 0.07 * size, 0.0, 0, 2
    ob = bpy.data.objects.new(ch, c)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.object
    # Fold it: a coarse triangle skin whose front points are pushed in and out.
    remesh = ob.modifiers.new("r", "REMESH")
    remesh.mode, remesh.octree_depth, remesh.use_remove_disconnected = "SHARP", 6, False
    dec = ob.modifiers.new("d", "DECIMATE")
    dec.ratio = 0.05
    for m in ("r", "d"):
        bpy.ops.object.modifier_apply(modifier=m)
    rnd = random.Random(ord(ch))
    for v in ob.data.vertices:
        if v.co.z > 0.03 * size:
            v.co.z += rnd.uniform(-0.03, 0.05) * size
    ob.data.materials.append(paper)
    ob.data.materials.append(edge)
    for p in ob.data.polygons:
        p.use_smooth = False
        p.material_index = 0 if p.normal.z > 0.12 else 1
    w = max(v.co.x for v in ob.data.vertices)
    ob.location = (x, y, 0)
    ob.rotation_euler = (math.radians(tilt), math.radians(-tilt * 0.7), 0)
    ob.select_set(False)
    return w


x = 0.0
for ch, tilt in (("S", 5), ("h", -4), ("o", 4), ("t", -5)):
    x += letter(ch, x, 0, tilt) - 0.005
mx = x - 0.53
for ch, tilt in (("M", -4), ("e", 5)):
    mx += letter(ch, mx, -0.25, tilt, 0.58) - 0.005
S.light((-1.2, 1.8, 2.6), (1, 0, 0), "#fff6e0", 150, 0.8)
S.light((2.8, -1.2, 1.2), (1, 0, 0), "#ff8a3a", 40, 0.8)
S.light((-1.2, -1.4, 1.0), (1, 0, 0), "#ff5a1c", 70, 0.8)
S.camera((x / 2, 0.1, 6), (x / 2, 0.1, 0), 36 * 6 / (x + 0.4))
w = int(width)
size = (w, int(w * 0.62), int(samples))
if sys.argv[-1] == "heat":
    S.WARMTH.update(paper=(0.8, 0.14), edge=(0.42, 0.2))
    S.thermal()
    S.render(out, *size, view="Standard", look="None", world_power=0)
else:
    S.render(out, *size, view="Standard", look="None", world="#7a4a6a", world_power=0.6)
