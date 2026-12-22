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
load(figures, "falcon", (0.37, -0.02, 0.06), -12)
load(figures, "dragon", (-0.42, 0.02, 0.03), 14)
load(figures, "buffalo", (0.07, 0.4, 0.2), -4, 1.22)

S.light((-1.3, -2.8, 2.6), (0, 0, 1.45), "#fff0dc", 120, 0.6)
S.light((0.6, -2.4, 0.6), (0, 0, 1.3), "#ff7a3a", 34, 0.8)
S.light((1.9, 1.5, 2.0), (0.1, 0, 1.4), "#ff2f9a", 420, 0.7)
S.light((-1.9, 1.5, 2.0), (-0.1, 0, 1.4), "#3f6bff", 460, 0.7)
S.light((0, 2.2, 3.2), (0, 0, 1.6), "#ffb060", 300, 1.2)
S.camera((-0.02, -1.95, 1.34), (0.0, 0, 1.69), 37, focus=1.6, fstop=5.6)
w = int(width)
size = (w, int(w * 0.98), int(samples))
if sys.argv[-1] == "heat":
    S.thermal()
    S.render(out, *size, view="Standard", look="None", world_power=0)
else:
    S.render(out, *size, world="#4a3a7a", world_power=0.7)
