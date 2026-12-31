# /// script
# requires-python = ">=3.12"
# dependencies = ["torch==2.10.0", "ultralytics==8.4.268", "onnx", "numpy"]
# ///
"""Export Riksarkivet's line finder, a YOLO26 model, to the ONNX file that ra-atr's worker for lines loads.

    uv run tools/export-line-finder/export_line_finder.py model.pt lines.onnx

`model.pt` is the file of https://huggingface.co/Riksarkivet/yolo26s-handwritten-lines-2. What comes out:

  images   [1, 3, 1024, 1024]   red, green and blue from 0 to 1, the page in the middle of a grey square
  output0  [1, 37, 21504]       for each box its middle, width and height, how sure it is, and 32 numbers for its mask
  output1  [1, 32, 256, 256]    the masks that those numbers are for
"""

import importlib
import sys

import torch
from torch.serialization import get_unsafe_globals_in_checkpoint, safe_globals

SIZE = 1024
"""What the model was trained at."""
KNOWN = ("torch.nn.", "ultralytics.nn.", "ultralytics.utils.")
"""A torch file can name any code to be run. Only layers of these packages are let in."""


def load(path: str) -> torch.nn.Module:
    """The model in the file, ready to be used."""
    names = get_unsafe_globals_in_checkpoint(path)
    if odd := [name for name in names if not name.startswith(KNOWN)]:
        raise ValueError(f"The file wants more than layers of a model: {odd}")
    layers = [getattr(importlib.import_module(module), name) for module, _, name in (n.rpartition(".") for n in names)]
    with safe_globals(layers):
        checkpoint = torch.load(path, map_location="cpu", weights_only=True)
    return (checkpoint.get("ema") or checkpoint["model"]).float().eval().fuse(verbose=False)


def export(source: str, target: str) -> None:
    """Write the model of `source` as an ONNX file."""
    model = load(source)
    for layer in model.modules():
        if hasattr(layer, "export"):
            layer.export, layer.format = True, "onnx"
    picture = torch.zeros(1, 3, SIZE, SIZE)
    with torch.no_grad():
        model(picture)
    torch.onnx.export(
        model,
        (picture,),
        target,
        input_names=["images"],
        output_names=["output0", "output1"],
        opset_version=17,
        dynamo=False,
    )


if __name__ == "__main__":
    export(*sys.argv[1:3])
