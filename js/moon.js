import { createTiger } from './tiger.js';

const $ = id => document.getElementById(id), root = document.documentElement;
const dive = document.querySelector('.dive'), narrow = matchMedia('(max-width: 800px), (max-aspect-ratio: 1)');
const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let tiger;

// One scroll takes the camera from the full scene, through the iris, into the black of the pupil.
function place() {
  const box = dive.getBoundingClientRect(), p = Math.min(1, Math.max(0, -box.top / (box.height - innerHeight)));
  const go = ramp(.03, .66, p), zoom = (narrow.matches ? 1 : .88) * 62 ** go;
  tiger?.setFrame({
    x: 0, y: (narrow.matches ? .13 : -.02) * (1 - ramp(0, .3, go)), zoom, focus: [0, .12],
    eye: ramp(.0, .30, go), hold: ramp(.02, .22, go), open: ramp(.55, .95, go), speed: 9,
  });
  tiger?.pause(p > .76);                                  // nothing of the tiger is left on screen
  $('far').style.transform = `scale(${1 + go * 5})`;
  $('far').style.opacity = 1 - ramp(.10, .34, go);
  $('floor').style.opacity = 1 - ramp(.1, .4, go);
  $('near').style.opacity = 1 - ramp(.0, .10, p); $('near').inert = p > .08;
  const dark = $('dark').style; dark.opacity = ramp(.60, .72, p); dark.visibility = p > .59 ? 'visible' : 'hidden';
  $('dark').firstElementChild.style.opacity = ramp(.72, .82, p);
}
addEventListener('scroll', place, { passive: true });
addEventListener('resize', place);

const buttons = [...document.querySelectorAll('button[data-mood]')];
for (const b of buttons) b.addEventListener('click', () => {
  root.dataset.mood = b.dataset.mood; tiger?.setEyes(b.dataset.mood);
  for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
});
try {
  place();
  tiger = await createTiger($('tiger'), { eyes: root.dataset.mood, moon: true, frame: { zoom: .88, focus: [0, .12] } });
  window.tiger = tiger; root.classList.add('ready'); place();
} catch (err) {
  console.error(err);                                     // no WebGL: a still portrait, and the page still reads
  $('tiger').hidden = true; $('fallback').hidden = false;
}
