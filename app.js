import { Store, uid } from './store.js';
import * as stylist from './ai.js';
import { call, session, whenSignedOut, message, dataUrl, configured } from './api.js';
import { landing, googleButtons, signInArea } from './landing.js';
import { Cutter } from './cutout.js';
import { Scanner } from './scanner.js';
import { art, SAMPLES } from './art.js';
import { SECTIONS, ROLE, RESTS, DRESSY, isResting, daysLeft, restUntil, swaps, missing, basicOutfits, goal, colorOf, COLORS } from './rules.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const MAX_ITEMS = 300, MAX_WARDROBES = 5, SEARCH_FROM = 20, TABS = { cabinet: 'Cabinet', scan: 'Scan', outfits: 'Outfits', picks: 'AI picks' };
const CROSS = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
const START = {
  occasions: ['Wedding or gala', 'Business meeting', 'Office', 'Church or family event', 'Dinner date', 'Weekend out', 'Beach'],
  weathers: ['Hot', 'Warm', 'Rainy', 'Cool', 'Indoors, air-conditioned'],
  occasion: 'Office', weather: 'Hot', wardrobe: 'main', restDays: 7, list: [], declined: [], picks: {},
};
const TICK = '<svg class="tk" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9.5l4 4L15 5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const S = { q: '', hue: '', tab: 'cabinet', items: [], wardrobes: [], looks: [], set: structuredClone(START), section: 'all', open: '', result: null, busy: '', scanned: [], kind: 'Top', working: 0 };
let store, user, scanner, sheet = null;
const cutter = new Cutter(new URL('./', import.meta.url).href);
const forAI = new Map();

/* ---------- small helpers ---------- */
const mine = () => S.items.filter((i) => i.w === S.set.wardrobe);
const ready = () => mine().filter((i) => i.status === 'ok' && !isResting(i));
const wardrobe = () => S.wardrobes.find((w) => w.id === S.set.wardrobe) || S.wardrobes[0];
const picture = (i) => (i.art ? art(i.section, i.hex, i.art === 'tee') : `<img data-photo="${esc(i.photo)}" alt="">`);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const names = (items) => { const t = items.map((i) => i.name).join(', '); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); };
let toastTimer, undoLast;
function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); el.focus(); }
/** Turns a form's button into a check for a moment, then goes on. */
function saved(form, next) {
  const now = sheet, b = $('button.main', form);
  b.innerHTML = `${TICK} Saved`; b.classList.add('ok'); b.disabled = true;
  setTimeout(() => { if (sheet === now) next(); }, 650);
}
function toast(text, undo) { // undo: puts back what was just removed
  const t = $('#toast'); (sheet ? $('#sheet') : document.body).append(t);
  t.textContent = text; undoLast = undo;
  if (undo) t.insertAdjacentHTML('beforeend', '<button data-do="putBack">Undo</button>');
  t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 4200);
}
const saveItem = (i) => store.put('items', i);
const saveWardrobes = () => S.wardrobes.forEach((w) => store.put('wardrobes', w)); // the first one is only written once there is a second
const saveSettings = () => store.putSettings(S.set);
async function hydrate(root) {
  await Promise.all([...root.querySelectorAll('img[data-photo]')].map(async (img) => {
    const id = img.dataset.photo; img.removeAttribute('data-photo');
    try { img.src = await store.url(id); } catch { /* leaves the empty tile */ }
  }));
}

/* ---------- views ---------- */
function tile(i, act = 'item') {
  const tag = i.status === 'new' ? '<em class="soft">New</em>' : i.status === 'odd' ? '<em class="soft">Check this</em>' : isResting(i) ? '<em>Unavailable</em>' : '';
  return `<button class="item ${isResting(i) ? 'off' : ''}" data-do="${act}" data-id="${i.id}">${tag}<div class="pic">${picture(i)}</div><span>${esc(i.name)}</span></button>`;
}
const trouble = (e) => toast(e.code === 'offline' ? 'No connection. Your changes are kept here and will be saved when you are back online.' : message(e));
const SAVED = { saved: 'All saved', saving: 'Saving', waiting: 'Waiting for connection', lost: 'Last change not saved' };
const saveState = () => (S.working && navigator.onLine ? 'saving' : store.state());
function showSaved() { // only touches the label, so typing and scrolling are not disturbed
  const el = $('#saved'), s = saveState();
  if (el && el.dataset.s !== s) { el.dataset.s = s; el.textContent = SAVED[s]; }
}
const topBar = (right = '') => `<div class="top"><div class="grow"><button class="pick" data-do="wardrobes">${esc(wardrobe().name)}</button><div id="saved" role="status" data-s="${saveState()}">${SAVED[saveState()]}</div></div>${right}
  <button class="round" data-do="settings" aria-label="Account and settings"><svg viewBox="0 0 24 24"><path d="M4 7h9m5 0h2M4 17h2m5 0h9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="15.500" cy="7" r="2.500" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="8.500" cy="17" r="2.500" fill="none" stroke="currentColor" stroke-width="2.2"/></svg></button></div>`;

