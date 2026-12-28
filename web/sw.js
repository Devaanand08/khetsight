// Pages and data: newest copy when online, saved copy when offline. Large files that never change: saved copy first.
const V = 'khetsight-2';
const SHELL = ['./', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/calc.js', 'js/leaf.js', 'js/yield.js', 'js/field.js', 'js/satellite.js', 'data/diseases.json', 'data/yield/index.json', 'data/yield_report.json', 'model/leaf.json',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/proj4.js', 'vendor/geotiff.js', 'vendor/anek-latin-latin-wght-normal.woff2', 'icons/mark.png', 'icons/icon-192.png'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;     // maps, weather and satellite always come live
  const fixed = /\/(vendor|icons|img)\/|\.onnx/.test(u.pathname);
  e.respondWith(caches.open(V).then(async c => {
    const old = () => c.match(e.request, { ignoreSearch: true }), hit = fixed && await old(); if (hit) return hit;
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; } catch (err) { const o = await old(); if (o) return o; throw err; }
  }));
});
addEventListener('message', e => e.data?.keep && e.waitUntil(caches.open(V).then(async c => { for (const u of e.data.keep) if (!(await c.match(u))) await c.add(u).catch(() => {}); })));
