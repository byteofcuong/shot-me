"""Builds one figure and saves it. blender -b --python tools/key-art/build.py -- KIND GUNS_DIR OUT_DIR"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
sys.dont_write_bytecode = True
import bpy

import stage
from figure import CAST, figure

kind, guns, out = sys.argv[sys.argv.index("--") + 1 :][:3]
stage.reset()
figure(kind, guns, **CAST[kind])
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(pathlib.Path(out).resolve() / f"{kind}.blend"), compress=True)
