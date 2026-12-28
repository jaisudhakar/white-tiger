import { createTiger } from './tiger.js';

const stage = document.getElementById('stage');
const hint = document.getElementById('hint');
const buttons = [...document.querySelectorAll('[data-eye]')];
if (matchMedia('(pointer: coarse)').matches) hint.textContent = 'Drag your finger. The tiger is watching.';

try {
  const tiger = await createTiger(document.getElementById('tiger'), { assets: 'assets/' });
  stage.classList.add('ready');
  window.tiger = tiger;
  for (const b of buttons) b.addEventListener('click', () => {
    tiger.setEyes(b.dataset.eye);
    for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
  });
  let moved = 0;
  stage.addEventListener('pointermove', () => { if (++moved === 90) hint.classList.add('seen'); });
} catch (err) {
  console.error(err);
  document.getElementById('tiger').hidden = true;
  document.getElementById('fallback').hidden = false;
  document.querySelector('.ui').hidden = true;
}
