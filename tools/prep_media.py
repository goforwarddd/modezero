"""One-off: copies the picked originals from the content folder into media-src/, cropped and sized.
Photos with a logo burned into the bottom are cut at 86% of their height so the logo is gone.
Run from the repo root:  python3 tools/prep_media.py "/path/to/Mode Zero"
"""
import os, sys, subprocess
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS = None
U = sys.argv[1]
OUT = 'media-src'
CUT = 0.86

def save(im, rel, q=88, maxside=2400):
    im = im.convert('RGB'); im.thumbnail((maxside, maxside), Image.LANCZOS)
    p = os.path.join(OUT, rel); os.makedirs(os.path.dirname(p), exist_ok=True); im.save(p, quality=q, optimize=True)

def cut(src, rel):
    im = ImageOps.exif_transpose(Image.open(src)); w, h = im.size
    save(im.crop((0, 0, w, int(h * CUT))), rel)

def plain(src, rel, maxside=2400):
    save(ImageOps.exif_transpose(Image.open(src)), rel, maxside=maxside)

def frame(src, rel, cx, cutoff=CUT):
    im = ImageOps.exif_transpose(Image.open(src)); w, h = im.size
    fh = int(h * cutoff); fw = int(fh * 9 / 16); x = max(0, min(w - fw, int(w * cx - fw / 2)))
    save(im.crop((x, 0, x + fw, fh)), rel, maxside=1600)

def find(folder, prefix):
    for f in sorted(os.listdir(os.path.join(U, folder))):
        if f.startswith(prefix + '_'): return os.path.join(U, folder, f)
    raise SystemExit(f'missing {folder}/{prefix}')

SEP, OCT, NB = '8 September 2026', '6 October 2027', 'Na brasa edities Afterworkz'
for n in ['001','008','016','021','026','036','041','053','061','066','068']: cut(find(SEP, n), f'afterworkz/sep-{n}.jpg')
for n in ['001','003','014','020','027','029','033','035','039','046','057']: cut(find(OCT, n), f'afterworkz/oct-{n}.jpg')
for n in ['001','004','006','008','035','036','039','044','045','050']: cut(find(NB, n), f'nabrasa/{n}.jpg')
for n in ['047','054','061','069','083','105','134','185','192','200','207','229','243','251']: cut(find('WEB LOGO INVITE', n), f'invite/2026-02/{n}.jpg')
for n in ['007','023','029','045','068','079','095','117','145','151','163','175','186']: cut(find('Photos', n), f'invite/2026-11/{n}.jpg')
W = os.path.join(U, '_audit', 'web')
for n in ['001','006','012','017','023','028','044','050','077','082','087','109','141','152','163','168','174']: plain(os.path.join(W, f'inv-aug-{n}.jpg'), f'invite/2026-08/{n}.jpg')
cut(find(SEP, '016'), 'hero/aw-room.jpg')
plain(os.path.join(W, 'inv-aug-017.jpg'), 'hero/inv-door.jpg')
plain(os.path.join(U, 'Frontpage', 'FP-4-Douceur-Mode.jpg'), 'douceur/wall.jpg')
plain(os.path.join(U, 'Frontpage', 'FP-1-Douceur-Mode.jpg'), 'douceur/stool.jpg')
plain(os.path.join(U, 'Frontpage', 'FP-2-Mode.jpg'), 'douceur/pair.jpg')
for n in ['7553','7578','7594','7611']: plain(os.path.join(W, f'avi-{n}.jpg'), f'avi/{n}.jpg')
for n in ['teachers','banner','1748','2209','9132','2018','2023','class','quincy']: plain(os.path.join(W, f'old-{n}.jpg'), f'archive/{n}.jpg', maxside=1600)
frame(find(SEP, '066'), 'frames/aw-1.jpg', .50); frame(find(OCT, '027'), 'frames/aw-2.jpg', .50); frame(find(SEP, '021'), 'frames/aw-3.jpg', .54)
frame(find(OCT, '033'), 'frames/aw-4.jpg', .50); frame(find(OCT, '029'), 'frames/aw-5.jpg', .48)
frame(os.path.join(W, 'inv-aug-082.jpg'), 'frames/inv-1.jpg', .47, 1.0); frame(os.path.join(W, 'inv-aug-006.jpg'), 'frames/inv-2.jpg', .50, 1.0)
# film clips: six seconds each, 720x1280, no sound; plus a still for the poster
clips = ['479780', '488710', '468363', '478534', '464125', '462489']
os.makedirs('public/video', exist_ok=True); os.makedirs(OUT + '/posters', exist_ok=True)
for i, c in enumerate(clips, 1):
    src = os.path.join(U, 'CLIPS', f'INVITE clips00{c}.mp4')
    subprocess.run(['ffmpeg','-y','-v','error','-ss','1','-t','6','-i',src,'-an','-vf','scale=720:1280:flags=lanczos,fps=25','-c:v','libx264','-preset','slow','-crf','28','-pix_fmt','yuv420p','-movflags','+faststart',f'public/video/invite-{i}.mp4'], check=True)
    subprocess.run(['ffmpeg','-y','-v','error','-ss','2.5','-i',src,'-frames:v','1','-vf','scale=720:1280','-q:v','4',f'{OUT}/posters/invite-{i}.jpg'], check=True)
print('done')
