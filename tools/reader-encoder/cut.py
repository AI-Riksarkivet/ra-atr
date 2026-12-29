# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = [
#   "onnx",
#   "onnxruntime>=1.32",
#   "huggingface-hub",
#   "numpy",
# ]
# ///
"""Cut the page readers' vision encoders into steps, so that a graphics card takes a page in a little at a time.

    uv run tools/reader-encoder/cut.py frontend/app/static/encoders --check

Before the first word is written, a page goes through the encoder: 27 blocks of one form, one after the other, over up
to 10,250 tokens. As one graph that is one piece of work, for which a slow card needs a minute, and all of the
encoder's weights have to lie in its memory together. This takes the published graph apart:

  head.onnx     makes the page's patches into tokens
  before.onnx   a block as far as its attention: the queries, keys and values of the tokens that it is given
  after.onnx    the rest of the block: the attention of the tokens that it is given to all of them, and what follows
  tail.onnx     makes the last block's tokens into what the decoder reads

A block's weights are inputs of `before` and `after`, so that these two serve all 27. How many tokens are given at a
time, and whether every block's weights stay in the card's memory, the page decides
(frontend/app/src/lib/reader/encoder.ts).

The graphs hold no weights. `weights.json` beside them says where those lie in the published files, which the page
downloads as before: for the head and the tail the ranges that make up the one file they ask for, `weights` (and
`weights.wide`, which is the same in single precision: tools/reader-decoder/add_outputs.py), and for each block the
ranges of its inputs. `graphs.json` names the folders by the SHA-256 of the published graph that they were made from:
the page uses them only with the very weights they belong to.

`--check` downloads the weights and runs both on onnxruntime (CPU): the steps, with the tokens in one piece and in
three, must give what the published graph gives, bit for bit. The blocks' weights are built into the graphs there: that
runtime multiplies by a matrix that it has beforehand in another order than by one that comes as an input, which
changes the last digits. It also computes the graph for half precision in single precision and rounds where it must,
which is at other places when the graph is in steps: there a few roundings are allowed. On WebGPU, which does neither,
all of them give the same bit for bit (Chromium 151, an RTX PRO 6000, a full page, up to 16 pieces).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import onnx
from huggingface_hub import hf_hub_download
from onnx import NodeProto, TensorProto, helper, numpy_helper

READER, READER_REVISION = "Gabriel/diffu-nemotron-parse-htr", "d69f2d73dcf1a79c286910c00cc9df56a6e428d0"
CONVERSION, CONVERSION_REVISION = "XDcobra/Nemotron-3.5-Parse-ONNX", "eea0b570d3536f8097c244fd25f7fadbd34ed0c5"
STATIC = Path(__file__).parents[2] / "frontend/app/static"
BLOCKS, HEADS, WIDTH = 27, 16, 1152
TYPES = {TensorProto.FLOAT: "float32", TensorProto.FLOAT16: "float16"}
# A block's weights in the order in which its steps use them, and the first of them that `after` takes.
WEIGHTS = ("norm1", "norm1_bias", "qkv", "qkv_bias", "proj", "proj_bias")
WEIGHTS += ("norm2", "norm2_bias", "up", "up_bias", "down", "down_bias")
FIRST_AFTER = "proj"
WIDE = ".wide"

Span = tuple[str, int, int]


@dataclass(frozen=True)
class Encoder:
    """A published encoder: where its graph is, and its weights by the names that the graph has for the files."""

    graph: tuple[str, str, str] | Path
    weights: dict[str, tuple[str, str, str]]

    def path(self) -> Path:
        return self.graph if isinstance(self.graph, Path) else Path(fetched(self.graph))


def fetched(file: tuple[str, str, str], folder: Path | None = None) -> str:
    repo, revision, name = file
    return hf_hub_download(repo, name, revision=revision, local_dir=folder)


def pack(name: str) -> Encoder:
    path = f"onnx/web/{name}/vision_encoder.onnx"
    weights = {"vision_encoder.onnx_data": (READER, READER_REVISION, f"{path}_data")}
    return Encoder((READER, READER_REVISION, path), weights)


ENCODERS = {
    "fast32w16d": pack("fast32w16d"),
    "fast16": pack("fast16"),
    "nemotron-parse": Encoder(
        STATIC / "nemotron-parse/vision_encoder.onnx",
        {
            "vision_encoder.onnx_data": (CONVERSION, CONVERSION_REVISION, "onnx/fp16/vision_encoder.onnx_data"),
            "patch_embed.onnx_data": (CONVERSION, CONVERSION_REVISION, "onnx/fp16/patch_embed.onnx_data"),
            "pos_embed.npy": (CONVERSION, CONVERSION_REVISION, "onnx/int8/pos_embed.npy"),
        },
    ),
}


def span(tensor: TensorProto) -> Span:
    at = {entry.key: entry.value for entry in tensor.external_data}
    return at["location"], int(at.get("offset", 0)), int(at["length"])


class Published:
    """A graph whose weights are in files beside it."""

    def __init__(self, path: Path) -> None:
        self.model = onnx.load(path, load_external_data=False)
        self.tensors = {tensor.name: tensor for tensor in self.model.graph.initializer}
        # A weight that is stored in half the precision it is used in goes through a Cast of its own.
        self.casts = {
            node.output[0]: node
            for node in self.model.graph.node
            if node.op_type == "Cast" and node.input[0] in self.tensors
        }
        self.nodes = [node for node in self.model.graph.node if node.output[0] not in self.casts]

    def weight(self, name: str) -> TensorProto | None:
        """What is stored of a weight, by the name that a node uses it by; None for a constant of the graph's own."""
        cast = self.casts.get(name)
        tensor = self.tensors[cast.input[0] if cast else name]
        return tensor if tensor.external_data else None


