# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#   "onnx",
#   "onnxruntime>=1.32",
#   "huggingface-hub",
#   "numpy",
# ]
# ///
"""Give the page reader's decoder graphs two more outputs: where on the page the model looked for each token, and the
highest scores of each. And let the page widen the weights of the decoder and of its drafter.

    uv run tools/reader-decoder/add_outputs.py frontend/app/static/decoders --check

Takes `decoder_model_merged.onnx` of each pack from the model repository at the revision the page is pinned to
(frontend/app/src/lib/reader-config.ts) and writes `<pack>.onnx`: the same nodes, the same weights (still in the pack's
own `decoder_model_merged.onnx_data`, which the page downloads anyway), and

  input   cell_count  int64 [1]                 how many image cells the page has
  output  row_shares  float32 [1, rows, cells]  for each row of `logits`, the share of its attention on each cell
  output  row_choice  float32 [1, rows, 33]     for each row of `logits`, the logarithm of the sum of the exponentials
                                                of all its scores, its 16 highest scores, and their tokens

Most weights of `fast32w16d` are stored in half precision and used in single precision. The published graphs have a
Cast for each, which the browser's runtime works out while it makes the session, in memory of its own that never
shrinks again: 400 MB for the decoder and its drafter. Here such a weight is in single precision already, at twice its
place in a file that is called like its own with `.wide` after it. There is no such file: the page widens the part that
the runtime asks for (frontend/app/src/lib/reader/weights.ts). That is all that is done to the drafter, which is
written as `<pack>-draft.onnx`.

`graphs.json` beside them names each graph by the SHA-256 of the published graph it was made from: the page uses a
graph only with the very weights it belongs to.

`row_choice` is there for speed, in the graphs that check a draft: a call gives 17 rows of 72,512 scores, five
megabytes to fetch from the graphics card and to look through on the processor, where these few settle nearly every
choice. Of equal scores the lower token comes first.

What `row_shares` holds (measured upstream; frontend/app/src/lib/reader/PROVENANCE.md): in decoder layers 7, 8 and 9,
the query's softmax over every key it may see (the image, the prompt, the text so far), the largest share among the
heads, and the mean over the three layers. The cell with the largest one is where the token stands; the page also
shows the others.

Which keys are image cells: the decoder is a prefix language model, so the image's rows are always the first keys
of the cache, and only their number changes from page to page. The page knows it (the encoder's output has one row
a cell and a last one that sums the page up), so it is an input; nothing has to be kept from one call to the next.

A draft pack's decoder reads several tokens a call. Row i may not see the keys of the rows after it, so those are
masked here as the attention masks them. The cache may be a buffer longer than its contents; only the rows that the
attention mask counts are read.

`--check` runs both graphs on onnxruntime (CPU) with the published weights: every published output must be the same
bit for bit, the drafter's too, and the shares and the highest scores must be those that numpy gets by the definitions
above.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import tempfile
from collections import Counter
from pathlib import Path

import numpy as np
import onnx
from huggingface_hub import hf_hub_download
from onnx import TensorProto, helper, numpy_helper

REPO = "Gabriel/diffu-nemotron-parse-htr"
REVISION = "d69f2d73dcf1a79c286910c00cc9df56a6e428d0"
PACKS = ("fast32w16d", "fast32w16", "q8v", "fp16")
FOLDERS = {"fp16": "onnx/fp16"}  # the processor's pack stands beside those of the browser
WITH_DRAFT = ("fast32w16d",)
GRAPH, DRAFT = "decoder_model_merged.onnx", "draft.onnx"
WIDE = ".wide"
LAYERS = (7, 8, 9)
HEADS, KV_HEADS, HEAD_DIM = 16, 8, 64
PER_KEY = HEADS // KV_HEADS
MAX_ROWS = 64  # the most rows a call may bring: the prompt has 6 ids, a draft proposes at most 32 tokens
HIGHEST = 16
PARTS = 88  # that the scores are sorted in: the browser's runtime sorts up to 2,048 values in one step, and more in 150
P = "ra_atr_"  # the prefix of every name added


class Builder:
    """Appends nodes and small constants to a graph."""

    def __init__(self, graph: onnx.GraphProto) -> None:
        self.graph = graph
        self.count = 0

    def ints(self, name: str, values: list[int]) -> str:
        self.graph.initializer.append(numpy_helper.from_array(np.array(values, np.int64), P + name))
        return P + name

    def floats(self, name: str, values: object) -> str:
        self.graph.initializer.append(numpy_helper.from_array(np.array(values, np.float32), P + name))
        return P + name

    def node(self, op: str, *inputs: str, out: str = "", **attributes: object) -> str:
        """The name of its first output; a second one is called the same with `_at` after it."""
        self.count += 1
        out = out or f"{P}{op.lower()}_{self.count}"
        outputs = [out, f"{out}_at"] if op == "TopK" else [out]
        self.graph.node.append(helper.make_node(op, list(inputs), outputs, name=f"{P}{self.count}", **attributes))
        return out


def folder_of(pack: str) -> str:
    return FOLDERS.get(pack, f"onnx/web/{pack}")


def verifies(graph: onnx.GraphProto) -> bool:
    """Whether it is the decoder of a draft pack, which gives the scores of every new row, not of the last one only."""
    return any(i.name == "table_t" for i in graph.input)


def add_shares_to_fused(b: Builder) -> None:
    """GroupQueryAttention keeps its softmax to itself: the shares are computed from its queries and its cache.

    The three layers go through one set of nodes, stacked on a first axis.
    """
    attention = {n.output[1]: n for n in b.graph.node if n.op_type == "GroupQueryAttention"}
    zero, one, two, last = b.ints("0", [0]), b.ints("1", [1]), b.ints("2", [2]), b.ints("3", [3])
    layers = [attention[f"present.{layer}.key"] for layer in LAYERS]
    for gqa in layers:
        assert {a.name for a in gqa.attribute} == {"num_heads", "kv_num_heads"}, gqa  # no rotary, no custom scale

    # The number of keys in use, and of rows whose logits the graph gives: all new ids in a verify decoder, else 1.
    total = b.node("Shape", "attention_mask", start=1, end=2)
    rows = b.node("Shape", "input_ids", start=1, end=2) if verifies(b.graph) else one

    # The packed input holds a row's query heads first: [1, new rows, 16 * 64 + 2 * 8 * 64].
    q = b.node("Concat", *(gqa.input[0] for gqa in layers), axis=0)
    starts = b.node("Concat", b.node("Neg", rows), zero, axis=0)
    q = b.node("Slice", q, starts, b.ints("query_end", [2**31 - 1, HEADS * HEAD_DIM]), b.ints("1_2", [1, 2]))
    q = b.node("Mul", q, b.floats("scale", HEAD_DIM**-0.5))
    # Query heads 2k and 2k + 1 read key head k: [layers, key heads, 64, 2 x rows].
    q = b.node("Reshape", q, b.ints("query_shape", [len(LAYERS), -1, KV_HEADS, PER_KEY, HEAD_DIM]))
    q = b.node("Transpose", q, perm=[0, 2, 4, 3, 1])
    q = b.node("Reshape", q, b.ints("query_flat", [len(LAYERS), KV_HEADS, HEAD_DIM, -1]))
    k = b.node("Concat", *(b.node("Slice", gqa.output[1], zero, total, two) for gqa in layers), axis=0)
    s = b.node("Transpose", b.node("MatMul", k, q), perm=[0, 1, 3, 2])
    s = b.node("Reshape", s, b.node("Concat", b.ints("3_16", [len(LAYERS), HEADS]), rows, total, axis=0))

    # The last keys are the rows' own: key j is hidden from row i < j.
    if verifies(b.graph):
        hidden = np.triu(np.full((MAX_ROWS, MAX_ROWS), -1e9, np.float32), 1)
        b.graph.initializer.append(numpy_helper.from_array(hidden, P + "hidden"))
        hide = b.node("Slice", P + "hidden", b.ints("0_0", [0, 0]), b.node("Concat", rows, rows, axis=0))
        before = b.node("Sub", total, rows)
        hide = b.node("Pad", hide, b.node("Concat", zero, before, b.ints("0_0_end", [0, 0]), axis=0))
        s = b.node("Add", s, hide)

    share = b.node("Slice", b.node("Softmax", s, axis=-1), zero, "cell_count", last)
    share = b.node("ReduceMax", share, one, keepdims=0)
    b.node("ReduceMean", share, zero, keepdims=1, out="row_shares")


def add_shares_to_plain(b: Builder) -> None:
    """The old layout writes its attention out: the shares are the Softmax nodes' outputs, [1, 16, rows, keys]."""
    softmaxes = [n.output[0] for n in b.graph.node if n.op_type == "Softmax"]
    assert len(softmaxes) == 10, softmaxes
    zero, one, three = b.ints("0", [0]), b.ints("1", [1]), b.ints("3", [3])
    minus, end = b.ints("minus_1", [-1]), b.ints("end", [2**31 - 1])
    shares = []
    for layer in LAYERS:
        last = b.node("Slice", softmaxes[layer], minus, end, b.ints(f"2_{layer}", [2]), one)
        cells = b.node("Slice", last, zero, "cell_count", three, one)
        shares.append(b.node("Cast", cells, to=TensorProto.FLOAT))  # one of the packs computes in half precision
    share = b.node("ReduceMax", b.node("Concat", *shares, axis=0), one, keepdims=0)  # [3, 1, cells]
    b.node("ReduceMean", share, zero, keepdims=1, out="row_shares")


