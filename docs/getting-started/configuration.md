# Configuration

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_GPU_SERVER` | _(auto-detect)_ | GPU inference server URL |
| `VITE_DISABLE_BACKEND` | `false` | Disable backend features (catalog search) |

## Model Configuration

The models a reader can choose on the start screen are the profiles in `frontend/src/lib/model-config.ts`. A profile names the folder its files are downloaded from and the line image size its text model reads:

The Swedish Lion profiles are named by the year of the release they hold.

| Profile | Text model | Line image | Download |
|---------|------------|------------|----------|
| Swedish Lion 2024 | `trocr-base-handwritten-hist-swe-2` (v0.2.0): TrOCR base, word pieces | 384 x 384 | ~1.8 GB |
| Swedish Lion 2026 (large) | `swedish-lion-trocr-large-handwritten-char` (v1.0.0): TrOCR large, character by character | 1024 x 192 | ~2.2 GB |
| MiniCPM-OCR 2026 (diffu) | `Gabriel/diffu-minicpm-ocr-htr`: a small vision-language model, fine-tuned on the Swedish Lion's training lines | sized by the model, about 448 x 448 pixels' worth | ~2.5 GB |
| Tridis (Medieval) | TrOCR large, word pieces | 384 x 384 | ~2.6 GB |

Each browser keeps the downloaded files in its Cache Storage, one cache per profile.

The TrOCR profiles run on the processor (WebAssembly). MiniCPM-OCR runs on the graphics card and needs a browser with WebGPU; without one the start screen shows the choice disabled. See [MiniCPM-OCR](#minicpm-ocr) below.

### Model Files

A profile's folder (`baseUrl`) holds five files with fixed names:

| File | Purpose |
|------|---------|
| `rtmdet-regions.onnx` | Layout detection (RTMDet) |
| `yolo-lines.onnx` | Line detection (YOLO) |
| `encoder.onnx` | TrOCR encoder: a line image to hidden states |
| `decoder.onnx` | TrOCR decoder: one token a call, its self-attention cache passed in and out as `past.<i>.key` / `past.<i>.value` |
| `tokenizer.json` | Token ids to text |

A profile that only brings a new text model sets `detectionBaseUrl` to the folder of a profile whose detection models it shares, and holds only the last three files.

### Source Models and Licences

The text models are other people's models, converted to ONNX for the browser. Each profile's files, the model they were made from, and that model's licence:

| Profile | Files | Original model | Licence |
|---------|-------|----------------|---------|
| Swedish Lion 2024 | [carpelan/htr-onnx-models](https://huggingface.co/carpelan/htr-onnx-models) | [Riksarkivet/trocr-base-handwritten-hist-swe-2](https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2) (v0.2.0) | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| Swedish Lion 2026 (large) | [carpelan/swedish-lion-trocr-large-char-onnx](https://huggingface.co/carpelan/swedish-lion-trocr-large-char-onnx) | [Riksarkivet/swedish-lion-trocr-large-handwritten-char](https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char) (v1.0.0) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| MiniCPM-OCR 2026 (diffu) | [carpelan/diffu-minicpm-ocr-htr-onnx](https://huggingface.co/carpelan/diffu-minicpm-ocr-htr-onnx) | [Gabriel/diffu-minicpm-ocr-htr](https://huggingface.co/Gabriel/diffu-minicpm-ocr-htr), a fine-tune of [openbmb/MiniCPM-OCR-1.0](https://huggingface.co/openbmb/MiniCPM-OCR-1.0); decoder graph from [onnx-community/Qwen3.5-0.8B-ONNX](https://huggingface.co/onnx-community/Qwen3.5-0.8B-ONNX) | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0), all three |

The Tridis profile's files and the two detection models have no model card where they are stored; their original models and licences are not recorded here.

### Adding a Swedish Lion TrOCR Model

`tools/export-trocr/export_trocr.py` turns a Swedish Lion TrOCR model from the Hugging Face Hub into `encoder.onnx`, `decoder.onnx` and, for a character model, `tokenizer.json`. With `--check` it reads line images both with PyTorch and with the exported files and fails unless the two give the same tokens:

```bash
uv run tools/export-trocr/export_trocr.py \
  Riksarkivet/swedish-lion-trocr-large-handwritten-char out/ \
  --check line1.jpg line2.jpg
