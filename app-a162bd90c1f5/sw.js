/* Daily Pad 웹 앱 업데이트 장치 (v3.3.4)
 * 드라이브 업데이트 폴더에서 받아 서명을 확인한 화면 묶음(Cache Storage 'dp-bundle-<버전>')이 있으면 그것을 보여 주고,
 * 없으면 GitHub에 올라간 기본 파일을 그대로 씁니다.
 */
'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const active = async () => { try { const r = await (await caches.open('dp-meta')).match('active'); return r ? await r.json() : null; } catch (e) { return null; } };
self.addEventListener('fetch', (e) => {
  const req = e.request; const scope = self.registration.scope;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  const u = new URL(req.url);
  if (u.searchParams.has('sw-bypass') || /\/sw\.js$/.test(u.pathname)) return;
  e.respondWith((async () => {
    const a = await active();
    if (a && a.version) {
      let rel = req.url.slice(scope.length).split('#')[0].split('?')[0];
      if (!rel || rel.endsWith('/')) rel += 'index.html';
      const hit = await (await caches.open('dp-bundle-' + a.version)).match(scope + rel);
      if (hit) return hit;
    }
    return fetch(req);
  })());
});