function cabinet() {
  const items = mine();
  if (!items.length) {
    return topBar() + `<section class="hello"><h1>Let’s add your first shirt</h1><div class="disc">${art('polos', '#24365e')}</div>
      <button class="btn main wide" data-do="tab" data-tab="scan">Take a photo</button>
      ${S.items.some((i) => i.art) ? '' : '<button class="btn plain wide" data-do="samples">Just looking? Try sample clothes</button>'}</section>`;
  }
  const have = Object.keys(SECTIONS).filter((s) => items.some((i) => i.section === s));
  if (S.section !== 'all' && !have.includes(S.section)) S.section = 'all';
  const chip = (key, label) => `<button data-do="section" data-section="${key}" aria-pressed="${S.section === key}">${label}</button>`;
  const order = Object.keys(SECTIONS);
  const rank = (i) => (i.status === 'ok' ? 1 : 0);
  const search = items.length >= SEARCH_FROM, hues = COLORS.filter((c) => items.some((i) => colorOf(i) === c));
  if (!search) S.q = S.hue = '';
  if (S.hue && !hues.includes(S.hue)) S.hue = '';
  shownNow = () => items.filter((i) => (S.section === 'all' || i.section === S.section) && (!S.hue || colorOf(i) === S.hue) && matches(i))
    .sort((a, b) => rank(a) - rank(b) || order.indexOf(a.section) - order.indexOf(b.section) || a.at - b.at);
  const waiting = items.filter((i) => i.status === 'new').length;
  return topBar(`<span class="muted small">${plural(items.length, 'item')}</span>`)
    + `<div class="chips">${chip('all', 'All')}${have.map((s) => chip(s, `${SECTIONS[s]} ${items.filter((i) => i.section === s).length}`)).join('')}</div>`
    + (waiting ? `<div class="note"><span>${S.labelling ? `AI is labelling ${plural(waiting, 'item')}` : `${plural(waiting, 'item')} not labelled yet`}</span>${S.labelling ? '' : '<button data-do="label">Label now</button>'}</div>` : '')
    + goalCard()
    + (search ? `<div class="find"><input type="search" id="q" value="${esc(S.q)}" placeholder="Search your clothes" aria-label="Search your clothes" autocomplete="off"><select data-change="hue" aria-label="Color">${option('', 'Any color', S.hue)}${hues.map((c) => option(c, c, S.hue)).join('')}</select></div>` : '')
    + `<div id="found">${found()}</div>`;
}
let shownNow = () => [];
const matches = (i) => { const text = `${i.name} ${i.color} ${i.pattern} ${SECTIONS[i.section]}`.toLowerCase(); return S.q.toLowerCase().split(/\s+/).every((w) => text.includes(w)); };
const found = () => { const list = shownNow(); return list.length ? `<div class="grid">${list.map((i) => tile(i)).join('')}</div>` : '<div class="note"><span>Nothing matches.</span><button data-do="clearFind">Show all</button></div>'; };

/** Until the first outfit is possible, shows what is still missing. */
function goalCard() {
  const items = mine();
  if (S.set.goal || !items.length || items.some((i) => i.art)) return '';
  const steps = goal(items), n = steps.filter(([, ok]) => ok).length;
  if (n === 3) return `<section class="goal done"><svg class="spark" viewBox="0 0 60 44" aria-hidden="true"><path d="M24 4q2 16 18 18q-16 2-18 18q-2-16-18-18q16-2 18-18Z"/><path d="M49 2q1 7 8 8q-7 1-8 8q-1-7-8-8q7-1 8-8Z"/></svg><div><h2>Your first outfit is ready</h2><p>You have a top, a bottom and shoes.</p></div><button class="btn main" data-do="firstOutfit">See it</button></section>`;
  return `<section class="goal"><div><h2>${n} of 3 for your first outfit</h2><ul>${steps.map(([t, ok]) => `<li class="${ok ? 'ok' : ''}"><i>${ok ? TICK : ''}</i>${t}<span class="vh">${ok ? ', done' : ', still needed'}</span></li>`).join('')}</ul></div></section>`;
}

const KINDS = {
  Top: 'M38 10L62 10L82 17L98 44L83 53L78 43L79 103L21 103L22 43L17 53L2 44L18 17Z',
  Bottom: 'M28 5H72L80 105H58L50 36L42 105H20Z',
  Shoes: 'M5 52Q12 34 26 44L46 62V78H5ZM95 52Q88 34 74 44L54 62V78H95Z',
  Suit: 'M36 8L64 8L84 17Q92 22 93 34L96 88L83 90L79 46L80 104L20 104L21 46L17 90L4 88L7 34Q8 22 16 17Z',
};
function scan() {
  if (scanner?.on) return null; // the live camera keeps its own screen
  const left = MAX_ITEMS - S.items.length;
  return topBar() + `<section class="start"><h1>Scan your clothes</h1><p class="muted">Lay one item flat or hang it up. Hold your phone over it, and the photo takes itself.</p>
    <div class="frame"><svg viewBox="0 0 100 110"><path d="${KINDS.Top}" fill="none" stroke="#a9d6f5" stroke-width="1.8" stroke-dasharray="4 3"/></svg></div>
    ${left > 0 ? `<button class="btn main wide" data-do="camera">${S.noLive ? 'Take a photo' : 'Start scanning'}</button><button class="btn wide" data-do="gallery">Choose photos you already have</button>` : `<p class="note">You have reached ${MAX_ITEMS} items. Remove some to add more.</p>`}
    <p class="muted small">Other customers cannot see your photos. AI looks at a small copy of each one to label it.</p></section>${goalCard()}${added()}`;
}
const about = (i) => (i.status === 'new' ? (S.labelling ? 'AI is labelling this' : 'Not labelled yet') : i.status === 'odd' ? 'AI could not see clothing here. Tap to fix or remove.'
  : `${SECTIONS[i.section]}, ${i.color}, ${i.pattern}<br>${i.fabric[0].toUpperCase() + i.fabric.slice(1)} fabric, ${DRESSY[i.dressy].toLowerCase()}`);
function added() {
  const items = S.scanned.map((id) => S.items.find((i) => i.id === id)).filter(Boolean).reverse();
  if (!items.length && !S.working) return '';
  return `<h2 style="margin-top:26px">${S.working ? `Preparing ${plural(S.working, 'photo')}` : `${plural(items.length, 'item')} added`}</h2><p class="muted">Nothing for you to fill in. Tap one if AI got it wrong.</p>
    <div class="list">${items.map((i) => `<button class="line" data-do="item" data-id="${i.id}"><div class="pic">${picture(i)}</div><div><b>${esc(i.name)}</b><span class="muted small">${i.status === 'ok' ? about({ ...i, color: esc(i.color), pattern: esc(i.pattern) }) : about(i)}</span></div></button>`).join('')}</div>`;
}