```

Then upload the folder to a model repository and add a profile with its address and the model's line image size (the script prints it).

A character model's `tokenizer.json` is the script's own small format (`"type": "byt5"`); a word-piece model uses the `tokenizer.json` of its Hugging Face repository. The worker picks the tokenizer by that file, and with it the decoding rules: the character models start from another token and must be free to repeat runs of characters.

### MiniCPM-OCR

The MiniCPM-OCR profile (`reader: 'minicpm'`) reads lines with `Gabriel/diffu-minicpm-ocr-htr` in its own worker, `frontend/src/worker-transcribe-minicpm.ts`. The regions and lines are found as for the other profiles; each line is then cut out white outside its outline, which is how the model was trained, and read on its own.

Its folder (`baseUrl`) holds a browser pack instead of the three TrOCR files:

| File | Purpose |
|------|---------|
| `config.json` | The prompt around the image, the tokens that end a reading, the file names, and the decoder nodes kept on the processor |
| `vision_encoder.onnx` + `vision_encoder.onnx_data` | A line's patches to the rows that stand for the image in the prompt (848 MB) |
| `decoder_model_merged.onnx` + `decoder_model_merged.onnx_data` | The language model, its state passed in and out a call; weights in 8 bits (811 MB) |
| `embed_tokens.bin` | The token table in half precision; the worker looks rows up itself (485 MB) |
| `tokenizer.json` | The model's own tokenizer file (19 MB) |

`tools/export-minicpm/export_minicpm.py` makes the pack from the Hugging Face Hub. It takes the published browser graph of Qwen3.5-0.8B, whose shape MiniCPM-OCR's language model has, checks how that graph stores each weight against the original Qwen weights, and puts the fine-tuned weights in the same way; the vision half is exported from PyTorch. With `--check` it reads line images with PyTorch and with the graphs and fails unless the full-precision graphs give PyTorch's tokens:

```bash
uv run tools/export-minicpm/export_minicpm.py out/ --check line1.jpg line2.jpg
```

A browser keeps every file of the pack, `config.json` included, under its address, so a pack made anew goes to a new address (a new folder or revision in `baseUrl`), never over the old one.

The script downloads about 10 GB and needs no graphics card. `--fixtures frontend/src/lib` rewrites the two fixtures of the frontend's tests (the processor's output for synthetic images, and token ids with their text).

What was measured, on 64 lines of `Riksarkivet/eval_htr_out_of_domain_lines` in Chromium on WebGPU: the pack reads with the same character error as the full-precision export (6.29 %), and 54 of the 64 lines token for token the same. A decoder with weights in 4 bits is 360 MB smaller and was not chosen: 0.4 points more character error. A line takes about 2.7 s on an NVIDIA card (0.2 s for the image, 1.7 s for the prompt, 23 ms a token).

Two things in the pack are there for speed in the browser, and `config.json` and the export script say why: the loops of the model's linear-attention layers are kept on the processor (on the graphics card the prompt took 40 s), and the decoder scores only the last position.

## Page reader

The page reader's files are not configured by `VITE_MODEL_BASE`. They come from the model repository
`Gabriel/diffu-nemotron-parse-htr` at one pinned revision, set in `frontend/src/lib/reader-config.ts`:

| Constant | Value |
|----------|-------|
| `READER_REPO` | `Gabriel/diffu-nemotron-parse-htr` |
| `READER_REVISION` | `894043daec2b2d27270f0777138d9c083208149f` |

The table of packs in `frontend/src/lib/reader/types.ts` hard-codes the size of every file, so the revision and
that table are changed together (with the upstream code they come from, see
`frontend/src/lib/reader/PROVENANCE.md`). No Hugging Face token is sent for these files.

The page reader needs a browser with WebGPU and a graphics card for usable speed; without one it runs on the
CPU. The site must be cross-origin isolated (COOP and COEP headers), as for the line pipeline.

## GPU Server

The frontend auto-detects a GPU server at `localhost:8080`. To use a remote GPU server:

```bash
VITE_GPU_SERVER=https://my-gpu-server.example.com make dev
```

See [lejonet-inference](https://github.com/carpelan/lejonet-inference) for GPU server setup.

## Search Backend

The catalog search feature requires the search backend running at `localhost:8000`.

```bash
VITE_DISABLE_BACKEND=true make dev  # Run without backend
```

See [lejonet-search](https://github.com/carpelan/lejonet-search) for backend setup.
