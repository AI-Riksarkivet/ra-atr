# Architecture Overview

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

The **line pipeline** finds the regions, the lines in each, and reads line by line:

```
1. Layout Detection (RTMDet, 97MB)
   Input: page image → Output: text region bounding boxes

2. Line Detection (YOLO, 229MB)
   Input: region crop → Output: line bounding boxes

3. Transcription (TrOCR, 1.5–2.3GB by model, or MiniCPM-OCR, 2.2GB)
   Input: line crop → Output: text + confidence
```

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
