# MCP Server

`frontend/packages/mcp` (`@ra-atr/mcp`) reads scans for an assistant, over the
[Model Context Protocol](https://modelcontextprotocol.io). How it is used is in [the README](README.md), and
why it is as it is in [the design](DESIGN.md).

It runs on Bun, from its sources or as one executable, and is built on the official SDK (`@modelcontextprotocol/server`).
It speaks over its input and output with a client that started it, or over HTTP. Between two calls it keeps only which
readers are open in chats, in memory.

## A call

```mermaid
sequenceDiagram
  participant A as Assistant
  participant S as MCP server
  participant R as Picture server
  participant M as Model server
  A->>S: read_page { source: "A0065848_00010" }
  S->>R: a small copy of the scan
  Note over S: which pages it shows
  S->>R: each page's picture
  S->>M: each page, both at the same time
  M-->>S: the text, how sure, where
  S-->>A: the text, with [?] behind doubtful words
```

| File in `src/`    | What it does in a call                                              |
| ----------------- | ------------------------------------------------------------------- |
| `scans.ts`        | Finds out whose scan it is: Riksarkivet's, or a picture in a folder |
| `read.ts`         | Leads through the steps. `finder.ts` says which pages a scan shows  |
| `model-server.ts` | Asks the model server                                               |
| `reading.ts`      | Writes the text for the assistant                                   |
| `wire.ts`         | Packs the reading itself, for the app                               |

The assistant gets the text alone (`content`). What only the app needs, such as the places of the words, goes beside it in
`_meta`, and only to a client that shows apps or does not say. It is not in `structuredContent`, because some clients
hand their model that instead of the text.

An archive's scan is never downloaded whole: its picture server gives the small copy, and cuts and turns the pages.
Pictures from a folder and from a person's hands are worked on with `Bun.Image` (`pictures.ts`).

What can go wrong is said in words that an assistant can act on or pass on (`refusal.ts`). Only an error that nobody
foresaw is logged; the assistant is told that there was one.

| Tool             | Who calls it              |                                                                                   |
| ---------------- | ------------------------- | --------------------------------------------------------------------------------- |
| `read_page`      | the assistant, the app    | Reads a scan, or one side of it                                                   |
| `list_scans`     | the assistant             | Which scans a volume has, or which pictures the folders have                      |
| `open_reader`    | the assistant, the person | Opens the app with nothing in it                                                  |
| `show_in_reader` | the assistant             | Shows a place in a reader that is open, or changes what is drawn there            |
| `read_picture`   | the app                   | Reads a picture that was dropped or pasted into it                                |
| `page_picture`   | the app                   | Hands over a page's picture in pieces, if the chat keeps the app from fetching it |
| `what_to_show`   | the app                   | Asks what the assistant wants shown                                               |

A client that says what it can do, and does not name apps, gets the first two. So does every client if the server was built
without its app.

## The app

`view/` is a page in Svelte that is built into one HTML file (`dist/reader.html`), and is offered as
`ui://ra-atr/reader.html`. It uses the design system, `@ra-atr/page-viewer` and `@ra-atr/document`, as the app at large
does.

A chat shows it in a closed frame, and that sets rules which the big app does not have:

- **No workers.** The app is one file, and a worker would be a second one. The page viewer decodes pictures on the page's
  own thread, and finding each word on the page is cut into steps of about 30 ms, with the page drawn in between
  (`page-pictures.svelte.ts`).
- **No `blob:` or `data:` pictures.** Not every chat allows them. The page viewer takes the picture's bytes and draws them
  itself.
- **No fonts from the web.** It takes the chat's, and otherwise the system's.
- **No heights in `vh` in the flow of the chat.** The chat measures how high the app wants to be.
- **The chat may refuse** calls, downloads, the clipboard and the whole window. What it does not offer is not shown.

`view/chat.svelte.ts` is the only file that knows the chat; `view/session.svelte.ts` holds what is shown. What the person
clicks or marks is told to the chat's model with their next message (`telling.ts`, `choice.ts`).

`open_reader` takes no arguments and is declared as an _entry point_, so a chat can offer it to the person as a button. That
is a draft of the Apps extension; the project's own test chat has it.

### Showing something in an open reader

A chat passes no message from a server to an app. So the app asks:

```mermaid
sequenceDiagram
  participant A as Assistant
  participant S as MCP server
  participant R as Reader
  R->>S: what_to_show { names }
  Note over R,S: stays open for up to 25 s
  A->>S: show_in_reader { reader, line: 12 }
  S-->>R: the order
  Note over R: shows it (showing.ts)
  R->>S: what_to_show { shown }: what is shown,<br>and the question for the next order
  S-->>A: "Line 12 of … is in view: …"
```

- **The name.** The answer that opens a reader ends with a name for it, which nobody can guess. The assistant names it in
  `show_in_reader`. A reader has several names once it has read another scan by itself, and asks by all of them.
- **What is kept** (`open-readers.ts`): the names, the question that is open, and orders that have not been answered. A
  reader that has not asked for a minute is forgotten.
- **When nobody asks**, the assistant hears so after 10 seconds. A reader stops asking when it is out of sight for long.
- **It needs one server.** With several behind one address, the reader can ask another one than the assistant did.
  `RA_ATR_MCP_STEERING=false` takes both tools away.

## Skill, events, telemetry

- `skills/read-archive-pages/SKILL.md` tells an assistant how to work with a reading. The server hands it out through
  MCP's skills extension.
- `new-scans.ts` offers the event `scan.added` to clients that know MCP's events, by polling and by push: a picture has come
  into a folder and nobody writes to it any more. It reads that off the files' times, so it needs no memory of what it has
  told.
- `telemetry.ts` marks the parts of a call, and `exporting.ts` sends them, if whoever runs the server wants that: see
  [Telemetry](README.md#telemetry).

## Change it

```bash
cd frontend/packages/mcp
bun run build                    # The app for the chat
bun src/main.ts --help           # The server, from its sources
bun run check && bun run test
bun run compile                  # dist/ra-atr-mcp, the executable
```

Look at a change in the [MCP Inspector](https://github.com/modelcontextprotocol/inspector), which shows the app as a chat
does. These are its checks for a script:

```bash
npx @modelcontextprotocol/inspector --cli dist/ra-atr-mcp --method tools/list --strict
npx @modelcontextprotocol/inspector --cli dist/ra-atr-mcp --method skills/list --verify --require-digests
```
