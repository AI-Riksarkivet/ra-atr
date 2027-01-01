# /// script
# requires-python = "==3.12.*"
# dependencies = [
#   "torch==2.14.0", "transformers==5.27.1", "onnx==1.24.0", "onnxruntime==1.32.0",
#   "onnx-ir==1.2.0", "onnxscript==0.7.2", "safetensors==0.8.0", "numpy==2.6.0", "huggingface-hub",
# ]
# ///
"""Makes the file that ra-atr searches by meaning with, out of NAISS' model for Swedish.

    uv run tools/export-saga/export_saga.py OUT_FOLDER

It writes `model_q4.onnx`, as https://huggingface.co/Gabriel/sv-embed-saga-v2-onnx has it, and ends with an error if the
file is another than the published one. The mean over the words, the model's three last layers and the scaling to length 1
are put into the graph, and the weights are packed in 4 bits. Nothing is trained here.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from pathlib import Path

import onnx
import torch
from huggingface_hub import snapshot_download
from onnxruntime.quantization.matmul_nbits_quantizer import (
    DefaultWeightOnlyQuantConfig,
    MatMulNBitsQuantizer,
)
from safetensors.torch import load_file
from torch import Tensor, nn
from transformers import AutoModel, AutoTokenizer

REPO = "naiss-se/sv-embed-saga-v2"
REVISION = "fa6fe69c5fa547303461cb594a2df849f52ce206"
PUBLISHED = "5e72b6c56da7d67a8f5b920395d6918edd3b4df97a676328648a8fb1dbeb457c"
"""The sha256 of the published file."""
HASH_SEED = "0"
"""The model goes through a set of two names, whose order Python draws anew at each start: it decides what parts are called."""


class Whole(nn.Module):
    """The model with what sentence-transformers does after it, so that a browser needs the graph only."""

    def __init__(self, folder: Path) -> None:
        super().__init__()
        self.m = AutoModel.from_pretrained(
            folder, dtype=torch.float32, attn_implementation="eager"
        ).eval()
        self.w = nn.ParameterList()
        self.layers: list[tuple[int, bool]] = []
        for layer in sorted(folder.glob("[0-9]_Dense")):
            config = json.loads((layer / "config.json").read_text())
            if not config["activation_function"].endswith(".Identity"):
                sys.exit(f"{layer.name} has an activation that is not put into the graph")
            weights = load_file(layer / "model.safetensors")
            self.layers.append((len(self.w), config["bias"]))
            self.w.append(weights["linear.weight"].float())
            if config["bias"]:
                self.w.append(weights["linear.bias"].float())

    def forward(self, input_ids: Tensor, attention_mask: Tensor) -> Tensor:
        words = self.m(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        real = attention_mask[..., None].float()
        y = (words * real).sum(1) / real.sum(1)
        for at, has_bias in self.layers:
            y = y @ self.w[at].T
            if has_bias:
                y = y + self.w[at + 1]
        return y / y.norm(dim=-1, keepdim=True)


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    folder = Path(
        snapshot_download(
            REPO, revision=REVISION, allow_patterns=["*.json", "model.safetensors", "*_Dense/*"]
        )
    )
    texts = ["Skeppet gick under i stormen.", "Hon"]
    asked = AutoTokenizer.from_pretrained(folder)(texts, padding=True, return_tensors="pt")
    full, packed = out / "full.onnx", out / "model_q4.onnx"
    torch.onnx.export(
        Whole(folder),
        (asked["input_ids"], asked["attention_mask"]),
        full,
        input_names=["input_ids", "attention_mask"],
        output_names=["y"],
        dynamic_axes={
            "input_ids": {0: "b", 1: "s"},
            "attention_mask": {0: "b", 1: "s"},
            "y": {0: "b"},
        },
        opset_version=18,
        dynamo=False,
    )
    packing = DefaultWeightOnlyQuantConfig(
        block_size=32,
        is_symmetric=False,
        accuracy_level=4,
        bits=4,
        op_types_to_quantize=("MatMul", "Gather"),
    )
    quantizer = MatMulNBitsQuantizer(onnx.load(full), algo_config=packing)
    quantizer.process()
    quantizer.model.save_model_to_file(str(packed))
    full.unlink()
    made = hashlib.sha256(packed.read_bytes()).hexdigest()
    print(f"{packed}: {packed.stat().st_size / 1e6:.0f} MB, sha256 {made}")
    if made != PUBLISHED:
        sys.exit("This is another file than the published one.")
    print("It is the published file, byte for byte.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    if os.environ.get("PYTHONHASHSEED") != HASH_SEED:
        os.environ["PYTHONHASHSEED"] = HASH_SEED
        os.execv(sys.executable, [sys.executable, *sys.argv])
    main(Path(sys.argv[1]))
