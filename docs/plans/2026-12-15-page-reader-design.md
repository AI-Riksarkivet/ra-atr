# Page reader in the browser: design

Date: 2026-12-15. Status: approved by the owner on 2026-12-15, with the three proposals under "Decisions" as proposed.

## Intent

ra-atr reads a page in three steps today: regions (RTMDet), lines (YOLO), then one TrOCR call per line. This adds a
second way to read: the whole-page reader `Gabriel/diffu-nemotron-parse-htr` (a fine-tune of NVIDIA Nemotron 3.5
Parse), run in the browser with onnxruntime-web. One call per page returns the text in reading order as blocks, each
with a box and a class.

Why: the owner wants this model to run as ONNX in the web browser, inside ra-atr. The model card reports 5.23 %
character error rate on 195 test pages against 13.28 % for the YOLO + Swedish Lion pipeline that ra-atr runs today.

## Goals

1. A third choice on the start screen, beside Swedish Lion and Tridis, that loads the page reader.
2. A page read on WebGPU in the browser, from the model's published browser packs, with nothing uploaded.
3. The result in ra-atr's own viewer, transcription panel and exports, streaming while it is written.
4. The existing line pipeline (both profiles, WASM and GPU-server modes) works as before.

## Non-goals

- The reader on ra-atr's optional GPU server. Browser only.
- Line or word positions for the reader's text. The model gives one box per block.
- The upstream demo's interface: its reading-room look, Details drawer, timings, profiler, `/desk` and `/webnn` pages.
- Running the line pipeline and the reader on the same page in one session. The choice is made on the start screen.
- Training, export or changes to the model repo.

## Anti-goals

- **Invented geometry.** No line box that the model did not give may reach an export, the canvas or the backend as if
  it were a line box.
- **A silently wrong reading.** The upstream self-check exists because some WebGPU drivers compute the fused attention
  wrongly. A pack whose probe failed is never read with. Do not port the reader without the self-check.
- **A regression in the line pipeline** from the runtime upgrade.

## What exists

### ra-atr (origin/main at 03597bf)

- SvelteKit static site, Svelte 5, `onnxruntime-web` ^1.24.3 on the WASM provider. Workers: `worker-layout.ts`,
  `worker-detect.ts`, `worker-transcribe.ts` (a pool). Each sets `ort.env.wasm.wasmPaths` to the jsDelivr copy of
  1.24.3 outside dev.
- `lib/model-config.ts`: `MODEL_PROFILES` (`swedish-lion`, `tridis`), each a base URL with five fixed file names. The
  choice is kept in localStorage (`ra-atr-model`). Models are kept in Cache Storage, one cache per profile.
- `routes/+page.svelte`: choose a profile, then `ModePicker` (in the browser, or a GPU server), then `ModelManager`
  shows the download; when `appState.htr.modelsReady` it goes to `/viewer`.
- `lib/worker-state.svelte.ts` (`HTRWorkerState`): owns the workers and the run API the viewer uses (`run`,
  `runMultiple`, `transcribeRegion`, `cancelRegion`, `stopAll`, `addImage`, `removeImage`, `modelsReady`, `stage`,
  `modelProgress`, `pending*`). It already branches on `isGpuServerEnabled()` inside `run` and `transcribeRegion`.
  Results reach `app-state.svelte.ts` through callbacks: `onRegionDetected` (line boxes first), then `onToken` and
  `onLineComplete` per line.
- `lib/types.ts`: an `ImageDocument` holds `lines: Line[]` (each with a required `bbox` and `confidence`) and
  `groups: LineGroup[]` (name, `lineIds`, optional `rect`, optional `regionId`).
- `DocumentViewer.svelte` draws a box, a text overlay and a colour dot per line from `line.bbox`, and each group's
  `rect` with a label. `TranscriptionPanel.svelte` lists groups and lines, shows a crop preview per line and a
  confidence badge per line.
