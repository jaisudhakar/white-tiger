# White Tiger

A landing page about white tigers, with a live one behind it. The tiger's eyes lock on to the cursor and its head
follows; as you scroll it moves, zooms in on its eyes and steps aside for the text. The page also has a cub-colour
calculator, a short history and ways to help, with sources in the footer.

- `index.html`, `style.css`: the page. All copy is in the HTML.
- `js/main.js`: the calculator, and `FRAMES`, which sets where the tiger stands in each section (desktop, phone).
- `js/tiger.js`: the tiger itself, reusable on its own.
- `moon.html`, `moon.css`, `js/moon.js`: a second, separate page. The same tiger in front of a giant moon; scrolling dives
  into its eye. `tools/build_moon.py` draws the moon.

No build step. Serve the folder with any static server and open it (ES modules do not load from `file://`):

```bash
python3 -m http.server 8000
```

## Use it in another page

Copy `js/tiger.js`, `assets/` and `vendor/`, keep the import map from `index.html`, give a `<canvas>` a size, then:

```js
import { createTiger } from './js/tiger.js';
const tiger = await createTiger(canvas, { assets: 'assets/', eyes: 'ice' }); // ice | amber | violet
tiger.setEyes('amber'); tiger.blink();
tiger.setFrame({ x: 0.4, y: 0, zoom: 1, focus: [0, 0] }); // move it aside; x and y run from -1 to 1
tiger.pause(true); tiger.dispose();
```

Turn limits (`MAX_YAW`, `MAX_PITCH`) and colours (`LOOKS`) are at the top of `js/tiger.js`.

## How it works

The head is a real 3D mesh (52,000 triangles) painted by two AI-generated photos of the same tiger, front and side.
`tools/build_head.py` fits the mesh to the front photo, bends the side photo to match, and stores per point which photo
to use, how long the fur is and how much light can reach it. In the browser, `js/tiger.js` grows up to 20,000 hair strands
and the whiskers from that, and draws the eyes live in the shader. If frames run late it lowers its own resolution and
strand count (`LEVELS`). The head turns about 30
degrees each way; it has no back.

To rebuild `assets/` from `source/`: `python3 tools/build_assets.py source/portrait.png assets`, then
`python3 tools/build_head.py source assets`.

three.js r180 (MIT) is vendored in `vendor/`. Barlow, Barlow Condensed and League Gothic (OFL) are in `assets/fonts/`.