function drop(kind, label) {
  const list = S.set[kind + 's'], open = S.open === kind;
  return `<div class="drop"><span>${label}</span><button data-do="open" data-kind="${kind}" aria-expanded="${open}">${esc(S.set[kind])}</button>
    ${open ? `<ul>${list.map((t, n) => `<li class="${t === S.set[kind] ? 'on' : ''}"><button data-do="choose" data-kind="${kind}" data-n="${n}">${esc(t)}</button>${list.length > 1 ? `<button class="x" data-do="untheme" data-kind="${kind}" data-n="${n}" aria-label="Delete ${esc(t)}">${CROSS}</button>` : ''}</li>`).join('')}
      <li><form class="add" data-form="theme" data-kind="${kind}" style="flex:1"><input name="t" maxlength="40" aria-label="New ${kind}" placeholder="${kind === 'occasion' ? 'Add one, like Baptism, outdoors' : 'Add one, like Windy'}"><button class="btn navy slim">Add</button></form></li></ul>` : ''}</div>`;
}
function lookCard(l, n, total) {
  const pieces = l.items, main = pieces.filter((i) => !['shoes', 'layer', 'extra'].includes(ROLE[i.section])), low = pieces.filter((i) => !main.includes(i));
  const piece = (i, c) => `<button class="${c}" data-do="item" data-id="${i.id}" aria-label="${esc(i.name)}">${picture(i)}</button>`;
  return `<article class="look ${n === S.result.n ? 'on' : ''}"><div class="head"><div><h2>${['Best', 'Second', 'Third'][n]} outfit</h2><span class="muted small">${n + 1} of ${total}</span></div><button class="btn slim" data-do="save" data-n="${n}" ${l.saved ? 'disabled' : ''}>${l.saved ? TICK + ' Saved' : 'Save look'}</button></div>
    <div class="lay">${main.map((i) => piece(i, main.length === 1 ? 'one' : '')).join('')}${low.map((i) => piece(i, low.length === 1 ? 'low solo' : 'low')).join('')}</div>
    <h3>${esc(names(pieces))}</h3><p class="muted why">${esc(l.why)}</p>
    <button class="btn main wide" data-do="wear" data-n="${n}">Wear this</button>
    <div class="row"><button class="btn slim" data-do="swap" data-n="${n}">Swap a piece</button><button class="btn slim next" data-do="next">${n + 1 < total ? 'Next outfit' : 'New ideas'}</button></div></article>`;
}
const bones = (n) => Array.from({ length: n }, (_, i) => `<article class="look bone ${i ? '' : 'on'}" aria-hidden="true"><b></b><div class="lay"><i></i><i></i><i class="low"></i></div><b></b><b class="short"></b><b class="tall"></b></article>`).join('');
function outfits() {
  const resting = mine().filter((i) => isResting(i));
  const undo = S.undo ? `<div class="note blue"><span>${esc(S.undo.text)}</span><button data-do="undo">Undo</button></div>` : '';
  if (S.busy === 'outfits') return `<h1>Picking your outfits</h1><p class="muted" role="status" style="margin-bottom:12px">${esc(S.set.occasion)}, ${esc(S.set.weather.toLowerCase())}. This takes a few seconds.</p><div class="looks">${bones(3)}</div>`;
  if (S.result) {
    const r = S.result;
    return `<button class="back" data-do="again">Change occasion or weather</button><h1>${esc(r.occasion)}</h1><p class="muted" style="margin-bottom:12px">${esc(r.weather)}</p>
      ${r.ai ? '' : `<div class="note"><span>${esc(r.note)} These were matched by simple rules instead.</span><button data-do="retry">Try AI again</button></div>`}
      <div class="looks">${r.looks.map((l, n) => lookCard(l, n, r.looks.length)).join('')}</div>`;
  }
  const need = missing(ready());
  const saved = S.looks.filter((l) => l.w === S.set.wardrobe && l.kind === 'saved').sort((a, b) => b.at - a.at);
  return topBar() + undo + `<div class="ask">${drop('occasion', 'Occasion')}${drop('weather', 'Weather')}<button class="btn main wide" data-do="show" ${need ? 'disabled' : ''}>Show outfits</button></div>
    ${need ? `<p class="note" style="margin-top:14px">Add ${need} to get your first outfit.${resting.length ? ' Or tick a resting item that is clean.' : ''}</p>` : ''}
    ${resting.length ? `<h2 style="margin-top:28px">Resting</h2><p class="muted">Tick what is clean and ready to wear.</p><div class="list">${resting.map((i) => `<div class="line"><div class="pic">${picture(i)}</div><div><b>${esc(i.name)}</b><span class="muted small">Back in ${plural(daysLeft(i), 'day')}</span></div><label class="tick"><input type="checkbox" data-change="clean" data-id="${i.id}" aria-label="${esc(i.name)} is ready to wear"></label></div>`).join('')}</div>` : ''}
    ${saved.length ? `<h2 style="margin-top:28px">Saved looks</h2><div class="list">${saved.map((l) => { const it = l.items.map((id) => S.items.find((i) => i.id === id)).filter(Boolean); return `<div class="line"><div class="pic">${it[0] ? picture(it[0]) : ''}</div><div><b>${esc(l.names)}</b><span class="muted small">${esc(l.occasion)}, ${esc(l.weather.toLowerCase())}</span></div><button class="x" data-do="unsave" data-id="${l.id}" aria-label="Remove saved look">${CROSS}</button></div>`; }).join('')}</div>` : ''}`;
}