@dataclass
class Step:
    """Some nodes of the published graph as a graph of their own, with names of its own."""

    nodes: list[NodeProto] = field(default_factory=list)
    constants: list[TensorProto] = field(default_factory=list)
    weights: list[tuple[str, TensorProto]] = field(default_factory=list)
    """In the order of their first use: the name that the nodes use, and what is stored."""


def carve(of: Published, nodes: list[NodeProto], names: dict[str, str], weights: tuple[str, ...] = ()) -> Step:
    """`names`: what goes in and comes out, by its name in the published graph. `weights`: the names to give those."""
    step, names, left = Step(), dict(names), list(weights)

    def named(name: str) -> str:
        if name and name not in names:
            names[name] = f"v{len(names)}"
        return names.get(name, "")

    for node in nodes:
        for name in node.input:
            if not name or name in names or (name not in of.tensors and name not in of.casts):
                continue
            stored = of.weight(name)
            if stored is None:
                constant = copy(of.tensors[name])
                constant.name = named(name)
                step.constants.append(constant)
                continue
            names[name] = left.pop(0) if weights else f"w{len(step.weights)}"
            step.weights.append((names[name], stored))
        made = copy(node)
        made.name = f"n{len(step.nodes)}"
        made.input[:] = [named(name) for name in node.input]
        made.output[:] = [named(name) for name in node.output]
        step.nodes.append(made)
    assert not left, left
    return step


def copy_of[Proto: (NodeProto, TensorProto, onnx.ModelProto, onnx.ValueInfoProto)](of: Proto) -> Proto:
    made = type(of)()
    made.CopyFrom(of)
    return made


def copy[Proto: (NodeProto, TensorProto, onnx.ValueInfoProto)](of: Proto) -> Proto:
    """Without the exporter's notes, in which the blocks differ."""
    made = copy_of(of)
    made.ClearField("doc_string")
    made.ClearField("metadata_props")
    return made


def with_weights(step: Step, of: Published) -> tuple[list[NodeProto], list[TensorProto]]:
    """The step's nodes over one file, `weights`, in which its weights lie one after the other as they are stored."""
    cast = {node.input[0] for node in of.casts.values()}
    given, at = [], 0
    for name, tensor in step.weights:
        *_, length = span(tensor)
        is_wide = tensor.name in cast
        used = TensorProto.FLOAT if is_wide else tensor.data_type
        made = TensorProto(name=name, data_type=used, dims=tensor.dims, data_location=TensorProto.EXTERNAL)
        file, times = (f"weights{WIDE}", 2) if is_wide else ("weights", 1)
        for key, value in (("location", file), ("offset", times * at), ("length", times * length)):
            made.external_data.add(key=key, value=str(value))
        given.append(made)
        at += length
    return step.nodes, [*given, *step.constants]


def graph_of(of: Published, nodes, constants, inputs, outputs) -> onnx.ModelProto:
    graph = helper.make_graph(nodes, "step", map(copy, inputs), map(copy, outputs), constants)
    made = helper.make_model(graph, opset_imports=of.model.opset_import, ir_version=of.model.ir_version)
    made.producer_name = "ra-atr tools/reader-encoder"
    return made


