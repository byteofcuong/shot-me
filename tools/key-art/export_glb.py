"""One light model per player for the home screen: knees up, soft shadows baked into vertex colours, no textures.

    blender -b --python tools/key-art/export_glb.py -- OUT cone plain      writes OUT/glb/<mask>.glb
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import bmesh
import bpy

import stage
from member import assemble

# Most triangles per part; the rest stays as it is.
BUDGET = {"suit": 32000, "plain": 6000, "slit": 8000, "lens": 8000, "lens-ring": 1500, "lens-glass": 1800, "cone": 5000, "cone-head": 3500, "inner": 1200, "belt": 1200, "skin": 900}
KNEES = 0.44


def triangles(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def export(out, name):
    mats = assemble(out, name, stage.RED)
    s = bpy.context.scene
    for ob in [o for o in s.objects if o.name.split(".")[0] in ("boot", "sole")]:
        bpy.data.objects.remove(ob)
    parts = [o for o in s.objects if o.type == "MESH" and o.name != "body"]
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in parts:
        me, at = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)), ob.matrix_world.copy()
        ob.modifiers.clear()
        ob.parent = None
        ob.data, ob.matrix_world = me, at
        if ob.data.materials[0] in (mats["gun"], mats["glove"]) and ob.name != "skin":  # the game's guns come as loose faces
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0001)
            bm.to_mesh(me)
            bm.free()
            stage.active(ob)
            bpy.ops.object.shade_smooth_by_angle(angle=0.6)
        most = BUDGET.get(ob.name.split(".")[0])
        if most and triangles(me) > most:
            stage.apply(ob, "DECIMATE", ratio=most / triangles(me))
    bpy.data.objects.remove(s.objects["body"])
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    one = s.objects["suit"]
    bpy.context.view_layer.objects.active = one
    bpy.ops.object.join()
    stage.active(one)
    bpy.ops.object.transform_apply()
    me = one.data
    while me.color_attributes:
        me.color_attributes.remove(me.color_attributes[0])
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.color_attributes.active_color = me.color_attributes.new("shade", "BYTE_COLOR", "POINT")
    stage.studio(samples=48)
    s.world.light_settings.distance = 0.35
    s.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="AO")
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < KNEES], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    (out / "glb").mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out / f"glb/{name}.glb"), use_selection=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_texcoords=False, export_animations=False, export_yup=True,
    )  # fmt: skip
    print(name, triangles(me), "triangles,", len(mats), "materials")


if __name__ == "__main__":
    folder, *names = sys.argv[sys.argv.index("--") + 1 :]
    for n in names:
        export(pathlib.Path(folder).resolve(), n)