function picks() {
  const list = S.set.list, now = S.set.picks[S.set.wardrobe] || [], enough = mine().filter((i) => i.status === 'ok').length >= 3;
  const pic = (p) => `<div class="pic">${art(p.section, p.hex)}</div>`;
  if (S.busy === 'picks') return `<h1>Looking for gaps</h1><p class="muted" role="status">AI is checking what would go with your clothes.</p><div class="list">${'<div class="line bone" aria-hidden="true"><i></i><div><b></b><b class="short"></b></div></div>'.repeat(3)}</div>`;
  return topBar() + `<h1>What to add next</h1><p class="muted">Pieces that go with what you own.</p>
    ${!enough ? '<p class="note" style="margin-top:14px">Scan at least three items first, so AI has something to match.</p>' : ''}
    <div class="list">${now.map((p, n) => `<div class="line" style="grid-template-columns:66px 1fr;align-items:start">${pic(p)}<div><b>${esc(p.name)}</b><span class="muted small">${esc(p.why)}</span><div class="row"><button class="btn navy slim" data-do="want" data-n="${n}">Add to list</button><button class="btn slim" data-do="nope" data-n="${n}">No thanks</button></div></div></div>`).join('')}</div>
    ${enough ? `<button class="btn ${now.length ? '' : 'main'} wide" style="max-width:560px" data-do="suggest">${now.length ? 'Suggest others' : 'Suggest three pieces'}</button>` : ''}
    ${list.length ? `<h2 style="margin-top:30px">Shopping list</h2><p class="muted">Bought it? Scan it and it joins your wardrobe.</p><div class="list">${list.map((p, n) => `<div class="line">${pic(p)}<b>${esc(p.name)}</b><button class="x" data-do="unwant" data-n="${n}" aria-label="Remove ${esc(p.name)}">${CROSS}</button></div>`).join('')}</div>` : ''}`;
}

const VIEWS = { cabinet, scan, outfits, picks };
function render(toTop) {
  $('#nav').innerHTML = '<b>Closeted</b>' + Object.entries(TABS).map(([k, v]) => `<button data-do="tab" data-tab="${k}" ${k === S.tab ? 'aria-current="page"' : ''}>${v}</button>`).join('');
  const html = VIEWS[S.tab]();
  if (html === null) { const c = $('#count'); if (c) c.textContent = `${S.scanned.length + S.working} scanned`; } else { $('#view').innerHTML = html; hydrate($('#view')); }
  if (toTop) { scrollTo(0, 0); const v = $('#view'); v.classList.remove('fade'); void v.offsetWidth; v.classList.add('fade'); }
}
function go(tab) {
  if (scanner?.on && tab !== 'scan') scanner.stop();
  if (tab !== S.tab) $('#toast').classList.remove('on');
  S.tab = tab; S.open = '';
  try { sessionStorage.setItem('tab', tab); } catch { /* private mode */ }
  render(true);
}

/* ---------- sheets ---------- */
function openSheet(html) {
  const d = $('#sheet'); sheet = html; d.innerHTML = html();
  hydrate(d); if (!d.open) d.showModal(); d.scrollTop = 0;
}
const redraw = () => sheet && openSheet(sheet);
function closeSheet() { const t = $('#toast'); document.body.append(t); $('#sheet').close(); sheet = null; }
const head = (t) => `<div class="head"><h2>${esc(t)}</h2><button class="x" data-do="close" aria-label="Close">${CROSS}</button></div>`;
const option = (v, label, now) => `<option value="${esc(v)}" ${String(v) === String(now) ? 'selected' : ''}>${esc(label)}</option>`;

const itemSheet = (id) => () => {
  const i = S.items.find((x) => x.id === id);
  return `${head(i.name)}<div class="pic big">${picture(i)}</div>
    <p class="muted" style="text-align:center;margin-bottom:14px">${i.lastWorn ? `Last worn ${new Date(i.lastWorn).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}` : 'Not worn yet'}${isResting(i) ? `. Back in ${plural(daysLeft(i), 'day')}` : ''}</p>
    ${isResting(i) ? `<button class="btn navy wide" style="margin-bottom:16px" data-do="clean" data-id="${id}">It is clean and ready</button>` : ''}
    <form data-form="item" data-id="${id}"><label>Name<input name="name" maxlength="40" value="${esc(i.status === 'new' ? '' : i.name)}" placeholder="Navy polo" required></label>
    <div class="two"><label>Section<select name="section">${Object.entries(SECTIONS).map(([k, v]) => option(k, v, i.section)).join('')}</select></label><label>Color<input name="color" maxlength="24" value="${esc(i.color)}"></label>
    <label>How dressy<select name="dressy">${DRESSY.slice(1).map((d, n) => option(n + 1, d, i.dressy)).join('')}</select></label><label>Fabric<select name="fabric">${['light', 'medium', 'heavy'].map((f) => option(f, f[0].toUpperCase() + f.slice(1), i.fabric)).join('')}</select></label></div>
    ${S.wardrobes.length > 1 ? `<label>Wardrobe<select name="w">${S.wardrobes.map((w) => option(w.id, w.name, i.w)).join('')}</select></label>` : ''}
    <button class="btn main wide">Save</button></form>
    <button class="btn danger wide" style="margin-top:6px" data-do="remove" data-id="${id}" data-sure="Tap again to remove it">Remove this item</button>`;
};
const wardrobeSheet = () => `${head('My wardrobes')}<div style="display:grid;gap:8px">${S.wardrobes.map((w) => {
  const items = S.items.filter((i) => i.w === w.id);
  return `<div><button class="rack" data-do="use" data-id="${w.id}" ${w.id === S.set.wardrobe ? 'aria-current="true"' : ''}><div class="hang">${items.slice(0, 4).map(picture).join('')}</div><div class="bar"><span>${esc(w.name)}</span><span>${plural(items.length, 'item')}</span></div></button>
    <div class="rackrow"><button class="btn slim" style="background:none" data-do="rename" data-id="${w.id}">Rename</button>${S.wardrobes.length > 1 ? `<button class="btn danger slim" data-do="dropWardrobe" data-id="${w.id}" data-sure="Tap again to delete ${plural(items.length, 'item')}">Delete</button>` : ''}</div></div>`;
}).join('')}</div>
  ${S.wardrobes.length < MAX_WARDROBES ? '<form class="add" data-form="wardrobe" style="padding:10px 0 0"><input name="t" maxlength="30" aria-label="New wardrobe" placeholder="New wardrobe, like Travel bag"><button class="btn navy slim">Add</button></form>' : `<p class="muted small">You can have ${MAX_WARDROBES} wardrobes.</p>`}`;