def cut(of: Published) -> tuple[dict[str, onnx.ModelProto], dict[str, object]]:
    """The four graphs by name, and what is to be known of the weights."""
    first = {}
    for at, node in enumerate(of.nodes):
        if node.op_type == "LayerNormalization":
            tensor = of.weight(node.input[1])
            block = tensor is not None and re.match(r"vit\.blocks\.(\d+)\.norm1\.weight", tensor.name)
            if block:
                first[int(block[1])] = at
    assert sorted(first) == list(range(BLOCKS)), first
    size = first[1] - first[0]
    starts = [first[block] for block in range(BLOCKS)] + [first[BLOCKS - 1] + size]
    # The tokens are all that goes from one block to the next.
    tokens = [of.nodes[start].input[0] for start in starts[:-1]] + [of.nodes[starts[-1] - 1].output[0]]

    last = of.nodes[starts[0] : starts[1]]
    attention = next(at for at, node in enumerate(last) if node.op_type == "MultiHeadAttention")
    blocks = []
    for start, end, given, made in zip(starts, starts[1:], tokens, tokens[1:], strict=False):
        nodes = of.nodes[start:end]
        parted = dict(zip(nodes[attention].input, ("query", "key", "value"), strict=True))
        half = WEIGHTS.index(FIRST_AFTER)
        before = carve(of, nodes[:attention], {given: "tokens"} | parted, WEIGHTS[:half])
        after = carve(of, nodes[attention:], {given: "tokens", made: "made"} | parted, WEIGHTS[half:])
        blocks.append((before, after))
    forms = {
        json.dumps([[str(node) for node in step.nodes] + [(name, *t.dims, t.data_type) for name, t in step.weights]])
        for block in blocks
        for step in block
    }
    assert len(forms) == 2, "the blocks are not of one form"

    graph = of.model.graph
    whole = {value.name: value for value in graph.input}
    computes = TensorProto.FLOAT16 if any(n.op_type == "Cast" and n.input[0] in whole for n in of.nodes) else TensorProto.FLOAT

    def value(name: str, count: str) -> onnx.ValueInfoProto:
        return helper.make_tensor_value_info(name, computes, [1, count, WIDTH])

    def inputs(step: Step) -> list[onnx.ValueInfoProto]:
        return [helper.make_tensor_value_info(name, computes, list(tensor.dims)) for name, tensor in step.weights]

    # The page's height and width in patches, which the published tail reads off the inputs of the head.
    sizes = {node.output[0]: node.input[0] for node in of.nodes if node.op_type == "Shape"}
    casts = {node.output[0]: node.input[0] for node in of.nodes if node.op_type == "Cast"}
    side = {"pos_wy": "rows", "pixel_values": "cols", "pos_wx": "cols"}
    sizes = {name: side[casts.get(source, source)] for name, source in sizes.items()}
    head = carve(
        of,
        [node for node in of.nodes[: starts[0]] if node.op_type != "Shape"],
        {name: name for name in whole} | {tokens[0]: "tokens"},
    )
    features = graph.output[0]
    tail = carve(of, of.nodes[starts[-1] :], {tokens[-1]: "tokens", features.name: features.name} | sizes)
    before, after = blocks[0]
    counted = [helper.make_tensor_value_info(name, TensorProto.INT64, [1]) for name in ("rows", "cols")]
    graphs = {
        "head": graph_of(of, *with_weights(head, of), [*whole.values()], [value("tokens", "all")]),
        "before": graph_of(
            of,
            before.nodes,
            before.constants,
            [value("tokens", "some"), *inputs(before)],
            [value(name, "some") for name in ("query", "key", "value")],
        ),
        "after": graph_of(
            of,
            after.nodes,
            after.constants,
            [value("tokens", "some"), value("query", "some"), value("key", "all"), value("value", "all"), *inputs(after)],
            [value("made", "some")],
        ),
        "tail": graph_of(of, *with_weights(tail, of), [value("tokens", "all"), *counted], [features]),
    }
    weights = {
        "computes": TYPES[computes],
        "head": [span(tensor) for _, tensor in head.weights],
        "tail": [span(tensor) for _, tensor in tail.weights],
        "inputs": [
            {"of": of_, "name": name, "dims": list(tensor.dims), "stored": TYPES[tensor.data_type]}
            for of_, step in (("before", before), ("after", after))
            for name, tensor in step.weights
        ],
        "blocks": [[span(tensor) for step in block for _, tensor in step.weights] for block in blocks],
    }
    return graphs, weights


def with_inputs(graph: onnx.ModelProto, given: dict[str, np.ndarray]) -> bytes:
    """The graph with these of its inputs built into it."""
    made = copy_of(graph)
    left = [value for value in made.graph.input if value.name not in given]
    del made.graph.input[:]
    made.graph.input.extend(left)
    made.graph.initializer.extend(numpy_helper.from_array(value, name) for name, value in given.items())
    return made.SerializeToString()


