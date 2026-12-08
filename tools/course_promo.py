"""Cuts the short film for the Courses page from the lesson films: ten seconds, no sound, in a loop.

    python3 tools/course_promo.py "/path/to/Video Avi teaching"
    npm run media

Four moments of three seconds each, melting into one another. The last one melts back into the
first, so the loop has no seam. Each row below: a part of the film's file name, the second it starts, and
the cut: which part of the 1920 x 1080 picture is shown.

    WIDE    both dancers from head to toe
    CLOSE   the embrace, from above the heads to the thighs (the cut of the lesson stills)
    FEET    from the waist to the floor

Moments are picked by eye: dancing and not talking, no caption in the picture, no title card. The
cuts leave out the logo in the corner of the films. Only this short film goes into the repository:
the lessons themselves are for members and never do.

Writes public/video/course-promo.mp4 and its first picture, media-src/posters/course-promo.jpg.

Needs: ffmpeg, numpy, pillow.
"""
import os, subprocess, sys
import numpy as np
from PIL import Image

FOLDER = sys.argv[1]
FILM = 'public/video/course-promo.mp4'
POSTER = 'media-src/posters/course-promo.jpg'

W, H, FPS = 800, 600, 25
LONG = 75    # pictures per moment: three seconds
MELT = 12    # pictures in which one moment melts into the next

#        wide  tall  left  top
WIDE = (1067, 800, 420, 240)
CLOSE = (853, 640, 514, 150)
FEET = (800, 600, 540, 470)

MOMENTS = [
    # file name has            from    cut
    ('Dictionary-boxbreath',    29.7,  WIDE),    # hand in hand, then into the embrace
    ('Dictionary-Reset_step',   45.0,  FEET),    # the feet, stepping together
    ('3.4_The_Basic_Counting', 219.5,  CLOSE),   # the embrace
    ('3.4_The_Basic_Counting', 253.0,  WIDE),    # turning, and a smile
]

films = sorted(os.listdir(FOLDER))


def moment(part, start, cut):
    film = next((f for f in films if part in f), None)
    if not film:
        raise SystemExit(f'no film with "{part}" in its name in {FOLDER}')
    cw, ch, cx, cy = cut
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-ss', f'{start}', '-i', os.path.join(FOLDER, film), '-frames:v', f'{LONG}',
         '-vf', f'crop={cw}:{ch}:{cx}:{cy},scale={W}:{H}:flags=lanczos', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
        capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
    if len(frames) != LONG:
        raise SystemExit(f'{film} at {start}s gave {len(frames)} pictures, not {LONG}')
    print(f'{film} from {start}s')
    return frames.astype(np.float32)


clips = [moment(*m) for m in MOMENTS]
step = LONG - MELT
out = []
for k, clip in enumerate(clips):
    nxt = clips[(k + 1) % len(clips)]
    for i in range(step):
        frame = clip[i + MELT]
        into = i - (step - MELT)             # how far the next moment has come in
        if into >= 0:
            a = (into + 1) / (MELT + 1)
            a = a * a * (3 - 2 * a)          # eased, so it does not start or stop with a jolt
            frame = frame * (1 - a) + nxt[into] * a
        out.append(np.clip(frame + 0.5, 0, 255).astype(np.uint8))

os.makedirs(os.path.dirname(FILM), exist_ok=True)
os.makedirs(os.path.dirname(POSTER), exist_ok=True)
enc = subprocess.Popen(
    ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', f'{FPS}', '-i', '-',
     '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
     '-movflags', '+faststart', FILM],
    stdin=subprocess.PIPE)
for frame in out:
    enc.stdin.write(frame.tobytes())
enc.stdin.close()
if enc.wait():
    raise SystemExit('ffmpeg could not write the film')
Image.fromarray(out[0]).save(POSTER, quality=90, optimize=True)
print(f'{FILM}: {len(out) / FPS:.2f} s, {os.path.getsize(FILM) / 1024:.0f} kB')
