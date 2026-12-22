"""Modelling with distance fields: solids are numbers on a grid, so shapes can be cut and blended freely."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector


class Grid:
    """A box of sample points; `vox` is the distance between them in metres."""

    def __init__(self, lo, hi, vox):
        self.lo, self.vox = lo, vox
        ax = [np.arange(a, b + vox, vox, dtype=np.float32) for a, b in zip(lo, hi)]
        self.x = ax[0][:, None, None]
        self.y = ax[1][None, :, None]
        self.z = ax[2][None, None, :]
        self.shape = tuple(len(a) for a in ax)
        self.ax = np.abs(self.x)


def smax(a, b, r):
    if r <= 0:
        return np.maximum(a, b)
    h = np.maximum(r - np.abs(a - b), 0) / r
    return np.maximum(a, b) + h * h * r * 0.25


def smin(a, b, r):
    return -smax(-a, -b, r)


def solid(name, field, g, mat, parent=None, angle=28):
    """The surface where the field is zero, as a mesh object."""
    import openvdb

    d = np.broadcast_to(field / g.vox, g.shape)
    # Only the part of the box with something in it, as a thin band around the surface.
    near = d < 3
    box = [np.flatnonzero(near.any(axis=tuple(j for j in range(3) if j != i))) for i in range(3)]
    lo = [max(0, int(q[0]) - 1) for q in box]
    d = d[tuple(slice(a, int(q[-1]) + 2) for a, q in zip(lo, box))]
    grid = openvdb.FloatGrid(3.0)
    grid.copyFromArray(np.ascontiguousarray(np.clip(d, -3, 3), dtype=np.float32))
    pts, tris, quads = grid.convertToPolygons(0.0, 0.0)
    pts = (np.asarray(pts) + np.asarray(lo)) * g.vox + np.asarray(g.lo)
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts.tolist(), [], np.asarray(tris)[:, ::-1].tolist() + np.asarray(quads)[:, ::-1].tolist())
    return _object(name, me, mat, parent, angle)


def _object(name, me, mat, parent, angle):
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    if angle:
        me.set_sharp_from_angle(angle=math.radians(angle))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(mat)
    ob.parent = parent
    return ob


def horn(name, pts, r0, r1, mat, parent, sides=6, n=40, flat=0.75, twist=0.0, power=1.0, mirror=True):
    """A tapering horn with hard edges along it."""
    pts = [Vector(p) for p in pts]

    def at(t):
        t = t * (len(pts) - 1)
        k = min(int(t), len(pts) - 2)
        f = t - k
        p0, p1, p2, p3 = pts[max(k - 1, 0)], pts[k], pts[k + 1], pts[min(k + 2, len(pts) - 1)]
        return 0.5 * ((2 * p1) + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f**3)

    out = []
    for s in (1, -1) if mirror else (1,):
        bm = bmesh.new()
        up = Vector((0, -1, 0.2)).normalized()
        rings = []
        for i in range(n + 1):
            t = i / n
            c, d = at(t), (at(min(1, t + 0.01)) - at(max(0, t - 0.01))).normalized()
            a = (up - d * up.dot(d)).normalized()
            up = a
            b = d.cross(a)
            r = r0 + (r1 - r0) * t**power
            ring = []
            for k in range(sides):
                q = k / sides * math.tau + twist * t
                p = c + a * math.cos(q) * r + b * math.sin(q) * r * flat
                ring.append(bm.verts.new((p.x * s, p.y, p.z)))
            rings.append(ring)
        for r, q in zip(rings, rings[1:]):
            for k in range(sides):
                bm.faces.new((r[k], r[(k + 1) % sides], q[(k + 1) % sides], q[k]))
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        ob = _object(name, me, mat, parent, 24)
        bv = ob.modifiers.new("b", "BEVEL")
        bv.width, bv.segments, bv.limit_method, bv.angle_limit = min(r0, 0.02) * 0.09, 2, "ANGLE", math.radians(24)
        out.append(ob)
    return out


def other_side(ob):
    """The same thing on the other side of the body."""
    me = ob.data.copy()
    me.transform(Matrix.Diagonal((-1, 1, 1, 1)))
    me.flip_normals()
    twin = bpy.data.objects.new(ob.name, me)
    bpy.context.scene.collection.objects.link(twin)
    twin.parent = ob.parent
    return twin
