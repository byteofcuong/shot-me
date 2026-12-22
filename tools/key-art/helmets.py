"""Four full-face street helmets shaped after animals. Front is -Y, up is +Z, metres, the wearer's head at the origin.

A smooth shell, a black mirror visor sunk into it, and a face drawn on the visor in light. `M` holds the materials: paint (the player's colour,
on the shell), black (gloss parts), visor, glow (the face), rubber (seals and vents), chrome.
"""
import os

import bpy
import numpy as np

from sdf import Grid, blade, front, horn, hull, other_side, plate, side, smax, smin, solid

VOX = float(os.environ.get("VOX", 0.0012))  # a coarser grid for quick looks


def _root(name):
    r = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(r)
    return r


def egg(g, c, r, p=2.0):
    """A smooth rounded solid: 2 is an ellipsoid, higher is boxier."""
    q = (np.abs((g.x - c[0]) / r[0]) ** p + np.abs((g.y - c[1]) / r[1]) ** p + np.abs((g.z - c[2]) / r[2]) ** p) ** (1 / p)
    return ((q - 1) * min(r)).astype(np.float32)


def _skull(g, jaw=0.076, chin=-0.072):
    return smin(egg(g, (0, 0.012, 0.024), (0.113, 0.134, 0.13), 2.3), egg(g, (0, -0.045, chin), (jaw, 0.082, 0.062), 2.4), 0.06)


def _rounded(d, by):
    """Rounds the corners of a flat shape by growing it."""
    return d - by


def _shell(root, g, base, region, M, cuts=()):
    """The shell with an opening for the visor, a rubber seal around it, and the visor itself."""
    f = smax(base, -smax(region, -base - 0.02, 0), 0.004)
    for c in cuts:
        f = smax(f, -smax(c, -base - 0.0025, 0), 0.0012)
    solid("shell", f, g, M["paint"], root, 40)
    solid("seal", smax(base + 0.0015, np.abs(region + 0.0015) - 0.0028, 0.001), g, M["rubber"], root, 40)
    solid("visor", smax(base + 0.0045, smax(region, g.y - 0.03, 0), 0.0), g, M["visor"], root, 60)


def _lit(root, g, base, shapes, M, lift=-0.0045, mat="glow"):
    """Shapes of light on a surface."""
    d = None
    for s in shapes:
        e = front(g, s)
        d = e if d is None else np.minimum(d, e)
    solid("face", plate(base, lift, 0.0024, smax(d, g.y, 0), 0.0003), g, M[mat], root, 40)


def _seam(g, d, w=0.0011):
    return np.abs(d) - w


