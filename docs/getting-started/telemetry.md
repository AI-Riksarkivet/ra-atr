# Telemetry

As it is delivered, ra-atr tells nobody anything. Whoever runs it for others can ask to be told how it does: how many
pages are read and how fast, which models start and which fail, and what errors come up. The app then sends this as
[OpenTelemetry](https://opentelemetry.io) to a collector of theirs. It tells each person so, and each can say no.

It never sends pictures, text, names of files, titles or codes of volumes, addresses, or what you ask a model.
[What is sent](#what-is-sent) lists everything it does send.

## Switch it on

=== "Container"

    ``` bash
    docker run -p 8080:80 \
      -e RA_ATR_OTEL_ENABLED=true \
      -e OTEL_EXPORTER_OTLP_ENDPOINT=http://collector:4318 \
      -e OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=production \
      ra-atr
    ```

    | Variable | |
    |---|---|
    | `RA_ATR_OTEL_ENABLED` | `true` switches it on. Nothing else does |
    | `OTEL_EXPORTER_OTLP_ENDPOINT` | The collector, over HTTP (usually port 4318, not gRPC's 4317) |
    | `OTEL_EXPORTER_OTLP_HEADERS` | What the collector asks for, such as a key: `name=value,name=value`. No browser ever sees it |
    | `OTEL_RESOURCE_ATTRIBUTES` | What to say with everything that is sent, such as `deployment.environment.name=production` |
    | `OTEL_SERVICE_NAME` | The app's name there, `ra-atr` by default. The dashboard looks for that one |
    | `RA_ATR_OTEL_ASK_FIRST` | `true`: nothing is sent before a person has said yes |

    The browsers send to the site that the app comes from, at `/otlp`, and its web server passes that on. So the
    collector can stay inside your network, and learns nothing about who sent it: cookies and addresses stay behind. The
    web server passes on 50 requests a second at most, of 1 MB at most.

    If a variable is wrong, the container's log says so in a line that begins with `telemetry:`, and the app runs without
    telemetry.

=== "Kubernetes"

    ``` yaml title="values.yaml"
    opentelemetry:
      enabled: true
      endpoint: "http://otel-collector:4318"
      resourceAttributes: "deployment.environment.name=production"
      askFirst: false
      headersSecret: ""
    ```

    These set the variables of the container. `headersSecret` names a secret with `OTEL_EXPORTER_OTLP_HEADERS` in it.

=== "Static site or desktop app"

    Write to `telemetry.json`, which lies beside the site's `index.html`:

    ``` json title="telemetry.json"
    {
      "endpoint": "https://collector.example.org",
      "resourceAttributes": "deployment.environment.name=production",
      "askFirst": false
    }
    ```

    Here the browsers send straight to the collector. So it has to answer over HTTPS wherever the app is used, and has to
    allow the app's address as an origin (`RA_ATR_ORIGIN` for [the collector below](#collect-it)). Anybody can read the
    file, so it is no place for a key.

    For a desktop app that you give to others, change `frontend/app/static/telemetry.json` before you
    [build it](desktop.md). Its origin is `tauri://localhost` on Linux and macOS, and `http://tauri.localhost` on Windows.

## What people see

At the first visit a notice says with which site usage data and errors are shared, and has a button to say no. It stays
until it is answered or closed. The same choice is in the settings and at the top of the log.

![A notice: The app shares usage data and errors with localhost. What the app does, how long it takes and what goes wrong. Never your pages, their text, the name of a file or an address. Below it a button: Do not share](../images/notice.webp){ width="424" height="190" loading=lazy }
/// caption
The notice of an app that sends to `localhost:8190`
///

A no holds at once, in every open window and at later visits. What was still waiting to be sent is dropped.

With `RA_ATR_OTEL_ASK_FIRST`, the notice asks instead, and nothing is sent before a yes. Whether you need that depends on
the rules you work under: ask whoever answers for data protection where you are.

## What is sent

### Work, as traces

Each of these is a trace of one span, from when the work began until it was done or had failed.

| Span | Attributes of its own |
|---|---|
| `read page`, `read region`, `read line` | `ra_atr.outcome`: `read`, `incomplete` (the model broke off), `nothing` (no text found), `stopped` (by the person) or `failed`. `ra_atr.line_count` |
| `start model` | The seconds of each step: `ra_atr.step.selfcheck`, `.download`, `.session`, `.warmup`. For a page reader also `ra_atr.model.pack`, and the seconds a page's picture takes: `ra_atr.model.image_time` |
| Both, on a graphics card | `ra_atr.screen.still_time`: the longest time in seconds for which the screen stood still, if it was half a second or more |
| `open archive volume` | `ra_atr.outcome`: `opened`, `none` (there is no such volume), or why the archive gave none |
| `open files` | `ra_atr.file_count`, `ra_atr.page_count` |
| `save volume`, `export pages` | `ra_atr.outcome`, `ra_atr.page_count`, `ra_atr.missing_page_count`. `ra_atr.export.format` |

Reading and starting also say which model (`ra_atr.engine`) and on what it ran (`ra_atr.device`: `card`, `processor` or
`server`). A server of the person's own is called `endpoint` or `server`, whatever its name.

Work that failed has the status `ERROR` and says why in `error.type`, in the app's own words where it knows the reason:
`memory`, `graphics`, `network`, `unreachable`, `busy`, `key` and so on. Otherwise that is the kind of the error.

### Events, as logs

| Event | Severity | When |
|---|---|---|
| `ra_atr.app.open` | info | The app was opened: one for each visit |
| `ra_atr.app.fault` | error | Something went wrong that the app was not prepared for |
| `ra_atr.app.part`, `ra_atr.app.page` | error | A part of the app could not be fetched, or a page of it not be shown |
| `ra_atr.app.break` | warning | The visit before was cut off while a model started or read. Mostly the browser had run out of memory |
| `ra_atr.engine.fail` | error or warning | What reads broke down. A warning if the cause was a server or the network |
| `ra_atr.engine.rest` | info | A model left the memory, as nothing had been read for ten minutes |
| `ra_atr.page.read` | warning | A page was not read, or only in part |
| `ra_atr.page.picture`, `ra_atr.page.words`, `ra_atr.scan.look` | warning | A page had no picture, the places of its words were not found, or a scan was not searched for pages |
| `ra_atr.archive.open`, `ra_atr.files.open` | info or warning | A volume or a file could not be opened. Info if there is no such volume, or, with the outcome `imported`, that transcriptions were put on pages |
| `ra_atr.volume.save`, `ra_atr.volume.export` | error | A volume could not be saved or exported |
| `ra_atr.shelf.read`, `ra_atr.shelf.keep`, `ra_atr.model.keep` | error or warning | The browser could not read or keep something |
| `ra_atr.copy.send` | warning | The search server did not take what was read |
| `ra_atr.worker.fault` | error | A part that works in the background ended |

An event that tells of an error has `exception.type`, `exception.message` and `exception.stacktrace`. Programs like to put
names into their messages. So everything from the first double quote on is cut off, and so is what a server written in
Python quotes of a request. Addresses and paths are replaced by `<address>` and `<file>`.

An error can come many times a second. After 20 warnings and errors in a minute the app leaves out the rest, and the next
one says how many those were (`ra_atr.left_out`).

### With everything

| Attribute | |
|---|---|
| `service.name`, `service.version` | `ra-atr` and its version |
| `vcs.ref.head.revision` | The commit it was built from |
| `ra_atr.runs_in` | `browser` or `desktop app` |
| `ra_atr.gpu.vendor`, `ra_atr.gpu.architecture` | The graphics card as the browser names it, such as `nvidia` and `blackwell`. `none` if the browser cannot compute on one |
| `user_agent.original` | The browser and the system, as it tells every site |
| `session.id` | Random, and new at each visit. It is not kept, so it says what belongs to one visit and not who came back |

A collector that browsers send to directly also sees their network addresses, as every web server does.

## The MCP server

[ra-atr's MCP server](mcp.md) takes the same variables, except `RA_ATR_OTEL_ASK_FIRST`: it has nobody to ask, since only
whoever runs it can switch it on. It sends straight to the collector, as `ra-atr-mcp`.

| Span | |
|---|---|
| `tools/call read_page` and so on | One for each call. If the client sends a trace context, the call belongs to the client's trace |
| `find scan`, `connect model server`, `find pages`, `get picture`, `read page` | The parts of a call. `read page` has the attributes that the app's has, and the model's name in `gen_ai.request.model` |

It also sends a metric of its own, `mcp.server.operation.duration`: how long calls take, by tool and by `error.type`. Leave
the tool `what_to_show` out when you work with it. An open reader asks with it for up to 25 seconds, over and over, whether
the assistant wants something shown, so a long call is no slow one.

It sends no logs, and never which scan was asked for, what was read, or the text of an error. Errors that it cannot explain
are in its own output. All others are told to the assistant.

The collector below takes all of this. The dashboard shows the app only.

## Collect it

`telemetry/` in the repository has what the other end needs:

- **`collector.yaml`** for the [OpenTelemetry Collector](https://opentelemetry.io/docs/collector/) (the `contrib`
  distribution, tried with 0.167.0). It passes everything on to `OTLP_BACKEND` and makes the metrics.
- **`dashboard.json`** for Grafana, with metrics from Prometheus and logs from Loki.

The app sends no metrics itself. Every visit is short and a sender of its own, so numbers that it kept would never add up.
The collector makes them from the traces of all visits:

| Metric | |
|---|---|
| `ra_atr.calls` (Prometheus: `ra_atr_calls_total`) | How often each kind of work was done |
| `ra_atr.duration` (`ra_atr_duration_seconds`) | How long it took, as a histogram |

Both are kept apart by span, status, `ra_atr.engine`, `ra_atr.device`, `ra_atr.outcome`, `ra_atr.runs_in`,
`ra_atr.gpu.vendor` and `error.type`, and by version and environment.

Two things to know when you change it:

- **Run one collector with this file.** Two would each measure a part.
- **Count visits and problems in the logs**, as the dashboard does. A counter that first appears with the value 1 has
  not increased as Prometheus sees it, so an alert on it would miss the first error.

## Try it

``` bash
make telemetry
```

This starts the app at <http://localhost:8080>, a collector, and Grafana with the dashboard at <http://localhost:3000>. It
needs Docker, and downloads about 1 GB the first time. Read a page, and it shows up within half a minute; the charts take
up to five.

![The dashboard: numbers of visits and pages, how long a page takes, which models were started, and what failed](../images/dashboard.webp){ width="1440" height="745" loading=lazy }
/// caption
The upper half of the dashboard after a quarter of an hour of trial visits. The pages that failed are from visits during which the model server was switched off
///

`make telemetry-check` starts the same, sends a visit through it and asks every panel of the dashboard for it. Run it after
changing a name anywhere.
