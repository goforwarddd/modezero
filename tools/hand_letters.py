#!/usr/bin/env python3
"""Cut the "Kizomba made me do it" lettering into its letters.

src/data/hand.json holds the lettering as one outline (many closed shapes in one path) and the
centre lines the pen follows, each marked with its word (w) and its letter in that word (l).
This adds `letters` to the file: for every letter its own shapes (the letter and the holes in it)
and its middle, so the site can move the letters one by one (src/components/Hand.astro and
"The lettering gives way to the mouse" in src/scripts/site.ts). Run it again after the outline
changes:  python3 tools/hand_letters.py
"""
import json, re
from pathlib import Path

path = Path(__file__).resolve().parent.parent / 'src/data/hand.json'
hand = json.loads(path.read_text())
SCALE = 1 / 3  # the outline is drawn three times as large as the viewBox


def numbers(text):
    return [float(n) for n in re.findall(r'-?\d+\.?\d*', text)]


def polygon(d, scale=1.0):
    """The points of one closed shape (M then cubic curves), each curve taken in six steps."""
    n = numbers(d)
    pts = [(n[0] * scale, n[1] * scale)]
    for i in range(2, len(n) - 5, 6):
        (x0, y0), c = pts[-1], [v * scale for v in n[i:i + 6]]
        for step in range(1, 7):
            t = step / 6
            a, b, e, f = (1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3
            pts.append((a * x0 + b * c[0] + e * c[2] + f * c[4], a * y0 + b * c[1] + e * c[3] + f * c[5]))
    return pts


def inside(pt, poly):
    x, y = pt
    hit = False
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


shapes = [s.strip() for s in re.split(r'(?=M)', hand['outline']) if s.strip()]
assert set(re.findall(r'[A-Za-z]', hand['outline'])) == {'M', 'C'}, 'only M and C are understood'
polys = [polygon(s, SCALE) for s in shapes]

# which shape is which letter: the one the pen's centre line runs through
order, pen = [], {}
for stroke in hand['strokes']:
    key = (stroke['w'], stroke['l'])
    if key not in pen:
        order.append(key)
        pen[key] = []
    pen[key] += polygon(stroke['d'])
owner = {}
for key in order:
    hits = [sum(inside(p, poly) for p in pen[key]) for poly in polys]
    best = max(range(len(polys)), key=lambda i: hits[i])
    assert hits[best] > len(pen[key]) * 0.6, (key, hits)
    assert best not in owner, (key, best)
    owner[best] = key
# the shapes that are left are holes: each belongs to the letter it lies in
holes = {}
for i, poly in enumerate(polys):
    if i in owner:
        continue
    around = [j for j in owner if inside(poly[0], polys[j])]
    assert len(around) == 1, (i, around)
    holes.setdefault(around[0], []).append(i)

letters = []
for i, (w, l) in sorted(owner.items(), key=lambda item: order.index(item[1])):
    xs, ys = [p[0] for p in polys[i]], [p[1] for p in polys[i]]
    letters.append({
        'w': w,
        'l': l,
        'x': round((min(xs) + max(xs)) / 2, 1),
        'y': round((min(ys) + max(ys)) / 2, 1),
        'd': ' '.join(shapes[j] for j in [i] + holes.get(i, [])),
    })
assert sum(len(numbers(letter['d'])) for letter in letters) == len(numbers(hand['outline']))
hand['letters'] = letters
path.write_text(json.dumps(hand, separators=(',', ':')) + '\n')
print(len(letters), 'letters,', sum(len(v) for v in holes.values()), 'holes')
