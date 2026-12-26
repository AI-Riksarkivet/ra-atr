# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#   "torch",
#   "torchvision",
#   "transformers>=5.22",
#   "onnx",
#   "onnxruntime>=1.32",
#   "onnxscript",
#   "safetensors",
#   "tokenizers",
#   "huggingface-hub",
#   "pillow",
#   "numpy",
# ]
# ///
"""Make the browser pack that ra-atr's MiniCPM-OCR worker loads, from a MiniCPM-OCR fine-tune on the Hub.

    uv run tools/export-minicpm/export_minicpm.py out/ --check line1.jpg line2.jpg \
        --fixtures frontend/app/src/lib

Writes into the output folder (frontend/app/src/lib/minicpm/pack.ts describes it to the page):

  vision_encoder.onnx (+ .onnx_data)        a line's patches -> the rows that stand for it in the prompt.
                                            Weights stored in float16 and widened to float32 when the session
                                            is made: float32 arithmetic, half the download.
  decoder_model_merged.onnx (+ .onnx_data)  the language model with its state as inputs and outputs. MatMul
                                            weights in 8 bits (MatMulNBits); scores for the last position only.
  embed_tokens.bin                          the token table [vocab, hidden] in float16, row-major. The page
                                            looks rows up itself.
  tokenizer.json                            the model's tokenizer file, as it is.
  config.json                               the prompt around the image tokens, the ids that end a reading,
                                            the file names, the decoder nodes the page keeps on the CPU.
  README.md                                 what the pack is and where its parts come from.

How the two graphs are made:

  The language model of MiniCPM-OCR has exactly the shape of Qwen3.5-0.8B, whose browser decoder graph is
  published (onnx-community/Qwen3.5-0.8B-ONNX). That graph names its weights after the PyTorch ones, with a
  few fixed transforms (MatMul weights transposed, norms stored as 1 + weight, A_log as -exp). Each transform
  is first checked against the original Qwen3.5-0.8B weights, so the mapping is measured, not assumed; then
  the fine-tuned weights are put in by the same mapping.

  The vision half (the tower and the 2 x 2 merger, "4x" mode) is exported from PyTorch for one image a call.
  Two index vectors that depend only on the patch grid are inputs, computed by the page
  (frontend/app/src/lib/minicpm/preprocess.ts), so the graph has one dynamic size and no shape arithmetic.

`--check` reads each line image with PyTorch (`generate`, greedy) and with the exported graphs on onnxruntime,
in the worker's loop. It fails unless the full-precision graphs give PyTorch's token ids, and reports how the
pack compares. `--fixtures` writes the two fixtures of the page's tests: what the processor makes of synthetic
images, and token ids with the text the Python tokenizer decodes them to.

Sizes to expect: about 10 GB of downloads (the three repositories), 6 GB of intermediate files in --work, and
a 2.2 GB pack. Everything runs on the CPU.
"""

import argparse
import hashlib
import json
import logging
import re
import shutil
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch
import torch.nn.functional as F
from huggingface_hub import snapshot_download
from onnx import TensorProto, helper, numpy_helper
from PIL import Image
from safetensors import safe_open
from torch import nn

MODEL = ("Gabriel/diffu-minicpm-ocr-htr", "f42a03d36b53d338980a4e015d88af5a6f652324")
BASE = "openbmb/MiniCPM-OCR-1.0"  # what the fine-tune started from, by its model card
QWEN = ("Qwen/Qwen3.5-0.8B", "2fc06364715b967f1860aea9cf38778875588b17")
QWEN_ONNX = ("onnx-community/Qwen3.5-0.8B-ONNX", "8fe9dbe3fb39fe902e18df9be84b6a0ac77ae0f6")

PATCH = 14
POSITION_SIDE = 70
MAX_PIXELS = 448 * 448
MAX_NEW_TOKENS = 256
PROMPT = "Text Recognition:"
PREFIX = "model.language_model."
DECODER_BITS = 8  # 4 bits read 64 test lines with 0.4 points more character error; 8 bits with none


# --------------------------------------------------------------------------------------------------------
# The language model: fine-tuned weights into the published graph
# --------------------------------------------------------------------------------------------------------


