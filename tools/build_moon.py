#!/usr/bin/env python3
"""Draw a grey full moon (seas, craters, rays) for the page to tint:  python3 tools/build_moon.py assets/moon.webp"""
import sys
import cv2
import numpy as np
from PIL import Image
S = 1100; r = np.random.default_rng(12)
y, x = np.mgrid[0:S, 0:S].astype(np.float32); u, v = (x - S / 2) / (S / 2), (y - S / 2) / (S / 2); d = np.hypot(u, v)
def noise(cell):
    n = r.random((S // cell + 3, S // cell + 3)).astype(np.float32)
    return cv2.resize(n, (S, S), interpolation=cv2.INTER_CUBIC)
fine = sum(noise(c) * w for c, w in ((180, .30), (90, .25), (45, .2), (20, .13), (8, .08), (3, .06)))
fine = (fine - fine.mean()) / fine.std()
sea = np.zeros((S, S), np.float32)
for cx, cy, rx, ry, a in ((-.42, -.32, .34, .30, 1), (.10, -.40, .20, .18, .9), (.34, -.16, .22, .20, 1), (.52, .10, .16, .22, .8), (-.55, .10, .26, .36, .9), (-.18, .22, .24, .16, .7), (.70, -.32, .10, .09, .9)):
    sea = np.maximum(sea, a * np.clip(1.25 - np.hypot((u - cx) / rx, (v - cy) / ry) + fine * .16, 0, .5) * 2)
g = .86 - .30 * cv2.GaussianBlur(sea, (0, 0), 5) + .035 * fine
h = np.zeros((S, S), np.float32)
for _ in range(420):                                   # craters as little bumps, lit from the upper left
    a, q = r.random() * 6.283, np.sqrt(r.random()) * .97; R = .008 + .045 * r.random() ** 5
    e = np.hypot(u - np.cos(a) * q, v - np.sin(a) * q) / R
    h += R * (np.exp(-((e - 1) / .22) ** 2) * .6 - np.clip(1 - e * e, 0, 1) * .7)
gy, gx = np.gradient(cv2.GaussianBlur(h, (0, 0), 1.0)); g += np.clip((-gx - gy) * 9, -.10, .10)
for cx, cy, n, L in ((-.10, .66, 34, .62), (-.32, .02, 20, .25)):      # two bright craters with rays
    e, a = np.hypot(u - cx, v - cy), np.arctan2(v - cy, u - cx)
    ray = np.interp((a + np.pi) / 6.2832 * n, np.arange(n + 1), np.r_[(t := r.random(n) ** 2), t[0]])
    g += .20 * ray * np.exp(-e / L * 2.2) * np.clip(e / .03, 0, 1) + .12 * np.exp(-(e / .035) ** 2)
g *= 1 - .30 * np.clip(d, 0, 1) ** 5
Image.fromarray((np.clip(g, 0, 1) * 255).astype(np.uint8)).convert('RGB').save(sys.argv[1], quality=80, method=6)
