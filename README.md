# White Tiger

A landing page about white tigers, with a live one behind it. The tiger's eyes lock on to the cursor and its head
follows; as you scroll it moves, zooms in on its eyes and steps aside for the text. The page also has a cub-colour
calculator, a short history and ways to help, with sources in the footer.

- `index.html`, `style.css`: the page. All copy is in the HTML.
- `js/main.js`: the calculator, and `FRAMES`, which sets where the tiger stands in each section (desktop, phone).
- `js/tiger.js`: the tiger itself, reusable on its own.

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

One AI-generated portrait is cut out and laid over a sculpted relief mesh, so turning the head gives real parallax
and lighting. The eyes are drawn live in the shader. It is a relief, not a full 3D body: it is built for turns of about
15 degrees and has no back of the head. `tools/build_assets.py` rebuilds `assets/` from `source/portrait.png`.

three.js r180 (MIT) is vendored in `vendor/`. Barlow and Barlow Condensed (OFL) are in `assets/fonts/`.
