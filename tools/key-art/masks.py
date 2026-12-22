"""Folded-paper animal masks, built from code in Blender. Front is -Y, up is +Z, metres, the wearer's head at the origin."""
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector


def _add(bm, geom_matrix, segs=20):
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=segs // 2 + 2, radius=1, matrix=geom_matrix)


class Clay:
    """Lumps that are melted together, then folded into flat facets."""

    def __init__(self):
        self.bm = bmesh.new()

    def ball(self, c, r, rot=(0, 0, 0), mirror=True):
        for s in (1, -1) if mirror and abs(c[0]) > 1e-6 else (1,):
            m = (
                Matrix.Translation((c[0] * s, c[1], c[2]))
                @ Euler((math.radians(rot[0]), math.radians(rot[1]) * s, math.radians(rot[2]) * s)).to_matrix().to_4x4()
                @ Matrix.Diagonal((*(r if isinstance(r, (tuple, list)) else (r, r, r)), 1))
            )
            _add(self.bm, m)
        return self

    def horn(self, pts, r0, r1, n=16, mirror=True):
        """Tapered tube through points."""
        pts = [Vector(p) for p in pts]
        for i in range(n + 1):
            t = i / n * (len(pts) - 1)
            k = min(int(t), len(pts) - 2)
            f = t - k
            p0, p1, p2, p3 = pts[max(k - 1, 0)], pts[k], pts[k + 1], pts[min(k + 2, len(pts) - 1)]
            c = 0.5 * ((2 * p1) + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f**3)
            self.ball(c, r0 + (r1 - r0) * (i / n), mirror=mirror)
        return self

    def fold(self, name, faces, voxel=0.0045):
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        re = ob.modifiers.new("melt", "REMESH")
        re.mode, re.voxel_size = "VOXEL", voxel
        sm = ob.modifiers.new("soft", "SMOOTH")
        sm.factor, sm.iterations = 0.5, 3
        _apply(ob)
        de = ob.modifiers.new("fold", "DECIMATE")
        de.use_symmetry, de.symmetry_axis = True, "X"
        de.ratio = min(1, faces * 2 / max(1, len(ob.data.polygons) * 2))
        _apply(ob)
        for p in ob.data.polygons:
            p.use_smooth = False
        return ob


