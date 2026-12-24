// Drawn garments: used for sample clothes and for "AI picks" suggestions.
let n = 0;
const tint = (hex, k) => {
  const v = parseInt(hex.slice(1), 16);
  const c = (x) => Math.max(0, Math.min(255, Math.round(x * k)));
  return `rgb(${c(v >> 16)},${c((v >> 8) & 255)},${c(v & 255)})`;
};
const base = (d, c, detail) => {
  const id = 'g' + n++;
  return `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="${c}" stroke="${tint(c, 0.72)}" stroke-width="1.1" stroke-linejoin="round"/><g clip-path="url(#${id})"><path d="M62 0H100V110H56Q66 60 62 0Z" fill="${tint(c, 0.82)}" opacity=".55"/>${detail}</g>`;
};
const line = (d, c, k = 0.62, w = 1.4) => `<path d="${d}" fill="none" stroke="${tint(c, k)}" stroke-width="${w}"/>`;
const dots = (ys, c, x = 50) => ys.map((y) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${tint(c, 0.5)}"/>`).join('');
const JACKET = 'M36 8L64 8L84 17Q92 22 93 34L96 88L83 90L79 46L80 104L20 104L21 46L17 90L4 88L7 34Q8 22 16 17Z';
const SHORT_SLEEVE = 'M38 10L62 10L82 17L98 44L83 53L78 43L79 103L21 103L22 43L17 53L2 44L18 17Z';

const DRAW = {
  suits: (c) => base(JACKET, c, `<path d="M37 8L50 52L63 8Z" fill="#fff"/><path d="M47 13h6l1 6l-1.500 3l3 22L50 51l-5.500-7l3-22L46 19Z" fill="#8f2440"/><path d="M36 7L27 22L34 27L31 32L50 60V52Z" fill="${tint(c, 1.28)}"/><path d="M64 7L73 22L66 27L69 32L50 60V52Z" fill="${tint(c, 1.12)}"/>${line('M50 60V104M27 80h14M59 80h14M61 42h11', c)}${dots([68, 80], c, 53.5)}`),
  jackets: (c) => base(JACKET, c, `<path d="M40 8L50 44L60 8Z" fill="#dfe5ea"/><path d="M38 7L29 24L36 30L50 54V44Z" fill="${tint(c, 1.25)}"/><path d="M62 7L71 24L64 30L50 54V44Z" fill="${tint(c, 1.1)}"/>${line('M50 54V104M27 78h14M59 78h14', c)}${dots([64, 78], c, 53.5)}`),
  shirts: (c) => base('M38 9L62 9L82 17Q90 21 91 32L95 86L83 88L78 46L79 104Q50 108 21 104L22 46L17 88L5 86L9 32Q10 21 18 17Z', c, `${line('M47 20V106M53 20V106M4 79l14 1M82 80l14-1', c, 0.8, 1)}${line('M59 40h14v14l-7 4l-7-4Z', c, 0.75, 1.2)}${dots([32, 46, 60, 74, 88], c)}<path d="M38 8L50 22L41 30L32 12Z" fill="${tint(c, 1.06)}" stroke="${tint(c, 0.7)}"/><path d="M62 8L50 22L59 30L68 12Z" fill="${tint(c, 0.97)}" stroke="${tint(c, 0.7)}"/>`),
  tee: (c) => base(SHORT_SLEEVE, c, line('M33 10Q50 27 67 10M5 39l15 9M95 39l-15 9M21 99H79', c, 0.72, 1.6)),
  polos: (c) => base(SHORT_SLEEVE, c, `<path d="M45 20h10v26H45Z" fill="${tint(c, 1.12)}" stroke="${tint(c, 0.65)}"/>${dots([31, 40], c)}${line('M5 39l15 9M95 39l-15 9', c)}<path d="M38 8L50 22L41 32L31 13Z" fill="${tint(c, 1.2)}" stroke="${tint(c, 0.65)}"/><path d="M62 8L50 22L59 32L69 13Z" fill="${tint(c, 1.05)}" stroke="${tint(c, 0.65)}"/>`),
  dresses: (c) => base('M36 6L42 6Q50 18 58 6L64 6L68 30L63 48L84 102Q50 110 16 102L37 48L32 30Z', c, line('M37 48H63M44 50L36 104M56 50L64 104', c)),
  pants: (c) => base('M28 5H72L80 105H58L50 36L42 105H20Z', c, line('M26 13H74M50 13V36M30 14Q32 25 25 28M70 14Q68 25 75 28M35 34L31 105M65 34L69 105', c) + dots([9], c)),
  shorts: (c) => base('M24 20H76L88 86L56 90L50 54L44 90L12 86Z', c, line('M22 30H78M50 30V54M27 31Q29 44 20 47M73 31Q71 44 80 47M11 80L45 84M55 84L89 80', c)),
  skirts: (c) => base('M32 14H68L86 92Q50 100 14 92Z', c, line('M30 22H70M42 23L34 95M58 23L66 95', c)),
  shoes: (c) => `<ellipse cx="50" cy="89" rx="46" ry="4" fill="#000" opacity=".12"/><path d="M7 48Q20 54 36 47L44 54Q56 66 78 69Q93 71 94 81V84H7Q4 64 7 48Z" fill="${c}" stroke="${tint(c, 0.6)}"/><path d="M7 74Q50 83 94 79V84H7Z" fill="${tint(c, 0.75)}"/>${line('M36 47Q34 58 42 63Q30 70 22 82M71 68Q67 75 71 83', c, 0.55)}${line('M45 58l6-5M51 62l6-6M58 65l5-6', c, 0.45, 2)}<path d="M5 83H95V89H5Z" fill="#2a1a14"/>`,
  extras: (c) => `<path d="M42 6H58L61 18L56 24L66 88L50 105L34 88L44 24L39 18Z" fill="${c}" stroke="${tint(c, 0.6)}"/>${line('M44 24H56M41 50L60 40M38 70L63 57M36 88L66 73', c, 1.5, 2.5)}`,
};
const HEX = /^#[0-9a-f]{6}$/i;
export const art = (section, hex, tee) => {
  const draw = (tee && DRAW.tee) || DRAW[section] || DRAW.extras;
  return `<svg viewBox="0 0 100 110" aria-hidden="true">${draw(HEX.test(hex) ? hex : '#7c8a99')}</svg>`;
};

// name, section, colour, hex, fabric, dressiness
export const SAMPLES = [
  ['Navy suit', 'suits', 'navy', '#24365e', 'medium', 5], ['Charcoal suit', 'suits', 'charcoal', '#4a4b52', 'medium', 5],
  ['Navy polo', 'polos', 'navy', '#24365e', 'light', 3], ['Olive polo', 'polos', 'olive', '#67703c', 'light', 3],
  ['White polo', 'polos', 'white', '#f5f5f3', 'light', 3], ['White dress shirt', 'shirts', 'white', '#f5f5f3', 'light', 5],
  ['Light blue Oxford', 'shirts', 'light blue', '#a9c6e6', 'medium', 4], ['Grey T-shirt', 'shirts', 'grey', '#a8a9ad', 'light', 1, 1],
  ['Khaki shorts', 'shorts', 'khaki', '#c9aa78', 'light', 2], ['Navy shorts', 'shorts', 'navy', '#24365e', 'light', 2],
  ['Grey trousers', 'pants', 'grey', '#7c7f87', 'medium', 4], ['Khaki chinos', 'pants', 'khaki', '#c9aa78', 'medium', 3],
  ['Dark jeans', 'pants', 'dark blue', '#33486b', 'heavy', 2], ['Black Oxfords', 'shoes', 'black', '#2b2729', 'medium', 5],
  ['Brown loafers', 'shoes', 'brown', '#7d4a2a', 'medium', 4], ['White sneakers', 'shoes', 'white', '#f2f2f0', 'medium', 2],
  ['Burgundy tie', 'extras', 'burgundy', '#8f2440', 'light', 5],
];
