// What counts as an outfit, and a plain fallback when AI cannot be reached.
export const SECTIONS = {
  suits: 'Suits', polos: 'Polos', shirts: 'Shirts', dresses: 'Dresses', jackets: 'Jackets',
  shorts: 'Shorts', pants: 'Pants', skirts: 'Skirts', shoes: 'Shoes', extras: 'Extras',
};
export const ROLE = {
  suits: 'suit', polos: 'top', shirts: 'top', dresses: 'dress', jackets: 'layer',
  shorts: 'bottom', pants: 'bottom', skirts: 'bottom', shoes: 'shoes', extras: 'extra',
};
export const RESTS = new Set(['polos', 'shirts']); // set aside after wearing
export const DRESSY = ['', 'Very casual', 'Casual', 'Smart casual', 'Business', 'Formal'];
const DAY = 864e5;

export const isResting = (item, now = Date.now()) => (item.restUntil || 0) > now;
export const daysLeft = (item, now = Date.now()) => Math.ceil((item.restUntil - now) / DAY);
export const restUntil = (days, now = Date.now()) => now + days * DAY;

/** Returns the reason an outfit is not wearable, or '' when it is fine. */
export function problem(items, available) {
  if (items.some((i) => !i)) return 'uses an item that is not in the list';
  if (new Set(items.map((i) => i.id)).size !== items.length) return 'uses an item twice';
  const count = (r) => items.filter((i) => ROLE[i.section] === r).length;
  const [suit, top, dress, bottom, shoes, layer] = ['suit', 'top', 'dress', 'bottom', 'shoes', 'layer'].map(count);
  if (suit > 1 || top > 1 || dress > 1 || bottom > 1 || shoes > 1 || layer > 1) return 'has two of the same kind of piece';
  if (suit ? !top || bottom || dress || layer : dress ? top || bottom : !top || !bottom) return 'is not a complete outfit';
  if (!shoes && available.some((i) => i.section === 'shoes')) return 'has no shoes';
  return '';
}

/** Pieces that could replace one piece without breaking the outfit. */
export const swaps = (piece, outfit, available) =>
  available.filter((i) => ROLE[i.section] === ROLE[piece.section] && !outfit.some((o) => o.id === i.id));

/** What the wardrobe still needs before any outfit is possible. */
export function missing(available) {
  const has = (r) => available.some((i) => ROLE[i.section] === r);
  if (has('dress') || (has('suit') && has('top')) || (has('top') && has('bottom'))) return '';
  return has('top') ? 'pants or shorts' : has('bottom') || has('suit') ? 'a shirt or polo' : 'a top and a bottom';
}

const RANGE = {
  'wedding or gala': [5, 5], 'business meeting': [4, 5], office: [3, 4], 'church or family event': [3, 4],
  'dinner date': [3, 4], 'weekend out': [2, 3], beach: [1, 2],
};
const rgb = (h) => { const v = parseInt((h || '#808080').slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; };
const luma = (h) => { const [r, g, b] = rgb(h); return 0.3 * r + 0.59 * g + 0.11 * b; };
const vivid = (h) => { const c = rgb(h); return Math.max(...c) - Math.min(...c) > 90; };

export function basicOutfits(available, occasion, weather) {
  const [lo, hi] = RANGE[occasion.toLowerCase()] || [2, 4];
  const by = (r) => available.filter((i) => ROLE[i.section] === r);
  const shoes = by('shoes').length ? by('shoes') : [null];
  const sets = [];
  for (const s of shoes) {
    for (const t of by('top')) {
      for (const b of by('bottom')) sets.push([t, b, s]);
      for (const u of by('suit')) sets.push([u, t, s]);
    }
    for (const d of by('dress')) sets.push([d, s]);
  }
  const score = (o) => {
    const p = o.filter(Boolean), d = p.map((i) => i.dressy);
    let v = d.reduce((a, x) => a - 3 * Math.max(0, lo - x, x - hi), 0) - (Math.max(...d) - Math.min(...d));
    v += Math.min(2, Math.abs(luma(p[0].hex) - luma(p[1]?.hex)) / 40);
    v -= Math.max(0, p.filter((i) => vivid(i.hex)).length - 1);
    if (/hot/i.test(weather)) v -= p.filter((i) => i.fabric === 'heavy').length;
    if (/cool|cold/i.test(weather)) v -= p.filter((i) => i.section === 'shorts').length * 2;
    return v;
  };
  const ranked = sets.map((o) => [score(o), o.filter(Boolean)]).sort((a, b) => b[0] - a[0]);
  const out = [], used = new Set();
  for (const pass of [true, false]) {
    for (const [, o] of ranked) {
      if (out.length === 3) break;
      const lead = (o.find((i) => ROLE[i.section] === 'top') || o[0]).id;
      if ((pass && used.has(lead)) || out.some((x) => x.items === o)) continue;
      used.add(lead); out.push({ items: o, why: 'Matched by dressiness and colour contrast.' });
    }
  }
  return out;
}

/** The first goal: enough clothes for one whole outfit. */
export const goal = (items) => {
  const has = (...roles) => items.some((i) => i.status === 'ok' && roles.includes(ROLE[i.section]));
  return [['A top', has('top', 'dress')], ['A bottom', has('bottom', 'suit', 'dress')], ['Shoes', has('shoes')]];
};

const WORDS = [['Black', /black/], ['White', /white|ivory/], ['Grey', /gr[ea]y|charcoal|silver/], ['Beige', /beige|khaki|cream|\btan\b|sand|camel/], ['Brown', /brown|chocolate/], ['Red', /\bred\b|burgundy|maroon|wine|scarlet/], ['Orange', /orange|rust|coral/], ['Yellow', /yellow|mustard|gold/], ['Green', /green|olive|mint|sage/], ['Blue', /blue|navy|teal|denim/], ['Purple', /purple|violet|lavender/], ['Pink', /pink|rose|fuchsia/]];
export const COLORS = WORDS.map(([name]) => name);
/** The color family of a piece: by its written color (which people can correct), else by the color AI saw. */
export function colorOf(item) {
  const written = WORDS.find(([, r]) => r.test((item.color || '').toLowerCase()));
  if (written) return written[0];
  const [r, g, b] = rgb(item.hex), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 510;
  if (d < 28) return l > 0.85 ? 'White' : l < 0.22 ? 'Black' : 'Grey';
  const h = (60 * (max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 360) % 360;
  if (h < 15 || h >= 335) return 'Red';
  if (h < 45) return l > 0.55 ? 'Beige' : d > 170 ? 'Orange' : 'Brown';
  if (h < 70) return l < 0.45 ? 'Green' : 'Yellow';
  return h < 170 ? 'Green' : h < 255 ? 'Blue' : h < 290 ? 'Purple' : 'Pink';
}
