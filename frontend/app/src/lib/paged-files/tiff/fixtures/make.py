# /// script
# requires-python = ">=3.13"
# dependencies = ["imagecodecs==2026.11.11", "numpy==2.5.5", "pillow==13.0.0", "tifffile==2026.12.12"]
# ///
"""Writes the TIFFs that the tests read, with libtiff (Pillow) and with tifffile: `uv run make.py`.

What is on them follows the formulas in `../pieces.test.ts`.
"""

from pathlib import Path

import numpy as np
import tifffile
from PIL import Image, TiffImagePlugin

HERE = Path(__file__).parent

y, x = np.mgrid[0:40, 0:48]
grey = ((x * 5 + y * 3) & 255).astype(np.uint8)
rgb = np.stack([x * 5, y * 6, (x * 3 + y * 4) & 255], axis=2).astype(np.uint8)
grey16 = (grey.astype(np.uint16) << 8) | ((x * y) & 255).astype(np.uint16)
rgb16 = (rgb.astype(np.uint16) << 8) | ((x * y) & 255)[..., None].astype(np.uint16)
inks = np.stack([x * 5, y * 6, x + y, (x + y) & 63], axis=2).astype(np.uint8)

row, column = np.mgrid[0:24, 0:2600]
black = np.where(
    row < 8,
    (column * (row + 3)) % 97 < row * 14,
    np.where(
        row < 16,
        (column + row) % 40 < 12,
        np.where(
            row < 21, (column * column // 9 + row * column) % 11 < 5, column < row * 110
        ),
    ),
)


def pillow(name: str, picture: Image.Image, compression: str, **fields: int) -> None:
    info = TiffImagePlugin.ImageFileDirectory_v2()
    for number, value in fields.items():
        info[int(number.removeprefix("f"))] = value
    picture.save(HERE / name, "TIFF", compression=compression, tiffinfo=info)


def other(name: str, pixels: np.ndarray, **how: object) -> None:
    tifffile.imwrite(HERE / name, pixels, metadata=None, software=False, **how)


colours = Image.fromarray(rgb)
ink = Image.fromarray(~black)
for compression in ("tiff_lzw", "packbits", "jpeg", "tiff_adobe_deflate"):
    pillow(f"rgb-{compression.removeprefix('tiff_')}.tif", colours, compression)
pillow("fax-runs.tif", ink, "tiff_ccitt")
pillow("fax-marked.tif", ink, "group3")
pillow("fax-mixed.tif", ink, "group3", f292=1)
pillow("fax-differences.tif", ink, "group4")
pillow("ink-packbits.tif", ink, "packbits")
pillow("cmyk-lzw.tif", Image.fromarray(inks, "CMYK"), "tiff_lzw")

palette = Image.fromarray(((x + y) & 15).astype(np.uint8), "P")
palette.putpalette([part for i in range(16) for part in (i * 16, 255 - i * 16, i * 8)])
pillow("palette-lzw.tif", palette, "tiff_lzw")

other("rgb-plain.tif", rgb, photometric="rgb")
other("rgb-other-order.tif", rgb, photometric="rgb", byteorder=">")
other("rgb-big.tif", rgb, photometric="rgb", bigtiff=True)
other("rgb-predicted.tif", rgb, photometric="rgb", compression="lzw", predictor=True)
other(
    "rgb-tiles.tif", rgb, photometric="rgb", tile=(16, 32), compression="adobe_deflate"
)
other("rgb-tiles-jpeg.tif", rgb, photometric="rgb", tile=(32, 32), compression="jpeg")
other(
    "rgb-apart.tif",
    np.moveaxis(rgb, 2, 0),
    photometric="rgb",
    planarconfig="separate",
    rowsperstrip=16,
)
other(
    "rgb16-predicted.tif", rgb16, photometric="rgb", compression="lzw", predictor=True
)
other("grey16-other-order.tif", grey16, photometric="minisblack", byteorder=">")
other("grey-white-is-zero.tif", 255 - grey, photometric="miniswhite")
other("grey-zstd.tif", grey, photometric="minisblack", compression="zstd")

with tifffile.TiffWriter(HERE / "pages.tif") as pages:
    how = {
        "photometric": "minisblack",
        "metadata": None,
        "software": False,
        "compression": "lzw",
    }
    pages.write(grey, **how)
    pages.write(grey[::4, ::4], subfiletype=1, **how)
    pages.write(255 - grey, **how)
    pages.write(grey > 128, subfiletype=4, **how | {"photometric": "mask"})
    pages.write(grey // 2, **how)
