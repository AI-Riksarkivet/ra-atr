# /// script
# requires-python = ">=3.12"
# dependencies = ["torch", "numpy", "pillow", "pyarrow", "pydantic", "onnx>=1.17"]
# ///
"""Trains the network that says whether anything is written on a page, and writes it as one ONNX graph with its weights.

    uv run tools/page-prep/empty.py train PAGES.parquet   # writes frontend/packages/reading/graphs/empty.onnx
    uv run tools/page-prep/empty.py judge PAGES.parquet   # what the written graph says of pages of other volumes

PAGES.parquet has a row for each page: `volume`, `thumbnail` (a small picture of the page as a file, 256 pixels or more on
its longer side), `text` and `logprob` (what a page reader read there, and how sure it was). A page is empty where that
reader wrote nothing, and written where it wrote words that it was sure of. The rest teaches nothing. No pages come with
this repository: those that the graph was trained on belong to the archive.

Two networks are trained that differ in how faint a stroke may be to count, and the surer one that something is written
has the word: what one of them overlooks, the other mostly sees.
"""

from __future__ import annotations

import argparse
import io
import re
import zlib
from collections.abc import Iterator
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import torch
import torch.nn.functional as F
from PIL import Image
from pydantic import BaseModel, ConfigDict
from torch import Tensor, nn

OUT = Path(__file__).parents[2] / "frontend/packages/reading/graphs/empty.onnx"
WIDTH, HEIGHT = 192, 256
"""How much darker than its surroundings a stroke has to be, in shades of 256: once for each of the two networks."""
FLOORS = (1.5, 4.0)
EPOCHS, BATCH = 12, 256
FEW_LETTERS = 100


class Pages(BaseModel):
    model_config = ConfigDict(arbitrary_types_allowed=True)

    pictures: np.ndarray
    """Whether something is written there: 1, 0, or -1 where the reader was not sure."""
    written: np.ndarray
    letters: np.ndarray
    volumes: list[str]


def truth(text: str, logprob: float | None) -> tuple[int, int]:
    """Whether the page is written, and how many letters were read on it."""
    letters = len(re.findall(r"[^\W\d_]", text))
    signs = len(re.sub(r"\s|<[^>]*>", "", text))
    sure = -9.0 if logprob is None else logprob
    if signs == 0:
        return 0, letters
    return (1 if (letters >= 10 and sure > -0.6) or (signs >= 6 and sure > -0.3) else -1), letters


def small(file: bytes) -> np.ndarray:
    return np.asarray(Image.open(io.BytesIO(file)).convert("L").resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR))


def rows(path: Path) -> Iterator[dict]:
    for batch in pq.ParquetFile(path).iter_batches(4000, columns=["volume", "thumbnail", "text", "logprob"]):
        yield from (row for row in batch.to_pylist() if row["thumbnail"])


def pages_of(path: Path) -> Pages:
    pictures, known, volumes = [], [], []
    for row in rows(path):
        pictures.append(small(row["thumbnail"]))
        known.append(truth(row["text"] or "", row["logprob"]))
        volumes.append(row["volume"])
    written, letters = np.array(known).T
    return Pages(pictures=np.stack(pictures), written=written, letters=letters, volumes=volumes)


def apart(inside: int, out: int, stride: int) -> nn.Sequential:
    return nn.Sequential(
        nn.Conv2d(inside, inside, 3, stride, 1, groups=inside, bias=False),
        nn.BatchNorm2d(inside),
        nn.Conv2d(inside, out, 1, bias=False),
        nn.BatchNorm2d(out),
        nn.ReLU(),
    )


class Ink(nn.Module):
    """How surely something is written on a page, from below 0 (nothing) to above."""

    def __init__(self, floor: float) -> None:
        super().__init__()
        self.floor = floor
        self.first = nn.Sequential(nn.Conv2d(1, 16, 3, 2, 1, bias=False), nn.BatchNorm2d(16), nn.ReLU())
        shape = [(16, 24, 2), (24, 24, 1), (24, 40, 2), (40, 40, 1), (40, 64, 2), (64, 64, 1), (64, 96, 1)]
        self.blocks = nn.Sequential(*(apart(*each) for each in shape))
        self.last = nn.Conv2d(96, 1, 1)

    @staticmethod
    def around(x: Tensor) -> Tensor:
        return F.avg_pool2d(F.pad(x, (7, 7, 7, 7), mode="replicate"), 15, 1)

    def forward(self, page: Tensor) -> Tensor:
        # Against the paper round it, and for how much the picture changes there: faint ink on a pale scan counts as well.
        x = page.float()
        x = x - self.around(x)
        x = x / (self.around(x * x).sqrt() + self.floor)
        places = self.last(self.blocks(self.first(x))).flatten(1)
        # Six places with writing are enough, wherever they are.
        return places.topk(6, 1).values.mean(1)


