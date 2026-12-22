"""The stiff parts, in rest position: four helmets, boots, belt.

    blender -b --python tools/key-art/parts.py -- OUT      writes OUT/parts.blend
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import bpy
import numpy as np
from mathutils import Vector

import stage
from body import body_field, joint
from sdf import Grid, other_side, smax, smin, solid

HEAD = Vector((0, -0.012, 1.772))  # middle of the head


def add(name, field, g, mat, smooth=3, sharp=0):
    ob = solid(name, field, g, MATS[mat], None, sharp)
    if smooth:
        stage.apply(ob, "SMOOTH", factor=0.5, iterations=smooth)
    return ob


def boots():
    a = joint("ankle")
    d = joint("toe") - a
    d.z = 0
    d.normalize()
    g = Grid((0.03, -0.25, -0.005), (0.30, 0.13, 0.30), 0.0028)
    u, w = (g.x - a.x) * d.x + (g.y - a.y) * d.y, (g.x - a.x) * -d.y + (g.y - a.y) * d.x  # along and across the foot
    wide = np.interp(u, [-0.09, -0.06, 0.02, 0.10, 0.16, 0.205], [0.026, 0.036, 0.038, 0.048, 0.044, 0.018])
    plan = smax(np.abs(w) - wide, np.abs(u - 0.057) - 0.146, 0.04)
    top = np.interp(u, [-0.09, -0.03, 0.04, 0.10, 0.16, 0.21], [0.125, 0.122, 0.108, 0.074, 0.060, 0.052])
    shaft = smax(np.sqrt((u + 0.014) ** 2 + w**2) - 0.0465, np.abs(g.z - 0.12) - 0.07, 0.012)
    upper = smax(smin(smax(plan, g.z - top, 0.05), shaft, 0.05), 0.022 - g.z, 0.004)
    sole = smax(plan - 0.006, np.abs(g.z - 0.018) - 0.018, 0.008)
    sole = smax(sole, 0.003 - np.abs(np.mod(u, 0.022) - 0.011) - np.maximum(0, g.z - 0.009) * 4, 0.002)
    for name, field, mat, smooth in (("boot", upper, "boot", 5), ("sole", sole, "sole", 0)):
        ob = add(name, field, g, mat, smooth, 35)
        twin = other_side(ob)
        ob.name, twin.name = f"{name}.L", f"{name}.R"


def helmets():
    g = Grid((-0.145, -0.215, 1.56), (0.145, 0.20, 2.02), 0.0022)
    x, y, z = g.x, g.y - HEAD.y, g.z - HEAD.z
    # An egg, narrower at the chin and fuller at the back of the skull.
    k = np.interp(z, [-0.17, -0.08, 0.0, 0.08, 0.17], [0.80, 0.93, 1, 1, 0.97])
    front = 0.158 * np.interp(z, [-0.17, -0.05, 0.05, 0.17], [0.93, 1, 0.985, 0.90])
    q = np.abs(x / (0.128 * k)) ** 2.25 + np.abs(y / np.where(y < 0, front, 0.158 * 0.93)) ** 2.25 + np.abs(z / 0.170) ** 2.3
    egg = ((q ** (1 / 2.27) - 1) * 0.128).astype(np.float32)
    opening = -(z + 0.122 - y * 0.30)
    shell = smax(smax(egg, opening, 0.012), -(egg + 0.014), 0.004)
    add("inner", smax(egg + 0.013, opening, 0.01), g, "ink")
    add("plain", shell, g, "paint")
    # One slit across the eyes.
    slit = smax(np.abs(z - 0.022 - np.abs(x) * 0.10) - 0.0135, y + 0.02, 0.004)
    add("slit", smax(shell, -smax(slit, -(egg + 0.03), 0), 0.004), g, "paint")
    # One big round lens.
    r = np.sqrt(x * x + (z - 0.016) ** 2)
    ahead = y + 0.02
    add("lens", smax(shell, -smax(smax(r - 0.074, ahead, 0.002), -(egg + 0.05), 0), 0.005), g, "paint")
    ring = smax(smax(np.abs(r - 0.0685) - 0.0048, ahead, 0), np.maximum(-0.135 - y, y + 0.10), 0.0015)
    add("lens-ring", ring, g, "sole", 1, 30)
    dome = np.sqrt(x * x + (z - 0.016) ** 2 + ((y + 0.085) * 1.15) ** 2) - 0.072
    dome = smax(smax(dome, r - 0.0655, 0.001), ahead, 0)
    add("lens-glass", smax(dome, -(dome + 0.006), 0), g, "glass")
    # A leaf hat over a black head.
    add("cone-head", smax(egg, opening, 0.012), g, "ink")
    g = Grid((-0.31, -0.33, 1.70), (0.31, 0.31, 2.06), 0.0034)
    r = np.sqrt(g.x**2 + (g.y - HEAD.y) ** 2)
    slope = g.z - HEAD.z - 0.222 + np.sqrt(r * r + 0.0004) * 0.56
    add("cone", smax(np.abs(slope) * 0.87 - 0.004, r - 0.285, 0.004), g, "paint", 5)


def belt():
    g = Grid((-0.22, -0.2, 1.03), (0.22, 0.2, 1.14), 0.003)
    f = body_field(g)
    add("belt", smax(smax(f - 0.017, 0.004 - f, 0), np.abs(g.z - 1.092) - 0.021, 0.004), g, "sole", 0, 35)


if __name__ == "__main__":
    out = pathlib.Path(sys.argv[sys.argv.index("--") + 1]).resolve()
    stage.reset()
    MATS = {k: bpy.data.materials.new(k) for k in ("boot", "sole", "paint", "ink", "glass")}
    boots()
    helmets()
    belt()
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "parts.blend"), compress=True)
