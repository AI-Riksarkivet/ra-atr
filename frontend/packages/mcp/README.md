# ra-atr in a chat (MCP)

> [!NOTE]
> **On hold since 26 December 2026.** This is a trial beside the app: it is in neither the website nor the desktop app,
> and nothing is published from it. It works and its tests run with all others, but nothing more is built for it until
> ra-atr runs as a hosted app or an API that an assistant can reach ([BACKLOG.md](../../../BACKLOG.md#not-planned)).

An AI assistant can read scans with this program. You write "Transcribe A0065848_00010", and it gets the text of the page.
In a chat that can show it, the page also opens there, beside its text.

This goes through the [Model Context Protocol](https://modelcontextprotocol.io) (MCP), the way in which assistants such as
Claude, VS Code and ChatGPT use other programs. The program is one file that needs nothing installed, and it stores
nothing. [How it is built](ARCHITECTURE.md) and [why it is as it is](DESIGN.md) stand beside this page.

![A chat with a letter and its text beside each other. Line 10 is marked in both, and below it stands: Line 10 goes with your next message](chat.webp)

_The reader in a chat, here the test chat of the project that defines such apps. Line 10 was clicked, so the assistant
gets it with the next message._

It does not see the volumes that you have open in the app.

It needs a model server, as it does not read by itself: [a server that reads](../../../docs/getting-started/server.md), such
as vLLM with one of the page readers, or one that speaks the workbench's model protocol.

## Build it

There is no download yet, so build it from the repository.

**One file**

```bash
make setup mcp
```

This makes `frontend/packages/mcp/dist/ra-atr-mcp` for the system it is run on. Put it anywhere.

**Container**

```bash
docker build -f .docker/mcp.dockerfile -t ra-atr-mcp .
```

## Connect an assistant on your computer

The assistant starts the server by itself and ends it again. It only has to know where the file is, and where the model
server is.

**Claude Code**

```bash
claude mcp add ra-atr -e RA_ATR_MODEL_SERVER=http://localhost:8000 -- /path/to/ra-atr-mcp --folder ~/scans
```

**Others**

Most assistants take the same block:

```json
{
	"mcpServers": {
		"ra-atr": {
			"command": "/path/to/ra-atr-mcp",
			"args": ["--folder", "/home/me/scans"],
			"env": { "RA_ATR_MODEL_SERVER": "http://localhost:8000" }
		}
	}
}
```

| Assistant      | Where it goes                                                                             |
| -------------- | ----------------------------------------------------------------------------------------- |
| Claude Desktop | Settings › Developer › Edit Config                                                        |
| VS Code        | `~/.copilot/mcp-config.json`. Add `"type": "stdio"` and `"tools": ["*"]` beside `command` |
| Cursor         | `~/.cursor/mcp.json`                                                                      |

**With the container**

```json
{
	"mcpServers": {
		"ra-atr": {
			"command": "docker",
			"args": [
				"run",
				"--rm",
				"-i",
				"-v",
				"/home/me/scans:/scans:ro",
				"-e",
				"RA_ATR_MODEL_SERVER=http://gpu.example.org:8000",
				"ra-atr-mcp",
				"--folder",
				"/scans"
			]
		}
	}
}
```

Inside a container, `localhost` is the container. Give the model server's name on the network.

`--folder` lets the assistant read the pictures in that folder (JPEG, PNG, WebP), and nothing outside of it. It can be
given several times. Without it, the assistant reads Riksarkivet's scans and the pictures that you drop into the chat.

| Variable              |                                                                                                                                                     |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RA_ATR_MODEL_SERVER` | The model server's address                                                                                                                          |
| `RA_ATR_MODEL_KEY`    | Its API key, if it wants one                                                                                                                        |
| `RA_ATR_MODEL`        | The model's name there, if it has several. Otherwise it takes Swemotron-HTR or Nemotron if it finds one, and else one whose name says that it reads |
| `RA_ATR_MODEL_PROMPT` | What the model is asked, if the usual prompt does not suit [one of other makers](../../../docs/getting-started/other-models.md#change-the-prompt)   |

`ra-atr-mcp --help` lists the rest.

## What you can ask

| You write                                                        | What happens                                                                                                                                             |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Transcribe A0065848_00010"                                      | The scan is fetched from Riksarkivet, cut into its left and right page, and read                                                                         |
| "What do scans 10 to 12 of SE/KrA/0082/I/1 say about the rider?" | The assistant reads one after the other, and answers from what it has read                                                                               |
| "Where does it say anything about the kettledrums?"              | The assistant answers from the text. If the page is open in the chat, it can mark the words there and go to them                                         |
| "Is a Nils Hummerhielm named on scan 16?"                        | The assistant looks for the name. It is found in old spellings too, and in similar ones that the model may have misread, if the assistant asks for those |
| "Show me line 12 of the right page"                              | The open page goes there                                                                                                                                 |
| "I want to show you a page"                                      | The reader opens in the chat, and you drop or paste a picture there. A picture that you attach to the message does not reach the server                  |
| "Which scans are in my folder? Read the first two"               | It lists the folders' pictures, and reads those                                                                                                          |
| "Tell me when a new scan comes in"                               | An assistant that knows MCP's events, such as Claude Code, hears of each new picture in the folders                                                      |

A scan of two pages takes 2 to 4 seconds on a server with one large graphics card, and one of dense tables about 8.

It does not search the archive. Connect [Riksarkivet's own MCP server](https://github.com/AI-Riksarkivet/ra-mcp) beside it
for that: one finds the volume, the other reads it.

**What the model was unsure of** is marked. In the assistant's text, `[?]` stands behind every word that the model was
less than 70 % sure of. A word without it can be wrong too, names and figures above all.

**How to work with a reading** comes with the server, as a [skill](https://agentskills.io) that Claude and VS Code can
load. It has them keep the marks in a quotation, name the volume and the page, and say what is missing.

## The reader in the chat

Claude, Claude Desktop, VS Code, ChatGPT and [others](https://modelcontextprotocol.io/extensions/client-matrix) can show
an app in the chat. The reader is one: it has the page beside its text, with doubtful words underlined and how sure the
model was of each line.

- **Point at a word or a line**, and the same place lights up on the page. The wheel zooms, dragging moves the page.
- **Click to ask about it.** Under the text it then says "Line 10 goes with your next message": the assistant gets the
  text of that place and a picture of it. Text that you mark goes along in the same way. The cross takes it back.
- **Search the text.** The search is [the same as in the app](../../../docs/getting-started/using.md#search-the-text): `kvarn` finds _qwarn_ too,
  `Nils | Erik` looks for both, and `Nils~` takes in similar words.
- **Choose what is drawn over the page, and in which colour:** its regions, lines or words, or where the model looked.
  What there is to choose from depends on the model server.
- **Turn to the scan before or after**, or drop another picture. The page stays until the next one is read.
- **Copy the text, or save it** in one of the [twelve formats](../../../docs/getting-started/using.md#export), if the chat lets an app save files.

**The assistant can use the open reader too.** Ask it to show you something: it can mark words and go to them, go to a
line or a region, turn to the other page or another scan, and change what is drawn and in which colour. A line in the
reader says that it was the assistant.

> [!NOTE]
> **Not yet seen in those chats.** So far the reader has been tried on Linux, in the
> [MCP Inspector](https://github.com/modelcontextprotocol/inspector), in the
> [test chat](https://github.com/modelcontextprotocol/ext-apps/tree/main/examples/basic-host) of the project that
> defines such apps, and in a small one of our own.

An assistant that shows no apps, such as Claude Code, gets everything as text.

## For several people

The server can also listen on the network, and all use one address:

```bash
docker run -p 3001:3001 \
  -e RA_ATR_MODEL_SERVER=http://gpu.example.org:8000 \
  -e RA_ATR_MCP_HOSTS=mcp.example.org \
  ra-atr-mcp
```

- **The address** to give an assistant is `https://mcp.example.org/mcp`. Put a web server with HTTPS before it.
- **`RA_ATR_MCP_HOSTS`** names the hosts it is reached by. It refuses requests for any other name, and from the pages of
  other sites.
- **It asks nobody who they are.** Whoever reaches it can use your model server. Let the web server before it ask, or keep
  it inside your network.
- **It reads no folders** here, only the archive's scans and what people drop into the chat.
- **One server is enough for many people.** It holds in memory which readers are open, so that an assistant can show
  something in them. If you run several behind one address, set `RA_ATR_MCP_STEERING=false`: a reader may otherwise ask
  another server than the assistant did. Everything else works with any number of them.
- **`/healthz`** says whether it is up.
- **[Telemetry](#telemetry)** tells you how much it is used, how long it takes and what fails, if you
  switch it on.

## Telemetry

The server can send traces and one metric to a collector. It takes the variables of
[the app's telemetry](../../../docs/getting-started/telemetry.md), except `RA_ATR_OTEL_ASK_FIRST`: it has nobody to ask,
since only whoever runs it can switch it on. It sends straight to the collector, as `ra-atr-mcp`.

| Span                                                                          |                                                                                                                        |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `tools/call read_page` and so on                                              | One for each call. If the client sends a trace context, the call belongs to the client's trace                         |
| `find scan`, `connect model server`, `find pages`, `get picture`, `read page` | The parts of a call. `read page` has the attributes that the app's has, and the model's name in `gen_ai.request.model` |

It also sends a metric of its own, `mcp.server.operation.duration`: how long calls take, by tool and by `error.type`. Leave
the tool `what_to_show` out when you work with it. An open reader asks with it for up to 25 seconds, over and over, whether
the assistant wants something shown, so a long call is no slow one.

It sends no logs, and never which scan was asked for, what was read, or the text of an error. Errors that it cannot explain
are in its own output. All others are told to the assistant.

The collector in `telemetry/` takes all of this. The dashboard there shows the app only.

## What goes where

| What                                                               | Goes to                                                              |
| ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| The picture of a page                                              | The model server that you named                                      |
| The text, and how sure the model was                               | The assistant, and so whoever runs it                                |
| What you click or mark in the reader, with a picture of that place | The assistant too, with your next message                            |
| Which scans are read                                               | Riksarkivet, whose servers have them                                 |
| A download of 7 MB when the first scan is read                     | huggingface.co has the two networks that cut openings and turn pages |

The server writes no file. Its output has the errors that it cannot explain, and nothing else.

## When it does not work

| It says                                            | Look at                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| "There is no model server to read with"            | `RA_ATR_MODEL_SERVER` is not set where the assistant starts the server                                  |
| "The model server does not answer"                 | `curl http://localhost:8000/v1/models` from the same computer or container                              |
| "The model server wants a key"                     | `RA_ATR_MODEL_KEY`                                                                                      |
| "The model server has no model …"                  | `RA_ATR_MODEL`. The message lists the names there are                                                   |
| "The archive's catalogue does not answer just now" | The catalogue is only asked for reference codes. An image ID works without it                           |
| "The scan was read as it is, uncut"                | huggingface.co could not be reached, or the server's output says why                                    |
| Only text, and no page in the chat                 | The assistant shows no apps. Or the server was built without its app: then its log says so at the start |
| "No reader of that name answers"                   | The reader was closed, or has been out of sight for long. Scroll to it, or have the scan read again     |
| `403` over HTTP                                    | The name in the address is missing in `RA_ATR_MCP_HOSTS`                                                |

To see what the server answers, without an assistant, use the
[MCP Inspector](https://github.com/modelcontextprotocol/inspector):

```bash
npx @modelcontextprotocol/inspector -e RA_ATR_MODEL_SERVER=http://localhost:8000 /path/to/ra-atr-mcp
```
