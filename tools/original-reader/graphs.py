# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = [
#   "onnx",
#   "onnxruntime>=1.32",
#   "huggingface-hub",
#   "numpy",
# ]
# ///
"""Make the graphs that read a page with NVIDIA's Nemotron 3.5 Parse in the browser, over its published weights.

    uv run tools/original-reader/graphs.py frontend/app/static/nemotron-parse --check

Swemotron-HTR, the page reader for handwriting, was trained from this model, so both have the same tensors in the same
places. What makes the page reader fast in a browser is in its graphs: attention as one node, half the weights' size on the wire,
and a drafter. This takes those graphs and points every weight in them at the original's:

  vision_encoder.onnx         the page reader's, over `vision_encoder.onnx_data`, `patch_embed.onnx_data` and
                              `pos_embed.npy` of the ONNX conversion
  decoder_model_merged.onnx   the page reader's with ra-atr's outputs (tools/reader-decoder), over the conversion's
                              `decoder_model_merged.onnx_data`, whose last tensor is the token table both graphs take
  draft.onnx                  the page reader's drafter, over the original's own `dflash2/model.safetensors`. Its values
                              are bfloat16, which the browser's runtime does not know: the page widens them

What the decoder and the drafter use in single precision and the files hold in half, they take from a file that is
called like the published one with `.wide` after it. The page makes it (tools/reader-decoder/add_outputs.py).

The graphs hold no weights but a few hundred values of the drafter's norms. The page downloads the weights from the
two repositories at the revisions below (frontend/app/src/lib/reader-config.ts).

Where a weight belongs follows from its name, and for the matrices, which the exporters named by number, from their
order: every block of the encoder has qkv, proj, fc1, fc2, every layer of the decoder q, k, v, out, fc1, fc2.

`--check` downloads the weights and runs both sides on onnxruntime (CPU). The encoder's features and the decoder's
logits must be those of the conversion's own graphs, widened to the single precision that these compute in: in half
precision, and with the square root of 2 in its GELUs rounded to it, a row in some hundreds of the encoder's comes out
differently. The conversion has no drafter, so there the same steps are done with the page reader's drafter weights,
which must give what its published graph gives.
"""

from __future__ import annotations

import argparse
import json
import struct
import tempfile
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import onnx
from huggingface_hub import hf_hub_download
from huggingface_hub.file_download import hf_hub_url
from huggingface_hub.utils import get_session
from onnx import TensorProto, helper, numpy_helper

READER, READER_REVISION = "Gabriel/diffu-nemotron-parse-htr", "d69f2d73dcf1a79c286910c00cc9df56a6e428d0"
CONVERSION, CONVERSION_REVISION = "XDcobra/Nemotron-3.5-Parse-ONNX", "eea0b570d3536f8097c244fd25f7fadbd34ed0c5"
ORIGINAL, ORIGINAL_REVISION = "nvidia/Nemotron-3.5-Parse", "c06ae3d0360b0c7ad02dd2c8ca678eb8d379f423"
PACK = "onnx/web/fast32w16d"
MADE = Path(__file__).parents[2] / "frontend/app/static/decoders"
WITH_OUTPUTS, WIDE_DRAFT = MADE / "fast32w16d.onnx", MADE / "fast32w16d-draft.onnx"
WIDE = ".wide"

DRAFTER = "dflash2/model.safetensors"
POSITIONS = "onnx/int8/pos_embed.npy"  # in half precision there, in single precision beside the other files
ENCODER_BLOCKS, DECODER_LAYERS, DRAFT_LAYERS = 27, 10, 3
ROPE_BASE, ROPE_ROWS, HEAD_DIM = 1_000_000.0, 16384, 64
SIZES = {TensorProto.FLOAT: 4, TensorProto.FLOAT16: 2}