def tiger(M):
    root = _root("tiger")
    g = Grid((-0.135, -0.16, -0.155), (0.135, 0.165, 0.235), VOX)
    base = smin(_skull(g), egg(g, (0, -0.092, -0.04), (0.052, 0.05, 0.036)), 0.045)
    visor = _rounded(front(g, [(-0.02, 0.022), (0.006, 0.022), (0.05, 0.055), (0.13, 0.066), (0.13, 0.005), (0.075, -0.03), (0.052, -0.074), (-0.02, -0.08)]), 0.007)
    _shell(root, g, base, visor, M, [_seam(g, smax(side(g, [(-0.2, -0.2), (-0.03, -0.2), (0.045, 0.0), (0.03, 0.045), (-0.2, 0.045)]), -visor - 0.02, 0))])
    eyes = [(0.02, 0.0), (0.03, 0.012), (0.092, 0.044), (0.098, 0.03), (0.06, 0.004)]
    snarl = [(-0.01, -0.027), (0.0, -0.027), (0.024, -0.038), (0.05, -0.04), (0.046, -0.045), (0.022, -0.0435), (0.0, -0.032), (-0.01, -0.032)]
    fangs = [[(0.021, -0.042), (0.036, -0.043), (0.026, -0.08)], [(0.006, -0.082), (0.017, -0.081), (0.0125, -0.058)]]
    slashes = [[(0.05, -0.012), (0.094, 0.008), (0.094, 0.002)], [(0.054, -0.023), (0.088, -0.01), (0.087, -0.0155)]]
    _lit(root, g, base, [eyes, snarl, *fangs, *slashes], M)
    # Stripes: colour let into the shell, flush with it.
    st = None
    for s in ([(-0.012, 0.2), (0.0125, 0.2), (0.0, 0.056)], [(0.022, 0.2), (0.05, 0.2), (0.024, 0.066)], [(0.06, 0.2), (0.09, 0.16), (0.054, 0.074)]):
        d = smax(front(g, s), g.y - 0.05, 0)
        st = d if st is None else np.minimum(st, d)
    for z in (0.045, 0.0, -0.045):
        d = smax(side(g, [(-0.02, z), (0.07, z + 0.034), (0.12, z + 0.022), (0.07, z + 0.002)]), 0.07 - g.ax, 0)
        st = np.minimum(st, d)
    solid("stripe", plate(base, -0.002, 0.0028, st, 0.0006), g, M["black"], root, 40)
    # Ears: one soft-edged shell each, black inside.
    e = hull(g, [(0.03, -0.005, 0.12), (0.104, 0.015, 0.062), (0.05, 0.05, 0.118), (0.104, 0.055, 0.068), (0.112, 0.035, 0.226), (0.117, 0.038, 0.222)], 0.005, mirror=False)
    other_side(solid("ear", e, g, M["paint"], root, 50))
    inner = front(g, [(0.055, 0.124), (0.096, 0.09), (0.108, 0.196)])
    other_side(solid("ear-in", plate(e, -0.002, 0.004, smax(inner, smax(g.y - 0.03, -g.x, 0), 0), 0.001), g, M["black"], root, 40))
    return root


def buffalo(M):
    root = _root("buffalo")
    g = Grid((-0.14, -0.2, -0.165), (0.14, 0.165, 0.17), VOX)
    base = smin(_skull(g, 0.072, -0.07), egg(g, (0, -0.1, -0.075), (0.05, 0.062, 0.046), 3.0), 0.05)
    # A heavy brow hangs over the visor.
    base = smin(base, hull(g, [(0.0, -0.125, 0.05), (0.05, -0.115, 0.068), (0.1, -0.05, 0.085), (0.0, -0.09, 0.12), (0.08, -0.02, 0.12), (0.0, -0.06, 0.02)], 0.012), 0.014)
    visor = _rounded(front(g, [(-0.02, 0.02), (0.012, 0.022), (0.05, 0.044), (0.13, 0.062), (0.13, -0.002), (0.07, -0.032), (0.04, -0.034), (-0.02, -0.03)]), 0.007)
    crown = front(g, [(-0.02, 0.05), (0.012, 0.056), (0.03, 0.09), (0.034, 0.2), (-0.02, 0.2)])
    _shell(root, g, base, visor, M)
    solid("crown", plate(base, 0.0004, 0.005, smax(_rounded(crown, 0.003), g.y - 0.09, 0), 0.002), g, M["black"], root, 40)
    _lit(root, g, base, [[(0.022, -0.004), (0.028, 0.01), (0.096, 0.043), (0.103, 0.028), (0.062, 0.002)]], M)
    muzzle = _rounded(front(g, [(-0.02, -0.056), (0.026, -0.056), (0.044, -0.075), (0.04, -0.108), (-0.02, -0.116)]), 0.006)
    nose = _rounded(front(g, [(0.016, -0.078), (0.036, -0.068), (0.039, -0.08), (0.025, -0.089)]), 0.002)
    f = plate(base, 0.0004, 0.006, smax(muzzle, g.y + 0.06, 0), 0.003)
    solid("muzzle", smax(f, -nose, 0.0015), g, M["black"], root, 40)
    solid("nostril", plate(base, 0.0, 0.0024, smax(nose, g.y + 0.08, 0), 0.0005), g, M["glow"], root, 40)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.023, minor_radius=0.0042, major_segments=64, minor_segments=16, location=(0, -0.172, -0.118), rotation=(1.3, 0, 0))
    ring = bpy.context.object
    ring.data.shade_smooth()
    ring.data.materials.append(M["chrome"])
    ring.parent = root
    pts = [(0.085, 0.01, 0.088), (0.165, 0.02, 0.1), (0.232, 0.0, 0.145), (0.25, -0.04, 0.225), (0.222, -0.075, 0.29)]
    horn("horn", pts, 0.05, 0.004, M["chrome"], root, 28, 70, 1.0, 0.0, 1.15)
    horn("cuff", [(0.092, 0.011, 0.089), (0.118, 0.016, 0.092), (0.145, 0.019, 0.096)], 0.056, 0.0515, M["rubber"], root, 28, 8, 1.0)
    horn("band", [(0.146, 0.019, 0.0965), (0.151, 0.019, 0.0975)], 0.0508, 0.05, M["glow"], root, 28, 2, 1.0)
    return root


