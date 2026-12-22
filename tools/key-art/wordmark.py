"""The name in liquid metal. blender -b --python tools/key-art/wordmark.py -- FONT.ttf OUT.png WIDTH SAMPLES [heat]

FONT.ttf is Chakra Petch 700 italic (SIL OFL), unpacked from @fontsource/chakra-petch with fontTools.
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
sys.dont_write_bytecode = True
import bpy

import stage as S

font, out, width, samples = sys.argv[sys.argv.index("--") + 1 :][:4]
S.reset()
face = bpy.data.fonts.load(font)
metal = S.mirror("gold", "#ffc21a", ("#ff8a00", "#ff2a4d", "#b01cff", "#3a1cff"), 0.12, 0.42)


def letter(ch, x, y, tilt, size=1.0):
    # The skin of a letter can cross itself where strokes meet, and then the remesh throws it away: try a slightly different swelling.
    for off in (-0.026, -0.03, -0.022, -0.034, -0.018, -0.038):
        c = bpy.data.curves.new(ch, "FONT")
        c.body, c.font, c.size = ch, face, size
        c.extrude, c.bevel_depth, c.bevel_resolution, c.resolution_u = 0.05 * size, 0.036 * size, 10, 24
        c.offset = off * size
        ob = bpy.data.objects.new(ch, c)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        bpy.ops.object.convert(target="MESH")
        ob = bpy.context.object
        area = sum(p.area for p in ob.data.polygons)
        # Melt the corners together so that light runs over them.
        weld, remesh, soft = (ob.modifiers.new(*m) for m in (("w", "WELD"), ("r", "REMESH"), ("s", "SMOOTH")))
        weld.merge_threshold = 0.0004
        remesh.mode, remesh.voxel_size = "VOXEL", 0.007 * size
        soft.factor, soft.iterations = 0.5, 14
        for m in ("w", "r", "s"):
            bpy.ops.object.modifier_apply(modifier=m)
        kept = sum(p.area for p in ob.data.polygons) / area
        print("LETTER", ch, off, round(kept, 2))
        if 0.75 < kept < 1.25:
            break
        bpy.data.objects.remove(ob)
    else:
        raise SystemExit(f"could not melt {ch}")
    ob.data.materials.clear()
    ob.data.materials.append(metal)
    ob.data.shade_smooth()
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
S.light((-0.6, 2.6, 2.2), (1, 0, 0), "#ffffff", 150, 1.2)
S.light((3.4, 0.6, 2.4), (1, 0, 0), "#ff6a2a", 90, 1.4)
S.light((-1.8, -1.2, 1.6), (1, 0, 0), "#ff1f7a", 110, 1.4)
S.light((1.0, -2.6, 1.4), (1, 0, 0), "#7a2cff", 90, 1.2)
S.light((1.0, 0.4, 5.5), (1, 0, 0), "#fff2d0", 90, 3.4)
S.camera((x / 2, 0.1, 6), (x / 2, 0.1, 0), 36 * 6 / (x + 0.4))
w = int(width)
size = (w, int(w * 0.62), int(samples))
if sys.argv[-1] == "heat":
    S.WARMTH.update(gold=(0.62, 0.34))
    S.thermal()
    S.render(out, *size, view="Standard", look="None", world_power=0)
else:
    S.render(out, *size, view="Standard", look="None", world="#ffc0a0", world_power=0.75)
