"""A hooded player in folded-paper armour, aiming one of the game's guns. Faces -Y; the head sits at z = 1.62."""
import math
import pathlib

import bpy
from mathutils import Euler, Matrix, Vector

import masks
import stage

HEAD = Vector((0, -0.02, 1.62))


def _own(ob, root):
    ob.parent = root
    return ob


def _plate(name, pts, depth, mat, loc, rot=(0, 0, 0)):
    """Bevelled slab, drawn in the front view (x, z), `depth` thick along y."""
    import bmesh

    bm = bmesh.new()
    vs = [bm.verts.new((x, 0, z)) for x, z in pts]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, depth, 0), verts=[v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location, ob.rotation_euler = loc, [math.radians(a) for a in rot]
    ob.data.materials.append(mat)
    bv = ob.modifiers.new("b", "BEVEL")
    bv.width, bv.segments = 0.006, 1
    return ob


def rect(w, h, cut=0.02):
    a, b = w / 2, h / 2
    return [(-a + cut, -b), (a - cut, -b), (a, -b + cut), (a, b - cut), (a - cut, b), (-a + cut, b), (-a, b - cut), (-a, -b + cut)]


def figure(kind, guns, paint, trim, gun, eye="#ffe27a", head=(0, 0, 0), aim=(0.05, -0.2, -0.27), aim_rot=(0, 0, 0), glow=14):
    """`aim`: where the gun's trigger sits relative to the head; `aim_rot`: pitch, roll, yaw of the gun in degrees."""
    M = dict(
        paint=stage.principled("paint", paint, 0.4, coat=0.35),
        dark=stage.principled("ink", "#0c0a12", 0.5),
        pale=stage.principled("pale", "#f2ead8", 0.55),
        glow=stage.principled("glow", eye, 0.4, glow=glow),
        cloth=stage.principled("cloth", "#2f2a42", 0.78),
        plate=stage.principled("plate", "#4a4560", 0.45, coat=0.2),
        trim=stage.principled("trim", trim, 0.4, glow=3.5),
    )
    root = bpy.data.objects.new(kind, None)
    bpy.context.scene.collection.objects.link(root)

    mask = _own(masks.MASKS[kind](M), root)
    mask.location, mask.rotation_euler = HEAD, [math.radians(a) for a in head]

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

    # Jacket: torso, shoulders and sleeves melted together.
    c = masks.Clay()
    c.ball((0, 0.05, 1.28), (0.205, 0.135, 0.2), mirror=False)
    c.ball((0, 0.05, 1.04), (0.18, 0.125, 0.2), mirror=False)
    c.ball((0, 0.05, 0.86), (0.205, 0.145, 0.2), mirror=False)
    c.ball((0, 0.05, 0.72), (0.225, 0.16, 0.2), mirror=False)
    c.ball((0, 0.04, 1.44), (0.15, 0.1, 0.075), mirror=False)
    c.ball((0.17, 0.04, 1.39), (0.09, 0.09, 0.085))
    for shoulder, elbow, wrist in ((Vector((-0.215, 0.035, 1.37)), r_elbow, r_wrist), (Vector((0.215, 0.035, 1.37)), l_elbow, l_wrist)):
        c.horn([shoulder, (shoulder + elbow) / 2 + Vector((0, 0.01, -0.012)), elbow], 0.084, 0.07, 14, mirror=False)
        c.horn([elbow, (elbow + wrist) / 2, wrist], 0.068, 0.046, 10, mirror=False)
    body = _own(c.fold("jacket", 1150, 0.009), root)
    body.data.materials.append(M["cloth"])

    # Hood: melted lumps with the face cut out.
    c = masks.Clay()
    c.ball((0, 0.075, 1.645), (0.142, 0.155, 0.165), mirror=False)
    c.ball((0, 0.12, 1.76), (0.07, 0.1, 0.06), (30, 0, 0), mirror=False)
    c.ball((0, 0.08, 1.5), (0.155, 0.13, 0.08), mirror=False)
    c.ball((0.09, 0.0, 1.47), (0.075, 0.07, 0.05))
    hood = _own(c.fold("hood", 460, 0.007), root)
    hood.data.materials.append(M["cloth"])
    cut = masks.Clay()
    cut.ball((0, -0.09, 1.63), (0.118, 0.17, 0.14), mirror=False)
    cutter = cut.fold("cut", 220, 0.009)
    cutter.parent = root
    cutter.hide_render = True
    bo = hood.modifiers.new("face", "BOOLEAN")
    bo.object, bo.operation, bo.solver = cutter, "DIFFERENCE", "EXACT"

    # Scarf: two folded rolls around the neck.
    c = masks.Clay()
    for z, r, t in ((1.475, 0.125, 0.034), (1.435, 0.15, 0.036)):
        for i in range(26):
            a = i / 26 * math.tau
            c.ball((math.cos(a) * r, 0.03 + math.sin(a) * r * 0.82, z + math.sin(a) * 0.022 + math.sin(a * 5) * 0.006), (t, t, t * 0.8), mirror=False)
    scarf = _own(c.fold("scarf", 520, 0.007), root)
    scarf.data.materials.append(M["paint"])

    # Folded armour.
    for s in (-1, 1):
        for i, (w, h) in enumerate(((0.15, 0.09), (0.135, 0.075), (0.115, 0.06))):
            p = _plate("pauldron", rect(w, h, 0.025), 0.016, M["paint"] if i < 2 else M["plate"], (s * (0.232 + i * 0.02), -0.035 - i * 0.004, 1.415 - i * 0.056), (-24 + i * 9, s * (26 + i * 10), s * 34))
            _own(p, root)
    _own(_plate("chest", [(-0.125, -0.12), (0.125, -0.12), (0.145, 0.0), (0.1, 0.1), (-0.1, 0.1), (-0.145, 0.0)], 0.03, M["plate"], (0, -0.115, 1.27), (-6, 0, 0)), root)
    _own(_plate("mark", [(-0.055, 0.03), (0.0, -0.002), (0.055, 0.03), (0.055, 0.012), (0.0, -0.02), (-0.055, 0.012)], 0.008, M["trim"], (0, -0.124, 1.3), (-6, 0, 0)), root)
    for x in (-0.085, 0.0, 0.085):
        _own(_plate("pouch", rect(0.074, 0.12, 0.012), 0.035, M["cloth"], (x, -0.125, 1.07)), root)
        _own(_plate("flap", rect(0.078, 0.042, 0.01), 0.04, M["plate"], (x, -0.13, 1.118)), root)
    return root


CAST = {
    "tiger": dict(paint="#ff5a12", trim="#ffb020", gun="heavy-rifle", head=(8, 0, 4), aim=(-0.1, -0.3, -0.2), aim_rot=(7, 0, -5)),
    "falcon": dict(paint="#1590ff", trim="#5fd8ff", gun="marksman", eye="#aef0ff", head=(6, 0, -6), aim=(-0.06, -0.2, -0.24), aim_rot=(3, 0, -4)),
    "dragon": dict(paint="#10b873", trim="#63ffb0", gun="auto-shotgun", eye="#e6ff9a", head=(6, 0, 4), aim=(-0.02, -0.2, -0.26), aim_rot=(2, 0, 6)),
    "buffalo": dict(paint="#6b4cff", trim="#c79bff", gun="lmg", eye="#ffd0f4", head=(20, 0, -3), aim=(-0.17, -0.22, -0.4), aim_rot=(-10, 0, -9)),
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