@dataclass(frozen=True)
class Stored:
    """A tensor in a published file: where its bytes are."""

    file: str
    offset: int
    dims: tuple[int, ...]
    kind: int

    @property
    def length(self) -> int:
        return int(np.prod(self.dims)) * SIZES[self.kind]

    def part(self, index: int) -> Stored:
        """One entry along the first axis."""
        of = Stored(self.file, self.offset, self.dims[1:], self.kind)
        return Stored(of.file, of.offset + index * of.length, of.dims, of.kind)

    def used_as(self, kind: int) -> Stored:
        if self.kind == kind:
            return self
        assert (self.kind, kind) == (TensorProto.FLOAT16, TensorProto.FLOAT), self
        return Stored(self.file + WIDE, 2 * self.offset, self.dims, kind)


def external(tensor: TensorProto) -> dict[str, str]:
    return {entry.key: entry.value for entry in tensor.external_data}


def stored_in(graph: onnx.GraphProto) -> dict[str, Stored]:
    """The weights of a published graph by name; a matrix the exporter numbered, by the node that multiplies by it."""
    found: dict[str, Stored] = {}
    users = {name: node.name for node in graph.node for name in node.input if "::" in name}
    for tensor in graph.initializer:
        if tensor.data_location != TensorProto.EXTERNAL:
            continue
        at = external(tensor)
        name = users.get(tensor.name, tensor.name).strip("/").removesuffix("/MatMul").replace("/", ".")
        found[name] = Stored(at["location"], int(at.get("offset", 0)), tuple(tensor.dims), tensor.data_type)
        assert found[name].length == int(at["length"]), tensor.name
    return found


def stored_in_safetensors(file: str, header: bytes) -> dict[str, Stored]:
    kinds = {"BF16": TensorProto.FLOAT16, "F16": TensorProto.FLOAT16, "F32": TensorProto.FLOAT}
    entries = {name: entry for name, entry in json.loads(header).items() if name != "__metadata__"}
    return {
        name: Stored(file, 8 + len(header) + entry["data_offsets"][0], tuple(entry["shape"]), kinds[entry["dtype"]])
        for name, entry in entries.items()
    }


