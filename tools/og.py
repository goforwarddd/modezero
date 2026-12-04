"""Makes public/og.jpg (1200x630), the picture shown when a link to the site is shared:
the handwriting over the Afterworkz room, with the MODE zero wordmark. Run: python3 tools/og.py"""
import asyncio, json, base64, pathlib
from playwright.async_api import async_playwright
root = pathlib.Path(__file__).resolve().parent.parent
hand = json.load(open(root / 'src/data/hand.json'))
logo = json.load(open(root / 'src/data/logos.json'))['modezero']
room = base64.b64encode(open(root / 'public/media/hero/aw-room-1280.webp', 'rb').read()).decode()
html = f'''<!doctype html><meta charset="utf-8"><style>
html,body{{margin:0;background:#000}}
.c{{position:relative;width:1200px;height:630px;overflow:hidden;background:#000;color:#F2EEE6}}
.c img{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 40%}}
.d{{position:absolute;inset:0;background:radial-gradient(circle at 50% 46%,rgba(10,4,2,.62) 0%,rgba(0,0,0,.9) 62%,#000 96%)}}
.h{{position:absolute;left:150px;top:118px;width:900px}}
.l{{position:absolute;left:56px;top:44px;width:118px}}
svg{{display:block;width:100%;height:auto}}
</style><div class="c"><img src="data:image/webp;base64,{room}"><div class="d"></div>
<div class="l"><svg viewBox="{' '.join(map(str, logo['vb']))}"><path fill="#F2EEE6" fill-rule="evenodd" d="{logo['d']}"/></svg></div>
<div class="h"><svg viewBox="0 0 {hand['w']} {hand['h']}"><g transform="scale(.33333)"><path fill="#F2EEE6" fill-rule="evenodd" d="{hand['outline']}"/></g></svg></div></div>'''
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1200, 'height': 630})
        await pg.set_content(html); await pg.wait_for_timeout(400)
        await pg.screenshot(path=str(root / 'public/og.jpg'), type='jpeg', quality=86)
        await b.close()
asyncio.run(run())
