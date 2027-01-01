# /// script
# requires-python = ">=3.12"
# dependencies = ["playwright==1.66.1", "pillow==13.0.0"]
# ///
"""The pictures of the app in the docs, taken from the running app.

    uv run --with playwright==1.66.1 playwright install chromium   # once
    make dev                                                       # in another terminal
    uv run tools/docs-pictures/take.py                             # all of them, or those that are named

They show the example pages, which come with the app and are read already. Some need more, and are left out without it:

- `--server http://localhost:8000 --key choose-a-key`: a server with Swemotron-HTR, as docs/getting-started/server.md sets
  it up. It has to let the address of `--app` in. `prompt` wants a server with LightOnOCR-3 instead, and `ask-regions` one
  with a model that the app does not know, such as Qwen3.5-9B: docs/getting-started/other-models.md.
- `--models FOLDER`: where a browser keeps the models that it downloads for these pictures, some 5 GB.
- `--card`: the computer has a graphics card that the browser can use.
- `--telemetry http://localhost:8080`: the app as `make telemetry` starts it.

The size that is printed after a picture's name goes into the docs with it: a page then keeps room for a picture that is
still on its way. The pictures `window` and `dashboard` were taken by hand.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import re
import shutil
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.request import urlopen

from PIL import Image, ImageChops, ImageFilter
from playwright.sync_api import (
    BrowserContext,
    CDPSession,
    Locator,
    Page,
    Playwright,
    sync_playwright,
)

ROOT = Path(__file__).parents[2]
EXAMPLES = ROOT / "frontend/app/static/examples"
TYPED = Path(__file__).parent / "typed"
"""Example pages as they were typed from the scans, line by line: the right text beside what a model has read."""

WINDOW = {"width": 1080, "height": 680}
"""Small, so that the text can be read where the docs show it, in a column of some 700 pixels."""
STEP = (460, 288)
"""Smaller still: four of these stand beside and below each other on the first page of the guide."""
DENSITY = 2
TIMEOUT = 15_000
# The corners of the leaf on page 3 of the examples, in shares of its scan.
LEAF = [(0.085, 0.087), (0.915, 0.092), (0.93, 0.892), (0.075, 0.912)]
"""How many milliseconds a thing may be waited for that comes at once."""

CARD = ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-angle=vulkan"]
"""How a browser without a window gets to the graphics card on Linux."""

ORDINARY = """
	const told = navigator.userAgent.replace('Headless', '');
	for (const [name, value] of Object.entries({ userAgent: told, hardwareConcurrency: 8, deviceMemory: 16 }))
		Object.defineProperty(navigator, name, { get: () => value });
"""
"""A report says which browser and computer it comes from: in the docs it is an ordinary one."""

DRAWN_WITHOUT_CARD = """
    const ask = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = function (wishes) {
        return wishes?.requiredLimits ? Promise.reject(new Error('No card for the viewer')) : ask.call(this, wishes);
    };
"""
"""What a graphics card draws is missing in many pictures. The viewer, which asks for one with limits of its own, gets none
and draws the page on a canvas that never is. The models run in workers, where this does not reach."""

NAMED_CARD = """
    const features = new Set(['shader-f16', 'subgroups']);
    navigator.gpu.requestAdapter = async () =>
        ({ info: { vendor: 'nvidia' }, features, limits: { maxBufferSize: 2 ** 32 } });
