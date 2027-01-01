# ra-atr

[![CI](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/ci.yml/badge.svg)](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/ci.yml)
[![Docs](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/docs.yml/badge.svg)](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/docs.yml)
[![CodeQL](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/codeql.yml/badge.svg)](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/codeql.yml)
[![Scorecard](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/scorecard.yml/badge.svg)](https://github.com/AI-Riksarkivet/ra-atr/actions/workflows/scorecard.yml)

<!-- --8<-- [start:about] -->
ra-atr reads old documents. It turns pictures of handwriting, print and tables into text, in the browser or on a server
with a graphics card, and shows the text beside the page to be checked. It is made by Riksarkivet, the Swedish National
Archives.
<!-- --8<-- [end:about] -->

![A page of handwriting in ra-atr. Beside it stands its text, line by line, with how sure the model was of each](docs/images/page.webp)

**[Open ra-atr](https://riksarkivet-ra-atr.static.hf.space/)** in Chrome or Edge. Nothing has to be installed, and
[Your First Page](https://AI-Riksarkivet.github.io/ra-atr/start/first-page/) shows how it works in ten minutes.

## Documentation

- [Start here](https://AI-Riksarkivet.github.io/ra-atr/start/) — for everyone: what it does, your first page, your own pages, questions
- [Guide](https://AI-Riksarkivet.github.io/ra-atr/getting-started/using/) — each task on a page of its own
- [Run it yourself](https://AI-Riksarkivet.github.io/ra-atr/getting-started/) — on a web server, in a Space, on the [desktop](https://AI-Riksarkivet.github.io/ra-atr/getting-started/desktop/), and with [a server that reads](https://AI-Riksarkivet.github.io/ra-atr/getting-started/server/)
- [Architecture](https://AI-Riksarkivet.github.io/ra-atr/architecture/) and [Contributing](https://AI-Riksarkivet.github.io/ra-atr/development/contributing/) — for whoever works on the code

## Features

- **Reads in the browser** — the page never leaves the computer: on its graphics card (WebGPU), or on its processor (WebAssembly)
- **Or on your own server** — connect a server with a graphics card: [one that serves Swemotron-HTR or Nemotron](https://AI-Riksarkivet.github.io/ra-atr/getting-started/server/) or [another model that reads pictures](https://AI-Riksarkivet.github.io/ra-atr/getting-started/other-models/) behind OpenAI's API, as vLLM, llama.cpp and Ollama do, or one that speaks the [workbench's model protocol](https://github.com/AI-Riksarkivet/workbench/blob/main/docs/model-protocol.md)
- **Or with Claude** — with an API key of your own, for whoever has neither a graphics card nor a server; what leaves the computer and what a page costs is said first
- **Handwriting and print** — Swemotron-HTR for Swedish handwriting and old print, and Nemotron for typed pages and modern print, read a whole page at once, with headings and tables; line models where every line's place counts
- **Whole volumes** — pictures, PDFs, TIFFs, or a folder or ZIP file of them from the computer, a volume from Riksarkivet by its reference code or image ID, or one from another library by its IIIF manifest; a gallery of its pages shows what is read, and searches all of it; a search through all volumes puts the pages that fit best first; a volume saved as one file opens on another computer with its corrections
- **Openings become pages** — an opening is cut at its gutter, a page on its side is turned, and covers are left out, by itself or by hand
- **The text beside the page** — point at a line, a word or a table's cell, and see where it stands in the picture, or where the model looked; search, also for old spellings, filter by how sure the model was, correct, undo
- **Two texts side by side** — a page that is read again keeps its former text; the two stand beside each other, on the full screen too, with every difference marked and the handwriting above it, and each line can be taken from either
- **Regions that can be changed** — draw one, move it, resize it, read it again or remove it, on the page itself
- **Import** — transcriptions in PAGE XML, ALTO or plain text open with their pictures, a ZIP file from Transkribus too, or beside what a model has read, to compare
- **How much a model gets wrong** — measured on your own pages, against transcriptions that you import or pages that you have checked: wrong characters (CER) and words (WER), for the volume and for each page
- **Export** — Word, Excel, searchable PDF, plain text, Markdown, ALTO, PAGE, hOCR, TEI, CSV and JSON
- **For everyone** — a tour of the app in ten small steps, Swedish and English, light, dark and high contrast, everything by keyboard
- **As a desktop app** — with Tauri, for Windows, macOS and Linux:
  [download it](https://github.com/AI-Riksarkivet/ra-atr/releases/latest)

## Start it from the repository

[mise](https://mise.jdx.dev/) fetches the tools at the right versions. Without it, install [Bun](https://bun.sh/) 1.4 or
later. The desktop app needs [Rust](https://rustup.rs/) as well.

```bash
mise install
make setup   # Install dependencies
make dev     # Start the app at http://localhost:5173
```

It is built with SvelteKit 3 (Svelte 5), Tailwind CSS 4 and ONNX Runtime Web, and the desktop app with Tauri.

## Planned

What we intend to add, and why, is in [BACKLOG.md](https://github.com/AI-Riksarkivet/ra-atr/blob/main/BACKLOG.md).

## License

[Apache 2.0](https://github.com/AI-Riksarkivet/ra-atr/blob/main/LICENSE). Source from elsewhere is listed in [THIRD_PARTY.md](https://github.com/AI-Riksarkivet/ra-atr/blob/main/THIRD_PARTY.md).
