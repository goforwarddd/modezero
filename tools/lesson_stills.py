"""Takes one still from each lesson film, for the lesson tiles (they show also while a lesson is locked).

    python3 tools/lesson_stills.py "/path/to/Video Avi teaching"
    npm run media

Each row below: the name of the still, a part of the film's file name, the moment (seconds) and where
the two dancers stand in the frame (the middle of the cut, in pixels from the left of the 1920 wide
picture). The cut is 4:3, from above the heads to the thighs, so faces and hands read on a small tile
and the logo in the corner of the film stays out. Moments are picked by eye: no caption in the picture,
no title card, eyes open, and a different pose for each lesson.

A new lesson: add a row, run both commands, and add the lesson in src/data/teaching.ts.

Needs: ffmpeg, pillow.
"""
import io, os, subprocess, sys
from PIL import Image

FOLDER = sys.argv[1]
OUT = 'media-src/lessons'
TOP, TALL = 150, 640            # the cut starts here and is this tall, in the 1080 tall picture
WIDE = round(TALL * 4 / 3)

STILLS = [
    # name                 file name has                at     middle
    ('breathing-together', '2.4_Breathing_Together',     6.4,   986),
    ('module-2-recap',     'MODULE_2-RECAP',             7.4,   944),
    ('grounding',          '3.1_Grounding',            132.4,   936),
    ('basic-counting',     '3.4_The_Basic_Counting',    91.0,   926),
    ('box-breath',         'Dictionary-boxbreath',      63.8,   971),
    ('reset-step',         'Dictionary-Reset_step',    143.0,   884),
]

os.makedirs(OUT, exist_ok=True)
films = sorted(os.listdir(FOLDER))
for name, part, at, middle in STILLS:
    film = next((f for f in films if part in f), None)
    if not film:
        raise SystemExit(f'no film with "{part}" in its name in {FOLDER}')
    png = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{at}', '-i', os.path.join(FOLDER, film), '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'],
                         capture_output=True, check=True).stdout
    frame = Image.open(io.BytesIO(png)).convert('RGB')
    left = max(0, min(frame.width - WIDE, middle - WIDE // 2))
    frame.crop((left, TOP, left + WIDE, TOP + TALL)).save(f'{OUT}/{name}.jpg', quality=92, optimize=True)
    print(f'{name}: {film} at {at}s')