"""
"""As long as nothing is read, the app looks the same on all computers with a graphics card, but for the name of its maker.
So the browser only has to name one, with what a report tells of it."""


@dataclass
class Options:
    app: str
    out: Path
    server: str | None
    key: str
    models: Path | None
    card: bool
    telemetry: str | None


FORGET = """() => new Promise((done, refused) => {
	localStorage.clear();
	const asked = indexedDB.deleteDatabase('ra-atr');
	asked.onsuccess = () => done(true);
	asked.onerror = () => refused(asked.error);
})"""


WRONG_KEY = """() => {
	const name = 'ra-atr-endpoint-key';
	const kept = JSON.parse(sessionStorage.getItem(name));
	sessionStorage.setItem(name, JSON.stringify({ ...kept, key: 'another' }));
}"""


# A model may be done with a short page before a picture of it is taken. The app is given no more than its first lines.
HALF_AN_ANSWER = """globalThis.Worker = class extends Worker {
	constructor(...given) {
		super(...given);
		this.addEventListener('message', (e) => {
			if (document.querySelectorAll('[data-line]').length >= 12) e.stopImmediatePropagation();
		});
	}
}"""


# A slow card has a minute's work or more with the picture of a page. The app is told of a third of it, and that it has
# taken so long.
SLOW_CARD = """globalThis.Worker = class extends Worker {
	constructor(...given) {
		super(...given);
		let isHeld = false;
		this.addEventListener('message', (e) => {
			const { step, progress } = e.data.state ?? {};
			if (isHeld) return e.stopImmediatePropagation();
			if (step !== 'vision' || !progress) return;
			e.data.state.since = Date.now() - 2.4e5 * (progress / 100);
			isHeld = progress > 33;
		});
	}
}"""


# The app copies what is opened one file after the other. None comes into its storage before `released` is set.
HOLD_THE_COPYING = """() => new Promise((held, refused) => {
	const asked = indexedDB.open('ra-atr');
	asked.onerror = () => refused(asked.error);
	asked.onsuccess = () => {
		const pictures = asked.result.transaction('pictures', 'readwrite').objectStore('pictures');
		const hold = () => {
			if (globalThis.released) asked.result.close();
			else pictures.count().onsuccess = hold;
		};
		hold();
		held();
	};
})"""


class Camera:
    """A window of the app, and what is done in it for a picture."""

    def __init__(self, page: Page, options: Options, name: str) -> None:
        self.page, self.options, self.name = page, options, name

    # Where to

    def open(self, address: str, there: str) -> None:
        # Nothing is caught halfway: the start page comes with motion.
        self.page.emulate_media(reduced_motion="reduce")
        self.page.goto(self.options.app + address)
        self.page.locator(there).first.wait_for()

    def anew(self) -> None:
        """Forget the volumes and the choices of earlier pictures, which are kept in the same folder as the models."""
        self.page.goto(f"{self.options.app}/favicon.svg")
        self.page.evaluate(FORGET)

    def volumes(self) -> None:
        self.open("/", "[data-example], [data-volume]")

    def gallery(self) -> None:
        self.open("/viewer?volume=examples", "[data-tile]")
        self.settle(2000)

    def example(self, page: str) -> None:
        self.open(f"/viewer?volume=examples&page={page}", "[data-line]")
        self.settle()

    # What with

    def settle(self, ms: int = 1200) -> None:
        """Take the pointer away, and wait until nothing moves any more."""
        self.page.mouse.move(2, 2)
        self.page.wait_for_timeout(ms)

    def click(self, thing: str) -> None:
        self.page.locator(thing).first.click()

    def menu(self, entry: str) -> None:
        """Choose something in the menu of the volume that is open."""
        self.click("[data-volume-menu]")
        self.page.get_by_role("menuitem", name=entry).click()

    def line(self, text: str) -> Locator:
        return self.page.locator("[data-line]", has_text=text).first

    def write(self, line: str, text: str) -> None:
        """Correct the line that holds these words."""
        self.line(line).dblclick()
        self.page.locator("[data-line] textarea").fill(text)
        self.page.keyboard.press("Enter")
        self.page.wait_for_timeout(300)

    def tag(self, kind: str, line: str, first: int, last: int) -> None:
        """Draw over the words of the line that holds these ones, from one place to another, and say what they name."""
        # Not only into the list: the heading of a region stays at its top, over the first line.
        self.line(line).evaluate("line => line.scrollIntoView({ block: 'center' })")
        words = self.line(line).locator("[data-word]")
        start, end = self._box(words.nth(first)), self._box(words.nth(last))
        mouse = self.page.mouse
        mouse.move(start["x"] + 1, start["y"] + start["height"] / 2)
        mouse.down()
        mouse.move(end["x"] + end["width"] - 1, end["y"] + end["height"] / 2, steps=8)
        mouse.up()
        self.click("[data-action=tag-as]")
        self.click(f"[data-tag-kind={kind}]")
        # What is drawn while the list closes is lost.
        self.page.locator("[data-tag-as]").wait_for(state="detached")

    def search(self, words: str) -> None:
        self.page.get_by_role("searchbox").first.fill(words)
        self.page.keyboard.press("Enter")
        self.settle()

    def columns(self, number: int) -> None:
        """Show so many scans beside each other in the gallery."""
        self.click("[data-action=columns]")
        self.page.locator("[data-gallery-look]").get_by_text(str(number), exact=True).click()
        self.page.keyboard.press("Escape")

    def zoom_in(self, steps: int, x: float, y: float) -> None:
        """Zoom in where this point of the page is, told in shares of the frame that the page is in."""
        box = self._box("[data-testid=page-stage]")
        self.page.mouse.move(box["x"] + x * box["width"], box["y"] + y * box["height"])
        for _ in range(steps):
            self.page.mouse.wheel(0, -100)
            self.page.wait_for_timeout(120)
        self.settle()

    def name_a_card(self) -> None:
        """From the next page on the browser has a graphics card by name. Nothing can be read with it."""
        self.page.add_init_script(NAMED_CARD)

    def another_window(self) -> None:
        """Go on in a window of its own, for which no card is named."""
        former, self.page = self.page, self.page.context.new_page()
        self.page.set_viewport_size(former.viewport_size or WINDOW)
        self.page.set_default_timeout(TIMEOUT)
        former.close()

    def choose(self, model: str) -> None:
        """Choose a model on this computer."""
        self.volumes()
        self.click("header button[data-engine]")
        self.click(f'label:has([data-engine-choice="{model}"])')
        self.settle()
        self.done()

    def read_with_lion(self) -> None:
        """The first example, in whose comparison Swedish Lion 2024 is chosen as the model that reads it as well."""
        self.example("1")
        self.click("[data-action=compare]")
        self.click("[data-compare-none] [data-action=read-otherwise]")
        self.click('label:has([data-engine-choice="swedish-lion"])')

    def read(self, *files: Path | dict[str, object]) -> None:
        """Open pictures of one's own and read the first page. A model is downloaded if it is not there yet."""
        self.page.locator("[data-start] input[type=file]").first.set_input_files(list(files))
        self.page.locator("[role=toolbar] [data-action=transcribe]").wait_for()
        self.settle(2500)
        self.click("[role=toolbar] [data-action=transcribe]")
        self.download()

    def download(self) -> None:
        """Say yes to the download of a model, if it is asked for."""
        self.page.wait_for_timeout(600)
        download = self.page.get_by_role("button", name="Download and read")
        if download.is_visible():
            download.click()
            # The button lay over the text that comes now, where the pointer would point out a line.
            self.page.mouse.move(0, 0)

    def wait_until_read(self) -> None:
        self.page.locator("[data-line]").first.wait_for(timeout=600_000)
        self.page.locator("[data-action=stop]").first.wait_for(state="detached", timeout=600_000)
        self.settle()

    def connect(self, on_the_way: Callable[[], None] = lambda: None) -> None:
        """Choose the server, and give it the key that it asks for."""
        dialog = self.page.get_by_role("dialog")
        self.click("header button[data-engine]")
        dialog.get_by_text("On a server").first.click()
        dialog.locator("input").first.fill(self.options.server or "")
        self.page.keyboard.press("Enter")
        dialog.get_by_text("does not let this app in").wait_for()
        top = dialog.get_by_role("heading", name="Read with")
        top.scroll_into_view_if_needed()
        self.page.wait_for_timeout(600)
        on_the_way()
        dialog.locator("input[type=password]").fill(self.options.key)
        self.page.keyboard.press("Enter")
        dialog.locator("[data-connected]").wait_for()
        top.scroll_into_view_if_needed()
        self.settle(600)

    def done(self) -> None:
        self.page.get_by_role("dialog").get_by_role("button", name="Done").click()

    def slowly(self, bytes_a_second: int) -> None:
        """Let what comes over the network come so slowly that a picture can be taken on the way."""
        devtools = self._devtools()
        speed = {"downloadThroughput": bytes_a_second, "uploadThroughput": -1}
        devtools.send("Network.emulateNetworkConditions", {"offline": False, "latency": 0, **speed})

    def without_server(self) -> None:
        """From now on the server does not answer."""
        self._devtools().send("Network.setBlockedURLs", {"urls": [f"{self.options.server}/*"]})

    def with_wrong_key(self) -> None:
        """Open the page anew with a key that the server does not take."""
        self.page.evaluate(WRONG_KEY)
        self.page.reload()

    def _devtools(self) -> CDPSession:
        devtools = self.page.context.new_cdp_session(self.page)
        devtools.send("Network.enable")
        return devtools

    # The picture

    def window(self, height: int = WINDOW["height"], part: str = "") -> None:
        """The whole window, or a lower one where the rest of it would be empty."""
        if height != WINDOW["height"]:
            self.page.set_viewport_size({**WINDOW, "height": height})
            self.settle()
        self._keep(0, 0, WINDOW["width"], height, self._name(part))

    def corner(self, width: int, height: int) -> None:
        """As much of the window as is wanted from its top left corner."""
        self._keep(0, 0, width, height)

    def part(self, left: int, top: int, width: int, height: int, part: str = "") -> None:
        self._keep(left, top, width, height, self._name(part))

    def dialog(self, part: str = "") -> None:
        """What is open over the window. The docs show it in its own size."""
        self.over("[role=dialog]", part=part)

    def over(self, *things: str, part: str = "", margin: int = 20) -> None:
        """Something that lies over the window, or several things, with a little of the window round them."""
        boxes, window = [self._box(thing) for thing in things], self.page.viewport_size or WINDOW
        left = max(0, min(int(box["x"]) for box in boxes) - margin)
        top = max(0, min(int(box["y"]) for box in boxes) - margin)
        right = min(window["width"], max(math.ceil(box["x"] + box["width"]) for box in boxes) + margin)
        bottom = min(window["height"], max(math.ceil(box["y"] + box["height"]) for box in boxes) + margin)
        self._keep(left, top, right - left, bottom - top, self._name(part))

    def around(self, thing: str, width: int, height: int, part: str = "", left: int = 16) -> None:
        """A piece of the window in the size asked for, with this thing half-way down."""
        box, window = self._box(thing), self.page.viewport_size or WINDOW
        x = max(0, min(int(box["x"]) - left, window["width"] - width))
        y = max(0, min(int(box["y"] + box["height"] / 2 - height / 2), window["height"] - height))
        self._keep(x, y, width, height, self._name(part))

    def piece(self, part: str) -> None:
        """A piece of the page round the corner of its text, so large that two stand beside each other in the docs."""
        box = self._box("[data-testid=page-stage]")
        self._keep(int(box["x"]) + 40, int(box["y"]) + 24, 340, 250, f"marks-{part}")

    def number(self, *things: tuple[str, str]) -> None:
        """Put 1, 2, 3 … at parts of the window: beside each, below it, in its corner, or on the edge where it starts or
        ends. The numbers that were there go."""
        self.page.evaluate("document.querySelectorAll('[data-number-mark]').forEach((mark) => mark.remove())")
        for n, (thing, where) in enumerate(things, 1):
            box = self._box(thing)
            left, top, middle = box["x"], box["y"], box["y"] + box["height"] / 2
            below = (left + box["width"] / 2, top + box["height"] + 11)
            at = {
                "left": (left - 15, middle),
                "before": (left - 13, middle),
                "right": (left + box["width"] + 17, middle),
                "edge": (left + box["width"] - 4, top + 3),
                "start": (left - 2, top + 3),
                "below": below,
                "corner": (left + 17, top + 17),
            }[where]
            self.page.evaluate(NUMBER, [n, *at])

    def _name(self, part: str) -> str:
        return f"{self.name}-{part}" if part else self.name

    def _box(self, thing: str | Locator) -> dict[str, float]:
        found = self.page.locator(thing).first if isinstance(thing, str) else thing
        box = found.bounding_box()
        if not box:
            raise LookupError(f"{thing} is not to be seen")
        return box

    def _keep(self, left: int, top: int, width: int, height: int, name: str = "") -> None:
        png = self.page.screenshot(clip={"x": left, "y": top, "width": width, "height": height})
        self.keep(Image.open(io.BytesIO(png)), name or self.name)

    def keep(self, picture: Image.Image, name: str) -> None:
        path = self.options.out / f"{name}.webp"
        path.parent.mkdir(parents=True, exist_ok=True)
        picture.convert("RGB").save(path, quality=82, method=6)
        width, height = picture.width // DENSITY, picture.height // DENSITY
        print(f'{path.stem:20} width="{width}" height="{height}"  {path.stat().st_size // 1024} KB')


