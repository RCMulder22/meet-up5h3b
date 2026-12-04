/* Inmeten 1.2.3 - plek op de kaart en meekijken (wens 82): het rekenwerk zonder scherm. Gebruikt door opslag.js (nakijken), app.js en de toets.
   De plattegrond ligt op de kaart met twee punten (elk een punt op de tekening met breedtegraad en lengtegraad), of met een punt en de noordpijl.
   Daaruit volgen de plek en de draaiing; de afstand tussen de twee punten is een controle op de schaal (verschil in %).
   Meekijken: de plek van de telefoon (gps) en de richting waarin de camera wijst (kompas en kantelsensor) worden een oog in het model,
   op ooghoogte boven peil 0. Alles hier is gewone wiskunde: geen kaartdienst, niets gaat het toestel uit.

   Afspraken:
   - het model: x naar rechts op de plattegrond, y naar boven op de plattegrond, z omhoog, in mm (zoals Koppel.bereken);
   - een richting is een hoek in graden met de klok mee: op de kaart vanaf het noorden (kompas), in het model vanaf +y (boven op de plattegrond);
   - draai D = hoe ver de plattegrond met de klok mee gedraaid op de kaart ligt: kaartrichting = modelrichting + D. */
'use strict';
(function () {
  var R = 6371008.8;   // gemiddelde straal van de aarde in m
  var RAD = Math.PI / 180;
  var MAX_SCHAAL_PCT = 5;   // meer verschil tussen kaart en tekening: een waarschuwing

  function Fout(tekst) { var e = new Error(tekst); e.status = 400; e.gebruiker = true; return e; }
  function hoek360(a) { a = a % 360; return a < 0 ? a + 360 : a; }
  function hoek180(a) { a = hoek360(a); return a > 180 ? a - 360 : a; }

  /** Een coordinaat uit de kaart: "52.650000, 5.400000", "52.650000 5.400000", "52,650000; 5,400000" of graden-minuten-seconden
      (52°39'01.0"N 5°24'02.0"E). Geeft { lat, lon } of null. */
  function leesCoord(tekst) {
    var s = String(tekst || '').trim();
    if (!s) return null;
    var dms = /(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["″]|'')\s*([NZS])[\s,;]*(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["″]|'')\s*([EOW])/i.exec(s);
    var lat, lon;
    if (dms) {
      var g = function (a, b, c) { return +a + (+b) / 60 + parseFloat(String(c).replace(',', '.')) / 3600; };
      lat = g(dms[1], dms[2], dms[3]) * (/[ZS]/i.test(dms[4]) ? -1 : 1);
      lon = g(dms[5], dms[6], dms[7]) * (/W/i.test(dms[8]) ? -1 : 1);
    } else {
      var delen;
      if (/\d\.\d/.test(s)) delen = s.split(/[\s,;]+/);   // punt = decimaal; komma, puntkomma of spatie = scheiding
      else if (/;/.test(s)) delen = s.split(/\s*;\s*/).map(function (x) { return x.replace(',', '.'); });
      else if (/\d,\d+\s*,\s*-?\d/.test(s)) delen = s.split(/,\s+|\s*,\s*(?=-?\d+,\d)/).map(function (x) { return x.replace(',', '.'); });   // 52,65, 5,40
      else if (/\d,\d+\s+-?\d/.test(s)) delen = s.split(/\s+/).map(function (x) { return x.replace(',', '.'); });   // 52,65 5,40
      else delen = s.split(/[\s,;]+/);
      delen = delen.filter(function (x) { return x !== ''; });
      if (delen.length !== 2) return null;
      lat = Number(delen[0]); lon = Number(delen[1]);
    }
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat: lat, lon: lon };
  }
  function coordTekst(c) { return c ? c.lat.toFixed(6) + ', ' + c.lon.toFixed(6) : ''; }

  /** Van graden naar meters rond een vast punt (oost, noord). Plat vlak: op de maat van een gebouw (tot een paar km) beter dan een cm per 100 m. */
  function lokaal(ref, c) {
    return [(c.lon - ref.lon) * RAD * R * Math.cos(ref.lat * RAD), (c.lat - ref.lat) * RAD * R];
  }
  function terugNaarGraden(ref, en) {
    return { lat: ref.lat + en[1] / (R * RAD), lon: ref.lon + en[0] / (R * RAD * Math.cos(ref.lat * RAD)) };
  }
  /** Een richting (graden met de klok mee vanaf boven) van een vector [x, y] met y naar boven. */
  function richting(v) { return hoek360(Math.atan2(v[0], v[1]) / RAD); }
  /** Een vector [x, y] (y naar boven) D graden met de klok mee draaien. */
  function draai(v, D) { var a = D * RAD, c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[1] * s, -v[0] * s + v[1] * c]; }

  /** De plattegrond op de kaart. punten: [{ m: [x, y] (model, mm), lat, lon }] (een of twee); noord: bij een punt de richting van het noorden
      op de plattegrond (graden met de klok mee vanaf boven). Geeft { D, ref, m0, kaartM, tekeningM, verschil (%), waarschuwing } of een fout. */
  function leg(punten, noord) {
    punten = (punten || []).filter(function (p) { return p && p.m && isFinite(p.m[0]) && isFinite(p.m[1]) && isFinite(p.lat) && isFinite(p.lon); });
    if (!punten.length) throw Fout('Zet eerst een punt op de plattegrond met zijn coordinaten.');
    var a = punten[0], ref = { lat: a.lat, lon: a.lon };
    if (punten.length === 1) {
      if (typeof noord !== 'number' || !isFinite(noord)) throw Fout('Met een punt is ook de noordrichting nodig (of zet een tweede punt).');
      return { D: hoek360(-noord), ref: ref, m0: a.m.slice(), punten: 1, kaartM: null, tekeningM: null, verschil: null, waarschuwing: false };
    }
    var b = punten[1], g = lokaal(ref, b), dm = [(b.m[0] - a.m[0]) / 1000, (b.m[1] - a.m[1]) / 1000];
    var Lk = Math.hypot(g[0], g[1]), Lt = Math.hypot(dm[0], dm[1]);
    if (Lk < 1 || Lt < 1) throw Fout('De twee punten liggen te dicht bij elkaar (minder dan 1 m): kies twee hoeken ver uit elkaar.');
    var D = hoek360(richting(g) - richting(dm)), pct = (Lk - Lt) / Lt * 100;
    return { D: D, ref: ref, m0: a.m.slice(), punten: 2, kaartM: Lk, tekeningM: Lt, verschil: pct, waarschuwing: Math.abs(pct) > MAX_SCHAAL_PCT };
  }
  /** Van de kaart naar het model: [x, y] in mm. */
  function naarModel(L, c) {
    var en = lokaal(L.ref, c), v = draai(en, -L.D);
    return [L.m0[0] + v[0] * 1000, L.m0[1] + v[1] * 1000];
  }
  /** Van het model naar de kaart: { lat, lon }. */
  function naarKaart(L, m) {
    var v = draai([(m[0] - L.m0[0]) / 1000, (m[1] - L.m0[1]) / 1000], L.D);
    return terugNaarGraden(L.ref, v);
  }
  /** Een kompasrichting (graden vanaf het noorden) als richting in het model (graden vanaf +y). */
  function kompasNaarModel(L, kompas) { return hoek360(kompas - L.D); }

  /** De richting waarin de achtercamera wijst, uit de draaistand van het toestel (deviceorientation, W3C: Z-X'-Y'' met alpha, beta, gamma).
      alpha moet ten opzichte van het noorden zijn (Android: deviceorientationabsolute; iPhone: 360 - webkitCompassHeading).
      Geeft { kompas (graden vanaf het noorden), kanteling (graden boven de horizon) }. */
  function cameraRichting(alpha, beta, gamma) {
    var a = alpha * RAD, b = beta * RAD, g = gamma * RAD;
    var ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    var vx = -sg * ca - cg * sb * sa, vy = -sg * sa + cg * sb * ca, vz = -cg * cb;   // R * (0, 0, -1): oost, noord, omhoog
    var hor = Math.hypot(vx, vy);
    return { kompas: hor < 1e-9 ? hoek360(-alpha) : richting([vx, vy]), kanteling: Math.atan2(vz, hor) / RAD };
  }
  /** iPhone: alpha ten opzichte van het noorden uit webkitCompassHeading (die geldt voor de bovenkant van het toestel als het plat ligt). */
  function alphaUitKompas(webkitCompassHeading) { return hoek360(360 - webkitCompassHeading); }

  /** Het oog: { p: [x, y, z] mm, kijk (graden vanaf +y), kanteling (graden), fov (graden over de breedte) }. Geeft de camera (assen). */
  function camera(oog) {
    var y = (oog.kijk || 0) * RAD, p = (oog.kanteling || 0) * RAD, cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p);
    return { p: oog.p.slice(), f: [sy * cp, cy * cp, sp], r: [cy, -sy, 0], u: [-sy * sp, -cy * sp, cp], fov: oog.fov || 60 };
  }
  /** Een punt in het model naar de camera: [rechts, omhoog, diepte] (mm). */
  function inCamera(cam, q) {
    var d = [q[0] - cam.p[0], q[1] - cam.p[1], (q[2] || 0) - cam.p[2]];
    return [d[0] * cam.r[0] + d[1] * cam.r[1] + d[2] * cam.r[2], d[0] * cam.u[0] + d[1] * cam.u[1] + d[2] * cam.u[2], d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2]];
  }
  /** Van de camera naar het scherm (W x H px); null als het punt achter of te dicht bij het oog ligt. */
  function opScherm(cam, c, W, H, dichtbij) {
    if (c[2] < (dichtbij || 200)) return null;
    var F = (W / 2) / Math.tan(cam.fov * RAD / 2);
    return [W / 2 + c[0] / c[2] * F, H / 2 - c[1] / c[2] * F, c[2]];
  }
  /** Een veelhoek (punten in de camera) afknippen op het vlak vlak voor het oog (diepte >= dichtbij). */
  function knipVoor(pts, dichtbij) {
    var n = dichtbij || 200, uit = [];
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length], ai = a[2] >= n, bi = b[2] >= n;
      if (ai) uit.push(a);
      if (ai !== bi) { var t = (n - a[2]) / (b[2] - a[2]); uit.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), n]); }
    }
    return uit;
  }

  /** Een kaartveld van een plattegrond nakijken (uit het scherm of uit een bestand). k = { punten: [{ u, v, lat, lon }], noord }.
      w, h = de maat van de tekening (eenheden). Geeft een schoon veld of null (streng: een fout met een melding). */
  function controleerKaart(k, w, h, streng) {
    function weg(t) { if (streng) throw Fout(t); return null; }
    if (!k || typeof k !== 'object') return weg('Geen punten.');
    var pts = Array.isArray(k.punten) ? k.punten.slice(0, 2) : [], uit = [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i] || {}, u = Number(p.u), v = Number(p.v), lat = Number(p.lat), lon = Number(p.lon);
      if (!isFinite(u) || !isFinite(v) || u < -w || u > 2 * w || v < -h || v > 2 * h) return weg('Een punt ligt niet op de tekening.');
      if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return weg('Een coordinaat klopt niet (breedtegraad tot 90, lengtegraad tot 180).');
      uit.push({ u: Math.round(u * 1000) / 1000, v: Math.round(v * 1000) / 1000, lat: Math.round(lat * 1e7) / 1e7, lon: Math.round(lon * 1e7) / 1e7 });
    }
    if (!uit.length) return weg('Zet eerst een punt op de plattegrond.');
    var r = { punten: uit };
    if (k.noord !== undefined && k.noord !== null && k.noord !== '') {
      var n = Number(k.noord);
      if (!isFinite(n)) return weg('De noordrichting is een hoek in graden.');
      r.noord = Math.round(hoek360(n) * 100) / 100;
    }
    if (uit.length === 1 && r.noord === undefined) return weg('Met een punt is ook de noordrichting nodig (of zet een tweede punt).');
    if (uit.length === 2) delete r.noord;
    return r;
  }

  window.Geo = {
    leesCoord: leesCoord, coordTekst: coordTekst, lokaal: lokaal, terugNaarGraden: terugNaarGraden, richting: richting, draai: draai,
    leg: leg, naarModel: naarModel, naarKaart: naarKaart, kompasNaarModel: kompasNaarModel,
    cameraRichting: cameraRichting, alphaUitKompas: alphaUitKompas, camera: camera, inCamera: inCamera, opScherm: opScherm, knipVoor: knipVoor,
    controleerKaart: controleerKaart, hoek360: hoek360, hoek180: hoek180, MAX_SCHAAL_PCT: MAX_SCHAAL_PCT, OOGHOOGTE: 1600
  };
})();
