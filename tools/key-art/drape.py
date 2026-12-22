"""Puts the mannequin in a player's pose and lets the suit fall on it: every fold comes from the cloth simulation.

    blender -b --python tools/key-art/drape.py -- OUT cone      reads OUT/base.blend and OUT/guns, writes OUT/cone.blend
"""
import math
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from body import joint
from cast import CAST, GRIPS

MOVE, END = 30, 42  # frames: the pose is reached, the cloth has settled


def empty(name, at=(0, 0, 0)):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = at
    return ob


def place_gun(folder, who):
    """The game's own gun with its gloves. Returns the wrists."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(folder / f"{who['gun']}.glb"))
    parts = set(bpy.data.objects) - before
    fwd = Vector(who["fwd"]).normalized()
    up = Vector(who["up"])
    up = (up - fwd * up.dot(fwd)).normalized()
    m = Matrix((fwd.cross(up), fwd, up)).transposed().to_4x4()
    m.translation = Vector(who["at"])
    gun = empty("gun")
    for ob in parts:
        if ob.parent is None:
            ob.parent = gun
    gun.matrix_world = m
    for ob in parts:
        if ob.type == "MESH" and ob.data.materials[0].name.startswith("sleeve"):
            bpy.data.objects.remove(ob)
    gu, gv, su, sv, r = GRIPS[who["gun"]]
    return {"R": m @ Vector((0.036, gu - 0.135, gv - 0.12)), "L": m @ Vector((-0.054, su - 0.11, sv - r - 0.066))}


def pose(rig, who, wrists):
    """From the rest pose on frame 1 to the player's pose on frame MOVE."""
    for n, elbow in zip("LR", who["elbows"]):
        fore = rig.pose.bones[f"fore.{n}"]
        c = fore.constraints.new("IK")
        c.target, c.pole_target, c.chain_count = empty(f"wrist.{n}", wrists[n]), empty(f"elbow.{n}", elbow), 2

        def miss(angle):
            c.pole_angle = math.radians(angle)
            bpy.context.view_layer.update()
            return (fore.head - Vector(elbow)).length

        miss(min(range(-180, 180, 15), key=miss))
        for value, frame in ((0, 1), (1, MOVE)):
            c.influence = value
            c.keyframe_insert("influence", frame=frame)
    for name, turn in who["bones"].items():
        b = rig.pose.bones[name]
        b.keyframe_insert("rotation_euler", frame=1)
        b.rotation_euler = [math.radians(a) for a in turn]
        b.keyframe_insert("rotation_euler", frame=MOVE)


def along(co, a, b):
    """How far along a → b a point is, 0…1."""
    return (co - a).dot(b - a) / (b - a).length_squared


def pin(suit):
    """Collar, cuffs, ankles and waist follow the skeleton. They also slide a little along the limbs, which bunches the
    cloth between them."""
    held, loose = suit.vertex_groups.new(name="held"), suit.vertex_groups.new(name="loose")
    suit.shape_key_add(name="Basis")
    bunch = suit.shape_key_add(name="bunch")
    for v in suit.data.vertices:
        co, s, w, to = v.co, 1 if v.co.x > 0 else -1, 0.0, None
        if abs(co.x) < 0.12:
            w = np.interp(co.z, [1.535, 1.565], [0, 1])
        for a, b, near, span, tight, slide in (
            ("elbow", "wrist", abs(co.x) > 0.3, (0.90, 0.95), 0.80, 0.045),
            ("knee", "ankle", co.z < 0.4, (0.86, 0.92), 0.92, 0.055),
        ):
            if near:
                a, b = joint(a, s), joint(b, s)
                t = along(co, a, b)
                w = max(w, np.interp(t, span, [0, 1]))
                axis = a + (b - a) * t
                to = axis + (co - axis) * tight - (b - a).normalized() * slide
        if abs(co.x) < 0.22:
            w = max(w, min(1, max(0, 1.8 - abs(co.z - 1.075) / 0.014)))
        if to is None and 1.03 < co.z < 1.12:
            to = Vector((co.x * 0.955, co.y * 0.955, co.z + 0.022))
        elif to is None and co.z > 1.5:
            to = co - Vector((0, 0, 0.012))
        if to is not None:
            bunch.data[v.index].co = to
        if w > 0:
            held.add([v.index], float(w), "REPLACE")
        loose.add([v.index], float(1 - min(1, w)), "REPLACE")
    for value, frame in ((0, 1), (1, MOVE)):
        bunch.value = value
        bunch.keyframe_insert("value", frame=frame)


