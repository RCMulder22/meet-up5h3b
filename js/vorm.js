/* Inmeten 0.4 - de vorm van een kozijn op de tekening: rechthoek, veelhoek, randen met een boog (toog), rond en ovaal;
   de tussenstijlen (TS) en tussendorpels (TO) als lijnen die vastzitten aan de kozijnlijnen; de vakken die ze maken; de vakvulling;
   de volgorde voor opnieuw merken (per kolom, linksonder omhoog); de schaal van een tekening.
   Alles hier is rekenwerk zonder scherm: app.js (tekenen) en opslag.js (controle) gebruiken dezelfde functies.

   geo (op het kozijn, in tekeningeenheden, y omlaag):
     { soort: 'hoeken', hoeken: [[x,y],...], bogen: { <rand>: <pijl> } }   rand i loopt van hoek i naar hoek i+1; pijl > 0 = naar buiten
     { soort: 'ellips', c: [x,y], rx: <getal>, ry: <getal> }
   Een TS of TO (onderdeel) heeft f (plek 0..1 in de romp: TS vanaf links, TO vanaf onder) en begin/eind: '' = tot de kozijnlijn,
   anders het id van de TO (bij een TS) of TS (bij een TO) waar hij op aansluit. Een vulling heeft vx, vy (0..1 in de romp) en de soort. */
