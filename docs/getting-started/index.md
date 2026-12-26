# Getting Started

## Prerequisites

- [Bun](https://bun.sh/) 1.4 or later
- [prek](https://prek.j178.dev/) (optional): runs the git hooks in `prek.toml`

## Setup

```bash
git clone https://github.com/AI-Riksarkivet/ra-atr.git
cd ra-atr

# Install dependencies
make setup

# Start development server
make dev
```

Open http://localhost:5173. What the app does, and its keys, are in [Using ra-atr](using.md).

Models run in the browser, best on a graphics card. [On Your Graphics Card](webgpu.md) says which browsers can use one, and
what to do when yours does not.

## Optional Services

### A Server That Reads

A server with a graphics card can read instead of the browser. [A Server That Reads](server.md) sets one up with vLLM.
[Other Reading Models](other-models.md) tells what llama.cpp, Ollama and models of other makers can do.

### In a Chat

An assistant such as Claude can have scans read, and show them in the chat. See [In a Chat](mcp.md).

### Search Backend

Searching the archive's catalogue, and saving text to a server, need a search backend at `localhost:8000`. Without one
the app leaves both out. See [Configuration](configuration.md#search-backend).

## In a Space of Your Own

ra-atr is a static site, so a static [Space](https://huggingface.co/docs/hub/spaces-sdks-static) on Hugging Face can hold
it, free of charge. A private Space is open to you and those you share it with. Create it with the
[`hf` command](https://huggingface.co/docs/huggingface_hub/guides/cli), and put the app there:

```bash
hf auth login
hf repos create you/ra-atr --type space --space-sdk static --private
make deploy SPACE=you/ra-atr
```

The models and the pages stay in your browser there too.

## Make Targets

| Target | Description |
|--------|-------------|
| `make setup` | Install the frontend's packages and, with prek, the git hooks |
| `make dev` | Start frontend dev server |
| `make build` | Production build |
| `make mcp` | Build the [MCP server](mcp.md) as one file |
| `make desktop` | Build the [desktop app](desktop.md) and its installer for this computer (needs Rust) |
| `make desktop-dev` | Start the desktop app on the dev server (needs Rust) |
| `make desktop-icons` | Make the desktop app's icons from its drawing |
| `make deploy` | Build and deploy to Riksarkivet's public Space, or to [your own](#in-a-space-of-your-own) with `SPACE=you/ra-atr` |
| `make fmt` | Format the frontend in place |
| `make quality` | Check types, lint, format and unused code |
| `make test` | Run tests |
| `make telemetry` | Start the app with a collector and Grafana ([Telemetry](telemetry.md#try-it), needs Docker) |
| `make telemetry-check` | The same, and check that what a visit sends arrives |
| `make docs-dev` | Serve documentation locally |
| `make claude-bootstrap` | Install the Claude Code plugins that `.claude/settings.json` declares |
