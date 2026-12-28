# ra-atr as a studio: design

Date: 2026-12-22. Decided with the owner on 2026-12-23. What is built is described in
[Frontend Architecture](../architecture/frontend.md); what is not is a row named RA-… in
[BACKLOG.md](https://github.com/AI-Riksarkivet/ra-atr/blob/main/BACKLOG.md), in the order it is worth doing.

## The problem

A person with a box of documents wants to read them, correct what was read, and take the text with them. ra-atr could
read a page, but not carry a person through a volume:

- Reading ended when the tab was closed, and what was read was gone with it. A volume of 500 pages at eight seconds a
  page is more than an hour.
- What one had done on one computer could not be taken to another, but as an export that nothing opens again.
- It ran what the browser can run. A person with a better graphics card elsewhere could use it only through one kind of
  server.

The aim: one place to read documents, with a graphics card behind it wherever that is: in the person's own computer
(WebGPU) or on a server they connect.

## What there is now

One browser app that keeps everything in the browser. It has the parts a studio is made of, and each is one module
(see [Frontend Architecture](../architecture/frontend.md)):

| Part | Module | What varies behind it |
|---|---|---|
| Volumes, pages, their text | `library` | — |
| The queue of what is to be read | `reading` | — |
| What reads | `engine` | models in the browser; a server with OpenAI's API; one that speaks the workbench's model protocol; this project's GPU server |
| A page and what was read on it, drawn | `@ra-atr/page-viewer` | WebGPU, or a 2D canvas |
| The text as a file | `@ra-atr/document` | nine formats |

The look and the way of working are those of Riksarkivet's workbench, whose viewer this is, so that a person who knows
one knows the other. Two things were decided with the owner after seeing it:

- **No sidebar.** The app has one kind of thing, a volume. The open volume's name in the top row opens a menu with the
  others.
- **One start page, which is the gallery of volumes.** The first visit finds a volume of examples there that are read
  already. Nothing on it advertises the app.

## No server of its own

**ra-atr stays a static app.** What a person opens, reads and corrects stays on their computer. One build runs as a site,
in the desktop app and as a static Hugging Face Space, which costs nothing and needs nobody to look after it.

The other way was designed and tried on 2026-12-22: a second build of the same sources as a server, with a queue in SQLite,
volumes on disk, and an interface for programs and assistants. It worked. Pages that were queued in a browser were read on
after that browser was closed, and after the server was stopped in the middle of a page. It was turned down because of
what comes with it: someone has to run it, with storage, backups, sign-in and the responsibility for what people upload;
it can be neither a static Space nor part of the desktop app; and every change has to hold in two builds.

What such a server would have given, a person gets in another way, or not here:

| With a server | Without one |
|---|---|
| A volume is read while nobody looks | Each page is kept as soon as it is read, the computer is kept awake meanwhile, and what is left is read at the next visit. On a connected server a page takes a second or two |
| The volume is there on every computer | It is saved as one file, with its pictures, text and corrections, and opened on the other computer |
| Several people work on one volume | Not here. Projects, reviewers and agreement are the workbench's |
| Other programs have pages read | An assistant asks the [MCP server](../../frontend/packages/mcp/DESIGN.md), which keeps nothing either. Others ask the model's server themselves, which speaks a public interface (see below). What was read here, they get as ALTO, PAGE XML, TEI or JSON |

Should this be taken up again, the places for it are there: `reading` would hand its wishes to the service, and `library`
would get a second shelf beside IndexedDB. The pages, the gallery, the viewer and the exports know of neither.

A deployment can already connect a search backend that keeps the text of archive volumes (`VITE_API_URL`). It is off in
the image, the Space and the desktop app.

## Model endpoints

The app speaks to three kinds of server, and finds out by itself which one answers: OpenAI's API (a page reader behind
vLLM), the workbench's model protocol (`POST /v1/proposals`), and this project's GPU server with calls of its own.

- The page readers keep **OpenAI's API**: vLLM speaks it, and it sends the text while it is written.
- The line models' server should speak the **workbench's protocol**, so that one deployment serves both projects and
  the calls of our own can go (D-7). vLLM cannot run layout detection, line detection or TrOCR; Ray Serve, which the
  protocol was made for, can. For a page of regions the protocol lacks an order, words, and text while it is written.
- The person types the address, and their browser asks it. Nothing of ours stands between, so the server has to let the
  app's address in (CORS), and a server in one's own network needs the browser's leave.

## On the computer

The desktop app is the static build in a window ([Tauri](https://v2.tauri.app)), for people whose documents may not go
into a browser tab, and later for folders that are read as files arrive (RA-178). It reads as the web version does, with
what the system's own web view can do. On Linux that is little: the web view there has no WebGPU, so the page readers need
a server, and the line models run on the processor (tried: 6 to 7 minutes for a page of 17 lines). WebKit has WebGPU from
macOS 26, and Windows' web view is Edge's engine; the app has not been tried on either.

## What is shared, and where it lives

| | Stays | Moves |
|---|---|---|
| Page viewer | | to a repository of its own that ra-atr and the workbench both take by a pinned commit, as they take the design system (D-3). All but six of its copied files are the workbench's unchanged |
| Export formats | | with it: the workbench and rask write no ALTO, PAGE or TEI today |
| Drop zone, step track | | to the design system, after its rules: stories, tests, a subpath each |
| The page reader's code | in the app, with its record of where it is from | when a second project runs it |
| Shell, gallery, text panel | in the app: they are made of its volumes and pages | |

## What it does not become

- A place that trains or hosts models. It asks them.
- An annotation tool. Correcting a line is here; projects, reviewers and agreement are the workbench's.
- A chat about documents. An assistant has pages read through the [MCP server](../../frontend/packages/mcp/DESIGN.md), in the program
  the person already uses.

## What is not known

- How a private Space behaves: its page is shown inside huggingface.co, where browsers may refuse the cookies that its
  files need.
- Whether the page readers run in the web views of macOS and Windows.
- How large a volume a browser keeps in practice. Chromium allows a site a share of the disk. WebKit's web view on Linux
  allows it 1 GB, but does not count the pictures: 3,000 scans (2.1 GB) were whole after a restart.
