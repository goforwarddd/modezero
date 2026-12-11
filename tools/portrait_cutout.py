"""Lifts a studio portrait off its backdrop, so the figure stands on the page itself.

    python3 tools/portrait_cutout.py <photo> media-src/avi/<name>.png
    npm run media

The older portraits were shot on white and are multiplied onto the page (.portrait in global.css).
That does not work for a white shirt on a grey backdrop: the shirt would take the page's colour. So
this one gets a real cut-out: a see-through PNG, which `npm run media` turns into WebP files.

How: a segmentation model finds the figure (rembg, model isnet-general-use). In a narrow band around
that outline each pixel is read as a mix of the figure next to it and the backdrop next to it (the
backdrop is one even grey, so that reads well, also for hair), and the backdrop's share is taken out
of its colour, so no grey rim is left.

Needs: rembg (with onnxruntime), opencv-python, numpy, pillow.
"""
import sys

import cv2
import numpy as np
from PIL import Image
from rembg import new_session, remove

src, out = sys.argv[1], sys.argv[2]
photo = Image.open(src).convert('RGB')
rgb = np.asarray(photo).astype(np.float32) / 255

# 1. where the figure is
mask = np.asarray(remove(photo, session=new_session('isnet-general-use'), only_mask=True)).astype(np.float32) / 255

# 2. a narrow band around the mask's edge is undecided; inside it is figure, outside it is backdrop
side = max(photo.size)
band = max(5, side // 180)
solid = mask > 0.5
kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (band * 2 + 1, band * 2 + 1))
sure_fg = cv2.erode(solid.astype(np.uint8), kernel).astype(np.float32)
sure_bg = 1 - cv2.dilate(solid.astype(np.uint8), kernel).astype(np.float32)


def spread(known, sigma):
    """The colour of the known pixels, carried into the pixels next to them."""
    blur = lambda a: cv2.GaussianBlur(a, (0, 0), sigma)
    weight = np.maximum(blur(known), 1e-4)[..., None]
    return np.dstack([blur(rgb[..., c] * known) for c in range(3)]) / weight


# 3. in the band, every pixel is a mix of the figure next to it and the backdrop next to it:
#    how far its colour lies from the backdrop towards the figure is how solid it is
figure_near = spread(sure_fg, band * 1.2)
backdrop = spread(sure_bg, band * 3)
towards = figure_near - backdrop
apart = np.sqrt(np.sum(towards * towards, axis=2))
by_colour = np.clip(np.sum((rgb - backdrop) * towards, axis=2) / np.maximum(apart * apart, 1e-4), 0, 1)
by_colour = np.clip((cv2.GaussianBlur(by_colour, (0, 0), 0.8) - 0.08) / 0.84, 0, 1)
#    ... but only where figure and backdrop differ enough to tell (dark hair, skin, the trousers).
#    A white sleeve in shadow is almost the backdrop's grey: there the model's own outline decides.
by_model = np.clip((cv2.GaussianBlur(mask, (0, 0), 1.2) - 0.3) / 0.4, 0, 1)
sure = np.clip((apart - 0.1) / 0.3, 0, 1)
alpha = by_colour * sure + by_model * (1 - sure)
alpha[sure_fg > 0], alpha[sure_bg > 0] = 1, 0

# 4. the figure's own colour at the edge: what is seen minus the backdrop's share, kept close to
#    the figure's colour next to it so thin edge pixels cannot turn brighter than the figure itself
a = alpha[..., None]
own = np.clip((rgb - (1 - a) * backdrop) / np.maximum(a, 0.15), 0, 1)
figure = np.where(a >= 0.999, rgb, own * a + figure_near * (1 - a))
figure = np.clip(figure, 0, 1)

rgba = np.dstack([figure, alpha])
Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), 'RGBA').save(out)
print(out, photo.size, 'see-through:', f'{(alpha < 0.02).mean():.0%}', 'edge:', f'{((alpha >= 0.02) & (alpha <= 0.98)).mean():.1%}')
