# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = [
#   "torch",
#   "transformers>=5.9",
#   "onnx",
#   "onnxruntime",
#   "onnxscript",
#   "pillow",
#   "numpy",
# ]
# ///
"""Export a TrOCR model to the ONNX files ra-atr's transcription worker loads.

    uv run tools/export-trocr/export_trocr.py Riksarkivet/swedish-lion-trocr-large-handwritten-char out/ \
        --check line1.jpg line2.jpg --fixture frontend/app/src/lib/tokenizer.byt5.fixture.json

Writes into the output folder:

  encoder.onnx    pixel_values [1, 3, height, width] -> cross.<i>.key, cross.<i>.value
                  The line's picture, as each layer i of the decoder looks at it: [1, heads, patches + 1, head size].
                  The image size is the processor's (1024 x 192 for Swedish Lion 2026); the position table is
                  interpolated to it once, here (`interpolate_pos_encoding=True` in the model card).
  decoder.onnx    input_ids [1, n], past.<i>.key, past.<i>.value, cross.<i>.key, cross.<i>.value
                  -> logits [1, n, vocab], present.<i>.key, present.<i>.value
                  `past` is what the decoder knows of its own tokens, [1, heads, tokens so far, head size]. The worker
                  (worker-transcribe.ts) starts it empty, feeds one token a call, and hands on the encoder's outputs
                  that the decoder asks for by name. They are the same for every token: files whose decoder takes
                  `encoder_hidden_states` instead work too, and compute them anew each time.
  tokenizer.json  For a character model (ByT5Tokenizer): the byte offset, the single-character tokens the model
                  adds, and the special token ids, as `{"type": "byt5", ...}` (lib/tokenizer.ts reads it).
                  For a word-piece model (byte-level BPE, as RoBERTa's): the tokenizer's own file. A model with any
                  other tokenizer is refused before the export: the worker cannot write its text.

`--check` reads each line image with PyTorch (`generate`, greedy) and with the exported files on onnxruntime, in
the worker's loop, and fails unless the token ids are the same. `--fixture` writes token ids and the text the
Python tokenizer decodes them to, for the TypeScript tokenizer's test of the character models.
"""

import argparse
import json
import random
from pathlib import Path
from typing import NamedTuple

import numpy as np
import onnx
import onnxruntime as ort
import torch
from PIL import Image
from torch import nn
from transformers import TrOCRProcessor, VisionEncoderDecoderModel


