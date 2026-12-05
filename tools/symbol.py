"""Turns the Mode Zero symbol (the Ø) into the vector that the site draws.

    python3 tools/symbol.py "<path to Mode_Zero-Symbol.png>"

Writes src/data/symbol.json (read by src/components/Symbol.astro) and
src/assets/mode-zero-symbol.svg (the same drawing as one plain file).

The PNG holds two things: the whole Ø (its transparency) and, inside it, the bright strokes that
were scribbled on top (its red channel). The drawing is traced in three parts:
  ink    everything that is always there
  faint  the lighter strokes of the original, drawn at reduced strength
  live   a number of single strokes from the top layer, each with the line it lies on, so the site
         can let them come and go one by one
Needs: pillow, numpy, opencv, scikit-image, potracer.
"""
import json, math, sys
from pathlib import Path

import cv2
import numpy as np
import potrace
from PIL import Image
from skimage.morphology import skeletonize

SRC = Path(sys.argv[1])
ROOT = Path(__file__).resolve().parent.parent
S = int(sys.argv[2]) if len(sys.argv) > 2 else 2  # trace at this many times the size, for cleaner edges
PAD = 8
LIVE = 16  # how many strokes come and go

im = Image.open(SRC).convert('RGBA')
x0, y0, x1, y1 = im.getbbox()
im = im.crop((x0 - PAD, y0, x1 + PAD, y1))
canvas = Image.new('RGBA', (im.width, im.height + 2 * PAD), (0, 0, 0, 0))
canvas.paste(im, (0, PAD))
im = canvas
W, H = im.size
big = im.resize((W * S, H * S), Image.BICUBIC)
arr = np.asarray(big).astype(np.float32)
alpha = arr[..., 3] / 255
red = arr[..., 0] / 255

solid = alpha >= 0.7
# the lighter strokes of the original, in two strengths
LEVELS = [(0.44, 0.7, 0.58), (0.18, 0.44, 0.3)]  # from, to, opacity
top = solid & (red > 0.5)  # the strokes scribbled on top


def run(mask, x, y, dx, dy, limit):
    """How far the mask goes on from (x, y) in direction (dx, dy)."""
    n = 0
    h, w = mask.shape
    while n < limit:
        xx, yy = int(round(x + dx * (n + 1))), int(round(y + dy * (n + 1)))
        if not (0 <= xx < w and 0 <= yy < h) or not mask[yy, xx]:
            break
        n += 1
    return n


# 1. candidate lines: straight runs in the skeleton of the top layer
skel = skeletonize(top).astype(np.uint8) * 255
found = cv2.HoughLinesP(skel, 1, np.pi / 360, threshold=22 * S, minLineLength=48 * S, maxLineGap=16 * S)
cands = []
for xa, ya, xb, yb in (found.reshape(-1, 4) if found is not None else []):
    length = math.hypot(xb - xa, yb - ya)
    dx, dy = (xb - xa) / length, (yb - ya) / length
    nx, ny = -dy, dx
    # width: the usual distance across the stroke, measured along the line
    widths, centre = [], []
    for t in np.linspace(0.05, 0.95, 40):
        px, py = xa + dx * length * t, ya + dy * length * t
        if not top[int(round(py)), int(round(px))]:
            continue
        a, b = run(top, px, py, nx, ny, 60 * S), run(top, px, py, -nx, -ny, 60 * S)
        widths.append(a + b + 1)
        centre.append((a - b) / 2)
    if len(widths) < 16:
        continue
    width = float(np.median(widths))
    shift = float(np.median(centre))
    if not (5 * S <= width <= 34 * S):
        continue
    xa, ya, xb, yb = xa + nx * shift, ya + ny * shift, xb + nx * shift, yb + ny * shift
    # grow both ends for as long as the stroke goes on
    fwd = run(top, xb, yb, dx, dy, 400 * S)
    back = run(top, xa, ya, -dx, -dy, 400 * S)
    xa, ya, xb, yb = xa - dx * back, ya - dy * back, xb + dx * fwd, yb + dy * fwd
    length = math.hypot(xb - xa, yb - ya)
    cands.append(dict(a=(xa, ya), b=(xb, yb), d=(dx, dy), n=(nx, ny), w=width, len=length))


