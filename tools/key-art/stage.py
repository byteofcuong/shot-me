"""Scene basics shared by the key-art scripts: colours, materials, the studio."""
import math

import bpy
from mathutils import Vector

PAGE = {"red": "#ff2408", "blue": "#0f5cff"}  # --red and --blue in styles.css


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def rgb(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c], 1)


def principled(name, color, rough=0.6, metal=0.0, coat=0.0, specular=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Specular IOR Level"].default_value = specular
    return m


def look_at(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def active(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply(ob, kind, **settings):
    """Adds a modifier and applies it."""
    active(ob)
    m = ob.modifiers.new(kind.lower(), kind)
    for k, v in settings.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


def studio(team, w, h, samples=64):
    """A player on a page flooded with the team's colour: one hard light from above, white edges, and the page itself
    shining on everything. Clear background. Returns the camera."""
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL"):
        try:
            p.compute_device_type = kind
            p.get_devices()
            for d in p.devices:
                d.use = d.type == kind
            s.cycles.device = "GPU"
            break
        except TypeError:
            continue
    s.cycles.samples, s.cycles.use_denoising = samples, True
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.film_transparent = True
    s.render.image_settings.file_format, s.render.image_settings.color_mode = "PNG", "RGBA"
    s.view_settings.view_transform = "Standard"
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = rgb(PAGE[team]), 0.22
    for loc, power, side, colour in (
        ((-2.2, -0.9, 3.8), 150, 0.4, "#ffffff"),
        ((2.6, 1.6, 2.4), 420, 0.8, "#ffffff"),
        ((-2.4, 2.2, 2.6), 110, 0.8, PAGE[team]),
    ):
        d = bpy.data.lights.new("box", "AREA")
        d.energy, d.size, d.color = power, side, rgb(colour)[:3]
        o = bpy.data.objects.new("box", d)
        s.collection.objects.link(o)
        o.location = loc
        look_at(o, (0, 0, 1.45))
    d = bpy.data.cameras.new("cam")
    d.sensor_fit, d.clip_start = "VERTICAL", 0.02
    cam = bpy.data.objects.new("cam", d)
    s.collection.objects.link(cam)
    s.camera = cam
    return cam


def shoot(cam, path, at=None, target=None, fov=None):
    if at:
        cam.location = at
        look_at(cam, target)
        cam.data.angle_y = math.radians(fov)
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def yaw_of(m):
    f = m.to_3x3() @ Vector((0, -1, 0))
    return math.atan2(f.x, -f.y)
