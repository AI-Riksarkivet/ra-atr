# Desktop App

The same app in a window of its own, built with [Tauri 2](https://v2.tauri.app/). It keeps volumes and models on the
computer as the browser does, saves exports through the computer's own dialog, and opens whole folders. The search
backend is left out of it.

![The desktop app on Linux: its start page in a window, and over it the window in which the system lets one choose files](../images/window.webp){ width="1080" height="717" }
/// caption
The desktop app on Linux. The system asks which files to open
///

It does not see what a browser on the same computer keeps. Bring those volumes over as files
([Take a volume along](../guide/volumes.md#take-a-volume-along)).

It sends no usage data to anybody, unless whoever built it for you has [switched that on](telemetry.md). Then it says so.
What went wrong is in [its own log](../guide/trouble.md#the-log).

## Install it

[Download the newest version](https://github.com/AI-Riksarkivet/ra-atr/releases/latest){ .md-button .md-button--primary }

Take the file for your computer. The version stands in its name, too:

| System | File |
|---|---|
| Windows | `windows-setup.exe`, or `windows.msi` to install it for everybody on the computer |
| macOS 15.4 and newer | `macos.dmg`, one for all Macs |
| Ubuntu 22.04, Debian 12 and newer | `linux.deb` |
| Fedora | `linux.rpm` |
| Other Linux | `linux.AppImage`, which has to be allowed to run as a program first |

## Open it the first time

Windows and macOS do not know who made the app, for no certificate is on it yet. They warn you once.

=== "Windows"

    1. Open the file. A blue window says **Windows protected your PC**.
    2. Press **More info**.
    3. Press **Run anyway**.

    Windows 11 with
    [Smart App Control](https://learn.microsoft.com/windows/apps/develop/smart-app-control/overview) switched on does not
    let the app start at all.

=== "macOS"

    1. Open the file, and drag ra-atr to *Applications*.
    2. Open ra-atr. macOS says that it was **not opened**. Press **Done**, and not *Move to Trash*.
    3. Open *System Settings → Privacy & Security*, and scroll down to *Security*.
    4. Press **Open Anyway** beside ra-atr, and confirm it.

    [Apple's guide](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac) shows it,
    too.

On a computer that somebody else looks after, these steps may be switched off. Then ask them to install it.

## When there is a newer version

A notice tells you once, with the number of the version and a button that opens its page on GitHub. Afterwards you find it in
the help menu, the question mark at the top right. Take the file for your computer from that page and install it over the
version you have: your volumes and models stay. The app installs nothing by itself.

To know this, the app asks GitHub once a day which version is the newest. The question says nothing about you or your pages.
Like every site that you visit, GitHub sees the internet address of your computer. Without a network the app says nothing, and
asks later.

You can switch this off in the settings, under **Newer versions of the app**. In a browser ra-atr is always the newest version,
so the setting is not there.

## Take it away again

To leave nothing behind, first [remove everything](../guide/volumes.md#see-what-is-kept-and-remove-everything) in the app's
settings. What is left then has nothing of yours in it: whether the window filled the screen or where it stood, and a few
small files that the web view makes for itself.

A newer version is installed over the older one, and your volumes and models stay. When you only uninstall the
app, what happens to them depends on the system:

| System | Your volumes and models |
|---|---|
| Linux | They stay in `~/.local/share/se.riksarkivet.ra-atr`. Delete that folder to be rid of them |
| Windows, `.exe` | They stay, unless you tick the box for deleting the application's data in the uninstaller |
| macOS | They stay when the app goes to the Trash |

[Save what has to last as a file](../guide/volumes.md#take-a-volume-along) before you delete them. There is no other copy.

## What works where

The app computes in the web view that the system brings, and so do its models. What that can do differs:

| System | Web view | State on 27 December 2026 |
|---|---|---|
| Linux | WebKitGTK | Tried on Ubuntu 22.04 and, in containers, on Debian 12 and Ubuntu 24.04. It has no WebGPU, so Nemotron and MiniCPM-OCR need a server; the other models run on the processor. On 16 cores a page of 32 lines took 100 seconds with Swemotron-HTR and five and a half minutes with Swedish Lion 2024 |
| macOS | WebKit, which has WebGPU from macOS 26 | Tried on macOS 26 without a graphics card, where Swemotron-HTR reads on the processor. Not tried with one |
| Windows | WebView2, which is Edge's engine | Tried on Windows Server 2025 without a graphics card, where Swemotron-HTR reads on the processor. Not tried with one |

On each of the three [a trial](#build-it) opens a folder with pictures, a TIFF and a PDF, reads a page with a server and
one without, saves a file, and closes the app. It runs on computers of GitHub's with four cores. In three runs
Swemotron-HTR took between 81 and 146 seconds there for a page with three lines.

### On Linux

A browser with WebGPU reads far faster there than the desktop app.

WebKitGTK leaves out the memory that threads share, for the sake of pages that lie beside strangers' pages. Models would
compute on one core, and the page above took Swemotron-HTR 351 seconds. In this window there are only the app's own pages,
so it turns that memory on (`JSC_useSharedArrayBuffer`, in `frontend/app/src-tauri/src/main.rs`). In the same place it turns
off the scroll bars that lie over what they scroll (`GTK_OVERLAY_SCROLLING`): they took the presses that were for the
buttons at the edge.

A folder may be larger than the computer's memory: the app reads its files one after the other while it copies them.
3,000 scans (2.1 GB) were open after 5 seconds and copied after 42, and the app took 1.8 GB of memory at most. 12,000
scans (8.5 GB) went the same way with 4 GB of memory. What was copied is there when the app is started again, even if it
was killed.

While Swemotron-HTR reads, the app takes about 5 GB of memory.

The models are files in `~/.local/share/se.riksarkivet.ra-atr/models`. Copied to the same place on another computer, they
are read there without a download, also where there is no internet.

A copied picture can be pasted, but not a file that was copied in the file manager. Drop that one on the window.

A press on [the notification of a reading that is done](../guide/read.md#long-readings) brings the window to the front with X11.
With Wayland, which Ubuntu and Fedora use, the window stays where it is, and the desktop only says that it is ready.

??? note "The window stays white or flickers"

    This happens with some graphics drivers, most often NVIDIA's. Start the app with one of these, the first that helps:

    ```bash
    __NV_DISABLE_EXPLICIT_SYNC=1 ra-atr
    WEBKIT_DISABLE_DMABUF_RENDERER=1 ra-atr
    WEBKIT_DISABLE_COMPOSITING_MODE=1 ra-atr
    ```

    The first costs no speed, and the last does without the graphics card. Tauri's page
    [Linux Graphics Issues](https://v2.tauri.app/develop/debug/linux-graphics/) has more on them.

??? note "On Debian 12 the window starts over while a page is read"

    Without a graphics card, as in a virtual machine, Debian 12 draws with Mesa 22.3, and
    [a fault in it](https://gitlab.freedesktop.org/mesa/mesa/-/merge_requests/24414) can end the page. The app opens it
    again with your volumes, but the reading has to be started again. It happened in 3 of 21 readings, and in none of 24
    after the app was started like this:

    ```bash
    WEBKIT_SKIA_ENABLE_CPU_RENDERING=1 ra-atr
    ```

    Ubuntu 22.04 and newer have a version of Mesa without this fault.

### On a Mac

- The app may ask a server that has no certificate, as `http://192.168.1.20:8000`. macOS asks you first whether the app
  may reach other computers in your network.
- Models compute on several cores, as on Linux: `Info.plist` turns on the memory that threads share. It does when the app
  is opened as an app, and not when its program is started in a terminal.
- **Quit** in the menu bar and ++cmd+q++ ask before something is lost. **Quit** in the Dock and logging out do not
  ([Tauri's issue](https://github.com/tauri-apps/tauri/issues/9198)).

## The window

There is one window: if you start the app a second time, the open one comes to the front.

It opens where you left it and as large. On Linux it only remembers whether it filled the screen, because of
[a fault in Tauri](https://github.com/tauri-apps/plugins-workspace/issues/3553).

All [keys](../guide/keys.md) work in it, and these besides. On a Mac, ++cmd++ takes the place of ++ctrl++:

| Key | |
| --- | --- |
| ++ctrl+plus++ ++ctrl+minus++ ++ctrl+0++ | Everything larger, smaller, as usual |
| ++ctrl+f++ | Search, as ++slash++ does |
| ++ctrl+p++ | Print the page |

Closing the window asks first if something would be lost. If the app has stopped answering, close it again after two
seconds, and it goes.

The app's icon shows how far a long reading is, in the taskbar on Windows and in the Dock on a Mac. On Linux it depends
on the desktop.

## Build it

Needs [Rust](https://rustup.rs/) 1.94 or newer and
[Tauri's system packages](https://v2.tauri.app/start/prerequisites/), besides Bun.

```bash
make desktop         # The app and its installer for this computer
make desktop-dev     # The app on the development server
make desktop-check   # Format, lint and tests of its Rust code
make desktop-trial   # Open, read and save with the app, and say what works
```

`make desktop` writes both to `frontend/app/src-tauri/target/release/`.

`make desktop-trial` needs [uv](https://docs.astral.sh/uv/) besides. It builds the app once more, with a server in it that
drives the window, and leaves a picture of each step and `report.md` in `frontend/app/src-tauri/target/trial/`. With
`ARGS=--read` a model reads a page on this computer, too, which it downloads first (1.4 GB). The volumes in a desktop app
that you use are left alone.

`.github/workflows/desktop.yml` builds the installers for the three systems, installs each and starts it, and runs the
trial on each system. It does so by hand, for a tag, and when the desktop app's own files change.

## How it differs

- `frontend/app/src-tauri/` holds the window's settings (`tauri.conf.json`), what macOS is told besides (`Info.plist`), the
  Rust that opens and closes the window and keeps the models' files on Linux (`src/`), and what the page may ask of the
  computer (`capabilities/`): open and save where the person says in the computer's own dialogs, show in its
  folder what it has just saved, read what is dropped on the window and a saved volume that is double-clicked, print, show everything larger, show a notification,
  show on the app's icon how far it is, close, and open a link in the browser.
- Files that are dropped are taken by the window, not by the page: WebKitGTK gives a page none since 2.50.3
  ([CVE-2025-13947](https://nvd.nist.gov/vuln/detail/CVE-2025-13947)).
- Files are chosen in the computer's own dialog, not in the web view's: WebKitGTK's hides files of a kind that the computer
  does not know, such as saved volumes.
- A double click on a saved volume opens it. The installers for Windows and macOS and the packages for Linux tell the system
  what such a file is; the AppImage installs nothing, so there the file is opened from within the app. The page is given
  files that end with `.ra-atr` and no others (`frontend/app/src-tauri/src/opening.rs`).
- The page may read what the person has chosen, dropped or double-clicked, and change none of it. It may put a text
  (`.txt` or `.xml`) beside such a scan, for [scans that are read as they come](../guide/read.md#scans-as-they-come), and
  never over a file that is there. The program lists a
  folder and reads its files beside the window's own work, so that a slow network drive does not hold the window up
  (`frontend/app/src-tauri/src/files.rs`).
- A file that is saved over another takes its place only when all of it is on the disk. If the disk is full or the
  computer goes off, the former one is still there (`frontend/app/src-tauri/src/saving.rs`).
- The window shows nobody's pages but the app's. A link to another site opens in the browser.
- Closing the window while it reads or writes a file is asked about in the app's own words. A browser uses its own.
- A model computes in several threads. On Windows these never get their script from the app's own files
  ([Tauri's issue](https://github.com/tauri-apps/tauri/issues/15755)), so there the runtime is handed it as a blob
  (`frontend/app/src/lib/ort-build.ts`).
- The list of models says so if the computer has little memory. Chrome and Edge tell a page how much there is, but WebKit
  does not, so on Linux and macOS the app asks the system (`frontend/app/src-tauri/src/memory.rs`).
- If the page's process ends, as when a model needs more memory than the computer has, the page is loaded again on Linux
  and macOS, with everything that was kept. If it ends twice within ten seconds, the app on Linux says so instead. On
  Windows nothing loads it again yet: close the window, twice if need be, and start the app anew.
- `frontend/app/src/lib/computer.ts` holds what the window has to ask the computer for, `notify.ts` its notifications, and
  `desktop-window.ts` what a person knows from the browser and a web view does not have. Everything else is the site's.
- The window sends the headers for cross-origin isolation and a content security policy itself.