def own_slices(c):
    """The parts of a line where the stroke is on its own (not crossing another top stroke)."""
    (xa, ya), (dx, dy), (nx, ny), w = c['a'], c['d'], c['n'], c['w']
    ok = []
    for i in range(int(c['len'])):
        px, py = xa + dx * i, ya + dy * i
        yy, xx = int(round(py)), int(round(px))
        if not (0 <= yy < top.shape[0] and 0 <= xx < top.shape[1]) or not top[yy, xx]:
            ok.append(False)
            continue
        across = run(top, px, py, nx, ny, int(w * 2)) + run(top, px, py, -nx, -ny, int(w * 2)) + 1
        ok.append(across <= w * 1.45)
    return np.array(ok, dtype=bool)


for c in cands:
    c['own'] = own_slices(c)
    c['score'] = float(c['own'].sum())

# 2. pick the strokes: long, on their own for most of their length, and spread over the symbol
cands = [c for c in cands if c['score'] >= 42 * S and c['own'].mean() > 0.28]
cands.sort(key=lambda c: -c['score'])
chosen = []
for c in cands:
    mx, my = (c['a'][0] + c['b'][0]) / 2, (c['a'][1] + c['b'][1]) / 2
    ang = math.atan2(c['d'][1], c['d'][0]) % math.pi
    clash = False
    for o in chosen:
        ox, oy = (o['a'][0] + o['b'][0]) / 2, (o['a'][1] + o['b'][1]) / 2
        oang = math.atan2(o['d'][1], o['d'][0]) % math.pi
        dang = min(abs(ang - oang), math.pi - abs(ang - oang))
        # the same stroke found twice, or two strokes right next to each other
        perp = abs((mx - o['a'][0]) * o['n'][0] + (my - o['a'][1]) * o['n'][1])
        if (dang < 0.12 and perp < (c['w'] + o['w'])) or math.hypot(mx - ox, my - oy) < 30 * S:
            clash = True
            break
    if not clash:
        chosen.append(c)
    if len(chosen) == LIVE:
        break

# 3. the pixels of each chosen stroke
def mask_width(c):
    return c['w'] * 1.32 + 8 * S


def band_of(c, width, a=None, b=None):
    """A straight-ended band along a stroke's line, as a mask."""
    out = np.zeros(top.shape, np.uint8)
    (xa, ya), (xb, yb) = a or c['a'], b or c['b']
    (nx, ny), hw = c['n'], width / 2
    quad = np.array([[xa + nx * hw, ya + ny * hw], [xb + nx * hw, yb + ny * hw], [xb - nx * hw, yb - ny * hw], [xa - nx * hw, ya - ny * hw]])
    cv2.fillConvexPoly(out, np.round(quad).astype(np.int32), 1)
    return out > 0


rows = np.arange(top.shape[0])[:, None]
still = (rows < top.shape[0] * 0.13) | (rows > top.shape[0] * 0.89)  # the tips of the slash stay, so the outline never changes
bands = [band_of(c, mask_width(c)) for c in chosen]
live = np.zeros_like(top)
live_shape = np.zeros_like(top)
for n, c in enumerate(chosen):
    (xa, ya), (dx, dy), w = c['a'], c['d'], c['w']
    own = c['own']
    piece = np.zeros_like(top)
    i = 0
    while i < len(own):
        if own[i]:
            j = i
            while j < len(own) and own[j]:
                j += 1
            if j - i > 6 * S:
                piece |= band_of(c, w * 1.32, (xa + dx * i, ya + dy * i), (xa + dx * j, ya + dy * j))
            i = j
        else:
            i += 1
    # nothing of this stroke may lie on another stroke's line: there that other line would show it
    others = np.zeros_like(top)
    for m, band in enumerate(bands):
        if m != n:
            others |= band
    piece &= top & ~still & ~others
    live |= piece
    # the live strokes lie a little over the ink around them, so no hairline shows between the two
    grown = cv2.dilate(piece.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=3 * S) > 0
    live_shape |= grown & solid & ~others & bands[n]

ink = solid & ~live
k = np.ones((2 * S + 1, 2 * S + 1), np.uint8)
faints = []
for lo, hi, strength in LEVELS:
    zone = (alpha >= lo) & (alpha < hi)
    # lighter strokes only: the soft fringe along every edge is not one
    zone = cv2.dilate(cv2.erode(zone.astype(np.uint8), k, iterations=1), k, iterations=2) > 0
    faints.append((strength, zone & (alpha >= lo)))


