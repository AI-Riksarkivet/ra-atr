# ra-atr in a chat: design

Date: 2026-12-25. What is built is described in [the README](README.md) for whoever uses it, and in
[ARCHITECTURE.md](ARCHITECTURE.md) for whoever changes it. What is left stands [at the end](#what-is-left).

## The problem

People who work with an archive's documents do more and more of it with an assistant: they ask it to find a volume, to
sum up a case, to translate a letter. Riksarkivet's own MCP server, [ra-mcp](https://github.com/AI-Riksarkivet/ra-mcp),
finds volumes for it and hands over the text of those that have been transcribed. Most have not. And a person's own
photographs of documents are in no catalogue.

ra-atr can read both, but only in its own window. An assistant's user has to open the volume there, wait, export the
text, and hand it back to the assistant.

The aim: an assistant has a scan read when it needs its text, by the same models as in ra-atr, and the person can see the
page beside the text, so that they need not take the assistant's word for it.

## What it is

An MCP server with two tools for the assistant, `read_page` and `list_scans`, and an app that opens in the chat. One call
reads one scan. The server cuts the scan into its pages, has a model server read them, and answers with the text, in
which doubtful words are marked. In the app the person sees the page beside its text and points at what they ask about. A
third tool, `show_in_reader`, lets the assistant point too.

## Decisions

**It asks a model server and does not read by itself.** In the browser ra-atr computes on the graphics card through
WebGPU, which a program on the command line does not have. On four processor cores a page takes Swemotron-HTR about two
minutes, and 5 GB of memory. A person who has a card can run vLLM on it, and an archive has one server for all.

**It stores nothing.** No session, no queue of work: a call holds all it needs, and what was read is in the answer. So it
fits what was decided for the app ([no server of its own](../../../docs/plans/2026-12-22-studio-design.md#no-server-of-its-own)): it can run
beside a chat on one's own computer, and nobody has to look after what people hand in. It rules out two things that MCP
offers: _tasks_, which a client asks about later, and a tool that reads a whole volume. An assistant that wants ten scans
calls ten times, and sees after each whether it still needs the next.

**One exception: which readers are open.** An assistant that says "line 12" should be able to show line 12. The Apps
extension has no way from a server to an app that is open, so the app asks the server, over and over, whether there is
something to show. The project's own PDF example does the same. The server keeps the names of the open readers in memory
for as long as they ask, and nothing of what was read. The price is that this one tool needs a single server; with several
behind one address it is switched off, and reading works as before. The other way was to open a new reader for every place
that the assistant wants to show. It needs no memory, but fills the chat with copies of the same page.

**TypeScript, on the app's own packages.** `@ra-atr/reading` cuts scans, asks model servers and understands their
answers; `@ra-atr/document` writes the files. The server uses both as they are, so a page is read the same way in the
chat and in the app. The other way was a module in ra-mcp, which is in Python: everything in those two packages would
have to be written again, and kept in step. The two servers meet in the assistant instead: one finds, the other reads.

**The official SDK.** Of MCP's own SDKs, only the TypeScript one has all of what is used here: apps, skills and events.

**One file to install.** `bun build --compile` packs the server, its app, its skill and the runtime for the page finder
into one executable of 180 MB, which needs nothing but the system's C library. The other way is a command that fetches
packages when it starts, which needs Node.js or Bun, and a package published on npm.

**The model server's address and key never leave it.** Neither is in an answer, an error or the log. Whoever may use the
MCP server learns nothing about the network behind it.

**Folders only for a client on the same computer.** Over HTTP, `--folder` is refused: whoever reaches the address would
read the files of whoever started the server. An address of a picture is not taken from a caller either, since the server
would fetch it from inside the network. Only Riksarkivet's own servers are asked.

**What the model was unsure of is in the text.** An assistant quotes what it is given. `[?]` behind a word is something it
can pass on; a number beside each word it would drop. The app underlines the same words.

**The app's data goes in `_meta`, not in `structuredContent`.** MCP has `structuredContent` for data beside the text, and the
app needs the regions, the words' places and how sure the model was. But Claude Code 2.1 hands its model only
`structuredContent` where there is one, and drops the text
([anthropics/claude-code#79944](https://github.com/anthropics/claude-code/issues/79944)). `_meta` is for the program on the
other side, and no model is shown it. If a chat keeps `_meta` from the app, the app asks the server for the reading itself.

**Pictures take the shortest way that a chat allows.** The app asks Riksarkivet's picture server itself. Where the chat
forbids that, or the picture is from a folder, a tool hands it over in pieces. A picture that is dropped into the app goes
to the server as the argument of a call, made smaller first, because a call may hold 4 MB. MCP has a draft for handing
over files ([Files](https://github.com/modelcontextprotocol/experimental-ext-file-uploads)); on 25 December 2026 neither
its SDKs nor any chat had it.

## How it was tried

| With                                                                                                                                           | What                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The [MCP Inspector](https://github.com/modelcontextprotocol/inspector) 2.20.0                                                                  | Tools, app, skill and event, in both generations of the protocol, over HTTP and as a program: its checks find no fault. The app read, turned pages, copied and saved in its frame, which is stricter than the specification |
| [`basic-host`](https://github.com/modelcontextprotocol/ext-apps/tree/main/examples/basic-host), the test chat of the project that defines apps | Read, pointed, marked in Swedish, opened by its entry points, full screen and back, a picture handed in, orders from a second program                                                                                       |
| A small chat of our own, with the official `AppBridge`                                                                                         | What a chat may do otherwise: narrow, dark, Swedish, its own colours and fonts, no calls allowed, a refused save, `_meta` left out                                                                                          |
| Swemotron-HTR on vLLM                                                                                                                          | An opening from 1688 took 2 to 4 seconds; 59 of its 561 words were marked as doubtful. A place in the open reader was shown within a tenth of a second, another scan after 2 to 4 seconds                                   |
| Claude Code                                                                                                                                    | It connects to the executable                                                                                                                                                                                               |

No real chat has shown the app yet.

## What is not known

- How the app behaves in Claude, VS Code and ChatGPT.
- How an assistant deals with `[?]` in practice, and whether it takes up the skill by itself.
- Whether the executable runs on macOS and Windows. Bun can build for both; nobody has tried.

## What is left

Decided on 26 December 2026: nothing more is built here until ra-atr runs as a hosted app or API that an assistant can
reach. The server that is there stays as it is. These rows stood in the backlog until then.

|        | A person can                                                                            | Closes when                                                                                                                                                                                                                                                                                                                               | Waits for                                                    |
| ------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| RA-401 | see the page beside its text in the chat they use                                       | someone has opened a scan, dropped a picture and saved a file in Claude, in VS Code and in ChatGPT, and what did not work is put right or written down. So far only the MCP Inspector, the test chat of the project that defines apps, and a small chat of our own have shown the app                                                     | —                                                            |
| RA-402 | get the server without building it                                                      | a release has the executable for Linux, macOS and Windows, tried on each, a bundle that Claude Desktop installs by a double click, and the image                                                                                                                                                                                          | where people get it, below                                   |
| RA-403 | attach a picture to a message, and have it read                                         | the server takes files by MCP's Files extension, once the SDK and a chat have it. It is a draft; today a picture is dropped into the app                                                                                                                                                                                                  | the extension                                                |
| RA-405 | correct a word in the chat                                                              | a line that is changed there is what the assistant goes on with, and what is saved                                                                                                                                                                                                                                                        | —                                                            |
| RA-406 | have PDFs and TIFFs read                                                                | the pages of such files in a folder are listed and read as pictures are                                                                                                                                                                                                                                                                   | —                                                            |
| RA-407 | use a shared server that knows who may use it                                           | the server takes part in MCP's sign-in (OAuth) with an identity provider that is named to it. Today the web server before it has to ask                                                                                                                                                                                                   | —                                                            |
| RA-408 | run the server in the cluster                                                           | the chart has a deployment for it, off unless asked for, and the dashboard shows its calls. With more than one copy it sets `RA_ATR_MCP_STEERING=false`, as an open reader has to ask the server that the assistant asked                                                                                                                 | —                                                            |
| RA-409 | go on in ra-atr with what was read in the chat                                          | a button in the chat opens the scan in the app, with the text that is there already                                                                                                                                                                                                                                                       | —                                                            |
| RA-410 | have a scan read as it is, where it was cut wrongly                                     | the call and the app in the chat can ask for the whole scan                                                                                                                                                                                                                                                                               | —                                                            |
| RA-411 | find what they read in the chat's app when they open the conversation again             | the app hands the open page and the search to the chat to keep (`ui/set-view-state`), and shows them again; another scan than the one in the conversation is offered, not read unasked. It is a draft of the Apps extension that no chat is known to have, but the project's test chat does                                               | the draft                                                    |
| RA-412 | have the assistant show something in the reader where the server runs in several copies | the app offers `show_in_reader` to the chat itself, as the Apps extension lets it in a draft. Then no server has to know which readers are open. Until a chat can be asked whether it has this, the assistant would see the tool twice                                                                                                    | the draft                                                    |
| RA-413 | have the server with the desktop app                                                    | the installer brings it along, and the app shows what to paste into Claude Desktop, Claude Code and VS Code, with the model server that it is connected to. The assistant can list and read the volumes that are kept in the app, too, if the person allows it: today the server knows nothing of them. Tried on Linux, macOS and Windows | —                                                            |
| RA-414 | let an assistant in their browser work on the page that is open                         | the web app offers reading, search, showing a place and export as WebMCP tools, with whatever model the app reads with, so that nothing has to be installed. In December 2026 Opera and ChatGPT Desktop have it, and Chrome tries it out                                                                                                  | Chrome's release of the new interface (`window.toolManager`) |

Undecided is where people get the server without building it, and in whose name. The proposal: as files for each system
and as an image, from this repository's releases.
