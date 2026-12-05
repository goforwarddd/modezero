"""Reads one of the legacy playlists from SoundCloud: its tracks and its cover.

    python3 tools/playlists.py https://soundcloud.com/modezero/sets/playlist405 405

Prints the block for src/data/playlists.ts and saves the cover as media-src/covers/<volume>.jpg
(run `npm run media` after that). It opens SoundCloud's own player in a browser without a window
and asks it for the track list, so it needs Chrome and: pip install playwright.
"""
import asyncio, json, sys, urllib.parse, urllib.request
from pathlib import Path

from playwright.async_api import async_playwright

URL, VOL = sys.argv[1], sys.argv[2]
ROOT = Path(__file__).resolve().parent.parent
PAGE = '''<!doctype html><div id="h"></div><script src="https://w.soundcloud.com/player/api.js"></script><script>
window.grab = (url) => new Promise((resolve) => {
  const f = document.createElement('iframe');
  f.allow = 'autoplay'; f.width = 600; f.height = 450;
  f.src = 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url) + '&auto_play=false&visual=false';
  document.getElementById('h').append(f);
  const w = SC.Widget(f);
  w.bind(SC.Widget.Events.READY, () => {
    let tries = 0;
    // the list arrives in parts: ask again until every track has its title
    const poll = () => w.getSounds((list) => {
      if (list.every((s) => s.title) || tries++ > 24)
        return resolve(list.filter((s) => s.title).map((s) => ({ title: s.title, by: s.user && s.user.username, seconds: Math.round(s.duration / 1000) })));
      setTimeout(poll, 500);
    });
    poll();
  });
  setTimeout(() => resolve([]), 30000);
});
</script>'''


async def tracks():
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel='chrome', args=['--no-sandbox'])
        page = await browser.new_page()
        await page.route('http://playlist.test/', lambda r: r.fulfill(body=PAGE, content_type='text/html'))
        await page.goto('http://playlist.test/')
        await page.wait_for_function('window.SC && window.grab')
        found = await page.evaluate('(url) => window.grab(url)', URL)
        await browser.close()
        return found


found = asyncio.run(tracks())
# the cover, from SoundCloud's public description of the playlist
about = json.load(urllib.request.urlopen('https://soundcloud.com/oembed?format=json&url=' + urllib.parse.quote(URL, safe='')))
if about.get('thumbnail_url'):
    cover = ROOT / 'media-src/covers' / f'{VOL}.jpg'
    cover.parent.mkdir(parents=True, exist_ok=True)
    cover.write_bytes(urllib.request.urlopen(about['thumbnail_url']).read())

q = lambda text: json.dumps(text or '', ensure_ascii=False)
print('  {')
print(f'    vol: {VOL},')
print(f"    url: '{URL}',")
print('    tracks: [')
for t in found:
    print(f"      {{ title: {q(t['title'])}, by: {q(t['by'])}, seconds: {t['seconds']} }},")
print('    ],')
print('  },')
print(f'{len(found)} tracks' + ('' if found else ' (nothing came back: is the address right and the playlist public?)'), file=sys.stderr)
