// The customer's wardrobe. Changes are sent to Code.gs in small batches; photos are kept on the device once seen.
import { call, dataUrl } from './api.js';
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const WAITING = 'closeted-waiting';

class Photos { // a copy on this device, so each photo is fetched only once
  async open() {
    try {
      this.db = await new Promise((ok, no) => {
        const r = indexedDB.open('closeted-photos', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('p');
        r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error);
      });
    } catch { this.db = null; }
    return this;
  }
  run(mode, fn) {
    if (!this.db) return Promise.resolve();
    return new Promise((ok) => { const t = this.db.transaction('p', mode), r = fn(t.objectStore('p')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ok(); });
  }
  get(id) { return this.run('readonly', (s) => s.get(id)); }
  put(id, blob) { return this.run('readwrite', (s) => s.put(blob, id)); }
  del(id) { return this.run('readwrite', (s) => s.delete(id)); }
  clear() { return this.run('readwrite', (s) => s.clear()); }
}

export class Store {
  constructor(email, onTrouble, onState = () => {}) { this.email = email; this.onTrouble = onTrouble; this.onState = onState; this.changes = new Map(); this.urls = new Map(); this.asking = new Map(); }

  async open() {
    this.photos = await new Photos().open();
    try { // changes that could not be sent last time
      const kept = JSON.parse(localStorage.getItem(WAITING) || 'null');
      if (kept?.email === this.email) for (const c of kept.changes) this.changes.set(c.kind + c.id, c);
    } catch { /* nothing kept */ }
    if (this.changes.size) this.soon();
    addEventListener('offline', () => this.onState());
    addEventListener('online', () => this.onState());
    addEventListener('online', () => this.changes.size && this.soon());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(true); });
    return this;
  }
  /** What the customer sees: is everything safely on the server? */
  state() { return this.changes.size ? (this.told || !navigator.onLine ? 'waiting' : 'saving') : this.lost ? 'lost' : 'saved'; }
  /** Puts unsent changes on top of what the server knows. */
  merge(data) {
    for (const c of this.changes.values()) {
      if (c.kind === 'settings') data.settings = c.row;
      else if (data[c.kind]) { data[c.kind] = data[c.kind].filter((r) => r.id !== c.id); if (c.row) data[c.kind].push(c.row); }
    }
    return data;
  }

  change(kind, id, row) { this.changes.set(kind + id, { kind, id, row: row && JSON.parse(JSON.stringify(row)) }); this.keep(); this.soon(); this.onState(); }
  put(kind, row) { this.change(kind, row.id, row); }
  del(kind, id) { this.change(kind, id, null); }
  putSettings(v) { this.change('settings', '', v); }
  keep() {
    try { this.changes.size ? localStorage.setItem(WAITING, JSON.stringify({ email: this.email, changes: [...this.changes.values()] })) : localStorage.removeItem(WAITING); } catch { /* storage full or blocked */ }
  }
  soon(ms = 900) { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), ms); }
  async flush(leaving) {
    if (this.sending || !this.changes.size || this.closed) return;
    clearTimeout(this.timer);
    const batch = [...this.changes].slice(0, 400), body = { changes: batch.map(([, c]) => c) };
    this.sending = true;
    let again = 0;
    const done = () => { for (const [k, c] of batch) if (this.changes.get(k) === c) this.changes.delete(k); this.keep(); };
    try { await call('save', body, { keepalive: !!leaving && JSON.stringify(body).length < 50000 }); done(); this.told = this.lost = false; again = 300; } catch (e) {
      if (['full', 'plan_ended', 'bad_request'].includes(e.code)) { done(); this.lost = true; } // sending it again would not help
      else again = 15000;
      if (!this.told || again !== 15000) this.onTrouble(e);
      this.told = true;
    }
    this.sending = false; this.onState();
    if (this.changes.size) this.soon(again);
  }
  async close() { await this.flush(); this.closed = true; clearTimeout(this.timer); try { localStorage.removeItem(WAITING); } catch { /* fine */ } await this.photos.clear(); }

  async putPhoto(blob) {
    const { id } = await call('photo', { image: await dataUrl(blob) });
    await this.photos.put(id, blob);
    return id;
  }
  delPhoto(id) { this.photos.del(id); this.del('photos', id); }
  async url(id) {
    if (this.urls.has(id)) return this.urls.get(id);
    const blob = (await this.photos.get(id)) || (await this.fetchPhoto(id));
    if (!blob) return '';
    this.urls.set(id, URL.createObjectURL(blob));
    return this.urls.get(id);
  }
  /** Photos asked for at about the same time travel together. */
  fetchPhoto(id) {
    if (!this.asking.has(id)) {
      this.asking.set(id, new Promise((ok) => { (this.batch ||= []).push({ id, ok }); }));
      clearTimeout(this.photoTimer); this.photoTimer = setTimeout(() => this.fetchBatch(), 40);
    }
    return this.asking.get(id);
  }
  async fetchBatch() {
    const all = this.batch || []; this.batch = [];
    const groups = []; while (all.length) groups.push(all.splice(0, 12));
    const next = async () => {
      for (let g; (g = groups.shift());) {
        const got = await call('photos', { ids: g.map((p) => p.id) }).then((r) => r.photos, () => ({}));
        for (const p of g) {
          const blob = got[p.id] ? await (await fetch(got[p.id])).blob() : null;
          if (blob) this.photos.put(p.id, blob);
          this.asking.delete(p.id); p.ok(blob);
        }
      }
    };
    await Promise.all([next(), next(), next()]);
  }
}
