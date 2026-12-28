# White Tiger

An interactive white tiger portrait. The eyes lock on to the cursor, the head follows with weight, and a coloured
glow drifts behind it and lights the fur. It blinks, breathes, and looks around when nobody is moving.

No build step. Serve the folder with any static server and open it (ES modules do not load from `file://`):

```bash
python3 -m http.server 8000
```

## Use it in another page

Copy `js/tiger.js`, `assets/` and `vendor/`, keep the import map from `index.html`, give a `<canvas>` a size, then:

```js
import { createTiger } from './js/tiger.js';
const tiger = await createTiger(canvas, { assets: 'assets/', eyes: 'ice' }); // ice | amber | violet
tiger.setEyes('amber'); tiger.blink(); tiger.dispose();
```

Turn limits (`MAX_YAW`, `MAX_PITCH`) and colours (`LOOKS`) are at the top of `js/tiger.js`.

## How it works

One AI-generated portrait is cut out and laid over a sculpted relief mesh, so turning the head gives real parallax
and lighting. The eyes are drawn live in the shader. It is a relief, not a full 3D body: it is built for turns of about
20 degrees and has no back of the head. `tools/build_assets.py` rebuilds `assets/` from `source/portrait.png`.

three.js r180 (MIT) is vendored in `vendor/`.
