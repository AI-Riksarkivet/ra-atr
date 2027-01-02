# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow==13.0.0"]
# ///
"""Tries the desktop app on the computer that it runs on: opens, reads and saves with it, and says what works.

    make desktop-trial                                    # builds the app for the trial, and tries it
    uv run tools/desktop-trial/trial.py --read            # with a page that a model reads here, a download of 1.4 GB

The app for the trial has a server in it that drives its window (`trial` in `src-tauri/Cargo.toml`), as there is no other
way to do that on a Mac. It is the same app apart from this, under another name (`trial.conf.json`): the volumes in an app
that somebody uses on this computer are left alone. Its files lie in `ra-atr trial` in the person's own folder, and where it
asks for a file in the computer's dialog, the trial gives the answer. Afterwards all of it is removed.

`.github/workflows/desktop.yml` runs it on a Mac, on Windows and on Linux, and keeps its pictures and `report.md`.
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import zipfile
from collections.abc import Callable
from difflib import SequenceMatcher
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

from PIL import Image, ImageGrab

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "frontend/app/src-tauri/trial.conf.json"
BUILT = ROOT / "frontend/app/src-tauri/target/release"
OUT = BUILT.parent / "trial"
# On a Mac the program in its bundle: what a Mac is told of the app (`Info.plist`) lies beside it there.
PROGRAMS = {"win32": "ra-atr.exe", "darwin": "bundle/macos/ra-atr.app/Contents/MacOS/ra-atr"}
EXAMPLES = ROOT / "frontend/app/static/examples"
TYPED = ROOT / "tools/docs-pictures/typed/letter-1882.txt"

# What the trial may open and save in: the app that is built for it lets the page into it (`src-tauri/src/window.rs`). With a space in its name.
FOLDER = Path.home() / "ra-atr trial"
DRIVER_PORT = 4445
SERVER_PORT = 8123

# So long a download of 1.4 GB and a page may take, where only the processor reads.
READ_WITHIN = 20 * 60

READER = "swemotron-htr"
FROM_THE_SERVER = ["Read by the server of the trial", "åäö, and a second line"]


class Failed(Exception):
    """A step did not come to what it should."""


class NoAnswer(Failed):
    """The driver had none. WebKitGTK now and then gives a script's result away while its window is asked to close."""


