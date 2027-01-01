# Configuration

## Environment Variables

Vite reads these from the shell, or from `frontend/app/.env` (`frontend/app/.env.example` is there to copy). They are
built into the site: a site that is already built does not see a change.

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_GPU_SERVER` | _(none)_ | Address of a server that reads, which stands ready under "Read with" |
| `VITE_API_URL` | _(the app's own address)_ | Address of the search backend |
| `VITE_DISABLE_BACKEND` | `false` | Leave out what needs the [search backend](#search-backend): the catalogue, and saving to the server. The image, the desktop app and `make deploy` are built with `true` |
| `VCS_REF` | _(asked of git)_ | The commit that the app names beside its version. A build without the repository, such as the image's, has to be told: `--build-arg VCS_REF=$(git describe --always --dirty=+)` |

`GPU_SERVER_URL` is for the development server alone, and is read from the shell: where `/gpu` is passed on to
(`http://localhost:8080`).

To save your visitors from typing the address of [your server](server.md), build the site with it:

``` bash
VITE_GPU_SERVER=https://my-gpu-server.example.com make build
```

The address then stands under "Read with", **On a server**, and they press **Connect**.

The container also reads variables when it starts. They switch on [telemetry](telemetry.md), which is off by default.

## Models { #model-configuration }

These are the models that run in the browser. A person chooses one under "Read with", or [a server](server.md) that reads.
[Adding a Model](../development/adding-a-model.md) says how another gets there.

| Model | Reads | Runs on | Download |
|---|---|---|---|
| Swemotron-HTR | Handwriting and old print, a page at a time | The graphics card, and slowly on the processor | 1.4 GB |
| Nemotron | Typed pages and modern print, a page at a time | The graphics card | 1.4 GB |
| MiniCPM-OCR 2026 (diffu) | Handwriting, line by line | The graphics card | 2.4 GB |
| Swedish Lion 2024 | Handwriting, line by line | The processor | 1.7 GB |
| Swedish Lion 2026 (large) | Handwriting, line by line and character by character | The processor | 2.2 GB |
| Tridis | Medieval manuscripts, line by line | The processor | 2.4 GB |