const renameSheet = (id) => () => `${head('Rename wardrobe')}<form data-form="rename" data-id="${id}"><label>Name<input name="t" maxlength="30" required value="${esc(S.wardrobes.find((w) => w.id === id).name)}"></label><button class="btn main wide">Save</button></form>`;
const swapSheet = (n) => () => {
  const look = S.result.looks[n], blocks = look.items.map((p) => [p, swaps(p, look.items, ready())]).filter(([, o]) => o.length);
  return head('Swap a piece') + (blocks.length ? blocks.map(([p, o]) => `<h3>Instead of ${esc(p.name)}</h3><div class="opts">${o.map((i) => `<button class="item" data-do="swapTo" data-n="${n}" data-from="${p.id}" data-id="${i.id}"><div class="pic">${picture(i)}</div><span>${esc(i.name)}</span></button>`).join('')}</div>`).join('') : '<p class="muted">You have nothing else to swap in yet.</p>');
};
const date = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
function planCard() {
  const p = user.plan;
  if (!p.charge) return '';
  const left = Math.max(0, Math.ceil((p.until - Date.now()) / 864e5));
  const title = p.waiting ? 'Your receipt is being checked' : p.paid ? `Paid until ${date(p.until)}` : left ? `${plural(left, 'free day')} left` : 'Your free days are over';
  return `<div class="plan"><b>${title}</b><p>${p.waiting ? 'You can keep using Closeted meanwhile.' : p.paid ? 'Thank you for subscribing.' : `Then ₱${p.prices.month} a month, only if you continue.`}</p>${p.waiting ? '' : `<button class="btn main wide" data-do="subscribe">${p.paid ? 'Renew' : 'Subscribe'}</button>`}</div>`;
}
const paySheet = () => { const p = user.plan.prices, year = S.payFor === 'year'; return `${head('Subscribe')}
  <div class="two">${[['month', 'Monthly', p.month], ['year', 'Yearly', p.year]].map(([k, t, n]) => `<button class="price" data-do="payFor" data-plan="${k}" aria-pressed="${(k === 'year') === year}">${t}<b>₱${n}</b>${k === 'year' ? `<span class="small">Save ₱${p.month * 12 - p.year}</span>` : ''}</button>`).join('')}</div>
  <h3>1. Pay ₱${year ? p.year : p.month} with GCash or a bank app</h3><img class="qr" src="pay-qr.png" alt="Payment QR code"><p class="muted small" style="text-align:center"><a href="pay-qr.png" download="closeted-qr.png">Save the QR to your phone</a></p>
  <h3>2. Send a screenshot of the receipt</h3><button class="btn main wide" data-do="receipt" ${S.busy === 'pay' ? 'disabled' : ''}>${S.busy === 'pay' ? 'Sending' : 'Choose the screenshot'}</button>
  <p class="muted small" style="margin-top:10px">We check it by hand. Closeted keeps working while you wait.</p>`; };
const settingsSheet = () => `${head(user.name)}<p class="muted small" style="margin:-10px 0 14px">${esc(user.email)}</p>${planCard()}
  <div class="set"><div><b>Rest worn tops for</b><div class="muted small">Shirts and polos come back after this.</div></div><select data-change="rest" aria-label="Rest days">${[1, 2, 3, 5, 7, 10, 14].map((d) => option(d, plural(d, 'day'), S.set.restDays)).join('')}</select></div>
  <div class="set"><div>Items</div><b>${S.items.length} of ${MAX_ITEMS}</b></div><div class="set"><div>Wardrobes</div><b>${S.wardrobes.length} of ${MAX_WARDROBES}</b></div>
  <div class="set"><span><a href="privacy.html">Privacy</a> &nbsp; <a href="terms.html">Terms</a></span>${window.CLOSETED.CONTACT ? `<a href="mailto:${encodeURI(window.CLOSETED.CONTACT)}">Contact us</a>` : ''}</div>
  <button class="btn wide" data-do="signOut">Sign out</button>
  <button class="btn danger wide" data-do="forget" data-sure="Tap again to delete everything">Delete my account and photos</button>`;

/* ---------- adding clothes ---------- */
let line = Promise.resolve();
function addPhoto(getSource, hint) {
  if (S.items.length + S.working >= MAX_ITEMS) return toast(`You have reached ${MAX_ITEMS} items.`);
  const w = S.set.wardrobe;
  S.working++; render();
  line = line.then(async () => {
    try {
      const src = await getSource(), sw = src.width, sh = src.height;
      const { photo, forAI: small } = await cutter.cut(src, sw, sh);
      src.close?.();
      if (cutter.failed && !S.toldCut) { S.toldCut = true; toast('Backgrounds cannot be removed on this device, so photos are kept whole.'); }
      const guess = { Top: 'shirts', Bottom: 'pants', Shoes: 'shoes', Suit: 'suits' }[hint] || 'extras';
      const item = { id: uid(), w, status: 'new', section: guess, name: 'New item', color: '', hex: '#808080', pattern: 'plain', fabric: 'medium', dressy: 3, hint: hint || '', at: Date.now(), photo: await store.putPhoto(photo) };
      forAI.set(item.id, small);
      S.items.push(item); S.scanned.push(item.id);
      saveItem(item);
    } catch (e) { console.warn('photo', e); toast(e?.code ? message(e) : 'One photo could not be added. Try it again.'); }
    S.working--; render();
    clearTimeout(labelSoon); labelSoon = setTimeout(labelAll, S.working ? 6000 : 1500);
  });
}
let labelSoon;
async function smallCopy(item) {
  if (forAI.has(item.id)) return forAI.get(item.id);
  const img = new Image(); img.src = await store.url(item.photo); await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: 480, height: 528 }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 528); g.drawImage(img, 0, 0, 480, 528);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}
async function labelAll() {
  if (S.labelling || !S.items.some((i) => i.status === 'new')) return;
  S.labelling = true; render();
  try {
    for (;;) {
      const batch = S.items.filter((i) => i.status === 'new').slice(0, 6);
      if (!batch.length) break;
      const labels = await stylist.label(await Promise.all(batch.map(async (i) => ({ blob: await smallCopy(i), hint: i.hint }))));
      batch.forEach((i, n) => {
        if (i.status !== 'new' || !S.items.includes(i)) return; // corrected or removed meanwhile
        const { clothing, ...label } = labels[n];
        Object.assign(i, label, { status: clothing ? 'ok' : 'odd' });
        forAI.delete(i.id); saveItem(i);
      });
      render();
    }
  } catch (e) { console.warn('label', e); toast(message(e)); }
  S.labelling = false; render();
}
async function fromFiles(files, hint) {
  for (const f of [...files]) {
    addPhoto(async () => {
      const b = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(b.width, b.height));
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * k), height: Math.round(b.height * k) });
      c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close(); return c;
    }, hint);
  }
}