class Both(nn.Module):
    def __init__(self, networks: list[Ink]) -> None:
        super().__init__()
        self.networks = nn.ModuleList(networks)

    def forward(self, page: Tensor) -> Tensor:
        return torch.stack([network(page) for network in self.networks]).amax(0)


def varied(pages: Tensor) -> Tensor:
    """The pages turned over, moved, enlarged, paler or darker, and with some noise."""
    x, n, device = pages.float(), len(pages), pages.device
    between = lambda low, high, *shape: torch.empty(n, *shape, device=device).uniform_(low, high)
    for axis in (2, 3):
        x = x.flip(axis) if torch.rand(1) < 0.5 else x
    moved = torch.zeros(n, 2, 3, device=device)
    moved[:, 0, 0] = moved[:, 1, 1] = between(0.85, 1.1)
    moved[:, :, 2] = between(-0.08, 0.08, 2)
    grid = F.affine_grid(moved, list(x.shape), align_corners=False)
    x = F.grid_sample(x, grid, padding_mode="border", align_corners=False)
    noise = torch.randn_like(x) * between(0, 2, 1, 1, 1)
    return ((x - 128) * between(-1.6, 0.3, 1, 1, 1).exp() + 128 + between(-25, 25, 1, 1, 1) + noise).clamp(0, 255)


def trained(floor: float, pictures: Tensor, written: Tensor, few: Tensor) -> Ink:
    network = Ink(floor).to(pictures.device)
    steps = EPOCHS * len(pictures) // BATCH
    optimizer = torch.optim.AdamW(network.parameters(), 3e-3, weight_decay=0.01)
    pace = torch.optim.lr_scheduler.OneCycleLR(optimizer, 6e-3, steps)
    # Half of what it sees is empty, and a fifth has a few words only: those are what it could take for empty.
    weights = torch.zeros(len(pictures), device=pictures.device)
    for share, kind in ((0.5, written == 0), (0.2, (written == 1) & few), (0.3, (written == 1) & ~few)):
        weights[kind] = share / kind.sum()
    for step in range(steps):
        chosen = torch.multinomial(weights, BATCH, replacement=True)
        loss = F.binary_cross_entropy_with_logits(network(varied(pictures[chosen])), written[chosen].float())
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        pace.step()
        if step % 500 == 0:
            print(f"{step} of {steps}: {loss.item():.4f}", flush=True)
    return network.eval()


def report(said: np.ndarray, pages: Pages) -> None:
    empty, written = pages.written == 0, pages.written == 1
    print(f"{written.sum()} written pages, {empty.sum()} empty ones, {len(set(pages.volumes))} volumes")
    for limit in (-5, -4, -3.5, -3, -2.5, -2, -1):
        left = said < limit
        long = (left & written & (pages.letters >= FEW_LETTERS)).sum()
        lost = (left & written).sum()
        print(f"{limit:5}: {(left & empty).sum() / empty.sum():.1%} of the empty found; written: {lost}, long: {long}")


@torch.no_grad()
def said_by(network: nn.Module, pictures: Tensor) -> np.ndarray:
    return torch.cat([network(part) for part in pictures.split(500)]).cpu().numpy()


def train(path: Path) -> None:
    torch.manual_seed(0)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    pages = pages_of(path)
    # Three volumes of ten are for judging: of a volume that it has seen it would know the paper.
    judged = np.array([zlib.crc32(volume.encode()) % 10 <= 2 for volume in pages.volumes])
    taught = torch.from_numpy(np.flatnonzero(~judged & (pages.written >= 0)))
    pictures = torch.from_numpy(pages.pictures)[:, None].to(device)
    written = torch.from_numpy(pages.written)[taught].to(device)
    few = torch.from_numpy(pages.letters < FEW_LETTERS)[taught].to(device)
    network = Both([trained(floor, pictures[taught], written, few) for floor in FLOORS]).eval()
    said = said_by(network, pictures)[judged]
    volumes = [volume for volume, is_judged in zip(pages.volumes, judged, strict=True) if is_judged]
    report(said, Pages(pictures=said, written=pages.written[judged], letters=pages.letters[judged], volumes=volumes))
    page = torch.zeros(1, 1, HEIGHT, WIDTH, dtype=torch.uint8)
    names = {"input_names": ["thumbnail"], "output_names": ["written"]}
    torch.onnx.export(network.cpu(), (page,), OUT, opset_version=17, dynamo=False, **names)
    print(f"{OUT}: {OUT.stat().st_size / 1000:.0f} kB")


def judge(path: Path) -> None:
    import onnxruntime

    pages = pages_of(path)
    session = onnxruntime.InferenceSession(OUT, providers=["CPUExecutionProvider"])
    said = [session.run(None, {"thumbnail": picture[None, None]})[0][0] for picture in pages.pictures]
    report(np.array(said), pages)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["train", "judge"])
    parser.add_argument("pages", type=Path)
    asked = parser.parse_args()
    {"train": train, "judge": judge}[asked.what](asked.pages)
