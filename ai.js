// Asks Code.gs for AI answers and checks them. The instructions to the AI are in Code.gs.
import { SECTIONS, problem, basicOutfits } from './rules.js';
import { call, dataUrl } from './api.js';

const HEX = /^#[0-9a-f]{6}$/i;
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);

export function cleanLabel(raw, hint) {
  const guess = { Top: 'shirts', Bottom: 'pants', Shoes: 'shoes', Suit: 'suits' }[hint] || 'extras';
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    clothing: r.clothing !== false,
    section: oneOf(r.section, Object.keys(SECTIONS), guess),
    name: text(r.name, 40) || 'Unnamed item',
    color: text(r.color, 24) || 'unknown',
    hex: HEX.test(r.hex) ? r.hex : '#808080',
    pattern: text(r.pattern, 24) || 'plain',
    fabric: oneOf(r.fabric, ['light', 'medium', 'heavy'], 'medium'),
    dressy: Math.min(5, Math.max(1, Math.round(Number(r.dressy)) || 3)),
  };
}
const brief = (items) => items.map(({ name, section, color, hex, pattern, fabric, dressy }) => ({ name, section, color, hex, pattern, fabric, dressy }));

/** shots: [{blob, hint}] in, one label per shot out. */
export async function label(shots) {
  const { labels } = await call('label', { shots: await Promise.all(shots.map(async (s) => ({ image: await dataUrl(s.blob), hint: s.hint }))) });
  if (!Array.isArray(labels) || labels.length !== shots.length) throw { code: 'ai_failed' };
  return labels.map((r, i) => cleanLabel(r, shots[i].hint));
}

/** Up to three checked outfits, best first. */
export async function outfits({ available, occasion, weather, worn, skipped }) {
  const ask = async (fix = '') => {
    const out = await call('outfits', { items: brief(available), occasion, weather, worn, skipped, fix });
    return (Array.isArray(out.outfits) ? out.outfits : []).slice(0, 3).map((o) => {
      const items = (Array.isArray(o?.items) ? o.items : []).map((n) => available[Number(n) - 1]);
      return { items, why: text(o?.why, 220), bad: problem(items, available) };
    });
  };
  let looks = await ask();
  if (!looks.some((l) => !l.bad)) looks = await ask(looks.map((l, i) => `Outfit ${i + 1} ${l.bad}.`).join(' ') || 'There were no outfits.');
  const seen = new Set();
  const good = looks.filter((l) => {
    const key = l.items.map((i) => i?.id).sort().join();
    return !l.bad && !seen.has(key) && seen.add(key);
  });
  return good.length ? { looks: good, ai: true } : { looks: basicOutfits(available, occasion, weather), ai: false };
}

/** Three things worth adding to the wardrobe. */
export async function picks({ items, declined, wanted }) {
  const out = await call('picks', { items: brief(items), declined, wanted });
  return (Array.isArray(out.picks) ? out.picks : []).slice(0, 3).map((r) => { const { clothing, ...p } = cleanLabel(r); return { ...p, why: text(r?.why, 220) }; });
}
