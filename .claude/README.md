# ra-atr — Development Guide

## Quick Start

```bash
mise install  # Fetch bun, uv, prek and dagger, at the versions in mise.toml
make setup    # Install dependencies
make dev      # Start dev server at http://localhost:5173
make fmt      # Format the frontend in place
make quality  # Types, lint, format, unused code
make test     # Unit tests
make test-browser  # The tests in frontend/app/e2e: the built app used in four browsers
make mcp      # Build the MCP server as one file (on hold)
make deploy   # Build and deploy to HF Space
```

`make` takes these tools by itself. Put `mise exec --` before any other command that needs one, for example
`mise exec -- dagger call checks --source=.`: a tool on the `PATH` may have another version.

The toolchain is bun (the version in `frontend/package.json`), oxlint, rsvelte-fmt (oxfmt for everything that is
not `.svelte`), svelte-check, vitest and knip. `frontend/bun.lock` is the only lock file.

What is to be added, and why, is in [`BACKLOG.md`](../BACKLOG.md).

## Skills

`.claude/settings.json` declares the plugins this project uses and the marketplaces they come from;
`make claude-bootstrap` installs them. The Bun skills in `.claude/skills/` are copies, listed with their source commit
in `skills-lock.json`. To look at the app in a browser, or to write a test for one, use the `playwright-cli` skill.

How to work comes from `agent-skills`: before each piece of work, load the skill that fits it, such as
`agent-skills:test-driven-development`. Where a skill and this guide differ, this guide counts. Tasks go into
`BACKLOG.md`, each with its reason, not into a `tasks/` folder or a `SPEC.md`.

## Architecture

```
ra-atr/
├── frontend/             # bun workspace
│   ├── app/              # the SvelteKit 3 app
│   ├── packages/
│   │   ├── document/     # @ra-atr/document: a page with what was read on it, and the export formats
│   │   ├── mcp/          # @ra-atr/mcp: the MCP server that reads scans for an assistant, and its app for the chat
│   │   ├── reading/      # @ra-atr/reading: asking a server, understanding its answer, finding a scan's pages
│   │   └── page-viewer/  # @ra-atr/page-viewer: the WebGPU page viewer, from Riksarkivet's workbench
│   └── patches/          # patched dependencies
├── tools/                # scripts that make what the app ships: model exports, word positions, the sample page
├── space/                # HF Space deployment config
├── docs/                 # Documentation (zensical)
├── .dagger/              # CI/CD pipeline (Go)
├── .docker/              # Dockerfiles
└── .github/              # GitHub workflows
```

### Related Repos

| Repo | Purpose |
|------|---------|
| [lejonet-inference](https://github.com/carpelan/lejonet-inference) | GPU inference server (Ray Serve + ONNX Runtime) |
| [lejonet-search](https://github.com/carpelan/lejonet-search) | Search backend (FastAPI + LanceDB) |

### How a page is read

`library` holds the volumes and pages, `reading` is the queue, and `engine` is what reads: a model in the browser, or a
server that the person connected. An engine gives lines (regions, then lines, then their text) or blocks (the page
reader: the whole page at once). [The App](../docs/architecture/frontend.md) and
[The Models That Read](../docs/architecture/readers.md) explain it.

## Coding Guidelines

### Frontend (SvelteKit 3, Svelte 5)
- **Framework**: Svelte 5 with runes ($state, $derived, $effect); SvelteKit's options are in `vite.config.ts`
- **Imports**: `#lib/…` with the file's extension, for example `#lib/types.ts`
- **Components**: Riksarkivet's design system, `@ui-kit/core` (https://github.com/AI-Riksarkivet/ui). A component that
  knows nothing of this app goes to `lib/ui/`, and from there to the design system
- **Styling**: Tailwind CSS on the design system's tokens; no colour of our own, square corners
- **Look and behaviour**: as Riksarkivet's workbench, whose viewer this is. No text is written over a page's picture
- **State**: one class instance a module (`library`, `reading`, `engine`), in `*.svelte.ts`
- **Texts**: in `lib/i18n.svelte.ts`, English and Swedish; a text that lacks one of them does not compile
- **Copied code** (`lib/reader/`, parts of `packages/reading/`, `packages/page-viewer/`): read `PROVENANCE.md` in the
  first and the last before changing a line

### Git Conventions
- **Commits**: Conventional Commits (feat, fix, docs, refactor, test, chore)
- **No co-authored-by**: Don't add Claude references to commits

## Key Files

In `frontend/app/src/`:

- `lib/library/library.svelte.ts`: volumes and pages, and keeping them in the browser (`shelf.ts`)
- `lib/engine/engine.svelte.ts`: what reads, and how far its loading is; `engines.ts` has the list of models
- `lib/engine/reading.svelte.ts`: the queue of pages and regions to read
- `lib/worker-state.svelte.ts`: the line pipeline, in `worker-layout.ts`, `worker-detect.ts` and `worker-transcribe*.ts`, or
  on the GPU server (`lib/gpu-client.ts`)
- `lib/reader-state.svelte.ts`: the page reader; its model code is `lib/reader/`
- `lib/model-config.ts`: the line models, their files and sizes
- `lib/workspace/PageView.svelte`, `lib/workspace/Gallery.svelte`: the open page, and the volume's pages side by side
- `lib/start/`: the start page and the library
- `lib/shell/AppShell.svelte`: the frame round every page

In `frontend/packages/reading/src/`, which knows nothing of a browser window:

- `endpoint.ts`: a server with OpenAI's API as the page reader; `model-protocol.ts`: one with the workbench's protocol
- `finder.ts`: which pages a scan shows
- `archive.ts`: volumes and pictures of Riksarkivet's

The MCP server's modules are in [its own page](../frontend/packages/mcp/ARCHITECTURE.md). It is on hold.

## Common Tasks

### Add a new ONNX model
1. Upload `.onnx` file to `carpelan/htr-onnx-models` on HuggingFace
2. Add worker in `frontend/app/src/worker-*.ts`
3. Update `frontend/app/src/lib/worker-state.svelte.ts` with loading logic
4. Update `frontend/app/src/lib/model-config.ts` with URL

### Add a TrOCR text model
A new TrOCR model needs no worker: export it with `tools/export-trocr/export_trocr.py` and add a profile
in `frontend/app/src/lib/model-config.ts` (see `docs/development/adding-a-model.md`).

### Rebuild the MiniCPM-OCR pack
`tools/export-minicpm/export_minicpm.py` makes the browser pack and, with `--fixtures frontend/app/src/lib`, the
fixtures of `lib/minicpm/preprocess.test.ts` and `lib/tokenizer.test.ts` (see `docs/development/adding-a-model.md`).

### Deploy to HuggingFace Space
```bash
make deploy
```

This builds with the search backend switched off and uploads the static site to the Space.