def falcon(M):
    root = _root("falcon")
    g = Grid((-0.13, -0.215, -0.155), (0.13, 0.165, 0.165), VOX)
    beak = hull(g, [(0.0, -0.09, 0.075), (0.034, -0.095, 0.02), (0.0, -0.168, 0.012), (0.03, -0.1, -0.035), (0.0, -0.196, -0.035), (0.0, -0.176, -0.07), (0.01, -0.12, -0.065)], 0.014)
    skull = _skull(g, 0.07)
    base = smin(skull, beak, 0.022)
    visor = _rounded(front(g, [(0.034, 0.012), (0.05, 0.046), (0.13, 0.078), (0.13, 0.012), (0.085, -0.03), (0.05, -0.07), (0.038, -0.03)]), 0.006)
    _shell(root, g, base, visor, M, [_seam(g, smax(side(g, [(-0.2, -0.2), (-0.01, -0.2), (0.055, 0.02), (0.03, 0.07), (-0.2, 0.07)]), -visor - 0.02, 0))])
    _lit(root, g, base, [[(0.036, 0.01), (0.043, 0.022), (0.096, 0.052), (0.102, 0.036), (0.068, 0.012)]], M)
    solid("beak", plate(base, 0.0005, 0.004, smax(front(g, [(-0.02, 0.18), (0.005, 0.18), (0.012, 0.07), (0.028, 0.02), (0.031, -0.03), (0.018, -0.1), (-0.02, -0.11)]), g.y - 0.07, 0), 0.002), g, M["satin"], root, 40)
    vents = None
    for i in range(3):
        z = -0.078 - i * 0.012
        d = _rounded(front(g, [(0.03, z), (0.05, z + 0.006), (0.05, z + 0.008), (0.03, z + 0.002)]), 0.0016)
        vents = d if vents is None else np.minimum(vents, d)
    solid("vent", plate(base, -0.001, 0.0018, smax(vents, g.y, 0), 0.0004), g, M["rubber"], root, 40)
    # Wings: three swept fins on each side, like the tail of a race car.
    for i, (z, l, up) in enumerate(((0.1, 0.25, 0.17), (0.068, 0.27, 0.115), (0.03, 0.23, 0.05))):
        o = [(0, -0.014), (l * 0.5, -0.017), (l * 0.92, -0.007), (l, 0.004), (l * 0.94, 0.009), (l * 0.4, 0.017), (0, 0.016)]
        x = (0.07, 0.096, 0.106)[i]
        blade("fin", o, 0.0055, M["paint" if i == 1 else "black"], root, (x, -0.01, z), (x + 0.1, 0.15, z + up), (0.5, -0.6, 0.9), bend=0.5)
    return root