def add_choice(b: Builder) -> None:
    """The highest scores: those of each part of a row, then the highest of these.

    Everything is in single precision, which holds each of the 72,512 tokens as it is: one output is fetched at once.
    """
    scores = next(o for o in b.graph.output if o.name == "logits").type.tensor_type
    vocab = scores.shape.dim[2].dim_value
    size, rest = divmod(vocab, PARTS)
    assert rest == 0 and PARTS * HIGHEST <= 2048 and scores.elem_type == TensorProto.FLOAT, vocab
    last, count = b.ints("last", [-1]), b.ints("highest", [HIGHEST])
    together = b.ints("together", [-1, PARTS * HIGHEST])

    parts = b.node("Reshape", "logits", b.ints("parts", [-1, PARTS, size]))
    first = b.node("TopK", parts, count)
    highest = b.node("TopK", b.node("Reshape", first, together), count)
    in_part = b.node("Gather", b.floats("in_part", np.arange(size)), f"{first}_at")
    tokens = b.node("Add", in_part, b.floats("part_begins", np.arange(PARTS)[None, :, None] * size))
    tokens = b.node("GatherElements", b.node("Reshape", tokens, together), f"{highest}_at", axis=1)
    every = b.node("ReduceLogSumExp", b.node("ReduceLogSumExp", parts, last, keepdims=0), last, keepdims=1)
    choice = b.node("Concat", every, highest, tokens, axis=1)
    b.node("Unsqueeze", choice, b.ints("first", [0]), out="row_choice")