def trace(mask, turd, scale=1.0, tolerance=0.35):
    """Outline of a mask as compact SVG path data (relative coordinates, whole numbers).
    potracer traces what is False in a boolean array, so the mask goes in turned around."""
    out = []
    for curve in potrace.Bitmap(~mask).trace(turdsize=turd, alphamax=0.9, opttolerance=tolerance):
        r = lambda v: int(round(v * scale))
        cx, cy = r(curve.start_point.x), r(curve.start_point.y)
        d = [f'M{cx} {cy}']
        last = 'M'

        def rel(points, cmd):
            nonlocal cx, cy, last
            nums = []
            for pt in points:
                nums += [r(pt.x) - cx, r(pt.y) - cy]
            cx, cy = r(points[-1].x), r(points[-1].y)
            text = ''
            for v in nums:
                text += (str(v) if v < 0 or not text else ' ' + str(v))
            d.append((cmd if cmd != last else ('' if text[0] == '-' else ' ')) + text)
            last = cmd

        for seg in curve.segments:
            if seg.is_corner:
                rel([seg.c], 'l')
                rel([seg.end_point], 'l')
            else:
                rel([seg.c1, seg.c2, seg.end_point], 'c')
        out.append(''.join(d) + 'z')
    return ''.join(out)


def outline(mask, eps=0.75, small=10):
    """Outline of a mask as straight pieces only: compact, and right for strokes with straight edges."""
    contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in contours:
        if cv2.contourArea(c) < small * S * S:
            continue
        pts = cv2.approxPolyDP(c, eps * S, True).reshape(-1, 2)
        if len(pts) < 3:
            continue
        pts = np.round((pts + 0.5) / S).astype(int)
        d = [f'M{pts[0][0]} {pts[0][1]}']
        text = ''
        prev = pts[0]
        for q in pts[1:]:
            for v in (q[0] - prev[0], q[1] - prev[1]):
                text += str(v) if v < 0 or not text else ' ' + str(v)
            prev = q
        out.append(d[0] + 'l' + text + 'z')
    return ''.join(out)


def strokes(scale):
    return [
        {
            'd': 'M%d %dL%d %d'
            % tuple(
                round(v * scale)
                for v in (c['a'][0] - c['d'][0] * 4 * S, c['a'][1] - c['d'][1] * 4 * S, c['b'][0] + c['d'][0] * 4 * S, c['b'][1] + c['d'][1] * 4 * S)
            ),
            'w': round(mask_width(c) * scale),
        }
        for c in chosen
    ]


# for the site: in units of the original pixels, light enough to sit in every page
site = {
    'box': [W, H],
    'ink': outline(ink),
    'faint': [[strength, outline(zone, 0.9, 24)] for strength, zone in faints],
    'live': outline(live_shape),
    'strokes': strokes(1 / S),
}
(ROOT / 'src/data/symbol.json').write_text(json.dumps(site, separators=(',', ':')))

# the plain file: every detail, twice as fine
whole = solid
svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W * S} {H * S}" fill="#000"><title>Mode Zero</title>'
    + ''.join(f'<path opacity="{strength}" d="{trace(zone, 6 * S * S)}"/>' for strength, zone in reversed(faints))
    + f'<path d="{trace(whole, 2)}"/></svg>\n'
)
(ROOT / 'src/assets/mode-zero-symbol.svg').write_text(svg)
import gzip

print('box', site['box'], 'candidates', len(cands), 'live strokes', len(chosen))
print({k: len(json.dumps(site[k])) for k in ('ink', 'faint', 'live')}, 'json gzip', len(gzip.compress(json.dumps(site).encode())), 'svg bytes', len(svg))
if len(sys.argv) > 3:  # a picture of what was picked, for checking by eye
    dbg = np.dstack([np.where(solid, 60, 255).astype(np.uint8)] * 3)
    dbg[top] = (170, 170, 170)
    dbg[live] = (40, 90, 230)
    for c in cands:
        cv2.line(dbg, tuple(int(v) for v in c['a']), tuple(int(v) for v in c['b']), (0, 200, 0), 1)
    for c in chosen:
        cv2.line(dbg, tuple(int(v) for v in c['a']), tuple(int(v) for v in c['b']), (255, 0, 0), 2)
    Image.fromarray(dbg).save(sys.argv[3])
