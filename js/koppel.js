/* Inmeten 0.8 - gevels en plattegronden koppelen, het xyz-model en de 3D-projectie: rekenwerk zonder scherm (gebruikt door opslag.js, opmeting.js, app.js en de toets).

   Het idee: in de plattegrond trek je per gevel een lijn langs die gevel, van links naar rechts zoals je er van buiten voor staat.
   In de gevel trek je een liggende lijn tussen dezelfde twee punten. Die twee lijnen hebben hetzelfde koppelnummer.
   Daarmee weet de app waar de gevel staat, welke kant buiten is, hoe breed hij is en op welke hoogte de lijn ligt; elk kozijn krijgt een plek in x, y en z.

   Gegevens (in de tekening, register 'kp', met een eigen versie zoals 'vv' bij een kozijn; v, n, t en hist zijn velden van de opslag):
   - gevel:       kp = { nr: '5', lijnen: [{ nr: '5', p1: [u, v], p2: [u, v], hoogte: 0 }], peil0: v }   p1 links (kleinste u), liggend (p1.v = p2.v), hoogte = peil in mm
                  1.1 (wens 46): peil0 = de hoogte (v in de tekening) van de peil-0-lijn van die gevel; als hij er is, gaan de z van de gevel en zijn kozijnen daarvan uit (de hoogte van de koppellijn volgt eruit)
   - plattegrond: kp = { lijnen: [{ nr: '5', punten: [[x, y], ...] }], nulpunt: [x, y] of null }  volgorde = van links naar rechts gezien van buiten
   Assen van het model: x naar rechts, y diep (naar boven in de plattegrond), z omhoog; mm; nulpunt = (0, 0, 0). De tekening heeft y omlaag. */
