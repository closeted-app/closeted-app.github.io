// Live fit-to-frame scanning: watches the camera, coaches, and takes the photo when the item fits.
import { quickShape } from './cutout.js';
const N = 80, EDGE = 0.14; // the dashed frame sits this far inside the area being watched

/** Compares the shape found with the frame. Pure, so it can be tested. */
export function judge(shape, light) {
  if (light < 38) return { say: 'Too dark. Turn on a light' };
  if (!shape || shape.area < 0.02) return { say: 'Point at one item' };
  const w = (shape.x1 - shape.x0) / N, h = (shape.y1 - shape.y0) / N;
  const edges = [shape.x0 < 2, shape.y0 < 2, shape.x1 > N - 2, shape.y1 > N - 2].filter(Boolean).length;
  if (edges > 1 || w > 0.97 || h > 0.97) return { say: 'Move back a little' };
  if (Math.max(w, h) < 0.5) return { say: 'Move closer' };
  const dx = (shape.x0 + shape.x1) / 2 / N - 0.5, dy = (shape.y0 + shape.y1) / 2 / N - 0.5;
  if (edges || Math.abs(dx) > 0.16 || Math.abs(dy) > 0.16) return { say: 'Move it to the middle' };
  return { say: 'Fits. Hold still', fits: true };
}
export function overlap(a, b) {
  if (!a || !b) return 0;
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const size = (s) => (s.x1 - s.x0) * (s.y1 - s.y0);
  return (w * h) / (size(a) + size(b) - w * h);
}

export class Scanner {
  constructor({ video, frame, say, shot }) { Object.assign(this, { video, frame, say, shot }); }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.on = true; this.last = null; this.taken = null;
    this.#watch();
  }
  stop() { this.on = false; this.stream?.getTracks().forEach((t) => t.stop()); this.video.srcObject = null; }

  /** The frame on screen, plus a margin, in camera pixels. */
  area() {
    const v = this.video.getBoundingClientRect(), f = this.frame.getBoundingClientRect(), vw = this.video.videoWidth, vh = this.video.videoHeight;
    const k = Math.max(v.width / vw, v.height / vh), ox = (v.width - vw * k) / 2, oy = (v.height - vh * k) / 2;
    const mx = f.width * EDGE, my = f.height * EDGE;
    const x = Math.max(0, (f.left - mx - v.left - ox) / k), y = Math.max(0, (f.top - my - v.top - oy) / k);
    return { x, y, w: Math.min(vw - x, (f.width + 2 * mx) / k), h: Math.min(vh - y, (f.height + 2 * my) / k) };
  }
  look() {
    const c = (this.tiny ||= Object.assign(document.createElement('canvas'), { width: N, height: N })), g = c.getContext('2d', { willReadFrequently: true }), a = this.area();
    g.imageSmoothingQuality = 'medium';
    g.drawImage(this.video, a.x, a.y, a.w, a.h, 0, 0, N, N);
    return g.getImageData(0, 0, N, N).data;
  }
  static moved(a, b) { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return d / (a.length / 4) / 3; }

  async #watch() {
    let before = null, count = 0, lost = 0;
    while (this.on) {
      await new Promise((r) => setTimeout(r, 140));
      if (!this.on || document.hidden) continue;
      const now = this.look();
      const still = before && Scanner.moved(now, before) < 7;
      before = now;
      if (this.taken && Scanner.moved(now, this.taken) < 14) { this.say('Got it! Next item', 'done'); count = 0; continue; }
      this.taken = null;
      const { shape, light } = quickShape(now, N), verdict = judge(shape, light);
      lost = shape ? 0 : lost + 1;
      const steady = still && overlap(shape, this.last) > 0.85;
      this.last = shape;
      this.say(lost > 20 ? 'Fit it in the frame, then tap the button' : verdict.say, verdict.fits ? 'fits' : '');
      count = verdict.fits && steady ? count + 1 : 0;
      if (count >= 5) { count = 0; this.take(); }
    }
  }

  take() {
    if (!this.on || !this.video.videoWidth) return;
    const a = this.area(), k = Math.min(1, 1100 / Math.max(a.w, a.h));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(a.w * k), height: Math.round(a.h * k) });
    c.getContext('2d').drawImage(this.video, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height);
    this.taken = this.look();
    this.last = null;
    this.say('Got it! Next item', 'done');
    this.shot(c);
  }
}
