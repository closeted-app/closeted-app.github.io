// The front page's "try it" box: sample outfits prepared in advance, so visitors cost nothing in AI.
import { art, SAMPLES } from './art.js';
import { RESTS } from './rules.js';
const piece = (name) => { const [, section, , hex, , , tee] = SAMPLES.find((s) => s[0] === name); return { name, section, hex, tee }; };
const LOOKS = {
  'Dinner date': [
    [['Navy polo', 'Khaki chinos', 'Brown loafers'], 'Navy stands out against khaki, and loafers make a polo look ready for dinner.'],
    [['White polo', 'Dark jeans', 'White sneakers'], 'White on dark blue is clean and relaxed, and the sneakers match the polo.'],
    [['Light blue Oxford', 'Khaki chinos', 'Brown loafers'], 'A soft blue shirt with khaki is a little dressier for a nicer restaurant.'],
  ],
  Office: [
    [['Light blue Oxford', 'Grey trousers', 'Black Oxfords'], 'Light blue and grey always work together, and black shoes keep it professional.'],
    [['White dress shirt', 'Khaki chinos', 'Brown loafers'], 'A crisp white shirt keeps chinos smart enough for work.'],
    [['Navy polo', 'Grey trousers', 'Brown loafers'], 'A dark polo with trousers is neat and cool on a hot day.'],
  ],
  Beach: [
    [['Grey T-shirt', 'Khaki shorts', 'White sneakers'], 'Light, loose and easy to wash.'],
    [['White polo', 'Navy shorts', 'White sneakers'], 'White keeps you cool, and navy shorts hide the sand.'],
    [['Olive polo', 'Khaki shorts', 'White sneakers'], 'Earthy colors that also work for lunch after the swim.'],
  ],
  Wedding: [
    [['Navy suit', 'White dress shirt', 'Black Oxfords', 'Burgundy tie'], 'Navy with a white shirt suits any wedding, and the tie adds one strong color.'],
    [['Charcoal suit', 'Light blue Oxford', 'Black Oxfords', 'Burgundy tie'], 'Charcoal is formal, and light blue softens it for a day wedding.'],
  ],
};
let now = 'Dinner date', n = 0, worn = [], note = '';
const top = ([names]) => names.find((x) => RESTS.has(piece(x).section));
const left = () => LOOKS[now].filter((l) => !worn.includes(top(l)));

function box() {
  const looks = left(), look = looks[n % (looks.length || 1)];
  const chips = Object.keys(LOOKS).map((o) => `<button data-try="pick" data-o="${o}" aria-pressed="${o === now}">${o}</button>`).join('');
  const card = look ? `<div class="wearing k${look[0].length}">${look[0].map(piece).map((p) => `<figure>${art(p.section, p.hex, p.tee)}<figcaption>${p.name}</figcaption></figure>`).join('')}</div>
      <p class="why">${look[1]}</p><div class="row"><button class="btn main" data-try="wear">Wear this</button>${looks.length > 1 ? '<button class="btn" data-try="next">Another outfit</button>' : ''}</div>`
    : `<p class="why">Every top for this is resting. In your own closet, tick a top once it is clean and it comes back early.</p><button class="btn main wide" data-try="clean">They are all clean now</button>`;
  return `<div class="chips" role="group" aria-label="Occasion">${chips}</div><p class="told" role="status">${note}</p>${card}`;
}
export const tryOut = () => `<section class="try" id="try"><div><h2>Try it now</h2><p>Where are you going? Tap one and see what Closeted would pick from these sample clothes.</p></div><div class="trybox">${box()}</div></section>`;

const DO = {
  pick: (d) => { now = d.o; n = 0; note = ''; },
  next: () => { n++; note = ''; },
  wear: () => { const looks = left(), t = top(looks[n % looks.length]); worn.push(t); n = 0; note = `${t} now rests for 7 days, so it is left out of the next outfits.`; },
  clean: () => { worn = []; n = 0; note = ''; },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-try]');
  if (!b) return;
  const { try: what, o } = b.dataset, root = b.closest('.trybox'), x = root.querySelector('.chips').scrollLeft;
  DO[what](b.dataset);
  root.innerHTML = box();
  root.querySelector('.chips').scrollLeft = x;
  (root.querySelector(o ? `[data-o="${o}"]` : `[data-try="${what}"]`) || root.querySelector('.btn')).focus({ preventScroll: true }); // keeps the place for keyboard users
});
