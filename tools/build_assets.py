#!/usr/bin/env python3
"""Turn the source portrait into the runtime assets: cut-out and eye mask. Then run build_head.py.

    pip install numpy scipy opencv-python-headless pillow
    python3 tools/build_assets.py source.png assets/

All landmarks are in source pixels (2048 x 2048), hand-placed for this portrait.
"""
import sys
import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

src, out = sys.argv[1], sys.argv[2].rstrip('/')
S = 2048
LIDS = [
    [(722, 755), (742, 741), (765, 737), (785, 738), (805, 745), (820, 760), (830, 776), (839, 790), (839, 805),
     (830, 816), (810, 822), (785, 825), (765, 822), (747, 814), (735, 800), (726, 782), (722, 767)],
    [(1211, 790), (1217, 775), (1229, 757), (1245, 744), (1267, 738), (1287, 738), (1307, 745), (1320, 757),
     (1322, 772), (1319, 790), (1307, 807), (1290, 819), (1267, 825), (1242, 822), (1222, 816), (1211, 805)],
]

img = np.asarray(Image.open(src).convert('RGB')).astype(np.float32) / 255
lum = img @ np.array([.3, .59, .11], np.float32)

# --- cut-out: solid body plus luminance-keyed fur at the silhouette (black backdrop) ---
solid = ndi.binary_closing(np.pad(cv2.GaussianBlur(lum, (0, 0), 3) > .07, 40, mode='edge'), iterations=14)[40:-40, 40:-40]
solid[-1] |= (np.arange(S) > 310) & (np.arange(S) < 1740)
solid = ndi.binary_fill_holes(solid)
lab, _ = ndi.label(solid)
solid = lab == np.argmax(np.bincount(lab.ravel())[1:]) + 1
inside = ndi.distance_transform_edt(np.pad(solid, ((0, 60), (0, 0)), mode='edge'))[:S]
core = np.clip((inside - 12) / 26, 0, 1)
near = np.clip(1 - ndi.distance_transform_edt(~solid) / 230, 0, 1)
key = np.clip((lum - .035) / .30, 0, 1) * np.clip(near * 4, 0, 1)
alpha = np.maximum(core, key)
rgb = img / np.clip(np.maximum(alpha, .25), .25, 1)[..., None]

# --- grade: keep the natural warm coat, deepen the stripes, enrich the nose ---
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
g = lambda x, y, sx, sy: np.exp(-((xx - x) / sx) ** 2 - ((yy - y) / sy) ** 2)
pink = np.clip(1.6 * g(1024, 1200, 150, 100), 0, 1)[..., None]
grey = (rgb @ np.array([.3, .59, .11], np.float32))[..., None]
coat = (grey + (rgb - grey) * .70) * np.array([1.01, 1., .995], np.float32)
nose = grey + (rgb - grey) * 1.35
rgb = np.clip(nose * pink + coat * (1 - pink), 0, 1)
rgb = rgb * (1 - .38 * (1 - np.clip(grey / .5, 0, 1)) ** 1.0)
Image.fromarray((np.dstack([rgb, alpha]) * 255 + .5).astype(np.uint8), 'RGBA').save(f'{out}/tiger.webp', quality=90, method=6)

# --- masks: r = eye opening, g = closeness to the silhouette ---
eye = np.zeros((S, S), np.uint8)
for poly in LIDS:
    cv2.fillPoly(eye, [np.array(poly, np.int32)], 255)
eye = cv2.GaussianBlur(cv2.GaussianBlur(eye, (0, 0), 5).astype(np.float32) / 255, (0, 0), .1)
eye = np.clip((eye - .5) * 2.6 + .5, 0, 1)
edge = np.exp(-inside / 75) * solid + (~solid)
m = (np.dstack([eye, edge, np.zeros_like(eye)]) * 255 + .5).astype(np.uint8)
Image.fromarray(m).resize((1024, 1024), Image.LANCZOS).save(f'{out}/tiger-mask.png', optimize=True)