async function camera() {
  if (S.noLive || !navigator.mediaDevices?.getUserMedia) return $('#snap').click();
  try { sessionStorage.setItem('tab', 'scan'); } catch { /* fine */ }
  $('#view').innerHTML = `<div class="cam"><video playsinline muted></video><div class="say" role="status">Starting the camera</div><div class="mid"><div class="fit"><svg viewBox="0 0 100 110"><path d="${KINDS[S.kind]}"/></svg></div></div>
    <div class="kinds">${Object.keys(KINDS).map((k) => `<button data-do="kind" data-kind="${k}" aria-pressed="${k === S.kind}">${k}</button>`).join('')}</div>
    <div class="ctl"><button data-do="gallery">Gallery</button><button class="shoot" data-do="shoot" aria-label="Take the photo now"></button><button data-do="finish"><span id="count">0 scanned</span></button></div><div class="flash"></div></div>`;
  cutter.load().catch(() => {}); // gets ready while the first item is lined up
  const el = $('.cam'), say = $('.say', el), fit = $('.fit', el);
  scanner = new Scanner({
    video: $('video', el), frame: fit,
    say: (t, mood = '') => { if (say.textContent !== t) say.textContent = t; say.className = 'say ' + mood; fit.classList.toggle('fits', mood === 'fits'); },
    shot: (c) => { const f = $('.flash', el); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); navigator.vibrate?.(40); addPhoto(async () => c, S.kind); },
  });
  try { await scanner.start(); if (S.tab !== 'scan') scanner.stop(); else render(); } catch (e) {
    console.warn('camera', e?.name); scanner.on = false;
    S.noLive = true; render();
    toast(e?.name === 'NotAllowedError' ? 'The live camera is not allowed here. You can still take photos one by one.' : 'The live camera did not start. You can still take photos one by one.');
  }
}

/* ---------- outfits ---------- */
const history = (kind) => S.looks.filter((l) => l.w === S.set.wardrobe && (kind === 'skipped' ? l.kind === 'skipped' : l.kind !== 'skipped')).sort((a, b) => b.at - a.at).slice(0, 6).map((l) => `${l.occasion}: ${l.names}`);
const log = (kind, l) => {
  const row = { id: uid(), w: S.set.wardrobe, kind, items: l.items.map((i) => i.id), names: names(l.items), occasion: S.result.occasion, weather: S.result.weather, at: Date.now() };
  S.looks.push(row); store.put('looks', row);
  S.looks.filter((x) => x.kind === kind && kind !== 'saved').sort((a, b) => b.at - a.at).slice(40).forEach((x) => { S.looks.splice(S.looks.indexOf(x), 1); store.del('looks', x.id); });
  return row;
};
let last = null; // the last answer is reused when nothing has changed, so it costs nothing
async function show(fresh) {
  if (!S.set.goal && !mine().some((i) => i.art)) { S.set.goal = true; saveSettings(); }
  const available = ready(), { occasion, weather } = S.set;
  const key = JSON.stringify([occasion, weather, S.set.wardrobe, available.map((i) => [i.id, i.name, i.section, i.dressy])]);
  S.undo = null; S.open = '';
  if (!fresh && last?.key === key) { S.result = last.result; S.result.n = 0; return render(true); }
  S.busy = 'outfits'; render(true);
  let out, note = 'AI did not give a usable outfit.';
  try { out = await stylist.outfits({ available, occasion, weather, worn: history('worn'), skipped: history('skipped') }); } catch (e) { console.warn('outfits', e); note = message(e); }
  if (!out) out = { ai: false, looks: basicOutfits(available, occasion, weather) };
  S.busy = ''; S.result = { ...out, note, occasion, weather, n: 0 };
  last = out.ai ? { key, result: S.result } : null;
  render(S.tab === 'outfits');
}
function wear(n) {
  const look = S.result.looks[n], now = Date.now(), before = look.items.map((i) => [i, i.lastWorn, i.restUntil]);
  const rested = look.items.filter((i) => RESTS.has(i.section));
  look.items.forEach((i) => { i.lastWorn = now; if (rested.includes(i)) i.restUntil = restUntil(S.set.restDays, now); saveItem(i); });
  const row = log('worn', look);
  S.undo = { before, row, text: rested.length ? `${rested.map((i) => i.name).join(' and ')} ${rested.length > 1 ? 'are' : 'is'} set aside for ${plural(S.set.restDays, 'day')}.` : 'Enjoy your outfit.' };
  S.result = null; last = null; render(true);
}