A browser downloads a model from Hugging Face once and keeps it. The desktop app on Linux keeps models in
[a folder](desktop.md#on-linux). What the site has to send so that they run, and run fast, is in
[If you run the site](webgpu.md#if-you-run-the-site).

### What a Model Needs

Before a download, "Read with" says how well a model goes with the computer. It says how long a page takes on a processor,
tries whether the graphics card has the least room that the model gets by with, and warns on a computer with 8 GB of memory
or less. The numbers behind that are `card` and `processor` in `frontend/app/src/lib/model-config.ts` and
`engine/engines.ts`. Measure them again when a model changes:

| Model | Memory of the graphics card, on a slow one and on a fast one | On the processor: memory of the tab | On the processor: a page of 32 lines |
|---|---|---|---|
| Swemotron-HTR | 2.4 and 5.8 GB | 5.1 GB | 2 min 15 s |
| Nemotron | 2.4 and 5.3 GB | does not run there | — |
| MiniCPM-OCR | 3.9 and 3.9 GB | does not run there | — |
| Swedish Lion 2024 | uses none | 4.2 GB | 1 min 25 s |
| Swedish Lion 2026 (large) | uses none | 4.3 GB | 4 min 45 s |
| Tridis | uses none | 4.5 GB | 7 min |

Measured in December 2026 in Chromium 151, on an RTX PRO 6000 and on four cores of a Xeon w7-3565X. The memory of the
graphics card is the most that a model takes while it reads. For "a slow one" the page readers had the same card but worked
as they do [on an older computer](webgpu.md#on-an-older-computer), with a page of 1,536 pixels on its longer side, and as on
a card with less than 6 GB free.

### Source Models and Licences

These are the models. The licences of the software that ra-atr is made of are in the app: open the settings (the cogwheel
at the top right) and press **Licences**. In the desktop app it is **Save the licences**, which gives you a text file.

| Model | Files | Original model | Licence |
|---|---|---|---|
| Swemotron-HTR | [Gabriel/diffu-nemotron-parse-htr](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr) | The same, trained from [nvidia/Nemotron-3.5-Parse](https://huggingface.co/nvidia/Nemotron-3.5-Parse) | [OpenMDW-1.1](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr/blob/main/LICENSE) |
| Nemotron | [XDcobra/Nemotron-3.5-Parse-ONNX](https://huggingface.co/XDcobra/Nemotron-3.5-Parse-ONNX), and the drafter from the original | [nvidia/Nemotron-3.5-Parse](https://huggingface.co/nvidia/Nemotron-3.5-Parse) | [OpenMDW-1.1](https://huggingface.co/nvidia/Nemotron-3.5-Parse/blob/main/LICENSE) |
| MiniCPM-OCR 2026 (diffu) | [carpelan/diffu-minicpm-ocr-htr-onnx](https://huggingface.co/carpelan/diffu-minicpm-ocr-htr-onnx) | [Gabriel/diffu-minicpm-ocr-htr](https://huggingface.co/Gabriel/diffu-minicpm-ocr-htr), a fine-tune of [openbmb/MiniCPM-OCR-1.0](https://huggingface.co/openbmb/MiniCPM-OCR-1.0); decoder graph from [onnx-community/Qwen3.5-0.8B-ONNX](https://huggingface.co/onnx-community/Qwen3.5-0.8B-ONNX) | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0), all three |
| Swedish Lion 2024 | [Riksarkivet/trocr-base-handwritten-hist-swe-2-onnx](https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2-onnx) | [Riksarkivet/trocr-base-handwritten-hist-swe-2](https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2) (v0.2.0) | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| Swedish Lion 2026 (large) | [Riksarkivet/swedish-lion-trocr-large-handwritten-char-onnx](https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char-onnx) | [Riksarkivet/swedish-lion-trocr-large-handwritten-char](https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char) (v1.0.0) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Tridis | [carpelan/tridis](https://huggingface.co/carpelan/tridis) | [magistermilitum/tridis_v2_HTR_historical_manuscripts](https://huggingface.co/magistermilitum/tridis_v2_HTR_historical_manuscripts) | [MIT](https://opensource.org/license/mit) |

The files of Tridis do not say where they come from: we found the original by comparing their weights with it. What each
model was trained on, and what has been checked, is in [Where the Models Come From](../architecture/provenance.md).

The line models share two that find where the text is. Both are Riksarkivet's, and lie in
[Gabriel/htr-finders-onnx](https://huggingface.co/Gabriel/htr-finders-onnx):

| Finds | Original model | Licence |
|---|---|---|
| Lines | [Riksarkivet/yolo26s-handwritten-lines-2](https://huggingface.co/Riksarkivet/yolo26s-handwritten-lines-2) | [AGPL-3.0](https://www.gnu.org/licenses/agpl-3.0.html) |
| Regions | [Riksarkivet/rtmdet_regions](https://huggingface.co/Riksarkivet/rtmdet_regions) | [MIT](https://opensource.org/license/mit) |

The licence for lines is the one in the file itself, which comes from the tool that it was trained with,
[Ultralytics](https://github.com/ultralytics/ultralytics). The model's page says CC BY 4.0. We go by the stricter of the two.
What AGPL-3.0 asks for is there: the original model, and the program that converted it,
[`tools/export-line-finder`](https://github.com/AI-Riksarkivet/ra-atr/tree/main/tools/export-line-finder). The app downloads
the model when a line model is chosen; it is not a part of this repository. Nobody wrote down how
the file for regions was converted. All its weights are those of the original:
[`tools/region-finder`](https://github.com/AI-Riksarkivet/ra-atr/tree/main/tools/region-finder) compares them.

A model under CC BY 4.0 may be used by anybody who names its maker. If you publish what you made with one, write for example:
"Read with Swedish Lion 2026, The Swedish National Archives (Riksarkivet), CC BY 4.0". "Read with" names each model's licence.

## Cutting Openings

Two small networks look at every scan before it is read, cut openings and turn pages (see
[From a scan to its pages](../architecture/readers.md#from-a-scan-to-its-pages)). A third one, which comes with the app,
tells empty pages. The weights of the two (7 MB) come from
[Gabriel/diffu-htr-page-prep](https://huggingface.co/Gabriel/diffu-htr-page-prep), under
[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0). A person switches either step off in the gallery, or in the view
for cutting and cropping (++c++).

## Suggesting Tags

[Tags are suggested](../guide/tags.md#have-tags-suggested) by a model of 126 MB, which is downloaded when somebody first asks
for it. It comes from
[Gabriel/gliner2.5-swe-historical-ner-onnx](https://huggingface.co/Gabriel/gliner2.5-swe-historical-ner-onnx),
under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

## Searching by Meaning

The [search by meaning](../guide/volumes.md#search-by-meaning) has two models, and a computer downloads one of them, with its
tokenizer, when somebody turns the search on:

- **With a graphics card of its own** that has 1.5 GB free: Saga, 264 MB, from
  [Gabriel/sv-embed-saga-v2-onnx](https://huggingface.co/Gabriel/sv-embed-saga-v2-onnx). It was made from
  [naiss-se/sv-embed-saga-v2](https://huggingface.co/naiss-se/sv-embed-saga-v2), under the
  [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). It took up to 1.1 GB of the card.
- **On every other computer**, and where the card fails: multilingual-e5-small, 135 MB, on the processor. It comes from
  [Xenova/multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small), and was made from
  [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small), under the
  [MIT License](https://opensource.org/license/mit).

## Search Backend

Optional. With it, a person can search the archive's catalogue in the app, and what is read on an archive volume line by
line is saved to it as well as in the browser. What the app asks it for:

| Request | What for |
|---------|----------|
| `GET /health` | `{"status": "ok"}`: it is there. Without that answer the app leaves the catalogue out |
| `GET /catalog/search`, `GET /catalog/random` | Volumes that match a search; one at random |
| `GET /transcriptions/<volume>`, `POST /transcriptions/<volume>` | The lines kept of a volume; lines to keep |

The fields are the types in `frontend/app/src/lib/api.ts`. The development server passes these paths on to
`localhost:8000`; a built site asks its own address, or the one in `VITE_API_URL`. An image that is to ask for one has to be
built for it:

``` bash
docker build --build-arg VITE_DISABLE_BACKEND=false -f .docker/frontend.dockerfile -t ra-atr .
```
