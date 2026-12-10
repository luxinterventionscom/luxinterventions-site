// Service worker CENTRAL-OGL : met l'application en cache pour l'ouvrir hors ligne.
// Les données ne passent jamais par ce cache (elles sont chiffrées dans IndexedDB
// et les appels à l'API ne sont pas interceptés).
const CACHE = 'ares-shell-v2.330.0';
const SHELL = [
  '/locataires.html',
  '/centralluxintervention/',
  '/centralgerances/',
  '/central-ogl/',
  '/ares/app.css',
  '/ares/app.js',
  '/ares/store.js',
  '/ares/crypto.js',
  '/ares/espace-crypto.js',
  '/ares/i18n.js',
  '/ares/binplan.js',
  '/ares/chatops.js',
  '/ares/chattr.js',
  '/ares/qrcode.js',
  '/ares/news.js',
  '/ares/emoji.js',
  '/ares/push-client.js',
  '/ares/scroll-hint.js',
  '/ares/pull-refresh.js',
  '/ares/xlsx.js',
  '/ares/reqmark.js',
  '/ares/confirm-box.js',
  '/ares/photo-crop.js',
  '/ares/install-anim.js',
  '/ares/i18n/it.js',
  '/ares/i18n/de.js',
  '/ares/i18n/pt.js',
  '/ares/i18n/en.js',
  '/ares/i18n/es.js',
  '/ares/icons/favicon-32.png',
  '/ares/icons/ares-96.png',
  '/ares/icons/ares-192.png',
  '/ares/icons/nobis-logo.png',
  '/ares/icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ares-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Réseau d'abord (pour recevoir les mises à jour), cache en secours hors ligne.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (!SHELL.includes(url.pathname) && url.pathname !== '/locataires') return;
  e.respondWith(
    // toujours redemander au serveur (sinon le navigateur garde l'ancienne version jusqu'à 10 min)
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match(/^\/central(-ogl|luxintervention|gerances)/.test(new URL(e.request.url).pathname) ? '/central-ogl/' : '/locataires.html')))
  );
});

// ── Notifications : le numéro sur l'icône (badge) monte à chaque nouveauté, et s'efface quand l'app est ouverte ──
const BADGE = 'badge-ares';
async function badgeGet() { try { const r = await (await caches.open(BADGE)).match('/n'); return r ? +(await r.text()) || 0 : 0; } catch { return 0; } }
async function badgeSet(n) {
  try { await (await caches.open(BADGE)).put('/n', new Response(String(n))); } catch { /* stockage indisponible */ }
  try { if (n > 0 && self.navigator.setAppBadge) await self.navigator.setAppBadge(n); else if (self.navigator.clearAppBadge) await self.navigator.clearAppBadge(); } catch { /* badge non pris en charge */ }
}
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { /* message vide */ }
  e.waitUntil((async () => {
    const n = (await badgeGet()) + 1;
    await badgeSet(n);
    await self.registration.showNotification(m.title || 'CENTRAL-OGL', { body: m.body || '', icon: '/ares/icons/lux-192.png', badge: '/ares/icons/favicon-32.png', tag: m.tag || 'app', renotify: true, data: { url: m.url || '/locataires.html' } });
    // app ouverte : elle se met à jour tout de suite (nouveau message…)
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ k: 'push', tag: m.tag || '' });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/locataires.html';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => new URL(x.url).pathname === url);
    return c ? c.focus() : self.clients.openWindow(url);
  }));
});
self.addEventListener('message', (e) => { if (e.data && typeof e.data.badge === 'number') e.waitUntil(badgeSet(Math.max(0, e.data.badge | 0))); });
