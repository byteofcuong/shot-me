"""A player in plate armour and an animal war helmet, aiming one of the game's guns. Faces -Y; the head sits at z = 1.62."""
import math
import os
import pathlib
import random

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

import stage
from helmets import HELMETS
from sdf import Grid, blade, frame, front, horn, hull, other_side, plate, shard, side, smax, solid

HEAD = Vector((0, -0.02, 1.62))


VOX = float(os.environ.get("VOX", 0.0012)) * 2


def _own(ob, root):
    ob.parent = root
    return ob


def _limb(name, a, b, r0, r1, M, root, out):
    """A sleeve from `a` to `b` with an armour shell on the side that faces `out`."""
    a, b = Vector(a), Vector(b)
    horn(name, [a, (a + b) / 2, b], r0, r1, M["cloth"], root, 10, 8, 1.0, mirror=False)
    m = frame(a, b, out)
    n = (b - a).length
    for i, (u0, u1, g, mat) in enumerate(((0.1, 0.62, 1.3, "sleek"), (0.56, 0.98, 1.16, "paint" if name == "forearm" else "sleek"))):
        p = []
        for u, k in ((u0, 0.86), (u0 + 0.06, 1.0), (u1 - 0.1, 0.98), (u1, 0.8)):
            r = (r0 + (r1 - r0) * u) * g * k
            p += [(u * n, v * r, w * r) for v, w in ((-1.0, -0.25), (-0.86, 0.5), (-0.32, 1.02), (0.32, 1.02), (0.86, 0.5), (1.0, -0.25))]
        shard(name + "-plate", p, M[mat], root, m, 0.004)
    return m, n


def _torso(M, root):
    g = Grid((-0.25, -0.24, 1.08), (0.25, 0.22, 1.6), VOX)
    chest = hull(g, [
        (0.1, -0.05, 1.475), (0.175, -0.03, 1.44), (0.2, -0.075, 1.36), (0.185, -0.085, 1.26), (0.075, -0.135, 1.39), (0.07, -0.15, 1.29), (0.0, -0.135, 1.4),
        (0.13, -0.095, 1.13), (0.05, -0.115, 1.13), (0.17, 0.11, 1.43), (0.2, 0.13, 1.3), (0.13, 0.11, 1.12), (0.06, 0.15, 1.4), (0.05, 0.16, 1.28),
    ], 0.02)
    solid("chest", chest, g, M["shell"], root)
    fwd = g.y + 0.0
    pec = front(g, [(0.017, 1.4), (0.055, 1.445), (0.15, 1.46), (0.21, 1.4), (0.21, 1.31), (0.165, 1.262), (0.06, 1.245), (0.017, 1.29)])
    f = plate(chest, 0.004, 0.018, smax(pec, fwd, 0), 0.005)
    for z in (1.345, 1.322):
        f = smax(f, -front(g, [(0.12, z), (0.25, z + 0.035), (0.25, z + 0.043), (0.12, z + 0.008)]), 0.001)
    solid("pec", f, g, M["shell"], root)
    solid("pec-edge", plate(chest, 0.0035, 0.0205, smax(np.abs(pec + 0.007) - 0.0026, smax(fwd, 1.37 - g.z, 0), 0), 0.0005), g, M["paint"], root)
    core = [(-0.01, 1.402), (0.011, 1.392), (0.011, 1.3), (-0.01, 1.282)]
    solid("core", plate(chest, 0.004, 0.008, smax(front(g, core), fwd, 0), 0.001), g, M["trim"], root)
    for i, (z, w) in enumerate(((1.232, 0.17), (1.192, 0.155), (1.152, 0.145))):
        r = front(g, [(-0.01, z - 0.022), (0.05, z - 0.02), (w, z - 0.002), (w, z + 0.026), (0.055, z + 0.014), (-0.01, z + 0.002)])
        solid("lame", plate(chest, 0.004, 0.011 - i * 0.002, smax(r, fwd, 0), 0.0025), g, M["silver"] if i == 1 else M["shell"], root)
    # Gorget: a steel collar that opens at the throat and rises behind the jaw.
    neck = hull(g, [(0.05, -0.115, 1.42), (0.12, -0.08, 1.42), (0.165, 0.03, 1.42), (0.12, 0.13, 1.42), (0.05, 0.15, 1.42), (0.05, -0.115, 1.56), (0.13, -0.07, 1.56), (0.168, 0.03, 1.56), (0.13, 0.14, 1.56), (0.05, 0.165, 1.56)], 0.012)
    top = side(g, [(-0.3, 1.38), (-0.3, 1.45), (-0.1, 1.462), (-0.03, 1.515), (0.05, 1.55), (0.3, 1.6), (0.3, 1.38)])
    f = plate(neck, -0.002, 0.012, smax(top, 1.41 - g.z, 0), 0.003)
    solid("gorget", smax(f, -front(g, [(-0.01, 1.35), (0.012, 1.4), (0.035, 1.5), (-0.01, 1.5)]), 0.001), g, M["silver"], root)
    horn("neck", [(0, 0.04, 1.38), (0, 0.035, 1.48), (0, 0.03, 1.6)], 0.085, 0.08, M["cloth"], root, 12, 6, 1.0, mirror=False)
    # Belly and belt.
    shard("belly", [(x, y, z) for z, w, d in ((1.16, 0.135, 0.1), (1.0, 0.145, 0.105), (0.7, 0.19, 0.12)) for x, y in ((w, -d * 0.4), (w * 0.6, -d), (w, 0.1), (w * 0.6, 0.15))], M["cloth"], root, None, 0.02, True)
    for i, z in enumerate((1.1, 1.05, 1.0)):
        shard("rib", [(x, y, z + dz) for dz in (-0.024, 0.024) for x, y in ((0.03, -0.138), (0.1, -0.118), (0.135, -0.07), (0.03, -0.1), (0.13, -0.05))], M["sleek"], root, None, 0.004, True)
    shard("belt", [(x, y, z) for z in (0.93, 0.965) for x, y in ((0.06, -0.13), (0.17, -0.09), (0.18, 0.05), (0.06, 0.16))], M["sleek"], root, None, 0.004, True)


