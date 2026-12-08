"""Makes the icons a browser shows next to the site's name: the Ø of Mode Zero, chalk on a black tile.

    python3 tools/favicon.py

Reads src/assets/mode-zero-symbol.svg (the Ø in full detail, made by tools/symbol.py) and writes
  public/favicon.svg           for browsers that take a drawing (Chrome, Firefox, Edge)
  public/favicon-32.png        for the ones that want a picture
  public/favicon.ico           16, 32 and 48, for whatever asks for /favicon.ico (a PDF's tab, some apps)
  public/apple-touch-icon.png  180, for a phone's home screen

A tab icon is 16 points tall. At that size the scribble of the Ø turns to gray dust, so the small
icons carry the Ø as one solid shape: the emblem's own outline, with the thin cracks closed and the
gaps inside the scribble filled, a touch heavier so it holds on a tab. The home-screen icon is large
enough for the real thing, so that one is the scribbled Ø itself.

After a change, raise the number behind "?v=" on the three icon links in src/layouts/Base.astro:
browsers hold on to a tab icon for a long time, and a new address makes them fetch the new one.

Needs: rsvg-convert, pillow, numpy, opencv, potracer.
"""
import io, subprocess
from pathlib import Path

import cv2
import numpy as np
import potrace
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src/assets/mode-zero-symbol.svg'
OUT = ROOT / 'public'
CHALK, BLACK = '#F2EEE6', '#000'

BOX = 512         # the drawing's own square; whole numbers in it are fine enough for any icon size
TALL = 0.88       # how much of the tile's height the Ø takes, tip of the slash to tip
ROUND = 0.18      # the tile's corners, as a share of its side
CRACK = 16        # cracks up to about twice this wide (in the emblem's 2684 tall drawing) close
HOLE = 40000      # a gap inside the scribble smaller than this is filled; the inside of the O is far larger
HEAVIER = 20      # how much the solid shape grows on every side
CALM = 8          # how much the outline is smoothed
TRACE = 0.34      # traced at this share of the size: fewer and calmer curves, a file of a few KB
TOUCH_TALL = 0.78  # the same for the home-screen icon, which has no corners of its own to keep clear of


def rsvg(svg: bytes, size: int) -> Image.Image:
    png = subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size)], input=svg, capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(png)).convert('RGBA')


def solid() -> tuple[np.ndarray, int, int]:
    """The Ø as one filled shape, as a mask at the emblem's full size."""
    png = subprocess.run(['rsvg-convert', str(SRC)], capture_output=True, check=True).stdout
    alpha = np.asarray(Image.open(io.BytesIO(png)).convert('RGBA'))[..., 3]
    h, w = alpha.shape
    disc = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    m = (alpha > 76).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, disc(CRACK))
    shapes, family = cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    for i, shape in enumerate(shapes):
        if family[0][i][3] != -1 and cv2.contourArea(shape) < HOLE:
            cv2.drawContours(m, shapes, i, 1, cv2.FILLED)
    count, label, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    m = np.isin(label, [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] > 4000]).astype(np.uint8)  # no loose specks
    m = cv2.dilate(m, disc(HEAVIER))
    m = (cv2.GaussianBlur(m.astype(np.float32), (0, 0), CALM) > 0.5).astype(np.uint8)
    return m, w, h


def outline(m: np.ndarray, w: int, h: int) -> str:
    """The mask as one path, placed in the middle of the BOX square."""
    small = cv2.resize(m.astype(np.float32), (round(w * TRACE), round(h * TRACE)), interpolation=cv2.INTER_AREA) > 0.5
    scale = BOX * TALL / h / TRACE
    left, top = (BOX - w * BOX * TALL / h) / 2, BOX * (1 - TALL) / 2
    at = lambda p: f'{left + p.x * scale:.0f} {top + p.y * scale:.0f}'
    d = []
    # potracer traces what is False in a boolean array, so the mask goes in turned around
    for curve in potrace.Bitmap(~small).trace(turdsize=20, alphamax=1.0, opticurve=True, opttolerance=1.0):
        d.append(f'M{at(curve.start_point)}')
        for part in curve.segments:
            d.append(f'L{at(part.c)}L{at(part.end_point)}' if part.is_corner else f'C{at(part.c1)} {at(part.c2)} {at(part.end_point)}')
        d.append('Z')
    return ''.join(d)


def main() -> None:
    m, w, h = solid()
    d = outline(m, w, h)
    tile = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {BOX} {BOX}"><title>Mode Zero</title>'
            f'<rect width="{BOX}" height="{BOX}" rx="{BOX * ROUND:.0f}" fill="{BLACK}"/>'
            f'<path fill="{CHALK}" fill-rule="evenodd" d="{d}"/></svg>')
    (OUT / 'favicon.svg').write_text(tile)
    rsvg(tile.encode(), 32).save(OUT / 'favicon-32.png', optimize=True)
    rsvg(tile.encode(), 48).save(OUT / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)],
                                 append_images=[rsvg(tile.encode(), 16), rsvg(tile.encode(), 32)])

    # the home-screen icon: the scribbled Ø itself, on a full black square (the phone rounds the corners)
    emblem = SRC.read_text()
    inner = emblem[emblem.index('>') + 1:emblem.rindex('</svg>')].replace('<title>Mode Zero</title>', '')
    side, tall = h / TOUCH_TALL, h
    x, y = (side - w) / 2, (side - tall) / 2
    touch = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {side:.0f} {side:.0f}"><rect width="100%" height="100%" fill="{BLACK}"/>'
             f'<g fill="{CHALK}" transform="translate({x:.0f} {y:.0f})">{inner}</g></svg>')
    big = rsvg(touch.encode(), 720).convert('RGB')
    big.resize((180, 180), Image.LANCZOS).save(OUT / 'apple-touch-icon.png', optimize=True)

    for name in ('favicon.svg', 'favicon-32.png', 'favicon.ico', 'apple-touch-icon.png'):
        print(name, (OUT / name).stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
