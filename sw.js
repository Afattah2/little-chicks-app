// Keeps a complete copy of the app on the phone, so it opens at once, and shows notifications.
// tool/stamp_web.mjs fills these in: every file with its fingerprint, and the files needed only by some browsers.
const VERSION = '0.10.0-c9f9a01215', FILES = {"app.js":"e9885e3035f42ce1","favicon.png":"801cb6317eb12c95","flutter_bootstrap.js":"40e955f30f78f5e9","index.html":"c9f9a01215","main.dart.js":"608763cff833b22b","manifest.json":"149f2c7ae37fb6fc","assets/AssetManifest.bin":"d8a3ff7150290273","assets/AssetManifest.bin.json":"0160047b7757e2bd","assets/FontManifest.json":"fc9ee87dd76174c0","fonts/cairo-400.ttf":"f61f628b94134fb3","fonts/cairo-700.ttf":"1bedd3947ceb4f3c","fonts/cairo-900.ttf":"4c794948b3e90e37","icons/apple-touch-icon.png":"69f9abb5714d8958","icons/badge.png":"0830b150c32cde7b","icons/Icon-192.png":"d943d34ba3046074","icons/Icon-512.png":"49b154026d489e27","icons/Icon-maskable-192.png":"3d2f52c671d3a9d1","icons/Icon-maskable-512.png":"9010cdce876f317d","assets/assets/chick.png":"b5f9a987db48bf11","assets/fonts/MaterialIcons-Regular.otf":"260e6fbd2a5eebb9","assets/shaders/ink_sparkle.frag":"2dca5ab93d4ec29e","assets/shaders/stretch_effect.frag":"ab412f07a5b9b50b","assets/fonts/fallback/Roboto-Regular.ttf":"79e851404657dac2","assets/packages/material_ui/shaders/ink_sparkle.frag":"2dca5ab93d4ec29e"}, LATER = {"canvaskit/canvaskit.js":"4719b51c8e2a4e23","canvaskit/canvaskit.wasm":"f3c2ff164f324217","canvaskit/chromium/canvaskit.js":"b836e30a284ba783","canvaskit/chromium/canvaskit.wasm":"e269e717aad84898","canvaskit/webparagraph/canvaskit.js":"6a95972eb213d410","canvaskit/webparagraph/canvaskit.wasm":"01f0337c620a2afe"};
const NAME = `app-${VERSION}`, ROOT = new URL('./', self.location).pathname;

const hash = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');

/** From an older version when it did not change, otherwise from the internet. A file from another version is refused. */
async function get(path, want) {
  const key = `${ROOT}${path}?v=${want}`;
  const old = await caches.match(key);
  if (old) return old;
  const r = await fetch(ROOT + (path === 'index.html' ? '' : path), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const body = await r.arrayBuffer();
  // Protection programs such as Kaspersky add a line to pages, so the page is known by the version written in it.
  const same = path === 'index.html' ? new TextDecoder().decode(body).includes(`data-build="${want}"`) : await hash(body) === want;
  if (!same) throw new Error(`${path} is from another version`);
  return new Response(body, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream' } });
}

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(NAME);
  await Promise.all(Object.entries(FILES).map(async ([path, want]) => c.put(`${ROOT}${path}?v=${want}`, await get(path, want))));
  for (const [path, want] of Object.entries(LATER)) {
    const old = await caches.match(`${ROOT}${path}?v=${want}`);
    if (old) await c.put(`${ROOT}${path}?v=${want}`, old);
  }
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('app-') && n !== NAME) await caches.delete(n);
  await self.clients.claim();
})()));

self.addEventListener('message', (e) => { if (e.data === 'use') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(ROOT)) return;
  const path = e.request.mode === 'navigate' ? 'index.html' : decodeURIComponent(u.pathname.slice(ROOT.length));
  const want = FILES[path] ?? LATER[path];
  if (!want) return;
  e.respondWith((async () => {
    const c = await caches.open(NAME), key = `${ROOT}${path}?v=${want}`;
    const had = await c.match(key);
    if (had) return had;
    try {
      const r = await get(path, want);
      await c.put(key, r.clone());
      return r;
    } catch {
      return fetch(e.request);
    }
  })());
});

// Notifications. iPhones stop delivering to an app that receives one without showing it, so every one is shown.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* shown without details */ }
  e.waitUntil((async () => {
    const tag = `${d.kind ?? ''}|${d.ref ?? ''}`;
    await self.registration.showNotification(d.title ?? 'Little Chicks', { body: d.body ?? '', tag, renotify: true, icon: 'icons/Icon-192.png', badge: 'icons/badge.png',
      lang: d.lang ?? 'ar', dir: d.lang === 'en' ? 'ltr' : 'rtl', data: { kind: d.kind ?? '', ref: d.ref ?? '' } });
    for (const w of await self.clients.matchAll({ type: 'window' })) if (w.visibilityState === 'visible') w.postMessage({ event: 'arrive', kind: d.kind ?? '', ref: d.ref ?? '' });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { kind, ref } = e.notification.data ?? {};
  e.waitUntil((async () => {
    for (const w of await self.clients.matchAll({ type: 'window' })) {
      try {
        await w.focus();
        w.postMessage({ event: 'open', kind, ref });
        return;
      } catch { /* opened below */ }
    }
    await self.clients.openWindow(kind ? `./?open=${encodeURIComponent(kind)}&ref=${encodeURIComponent(ref)}` : './');
  })());
});