def _cloak(M, root, seed):
    """A torn cloak, thrown back and to one side."""
    rnd = random.Random(seed)
    nu, nv = 70, 60
    rips = [rnd.uniform(0.62, 1.0) for _ in range(15)]
    vs, fs = [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            u, v = i / nu * 2 - 1, j / nv
            fold = math.sin(u * 13 + v * 2.2) * 0.022 + math.sin(u * 23 + 1) * 0.008
            x = u * (0.2 + 0.24 * v**0.7) + 0.07 * v**1.5
            y = 0.17 - 0.1 * u * u * (1 - v * 0.4) + 0.13 * v + fold * (0.3 + v)
            z = 1.5 - 0.07 * abs(u) ** 1.6 - 0.86 * v
            vs.append((x, y, z))
    for j in range(nv):
        for i in range(nu):
            u, v = (i + 0.5) / nu * (len(rips) - 1), (j + 0.5) / nv
            k = int(u)
            tip = rips[k] - abs(u - k - 0.5) * (0.5 if k % 2 else 0.28)
            if v < tip:
                a = j * (nu + 1) + i
                fs.append((a, a + 1, a + nu + 2, a + nu + 1))
    me = bpy.data.meshes.new("cloak")
    me.from_pydata(vs, [], fs)
    me.shade_smooth()
    ob = bpy.data.objects.new("cloak", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(M["cloak"])
    ob.modifiers.new("t", "SOLIDIFY").thickness = 0.004
    _own(ob, root)


def _shoulders(kind, M, root):
    big = {"buffalo": 1.16, "dragon": 1.05}.get(kind, 1.0)
    g = Grid((0.1, -0.2, 1.2), (0.45, 0.24, 1.6), VOX)
    c = Vector((0.225, 0.03, 1.4))
    pts = [(0.125, -0.06, 1.475), (0.125, 0.12, 1.475), (0.2, -0.085, 1.505), (0.2, 0.145, 1.505), (0.29, -0.095, 1.48), (0.29, 0.155, 1.48), (0.345, -0.07, 1.42), (0.345, 0.13, 1.42), (0.36, -0.06, 1.3), (0.36, 0.12, 1.3), (0.27, -0.115, 1.38), (0.27, 0.17, 1.38), (0.25, -0.1, 1.28), (0.25, 0.15, 1.28), (0.16, -0.08, 1.36), (0.16, 0.14, 1.36)]
    base = hull(g, [c + (Vector(p) - c) * big for p in pts], 0.012, mirror=False)
    # Lames run from the neck down the arm, each one tucked under the last.
    t = (g.x - 0.125) * 0.66 + (1.505 - g.z) * 0.75 + np.abs(g.y - 0.03) * 0.22
    for i, (a, b, mat) in enumerate(((-0.1, 0.098, "paint"), (0.085, 0.15, "shell"), (0.138, 0.2, "paint"), (0.19, 0.245, "shell"))):
        f = plate(base, 0.012 - i * 0.004, 0.009, smax(t - b, a - t, 0), 0.003)
        ob = solid("pauldron", f, g, M[mat], root)
        other_side(ob)
        if i == 0:
            other_side(solid("edge", plate(base, 0.0135, 0.0095, np.abs(t - b + 0.014) - 0.0032, 0.0005), g, M["trim"], root))
    if kind == "tiger":
        for i, x in enumerate((0.2, 0.245, 0.29)):
            horn("claw", [(x, -0.03, 1.5 - i * 0.012), (x + 0.02, -0.055, 1.55 - i * 0.014), (x + 0.07, -0.045, 1.6 - i * 0.03)], 0.02, 0.001, M["silver"], root, 6, 18, 0.6)
    if kind == "buffalo":
        for x, y, z, l in ((0.23, 0.03, 1.52, 0.1), (0.31, 0.02, 1.49, 0.12), (0.37, 0.02, 1.42, 0.1)):
            d = (Vector((x, y - 0.05, z)) - Vector((0.18, 0.03, 1.34))).normalized()
            p = Vector((x, y, z))
            horn("stud", [p - d * 0.01, p + d * l * 0.5, p + d * l], 0.026, 0.001, M["silver"], root, 6, 6, 1.0)
    if kind == "falcon":
        for i, (x, z) in enumerate(((0.2, 1.51), (0.255, 1.51), (0.305, 1.485), (0.345, 1.44))):
            n = 0.19 - i * 0.012
            o = [(0, -0.02), (n * 0.4, -0.026), (n, 0.006), (n * 0.5, 0.02), (0, 0.018)]
            blade("quill", o, 0.007, M["paint" if i % 2 else "silver"], root, (x, 0.02, z), (x + 0.07 + i * 0.022, 0.13, z + 0.1 - i * 0.032), (0.3, -1, 0.3), bend=0.6)
    if kind == "dragon":
        for i, (x, z) in enumerate(((0.17, 1.51), (0.23, 1.515), (0.285, 1.495), (0.33, 1.455), (0.355, 1.395))):
            o = [(0, -0.024), (0.05, -0.02), (0.1, 0.006), (0.045, 0.016), (0, 0.024)]
            blade("ridge", o, 0.008, M["paint" if i % 2 else "silver"], root, (x, 0.0, z), (x + 0.035 + i * 0.013, 0.05, z + 0.085 - i * 0.016), (0.3, -1, 0.1))


def figure(kind, guns, paint, trim, gun, eye="#ff7a00", cloak="#3a0d12", head=(0, 0, 0), aim=(0.05, -0.2, -0.27), aim_rot=(0, 0, 0), glow=3.2):
    """`aim`: where the gun's trigger sits relative to the head; `aim_rot`: pitch, roll, yaw of the gun in degrees."""
    M = dict(
        paint=stage.armour("paint", paint, 0.45, 0.3, coat=0.5),
        shell=stage.armour("shell", "#1b1c25", 0.75, 0.34),
        silver=stage.armour("silver", "#7b8090", 0.95, 0.28),
        sleek=stage.armour("sleek", "#4a4e5c", 0.9, 0.3, worn=0.0),  # for plates with too few points to wear at the edges
        gold=stage.armour("gold", "#d99a2b", 1.0, 0.25),
        horn=stage.armour("horn", "#2a2725", 0.3, 0.36, "#c4b08c", 0.8),
        bone=stage.principled("bone", "#e8dcc0", 0.35),
        dark=stage.principled("ink", "#0c0a12", 0.5),
        glow=stage.principled("glow", eye, 0.4, glow=glow),
        cloth=stage.principled("cloth", "#17151f", 0.8, bump=(160, 0.25, (1, 1, 1))),
        trim=stage.principled("trim", trim, 0.4, glow=3),
        cloak=stage.principled("cloak", cloak, 0.85, bump=(120, 0.3, (1, 1, 1))),
    )
    root = bpy.data.objects.new(kind, None)
    bpy.context.scene.collection.objects.link(root)

    helmet = _own(HELMETS[kind](M), root)
    helmet.name = "helmet"
    helmet.location, helmet.rotation_euler, helmet.scale = HEAD + Vector((0, 0, 0.012)), [math.radians(a) for a in head], (1.22,) * 3
    # The eyes light up the face around them.
    for s in (-1, 1):
        lamp = bpy.data.lights.new("eye", "POINT")
        lamp.color, lamp.energy, lamp.shadow_soft_size = stage.rgb(eye)[:3], 0.55, 0.01
        lamp.specular_factor = 0.0
        ob = _own(bpy.data.objects.new("eye", lamp), helmet)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = (0.062 * s, -0.125, 0.034)

    # Gun, with the gloves that come with it.
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(pathlib.Path(guns) / f"{gun}.glb"))
    gm = Matrix.Translation(HEAD + Vector(aim)) @ Euler([math.radians(a) for a in aim_rot]).to_matrix().to_4x4() @ Matrix.Rotation(math.pi, 4, "Z")
    pivot = bpy.data.objects.new("gun", None)
    bpy.context.scene.collection.objects.link(pivot)
    _own(pivot, root)
    pivot.matrix_local = gm
    for ob in set(bpy.data.objects) - before - {pivot}:
        if ob.parent is None:
            ob.parent = pivot
        if ob.type == "MESH":
            for i, m in enumerate(ob.data.materials):
                key = m.name.split(".")[0] if m else ""
                if key == "sleeve":
                    ob.data.materials[i] = M["cloth"]
                elif key == "accent":
                    ob.data.materials[i] = M["paint"]
    on_gun = lambda x, v, u: gm @ Vector((x, u, v))
    grip = {"heavy-rifle": (-0.05, -0.014, 0.29, 0.006, 0.022), "lmg": (-0.06, -0.018, 0.28, 0.008, 0.032), "marksman": (-0.036, -0.014, 0.31, 0.012, 0.022), "auto-shotgun": (-0.046, -0.016, 0.33, 0.012, 0.026), "rifle": (-0.034, -0.014, 0.3, 0.012, 0.026)}[gun]
    gu, gv, su, sv, sr = grip
    r_elbow = on_gun(0.12, gv - 0.29, gu - 0.36)
    l_elbow = on_gun(-0.15, sv - sr - 0.22, su - 0.34)
    r_wrist, l_wrist = on_gun(0.036, gv - 0.12, gu - 0.135), on_gun(-0.054, sv - sr - 0.066, su - 0.11)

    # The bore: the game never shows its guns from this side.
    bpy.context.view_layer.update()
    tip, r = {"heavy-rifle": ((0, 0.018, 0.701), 0.0085), "lmg": ((0, 0.024, 0.7525), 0.013), "marksman": ((0, 0.018, 0.7255), 0.007), "auto-shotgun": ((0, 0.032, 0.5455), 0.0135), "rifle": ((0, 0.016, 0.5985), 0.008)}[gun]
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=0.002, vertices=24)
    bore = bpy.context.object
    bore.parent = pivot
    bore.location, bore.rotation_euler = (tip[0], tip[2], tip[1]), (math.pi / 2, 0, 0)
    bore.data.materials.append(M["dark"])

    _torso(M, root)
    _cloak(M, root, kind)
    _shoulders(kind, M, root)
    for s, elbow, wrist in ((-1, r_elbow, r_wrist), (1, l_elbow, l_wrist)):
        shoulder = Vector((0.225 * s, 0.035, 1.37))
        out = Vector((s, -0.7, 0.25))
        _limb("arm", shoulder, elbow, 0.074, 0.062, M, root, out)
        m, n = _limb("forearm", elbow, wrist, 0.064, 0.044, M, root, out)
        # Elbow cop with a spur.
        shard("cop", [(u, v, w) for u, v, w in ((-0.05, 0, 0.05), (0.05, 0, 0.055), (0, -0.055, 0.03), (0, 0.055, 0.03), (-0.03, -0.04, 0.066), (-0.03, 0.04, 0.066), (0.03, 0, 0.085), (-0.07, 0, 0.09))], M["sleek"], root, m, 0.004)
    return root