class App:
    """The app's window, through the W3C WebDriver server in it."""

    def __init__(self, program: Path, log: Path, file: Path | None = None) -> None:
        self.program = program
        self.begun = time.monotonic()
        self.process = start(program, log, {"TAURI_WEBDRIVER_PORT": str(DRIVER_PORT)}, file)
        try:
            until(self._is_up, 60, "the app's window")
        except Failed:
            self.kill()
            raise
        self.at = f"/session/{self._ask('POST', '/session', {'capabilities': {}})['sessionId']}"
        self.allow(60)

    def allow(self, seconds: int) -> None:
        """How long a script may take before the driver gives it up."""
        self._ask("POST", f"{self.at}/timeouts", {"script": seconds * 1000})

    def _is_up(self) -> bool:
        if self.process.poll() is not None:
            raise Failed(f"the app has ended by itself, with {self.process.returncode}")
        try:
            return bool(self._ask("GET", "/status").get("ready"))
        except OSError:
            return False

    def _ask(self, method: str, path: str, body: object = None) -> Any:
        request = urllib.request.Request(
            f"http://127.0.0.1:{DRIVER_PORT}{path}",
            data=None if body is None else json.dumps(body).encode(),
            method=method,
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=90) as answer:
                return json.load(answer)["value"]
        except urllib.error.HTTPError as error:
            raise NoAnswer(f"{method} {path.rsplit('/', 1)[-1]}: {error.read().decode()[:400]}") from error

    def js(self, body: str, *given: object) -> Any:
        """What an async function with this body gives back in the page."""
        said = self._ask(
            "POST",
            f"{self.at}/execute/async",
            {
                "script": "const done = arguments[arguments.length - 1];"
                f"(async (...given) => {{ {body} }})(...[...arguments].slice(0, -1))"
                ".then((value) => done({ value: value ?? null }), (error) => done({ error: `${error}` }));",
                "args": given,
            },
        )
        if "error" in said:
            raise Failed(f"{said['error']} in: {body[:120]}")
        return said["value"]

    def wait(self, selector: str, seconds: float = 20) -> None:
        until(lambda: self.js("return !!document.querySelector(given[0])", selector), seconds, selector)

    def click(self, selector: str, seconds: float = 20) -> None:
        """As a person does: once it is there and can be pressed."""
        self.wait(f"{selector}:not(:disabled)", seconds)
        found = self._ask("POST", f"{self.at}/element", {"using": "css selector", "value": selector})
        self._ask("POST", f"{self.at}/element/{next(iter(found.values()))}/click", {})

    def type(self, selector: str, text: str) -> None:
        self.wait(selector)
        found = self._ask("POST", f"{self.at}/element", {"using": "css selector", "value": selector})
        self._ask("POST", f"{self.at}/element/{next(iter(found.values()))}/value", {"text": text})

    def answer(self, dialogs: dict[str, str]) -> None:
        """What the computer's dialogs give from now on, until the page is loaded anew: `open` or `save`, and a path."""
        self.js(
            """globalThis.answers = given[0];
            if (globalThis.askedReally) return;
            globalThis.askedReally = globalThis.fetch;
            globalThis.fetch = (asked, how) => {
                const what = decodeURIComponent(asked?.url ?? asked);
                // The app names the file itself, and takes a whole path for the person's answer when it is tried.
                if (what.endsWith('save_begin') && 'save' in answers)
                    return askedReally(asked, { ...how, body: JSON.stringify({ name: answers.save }) });
                const name = /plugin:dialog\\|(\\w+)$/.exec(what)?.[1];
                return name in answers
                    ? Promise.resolve(Response.json(answers[name], { headers: { 'Tauri-Response': 'ok' } }))
                    : askedReally(asked, how);
            };""",
            dialogs,
        )

    def picture(self) -> Image.Image:
        shot = base64.b64decode(self._ask("GET", f"{self.at}/screenshot"))
        return Image.open(io.BytesIO(shot)).convert("RGB")

    def press_close(self) -> None:
        """As with the window's own button, so that the app may ask first."""
        try:
            self._ask("DELETE", f"{self.at}/window")
        except (Failed, OSError):
            pass  # The window is still there, or the server has ended with it before it could answer.

    def close(self) -> None:
        """It has to end by itself."""
        self.press_close()
        try:
            code = self.process.wait(20)
        except subprocess.TimeoutExpired:
            self.kill()
            raise Failed("the app still runs 20 seconds after its window was closed") from None
        if code != 0:
            raise Failed(f"the app ended with {code}")

    def kill(self) -> None:
        if sys.platform == "darwin":
            # By its place on the disk: somebody's own ra-atr may be open, too.
            subprocess.run(["pkill", "-f", self.program], check=False)
        self.process.kill()


def start(program: Path, log: Path, variables: dict[str, str], file: Path | None = None) -> subprocess.Popen[bytes]:
    """Starts the app, and gives what ends with it. On a Mac as from the Finder: only then does `Info.plist` count.

    With a `file` as the system does it when that is double-clicked: a Mac gives it to the app that runs.
    """
    log.touch()
    if sys.platform == "darwin":
        given = [part for name, value in variables.items() for part in ("--env", f"{name}={value}")]
        app = program.parents[2]
        opened = ["-a", app, file] if file else ["-n", app]
        return subprocess.Popen(["open", "-W", *given, "--stdout", log, "--stderr", log, *opened])
    with log.open("ab") as said:
        return subprocess.Popen(
            [program, *([file] if file else [])], env={**os.environ, **variables}, stdout=said, stderr=said
        )


def end_the_page(app: int) -> None:
    """Ends the process that this app has for its page, and nobody else's."""
    if sys.platform == "win32":
        name = keeps()[0].name
        find = (
            "Get-CimInstance Win32_Process -Filter \"Name = 'msedgewebview2.exe'\" | "
            f"Where-Object {{ $_.CommandLine -like '*--type=renderer*' -and $_.CommandLine -like '*{name}*' }} | "
            "ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
        )
        subprocess.run(["powershell", "-NoProfile", "-Command", find], check=True)
    else:
        subprocess.run(["pkill", "-KILL", "-P", str(app), "WebKitWebProces"], check=True)


