"""Materials, lights and rendering shared by the key-art scenes."""
import math

import bpy


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def rgb(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c], 1)


def principled(name, color, rough=0.6, metal=0.0, glow=0.0, bump=None, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    if glow:
        b.inputs["Emission Color"].default_value = rgb(color)
        b.inputs["Emission Strength"].default_value = glow
    if bump:
        scale, strength, stretch = bump
        tex, mp, co, bp = (n.new(f"ShaderNode{k}") for k in ("TexNoise", "Mapping", "TexCoord", "Bump"))
        tex.inputs["Scale"].default_value = scale
        tex.inputs["Detail"].default_value = 5
        mp.inputs["Scale"].default_value = stretch
        bp.inputs["Strength"].default_value = strength
        bp.inputs["Distance"].default_value = 0.02
        l = m.node_tree.links
        l.new(co.outputs["Object"], mp.inputs["Vector"])
        l.new(mp.outputs["Vector"], tex.inputs["Vector"])
        l.new(tex.outputs["Fac"], bp.inputs["Height"])
        l.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def mirror(name, dark="#07060d", tints=("#2a1cff", "#c81cff", "#ff5a3c", "#1ce0ff"), rough=0.06, start=0.4):
    """Black mirror with a film on it that changes colour with the angle."""
    m = principled(name, dark, rough, 1.0, coat=1.0)
    n, l = m.node_tree.nodes, m.node_tree.links
    lw, ramp = n.new("ShaderNodeLayerWeight"), n.new("ShaderNodeValToRGB")
    lw.inputs["Blend"].default_value = 0.4
    cr = ramp.color_ramp
    while len(cr.elements) < len(tints) + 1:
        cr.elements.new(0.5)
    for i, (e, c) in enumerate(zip(cr.elements, (dark, *tints))):
        e.position, e.color = (start + (0.97 - start) * i / len(tints)), rgb(c)
    l.new(lw.outputs["Facing"], ramp.inputs[0])
    l.new(ramp.outputs[0], n["Principled BSDF"].inputs["Base Color"])
    return m


def candy(name, color):
    """Metallic paint under a thick clear coat."""
    return principled(name, color, 0.3, 0.75, coat=1.0)


def nylon(name, color, rough=0.32, sheen=0.15):
    """Down-jacket shell: a soft shine and small creases."""
    m = principled(name, color, rough, bump=(18, 0.16, (1, 1, 2.2)), coat=0.7)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Sheen Weight"].default_value, b.inputs["Coat Roughness"].default_value = sheen, 0.16
    return m


def recolour(m, color):
    """Gives a painted material another colour."""
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = rgb(color)


def light(loc, target, color, power, size=0.6):
    from mathutils import Vector

    d = bpy.data.lights.new("l", "AREA")
    d.energy, d.size, d.color = power, size, rgb(color)[:3]
    o = bpy.data.objects.new("l", d)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def camera(loc, target, lens, roll=0.0, focus=None, fstop=2.8):
    from mathutils import Quaternion, Vector

    d = bpy.data.cameras.new("c")
    d.lens, d.sensor_width = lens, 36
    d.clip_start = 0.01
    if focus:
        d.dof.use_dof, d.dof.focus_distance, d.dof.aperture_fstop = True, focus, fstop
    o = bpy.data.objects.new("c", d)
    o.location = loc
    q = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
    o.rotation_euler = (q @ Quaternion((0, 0, 1), math.radians(roll))).to_euler()
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    return o


def render(path, w, h, samples=64, world="#0b0716", world_power=0.25, view="AgX", look="AgX - Punchy", exposure=0.0):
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
    s.view_settings.view_transform, s.view_settings.look, s.view_settings.exposure = view, look, exposure
    if not s.world:
        s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = rgb(world), world_power
    _bloom(s)
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)


def _bloom(s):
    """A soft halo around whatever glows."""
    s.use_nodes = True
    t = s.node_tree
    t.nodes.clear()
    src, glare, out = (t.nodes.new(f"CompositorNode{k}") for k in ("RLayers", "Glare", "Composite"))
    glare.glare_type, glare.quality = "BLOOM", "HIGH"
    for k, v in (("Threshold", 1.3), ("Smoothness", 0.3), ("Strength", 0.55), ("Size", 0.45)):
        glare.inputs[k].default_value = v
    alpha = t.nodes.new("CompositorNodeSetAlpha")
    alpha.mode = "REPLACE_ALPHA"
    t.links.new(src.outputs["Image"], glare.inputs["Image"])
    t.links.new(glare.outputs["Image"], alpha.inputs["Image"])
    t.links.new(src.outputs["Alpha"], alpha.inputs["Alpha"])
    t.links.new(alpha.outputs[0], out.inputs["Image"])


# How warm each material reads through a thermal camera: (base, how much warmer where it faces us).
WARMTH = {
    "down": (0.28, 0.42), "cloth": (0.5, 0.3), "paint": (0.36, 0.34), "black": (0.12, 0.2), "visor": (0.1, 0.16), "rubber": (0.14, 0.2), "chrome": (0.04, 0.16), "satin": (0.08, 0.2),
    "ink": (0.12, 0.14), "glow": (1.0, 0.0), "trim": (0.95, 0.0), "glove": (0.62, 0.36), "metal": (0.06, 0.16), "polymer": (0.08, 0.14),
    "steel": (0.7, 0.3), "brass": (0.6, 0.2),
}
RAMP = ((0.0, "#12062e"), (0.18, "#3b0f8a"), (0.38, "#a3169a"), (0.56, "#f2245c"), (0.72, "#ff7a1c"), (0.88, "#ffd42e"), (1.0, "#fffbe6"))


def thermal():
    """Turns every material into what a thermal camera sees."""
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        base, face = WARMTH.get(m.name.split(".")[0], (0.2, 0.25))
        t = m.node_tree
        t.nodes.clear()
        add = lambda k: t.nodes.new(f"ShaderNode{k}")
        lw, sub, mul, noise, mix, ramp, em, out = (add(k) for k in ("LayerWeight", "Math", "Math", "TexNoise", "Math", "ValToRGB", "Emission", "OutputMaterial"))
        lw.inputs["Blend"].default_value = 0.35
        sub.operation, mul.operation, mix.operation = "SUBTRACT", "MULTIPLY_ADD", "MULTIPLY_ADD"
        sub.inputs[0].default_value = 1
        t.links.new(lw.outputs["Facing"], sub.inputs[1])
        t.links.new(sub.outputs[0], mul.inputs[0])
        mul.inputs[1].default_value, mul.inputs[2].default_value = face, base - 0.06
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 9, 3
        t.links.new(noise.outputs["Fac"], mix.inputs[0])
        mix.inputs[1].default_value = 0.12 if base < 0.9 else 0
        t.links.new(mul.outputs[0], mix.inputs[2])
        t.links.new(mix.outputs[0], ramp.inputs[0])
        cr = ramp.color_ramp
        while len(cr.elements) < len(RAMP):
            cr.elements.new(0.5)
        for e, (pos, col) in zip(cr.elements, RAMP):
            e.position, e.color = pos, rgb(col)
        t.links.new(ramp.outputs[0], em.inputs[0])
        t.links.new(em.outputs[0], out.inputs[0])
