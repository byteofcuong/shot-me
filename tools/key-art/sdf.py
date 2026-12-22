"""Hard-surface modelling with distance fields: solids are numbers on a grid, so plates can be cut, layered and bevelled freely."""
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


def hull(g, pts, r=0.0, mirror=True):
    """The convex solid around points. `r` rounds its edges. Mirrored solids are given by their x >= 0 half."""
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
        if mirror:
            bm.verts.new((-p[0], p[1], p[2]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bm.normal_update()
    c = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    planes = []
    for f in bm.faces:
        n = f.normal.copy()
        if n.length < 0.5:
            continue
        d = n.dot(f.verts[0].co)
        if n.dot(c) > d:
            n, d = -n, -d
        if not any((n - m).length < 1e-3 and abs(d - e) < 1e-4 for m, e in planes):
            planes.append((n, d))
    bm.free()
    out = np.full(g.shape, -1e3, np.float32)
    for n, d in planes:
        out = smax(out, n.x * g.x + n.y * g.y + n.z * g.z - (d - r * 0.3), r)
    return out


def smax(a, b, r):
    if r <= 0:
        return np.maximum(a, b)
    h = np.maximum(r - np.abs(a - b), 0) / r
    return np.maximum(a, b) + h * h * r * 0.25


def smin(a, b, r):
    return -smax(-a, -b, r)


def poly(u, v, pts):
    """Signed distance to a polygon; `u` and `v` broadcast against each other."""
    n = len(pts)
    d = None
    inside = None
    for i in range(n):
        (ax, ay), (bx, by) = pts[i], pts[(i + 1) % n]
        ex, ey = bx - ax, by - ay
        wx, wy = u - ax, v - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        q = (wx - ex * t) ** 2 + (wy - ey * t) ** 2
        d = q if d is None else np.minimum(d, q)
        flip = ((ay > v) != (by > v)) & (wx < ex * wy / (ey if ey else 1e-12))
        inside = flip if inside is None else inside ^ flip
    return np.where(inside, -np.sqrt(d), np.sqrt(d)).astype(np.float32)


def front(g, pts):
    """A shape drawn in the front view (x, z), the same on both sides."""
    return poly(g.ax, g.z, pts)


def side(g, pts):
    """A shape drawn in the side view (y, z)."""
    return poly(g.y, g.z, pts)


def plate(base, lift, thick, region, bevel=0.002):
    """A sheet of armour that follows `base`, `lift` above it, cut to `region`."""
    return smax(smax(base - lift - thick, lift - base, 0.0), region, bevel)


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


def frame(at, tip, up):
    """Local axes for a blade: u points to `tip`, w is as close to `up` as it can be."""
    u = (Vector(tip) - Vector(at)).normalized()
    w = (Vector(up) - u * u.dot(Vector(up))).normalized()
    v = w.cross(u)
    m = Matrix((u, v, w)).transposed().to_4x4()
    m.translation = Vector(at)
    return m


def blade(name, outline, thick, mat, parent, at, tip, up, mirror=True, bend=0.0, n=14):
    """A knife with a hard ridge down each face. `outline` is (u, v) from its root, passing each u once on the way out
    to the tip and once on the way back. `bend` curls it towards `up`."""
    m = frame(at, tip, up)
    k = max(range(len(outline)), key=lambda i: outline[i][0])
    low, high = outline[: k + 1], list(reversed(outline[k:]))
    end = outline[k][0]
    us = sorted({p[0] for p in outline} | {end * i / n for i in range(n) if end * i / n > outline[0][0]})
    lo, hi = ([float(np.interp(u, [p[0] for p in e], [p[1] for p in e])) for u in us] for e in (low, high))
    widest = max(h - l for l, h in zip(lo, hi))
    out = []
    for s in (1, -1) if mirror else (1,):
        bm = bmesh.new()
        rows = []
        for u, l, h in zip(us, lo, hi):
            c, z = bend * max(0, u) ** 2, thick * ((h - l) / widest) ** 0.6
            rows.append([bm.verts.new(p) for p in ((u, l, c), (u, (l + h) / 2, c + z), (u, h, c), (u, (l + h) / 2, c - z))])
        for a, b in zip(rows, rows[1:]):
            for i in range(4):
                bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
        bm.faces.new(rows[0])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.transform(Matrix.Diagonal((s, 1, 1, 1)) @ m)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        ob = _object(name, me, mat, parent, 14)
        bv = ob.modifiers.new("b", "BEVEL")
        bv.width, bv.segments, bv.limit_method, bv.angle_limit = 0.0006, 1, "ANGLE", math.radians(20)
        out.append(ob)
    return out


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


def shard(name, pts, mat, parent, at=None, bevel=0.003, mirror=False):
    """A cheap convex plate around points, with bevelled edges. `at` is a matrix the points are given in."""
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
        if mirror:
            bm.verts.new((-p[0], p[1], p[2]))
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.02, verts=bm.verts, edges=bm.edges)
    if at:
        bm.transform(at)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = _object(name, me, mat, parent, 24)
    bv = ob.modifiers.new("b", "BEVEL")
    bv.width, bv.segments, bv.limit_method, bv.angle_limit = bevel, 2, "ANGLE", math.radians(20)
    return ob


def other_side(ob):
    """The same thing on the other side of the body."""
    me = ob.data.copy()
    me.transform(Matrix.Diagonal((-1, 1, 1, 1)))
    me.flip_normals()
    twin = bpy.data.objects.new(ob.name, me)
    bpy.context.scene.collection.objects.link(twin)
    twin.parent = ob.parent
    return twin
