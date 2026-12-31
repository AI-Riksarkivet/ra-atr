# Architecture

What ra-atr is made of, and why it is made that way. [The App](frontend.md) and [The Models That Read](readers.md) go into
detail.

## What there is

``` mermaid
flowchart LR
  subgraph computer [A person's computer]
    app[The app]
    local[Models in<br>the browser]
    kept[(Volumes,<br>text, models)]
    app --> local
    app --- kept
  end
  app -.->|if one is connected| endpoint[A model server]
  app -->|scans, if asked for| archive[(Riksarkivet and other libraries)]
```

The app is complete by itself. It is a set of static files that runs from any web server, in the
[desktop app](../getting-started/desktop.md) and in a static Space on Hugging Face, and keeps everything on the computer of
whoever uses it. What it can use besides:

| | What it is |
|---|---|
| [A model server](../getting-started/server.md) | Reads instead of the browser. One with OpenAI's API, such as vLLM, llama.cpp or Ollama, or one that speaks the [workbench's model protocol](https://github.com/AI-Riksarkivet/workbench/blob/main/docs/model-protocol.md) |
| [This project's GPU server](../getting-started/server.md#this-projects-gpu-server) | The line models on a server, as they were run before that protocol |
| [A search backend](../getting-started/configuration.md#search-backend) | Searches the archive's catalogue. The image, the desktop app and the Space are built without it |

The code of the last two is not in this repository.

## No server of its own

What a person opens, reads and corrects stays on their computer. That is a decision, not something left undone. A second
build with a server was designed and tried in December 2026, with a queue, volumes on its disk and an interface for other
programs. It worked, and was turned down for what comes with it: somebody has to run it, with storage, backups, sign-in and
the responsibility for what people upload. It can be neither a static Space nor part of the desktop app. And every change
has to hold in two builds.

What such a server would have given, a person gets in another way, or not here:

| With a server | Without one |
|---|---|
| A volume is read while nobody looks | Each page is kept as soon as it is read, the computer is kept awake meanwhile, and what is left is read at the next visit |
| The volume is there on every computer | It is saved as one file, with its pictures, text and corrections, and opened on the other computer |
| Several people work on one volume | One after the other, with that file. Projects, reviewers and agreement are the business of Riksarkivet's [workbench](https://github.com/AI-Riksarkivet/workbench) |
| Other programs have pages read | They ask the model's server themselves, which speaks a public interface. What was read here they get as ALTO, PAGE XML, TEI or JSON |

If this is taken up again, the places for it are there: the [queue](frontend.md#how-a-page-is-read) would hand its wishes to
the service, and the library would get a second place to keep volumes in.

Nor is ra-atr to become

- **a place that trains or hosts models.** It asks them;
- **an annotation tool.** Correcting a text is here, organising who does it is not;
- **a chat about documents.**

## Two ways to read a page

``` mermaid
flowchart LR
  page([A page]) -->|line models| regions[Its regions<br>RTMDet] --> lines[Its lines,<br>put into them<br>YOLO] --> text[Text of<br>each line<br>TrOCR or<br>MiniCPM‑OCR]
  page -->|page reader| all[Its regions with their text<br>Swemotron‑HTR<br>or Nemotron]
```

- **A page reader** reads the whole page at once and gives it as regions in the order of reading, each with a rectangle, a
  kind and its text. It understands headings and tables, but does not say where each line stands.
- **The line models** work one after the other: one finds the regions, one every line of the page, and one reads line by line. So
  the place of every line is known.

Both run in the browser or on a server. In the browser the page readers and MiniCPM-OCR use the graphics card (WebGPU), and
the other line models the processor (WebAssembly). Where there is no graphics card, Swemotron-HTR runs on the processor too,
slowly. [Configuration](../getting-started/configuration.md#model-configuration) lists all models with their licences.