- `lib/export.ts`: plain text, JSON, ALTO 4.4 and PAGE 2019, all built from line boxes.
- With a backend (`lib/api.ts`), documents from a Riksarkivet volume autosave as groups of lines, each line with a
  `bbox` and `source: 'htr' | 'human'`.
- Riksarkivet pages are fetched at `/full/max/`.
- CI: `npm ci`, `svelte-check --threshold error`, `npm run build`. vitest is configured; the repo has no tests.

### The model repo (revision 894043daec2b2d27270f0777138d9c083208149f)

- `onnx/web/fast32w16d/` is the default browser pack, 1.44 GB: `vision_encoder.onnx` (+ data, 879 MB),
  `decoder_model_merged.onnx` (+ data, 231 MB), `draft.onnx` (+ data, 181 MB), `table_t.bin` (149 MB). Weights are
  stored in float16 and computed in float32, so `shader-f16` is not needed. The draft proposes 16 tokens and the
  decoder verifies them in one call; the text is the one-token loop's.
- Fallbacks: `onnx/web/fast32w16/` (no draft), `onnx/web/fast16/` (float16 vision encoder), `onnx/web/q8v/` (8-bit),
  `onnx/fp16/` (three graphs, 1.4 GB, for the CPU: one to two minutes a page, up to 5.4 GB of memory).
- `tokenizer.json` (7.6 MB) and `tokenizer_config.json` at the repo root.
- The Hub serves these with `access-control-allow-origin` and byte ranges (checked).
- Licence of the model: OpenMDW-1.1.

### The upstream reader (Borg93/diffu2, `demo/`, commit 8f4686f)

`demo/src/lib/reader/`, about 4,900 lines, onnxruntime-web 1.31.1 and `@huggingface/tokenizers` 0.2.0:

| File | Lines | What | Depends on the runtime |
|---|---|---|---|
| `answer.ts` | 106 | the raw answer split into blocks (class, box, text), also while it streams | no |
| `preprocess.ts` | 313 | the processor's resize and normalisation, the position weights | no |
| `runner.ts` | 759 | the graphs and the decoding loop under the published rule | handed in |
| `draft.ts` | 154 | draft-and-verify decoding | no |
| `fast-decode.ts` | 45 | a faster tokenizer decode | no |
| `half.ts` | 31 | float16 to float32 | no |
| `selfcheck.ts` | 575 | the probe's judgement and the ladder that picks the pack | no |
| `download.ts` | 275 | parallel range downloads, files kept in OPFS (`htr-packs`) | no |
| `gpu-kind.ts` | 54 | the adapter in words | no |
| `speed.ts` | 82 | is this GPU too slow for a full-size page | no |
| `startup.ts` | 173 | start-up timings for the Details drawer | no |
| `profile.ts` | 125 | the runtime's profile as text | no |
| `types.ts` | 403 | the packs table and the worker's messages | no |
| `reader.worker.ts` | 1,701 | sessions, provider choice, self-check, warm-up, reads | yes |
| `reader.svelte.ts` | 149 | `ReaderClient`: the page's handle on the worker | no |