'use strict';
(function () {
  var M = window.Maten;
  var BOOG_STAP = 24, ELLIPS_STAP = 72, EPS = 1e-6;

  var VULLINGEN = ['Vast glas', 'Draaiend links', 'Draaiend rechts', 'Draai-kiep links', 'Draai-kiep rechts', 'Valraam', 'Klepraam', 'Deur links', 'Deur rechts', 'Schuifdeel', 'Paneel',
    // 0.8 wens 27: dubbel raam (stolp: twee vleugels zonder vaste stijl ertussen; links/rechts = de loopvleugel) en dubbele deur (links/rechts = de loopdeur)
    'Stolp draai links', 'Stolp draai rechts', 'Stolp draai-kiep links', 'Stolp draai-kiep rechts', 'Dubbele deur links', 'Dubbele deur rechts', 'Schuifpui'];
  var VULKORT = { 'Vast glas': 'vast', 'Draaiend links': 'draai L', 'Draaiend rechts': 'draai R', 'Draai-kiep links': 'dk L', 'Draai-kiep rechts': 'dk R', 'Valraam': 'kiep', 'Klepraam': 'klep', 'Deur links': 'deur L', 'Deur rechts': 'deur R', 'Schuifdeel': 'schuifdeur', 'Paneel': 'paneel',
    'Stolp draai links': 'stolp L', 'Stolp draai rechts': 'stolp R', 'Stolp draai-kiep links': 'stolp dk L', 'Stolp draai-kiep rechts': 'stolp dk R', 'Dubbele deur links': 'dubb. deur L', 'Dubbele deur rechts': 'dubb. deur R', 'Schuifpui': 'schuifpui' };
  /** 0.8 wens 27: het venster Vakvulling in categorieen, onder elkaar. [opgeslagen naam, naam in het venster]. De oude namen blijven de opslag (zelfde vulling als voorheen). */
  var VULGROEPEN = [
    { naam: 'Vast', items: [['Vast glas', 'glasvak (vast glas)'], ['Paneel', 'paneel'], ['Geen', 'geen invoer (weghalen)']] },
    { naam: 'Enkel raam', items: [['Valraam', 'kiep'], ['Klepraam', 'klep'], ['Draai-kiep links', 'draaikiep L'], ['Draai-kiep rechts', 'draaikiep R'], ['Draaiend links', 'draai L'], ['Draaiend rechts', 'draai R']] },
    { naam: 'Dubbel raam', items: [['Stolp draai links', 'stolp draai, loopvleugel L'], ['Stolp draai rechts', 'stolp draai, loopvleugel R'], ['Stolp draai-kiep links', 'stolp draaikiep, loopvleugel L'], ['Stolp draai-kiep rechts', 'stolp draaikiep, loopvleugel R']] },
    { naam: 'Enkele deur', items: [['Deur links', 'deur L'], ['Deur rechts', 'deur R'], ['Schuifdeel', 'schuifdeur']] },
    { naam: 'Dubbele deur', items: [['Dubbele deur links', 'dubbele deur, loopdeur L'], ['Dubbele deur rechts', 'dubbele deur, loopdeur R'], ['Schuifpui', 'schuifpui']] }
  ];
  /** 1.0 wens 39: draait deze vulling (dan de keuze naar binnen / naar buiten)? Niet bij vast, paneel en schuivend. */
  function draaitKeuze(s) { return !!s && ['Vast glas', 'Paneel', 'Geen', 'Schuifdeel', 'Schuifpui'].indexOf(s) < 0; }
  /** De categorie van een vulling (Vast, Enkel raam, ...), of ''. */
  function vulGroep(s) { var g = VULGROEPEN.filter(function (x) { return x.items.some(function (i) { return i[0] === s; }); })[0]; return g ? g.naam : ''; }

  function kader(pts) {
    var r = [Infinity, Infinity, -Infinity, -Infinity];
    pts.forEach(function (p) { r[0] = Math.min(r[0], p[0]); r[1] = Math.min(r[1], p[1]); r[2] = Math.max(r[2], p[0]); r[3] = Math.max(r[3], p[1]); });
    return r;
  }
  function inVeelhoek(x, y, pts) {
    var binnen = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) binnen = !binnen;
    }
    return binnen;
  }
  /** Verticale lijn door x: [boven, onder] (kleinste en grootste y op de omtrek), of null. */
  function snijV(poly, x) {
    var lo = Infinity, hi = -Infinity, n = poly.length;
    for (var a = 0; a < n; a++) {
      var p = poly[a], q = poly[(a + 1) % n];
      if (p[0] === q[0] || (p[0] - x) * (q[0] - x) > 0) continue;
      var y = p[1] + (x - p[0]) / (q[0] - p[0]) * (q[1] - p[1]);
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    return lo === Infinity ? null : [lo, hi];
  }
  /** Liggende lijn door y: [links, rechts], of null. */
  function snijU(poly, y) {
    var lo = Infinity, hi = -Infinity, n = poly.length;
    for (var a = 0; a < n; a++) {
      var p = poly[a], q = poly[(a + 1) % n];
      if (p[1] === q[1] || (p[1] - y) * (q[1] - y) > 0) continue;
      var x = p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0]);
      if (x < lo) lo = x; if (x > hi) hi = x;
    }
    return lo === Infinity ? null : [lo, hi];
  }
  function isRechthoek(h) {
    if (!h || h.length !== 4) return false;
    for (var i = 0; i < 4; i++) { var p = h[i], q = h[(i + 1) % 4]; if (Math.abs(p[0] - q[0]) > EPS && Math.abs(p[1] - q[1]) > EPS) return false; }
    var r = kader(h);
    return r[2] - r[0] > 0 && r[3] - r[1] > 0;
  }
  function zwaartepunt(h) { var x = 0, y = 0; h.forEach(function (p) { x += p[0]; y += p[1]; }); return [x / h.length, y / h.length]; }
  /** De normaal van rand i, naar buiten (van het midden af). */
  function normaal(h, i) {
    var p = h[i], q = h[(i + 1) % h.length], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1;
    var n = [-dy / L, dx / L], c = zwaartepunt(h), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    if (n[0] * (m[0] - c[0]) + n[1] * (m[1] - c[1]) < 0) n = [-n[0], -n[1]];
    return n;
  }
  /** De punten van een cirkelboog over rand p-q met pijl h (zonder p en q zelf). */
  function boogPunten(p, q, n, h, stap) {
    var dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy), u = [dx / c, dy / c], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    var ah = Math.abs(h), sg = h < 0 ? -1 : 1, R = (ah * ah + c * c / 4) / (2 * ah), th = 2 * Math.atan(2 * ah / c), r = [];
    for (var i = 1; i < stap; i++) {
      var phi = -th + 2 * th * i / stap, xs = R * Math.sin(phi), ys = sg * (R * Math.cos(phi) - (R - ah));
      r.push([m[0] + u[0] * xs + n[0] * ys, m[1] + u[1] * xs + n[1] * ys]);
    }
    return r;
  }
  function rond1(x) { return Math.round(x * 10) / 10; }
  /** 1.0 wens 37: de draaihoek van een ovaal (graden, -90 tot 90; 0 = liggend/staand). Een hoek van (bijna) 0 wordt niet bewaard. */
  function normHoek(h) { h = Number(h) || 0; if (!isFinite(h)) return 0; h = ((h + 90) % 180 + 180) % 180 - 90; return Math.abs(h) < 0.05 ? 0 : rond1(h); }
  function metHoek(g, h) { var x = normHoek(h); if (x) g.hoek = x; return g; }
  /** De halve breedte en hoogte van het kader om een (schuin) ovaal. */
  function ellipsHalf(g) { var a = (Number(g.hoek) || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [Math.sqrt(g.rx * g.rx * c * c + g.ry * g.ry * s * s), Math.sqrt(g.rx * g.rx * s * s + g.ry * g.ry * c * c)]; }
  /** De omtrek (veelhoek) van een geo. */
  function omtrek(geo) {
    var r = [];
    if (geo.soort === 'ellips') {
      var dh = (Number(geo.hoek) || 0) * Math.PI / 180, ch = Math.cos(dh), sh = Math.sin(dh);   // 1.0 wens 37: een schuin ovaal (draaihoek in graden)
      for (var i = 0; i < ELLIPS_STAP; i++) { var a = 2 * Math.PI * i / ELLIPS_STAP, ex = geo.rx * Math.cos(a), ey = geo.ry * Math.sin(a); r.push([geo.c[0] + ex * ch - ey * sh, geo.c[1] + ex * sh + ey * ch]); }
    } else {
      var h = geo.hoeken, b = geo.bogen || {}, nb = Object.keys(b).length, stap = Math.max(6, Math.min(BOOG_STAP, Math.floor((390 - h.length) / Math.max(1, nb))));
      h.forEach(function (p, j) {
        r.push([p[0], p[1]]);
        var pijl = Number(b[j]);
        if (pijl) r = r.concat(boogPunten(p, h[(j + 1) % h.length], normaal(h, j), pijl, stap));
      });
    }
    return r.map(function (p) { return [rond1(p[0]), rond1(p[1])]; });
  }
  function vormNaam(geo) {
    if (geo.soort === 'ellips') return 'rond';
    if (Object.keys(geo.bogen || {}).length) return 'boog';
    return isRechthoek(geo.hoeken) ? 'rechthoek' : 'veelhoek';
  }
  /** De romp: het kader zonder de bogen (daarin liggen de plekken f, u, v). */
  function romp(geo) {
    if (geo.soort === 'ellips') { var e = ellipsHalf(geo); return [geo.c[0] - e[0], geo.c[1] - e[1], geo.c[0] + e[0], geo.c[1] + e[1]]; }
    return kader(geo.hoeken);
  }
  /** De geo van een kozijn; oude kozijnen (zonder geo) krijgen er een uit de punten. */
  function geoVan(k) {
    var g = k.geo;
    if (g && g.soort === 'ellips' && g.c && g.rx > 0 && g.ry > 0) return g;
    if (g && g.soort === 'hoeken' && Array.isArray(g.hoeken) && g.hoeken.length >= 3) return { soort: 'hoeken', hoeken: g.hoeken, bogen: g.bogen || {} };
    return { soort: 'hoeken', hoeken: (k.pts || []).map(function (p) { return [p[0], p[1]]; }), bogen: {} };
  }
  /** Rechthoek met alleen een boog in de bovenste rand: de pijl als deel van de hele hoogte (voor de tekening bij het inmeten), anders null. */
  function bovenBoog(geo) {
    if (geo.soort !== 'hoeken' || !isRechthoek(geo.hoeken)) return null;
    var b = geo.bogen || {}, ks = Object.keys(b).filter(function (i) { return Number(b[i]); });
    if (ks.length !== 1) return null;
    var i = +ks[0], h = geo.hoeken, p = h[i], q = h[(i + 1) % 4], r = kader(h);
    if (Math.abs(p[1] - r[1]) > EPS || Math.abs(q[1] - r[1]) > EPS || b[i] <= 0) return null;
    return b[i] / (b[i] + r[3] - r[1]);
  }
  function verschuif(geo, dx, dy) {
    if (geo.soort === 'ellips') return metHoek({ soort: 'ellips', c: [geo.c[0] + dx, geo.c[1] + dy], rx: geo.rx, ry: geo.ry }, geo.hoek);
    return { soort: 'hoeken', hoeken: geo.hoeken.map(function (p) { return [p[0] + dx, p[1] + dy]; }), bogen: JSON.parse(JSON.stringify(geo.bogen || {})) };
  }
  /** Een geo controleren (uit het scherm of een bestand): geeft een schone kopie of gooit een fout. w, h = de maat van de tekening. */
  function controleerGeo(g, w, h) {
    function getal(x) { var n = Number(x); if (!isFinite(n)) throw new Error('Een punt van het kozijn klopt niet.'); return n; }
    function binnen(x, max) { return rond1(Math.max(0, Math.min(max, x))); }
    if (!g || typeof g !== 'object') throw new Error('De vorm van het kozijn klopt niet.');
    if (g.soort === 'ellips') {
      var cx = getal(g.c && g.c[0]), cy = getal(g.c && g.c[1]), rx = Math.abs(getal(g.rx)), ry = Math.abs(getal(g.ry));
      var x1 = binnen(cx - rx, w), x2 = binnen(cx + rx, w), y1 = binnen(cy - ry, h), y2 = binnen(cy + ry, h);
      if (x2 - x1 <= 0 || y2 - y1 <= 0) throw new Error('Het kozijn heeft geen breedte of hoogte.');
      if (normHoek(g.hoek)) {   // 1.0 wens 37: een schuin ovaal: het midden binnen de tekening, de stralen zoals ze zijn
        if (!(rx > 0 && ry > 0)) throw new Error('Het kozijn heeft geen breedte of hoogte.');
        return metHoek({ soort: 'ellips', c: [binnen(cx, w), binnen(cy, h)], rx: rond1(rx), ry: rond1(ry) }, g.hoek);
      }
      return { soort: 'ellips', c: [rond1((x1 + x2) / 2), rond1((y1 + y2) / 2)], rx: rond1((x2 - x1) / 2), ry: rond1((y2 - y1) / 2) };
    }
    if (g.soort !== 'hoeken' || !Array.isArray(g.hoeken)) throw new Error('De vorm van het kozijn klopt niet.');
    var hk = g.hoeken.filter(function (p) { return Array.isArray(p) && p.length >= 2; }).map(function (p) { return [binnen(getal(p[0]), w), binnen(getal(p[1]), h)]; });
    if (hk.length < 3 || hk.length > 300) throw new Error('Een kozijn heeft minstens 3 en hooguit 300 punten.');
    var r = kader(hk);
    if (r[2] - r[0] <= 0 || r[3] - r[1] <= 0) throw new Error('Het kozijn heeft geen breedte of hoogte.');
    var bogen = {};
    Object.keys(g.bogen || {}).forEach(function (s) {
      var i = Number(s), pijl = Number(g.bogen[s]);
      if (!(i >= 0 && i < hk.length && Math.floor(i) === i) || !isFinite(pijl) || Math.abs(pijl) < 0.05) return;
      var p = hk[i], q = hk[(i + 1) % hk.length], c = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (c <= 0) return;
      bogen[i] = rond1(Math.max(-c, Math.min(c, pijl)));
    });
    return { soort: 'hoeken', hoeken: hk, bogen: bogen };
  }

  // ------------------------------------------------------------------ TS en TO als lijnen, de vakken
  /** De romp in de coordinaten van poly: { x1, x2, yt (boven), yb (onder) }. */
  function rompVak(r) { return { x1: r[0], x2: r[2], yt: r[1], yb: r[3] }; }
  function xVan(R, f) { return R.x1 + f * (R.x2 - R.x1); }
  function yVan(R, f) { return R.yb - f * (R.yb - R.yt); }
  /** 0.8 wens 28: de hoeken van een sprong in de omtrek (een liggende en een staande rand komen samen, niet op de romp): de x-en (as 'x', voor een TS) of y-en (as 'y', voor een TO). */
  function hoekPlekken(poly, R, as) {
    var n = poly.length, r = [], w = Math.abs(R.x2 - R.x1) || 1, h = Math.abs(R.yb - R.yt) || 1;
    if (n < 5 || n > 120) return r;   // een rechthoek heeft geen sprong; een boog of rond kozijn (veel punten) ook niet
    for (var i = 0; i < n; i++) {
      var a = poly[(i + n - 1) % n], p = poly[i], b = poly[(i + 1) % n];
      var e1 = Math.abs(a[0] - p[0]) < w * 1e-6 ? 'v' : Math.abs(a[1] - p[1]) < h * 1e-6 ? 'h' : '', e2 = Math.abs(b[0] - p[0]) < w * 1e-6 ? 'v' : Math.abs(b[1] - p[1]) < h * 1e-6 ? 'h' : '';
      if (!e1 || !e2 || e1 === e2) continue;
      if (as === 'x' && p[0] > R.x1 + w * 0.01 && p[0] < R.x2 - w * 0.01) r.push(p[0]);
      if (as === 'y' && p[1] > R.yt + h * 0.01 && p[1] < R.yb - h * 0.01) r.push(p[1]);
    }
    return r;
  }
  /** 0.8 wens 28: springen op een hoek van de omtrek: de plek f (0..1 van de romp) van de dichtstbijzijnde hoek binnen tol (ook 0..1), of null. Gaat voor 1/2, 1/3, 1/4. */
  function hoekSnap(poly, R, soort, f, tol) {
    var l = hoekPlekken(poly, R, soort === 'TS' ? 'x' : 'y'), beste = null, bd = tol === undefined ? 0.025 : tol;
    l.forEach(function (w) { var fw = soort === 'TS' ? (w - R.x1) / (R.x2 - R.x1) : (R.yb - w) / (R.yb - R.yt), d = Math.abs(fw - f); if (d < bd) { bd = d; beste = fw; } });
    return beste;
  }
  /** Een TS/TO die (op de afronding van f na) op een hoek van een sprong staat: precies op de hoek, zodat hij doorloopt tot de echte omtrek. */
  function opHoek(l, w, maat) { for (var i = 0; i < l.length; i++) if (Math.abs(l[i] - w) < maat * 2e-4) return l[i]; return w; }
  /** De lijnstukken van alle TS en TO. gx, gy = de grenzen (maten.js grenzenMet, met f), poly = de omtrek, R = de romp, allemaal in dezelfde coordinaten. */
  function lijnen(poly, R, gx, gy) {
    var ts = gx.slice(1, -1), to = gy.slice(1, -1), xs = {}, ys = {}, r = [];
    var hx = hoekPlekken(poly, R, 'x'), hy = hoekPlekken(poly, R, 'y');
    ts.forEach(function (g) { xs[g.tok] = opHoek(hx, xVan(R, g.f), Math.abs(R.x2 - R.x1)); });
    to.forEach(function (g) { ys[g.tok] = opHoek(hy, yVan(R, g.f), Math.abs(R.yb - R.yt)); });
    ts.forEach(function (g) {
      var x = xs[g.tok], s = snijV(poly, x) || [R.yt, R.yb], ya = s[1], yb = s[0], o = g.o || {};
      if (o.begin && ys[o.begin] !== undefined && ys[o.begin] > s[0] && ys[o.begin] < s[1]) ya = ys[o.begin];
      if (o.eind && ys[o.eind] !== undefined && ys[o.eind] > s[0] && ys[o.eind] < s[1]) yb = ys[o.eind];
      if (ya - yb < EPS) { ya = s[1]; yb = s[0]; }
      r.push({ id: g.tok, soort: 'TS', o: o, x1: x, y1: ya, x2: x, y2: yb, f: g.f, heel: ya === s[1] && yb === s[0] });
    });
    to.forEach(function (g) {
      var y = ys[g.tok], s = snijU(poly, y) || [R.x1, R.x2], xa = s[0], xb = s[1], o = g.o || {};
      if (o.begin && xs[o.begin] !== undefined && xs[o.begin] > s[0] && xs[o.begin] < s[1]) xa = xs[o.begin];
      if (o.eind && xs[o.eind] !== undefined && xs[o.eind] > s[0] && xs[o.eind] < s[1]) xb = xs[o.eind];
      if (xb - xa < EPS) { xa = s[0]; xb = s[1]; }
      r.push({ id: g.tok, soort: 'TO', o: o, x1: xa, y1: y, x2: xb, y2: y, f: g.f, heel: xa === s[0] && xb === s[1] });
    });
    return r;
  }
  /** De vakken: het kozijn verdeeld door de lijnen. Elk vak: { cellen: [[x1,y1,x2,y2]], kader, c (punt in het vak) }. */
  function vakken(poly, segs) {
    var K = kader(poly), tol = Math.max(K[2] - K[0], K[3] - K[1]) * 1e-4;
    function uniek(l) { l.sort(function (a, b) { return a - b; }); return l.filter(function (x, i) { return !i || x - l[i - 1] > tol; }); }
    var RK = rompVak(K);   // 0.8 wens 28: ook op de hoeken van een sprong knippen, zodat elk vak zijn eigen onderkant (bovenkant, zijkant) krijgt
    var xs = uniek([K[0], K[2]].concat(segs.filter(function (s) { return s.soort === 'TS'; }).map(function (s) { return s.x1; }), hoekPlekken(poly, RK, 'x')));
    var ys = uniek([K[1], K[3]].concat(segs.filter(function (s) { return s.soort === 'TO'; }).map(function (s) { return s.y1; }), hoekPlekken(poly, RK, 'y')));
    var nx = xs.length - 1, ny = ys.length - 1, ouder = [], cel = [], i, j;
    function zoek(a) { while (ouder[a] !== a) { ouder[a] = ouder[ouder[a]]; a = ouder[a]; } return a; }
    function samen(a, b) { a = zoek(a); b = zoek(b); if (a !== b) ouder[b] = a; }
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var id = j * nx + i, x1 = xs[i], x2 = xs[i + 1], y1 = ys[j], y2 = ys[j + 1];
      var proef = [[(x1 + x2) / 2, (y1 + y2) / 2], [x1 + (x2 - x1) * .2, y1 + (y2 - y1) * .2], [x1 + (x2 - x1) * .8, y1 + (y2 - y1) * .2], [x1 + (x2 - x1) * .2, y1 + (y2 - y1) * .8], [x1 + (x2 - x1) * .8, y1 + (y2 - y1) * .8]];
      var punt = proef.filter(function (p) { return inVeelhoek(p[0], p[1], poly); })[0];
      ouder[id] = id;
      cel[id] = punt ? { r: [x1, y1, x2, y2], p: punt, opp: (x2 - x1) * (y2 - y1) } : null;
    }
    function dicht(soort, as, plek, lo, hi) {
      var m = (lo + hi) / 2;
      return segs.some(function (s) {
        if (s.soort !== soort) return false;
        if (soort === 'TS') return Math.abs(s.x1 - plek) <= tol && m > Math.min(s.y1, s.y2) && m < Math.max(s.y1, s.y2);
        return Math.abs(s.y1 - plek) <= tol && m > Math.min(s.x1, s.x2) && m < Math.max(s.x1, s.x2);
      });
    }
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var a = j * nx + i;
      if (!cel[a]) continue;
      if (i + 1 < nx && cel[a + 1] && !dicht('TS', 'x', xs[i + 1], ys[j], ys[j + 1])) samen(a, a + 1);
      if (j + 1 < ny && cel[a + nx] && !dicht('TO', 'y', ys[j + 1], xs[i], xs[i + 1])) samen(a, a + nx);
    }
    var groep = {}, volg = [];
    for (i = 0; i < nx * ny; i++) {
      if (!cel[i]) continue;
      var w = zoek(i);
      if (!groep[w]) { groep[w] = { cellen: [], kader: [Infinity, Infinity, -Infinity, -Infinity], c: null, groot: 0 }; volg.push(w); }
      var g = groep[w], c = cel[i];
      g.cellen.push(c.r);
      g.kader = [Math.min(g.kader[0], c.r[0]), Math.min(g.kader[1], c.r[1]), Math.max(g.kader[2], c.r[2]), Math.max(g.kader[3], c.r[3])];
      if (c.opp > g.groot) { g.groot = c.opp; g.c = c.p; }
    }
    return volg.map(function (w) { var g = groep[w]; delete g.groot; return g; });
  }
  /** Het vak waar punt (x, y) in ligt (index), anders het dichtstbijzijnde. */
  function vakBij(vs, x, y) {
    var beste = -1, bd = Infinity;
    vs.forEach(function (v, i) {
      if (v.cellen.some(function (r) { return x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]; })) { if (bd > 0) { beste = i; bd = 0; } return; }
      var d = Math.hypot(v.c[0] - x, v.c[1] - y);
      if (d < bd) { bd = d; beste = i; }
    });
    return beste;
  }
  /** Een nieuwe lijn uit twee geklikte punten: TO als hij meer liggend is, anders TS. Hij sluit aan op de kozijnlijn of de dichtstbijzijnde TS/TO.
      Geeft { soort, f, begin, eind } (begin/eind '' = tot de kozijnlijn). */
  function nieuweLijn(poly, R, segs, p1, p2) {
    var liggend = Math.abs(p2[0] - p1[0]) >= Math.abs(p2[1] - p1[1]), soort = liggend ? 'TO' : 'TS';
    var f = liggend ? (R.yb - (p1[1] + p2[1]) / 2) / (R.yb - R.yt) : ((p1[0] + p2[0]) / 2 - R.x1) / (R.x2 - R.x1);
    var fh = hoekSnap(poly, R, soort, f);   // 0.8 wens 28: eerst op een hoek van de omtrek, dan pas 1/2, 1/3, 1/4
    if (fh !== null) f = fh;
    else [0.5, 1 / 3, 2 / 3, 0.25, 0.75].some(function (m) { if (Math.abs(f - m) < 0.015) { f = m; return true; } return false; });
    f = Math.max(0.03, Math.min(0.97, f));
    var plek = liggend ? yVan(R, f) : xVan(R, f);
    plek = opHoek(hoekPlekken(poly, R, liggend ? 'y' : 'x'), plek, liggend ? Math.abs(R.yb - R.yt) : Math.abs(R.x2 - R.x1));
    var s = liggend ? snijU(poly, plek) : snijV(poly, plek);
    if (!s) return null;
    var stops = [{ w: s[0], tok: '' }, { w: s[1], tok: '' }];
    segs.forEach(function (g) {
      if (g.soort === soort) return;
      if (liggend && plek > Math.min(g.y1, g.y2) && plek < Math.max(g.y1, g.y2)) stops.push({ w: g.x1, tok: g.id });
      if (!liggend && plek > Math.min(g.x1, g.x2) && plek < Math.max(g.x1, g.x2)) stops.push({ w: g.y1, tok: g.id });
    });
    stops.sort(function (a, b) { return a.w - b.w; });
    var a = liggend ? Math.min(p1[0], p2[0]) : Math.min(p1[1], p2[1]), b = liggend ? Math.max(p1[0], p2[0]) : Math.max(p1[1], p2[1]);
    function dichtst(w, vanaf) { var r = null, d = Infinity; stops.forEach(function (x, i) { if (i < vanaf) return; var e = Math.abs(x.w - w); if (e < d) { d = e; r = i; } }); return r; }
    var ia = dichtst(a, 0);
    if (ia === stops.length - 1) ia = stops.length - 2;
    var ib = dichtst(b, ia + 1);
    var lo = stops[ia], hi = stops[ib];
    // TS: begin = onder (grote y), eind = boven; TO: begin = links, eind = rechts
    var begin = liggend ? lo.tok : hi.tok, eind = liggend ? hi.tok : lo.tok;
    return { soort: soort, f: Math.round(f * 10000) / 10000, begin: begin, eind: eind };
  }

  // ------------------------------------------------------------------ vulling: het teken in een vak (lijnen, scharnierzijde = de punt van de driehoek)
  /** Geeft { lijnen: [[[x,y],...]], gestippeld: bool, tekst } binnen kader r = [x1,y1,x2,y2]. */
  function vulTeken(soort, r, draait) {
    var m = 0.08, w = r[2] - r[0], h = r[3] - r[1], x1 = r[0] + w * m, x2 = r[2] - w * m, y1 = r[1] + h * m, y2 = r[3] - h * m, xm = (x1 + x2) / 2, ym = (y1 + y2) / 2, l = [];
    var links = [[x2, y1], [x1, ym], [x2, y2]], rechts = [[x1, y1], [x2, ym], [x1, y2]], onder = [[x1, y1], [xm, y2], [x2, y1]], boven = [[x1, y2], [xm, y1], [x2, y2]];
    if (soort === 'Draaiend links' || soort === 'Deur links') l.push(links);
    if (soort === 'Draaiend rechts' || soort === 'Deur rechts') l.push(rechts);
    // 1.0 wens 41: kiep (ook het kiepdeel van draaikiep, en het valraam) = vanuit de twee onderhoeken naar het midden boven (de punt wijst omhoog); klep = andersom
    if (soort === 'Draai-kiep links') l.push(links, boven);
    if (soort === 'Draai-kiep rechts') l.push(rechts, boven);
    if (soort === 'Valraam') l.push(boven);
    if (soort === 'Klepraam') l.push(onder);
    if (soort === 'Schuifdeel') { var a = Math.min(w, h) * 0.12; l.push([[x1 + w * .15, ym], [x2 - w * .15, ym]], [[x2 - w * .15 - a, ym - a], [x2 - w * .15, ym], [x2 - w * .15 - a, ym + a]]); }
    if (soort === 'Paneel') for (var i = 1; i < 6; i++) { var t = i / 6; l.push([[x1 + (x2 - x1) * t, y1], [x1, y1 + (y2 - y1) * t]], [[x2 - (x2 - x1) * (1 - t), y2], [x2, y1 + (y2 - y1) * t]]); }
    // 0.8 wens 27: twee vleugels (stolp) of twee deuren naast elkaar: elk zijn teken naar zijn scharnierkant (buitenkant); de loopvleugel krijgt een kruk bij het midden
    var dubbel = /^(Stolp|Dubbele deur)/.test(soort), lr = /links$/.test(soort) ? 'L' : 'R';
    if (dubbel) {
      var hl = [[xm - w * 0.02, y1], [x1, ym], [xm - w * 0.02, y2]], hr = [[xm + w * 0.02, y1], [x2, ym], [xm + w * 0.02, y2]];
      l.push([[xm, y1 - h * m * 0.5], [xm, y2 + h * m * 0.5]], hl, hr);
      var kx = lr === 'L' ? xm - w * 0.05 : xm + w * 0.05, kh = h * 0.07;
      l.push([[kx, ym - kh], [kx, ym + kh]]);
      if (/draai-kiep/.test(soort)) l.push(lr === 'L' ? [[x1, y2], [(x1 + xm) / 2, y1], [xm - w * 0.02, y2]] : [[xm + w * 0.02, y2], [(xm + x2) / 2, y1], [x2, y2]]);   // 1.0 wens 41: de punt omhoog
    }
    if (soort === 'Schuifpui') { var a2 = Math.min(w, h) * 0.1, xa = x1 + w * 0.08, xb = xm - w * 0.04; l.push([[xm, y1 - h * m * 0.5], [xm, y2 + h * m * 0.5]], [[xa, ym], [xb, ym]], [[xb - a2, ym - a2], [xb, ym], [xb - a2, ym + a2]]); }
    return { lijnen: l, tekst: (VULKORT[soort] || soort) + (draait === 'binnen' ? ' bi' : draait === 'buiten' ? ' bu' : ''), deur: /^(Deur|Dubbele deur|Schuifpui)/.test(soort) };
  }

  // ------------------------------------------------------------------ alles van een kozijn in een keer, in de coordinaten van de tekening (of genormaliseerd)
  /** Voor een kozijn uit het scherm (met onderdelen): omtrek, romp, lijnen, vakken en vullingen. Met norm: alles in 0..1 van het kader van de omtrek. */
  function indeling(k, poly, R) {
    var geo = geoVan(k);
    // 0.7 (wens 11-rest): een kozijn uit een plattegrond met een buitenzijde (muur): de indeling is die van het aanzicht (0..1), niet van het bovenaanzicht
    if (!poly && k.muur && k.muur.n) { poly = aanzichtVan(k).map(function (p) { return [p[0], p[1]]; }); R = R || { x1: 0, x2: 1, yt: 0, yb: 1 }; }
    poly = poly || (k.pts && k.pts.length >= 3 ? k.pts : omtrek(geo));
    R = R || rompVak(romp(geo));
    var gx = M.grenzenMet(k, 'x'), gy = M.grenzenMet(k, 'y'), segs = lijnen(poly, R, gx, gy), vs = vakken(poly, segs);
    var vul = k.onderdelen.filter(function (o) { return o.soort === 'Vulling'; }).map(function (o) {
      var u = Number(o.vx), v = Number(o.vy);
      if (!isFinite(u) || !isFinite(v)) { u = 0.5; v = 0.5; }
      var x = xVan(R, u), y = yVan(R, v);
      return { o: o, x: x, y: y, vak: vakBij(vs, x, y) };
    });
    vs.forEach(function (v, i) { var w = vul.filter(function (x) { return x.vak === i; }); v.vulling = w.length ? w[w.length - 1].o : null; });
    return { geo: geo, poly: poly, R: R, lijnen: segs, vakken: vs, vullingen: vul };
  }
  /** Plek in de romp (u vanaf links, v vanaf onder) van een punt. */
  function rompPlek(R, x, y) { return [Math.round((x - R.x1) / (R.x2 - R.x1) * 10000) / 10000, Math.round((R.yb - y) / (R.yb - R.yt) * 10000) / 10000]; }

  // ------------------------------------------------------------------ opnieuw merken: per kolom, linksonder omhoog, dan de kolom rechts ernaast
  /** items: [{ id, r: [x1,y1,x2,y2] }] (y omlaag). Geeft de ids in de volgorde van merken. */
  function kolomVolgorde(items) {
    var lijst = items.slice().sort(function (a, b) { return (a.r[0] + a.r[2]) - (b.r[0] + b.r[2]); }), kol = [];
    // een kozijn hoort bij een kolom als het voor meer dan 60 % (van de smalste van de twee) boven of onder een kozijn van die kolom staat
    lijst.forEach(function (it) {
      var b = it.r[2] - it.r[0], beste = null, bo = 0;
      kol.forEach(function (c) {
        c.l.forEach(function (x) {
          var o = (Math.min(x.r[2], it.r[2]) - Math.max(x.r[0], it.r[0])) / Math.max(1e-9, Math.min(b, x.r[2] - x.r[0]));
          if (o > 0.6 && o > bo) { bo = o; beste = c; }
        });
      });
      if (!beste) { beste = { x1: it.r[0], x2: it.r[2], l: [] }; kol.push(beste); }
      beste.l.push(it);
      beste.x1 = Math.min(beste.x1, it.r[0]); beste.x2 = Math.max(beste.x2, it.r[2]);
    });
    kol.sort(function (a, b) { return a.x1 - b.x1 || a.x2 - b.x2; });
    var r = [];
    kol.forEach(function (c) { c.l.sort(function (a, b) { return b.r[3] - a.r[3] || a.r[0] - b.r[0]; }).forEach(function (it) { r.push(it.id); }); });
    return r;
  }
  function merkNummer(n) { return 'K' + (n < 10 ? '0' : '') + n; }

  // ------------------------------------------------------------------ schaal van een tekening: mm per eenheid, liggend (x) en staand (y)
  /** ky: hoeveel keer hoger de tekening getoond wordt dan hij is ingeladen (1 = niet uitgerekt). */
  function ky(t) { var s = t && t.schaal; return s && s.x > 0 && s.y > 0 ? s.y / s.x : 1; }
  /** De echte maat (mm) van een kader in tekeningeenheden, of null zonder schaal. */
  function echteMaat(t, r) { var s = t && t.schaal; if (!s || !(s.x > 0) || !(s.y > 0)) return null; return [Math.round((r[2] - r[0]) * s.x), Math.round((r[3] - r[1]) * s.y)]; }
  /** Nieuwe schaal uit twee punten (tekeningeenheden) en de echte afstand (mm). richting: 'beide' (gelijk), 'x' of 'y' (alleen die richting bijstellen). */
  function nieuweSchaal(oud, p1, p2, mm, richting) {
    var dx = Math.abs(p2[0] - p1[0]), dy = Math.abs(p2[1] - p1[1]);
    if (!(mm > 0)) throw new Error('Typ de echte afstand in mm (een heel getal).');
    if (richting === 'x') { if (dx <= 0) throw new Error('De twee punten liggen niet naast elkaar.'); return { x: mm / dx, y: oud && oud.y > 0 ? oud.y : mm / dx }; }
    if (richting === 'y') { if (dy <= 0) throw new Error('De twee punten liggen niet boven elkaar.'); return { x: oud && oud.x > 0 ? oud.x : mm / dy, y: mm / dy }; }
    var oudKy = oud && oud.x > 0 && oud.y > 0 ? oud.y / oud.x : 1, d = Math.hypot(dx, dy * oudKy);
    if (d <= 0) throw new Error('Klik twee verschillende punten.');
    return { x: mm / d, y: mm / d * oudKy };
  }

  // ------------------------------------------------------------------ 0.5 wens 22: vanuit binnen = de vorm gespiegeld (links-rechts). Opgeslagen wordt altijd vanuit buiten.
  var LR = { links: 'rechts', rechts: 'links' };
  function r4(x) { return Math.round(x * 10000) / 10000; }
  function isGetal(x) { return x !== undefined && x !== null && x !== '' && isFinite(Number(x)); }
  /** 'Draaiend links' wordt 'Draaiend rechts' (en terug); 'links' wordt 'rechts'. */
  function spiegelNaam(s) { return String(s === undefined || s === null ? '' : s).replace(/\b(links|rechts)\b/, function (m) { return LR[m]; }); }
  /** Het midden (x) waarom gespiegeld wordt: het midden van de romp. */
  function spiegelAs(geo) { var r = romp(geo); return r[0] + r[2]; }
  function spiegelGeo(geo, as) {
    if (!geo) return geo;
    if (geo.soort === 'ellips') return metHoek({ soort: 'ellips', c: [geo.c[0], geo.c[1]], rx: geo.rx, ry: geo.ry }, -(Number(geo.hoek) || 0));   // 1.0: gespiegeld draait een schuin ovaal de andere kant op
    if (as === undefined) as = spiegelAs(geo);
    return { soort: 'hoeken', hoeken: geo.hoeken.map(function (p) { return [r4(as - p[0]), p[1]]; }), bogen: JSON.parse(JSON.stringify(geo.bogen || {})) };
  }
  /** Een onderdeel zoals de andere zijde het ziet: een TS op f komt op 1 - f, de aansluiting van een TO links/rechts wisselt, een vulling links wordt rechts. */
  function spiegelOnderdeel(o) {
    var r = {}, x, soort = o.onderdeel || o.soort;   // een onderdeel (soort) of een wijziging uit de wachtrij (onderdeel)
    for (x in o) if (o.hasOwnProperty(x)) r[x] = o[x];
    if (LR[o.vanaf]) r.vanaf = LR[o.vanaf];
    if (soort === 'TS' && isGetal(o.f)) r.f = r4(1 - Number(o.f));
    if (soort === 'TO') { delete r.begin; delete r.eind; if (o.eind !== undefined) r.begin = o.eind; if (o.begin !== undefined) r.eind = o.begin; }
    if ((soort === 'Vulling' || soort === 'Kruismaat' || soort === 'Roeden' || soort === 'Ventilatierooster') && isGetal(o.vx)) r.vx = r4(1 - Number(o.vx));   // 0.7: roeden en rooster horen bij hun vak
    if (soort === 'Vulling' && o.vulling) r.vulling = spiegelNaam(o.vulling);
    return r;
  }
  /** Het hele kozijn gespiegeld (punten, vorm, aanzicht, onderdelen); de velden blijven zoals ze zijn. Twee keer spiegelen = hetzelfde. */
  function spiegelKozijn(k) {
    var c = {}, x;
    for (x in k) if (k.hasOwnProperty(x)) c[x] = k[x];
    var g = geoVan(k), as = spiegelAs(g);
    c.pts = (k.pts || []).map(function (p) { return [r4(as - p[0]), p[1]]; });
    if (k.geo) c.geo = spiegelGeo(k.geo, k.geo.soort === 'hoeken' ? as : undefined);
    if (k.aanzicht && k.aanzicht.hoeken) c.aanzicht = { hoeken: k.aanzicht.hoeken.map(function (p) { return [r4(1 - p[0]), p[1]]; }) };
    c.onderdelen = (k.onderdelen || []).map(spiegelOnderdeel);
    return c;
  }
  /** Het kozijn zoals een zijde het ziet: vanuit buiten = zoals opgeslagen; vanuit binnen = gespiegeld, met de maten van binnen (zonder 'vb.'). */
  function zijde(k, z) {
    if (z !== 'binnen') return k;
    var c = spiegelKozijn(k);
    c.velden = M.zijdeVelden(k.velden, 'binnen');
    c.zijde = 'binnen';
    delete c.maten; delete c.status; delete c.ontbreekt; delete c.reken;
    return c;
  }

  // ------------------------------------------------------------------ 0.5 wens 15: Stretch deel / Stretch geheel, snappen
  /** De richting naar buiten van rand i (ook bij een hol kozijn): uit de draairichting van de omtrek. */
  function buitenNormaal(h, i) {
    var a = 0, n = h.length;
    for (var j = 0; j < n; j++) { var p = h[j], q = h[(j + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
    var p1 = h[i], q1 = h[(i + 1) % n], dx = q1[0] - p1[0], dy = q1[1] - p1[1], L = Math.hypot(dx, dy) || 1;
    return a > 0 ? [dy / L, -dx / L] : [-dy / L, dx / L];
  }
  /** Is rand i recht liggend ('x') of staand ('y')? Anders null. */
  function randRichting(h, i, tol) {
    var p = h[i], q = h[(i + 1) % h.length];
    if (Math.abs(p[1] - q[1]) <= tol && Math.abs(p[0] - q[0]) > tol) return 'liggend';
    if (Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) > tol) return 'staand';
    return null;
  }
  /** Dubbele punten en punten midden op een rechte lijn eruit: een sprong die weer op een lijn staat, verdwijnt. */
  function opschonen(h, bogen, tol) {
    var l = h.map(function (p, i) { return { p: [p[0], p[1]], b: Number((bogen || {})[i]) || 0 }; }), weer = true;
    while (weer && l.length > 3) {
      weer = false;
      for (var i = 0; i < l.length; i++) {
        var n = l.length, a = l[(i - 1 + n) % n], b = l[i], c = l[(i + 1) % n];
        if (Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) <= tol) { a.b = a.b || b.b; l.splice(i, 1); weer = true; break; }
        var kruis = (b.p[0] - a.p[0]) * (c.p[1] - a.p[1]) - (b.p[1] - a.p[1]) * (c.p[0] - a.p[0]), L = Math.hypot(c.p[0] - a.p[0], c.p[1] - a.p[1]) || 1;
        if (!a.b && !b.b && Math.abs(kruis) / L <= tol) { l.splice(i, 1); weer = true; break; }
      }
    }
    var bo = {};
    l.forEach(function (x, i) { if (x.b) bo[i] = x.b; });
    return { hoeken: l.map(function (x) { return x.p; }), bogen: bo };
  }
  /** Stretch geheel: rand i (recht) en alle randen die dezelfde kant op kijken (de hele zijde, ook met sprongen) schuiven d op langs hun normaal. */
  function stretchGeheel(h, bogen, i, d, tol) {
    var n0 = buitenNormaal(h, i), mee = {}, n = h.length;
    for (var j = 0; j < n; j++) {
      var nj = buitenNormaal(h, j);
      if (Number((bogen || {})[j])) continue;
      if (Math.abs(nj[0] - n0[0]) < 1e-6 && Math.abs(nj[1] - n0[1]) < 1e-6) { mee[j] = true; mee[(j + 1) % n] = true; }
    }
    var nh = h.map(function (p, j) { return mee[j] ? [p[0] + n0[0] * d, p[1] + n0[1] * d] : [p[0], p[1]]; });
    return opschonen(nh, bogen, tol);
  }
  /** Stretch deel: van rand i (recht) alleen het stuk van a tot b (afstand vanaf het begin van de rand) d opschuiven langs de normaal.
      Er komen hoekpunten bij (een sprong); staat het stuk weer op een lijn met de buren, dan gaan ze er weer uit. */
  function stretchDeel(h, bogen, i, a, b, d, tol) {
    var n = h.length, p = h[i], q = h[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], nn = buitenNormaal(h, i);
    var l = h.map(function (x, j) { return { p: [x[0], x[1]], b: Number((bogen || {})[j]) || 0 }; });
    a = Math.max(0, Math.min(L, a)); b = Math.max(0, Math.min(L, b));
    if (b - a <= tol) return { hoeken: h.map(function (x) { return [x[0], x[1]]; }), bogen: JSON.parse(JSON.stringify(bogen || {})) };
    function pt(t, uit) { return [p[0] + u[0] * t + (uit ? nn[0] * d : 0), p[1] + u[1] * t + (uit ? nn[1] * d : 0)]; }
    var nieuw = [];
    if (a <= tol) l[i].p = pt(0, true); else nieuw.push({ p: pt(a, false), b: 0 }, { p: pt(a, true), b: 0 });
    if (b >= L - tol) l[(i + 1) % n].p = pt(L, true); else nieuw.push({ p: pt(b, true), b: 0 }, { p: pt(b, false), b: 0 });
    l[i].b = 0;
    l.splice.apply(l, [i + 1, 0].concat(nieuw));
    var bo = {};
    l.forEach(function (x, j) { if (x.b) bo[j] = x.b; });
    return opschonen(l.map(function (x) { return x.p; }), bo, tol);
  }
  /** De stukken van rand i: geknipt op de TS (liggende rand) of TO (staande rand) die erop uitkomen. segs = lijnen() in dezelfde coordinaten.
      Geeft de knippunten als afstand vanaf het begin van de rand, oplopend, met 0 en de lengte erbij. */
  function randStukken(h, i, segs, tol) {
    var n = h.length, p = h[i], q = h[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]), r = [0, L], rr = randRichting(h, i, tol);
    if (!rr) return r;
    var u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
    (segs || []).forEach(function (s) {
      var t = null;
      if (rr === 'liggend' && s.soort === 'TS' && (Math.abs(s.y1 - p[1]) <= tol || Math.abs(s.y2 - p[1]) <= tol)) t = (s.x1 - p[0]) * u[0];
      if (rr === 'staand' && s.soort === 'TO' && (Math.abs(s.x1 - p[0]) <= tol || Math.abs(s.x2 - p[0]) <= tol)) t = (s.y1 - p[1]) * u[1];
      if (t !== null && t > tol && t < L - tol) r.push(t);
    });
    r.sort(function (x, y) { return x - y; });
    return r.filter(function (x, j) { return !j || x - r[j - 1] > tol; });
  }
  /** Snappen: w springt op de dichtstbijzijnde kandidaat binnen tol. Geeft { w, op } (op = de kandidaat, of null). */
  function snap(w, kandidaten, tol) {
    var beste = null, bd = tol;
    (kandidaten || []).forEach(function (c) { var d = Math.abs(c - w); if (d <= bd) { bd = d; beste = c; } });
    return beste === null ? { w: w, op: null } : { w: beste, op: beste };
  }
  /** Na een andere romp (Stretch): de plek f van TS en TO en de plek vx/vy van vullingen en kruismaten zo omrekenen dat ze in de tekening blijven staan.
      Voorbij de nieuwe rand schuiven ze mee. R = { x1, x2, yt, yb } oud en nieuw. Geeft [{ o, f } of { o, vx, vy }] voor wat verandert. */
  function herrekenPlekken(onderdelen, Ro, Rn) {
    var r = [];
    function cl(x, lo, hi) { return r4(Math.max(lo, Math.min(hi, x))); }
    onderdelen.forEach(function (o) {
      if ((o.soort === 'TS' || o.soort === 'TO') && isGetal(o.f)) {
        var f = o.soort === 'TS' ? cl((xVan(Ro, Number(o.f)) - Rn.x1) / (Rn.x2 - Rn.x1), 0.03, 0.97) : cl((Rn.yb - yVan(Ro, Number(o.f))) / (Rn.yb - Rn.yt), 0.03, 0.97);
        if (Math.abs(f - Number(o.f)) > 1e-4) r.push({ o: o, f: f });
      }
      if ((o.soort === 'Vulling' || o.soort === 'Kruismaat' || o.soort === 'Roeden' || o.soort === 'Ventilatierooster') && isGetal(o.vx) && isGetal(o.vy)) {
        var vx = cl((xVan(Ro, Number(o.vx)) - Rn.x1) / (Rn.x2 - Rn.x1), 0.01, 0.99), vy = cl((Rn.yb - yVan(Ro, Number(o.vy))) / (Rn.yb - Rn.yt), 0.01, 0.99);
        if (Math.abs(vx - Number(o.vx)) > 1e-4 || Math.abs(vy - Number(o.vy)) > 1e-4) r.push({ o: o, vx: vx, vy: vy });
      }
    });
    return r;
  }
  /** Het aanzicht (kozijn uit een plattegrond): hoeken in 0..1 van het eigen kader; zonder aanzicht een rechthoek. */
  function aanzichtVan(k) { return k.aanzicht && Array.isArray(k.aanzicht.hoeken) && k.aanzicht.hoeken.length >= 3 ? k.aanzicht.hoeken : [[0, 0], [1, 0], [1, 1], [0, 1]]; }
  /** Een aanzicht nakijken en terugbrengen naar 0..1 van zijn kader (of null als het niet klopt). */
  function controleerAanzicht(a) {
    if (!a || !Array.isArray(a.hoeken)) return null;
    var h = a.hoeken.filter(function (p) { return Array.isArray(p) && p.length >= 2 && isFinite(Number(p[0])) && isFinite(Number(p[1])); }).map(function (p) { return [Number(p[0]), Number(p[1])]; });
    if (h.length < 3 || h.length > 300) return null;
    var K = kader(h), w = K[2] - K[0], hh = K[3] - K[1];
    if (!(w > 0) || !(hh > 0)) return null;
    return { hoeken: h.map(function (p) { return [r4((p[0] - K[0]) / w), r4((p[1] - K[1]) / hh)]; }) };
  }
  /** De kruismaten van een kozijn (wens 20), elk bij zijn vak (punt vx/vy in de romp) of over het hele kozijn (zonder punt). */
  function kruismaten(k, I) {
    return k.onderdelen.filter(function (o) { return o.soort === 'Kruismaat'; }).map(function (o) {
      if (!isGetal(o.vx) || !isGetal(o.vy)) return { o: o, vak: -1 };
      return { o: o, vak: vakBij(I.vakken, xVan(I.R, Number(o.vx)), yVan(I.R, Number(o.vy))) };
    });
  }

  // ------------------------------------------------------------------ 0.7 wens 13: roeden, per vak gelijk verdeeld
  var ROEDESOORTEN = ['plakroede', 'glasdelend', 'in de spouw'];
  var MAX_ROEDEN = 9;
  function telRoeden(x) { var n = Math.round(Number(x)); return isFinite(n) && n > 0 ? Math.min(MAX_ROEDEN, n) : 0; }
  /** De roeden van een kozijn, elk bij zijn vak (punt vx/vy in de romp; indeling I). */
  function roedenVan(k, I) {
    return k.onderdelen.filter(function (o) { return o.soort === 'Roeden'; }).map(function (o) {
      var vak = isGetal(o.vx) && isGetal(o.vy) ? vakBij(I.vakken, xVan(I.R, Number(o.vx)), yVan(I.R, Number(o.vy))) : -1;
      return { o: o, vak: vak, staand: telRoeden(o.staand), liggend: telRoeden(o.liggend) };
    });
  }
  /** De plekken (0..1 van het vak, staand vanaf links, liggend vanaf onder) van n roeden: gelijk verdeeld, of op de maat als die er is.
      mm = [maat 1, maat 2, ...] (hart vanaf links/onder van het vak, of null); lengte = de breedte/hoogte van het vak in mm (of null). De maat is leidend. */
  function roedePlekken(n, mm, lengte) {
    var r = [];
    for (var i = 1; i <= n; i++) {
      var m = mm && mm[i - 1], f = i / (n + 1);
      if (m && lengte > 0 && m < lengte) f = m / lengte;
      r.push(r4(f));
    }
    return r.sort(function (a, b) { return a - b; });
  }
  /** De lijnstukken van de roeden in een vak met kader r = [x1, y1, x2, y2] (y omlaag). plekS / plekL = roedePlekken. */
  function roedeLijnen(r, plekS, plekL) {
    var l = [];
    (plekS || []).forEach(function (f) { var x = r[0] + f * (r[2] - r[0]); l.push({ soort: 'staand', x1: x, y1: r[1], x2: x, y2: r[3] }); });
    (plekL || []).forEach(function (f) { var y = r[3] - f * (r[3] - r[1]); l.push({ soort: 'liggend', x1: r[0], y1: y, x2: r[2], y2: y }); });
    return l;
  }
  /** Een ruw getekende roede (twee punten, zelfde coordinaten als de indeling I): in welk vak, staand of liggend. Geeft { vak, soort, vx, vy } of null. */
  function nieuweRoede(I, p1, p2) {
    var m = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], vi = vakBij(I.vakken, m[0], m[1]);
    if (vi < 0) return null;
    var v = I.vakken[vi];
    if (!v.cellen.some(function (r) { return m[0] >= r[0] && m[0] <= r[2] && m[1] >= r[1] && m[1] <= r[3]; })) return null;
    var c = rompPlek(I.R, v.c[0], v.c[1]);
    return { vak: vi, soort: Math.abs(p2[0] - p1[0]) >= Math.abs(p2[1] - p1[1]) ? 'liggend' : 'staand', vx: c[0], vy: c[1] };
  }

  // ------------------------------------------------------------------ 0.7 wens 14: ventilatierooster over de hele vakbreedte, bovenin het vak
  var ROOSTERPLEKKEN = ['glas', 'kozijn', 'tussendorpel'];
  var ROOSTERNAAM = { glas: 'boven in het glas', kozijn: 'op het kozijn', tussendorpel: 'in de tussendorpel' };
  /** Het vak van een rooster (index), of -1 voor een rooster zonder vak (zoals voor 0.7). */
  function roosterVak(o, I) { return isGetal(o.vx) && isGetal(o.vy) ? vakBij(I.vakken, xVan(I.R, Number(o.vx)), yVan(I.R, Number(o.vy))) : -1; }

  // ------------------------------------------------------------------ 0.7 wens 11-rest: de plattegrond langs elke muur (liggend, staand of schuin), met de buitenzijde
  /** muur = { n: [nx, ny] }: de richting naar buiten in de tekening (y omlaag). Geeft een schone kopie of null. */
  function controleerMuur(m) {
    if (!m || !Array.isArray(m.n)) return null;
    var x = Number(m.n[0]), y = Number(m.n[1]), L = Math.hypot(x, y);
    if (!isFinite(L) || L < 1e-6) return null;
    return { n: [r4(x / L), r4(y / L)] };
  }
  /** De hoeken waar de lange zijde uit volgt (een ellips: zijn kader). */
  function platHoeken(geo) {
    if (geo.soort === 'ellips') return [[geo.c[0] - geo.rx, geo.c[1] - geo.ry], [geo.c[0] + geo.rx, geo.c[1] - geo.ry], [geo.c[0] + geo.rx, geo.c[1] + geo.ry], [geo.c[0] - geo.rx, geo.c[1] + geo.ry]];
    return geo.hoeken;
  }
  /** De richting van de lange zijde (eenheid; naar rechts, of omlaag als hij precies staat). */
  function langeAs(h) {
    var a = [1, 0], bl = -1;
    for (var i = 0; i < h.length; i++) {
      var p = h[i], q = h[(i + 1) % h.length], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
      if (L > bl + EPS) { bl = L; a = [dx / L, dy / L]; }
    }
    if (a[0] < -EPS || (Math.abs(a[0]) <= EPS && a[1] < 0)) a = [-a[0], -a[1]];
    return a;
  }
  /** De buitenzijde zoals een kozijn van voor 0.7 hem had (zonder muur): liggend = naar onder in de tekening, staand = naar rechts. */
  function muurOud(k) { var a = langeAs(platHoeken(geoVan(k))); return Math.abs(a[0]) >= Math.abs(a[1]) ? [0, 1] : [1, 0]; }
  /** Voorstel bij een nieuw kozijn: de buitenzijde wijst van het midden c (van de andere kozijnen op de plattegrond, of van de tekening) af. */
  function standaardMuur(geo, c, reserve) {
    var h = platHoeken(geo), a = langeAs(h), n = [-a[1], a[0]], z = zwaartepunt(h), K = kader(h), tol = Math.max(K[2] - K[0], K[3] - K[1]) * 0.25;
    var d = (z[0] - c[0]) * n[0] + (z[1] - c[1]) * n[1];
    if (Math.abs(d) < tol && reserve) d = (z[0] - reserve[0]) * n[0] + (z[1] - reserve[1]) * n[1];   // op een lijn met de andere kozijnen (dezelfde muur): dan van het midden van de tekening af
    if (d < 0) n = [-n[0], -n[1]];
    return { n: [r4(n[0]) || 0, r4(n[1]) || 0] };
  }
  /** Het assenkruis van een kozijn in de plattegrond: u = de breedte (van links naar rechts, gezien van buiten), n = naar buiten.
      s0..s0+L langs u, t0..t0+D langs n (tekeningeenheden). n wordt haaks op de lange zijde gezet, aan de kant van muur.n. */
  function muurFrame(k) {
    if (!k.muur || !Array.isArray(k.muur.n)) return null;
    var g = geoVan(k), h = platHoeken(g), a = langeAs(h), n0 = [-a[1], a[0]], m = k.muur.n;
    var n = n0[0] * m[0] + n0[1] * m[1] < 0 ? [-n0[0], -n0[1]] : n0, u = [n[1], -n[0]];
    var pts = k.pts && k.pts.length >= 3 ? k.pts : omtrek(g), s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    pts.forEach(function (p) { var s = p[0] * u[0] + p[1] * u[1], t = p[0] * n[0] + p[1] * n[1]; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); });
    return { u: u, n: n, s0: s0, L: Math.max(EPS, s1 - s0), t0: t0, D: Math.max(EPS, t1 - t0) };
  }
  /** Punt in de tekening op (f langs de breedte, g langs de diepte vanaf binnen), beide 0..1. */
  function framePunt(F, f, g) { var s = F.s0 + f * F.L, t = F.t0 + g * F.D; return [F.u[0] * s + F.n[0] * t, F.u[1] * s + F.n[1] * t]; }
  /** Plek van een punt in het assenkruis: [f langs de breedte vanaf links, g langs de diepte vanaf binnen]. */
  function framePlek(F, p) { return [((p[0] * F.u[0] + p[1] * F.u[1]) - F.s0) / F.L, ((p[0] * F.n[0] + p[1] * F.n[1]) - F.t0) / F.D]; }
  /** De indeling zoals de plattegrond hem toont: de TS dwars op de muur, de vakken naast elkaar langs de muur (TO's zie je in een bovenaanzicht niet).
      Zelfde vorm als indeling(), met frame, en per vak uv (de plek voor een vulling). */
  function platIndeling(k) {
    var F = muurFrame(k), geo = geoVan(k), poly = k.pts && k.pts.length >= 3 ? k.pts : omtrek(geo);
    var gx = M.grenzenMet(k, 'x'), lijnenP = [], vs = [];
    gx.slice(1, -1).forEach(function (g) {
      var a = framePunt(F, g.f, 0), b = framePunt(F, g.f, 1);
      lijnenP.push({ id: g.tok, soort: 'TS', o: g.o || {}, x1: a[0], y1: a[1], x2: b[0], y2: b[1], f: g.f, heel: true });
    });
    for (var i = 0; i + 1 < gx.length; i++) {
      var f1 = gx[i].f, f2 = gx[i + 1].f, q = [framePunt(F, f1, 0), framePunt(F, f2, 0), framePunt(F, f2, 1), framePunt(F, f1, 1)];
      vs.push({ cellen: [], kader: kader(q), c: framePunt(F, (f1 + f2) / 2, 0.5), hoeken: q, f1: f1, f2: f2, uv: [r4((f1 + f2) / 2), 0.5], vulling: null });
    }
    var vul = k.onderdelen.filter(function (o) { return o.soort === 'Vulling'; }).map(function (o) {
      var u = isGetal(o.vx) ? Number(o.vx) : 0.5, vi = platVak({ vakken: vs }, u);
      return { o: o, x: 0, y: 0, vak: vi };
    });
    vs.forEach(function (v, j) { var w = vul.filter(function (x) { return x.vak === j; }); v.vulling = w.length ? w[w.length - 1].o : null; });
    return { geo: geo, poly: poly, R: rompVak(romp(geo)), lijnen: lijnenP, vakken: vs, vullingen: vul, frame: F };
  }
  /** Het vak (index) op plek f langs de breedte. */
  function platVak(I, f) { var vs = I.vakken; for (var i = 0; i < vs.length; i++) if (f <= vs[i].f2 + 1e-9) return i; return vs.length - 1; }
  /** Een lijn in de plattegrond: altijd een TS (dwars op de muur), op de plek langs de breedte van het midden van de lijn. Geeft { soort, f, begin, eind } of null. */
  function platLijn(I, p1, p2) {
    var F = I.frame, a = framePlek(F, p1), b = framePlek(F, p2), f = (a[0] + b[0]) / 2;
    if (f < -0.05 || f > 1.05) return null;
    [0.5, 1 / 3, 2 / 3, 0.25, 0.75].some(function (m) { if (Math.abs(f - m) < 0.015) { f = m; return true; } return false; });
    f = Math.max(0.03, Math.min(0.97, f));
    return { soort: 'TS', f: Math.round(f * 10000) / 10000, begin: '', eind: '' };
  }
  /** De echte maat van een kozijn in de plattegrond: [breedte, diepte] in mm langs de muur (of null zonder schaal of zonder muur). */
  function platMaat(t, k) {
    var s = t && t.schaal, F = muurFrame(k);
    if (!s || !(s.x > 0) || !(s.y > 0) || !F) return null;
    return [Math.round(F.L * Math.hypot(F.u[0] * s.x, F.u[1] * s.y)), Math.round(F.D * Math.hypot(F.n[0] * s.x, F.n[1] * s.y))];
  }

  // ------------------------------------------------------------------ 1.2.3 (wens 73): Vorm opnieuw tekenen: een getekende omtrek herkennen en netjes maken
  /** Snijpunt van de stukken a-b en c-d, of null. */
  function snijStuk(a, b, c, d) {
    var r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) return null;
    var t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * r[0], a[1] + t * r[1], t] : null;
  }
  /** Douglas-Peucker op een open lijn: de indexen die blijven. */
  function dpIdx(p, i, j, tol, uit) {
    var a = p[i], b = p[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, best = -1, bd = tol;
    for (var k = i + 1; k < j; k++) {
      var d = Math.abs((b[0] - a[0]) * (a[1] - p[k][1]) - (a[0] - p[k][0]) * (b[1] - a[1])) / L;
      if (d > bd) { bd = d; best = k; }
    }
    if (best < 0) return;
    dpIdx(p, i, best, tol, uit); uit.push(best); dpIdx(p, best, j, tol, uit);
  }
  /** De pijl (naar buiten positief) van de punten tussen a en b, gezien van het midden c van de vorm. */
  function pijlVan(pts, a, b, c) {
    var L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (n[0] * (m[0] - c[0]) + n[1] * (m[1] - c[1]) < 0) n = [-n[0], -n[1]];
    var best = 0;
    pts.forEach(function (p) {
      var t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L);
      if (t < 0.2 || t > 0.8) return;
      var d = (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
      if (Math.abs(d) > Math.abs(best)) best = d;
    });
    return best;
  }
  /** Een met de vinger getekende omtrek (punten, y omlaag) herkennen: sluiten (kruisend of dicht bij elkaar), vereenvoudigen tot rechte stukken,
      liggend/staand vastklikken (binnen 10 graden; de zijkanten van een boog binnen 20), hoeken samenvoegen, een vloeiend stuk = boog (symmetrisch),
      op de randen van het oude kader vastklikken. opt: { oud: [x1, y1, x2, y2] } (het bestaande kozijn, in dezelfde maat).
      Geeft { hoeken, bogen } (zoals geo) of { fout: tekst }. */
  function herkenVorm(ruw, opt) {
    opt = opt || {};
    var p = [];
    (ruw || []).forEach(function (q) { var x = Number(q[0]), y = Number(q[1]); if (!isFinite(x) || !isFinite(y)) return; var l = p[p.length - 1]; if (!l || Math.hypot(x - l[0], y - l[1]) > 1e-6) p.push([x, y]); });
    if (p.length < 6) return { fout: 'Teken de hele omtrek van het kozijn.' };
    var K = kader(p), S = Math.hypot(K[2] - K[0], K[3] - K[1]);
    if (S <= 0) return { fout: 'Teken de hele omtrek van het kozijn.' };
    // 1. sluiten: een kruising van het eind met het begin (uitstekende einden eraf), anders begin en eind dicht bij elkaar
    var n = p.length, ring = null, i, j;
    for (j = n - 2; j > n * 0.75 && !ring; j--) for (i = 0; i < n * 0.25 && i < j - 2 && !ring; i++) {   // alleen het begin tegen het eind (geen lusjes onderweg)
      var x = snijStuk(p[i], p[i + 1], p[j], p[j + 1]);
      if (x) ring = [[x[0], x[1]]].concat(p.slice(i + 1, j + 1));
    }
    if (!ring) {
      if (Math.hypot(p[0][0] - p[n - 1][0], p[0][1] - p[n - 1][1]) > 0.25 * S) return { fout: 'De omtrek is niet rond: laat het eind bij het begin uitkomen.' };
      // 1.2.4: het eind schiet langs het begin zonder te kruisen (een staartje naast de hoek): knippen waar begin en eind het dichtst bij elkaar komen
      var bi = 0, bj = n - 1, bd = Math.hypot(p[0][0] - p[n - 1][0], p[0][1] - p[n - 1][1]);
      for (j = n - 1; j > n * 0.75; j--) for (i = 0; i < n * 0.25 && i < j - 2; i++) { var dd = Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]); if (dd < bd - 1e-9) { bd = dd; bi = i; bj = j; } }
      ring = p.slice(bi, bj + 1);
    }
    if (ring.length < 5) return { fout: 'Teken de hele omtrek van het kozijn.' };
    K = kader(ring); S = Math.hypot(K[2] - K[0], K[3] - K[1]);
    var c = [(K[0] + K[2]) / 2, (K[1] + K[3]) / 2];
    // 2. vereenvoudigen: begin bij het punt het verst van het midden (een hoek), Douglas-Peucker met 3,5 % van de diagonaal
    var st = 0, sd = -1;
    ring.forEach(function (q, k) { var d = Math.hypot(q[0] - c[0], q[1] - c[1]); if (d > sd) { sd = d; st = k; } });
    var r2 = ring.slice(st).concat(ring.slice(0, st)); r2.push(r2[0]);
    var ver = 0, vd = -1; r2.forEach(function (q, k) { var d = Math.hypot(q[0] - r2[0][0], q[1] - r2[0][1]); if (d > vd) { vd = d; ver = k; } });   // een gesloten lijn: in twee helften
    var idx = [0]; dpIdx(r2, 0, ver, 0.035 * S, idx); idx.push(ver); dpIdx(r2, ver, r2.length - 1, 0.035 * S, idx); idx.push(r2.length - 1);
    var hk = idx.slice(0, -1).map(function (k) { return { i: k, p: r2[k] }; });
    if (hk.length < 3) return { fout: 'Teken de hele omtrek van het kozijn.' };
    // 3. de draai bij elke hoek: vanaf 65 graden een echte hoek; een reeks kleinere draaien dezelfde kant op = een vloeiend stuk (boog) tussen de eerste en de laatste;
    //    een losse kleine knik = wiebel (eruit)
    function draai(a, b, d) { var u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - b[0], d[1] - b[1]]; return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180 / Math.PI; }
    var m = hk.length, dr = hk.map(function (q, k) { return draai(hk[(k - 1 + m) % m].p, q.p, hk[(k + 1) % m].p); });
    var hoek = dr.map(function (d) { return Math.abs(d) >= 65; });
    if (!hoek.some(function (x) { return x; })) return { fout: 'Geen hoeken herkend. Rond of ovaal: teken met Rond kozijn in de gevel.' };
    var start = hoek.indexOf(true), knopen = [];   // knopen: { k (index in hk), boogNaar (de rand naar de volgende knoop is een boog) }
    for (var s2 = 0; s2 < m; s2++) {
      var k0 = (start + s2) % m;
      if (hoek[k0]) { knopen.push({ k: k0 }); continue; }
      var run = [k0];   // de reeks kleine draaien vanaf hier
      while (s2 + 1 < m && !hoek[(start + s2 + 1) % m] && Math.sign(dr[(start + s2 + 1) % m]) === Math.sign(dr[k0])) { s2++; run.push((start + s2) % m); }
      var som = run.reduce(function (a2, x) { return a2 + dr[x]; }, 0);
      if (run.length >= 2 && Math.abs(som) >= 35) { knopen.push({ k: run[0], boogNaar: true }); knopen.push({ k: run[run.length - 1] }); }
      else if (run.length === 1 && Math.abs(som) >= 25) knopen.push({ k: run[0] });
    }
    var randen = knopen.map(function (kn, t) {
      var kn2 = knopen[(t + 1) % knopen.length], a = hk[kn.k], b = hk[kn2.k], van = a.i, tot = b.i > a.i ? b.i : b.i + r2.length - 1, punten = [];
      for (var z = van; z <= tot; z++) punten.push(r2[z % (r2.length - 1)]);
      var L = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]), pl = kn.boogNaar ? pijlVan(punten, a.p, b.p, c) : 0;
      if (Math.abs(pl) > 0.5 * L) pl = 0.5 * L * Math.sign(pl);   // hooguit een rondboog (een halve cirkel); hoger zou buiten de stijlen uitsteken
      return { p: [a.p[0], a.p[1]], q: b.p, pijl: kn.boogNaar && Math.abs(pl) > 0.08 * L ? pl : 0 };
    });
    var l = randen.map(function (rd) { return { p: [rd.p[0], rd.p[1]], b: rd.pijl }; });
    // 5. liggend en staand vastklikken (een boog: zijn koorde, tot 12 graden); de zijkanten naast een boog ruimer (20 graden), anders 12
    function vastklikken() {
      var nb = l.length;
      for (var ronde = 0; ronde < 3; ronde++) for (var e = 0; e < nb; e++) {
        var a = l[e].p, b = l[(e + 1) % nb].p, g = ((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI % 180) + 180) % 180, naastBoog = l[(e - 1 + nb) % nb].b || l[(e + 1) % nb].b;
        var tolH = 12, tolV = naastBoog ? 20 : 12;
        if (g <= tolH || g >= 180 - tolH) { var y = (a[1] + b[1]) / 2; a[1] = y; b[1] = y; }
        else if (Math.abs(g - 90) <= tolV) { var xx = (a[0] + b[0]) / 2; a[0] = xx; b[0] = xx; }
      }
    }
    vastklikken();
    // 6. op het oude kader vastklikken (binnen 5 % van de diagonaal)
    if (opt.oud) {
      var O = opt.oud, tk = 0.05 * S;
      l.forEach(function (x) {
        [O[0], O[2]].forEach(function (w) { if (Math.abs(x.p[0] - w) <= tk) x.p[0] = w; });
        [O[1], O[3]].forEach(function (w) { if (Math.abs(x.p[1] - w) <= tk) x.p[1] = w; });
      });
    }
    // 7. hoeken samenvoegen: korte randen en punten op een rechte lijn eruit (een boog blijft); daarna nog een keer vastklikken
    var weer = true;
    while (weer && l.length > 3) {
      weer = false;
      for (var w = 0; w < l.length; w++) {
        var N = l.length, A = l[(w - 1 + N) % N], B = l[w], C = l[(w + 1) % N];
        if (Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1]) <= 0.04 * S && !A.b) { A.b = B.b; l.splice(w, 1); weer = true; break; }
        var kr = (B.p[0] - A.p[0]) * (C.p[1] - A.p[1]) - (B.p[1] - A.p[1]) * (C.p[0] - A.p[0]), LL = Math.hypot(C.p[0] - A.p[0], C.p[1] - A.p[1]) || 1;
        if (!A.b && !B.b && Math.abs(kr) / LL <= 0.02 * S) { l.splice(w, 1); weer = true; break; }
      }
    }
    if (l.length < 3) return { fout: 'Teken de hele omtrek van het kozijn.' };
    vastklikken();
    // 1.2.4: nooit een platte vorm (alle hoeken op een lijn, of dubbele hoeken): dan een melding
    var opp = 0; l.forEach(function (x, k) { var q = l[(k + 1) % l.length].p; opp += x.p[0] * q[1] - q[0] * x.p[1]; });
    var Kl = kader(l.map(function (x) { return x.p; }));
    if (Math.abs(opp) / 2 < 0.1 * (K[2] - K[0]) * (K[3] - K[1]) || Kl[2] - Kl[0] < 0.05 * S || Kl[3] - Kl[1] < 0.05 * S) return { fout: 'De vorm is niet herkend: teken de omtrek wat groter, in een keer rond.' };
    var bo = {};
    l.forEach(function (x, k) { if (!x.b) return; var q = l[(k + 1) % l.length].p, c2 = Math.hypot(q[0] - x.p[0], q[1] - x.p[1]); bo[k] = Math.max(-c2 / 2, Math.min(c2 / 2, x.b)); });   // hooguit een rondboog
    return { hoeken: l.map(function (x) { return [x.p[0], x.p[1]]; }), bogen: bo };
  }
  window.Vorm = {
    ROEDESOORTEN: ROEDESOORTEN, MAX_ROEDEN: MAX_ROEDEN, telRoeden: telRoeden, roedenVan: roedenVan, roedePlekken: roedePlekken, roedeLijnen: roedeLijnen, nieuweRoede: nieuweRoede,
    ROOSTERPLEKKEN: ROOSTERPLEKKEN, ROOSTERNAAM: ROOSTERNAAM, roosterVak: roosterVak,
    controleerMuur: controleerMuur, langeAs: langeAs, muurOud: muurOud, standaardMuur: standaardMuur, muurFrame: muurFrame, framePunt: framePunt, framePlek: framePlek,
    platIndeling: platIndeling, platVak: platVak, platLijn: platLijn, platMaat: platMaat,
    draaitKeuze: draaitKeuze, spiegelNaam: spiegelNaam, spiegelGeo: spiegelGeo, spiegelOnderdeel: spiegelOnderdeel, spiegelKozijn: spiegelKozijn, zijde: zijde,
    buitenNormaal: buitenNormaal, randRichting: randRichting, opschonen: opschonen, stretchGeheel: stretchGeheel, stretchDeel: stretchDeel, randStukken: randStukken, snap: snap,
    herrekenPlekken: herrekenPlekken, aanzichtVan: aanzichtVan, controleerAanzicht: controleerAanzicht, kruismaten: kruismaten,
    VULLINGEN: VULLINGEN, VULKORT: VULKORT, VULGROEPEN: VULGROEPEN, vulGroep: vulGroep, hoekPlekken: hoekPlekken, hoekSnap: hoekSnap,
    kader: kader, inVeelhoek: inVeelhoek, snijV: snijV, snijU: snijU, isRechthoek: isRechthoek, normaal: normaal,
    boogPunten: boogPunten, omtrek: omtrek, vormNaam: vormNaam, romp: romp, rompVak: rompVak, geoVan: geoVan, bovenBoog: bovenBoog, verschuif: verschuif, controleerGeo: controleerGeo,
    xVan: xVan, yVan: yVan, lijnen: lijnen, vakken: vakken, vakBij: vakBij, nieuweLijn: nieuweLijn, vulTeken: vulTeken, indeling: indeling, rompPlek: rompPlek,
    kolomVolgorde: kolomVolgorde, merkNummer: merkNummer, ky: ky, echteMaat: echteMaat, nieuweSchaal: nieuweSchaal, herkenVorm: herkenVorm
  };
})();
