# Where the Models Come From

What each model in the app was made from, and whether it can be made again. This page is for whoever has to answer for what
the app writes, or wants to train the next version.

The app loads every model at **one fixed version**, so what is said here is true of what you download. A test compares this
page with the app: whoever puts in another version of a model has to say here what it was made from
(`frontend/app/src/lib/provenance.test.ts`).

What the models cost in downloads, memory and time, and their licences, is in
[Configuration](../getting-started/configuration.md#model-configuration).

## At a glance

| Model | Trained by | Its training data | The app's files against the original |
|---|---|---|---|
| [Swemotron-HTR](#swemotron-htr) | us | partly public | every weight the same, but for rounding |
| [Names, for tags](#names-for-suggesting-tags) | us | partly public | ours from start to end |
| [Pages and which way up](#pages-and-which-way-up) | us | not public | the published weights themselves |
| [What pictures show](#what-pictures-show) | us, on Google's SigLIP 2 | mostly public | ours from start to end |
| [Which pictures are alike](#which-pictures-are-alike) | Google | not public | on 300 pictures nearly the same rows |
| [Empty pages](#empty-pages) | us | not public | ours from start to end |
| [Saga, search by meaning](#saga-search-by-meaning) | NAISS | on its own page | can be made again, byte for byte |
| [Swedish Lion 2024 and 2026](#swedish-lion) | Riksarkivet | partly public | every weight the same |
| [Lines and regions](#lines-and-regions) | Riksarkivet | partly public | regions: every weight the same |
| [MiniCPM-OCR 2026](#minicpm-ocr-2026) | us | not public | every weight the same, but for rounding |
| [Nemotron](#nemotron) | NVIDIA | on its own page | every weight the same, but for rounding |
| [Tridis](#tridis) | S. Torres Aguilar and V. Jolivet | public | every weight the same |
| [multilingual-e5-small](#multilingual-e5-small) | Microsoft | on its own page | every weight the same, but for rounding |

*Not public* mostly means transcriptions and scans that we have from others, or that are not ours to give away. They are kept
in Riksarkivet's own storage together with the training runs. The run numbers below are those of Riksarkivet's MLflow.

## Our own models

### Swemotron-HTR

Reads a page of handwriting.

- **Loaded:** [Gabriel/diffu-nemotron-parse-htr](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr/tree/d69f2d73dcf1a79c286910c00cc9df56a6e428d0),
  the model of 26 December 2026. Its weights have the sha256
  `180243fabbeff545d88173ce5f44a443b514e87693d1fd2a96a81550910eb3d7`.
- **Trained from:** nvidia/Nemotron-3.5-Parse.
- **Trained on:** pages of Riksarkivet's archives with transcriptions by people and by earlier versions of the model, and 7,862
  pages of public handwriting sets. [The model's page](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr#this-revision-26-dec-2026)
  tells how, and how well it reads. Most of its test pages come from volumes that it has also seen other pages of.
- **Run:** `e15be970926740e8b80c4fb0de82b898`, registered as `diffu-htr-reader` version 6. The small model that guesses the
  next words, to read faster: `45c0c38be1db4c3694ef147346a177e0`, `diffu-htr-draft-dflash2` version 2.
- **Its graphs:** the decoder's are made by `tools/reader-decoder` and the encoder's by `tools/reader-encoder`, and lie in
  `frontend/app/static`. The weights come from the model's page.
- **Checked** on 1 January 2027: every weight in the ONNX files is the trained model's, but for the rounding to half precision.
  `tools/original-reader/near_weights.py` does it again.
- **The training program:** the run did not write its version down. Worked out on 1 January 2027 from the files' dates and
  contents: the last step ran with `0a430f69` of our training repository, and NVIDIA's recipe at `4bdc0d7b` with NeMo RL 0.8.0.
- **The small model's ONNX file** was written by `export_draft.py` and `make_w16.py` of our training repository, at `a0872fbb`.
  The last two steps of that were done again on 1 January 2027: every number and every step of the graph came out the same.
- **Not done:** the training has not been repeated from the beginning.

### Names, for suggesting tags

- **Loaded:** [Gabriel/gliner2.5-swe-historical-ner-onnx](https://huggingface.co/Gabriel/gliner2.5-swe-historical-ner-onnx/tree/68676b7d49e8b82231fa28e9aacdc8784b7dd3cc),
  the model of 30 December 2026.
- **Trained from:** fastino/gliner2.5-multi-v1.
- **Trained on:** four public sets, and passages of transcribed records that are not public. All are listed on
  [the model's page](https://huggingface.co/Gabriel/gliner2.5-swe-historical-ner-onnx#what-it-was-trained-on), with licences and with what
  a model marked and what people marked.
- **Run:** `aed804bb5eae4139b0b5f9213d78b975`, registered as `ra-atr-names` version 1.
- **Made again** on 1 January 2027 from the run's weights: all 664 tables of numbers and the vocabulary are the same, byte for
  byte. Training it again has not been tried.

### Pages and which way up

Two small networks: where an opening is cut, and which way a page is turned.

- **Loaded:** [Gabriel/diffu-htr-page-prep](https://huggingface.co/Gabriel/diffu-htr-page-prep/tree/66b411ae7aacdb28b6ac6057605c2a51c933533e).
- **Trained on:** scans and pages from Riksarkivet that were judged one by one. One volume in five was kept apart.
- **Runs:** `85a25a14825f4910959531cc3b37fe67` (`diffu-page-gutter` version 2) and `fe5ec5d9b782462081faa6c9477f4d31`
  (`diffu-page-orientation` version 2).
- **Their graphs** come with the app and hold no weights. `tools/page-prep/graphs.py` makes them:

| Graph | sha256 |
|---|---|
| `gutter.onnx` | `990f43ce9a27457dfb95e7e7692963643896605d3f376f009ed463b86d4d81ed` |
| `orientation.onnx` | `b38c032e734218e1304921aec492fcaf3a5ae42a4ac57c5126e9039aef9e7775` |

### What pictures show

- **Loaded:** [Gabriel/picture-kinds-onnx](https://huggingface.co/Gabriel/picture-kinds-onnx/tree/21d0ff358f94f631c3b337b1eede6f1a2db281da),
  the model of 1 January 2027. Its file has the sha256 `ede1abcbecc45a48c9d81774109722a739da5f8fca2ee880598dab5eef498c85`.
- **Trained from:** the image half of google/siglip2-base-patch16-224, in the 8-bit file of onnx-community. It is as Google
  made it. Ours is the classifier on top.
- **Trained on:** pictures out of six open collections (AnnoPage, YALTAi, S-VED, Bombe, LADaS 2, Beyond Words), and seals on 532
  medieval charters of Riksarkivet, whose pictures we do not give away. [The model's page](https://huggingface.co/Gabriel/picture-kinds-onnx)
  lists them with their licences.
- **Nobody marked the seals.** Another model, OWLv2, found them. The 99 that it was tried on have not been checked one by one.
- **Kept:** every picture with its source, licence and checksum, and the programs, in Riksarkivet's storage. The programs are
  also on the model's page.
- **Run:** `2c7fc14db2394ffabeb23f9882d325d8`, registered as `ra-atr-picture-kinds` version 1.

### Which pictures are alike

- **Loaded:** [onnx-community/embeddinggemma-2-ONNX](https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/tree/daa72c51243991dfcaf9f9137d2c573d8f7790c0),
  the two networks for pictures and text in 4 bits. The weights have the sha256
  `0a9d6c927334f152a33dd90874f65d6ea5228999abe6a450d3f7813677fa704c` (pictures) and
  `c3975f2d1ab7a1878ae31a7d7a9b7804a827aff3800b60dfceafce21cac3df49` (text).
- **Made from:** [google/embeddinggemma-2](https://huggingface.co/google/embeddinggemma-2), of September 2026. Google trained
  it, and onnx-community made the 4-bit files. We have changed nothing. The licence is Apache 2.0.
- **Checked:** on 300 pictures the rows of the 4-bit files were 0.98 like those of the original, where 1 is the same.
- **Chosen over SigLIP 2** by a comparison on 1,885 pictures: see [Which pictures are alike](readers.md#which-pictures-are-alike).

### Empty pages

- **Loaded:** `empty.onnx`, which comes with the app, weights and all. Its sha256 is
  `fe0dc8b572e2b4a20f77c87c9e64075329dd00e40beb6e657e4acaf4d3208223`.
- **Trained** from nothing on small pictures of 118,997 pages of 2,146 volumes. The program lies with our other training
  programs, in a repository that is not public, as the pages that it learns from are not.
- **Nobody marked these pages.** A page counted as empty where a page reader had written nothing. So the network agrees with that
  reader, and may share its mistakes.
- **Tried on** pages of volumes that it had not seen: see [From a scan to its pages](readers.md#from-a-scan-to-its-pages).
- **Kept:** the pages for training and for trying it, the program and its log, in Riksarkivet's storage.
- **Run:** `93133c1844bc477ea2b5fbe7241dcd19`, written down afterwards from the log of the training.
- **Trained with** PyTorch 2.16.0, NumPy 2.6.0 and ONNX 1.24.0 on Python 3.14. The run did not write that down: it takes the
  newest versions, and these were the newest on that day.

### MiniCPM-OCR 2026

Reads line by line. The page reader has taken its place; it stays as one to choose.

- **Loaded:** [carpelan/diffu-minicpm-ocr-htr-onnx](https://huggingface.co/carpelan/diffu-minicpm-ocr-htr-onnx/tree/17d3b1425da6aabda67f80517cc13d63f8ed55d7),
  made with `tools/export-minicpm` from
  [Gabriel/diffu-minicpm-ocr-htr](https://huggingface.co/Gabriel/diffu-minicpm-ocr-htr).
- **Trained from** openbmb/MiniCPM-OCR-1.0, on 1.5 million lines and 83,000 regions transcribed by people.
- **Run:** `3b1b9fc5a6af47b9a0babdc7736b93d7`, registered as `diffu-htr-reader-minicpm` version 1.
- **Checked** when it was converted: the program first tries its way of placing the weights on a model whose answer is known, and
  then compares what both read. Every weight was compared on 1 January 2027: they are the trained model's, but for the rounding
  to 8 bits and to half precision.

## Models by others

### Saga, search by meaning

For computers with a graphics card of their own.

- **Loaded:** [Gabriel/sv-embed-saga-v2-onnx](https://huggingface.co/Gabriel/sv-embed-saga-v2-onnx/tree/077169763ae4ca1c2d1307d0c0de210a40e5e7f6).
  The model's sha256 is `5e72b6c56da7d67a8f5b920395d6918edd3b4df97a676328648a8fb1dbeb457c`.
- **Made from** [naiss-se/sv-embed-saga-v2](https://huggingface.co/naiss-se/sv-embed-saga-v2), revision
  `fa6fe69c5fa547303461cb594a2df849f52ce206`. Nothing was trained; the weights were packed in 4 bits.
- **Made again** on 1 January 2027, byte for byte: `uv run tools/export-saga/export_saga.py OUT_FOLDER`.

### Swedish Lion

Riksarkivet's two line readers.

- **Loaded:** [Swedish Lion 2024](https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2-onnx/tree/9b0d279b0595727ba7e437d6e7eff44d7e22fde7)
  and [Swedish Lion 2026 (large)](https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char-onnx/tree/cec2c40a3124cd05798ad3cb7eb35b4e0352942f),
  both made with `tools/export-trocr`.
- **Trained on:** lines transcribed by people. The pages of the
  [2024](https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2) and the
  [2026](https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char) model say which are public.
- **Checked** on 1 January 2027: all 385 million and 506 million numbers are the original's, bit for bit, except one table in the
  2024 files, which is calculated and not learned. `tools/export-trocr/same_weights.py` does it again.

### Lines and regions

What the line readers need: where the text is.

- **Loaded:** [Gabriel/htr-finders-onnx](https://huggingface.co/Gabriel/htr-finders-onnx/tree/39bc68bfcd74774ab15818e66e8364f9fbf8c504).
- **Lines:** Riksarkivet/yolo26s-handwritten-lines-2, converted with `tools/export-line-finder`.
- **Regions:** Riksarkivet/rtmdet_regions. Nobody wrote down how it was converted, but all 25 million numbers are the original's:
  `tools/region-finder/same_weights.py` compares them.

### Nemotron

Reads typed and printed pages.

- **Loaded:** [nvidia/Nemotron-3.5-Parse](https://huggingface.co/nvidia/Nemotron-3.5-Parse/tree/c06ae3d0360b0c7ad02dd2c8ca678eb8d379f423),
  and its weights converted by somebody else,
  [XDcobra/Nemotron-3.5-Parse-ONNX](https://huggingface.co/XDcobra/Nemotron-3.5-Parse-ONNX/tree/eea0b570d3536f8097c244fd25f7fadbd34ed0c5).
  `tools/original-reader` makes the graphs over them.
- **Checked** on 1 January 2027: all 684 million numbers are NVIDIA's, but for the rounding to half precision
  (`tools/original-reader/near_weights.py`).
- **Not known:** the program that converted them, which was not published. Nothing of the model was lost by it, as the check shows.

### Tridis

Reads medieval manuscripts.

- **Loaded:** [carpelan/tridis](https://huggingface.co/carpelan/tridis/tree/f70fe550bfbd469dfaa76dbfeb7ae3cff8695786).
- **Made from** [magistermilitum/tridis_v2_HTR_historical_manuscripts](https://huggingface.co/magistermilitum/tridis_v2_HTR_historical_manuscripts).
  Its page lists the training data, which is public.
- **Checked** on 1 January 2027: all 565 million numbers are the original's, bit for bit.
- **Not known:** the program that converted it, which was not published. Nothing of the model was lost by it, as the check shows.

### multilingual-e5-small

Search by meaning on every other computer.

- **Loaded:** [Xenova/multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78),
  a conversion of [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) with 8-bit weights.
- **Checked** on 1 January 2027 against revision `614241f622f53c4eeff9890bdc4f31cfecc418b3` of the original: all 117 million
  numbers are the same, but for the rounding to 8 bits (`tools/original-reader/near_weights.py`).

## When you put in another model

Before a new version goes into the app:

1. Keep the training and test data where they will stay, with checksums, source, licence and date.
2. Commit the training program first, then train. Write the commit, the command and the data into the MLflow run.
3. Keep the test volumes out of the training, all of their pages and not only the ones that are tested.
4. Publish the weights and the ONNX files together with the program that made the one from the other, and compare them.
5. Write the version, the run and what is not known here. The test fails until you do.
