"""The squad on the title screen. blender -b --python tools/key-art/squad.py -- FIGURES_DIR OUT.png WIDTH SAMPLES [heat]"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
sys.dont_write_bytecode = True
import stage as S
from figure import load

figures, out, width, samples = sys.argv[sys.argv.index("--") + 1 :][:4]
S.reset()
load(figures, "tiger", (-0.02, -0.46, 0), 3)
load(figures, "falcon", (0.43, -0.02, 0.04), -14)
load(figures, "dragon", (-0.46, 0.02, 0.02), 16)
load(figures, "buffalo", (-0.04, 0.5, 0.25), -3, 1.2)

S.light((-1.6, -2.6, 2.9), (0, 0, 1.5), "#fff4e6", 210, 0.5)
S.light((0.9, -2.4, 0.7), (0, 0, 1.4), "#ff7a3a", 26, 0.8)
S.light((1.9, 1.5, 2.0), (0.1, 0, 1.45), "#ff1f7a", 420, 0.5)
S.light((-1.9, 1.5, 2.0), (-0.1, 0, 1.45), "#2f5bff", 460, 0.5)
S.light((0, 2.2, 3.2), (0, 0, 1.65), "#ffb060", 200, 1.0)
S.camera((-0.02, -2.15, 1.3), (0.0, 0, 1.72), 36, focus=1.75, fstop=11)
w = int(width)
size = (w, int(w * 0.98), int(samples))
if sys.argv[-1] == "heat":
    S.thermal()
    S.render(out, *size, view="Standard", look="None", world_power=0)
else:
    S.render(out, *size, world="#4a3a7a", world_power=0.7)
