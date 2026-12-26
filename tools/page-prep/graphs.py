# /// script
# requires-python = ">=3.11"
# dependencies = ["onnx>=1.17", "numpy"]
# ///
"""The two networks of Gabriel/diffu-htr-page-prep as ONNX graphs for the browser: which pages lie on a scan, and which
way up a page is. The graphs hold no weights. Each names its place in the published `.safetensors` file as ONNX external
data, so the app loads the published file itself and nothing of the model is copied into this repository.

    uv run tools/page-prep/graphs.py WEIGHTS_DIR              # writes frontend/packages/reading/graphs/*.onnx
    uv run --with torch --with pillow --with safetensors --with huggingface_hub --with onnxruntime \\
        tools/page-prep/graphs.py WEIGHTS_DIR --check SCAN.jpg ...   # against the published page_prep.py

WEIGHTS_DIR is a copy of the model's repository at the revision that `packages/reading/src/finder.ts` names.
"""

from __future__ import annotations

import argparse
import json
import shutil
import struct
import sys
import tempfile
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

OUT = Path(__file__).parents[2] / "frontend/packages/reading/graphs"
OPSET = 17


class Graph:
    """Nodes one after another, each named by its output."""

    def __init__(self, weights: Path) -> None:
        self.weights = weights
        with weights.open("rb") as file:
            size = struct.unpack("<Q", file.read(8))[0]
            self.tensors = json.loads(file.read(size))
        self.start = 8 + size
        self.nodes: list[onnx.NodeProto] = []
        self.initializers: dict[str, onnx.TensorProto] = {}

    def of(self, name: str) -> str:
        """A tensor of the weights file, named as it is there."""
        about = self.tensors[name]
        assert about["dtype"] == "F32", name
        begin, end = about["data_offsets"]
        tensor = TensorProto(name=name, data_type=TensorProto.FLOAT, dims=about["shape"])
        tensor.data_location = TensorProto.EXTERNAL
        where = {"location": self.weights.name, "offset": self.start + begin, "length": end - begin}
        for key, value in where.items():
            tensor.external_data.add(key=key, value=str(value))
        self.initializers[name] = tensor
        return name

    def constant(self, value: float | list[int]) -> str:
        array = np.array(value, dtype=np.float32 if isinstance(value, float) else np.int64)
        name = f"constant_{len(self.initializers)}"
        self.initializers[name] = numpy_helper.from_array(array, name)
        return name

    def add(self, op: str, *inputs: str, output: str | None = None, **attributes: object) -> str:
        output = output or f"{op.lower()}_{len(self.nodes)}"
        self.nodes.append(helper.make_node(op, inputs, [output], name=output, **attributes))
        return output

    def conv(self, x: str, name: str, *, bias: bool = False, **attributes: object) -> str:
        return self.add("Conv", x, self.of(f"{name}.weight"), *([self.of(f"{name}.bias")] if bias else []), **attributes)

    def norm(self, x: str, name: str) -> str:
        parts = [self.of(f"{name}.{part}") for part in ("weight", "bias", "running_mean", "running_var")]
        return self.add("BatchNormalization", x, *parts, epsilon=1e-5)

    def linear(self, x: str, name: str) -> str:
        return self.add("Gemm", x, self.of(f"{name}.weight"), self.of(f"{name}.bias"), transB=1)

    def conv_norm(self, x: str, name: tuple[str, str], stride: int = 1) -> str:
        """A 3 x 3 convolution, its normalisation and a ReLU."""
        x = self.conv(x, name[0], kernel_shape=[3, 3], pads=[1, 1, 1, 1], strides=[stride, stride])
        return self.add("Relu", self.norm(x, name[1]))

    def pool(self, x: str, height: int, width: int) -> str:
        return self.add("MaxPool", x, kernel_shape=[height, width], strides=[height, width])

    def mean_and_most(self, x: str, axes: list[int]) -> list[str]:
        return [self.add(f"Reduce{what}", x, axes=axes, keepdims=0) for what in ("Mean", "Max")]

    def thumbnail(self) -> str:
        """The input, eight bits a pixel, as the networks learned it: from -0.5 to 0.5."""
        x = self.add("Cast", "thumbnail", to=TensorProto.FLOAT)
        return self.add("Sub", self.add("Div", x, self.constant(255.0)), self.constant(0.5))

    def model(self, inputs: dict[str, tuple[int, list[int]]], outputs: dict[str, list[int]]) -> onnx.ModelProto:
        graph = helper.make_graph(
            self.nodes,
            self.weights.stem,
            [helper.make_tensor_value_info(name, kind, shape) for name, (kind, shape) in inputs.items()],
            [helper.make_tensor_value_info(name, TensorProto.FLOAT, shape) for name, shape in outputs.items()],
            list(self.initializers.values()),
        )
        return helper.make_model(graph, opset_imports=[helper.make_opsetid("", OPSET)], ir_version=8)