/* ---------- actions ---------- */
const ACT = {
  tab: (d) => { if (d.tab === 'outfits' && S.tab === 'outfits') S.result = null; go(d.tab); },
  close: closeSheet,
  item: (d) => openSheet(itemSheet(d.id)),
  settings: () => openSheet(settingsSheet),
  wardrobes: () => openSheet(wardrobeSheet),
  section: (d) => { S.section = d.section; const x = $('.chips').scrollLeft; render(); $('.chips').scrollLeft = x; },
  label: labelAll,
  camera, gallery: () => $('#gallery').click(), shoot: () => scanner.take(),
  finish: () => { scanner.stop(); render(true); },
  kind: (d) => { S.kind = d.kind; $('.fit path').setAttribute('d', KINDS[d.kind]); document.querySelectorAll('.kinds button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === d.kind)); },
  samples: () => {
    const w = { id: uid(), name: 'Sample clothes', at: Date.now() };
    if (S.wardrobes.length >= MAX_WARDROBES) return toast(`You can have ${MAX_WARDROBES} wardrobes.`);
    S.wardrobes.push(w); saveWardrobes();
    SAMPLES.forEach(([name, section, color, hex, fabric, dressy, tee], n) => {
      const i = { id: uid() + n, w: w.id, status: 'ok', art: tee ? 'tee' : 'yes', name, section, color, hex, fabric, dressy, pattern: 'plain', at: Date.now() + n };
      S.items.push(i); saveItem(i);
    });
    S.set.wardrobe = w.id; S.result = null; saveSettings(); render(true);
    toast('These are samples. Your own wardrobe is under the name at the top.');
  },
  open: (d) => { S.open = S.open === d.kind ? '' : d.kind; render(); },
  choose: (d) => { S.set[d.kind] = S.set[d.kind + 's'][d.n]; S.open = ''; saveSettings(); render(); },
  untheme: (d) => { const l = S.set[d.kind + 's'], [gone] = l.splice(d.n, 1); const chosen = S.set[d.kind] === gone; if (chosen) S.set[d.kind] = l[0]; saveSettings(); render();
    toast(`${gone} was deleted.`, () => { if (!l.includes(gone)) l.splice(d.n, 0, gone); if (chosen) S.set[d.kind] = gone; saveSettings(); }); },
  show: () => show(), retry: () => show(true),
  again: () => { S.result = null; render(true); },
  next: () => { const r = S.result; if (!r.looks[r.n].skipped) { r.looks[r.n].skipped = true; log('skipped', r.looks[r.n]); } if (r.n + 1 < r.looks.length) { r.n++; render(true); } else show(true); },
  save: (d) => { const l = S.result.looks[d.n]; if (!l.saved) { l.saved = true; log('saved', l); render(); toast('Saved. Find it at the bottom of Outfits.'); } },
  unsave: (d) => { const gone = S.looks.find((l) => l.id === d.id); S.looks = S.looks.filter((l) => l !== gone); store.del('looks', d.id); render(); toast('Saved look removed.', () => { S.looks.push(gone); store.put('looks', gone); }); },
  wear: (d) => wear(+d.n),
  undo: () => { S.undo.before.forEach(([i, worn, rest]) => { i.lastWorn = worn || 0; i.restUntil = rest || 0; saveItem(i); }); S.looks = S.looks.filter((l) => l !== S.undo.row); store.del('looks', S.undo.row.id); S.undo = null; render(); },
  swap: (d) => openSheet(swapSheet(+d.n)),
  swapTo: (d) => { const l = S.result.looks[d.n]; l.items = l.items.map((i) => (i.id === d.from ? S.items.find((x) => x.id === d.id) : i)); l.why = 'Your own mix.'; l.saved = false; closeSheet(); render(); },
  clean: (d) => { clean(d.id); redraw(); },
  remove: async (d) => {
    const i = S.items.find((x) => x.id === d.id); S.items.splice(S.items.indexOf(i), 1); S.result = null; closeSheet(); render();
    store.del('items', i.id); if (i.photo) store.delPhoto(i.photo);
  },
  use: (d) => { S.set.wardrobe = d.id; S.section = 'all'; S.q = S.hue = ''; S.result = S.undo = null; saveSettings(); closeSheet(); render(true); },
  rename: (d) => openSheet(renameSheet(d.id)),
  dropWardrobe: (d) => { S.wardrobes = S.wardrobes.filter((w) => w.id !== d.id); store.del('wardrobes', d.id); purge((x) => x.w === d.id); delete S.set.picks[d.id]; if (S.set.wardrobe === d.id) S.set.wardrobe = S.wardrobes[0].id; S.result = S.undo = null; saveSettings(); redraw(); render(); },
  signOut: async () => { await store.flush(); if (store.changes.size) return toast('Your last changes are not saved yet. Check your connection first.'); await store.close(); session.set(''); location.reload(); },
  forget: async () => { try { await call('forget'); store.changes.clear(); await store.close(); session.set(''); location.reload(); } catch (e) { toast(message(e)); } },
  subscribe: () => { S.payFor ||= 'year'; openSheet(paySheet); },
  payFor: (d) => { S.payFor = d.plan; redraw(); },
  receipt: () => $('#receipt').click(),
  suggest: async () => {
    const w = S.set.wardrobe, old = (S.set.picks[w] || []).map((p) => p.name);
    S.set.declined = [...new Set([...S.set.declined, ...old])].slice(-20); S.busy = 'picks'; render();
    try { S.set.picks[w] = await stylist.picks({ items: mine().filter((i) => i.status === 'ok'), declined: S.set.declined, wanted: S.set.list.map((p) => p.name)}); saveSettings(); } catch (e) { console.warn('picks', e); toast(message(e)); }
    S.busy = ''; render();
  },
  want: (d) => { const [p] = S.set.picks[S.set.wardrobe].splice(d.n, 1); S.set.list.push(p); saveSettings(); render(); },
  nope: (d) => { const [p] = S.set.picks[S.set.wardrobe].splice(d.n, 1); S.set.declined = [...S.set.declined, p.name].slice(-20); saveSettings(); render();
    const w = S.set.wardrobe; toast('We will not suggest it again.', () => { S.set.picks[w]?.splice(d.n, 0, p); S.set.declined = S.set.declined.filter((x) => x !== p.name); saveSettings(); }); },
  unwant: (d) => { const [p] = S.set.list.splice(d.n, 1); saveSettings(); render(); toast(`${p.name} was removed.`, () => { S.set.list.splice(d.n, 0, p); saveSettings(); }); },
  putBack: () => { const back = undoLast; undoLast = null; $('#toast').classList.remove('on'); if (back) { back(); render(); } },
  clearFind: () => { S.q = S.hue = ''; S.section = 'all'; render(); },
  firstOutfit: () => { S.set.goal = true; saveSettings(); go('outfits'); show(); },
  login: () => { openSheet(loginSheet); drawGoogle(); },
};
function clean(id) { const i = S.items.find((x) => x.id === id); i.restUntil = 0; S.undo = null; last = null; saveItem(i); render(); toast(`${i.name} is ready to wear.`); }
function purge(match) {
  S.items.filter(match).forEach((i) => { store.del('items', i.id); if (i.photo) store.delPhoto(i.photo); });
  S.looks.filter(match).forEach((l) => store.del('looks', l.id));
  S.items = S.items.filter((i) => !match(i)); S.looks = S.looks.filter((l) => !match(l));
}
const FORM = {
  theme: (f, d) => { const t = f.t.value.trim(), l = S.set[d.kind + 's']; if (!t) return shake(f.t); if (!l.some((x) => x.toLowerCase() === t.toLowerCase())) l.push(t); S.set[d.kind] = l.find((x) => x.toLowerCase() === t.toLowerCase()); S.open = ''; saveSettings(); render(); },
  wardrobe: (f) => { const name = f.t.value.trim(); if (!name) return shake(f.t); const w = { id: uid(), name, at: Date.now() }; S.wardrobes.push(w); saveWardrobes(); S.set.wardrobe = w.id; S.result = S.undo = null; saveSettings(); closeSheet(); go('cabinet'); },
  rename: (f, d) => { const w = S.wardrobes.find((x) => x.id === d.id); w.name = f.t.value.trim() || w.name; store.put('wardrobes', w); render(); saved(f, () => openSheet(wardrobeSheet)); },
  item: (f, d) => {
    const i = S.items.find((x) => x.id === d.id), v = Object.fromEntries(new FormData(f));
    Object.assign(i, v, { name: v.name.trim() || i.name, color: v.color.trim() || 'unknown', dressy: +v.dressy, status: 'ok' });
    forAI.delete(i.id); saveItem(i); if (v.w && v.w !== S.set.wardrobe) S.result = null; render(); saved(f, closeSheet);
  },
};
const CHANGE = {
  clean: (el) => clean(el.dataset.id),
  hue: (el) => { S.hue = el.value; refind(); },
  rest: (el) => { S.set.restDays = +el.value; saveSettings(); },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) { if (e.target === $('#sheet')) closeSheet(); return; }
  if (b.dataset.sure && !b.dataset.armed) { b.dataset.armed = 1; b.textContent = b.dataset.sure; return; }
  ACT[b.dataset.do](b.dataset);
});
document.addEventListener('submit', (e) => { e.preventDefault(); FORM[e.target.dataset.form]?.(e.target, e.target.dataset); });
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'receipt') { if (t.files[0]) sendReceipt(t.files[0]); t.value = ''; return; }
  if (t.type === 'file') { if (t.files.length) fromFiles(t.files, t.id === 'snap' ? S.kind : ''); t.value = ''; return; }
  CHANGE[t.dataset.change]?.(t);
});
const refind = () => { $('#found').innerHTML = found(); hydrate($('#found')); };
document.addEventListener('input', (e) => { if (e.target.id === 'q') { S.q = e.target.value.trim(); refind(); } });
document.addEventListener('invalid', (e) => shake(e.target), true);
$('#sheet').addEventListener('close', () => { sheet = null; });
document.addEventListener('visibilitychange', () => { if (document.hidden && scanner?.on) { scanner.stop(); render(true); } });