class Repointed:
    """A graph whose weights are taken from other files, one after the other; `made` when none is left.

    `casts`: what is stored in half precision and used in single goes through a Cast, as in the published graphs.
    """

    def __init__(self, published: onnx.ModelProto, *, casts: bool = False) -> None:
        self.casts = casts
        self.model = onnx.ModelProto()
        self.model.CopyFrom(published)
        self.tensors = {t.name: t for t in self.model.graph.initializer}
        self.left = {t.name for t in self.model.graph.initializer if t.data_location == TensorProto.EXTERNAL}
        self.first: list[onnx.NodeProto] = []

    def _add(self, name: str, stored: Stored, dims: tuple[int, ...]) -> str:
        tensor = TensorProto(name=name, data_type=stored.kind, dims=dims, data_location=TensorProto.EXTERNAL)
        for key, value in (("location", stored.file), ("offset", stored.offset), ("length", stored.length)):
            tensor.external_data.add(key=key, value=str(value))
        self.model.graph.initializer.append(tensor)
        return name

    def _node(self, op: str, *inputs: str, out: str, **attributes: object) -> str:
        self.first.append(helper.make_node(op, list(inputs), [out], name=f"stored_{out}", **attributes))
        return out

    def _drop(self, name: str) -> TensorProto:
        tensor = self.tensors.pop(name)
        self.left.discard(name)
        self.model.graph.initializer.remove(tensor)
        return tensor

    def take(self, name: str, *parts: Stored) -> None:
        """The weight `name` (`__w16`: kept in half precision by the published graph), joined of its parts."""
        name = name if name in self.tensors else f"{name}__w16"
        old = self._drop(name)
        dims = tuple(old.dims)
        assert sum(int(np.prod(part.dims)) for part in parts) == int(np.prod(dims)), (name, dims, parts)
        if self.casts and len(parts) == 1 and parts[0].kind != old.data_type:
            self._node("Cast", self._add(f"{name}__stored", parts[0], dims), out=name, to=old.data_type)
            return
        parts = tuple(part.used_as(old.data_type) for part in parts)
        if len(parts) == 1:
            self._add(name, parts[0], dims)
            return
        joined = [self._add(f"{name}__stored_{i}", part, part.dims) for i, part in enumerate(parts)]
        self._node("Concat", *joined, out=name, axis=1)

    def inline(self, name: str, values: np.ndarray) -> None:
        old = self._drop(name)
        assert tuple(old.dims) == values.shape, name
        self.model.graph.initializer.append(numpy_helper.from_array(values.astype(np.float32), name))

    def rope(self, name: str, op: str) -> None:
        """A table of the rotary embedding, [positions, 32]: worked out when the session is made."""
        old = self._drop(name)
        assert (*old.dims, old.data_type) == (ROPE_ROWS, HEAD_DIM // 2, TensorProto.FLOAT), name
        graph = self.model.graph
        if "rope_angles" not in {node.output[0] for node in self.first}:
            rates = 1.0 / ROPE_BASE ** (np.arange(0, HEAD_DIM, 2, dtype=np.float32) / HEAD_DIM)
            for key, value in (("0", 0.0), ("rows", float(ROPE_ROWS)), ("1", 1.0)):
                graph.initializer.append(numpy_helper.from_array(np.array(value, np.float32), f"rope_{key}"))
            graph.initializer.append(numpy_helper.from_array(rates[None].astype(np.float32), "rope_rates"))
            graph.initializer.append(numpy_helper.from_array(np.array([1], np.int64), "rope_axis"))
            self._node("Range", "rope_0", "rope_rows", "rope_1", out="rope_steps")
            self._node("Unsqueeze", "rope_steps", "rope_axis", out="rope_column")
            self._node("Mul", "rope_column", "rope_rates", out="rope_angles")
        # Rounded as the published graph stores it: with another last digit, two candidates may change places.
        half = self._node(
            "Cast", self._node(op, "rope_angles", out=f"{name}__angle"), out=f"{name}__half", to=TensorProto.FLOAT16
        )
        self._node("Cast", half, out=name, to=TensorProto.FLOAT)

    def made(self) -> onnx.ModelProto:
        assert not self.left, sorted(self.left)
        nodes = [*self.first, *self.model.graph.node]
        del self.model.graph.node[:]
        self.model.graph.node.extend(nodes)
        self.model.producer_name = "ra-atr tools/original-reader"
        return self.model


def matrices(graph: onnx.GraphProto) -> Iterator[str]:
    """The weights that a page reader's graph multiplies by, in the order it does."""
    cast = {node.output[0]: node.input[0] for node in graph.node if node.op_type == "Cast"}
    weights = {t.name for t in graph.initializer if len(t.dims) == 2}
    for node in graph.node:
        if node.op_type == "MatMul" and (name := cast.get(node.input[1], node.input[1])) in weights:
            yield name


def encoder(published: onnx.ModelProto, patches: onnx.ModelProto, conversion: onnx.ModelProto) -> onnx.ModelProto:
    made, theirs = Repointed(published, casts=True), stored_in(conversion.graph) | stored_in(patches.graph)
    order = iter(list(matrices(published.graph)))
    made.take(next(order), theirs["embedder"])
    for block in range(ENCODER_BLOCKS):
        for part in ("attn.qkv", "attn.proj", "mlp.fc1", "mlp.fc2"):
            made.take(next(order), theirs[f"blocks.{block}.{part}"])
    assert next(order, None) is None
    made.take("vit.patch_generator.cls_token.token", theirs["Concat_1"])
    grid = made.tensors["vit.patch_generator.pos_embed__w16"].dims
    # A .npy file of version 1.0 is its values after a header of 128 bytes.
    made.take("vit.patch_generator.pos_embed", Stored(Path(POSITIONS).name, 128, tuple(grid), TensorProto.FLOAT16))
    for name in sorted(made.left):
        plain = name.removesuffix("__w16")
        made.take(plain, theirs[plain.removeprefix("vit.").removeprefix("encoder.")])
    return made.made()


def decoder(published: onnx.ModelProto, conversion: onnx.ModelProto) -> tuple[onnx.ModelProto, Stored]:
    made, theirs = Repointed(published), stored_in(conversion.graph)
    order = iter(list(matrices(published.graph)))
    for layer in range(DECODER_LAYERS):
        attention = f"layers.{layer}.self_attn"
        heads = [f"{attention}.{head}_proj" for head in "qkv"]
        made.take(next(order), *(theirs[head] for head in heads))
        for part in ("self_attn.out_proj", "fc1", "fc2"):
            made.take(next(order), theirs[f"layers.{layer}.{part}"])
        # The three biases lie one after the other in the file, so that they are one there too.
        first, *others = [theirs[f"{head}.bias"] for head in heads]
        end = first.offset + first.length
        for bias in others:
            assert bias.offset == end, bias
            end += bias.length
        made.take(f"qkv.{layer}.bias", Stored(first.file, first.offset, (2048,), first.kind))
    assert next(order, None) is None
    for name in sorted(made.left):
        made.take(name, theirs[name.removeprefix("decoder.")])
    return made.made(), theirs["lm_head"]


def drafter(published: onnx.ModelProto, theirs: dict[str, Stored], small: dict[str, np.ndarray]) -> onnx.ModelProto:
    """`small`: the values of the norms that the published graph holds itself."""
    made, graph = Repointed(published), published.graph
    for name in ("hidden_norm", "norm"):
        made.take(name, theirs[f"{name}.weight"])
    made.take("fc.weight", theirs["fc.weight"])
    made.take("hidden_projection.weight", theirs["candidate_selector.hidden_projection.weight"])
    # Named by number: the two codebooks, and the convolutions' fixed kernels, each cut in two, in their order.
    books = [t.name for t in graph.initializer if t.name.startswith("val_") and len(t.dims) == 2 and t.dims[1] == 256]
    for name, book in zip(books, ("predecessor", "successor"), strict=True):
        made.take(name, theirs[f"candidate_selector.{book}_codebook"])
    kernels = iter([t.name for t in graph.initializer if t.name.startswith("view_") and len(t.dims) == 4])
    for layer in range(DRAFT_LAYERS):
        for conv in ("attention_conv", "mlp_conv"):
            for half in range(2):
                made.take(next(kernels), theirs[f"layers.{layer}.{conv}.base_kernel"].part(half))
        for norm in ("q_norm", "k_norm"):
            made.inline(f"layers.{layer}.self_attn.{norm}", small[f"layers.{layer}.self_attn.{norm}.weight"])
    assert next(kernels, None) is None
    made.rope("cos_table", "Cos")
    made.rope("sin_table", "Sin")
    for name in sorted(made.left):
        there = name.replace("gate_proj", "mlp.gate_proj").replace("up_proj", "mlp.up_proj")
        there = there.replace("down_proj", "mlp.down_proj")
        made.take(name, theirs[there if there.endswith("weight") else f"{there}.weight"])
    return made.made()


def halves_of_singles(raw: bytes) -> np.ndarray:
    """bfloat16 values: the upper halves of single-precision ones."""
    return (np.frombuffer(raw, np.uint16).astype(np.uint32) << 16).view(np.float32)


def part_of(repo: str, revision: str, file: str, start: int, length: int) -> bytes:
    headers = {"Range": f"bytes={start}-{start + length - 1}"}
    answer = get_session().get(hf_hub_url(repo, file, revision=revision), headers=headers, follow_redirects=True)
    answer.raise_for_status()
    assert len(answer.content) == length, (file, len(answer.content))
    return answer.content


def drafter_weights(repo: str, revision: str) -> tuple[dict[str, Stored], dict[str, np.ndarray]]:
    """Where a drafter's weights are, and the values of the few that its graph holds itself."""
    size = struct.unpack("<Q", part_of(repo, revision, DRAFTER, 0, 8))[0]
    theirs = stored_in_safetensors(Path(DRAFTER).name, part_of(repo, revision, DRAFTER, 8, size))
    small = {
        name: halves_of_singles(part_of(repo, revision, DRAFTER, at.offset, at.length))
        for name, at in theirs.items()
        if name.endswith(("q_norm.weight", "k_norm.weight"))
    }
    return theirs, small


def write_wide(data: Path) -> None:
    """The file that the page only makes believe, for a runtime that reads files."""
    with np.errstate(invalid="ignore"):  # what is no value in half precision, which nobody asks for there
        np.fromfile(data, np.float16).astype(np.float32).tofile(f"{data}{WIDE}")


def graph_of(repo: str, revision: str, file: str) -> onnx.ModelProto:
    return onnx.load(hf_hub_download(repo, file, revision=revision), load_external_data=False)


# ---------------------------------------------------------------------------------------------------------------------


def navit_weights(cells: int, size: int, grid: int = 128) -> np.ndarray:
    """How each row (or column) of patches mixes those of the position grid: [cells, grid].

    The conversion leaves this to its host (`navit_pos.py`): the grid scaled to the page's patches with an
    antialiased bilinear filter, then sampled at the middle of what each patch holds of the page.
    """
    there = -(-size // 16)
    scale = grid / there
    support = max(scale, 1.0)
    scaled = np.zeros((there, grid))
    for i in range(there):
        middle = (i + 0.5) * scale
        low, high = max(0, int(middle - support + 0.5)), min(grid, int(middle + support + 0.5))
        weight = np.maximum(0.0, 1 - np.abs((np.arange(low, high) + 0.5 - middle) / support))
        scaled[i, low:high] = weight / weight.sum()
    starts = np.arange(cells) * 16.0
    at = np.minimum(starts + 0.5 * np.clip(size - starts, 0, 16), size) / size * there - 0.5
    at = np.clip(at, 0, there - 1)
    below = np.floor(at).astype(int)
    above, share = np.minimum(below + 1, there - 1), at - below
    return (scaled[below] * (1 - share)[:, None] + scaled[above] * share[:, None]).astype(np.float32)


def widened(path: Path) -> Path:
    """The same graph over the same weights, in single precision."""
    model = onnx.load(path)
    half, single = TensorProto.FLOAT16, TensorProto.FLOAT

    def widen(tensor: TensorProto) -> None:
        if tensor.data_type == half:
            values = numpy_helper.to_array(tensor).astype(np.float32)
            if values.size == 1 and values.item() == np.float16(2**0.5):
                values = np.full_like(values, 2**0.5)
            tensor.CopyFrom(numpy_helper.from_array(values, tensor.name))

    for tensor in model.graph.initializer:
        widen(tensor)
    for value in (*model.graph.input, *model.graph.output, *model.graph.value_info):
        if value.type.tensor_type.elem_type == half:
            value.type.tensor_type.elem_type = single
    for node in model.graph.node:
        for attribute in node.attribute:
            if attribute.name in ("to", "dtype") and attribute.i == half:
                attribute.i = single
            if attribute.type == onnx.AttributeProto.TENSOR:
                widen(attribute.t)
    wide = path.with_name(f"wide-{path.name}")
    wide.with_name(f"{wide.name}_data").unlink(missing_ok=True)
    onnx.save(model, wide, save_as_external_data=True, location=f"{wide.name}_data")
    return wide


def check(out: Path, threads: int) -> None:
    import onnxruntime as ort

    folder = Path(tempfile.gettempdir()) / "ra-atr-original-reader"
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    options.log_severity_level = 3

    def fetched(repo: str, revision: str, *files: str) -> Path:
        for file in files:
            path = hf_hub_download(repo, file, revision=revision, local_dir=folder / repo)
        return Path(path).parent

    def session(path: Path) -> ort.InferenceSession:
        return ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])

    names = ("patch_embed", "vision_encoder", "embed_tokens", "decoder_model_merged")
    files = [f"onnx/fp16/{name}.onnx{data}" for name in names for data in ("", "_data")]
    theirs = fetched(CONVERSION, CONVERSION_REVISION, *files)
    positions = fetched(CONVERSION, CONVERSION_REVISION, POSITIONS) / Path(POSITIONS).name
    published = fetched(READER, READER_REVISION, f"{PACK}/draft.onnx", f"{PACK}/draft.onnx_data", f"{PACK}/table_t.bin")
    drafted = fetched(READER, READER_REVISION, DRAFTER)
    (theirs / positions.name).unlink(missing_ok=True)
    (theirs / positions.name).hardlink_to(positions)
    write_wide(theirs / "decoder_model_merged.onnx_data")
    ours = {}
    for name in ("vision_encoder", "decoder_model_merged"):
        path = theirs / f"original-{name}.onnx"
        path.write_bytes((out / f"{name}.onnx").read_bytes())
        ours[name] = session(path)

    # A page that fills 40 x 28 patches but for a strip at its right and lower edge.
    rng = np.random.default_rng(0)
    rows, cols, size = 40, 28, (40 * 16 - 5, 28 * 16 - 9)
    pixels = rng.normal(0, 1, (rows, cols, 768)).astype(np.float32)
    wy, wx = navit_weights(rows, size[0]), navit_weights(cols, size[1])
    features = ours["vision_encoder"].run(None, {"pixel_values": pixels, "pos_wy": wy, "pos_wx": wx})[0]
    grid = np.load(positions, allow_pickle=False).reshape(128, 128, -1).astype(np.float32)
    places = np.einsum("yr,xc,rcd->yxd", wy, wx, grid, optimize=True)
    tokens = session(theirs / "patch_embed.onnx").run(None, {"patches": pixels.reshape(-1, 768)})[0]
    tokens = tokens.reshape(rows, cols, -1) + places
    want = session(widened(theirs / "vision_encoder.onnx")).run(None, {"patch_tokens": tokens[None]})[0]
    assert features.shape == want.shape, (features.shape, want.shape)
    off = np.abs(features - want).max() / np.abs(want).max()
    print(f"encoder: {features.shape[1]} rows of features, at most {off:.2e} of the largest value off")
    assert off < 1e-3, off

    # The page and the prompt, then a block of five tokens, as a draft's.
    table = np.memmap(theirs / "decoder_model_merged.onnx_data", np.uint8, "r")
    lm_head = stored_in(onnx.load(theirs / "decoder_model_merged.onnx", load_external_data=False).graph)["lm_head"]
    table = table[lm_head.offset : lm_head.offset + lm_head.length].view(np.float16)
    table = table.reshape(lm_head.dims).astype(np.float32)
    embed, decode = session(theirs / "embed_tokens.onnx"), session(widened(theirs / "decoder_model_merged.onnx"))
    kinds = [(layer, kind) for layer in range(DECODER_LAYERS) for kind in ("key", "value")]
    empty = np.zeros((1, 8, 0, 64), np.float32)
    cache = {f"past_key_values.{layer}.{kind}": empty for layer, kind in kinds}
    past = {f"past_{kind}_{layer}": empty for layer, kind in kinds}
    total = 0
    for prefix, ids in ((features, [2, 0, 72284, 72286, 72287, 72290]), (features[:, :0], [500, 501, 502, 503, 504])):
        given = np.array([ids], np.int64)
        total += prefix.shape[1] + len(ids)
        feeds = {"inputs_embeds": prefix, "input_ids": given, "attention_mask": np.ones((1, total), np.int64)}
        cells = {"cell_count": np.array([rows * cols // 4], np.int64), "table_t": table}
        wanted = [o.name for o in ours["decoder_model_merged"].get_outputs()]
        a = dict(zip(wanted, ours["decoder_model_merged"].run(wanted, feeds | cells | cache), strict=True))
        embeds = np.concatenate([prefix, embed.run(None, {"input_ids": given})[0]], 1)
        outputs = [o.name for o in decode.get_outputs()]
        feeds = {"inputs_embeds": embeds, "attention_mask": np.ones((1, total), np.float32)}
        b = dict(zip(outputs, decode.run(outputs, feeds | past), strict=True))
        mine, theirs_ = a["logits"][0], b["logits"][0, -len(ids) :]
        off = np.abs(mine - theirs_).max()
        print(f"decoder: {len(ids)} rows of logits, at most {off:.4f} off, of values up to {np.abs(theirs_).max():.0f}")
        assert np.array_equal(mine.argmax(1), theirs_.argmax(1)) and off < 0.01, off
        cache = {f"past_key_values.{layer}.{kind}": a[f"present.{layer}.{kind}"] for layer, kind in kinds}
        past = {f"past_{kind}_{layer}": b[f"present_{kind}_{layer}"] for layer, kind in kinds}

    # The same steps over the page reader's drafter, whose published graph says what must come out.
    graph = onnx.load(WIDE_DRAFT, load_external_data=False)
    same = published / "same" / "draft.onnx"
    same.parent.mkdir(exist_ok=True)
    onnx.save(drafter(graph, *drafter_weights(READER, READER_REVISION)), same)
    raw = (drafted / Path(DRAFTER).name).read_bytes()
    with np.errstate(over="ignore"):  # the file's header, which is no value
        (same.parent / Path(DRAFTER).name).write_bytes(halves_of_singles(raw).astype(np.float16).tobytes())
    write_wide(same.parent / Path(DRAFTER).name)
    a, b = session(published / "draft.onnx"), session(same)
    table = np.fromfile(published / "table_t.bin", np.float16).reshape(1024, -1).astype(np.float32)
    none = np.zeros((8, 0, 64), np.float32)
    feeds = {
        "ctx_states_all": rng.normal(0, 1, (1, 60, 3072)).astype(np.float32),
        "ctx_len": np.array([60], np.int64),
        "input_ids": np.array([500, *[3] * 16], np.int64),
        "table_t": table,
    } | {i.name: none for i in a.get_inputs() if i.name.startswith("past_")}
    (ids, scores, *_), (ids_b, scores_b, *_) = a.run(None, feeds), b.run(None, feeds)
    off = np.abs(scores - scores_b).max()
    print(f"drafter: {ids.shape[0]} tokens' candidates, scores at most {off:.4f} off, of up to {np.abs(scores).max():.0f}")
    assert np.array_equal(ids[:, 0], ids_b[:, 0]) and off < 0.2, off


def without_notes(model: onnx.ModelProto) -> onnx.ModelProto:
    """Without what the exporter noted at every node, such as the lines of code that it was made from."""
    graph = model.graph
    for each in (model, graph, *graph.node, *graph.initializer, *graph.input, *graph.output, *graph.value_info):
        each.ClearField("doc_string")
        each.ClearField("metadata_props")
    return model


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("out", type=Path)
    parser.add_argument("--check", action="store_true", help="compare with the published graphs (downloads weights)")
    parser.add_argument("--threads", type=int, default=8)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    conversion = {
        name: graph_of(CONVERSION, CONVERSION_REVISION, f"onnx/fp16/{name}.onnx")
        for name in ("patch_embed", "vision_encoder", "decoder_model_merged")
    }
    read = graph_of(READER, READER_REVISION, f"{PACK}/vision_encoder.onnx")
    write, table = decoder(onnx.load(WITH_OUTPUTS, load_external_data=False), conversion["decoder_model_merged"])
    made = {
        "vision_encoder": encoder(read, conversion["patch_embed"], conversion["vision_encoder"]),
        "decoder_model_merged": write,
        "draft": drafter(
            onnx.load(WIDE_DRAFT, load_external_data=False), *drafter_weights(ORIGINAL, ORIGINAL_REVISION)
        ),
    }
    for name, model in made.items():
        (args.out / f"{name}.onnx").write_bytes(without_notes(model).SerializeToString(deterministic=True))
    print(f"wrote {', '.join(made)} to {args.out}; the token table: {table}")
    if args.check:
        check(args.out, args.threads)


if __name__ == "__main__":
    main()
