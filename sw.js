// Madekeycaps 서비스 워커 — 웹 푸시 알림 표시 전용 (페이지 캐싱은 하지 않음)
const SCOPE = self.registration.scope;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Madekeycaps', body: e.data ? e.data.text() : '' }; }
  const title = String(d.title || 'Madekeycaps').slice(0, 120);
  e.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 300),
    icon: 'assets/icons/icon-192.png',
    badge: 'assets/icons/badge-72.png',
    tag: String(d.tag || 'mk').slice(0, 40),
    data: { url: safe(d.url) }
  }));
});

// 이 사이트 주소만 열기 (다른 사이트로 보내는 알림 차단)
function safe(u) {
  try { const x = new URL(u || '', SCOPE); return x.href.startsWith(SCOPE) ? x.href : SCOPE; } catch { return SCOPE; }
}

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = safe(e.notification.data && e.notification.data.url);
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(SCOPE)) { await c.focus(); try { await c.navigate(url); } catch { c.postMessage({ type: 'open', url }); } return; }
    }
    await self.clients.openWindow(url);
  })());
});
