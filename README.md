# ra-atr

[![CI](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/ci.yml/badge.svg)](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/ci.yml)
[![Docs](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/docs.yml/badge.svg)](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/docs.yml)
[![CodeQL](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/codeql.yml/badge.svg)](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/codeql.yml)
[![Scorecard](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/scorecard.yml/badge.svg)](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/scorecard.yml)

<!-- --8<-- [start:about] -->
Collaborative handwritten text recognition for historical documents from Sweden's National Archives (Riksarkivet). It
reads handwriting, print and tables, in the browser or on a server with a graphics card, and shows the text beside the page
to be checked.
<!-- --8<-- [end:about] -->

![A page of handwriting in ra-atr. Beside it stands its text, line by line, with how sure the model was of each](docs/images/page.webp)

<!-- --8<-- [start:more] -->
**Live demo**: https://huggingface.co/spaces/carpelan/lejonet

| Layer | Technology |
|-------|------------|
| Frontend | SvelteKit 3 (Svelte 5), Tailwind CSS 4, ONNX Runtime Web |
| Docs | Zensical |
| CI/CD | Dagger, Docker, GitHub Actions |

## Quick Start

```bash
make setup   # Install dependencies
make dev     # Start frontend dev server at http://localhost:5173
```

## Documentation

- [Using ra-atr](https://AI-Riksarkivet.github.io/ra-atr/getting-started/using/)
- [On your graphics card](https://AI-Riksarkivet.github.io/ra-atr/getting-started/webgpu/) — which browsers can use it, and what to do when yours does not
- [A server that reads](https://AI-Riksarkivet.github.io/ra-atr/getting-started/server/) — set one up with vLLM, or use [other reading models](https://AI-Riksarkivet.github.io/ra-atr/getting-started/other-models/) with llama.cpp or Ollama
- [In a chat](https://AI-Riksarkivet.github.io/ra-atr/getting-started/mcp/) and [on the desktop](https://AI-Riksarkivet.github.io/ra-atr/getting-started/desktop/)
- [Adding a model](https://AI-Riksarkivet.github.io/ra-atr/development/adding-a-model/)
- [Architecture](https://AI-Riksarkivet.github.io/ra-atr/architecture/)

## Features

- **Reads in the browser** — the page never leaves the computer: on its graphics card (WebGPU), or on its processor (WebAssembly)
- **Or on your own server** — connect a server with a graphics card: [one that serves Swemotron-HTR or Nemotron](https://AI-Riksarkivet.github.io/ra-atr/getting-started/server/) or [another model that reads pictures](https://AI-Riksarkivet.github.io/ra-atr/getting-started/other-models/) behind OpenAI's API, as vLLM, llama.cpp and Ollama do, or one that speaks the [workbench's model protocol](https://github.com/AI-Riksarkivet/workbench/blob/main/docs/model-protocol.md)
- **Handwriting and print** — Swemotron-HTR for Swedish handwriting and Nemotron for print read a whole page at once, with headings and tables; line models where every line's place counts
- **Whole volumes** — pictures, PDFs, TIFFs or a folder of them from the computer, or a volume from Riksarkivet by its reference code or image ID; a gallery of its pages shows what is read, and searches all of it; a volume saved as one file opens on another computer with its corrections
- **Openings become pages** — an opening is cut at its gutter, a page on its side is turned, and covers are left out, by itself or by hand
- **The text beside the page** — point at a line, a word or a table's cell, and see where it stands in the picture, or where the model looked; search, also for old spellings, filter by how sure the model was, correct, undo
- **Two texts side by side** — a page that is read again keeps its former text; the two stand beside each other, on the full screen too, with every difference marked and the handwriting above it, and each line can be taken from either
- **Regions that can be changed** — draw one, move it, resize it, read it again or remove it, on the page itself
- **Import** — transcriptions in PAGE XML, ALTO or plain text open with their pictures, a whole folder from Transkribus too, or beside what a model has read, to compare
- **How much a model gets wrong** — measured on your own pages, against transcriptions that you import or pages that you have checked: wrong characters (CER) and words (WER), for the volume and for each page
- **Export** — Word, Excel, searchable PDF, plain text, Markdown, ALTO, PAGE, hOCR, TEI, CSV and JSON
- **For everyone** — Swedish and English, light, dark and high contrast, everything by keyboard
- **As a desktop app** — with Tauri, for Windows, macOS and Linux
- **In a chat** — an [MCP server](https://AI-Riksarkivet.github.io/ra-atr/getting-started/mcp/) lets an assistant such as Claude read scans, and shows the page beside its text there

## HTR Pipeline

```
Layout Detection (RTMDet) → Line Detection (YOLO) → Transcription (TrOCR or MiniCPM-OCR)
```

The **page readers** are a second way to read: one model takes the whole page and writes its text block by block, each
block with a rectangle and a class. There are two: Swemotron-HTR for handwriting (`Gabriel/diffu-nemotron-parse-htr`) and
Nemotron for print (`nvidia/Nemotron-3.5-Parse`). They run in the browser on WebGPU or on a server, and give no line
positions. See
[Frontend Architecture](https://AI-Riksarkivet.github.io/ra-atr/architecture/frontend/#the-page-readers).

## Requirements

- [Bun](https://bun.sh/) 1.4+ — installs, builds and tests the frontend; `mise install` fetches it and the other tools
  ([mise](https://mise.jdx.dev/))
- [Rust](https://rustup.rs/) — for the desktop app only

## Planned

What we intend to add, and why, is in [BACKLOG.md](https://github.com/AI-Riksarkivet/ra-atr/blob/main/BACKLOG.md).

## License

[Apache 2.0](https://github.com/AI-Riksarkivet/ra-atr/blob/main/LICENSE). Source from elsewhere is listed in [THIRD_PARTY.md](https://github.com/AI-Riksarkivet/ra-atr/blob/main/THIRD_PARTY.md).
<!-- --8<-- [end:more] -->