def gutter(weights: Path) -> onnx.ModelProto:
    """`GutterNet`: a thumbnail of 512 x 384 and the scan's width over its height -> how likely each of six kinds of scan
    is, and for each of 128 columns how likely the gutter is there."""
    g = Graph(weights)
    x = g.thumbnail()
    for block in range(5):
        x = g.conv_norm(x, (f"blocks.{block}.0", f"blocks.{block}.1"))
        x = g.conv_norm(x, (f"blocks.{block}.3", f"blocks.{block}.4"))
        x = g.pool(x, 2, 2 if block < 2 else 1)
    x = g.conv(g.add("Concat", *g.mean_and_most(x, [2]), axis=1), "join", bias=True)

    shape = g.add("Unsqueeze", "shape", g.constant([1]))
    log = g.add("Log", shape)
    from_usual = g.add("Abs", g.add("Sub", log, g.constant(0.25)))
    upright = g.add("Cast", g.add("LessOrEqual", shape, g.constant(1.0)), to=TensorProto.FLOAT)
    s = g.linear(g.add("Concat", log, from_usual, upright, axis=1), "shape.0")
    s = g.linear(g.add("Relu", s), "shape.2")

    x = g.add("Add", x, g.add("Unsqueeze", s, g.constant([2])))
    for i, spread in enumerate((1, 3, 6)):
        name = f"along.{i}"
        look = g.conv(x, f"{name}.look", group=160, dilations=[spread], pads=[4 * spread] * 2)
        mixed = g.add("Relu", g.conv(g.norm(look, f"{name}.norm"), f"{name}.mix", bias=True))
        x = g.add("Add", x, g.conv(mixed, f"{name}.out", bias=True))

    kinds = g.linear(g.add("Concat", *g.mean_and_most(x, [2]), s, axis=1), "kind.0")
    kinds = g.linear(g.add("Relu", kinds), "kind.3")
    g.add("Softmax", kinds, axis=1, output="kinds")
    columns = g.add("Squeeze", g.conv(x, "place", bias=True, pads=[2, 2]), g.constant([1]))
    g.add("Softmax", columns, axis=1, output="columns")
    inputs = {"thumbnail": (TensorProto.UINT8, [1, 1, 384, 512]), "shape": (TensorProto.FLOAT, [1])}
    return g.model(inputs, {"kinds": [1, 6], "columns": [1, 128]})


def orientation(weights: Path) -> onnx.ModelProto:
    """`TurnNet`: a page squeezed into 512 x 512 -> how likely it is turned by 0, 90, 180 and 270 degrees
    counter-clockwise."""
    g = Graph(weights)
    x = g.thumbnail()
    for layer in range(13):
        if layer in (2, 4, 7, 10):
            x = g.pool(x, 2, 2)
        else:
            x = g.conv_norm(x, (f"look.{layer}.0", f"look.{layer}.1"), stride=2 if layer == 0 else 1)
    heard = g.add("Softplus", g.conv(x, "weight", bias=True))
    said = g.add("ReduceSum", g.add("Mul", g.conv(x, "say", bias=True), heard), g.constant([2, 3]), keepdims=0)
    much = g.add("ReduceSum", heard, g.constant([2, 3]), keepdims=0)
    places = g.add("Div", said, g.add("Sqrt", g.add("Add", much, g.constant(1.0))))
    whole = g.linear(g.add("Concat", *g.mean_and_most(x, [2, 3]), axis=1), "whole.0")
    whole = g.linear(g.add("Relu", whole), "whole.3")
    g.add("Softmax", g.add("Add", places, whole), axis=1, output="turns")
    return g.model({"thumbnail": (TensorProto.UINT8, [1, 1, 512, 512])}, {"turns": [1, 4]})


def check(weights: Path, models: dict[str, onnx.ModelProto], scans: list[Path]) -> None:
    """The graphs give what the published code gives, on these scans and on their pages."""
    import onnxruntime as ort
    import torch
    from PIL import Image

    sys.path.insert(0, str(weights))
    import page_prep as published

    with tempfile.TemporaryDirectory() as folder:
        for name, model in models.items():
            onnx.save(model, Path(folder) / f"{name}.onnx")
            shutil.copy(weights / f"{name}.safetensors", folder)
        ours = {name: ort.InferenceSession(Path(folder) / f"{name}.onnx") for name in models}
        cutter, turner = published.Gutter(weights), published.Orientation(weights)
        worst = 0.0
        for scan in scans:
            small, shape = cutter.thumbnail(scan)
            with torch.inference_mode():
                pixels = torch.from_numpy(small.copy()).float().div(255)[None, None]
                kinds, columns = cutter.net(pixels, torch.tensor([shape], dtype=torch.float32))
            asked = {"thumbnail": small[None, None], "shape": np.array([shape], dtype=np.float32)}
            got = ours["gutter"].run(["kinds", "columns"], asked)
            wanted = [kinds.softmax(1).numpy(), columns.softmax(1).numpy()]
            with Image.open(scan) as whole:
                pages = published.cut(whole.convert("RGB"), cutter.find([scan])[0])
            for _, page in pages:
                square = turner.thumbnail(page)
                with torch.inference_mode():
                    turns = turner.net(torch.from_numpy(square.copy()).float().div(255)[None, None])
                got += ours["orientation"].run(["turns"], {"thumbnail": square[None, None]})
                wanted.append(turns.softmax(1).numpy())
            worst = max(worst, *(float(np.abs(a - b).max()) for a, b in zip(got, wanted, strict=True)))
        print(f"{len(scans)} scans: no probability differs by more than {worst:.1e}")
        if worst > 1e-3:
            raise SystemExit("The graphs do not give what the published code gives.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("weights", type=Path, help="a copy of the model's repository")
    parser.add_argument("--check", nargs="+", type=Path, metavar="SCAN", help="compare with page_prep.py on these scans")
    args = parser.parse_args()
    models = {name: make(args.weights / f"{name}.safetensors") for name, make in MAKE.items()}
    if args.check:
        return check(args.weights, models, args.check)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, model in models.items():
        onnx.save(model, OUT / f"{name}.onnx")
        print(OUT / f"{name}.onnx", (OUT / f"{name}.onnx").stat().st_size, "bytes")


MAKE = {"gutter": gutter, "orientation": orientation}

if __name__ == "__main__":
    main()
