# Getting Started

ra-atr opens scans, reads them and shows the text beside the picture. It reads with a model on your own computer, or on a
server that you connect.

``` mermaid
flowchart LR
  you([You]) --> app[The app]
  app --> here[A model on<br>your computer]
  app --> server[A model server<br>such as vLLM]
  app -.->|scans| archive[(Riksarkivet)]
```

The same app runs in three places. In all of them, volumes, text and models stay on the computer of whoever uses it.

| Where | What it is |
|---|---|
| [On a web server](#on-a-web-server-of-your-own) | A container that people open in their browser |
| [On Hugging Face](#in-a-space-of-your-own), or any host for static sites | The same site as files alone |
| [On the desktop](desktop.md) | The same site in a window of its own |

The rest of this page is about running it from the repository.

## Prerequisites

[mise](https://mise.jdx.dev/getting-started.html) fetches every tool at the version that `mise.toml` names. Without it,
install them yourself:

- [Bun](https://bun.sh/) 1.4 or later
- [prek](https://prek.j178.dev/) (optional): runs the git hooks in `prek.toml`
- [uv](https://docs.astral.sh/uv/) (optional): builds this documentation and runs the scripts in `tools/`

The desktop app needs Rust as well: see [Build it](desktop.md#build-it).

## Setup

```bash
git clone https://github.com/AI-Riksarkivet/ra-atr.git
cd ra-atr

# Fetch the tools, with mise
mise install

# Install dependencies
make setup

# Start development server
make dev
```

Open http://localhost:5173. What the app does, and its keys, are in [Using ra-atr](using.md).

![The start page. It asks "What do you want to read?", and has a field to drop pictures on and example pages to try](../images/start.webp){ width="1080" height="680" loading=lazy }
/// caption
The start page. The examples have been read already, so you can look around before you download a model
///

Models run in the browser, best on a graphics card. [On Your Graphics Card](webgpu.md) says which browsers can use one, and
what to do when yours does not.

## Optional Services

### A Server That Reads

A server with a graphics card can read instead of the browser. [A Server That Reads](server.md) sets one up with vLLM.
[Other Reading Models](other-models.md) tells what llama.cpp, Ollama and models of other makers can do.

### Search Backend

Searching the archive's catalogue, and saving text to a server, need a search backend at `localhost:8000`. Without one
the app leaves both out. See [Configuration](configuration.md#search-backend).

## On a Web Server of Your Own

A container serves the app on port 80. It is [published on Hugging Face](https://huggingface.co/containers/Gabriel/ra-atr),
for Intel, AMD and ARM processors, and needs no login:

```bash
docker run --read-only --tmpfs /tmp -p 8080:80 cr.hf.co/gabriel/ra-atr
```

The container runs without root's rights. With `--read-only --tmpfs /tmp` nothing can change its files either: all it
writes is a few small files in `/tmp`, which are gone when it stops.

Open http://localhost:8080. For others to use it, [put HTTPS before it](webgpu.md#if-you-run-the-site). If you want
to know how the app does for those who use it, switch on [telemetry](telemetry.md).

To build it yourself, from the repository:

```bash
docker build -f .docker/frontend.dockerfile -t ra-atr .
```

### In Kubernetes

`charts/` has a [Helm](https://helm.sh) chart, which takes that image:

```bash
helm install ra-atr charts/helm-ra-atr-v0.1.0
```

It then says how to open the app. It runs the container on a read-only disk. For others to use the app, set `ingress` in `values.yaml` to a host with a certificate.

The server only hands out files. It keeps nothing about anybody, so you can restart it, update it or run several of them at
any time.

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
| `make desktop` | Build the [desktop app](desktop.md) and its installer for this computer (needs Rust) |
| `make desktop-dev` | Start the desktop app on the dev server (needs Rust) |
| `make desktop-check` | Check the format of the desktop app's Rust code, lint it and test it (needs Rust) |
| `make desktop-trial` | Open, read and save with the desktop app on this computer, and say [what works](desktop.md#build-it) (needs Rust and uv) |
| `make desktop-icons` | Make the desktop app's icons from its drawing |
| `make deploy` | Build and deploy to Riksarkivet's public Space, or to [your own](#in-a-space-of-your-own) with `SPACE=you/ra-atr` |
| `make fmt` | Format the frontend in place |
| `make quality` | Check types, lint, format and unused code |
| `make test` | Run the unit tests |
| `make test-browser` | Build the app and use it [in the browsers](../development/contributing.md#tests-in-a-browser), as a person does |
| `make telemetry` | Start the app with a collector and Grafana ([Telemetry](telemetry.md#try-it), needs Docker) |
| `make telemetry-check` | The same, and check that what a visit sends arrives |
| `make docs-dev` | Serve documentation locally |
| `make docs-pictures` | Take the pictures in the documentation anew, from the app that `make dev` has started |
| `make claude-bootstrap` | Install the Claude Code plugins that `.claude/settings.json` declares |