def dragon(M):
    root = _root("dragon")
    g = Grid((-0.135, -0.205, -0.165), (0.135, 0.165, 0.165), VOX)
    base = smin(_skull(g, 0.078, -0.075), egg(g, (0, -0.105, -0.036), (0.05, 0.07, 0.034), 2.5), 0.04)
    visor = _rounded(front(g, [(0.018, 0.012), (0.04, 0.045), (0.13, 0.074), (0.13, 0.01), (0.08, -0.012), (0.05, -0.012)]), 0.007)
    _shell(root, g, base, visor, M)
    _lit(root, g, base, [[(0.026, 0.012), (0.034, 0.024), (0.094, 0.052), (0.1, 0.037), (0.064, 0.012)]], M)
    # The grin: a black mirror mouth with teeth of light.
    mouth = _rounded(front(g, [(-0.02, -0.064), (0.04, -0.06), (0.078, -0.034), (0.082, -0.044), (0.06, -0.088), (0.03, -0.104), (-0.02, -0.106)]), 0.003)
    solid("mouth", plate(base, -0.0005, 0.003, smax(mouth, g.y, 0), 0.001), g, M["visor"], root, 50)
    teeth = []
    for i, x in enumerate((0.0, 0.0165, 0.033, 0.0495)):
        t, h = -0.064 + max(0, x - 0.03) * 0.7, (0.012, 0.022, 0.015, 0.012)[i]
        teeth.append([(x - 0.006, t), (x + 0.006, t + 0.001), (x + 0.001, t - h)])
        if i < 3:
            b = -0.102 + i * 0.004
            teeth.append([(x + 0.003, b), (x + 0.0135, b + 0.003), (x + 0.008, b + (0.013, 0.012, 0.01)[i])])
    _lit(root, g, base, teeth, M, 0.0024)
    # A spine of overlapping scales over the crown.
    for i, z in enumerate((0.03, 0.062, 0.094, 0.126)):
        w = 0.021 + i * 0.002
        r = _rounded(front(g, [(-0.02, z - 0.012), (0.0, z - 0.012), (w, z + 0.008), (w * 0.9, z + 0.028), (-0.02, z + 0.03)]), 0.002)
        solid("scale", plate(base, 0.004 - i * 0.0008, 0.003, smax(r, g.y - 0.03, 0), 0.0015), g, M["black"], root, 40)
    nose = _rounded(front(g, [(0.014, -0.022), (0.026, -0.014), (0.029, -0.021), (0.019, -0.028)]), 0.0015)
    solid("nostril", plate(base, -0.0005, 0.0015, smax(nose, g.y + 0.1, 0), 0.0004), g, M["rubber"], root, 40)
    horn("antler", [(0.05, 0.0, 0.118), (0.082, 0.035, 0.185), (0.15, 0.07, 0.235), (0.168, 0.075, 0.32)], 0.02, 0.0035, M["chrome"], root, 24, 60, 1.0)
    horn("tine", [(0.078, 0.03, 0.178), (0.07, 0.01, 0.225), (0.092, -0.015, 0.27)], 0.0125, 0.003, M["chrome"], root, 24, 30, 1.0)
    horn("tine", [(0.138, 0.066, 0.226), (0.19, 0.066, 0.245), (0.226, 0.05, 0.3)], 0.012, 0.003, M["chrome"], root, 24, 30, 1.0)
    # Whiskers of light, and swept fins behind the cheeks.
    horn("whisker", [(0.044, -0.148, -0.034), (0.09, -0.165, -0.055), (0.135, -0.14, -0.03), (0.175, -0.1, -0.062), (0.215, -0.07, -0.03)], 0.0036, 0.002, M["glow"], root, 12, 70, 1.0)
    for i, (z, l, up) in enumerate(((0.045, 0.14, 0.085), (0.005, 0.15, 0.035), (-0.035, 0.125, -0.02))):
        o = [(0, -0.017), (l * 0.5, -0.02), (l, 0.006), (l * 0.5, 0.017), (0, 0.018)]
        blade("fin", o, 0.007, M["paint" if i == 1 else "black"], root, (0.1, 0.01, z), (0.2, 0.1, z + up), (0.5, -1, 0.3), bend=0.8)
    return root


HELMETS = {"tiger": tiger, "buffalo": buffalo, "falcon": falcon, "dragon": dragon}