def split(x, heads):
    return x.view(1, -1, heads, x.shape[-1] // heads).transpose(1, 2)


class Encoder(nn.Module):
    """The picture of a line, and of that the keys and values by which each layer of the decoder looks at it."""

    def __init__(self, model):
        super().__init__()
        self.encoder = model.encoder
        self.proj = getattr(model, "enc_to_dec_proj", None)
        attention = [layer.encoder_attn for layer in model.decoder.model.decoder.layers]
        self.heads = attention[0].num_heads
        self.keys = nn.ModuleList([a.k_proj for a in attention])
        self.values = nn.ModuleList([a.v_proj for a in attention])

    def forward(self, pixel_values):
        hidden = self.encoder(pixel_values, interpolate_pos_encoding=True).last_hidden_state
        if self.proj is not None:
            hidden = self.proj(hidden)
        return tuple(split(of(hidden), self.heads) for pair in zip(self.keys, self.values) for of in pair)


def position_table(decoder) -> tuple[torch.Tensor, int]:
    """The decoder's table of positions, and which row of it is the first token's."""
    table = decoder.embed_positions
    if decoder.config.use_learned_position_embeddings:
        return table.weight, table.offset
    first = table.padding_idx + 1
    rows = decoder.config.max_position_embeddings + first
    return table.get_embedding(rows, decoder.config.d_model, table.padding_idx), first


class Decoder(nn.Module):
    """TrOCRDecoder with its caches as plain tensors in and out (modeling_trocr.py, restated)."""

    def __init__(self, model):
        super().__init__()
        self.d = model.decoder.model.decoder
        self.head = model.decoder.output_projection
        table, self.first_position = position_table(self.d)
        self.register_buffer("positions", table)

    def forward(self, input_ids, *states):
        d = self.d
        past, cross = states[: 2 * len(d.layers)], states[2 * len(d.layers) :]
        past_len = past[0].shape[2]
        seq = input_ids.shape[1]
        positions = torch.arange(seq, device=input_ids.device) + past_len
        x = d.embed_tokens(input_ids) + self.positions[positions + self.first_position]
        if d.layernorm_embedding is not None:
            x = d.layernorm_embedding(x)
        # A new token sees the cache and the new tokens up to itself.
        columns = torch.arange(past_len + seq, device=input_ids.device)
        hidden = columns.unsqueeze(0) > positions.unsqueeze(1)
        mask = torch.zeros(seq, past_len + seq, dtype=x.dtype).masked_fill(hidden, float("-inf"))
        present = []
        for i, layer in enumerate(d.layers):
            a = layer.self_attn
            q = split(a.q_proj(x) * a.scaling, a.num_heads)
            k = torch.cat([past[2 * i], split(a.k_proj(x), a.num_heads)], dim=2)
            v = torch.cat([past[2 * i + 1], split(a.v_proj(x), a.num_heads)], dim=2)
            present += [k, v]
            w = torch.softmax(q @ k.transpose(-1, -2) + mask, dim=-1)
            o = (w @ v).transpose(1, 2).reshape(1, seq, a.embed_dim)
            x = layer.self_attn_layer_norm(x + a.out_proj(o))

            c = layer.encoder_attn
            q = split(c.q_proj(x) * c.scaling, c.num_heads)
            w = torch.softmax(q @ cross[2 * i].transpose(-1, -2), dim=-1)
            o = (w @ cross[2 * i + 1]).transpose(1, 2).reshape(1, seq, c.embed_dim)
            x = layer.encoder_attn_layer_norm(x + c.out_proj(o))

            x = layer.final_layer_norm(x + layer.fc2(layer.activation_fn(layer.fc1(x))))
        return (self.head(x), *present)


class Rules(NamedTuple):
    """How the worker decodes a model, which it tells by the model's tokenizer (lib/tokenizer.ts)."""

    start: int
    eos: int
    pad: int
    no_repeat: int  # no run of this many tokens twice in a line; 0: no such rule
    unseen: frozenset[int]  # tokens that are no text


# BpeTokenizer has these ids fixed: <s>, <pad> and </s> of RoBERTa's vocabulary.
WORD_PIECES = Rules(start=0, eos=2, pad=1, no_repeat=3, unseen=frozenset({0, 1, 2}))


def is_character_model(tokenizer) -> bool:
    return type(tokenizer).__name__ == "ByT5Tokenizer"


def rules_of(tokenizer, start_id: int) -> Rules:
    if is_character_model(tokenizer):
        eos, pad = tokenizer.eos_token_id, tokenizer.pad_token_id
        return Rules(start=start_id, eos=eos, pad=pad, no_repeat=0, unseen=frozenset({eos, pad}))
    parts = json.loads(tokenizer.backend_tokenizer.to_str()) if tokenizer.is_fast else {}
    kind, decoder = (parts.get("model") or {}).get("type"), (parts.get("decoder") or {}).get("type")
    if (kind, decoder) != ("BPE", "ByteLevel"):
        raise SystemExit(
            f"{type(tokenizer).__name__} ({kind}, {decoder}): the app reads byte-level BPE tokenizers, such as "
            "RoBERTa's, and ByT5's. This model needs a tokenizer of its own in lib/tokenizer.ts"
        )
    ids = (tokenizer.bos_token_id, tokenizer.eos_token_id, tokenizer.pad_token_id)
    if ids != (WORD_PIECES.start, WORD_PIECES.eos, WORD_PIECES.pad):
        raise SystemExit(f"<s>, </s> and <pad> are {ids}: BpeTokenizer in lib/tokenizer.ts expects 0, 2 and 1")
    return WORD_PIECES


def character_tokenizer(tokenizer, start_id: int) -> dict:
    added = {str(i): t.content for i, t in sorted(tokenizer.added_tokens_decoder.items())}
    return {
        "type": "byt5",
        # id = byte + offset, for the ids that are not in added_tokens
        "offset": tokenizer.offset,
        "bytes": 256,
        "added_tokens": added,
        # never shown: what `decode(..., skip_special_tokens=True)` skips, and the start token
        "special_ids": sorted({*tokenizer.all_special_ids, start_id}),
        "decoder_start_token_id": start_id,
        "eos_token_id": tokenizer.eos_token_id,
        "pad_token_id": tokenizer.pad_token_id,
    }


def write_tokenizer(tokenizer, path: Path, start_id: int) -> None:
    if is_character_model(tokenizer):
        path.write_text(json.dumps(character_tokenizer(tokenizer, start_id), ensure_ascii=False, indent=1))
    else:
        tokenizer.backend_tokenizer.save(str(path))
    print("wrote", path)


def read_onnx(encoder, decoder, pixel_values, rules: Rules, layers, max_length=256):
    """worker-transcribe.ts's greedy loop: start token, one token a call, the pad token never chosen."""
    seen = dict(zip([o.name for o in encoder.get_outputs()], encoder.run(None, {"pixel_values": pixel_values})))
    # The worker starts the cache as zero-length tensors of shape [1, 1, 0, 1].
    past = {f"past.{i}.{kv}": np.zeros((1, 1, 0, 1), np.float32) for i in range(layers) for kv in ("key", "value")}
    names = [o.name for o in decoder.get_outputs()]
    ids = [rules.start]
    while len(ids) <= max_length:
        feed = {"input_ids": np.array([ids[-1:]], np.int64), **seen, **past}
        outs = dict(zip(names, decoder.run(names, feed)))
        logits = outs["logits"][0, -1].copy()
        logits[rules.pad] = -np.inf
        n = rules.no_repeat
        if n and len(ids) >= n - 1:
            for j in range(len(ids) - n + 1):
                if ids[j : j + n - 1] == ids[len(ids) - n + 1 :]:
                    logits[ids[j + n - 1]] = -np.inf
        token = int(logits.argmax())
        past = {n.replace("present", "past"): v for n, v in outs.items() if n != "logits"}
        if token == rules.eos:
            break
        ids.append(token)
    return ids[1:]


def export(model, out: Path, probe, start_id: int, eos_id: int) -> None:
    cfg = model.decoder.config
    layers, heads = cfg.decoder_layers, cfg.decoder_attention_heads
    head_dim = cfg.hidden_size // heads
    for stale in [*out.glob("encoder.onnx*"), *out.glob("decoder.onnx*"), *out.glob("*.tmp.onnx*")]:
        stale.unlink()

    past, present, cross = (
        [f"{state}.{i}.{kv}" for i in range(layers) for kv in ("key", "value")]
        for state in ("past", "present", "cross")
    )
    with torch.inference_mode():
        encoder = Encoder(model).eval()
        seen = encoder(probe)
        torch.onnx.export(
            encoder,
            (probe,),
            dynamo=True,
            opset_version=21,
            input_names=["pixel_values"],
            output_names=cross,
        ).save(str(out / "encoder.tmp.onnx"))

        example_past = tuple(torch.randn(1, heads, 3, head_dim) for _ in past)
        torch.onnx.export(
            Decoder(model).eval(),
            (torch.tensor([[start_id, eos_id]]), *example_past, *seen),
            dynamo=True,
            opset_version=21,
            input_names=["input_ids", *past, *cross],
            output_names=["logits", *present],
            dynamic_shapes=(
                {1: torch.export.Dim("new_tokens")},
                (*({2: torch.export.Dim("past_tokens")} for _ in past), *(None for _ in cross)),
            ),
        ).save(str(out / "decoder.tmp.onnx"))

    # One file each, weights inside (the layout the worker downloads). The cache inputs' head count and head size
    # are left open in the graph, since the worker's first, empty cache is [1, 1, 0, 1].
    for name in ("encoder", "decoder"):
        graph = onnx.load(str(out / f"{name}.tmp.onnx"), load_external_data=True)
        if name == "decoder":
            for value in graph.graph.input:
                if value.name.startswith("past."):
                    dims = value.type.tensor_type.shape.dim
                    dims[1].dim_param, dims[3].dim_param = "heads_or_1", "head_size_or_1"
        target = out / f"{name}.onnx"
        onnx.save(graph, str(target))
        for piece in out.glob(f"{name}.tmp.onnx*"):
            piece.unlink()
        print(f"wrote {target} ({target.stat().st_size / 2**20:.0f} MB)")


def check(model, processor, out: Path, images: list[Path], rules: Rules) -> list[dict]:
    """Each line read by PyTorch and by the exported files; the token ids of the text must be the same."""
    tok = processor.tokenizer
    layers = model.decoder.config.decoder_layers
    encoder = ort.InferenceSession(str(out / "encoder.onnx"), providers=["CPUExecutionProvider"])
    decoder = ort.InferenceSession(str(out / "decoder.onnx"), providers=["CPUExecutionProvider"])
    cases, same = [], 0
    for path in images:
        pixel_values = processor(images=Image.open(path).convert("RGB"), return_tensors="pt").pixel_values
        with torch.inference_mode():
            want = model.generate(
                pixel_values, interpolate_pos_encoding=True, do_sample=False, num_beams=1, max_new_tokens=256
            )[0]
        want = [int(t) for t in want[1:] if int(t) not in rules.unseen]
        got = [t for t in read_onnx(encoder, decoder, pixel_values.numpy(), rules, layers) if t not in rules.unseen]
        same += got == want
        text = tok.decode(got, skip_special_tokens=True)
        print(f"{'SAME  ' if got == want else 'DIFFER'} {path.name}: {text!r}")
        if got != want:
            print("   pytorch:", repr(tok.decode(want, skip_special_tokens=True)))
        cases.append({"ids": got, "text": text})
    print(f"{same} of {len(images)} lines token-identical to PyTorch")
    if same != len(images):
        raise SystemExit(1)
    return cases


def write_fixture(tok, path: Path, cases: list[dict], vocab: int, start_id: int) -> None:
    """Token ids and the text the Python tokenizer decodes them to, for lib/tokenizer.test.ts."""
    rng = random.Random(0)
    cases = list(cases)
    # Random ids too: bytes that are not valid UTF-8 and the special ids must decode as Python decodes them.
    for _ in range(40):
        ids = [rng.randrange(vocab) for _ in range(rng.randrange(1, 40))]
        cases.append({"ids": ids, "text": tok.decode(ids, skip_special_tokens=True)})
    for text in [
        "Åke, Örjan och Ärla på ön",
        "rågån¬",
        "Oß effter naturen",
        "é ü ø — ‘quoted’ ½",
        "a\ufffdb",
        "\ufeffa",
    ]:
        ids = tok(text, add_special_tokens=False).input_ids
        cases.append({"ids": ids, "text": tok.decode(ids, skip_special_tokens=True)})
    payload = {"tokenizer": character_tokenizer(tok, start_id), "cases": cases}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
    print("wrote", path, f"({len(cases)} cases)")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("model", help="Hub id or local folder of the TrOCR model")
    ap.add_argument("out", type=Path, help="folder for encoder.onnx, decoder.onnx and tokenizer.json")
    ap.add_argument("--check", nargs="*", default=[], type=Path, help="line images to read both ways")
    ap.add_argument("--fixture", type=Path, help="where to write the tokenizer test's fixture")
    ap.add_argument("--skip-export", action="store_true", help="keep the encoder.onnx and decoder.onnx already there")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    processor = TrOCRProcessor.from_pretrained(args.model)
    model = VisionEncoderDecoderModel.from_pretrained(args.model, dtype=torch.float32).eval()
    if not model.decoder.config.use_learned_position_embeddings:
        # Transformers 5 leaves a table that is computed rather than learned without its numbers when it loads a model.
        written = model.decoder.model.decoder
        written.embed_positions.weights = position_table(written)[0]
    tok = processor.tokenizer
    size = processor.image_processor.size
    probe = torch.zeros(1, 3, size["height"], size["width"])

    # The start token is read from a real `generate` call rather than from the config files, which disagree on
    # it for this model (config.json says 259, generation_config.json says 2; `generate` uses the latter).
    with torch.inference_mode():
        start_id = int(model.generate(probe, interpolate_pos_encoding=True, max_new_tokens=1, do_sample=False)[0, 0])
    cfg = model.decoder.config
    print(f"image {size['width']} x {size['height']}, decoder {cfg.decoder_layers} layers, vocab {cfg.vocab_size}")
    print(
        f"start token {start_id} ({tok.convert_ids_to_tokens(start_id)!r}), eos {tok.eos_token_id}, pad {tok.pad_token_id}"
    )
    rules = rules_of(tok, start_id)
    if args.fixture and not is_character_model(tok):
        raise SystemExit("--fixture is for the character models")

    if not args.skip_export:
        export(model, args.out, probe, start_id, tok.eos_token_id)
    write_tokenizer(tok, args.out / "tokenizer.json", start_id)

    cases = check(model, processor, args.out, args.check, rules) if args.check else []
    if args.fixture:
        write_fixture(tok, args.fixture, cases, cfg.vocab_size, start_id)


if __name__ == "__main__":
    main()
