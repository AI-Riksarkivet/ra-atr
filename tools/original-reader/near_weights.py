# /// script
# requires-python = ">=3.12"
# dependencies = ["onnx>=1.17", "numpy", "torch", "safetensors"]
# ///
"""Say whether ONNX files with rounded weights were made from a model: in half precision, or in 8 bits.

    uv run tools/original-reader/near_weights.py ORIGINAL.safetensors… GRAPH.onnx…

Every weight of the graphs is looked for in the originals, as it stands, turned on its side, or two or three of them side by
side in one table, as a conversion joins them. It may be as far off as its rounding allows. It ends with an error if one has
no equal.
"""

from __future__ import annotations

import sys
from collections import defaultdict
from collections.abc import Iterator

import numpy as np
import onnx
from onnx import numpy_helper
from safetensors import safe_open

FEWEST = 512
"""Smaller tensors are left out: among few numbers a likeness says little."""
LOOKED_AT = 200
"""So many numbers are compared first, spread over the tensor, before all of them are."""
HALF_PRECISION = 2e-3
"""How far off a weight may be, as a share of the largest in its tensor."""
BASES = (1e4, 1e6)
"""What the waves of a table of places may begin from."""
JOINED = ((1, 1), (1, 1, 1), (2, 1, 1))
"""What share of a joined table each weight has: what is asked, and by what it is found and answered, may differ in width."""


def is_calculated(weight: np.ndarray) -> bool:
    """Whether no model learns it: the numbers 0, 1, 2…, or the table of sines or cosines for a word's place."""
    places = np.arange(weight.shape[0])
    if weight.ndim == 1:
        return np.array_equal(weight, places)
    if weight.ndim > 2:
        return False
    steps = np.arange(weight.shape[1]) / weight.shape[1]
    angles = (places[:, None] * base**-steps for base in BASES)
    return any(np.allclose(weight, wave(each), atol=HALF_PRECISION) for each in angles for wave in (np.sin, np.cos))


def parts_of(table: np.ndarray) -> Iterator[list[np.ndarray]]:
    """The ways in which a table may have been joined from several."""
    for axis in range(table.ndim):
        for shares in JOINED:
            if table.shape[axis] % sum(shares) == 0:
                one = table.shape[axis] // sum(shares)
                yield np.split(table, np.cumsum(shares)[:-1] * one, axis)


class Original:
    def __init__(self, paths: list[str]) -> None:
        self.by_size: defaultdict[int, list[np.ndarray]] = defaultdict(list)
        for path in paths:
            with safe_open(path, "pt") as file:
                for name in sorted(file.keys()):
                    weight = file.get_tensor(name).float().numpy()
                    self.add(weight)
                    if weight.ndim == 2:
                        self.add(weight.T)
                    if weight.ndim == 3:
                        for half in (*weight, *weight.swapaxes(0, 1)):
                            self.add(half)

    def add(self, weight: np.ndarray) -> None:
        self.by_size[weight.size].append(weight)

    def nearest(self, weight: np.ndarray, most: float) -> float:
        """How far the nearest tensor of the original is, at the number that is farthest off; infinite beyond `most`."""
        flat = weight.ravel()
        places = np.linspace(0, flat.size - 1, LOOKED_AT).astype(int)
        best = np.inf
        for known in self.by_size[flat.size]:
            if np.abs(known.flat[places] - flat[places]).max() <= most:
                best = min(best, float(np.abs(known.ravel() - flat).max()))
        return best if best <= most else np.inf

    def distance(self, weight: np.ndarray, most: float) -> float:
        whole = self.nearest(weight, most)
        if whole <= most or weight.ndim > 2:
            return whole
        joined = (max(self.nearest(part, most) for part in parts) for parts in parts_of(weight))
        return min(joined, default=np.inf)


def weights_of(path: str) -> Iterator[tuple[str, np.ndarray, float]]:
    """Each weight as real numbers, and how far its rounding may have moved it."""
    graph = onnx.load(path).graph
    tensors = {tensor.name: tensor for tensor in graph.initializer}
    for node in graph.node:
        if node.op_type == "Constant":
            tensors |= {out: a.t for a in node.attribute for out in node.output if a.name == "value"}
    for name, tensor in tensors.items():
        if np.prod(tensor.dims) < FEWEST or name.endswith("_scale"):
            continue
        weight = numpy_helper.to_array(tensor)
        scale = tensors.get(name.removesuffix("_quantized") + "_scale")
        if weight.dtype in (np.int8, np.uint8) and scale is not None:
            step = numpy_helper.to_array(scale)
            zero = numpy_helper.to_array(tensors[name.removesuffix("_quantized") + "_zero_point"])
            real = (weight.astype(np.float32) - zero.astype(np.float32)) * step
            yield name, real, float(step.max()) * 0.51
        elif weight.dtype.kind == "f":
            yield name, weight.astype(np.float32), float(np.abs(weight).max()) * HALF_PRECISION


def main(originals: list[str], graphs: list[str]) -> None:
    known = Original(originals)
    strange, count, numbers = [], 0, 0
    for graph in graphs:
        for name, weight, most in weights_of(graph):
            if is_calculated(weight):
                continue
            count, numbers = count + 1, numbers + weight.size
            if known.distance(weight, most) > most:
                strange.append(f"{name} {weight.shape}")
    print(f"{count} weights, {numbers:,} numbers")
    if strange or not count:
        sys.exit(f"{len(strange)} have no equal in the original: {strange[:12]}")
    print("All are the original's, but for their rounding.")


if __name__ == "__main__":
    given = sys.argv[1:]
    originals = [path for path in given if path.endswith(".safetensors")]
    graphs = [path for path in given if path.endswith(".onnx")]
    if not originals or not graphs:
        sys.exit(__doc__)
    main(originals, graphs)