CAST = {
    "tiger": dict(paint="#ff4a0c", trim="#ffb020", gun="heavy-rifle", head=(8, 0, 4), aim=(-0.1, -0.3, -0.27), aim_rot=(7, 0, -5)),
    "falcon": dict(paint="#0a7dff", trim="#5fd8ff", gun="marksman", eye="#00b4ff", head=(6, 0, -6), aim=(-0.06, -0.24, -0.3), aim_rot=(3, 0, -4)),
    "dragon": dict(paint="#06a35c", trim="#63ffb0", gun="auto-shotgun", eye="#8dff00", head=(6, 0, 4), aim=(-0.02, -0.22, -0.32), aim_rot=(2, 0, 6)),
    "buffalo": dict(paint="#5a2cff", trim="#c79bff", gun="lmg", eye="#ff1040", head=(20, 0, -3), aim=(-0.17, -0.22, -0.4), aim_rot=(-10, 0, -9)),
}


def load(folder, kind, at=(0, 0, 0), turn=0.0, scale=1.0):
    """Brings in a figure saved by `build.py`."""
    with bpy.data.libraries.load(str(pathlib.Path(folder) / f"{kind}.blend")) as (src, dst):
        dst.objects = src.objects
    for ob in dst.objects:
        bpy.context.scene.collection.objects.link(ob)
        if ob.parent is None:
            root = ob
    root.location, root.rotation_euler, root.scale = at, (0, 0, math.radians(turn)), (scale,) * 3
    return root
