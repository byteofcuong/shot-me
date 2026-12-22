"""Renders the squad on the home screen (apps/web/public/art/squad.webp) as a thermal camera would see it.

Everything is made here from simple solids: no photo, no third-party asset. Needs numpy and Pillow.
usage: python render.py OUT.webp [scale]
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

OUT = sys.argv[1]
S = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
W, H = int(720 * S), int(900 * S)
rng = np.random.default_rng(7)

# Thermal palette, cold to hot; the same stops are the app's colours (styles.css).
STOPS = [(0, "0d0716"), (0.16, "1f0b45"), (0.33, "5a1290"), (0.5, "c4166f"), (0.64, "ff3b3b"), (0.78, "ff8a18"), (0.9, "ffd21a"), (1, "fffbe6")]


def palette(t):
    xs = [s[0] for s in STOPS]
    rgb = np.array([[int(c[i : i + 2], 16) for i in (0, 2, 4)] for _, c in STOPS], float)
    return np.stack([np.interp(t, xs, rgb[:, k]) for k in range(3)], -1)


def v(*a):
    return np.array(a, float)


def capsule(p, a, b, ra, rb):
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


def ellipsoid(p, c, r):
    q = p - c
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def box(p, c, b, r):
    q = np.abs(p - c) - b + r
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h), h


# (shape, heat, blend). Skin glows, cloth is warm, armour and steel are cold.
def soldier(p):
    parts = [
        (capsule(p, v(-0.1, 0.94, 0), v(-0.23, 0.5, 0.14), 0.12, 0.08), 0.6, 0.05),
        (capsule(p, v(-0.23, 0.5, 0.14), v(-0.27, 0.1, 0.02), 0.075, 0.055), 0.52, 0.03),
        (capsule(p, v(0.1, 0.94, 0), v(0.25, 0.52, 0.02), 0.12, 0.08), 0.6, 0.05),
        (capsule(p, v(0.25, 0.52, 0.02), v(0.36, 0.1, -0.2), 0.075, 0.055), 0.5, 0.03),
        (ellipsoid(p, v(-0.235, 0.52, 0.2), v(0.062, 0.085, 0.045)), 0.2, 0.012),  # knee pads
        (ellipsoid(p, v(0.255, 0.53, 0.085), v(0.062, 0.085, 0.045)), 0.2, 0.012),
        (capsule(p, v(-0.27, 0.06, 0), v(-0.29, 0.045, 0.15), 0.06, 0.05), 0.26, 0.02),
        (capsule(p, v(0.36, 0.06, -0.22), v(0.4, 0.045, -0.08), 0.06, 0.05), 0.26, 0.02),
        (ellipsoid(p, v(0, 0.98, 0), v(0.19, 0.14, 0.14)), 0.6, 0.06),
        (ellipsoid(p, v(0, 1.24, 0.02), v(0.2, 0.26, 0.135)), 0.72, 0.06),
        (ellipsoid(p, v(0, 1.44, 0.0), v(0.23, 0.075, 0.1)), 0.7, 0.05),  # shoulders
        (box(p, v(0, 1.28, 0.05), v(0.185, 0.2, 0.15), 0.065), 0.36, 0.02),  # vest
        (box(p, v(0, 1.33, 0.2), v(0.115, 0.1, 0.02), 0.015), 0.28, 0.008),
        (box(p, v(-0.115, 1.14, 0.21), v(0.048, 0.07, 0.036), 0.016), 0.2, 0.006),  # pouches
        (box(p, v(0.0, 1.14, 0.215), v(0.048, 0.07, 0.036), 0.016), 0.2, 0.006),
        (box(p, v(0.115, 1.14, 0.21), v(0.048, 0.07, 0.036), 0.016), 0.2, 0.006),
        (box(p, v(0, 1.0, 0.02), v(0.2, 0.034, 0.155), 0.025), 0.18, 0.01),  # belt
        (capsule(p, v(0.215, 0.98, 0.03), v(0.225, 0.8, 0.05), 0.04, 0.032), 0.2, 0.012),  # holster
        (capsule(p, v(-0.23, 1.44, 0.02), v(-0.39, 1.2, 0.17), 0.09, 0.066), 0.66, 0.05),
        (capsule(p, v(-0.39, 1.2, 0.17), v(-0.11, 1.35, 0.33), 0.064, 0.044), 0.82, 0.03),
        (capsule(p, v(0.23, 1.44, 0.04), v(0.32, 1.18, 0.28), 0.09, 0.066), 0.66, 0.05),
        (capsule(p, v(0.32, 1.18, 0.28), v(0.0, 1.36, 0.6), 0.064, 0.044), 0.82, 0.03),
        (ellipsoid(p, v(-0.255, 1.45, 0.03), v(0.088, 0.08, 0.1)), 0.32, 0.012),  # shoulder plates
        (ellipsoid(p, v(0.255, 1.45, 0.05), v(0.088, 0.08, 0.1)), 0.32, 0.012),
        (ellipsoid(p, v(-0.085, 1.36, 0.35), v(0.05, 0.056, 0.055)), 1.0, 0.02),  # hands
        (ellipsoid(p, v(-0.02, 1.365, 0.62), v(0.05, 0.05, 0.065)), 1.0, 0.02),
        (capsule(p, v(0, 1.48, 0.03), v(-0.02, 1.6, 0.06), 0.068, 0.06), 0.95, 0.03),
        (ellipsoid(p, v(-0.03, 1.655, 0.085), v(0.08, 0.108, 0.097)), 1.02, 0.03),  # face
        (np.maximum(ellipsoid(p, v(-0.03, 1.7, 0.065), v(0.122, 0.118, 0.14)), 1.69 - p[..., 1] - 0.35 * (0.06 - p[..., 2])), 0.2, 0.008),  # helmet
        (capsule(p, v(-0.145, 1.66, 0.06), v(-0.145, 1.67, 0.05), 0.035, 0.035), 0.16, 0.008),  # headset
        (capsule(p, v(0.085, 1.66, 0.06), v(0.085, 1.67, 0.05), 0.035, 0.035), 0.16, 0.008),
        (box(p, v(-0.03, 1.674, 0.178), v(0.07, 0.027, 0.022), 0.014), 0.1, 0.006),  # goggles
        # rifle, along z
        (box(p, v(-0.05, 1.45, 0.3), v(0.024, 0.042, 0.2), 0.01), 0.2, 0.005),
        (box(p, v(-0.05, 1.42, 0.04), v(0.02, 0.05, 0.1), 0.012), 0.16, 0.005),
        (box(p, v(-0.05, 1.455, 0.62), v(0.028, 0.032, 0.16), 0.01), 0.34, 0.005),
        (box(p, v(-0.05, 1.33, 0.44), v(0.016, 0.09, 0.035), 0.01), 0.2, 0.005),
        (box(p, v(-0.05, 1.525, 0.33), v(0.022, 0.026, 0.07), 0.012), 0.14, 0.004),
        (capsule(p, v(-0.05, 1.46, 0.76), v(-0.05, 1.46, 0.98), 0.014, 0.014), 0.86, 0.004),
        (capsule(p, v(-0.05, 1.46, 0.95), v(-0.05, 1.46, 1.02), 0.022, 0.022), 1.0, 0.004),
    ]
    d, heat, _ = parts[0]
    heat = np.full(d.shape, heat)
    for e, t, k in parts[1:]:
        d, h = smin(d, e, k)
        heat = heat * h + t * (1 - h)
    return d, heat


def turn(p, yaw):
    c, s = np.cos(yaw), np.sin(yaw)
    return np.stack([c * p[..., 0] - s * p[..., 2], p[..., 1], s * p[..., 0] + c * p[..., 2]], -1)


def figure(pos, yaw, mirror, temp, eye, rays):
    """Heat picture and coverage of one soldier. Only rays that pass near them are marched."""
    centre = np.array(pos) + v(0, 0.9, 0.2)
    oc = centre - eye
    along = rays @ oc
    near = np.linalg.norm(oc - along[..., None] * rays, axis=-1) < 1.25
    r = rays[near]
    t = np.maximum(along[near] - 1.4, 0.05)
    local = lambda q: turn(q - np.array(pos), yaw) * v(-1 if mirror else 1, 1, 1)
    alive = np.ones(t.shape, bool)
    closest = np.full(t.shape, 9.0)
    for _ in range(70):
        d, _h = soldier(local(eye + t[alive][:, None] * r[alive]))
        closest[alive] = np.minimum(closest[alive], d)
        t[alive] += d * 0.9
        idx = np.flatnonzero(alive)
        alive[idx[(d < 0.0008) | (t[alive] > along[near][alive] + 1.6)]] = False
        if not alive.any():
            break
    p = eye + t[:, None] * r
    d, heat = soldier(local(p))
    hit = d < 0.004
    e = 0.004
    n = np.stack([soldier(local(p + v(*(e if i == k else 0 for i in range(3)))))[0] - d for k in range(3)], -1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
    facing = np.clip(-(n * r).sum(-1), 0, 1)
    # Heat falls off towards the edges; a little light from above keeps the forms readable.
    value = heat * (0.42 + 0.58 * facing**0.8) + 0.07 * np.clip(n[:, 1], 0, 1) - 0.05 * np.clip(-n[:, 1], 0, 1)
    img = np.zeros(rays.shape[:2])
    cov = np.zeros(rays.shape[:2])
    img[near] = np.where(hit, value * temp, 0)
    cov[near] = np.where(hit, 1, np.clip(1 - closest / (0.0035), 0, 1) * 0.0)
    return img, cov


def main():
    y, x = np.mgrid[0:H, 0:W]
    u = (x - W / 2) / H
    w = (H * 0.5 - y) / H
    eye = v(0, 0.98, 2.62)
    rays = np.stack([u * 0.98, w * 0.98 + 0.1, -np.ones_like(u)], -1)
    rays /= np.linalg.norm(rays, axis=-1, keepdims=True)

    # Cold ground and air, a band of leftover warmth at the horizon.
    horizon = -0.08
    img = 0.05 + 0.16 * np.exp(-((w - horizon) ** 2) / 0.012) + 0.07 * np.clip(horizon - w, 0, 1)
    blob = np.array(Image.fromarray((rng.random((14, 11)) * 255).astype("uint8")).resize((W, H), Image.BICUBIC), float) / 255
    img += 0.07 * (blob - 0.5)
    glow = np.zeros_like(img)
    squad = [
        ((-0.74, 0, -1.0), 0.34, False, 0.72),
        ((0.78, 0, -0.8), -0.4, True, 0.78),
        ((0.02, 0, 0.0), 0.24, False, 1.0),
    ]
    for pos, yaw, mirror, temp in squad:
        fig, cov = figure(pos, yaw, mirror, temp, eye, rays)
        soft = np.array(Image.fromarray((cov * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(0.8 * S)), float) / 255
        halo = np.array(Image.fromarray((np.clip(fig, 0, 1) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(26 * S)), float) / 255
        img = np.maximum(img, 0) * (1 - soft) + np.where(cov > 0, fig, 0) * soft
        glow += halo * temp
        # Their warmth on the ground.
    img = img + 0.34 * glow
    # The sensor: faint rows and grain.
    img += rng.normal(0, 0.012, img.shape) + 0.012 * np.sin(y / S * np.pi / 1.5)
    img = np.clip(img, 0, 1)
    rgb = palette(img)
    Image.fromarray(rgb.astype("uint8")).save(OUT, quality=82, method=6)


main()
