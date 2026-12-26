# Architecture Overview

## What there is

``` mermaid
flowchart LR
  subgraph computer [A person's computer]
    local[Models in<br>the browser]
    app[Frontend]
    kept[(Volumes,<br>text, models)]
    app --> local
    app --- kept
  end
  app --> endpoint[Model server]
  app --> archive[(Riksarkivet's<br>pictures)]
  app -.-> backend[Search backend]
  mcp[MCP server] --> endpoint
  mcp --> archive
  assistant([An assistant]) --> mcp
```

The frontend alone is a complete app: it needs no server of ours, and keeps everything on the person's computer.

## Services

| Service | Technology | Port | Purpose |
|---------|-----------|------|---------|
| Frontend | SvelteKit 3 + ONNX Runtime Web | 5173 | The app, and the models that run in the browser |
| MCP server | TypeScript on Bun | 3001 | Reads scans for an assistant: see [MCP Server](mcp.md) (optional) |
| Backend | FastAPI + LanceDB | 8000 | Catalog search, transcription storage (optional) |
| Page reader's endpoint | Any server with OpenAI's API, such as vLLM, llama.cpp or Ollama | — | Models that read a whole page, on a server (optional) |
| Model endpoint | Any server that speaks the [workbench's model protocol](https://github.com/AI-Riksarkivet/workbench/blob/main/docs/model-protocol.md) | — | Any other model on a server, the line models among them (optional) |
| GPU Server | FastAPI + Ray Serve + ONNX Runtime | 8080 | The line models on a server, as this project had it before the protocol (optional) |
| Prometheus | prom/prometheus | 9090 | Metrics collection |
| Grafana | grafana/grafana | 3000 | Dashboards |

## Two Ways to Read a Page

``` mermaid
flowchart LR
  page([A page]) -->|line pipeline| regions[Its regions<br>RTMDet] --> lines[The lines<br>in each<br>YOLO] --> text[Text of<br>each line<br>TrOCR or<br>MiniCPM‑OCR]
  page -->|page reader| all[Its regions with their text<br>Swemotron‑HTR<br>or Nemotron]
```

The **line pipeline** finds the regions (RTMDet, 97 MB) and the lines in each (YOLO, 229 MB), and reads line by line, with
a TrOCR model (1.5 to 2.3 GB) or MiniCPM-OCR (2.2 GB). So the place of every line is known.

A **page reader** (1.4 GB) reads the whole page at once and gives it as blocks in reading order: each with a rectangle, a
class and its text. There are two: Swemotron-HTR for handwriting (`Gabriel/diffu-nemotron-parse-htr`), and Nemotron for
print and tables (`nvidia/Nemotron-3.5-Parse`), from which the first was trained.

Before either, two small networks look at the scan: an opening is cut into its two pages, and a page that lies on its side
is turned (see [From a scan to its pages](frontend.md#from-a-scan-to-its-pages)).

## Where a Page Is Read

### In the browser
ONNX Runtime Web runs the models in workers. The page never leaves the computer. The line models run on the processor
(WebAssembly), the page readers and MiniCPM-OCR on the graphics card (WebGPU). Where there is none, Swemotron-HTR runs on
the processor too, slowly. See [Frontend Architecture](frontend.md#how-a-page-is-read).

### On a server
A person connects a server with a graphics card, and the app finds out which of
[three kinds](../getting-started/server.md#other-kinds-of-server) answers there. The answer of a page reader is shown while the
server writes it. This project's own GPU server runs the line pipeline: Ray Serve gathers up to 8 lines a call, and three
deployments share the card: Layout (0.25), Lines (0.25), Transcription (0.5).

## Data Storage

### LanceDB Tables
- `archive_catalog` — 3.7M Riksarkivet volume records with FTS index
- `transcriptions` — User transcriptions with per-user isolation

### The browser
The open volumes with their text, the pictures from the computer, and the models: see
[What the browser keeps](frontend.md#what-the-browser-keeps). An archive volume's pictures are fetched when they are shown;
the last ten are held in memory.