def source(name: str) -> tuple[str, str] | None:
    """The PyTorch key and transform for a graph initializer, or None for a constant of the graph."""
    if name == "lm_head.MatMul.weight":
        return "embed_tokens.weight", "T"
    m = re.fullmatch(r"model\.layers\.(\d+)\.(.+)", name)
    if not m:
        return None
    layer, rest = f"layers.{m.group(1)}.", m.group(2)
    if rest == "final_norm_layernorm.weight":
        return "norm.weight", "id"
    table = {
        "input_layernorm.weight": ("input_layernorm.weight", "id"),
        "post_attention_layernorm.weight": ("post_attention_layernorm.weight", "id"),
        "gdn.conv1d.weight": ("linear_attn.conv1d.weight", "squeeze1"),
        "gdn.conv1d.weight_3d": ("linear_attn.conv1d.weight", "id"),
        "gdn.A_neg_exp": ("linear_attn.A_log", "negexp"),
        "gdn.dt_bias": ("linear_attn.dt_bias", "id"),
        "gdn.norm.weight": ("linear_attn.norm.weight", "id"),
        "attn.q_norm.layernorm.weight": ("self_attn.q_norm.weight", "id"),
        "attn.k_norm.layernorm.weight": ("self_attn.k_norm.weight", "id"),
    }
    if rest in table:
        key, how = table[rest]
        return layer + key, how
    m = re.fullmatch(r"(gdn|attn|mlp)\.(\w+)\.MatMul\.weight", rest)
    if m:
        block = {"gdn": "linear_attn", "attn": "self_attn", "mlp": "mlp"}[m.group(1)]
        return f"{layer}{block}.{m.group(2)}.weight", "T"
    raise SystemExit(f"no rule for initializer {name}")


def transform(tensor: torch.Tensor, how: str) -> np.ndarray:
    tensor = tensor.to(torch.float32)
    if how == "T":
        tensor = tensor.T
    elif how == "squeeze1":
        tensor = tensor.squeeze(1)
    elif how == "negexp":
        tensor = -torch.exp(tensor)
    elif how == "plus1":
        tensor = tensor + 1.0
    return np.ascontiguousarray(tensor.numpy())


def save(model: onnx.ModelProto, folder: Path, name: str) -> None:
    for stale in folder.glob(name + "*"):
        stale.unlink()
    onnx.save(
        model,
        str(folder / name),
        save_as_external_data=True,
        all_tensors_to_one_file=True,
        location=name + "_data",
        size_threshold=1024,
    )
    size = sum(p.stat().st_size for p in folder.glob(name + "*"))
    print(f"  wrote {folder / name}: {size / 2**20:.0f} MB", flush=True)


def transplant(reference: Path, qwen_weights: Path, mini_weights: Path, out: Path) -> np.ndarray:
    """The full-precision decoder graph with the fine-tuned weights; returns the token table [vocab, hidden]."""
    print("language model: checking the weight mapping against Qwen3.5-0.8B, then applying it", flush=True)
    model = onnx.load(str(reference))
    worst, replaced = 0.0, 0
    with safe_open(str(qwen_weights), "pt") as qwen, safe_open(str(mini_weights), "pt") as mini:
        for init in model.graph.initializer:
            found = source(init.name)
            if found is None:
                continue
            key, how = found
            ref = numpy_helper.to_array(init)
            # Step 1: the rule gives the published graph's weight from the original PyTorch one.
            got = transform(qwen.get_tensor(PREFIX + key), how)
            # A norm weight may be stored as 1 + weight; the published graph decides, layer by layer.
            plain_norm = how == "id" and "norm" in key and got.shape == ref.shape
            if plain_norm and np.abs(got - ref).max() > np.abs(got + 1.0 - ref).max():
                how, got = "plus1", got + 1.0
            if got.shape != ref.shape:
                raise SystemExit(f"{init.name}: shape {got.shape} != {ref.shape}")
            error = float(np.abs(got - ref.astype(np.float32)).max())
            scale = float(np.abs(ref).max()) or 1.0
            if error > 6e-3 * max(1.0, scale):  # bfloat16 rounding of a weight near 1 is 0.0039
                raise SystemExit(f"{init.name}: rule '{how}' from {key} is off by {error:.4g}")
            worst = max(worst, error)
            # Step 2: the same rule on the fine-tuned weights.
            new = transform(mini.get_tensor(PREFIX + key), how).astype(ref.dtype)
            if key != "embed_tokens.weight" and new.shape != ref.shape:
                raise SystemExit(f"{init.name}: fine-tuned shape {new.shape} != {ref.shape}")
            init.CopyFrom(numpy_helper.from_array(new, init.name))
            replaced += 1
        table = mini.get_tensor(PREFIX + "embed_tokens.weight").to(torch.float32).numpy()
    print(f"  {replaced} weights replaced; every rule reproduced the published graph (largest difference {worst:.3g})")
    for output in model.graph.output:
        if output.name == "logits":
            output.type.tensor_type.shape.dim[-1].dim_value = table.shape[0]
    del model.graph.value_info[:]
    save(model, out, "decoder_model_merged.onnx")
    return table