async function sendReceipt(file) {
  S.busy = 'pay'; redraw();
  try {
    const b = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(b.width, b.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * k), height: Math.round(b.height * k) });
    c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
    user = (await call('pay', { plan: S.payFor, receipt: await dataUrl(blob) })).user;
    S.busy = ''; closeSheet(); render(); toast('Thank you! We will check your receipt soon.');
  } catch (e) { S.busy = ''; redraw(); toast(message(e?.code ? e : { code: 'bad_photo' })); }
}

/* ---------- start ---------- */
function start(data, me) {
  user = me;
  store.merge(data);
  Object.assign(S, { items: data.items, looks: data.looks, wardrobes: data.wardrobes.sort((a, b) => a.at - b.at) });
  Object.assign(S.set, data.settings);
  if (!S.wardrobes.length) S.wardrobes = [{ id: 'main', name: 'My closet', at: 0 }];
  if (!S.wardrobes.some((w) => w.id === S.set.wardrobe)) S.set.wardrobe = S.wardrobes[0].id;
  document.body.classList.remove('out');
  go('cabinet');
  if (!user.plan.active) openSheet(settingsSheet);
  labelAll();
}
function welcome(note = '') {
  document.body.classList.add('out');
  const c = window.CLOSETED;
  $('#view').innerHTML = landing({ days: c.FREE_DAYS, prices: c.CHARGE ? c.PRICES : null });
  if (note) toast(note);
  drawGoogle();
}
const drawGoogle = () => configured() && googleButtons(signIn).catch(() => toast('Google sign-in did not load. Check your connection and reload the page.'));
const loginSheet = () => `${head('Sign in')}<p class="muted" style="margin-bottom:16px">New here? The same button makes your closet.</p>${signInArea()}<p class="muted small" style="margin-top:16px">By signing in, you agree to the <a href="terms.html">terms</a>.</p>`;
const opening = () => { $('#view').innerHTML = '<p class="boot">Opening your closet</p>'; };
async function signIn(credential) {
  if (sheet) closeSheet();
  opening();
  try {
    const r = await call('login', { credential });
    session.set(r.session);
    store = await new Store(r.user.email, trouble, showSaved).open();
    start(r.data, r.user);
  } catch (e) { console.warn('sign in', e); welcome(message(e)); }
}
async function boot() {
  whenSignedOut(() => { session.set(''); if (store) store.closed = true; if (scanner?.on) scanner.stop(); if (sheet) closeSheet(); welcome('Please sign in again.'); });
  if (!session.get() || !configured()) return welcome();
  document.body.classList.remove('out');
  opening();
  try {
    const r = await call('open');
    store = await new Store(r.user.email, trouble, showSaved).open();
    start(r.data, r.user);
  } catch (e) {
    if (e?.code === 'signed_out') return;
    console.warn('open', e);
    $('#view').innerHTML = `<div class="wait"><h1>Your closet did not open</h1><p class="muted">${message(e)}</p><button class="btn main" data-do="reload">Try again</button></div>`;
  }
}
ACT.reload = () => location.reload();
boot();
