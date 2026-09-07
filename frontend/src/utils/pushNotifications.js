const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

// Push subscription keys arrive base64url-encoded; PushManager.subscribe
// needs them as a raw Uint8Array.
const urlBase64ToUint8Array = (base64String) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
};

export const isPushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const getPushPermission = () => (isPushSupported() ? Notification.permission : 'unsupported');

// The service worker only registers in a production build (see
// serviceWorkerRegistration.js), so navigator.serviceWorker.ready never
// resolves in dev, and can also hang if activation is slow. Race it against
// a timeout so the button always resolves to either success or a clear
// error instead of spinning forever with no feedback.
const waitForServiceWorker = (timeoutMs = 8000) =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Taking too long to activate. Please refresh the page and try again.')), timeoutMs)
    ),
  ]);

// Requests permission (only call this from a deliberate user action, e.g. a
// "Enable notifications" button, never automatically on page load) and
// registers the push subscription with the backend.
export const enablePushNotifications = async (token) => {
  if (!isPushSupported()) throw new Error('Push notifications are not supported in this browser');

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notification permission was not granted');

  const registration = await waitForServiceWorker();

  const keyRes = await fetch(`${API}/api/push/public-key`);
  if (!keyRes.ok) throw new Error('Push notifications are not configured on the server yet');
  const { publicKey } = await keyRes.json();

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  await fetch(`${API}/api/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });

  return subscription;
};

export const disablePushNotifications = async (token) => {
  if (!isPushSupported()) return;
  const registration = await waitForServiceWorker();
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;

  await fetch(`${API}/api/push/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  await subscription.unsubscribe();
};
