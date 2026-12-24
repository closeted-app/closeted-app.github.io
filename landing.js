// The page people see before they sign in. Each part fills one screen.
import { art } from './art.js';
import { configured } from './api.js';
import { tryOut } from './tryout.js';
import { inApp, openOutside } from './inapp.js';
const cfg = window.CLOSETED;
const app = inApp();
export const signInArea = () => (!configured() ? '<p class="note">Closeted is being set up. Please come back soon.</p>' : app ? openOutside(app) : '<div class="gbtn"></div>');
const rail = [['suits', '#24365e'], ['shirts', '#f5f5f3'], ['shirts', '#a9c6e6'], ['polos', '#eb2f33'], ['polos', '#24365e']];
const SCREENS = [['scan', 'Line it up', 'The outline turns white when it fits, and the photo takes itself.'], ['cabinet', 'See it all', 'Every piece, sorted by type.'], ['outfit', 'Get the outfit', 'Best one first, with a reason.'], ['rest', 'Skip repeats', 'Worn tops rest for 7 days, or until you tick them clean.']];

let prices = null;
const price = (plan) => (plan === 'year'
  ? `<p class="big"><b>₱${prices.year}</b> a year</p><p>Save ₱${prices.month * 12 - prices.year} compared with paying monthly.</p>`
  : `<p class="big"><b>₱${prices.month}</b> a month</p><p>Pay for one month at a time.</p>`);
const ask = (q, a) => `<details><summary>${q}</summary><p>${a}</p></details>`;

export function landing({ days, prices: p }) {
  prices = p;
  const links = `<a href="#screens">Screens</a>${prices ? '<a href="#pricing">Pricing</a>' : ''}<a href="#questions">Questions</a>`;
  return `<div class="land">
  <header><a class="logo" href="#top">Closeted</a><nav aria-label="Page">${links}</nav><details class="menu"><summary>Menu</summary><div>${links}</div></details><button class="btn slim" data-do="login">Sign in</button></header>
  <section class="hero" id="top"><div><h1>Wear more of what you own</h1><p>Take photos of your clothes. AI picks the outfit for wherever you are going.</p>
    ${signInArea()}<p class="small">${prices ? `${days} days free. Then ₱${prices.month} a month.` : 'Free while we are starting.'} <a class="peek" href="#try">Try it first</a></p></div>
    <div class="closet" aria-hidden="true"><i></i>${rail.map(([s, c]) => `<div><u></u>${art(s, c)}</div>`).join('')}<p>${['#7d4a2a', '#2b2729', '#f2f2f0'].map((c) => art('shoes', c)).join('')}</p></div></section>
  ${tryOut()}
  <section class="steps"><div class="s1"><h2>Snap</h2><p>Hold your phone over your clothes. It takes the photo for you.</p>${art('polos', '#24365e')}</div><div class="s2"><h2>Tell</h2><p>Say where you are going, and what the weather is like.</p><p class="said">Dinner date, hot</p></div><div class="s3"><h2>Go</h2><p>Three outfits, best one first. Get dressed.</p><div class="trio">${art('polos', '#f5f5f3')}${art('pants', '#c9aa78')}${art('shoes', '#7d4a2a')}</div></div></section>
  <section class="screens" id="screens"><h2>See the screens</h2><p>The real app, with sample clothes.</p><div tabindex="0" role="group" aria-label="App screens">${SCREENS.map(([f, t, d]) => `<figure><img src="screen-${f}.webp" width="390" height="780" loading="lazy" alt=""><figcaption><b>${t}</b>${d}</figcaption></figure>`).join('')}</div></section>
  ${prices ? `<section class="cost" id="pricing"><div><h2>Try it free for ${days} days</h2><p>No card needed, and no payment is ever taken automatically.</p></div><div class="tag"><div class="switch" role="group" aria-label="Plan"><button data-price="month" aria-pressed="true">Monthly</button><button data-price="year" aria-pressed="false">Yearly</button></div><div class="amount" aria-live="polite">${price('month')}</div><ul><li>300 pieces of clothing</li><li>5 wardrobes</li><li>AI outfits and suggestions</li></ul><button class="btn main wide" data-do="login">Start free</button></div></section>` : ''}
  <section class="faq" id="questions"><h2>Good questions</h2><div>${prices ? ask('Do I need a card?', 'No. You only pay if you want to stay after the free days. No payment is ever taken automatically.') + ask('What happens if I stop paying?', 'Your clothes, photos and saved looks stay, and you can still open them. Adding clothes and getting outfits pause until you subscribe again.') : ''}${ask('Who can see my clothes?', 'Other customers cannot. Photos are stored privately by Closeted, and our AI service, Claude, reads a small copy to label them.')}${ask('Which phones work?', 'Any phone or computer with an up-to-date web browser.')}${ask('What if I lose internet?', 'Changes you make while Closeted is open wait on your device and are saved when you are back online. Opening Closeted, adding photos and getting AI outfits need internet.')}${ask('Can I delete everything?', 'Yes. One button in your account deletes your clothes and photos.')}</div></section>
  <footer><h2>Ready to open your closet?</h2><button class="btn main" data-do="login">Sign in with Google</button><p class="small"><a href="privacy.html">Privacy</a> <a href="terms.html">Terms</a>${cfg.CONTACT ? ` <a href="mailto:${encodeURI(cfg.CONTACT)}">Contact us</a>` : ''}</p></footer></div>`;
}
document.addEventListener('click', (e) => {
  const menu = document.querySelector('.menu[open]');
  if (menu && !e.target.closest('.menu summary')) menu.open = false;
  const b = e.target.closest('[data-price]');
  if (!b) return;
  b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  document.querySelector('.amount').innerHTML = price(b.dataset.price);
});

let gsi, began;
export async function googleButtons(onCredential) {
  if (app) return;
  gsi ||= new Promise((ok, no) => { const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, onload: ok, onerror: () => { gsi = null; no(new Error('blocked')); } }); document.head.append(s); });
  await gsi;
  const g = window.google.accounts.id;
  if (!began) { began = true; g.initialize({ client_id: cfg.CLIENT_ID, callback: (r) => onCredential(r.credential), auto_select: false, ux_mode: 'popup' }); }
  document.querySelectorAll('.gbtn:empty').forEach((el) => g.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(320, el.clientWidth || 280) }));
}
