/* Inmeten 1.2 - service worker: de app werkt ook zonder netwerk (na een keer openen met netwerk).
   Eerst het netwerk (zodat een nieuwe versie meteen komt), zonder netwerk de bewaarde kopie. De gegevens zelf staan in IndexedDB, niet hier.
   Bij een nieuwe versie: CACHE ophogen. 1.2: altijd navragen bij de server (cache 'no-cache'), ook als de browser zelf nog een kopie heeft.
   1.2.7 (wens 93): een nieuwe versie wacht tot je in de app op Bijwerken tikt (bericht 'bijwerken'); de app herlaadt nooit vanzelf.
   Alleen als de app die nu draait ouder is dan 1.2.7 (die kent de knop niet) neemt deze versie het meteen over, zoals voorheen. */
'use strict';
var CACHE = 'inmeten-1.2.7';   // 1.2.7
var VERSIE = CACHE.substring(8);
var SCHIL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/maten.js', 'js/vorm.js', 'js/spraak.js', 'js/koppel.js', 'js/opmeting.js', 'js/fase.js', 'js/opname.js', 'js/dxf.js', 'js/geo.js', 'js/opslag.js', 'js/voorbeeld.js', 'js/app.js',
  'img/favicon.png', 'img/icoon-192.png', 'img/icoon-512.png', 'img/icoon-maskable-512.png', 'img/apple-touch-icon.png'];
/** 1.2.7: is versie a ouder dan b (1.2.6 < 1.2.7, 1.2.4a telt als 1.2.4)? */
function ouder(a, b) {
  var x = String(a).split('.'), y = String(b).split('.');
  for (var i = 0; i < Math.max(x.length, y.length); i++) { var p = parseInt(x[i], 10) || 0, q = parseInt(y[i], 10) || 0; if (p !== q) return p < q; }
  return false;
}
/** 1.2.7: draait er nu een app zonder de knop Bijwerken (een cache van voor 1.2.7)? Dan meteen overnemen. */
function oudeApp() {
  if (!self.registration.active) return Promise.resolve(true);   // de eerste keer: niets om op te wachten
  return caches.keys().then(function (k) {
    var oud = k.filter(function (x) { return x !== CACHE && x.indexOf('inmeten-') === 0; }).map(function (x) { return x.substring(8); });
    return oud.length > 0 && oud.every(function (v) { return ouder(v, '1.2.7'); });
  });
}
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SCHIL.map(function (u) { return new Request(u, { cache: 'reload' }); })); })
    .then(oudeApp).then(function (oud) { if (oud) return self.skipWaiting(); }));
});
self.addEventListener('message', function (e) {
  var d = e.data || {};
  if (d.soort === 'bijwerken') self.skipWaiting();
  else if (d.soort === 'versie' && e.ports && e.ports[0]) e.ports[0].postMessage(VERSIE);
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x !== CACHE; }).map(function (x) { return caches.delete(x); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  var schil = e.request.mode === 'navigate' ? 'index.html' : null;   // elk adres van de app (ook ?voorbeeld) is dezelfde pagina
  e.respondWith(fetch(u.href, { cache: 'no-cache', credentials: 'same-origin', redirect: schil ? 'manual' : 'follow' }).then(function (r) {
    if (r.ok) { var k = r.clone(); caches.open(CACHE).then(function (c) { c.put(schil || e.request, k); }); }
    return r;
  }).catch(function () {
    return caches.match(schil || e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); }).then(schoon);
  }));
});
// 1.2.6: een bewaarde pagina die via een doorverwijzing binnenkwam (de host stuurt /index.html door naar /)
// weigert de browser voor een pagina; zonder netwerk dan eerst een schone kopie maken, anders start de app offline niet.
function schoon(r) {
  return r && r.redirected ? r.blob().then(function (b) { return new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers }); }) : r;
}