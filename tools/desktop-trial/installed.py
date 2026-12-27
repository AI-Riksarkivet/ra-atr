# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow==13.0.0"]
# ///
"""Installs the desktop app from the installer that was built, as a person does, and starts it.

    uv run tools/desktop-trial/installed.py     # after `make desktop`

It says whether the app's window shows its pictures, and keeps a picture of the screen. For what works in the app there is
`trial.py`.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageGrab

BUILT = Path(__file__).resolve().parents[2] / "frontend/app/src-tauri/target"

# A window that is still empty has a handful of colours, and the example pages on the app's first page have thousands.
COLOURS = 2000
WITHIN = 60


def install() -> Path:
    """From the newest of the installers for this computer. Gives the program that was installed."""

    def newest(kind: str) -> Path:
        return max(BUILT.glob(f"**/release/bundle/{kind}"), key=lambda it: it.stat().st_mtime)

    if sys.platform == "win32":
        subprocess.run([newest("nsis/*.exe"), "/S"], check=True)
        return Path(os.environ["LOCALAPPDATA"], "ra-atr", "ra-atr.exe")
    if sys.platform == "darwin":
        volume = Path("/Volumes/ra-atr trial")
        subprocess.run(["hdiutil", "attach", newest("dmg/*.dmg"), "-nobrowse", "-mountpoint", volume], check=True)
        app = Path("/Applications/ra-atr.app")
        shutil.rmtree(app, ignore_errors=True)
        shutil.copytree(volume / app.name, app, symlinks=True)
        subprocess.run(["hdiutil", "detach", volume], check=True)
        subprocess.run(["codesign", "--verify", "--deep", "--strict", "--verbose=2", app], check=True)
        return app / "Contents/MacOS/ra-atr"
    subprocess.run(["sudo", "apt-get", "install", "-y", newest("deb/*.deb")], check=True)
    return Path("/usr/bin/ra-atr")


def middle(screen: Image.Image) -> Image.Image:
    """Without its edges, where the app's icon comes before its window."""
    wide, high = screen.size
    return screen.crop((wide // 10, high // 10, wide * 9 // 10, high * 8 // 10))


def new_colours(before: Image.Image, now: Image.Image) -> int:
    """How many colours there are in the middle of the screen where it is not as it was."""
    before, now = middle(before), middle(now)
    changed = ImageChops.difference(before, now).convert("L").point(lambda by: 255 if by else 0)
    only = Image.composite(now, Image.new("RGB", now.size), changed)
    return len(only.getcolors(now.width * now.height) or [])


def main() -> int:
    said = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    said.add_argument("--picture", type=Path, default=BUILT / "installed.png", help="where the screen's picture goes")
    given = said.parse_args()
    given.picture.parent.mkdir(parents=True, exist_ok=True)

    program = install()
    before = ImageGrab.grab().convert("RGB")
    # On a Mac as from the Finder: what the system does with a new app only happens this way.
    start = ["open", "-W", "-n", program.parents[2]] if sys.platform == "darwin" else [program]
    app = subprocess.Popen(start)
    begun = time.monotonic()
    try:
        while True:
            time.sleep(1)
            seconds = time.monotonic() - begun
            screen = ImageGrab.grab().convert("RGB")
            screen.save(given.picture)
            colours = new_colours(before, screen)
            if colours >= COLOURS:
                print(f"{program} shows its first page after {seconds:.0f} seconds")
                return 0
            if app.poll() is not None:
                print(f"{program} has ended by itself after {seconds:.0f} seconds, with {app.returncode}")
                return 1
            if seconds > WITHIN:
                print(f"{program} runs, and {colours} colours are all that is new on the screen after {WITHIN} seconds")
                return 1
    finally:
        if sys.platform == "darwin":
            subprocess.run(["pkill", "-f", program], check=False)
        else:
            app.kill()


if __name__ == "__main__":
    sys.exit(main())