NUMBER = """([n, x, y]) => {
	const mark = document.createElement('div');
	mark.textContent = n;
	mark.dataset.numberMark = '';
	mark.style = `position: fixed; left: ${x - 12}px; top: ${y - 12}px; z-index: 9999; width: 24px; height: 24px;
		border-radius: 50%; background: #c2410c; color: white; font: 600 14px/24px sans-serif; text-align: center;
		box-shadow: 0 0 0 2px white, 0 1px 6px #0006`;
	document.body.append(mark);
}"""

type Take = Callable[[Camera], None]


@dataclass
class Shot:
    take: Take
    needs: tuple[str, ...]
    has_card: bool
    """Whether it shows the app as it is on a computer with a graphics card."""


SHOTS: dict[str, Shot] = {}


def shot(needs: tuple[str, ...] = (), has_card: bool = True) -> Callable[[Take], Take]:
    def add(take: Take) -> Take:
        SHOTS[take.__name__.replace("_", "-")] = Shot(take, needs, has_card)
        return take

    return add


# The first steps (docs/start): only the part of the window that a step is about, with numbers at what it names


def tick(camera: Camera, menu: str, choice: str) -> None:
    """Ticks one choice in one of the lists with several, and closes it."""
    camera.click(f"[data-many={menu}]")
    camera.click(f"[data-choices] [data-choice={choice}]")
    camera.page.keyboard.press("Escape")


@shot()
def first_open(camera: Camera) -> None:
    camera.page.set_viewport_size({"width": 760, "height": 680})
    camera.volumes()
    camera.settle()
    camera.number(("[data-example=letter-1882]", "corner"))
    camera.part(0, 0, 760, 680)


@shot()
def show_me_round(camera: Camera) -> None:
    """The second step of the tour, which stands beside the text where that is as wide as here."""
    camera.page.set_viewport_size({"width": 1440, "height": 900})
    camera.volumes()
    camera.click("[data-action=tour]")
    camera.click("[data-tour-action=next]")
    camera.page.mouse.move(2, 2)
    camera.settle()
    camera.over("[data-line] >> nth=0", "[data-line] >> nth=8", margin=1)


@shot()
def first_look(camera: Camera) -> None:
    camera.example("1")
    camera.line("att sända eder bref").hover()
    camera.page.wait_for_timeout(600)
    camera.number(
        ("nav:has([data-scan])", "corner"),
        ("[data-testid=page-stage]", "corner"),
        ("[data-line] >> nth=0", "left"),
    )
    camera.window()


@shot()
def first_correct(camera: Camera) -> None:
    camera.example("1")
    camera.line("Ålstrade").get_by_text("Ålstrade").first.dblclick()
    camera.settle()
    camera.number(
        ("[data-line-picture]", "edge"),
        ("[data-line] textarea", "edge"),
        ("[data-line] button:has-text('Save')", "start"),
    )
    camera.over("[data-line]:has(textarea)", margin=8)


@shot()
def first_unsure(camera: Camera) -> None:
    """One line is corrected, and the next unsure one is chosen."""
    camera.example("1")
    camera.line("Ålstrade").get_by_text("Ålstrade").first.dblclick()
    camera.page.keyboard.type("Älskade")
    camera.page.keyboard.press("Enter")
    camera.page.keyboard.press("k")
    camera.settle()
    camera.number(
        ("[data-line] >> text=Må", "right"),
        ("[data-line] >> text='90 %'", "right"),
        ("[data-line]:has-text('Älskade') span.p-1", "right"),
    )
    camera.over("[data-line] >> nth=0", "[data-line] >> nth=7", margin=1)


def correct_letter(camera: Camera) -> None:
    """The letter, once somebody has corrected all of it."""
    camera.example("1")
    camera.write("Mommouth", "Monmouth den 29/1 1882.")
    camera.write("Ålstrade", "Älskade Syster samt Svåger")
    camera.write("förut skrifvitt", "förut skrifvitt men ej erhollitt")


@shot()
def first_export(camera: Camera) -> None:
    correct_letter(camera)
    camera.click("[data-action=export]")
    camera.page.locator("[data-export] input[value=docx]").check(force=True)
    camera.settle()
    camera.number(
        ("[data-export] label:has(input[value=docx])", "left"),
        ("[data-export-preview]", "corner"),
        ("[role=dialog] [data-action=save]", "start"),
    )
    camera.dialog()


@shot()
def steps(camera: Camera) -> None:
    """The start page, a line that is corrected and the formats of a file, as small as they are shown. The picture of a page
    that is read comes with "reading"."""
    width, height = STEP
    camera.page.set_viewport_size({"width": 760, "height": 420})
    camera.volumes()
    camera.settle()
    camera.part(8, 124, width, height, part="open")
    camera.page.set_viewport_size(WINDOW)
    camera.example("1")
    camera.line("Ålstrade").get_by_text("Ålstrade").first.dblclick()
    camera.settle()
    camera.around("[data-line]:has(textarea)", width, height, part="check")
    camera.example("1")
    camera.click("[data-action=export]")
    camera.page.locator("[data-export] input[value=docx]").check(force=True)
    camera.settle()
    camera.around("[data-export] label:has(input[value=xlsx])", width, height, part="save", left=30)


