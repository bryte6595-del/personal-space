// Push notifications: lets this phone/computer get alerts even when the site is closed.
import { VAPID_PUBLIC_KEY } from './push-config.js';
import { ps } from './state.js';
import { $, toast } from './utils.js';
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const keyBytes = text => { const pad = '='.repeat((4 - text.length % 4) % 4); const raw = atob((text + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
// "ready" can wait forever if the background helper is not running, so never wait more than a few seconds.
async function registration() { return Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => setTimeout(() => reject(new Error('The site helper is not ready yet. Reload the page and try again.')), 4000))]); }
export async function currentSubscription() { try { const reg = await navigator.serviceWorker.getRegistration(); return reg ? await reg.pushManager.getSubscription() : null; } catch { return null; } }
export async function enablePush() {
  if (!pushSupported()) throw new Error('This browser cannot do push notifications.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications were blocked. Allow them in the browser or phone settings for this site, then try again.');
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
  const json = sub.toJSON();
  const { error } = await ps.supabase.rpc('save_push_subscription', { p_endpoint: json.endpoint, p_p256dh: json.keys?.p256dh, p_auth: json.keys?.auth, p_agent: navigator.userAgent.slice(0, 200) });
  if (error) { await sub.unsubscribe().catch(() => {}); throw new Error('Could not save this device. Has the push SQL script (09) been run? ' + error.message); }
}
export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await ps.supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
  await sub.unsubscribe().catch(() => {});
}
// Used when logging out so the next person on this device does not get your alerts.
export async function forgetPushDevice() { if (!pushSupported()) return; try { await disablePush(); } catch { /* best effort */ } }
export async function renderPushStatus() {
  const box = $('#push-box');
  if (!box) return;
  if (!pushSupported()) { box.innerHTML = '<p class="muted">Alerts when the site is closed are not available in this browser. On iPhone, add the site to your Home Screen first, then open it from there.</p>'; return; }
  const sub = await currentSubscription();
  const on = Boolean(sub) && Notification.permission === 'granted';
  box.innerHTML = `<div class="setting-row"><p class="muted">${on ? 'This device gets alerts for messages and friend requests, even when the site is closed.' : 'Get an alert on this device for new messages and friend requests, even when the site is closed.'}</p><button class="button${on ? '' : ' primary'}" type="button" data-push-toggle="${on ? 'off' : 'on'}">${on ? 'Turn off alerts' : 'Turn on alerts'}</button></div>`;
}
export async function togglePush(button) {
  button.disabled = true;
  try {
    if (button.dataset.pushToggle === 'on') { await enablePush(); toast('Alerts are on for this device.'); }
    else { await disablePush(); toast('Alerts are off for this device.'); }
  } catch (error) { toast(error.message || 'Could not change alerts.'); }
  await renderPushStatus();
}
