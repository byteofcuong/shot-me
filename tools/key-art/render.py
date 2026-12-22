"""Pictures of the players: a knee-up figure and a close-up of the helmet, in both team colours, and the app icon.

    blender -b --python tools/key-art/render.py -- OUT cone plain      writes OUT/pics/<mask>-<team>.png and -face.png
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import bpy

import stage
from member import assemble

folder, *names = sys.argv[sys.argv.index("--") + 1 :]
out = pathlib.Path(folder).resolve()
for name in names:
    wide = name == "cone"
    for team, colour in (("red", stage.RED), ("blue", stage.BLUE)):
        assemble(out, name, colour)
        cam = stage.studio(960, 1200, 1.44)
        stage.shoot(cam, (0, -6, 1.5), (0, 0, 1.365), out / f"pics/{name}-{team}.png")
        for ob in bpy.context.scene.objects:  # only head and shoulders up close
            if ob.type == "MESH" and ob.data.materials and ob.data.materials[0].name.split(".")[0] in ("gun", "glove") and ob.name != "skin":
                ob.hide_render = True
        size = bpy.context.scene.render
        cam.data.ortho_scale = 0.62 if wide else 0.42
        icon = wide and team == "red"
        size.resolution_x = size.resolution_y = 1024 if icon else 320
        stage.shoot(cam, (0, -6, 1.9), (0, 0, 1.83 if wide else 1.775), out / f"pics/{name}-{team}-face.png")