def widened_by_the_page(published: onnx.ModelProto) -> onnx.ModelProto:
    """The graph without the Casts of its stored weights."""
    model = onnx.ModelProto()
    model.CopyFrom(published)
    graph = model.graph
    halves = {
        t.name: t
        for t in graph.initializer
        if t.data_location == TensorProto.EXTERNAL and t.data_type == TensorProto.FLOAT16
    }
    uses = Counter(name for node in graph.node for name in node.input)
    for cast in [n for n in graph.node if n.op_type == "Cast" and n.input[0] in halves]:
        tensor = halves[cast.input[0]]
        assert cast.attribute[0].i == TensorProto.FLOAT and uses[tensor.name] == 1, cast
        tensor.name, tensor.data_type = cast.output[0], TensorProto.FLOAT
        for entry in tensor.external_data:
            entry.value = entry.value + WIDE if entry.key == "location" else str(2 * int(entry.value))
        graph.node.remove(cast)
    return model


def write_wide(data: Path) -> None:
    """The file that the page only makes believe, for a runtime that reads files."""
    with np.errstate(invalid="ignore"):  # what is stored in single precision, which nobody asks for there
        np.fromfile(data, np.float16).astype(np.float32).tofile(f"{data}{WIDE}")


def with_outputs(published: onnx.ModelProto) -> onnx.ModelProto:
    model = widened_by_the_page(published)
    graph = model.graph
    graph.input.append(helper.make_tensor_value_info("cell_count", TensorProto.INT64, [1]))
    b = Builder(graph)
    if any(n.op_type == "GroupQueryAttention" for n in graph.node):
        add_shares_to_fused(b)
    else:
        add_shares_to_plain(b)
    graph.output.append(helper.make_tensor_value_info("row_shares", TensorProto.FLOAT, [1, "rows", "cells"]))
    if verifies(graph):
        add_choice(b)
        width = 1 + 2 * HIGHEST
        graph.output.append(helper.make_tensor_value_info("row_choice", TensorProto.FLOAT, [1, "rows", width]))
    return model