def check(name: str, encoder: Encoder, graphs: dict[str, onnx.ModelProto], weights: dict, threads: int) -> None:
    import onnxruntime as ort

    folder = Path(tempfile.gettempdir()) / "ra-atr-reader-encoder" / name
    files = {file: Path(fetched(where, folder)) for file, where in encoder.weights.items()}
    data = {file: np.memmap(path, np.uint8, "r") for file, path in files.items()}

    def bytes_of(spans: list[Span]) -> bytes:
        return b"".join(data[file][at : at + length].tobytes() for file, at, length in spans)

    def session(graph: bytes, given: dict[str, bytes]) -> ort.InferenceSession:
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        options.add_external_initializers_from_files_in_memory(
            list(given), list(given.values()), [len(value) for value in given.values()]
        )
        return ort.InferenceSession(graph, options, providers=["CPUExecutionProvider"])

    rows, cols = 24, 16
    rng = np.random.default_rng(0)
    page = {
        "pixel_values": rng.normal(0, 1, (rows, cols, 768)).astype(np.float32),
        "pos_wy": rng.dirichlet(np.ones(4), rows).astype(np.float32) @ np.eye(4, 128, dtype=np.float32),
        "pos_wx": rng.dirichlet(np.ones(4), cols).astype(np.float32) @ np.eye(4, 128, dtype=np.float32),
    }
    published = session(encoder.path().read_bytes(), {file: value.tobytes() for file, value in data.items()})
    [right] = published.run(None, page)
    del published

    used, allowed = (np.float16, 2**-8) if weights["computes"] == "float16" else (np.float32, 0)
    made = {}
    for step in ("head", "tail"):
        stored = bytes_of(weights[step])
        with np.errstate(invalid="ignore"):  # what is stored in single precision, which nobody asks for there
            wide = np.frombuffer(stored, np.float16).astype(np.float32).tobytes()
        made[step] = session(graphs[step].SerializeToString(), {"weights": stored, f"weights{WIDE}": wide})
    sizes = {"rows": np.array([rows], np.int64), "cols": np.array([cols], np.int64)}
    for pieces in (1, 3):
        [tokens] = made["head"].run(None, page)
        for spans in weights["blocks"]:
            given: dict[str, dict[str, np.ndarray]] = {"before": {}, "after": {}}
            for one, where in zip(weights["inputs"], spans, strict=True):
                stored = np.frombuffer(bytes_of([where]), one["stored"]).reshape(one["dims"])
                given[one["of"]][one["name"]] = stored.astype(used)
            before, after = (session(with_inputs(graphs[step], given[step]), {}) for step in ("before", "after"))
            some = np.array_split(tokens, pieces, axis=1)
            parted = [before.run(None, {"tokens": each}) for each in some]
            key, value = (np.concatenate([each[at] for each in parted], axis=1) for at in (1, 2))
            tokens = np.concatenate(
                [
                    after.run(None, {"tokens": each, "query": query, "key": key, "value": value})[0]
                    for each, (query, *_) in zip(some, parted, strict=True)
                ],
                axis=1,
            )
        [features] = made["tail"].run(None, {"tokens": tokens} | sizes)
        assert features.shape == right.shape, (name, features.shape, right.shape)
        differs = np.abs(features - right).max() / np.abs(right).max()
        assert differs <= allowed, f"{name}, {pieces} pieces: {differs}"
        print(f"{name}, {pieces} pieces, {right.shape}: the largest difference is {differs} of the largest value")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("out", type=Path)
    parser.add_argument("--encoders", nargs="+", default=list(ENCODERS), choices=ENCODERS)
    parser.add_argument("--check", action="store_true", help="compare with the published graphs (downloads weights)")
    parser.add_argument("--threads", type=int, default=8)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    listing = args.out / "graphs.json"
    names: dict[str, str] = json.loads(listing.read_text()) if listing.exists() else {}
    for name in args.encoders:
        path = ENCODERS[name].path()
        graphs, weights = cut(Published(path))
        folder = args.out / name
        folder.mkdir(exist_ok=True)
        for step, graph in graphs.items():
            (folder / f"{step}.onnx").write_bytes(graph.SerializeToString(deterministic=True))
        (folder / "weights.json").write_text(json.dumps(weights, separators=(",", ":")) + "\n")
        names = {digest: other for digest, other in names.items() if other != name}
        names[hashlib.sha256(path.read_bytes()).hexdigest()] = name
        if args.check:
            check(name, ENCODERS[name], graphs, weights, args.threads)
    listing.write_text(json.dumps(names, indent="\t") + "\n")
    print(f"wrote {', '.join(args.encoders)} to {args.out}")


if __name__ == "__main__":
    main()