def cloth(suit, skin):
    m = suit.modifiers.new("cloth", "CLOTH")
    s, c = m.settings, m.collision_settings
    s.quality, s.mass = 7, 0.22
    s.tension_stiffness = s.compression_stiffness = 22
    s.shear_stiffness, s.bending_stiffness = 8, 0.12
    s.tension_damping = s.compression_damping = 8
    s.air_damping, s.pin_stiffness, s.vertex_group_mass = 1.5, 6, "held"
    s.shrink_min, s.shrink_max, s.vertex_group_shrink = 0, -0.035, "loose"  # a little more cloth than body
    c.collision_quality, c.distance_min = 3, 0.0035
    c.use_self_collision, c.self_distance_min = True, 0.003
    m.point_cache.frame_start, m.point_cache.frame_end = 1, END
    skin.modifiers.new("solid", "COLLISION")
    skin.collision.thickness_outer, skin.collision.cloth_friction = 0.004, 12
    return m


def untangle(suit, skin, sim):
    """Where cloth got caught in a joint, blends back to the suit as the skeleton alone would bend it."""

    def points():
        dg = bpy.context.evaluated_depsgraph_get()
        return dg, np.array([v.co[:] for v in suit.evaluated_get(dg).data.vertices])

    dg, draped = points()
    tree = BVHTree.FromObject(skin, dg)
    sim.show_viewport = sim.show_render = False
    bpy.context.view_layer.update()
    _, plain = points()

    def depth(p):
        q, n, _, _ = tree.find_nearest(Vector(p))
        return (Vector(p) - q).dot(n)

    caught = (np.array([depth(p) for p in draped]) < 0.0015) | (np.linalg.norm(draped - plain, axis=1) > 0.075)
    e = np.array([x.vertices[:] for x in suit.data.edges])
    count = np.bincount(e.ravel(), minlength=len(draped))

    def mean(v):
        out = np.zeros_like(v)
        np.add.at(out, e[:, 0], v[e[:, 1]])
        np.add.at(out, e[:, 1], v[e[:, 0]])
        return (out.T / count).T

    k = caught.astype(float)
    for _ in range(3):
        wide = k.copy()
        np.maximum.at(wide, e[:, 0], k[e[:, 1]])
        np.maximum.at(wide, e[:, 1], k[e[:, 0]])
        k = wide
    for _ in range(8):
        k = 0.5 * k + 0.5 * mean(k)
    k = k[:, None]
    out = draped * (1 - k) + plain * k
    for _ in range(4):
        out += 0.5 * k * (mean(out) - out)
    print("caught", int(caught.sum()), "of", len(caught))
    return out


def main(out, name):
    who = CAST[name]
    bpy.ops.wm.open_mainfile(filepath=str(out / "base.blend"))
    s = bpy.context.scene
    rig, skin, suit = (s.objects[n] for n in ("rig", "skin", "suit"))
    wrists = place_gun(out / "guns", who)
    pose(rig, who, wrists)
    pin(suit)
    sim = cloth(suit, skin)
    s.frame_start, s.frame_end = 1, END
    start = time.time()
    for f in range(1, END + 1):
        s.frame_set(f)
        if time.time() - start > 400:
            raise SystemExit(f"the cloth is stuck at frame {f}")
    points = untangle(suit, skin, sim)
    s["neck"] = [v.index for v in skin.data.vertices if v.co.z > 1.535 and abs(v.co.x) < 0.11]
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in (suit, skin):
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        if ob is suit:
            me.vertices.foreach_set("co", points.ravel())
            me.update()
        ob.shape_key_clear()
        ob.modifiers.clear()
        ob.parent = None
        ob.matrix_world = Matrix()
        ob.data = me
    # What member.py needs: how far each stiff part moved from its rest place, and the arms.
    for b in ("head", "pelvis", "foot.L", "foot.R"):
        m = rig.pose.bones[b].matrix @ rig.data.bones[b].matrix_local.inverted()
        s[b] = [x for row in m for x in row]
    for n in "LR":
        s[f"arm.{n}"] = [*rig.pose.bones[f"fore.{n}"].head, *wrists[n]]
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}.blend"), compress=True)
    print(name, "draped in", round(time.time() - start), "s")


if __name__ == "__main__":
    folder, *names = sys.argv[sys.argv.index("--") + 1 :]
    for n in names:
        main(pathlib.Path(folder).resolve(), n)