def expected_shares(model: onnx.ModelProto, out: dict[str, np.ndarray], cells: int, total: int, rows: int) -> np.ndarray:
    """The shares by the definition, in numpy, from the queries (or the attention) that `probe` exposes."""
    acc = np.zeros((rows, cells))
    for layer, name in zip(LAYERS, probed(model), strict=True):
        if name.startswith("softmax"):
            acc += out[name][0, :, -rows:, :cells].max(0)
            continue
        q = out[name][0, -rows:, : HEADS * HEAD_DIM].reshape(rows, HEADS, HEAD_DIM).astype(np.float64)
        k = out[f"present.{layer}.key"][0].astype(np.float64)
        best = np.zeros((rows, cells))
        for head in range(HEADS):
            s = q[:, head] @ k[head // PER_KEY].T / HEAD_DIM**0.5
            for row in range(rows):
                visible = s[row, : total - rows + row + 1]
                p = np.exp(visible - visible.max())
                best[row] = np.maximum(best[row], p[:cells] / p.sum())
        acc += best
    return acc / len(LAYERS)


def check_choice(logits: np.ndarray, choice: np.ndarray) -> None:
    every, scores, tokens = np.split(choice, [1, 1 + HIGHEST], axis=1)
    order = np.argsort(-logits, axis=1, kind="stable")[:, :HIGHEST]
    assert np.array_equal(tokens, order), "other tokens"
    assert np.array_equal(scores, np.take_along_axis(logits, order, 1)), "other scores"
    wide = logits.astype(np.float64)
    most = wide.max(1, keepdims=True)
    want = most + np.log(np.exp(wide - most).sum(1, keepdims=True))
    assert np.abs(every - want).max() < 1e-4, np.abs(every - want).max()


def probed(model: onnx.ModelProto) -> list[str]:
    fused = [n.input[0] for n in model.graph.node if n.op_type == "GroupQueryAttention"]
    plain = [n.output[0] for n in model.graph.node if n.op_type == "Softmax"]
    return [(fused or plain)[layer] for layer in LAYERS]


def check(pack: str, published: onnx.ModelProto, made: onnx.ModelProto, threads: int) -> None:
    import onnxruntime as ort

    folder = Path(tempfile.gettempdir()) / "ra-atr-reader-decoder"
    data = Path(hf_hub_download(REPO, f"{folder_of(pack)}/{GRAPH}_data", revision=REVISION, local_dir=folder))
    write_wide(data)
    probe = onnx.ModelProto()
    probe.CopyFrom(published)
    probe.graph.output.extend(helper.make_empty_tensor_value_info(name) for name in probed(published))
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    sessions = []
    for name, model in (("published", published), ("made", made), ("probe", probe)):
        path = data.with_name(f"{name}.onnx")
        onnx.save(model, path)
        sessions.append(ort.InferenceSession(path, options, providers=["CPUExecutionProvider"]))
    old, new, seen = sessions
    inputs = {i.name for i in old.get_inputs()}
    rng = np.random.default_rng(0)
    fixed = {}
    if "table_t" in inputs:
        table = hf_hub_download(REPO, f"onnx/web/{pack}/table_t.bin", revision=REVISION, local_dir=folder)
        fixed["table_t"] = np.fromfile(table, np.float16).reshape(1024, -1).astype(np.float32)

    def feeds(prefix: int, ids: list[int], cache: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
        past = cache["past_key_values.0.key"].shape[2]
        out = {"inputs_embeds": rng.normal(0, 1, (1, prefix, 1024)).astype(np.float32)}
        if "input_ids" in inputs:
            out["input_ids"] = np.array([ids], np.int64)
        else:  # the old layout takes the ids as embeddings: random ones do here
            out["inputs_embeds"] = rng.normal(0, 1, (1, prefix + len(ids), 1024)).astype(np.float32)
        out["attention_mask"] = np.ones((1, past + prefix + len(ids)), np.int64)
        return out | cache | fixed

    cells = 12 * 26
    empty = np.zeros((1, KV_HEADS, 0, HEAD_DIM), np.float32)
    cache = {f"past_key_values.{i}.{kind}": empty for i in range(10) for kind in ("key", "value")}
    # The page and the prompt; one token; and, where the graph gives every row's logits, a draft's block of 17,
    # its last rows dropped again as a rejected draft's are, and another block.
    calls = [(cells + 1, [2, 0, 11, 12, 13, 14], 0), (0, [500], 0)]
    if "table_t" in inputs:
        calls += [(0, list(range(600, 617)), 9), (0, list(range(700, 717)), 0)]
    compared = 0
    for prefix, ids, drop in calls:
        given = feeds(prefix, ids, cache)
        outputs = [o.name for o in old.get_outputs()]
        a = dict(zip(outputs, old.run(outputs, given), strict=True))
        counted = given | {"cell_count": np.array([cells], np.int64)}
        got = dict(zip(names := [o.name for o in new.get_outputs()], new.run(names, counted), strict=True))
        shares = got["row_shares"]
        for name in outputs:
            assert np.array_equal(a[name], got[name]), f"{pack}: {name} changed"
        assert ("row_choice" in got) == ("table_t" in fixed), pack
        if "row_choice" in got:
            check_choice(a["logits"][0], got["row_choice"][0])
        exposed = dict(zip(wanted := [*outputs, *probed(published)], seen.run(wanted, given), strict=True))
        total, rows = given["attention_mask"].shape[1], a["logits"].shape[1]
        want = expected_shares(published, exposed, cells, total, rows)
        assert shares.shape == (1, rows, cells), (pack, shares.shape)
        assert np.abs(shares[0] - want).max() < 1e-5, (pack, np.abs(shares[0] - want).max())
        assert np.array_equal(shares[0].argmax(1), want.argmax(1)), pack
        compared += rows
        keep = total - drop
        cache = {f"past_key_values.{i}.{k}": a[f"present.{i}.{k}"][:, :, :keep] for i in range(10) for k in ("key", "value")}
    print(f"{pack}: every published output unchanged over {len(calls)} calls, {compared} rows as numpy has them")


def check_draft(pack: str, published: onnx.ModelProto, made: onnx.ModelProto, threads: int) -> None:
    import onnxruntime as ort

    folder = Path(tempfile.gettempdir()) / "ra-atr-reader-decoder"
    data = Path(hf_hub_download(REPO, f"onnx/web/{pack}/{DRAFT}_data", revision=REVISION, local_dir=folder))
    table = hf_hub_download(REPO, f"onnx/web/{pack}/table_t.bin", revision=REVISION, local_dir=folder)
    write_wide(data)
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    rng = np.random.default_rng(0)
    given = {
        "ctx_states_all": rng.normal(0, 1, (1, 60, 3072)).astype(np.float32),
        "ctx_len": np.array([60], np.int64),
        "input_ids": np.array([500, *[3] * 16], np.int64),
        "table_t": np.fromfile(table, np.float16).reshape(1024, -1).astype(np.float32),
    }
    none = np.zeros((KV_HEADS, 0, HEAD_DIM), np.float32)
    outputs = []
    for name, model in (("published-draft", published), ("made-draft", made)):
        path = data.with_name(f"{name}.onnx")
        onnx.save(model, path)
        session = ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])
        past = {i.name: none for i in session.get_inputs() if i.name.startswith("past_")}
        outputs.append(session.run(None, given | past))
    old, new = outputs
    assert len(old) == len(new) and all(np.array_equal(a, b) for a, b in zip(old, new, strict=True)), pack
    print(f"{pack}: all {len(old)} outputs of the drafter unchanged")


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
    parser.add_argument("--packs", nargs="+", default=list(PACKS), choices=PACKS)
    parser.add_argument("--check", action="store_true", help="compare with the published graphs (downloads weights)")
    parser.add_argument("--threads", type=int, default=8)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    listing = args.out / "graphs.json"
    graphs: dict[str, str] = json.loads(listing.read_text()) if listing.exists() else {}
    for pack in args.packs:
        ways = [(GRAPH, f"{pack}.onnx", with_outputs, check)]
        if pack in WITH_DRAFT:
            ways.append((DRAFT, f"{pack}-draft.onnx", widened_by_the_page, check_draft))
        for graph, name, make, compare in ways:
            path = hf_hub_download(REPO, f"{folder_of(pack)}/{graph}", revision=REVISION)
            published = onnx.load(path, load_external_data=False)
            made = make(published)
            (args.out / name).write_bytes(without_notes(made).SerializeToString(deterministic=True))
            graphs = {digest: other for digest, other in graphs.items() if other != name}
            graphs[hashlib.sha256(Path(path).read_bytes()).hexdigest()] = name
            if args.check:
                compare(pack, published, made, args.threads)
    listing.write_text(json.dumps(graphs, indent="\t") + "\n")
    print(f"wrote {', '.join(args.packs)} to {args.out}")


if __name__ == "__main__":
    main()