def keeps() -> list[Path]:
    """The folders of the app for the trial, which go by its identifier."""
    name = json.loads(CONFIG.read_text(encoding="utf-8"))["identifier"]
    if sys.platform == "win32":
        return [Path(os.environ[place], name) for place in ("LOCALAPPDATA", "APPDATA")]
    if sys.platform == "darwin":
        return [Path.home() / "Library" / place / name for place in ("WebKit", "Caches", "Application Support")]
    return [Path.home() / place / name for place in (".local/share", ".config", ".cache")]


def forget() -> None:
    """Nothing of a trial is there for the next one. What cannot be removed yet, as an open file on Windows, is then."""
    for folder in (FOLDER, *keeps()):
        shutil.rmtree(folder, ignore_errors=True)


def until(holds: Callable[[], object], seconds: float, what: str) -> None:
    """Asks for as long, also where the driver had no answer the first time."""
    end = time.monotonic() + seconds
    trouble = ""
    while True:
        try:
            if holds():
                return
        except NoAnswer as error:
            trouble = f", and {error}"
        if time.monotonic() > end:
            raise Failed(f"not there after {seconds:.0f} seconds: {what}{trouble}")
        time.sleep(0.25)


def scans() -> Path:
    """A folder as people have them: several kinds of files, letters beyond English, and pages out of order."""
    folder = FOLDER / "Äldre akter 1874–1882"
    folder.mkdir(parents=True)
    letter, report, certificate = (
        Image.open(EXAMPLES / f"{name}.jpg").convert("RGB")
        for name in ("letter-1882", "police-reports-1874", "moving-certificate-1773")
    )
    shutil.copy(EXAMPLES / "letter-1882.jpg", folder / "sida 2.jpg")
    # The letter's first lines on a page of their own: soon read, also by a processor alone.
    first = Image.new("RGB", (800, 1000), letter.getpixel((700, 120)))
    first.paste(letter.crop((0, 180, 1511, 900)).resize((800, 381)), (0, 60))
    first.save(folder / "sida 1.png")
    left, right = (report.crop((half, 0, half + report.width // 2, report.height)) for half in (0, report.width // 2))
    left.save(folder / "sida 10 – räkenskaper.tif", save_all=True, append_images=[right], compression="tiff_lzw")
    certificate.save(folder / "sida 11.pdf", save_all=True, append_images=[letter])
    (folder / "sida 2.txt").write_text("En avskrift som redan fanns\n", encoding="utf-8")
    return folder


class Server(BaseHTTPRequestHandler):
    """A server that reads, as vLLM answers: always the same two lines, in pieces."""

    between_pieces = 0.05
    before_the_first = 0.0

    def _head(self, status: int, kind: str) -> None:
        self.send_response(status)
        for name in ("Origin", "Headers", "Methods"):
            self.send_header(f"Access-Control-Allow-{name}", "*")
        self.send_header("Content-Type", kind)
        self.end_headers()

    def do_OPTIONS(self) -> None:
        self._head(200, "text/plain")

    def do_GET(self) -> None:
        self._head(200 if self.path == "/v1/models" else 404, "application/json")
        self.wfile.write(json.dumps({"object": "list", "data": [{"id": READER, "object": "model"}]}).encode())

    def do_POST(self) -> None:
        asked = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if not asked.get("stream"):
            self._head(200, "application/json")
            said = {"message": {"role": "assistant", "content": "x"}, "finish_reason": "length"}
            self.wfile.write(json.dumps({"choices": [said]}).encode())
            return
        time.sleep(self.before_the_first)
        self._head(200, "text/event-stream")
        text = "\n".join(FROM_THE_SERVER)
        for piece in ("<x_0.10><y_0.10>", *text.split(" "), "<x_0.90><y_0.30><class_Text>"):
            self._say({"delta": {"content": piece if piece.startswith("<") else f"{piece} "}, "finish_reason": None})
            time.sleep(self.between_pieces)
        self._say({"delta": {}, "finish_reason": "stop"})
        self.wfile.write(b"data: [DONE]\n\n")

    def _say(self, choice: dict[str, object]) -> None:
        self.wfile.write(f"data: {json.dumps({'choices': [{'index': 0, **choice}]})}\n\n".encode())
        self.wfile.flush()

    def log_message(self, *_: object) -> None:
        pass


# How many files the app has copied to itself.
COPIED = """const answer = (asked) => new Promise((ok, no) => {
    asked.onsuccess = () => ok(asked.result);
    asked.onerror = () => no(asked.error);
});
const db = await answer(indexedDB.open('ra-atr'));
const files = await answer(db.transaction('pictures').objectStore('pictures').count());
db.close();
return files;"""

# What the app has noted for itself since it was started: which model, on what, and how long it took.
NOTED = """const { notes } = JSON.parse(localStorage['ra-atr-log'] ?? '[]').at(-1) ?? { notes: [] };
return notes.map(({ name, what, facts, took }) => ({ name, what, ...facts, seconds: took && took / 1000 }));"""

# The pictures of the gallery that are in sight, and those of them that are drawn.
TILES = """const tiles = [...document.querySelectorAll('[data-tile] img')];
return [tiles.length, tiles.filter((it) => it.complete && it.naturalWidth > 0).length];"""

# The rows of buttons that hold more than there is room for.
TOO_WIDE = """return [...document.querySelectorAll('[role=toolbar]')]
    .filter((row) => row.scrollWidth > row.clientWidth)
    .map((row) => row.getAttribute('aria-label'));"""

# How much room a scroll bar has beside what it scrolls. None where it lies over it.
ROOM_OF_A_BAR = """const box = document.createElement('div');
box.style.cssText = 'position: fixed; width: 100px; height: 100px; overflow-y: scroll';
document.body.append(box);
const room = box.offsetWidth - box.clientWidth;
box.remove();
return room;"""

# How high the lines of each region are, and the box round them, which has to follow: with the list of lines as narrow as
# can be, where many of them break, and then as wide as can be.
HEIGHTS = """const divider = document.querySelector('[data-divider=after]');
const press = async (key) => {
    divider.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await new Promise((done) => setTimeout(done, 500));
    return [...document.querySelectorAll('[data-slot=tree-branch]')]
        .map((lines) => [lines.firstElementChild.offsetHeight, lines.parentElement.offsetHeight]);
};
const both = [await press('Home'), await press('End')];
divider.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
return both;"""

STOP = "header [data-action=stop-reading]"
TEXT = "return [...document.querySelectorAll('[data-text-panel], aside, main')].map((it) => it.innerText).join('\\n');"


class Trial:
    def __init__(self, program: Path, out: Path) -> None:
        self.program, self.out = program, out
        self.steps: list[dict[str, object]] = []
        self.facts: dict[str, object] = {}
        self.app = self._start()

    def _start(self, file: Path | None = None) -> App:
        # Known before it is waited for: when it does not come, the steps after this one ask it, and not the one before.
        self.app = app = App(self.program, self.out / "app.log", file)
        # A script that is asked while the page is still loading may be lost with it. It is asked again, and the start
        # has its 60 seconds all the same.
        app.allow(5)
        app.wait("[data-start]", 60)
        app.allow(60)
        return app

    def step(self, name: str, does: Callable[[], str | None]) -> bool:
        """Does one thing with the app. The next one is tried also when this one fails."""
        begun, fault, note = time.monotonic(), None, None
        try:
            note = does()
        except (Failed, OSError, KeyError, TypeError, ValueError) as error:
            fault = f"{error}" or type(error).__name__
        seconds = time.monotonic() - begun
        number = len(self.steps) + 1
        try:
            self.app.picture().save(self.out / f"{number:02}.png")
        except (Failed, OSError) as error:
            fault = fault or f"no picture of the window: {error}"
        self.steps.append({"step": name, "works": fault is None, "seconds": round(seconds, 1), "said": fault or note})
        print(f"{'ok  ' if fault is None else 'FAIL'} {seconds:6.1f} s  {name}: {fault or note or ''}", flush=True)
        return fault is None

    def report(self) -> None:
        try:
            self.facts["noted"] = self.app.js(NOTED)
        except (Failed, OSError) as error:
            self.facts["noted"] = f"{error}"
        said = {"facts": self.facts, "steps": self.steps}
        (self.out / "report.json").write_text(json.dumps(said, ensure_ascii=False, indent=2), encoding="utf-8")
        lines = [f"## The desktop app on {sys.platform}", "", "| | Step | Seconds | |", "|---|---|---|---|"]
        for number, it in enumerate(self.steps, 1):
            its = str(it["said"] or "").replace("|", "\\|").replace("\n", " ")
            lines.append(f"| {'✅' if it['works'] else '❌'} | {number}. {it['step']} | {it['seconds']} | {its} |")
        lines += ["", "```json", json.dumps(self.facts, ensure_ascii=False, indent=2), "```", ""]
        (self.out / "report.md").write_text("\n".join(lines), encoding="utf-8")

    # The steps

    def starts(self) -> str:
        seconds = time.monotonic() - self.app.begun
        self.facts |= self.app.js(
            """const card = await navigator.gpu?.requestAdapter();
            const { vendor, architecture, description } = card?.info ?? {};
            return {
                browser: navigator.userAgent, languages: navigator.languages, address: location.origin,
                window: [innerWidth, innerHeight, devicePixelRatio], cores: navigator.hardwareConcurrency,
                memory: navigator.deviceMemory, sharesMemory: typeof SharedArrayBuffer === 'function',
                webgpu: !navigator.gpu ? 'not in this browser' : !card ? 'no graphics card' : {
                    vendor, architecture, description, f16: card.features.has('shader-f16'),
                    largestBuffer: card.limits.maxBufferSize, largestBinding: card.limits.maxStorageBufferBindingSize,
                },
                room: (await navigator.storage?.estimate?.())?.quota,
            };"""
        )
        self._take_the_screen("screen.png")
        return f"after {seconds:.1f} seconds"

    def _take_the_screen(self, name: str) -> None:
        """With the window's title and frame, which its own pictures have not."""
        try:
            ImageGrab.grab().save(self.out / name)
        except OSError as error:
            self.facts["screen"] = f"no picture of it: {error}"

    def opens_the_examples(self) -> str:
        self.app.click("[data-example]")
        self.app.wait("[data-testid=page-stage]")
        self.app.click("header a[href*='volume=examples']")
        until(lambda: self._drawn(6), 30, "the pictures of the six examples")
        return "six pictures in the gallery"

    def _drawn(self, tiles: int) -> bool:
        there, drawn = self.app.js(TILES)
        return there >= tiles and drawn == there

    def shows_a_page(self) -> str:
        self.app.click("[data-tile] a")
        self.app.wait("[data-testid=page-stage]")
        until(lambda: self._colours() > 500, 30, "the scan on its page")
        self._take_the_screen("screen-page.png")
        # A scroll bar in a row of buttons lies over their lower half and takes the presses.
        if wide := self.app.js(TOO_WIDE):
            raise Failed(f"the buttons of {' and '.join(wide)} do not fit into their row")
        # Beside the text it would do the same to the menus of the regions. On a Mac it is there only while one scrolls.
        if sys.platform != "darwin" and not self.app.js(ROOM_OF_A_BAR):
            raise Failed("scroll bars lie over the buttons at the edge of what is scrolled")
        colours = self._colours()
        # On this page the lines are long enough to break.
        self.app.click("[data-scan] a[href*='page=2']")
        until(lambda: self.app.js("return document.querySelectorAll('[data-line]').length") > 30, 10, "the next page")
        narrow, wide = self.app.js(HEIGHTS)
        if sum(lines for lines, _ in narrow) <= sum(lines for lines, _ in wide):
            raise Failed("no line broke when the list was made narrow")
        for lines, box in narrow + wide:
            if box != lines:
                raise Failed(f"a region's lines are {lines} pixels high, and the box round them {box}")
        return f"{colours} colours where the scan is"

    def _colours(self) -> int:
        """In the part of the window that shows the scan. An empty one has a handful."""
        left, top, width, height, whole = self.app.js(
            """const { left, top, width, height } =
                document.querySelector('[data-testid=page-stage]').getBoundingClientRect();
            return [left, top, width, height, innerWidth];"""
        )
        picture = self.app.picture()
        by = picture.width / whole
        part = picture.crop(tuple(round(side * by) for side in (left, top, left + width, top + height)))
        return len(part.getcolors(part.width * part.height) or [])

    def opens_a_folder(self) -> str:
        self._go_to_the_start()
        self.app.answer({"open": str(scans())})
        self.app.click("[data-action=choose-folder]")
        until(lambda: self._drawn(6), 60, "the pictures of the folder's six pages")
        until(lambda: self.app.js(COPIED) == 4, 60, "the copies of the four files in the app")
        self.folder = self.app.js("return new URLSearchParams(location.search).get('volume')")
        return "a PNG, a JPEG, a TIFF and a PDF, six pages, all copied into the app"

    def finds_the_pages(self) -> str:
        """Small models look at every scan by themselves, on the processor of this computer."""
        self.app.wait("[data-scans=done]", 120)
        return self.app.js("return document.querySelector('[data-scans]').innerText.trim()")

    def _go_to_the_start(self) -> None:
        self.app.click("header a[href='/']")
        self.app.wait("[data-start]")

    def keeps_them(self) -> str:
        self.app.close()
        self.app = self._start()
        self.app.click("article[data-volume^=files] h3 a")
        until(lambda: self._drawn(6), 30, "the pictures of the folder's pages after a new start")
        return f"closed, started again after {time.monotonic() - self.app.begun:.1f} seconds, and all is there"

    def starts_only_once(self) -> str:
        second = start(self.program, self.out / "app.log", {})
        try:
            second.wait(20)
        except subprocess.TimeoutExpired:
            second.kill()
            raise Failed("a second copy of the app runs beside the first") from None
        self.app.wait("header")
        return "a second start gives the window that is open"

    def reads_with_a_server(self) -> str:
        server = ThreadingHTTPServer(("127.0.0.1", SERVER_PORT), Server)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.app.click("header button[data-engine]")
        self.app.click("[role=dialog] [data-value=server]")
        self.app.type(
            "[role=dialog] input:not([type=checkbox]):not([type=password])", f"http://localhost:{SERVER_PORT}\ue007"
        )
        self.app.wait("[role=dialog] [data-connected]")
        self._leave_dialog()
        self._open_page(3)
        self.app.click("[role=toolbar] [data-action=transcribe]")
        until(lambda: all(line in self.app.js(TEXT) for line in FROM_THE_SERVER), 30, "the text from the server")
        return "a page's text came in pieces from a server on this computer"

    def reads_what_comes(self) -> str:
        """A scanner puts its pictures into a folder: each is read, and its text is there beside it."""
        folder = FOLDER / "Från skannern"
        folder.mkdir()
        scan = FOLDER / "Äldre akter 1874–1882" / "sida 1.png"
        self._go_to_the_start()
        self.app.answer({"open": str(folder)})
        self.app.click("[data-action=choose-folder]")
        self.app.click("[data-action=new-scans]", 60)
        self.app.click("[data-action=start-new-scans]")
        texts = [folder / f"bild {n}.txt" for n in (1, 2)]
        for text in texts:
            shutil.copy(scan, text.with_suffix(".png"))
            until(text.exists, 60, f"{text.name} beside its picture")
        for text in texts:
            if any(line not in text.read_text(encoding="utf-8") for line in FROM_THE_SERVER):
                raise Failed(f"{text.name} has not what was read")
        self.app.click("[data-action=new-scans]")
        self.app.click("[data-action=stop-new-scans]")
        self.app.wait("[data-new-scans=off]")
        return "two pictures came into an empty folder, one by one: each was read, and has its text beside it"

    def waits_for_a_slow_server(self) -> str:
        """One that has much to do says nothing at first. A Mac gives up a request without an answer after a minute."""
        Server.before_the_first = 75
        try:
            self._open_page(5)
            self.app.click("[role=toolbar] [data-action=transcribe]")
            until(lambda: self.app.js(f"return !!document.querySelector({STOP!r})"), 10, "the beginning of the reading")
            until(lambda: FROM_THE_SERVER[1] in self.app.js(TEXT), 110, "the text from a server that is slow to begin")
        finally:
            Server.before_the_first = 0
        return "a page's text came from a server that said nothing for 75 seconds first"

    def asks_before_closing(self) -> str:
        Server.between_pieces = 1
        self._open_page(4)
        self.app.click("[role=toolbar] [data-action=transcribe]")
        self.app.wait("header [data-action=stop-reading]")
        self.app.press_close()
        self.app.wait("[role=alertdialog]", 5)
        asked = self.app.js("return document.querySelector('[role=alertdialog]').innerText.replace(/\\s+/g, ' ')")
        self.app.click("[role=alertdialog] button")
        until(lambda: self.app.js(f"return !document.querySelector({STOP!r})"), 40, "the end of the reading")
        if FROM_THE_SERVER[1] not in self.app.js(TEXT):
            raise Failed("the page was not read to its end")
        return f"{asked!r}, and it reads on after the answer to stay"

    def shows_all_larger(self) -> str:
        wide = self.app.js("return innerWidth")
        self._press("+")
        until(lambda: self.app.js("return innerWidth") < wide * 0.95, 5, "everything larger")
        self._press("0")
        until(lambda: self.app.js("return innerWidth") == wide, 5, "the usual size")
        return "with the keys that a browser has for it"

    def _press(self, key: str) -> None:
        self.app.js(
            "dispatchEvent(new KeyboardEvent('keydown', { key: given[0], [given[1]]: true, cancelable: true }))",
            key,
            "metaKey" if sys.platform == "darwin" else "ctrlKey",
        )

    def saves_a_file(self) -> str:
        """As the export window offers it: a Word file."""
        saved = self._save("Sparat åäö.docx")
        if left := list(FOLDER.glob("*.ra-atr-saving")):
            raise Failed(f"{left[0].name} was left beside it")
        with zipfile.ZipFile(saved) as parts:
            text = "\n".join(ElementTree.fromstring(parts.read("word/document.xml")).itertext())
        if FROM_THE_SERVER[1] not in text:
            raise Failed(f"the file says {text[:200]!r}")
        return f"a Word file of {saved.stat().st_size / 1000:.0f} kB, with the text as it was read"

    def _save(self, name: str, kind: str = "docx") -> Path:
        """The page that is open, by the export window."""
        saved = FOLDER / name
        self.app.answer({"save": str(saved)})
        self.app.click("[data-action=export]")
        self.app.click(f"[role=dialog] label:has([value={kind}])")
        self.app.click("[role=dialog] [data-action=save]")
        until(saved.exists, 20, "the saved file")
        return saved

    def opens_a_double_clicked_volume(self) -> str:
        """While it runs, and when it is started for that. The same volume is there each time: the app has to ask."""
        saved = FOLDER / "Hela åäö.ra-atr"
        self.app.answer({"save": str(saved)})
        self.app.click("[data-action=export]")
        self.app.click("[role=dialog] [data-action=save-volume]")
        until(saved.exists, 30, "the saved volume")

        second = start(self.program, self.out / "app.log", {}, saved)
        try:
            self.app.wait("[role=alertdialog]", 20)
            self.app.click("[role=alertdialog] button")
        finally:
            second.kill()
        self.app.close()
        self.app = self._start(saved)
        self.app.wait("[role=alertdialog]", 30)
        asked = self.app.js("return document.querySelector('[role=alertdialog]').innerText.replace(/\\s+/g, ' ')")
        self.app.js("[...document.querySelectorAll('[role=alertdialog] button')].at(-1).click()")
        until(lambda: self.app.js("return location.search.includes('volume=files')"), 30, "the volume from the file")
        until(lambda: self._drawn(6), 30, "the pictures of the volume from the file")
        return f"{asked!r}, both times, and it leads to the volume"

    def comes_back(self) -> str:
        """The page's own process ends, as when the memory runs out, and the window loads the page again."""
        self.app.js("globalThis.isTheFormerPage = true")
        end_the_page(self.app.process.pid)
        until(self._is_new_page, 30, "the page that is loaded again")
        self.app.wait("header", 30)
        return "the page's process was ended, and the window has loaded the page again"

    def _is_new_page(self) -> bool:
        try:
            return self.app.js("return !globalThis.isTheFormerPage && !!document.querySelector('header')")
        except Failed:
            return False

    def leaves_nothing_half_saved(self) -> str:
        """The window closes in the middle of a save, and the app ends with it."""
        self.app.answer({"save": str(FOLDER / "Halv.ra-atr")})
        self.app.js(
            """const { invoke } = globalThis.__TAURI_INTERNALS__;
            const [id] = await invoke('save_begin', { name: '' });
            await invoke('save_piece', new Uint8Array(1e6), { headers: { file: String(id) } });"""
        )
        if not list(FOLDER.glob("Halv*")):
            raise Failed("nothing was being saved")
        self.app.close()
        left = list(FOLDER.glob("Halv*"))
        self.app = self._start()
        if left:
            raise Failed(f"{left[0].name} was left behind")
        return "what was written of a file is gone when the app closes before the file is whole"

    def reads_here(self) -> str:
        self.app.click("header button[data-engine]")
        self.app.click("[role=dialog] [data-value=here]")
        self.app.click("[role=dialog] label:has([data-engine-choice=page-reader])")
        self._leave_dialog()
        self._open_page(1)
        self.app.click("[role=toolbar] [data-action=transcribe]")
        self.app.click("[role=alertdialog] button:last-child")
        begun = time.monotonic()
        while True:
            state = self.app.js(
                """const at = (selector) => document.querySelector(selector);
                at('[data-engine-state=asking] button')?.click();
                // Its details too, which are folded.
                return { trouble: at('[data-trouble]')?.textContent ?? null, reading: !!at(given[0]) };""",
                STOP,
            )
            if state["trouble"]:
                raise Failed(" ".join(state["trouble"].split()))
            if not state["reading"] and time.monotonic() - begun > 5:
                break
            if time.monotonic() - begun > READ_WITHIN:
                raise Failed(f"not read after {READ_WITHIN // 60} minutes")
            time.sleep(1)
        text = self._save("Läst här.txt", "txt").read_text(encoding="utf-8").strip()
        typed = "\n".join(TYPED.read_text(encoding="utf-8").splitlines()[:3])
        alike = SequenceMatcher(None, text, typed, autojunk=False).ratio()
        said = f"{time.monotonic() - begun:.0f} seconds with the download, {alike:.0%} as typed by hand: {text!r}"
        if alike < 0.7:
            raise Failed(said)
        return said

    def _open_page(self, number: int) -> None:
        self._go_to_the_start()
        self.app.click(f"article[data-volume='{self.folder}'] h3 a")
        self.app.click(f"[data-tile='{number}'] a")
        self.app.wait("[data-testid=page-stage]")

    def _leave_dialog(self) -> None:
        self.app.js("[...document.querySelectorAll('[role=dialog] button')].at(-1).click()")


def main() -> int:
    said = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    said.add_argument(
        "program",
        nargs="?",
        type=Path,
        default=BUILT / PROGRAMS.get(sys.platform, "ra-atr"),
        help="the app that was built for the trial",
    )
    said.add_argument("--out", type=Path, default=OUT, help="a folder for pictures and report: a new or an empty one")
    said.add_argument("--read", action="store_true", help="let a model read a page on this computer as well")
    given = said.parse_args()
    # Windows writes a file with its own letters otherwise, which has not all of ours.
    sys.stdout.reconfigure(encoding="utf-8")

    if FOLDER.exists():
        said.error(f"{FOLDER} is there already. The trial makes this folder and removes it again: take it away first")
    if given.out == OUT:
        shutil.rmtree(OUT, ignore_errors=True)
    given.out.mkdir(parents=True, exist_ok=True)
    if any(given.out.iterdir()):
        said.error(f"{given.out} is not empty")
    forget()
    trial = Trial(given.program.resolve(), given.out)
    try:
        trial.step("Starts", trial.starts)
        trial.step("Opens the examples", trial.opens_the_examples)
        trial.step("Shows a page", trial.shows_a_page)
        trial.step("Opens a folder", trial.opens_a_folder)
        trial.step("Finds the pages of the scans", trial.finds_the_pages)
        trial.step("Keeps the pages", trial.keeps_them)
        trial.step("Starts only once", trial.starts_only_once)
        trial.step("Reads with a server", trial.reads_with_a_server)
        trial.step("Reads what comes into a folder", trial.reads_what_comes)
        trial.step("Waits for a slow server", trial.waits_for_a_slow_server)
        trial.step("Saves a file", trial.saves_a_file)
        trial.step("Opens a double-clicked volume", trial.opens_a_double_clicked_volume)
        trial.step("Asks before it closes", trial.asks_before_closing)
        trial.step("Shows everything larger", trial.shows_all_larger)
        if given.read:
            trial.step("Reads by itself", trial.reads_here)
        # On a Mac nothing tells which of the web pages' processes is this app's.
        if sys.platform != "darwin":
            trial.step("Comes back when its page ends", trial.comes_back)
        trial.step("Leaves nothing half saved", trial.leaves_nothing_half_saved)
    finally:
        trial.report()
        trial.app.kill()
        forget()
    return 0 if all(it["works"] for it in trial.steps) else 1


if __name__ == "__main__":
    sys.exit(main())
