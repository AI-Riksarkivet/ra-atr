# Frontend Architecture

## Overview

The frontend is a Svelte 5 SPA using ONNX Runtime Web for in-browser handwritten text recognition.

## Technology Stack

| Technology | Purpose |
|-----------|---------|
| Svelte 5 | UI framework (runes: `$state`, `$derived`, `$effect`) |
| Tailwind CSS | Styling |
| shadcn-svelte | UI components |
| ONNX Runtime Web | In-browser ML inference (WASM backend) |
| Web Workers | Background inference threads |

## Key Modules

### State Management
- `frontend/src/lib/stores/app-state.svelte.ts` — Centralized app state with auto-save and LRU cache
- `frontend/src/lib/worker-state.svelte.ts` — HTR worker orchestration and GPU routing

### Workers
- `frontend/src/worker-layout.ts` — RTMDet layout detection
- `frontend/src/worker-detect.ts` — YOLO line detection
- `frontend/src/worker-transcribe.ts` — TrOCR transcription (pooled, 1-8 workers)

### Components
- `frontend/src/lib/components/TranscriptionPanel.svelte` — Right panel (workspace tree)
- `frontend/src/lib/components/CatalogPanel.svelte` — Left panel (archive search)
- `frontend/src/routes/viewer/+page.svelte` — Main workspace page

## Inference Pipeline

```
Image → Layout Detection (RTMDet) → Line Detection (YOLO) → Transcription (TrOCR) → Text
```

Runs either in-browser (WASM workers) or on a remote GPU server, auto-detected at `localhost:8080`.

## Page reader

The start screen's third choice is a second way to read a page. One model, `Gabriel/diffu-nemotron-parse-htr`,
takes the whole image and writes the text in reading order as blocks: each block has a rectangle, a class
(Text, Title, Table, ...) and its text. It runs in the browser only (no GPU-server mode), and a session loads
either the line pipeline or the page reader.

```
Image → page reader (vision encoder → decoder with draft) → blocks (rectangle, class, text)
```

### Model and licence

The reader's files are not copied anywhere: the page downloads them from the model's own repository at a
pinned revision (`READER_REPO` and `READER_REVISION` in `lib/reader-config.ts`).

| Model | What it is here | Licence |
|-------|-----------------|---------|
| [Gabriel/diffu-nemotron-parse-htr](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr), revision `894043daec2b2d27270f0777138d9c083208149f` | The ONNX packs the page loads, made by the model's author | [OpenMDW-1.1](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr/blob/894043daec2b2d27270f0777138d9c083208149f/LICENSE); its tokenizer is under MIT, as that file says |
| [nvidia/Nemotron-3.5-Parse](https://huggingface.co/nvidia/Nemotron-3.5-Parse) | The model it was fine-tuned from, by its model card | OpenMDW-1.1 |

The licence of the reader's code, ported from the model author's demo, is a separate matter: see
`lib/reader/PROVENANCE.md`.

### Modules

- `frontend/src/lib/reader/` — the model-facing code, ported from the model's upstream demo: the worker,
  preprocessing, decoding, downloads and the self-check. `PROVENANCE.md` there says what was taken and from
  where. It is kept as upstream wrote it, so that a later upstream change can be diffed in.
- `frontend/src/lib/reader-config.ts` — the model repository and the pinned revision.
- `frontend/src/lib/reader-state.svelte.ts` — `PageReaderState`: load, read pages and regions one after
  another, stop. It stands beside `HTRWorkerState`.
- `frontend/src/lib/reader-document.ts` — blocks into a document: a block becomes a group, each line of its
  text a line.
- `frontend/src/lib/components/ReaderLoader.svelte` — the load screen.

### Packs and the self-check

The model is published as several *packs* (the same weights in different number formats and graph layouts).
On load the worker runs a **self-check**: small probe graphs (`frontend/static/selfcheck/`) are computed on the
visitor's GPU and compared with known answers, because some WebGPU drivers compute this model's attention
wrongly. A ladder then takes the fastest pack whose probe passed; without a usable GPU it takes the CPU pack,
which the start screen says before the download. A pack whose probe failed is never read with.

On the CPU the reader runs in WebAssembly, whose memory ends at 4 GB, and a full-size page does not fit the
vision encoder there. `frontend/src/lib/reader-size.ts` scales such a page down to a number of patches that
was measured to fit (the page then says at which size it was read); small handwriting reads worse at that size.

The pack's files (about 1.4 GB) are downloaded in parallel ranges and kept in the browser's origin private
file system (folder `htr-packs`), not in Cache Storage. A download cut off by the network is tried again; the
files that arrived whole are not fetched twice.

### The ONNX Runtime's files

Every worker loads the runtime's WebAssembly build from this site, `/ort/<version>/`, where
`frontend/scripts/copy-ort.mjs` copies it from `node_modules` before `dev` and `build`. The version in the path
keeps a cached `.wasm` from meeting a newer `.mjs`. A web server in front of the site must serve `.mjs` as
JavaScript (nginx does not by default; the image and the chart add it).

### What a reader page is

- A block is a `LineGroup` with `reader: true`, its class, and the block's rectangle. Each line of its text is
  a `Line` whose `bbox` is **the block's rectangle**: the model gives no line positions, and nothing may draw
  or export one. The canvas draws the block and lays its text out inside it; the exports are at block level
  (ALTO `TextLine` without coordinates, PAGE `TextRegion` with the text as its own `TextEquiv`).
- Every read is recorded on the document (`reads`): the whole page, or a region the user drew, which is cut
  out and read as a page of its own (this is how one page of an opening is read). A region replaces the blocks
  centred in it and the block it lies in. Reading a page again repeats its region reads, or the whole page when it has none.
- A read that hits the length limit is marked incomplete, one the user stopped is marked stopped, and a page
  too large for the GPU's buffers offers "Read scaled down".
- Pages with reader blocks are **not saved to the search backend**: its format has a box for every line and no
  field for a block's class.
