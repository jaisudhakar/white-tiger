#!/usr/bin/env python3
"""Bake the 3D head for the web: fit it to the portrait, bend the side photo onto it, write tiger.json + tiger-side.webp.

    pip install numpy scipy opencv-python-headless pillow trimesh fast-simplification
    python3 tools/build_head.py source/ assets/        (after build_assets.py)

Units: the portrait is 2 wide, centred on the origin, so front uv = (x + 1) / 2, (y + 1) / 2.
"""
import base64, json, sys
import cv2, fast_simplification, trimesh
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree

src, out = sys.argv[1].rstrip('/'), sys.argv[2].rstrip('/')
FACES = 52000
SCALE, TOP = 1.0105, 1 - 90 / 512                 # fit to the portrait: size, height of the ear tips
SIDE_SHIFT = .2776                                # puts the nose where the side photo has it
EYES = [(779, 773, 50), (1266, 773, 50)]          # portrait pixels, as in build_assets.py
# The side photo is posed a little differently: head pixels (of 1024) -> the same feature in the photo.
PINS = [((164, 560), (167, 575)), ((408, 374), (444, 392)), ((645, 90), (736, 92)), ((714, 288), (795, 275)),
        ((590, 150), (668, 150)), ((286, 335), (292, 345)), ((216, 455), (222, 462)), ((420, 215), (440, 215)),
        ((222, 690), (232, 690)), ((320, 805), (325, 790)), ((500, 738), (520, 745)), ((736, 800), (740, 790)),
        ((740, 560), (770, 560)), ((1024, 245), (1015, 310)), ((1024, 1020), (1010, 1010)), ((780, 1000), (700, 1000))]

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def splat(V, F, size=1024):
    """Orthographic depth map seen from +z, by dense point sampling."""
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    F = F[n[:, 2] > 0]; area = np.linalg.norm(n[n[:, 2] > 0], axis=1) / 2
    idx = np.repeat(np.arange(len(F)), np.clip(np.ceil(area * (size / 2) ** 2 * 5).astype(int) + 3, 3, 400))
    r = np.random.default_rng(0).random((len(idx), 2)); m = r.sum(1) > 1; r[m] = 1 - r[m]
    a, b, c = (V[F[idx, k]] for k in range(3)); P = a + (b - a) * r[:, :1] + (c - a) * r[:, 1:]
    x, y = ((P[:, 0] + 1) * size / 2).astype(int), ((1 - P[:, 1]) * size / 2).astype(int)
    ok = (x >= 0) & (x < size) & (y >= 0) & (y < size)
    D = np.full((size, size), -9., np.float32); np.maximum.at(D, (y[ok], x[ok]), P[ok, 2]); return D

def look(img, x, y):                              # bilinear lookup, unit coordinates
    h, w = img.shape[:2]
    return cv2.remap(img, ((x + 1) * w / 2 - .5).astype(np.float32)[None], ((1 - y) * h / 2 - .5).astype(np.float32)[None],
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]

m = trimesh.load(f'{src}/head.glb', force='mesh'); m.merge_vertices(merge_tex=True, merge_norm=True)
V = np.array(m.vertices); V = (V - (V.min(0) + V.max(0)) / 2) * SCALE; V[:, 1] += TOP - V[:, 1].max()
F = np.array(m.faces)

# Eyes: the sculpt has half-closed lids there. Ease them into a shallow dome for the live eyes to sit on.
for ex, ey, er in EYES:
    c, r = np.array([ex / 1024 - 1, 1 - ey / 1024]), er / 1024
    q = (V[:, :2] - c) / r; d = np.hypot(q[:, 0], q[:, 1]); near = (V[:, 2] > .2)
    ring = near & (d > 1.5) & (d < 2.1)
    A = np.c_[np.ones(ring.sum()), q[ring], ]; fit = np.linalg.lstsq(A, V[ring, 2], rcond=None)[0]
    z = fit[0] + q @ fit[1:] + .012 * np.clip(1 - (d / 1.6) ** 2, 0, 1)
    k = near * (1 - smooth(1.15, 1.75, d)); V[:, 2] = V[:, 2] * (1 - k) + z * k

