# Desktop App

The same app in a window of its own, built with [Tauri 2](https://v2.tauri.app/). It keeps volumes and models on the
computer as the browser does, saves exports through the computer's own dialog, and opens whole folders. The search
backend is left out of it.

![The desktop app on Linux: its start page in a window, and over it the window in which the system lets one choose files](../images/window.webp){ width="1080" height="717" }
/// caption
The desktop app on Linux. The system asks which files to open
///

It does not see what a browser on the same computer keeps. Bring those volumes over as files
([Take a volume along](using.md#take-a-volume-along)).

It sends no usage data to anybody, unless whoever built it for you has [switched that on](telemetry.md). Then it says so.
What went wrong is in [its own log](using.md#the-log).

## What works where

The app computes in the web view that the system brings, and so do its models. What that can do differs:

| System | Web view | State on 25 December 2026 |
|---|---|---|
| Linux | WebKitGTK | Built and tried in a container (Debian 12, WebKitGTK 2.50). It has no WebGPU, so Nemotron and MiniCPM-OCR need a server; the other models run on the processor. On 16 cores a page of 32 lines took 100 seconds with Swemotron-HTR and five and a half minutes with Swedish Lion 2024 |
| macOS | WebKit | Not tried. WebKit has WebGPU from macOS 26 |
| Windows | WebView2 | Not tried. WebView2 is Edge's engine |

### On Linux

A browser with WebGPU reads far faster there than the desktop app.

WebKitGTK leaves out the memory that threads share, for the sake of pages that lie beside strangers' pages. Models would
compute on one core, and the page above took Swemotron-HTR 351 seconds. In this window there are only the app's own pages,
so it turns that memory on (`JSC_useSharedArrayBuffer`, in `frontend/app/src-tauri/src/main.rs`).

A volume may be large. A folder of 3,000 scans (2.1 GB) was open after 9 seconds and copied after 30, and whole when the
app was killed then and started again. Until it is copied it takes as much of the computer's memory as it is large.

The models are files in `~/.local/share/se.riksarkivet.ra-atr/models`. Copied to the same place on another computer, they
are read there without a download, also where there is no internet.

A copied picture can be pasted, but not a file that was copied in the file manager. Drop that one on the window.

## Build it

Needs [Rust](https://rustup.rs/) and [Tauri's system packages](https://v2.tauri.app/start/prerequisites/), besides Bun.

```bash
make desktop       # The app and its installer for this computer
make desktop-dev   # The app on the development server
```

`make desktop` writes both to `frontend/app/src-tauri/target/release/`.

`.github/workflows/desktop.yml` builds installers for the three systems, by hand, for a tag, or when
`frontend/app/src-tauri` changes. They are not signed with a certificate: macOS and Windows warn the person who opens one.

## How it differs

- `frontend/app/src-tauri/` holds the window's settings (`tauri.conf.json`), the Rust that starts it and keeps the models'
  files on Linux (`src/`), and what the window may do (`capabilities/`): open and save where the person says in the
  computer's own dialogs, read what is dropped on it, print, and open a link in the browser.
- Files that are dropped are taken by the window, not by the page: WebKitGTK gives a page none since 2.50.3
  ([CVE-2025-13947](https://nvd.nist.gov/vuln/detail/CVE-2025-13947)).
- Files are chosen in the computer's own dialog, not in the web view's: WebKitGTK's hides files of a kind that the computer
  does not know, such as saved volumes.
- Closing the window while it reads or writes a file is asked about in the app's own words. A browser uses its own.
- `frontend/app/src/lib/computer.ts` holds what the window has to ask the computer for. Everything else is the site's.
- The window sends the headers for cross-origin isolation and a content security policy itself.
