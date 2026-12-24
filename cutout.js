// Cuts a garment out of a photo and puts it, centred and at a set size, on a clear background.
const SIZE = 320, N = SIZE;
export const OUT = { w: 600, h: 660 };
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export class Cutter {
  constructor(base) { this.base = base; this.jobs = new Map(); this.next = 1; this.failed = ''; }

  load(onProgress) {
    return (this.loading ||= this.#load(onProgress).catch((e) => { this.failed = String(e?.message || e); throw e; }));
  }
  async #load(onProgress) {
    const res = await fetch(this.base + 'u2netp.onnx');
    if (!res.ok) throw new Error('model ' + res.status);
    const reader = res.body.getReader(), parts = []; let got = 0;
    for (let r; !(r = await reader.read()).done;) { parts.push(r.value); got += r.value.length; onProgress?.(Math.min(1, got / 4574861)); }
    const model = new Uint8Array(await new Blob(parts).arrayBuffer());
    const source = await (await fetch(this.base + 'cutout-worker.js')).text();
    this.worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    await new Promise((ok, no) => {
      this.worker.onerror = (e) => no(new Error(e.message || 'worker failed'));
      this.worker.onmessage = ({ data }) => (data.ready ? ok() : no(new Error(data.error)));
      this.worker.postMessage({ base: this.base, model }, [model.buffer]);
    });
    this.worker.onmessage = ({ data }) => {
      const job = this.jobs.get(data.id); this.jobs.delete(data.id);
      data.error ? job?.no(new Error(data.error)) : job?.ok(data.mask);
    };
    this.ready = true;
  }

  /** 320x320 map of how likely each point is to be the garment, 0 to 1. */
  async mask(source, sx, sy, sw, sh) {
    await this.load();
    const c = (this.small ||= canvas(N, N)), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
    g.drawImage(source, sx, sy, sw, sh, 0, 0, N, N);
    const px = g.getImageData(0, 0, N, N).data, pixels = new Float32Array(3 * N * N);
    let max = 1, light = 0;
    for (let i = 0; i < px.length; i += 4) { max = Math.max(max, px[i], px[i + 1], px[i + 2]); light += px[i + 1]; }
    for (let i = 0, p = 0; p < N * N; i += 4, p++) {
      pixels[p] = (px[i] / max - 0.485) / 0.229;
      pixels[p + N * N] = (px[i + 1] / max - 0.456) / 0.224;
      pixels[p + 2 * N * N] = (px[i + 2] / max - 0.406) / 0.225;
    }
    const id = this.next++;
    const mask = await new Promise((ok, no) => { this.jobs.set(id, { ok, no }); this.worker.postMessage({ id, pixels }, [pixels.buffer]); });
    return { mask, light: light / (N * N) };
  }

  /** Photo in, {photo, forAI, cut} out: photo has a clear background, forAI is a small JPEG on white. */
  async cut(source, w, h) {
    let shape = null;
    try { shape = outline((await this.mask(source, 0, 0, w, h)).mask); } catch { /* keep the whole photo */ }
    const cut = !!shape && shape.area > 0.03 && shape.area < 0.93;
    const work = canvas(w, h), g = work.getContext('2d');
    g.drawImage(source, 0, 0, w, h);
    let box = { x: 0, y: 0, w, h };
    if (cut) {
      const m = canvas(N, N), mg = m.getContext('2d'), im = mg.createImageData(N, N);
      for (let p = 0; p < N * N; p++) im.data[p * 4 + 3] = 255 * shape.alpha[p];
      mg.putImageData(im, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      g.imageSmoothingQuality = 'high';
      g.drawImage(m, 0, 0, w, h);
      const pad = 2;
      const x0 = Math.max(0, shape.x0 - pad), y0 = Math.max(0, shape.y0 - pad), x1 = Math.min(N, shape.x1 + pad), y1 = Math.min(N, shape.y1 + pad);
      box = { x: (x0 / N) * w, y: (y0 / N) * h, w: ((x1 - x0) / N) * w, h: ((y1 - y0) / N) * h };
    }
    const out = canvas(OUT.w, OUT.h), og = out.getContext('2d');
    const k = Math.min((OUT.w * 0.94) / box.w, (OUT.h * 0.94) / box.h), dw = box.w * k, dh = box.h * k;
    og.imageSmoothingQuality = 'high';
    og.drawImage(work, box.x, box.y, box.w, box.h, (OUT.w - dw) / 2, (OUT.h - dh) / 2, dw, dh);
    const ai = canvas(480, 528), ag = ai.getContext('2d');
    ag.fillStyle = '#fff'; ag.fillRect(0, 0, 480, 528); ag.drawImage(out, 0, 0, 480, 528);
    const blob = (c, type, q) => new Promise((ok) => c.toBlob(ok, type, q));
    return { cut, photo: await blob(out, 'image/webp', 0.86), forAI: await blob(ai, 'image/jpeg', 0.82) };
  }
}

/** Keeps the main shape (and its pair, for shoes), drops specks, and measures it. */
export function outline(mask, N = SIZE) {
  const seen = new Int32Array(N * N), parts = [], stack = [];
  for (let s = 0; s < N * N; s++) {
    if (seen[s] || mask[s] < 0.5) continue;
    const id = parts.length + 1, part = { n: 0, x0: N, y0: N, x1: 0, y1: 0 };
    stack.push(s); seen[s] = id;
    while (stack.length) {
      const p = stack.pop(), x = p % N, y = (p / N) | 0;
      part.n++; part.x0 = Math.min(part.x0, x); part.x1 = Math.max(part.x1, x + 1); part.y0 = Math.min(part.y0, y); part.y1 = Math.max(part.y1, y + 1);
      for (const q of [x > 0 && p - 1, x < N - 1 && p + 1, y > 0 && p - N, y < N - 1 && p + N]) {
        if (q !== false && !seen[q] && mask[q] >= 0.5) { seen[q] = id; stack.push(q); }
      }
    }
    parts.push(part);
  }
  if (!parts.length) return null;
  const big = Math.max(...parts.map((p) => p.n));
  const keep = parts.map((p) => p.n > big * 0.25);
  const used = parts.filter((_, i) => keep[i]);
  const alpha = new Float32Array(N * N);
  for (let p = 0; p < N * N; p++) {
    if (seen[p] && !keep[seen[p] - 1]) continue;
    if (!seen[p] && mask[p] < 0.2) continue;
    const t = Math.min(1, Math.max(0, (mask[p] - 0.3) / 0.45));
    alpha[p] = t * t * (3 - 2 * t);
  }
  fillHoles(alpha, N);
  return {
    alpha, area: used.reduce((a, p) => a + p.n, 0) / (N * N),
    x0: Math.min(...used.map((p) => p.x0)), y0: Math.min(...used.map((p) => p.y0)),
    x1: Math.max(...used.map((p) => p.x1)), y1: Math.max(...used.map((p) => p.y1)),
  };
}

/** Small see-through patches inside the garment (pale stripes, prints) are filled in. */
function fillHoles(alpha, N) {
  const seen = new Uint8Array(N * N), limit = N * N * 0.012, stack = [];
  for (let s = 0; s < N * N; s++) {
    if (seen[s] || alpha[s] > 0.85) continue;
    const hole = []; let open = false;
    stack.push(s); seen[s] = 1;
    while (stack.length) {
      const p = stack.pop(), x = p % N, y = (p / N) | 0;
      hole.push(p);
      if (!x || !y || x === N - 1 || y === N - 1) { open = true; continue; }
      for (const q of [p - 1, p + 1, p - N, p + N]) if (!seen[q] && alpha[q] <= 0.85) { seen[q] = 1; stack.push(q); }
    }
    if (!open && hole.length < limit) for (const p of hole) alpha[p] = 1;
  }
}

/** A quick guess at the shape for the live guide: whatever differs from the colours around the edge. */
export function quickShape(px, n) {
  const at = (p) => [px[p * 4], px[p * 4 + 1], px[p * 4 + 2]];
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const edge = []; let light = 0;
  for (let p = 0; p < n * n; p++) { const x = p % n, y = (p / n) | 0; light += px[p * 4 + 1]; if (x < 4 || y < 4 || x >= n - 4 || y >= n - 4) edge.push(at(p)); }
  edge.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
  let mid = [0.1, 0.35, 0.65, 0.9].map((q) => edge[Math.floor(q * edge.length)]), groups;
  for (let r = 0; r < 5; r++) {
    groups = mid.map(() => []);
    for (const c of edge) { let k = 0; mid.forEach((m, i) => { if (far(c, m) < far(c, mid[k])) k = i; }); groups[k].push(c); }
    mid = mid.map((m, i) => (groups[i].length ? [0, 1, 2].map((d) => groups[i].reduce((a, c) => a + c[d], 0) / groups[i].length) : m));
  }
  // A garment that runs off one side also shows up at the edge. Its colour fills the middle, so it is not background.
  const inside = mid.map(() => 0); let middle = 0;
  for (let y = Math.floor(n * 0.3); y < n * 0.7; y++) for (let x = Math.floor(n * 0.3); x < n * 0.7; x++) { const c = at(y * n + x); let k = 0; mid.forEach((m, i) => { if (far(c, m) < far(c, mid[k])) k = i; }); middle++; if (far(c, mid[k]) < 40) inside[k]++; }
  const back = mid.map((m, i) => ({ m, share: groups[i].length / edge.length, spread: groups[i].reduce((a, c) => a + far(c, m), 0) / (groups[i].length || 1), garment: groups[i].length / edge.length < 0.3 && inside[i] / middle > 0.45 })).filter((b) => b.share > 0.07 && !b.garment);
  const raw = new Float32Array(n * n), mask = new Float32Array(n * n);
  for (let p = 0; p < n * n; p++) { const c = at(p); raw[p] = back.every((b) => far(c, b.m) > Math.max(26, b.spread * 2.4)) ? 1 : 0; }
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { let t = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) t += raw[(y + j) * n + x + i]; mask[y * n + x] = t / 9; }
  return { shape: outline(mask, n), light: light / (n * n) };
}
