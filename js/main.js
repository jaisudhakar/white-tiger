import { createTiger } from './tiger.js';

const $ = id => document.getElementById(id);
const root = document.documentElement;
const narrow = matchMedia('(max-width: 860px)');

/* ---- which cubs can two parents have? 0 = orange, 1 = carrier, 2 = white (copies of the gene) ---- */
const CUB = [['orange', 'Orange'], ['orange', 'Orange carrier'], ['white', 'White']];
const passes = copies => [copies === 2 ? 1 : 0, copies >= 1 ? 1 : 0];   // the two genes a parent can hand down
$('cubs').innerHTML = '<li><div></div><span></span></li>'.repeat(4);
function cross() {
  const pick = n => Number(document.querySelector(`input[name=${n}]:checked`).value);
  const cubs = passes(pick('mother')).flatMap(m => passes(pick('father')).map(f => m + f)).sort((a, b) => b - a);
  cubs.forEach((c, i) => {
    const li = $('cubs').children[i];
    li.className = CUB[c][0]; li.lastElementChild.textContent = CUB[c][1];
  });
  const white = cubs.filter(c => c === 2).length, carry = cubs.filter(c => c === 1).length;
  $('odds').textContent = white === 4 ? 'Every cub is white.'
    : white ? `Each cub has a ${white === 2 ? "1 in 2" : "1 in 4"} chance of being white.`
    : carry === 4 ? 'No white cubs, but every cub carries the gene.'
    : carry ? 'No white cubs, but each has a 1 in 2 chance of carrying the gene.'
    : 'No white cubs, and none carry the gene.';
}
$('cross').addEventListener('change', cross);
cross();

/* ---- where the tiger stands in each section ---- */
const FACE = [0, 0], EYES = [0, 0.24];
const FRAMES = {
  hero:  [{ x: 0.42, y: -0.03, zoom: 1, focus: FACE },     { x: 0, y: 0.36, zoom: 1.02, focus: FACE }],
  coat:  [{ x: -0.46, y: -0.04, zoom: 1.02, focus: FACE }, { x: 0, y: 0.1, zoom: 1.3, focus: FACE }],
  gaze:  [{ x: 0, y: 0.24, zoom: 2.3, focus: EYES },       { x: 0, y: 0.25, zoom: 1.75, focus: EYES }],
  help:  [{ x: 0.46, y: -0.04, zoom: 1.05, focus: FACE },  { x: 0, y: 0.1, zoom: 1.3, focus: FACE }],
};
const sections = [...document.querySelectorAll('[data-frame]')];
let tiger, current = '';
function place() {
  const mid = innerHeight / 2;
  const now = sections.findLast(s => s.getBoundingClientRect().top <= mid)?.dataset.frame ?? 'hero';
  if (now !== current) {
    current = now;
    root.classList.toggle('away', now === 'coat' || now === 'help');
    if (FRAMES[now]) tiger?.setFrame(FRAMES[now][+narrow.matches]);
  }
  const h = $('history').getBoundingClientRect();
  tiger?.pause(h.top <= 0 && h.bottom >= innerHeight);     // fully covered: nothing to draw
}
const replace = () => { current = ''; place(); };
addEventListener('scroll', place, { passive: true });
addEventListener('resize', replace);

const buttons = [...document.querySelectorAll('[data-eye]')];
try {
  place();
  tiger = await createTiger($('tiger'), { assets: 'assets/', frame: (FRAMES[current] ?? FRAMES.hero)[+narrow.matches] });
  window.tiger = tiger;
  root.classList.add('ready');
  replace();
  for (const b of buttons) b.addEventListener('click', () => {
    tiger.setEyes(b.dataset.eye);
    root.dataset.eyes = b.dataset.eye;
    for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
  });
  let moved = 0;
  addEventListener('pointermove', () => { if (++moved === 120) $('hint').classList.add('seen'); });
} catch (err) {
  console.error(err);                                       // no WebGL: the page still reads, with a still portrait
  $('tiger').hidden = true; $('fallback').hidden = false; $('eyes').hidden = true; $('hint').hidden = true;
}
