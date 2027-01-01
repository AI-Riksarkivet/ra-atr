# /// script
# requires-python = ">=3.12"
# dependencies = ["torch", "onnx", "numpy"]
# ///
"""Say whether the region finder that ra-atr loads has the weights of Riksarkivet's original.

    uv run tools/region-finder/same_weights.py model.pth regions.onnx

`model.pth` is the file of https://huggingface.co/Riksarkivet/rtmdet_regions, `regions.onnx` that of
https://huggingface.co/Gabriel/htr-finders-onnx. Nobody wrote down how the one was made from the other. A conversion
joins each convolution with the normalisation after it, so that is done here too before the numbers are compared. It ends
with an error if a weight has no equal in the original.
"""

from __future__ import annotations

import pickle
import sys
import types
from collections import defaultdict
from typing import Any

import numpy as np
import onnx
import torch
from onnx import numpy_helper

TOLERANCE = 1e-5
"""How far a weight may lie from the original, as a share of the largest in its tensor: the rounding of 32-bit numbers."""
EPSILON = 1e-5
"""What PyTorch's normalisation adds to the variance."""
TENSOR_PARTS = {
    ("collections", "OrderedDict"),
    ("torch._utils", "_rebuild_tensor_v2"),
    ("torch._utils", "_rebuild_parameter"),
}


class Nothing:
    """Stands for whatever in the file is not a tensor: the file can name any code, and none of it is run."""

    def __init__(self, *_args: object, **_kwargs: object) -> None: ...
    def __setstate__(self, _state: object) -> None: ...


class TensorsOnly(pickle.Unpickler):
    def find_class(self, module: str, name: str) -> Any:
        if (module, name) in TENSOR_PARTS or (
            module == "torch" and name.endswith("Storage")
        ):
            return super().find_class(module, name)
        return Nothing


def original(path: str) -> dict[str, np.ndarray]:
    """The original's tensors, and each convolution joined with its normalisation."""
    reader = types.ModuleType("tensors_only")
    reader.Unpickler = TensorsOnly
    reader.load = lambda file, **options: TensorsOnly(file, **options).load()
    state = torch.load(
        path, map_location="cpu", pickle_module=reader, weights_only=False
    )["state_dict"]
    found = {
        name: tensor.float().numpy()
        for name, tensor in state.items()
        if isinstance(tensor, torch.Tensor)
    }
    for name in [name for name in found if name.endswith(".conv.weight")]:
        norm = name.removesuffix("conv.weight") + "bn."
        if norm + "weight" not in found:
            continue
        scale = found[norm + "weight"] / np.sqrt(found[norm + "running_var"] + EPSILON)
        found[name + " joined"] = found[name] * scale[:, None, None, None]
        found[norm + "bias joined"] = (
            found[norm + "bias"] - found[norm + "running_mean"] * scale
        )
    return found


def main(checkpoint: str, graph: str) -> None:
    by_shape: defaultdict[tuple[int, ...], list[np.ndarray]] = defaultdict(list)
    for tensor in original(checkpoint).values():
        by_shape[tensor.shape].append(tensor)
    weights = {
        w.name: numpy_helper.to_array(w) for w in onnx.load(graph).graph.initializer
    }
    weights = {
        name: w for name, w in weights.items() if w.dtype.kind == "f" and w.size > 1
    }
    far = {
        name: min(
            (float(np.abs(w - o).max() / np.abs(w).max()) for o in by_shape[w.shape]),
            default=np.inf,
        )
        for name, w in weights.items()
    }
    strange = [name for name, distance in far.items() if not distance <= TOLERANCE]
    if strange or not weights:
        sys.exit(
            f"{len(strange)} of {len(weights)} weights have no equal in the original: {strange[:5]}"
        )
    numbers = sum(w.size for w in weights.values())
    print(
        f"All {len(weights)} weights, {numbers:,} numbers, are the original's. The farthest is off by {max(far.values()):.1e}."
    )


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
