"""Draws the pictures of the shop's example products (src/data/shop.ts): a flat T-shirt and a
hoodie with Mode Zero's own wordmarks, on a quiet ground. They stand in until real product
photos are added in the admin. Run: python3 tools/shop_samples.py, then npm run media."""
import json, re, pathlib
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
logos = json.loads((root / 'src/data/logos.json').read_text())
symbol = (root / 'src/assets/mode-zero-symbol.svg').read_text()
symbol_vb = re.search(r'viewBox="([^"]+)"', symbol).group(1)
symbol_paths = ''.join(re.findall(r'<path[^>]*/>', symbol)) or re.search(r'(<path.*)</svg>', symbol, re.S).group(1)

TEE = 'M205 62 C240 100 360 100 395 62 L470 86 L578 196 L502 268 L452 226 L452 592 Q300 608 148 592 L148 226 L98 268 L22 196 L130 86 Z'
TEE_BACK_NECK = 'M205 62 C245 78 355 78 395 62'
SWEATER = 'M212 62 C245 94 355 94 388 62 L458 84 C528 112 548 210 566 566 L490 574 L452 262 L452 588 Q300 602 148 588 L148 262 L110 574 L34 566 C52 210 72 112 142 84 Z'

def logo(name, x, y, w, color):
    l = logos[name]; vx, vy, vw, vh = l['vb']; h = w * vh / vw
    return f'<svg x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" viewBox="{vx} {vy} {vw} {vh}"><path fill="{color}" fill-rule="evenodd" d="{l["d"]}"/></svg>'

def mark(x, y, h, color):
    vx, vy, vw, vh = map(float, symbol_vb.split()); w = h * vw / vh
    return f'<svg x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" viewBox="{symbol_vb}" fill="{color}">{symbol_paths}</svg>'

def page(shape, cloth, shade, ground, print_svg, back=False, sweater=False, hood=False):
    neck = (f'<path d="{TEE_BACK_NECK}" fill="none" stroke="{shade}" stroke-width="9" stroke-linecap="round"/>' if back else
            f'<path d="M205 62 C240 100 360 100 395 62 C355 82 245 82 205 62Z" fill="{shade}"/><path d="M205 62 C240 100 360 100 395 62" fill="none" stroke="{shade}" stroke-width="10" stroke-linecap="round"/>')
    if sweater:
        neck = f'<path d="M212 62 C245 94 355 94 388 62 C350 80 250 80 212 62Z" fill="{shade}"/><path d="M212 62 C245 94 355 94 388 62" fill="none" stroke="{shade}" stroke-width="13" stroke-linecap="round"/>'
        neck += f'<path d="M150 566 Q300 580 450 566" fill="none" stroke="{shade}" stroke-width="3" opacity=".7"/><path d="M40 540 L112 548M488 548 L560 540" stroke="{shade}" stroke-width="3" opacity=".7"/>'
    behind = front = ''
    if hood:
        # the hood lies flat behind the neck; in front a pocket on the belly and two cords
        behind = f'<path d="M196 84 C176 4 244 -34 300 -34 C356 -34 424 4 404 84 C370 58 230 58 196 84Z" fill="{cloth}"/><path d="M222 74 C214 22 258 -6 300 -6 C342 -6 386 22 378 74 C350 54 250 54 222 74Z" fill="{shade}"/>'
        front = (f'<path d="M206 438 L394 438 L428 548 L172 548Z" fill="none" stroke="{shade}" stroke-width="3.5" stroke-linejoin="round"/>'
                 f'<path d="M268 92 C266 130 270 160 266 196M332 92 C334 130 330 160 334 196" fill="none" stroke="#d9d3c8" stroke-width="4.5" stroke-linecap="round"/>'
                 f'<rect x="262" y="194" width="8" height="16" rx="2" fill="#8d877c"/><rect x="330" y="194" width="8" height="16" rx="2" fill="#8d877c"/>')
    return f'''<!doctype html><meta charset="utf-8"><style>html,body{{margin:0}}body{{width:1200px;height:1500px;background:{ground}}}svg{{display:block}}</style>
<svg width="1200" height="1500" viewBox="-64 -96 728 910">
  <defs>
    <linearGradient id="fall" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".10"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
    <radialGradient id="floor" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".30"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>
    <clipPath id="body"><path d="{shape}"/></clipPath>
  </defs>
  <ellipse cx="300" cy="640" rx="250" ry="34" fill="url(#floor)" filter="url(#soft)"/>
  {behind}
  <path d="{shape}" fill="{cloth}"/>
  <g clip-path="url(#body)">
    <rect x="0" y="0" width="600" height="640" fill="url(#fall)"/>
    <path d="M148 226 C170 330 160 470 148 592M452 226 C430 330 440 470 452 592" stroke="#000" stroke-opacity=".16" stroke-width="16" fill="none" filter="url(#soft)"/>
    <path d="M236 300 C250 420 242 520 250 600M372 320 C360 430 366 520 356 600" stroke="#000" stroke-opacity=".10" stroke-width="10" fill="none" filter="url(#soft)"/>
  </g>
  {neck}
  {front}
  {print_svg}
</svg>'''

chalk, ink, red = '#f2eee6', '#1a1612', '#fd0000'
jobs = {
    'sample-aw-tee': page(TEE, '#141312', '#26231f', 'radial-gradient(circle at 50% 38%, #cfc8bc, #a79f92)', logo('afterworkz', 300, 236, 232, chalk)),
    'sample-aw-tee-back': page(TEE, '#141312', '#26231f', 'radial-gradient(circle at 50% 38%, #cfc8bc, #a79f92)', mark(300, 150, 54, red), back=True),
    'sample-mz-hoodie': page(SWEATER, '#121110', '#24211e', 'radial-gradient(circle at 50% 38%, #3a2420, #1c1210)', mark(300, 318, 132, red), sweater=True, hood=True),
    'sample-dou-tee': page(TEE, '#ece6da', '#d3ccbe', 'radial-gradient(circle at 50% 38%, #b8c7d5, #8fa1b3)', logo('douceur', 300, 240, 220, ink)),
}
out = root / 'media-src/shop'; out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1200, 'height': 1500})
    for name, html in jobs.items():
        pg.set_content(html); pg.wait_for_timeout(150); pg.screenshot(path=str(out / f'{name}.png'))
    b.close()
print('drawn', list(jobs))