@shot()
def quality(camera: Camera) -> None:
    """The same line out of four pictures of the letter. Swemotron-HTR has read all of each, and how much of it was wrong
    stands beside them in the guide, measured against `typed/letter-1882.txt`."""
    letter = Image.open(EXAMPLES / "letter-1882.jpg").convert("RGB")
    width, height = letter.size
    shadow = Image.linear_gradient("L").resize(letter.size).point(lambda dark: 255 - dark * 0.8).convert("RGB")
    pictures = {
        "sharp": letter,
        "shadow": ImageChops.multiply(letter, shadow),
        "blurred": letter.filter(ImageFilter.GaussianBlur(5)),
        "small": letter.resize((width // 4, height // 4)).resize(letter.size),
    }
    for name, picture in pictures.items():
        camera.keep(picture.crop((260, 640, 1390, 870)).resize((600, 122)), f"quality-{name}")


@shot()
def own_open(camera: Camera) -> None:
    camera.page.set_viewport_size({"width": 760, "height": 420})
    camera.volumes()
    camera.settle()
    camera.number(("[data-action=choose-files]", "below"), ("[data-action=choose-archive]", "below"))
    camera.part(0, 0, 760, 420)


@shot()
def look_closer(camera: Camera) -> None:
    """The magnifying glass over a word, and on the small picture the part of the page that is in view."""
    camera.example("1")
    stage = camera.page.locator("[data-testid=page-stage]").bounding_box()
    assert stage
    middle = (stage["x"] + stage["width"] / 2, stage["y"] + stage["height"] / 2)
    camera.page.mouse.move(*middle)
    for _ in range(3):
        camera.page.mouse.wheel(0, -120)
        camera.page.wait_for_timeout(120)
    camera.settle()
    camera.page.keyboard.press("z")
    camera.page.mouse.move(middle[0] + 30, middle[1] + 10)
    camera.page.locator("[data-testid=lens]").wait_for()
    camera.window()


@shot()
def open_library(camera: Camera) -> None:
    """A volume by its IIIF manifest: a charter of 1423, which Riksarkivet publishes as any library does."""
    camera.volumes()
    camera.click("[data-action=choose-archive]")
    field = camera.page.locator("[data-open-archive] input")
    field.fill("https://lbiiif.riksarkivet.se/sdhk!20000/manifest")
    field.press("Enter")
    camera.page.wait_for_url(re.compile(r"volume=iiif-"))
    camera.page.goto(f"{camera.page.url.split('&')[0]}&page=1")
    camera.settle(4000)
    camera.click("[data-about]")
    camera.settle()
    camera.part(0, 0, 1080, 680)


@shot()
def look_through(camera: Camera) -> None:
    """Riksarkivet's own lists, down to the volumes of one archive."""
    camera.page.set_viewport_size({**WINDOW, "height": 1000})
    camera.volumes()
    camera.click("[data-action=choose-archive]")
    camera.click("[data-action=look-through]")
    for holding in ("amnesomraden", "brott-och-straff", "bergverkens-rattsprotokoll", "arkiv/aC0ZwTUiLKMSRkwUyCezH3"):
        camera.click(f"[data-holding='{holding}']")
    camera.page.locator("[data-holding=A0067370]").wait_for()
    camera.page.mouse.move(0, 0)
    camera.settle()
    camera.over("[data-look-through]", margin=48)


@shot()
def own_words(camera: Camera) -> None:
    """The list of words that are replaced in every new text."""
    camera.volumes()
    camera.click("header [aria-label=Settings]")
    camera.click("[role=menu] [data-action=own-words]")
    fields = camera.page.locator("[data-own-words] form input")
    for wrong, right in (("Johanson", "Johansson"), ("Pehrsson", "Persson")):
        fields.nth(0).fill(wrong)
        fields.nth(1).fill(right)
        fields.nth(1).press("Enter")
    camera.settle()
    camera.dialog()


def choose_some(camera: Camera) -> None:
    """Some pages of a volume of 638."""
    camera.volumes()
    camera.click("[data-action=choose-archive]")
    field = camera.page.locator("[data-open-archive] input")
    field.fill("R0001203")
    field.press("Enter")
    camera.click("[data-action=choose-pages]")
    camera.page.keyboard.type("12–15, 18")
    camera.settle(4000)


@shot()
def choose_pages(camera: Camera) -> None:
    choose_some(camera)
    camera.page.set_viewport_size({**WINDOW, "height": 1100})
    camera.settle()
    camera.over("[data-choose-pages]", margin=32)


@shot()
def own_read(camera: Camera) -> None:
    """A page that nobody has read, and what is shown while its model is downloaded."""
    camera.page.set_viewport_size({**WINDOW, "height": 560})
    camera.volumes()
    camera.page.locator("[data-start] input[type=file]").first.set_input_files(EXAMPLES / "royal-letter.jpg")
    download = "main button:has-text('Download the model')"
    camera.page.locator(download).wait_for()
    camera.settle(3000)
    camera.number(("main button:has-text('Change')", "right"), (download, "start"))
    camera.part(0, 0, 1080, 560)
    address = camera.page.url
    camera.another_window()
    camera.page.goto(address)
    camera.click(download)
    camera.click("button:has-text('Continue anyway')")
    camera.page.mouse.move(2, 2)
    camera.page.get_by_text(re.compile(r"[2-9]\d\d MB of 1\.4 GB")).wait_for(timeout=120_000)
    camera.over("main ol", "main button:has-text('Cancel')", part="wait", margin=24)


@shot()
def own_volume(camera: Camera) -> None:
    """Several scans that nobody has read."""
    camera.page.set_viewport_size({"width": 760, "height": 440})
    camera.volumes()
    names = ("royal-letter", "letter-1882", "moving-certificate-1773", "norwegian-letter", "police-reports-1874")
    files = [EXAMPLES / f"{name}.jpg" for name in names]
    camera.page.locator("[data-start] input[type=file]").first.set_input_files(files)
    camera.page.locator("[data-action=read-volume]").first.wait_for()
    camera.settle(4000)
    camera.number(("[data-action=read-volume]", "start"))
    camera.part(0, 0, 760, 440)


@shot()
def tour(camera: Camera) -> None:
    """What comes of the things to try on the example pages."""
    camera.example("2")
    camera.search("zink")
    camera.window(part="search")
    camera.example("3")
    camera.page.keyboard.press("k")
    camera.settle()
    camera.window(part="unsure")
    camera.example("6")
    camera.window(part="danish")
    camera.example("4")
    camera.page.keyboard.press("a")
    camera.page.locator("[data-line] >> nth=1").get_by_text("Norlanden").click()
    camera.zoom_in(6, 0.35, 0.16)
    camera.window(part="attention")


# The start page and the gallery


@shot()
def start(camera: Camera) -> None:
    """What a first visit finds, and a later one."""
    camera.volumes()
    camera.settle()
    camera.window()
    with tempfile.TemporaryDirectory() as temporary:
        for title, name in {
            "Ivan the Terrible": "ivan-the-terrible",
            "Parish records": "moving-certificate-1773",
        }.items():
            folder = Path(temporary) / title
            folder.mkdir()
            shutil.copy(EXAMPLES / f"{name}.jpg", folder)
            camera.volumes()
            camera.page.locator("[data-start] input[webkitdirectory]").set_input_files(folder)
            camera.page.wait_for_url(re.compile("volume=files"))
            camera.settle(3000)
    camera.example("1")
    camera.volumes()
    camera.page.locator("[data-action=go-on]").wait_for()
    camera.settle(2500)
    camera.window(part="again")
    camera.open("/volumes", "[data-volume]")
    camera.settle(2500)
    camera.window(part="volumes")


@shot()
def gallery(camera: Camera) -> None:
    camera.gallery()
    camera.window()


@shot()
def sort_pages(camera: Camera) -> None:
    """The pages with the most unsure lines first, and the menu that says so."""
    camera.gallery()
    camera.click("[data-action=sort]")
    camera.page.get_by_role("menuitemradio", name="Unsure lines").click()
    camera.settle()
    camera.window()


@shot()
def filter_pages(camera: Camera) -> None:
    """The filter's column beside the pages, with only those that have many unsure lines."""
    camera.gallery()
    camera.click("[data-action=filter]")
    camera.page.get_by_role("slider", name="Unsure lines: lower limit").focus()
    for _ in range(10):
        camera.page.keyboard.press("ArrowRight")
    camera.settle()
    camera.window()


NEWSPAPERS = "https://datasets-server.huggingface.co/rows?dataset=biglam/loc_beyond_words&config=default&split=validation"
"""Pages of American newspapers of 1900 to 1919 from the Library of Congress, with their pictures marked by people: Beyond
Words, which everybody may use (CC0)."""


# What is on these has been looked at: some old newspapers show people as nobody should.
NEWSPAPERS_SHOWN = (699, 531, 588, 564)
# Which of their pictures is a portrait.
SHOWN_PORTRAIT = 2


def newspaper(row: int) -> tuple[bytes, str]:
    """A page of a newspaper, and a PAGE XML file that says where its pictures are and not what they show."""
    with urlopen(f"{NEWSPAPERS}&offset={row}&length=1", timeout=60) as answer:
        page = json.load(answer)["rows"][0]["row"]
    with urlopen(page["image"]["src"], timeout=60) as answer:
        scan = answer.read()
    regions = []
    for number, thing in enumerate(page["objects"]):
        x, y, w, h = map(round, thing["bbox"])
        # Headlines and advertisements are marked as well.
        if thing["category_id"] < 5:
            corners = f"{x},{y} {x + w},{y} {x + w},{y + h} {x},{y + h}"
            regions.append(f'<ImageRegion id="r{number}"><Coords points="{corners}"/></ImageRegion>')
    size = f'imageWidth="{page["width"]}" imageHeight="{page["height"]}"'
    return scan, f'<PcGts><Page {size}>{"".join(regions)}</Page></PcGts>'


def open_newspapers(camera: Camera, rows: tuple[int, ...] = NEWSPAPERS_SHOWN, called: str = "") -> None:
    """Some newspapers as a volume, and the pictures on them side by side."""
    files: list[dict[str, object]] = []
    for number, row in enumerate(rows, 1):
        scan, text = newspaper(row)
        files.append({"name": f"{called}{number}.jpg", "mimeType": "image/jpeg", "buffer": scan})
        files.append({"name": f"{called}{number}.xml", "mimeType": "text/xml", "buffer": text.encode()})
    camera.volumes()
    camera.page.locator("[data-start] input[type=file]").first.set_input_files(files)
    camera.click("[data-shows] [data-value=pictures]")


@shot()
def volume_pictures(camera: Camera) -> None:
    """The pictures of some newspapers side by side, with what the model takes them for."""
    open_newspapers(camera)
    camera.click("[data-action=suggest-kinds]")
    camera.page.locator("[data-action=accept-kinds]").wait_for(timeout=170_000)
    camera.page.evaluate("document.querySelectorAll('[data-sonner-toast] [data-close-button]').forEach((e) => e.click())")
    camera.settle()
    camera.window()


@shot()
def similar_pictures(camera: Camera) -> None:
    """The portraits in those newspapers come first, when one is asked for. The model is downloaded for it."""
    open_newspapers(camera)
    camera.page.locator("[data-picture]").nth(SHOWN_PORTRAIT).locator("[data-action=similar]").click()
    camera.page.get_by_role("button", name="Show in page order").wait_for(timeout=170_000)
    camera.page.evaluate("document.querySelectorAll('[data-sonner-toast] [data-close-button]').forEach((e) => e.click())")
    camera.settle()
    camera.window()


@shot()
def find_pictures(camera: Camera) -> None:
    """The maps in those newspapers come first, when they are asked for in words. The model is downloaded for it."""
    open_newspapers(camera)
    field = camera.page.get_by_role("searchbox", name="Find pictures of")
    field.fill("a map")
    field.press("Enter")
    camera.page.get_by_role("button", name="Show in page order").wait_for(timeout=170_000)
    camera.page.evaluate("document.querySelectorAll('[data-sonner-toast] [data-close-button]').forEach((e) => e.click())")
    camera.settle()
    # The first row alone: of the pictures below it, one has a caption that is not for a guide.
    camera.window(428)


@shot()
def search_pictures(camera: Camera) -> None:
    """The maps in two volumes of newspapers come first. The model is downloaded for it."""
    open_newspapers(camera, NEWSPAPERS_SHOWN[:2], "Newspaper A, page ")
    open_newspapers(camera, NEWSPAPERS_SHOWN[2:], "Newspaper B, page ")
    camera.open("/search", "[data-search-all]")
    camera.page.get_by_role("radio", name="Pictures", exact=True).click()
    camera.search("a map")
    camera.page.get_by_role("button", name="Show in page order").wait_for(timeout=170_000)
    camera.page.evaluate("document.querySelectorAll('[data-sonner-toast] [data-close-button]').forEach((e) => e.click())")
    camera.settle()
    # The first row alone: of the pictures below it, one has a caption that is not for a guide.
    camera.window(394)


@shot()
def search_all(camera: Camera) -> None:
    """A search through all volumes, where only lines with a person in them are asked for."""
    camera.example("2-left")
    camera.click("[data-action=tags]")
    camera.tag("person", "Tobias Johansson", 1, 2)
    camera.tag("person", "A. Svensson", 1, 2)
    camera.open("/search", "[data-search-all]")
    camera.settle(2000)
    camera.search("Johansson")
    tick(camera, "tags", "person")
    camera.settle(3000)
    camera.window(680)


@shot()
def search_meaning(camera: Camera) -> None:
    """What a page is about is found, though it has none of the words. The model is downloaded for it."""
    camera.open("/search", "[data-search-all]")
    camera.page.get_by_role("radio", name="Meaning", exact=True).click()
    camera.page.locator("[data-by-meaning] [aria-description*='8 pages are ready']").wait_for(timeout=120_000)
    camera.search("stöld av metall")
    camera.settle(8000)
    camera.window(680)


@shot()
def gallery_search(camera: Camera) -> None:
    camera.gallery()
    camera.search("Johansson")
    camera.settle(2000)
    camera.window(480)


@shot()
def replace(camera: Camera) -> None:
    """A word replaced in a volume: before, with every place it stands in, and after."""
    camera.open("/search", "[data-search-all]")
    camera.settle(2000)
    camera.search("zink")
    camera.settle(2000)
    camera.click("[data-action=replace-open]")
    camera.page.locator("[data-replace-by]").fill("zinc")
    camera.page.locator("[data-replace-crop=here]").first.wait_for()
    camera.settle(2000)
    camera.window()
    camera.click("[data-action=replace]")
    camera.settle()
    camera.window(part="done")


@shot()
def volume_menu(camera: Camera) -> None:
    """The menu of a volume from the archive, of which only some pages are open."""
    choose_some(camera)
    camera.click("[data-action=open-chosen]")
    camera.settle(4000)
    camera.click("[data-volume-menu]")
    camera.settle()
    camera.over("[data-volume-menu]", "[role=menu]", margin=40)


@shot()
def kept_here(camera: Camera) -> None:
    """All that is kept: the examples, some pages from the archive, and the model for tags, which is downloaded for this."""
    choose_some(camera)
    camera.click("[data-action=open-chosen]")
    camera.settle(4000)
    camera.example("2-left")
    camera.click("[data-action=tags]")
    camera.click("[data-action=suggest-tags]")
    camera.page.locator("[data-action=suggestions-begin]").wait_for(timeout=90_000)
    camera.volumes()
    camera.page.get_by_role("button", name="Settings").click()
    camera.page.get_by_role("menuitem", name="Kept on this computer").click()
    camera.settle(2000)
    camera.dialog()


@shot()
def cut(camera: Camera) -> None:
    camera.example("2")
    camera.page.keyboard.press("c")
    camera.settle(2000)
    camera.window()


@shot()
def crop_corners(camera: Camera) -> None:
    """A leaf that lies a little askew, each corner pulled to its own."""
    camera.example("3")
    camera.page.keyboard.press("c")
    camera.click("[data-scan-as=crop]")
    camera.page.get_by_text("Free corners", exact=True).click()
    camera.settle(1000)
    for corner, (x, y) in enumerate(LEAF):
        grip = camera.page.locator(f"[data-corner='{corner}']")
        grip.hover()
        stage = camera.page.locator("[data-testid=scan-marks]").bounding_box()
        assert stage
        camera.page.mouse.down()
        camera.page.mouse.move(stage["x"] + x * stage["width"], stage["y"] + y * stage["height"], steps=4)
        camera.page.mouse.up()
    camera.settle(500)
    camera.window()


@shot()
def cut_several(camera: Camera) -> None:
    camera.open("/viewer?volume=examples", "[data-gallery]")
    for name in ("1", "3", "4"):
        camera.page.get_by_role("link", name=re.compile(f"^Page {name} ")).focus()
        camera.page.keyboard.press("Space")
    camera.click("[data-action=arrange-picked]")
    camera.click("[data-scan-as=crop]")
    camera.settle(2000)
    camera.window()


# A page and its text


@shot()
def page(camera: Camera) -> None:
    camera.example("2")
    camera.line("gripit zing").hover()
    camera.page.wait_for_timeout(600)
    camera.window()


@shot()
def overview(camera: Camera) -> None:
    """The window of a page, with a number at each part that the guide explains."""
    camera.example("2")
    camera.line("gripit zing").hover()
    camera.page.wait_for_timeout(600)
    camera.number(
        ("[data-parts] a >> nth=2", "right"),
        ("header button[data-engine]", "left"),
        ("[data-tool=layers]", "below"),
        ("[role=toolbar] [data-action=transcribe]", "below"),
        ("[data-action=export]", "below"),
        ("nav:has([data-scan])", "corner"),
        ("[data-testid=page-stage]", "corner"),
        ("[data-action=versions]", "left"),
    )
    camera.window()


@shot()
def words(camera: Camera) -> None:
    """A page with a note in its margin, and a number at each thing that has a name in the guide."""
    camera.example("2-right")
    line, before = "[data-line]:has-text('August Anderson')", "[data-line]:has-text('dersson och')"
    camera.page.locator(line).first.hover()
    camera.page.wait_for_timeout(600)
    camera.number(
        ("[data-trail] a", "below"),
        ("[data-scan='examples/2'] img", "start"),
        ("[data-testid=block-chips] button >> nth=1", "right"),
        (f"{line} [data-number]", "left"),
        (f"{line} [data-word='1']", "right"),
        (f"{before} [aria-description*='sure of this line']", "left"),
    )
    camera.window()


@shot()
def similar(camera: Camera) -> None:
    camera.example("2")
    camera.search("zink~")
    camera.window()


@shot()
def other_words(camera: Camera) -> None:
    camera.example("1")
    camera.line("Mommouth").get_by_text("Mommouth").first.dblclick()
    camera.page.locator("[data-may-be]").wait_for()
    camera.settle()
    camera.window()


@shot()
def correct(camera: Camera) -> None:
    camera.example("2")
    camera.line("gripit zing").get_by_text("zing").first.dblclick()
    camera.settle()
    camera.window()


@shot()
def missing_line(camera: Camera) -> None:
    """A line of the letter is taken away, as if the model had left it out, and is being written."""
    camera.example("1")
    camera.line("jag får återigen").click()
    camera.page.keyboard.press("Delete")
    camera.click("[data-sonner-toast] [data-close-button]")
    camera.line("Må godt").click()
    camera.page.keyboard.press("e")
    camera.page.keyboard.press("End")
    camera.page.keyboard.press("Shift+Enter")
    camera.page.keyboard.type("jag får åter")
    camera.settle()
    camera.window()


@shot()
def marks(camera: Camera) -> None:
    """A piece of a page, once with each layer that a page reader's text can have."""
    camera.example("1")
    camera.zoom_in(3, 0.2, 0.11)
    # The keys that turn on the one and off what was there before.
    for kind, keys in (("regions", ""), ("words", "bw"), ("attention", "wa")):
        for key in keys:
            camera.page.keyboard.press(key)
        camera.settle()
        camera.piece(kind)


@shot(needs=("models",))
def marks_lines(camera: Camera) -> None:
    """The same piece, read by a line model."""
    camera.choose("swedish-lion")
    camera.read(EXAMPLES / "letter-1882.jpg")
    camera.wait_until_read()
    camera.zoom_in(3, 0.2, 0.11)
    camera.piece("lines")


@shot()
def compare_with(camera: Camera) -> None:
    """The choice of the model that is to read the page as well."""
    # High enough for the whole list.
    camera.page.set_viewport_size({**WINDOW, "height": 900})
    camera.read_with_lion()
    camera.settle()
    camera.dialog()


@shot(needs=("models",))
def compare(camera: Camera) -> None:
    """The letter as two models have read it: both texts beside the page, on the full screen, and in the list of its
    texts."""
    camera.read_with_lion()
    camera.click("[data-action=read-with]")
    camera.download()
    camera.page.locator("[data-compare]").wait_for(timeout=600_000)
    camera.wait_until_read()
    # Swedish Lion reads on the processor. The other text is of a model for the graphics card, which is chosen again.
    camera.name_a_card()
    camera.choose("page-reader")
    camera.example("1")
    camera.click("[data-action=compare]")
    # As much room for the text as there is: the two stand beside each other then.
    camera.page.locator("[data-divider=after]").press("End")
    camera.click("[data-pair]:has-text('erhållit')")
    camera.settle()
    camera.window()
    camera.page.keyboard.press("Shift+F")
    camera.settle()
    camera.window(part="full")
    camera.page.keyboard.press("Escape")
    camera.click("[data-action=compare-end]")
    camera.click("[data-action=versions]")
    camera.settle()
    camera.over("[data-action=versions]", "[data-versions]", part="texts", margin=12)


@shot()
def transcription(camera: Camera) -> None:
    """One that was typed beside what the model has read, and the dialog for those of a whole volume."""
    camera.example("1")
    camera.click("[data-action=versions]")
    with camera.page.expect_file_chooser() as asked:
        camera.click("[data-versions] [data-action=import]")
    asked.value.set_files([TYPED / "letter-1882.txt"])
    camera.page.locator("[data-divider=after]").press("End")
    # The keyboard is on the edge between the panes since then, with a ring round it.
    camera.page.evaluate("document.activeElement.blur()")
    camera.settle()
    camera.window()
    camera.gallery()
    camera.menu("Import transcriptions")
    camera.settle()
    camera.dialog(part="volume")


@shot(needs=("models",))
def readings(camera: Camera) -> None:
    """How much two models got wrong on the pages of which there is a transcription."""
    camera.choose("swedish-lion")
    for page in ("1", "6"):
        camera.example(page)
        camera.click("[role=toolbar] [data-action=transcribe]")
        camera.page.locator("[data-sonner-toast]", has_text="The former text is kept").wait_for(timeout=600_000)
    camera.gallery()
    camera.menu("Import transcriptions")
    camera.page.locator("[data-import] input[type=file]").first.set_input_files(sorted(TYPED.glob("*.txt")))
    camera.page.get_by_role("button", name="Compare readings").click()
    camera.page.locator("[data-accuracy] [data-scan]").first.wait_for()
    camera.settle()
    camera.dialog()


@shot()
def layers(camera: Camera) -> None:
    """All that can be drawn on a page, at once, and the menu that it is chosen in."""
    camera.example("1")
    camera.page.keyboard.press("w")
    camera.page.keyboard.press("a")
    camera.click("[data-tool=layers]")
    camera.settle()
    camera.window()


@shot()
def picture(camera: Camera) -> None:
    camera.example("2")
    camera.click("[data-tool=picture]")
    camera.settle()
    camera.window()


@shot()
def next_page(camera: Camera) -> None:
    """The other lines that the model was unsure of are right, and the notice names the next page that has some."""
    correct_letter(camera)
    told = camera.page.locator("[data-sonner-toast]", has_text="page 2")
    # One press for each line that is left, and one more that says that there is none.
    for _ in range(6):
        if told.is_visible():
            break
        camera.page.keyboard.press("k")
        camera.page.wait_for_timeout(300)
    told.wait_for()
    camera.settle()
    camera.window()


@shot()
def filter(camera: Camera) -> None:
    camera.example("1")
    camera.click("[data-action=filter]")
    tick(camera, "states", "unsure")
    camera.settle()
    camera.window()


@shot()
def sort_lines(camera: Camera) -> None:
    """A page with several regions, the least sure lines first in each."""
    camera.example("2-right")
    camera.click("[data-sort=certainty]")
    camera.settle()
    camera.window()


@shot()
def tags(camera: Camera) -> None:
    """Who and what is named in the police report, and the list of the volume."""
    camera.example("1")
    camera.click("[data-action=tags]")
    camera.tag("place", "Mommouth", 0, 0)
    camera.tag("date", "Mommouth", 1, 2)
    camera.example("2-right")
    camera.tag("person", "Svensson,", 0, 0)
    camera.tag("place", "Gtbg den 9", 3, 3)
    camera.example("2-left")
    camera.tag("date", "Larsson den 6", 3, 5)
    camera.tag("person", "Larsson den 6", 2, 2)
    camera.tag("person", "A. Svensson", 1, 2)
    camera.tag("person", "Tobias Johansson", 1, 2)
    camera.settle()
    camera.window()
    camera.click("[data-action=words-leave]")
    camera.click("[data-volume-menu]")
    camera.page.get_by_role("menuitem", name="List of tags in the volume").click()
    camera.settle()
    camera.dialog("list")


@shot()
def tags_suggested(camera: Camera) -> None:
    """What the model takes for names on the police report. It is downloaded for this."""
    camera.example("2-left")
    camera.click("[data-action=tags]")
    camera.click("[data-action=suggest-tags]")
    camera.page.locator("[data-action=suggestions-begin]").click(timeout=90_000)
    camera.settle()
    camera.click("[data-action=suggestion-yes]")
    camera.settle()
    camera.window()


@shot()
def tags_volume(camera: Camera) -> None:
    """What is suggested on all of the examples. The model is downloaded for this."""
    camera.gallery()
    camera.click("[data-gallery] [data-action=tags]")
    camera.click("[data-action=suggest-pages]")
    camera.page.get_by_text("Every page is looked through").wait_for(timeout=120_000)
    camera.settle()
    camera.window()


@shot()
def region(camera: Camera) -> None:
    camera.example("2-right")
    camera.click("[data-testid=block-chips] button >> nth=1")
    camera.settle()
    camera.window()


def from_menu(camera: Camera, region: int, *entries: str) -> None:
    """Opens the menu of a region in the text, and goes to an entry, or by that to one of the menu beside it."""
    camera.page.locator("[data-text-list]").get_by_role("button", name=f"More for {region} ").click()
    for entry in entries:
        camera.page.locator("[role=menu] [role^=menuitem]", has_text=entry).hover()
        camera.page.wait_for_timeout(800)


@shot()
def kind(camera: Camera) -> None:
    """The note in the margin, which the model took for plain text, and the kinds that it can be given."""
    camera.example("2-right")
    # High enough for all kinds.
    camera.page.set_viewport_size({"width": 1080, "height": 760})
    camera.click("[data-testid=block-chips] button >> nth=1")
    from_menu(camera, 2, "Kind of region", "Marginal note")
    camera.part(0, 0, 1080, 760)


@shot()
def read_part(camera: Camera) -> None:
    """The region tool, and a frame that is being drawn with it round the first lines of a letter."""
    camera.example("1")
    camera.zoom_in(2, 0.3, 0.05)
    camera.page.keyboard.press("r")
    stage, mouse = camera.page.locator("[data-testid=page-stage]").bounding_box() or {}, camera.page.mouse
    mouse.move(stage["x"] + 60, stage["y"] + 64)
    mouse.down()
    mouse.move(stage["x"] + 392, stage["y"] + 224, steps=12)
    camera.page.wait_for_timeout(800)
    camera.number(("[data-tool=region]", "below"))
    camera.corner(640, 480)


@shot()
def read_and_save(camera: Camera) -> None:
    """The window for a volume of which nothing is read yet."""
    camera.volumes()
    files = [EXAMPLES / f"{name}.jpg" for name in ("letter-1882", "moving-certificate-1773", "royal-letter")]
    camera.page.locator("[data-start] input[type=file]").first.set_input_files(files)
    camera.click("[data-gallery] [data-action=export]")
    camera.settle()
    camera.dialog()


@shot()
def export(camera: Camera) -> None:
    camera.example("2")
    camera.click("[data-action=export]")
    camera.settle()
    camera.dialog()


ONE_SECTION = """([id, wanted]) => {
	const heading = document.getElementById(id);
	const below = [];
	for (let next = heading.nextElementSibling; next && !/^H\\d$/.test(next.tagName); next = next.nextElementSibling)
		if (next.matches(wanted) || next.querySelector(wanted)) below.push(next);
	heading.closest('article').replaceChildren(heading, ...below);
	document.querySelector('.md-path')?.remove();
}"""


def in_print(camera: Camera, address: str, section: str, wanted: str = "*", **paper: str) -> dict[str, object]:
    """One section of a page of this very guide as a PDF: its heading, and what is wanted of what stands below it."""
    guide = ROOT / f"site/{address}/index.html"
    if not guide.exists():
        raise FileNotFoundError("The page is one of the guide's own: run `make docs-build` first")
    camera.page.goto(guide.as_uri())
    camera.page.evaluate(ONE_SECTION, [section, wanted])
    camera.page.wait_for_timeout(1500)
    pdf = camera.page.pdf(print_background=True, page_ranges="1", **paper)
    return {"name": "guide.pdf", "mimeType": "application/pdf", "buffer": pdf}


def read_in_print(camera: Camera, *section: str, **paper: str) -> None:
    """Read the table of a printed page of the guide."""
    printed = in_print(camera, *section, **paper)
    camera.choose("print-reader")
    camera.read(printed)
    camera.page.locator("[data-cell]").first.wait_for(timeout=600_000)
    camera.wait_until_read()


A_LIST = """<!doctype html><style>
	body { margin: 170px 130px; font: 104px/1.3 Georgia, serif; background: #fbf7ec; }
	table { width: 100%; margin-top: 60px; border-collapse: collapse; }
	td { padding: 60px 0; border-bottom: 2px solid #0003; }
	td + td { text-align: right; }
</style>
<b>In the storehouse, 1 May</b><table>"""
"""A page with a table of two columns, made up for the guide."""

CELLS = """() => [...document.querySelectorAll('b, td')].map((cell) => {
	const words = document.createRange();
	words.selectNodeContents(cell);
	const { x, y, width: w, height: h } = words.getBoundingClientRect();
	return { text: cell.textContent, bbox: { x, y, w, h } };
})"""


def typed(camera: Camera, page: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """A page made up for the guide, whose picture takes the place of the first example: that example, and its cells."""
    letter = json.loads((EXAMPLES / "letter-1882.json").read_text(encoding="utf-8"))
    camera.page.set_viewport_size(letter["imageSize"])
    camera.page.set_content(page)
    cells = camera.page.evaluate(CELLS)
    picture = camera.page.screenshot(type="jpeg", quality=90, scale="css")
    camera.page.set_viewport_size(WINDOW)
    camera.page.route(
        "**/examples/**/letter-1882.jpg", lambda way: way.fulfill(body=picture, content_type="image/jpeg")
    )
    camera.page.route("**/examples/letter-1882.json", lambda way: way.fulfill(json=letter))
    letter["groups"][0]["rect"] = {"x": 90, "y": 130, "w": letter["imageSize"]["width"] - 180, "h": 1600}
    return letter, cells


@shot()
def like_a_table(camera: Camera) -> None:
    """A table as a model may write it, with a line for each cell."""
    stock = {"Rye": "12 barrels", "Barley": "31 barrels", "Peas": "4 barrels", "Salt": "9 sacks", "Herring": "7 kegs"}
    letter, cells = typed(camera, A_LIST + "".join(f"<tr><td>{what}<td>{much}" for what, much in stock.items()))
    had, letter["lines"] = letter["lines"][0], []
    for i, cell in enumerate(cells):
        box = cell["bbox"]
        looked = {"spot": [40, 40], "at": [box["x"] + box["w"] / 2, box["y"] + box["h"] / 2, 1]}
        word = {**cell, "certainty": 0.99, "looked": looked}
        line = {"id": i, "bbox": {**box, "confidence": 1}, "confidence": 0.99, "words": [word]}
        letter["lines"].append({**had, **line, "text": cell["text"]})
    letter["groups"][0]["lineIds"] = list(range(len(cells)))
    camera.example("1")
    camera.window(484)


@shot()
def tables_to_check(camera: Camera) -> None:
    """The gallery's filter on a table of three columns, in two rows of which the model has lost a cell."""
    stock = [("Rye", "12", "barrels"), ("Barley", "31", "barrels"), ("Salt", "9", "sacks"), ("Herring", "7", "kegs")]
    rows = "".join("<tr>" + "".join(f"<td>{cell}" for cell in row) for row in stock)
    letter, _ = typed(camera, A_LIST + rows)
    read = ["\t".join(row[:2] if row[0] in ("Salt", "Herring") else row) for row in stock]
    letter["lines"] = [{**letter["lines"][i], "text": text} for i, text in enumerate(read)]
    for line in letter["lines"]:
        line.pop("words", None)
    letter["groups"][0]["lineIds"] = [line["id"] for line in letter["lines"]]
    camera.gallery()
    camera.click("[data-action=filter]")
    camera.page.get_by_role("checkbox", name="Tables to check").check()
    camera.page.locator("[data-table-doubt]").hover()
    camera.page.wait_for_timeout(1200)
    camera.window()


@shot(needs=("models", "card"))
def table(camera: Camera) -> None:
    read_in_print(camera, "start/own-pages", "5-watch-it-read", format="A5")
    camera.page.locator("[data-cell]", has_text="1 to 2 minutes").hover()
    camera.page.wait_for_timeout(1200)
    camera.window()


@shot(needs=("models", "card"))
def order(camera: Camera) -> None:
    """The same page: the model writes the table after the paragraph that stands below it."""
    read_in_print(camera, "start/own-pages", "5-watch-it-read", format="A5")
    from_menu(camera, 4, "Earlier in the text")
    camera.window()


@shot(needs=("models", "card"))
def order_all(camera: Camera) -> None:
    """The same page, whose regions are pressed one after the other."""
    read_in_print(camera, "start/own-pages", "5-watch-it-read", format="A5")
    from_menu(camera, 4, "Put the regions in order")
    camera.page.get_by_role("menuitem", name="Put the regions in order").click()
    camera.page.locator("[data-stage-bar]").wait_for()
    for number in (1, 2):
        camera.page.locator("[data-testid=block-chips] [data-block]").nth(number - 1).click()
    camera.settle()
    camera.window()


@shot(needs=("models", "card"))
def table_large(camera: Camera) -> None:
    """A longer table. One of its rows is broken in two first, as a model may do it."""
    read_in_print(camera, "getting-started/other-models", "which-one", "table", width="230mm", height="330mm")
    # Wide enough for the page to stand beside the table.
    camera.page.set_viewport_size({"width": 1360, "height": 820})
    camera.click("[data-sonner-toast] [data-close-button]")
    camera.page.keyboard.press("Shift+T")
    camera.page.locator("[data-table-list] td", has_text="Apache 2.0").nth(1).click(button="right")
    camera.page.get_by_role("menuitem", name="Start a new row here").click()
    camera.settle()
    camera.part(0, 0, 1360, 820)
    # And high enough for the whole menu.
    camera.page.set_viewport_size({"width": 1360, "height": 1080})
    camera.page.locator("[data-table-list] [role=gridcell][aria-selected=true]").click(button="right")
    camera.settle()
    camera.over("[role=menu]", part="menu")


# Help


@shot(needs=("models", "card"))
def log(camera: Camera) -> None:
    camera.choose("page-reader")
    camera.read(EXAMPLES / "letter-1882.jpg")
    camera.wait_until_read()
    camera.click("[data-help]")
    camera.click("[data-action=log]")
    camera.page.get_by_text("Everything", exact=True).click()
    camera.page.set_viewport_size({**WINDOW, "height": 480})
    camera.settle()
    camera.dialog()


@shot(needs=("server",))
def trouble(camera: Camera) -> None:
    """The server was given another key since the app was connected to it."""
    camera.volumes()
    camera.connect()
    camera.done()
    camera.page.locator("[data-start] input[type=file]").first.set_input_files(EXAMPLES / "letter-1882.jpg")
    camera.page.locator("[role=toolbar] [data-action=transcribe]").wait_for()
    camera.settle(1500)
    camera.with_wrong_key()
    camera.click("[role=toolbar] [data-action=transcribe]")
    camera.page.get_by_text("does not let this app in").first.wait_for()
    camera.settle()
    camera.window()


@shot()
def lost_files(camera: Camera) -> None:
    """Files that were taken away before the app had copied them, as when a disk is unplugged."""
    camera.volumes()
    camera.page.evaluate(HOLD_THE_COPYING)
    with tempfile.TemporaryDirectory() as temporary:
        folder = Path(
            shutil.copytree(EXAMPLES, Path(temporary) / "Letters", ignore=shutil.ignore_patterns("*.json", "small"))
        )
        camera.page.locator("[data-start] input[webkitdirectory]").set_input_files(folder)
        camera.page.locator("[data-action=read-volume]").first.wait_for()
        camera.settle()
        for name in ("norwegian-letter", "royal-letter"):
            (folder / f"{name}.jpg").unlink()
        camera.page.evaluate("globalThis.released = true")
        camera.page.locator("header [data-action=lost-files]").wait_for()
        camera.settle(2500)
        camera.window()


@shot()
def report(camera: Camera) -> None:
    camera.page.add_init_script(ORDINARY)
    camera.example("2")
    camera.click("[data-help]")
    camera.click("[data-action=report]")
    camera.settle()
    camera.dialog()


@shot(needs=("telemetry",))
def notice(camera: Camera) -> None:
    """What people see where the site shares usage data."""
    camera.page.goto(camera.options.telemetry or "")
    camera.page.get_by_role("button", name="Do not share").wait_for()
    camera.settle()
    camera.over("[data-sonner-toast]")


# What reads


def show_models(camera: Camera, trait: str, height: int) -> None:
    camera.page.set_viewport_size({**WINDOW, "height": height})
    camera.volumes()
    camera.click("header button[data-engine]")
    camera.page.locator(f"[data-computer={trait}]").wait_for()
    camera.settle()
    camera.dialog()


@shot(has_card=False)
def without_card(camera: Camera) -> None:
    show_models(camera, "noCard", 950)


@shot()
def read_with(camera: Camera) -> None:
    show_models(camera, "card", 900)


@shot()
def claude(camera: Camera) -> None:
    # High enough for all of it: in a lower window the title goes out of sight.
    camera.page.set_viewport_size({**WINDOW, "height": 860})
    camera.volumes()
    camera.click("header button[data-engine]")
    camera.page.get_by_role("tab", name="With Claude").click()
    camera.settle()
    camera.dialog()


@shot(needs=("server",))
def server(camera: Camera) -> None:
    # High enough for the message too: in a lower window the title goes out of sight.
    camera.page.set_viewport_size({**WINDOW, "height": 820})
    camera.volumes()
    camera.connect(lambda: camera.dialog("key"))
    camera.dialog()


@shot(needs=("server",))
def prompt(camera: Camera) -> None:
    camera.volumes()
    camera.connect()
    camera.click("[data-prompt] summary, [data-prompt] button")
    camera.settle()
    camera.dialog()


@shot(needs=("server",))
def ask_regions(camera: Camera) -> None:
    """A printed page as a general model reads it that was asked for regions, and where it can be asked something else."""
    printed = in_print(camera, "start/own-pages", "5-watch-it-read", format="A5")
    camera.volumes()
    camera.connect()
    camera.click("[data-ask-regions] [role=switch]")
    camera.done()
    camera.read(printed)
    camera.wait_until_read()
    camera.window()
    camera.click("[data-read-menu]")
    camera.click("[data-action=read-prompt]")
    words = camera.page.locator("[data-prompt-field] textarea")
    words.press("Control+End")
    words.press_sequentially(" Leave out the page's number.")
    camera.settle()
    camera.dialog(part="prompt")


def open_volume(camera: Camera) -> None:
    """Six scans that nobody has read, with eight pages, and a server that can."""
    camera.volumes()
    camera.connect()
    camera.done()
    names = ("royal-letter", "letter-1882", "moving-certificate-1773", "norwegian-letter", "police-reports-1874")
    files = [EXAMPLES / f"{name}.jpg" for name in (*names, "ivan-the-terrible")]
    camera.page.locator("[data-start] input[type=file]").first.set_input_files(files)
    camera.page.locator("[data-action=read-volume]").first.wait_for()
    camera.settle(4000)


@shot(needs=("server",))
def reading_volume(camera: Camera) -> None:
    open_volume(camera)
    camera.slowly(30_000)
    camera.click("[data-action=read-volume]")
    camera.page.get_by_text("Reading 4 of 8").first.wait_for(timeout=60_000)
    camera.settle(400)
    camera.window()


@shot(needs=("server",))
def bell(camera: Camera) -> None:
    """The top right corner of the window while a volume is read, with the bell on."""
    # What is not named here counts as refused from then on.
    camera.page.context.grant_permissions(["notifications", "local-network-access"])
    open_volume(camera)
    # So wide that the model's name has room, too.
    camera.page.set_viewport_size({**WINDOW, "width": 1440})
    camera.slowly(30_000)
    camera.click("[data-action=read-volume]")
    camera.click("header [data-action=bell]")
    camera.page.get_by_text("Reading 4 of 8").first.wait_for(timeout=60_000)
    camera.page.mouse.move(700, 500)
    camera.settle(400)
    # As high as the bar that it is in.
    camera.over("header [data-tip-side=left]", margin=8)


@shot(needs=("server",))
def away(camera: Camera) -> None:
    """The server is gone in the middle of a volume."""
    open_volume(camera)
    camera.columns(6)
    camera.slowly(20_000)
    camera.click("[data-action=read-volume]")
    camera.page.get_by_text("Reading 1 of 8").first.wait_for(timeout=60_000)
    # What it has begun to answer still comes.
    camera.settle(1500)
    camera.without_server()
    camera.page.locator("[data-away]").first.wait_for(timeout=120_000)
    camera.settle(1500)
    camera.window(484)


@shot(needs=("models", "card"))
def reading(camera: Camera) -> None:
    """Half a page is written, and the place is lit where the model looks."""
    camera.page.add_init_script(HALF_AN_ANSWER)
    camera.choose("page-reader")
    # The light moves with the reading, and is left out where less motion is asked for.
    camera.page.emulate_media(reduced_motion="no-preference")
    camera.read(EXAMPLES / "letter-1882.jpg")
    camera.page.locator("[data-line]").nth(11).wait_for(timeout=600_000)
    camera.page.wait_for_timeout(600)
    camera.window()
    camera.part(200, 296, *STEP, part="step")


@shot(needs=("models", "card"))
def slow_card(camera: Camera) -> None:
    """The model looks at the page, for which a slow card needs a while."""
    camera.page.add_init_script(SLOW_CARD)
    camera.choose("page-reader")
    camera.read(EXAMPLES / "letter-1882.jpg")
    camera.page.get_by_text("its text begins to appear here").first.wait_for(timeout=600_000)
    camera.settle()
    camera.window(600)


# Taking them


def context_for(playwright: Playwright, needs: tuple[str, ...], options: Options, temporary: str) -> BrowserContext:
    folder = options.models if "models" in needs and options.models else temporary
    context = playwright.chromium.launch_persistent_context(
        folder,
        channel="chromium",
        args=CARD if "card" in needs else [],
        viewport=WINDOW,
        device_scale_factor=DENSITY,
        locale="en-US",
    )
    if "card" in needs:
        context.add_init_script(DRAWN_WITHOUT_CARD)
    return context


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*", metavar="NAME", help=", ".join(SHOTS))
    parser.add_argument("--app", default="http://localhost:5173")
    parser.add_argument("--out", type=Path, default=ROOT / "docs/images")
    parser.add_argument("--server")
    parser.add_argument("--key", default="choose-a-key")
    parser.add_argument("--models", type=Path)
    parser.add_argument("--card", action="store_true")
    parser.add_argument("--telemetry")
    given = vars(parser.parse_args())
    names = given.pop("names") or list(SHOTS)
    options = Options(**given)
    with sync_playwright() as playwright:
        for name in names:
            wanted = SHOTS[name]
            take, needs = wanted.take, wanted.needs
            missing = [f"--{need}" for need in needs if not getattr(options, need)]
            if missing:
                print(f"{name:20} left out: it needs {' and '.join(missing)}")
                continue
            with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temporary:
                context = context_for(playwright, needs, options, temporary)
                try:
                    page = context.pages[0]
                    page.set_default_timeout(TIMEOUT)
                    camera = Camera(page, options, name)
                    if "models" in needs:
                        camera.anew()
                    elif wanted.has_card:
                        camera.name_a_card()
                    take(camera)
                finally:
                    context.close()


if __name__ == "__main__":
    main()
