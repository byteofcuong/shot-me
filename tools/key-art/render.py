"""Every picture of the players, on a clear background, lit for a page in their team's colour.

    blender -b --python tools/key-art/render.py -- OUT cone plain      three pictures of these players in both colours
    blender -b --python tools/key-art/render.py -- OUT home            the layers of the home screen
"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import bpy
from mathutils import Matrix, Vector

import stage
from cast import CAST
from member import assemble

MASKS = ("cone", "plain", "slit", "lens")
AIM = "slit"  # the pose of the home screen: aiming at whoever looks at it
WIDE, WIDEST = 1.4, 1.8  # the layers are wider than the page: hats fly out, and on a computer the elbows show
# Where the round barrel end sits on the 390 × 844 page, and where the head does (x). It is the O of SHOT.
MUZZLE, HEAD_X, FOCAL, NEAR = (250, 436), 188, 1100, 0.68


def only(layer):
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            ob.hide_render = ob.name == "body" or (layer is not None and ob.get("layer", "body") != layer)


def barrel_end():
    """A round, white-faced end for the gun. Returns its centre."""
    who = CAST[AIM]
    fwd = Vector(who["fwd"]).normalized()
    s = bpy.context.scene
    points = [
        o.matrix_world @ v.co
        for o in s.objects
        if o.get("layer") == "gun" and o.data.materials and o.data.materials[0].name.startswith("gun")
        for v in o.data.vertices
    ]
    ahead = lambda p: (p - Vector(who["at"])).dot(fwd)
    front = max(map(ahead, points))
    tip = [p for p in points if ahead(p) > front - 0.004]
    c = sum(tip, Vector()) / len(tip)
    profile = [(0.020, -0.12), (0.020, 0.036), (0.0215, 0.040), (0.0325, 0.040), (0.034, 0.0375), (0.034, -0.04), (0.030, -0.05)]
    n, m, turn = 128, len(profile), fwd.to_track_quat("Z", "Y")
    verts = [c + turn @ Vector((r * math.cos(a), r * math.sin(a), z)) for a in (2 * math.pi * k / n for k in range(n)) for r, z in profile]
    faces = [(k * m + i, (k + 1) % n * m + i, (k + 1) % n * m + i + 1, k * m + i + 1) for k in range(n) for i in range(m - 1)]
    me = bpy.data.meshes.new("muzzle")
    me.from_pydata(verts, [], faces)
    me.shade_smooth()
    me.materials.append(stage.principled("steel", "#0c0c0e", 0.4))
    face = stage.principled("face", "#ffffff", 0.6)
    glow = face.node_tree.nodes["Principled BSDF"].inputs
    glow["Emission Color"].default_value, glow["Emission Strength"].default_value = (1, 1, 1, 1), 1.3
    me.materials.append(face)
    for p in me.polygons:
        p.material_index = int(p.index % (m - 1) in (1, 2, 3))
    ob = bpy.data.objects.new("muzzle", me)
    s.collection.objects.link(ob)
    ob["layer"] = "gun"
    return c + fwd * 0.04


def hood():
    """Turns this player's helmet into a smaller black head on the body, seen while the helmets change."""
    black = stage.principled("hood", "#101013", 0.7, specular=0.25)
    for ob in [o for o in bpy.context.scene.objects if o.get("layer") == "head"]:
        c = sum((ob.matrix_world @ Vector(v) for v in ob.bound_box), Vector()) / 8
        ob.matrix_world = Matrix.Translation(c) @ Matrix.Scale(0.9, 4) @ Matrix.Translation(-c) @ ob.matrix_world
        ob["layer"] = "body"
        ob.data = ob.data.copy()
        ob.data.materials.clear()
        ob.data.materials.append(black)


def home(out):
    for name in (AIM, *(m for m in MASKS if m != AIM)):
        assemble(out, name, stage.PAGE["red"], AIM)
        tip = barrel_end()
        cam = stage.studio("red", round(1170 * WIDE), 2532, 72)
        # The lens looks straight ahead and is shifted, so the head and the barrel end land where the page wants them.
        y = tip.y - NEAR
        a, b = NEAR, -0.02 - y
        x = ((MUZZLE[0] - HEAD_X) / FOCAL - tip.x / a) / (1 / b - 1 / a)
        z = 1.45
        cam.data.angle_y = 2 * math.atan(422 / FOCAL)
        cam.data.shift_x = ((tip.x - x) / a * FOCAL - (MUZZLE[0] - 195)) / 844
        cam.data.shift_y = ((tip.z - z) / a * FOCAL - (422 - MUZZLE[1])) / 844
        cam.location = (x, y, z)
        stage.look_at(cam, (x, y + 1, z))
        for layer in ("gun", "head") if name == AIM else ("head", "body") if name == "plain" else ("head",):
            if layer == "body":
                hood()
            only(layer)
            bpy.context.scene.render.resolution_x = round(1170 * (WIDEST if layer == "body" else WIDE))
            stage.shoot(cam, out / f"pics/home-{name if layer == 'head' else layer}.png")


def over(out, name, team, cam):
    """From the ground, standing over you."""
    only(None)
    size = bpy.context.scene.render
    size.resolution_x, size.resolution_y = 780, 1688
    stage.shoot(cam, out / f"pics/{name}-{team}-over.png", (0.10, -1.12, 0.10), (0.02, 0, 1.04), 70)


def player(out, name):
    for team, colour in stage.PAGE.items():
        if name == AIM:  # seen from below, this one's gun would hide the face
            assemble(out, name, colour, "plain")
            over(out, name, team, stage.studio(team, 780, 1688))
        assemble(out, name, colour)
        cam = stage.studio(team, 640, 800)
        only(None)
        stage.shoot(cam, out / f"pics/{name}-{team}.png", (0, -2.6, 1.45), (0, 0, 1.60), 23)
        if name != AIM:
            over(out, name, team, cam)
        size = bpy.context.scene.render
        for ob in bpy.context.scene.objects:  # head and shoulders, hands off the gun
            if ob.get("layer") == "gun":
                ob.hide_render = True
        size.resolution_x, size.resolution_y = 560, 560
        stage.shoot(cam, out / f"pics/{name}-{team}-bust.png", (-0.5, -2.6, 1.55), (0, 0, 1.70), 15 if name == "cone" else 13)


folder, *names = sys.argv[sys.argv.index("--") + 1 :]
OUT = pathlib.Path(folder).resolve()
for n in names:
    home(OUT) if n == "home" else player(OUT, n)