# --------------------------------------------------------------------------------------------------------
# The vision half
# --------------------------------------------------------------------------------------------------------


class Vision(nn.Module):
    """pixel_values [1, 3, 14, patches * 14], position_ids [patches], merge_index [patches]
    -> image_features [patches / 4, hidden]"""

    def __init__(self, full):
        super().__init__()
        assert full.config.downsample_mode == "4x" and full.config.merger_times == 1
        self.tower = full.model.vision_tower
        self.mlp = full.model.merger.mlp[0]
        self.heads = self.tower.config.num_attention_heads

    def forward(self, pixel_values, position_ids, merge_index):
        embeddings = self.tower.embeddings
        x = embeddings.patch_embedding(pixel_values).flatten(2).transpose(1, 2)  # [1, patches, 1152]
        x = x + embeddings.position_embedding(position_ids).unsqueeze(0)
        for layer in self.tower.encoder.layers:
            attention = layer.self_attn
            y = layer.layer_norm1(x)
            shape = (1, -1, self.heads, attention.head_dim)
            q = attention.q_proj(y).view(shape).transpose(1, 2)
            k = attention.k_proj(y).view(shape).transpose(1, 2)
            v = attention.v_proj(y).view(shape).transpose(1, 2)
            y = F.scaled_dot_product_attention(q, k, v).transpose(1, 2).reshape(1, -1, attention.dim)
            x = x + attention.out_proj(y)
            x = x + layer.mlp(layer.layer_norm2(x))
        x = self.tower.post_layernorm(x)[0]
        x = x[merge_index].reshape(-1, 4 * x.shape[-1])  # one row a 2 x 2 window
        return self.mlp(x)


