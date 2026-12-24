// Talks to Code.gs. Text content keeps the request simple, so the browser needs no permission check first.
const cfg = window.CLOSETED;
export const session = {
  get: () => { try { return localStorage.getItem('closeted-session'); } catch { return session.kept; } },
  set: (v) => { session.kept = v; try { v ? localStorage.setItem('closeted-session', v) : localStorage.removeItem('closeted-session'); } catch { /* this visit only */ } },
};
export const configured = () => /^https?:/.test(cfg.SCRIPT_URL) && !/^PASTE/.test(cfg.CLIENT_ID);

let onSignedOut = () => {};
export const whenSignedOut = (fn) => { onSignedOut = fn; };

export async function call(action, params = {}, options = {}) {
  let out;
  try {
    const res = await fetch(cfg.SCRIPT_URL, { method: 'POST', body: JSON.stringify({ ...params, action, session: session.get() }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, ...options });
    out = await res.json();
  } catch { throw { code: 'offline' }; }
  if (out.ok) return out;
  if (out.code === 'signed_out' && action !== 'login') onSignedOut();
  throw { code: out.code };
}

export const message = (e) => ({
  offline: 'Closeted could not be reached. Check your connection and try again.',
  signed_out: 'Please sign in again.',
  ai_limit: 'You have used all your AI for this month. It starts again next month.',
  ai_paused: 'AI is resting until next month.',
  ai_busy: 'AI is busy. Try again in a minute.',
  ai_off: 'AI is not switched on yet.',
  ai_failed: 'AI did not give a usable answer. Try again.',
  plan_ended: 'Subscribe to keep adding clothes and getting outfits.',
  full: 'You have reached the limit.',
  bad_photo: 'That picture could not be used. Try another one.',
  already_sent: 'Your receipt is already being checked.',
  busy: 'Closeted is busy. Try again in a moment.',
})[e?.code] || 'Something went wrong. Please try again.';

export const dataUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
