// Google refuses sign-in inside the browsers built into Messenger, Facebook and similar apps, so people are sent to a real one.
const ua = navigator.userAgent;
const APPS = [[/Messenger|MessengerForiOS|FB_IAB\/(Orca|MESSENGER)|Orca-Android/i, 'Messenger'], [/Instagram/i, 'Instagram'], [/FBAN|FBAV|FB_IAB/i, 'Facebook'], [/TikTok|musical_ly|BytedanceWebview/i, 'TikTok'], [/\bLine\//i, 'LINE'], [/Viber/i, 'Viber'], [/; wv\)/i, 'this app']];
export const inApp = () => APPS.find(([r]) => r.test(ua))?.[1] || '';
const here = () => location.href.split('#')[0];

export function openOutside(app) {
  const android = /Android/i.test(ua), browser = android ? 'Chrome' : 'Safari';
  const link = android ? `intent://${here().replace(/^https?:\/\//, '')}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;end` : `x-safari-${here()}`;
  return `<div class="outside"><b>Open Closeted in ${browser} to sign in</b><p>Google does not allow sign-in inside ${app}.</p>
    <a class="btn main wide" href="${link.replace(/["&<]/g, (c) => `&#${c.charCodeAt(0)};`)}">Open in ${browser}</a><button class="btn wide" data-copy>Copy the link</button>
    <p>If the button does nothing, copy the link and paste it into ${browser}.</p></div>`;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  let ok = true;
  try { await navigator.clipboard.writeText(here()); } catch {
    const t = Object.assign(document.createElement('textarea'), { value: here() }); // older in-app browsers
    b.after(t); t.select(); ok = document.execCommand('copy'); t.remove();
  }
  if (ok) b.textContent = 'Link copied'; else b.replaceWith(Object.assign(document.createElement('p'), { textContent: here() }));
});
