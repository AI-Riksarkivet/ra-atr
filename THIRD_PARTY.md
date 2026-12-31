# Third-party source in ra-atr

Source from elsewhere that is copied into this repository. What ra-atr depends on is in the package files; the
build writes the licence texts of what it takes from there, and this list, to `licences/bundled.txt` in the site. The models'
licences are in [Configuration](docs/getting-started/configuration.md#source-models-and-licences).

## Riksarkivet's workbench

`frontend/packages/page-viewer` and `frontend/patches` hold files of the workbench
(https://github.com/AI-Riksarkivet/workbench), under the Apache License 2.0 as this repository. Which files, and what is
changed in them, is in [the package's record](frontend/packages/page-viewer/PROVENANCE.md).

`frontend/packages/reading/src/model-protocol-openapi.json` is its `docs/model-protocol-openapi.json` at commit
`38358526d3780f6ff619269a507ab3dc954c9515`, unchanged: the schema of a model endpoint. The tests check what the app
sends and takes against it.

## The page readers

Swemotron-HTR and Nemotron, as the app calls them.

**Code.** `frontend/app/src/lib/reader`, `frontend/packages/reading/src` and `frontend/app/static/selfcheck` hold files
of the model author's demo. Which files, what is changed in them, and by whose word they are published here is in
[the record](frontend/app/src/lib/reader/PROVENANCE.md).

**Graphs.** Three folders hold ONNX graphs made from published models. A graph says how a model computes; the weights are
not in it (but for a few hundred values), and the app downloads them from the repositories named here.

| Here | Made from | With |
|---|---|---|
| `frontend/app/static/decoders/` | The decoder graphs of [Gabriel/diffu-nemotron-parse-htr](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr), revision `d69f2d73dcf1a79c286910c00cc9df56a6e428d0` | `tools/reader-decoder` |
| `frontend/app/static/nemotron-parse/` | The graphs of that same revision, over the weights of [nvidia/Nemotron-3.5-Parse](https://huggingface.co/nvidia/Nemotron-3.5-Parse), revision `c06ae3d0360b0c7ad02dd2c8ca678eb8d379f423`, and of its conversion [XDcobra/Nemotron-3.5-Parse-ONNX](https://huggingface.co/XDcobra/Nemotron-3.5-Parse-ONNX), revision `eea0b570d3536f8097c244fd25f7fadbd34ed0c5` | `tools/original-reader` |
| `frontend/app/static/encoders/` | The vision encoders of these two, each cut into four graphs | `tools/reader-encoder` |

All three are under the OpenMDW License Agreement, version 1.1, copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. It
asks that a copy of it stays with every part that is passed on: that copy is
[`frontend/app/static/licences/OpenMDW-1.1.txt`](frontend/app/static/licences/OpenMDW-1.1.txt), so that a built site
carries it too. The models' tokenizer is not copied here; it is under the MIT License.

## Page preparation

`frontend/packages/reading/graphs/` holds the graphs of the two networks of
[Gabriel/diffu-htr-page-prep](https://huggingface.co/Gabriel/diffu-htr-page-prep), revision
`66b411ae7aacdb28b6ac6057605c2a51c933533e`: which pages lie on a scan, and which way up a page is. `tools/page-prep` makes
them after the repository's own Python code. The weights are not in them; the app downloads those from there. Both are
under the Apache License 2.0, as this repository. The third graph there, `empty.onnx`, is ra-atr's own.

[Gabriel/gliner2.5-swe-historical-ner-onnx](https://huggingface.co/Gabriel/gliner2.5-swe-historical-ner-onnx),
revision `68676b7d49e8b82231fa28e9aacdc8784b7dd3cc`, Apache License 2.0: which words name a person, a place, a date or
another kind that is asked for. It was trained from fastino/gliner2.5-multi-v1 (Apache License 2.0) on SWENER-1800 (CC BY 4.0,
Språkbanken, Uppsala University and Riksarkivet), SUC 3.0 (CC BY 4.0, KBLab), charters tagged by Pontus Henningsson from
Riksarkivet's SDHK (CC BY 4.0), older Swedish texts of Riksarkivet's (MIT), and transcribed handwritten records
of Riksarkivet, Stockholm City Archives and the National Archives of Finland, whose names Gemma 4 31B (Apache License 2.0)
marked.

[Xenova/multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small), revision
`761b726dd34fb83930e26aab4e9ac3899aa1fa78`: what a passage or a question is about. It is
[intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) (MIT) as an ONNX graph with 8-bit
weights.

[Gabriel/sv-embed-saga-v2-onnx](https://huggingface.co/Gabriel/sv-embed-saga-v2-onnx), revision
`077169763ae4ca1c2d1307d0c0de210a40e5e7f6`: the same, on computers with a graphics card. It is
[naiss-se/sv-embed-saga-v2](https://huggingface.co/naiss-se/sv-embed-saga-v2) (Apache License 2.0) as an ONNX graph with
4-bit weights.

## Schemas

`frontend/packages/document/schemas` holds the published schemas of ALTO and PAGE and a part of TEI's, which the
tests check the exports against. Their sources and licences are in [the folder's list](frontend/packages/document/schemas/README.md).

## Example pictures

`frontend/app/static/examples` holds six pages to try the app on, and a small copy of each. They were scaled down and
saved anew for the web, but for the letter from 1882, which is as it was. `examples.json` beside them says what each is.

| File | What it is | Terms |
|---|---|---|
| `letter-1882.jpg` | A letter from Monmouth. In this repository from its beginning, and an example of Riksarkivet's [htrflow_app](https://github.com/AI-Riksarkivet/htrflow_app) (`451511_1512_01.jpg`) | As this repository, Apache 2.0 |
| `police-reports-1874.jpg` | Riksarkivet, Göteborgs poliskammare före 1900, Detektiva polisens rapportböcker, SE/GLA/12703/A II/6 (1874), picture `30002027_00008` | Public domain |
| `moving-certificate-1773.jpg` | Riksarkivet, Kroppa kyrkoarkiv, Bilagor till flyttningslängderna t.o.m. 1967, SE/VA/13291/H II/1 (1772–1829), picture `A0062408_00006` | Public domain |
| `royal-letter.jpg` | Riksarkivet, Kungliga arkiv, Utgångna skrivelser, SE/RA/710003/02/002/a/K 74 (1592–1625, u.å.), picture `A0073477_00025` | Public domain |
| `ivan-the-terrible.jpg` | Riksarkivet, Skoklostersamlingen, SE/RA/720795/I/01/001/In quarto/E 9010 (N:o 112), picture `R0003364_00005` | Public domain |
| `norwegian-letter.jpg` | A page of NorHand v3, Dataset for Handwritten Text Recognition in Norwegian, by Yngvil Beyer and Per Erik Solberg, Nasjonalbiblioteket, https://doi.org/10.5281/zenodo.10255840 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

"Public domain" is what the archive's own manifest of the volume says (Public Domain Mark 1.0).

## Baby UI

Seven components are adapted from Baby UI's Svelte registry (https://baby-ui.nexonauts.com, source
https://github.com/kanakkholwal/baby-ui, fetched from https://baby-ui.pages.dev/svelte/r/ on 22, 23 and 30 December 2026).
Copyright 2026 Baby UI contributors, licensed under the Apache License, Version 2.0, whose text is in
[LICENSE](LICENSE). All of them take the design system's tokens in place of their own.

| Here | From Baby UI | Changes |
|---|---|---|
| `frontend/app/src/lib/ui/drop-zone/` | `file-upload` (`file-upload.svelte`, `file-upload-dropzone.svelte`, `core.ts`) | Only the zone, without the list of files, their progress and their previews. A folder can be dropped or chosen, a picture pasted; files of another kind are handed back to the caller rather than listed |
| `frontend/app/src/lib/ui/step-track/` | `download-card` (`download-card-steps.svelte`) | Only the row of steps, as a component of its own with the current step as a prop; where it is narrow, only the current step keeps its words |
| `frontend/app/src/lib/ui/tree/` | `file-tree`, by way of `@ui-kit/core/file-tree` | The caller draws the rows, with controls in them. The arrow keys choose, a folder's row stays at the top while its rows pass, and rows can be wider than the list |
| `frontend/packages/page-viewer/src/look/ColourPicker.svelte` | `color-picker` | Only the palette with its hue. Swatches as radio buttons and a field for the colour's code beside it; own colours can be kept; no opacity |
| `frontend/app/src/lib/ui/joined.ts` | `button-group` | Only its classes, for controls of any kind in one row |
| `frontend/app/src/lib/ui/panes/` | `resizable` | Sizes in pixels rather than shares, remembered by name, for panes beside each other or stacked; a divider that says its size and its limits, and is moved, shut and opened with the keyboard |
| `frontend/app/src/lib/ui/WaitButton.svelte` | `button` (`button.svelte`) | Only its two faces that turn into each other while it waits, round `@ui-kit/core/button` and with that one's spinner |

## Bun skills

`.claude/skills` holds copies of skills from https://github.com/jarle/bun-skills, listed with their commit in
[`skills-lock.json`](skills-lock.json), under the MIT License:

```text
MIT License

Copyright (c) 2026 Jarle Mathiesen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
