"""A player in a down jacket and an animal street helmet, aiming one of the game's guns. Faces -Y; the head sits at z = 1.62."""
import math
import os
import pathlib

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

import stage
from helmets import HELMETS
from sdf import Grid, _object, horn, plate, shard, smax, smin, solid

HEAD = Vector((0, -0.02, 1.62))


VOX = float(os.environ.get("VOX", 0.0012)) * 2


def _own(ob, root):
    ob.parent = root
    return ob


def _puff(t, width):
    """Quilting: 0 at the seams, 1 in the middle of each roll."""
    return np.abs(np.sin(np.pi * t / width)) ** 0.45


def _sleeve(name, pts, r0, r1, mat, root, roll=0.08, side_=1):
    """A down sleeve through points, pinched at every seam."""
    pts = [Vector(p) for p in pts]
    length = sum((b - a).length for a, b in zip(pts, pts[1:]))
    n, sides = 110, 40

    def at(t):
        t *= len(pts) - 1
        k = min(int(t), len(pts) - 2)
        f = t - k
        p0, p1, p2, p3 = pts[max(k - 1, 0)], pts[k], pts[k + 1], pts[min(k + 2, len(pts) - 1)]
        return 0.5 * ((2 * p1) + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f**3)

    vs, fs = [], []
    up = Vector((0, -1, 0.3))
    for i in range(n + 1):
        t = i / n
        c, d = at(t), (at(min(1, t + 0.01)) - at(max(0, t - 0.01))).normalized()
        up = (up - d * up.dot(d)).normalized()
        b = d.cross(up)
        for k in range(sides):
            q = k / sides * math.tau
            v = up * math.cos(q) + b * math.sin(q)
            # Down sinks to the lower side, and no two rolls are alike.
            wob = math.sin(q * 3 + i * 0.21 * side_) * 0.004 + math.sin(q * 5 - i * 0.13) * 0.002
            sag = 1 + 0.12 * max(0, -v.z)
            r = (r0 + (r1 - r0) * t - 0.01 + 0.018 * float(_puff(t * length + 0.008 * math.cos(q), roll)) + wob) * sag
            vs.append(c + v * r)
    for i in range(n):
        for k in range(sides):
            a, b_ = i * sides + k, i * sides + (k + 1) % sides
            fs.append((a, b_, b_ + sides, a + sides))
    fs += [tuple(range(sides)), tuple(range(n * sides, (n + 1) * sides))]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in vs], [], fs)
    me.validate()
    return _object(name, me, mat, root, 0)


