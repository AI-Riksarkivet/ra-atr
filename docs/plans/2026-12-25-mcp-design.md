# ra-atr in a chat: design

Date: 2026-12-25. What is built is described in [In a Chat](../getting-started/mcp.md) for whoever uses it, and in
[MCP Server](../architecture/mcp.md) for whoever changes it. What is left is a row named RA-… in
[BACKLOG.md](https://github.com/AI-Riksarkivet/ra-atr/blob/main/BACKLOG.md).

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
fits what was decided for the app ([no server of its own](2026-12-22-studio-design.md#no-server-of-its-own)): it can run
beside a chat on one's own computer, and nobody has to look after what people hand in. It rules out two things that MCP
offers: *tasks*, which a client asks about later, and a tool that reads a whole volume. An assistant that wants ten scans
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

| With | What |
|---|---|
| The [MCP Inspector](https://github.com/modelcontextprotocol/inspector) 2.20.0 | Tools, app, skill and event, in both generations of the protocol, over HTTP and as a program: its checks find no fault. The app read, turned pages, copied and saved in its frame, which is stricter than the specification |
| [`basic-host`](https://github.com/modelcontextprotocol/ext-apps/tree/main/examples/basic-host), the test chat of the project that defines apps | Read, pointed, marked in Swedish, opened by its entry points, full screen and back, a picture handed in, orders from a second program |
| A small chat of our own, with the official `AppBridge` | What a chat may do otherwise: narrow, dark, Swedish, its own colours and fonts, no calls allowed, a refused save, `_meta` left out |
| Swemotron-HTR on vLLM | An opening from 1688 took 2 to 4 seconds; 59 of its 561 words were marked as doubtful. A place in the open reader was shown within a tenth of a second, another scan after 2 to 4 seconds |
| Claude Code | It connects to the executable |

No real chat has shown the app yet.

## What is not known

- How the app behaves in Claude, VS Code and ChatGPT.
- How an assistant deals with `[?]` in practice, and whether it takes up the skill by itself.
- Whether the executable runs on macOS and Windows. Bun can build for both; nobody has tried.
