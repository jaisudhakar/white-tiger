#!/usr/bin/env python3
"""Turn the source portrait into the runtime assets: cut-out, masks, sculpted relief.

    pip install numpy scipy opencv-python-headless pillow
    python3 tools/build_assets.py source.png assets/

All landmarks are in source pixels (2048 x 2048), hand-placed for this portrait.
"""
import base64, json, sys
import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

src, out = sys.argv[1], sys.argv[2].rstrip('/')
S, GRID, HEIGHT = 2048, 257, 1.15
EYES = [(779, 773, 50), (1266, 773, 50)]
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

# --- relief, in mesh units (the portrait is 2 units wide) ---
def dome(x, y, rx, ry, p=.5):
    return np.clip(1 - ((xx - x) / rx) ** 2 - ((yy - y) / ry) ** 2, 0, 1) ** p
z = .50 * dome(1024, 900, 800, 800, .62)                       # skull and ruff
z += .10 * dome(1024, 800, 520, 560, .8)                       # face plane
t = np.clip((yy - 640) / 560, 0, 1)
z += (.04 + .15 * t) * np.exp(-((xx - 1024) / (120 + 25 * t)) ** 2) * np.clip((yy - 480) / 260, 0, 1) * np.clip((1420 - yy) / 260, 0, 1)
for s in (-1, 1):
    z += .115 * g(1024 + s * 115, 1265, 175, 140)               # whisker pads
    z -= .055 * g(1024 + s * 245, 785, 105, 80)                # eye sockets
    z += .045 * g(1024 + s * 235, 660, 130, 60)                # brows
    z += .035 * g(1024 + s * 390, 980, 150, 180)               # cheekbones
    ear = g(1024 + s * 522, 365, 165, 175)
    z = z * (1 - .75 * ear) + .17 * ear - .07 * g(1024 + s * 505, 390, 80, 110)
z += .06 * g(1024, 1160, 130, 100)                              # nose
z += .13 * g(1024, 1480, 210, 120)                             # chin
neck = .20 + .18 * np.clip(1 - ((xx - 1024) / 760) ** 2, 0, 1)
chin_y = 1610 - 330 * np.clip(np.abs(xx - 1024) / 800, 0, 1) ** 1.6
nk = np.clip((yy - chin_y + 90) / 260, 0, 1); nk = nk * nk * (3 - 2 * nk)
z = z * (1 - nk) + neck * nk
z = cv2.GaussianBlur(z.astype(np.float32), (0, 0), 14)
small = np.clip(cv2.resize(z, (GRID, GRID), interpolation=cv2.INTER_AREA) / HEIGHT, 0, 1)
side = np.clip((np.abs(xx - 1024) - 200) / 600, 0, 1)
head = 1 - np.clip((yy - 1560 + 300 * side) / (430 + 120 * side), 0, 1)
head = cv2.resize((head * head * (3 - 2 * head)).astype(np.float32), (GRID, GRID), interpolation=cv2.INTER_AREA)
relief = (small * 65535).astype('<u2').tobytes() + (head * 255).astype(np.uint8).tobytes()
json.dump({'grid': GRID, 'height': HEIGHT, 'pivot': [0, -.12, .05], 'focus': [0, .24],
           'eyes': [[x / S, 1 - y / S, r / S, 0] for x, y, r in EYES],
           'relief': base64.b64encode(relief).decode()}, open(f'{out}/tiger.json', 'w'))
