# /// script
# requires-python = ">=3.12"
# dependencies = ["onnx>=1.17", "numpy", "safetensors"]
# ///
"""Say whether the ONNX files of a line reader have the weights of its original, number for number.

    uv run tools/export-trocr/same_weights.py model.safetensors encoder.onnx decoder.onnx

`model.safetensors` is the file of the original model. Nothing was rounded in the conversion, so every weight has to be
there bit for bit, as it stands or turned on its side. It ends with an error if one has no equal in the original.
"""

from __future__ import annotations

import hashlib
import sys

import numpy as np
import onnx
from onnx import numpy_helper
from safetensors import safe_open

FEWEST = 64
"""Smaller tensors are numbers of the graph itself, such as shapes and scales."""


def mark(weight: np.ndarray) -> bytes:
    return hashlib.sha256(np.ascontiguousarray(weight)).digest()


def is_positions(weight: np.ndarray) -> bool:
    """Whether it is the table of sines and cosines for a word's place, which is worked out and not in the original."""
    if weight.ndim != 2 or weight.shape[1] % 2:
        return False
    rows, half = weight.shape[0], weight.shape[1] // 2
    pace = np.exp(np.arange(half) * -(np.log(10_000) / (half - 1)))
    angles = np.arange(rows)[:, None] * pace
    table = np.concatenate([np.sin(angles), np.cos(angles)], axis=1)
    # The row of the filler, which has no place, is empty.
    filled = np.any(weight != 0, axis=1)
    return filled.sum() >= rows - 1 and np.allclose(weight[filled], table[filled], atol=2e-4)


def originals(path: str) -> set[bytes]:
    found = set()
    with safe_open(path, "np") as file:
        for name in sorted(file.keys()):
            weight = file.get_tensor(name)
            if weight.dtype == np.float32:
                found |= {mark(weight), mark(weight.T)}
    return found


def main(original: str, graphs: list[str]) -> None:
    known = originals(original)
    strange, numbers, count = [], 0, 0
    for graph in graphs:
        for tensor in onnx.load(graph).graph.initializer:
            weight = numpy_helper.to_array(tensor)
            if weight.dtype.kind != "f" or weight.size < FEWEST:
                continue
            count, numbers = count + 1, numbers + weight.size
            if mark(weight) in known:
                continue
            if is_positions(weight):
                print(f"{tensor.name} {weight.shape} is the table of places")
            else:
                strange.append(f"{tensor.name} {weight.shape}")
    print(f"{count} weights, {numbers:,} numbers")
    if strange or not count:
        sys.exit(f"{len(strange)} have no equal in the original: {strange[:8]}")
    print("All are the original's.")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