Other pieces: `static/selfcheck/` (two probe graphs, `probe.json`, `expected.bin`, 335 KB together),
`scripts/copy_ort.mjs` (copies the runtime's `ort-wasm-simd-threaded.asyncify.{mjs,wasm}` into `static/ort/` so the
site serves them itself), `src/lib/export.ts` (ALTO and PAGE from blocks; adapted from ra-atr's own `export.ts`),
and unit tests under `test/` written for `bun test`.

The worker's contract: `initialize` (pack `auto`, backend `auto`, base URLs) resolves when a pack is ready; `read`
takes an image `Blob` and posts `page`, then `tokens` (the raw answer so far, at most every 80 ms), then a result with
`blocks`, `raw` and `finish` (`stop`, `length` or `stopped`). Requests run one at a time. A read can be cancelled; a
page too large for the device's buffers fails with `PageTooLarge` and a `fitSide`.

**The upstream repo has no licence file.** ra-atr is Apache-2.0.

## Approaches

**A. Port the upstream reader core and keep ra-atr's interface. Chosen by the owner.** The model-facing code is
reused, with the self-check and the draft model. Cost: the runtime upgrade for the whole app, and the upstream
author's permission.

**B. A lean reader written from the published ONNX contracts.** About 700 lines of our own against the pack without
the draft. No licence question, but slower reading, no self-check, and preprocessing parity re-derived. Rejected: it
redoes correctness work that exists.

**C. Link or embed the upstream demo.** A day's work, but not integration: no ra-atr volumes, editing or exports.

## The design

### 1. The ported code

- New folder `frontend/src/lib/reader/`.
- **Copied unchanged** (so a later upstream change can be diffed in): `answer.ts`, `preprocess.ts`, `runner.ts`,
  `draft.ts`, `fast-decode.ts`, `half.ts`, `selfcheck.ts`, `download.ts`, `gpu-kind.ts`, `speed.ts`. Changes are
  allowed only where ra-atr's TypeScript or lint settings force them, and each is noted in the provenance file.
- **Trimmed**: `reader.worker.ts` and `types.ts` lose the profiler (`profile` request, `profile.ts`), the start-up
  timings (`startup.ts`), GPU-program counting, the verbose log, and the URL-parameter test switches. The part of
  the console tap that reads where the runtime placed each node stays: the self-check counts a probe whose
  attention nodes ran on the CPU as failed. `ReaderClient` loses `profile` and `log`. What stays: the self-check and its ladder, pack and backend
  choice `auto`, the draft path, the warm-up, the speed measurement, reads with streaming, cancel, `PageTooLarge`.
- **Not ported**: every `.svelte` file, `desk/`, `webnn`, `offer.ts`, `i18n`, `riksarkivet.ts`, the e2e scripts,
  the example pages.
- `frontend/static/selfcheck/` gets the four probe files, unchanged.
- A provenance file in `lib/reader/` names the upstream repository, the commit (8f4686f), the files taken, which
  are unchanged and what was cut from the others.

*My call:* trimming the worker rather than taking it whole. It removes about a third of it and every feature ra-atr
has no interface for. The price is a manual merge when upstream's worker changes.

### 2. The runtime

- `onnxruntime-web` goes to exactly `1.31.1` (the version upstream tested), with `onnxruntime-common` at the same
  version and `@huggingface/tokenizers` at `0.2.0`. `@webgpu/types` as a dev dependency.
- The reader worker imports `onnxruntime-web/webgpu` and loads the asyncify build from this site (`/ort/`). A script
  run before `dev` and `build` copies the two files from `node_modules` into `frontend/static/ort/` (git-ignored).
  It runs on Node (the repo uses npm, not bun). The Makefile's `deploy` and the Docker and Dagger builds must still
  carry `ort/` and `selfcheck/` into what they ship.
- The three existing workers keep the WASM provider. Their `wasmPaths` must point at the files of the installed
  version. *My call:* serve those from this site too (the same copy script), so that no worker depends on a CDN
  version string that can drift from `package.json`. If that proves awkward, bumping the CDN version to 1.31.1 is
  acceptable.

### 3. Model files

- Base URLs point at the model repo at a **pinned revision** (894043d…), not `main`:
  `…/resolve/<revision>/onnx/web/` for the packs, with `packFolders: { fp16: '../fp16' }`, and
  `…/resolve/<revision>/` for the tokenizer. The packs table hard-codes file sizes, so the revision and the table
  move together. One constant holds the revision.
- **Which pack is read with.** Upstream's ladder is kept as it is (`selfcheck.ts` unchanged): on an adapter with
  `shader-f16` whose probes pass it takes `fast16v` (the float16 vision encoder, upstream's default since
  14 December: 0.70 to 0.75 of the wait on an Intel integrated GPU, the same error rate, but every box and class
  tag kept on 56 of 65 test pages against 64); otherwise `fast32w16d`; then the fallbacks. *Proposed and approved
  (see Decisions).* The alternative was to read with `fast32w16d` everywhere, which the model card describes as
  the default, at the price of a change to the ladder.
- No Hugging Face token is sent for these files (the repo is public; upstream's downloader takes no headers).
- Files are kept in OPFS by upstream's `download.ts` (folder `htr-packs`), not in ra-atr's Cache Storage.
  `clearModelCache()` in `model-cache.ts` (exported, not yet called from the interface) must also remove that
  folder, so that one call still clears everything ra-atr stored.

### 4. Start screen and loading

- The first screen lists three choices. The third is the page reader, with its name, one line of description and its
  size ("~1.4 GB").

```
  Choose a model
  ┌───────────────────────────────────────────────┐
  │ Swedish Lion                                   │
  │ 17th–19th century Swedish handwriting   ~1.8 GB│
  ├───────────────────────────────────────────────┤
  │ Tridis (Medieval)                              │
  │ Medieval Latin and Scandinavian…        ~2.6 GB│
  ├───────────────────────────────────────────────┤
  │ Page reader (diffu)                    WebGPU  │
  │ Reads a whole page in one pass          ~1.4 GB│
  └───────────────────────────────────────────────┘
```

- Choosing it skips `ModePicker` (there is no GPU-server option for it) and starts the load at once. The load screen
  shows the worker's real state: self-check, download (MB of MB), sessions, warm-up. When ready it goes to `/viewer`.
- **Without WebGPU** (`navigator.gpu` missing, or only a software adapter) the ladder falls back to the CPU pack.
  The card then says so before the download starts: about one to two minutes a page and several GB of memory, with
  a button to go on anyway. *My call:* allow it with that warning rather than block it. *Changed while building:*
  the first CPU read in a browser failed. The one to two minutes and 4.4 to 5.4 GB are the model repository's
  numbers for Python; in a browser the CPU path is WebAssembly, whose memory ends at 4 GB, and the vision encoder's
  attention does not fit for a full-size page (`std::bad_alloc`; 1536 px on the longer side failed too, 1280 px
  read to the end in 25 s on this 20-core machine). So on the CPU a page is scaled down to a patch count that fits
  (`reader-size.ts`), the page says at which size it was read, and the card's warning says that pages are read at
  a reduced size.
- The choice is kept in localStorage like the profiles. It is not a `ModelProfile` (it has no five-file layout); how
  the selection type is widened is left to the builder.
- In this mode the layout, line-detection and transcription workers load no models, and the pool-size control is
  hidden.
- Strings in Swedish and English in `i18n.svelte.ts`.

### 5. Reading

- `HTRWorkerState` gains a third branch beside WASM and GPU server, or a sibling class with the same surface; the
  viewer keeps calling `run`, `runMultiple`, `transcribeRegion`, `stopAll`. Which of the two is left to the builder.
- **Run on a page** reads the whole image.
- **A region drawn by the user** is cut out and read as a page of its own; block boxes are shifted back into the
  image's coordinates. This is how a two-page opening is read: the model takes one page per image, and the model card
  says to cut an opening at its fold. *My call.*
- **Several pages** are read one after another (the worker runs one request at a time).
- **Stop.** The viewer has no Stop control today (`stopAll` has no caller). Reader mode gets one: it aborts the
  read, what was written is kept, and the page is marked as stopped.
- A read that ends with `finish: 'length'` hit the token limit and is incomplete. Decoding is deterministic, so
  reading it again gives the same cut-off answer. The page is marked "incomplete: read it in regions", and is not
  presented as a finished reading. No per-read token limit is added.
- `PageTooLarge`: the page shows the error with one action, "Read scaled down", which reads at the `fitSide` the
  worker returned. Not automatic, because a smaller page reads worse.
- On a GPU the speed measurement finds too slow, upstream reads at a reduced size unless the visitor chose one.
  Keep that behaviour and say on the page that it was read scaled down.
- Riksarkivet pages are fetched as today (`/full/max/`); the reader's preprocessing resizes them. Whether to fetch
  at `!2048,2048` in reader mode, as upstream does, is left to the builder.

### 6. Blocks in ra-atr's document

- Each finished block becomes a `LineGroup`: its `rect` is the block's box in image pixels, its name the class and a
  running number ("Text 3"). The group is marked as a reader block and keeps the class (two new optional fields on
  `LineGroup`).
- Each line of the block's text (split on the model's newlines) becomes a `Line` in that group. `Line.bbox` stays
  required in the type: a reader line carries **its block's rect** there, so that code which only needs "where is
  this line, roughly" (jump to it, copy the line's image) keeps working. *My call*, in place of
  making `bbox` optional across the viewer.
- Everything that **shows or publishes** line geometry treats reader groups at block level:
  - The canvas draws the block's rectangle and label, and no per-line boxes or dots. The text overlay for a reader
    block is the block's text laid out inside its rectangle, not one line per box. Hovering a line highlights its
    block.
  - The panel shows no per-line confidence badge (the model gives none; `confidence` is stored as 0 and never shown
    or exported for reader lines). Copying a line's image copies its block.
- While a page is being written, the block in progress has only its top-left corner (the model writes the closing
  corner and the class after the text). It shows in the panel as text under "…" and gets its rectangle when it
  closes. The existing callbacks (boxes first, text after) do not fit this; a new callback carrying the blocks so
  far is needed. Line ids must stay stable across updates so that the panel does not flicker and an edit made while
  a later block streams is not lost.
- Lines stay editable, as today. The line-end mark `¬` is kept as written.
- **Reads are recorded.** Every read (the whole page, or one drawn region) has an id and its extent, kept on the
  document, and its groups carry that id.
- **A region drawn over existing blocks.** Today a marquee that contains the centre of a line selects (a no-op in
  the viewer) and starts no read; with reader lines carrying their block's rect, that would block drawing over a
  page already read. In reader mode a drawn region always starts a region read, and every block whose centre lies
  inside the region is removed first, whichever read it came from, together with any block the region's own
  centre lies in. So: Run on an opening, see a bad reading, draw the left half, draw the right half, and the page
  holds two region reads and no leftovers. *Changed while building:* the second clause was added after the first
  real read, where the model wrote the whole page as one block. A region drawn inside such a block does not
  contain its centre, so under the first clause alone the old block stayed under the new ones and its text was on
  the page (and in the exports) twice.
- **Reading a page again.** Today a re-run reads each existing group's `rect` as a region. For the reader that
  would read every block as a page of its own, which is wrong. Instead: if the document has region reads, each is
  repeated and replaces its own groups, and other blocks are left alone; if it has only the whole-page read, the
  whole page is read again. A group with no read record (made by the line pipeline, or loaded from the backend) is
  treated as a drawn region: its `rect` is read and its blocks replace it. As today, there is no confirmation and
  edits in the replaced groups are lost.
- Deleting a reader group removes that block only.

### 7. Exports

For reader groups, follow the shapes upstream settled in `demo/src/lib/export.ts`:

- **ALTO 4.4**: a `TextBlock` per block with its box and its class as a tag (`OtherTag`, `TAGREFS`); a `TextLine`
  per text line **without coordinates** (the schema's position attributes are optional); a `String` per word,
  without `WC`.
- **PAGE 2019**: a `TextRegion` per block with its box, its class in `custom="structure {type:…}"`, and the block's
  text as the region's own `TextEquiv`, lines kept as newlines. No `TextLine` (PAGE requires `Coords` on it).
- **JSON**: groups carry `class` and `rect`; reader lines carry text only.
- **Plain text**: blocks in the model's reading order, not sorted by `bbox.y` as today.
- The page's width and height in ALTO come from the image, not from the outermost line boxes.
- A document made by the line pipeline exports exactly as today.

### 8. The backend

Autosave posts lines with a `bbox`, and loading (`populateFromBackend`) rebuilds every saved line as an ordinary
line with that `bbox`; `TranscriptionGroup` has no field for a block's class or for the reader mark. A reader page
saved and loaded again would come back as stacked line boxes, which is the invented geometry this design forbids.
So in this version **documents read by the reader are not autosaved**, and the panel says so. *Proposed and
approved (see Decisions).* Saving them properly needs a change to the backend's format, which is a
separate piece of work in the backend's repository.

### 9. Documentation

- README: the reader beside the three-step pipeline. `docs/architecture/frontend.md`: the reader worker, the packs,
  the self-check, OPFS. `docs/getting-started/configuration.md`: the pinned revision.
- No person's name in any of it; the upstream project is named by its repository.

## Constraints

- **Licence.** The upstream repository is public but has no licence. Until its author has permitted reuse under
  Apache-2.0 (a licence file upstream, or a written grant recorded in the provenance file), the branch with the
  copied files is **not pushed** and no pull request is opened: pushing would publish unlicensed code and cannot be
  taken back. The owner obtains the grant. Work proceeds locally meanwhile, and the CI commands (`npm ci`,
  `svelte-check`, the build) are run under Docker in place of CI. *Proposed and approved; the owner may lift it.*
  **Lifted on 15 December 2026:** the owner checked and confirmed that the code may be published; the branch was
  pushed after that (see `frontend/src/lib/reader/PROVENANCE.md`).
- The files copied unchanged are formatted wider than ra-atr's 100 columns; they are listed in `.prettierignore`
  rather than reformatted.
- No scan of an archive page is added to git: tests use synthetic answer strings, and the upstream example pages are
  not copied.
- Cross-origin isolation (COOP and COEP) stays as it is; the Hub's CORS headers satisfy both `require-corp` (dev)
  and `credentialless` (the Space).
- This host has no Node; npm runs in `node:22-slim` under Docker.
- Work happens on a feature branch off `origin/main`, never on `security-fixes` (an open pull request).
- Commits are small, one logical step each.

## Verification

1. **Unit tests** (vitest): the upstream tests of the modules kept (`draft`, `half`, `selfcheck`, `fast-decode`,
   `gpu-kind`, `speed`), moved from `bun test` to vitest; new tests for blocks-to-document (including an open block
   and stable ids across updates), the region offset, and each export for a reader document. The ALTO and PAGE
   outputs are validated against their XSDs.
2. **A real read**: Chromium with WebGPU on this machine's GPU, a page read end to end through ra-atr's own
   interface, with the self-check passing. On this machine the ladder is expected to choose `fast32w16d`
   (Chromium hides `shader-f16` on NVIDIA under Vulkan with this driver), so the half-precision rung is **not
   verified here**: it rests on upstream's measurements until a page is read on a GPU with `shader-f16`. The reference is the same image read by the
   model repo's `onnx/run_onnx.py --published`; the two answers must have the same number of blocks and differ by
   under 1 % of characters (upstream measured 63 of 65 pages token-identical, so exact equality is not required).
3. **The CPU fallback**: one page read with WebGPU disabled, to completion.
4. **No regression**: one page through Swedish Lion on WASM after the runtime upgrade, with the same text as on
   `origin/main` before it.
5. `svelte-check`, the build, eslint and prettier pass; CI is green.

## Decisions

Three questions were put to the owner with a proposal each; all three were approved as proposed.

1. The pack on GPUs with `shader-f16`: upstream's ladder as it is (not `fast32w16d` everywhere).
2. Autosave of reader documents to the shared backend: left out of this version (not included with a backend
   change).
3. Pushing the branch before the upstream author's grant: not pushed until the owner confirmed it on 15 December 2026.

## Left to the builder

- Whether the reader lives inside `HTRWorkerState` or beside it, and the exact callback and selection types.
- How the trimmed worker is cut, as long as the kept list in section 1 holds.
- The layout of the text overlay inside a block's rectangle.
- The fetch size of Riksarkivet pages in reader mode.
- File and component names.