'use strict';
(function () {
  var RE_NR = /^[A-Za-z0-9][A-Za-z0-9\-_.]{0,11}$/;
  var MAX_LIJNEN = 40, MAX_PUNTEN = 60, GRENS_PCT = 2;
  var EPS = 1e-9;

  function Fout(tekst) { var e = new Error(tekst); e.status = 400; e.gebruiker = true; return e; }
  function V() { return window.Vorm; }
  function O() { return window.Opmeting; }
  function kloon(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function rond(x, n) { var f = Math.pow(10, n || 0); return Math.round(x * f) / f; }
  function mm(x) { return Math.round(x); }
  function meter(x) { return (x / 1000).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function nrVan(s) { s = String(s === undefined || s === null ? '' : s).trim(); return RE_NR.test(s) ? s : ''; }
  function isNr(s) { return RE_NR.test(String(s || '')); }

  // ------------------------------------------------------------------ nakijken (uit het scherm: streng, met een melding; uit een bestand: wat niet klopt gaat eruit)
  function punt(p, w, h) {
    if (!Array.isArray(p) || p.length < 2) return null;
    var x = Number(p[0]), y = Number(p[1]);
    if (!isFinite(x) || !isFinite(y)) return null;
    w = w > 0 ? w : 1e6; h = h > 0 ? h : 1e6;
    return [rond(Math.max(-w, Math.min(2 * w, x)), 2), rond(Math.max(-h, Math.min(2 * h, y)), 2)];
  }
  /** De koppeling van een tekening nakijken. gebruik: 'gevel' of 'plattegrond'. streng = uit het scherm (fout = melding), anders stil overslaan. Geeft een schone kp (zonder versievelden). */
  function controleerKp(kp, gebruik, w, h, streng) {
    function mis(tekst) { if (streng) throw Fout(tekst); return null; }
    if (!kp || typeof kp !== 'object') return null;
    var plat = gebruik === 'plattegrond', r = { nr: '', lijnen: [], nulpunt: null }, gezien = {};
    if (!plat && kp.nr !== undefined && kp.nr !== null && String(kp.nr).trim() !== '') {
      r.nr = nrVan(kp.nr);
      if (!r.nr) mis('Een koppelnummer is kort: letters en cijfers (hooguit 12 tekens), bv. 5 of 5a.');
    }
    (Array.isArray(kp.lijnen) ? kp.lijnen : []).slice(0, MAX_LIJNEN + (streng ? 1 : 0)).forEach(function (l) {
      if (!l || typeof l !== 'object') return;
      if (r.lijnen.length >= MAX_LIJNEN) { mis('Hooguit ' + MAX_LIJNEN + ' koppellijnen per tekening.'); return; }
      var nr = nrVan(l.nr);
      if (!nr) { mis('Geef de koppellijn een nummer: letters en cijfers (hooguit 12 tekens), bv. 5 of 5a.'); return; }
      if (gezien[nr.toLowerCase()]) { mis('Koppelnummer ' + nr + ' staat al op deze tekening: een nummer hoort bij een lijn.'); return; }
      if (plat) {
        var pts = [];
        (Array.isArray(l.punten) ? l.punten : []).slice(0, MAX_PUNTEN).forEach(function (p) {
          var q = punt(p, w, h);
          if (q && (!pts.length || Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1]) > 1e-6)) pts.push(q);
        });
        if (pts.length < 2) { mis('Een koppellijn in de plattegrond heeft minstens twee punten.'); return; }
        gezien[nr.toLowerCase()] = 1;
        r.lijnen.push({ nr: nr, punten: pts });
      } else {
        var a = punt(l.p1, w, h), b = punt(l.p2, w, h);
        if (!a || !b || Math.abs(b[0] - a[0]) < 1e-6) { mis('De koppellijn in de gevel is te kort: klik twee punten naast elkaar.'); return; }
        var v = a[1];   // liggend: de hoogte van het eerste punt (de eerste klik) geldt voor de hele lijn
        if (b[0] < a[0]) { var c = a; a = b; b = c; }
        var hg = l.hoogte === undefined || l.hoogte === null || l.hoogte === '' ? 0 : Number(String(l.hoogte).replace(',', '.'));
        if (!isFinite(hg) || Math.abs(hg) > 100000) { mis('Het peil van de lijn is een getal in mm (bv. 0, of -600 voor de onderkant van een kelder).'); return; }
        gezien[nr.toLowerCase()] = 1;
        r.lijnen.push({ nr: nr, p1: [a[0], v], p2: [b[0], v], hoogte: Math.round(hg) });
      }
    });
    if (plat && kp.nulpunt) { r.nulpunt = punt(kp.nulpunt, w, h); if (!r.nulpunt && streng) mis('Het nulpunt klopt niet.'); }
    if (plat && kp.laag) {   // 0.9: de bouwlaag van een plattegrond: naam en peil in mm
      var lg = controleerLaag(kp.laag);
      if (lg) r.laag = lg; else mis('Een laag heeft een naam (hooguit 40 tekens) en een peil in mm (een heel getal, bv. 0 of 3000).');
    }
    if (kp.schaalVan && isNr(kp.schaalVan) && !plat) r.schaalVan = String(kp.schaalVan);   // de schaal van deze gevel kwam uit deze koppeling
    if (!plat && kp.peil0 !== undefined && kp.peil0 !== null && kp.peil0 !== '') {   // 1.1 (wens 46): de peil-0-lijn van een gevel (v in de tekening)
      var p0 = Number(kp.peil0), hh = h > 0 ? h : 1e6;
      if (isFinite(p0) && p0 >= -hh && p0 <= 2 * hh) r.peil0 = rond(p0, 2); else mis('De peil-0-lijn klopt niet: geen hoogte in de tekening of buiten de tekening.');
    }
    if (!plat && kp.vlak !== undefined && kp.vlak !== null) {   // 1.2.7 (wens 63): het vlak van de gevel, vier hoeken (linksboven, rechtsboven, rechtsonder, linksonder)
      var vq = Array.isArray(kp.vlak) && kp.vlak.length === 4 ? kp.vlak.map(function (p) { return punt(p, w, h); }) : null;
      if (vq && vq.every(Boolean) && vlakGoed(vq)) r.vlak = vq; else mis('Het vlak heeft vier hoeken die samen een gewone vierhoek maken (niet gekruist of ingedeukt).');
    }
    if (!plat) delete r.nulpunt;
    return r;
  }
  /** Leeg = geen nummer, geen lijnen, geen nulpunt en geen laag. */
  function leeg(kp) { return !kp || (!kp.nr && !(kp.lijnen || []).length && !kp.nulpunt && !kp.laag && !(kp.peil0 !== undefined && kp.peil0 !== null) && !kp.vlak); }
  /** 0.9: een laag nakijken: { naam, peil } of null. */
  function controleerLaag(x) {
    if (!x || typeof x !== 'object') return null;
    var naam = String(x.naam === undefined || x.naam === null ? '' : x.naam).replace(/[\u0000-\u001f]/g, ' ').trim();
    var pt = String(x.peil === undefined || x.peil === null ? '0' : x.peil).replace(/\s/g, '').replace(',', '.'), peil = Number(pt);
    if (!naam || naam.length > 40 || pt === '' || !isFinite(peil) || Math.abs(peil) > 200000) return null;
    return { naam: naam, peil: Math.round(peil) };
  }
  /** 0.9: de laag van een tekening (alleen een plattegrond), of null. */
  function laagVan(t) { return t && t.gebruik === 'plattegrond' && t.kp && t.kp.laag ? t.kp.laag : null; }
  /** 0.9: het peil (mm) van de vloer van een plattegrond: het peil van zijn laag, anders 0. */
  function peilVan(t) { var l = laagVan(t); return l ? Number(l.peil) || 0 : 0; }
  /** 0.9: de lagen van een project, op peil gesorteerd: [{ naam, peil, tid, lo, hi }]; hi = het peil van de volgende laag (de bovenste: Infinity). */
  function lagen(tekeningen) {
    var l = (tekeningen || []).filter(function (t) { return t && !t.weg && laagVan(t); }).map(function (t) { return { naam: t.kp.laag.naam, peil: Number(t.kp.laag.peil) || 0, tid: t.id }; });
    l.sort(function (a, b) { return a.peil - b.peil || (a.naam < b.naam ? -1 : a.naam > b.naam ? 1 : 0); });
    l.forEach(function (x, i) { x.lo = x.peil; var j = i + 1; while (j < l.length && l[j].peil === x.peil) j++; x.hi = j < l.length ? l[j].peil : Infinity; });
    return l;
  }
  /** 0.9: de hoogte van een kozijn uit een plattegrond zolang er geen hoogte gemeten is (ontwerp 0.9, keuze 4). */
  var HOOGTE_PLAT = 2100;

  // ------------------------------------------------------------------ welk kozijn bij welke lijn
  /** De koppellijn van een gevel waar het midden van het kozijn boven of onder ligt; ligt het ernaast, dan de dichtstbijzijnde. Geeft de lijn of null. */
  function lijnVanKozijn(k, lijnen) {
    if (!lijnen || !lijnen.length) return null;
    var K = V().romp(V().geoVan(k)), m = (K[0] + K[2]) / 2, beste = null, bd = Infinity;
    lijnen.forEach(function (l) {
      var a = Math.min(l.p1[0], l.p2[0]), b = Math.max(l.p1[0], l.p2[0]), d = m < a ? a - m : m > b ? m - b : 0;
      if (d < bd - 1e-9) { bd = d; beste = l; }
    });
    return beste;
  }
  /** Het koppelnummer van een kozijn (gevel met koppellijnen), of null. t = de tekening met kp. */
  function nrVanKozijn(k, t) {
    if (!t || t.gebruik === 'plattegrond' || !t.kp) return null;
    var l = lijnVanKozijn(k, t.kp.lijnen);
    return l ? l.nr : null;
  }

  // ------------------------------------------------------------------ meetkunde langs een lijn (in mm)
  function lengteVan(pts, sx, sy) {
    var L = 0;
    for (var i = 1; i < pts.length; i++) L += Math.hypot((pts[i][0] - pts[i - 1][0]) * (sx || 1), (pts[i][1] - pts[i - 1][1]) * (sy || 1));
    return L;
  }
  /** Een lijn (punten in mm, x/y) klaar voor rekenen: cumulatieve lengte per punt. */
  function polylijn(pts) {
    var cum = [0];
    for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts: pts, cum: cum, L: cum[cum.length - 1] };
  }
  /** Het punt op afstand s langs de lijn (voorbij de uiteinden: in het verlengde), met de richting r en de buitenrichting (haaks, rechts van de looprichting). */
  function opLijn(P, s) {
    var n = P.pts.length, i = 0;
    while (i < n - 2 && s > P.cum[i + 1]) i++;
    var A = P.pts[i], B = P.pts[i + 1], len = P.cum[i + 1] - P.cum[i] || EPS, t = (s - P.cum[i]) / len;
    var r = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
    return { p: [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])], r: r, buiten: [r[1], -r[0]], deel: i };
  }
  /** Het dichtstbijzijnde punt op de lijn: de afstand s langs de lijn (het eerste en laatste stuk lopen door in het verlengde). */
  function sOpLijn(P, q) {
    var beste = null, n = P.pts.length;
    for (var i = 0; i < n - 1; i++) {
      var A = P.pts[i], B = P.pts[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || EPS;
      var t = ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / L2;
      if (i > 0) t = Math.max(0, t);
      if (i < n - 2) t = Math.min(1, t);
      var d = Math.hypot(q[0] - A[0] - t * dx, q[1] - A[1] - t * dy);
      if (!beste || d < beste.d - 1e-9) beste = { d: d, s: P.cum[i] + t * Math.sqrt(L2) };
    }
    return beste ? beste.s : 0;
  }
  /** Een punt (u, v) op de gevel naar x, y, z bij koppeling P. */
  function naarXyz(P, u, v) {
    var a = (u - P.u0) / P.du, q = opLijn(P, a * P.L);
    return [q.p[0], q.p[1], P.peil + (P.v0 - v) * P.sy];
  }
  /** Terug: een punt x, y, z naar (u, v) op de gevel. */
  function naarGevel(P, xyz) {
    var s = sOpLijn(P, xyz);
    return [P.u0 + s / P.L * P.du, P.v0 - (xyz[2] - P.peil) / P.sy];
  }

  // ------------------------------------------------------------------ de koppelingen van een project
  function tekNaam(t) { return t ? t.naam : '?'; }
  /** Alle koppellijnen op een rij, met de meldingen (dubbel, ongepaard). tekeningen = zoals de opslag ze geeft (met kp, gebruik, schaal). */
  function verzamel(tekeningen) {
    var plat = {}, gev = {}, nrs = {}, volg = [], meldingen = [];
    tekeningen.forEach(function (t) {
      if (!t || !t.kp || t.weg) return;
      var p = t.gebruik === 'plattegrond';
      (t.kp.lijnen || []).forEach(function (l) {
        var key = l.nr.toLowerCase(), lijst = p ? plat : gev;
        (lijst[key] = lijst[key] || []).push({ t: t, l: l });
        if (!nrs[key]) { nrs[key] = l.nr; volg.push(key); }
      });
      if (!p && t.kp.nr) { var kk = t.kp.nr.toLowerCase(); if (!nrs[kk]) { nrs[kk] = t.kp.nr; volg.push(kk); } }
    });
    var gevelNr = {};
    tekeningen.forEach(function (t) { if (t && t.kp && t.kp.nr && t.gebruik !== 'plattegrond' && !t.weg) (gevelNr[t.kp.nr.toLowerCase()] = gevelNr[t.kp.nr.toLowerCase()] || []).push(t); });
    var paren = [];
    volg.forEach(function (key) {
      var nr = nrs[key], a = plat[key] || [], b = gev[key] || [], gt = gevelNr[key] || [];
      if (a.length > 1) meldingen.push({ soort: 'dubbel', nr: nr, tekst: 'Koppelnummer ' + nr + ' staat ' + a.length + ' keer in een plattegrond (' + a.map(function (x) { return tekNaam(x.t); }).join(', ') + '): een nummer hoort bij een lijn. De eerste telt.' });
      if (b.length > 1) meldingen.push({ soort: 'dubbel', nr: nr, tekst: 'Koppelnummer ' + nr + ' staat in ' + b.length + ' gevels (' + b.map(function (x) { return tekNaam(x.t); }).join(', ') + '): een nummer hoort bij een lijn. De eerste telt.' });
      if (gt.length > 1) meldingen.push({ soort: 'dubbel', nr: nr, tekst: 'Koppelnummer ' + nr + ' is gegeven aan ' + gt.length + ' gevels (' + gt.map(tekNaam).join(', ') + '). Geef elke gevel een eigen nummer.' });
      if (a.length && !b.length) meldingen.push({ soort: 'ongepaard', nr: nr, tekst: 'Koppelnummer ' + nr + ': wel een lijn in de plattegrond, nog geen liggende lijn in een gevel' + (gt.length ? ' (trek hem in ' + tekNaam(gt[0]) + ')' : '') + '.' });
      else if (b.length && !a.length) meldingen.push({ soort: 'ongepaard', nr: nr, tekst: 'Koppelnummer ' + nr + ': wel een lijn in ' + tekNaam(b[0].t) + ', nog geen lijn in de plattegrond.' });
      else if (!a.length && !b.length && gt.length) meldingen.push({ soort: 'ongepaard', nr: nr, tekst: 'Gevel ' + tekNaam(gt[0]) + ' heeft koppelnummer ' + nr + ', maar nog geen koppellijn (niet in de gevel en niet in de plattegrond).' });
      if (a.length && b.length) paren.push({ nr: nr, plat: a[0], gevel: b[0] });
    });
    return { paren: paren, meldingen: meldingen, plat: plat, gevel: gev };
  }
  /** Mm per eenheid (liggend, staand) van een eigen schaal, of null. */
  function eigenSchaal(t) { var s = t && t.schaal; return s && s.x > 0 && s.y > 0 && !(t.kp && t.kp.schaalVan) ? s : null; }

  /** Het hele model van een project. z = { tekeningen, kozijnen } zoals de opslag ze geeft. Geeft { model (of null), meldingen: [tekst], controles: [...] }. */
  function bereken(z) {
    var tekeningen = (z && z.tekeningen) || [], kozijnen = (z && z.kozijnen) || [];
    var v = verzamel(tekeningen), meldingen = v.meldingen.map(function (m) { return m.tekst; }), controles = [];
    if (!v.paren.length) return { model: null, meldingen: meldingen, controles: controles, paren: [] };
    // de plattegrond met het nulpunt, anders die met de eerste koppellijn
    var nulTek = tekeningen.filter(function (t) { return t && !t.weg && t.gebruik === 'plattegrond' && t.kp && t.kp.nulpunt; })[0], n0, eigenNul = !!nulTek;
    if (nulTek) n0 = nulTek.kp.nulpunt;
    else {
      var eerste = null;
      tekeningen.some(function (t) {
        if (!t || t.weg || t.gebruik !== 'plattegrond' || !t.kp) return false;
        return (t.kp.lijnen || []).some(function (l) { if (v.paren.some(function (p) { return p.plat.l === l; })) { eerste = { t: t, l: l }; return true; } return false; });
      });
      nulTek = eerste.t; n0 = eerste.l.punten[0];
    }
    // de schaal van elke plattegrond: eigen, anders uit een koppeling met een gevel die wel een eigen schaal heeft
    var platSchaal = {};
    function schaalPlat(t) {
      if (platSchaal[t.id] !== undefined) return platSchaal[t.id];
      var s = t.schaal && t.schaal.x > 0 && t.schaal.y > 0 ? { x: t.schaal.x, y: t.schaal.y, bron: 'eigen' } : null;
      if (!s) v.paren.some(function (p) {
        var gs = eigenSchaal(p.gevel.t);
        if (p.plat.t !== t || !gs) return false;
        var Lu = lengteVan(p.plat.l.punten, 1, 1), Lg = Math.abs(p.gevel.l.p2[0] - p.gevel.l.p1[0]) * gs.x;
        if (Lu > EPS) { s = { x: Lg / Lu, y: Lg / Lu, bron: 'koppeling ' + p.nr }; return true; }
        return false;
      });
      platSchaal[t.id] = s;
      return s;
    }
    var gevels = [], referenties = [{ naam: 'nulpunt', x: 0, y: 0, z: 0 }], perNr = {};
    v.paren.forEach(function (p) {
      var tp = p.plat.t, tg = p.gevel.t, lp = p.plat.l, lg = p.gevel.l, sp = schaalPlat(tp);
      if (!sp) { meldingen.push('Koppeling ' + p.nr + ': ' + tekNaam(tp) + ' en ' + tekNaam(tg) + ' hebben geen schaal. Schaal de plattegrond (of de gevel) eerst.'); return; }
      var pts = lp.punten.map(function (q) { return [(q[0] - n0[0]) * sp.x, (n0[1] - q[1]) * sp.y]; });
      var P = polylijn(pts);
      if (P.L < EPS) return;
      P.nr = p.nr; P.tp = tp; P.tg = tg; P.lp = lp; P.lg = lg;
      P.u0 = lg.p1[0]; P.du = lg.p2[0] - lg.p1[0]; P.v0 = lg.p1[1]; P.peil = Number(lg.hoogte) || 0;
      var gs = eigenSchaal(tg), c = { nr: p.nr, gevel: tekNaam(tg), plattegrond: tekNaam(tp), plattegrond_mm: mm(P.L), gevel_mm: null, verschil_pct: null, waarschuwing: false, tekst: '' };
      if (gs) {
        P.sy = gs.y; P.schaalBron = 'eigen';
        var Lg = Math.abs(P.du) * gs.x, pct = Math.abs(Lg - P.L) / P.L * 100;
        c.gevel_mm = mm(Lg); c.verschil_pct = rond(pct, 1);
        c.waarschuwing = sp.bron === 'eigen' && pct > GRENS_PCT;
        c.tekst = sp.bron === 'eigen' ? 'Koppeling ' + p.nr + ': plattegrond ' + meter(P.L) + ' m, gevel ' + meter(Lg) + ' m: verschil ' + rond(pct, pct < 10 ? 1 : 0).toLocaleString('nl-NL') + ' %' + (c.waarschuwing ? ' (meer dan ' + GRENS_PCT + ' %: kijk de schaal of de lijnen na)' : '')
          : 'Koppeling ' + p.nr + ': de plattegrond kreeg zijn schaal uit de gevel (' + meter(P.L) + ' m).';
      } else {
        P.sy = P.L / Math.abs(P.du) * (tg.schaal && tg.schaal.x > 0 && tg.schaal.y > 0 ? tg.schaal.y / tg.schaal.x : 1);
        P.schaalBron = 'koppeling';
        c.tekst = 'Koppeling ' + p.nr + ': ' + tekNaam(tg) + ' krijgt zijn schaal uit de koppeling (' + meter(P.L) + ' m, 1 eenheid = ' + rond(P.L / Math.abs(P.du), 3).toLocaleString('nl-NL') + ' mm).';
      }
      if (sp.bron !== 'eigen') c.tekst += ' ' + tekNaam(tp) + ': schaal uit ' + sp.bron + '.';
      // 1.1 (wens 46): met een peil-0-lijn in de gevel volgt het peil van de koppellijn daaruit (anders het getypte peil van de lijn)
      P.peilBron = 'koppellijn';
      if (tg.kp && typeof tg.kp.peil0 === 'number' && isFinite(tg.kp.peil0)) { P.peil0 = tg.kp.peil0; P.peil = (tg.kp.peil0 - P.v0) * P.sy; P.peilBron = 'peil-0-lijn'; }
      controles.push(c);
      perNr[p.nr.toLowerCase()] = P;
      var z0 = P.peil, p3 = pts.map(function (q) { return [q[0], q[1], z0]; });
      gevels.push({ nr: p.nr, P: P,
        uit: { nr: p.nr, gevel: tekNaam(tg), gevel_id: tg.id, plattegrond: tekNaam(tp), plattegrond_id: tp.id,
          punten: p3.map(function (q) { return [mm(q[0]), mm(q[1]), mm(q[2])]; }),
          buiten: pts.slice(1).map(function (q, i) { var A = pts[i], d = Math.hypot(q[0] - A[0], q[1] - A[1]) || 1; return [rond((q[1] - A[1]) / d, 4), rond(-(q[0] - A[0]) / d, 4), 0]; }),
          lengte: mm(P.L), peil: mm(P.peil), peil_bron: P.peilBron, peil0_tekening: P.peil0 !== undefined ? rond(P.peil0, 2) : null, schaal_gevel: P.schaalBron === 'eigen' ? 'eigen' : 'uit de koppeling',
          lijn_gevel: { p1: lg.p1.slice(), p2: lg.p2.slice() }, lijn_plattegrond: lp.punten.map(function (q) { return q.slice(); }) } });
      referenties.push({ naam: p.nr + ' links', x: mm(p3[0][0]), y: mm(p3[0][1]), z: mm(p3[0][2]) });
      for (var i = 1; i < p3.length - 1; i++) referenties.push({ naam: p.nr + ' knik ' + i, x: mm(p3[i][0]), y: mm(p3[i][1]), z: mm(p3[i][2]) });
      referenties.push({ naam: p.nr + ' rechts', x: mm(p3[p3.length - 1][0]), y: mm(p3[p3.length - 1][1]), z: mm(p3[p3.length - 1][2]) });
    });
    if (!gevels.length) return { model: null, meldingen: meldingen, controles: controles, paren: [] };
    // de kozijnen
    var tk = {}; tekeningen.forEach(function (t) { tk[t.id] = t; });
    var plekken = {};
    kozijnen.forEach(function (k) {
      var t = tk[k.tekening];
      if (!t || k.weg) return;
      var pk = t.gebruik === 'plattegrond' ? plekPlattegrond(k, t, n0, schaalPlat(t)) : plekGevel(k, t, perNr);
      if (pk) plekken[k.id] = pk;
    });
    // 0.9: elke plattegrond met een schaal ligt plat op het peil van zijn laag (zelfde opzet van de bladen, V70)
    var vloeren = tekeningen.filter(function (t) { return t && !t.weg && t.gebruik === 'plattegrond' && schaalPlat(t); }).map(function (t) { return { t: t, sp: schaalPlat(t), peil: peilVan(t), laag: laagVan(t) }; });
    var model = { nulpunt: { tekening: tekNaam(nulTek), tekening_id: nulTek.id, punt_tekening: [rond(n0[0], 2), rond(n0[1], 2)], gekozen: eigenNul, x: 0, y: 0, z: 0 },
      eenheid: 'mm', assen: { x: 'naar rechts in de plattegrond', y: 'diep: naar boven in de plattegrond', z: 'omhoog' },
      gevels: gevels, referenties: referenties, kozijnen: plekken, perNr: perNr, nulTek: nulTek, n0: n0, platSchaal: platSchaal, vloeren: vloeren, lagen: lagen(tekeningen) };
    return { model: model, meldingen: meldingen, controles: controles, paren: gevels.map(function (g) { return g.nr; }) };
  }
  function gemetenVan(k) { try { return O() ? O().gemeten(k) : { b: null, h: null }; } catch (e) { return { b: null, h: null }; } }
  /** Een kozijn op een gevel: de hoekpunten in x, y, z, het punt linksonder, de richting langs de gevel, de richting naar buiten, breedte en hoogte. */
  function plekGevel(k, t, perNr) {
    if (!t.kp || !t.kp.lijnen || !t.kp.lijnen.length) return null;
    var gekoppeld = t.kp.lijnen.filter(function (l) { return perNr[l.nr.toLowerCase()] && perNr[l.nr.toLowerCase()].tg === t; });
    var l = lijnVanKozijn(k, gekoppeld);
    if (!l) return null;
    var P = perNr[l.nr.toLowerCase()], g = V().geoVan(k), K = V().romp(g);
    var lo = naarXyz(P, K[0], K[3]), ro = naarXyz(P, K[2], K[3]), dx = ro[0] - lo[0], dy = ro[1] - lo[1], d = Math.hypot(dx, dy);
    var r = d > 1e-6 ? [dx / d, dy / d] : opLijn(P, ((K[0] + K[2]) / 2 - P.u0) / P.du * P.L).r;
    var m = gemetenVan(k), b = m.b !== null && m.b !== undefined ? m.b : d, h = m.h !== null && m.h !== undefined ? m.h : (K[3] - K[1]) * P.sy;
    var pts = (k.pts && k.pts.length >= 3 ? k.pts : V().omtrek(g)).map(function (q) { return naarXyz(P, q[0], q[1]); });
    return maakPlek(l.nr, t, lo, r, b, h, m.b !== null && m.b !== undefined && m.h !== null && m.h !== undefined ? 'gemeten' : (m.b !== null && m.b !== undefined) || (m.h !== null && m.h !== undefined) ? 'deels gemeten' : 'tekening', pts);
  }
  /** Een kozijn uit de plattegrond (met een buitenzijde, 0.7): linksonder aan de buitenkant van de muur, op het peil van de laag van die plattegrond (0.9, anders 0).
      De hoogte: gemeten, anders 2100 (0.9, ontwerp keuze 4; hoogte_aangenomen = true). */
  function plekPlattegrond(k, t, n0, sp) {
    if (!k.muur || !sp) return null;
    var F = V().muurFrame(k);
    if (!F) return null;
    var tb = F.t0 + F.D, a = [F.u[0] * F.s0 + F.n[0] * tb, F.u[1] * F.s0 + F.n[1] * tb], b = [F.u[0] * (F.s0 + F.L) + F.n[0] * tb, F.u[1] * (F.s0 + F.L) + F.n[1] * tb], z0 = peilVan(t);
    function xy(q) { return [(q[0] - n0[0]) * sp.x, (n0[1] - q[1]) * sp.y, z0]; }
    var lo = xy(a), ro = xy(b), dx = ro[0] - lo[0], dy = ro[1] - lo[1], d = Math.hypot(dx, dy) || 1;
    var m = gemetenVan(k), br = m.b !== null && m.b !== undefined ? m.b : d, h = m.h !== null && m.h !== undefined ? m.h : null;
    var pk = maakPlek(null, t, lo, [dx / d, dy / d], br, h === null ? HOOGTE_PLAT : h, m.b !== null && m.b !== undefined ? (h !== null ? 'gemeten' : 'deels gemeten') : 'tekening', null);
    pk.hoogte_aangenomen = h === null;
    var lg = laagVan(t); pk.laag = lg ? { naam: lg.naam, peil: lg.peil } : null;
    return pk;
  }
  function maakPlek(nr, t, lo, r, b, h, bron, omtrek) {
    var bu = [r[1], -r[0]], ro = [lo[0] + r[0] * b, lo[1] + r[1] * b, lo[2]];
    var hoek = h === null ? [lo, ro] : [lo, ro, [ro[0], ro[1], ro[2] + h], [lo[0], lo[1], lo[2] + h]];
    return { koppel: nr, tekening: tekNaam(t), linksonder: lo.map(mm), richting: [rond(r[0], 4), rond(r[1], 4), 0], buiten: [rond(bu[0], 4), rond(bu[1], 4), 0],
      breedte: mm(b), hoogte: h === null ? null : mm(h), hoekpunten: hoek.map(function (q) { return q.map(mm); }), maat: bron, _omtrek: omtrek, _lo: lo, _r: r };
  }
  /** Het blok 'model' voor het exportbestand (zonder de hulpvelden). */
  function exportBlok(res) {
    var m = res && res.model;
    if (!m) return null;
    return { nulpunt: { tekening: m.nulpunt.tekening, punt_tekening: m.nulpunt.punt_tekening, gekozen: m.nulpunt.gekozen, x: 0, y: 0, z: 0 },
      eenheid: 'mm', assen: kloon(m.assen),
      gevels: m.gevels.map(function (g) { return kloon(g.uit); }),
      referenties: kloon(m.referenties),
      controles: res.controles.map(function (c) { return { nr: c.nr, plattegrond_mm: c.plattegrond_mm, gevel_mm: c.gevel_mm, verschil_pct: c.verschil_pct, waarschuwing: c.waarschuwing }; }),
      meldingen: res.meldingen.slice() };
  }
  /** plek3d van een kozijn voor het exportbestand (zonder de hulpvelden), of null. */
  function plekExport(res, kid) {
    var p = res && res.model && res.model.kozijnen[kid];
    if (!p) return null;
    var r = {};
    Object.keys(p).forEach(function (x) { if (x.charAt(0) !== '_') r[x] = kloon(p[x]); });
    return r;
  }

  // ------------------------------------------------------------------ de schaal van een gevel uit de koppeling (opslag: alleen als de gevel zelf geen schaal heeft)
  /** Welke gevels hun schaal uit een koppeling krijgen: [{ t, nr, schaal: {x, y} }]. Alleen met een plattegrond die een eigen schaal heeft. */
  function schaalUitKoppeling(tekeningen) {
    var v = verzamel(tekeningen), r = [], gehad = {};
    v.paren.forEach(function (p) {
      var tg = p.gevel.t, tp = p.plat.t;
      if (gehad[tg.id] || !(tp.schaal && tp.schaal.x > 0 && tp.schaal.y > 0)) return;
      if (tg.schaal && !(tg.kp && tg.kp.schaalVan)) return;   // een eigen schaal blijft
      if (tg.kp && tg.kp.schaalVan && tg.kp.schaalVan.toLowerCase() !== p.nr.toLowerCase() && v.paren.some(function (q) { return q.gevel.t === tg && q.nr.toLowerCase() === tg.kp.schaalVan.toLowerCase(); })) return;
      var L = lengteVan(p.plat.l.punten, tp.schaal.x, tp.schaal.y), du = Math.abs(p.gevel.l.p2[0] - p.gevel.l.p1[0]);
      if (!(L > 0) || !(du > 0)) return;
      gehad[tg.id] = 1;
      r.push({ t: tg, nr: p.nr, schaal: { x: L / du, y: L / du } });
    });
    return r;
  }

  // ------------------------------------------------------------------ 1.2.7 (wens 92): een ronding in de plattegrond herkennen en glad maken
  var BOOG_MIN_HOEK = 0.4, BOOG_MAX_HOEK = 35, BOOG_MIN_KNIK = 3, BOOG_STAP = 4;   // graden; minstens 3 knikjes achter elkaar; glad in stapjes van hooguit 4 graden
  /** Een cirkel door punten (kleinste kwadraten): { c: [x, y], r } of null. */
  function cirkelDoor(pts) {
    var n = pts.length, mx = 0, my = 0;
    pts.forEach(function (p) { mx += p[0] / n; my += p[1] / n; });
    var Suu = 0, Svv = 0, Suv = 0, Suuu = 0, Svvv = 0, Suvv = 0, Svuu = 0;
    pts.forEach(function (p) {
      var u = p[0] - mx, v = p[1] - my;
      Suu += u * u; Svv += v * v; Suv += u * v; Suuu += u * u * u; Svvv += v * v * v; Suvv += u * v * v; Svuu += v * u * u;
    });
    var det = Suu * Svv - Suv * Suv;
    if (Math.abs(det) < EPS) return null;
    var b1 = (Suuu + Suvv) / 2, b2 = (Svvv + Svuu) / 2, uc = (b1 * Svv - b2 * Suv) / det, vc = (Suu * b2 - Suv * b1) / det;
    var r = Math.sqrt(uc * uc + vc * vc + (Suu + Svv) / n);
    return isFinite(r) ? { c: [uc + mx, vc + my], r: r } : null;
  }
  /** De rondingen in een lijn (punten in mm): stukken van minstens 3 kleine knikjes achter elkaar, dezelfde kant op, die samen op een cirkel liggen.
      Geeft [{ van, tot (index van het eerste en laatste punt), c, r, hoek (graden, met teken) }]. Een geknikte gevel (grote knikken) blijft zoals hij is. */
  function bogen(pts) {
    var n = (pts || []).length, uit = [];
    if (n < BOOG_MIN_KNIK + 2) return uit;
    var knik = [0], len = [];
    for (var i = 0; i < n - 1; i++) len.push(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
    for (i = 1; i < n - 1; i++) {
      var ax = pts[i][0] - pts[i - 1][0], ay = pts[i][1] - pts[i - 1][1], bx = pts[i + 1][0] - pts[i][0], by = pts[i + 1][1] - pts[i][1];
      knik.push(Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180 / Math.PI);
    }
    function klein(a) { return Math.abs(a) >= BOOG_MIN_HOEK && Math.abs(a) <= BOOG_MAX_HOEK; }
    i = 1;
    while (i < n - 1) {
      if (!klein(knik[i])) { i++; continue; }
      var j = i, teken = knik[i] > 0;
      while (j + 1 < n - 1 && klein(knik[j + 1]) && (knik[j + 1] > 0) === teken) j++;
      // het stuk van punt i-1 tot j+1: knikken i..j
      var a = i - 1, b = j + 1;
      while (b - a >= BOOG_MIN_KNIK + 1) {
        var sub = pts.slice(a, b + 1), ls = len.slice(a, b), lmin = Math.min.apply(null, ls), lmax = Math.max.apply(null, ls), ok = false;
        var cr = lmin > EPS && lmax / lmin <= 4 ? cirkelDoor(sub) : null;
        if (cr && cr.r > lmax) {
          var tol = Math.max(15, cr.r * 0.01), dev = 0;
          sub.forEach(function (p) { dev = Math.max(dev, Math.abs(Math.hypot(p[0] - cr.c[0], p[1] - cr.c[1]) - cr.r)); });
          ok = dev <= tol;
        }
        if (ok) {
          var som = 0; for (var q = a + 1; q < b; q++) som += knik[q];
          uit.push({ van: a, tot: b, c: [rond(cr.c[0], 1), rond(cr.c[1], 1)], r: rond(cr.r, 1), hoek: rond(som, 2) });
          break;
        }
        b--;   // past niet op een cirkel: kijk of het begin wel een ronding is
      }
      var gevonden = uit.length && uit[uit.length - 1].van === a;
      i = gevonden ? uit[uit.length - 1].tot + 1 : j + 1;
    }
    return uit;
  }
  /** De lijn met elke ronding glad: de punten op de cirkel, in stapjes van hooguit 4 graden (nooit minder punten dan er waren).
      De begin- en eindpunten van een ronding blijven precies staan. Geeft { pts, rond: per stuk het nummer van de ronding of -1, bogen }. */
  function glad(pts) {
    var bg = bogen(pts), uit = [], rondS = [];
    if (!bg.length) return { pts: (pts || []).map(function (p) { return p.slice(); }), rond: (pts || []).slice(1).map(function () { return -1; }), bogen: [] };
    var i = 0;
    bg.forEach(function (b, bi) {
      for (; i < b.van; i++) { uit.push(pts[i].slice()); rondS.push(-1); }
      var A = pts[b.van], B = pts[b.tot], c = b.c;
      var t0 = Math.atan2(A[1] - c[1], A[0] - c[0]), t1 = Math.atan2(B[1] - c[1], B[0] - c[0]), r0 = Math.hypot(A[0] - c[0], A[1] - c[1]), r1 = Math.hypot(B[0] - c[0], B[1] - c[1]);
      var sweep = t1 - t0;
      if (b.hoek > 0) { while (sweep <= 0) sweep += 2 * Math.PI; } else { while (sweep >= 0) sweep -= 2 * Math.PI; }
      var m = Math.max(b.tot - b.van, Math.ceil(Math.abs(sweep) * 180 / Math.PI / BOOG_STAP));
      for (var k = 0; k < m; k++) {
        var f = k / m, t = t0 + sweep * f, r = r0 + (r1 - r0) * f;
        uit.push(k === 0 ? A.slice() : [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]); rondS.push(bi);
      }
      i = b.tot;
    });
    for (; i < pts.length; i++) { uit.push(pts[i].slice()); if (i < pts.length - 1) rondS.push(-1); }
    return { pts: uit, rond: rondS, bogen: bg };
  }

  // ------------------------------------------------------------------ 1.2.7 (wens 63): het vlak van een gevel (vier hoeken) en rechtzetten
  /** Een functie (u, v) in [0, 1] x [0, 1] -> punt in de vierhoek q (linksboven, rechtsboven, rechtsonder, linksonder): het perspectief van het vlak. */
  function vierhoek(q) {
    var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1], x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, a, b, c, d, e, f, g, h;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) { a = x1 - x0; b = x2 - x1; c = x0; d = y1 - y0; e = y2 - y1; f = y0; g = 0; h = 0; }
    else {
      var den = dx1 * dy2 - dx2 * dy1 || EPS;
      g = (dx3 * dy2 - dx2 * dy3) / den; h = (dx1 * dy3 - dx3 * dy1) / den;
      a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0;
    }
    return function (u, v) { var w = g * u + h * v + 1; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };
  }
  /** Is de vierhoek bol (geen gekruiste of ingedeukte hoek) en niet te klein? */
  function vlakGoed(q) {
    if (!Array.isArray(q) || q.length !== 4) return false;
    var teken = 0, opp = 0;
    for (var i = 0; i < 4; i++) {
      var A = q[i], B = q[(i + 1) % 4], C = q[(i + 2) % 4], k = (B[0] - A[0]) * (C[1] - B[1]) - (B[1] - A[1]) * (C[0] - B[0]);
      if (Math.abs(k) < 1e-9) return false;
      if (!teken) teken = k > 0 ? 1 : -1; else if ((k > 0 ? 1 : -1) !== teken) return false;
      opp += A[0] * B[1] - B[0] * A[1];
    }
    return Math.abs(opp) / 2 > 1;
  }
  /** Is het vlak (bijna) een rechte rechthoek: liggende boven- en onderrand, staande zijkanten (binnen 0,5 % van de maat)? */
  function vlakRecht(q) {
    if (!vlakGoed(q)) return false;
    var b = Math.max(Math.abs(q[1][0] - q[0][0]), Math.abs(q[2][0] - q[3][0])), h = Math.max(Math.abs(q[3][1] - q[0][1]), Math.abs(q[2][1] - q[1][1])), tol = 0.005 * Math.max(b, h);
    return Math.abs(q[0][1] - q[1][1]) <= tol && Math.abs(q[3][1] - q[2][1]) <= tol && Math.abs(q[0][0] - q[3][0]) <= tol && Math.abs(q[1][0] - q[2][0]) <= tol;
  }
  /** De maat van het rechtgezette beeld in beeldpunten: de langste boven/onderrand en de langste zijkant; met de echte maat (mm) de verhouding daaruit. */
  function vlakMaat(q, breedteMm, hoogteMm) {
    function d(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }
    var b = Math.max(d(q[0], q[1]), d(q[3], q[2])), h = Math.max(d(q[0], q[3]), d(q[1], q[2]));
    if (breedteMm > 0 && hoogteMm > 0) { var s = Math.sqrt(b * h / (breedteMm * hoogteMm)); b = breedteMm * s; h = hoogteMm * s; }
    var max = 4000, f = Math.min(1, max / Math.max(b, h));
    return [Math.max(2, Math.round(b * f)), Math.max(2, Math.round(h * f))];
  }

  // ------------------------------------------------------------------ de 3D-projectie (loodrecht, geen perspectief)
  /** Kijkrichting: draai (om z, graden) en hoogte (0 = recht van voren, 90 = recht van boven). Geeft een functie xyz -> [X, Y (omhoog), diepte (groter = verder weg)]. */
  function kijk(draai, hoogte) {
    var a = draai * Math.PI / 180, b = hoogte * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    return function (q) {
      var x1 = q[0] * ca - q[1] * sa, y1 = q[0] * sa + q[1] * ca, z = q[2] || 0;
      return [x1, z * cb + y1 * sb, y1 * cb - z * sb];
    };
  }
  /** De drie standaardstanden. */
  var STANDEN = { boven: [0, 90], voor: [0, 0], schuin: [-35, 32] };

  window.Koppel = {
    RE_NR: RE_NR, GRENS_PCT: GRENS_PCT, MAX_LIJNEN: MAX_LIJNEN, STANDEN: STANDEN, HOOGTE_PLAT: HOOGTE_PLAT,
    nrVan: nrVan, controleerKp: controleerKp, leeg: leeg, controleerLaag: controleerLaag, laagVan: laagVan, peilVan: peilVan, lagen: lagen, lijnVanKozijn: lijnVanKozijn, nrVanKozijn: nrVanKozijn,
    lengteVan: lengteVan, polylijn: polylijn, opLijn: opLijn, naarXyz: naarXyz, naarGevel: naarGevel,
    cirkelDoor: cirkelDoor, bogen: bogen, glad: glad, vierhoek: vierhoek, vlakGoed: vlakGoed, vlakRecht: vlakRecht, vlakMaat: vlakMaat,   // 1.2.7 (wens 92, 63)
    verzamel: verzamel, bereken: bereken, exportBlok: exportBlok, plekExport: plekExport, schaalUitKoppeling: schaalUitKoppeling, kijk: kijk
  };
})();