def index_vectors(rows: int, cols: int) -> tuple[torch.Tensor, torch.Tensor]:
    """position_ids and merge_index for a rows x cols patch grid (both even).

    position_ids: each patch's row of the 70 x 70 position table (nearest bucket).
    merge_index: the patches reordered so that the four of each 2 x 2 window are neighbours.
    """
    boundaries = torch.arange(1 / POSITION_SIDE, 1.0, 1 / POSITION_SIDE)
    by = torch.bucketize(torch.arange(rows) / rows, boundaries, right=True)
    bx = torch.bucketize(torch.arange(cols) / cols, boundaries, right=True)
    position_ids = (by[:, None] * POSITION_SIDE + bx).flatten()
    grid = torch.arange(rows * cols).view(rows // 2, 2, cols // 2, 2)
    return position_ids, grid.permute(0, 2, 1, 3).reshape(-1)


def export_vision(full, out: Path) -> None:
    print("vision half: exporting from PyTorch", flush=True)
    rows, cols = 8, 24
    position_ids, merge_index = index_vectors(rows, cols)
    patches = torch.export.Dim("patches", min=4, max=20000)
    for stale in out.glob("vision_encoder.onnx*"):
        stale.unlink()
    with torch.inference_mode():
        program = torch.onnx.export(
            Vision(full).eval(),
            (torch.randn(1, 3, PATCH, rows * cols * PATCH), position_ids, merge_index),
            dynamo=True,
            input_names=["pixel_values", "position_ids", "merge_index"],
            output_names=["image_features"],
            dynamic_shapes={
                "pixel_values": {3: PATCH * patches},
                "position_ids": {0: patches},
                "merge_index": {0: patches},
            },
            opset_version=21,
        )
    program.save(str(out / "vision_encoder.onnx"), external_data=True)


# --------------------------------------------------------------------------------------------------------
# The pack
# --------------------------------------------------------------------------------------------------------


def vision_for_web(source_dir: Path, out: Path) -> None:
    """Large weights stored in float16 and widened by a Cast: the arithmetic stays float32."""
    model = onnx.load(str(source_dir / "vision_encoder.onnx"), load_external_data=False)
    casts, kept, count = [], [], 0
    for init in model.graph.initializer:
        array = numpy_helper.to_array(init, base_dir=str(source_dir))
        if init.data_type == TensorProto.FLOAT and array.size >= 1024:
            half = array.astype(np.float16)
            assert np.isfinite(half).all(), init.name
            kept.append(numpy_helper.from_array(half, init.name + "_f16"))
            casts.append(
                helper.make_node(
                    "Cast", [init.name + "_f16"], [init.name], to=TensorProto.FLOAT, name="widen_" + init.name
                )
            )
            count += 1
        else:
            kept.append(numpy_helper.from_array(array, init.name))
    del model.graph.initializer[:]
    model.graph.initializer.extend(kept)
    nodes = casts + list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(nodes)
    print(f"vision half: {count} weights stored in float16")
    save(model, out, "vision_encoder.onnx")


def last_token_only(model: onnx.ModelProto) -> None:
    """Score the last position only: `logits` becomes [batch, 1, vocabulary].

    The prompt's call would otherwise return [sequence, vocabulary] scores, a quarter of a gigabyte. The page
    picks the token from the scores itself: an ArgMax node in the graph was measured slower on WebGPU (37 ms a
    token against 20 ms).
    """
    graph = model.graph
    (head,) = [n for n in graph.node if "logits" in n.output]
    graph.initializer.extend(
        [
            numpy_helper.from_array(np.array([-1], np.int64), "last/start"),
            numpy_helper.from_array(np.array([np.iinfo(np.int64).max], np.int64), "last/end"),
            numpy_helper.from_array(np.array([1], np.int64), "last/axis"),
        ]
    )
    graph.node.insert(
        list(graph.node).index(head),
        helper.make_node(
            "Slice", [head.input[0], "last/start", "last/end", "last/axis"], ["last/hidden"], name="last/Slice"
        ),
    )
    head.input[0] = "last/hidden"
    (logits,) = [o for o in graph.output if o.name == "logits"]
    logits.type.tensor_type.shape.dim[1].Clear()
    logits.type.tensor_type.shape.dim[1].dim_value = 1


def loop_nodes(model: onnx.ModelProto) -> list[str]:
    """The nodes inside the per-token loops (Scan) of the linear-attention layers.

    On WebGPU every loop iteration would move its state between the CPU, where the loop itself runs, and the
    GPU: about 8 ms a token and layer, 40 s for a line's prompt. The page keeps these nodes on the CPU
    (onnxruntime-web's `forceCpuNodeNames`), which makes it 2 s.
    """
    names: list[str] = []
    for node in model.graph.node:
        for branch in (a.g for a in node.attribute if a.type == onnx.AttributeProto.GRAPH):
            for scan in (n for n in branch.node if n.op_type == "Scan"):
                (body,) = [a.g for a in scan.attribute if a.type == onnx.AttributeProto.GRAPH]
                assert all(n.name for n in body.node), "a loop node without a name cannot be kept on the CPU"
                names.extend(n.name for n in body.node)
    return sorted(set(names))


def decoder_for_web(source_dir: Path, out: Path) -> list[str]:
    from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer

    logging.getLogger("onnxruntime.quantization.matmul_nbits_quantizer").setLevel(logging.WARNING)  # a line a node
    model = onnx.load(str(source_dir / "decoder_model_merged.onnx"))
    quantizer = MatMulNBitsQuantizer(model, bits=DECODER_BITS, block_size=32, is_symmetric=True, accuracy_level=4)
    quantizer.process()
    quantized = quantizer.model.model
    kinds = [n.op_type for n in quantized.graph.node]
    print(f"language model: {kinds.count('MatMulNBits')} MatMul weights in {DECODER_BITS} bits")
    last_token_only(quantized)
    save(quantized, out, "decoder_model_merged.onnx")
    return loop_nodes(quantized)


def prompt_around_image(processor) -> tuple[list[int], list[int], int]:
    """The chat prompt's token ids before and after the image tokens, from the processor itself."""
    image = Image.new("RGB", (448, 56), "white")
    ids = processor_inputs(processor, image)["input_ids"][0].tolist()
    token = processor.tokenizer.convert_tokens_to_ids("<|image_pad|>")
    first, last = ids.index(token), len(ids) - 1 - ids[::-1].index(token)
    assert all(i == token for i in ids[first : last + 1]), "the image tokens are one run"
    return ids[:first], ids[last + 1 :], token


README = """---
license: apache-2.0
base_model: {model}
library_name: onnxruntime
tags:
  - onnx
  - webgpu
  - htr
---

# {name}: browser pack

[{model}](https://huggingface.co/{model}) (revision `{revision}`) as ONNX graphs for
onnxruntime-web on WebGPU, made by `tools/export-minicpm` of
[ra-atr](https://github.com/AI-Riksarkivet/ra-atr), which loads it. The weights are that model's; nothing was
trained here.

## Source models and licences

| Model | What it is here | Licence |
|---|---|---|
| [{model}](https://huggingface.co/{model}), revision `{revision}` | The weights in this pack: MiniCPM-OCR fine-tuned for historical Swedish handwriting | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| [{base}](https://huggingface.co/{base}) | The model that fine-tune started from | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| [{qwen_onnx}](https://huggingface.co/{qwen_onnx}), revision `{qwen_onnx_revision}` | The decoder graph, here filled with the fine-tuned weights | [Apache-2.0](https://huggingface.co/{qwen}/blob/main/LICENSE) |
| [{qwen}](https://huggingface.co/{qwen}), revision `{qwen_revision}` | MiniCPM-OCR's language model has its shape; its original weights were used to check how the graph stores each weight | [Apache-2.0](https://huggingface.co/{qwen}/blob/main/LICENSE) |

This pack is under Apache-2.0 like its sources. What was changed from them: the model was converted to ONNX;
the vision weights are stored in float16; the language model's MatMul weights are in {bits} bits; the
language model gives scores for the last position only.

## Files

| File | What |
|---|---|
| `vision_encoder.onnx` + `.onnx_data` | A line's patches to the rows that stand for it in the prompt. Weights stored in float16, widened to float32 when the session is made. |
| `decoder_model_merged.onnx` + `.onnx_data` | The language model, with its state as inputs and outputs. MatMul weights in {bits} bits. Scores for the last position only. |
| `embed_tokens.bin` | The token table, [{vocab}, {hidden}] in float16. |
| `tokenizer.json` | The model's tokenizer file. |
| `config.json` | The prompt around the image tokens, the ids that end a reading, the decoder nodes to keep on the CPU. |
"""


def write_pack(full_dir: Path, model_dir: Path, table: np.ndarray, processor, out: Path, revision: str | None) -> None:
    out.mkdir(parents=True, exist_ok=True)
    vision_for_web(full_dir, out)
    cpu_nodes = decoder_for_web(full_dir, out)
    table.astype(np.float16).tofile(out / "embed_tokens.bin")
    shutil.copyfile(model_dir / "tokenizer.json", out / "tokenizer.json")
    head, tail, image_token = prompt_around_image(processor)
    generation = json.loads((model_dir / "generation_config.json").read_text())
    eos = generation["eos_token_id"]
    config = {
        "format": 1,
        "model": MODEL[0],
        "revision": revision,
        "hidden": int(table.shape[1]),
        "vocab": int(table.shape[0]),
        "image_token_id": image_token,
        "eos_token_ids": eos if isinstance(eos, list) else [eos],
        "prompt": {"head": head, "tail": tail},
        "max_new_tokens": MAX_NEW_TOKENS,
        "files": {
            "vision": {"graph": "vision_encoder.onnx", "data": "vision_encoder.onnx_data"},
            "decoder": {"graph": "decoder_model_merged.onnx", "data": "decoder_model_merged.onnx_data"},
            "embed": "embed_tokens.bin",
            "tokenizer": "tokenizer.json",
        },
        "cpu_nodes": cpu_nodes,
    }
    (out / "config.json").write_text(json.dumps(config, indent=1) + "\n")
    (out / "README.md").write_text(
        README.format(
            name=MODEL[0].split("/")[1],
            model=MODEL[0],
            revision=revision or "unknown",
            bits=DECODER_BITS,
            vocab=table.shape[0],
            hidden=table.shape[1],
            base=BASE,
            qwen=QWEN[0],
            qwen_revision=QWEN[1],
            qwen_onnx=QWEN_ONNX[0],
            qwen_onnx_revision=QWEN_ONNX[1],
        )
    )
    total = sum(p.stat().st_size for p in out.iterdir())
    print(f"pack: {out}, {total / 2**30:.2f} GB, {len(cpu_nodes)} nodes to keep on the CPU")


# --------------------------------------------------------------------------------------------------------
# Reading a line: PyTorch, and the graphs in the worker's loop
# --------------------------------------------------------------------------------------------------------


def card_scaling(image: Image.Image) -> Image.Image:
    """The model card: scaled down to at most 448 x 448 pixels' worth."""
    width, height = image.size
    if width * height > MAX_PIXELS:
        scale = (MAX_PIXELS / (width * height)) ** 0.5
        image = image.resize((max(1, int(width * scale)), max(1, int(height * scale))), Image.BICUBIC)
    return image


def processor_inputs(processor, image: Image.Image):
    messages = [{"role": "user", "content": [{"type": "image", "image": image}, {"type": "text", "text": PROMPT}]}]
    return processor.apply_chat_template(
        messages,
        add_generation_prompt=True,
        tokenize=True,
        return_dict=True,
        return_tensors="pt",
        enable_thinking=False,
    )


class Graphs:
    """A folder's graphs on onnxruntime, read with as the page's worker does."""

    def __init__(self, folder: Path, table: np.ndarray, image_token: int, eos: set[int]):
        providers = ["CPUExecutionProvider"]
        self.vision = ort.InferenceSession(str(folder / "vision_encoder.onnx"), providers=providers)
        self.decoder = ort.InferenceSession(str(folder / "decoder_model_merged.onnx"), providers=providers)
        self.table, self.image_token, self.eos = table, image_token, eos
        self.state_inputs = [i for i in self.decoder.get_inputs() if i.name.startswith("past")]
        self.outputs = [
            o.name for o in self.decoder.get_outputs() if o.name == "logits" or o.name.startswith("present")
        ]

    @staticmethod
    def past(name: str) -> str:
        # present_conv.0 -> past_conv.0, present.3.key -> past_key_values.3.key
        return (
            name.replace("present_", "past_")
            if name.startswith("present_")
            else name.replace("present.", "past_key_values.")
        )

    def read(self, inputs) -> list[int]:
        input_ids = inputs["input_ids"].numpy().astype(np.int64)
        rows, cols = (int(v) for v in inputs["target_sizes"][0])
        position_ids, merge_index = index_vectors(rows, cols)
        features = self.vision.run(
            None,
            {
                "pixel_values": inputs["pixel_values"].float().numpy(),
                "position_ids": position_ids.numpy(),
                "merge_index": merge_index.numpy(),
            },
        )[0]
        embeds = self.table[input_ids[0]].astype(np.float32)[None]
        embeds[0, input_ids[0] == self.image_token] = features
        state = {
            i.name: np.zeros([1 if d == "batch_size" else 0 if isinstance(d, str) else d for d in i.shape], np.float32)
            for i in self.state_inputs
        }
        total, start, written = embeds.shape[1], 0, []
        while True:
            length = embeds.shape[1]
            position = np.arange(start, start + length, dtype=np.int64)
            outs = self.decoder.run(
                self.outputs,
                {
                    "inputs_embeds": embeds,
                    "attention_mask": np.ones((1, total), np.int64),
                    "position_ids": np.broadcast_to(position, (3, 1, length)).copy(),
                    **state,
                },
            )
            token = int(outs[0][0, -1, : self.table.shape[0]].argmax())
            state = {self.past(n): v for n, v in zip(self.outputs[1:], outs[1:])}
            start += length
            if token in self.eos or len(written) >= MAX_NEW_TOKENS:
                return written
            written.append(token)
            embeds = self.table[[token]].astype(np.float32)[None]
            total += 1


def check(full, processor, full_dir: Path, pack: Path, table: np.ndarray, images: list[Path]) -> None:
    config = json.loads((pack / "config.json").read_text())
    eos = set(config["eos_token_ids"])
    half_table = np.fromfile(pack / "embed_tokens.bin", np.float16).reshape(table.shape)
    exact = Graphs(full_dir, table, config["image_token_id"], eos)
    packed = Graphs(pack, half_table, config["image_token_id"], eos)
    same_exact = same_pack = 0
    for path in images:
        inputs = processor_inputs(processor, card_scaling(Image.open(path).convert("RGB")))
        with torch.inference_mode():
            ids = full.generate(**inputs, max_new_tokens=MAX_NEW_TOKENS, do_sample=False, repetition_penalty=1.0)
        want = [int(i) for i in ids[0, inputs["input_ids"].shape[1] :] if int(i) not in eos]
        got_exact, got_pack = exact.read(inputs), packed.read(inputs)
        same_exact += got_exact == want
        same_pack += got_pack == want
        text = processor.tokenizer.decode(want, skip_special_tokens=True)
        pack_text = processor.tokenizer.decode(got_pack, skip_special_tokens=True)
        verdict = "same" if got_pack == want else "same text, other tokens" if pack_text == text else "differs"
        print(f"  {path.name}: full precision {'same' if got_exact == want else 'DIFFERS'}, pack {verdict} | {text!r}")
        if pack_text != text:
            print(f"      pack: {pack_text!r}")
    print(f"check: full precision {same_exact} of {len(images)} lines token-identical to PyTorch, the pack {same_pack}")
    if same_exact != len(images):
        raise SystemExit("the full-precision graphs do not reproduce PyTorch: the export is wrong")


# --------------------------------------------------------------------------------------------------------
# Fixtures for the page's tests
# --------------------------------------------------------------------------------------------------------


def synthetic(width: int, height: int) -> np.ndarray:
    """v(x, y, c) = (3x^2 + 5y^2 + 7xy + 61c + 11((x >> 3) ^ (y >> 2))) mod 256"""
    y, x = np.mgrid[0:height, 0:width].astype(np.int64)
    base = 3 * x * x + 5 * y * y + 7 * x * y + 11 * ((x >> 3) ^ (y >> 2))
    return np.stack([(base + 61 * c) % 256 for c in range(3)], axis=-1).astype(np.uint8)


def sha(array: np.ndarray) -> str:
    return hashlib.sha256(np.ascontiguousarray(array).tobytes()).hexdigest()


def preprocess_fixture(processor, out: Path) -> None:
    """Synthetic images (a formula, no archive material) through the card's scaling and the processor."""
    cases = []
    for width, height in [[1500, 130], [300, 40], [448, 448], [97, 31], [2869, 275], [640, 640], [60, 400]]:
        image = card_scaling(Image.fromarray(synthetic(width, height)))
        batch = processor.image_processor(images=[image], return_tensors="pt")
        assert len(batch["target_sizes"]) == 1, "one slice a line"
        rows, cols = (int(v) for v in batch["target_sizes"][0])
        pixels = batch["pixel_values"].to(torch.float32).numpy()
        position_ids, merge_index = index_vectors(rows, cols)
        cases.append(
            {
                "width": width,
                "height": height,
                "rows": rows,
                "cols": cols,
                "pixelValues": sha(pixels.astype("<f4")),
                "first": [float(v) for v in pixels.reshape(-1)[:6]],
                "positionIds": sha(position_ids.numpy().astype("<i8")),
                "mergeIndex": sha(merge_index.numpy().astype("<i8")),
            }
        )
    out.write_text(json.dumps({"formula": synthetic.__doc__, "cases": cases}, indent="\t") + "\n")
    print(f"fixture: {out}")


def tokenizer_fixture(processor, model_dir: Path, eos: list[int], out: Path) -> None:
    """Token ids and the text the Python tokenizer decodes them to, with the vocabulary entries they use."""
    tokenizer = processor.tokenizer
    full = json.loads((model_dir / "tokenizer.json").read_text())
    by_id = {i: t for t, i in full["model"]["vocab"].items()}
    cases = []
    for text in [
        "att gifwa för Wåre actioner reekenskap, så the som härtill förde ähre",
        "Kongl. Maij:tz nådige resolution, gifwen Stockholm den 12 Martij A:o 1697.",
        "  twå   daler ſilfwermynt — öfwer 1/2 tunna ¬",
        "Þe ſtraße œuvre naïve ǽ ȝ ꝛ ⁊ 𝔄 €",
        "",
    ]:
        ids = tokenizer.encode(text, add_special_tokens=False)
        assert tokenizer.decode(ids, skip_special_tokens=True) == text
        cases.append({"ids": ids, "text": text})
    # What a reading ends with, and tokens that hold half a character.
    ended = tokenizer.encode("och then 3. Junij", add_special_tokens=False) + eos[::-1]
    lone = sorted((i for i, t in by_id.items() if t in ("Ã", "¥")), key=lambda i: by_id[i] != "Ã")  # the bytes of "å"
    assert len(lone) == 2
    for ids in (ended, lone, lone[:1], lone[::-1]):
        cases.append({"ids": ids, "text": tokenizer.decode(ids, skip_special_tokens=True)})
    used = sorted({i for c in cases for i in c["ids"]})
    fixture = {
        "tokenizer": {
            "model": {"vocab": {by_id[i]: i for i in used if i in by_id}},
            "added_tokens": [
                {"id": t["id"], "content": t["content"], "special": t["special"]} for t in full["added_tokens"]
            ],
        },
        "cases": cases,
    }
    out.write_text(json.dumps(fixture, ensure_ascii=False, indent="\t") + "\n")
    print(f"fixture: {out}")


# --------------------------------------------------------------------------------------------------------


def fetch(repo: tuple[str, str], given: Path | None, patterns: list[str]) -> tuple[Path, str | None]:
    """A local folder as given, or the repository's files at its pinned revision."""
    if given is not None:
        return given, None
    return Path(snapshot_download(repo[0], revision=repo[1], allow_patterns=patterns)), repo[1]


def main() -> None:
    parser = argparse.ArgumentParser(description="Make ra-atr's MiniCPM-OCR browser pack.")
    parser.add_argument("out", type=Path, help="the pack's folder")
    parser.add_argument("--work", type=Path, help="folder for the full-precision graphs (default: <out>-work)")
    parser.add_argument("--model-dir", type=Path, help=f"a local copy of {MODEL[0]} instead of downloading it")
    parser.add_argument("--model-revision", help="the revision that local copy is, to record in the pack")
    parser.add_argument("--qwen-dir", type=Path, help=f"a local copy of {QWEN[0]}")
    parser.add_argument("--qwen-onnx-dir", type=Path, help=f"a local copy of {QWEN_ONNX[0]}")
    parser.add_argument(
        "--check", type=Path, nargs="*", default=[], help="line images to read with PyTorch and the graphs"
    )
    parser.add_argument("--fixtures", type=Path, help="frontend/app/src/lib: write the page's test fixtures there")
    args = parser.parse_args()
    work = args.work or args.out.with_name(args.out.name + "-work")
    work.mkdir(parents=True, exist_ok=True)

    from transformers import AutoModelForImageTextToText, AutoProcessor

    model_dir, revision = fetch(MODEL, args.model_dir, ["*.json", "*.jinja", "*.safetensors"])
    revision = revision or args.model_revision
    qwen_dir, _ = fetch(QWEN, args.qwen_dir, ["*.safetensors"])
    qwen_onnx_dir, _ = fetch(QWEN_ONNX, args.qwen_onnx_dir, ["onnx/decoder_model_merged.onnx*"])
    (qwen_weights,) = sorted(qwen_dir.glob("*.safetensors"))
    (mini_weights,) = sorted(model_dir.glob("*.safetensors"))

    processor = AutoProcessor.from_pretrained(model_dir)
    full = AutoModelForImageTextToText.from_pretrained(model_dir, dtype=torch.float32).eval()
    assert torch.equal(full.lm_head.weight, full.get_input_embeddings().weight), "the output layer is the token table"

    table = transplant(qwen_onnx_dir / "onnx" / "decoder_model_merged.onnx", qwen_weights, mini_weights, work)
    export_vision(full, work)
    write_pack(work, model_dir, table, processor, args.out, revision)
    if args.check:
        check(full, processor, work, args.out, table, args.check)
    if args.fixtures:
        config = json.loads((args.out / "config.json").read_text())
        preprocess_fixture(processor, args.fixtures / "minicpm" / "preprocess.fixture.json")
        tokenizer_fixture(
            processor, model_dir, config["eos_token_ids"], args.fixtures / "tokenizer.bytelevel.fixture.json"
        )


if __name__ == "__main__":
    main()