keep = V[F][:, :, 2].max(1) > -.80                # the flat cut at the back is never seen
full = trimesh.Trimesh(V, F[keep], process=True); V, F = np.array(full.vertices), np.array(full.faces)
N0 = np.array(full.vertex_normals); tree = cKDTree(V)
P, T = fast_simplification.simplify(V.astype(np.float32), F.astype(np.int32), target_count=FACES)
_, near = tree.query(P, k=6); N = N0[near].mean(1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9

# Which photo paints which vertex: the portrait wherever it can see the surface squarely.
alpha = cv2.erode(np.asarray(Image.open(f'{out}/tiger.webp').convert('RGBA').resize((1024, 1024)))[..., 3], np.ones((9, 9), np.uint8))
seen = smooth(-.09, -.03, P[:, 2] - look(cv2.dilate(splat(V, F), np.ones((3, 3))), P[:, 0], P[:, 1]))
front = smooth(.16, .46, N[:, 2]) * seen * smooth(.6, .98, look(alpha.astype(np.float32) / 255, P[:, 0], P[:, 1]))
for ex, ey, er in EYES:
    d = np.hypot(P[:, 0] - ex / 1024 + 1, P[:, 1] - 1 + ey / 1024) * 1024 / er
    front = np.maximum(front, (1 - smooth(1.8, 2.8, d)) * (P[:, 2] > .2))

a, b = (np.array([p[k] for p in PINS], float) for k in (0, 1))
bend = RBFInterpolator(a, b - a, kernel='thin_plate_spline', smoothing=20)
s = np.c_[(1 + SIDE_SHIFT - P[:, 2]) * 512, (1 - P[:, 1]) * 512]
suv = np.clip((s + bend(np.clip(s, 100, 1060))) / 1024, .002, .998); suv[:, 1] = 1 - suv[:, 1]

# Openness: how much of the space around each vertex is clear of the head itself, from 48 directions.
sky, tot = np.zeros(len(P)), np.zeros(len(P))
for i in range(48):
    h = 1 - (i + .5) / 24; a = i * 2.39996; w = np.array([np.cos(a) * np.sqrt(1 - h * h), h, np.sin(a) * np.sqrt(1 - h * h)])
    u = np.cross(w, [0, 1, 0]); u /= np.linalg.norm(u); R = np.array([u, np.cross(w, u), w]) * .55
    p = P @ R.T; k = np.clip(N @ w, 0, 1); tot += k
    sky += k * (p[:, 2] > look(splat(V @ R.T, F, 320), p[:, 0], p[:, 1]) - .02)
sky = sky / np.maximum(tot, 1e-3)
# Reach: can light from behind and to the side get here past the ruff?
reach = np.zeros(len(P))
for s in (-1, 1):
    for h, b in ((.1, -.15), (.1, -.4), (.35, -.25), (.2, -.7), (-.1, -.3)):
        w = np.array([s, h, b]) / np.linalg.norm([s, h, b]); u = np.cross(w, [0, 1, 0]); u /= np.linalg.norm(u)
        R = np.array([u, np.cross(w, u), w]) * .55; p = P @ R.T
        reach += (s * P[:, 0] > 0) * (p[:, 2] > look(splat(V @ R.T, F, 320), p[:, 0], p[:, 1]) - .02) / 5
_, ring = cKDTree(P).query(P, k=16); sky = sky[ring].mean(1); reach = reach[ring].mean(1) * smooth(.40, .75, sky)
reach *= 1 - smooth(.0, .15, P[:, 2]) * smooth(.74, .60, P[:, 2]) * smooth(.02, -.12, P[:, 1])     # colour on the jaw reads as a stain

# Fur length: velvet on the nose, short on the face, long in the ruff.
x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
d = np.sqrt(x ** 2 + ((y + .15) * .9) ** 2 + (z - .85) ** 2)
fur = .012 + .035 * smooth(.25, .6, d) + .115 * smooth(.62, 1.05, d) * smooth(.62, .2, y) * smooth(.30, .55, x)
ear = smooth(.40, .52, y) * smooth(.36, .46, x); fur = fur * (1 - ear) + .045 * ear
fur += .05 * np.exp(-((y + .50) / .10) ** 2 - (x / .2) ** 2) * (z > .4)             # chin
fur *= 1 - np.exp(-((y + .16) / .07) ** 2 - (x / .13) ** 2) * (z > .7)               # nose leather
for ex, ey, er in EYES:
    fur *= smooth(1.5, 3., np.hypot(P[:, 0] - ex / 1024 + 1, y - 1 + ey / 1024) * 1024 / er) * (z > .2) + (z <= .2)
# The head turns, the shoulders stay.
stay = smooth(.35, -.55, z) * smooth(.75, .1, y) + smooth(-.55, -.95, y); head = 1 - np.clip(stay, 0, 1)

T = T[np.argsort(-np.round(P[T][:, :, 2].mean(1) * 10), kind='stable')]   # nearest first, so hidden skin is never shaded
lo, hi = P.min(0), P.max(0)
q = lambda v, k: np.clip(v * k + .5, 0, k)
data = b''.join([q((P - lo) / (hi - lo), 65535).astype('<u2').tobytes(), q(suv, 65535).astype('<u2').tobytes(),
                 T.astype('<u4' if len(P) > 65535 else '<u2').tobytes(), np.round(N * 127).astype('i1').tobytes(),
                 q(np.c_[front, fur / .2, head, sky, reach], 255).astype('u1').tobytes()])
json.dump({'vertices': len(P), 'triangles': len(T), 'min': lo.round(5).tolist(), 'max': hi.round(5).tolist(), 'furScale': .2,
           'pivot': [0, -.10, -.12], 'focus': [0, .24], 'eyes': [[x / 2048, 1 - y / 2048, r / 2048, 0] for x, y, r in EYES],
           'mesh': base64.b64encode(data).decode()}, open(f'{out}/tiger.json', 'w'))

# Side photo: same grade as the portrait, and the coat continued past its outline.
img = np.asarray(Image.open(f'{src}/side.webp').convert('RGB').resize((1280, 1280), Image.LANCZOS)).astype(np.float32) / 255
lum = img @ np.array([.3, .59, .11], np.float32)
solid = cv2.erode(cv2.morphologyEx((cv2.GaussianBlur(lum, (0, 0), 3) > .09).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((25, 25))), np.ones((15, 15)))
fill, w = img * solid[..., None], solid.astype(np.float32); acc, tot = fill.copy(), w.copy()
for sig in (6, 16, 40, 100):
    b, bw = cv2.GaussianBlur(fill, (0, 0), sig), cv2.GaussianBlur(w, (0, 0), sig)
    k = (1 - np.clip(tot, 0, 1)) * np.clip(bw * 4, 0, 1); acc += (b / (bw[..., None] + 1e-4)) * k[..., None]; tot += k
rgb = acc / np.maximum(tot, 1e-3)[..., None]
grey = (rgb @ np.array([.3, .59, .11], np.float32))[..., None]
rgb = np.clip((grey + (rgb - grey) * .70) * np.array([1.01, 1., .995]), 0, 1) * (1 - .38 * (1 - np.clip(grey / .5, 0, 1)))
Image.fromarray((np.clip(rgb, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{out}/tiger-side.webp', quality=88, method=6)
print(len(P), 'vertices', len(T), 'triangles')
