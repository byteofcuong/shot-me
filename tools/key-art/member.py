"""Puts one player together from a draped suit and the stiff parts."""
import bmesh
import bpy
from mathutils import Matrix, Vector

import stage
from body import joint
from sdf import horn


def materials(colour):
    p = stage.principled
    return dict(
        suit=p("suit", "#08080a", 0.72, specular=0.28), glove=p("glove", "#0a0a0c", 0.7), boot=p("boot", "#0b0b0d", 0.5), sole=p("sole", "#050506", 0.85),
        ink=p("ink", "#08080a", 0.35, coat=0.3), glass=p("glass", "#030305", 0.05, coat=1), gun=p("gun", "#0d0d10", 0.5, specular=0.2), paint=p("paint", colour, 0.34, coat=0.7),
    )  # fmt: skip


def assemble(out, name, colour, pose=None):
    """Opens OUT/<pose>.blend (default: the player's own) and leaves the finished player in the scene. Only the helmet
    carries the team's colour. Marks every object with the layer it belongs to: head, gun or body."""
    bpy.ops.wm.open_mainfile(filepath=str(out / f"{pose or name}.blend"))
    s = bpy.context.scene
    mats = materials(colour)
    moved = lambda k: Matrix([list(s[k])[i * 4 : i * 4 + 4] for i in range(4)])
    skin, suit = s.objects["skin"], s.objects["suit"]
    for ob in s.objects:
        if ob.type == "MESH" and ob not in (skin, suit):  # the gun and its gloves
            for i, m in enumerate(ob.data.materials):
                ob.data.materials[i] = mats["glove" if m.name.startswith("glove") else "gun"]
            ob["layer"] = "gun"

    with bpy.data.libraries.load(str(out / "parts.blend")) as (src, dst):
        wanted = {name, *(n for n in src.objects if n.startswith(f"{name}-"))} | ({"inner"} if name != "cone" else set())
        dst.objects = [n for n in src.objects if n in wanted or n.split(".")[0] in ("boot", "sole", "belt")]
    floor = []
    for ob in dst.objects:
        s.collection.objects.link(ob)
        ob.data.materials[0] = mats[ob.data.materials[0].name.split(".")[0]]
        kind, _, side = ob.name.partition(".")
        if kind in ("boot", "sole"):  # flat on the ground, turned with the leg
            m, a = moved(f"foot.{side[0]}"), joint("ankle", 1 if side[0] == "L" else -1)
            ob.matrix_world = Matrix.Translation(m @ a) @ Matrix.Rotation(stage.yaw_of(m), 4, "Z") @ Matrix.Translation(-a)
            floor.append((m @ a).z - a.z)
        else:
            ob.matrix_world = moved("pelvis" if kind == "belt" else "head")
            ob["layer"] = "body" if kind == "belt" else "head"
    s["floor"] = min(floor)

    # Of the mannequin only the neck shows; a hidden copy keeps the suit off the body.
    body = skin.copy()
    body.data = skin.data.copy()
    s.collection.objects.link(body)
    body.name, body.hide_render = "body", True
    bm = bmesh.new()
    bm.from_mesh(skin.data)
    neck = set(s["neck"])
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in neck], context="VERTS")
    bm.to_mesh(skin.data)
    bm.free()
    for ob, m in ((skin, "glove"), (suit, "suit")):
        ob.data.materials.clear()
        ob.data.materials.append(mats[m])
    inset = skin.modifiers.new("inset", "DISPLACE")
    inset.strength, inset.mid_level = -0.006, 0
    off = suit.modifiers.new("off", "SHRINKWRAP")
    off.wrap_method, off.wrap_mode, off.offset, off.target = "NEAREST_SURFACEPOINT", "OUTSIDE", 0.004, body
    soft = suit.modifiers.new("soft", "SMOOTH")
    soft.factor, soft.iterations = 0.35, 2
    sub = suit.modifiers.new("sub", "SUBSURF")
    sub.levels, sub.render_levels = 1, 2
    suit.data.shade_smooth()

    for n in "LR":  # cuffs, from sleeve to glove
        e, w = Vector(s[f"arm.{n}"][:3]), Vector(s[f"arm.{n}"][3:])
        horn("cuff", [e.lerp(w, t) for t in (0.74, 0.9, 1.06)], 0.040, 0.033, mats["glove"], None, 28, 8, 1.0, mirror=False)
    for ob in s.objects:
        if ob.name.startswith("cuff"):
            ob["layer"] = "gun"
    return mats