def _jacket(kind, M, root):
    """A cropped down jacket with a high collar, a strap across it and a small bag on the chest."""
    g = Grid((-0.33, -0.27, 0.84), (0.33, 0.28, 1.62), VOX * 1.1)
    zs = [0.84, 0.95, 1.1, 1.25, 1.36, 1.43, 1.48, 1.53, 1.62]
    rx = np.interp(g.z, zs, [0.2, 0.222, 0.24, 0.258, 0.262, 0.24, 0.175, 0.115, 0.1])
    ry = np.interp(g.z, zs, [0.155, 0.175, 0.182, 0.18, 0.165, 0.145, 0.12, 0.1, 0.09])
    cy = 0.04
    q = (np.abs(g.x / rx) ** 2.3 + np.abs((g.y - cy) / ry) ** 2.3) ** (1 / 2.3)
    body = ((q - 1) * np.minimum(rx, ry)).astype(np.float32)
    body = smax(body, 0.87 - g.z, 0.03)
    # The strap and the zip press the down flat.
    strap = g.x * 0.72 + (g.z - 1.24) * 0.69
    flat = np.clip((np.abs(strap) - 0.022) / 0.03, 0, 1) * np.clip((g.ax - 0.006 + np.clip((g.y - 0.0) * 9, 0, 1)) / 0.022, 0.15, 1)
    roll = _puff(g.z + 0.1 * np.minimum(g.ax, 0.2) ** 2 * 4 + 0.006 * np.sin(g.x * 31) - 0.02, 0.094)
    puffy = body + 0.01 - 0.021 * roll * flat - 0.0016 * np.sin(g.x * 47 + g.z * 60) * roll
    f = smax(puffy, g.z - 1.49, 0.02)
    solid("jacket", f, g, M["down"], root, 0)
    solid("zip", smax(smax(body - 0.004, g.ax - 0.0045, 0), smax(g.y, g.z - 1.47, 0), 0.001), g, M["chrome"], root, 40)
    s = smax(np.abs(strap) - 0.019, g.z - 1.5, 0)
    solid("strap", plate(body, -0.001, 0.0045, s, 0.001), g, M["rubber"], root, 40)
    solid("strap-line", plate(body, 0.003, 0.0014, np.abs(strap) - 0.0032, 0.0003), g, M["trim"], root, 40)
    # Hem.
    solid("hem", plate(body, -0.012, 0.016, np.abs(g.z - 0.885) - 0.02, 0.006), g, M["rubber"], root, 40)
    # Collar: two fat rolls the chin sinks into.
    a = np.sqrt((g.x / 1.0) ** 2 + ((g.y - 0.035) / 0.92) ** 2)
    tilt = g.z + g.y * 0.16
    c = None
    for z, r, t in ((1.452, 0.152, 0.042), (1.512, 0.146, 0.034)):
        d = np.sqrt((a - r) ** 2 + ((tilt - z) * 1.12) ** 2) - t - 0.0025 * np.sin(np.arctan2(g.x, g.y) * 9 + z * 40)
        c = d if c is None else smin(c, d, 0.008)
    c = smax(c, 0.004 - g.ax - np.clip((g.y + 0.02) * 5, 0, 1), 0.006)
    solid("collar", c, g, M["down"], root, 0)
    solid("lining", smax(smax(a - 0.135, tilt - 1.525, 0.01), 1.4 - g.z, 0), g, M["cloth"], root, 0)
    # Chest bag, buckle and a woven label.
    at = Matrix.Translation((-0.012, -0.162, 1.205)) @ Euler((math.radians(4), math.radians(-43.8), 0)).to_matrix().to_4x4()
    box = lambda w, h, d, y=0.0, z=0.0, x=0.0: [(x + sx * w, y + sy * d, z + sz * h) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    shard("bag", box(0.062, 0.04, 0.02), M["rubber"], root, at, 0.009)
    shard("flap", box(0.064, 0.018, 0.006, -0.02, 0.022), M["cloth"], root, at, 0.004)
    shard("label", box(0.017, 0.0055, 0.002, -0.0275, 0.018, 0.03), M["trim"], root, at, 0.001)
    shard("clip", box(0.012, 0.012, 0.004, -0.026, 0.008, -0.026), M["chrome"], root, at, 0.002)
    # Trousers.
    shard("hips", [(x, y, z) for z, w, d in ((0.9, 0.18, 0.13), (0.6, 0.2, 0.14)) for x, y in ((w, 0.0), (w * 0.6, -d + 0.03), (w, 0.08), (w * 0.6, 0.17))], M["cloth"], root, None, 0.03, True)


def figure(kind, guns, paint, trim, gun, eye="#ff7a00", head=(0, 0, 0), aim=(0.05, -0.2, -0.27), aim_rot=(0, 0, 0), glow=2.6):
    """`aim`: where the gun's trigger sits relative to the head; `aim_rot`: pitch, roll, yaw of the gun in degrees."""
    M = dict(
        paint=stage.candy("paint", paint),
        black=stage.principled("black", "#0a0a0f", 0.18, coat=1.0),
        down=stage.nylon("down", "#0d0d13"),
        visor=stage.mirror("visor"),
        rubber=stage.principled("rubber", "#111017", 0.55),
        chrome=stage.principled("chrome", "#d6d8e6", 0.09, 1.0),
        satin=stage.principled("satin", "#b9bccd", 0.3, 1.0),
        dark=stage.principled("ink", "#0c0a12", 0.5),
        glow=stage.principled("glow", eye, 0.4, glow=glow),
        cloth=stage.principled("cloth", "#15131c", 0.85, bump=(160, 0.25, (1, 1, 1))),
        trim=stage.principled("trim", trim, 0.4, glow=2.4),
    )
    root = bpy.data.objects.new(kind, None)
    bpy.context.scene.collection.objects.link(root)

    helmet = _own(HELMETS[kind](M), root)
    helmet.name = "helmet"
    helmet.location, helmet.rotation_euler, helmet.scale = HEAD + Vector((0, 0, 0.02)), [math.radians(a) for a in head], (1.2,) * 3
    # The eyes light up the face around them.
    for s in (-1, 1):
        lamp = bpy.data.lights.new("eye", "POINT")
        lamp.color, lamp.energy, lamp.shadow_soft_size = stage.rgb(eye)[:3], 0.3, 0.01
        ob = _own(bpy.data.objects.new("eye", lamp), helmet)
        ob.visible_glossy = False
        bpy.context.scene.collection.objects.link(ob)
        ob.location = (0.06 * s, -0.15, 0.03)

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

    _jacket(kind, M, root)
    for s, elbow, wrist in ((-1, r_elbow, r_wrist), (1, l_elbow, l_wrist)):
        shoulder = Vector((0.228 * s, 0.04, 1.39))
        mid = (shoulder + elbow) / 2 + Vector((0.03 * s, 0, 0.012))
        end = elbow.lerp(wrist, 0.9)
        _sleeve("sleeve", [shoulder, mid, elbow, (elbow + end) / 2, end], 0.1, 0.064, M["down"], root, side_=s)
        horn("cuff", [elbow.lerp(wrist, 0.84), elbow.lerp(wrist, 1.02)], 0.05, 0.044, M["rubber"], root, 24, 3, 1.0, mirror=False)
    return root


CAST = {
    "tiger": dict(paint="#ff4a0c", trim="#ffb020", gun="heavy-rifle", head=(8, 0, 4), aim=(-0.1, -0.3, -0.27), aim_rot=(7, 0, -5)),
    "falcon": dict(paint="#0a7dff", trim="#5fd8ff", gun="marksman", eye="#00b4ff", head=(6, 0, -6), aim=(-0.06, -0.24, -0.3), aim_rot=(3, 0, -4)),
    "dragon": dict(paint="#06a35c", trim="#63ffb0", gun="auto-shotgun", eye="#8dff00", head=(6, 0, 4), aim=(-0.02, -0.22, -0.32), aim_rot=(2, 0, 6)),
    "buffalo": dict(paint="#5a2cff", trim="#c79bff", gun="lmg", eye="#ff1040", head=(12, 0, -3), aim=(-0.17, -0.22, -0.4), aim_rot=(-10, 0, -9)),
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
