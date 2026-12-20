"""Export an OSNet re-ID checkpoint (Torchreid) to ONNX for the /lab page.

Optional: the lab works without it (colour histogram + MobileNet). Run on your own machine:

    python -m venv .venv && . .venv/bin/activate
    pip install torch torchvision onnx gdown
    pip install git+https://github.com/KaiyangZhou/deep-person-reid.git
    # Download osnet_x0_25 trained on MSMT17 from the Torchreid model zoo
    # (https://kaiyangzhou.github.io/deep-person-reid/MODEL_ZOO), then:
    python tools/export_osnet.py --weights osnet_x0_25_msmt17.pth --out apps/web/public/models/osnet_x0_25.onnx

Not run in CI. Input 1x3x256x128 (ImageNet-normalised RGB), output 1x512 feature (L2-normalised in the app).
"""
import argparse

import torch
from torchreid.models import build_model
from torchreid.utils import load_pretrained_weights


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", required=True)
    ap.add_argument("--arch", default="osnet_x0_25")
    ap.add_argument("--out", default="apps/web/public/models/osnet_x0_25.onnx")
    args = ap.parse_args()

    model = build_model(args.arch, num_classes=1000, pretrained=False)
    load_pretrained_weights(model, args.weights)
    model.eval()  # eval mode returns the feature vector, not class logits

    dummy = torch.randn(1, 3, 256, 128)
    torch.onnx.export(
        model,
        dummy,
        args.out,
        input_names=["input"],
        output_names=["feature"],
        opset_version=17,
        dynamic_axes=None,
    )
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