def _apply(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me


def decal(mask, name, polys, mat, lift=0.0022, step=0.006, mirror=True, thick=0.0015):
    """Flat shapes drawn in the front view (x, z) and laid onto the mask."""
    bpy.context.view_layer.update()
    from mathutils.geometry import tessellate_polygon

    bm = bmesh.new()
    for poly in polys:
        for s in (1, -1) if mirror else (1,):
            pts = [Vector((x * s, z, 0)) for x, z in poly]
            tris = tessellate_polygon([pts])
            t = bmesh.new()
            vs = [t.verts.new(p) for p in pts]
            for a, b, c in tris:
                try:
                    t.faces.new((vs[a], vs[b], vs[c]))
                except ValueError:
                    pass
            for _ in range(7):
                long = [e for e in t.edges if e.calc_length() > step]
                if not long:
                    break
                bmesh.ops.subdivide_edges(t, edges=long, cuts=1)
                bmesh.ops.triangulate(t, faces=t.faces[:])
            idx = {}
            for v in t.verts:
                hit, loc, nor, _ = mask.ray_cast(Vector((v.co.x, -1, v.co.y)), Vector((0, 1, 0)))
                idx[v] = bm.verts.new(loc + nor * lift if hit else Vector((v.co.x, 0.02, v.co.y)))
            for f in t.faces:
                try:
                    bm.faces.new([idx[v] for v in f.verts])
                except ValueError:
                    pass
            t.free()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(mat)
    so = ob.modifiers.new("t", "SOLIDIFY")
    so.thickness = thick
    so.offset = 0
    return ob


def tiger(M):
    c = Clay()
    c.ball((0, 0.02, 0.015), (0.112, 0.115, 0.125))
    c.ball((0.066, -0.035, -0.05), (0.058, 0.06, 0.056))
    c.ball((0, -0.07, 0.015), (0.03, 0.07, 0.05), (-24, 0, 0))
    c.ball((0.026, -0.12, -0.052), (0.036, 0.045, 0.034))
    c.ball((0, -0.092, -0.1), (0.034, 0.045, 0.028))
    c.ball((0.056, -0.075, 0.052), (0.05, 0.03, 0.018), (0, 24, 18))
    c.horn([(0.07, 0.0, 0.1), (0.1, -0.005, 0.15), (0.108, 0.0, 0.18)], 0.042, 0.014, 8)
    for z, x, l in ((-0.02, 0.11, 0.05), (-0.055, 0.108, 0.06), (-0.092, 0.092, 0.062)):
        c.horn([(x * 0.8, 0.0, z), (x + l * 0.55, 0.015, z - 0.018), (x + l, 0.03, z - 0.045)], 0.03, 0.004, 8)
    ob = c.fold("tiger", 620)
    ob.data.materials.append(M["paint"])
    st = [
        [(0.0, 0.142), (0.012, 0.13), (0.007, 0.075), (0.0, 0.055)],
        [(0.022, 0.135), (0.036, 0.13), (0.028, 0.088), (0.014, 0.068)],
        [(0.052, 0.122), (0.066, 0.108), (0.054, 0.082), (0.034, 0.072)],
        [(0.108, 0.05), (0.112, 0.03), (0.084, 0.03), (0.078, 0.036)],
        [(0.118, 0.012), (0.118, -0.008), (0.088, 0.004), (0.08, 0.012)],
        [(0.14, -0.034), (0.134, -0.052), (0.094, -0.022), (0.086, -0.014)],
        [(0.142, -0.084), (0.128, -0.096), (0.088, -0.052), (0.08, -0.042)],
        [(0.098, -0.122), (0.082, -0.124), (0.064, -0.085), (0.066, -0.076)],
    ]
    decal(ob, "stripes", st, M["dark"]).parent = ob
    decal(ob, "nose", [[(0, -0.024), (0.022, -0.026), (0.012, -0.046), (0, -0.05)]], M["dark"], 0.003).parent = ob
    decal(ob, "white", [[(0.004, -0.056), (0.022, -0.052), (0.05, -0.05), (0.054, -0.074), (0.03, -0.086), (0.004, -0.076)]], M["pale"], 0.0016).parent = ob
    decal(ob, "socket", [[(0.018, 0.002), (0.03, 0.03), (0.094, 0.05), (0.09, 0.02), (0.056, -0.002)]], M["dark"], 0.002).parent = ob
    decal(ob, "eyes", [[(0.029, 0.01), (0.044, 0.024), (0.084, 0.037), (0.078, 0.021), (0.052, 0.008)]], M["glow"], 0.0055).parent = ob
    return ob


def buffalo(M):
    c = Clay()
    c.ball((0, 0.02, 0.03), (0.108, 0.11, 0.115))
    c.ball((0, -0.05, -0.03), (0.07, 0.085, 0.095), (18, 0, 0))
    c.ball((0, -0.112, -0.098), (0.062, 0.05, 0.048))
    c.ball((0.036, -0.13, -0.09), (0.028, 0.03, 0.028))
    c.ball((0.06, -0.058, 0.045), (0.05, 0.034, 0.02), (0, 16, 16))
    c.ball((0, -0.045, 0.105), (0.075, 0.05, 0.04))
    c.horn([(0.05, -0.01, 0.12), (0.15, 0.0, 0.14), (0.25, -0.01, 0.2), (0.275, -0.04, 0.3), (0.215, -0.07, 0.37)], 0.044, 0.005, 26)
    c.horn([(0.1, 0.02, 0.06), (0.16, 0.02, 0.045), (0.2, 0.02, 0.02)], 0.03, 0.006, 8)
    ob = c.fold("buffalo", 640)
    ob.data.materials.append(M["paint"])
    decal(ob, "brow", [[(0, 0.13), (0.05, 0.12), (0.034, 0.066), (0.012, 0.03), (0, -0.03)]], M["dark"], 0.002).parent = ob
    decal(ob, "muzzle", [[(0, -0.064), (0.03, -0.062), (0.058, -0.082), (0.05, -0.12), (0.0, -0.132)]], M["dark"], 0.002).parent = ob
    decal(ob, "nostril", [[(0.02, -0.082), (0.04, -0.078), (0.046, -0.094), (0.03, -0.1)]], M["glow"], 0.005).parent = ob
    decal(ob, "socket", [[(0.03, 0.006), (0.036, 0.034), (0.094, 0.052), (0.096, 0.022), (0.062, 0.0)]], M["dark"], 0.002).parent = ob
    decal(ob, "eyes", [[(0.041, 0.012), (0.05, 0.026), (0.086, 0.038), (0.084, 0.024), (0.062, 0.01)]], M["glow"], 0.0055).parent = ob
    decal(ob, "ring", [[(0.225, 0.17), (0.262, 0.166), (0.27, 0.19), (0.235, 0.196)]], M["pale"], 0.003).parent = ob
    return ob


def falcon(M):
    c = Clay()
    c.ball((0, 0.02, 0.02), (0.108, 0.12, 0.122))
    c.ball((0.055, -0.045, 0.04), (0.056, 0.05, 0.03), (0, 26, 22))
    c.ball((0.05, -0.04, -0.03), (0.055, 0.06, 0.055))
    c.horn([(0, -0.07, 0.03), (0, -0.14, 0.012), (0, -0.182, -0.036), (0, -0.172, -0.092)], 0.046, 0.006, 20)
    c.ball((0, -0.105, -0.045), (0.03, 0.045, 0.022))
    for i, (x, z, l) in enumerate(((0.05, 0.13, 0.07), (0.082, 0.105, 0.085), (0.1, 0.065, 0.09))):
        c.horn([(x * 0.85, 0.02, z * 0.8), (x + l * 0.35, 0.07, z + l * 0.4), (x + l * 0.6, 0.13, z + l * 0.7)], 0.026, 0.004, 9)
    ob = c.fold("falcon", 620)
    ob.data.materials.append(M["paint"])
    decal(ob, "beak", [[(0, 0.022), (0.03, 0.012), (0.034, -0.02), (0.016, -0.06), (0, -0.096)]], M["pale"], 0.002).parent = ob
    decal(ob, "tear", [[(0.04, 0.0), (0.09, 0.004), (0.094, -0.04), (0.074, -0.1), (0.058, -0.05)]], M["dark"], 0.002).parent = ob
    decal(ob, "crown", [[(0, 0.14), (0.03, 0.134), (0.018, 0.07), (0, 0.044)], [(0.048, 0.126), (0.066, 0.112), (0.046, 0.078), (0.03, 0.072)]], M["dark"], 0.002).parent = ob
    decal(ob, "socket", [[(0.03, 0.012), (0.036, 0.04), (0.096, 0.062), (0.098, 0.026), (0.068, 0.004)]], M["dark"], 0.003).parent = ob
    decal(ob, "eyes", [[(0.04, 0.019), (0.05, 0.034), (0.09, 0.049), (0.088, 0.03), (0.066, 0.014)]], M["glow"], 0.0065).parent = ob
    return ob


def dragon(M):
    c = Clay()
    c.ball((0, 0.02, 0.02), (0.106, 0.112, 0.112))
    c.ball((0, -0.09, -0.028), (0.058, 0.085, 0.042), (10, 0, 0))
    c.ball((0.032, -0.155, -0.012), (0.028, 0.03, 0.026))
    c.ball((0, -0.08, -0.095), (0.048, 0.07, 0.024), (12, 0, 0))
    c.ball((0.06, -0.066, 0.05), (0.052, 0.036, 0.022), (0, 26, 20))
    for x, z, l in ((0.03, 0.115, 0.08), (0.085, 0.075, 0.08), (0.102, 0.0, 0.085), (0.095, -0.05, 0.085)):
        c.horn([(x * 0.85, 0.0, z * 0.85), (x + l * 0.5, 0.04, z + l * 0.22), (x + l, 0.09, z + l * 0.5)], 0.03, 0.003, 10)
    c.horn([(0.05, 0.0, 0.11), (0.078, 0.03, 0.19), (0.13, 0.05, 0.25), (0.125, 0.04, 0.33)], 0.027, 0.005, 20)
    c.horn([(0.1, 0.04, 0.21), (0.16, 0.04, 0.235), (0.195, 0.03, 0.28)], 0.018, 0.004, 10)
    c.horn([(0.05, -0.15, -0.03), (0.12, -0.17, -0.045), (0.17, -0.15, 0.01), (0.215, -0.13, -0.01)], 0.0095, 0.004, 26)
    ob = c.fold("dragon", 900, 0.004)
    ob.data.materials.append(M["paint"])
    decal(ob, "ridge", [[(0, 0.12), (0.016, 0.1), (0.01, 0.05), (0.02, 0.02), (0.012, -0.01), (0, -0.016)]], M["pale"], 0.002).parent = ob
    decal(ob, "mouth", [[(0, -0.062), (0.05, -0.052), (0.072, -0.036), (0.066, -0.056), (0.046, -0.076), (0, -0.084)]], M["dark"], 0.003).parent = ob
    decal(ob, "fangs", [[(0.03, -0.054), (0.044, -0.052), (0.038, -0.086)], [(0.012, -0.06), (0.022, -0.058), (0.017, -0.078)]], M["pale"], 0.006).parent = ob
    decal(ob, "nostril", [[(0.022, -0.006), (0.04, 0.0), (0.046, -0.014), (0.032, -0.02)]], M["dark"], 0.003).parent = ob
    decal(ob, "socket", [[(0.026, 0.008), (0.032, 0.036), (0.094, 0.06), (0.096, 0.026), (0.062, 0.002)]], M["dark"], 0.003).parent = ob
    decal(ob, "eyes", [[(0.036, 0.015), (0.046, 0.03), (0.087, 0.047), (0.085, 0.029), (0.06, 0.011)]], M["glow"], 0.0065).parent = ob
    return ob


MASKS = {"tiger": tiger, "buffalo": buffalo, "falcon": falcon, "dragon": dragon}
