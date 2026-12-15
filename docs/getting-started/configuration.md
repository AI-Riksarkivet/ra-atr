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
| Tridis (Medieval) | TrOCR large, word pieces | 384 x 384 | ~2.6 GB |

Each browser keeps the downloaded files in its Cache Storage, one cache per profile.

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
