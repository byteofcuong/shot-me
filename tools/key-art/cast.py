"""The four players of a team: helmet, gun and pose. Angles are degrees, places are metres, X is the player's left."""

_STAND = {"thigh.L": (0, 0, -8), "thigh.R": (0, 0, 8)}

# gun: where its trigger sits (`at`), where the barrel points (`fwd`), which way is up.
# elbows: points the left and right elbows turn towards. bones: turns of single bones.
CAST = {
    # rifle across the body
    "plain": dict(
        gun="rifle", at=(-0.115, -0.235, 1.235), fwd=(0.74, -0.36, -0.50), up=(0.35, -0.25, 0.9), elbows=((0.85, -0.02, 1.12), (-0.85, 0.25, 1.10)),
        bones={**_STAND, "chest": (0, -6, 0), "spine": (2, -3, 0), "neck": (6, 6, 0), "head": (4, 4, 0)},
    ),
    # aiming just past the viewer
    "slit": dict(
        gun="auto-shotgun", at=(-0.075, -0.27, 1.475), fwd=(0.16, -1, -0.02), up=(0, 0, 1), elbows=((0.60, -0.05, 1.0), (-0.80, 0.10, 1.15)),
        bones={**_STAND, "chest": (4, -14, 0), "spine": (5, -6, 0), "neck": (6, 12, -4), "head": (2, 6, -6)},
    ),
    # muzzle up
    "lens": dict(
        gun="marksman", at=(-0.13, -0.235, 1.16), fwd=(0.50, -0.12, 0.86), up=(-0.80, -0.35, 0.4), elbows=((0.85, -0.1, 1.0), (-0.70, 0.25, 0.95)),
        bones={"thigh.L": (0, 0, -6), "thigh.R": (0, 0, 5), "chest": (-2, 7, 0), "spine": (0, 4, 0), "neck": (2, -8, 0), "head": (2, -8, 0)},
    ),
    # at rest, muzzle down
    "cone": dict(
        gun="heavy-rifle", at=(-0.125, -0.205, 1.185), fwd=(0.52, -0.24, -0.80), up=(0.65, -0.55, 0.52), elbows=((0.80, 0.05, 1.0), (-0.80, 0.25, 1.0)),
        bones={"thigh.L": (0, 0, -7), "thigh.R": (0, 0, 7), "chest": (3, 0, 0), "spine": (1, 0, 0), "neck": (9, -4, 0), "head": (9, -4, 0)},
    ),
}  # fmt: skip

# Where the gloves of the game's guns sit: grip (along, up), support hand (along, up), size of the handguard.
GRIPS = {
    "rifle": (-0.034, -0.014, 0.30, 0.012, 0.026),
    "auto-shotgun": (-0.046, -0.016, 0.33, 0.012, 0.026),
    "marksman": (-0.036, -0.014, 0.31, 0.012, 0.022),
    "heavy-rifle": (-0.05, -0.014, 0.29, 0.006, 0.022),
}
