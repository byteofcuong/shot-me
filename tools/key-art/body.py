"""The mannequin, its skeleton and the jumpsuit before it is draped. Faces -Y, 1.88 m tall.

    blender -b --python tools/key-art/body.py -- OUT      writes OUT/base.blend
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import bmesh
import bpy
import numpy as np
from mathutils import Vector

import stage
from sdf import Grid, smax, smin, solid

# Joints of the left side at rest, arms half raised.
JOINTS = dict(
    hip=(0.092, 0.0, 0.95), knee=(0.128, -0.012, 0.515), ankle=(0.150, 0.022, 0.10), toe=(0.172, -0.125, 0.035),
    shoulder=(0.192, 0.018, 1.475), elbow=(0.405, 0.035, 1.275), wrist=(0.585, -0.02, 1.085),
)  # fmt: skip


def joint(name, side=1):
    x, y, z = JOINTS[name]
    return Vector((x * side, y, z))


def cone(g, a, b, ra, rb):
    """Distance to a limb: a capsule from a to b that tapers from ra to rb. Mirrored."""
    a, b = Vector(a), Vector(b)
    d = b - a
    length = d.length
    d /= length
    px, py, pz = g.ax - a.x, g.y - a.y, g.z - a.z
    t = np.clip((px * d.x + py * d.y + pz * d.z) / length, 0, 1)
    return np.sqrt((px - d.x * length * t) ** 2 + (py - d.y * length * t) ** 2 + (pz - d.z * length * t) ** 2) - (ra + (rb - ra) * t)


def muscle(g, c, r):
    """An ellipsoid on both sides of the body."""
    k = np.sqrt(((g.ax - c[0]) / r[0]) ** 2 + ((g.y - c[1]) / r[1]) ** 2 + ((g.z - c[2]) / r[2]) ** 2)
    return (k - 1) * min(r)


def body_field(g):
    zs = [0.80, 0.86, 0.92, 0.98, 1.05, 1.13, 1.22, 1.32, 1.41, 1.48, 1.53, 1.57, 1.66]
    rx = np.interp(g.z, zs, [0.10, 0.146, 0.160, 0.158, 0.152, 0.148, 0.158, 0.176, 0.184, 0.152, 0.100, 0.066, 0.062])
    ry = np.interp(g.z, zs, [0.08, 0.105, 0.120, 0.116, 0.104, 0.096, 0.106, 0.120, 0.118, 0.095, 0.076, 0.066, 0.064])
    cy = np.interp(g.z, zs, [0.01, 0.012, 0.016, 0.012, 0.006, 0.002, 0.0, 0.004, 0.012, 0.022, 0.026, 0.024, 0.016])
    q = (np.abs(g.x / rx) ** 2.35 + np.abs((g.y - cy) / ry) ** 2.35) ** (1 / 2.35)
    f = smax(((q - 1) * np.minimum(rx, ry)).astype(np.float32), 0.84 - g.z, 0.04)
    hip, knee, ankle, shoulder, elbow, wrist = (joint(k) for k in ("hip", "knee", "ankle", "shoulder", "elbow", "wrist"))
    arm, fore = elbow - shoulder, wrist - elbow
    upper, lower = shoulder.lerp(elbow, 0.52), elbow.lerp(wrist, 0.28)
    for part, blend in (
        (muscle(g, (0.088, -0.066, 1.405), (0.098, 0.050, 0.066)), 0.09),  # chest
        (muscle(g, (0.118, 0.055, 1.33), (0.066, 0.075, 0.13)), 0.06),  # back
        (cone(g, (0.0, 0.03, 1.60), (0.150, 0.028, 1.50), 0.050, 0.040), 0.05),  # neck to shoulder
        (muscle(g, (0.080, 0.072, 0.93), (0.080, 0.062, 0.085)), 0.05),  # seat
        (cone(g, hip, knee, 0.092, 0.060), 0.05),
        (muscle(g, (0.118, -0.02, 0.74), (0.074, 0.078, 0.17)), 0.05),  # thigh
        (cone(g, knee, ankle, 0.056, 0.040), 0.03),
        (muscle(g, (0.136, 0.028, 0.36), (0.053, 0.060, 0.12)), 0.04),  # calf
        (cone(g, shoulder, elbow, 0.062, 0.044), 0.05),
        (muscle(g, (0.216, 0.016, 1.460), (0.072, 0.070, 0.086)), 0.045),  # shoulder cap
        (cone(g, upper - arm * 0.12, upper + arm * 0.12, 0.051, 0.049), 0.04),
        (cone(g, elbow, wrist, 0.045, 0.030), 0.03),
        (cone(g, lower - fore * 0.12, lower + fore * 0.12, 0.045, 0.042), 0.04),
    ):
        f = smin(f, part, blend)
    return f


def skeleton():
    data = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}

    def bone(name, head, tail, parent=None, connect=True):
        b = made[name] = data.edit_bones.new(name)
        b.head, b.tail = head, tail
        if parent:
            b.parent, b.use_connect = made[parent], connect

    spine = [(0, 0.012, 0.93), (0, 0.006, 1.06), (0, 0.004, 1.24), (0, 0.022, 1.53), (0, 0.012, 1.64), (0, 0.012, 1.84)]
    names = ["pelvis", "spine", "chest", "neck", "head"]
    for i, n in enumerate(names):
        bone(n, spine[i], spine[i + 1], names[i - 1] if i else None)
    for n, s in (("L", 1), ("R", -1)):
        bone(f"collar.{n}", (0.03 * s, 0.015, 1.50), joint("shoulder", s), "chest", False)
        bone(f"arm.{n}", joint("shoulder", s), joint("elbow", s), f"collar.{n}")
        bone(f"fore.{n}", joint("elbow", s), joint("wrist", s), f"arm.{n}")
        bone(f"thigh.{n}", joint("hip", s), joint("knee", s), "pelvis", False)
        bone(f"shin.{n}", joint("knee", s), joint("ankle", s), f"thigh.{n}")
        bone(f"foot.{n}", joint("ankle", s), joint("toe", s), f"shin.{n}")
    bpy.ops.object.mode_set(mode="OBJECT")
    for b in rig.pose.bones:
        b.rotation_mode = "XYZ"
    return rig


def bind(ob, rig):
    stage.active(ob)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")


def _even_quads(ob, faces):
    """Even quads fold better than the voxel mesh. The remesher is picky about its input: try a few until it takes one."""
    raw = ob.data.copy()
    for vox in (0, 0.0085, 0.0095, 0.0105, 0.0075, 0.0115):
        ob.data = raw.copy()
        if vox:
            stage.apply(ob, "REMESH", mode="VOXEL", voxel_size=vox)
        stage.apply(ob, "SMOOTH", factor=0.5, iterations=3)
        if bpy.ops.object.quadriflow_remesh(target_faces=faces, use_mesh_symmetry=False) == {"FINISHED"}:
            return
    raise SystemExit("could not remesh the suit")


def build():
    m = stage.principled("suit", "#101013", 0.62)
    g = Grid((-0.66, -0.22, 0.02), (0.66, 0.22, 1.72), 0.006)
    f = body_field(g)
    skin = solid("skin", f, g, m, None, 0)
    stage.apply(skin, "DECIMATE", ratio=0.35)
    # The suit: the body plus some air, roomier along the limbs, open at the neck, wrists and ankles.
    s = f - 0.007
    for a, b, ra, rb in (("hip", "knee", 0.098, 0.074), ("knee", "ankle", 0.072, 0.060), ("shoulder", "elbow", 0.064, 0.056), ("elbow", "wrist", 0.056, 0.043)):
        s = smin(s, cone(g, joint(a), joint(b), ra, rb), 0.04)
    suit = solid("suit", smax(smax(s, g.z - 1.66, 0.01), 0.045 - g.z, 0.01), g, m, None, 0)
    _even_quads(suit, 16000)
    bm = bmesh.new()
    bm.from_mesh(suit.data)

    def cut(at, normal, keep=lambda v: True):
        vs = {v for v in bm.verts if keep(v)}
        es = [e for e in bm.edges if all(v in vs for v in e.verts)]
        fs = [q for q in bm.faces if all(v in vs for v in q.verts)]
        bmesh.ops.bisect_plane(bm, geom=[*vs, *es, *fs], plane_co=at, plane_no=normal, clear_outer=True)

    cut(Vector((0, 0, 1.615)), Vector((0, 0, 1)))
    for s in (1, -1):
        cut(joint("wrist", s), joint("wrist", s) - joint("elbow", s), lambda v: v.co.x * s > 0.3)
        end = joint("knee", s).lerp(joint("ankle", s), 0.97)
        cut(end, joint("ankle", s) - joint("knee", s), lambda v: v.co.x * s > 0.02 and v.co.z < 0.6)
    bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4])
    bm.to_mesh(suit.data)
    bm.free()
    suit.data.shade_smooth()
    rig = skeleton()
    bind(skin, rig)
    bind(suit, rig)


if __name__ == "__main__":
    out = pathlib.Path(sys.argv[sys.argv.index("--") + 1]).resolve()
    stage.reset()
    build()
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "base.blend"), compress=True)
