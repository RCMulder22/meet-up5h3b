/* Inmeten 1.0 - fases (wens 32): het rekenwerk zonder scherm. Gebruikt door opslag.js, opmeting.js (export), app.js (de schermen) en de toets.
   Een project heeft een lijst fases (naam en kleur, op volgorde). Op een tekening liggen vlakken (in tekeningeenheden), elk van een fase.
   Een kozijn hoort bij de fase van het vlak waar zijn midden in ligt (het kleinste vlak als het in twee ligt). Een kozijn op een gekoppelde gevel
   zonder vlak op die gevel: de fase van het vlak in de plattegrond op zijn plek. Met de hand gaat voor: het veld fase van het kozijn
   (het id van een fase, of '-' = met de hand geen fase; leeg = volgt het vlak). Een onbekende waarde (uit 0.9) geldt als naam.

   Let op: v, n, t en hist zijn velden van de opslag (versies); de fases en vlakken gebruiken ze niet. */
'use strict';
(function () {
  function V() { return window.Vorm; }
  // een vaste reeks kleuren (geen rood, oranje of groen: dat zijn de kleuren van de stand van een kozijn)
  var PALET = ['#2f6fd0', '#8e44ad', '#16a3a3', '#d94f9b', '#e6b800', '#8d5a2b', '#6cb4e8', '#7d8b2a', '#23395d', '#b39ddb'];
  var KLEURNAAM = { '#2f6fd0': 'blauw', '#8e44ad': 'paars', '#16a3a3': 'zeegroen', '#d94f9b': 'roze', '#e6b800': 'geel', '#8d5a2b': 'bruin', '#6cb4e8': 'lichtblauw', '#7d8b2a': 'olijf', '#23395d': 'donkerblauw', '#b39ddb': 'lila' };
  var GRIJS = '#8a8a8a';
  var GEEN = '-';                 // met de hand: geen fase
  var MAX_FASES = 20, MAX_VLAKKEN = 100, MAX_PUNTEN = 60;
  var RE_ID = /^[A-Za-z0-9_\-]{4,40}$/;

  function Fout(tekst) { var e = new Error(tekst); e.status = 400; e.gebruiker = true; return e; }
  function r1(x) { return Math.round(x * 10) / 10; }
  function schoon(s, max) { return String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().substring(0, max); }

  /** De lijst fases nakijken: [{ id, naam, kleur }]. streng: een fout geven, anders wat niet klopt overslaan. */
  function controleerLijst(x, streng) {
    var r = [], gezien = {};
    if (!Array.isArray(x)) { if (streng) throw Fout('De lijst fases klopt niet.'); return r; }
    if (x.length > MAX_FASES) { if (streng) throw Fout('Hooguit ' + MAX_FASES + ' fases.'); x = x.slice(0, MAX_FASES); }
    x.forEach(function (f) {
      if (!f || typeof f !== 'object') { if (streng) throw Fout('Een fase klopt niet.'); return; }
      var id = String(f.id || ''), naam = schoon(f.naam, 30), kleur = String(f.kleur || '').toLowerCase();
      if (!RE_ID.test(id) || gezien[id]) { if (streng) throw Fout('Een fase zonder geldig nummer.'); return; }
      if (!naam) { if (streng) throw Fout('Geef de fase een naam.'); return; }
      if (PALET.indexOf(kleur) < 0) { if (streng) throw Fout('Kies een kleur uit de reeks.'); kleur = PALET[r.length % PALET.length]; }
      gezien[id] = 1;
      r.push({ id: id, naam: naam, kleur: kleur });
    });
    return r;
  }
  /** De vlakken van een tekening nakijken: [{ id, fase, punten }] binnen de tekening (w x h). */
  function controleerVlakken(x, w, h, streng) {
    var r = [], gezien = {};
    if (!Array.isArray(x)) { if (streng) throw Fout('De vlakken kloppen niet.'); return r; }
    if (x.length > MAX_VLAKKEN) { if (streng) throw Fout('Hooguit ' + MAX_VLAKKEN + ' vlakken per tekening.'); x = x.slice(0, MAX_VLAKKEN); }
    x.forEach(function (v) {
      if (!v || typeof v !== 'object') { if (streng) throw Fout('Een vlak klopt niet.'); return; }
      var id = String(v.id || ''), fase = String(v.fase || '');
      if (!RE_ID.test(id) || gezien[id] || !RE_ID.test(fase)) { if (streng) throw Fout('Een vlak zonder geldig nummer of fase.'); return; }
      var pts = (Array.isArray(v.punten) ? v.punten : []).filter(function (p) { return Array.isArray(p) && p.length >= 2 && isFinite(Number(p[0])) && isFinite(Number(p[1])); })
        .map(function (p) { return [r1(Math.max(0, Math.min(w, Number(p[0])))), r1(Math.max(0, Math.min(h, Number(p[1]))))]; });
      if (pts.length < 3 || pts.length > MAX_PUNTEN || oppervlak(pts) < 1e-6) { if (streng) throw Fout('Een vlak heeft minstens 3 punten en een oppervlak.'); return; }
      gezien[id] = 1;
      r.push({ id: id, fase: fase, punten: pts });
    });
    return r;
  }
  function oppervlak(pts) { var a = 0; for (var i = 0; i < pts.length; i++) { var p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
  function binnen(x, y, pts) {
    var c = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var a = pts[i], b = pts[j];
      if (((a[1] > y) !== (b[1] > y)) && (x < (b[0] - a[0]) * (y - a[1]) / ((b[1] - a[1]) || 1e-12) + a[0])) c = !c;
    }
    return c;
  }
  /** Leesbare letters op een kleur: donker op licht, licht op donker. */
  function tekstKleur(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
    if (!m) return '#121212';
    var l = (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255;
    return l > 0.6 ? '#121212' : '#ffffff';
  }
  /** Het midden van een kozijn in tekeningeenheden. */
  function midden(k) { var K = V().romp(V().geoVan(k)); return [(K[0] + K[2]) / 2, (K[1] + K[3]) / 2]; }
  /** Het kleinste vlak (van een bestaande fase) waar het punt in ligt, of null. */
  function vlakBij(vlakken, c, perId) {
    var beste = null, ba = Infinity;
    (vlakken || []).forEach(function (v) {
      if (!perId[v.fase] || !binnen(c[0], c[1], v.punten)) return;
      var a = oppervlak(v.punten);
      if (a < ba) { ba = a; beste = v; }
    });
    return beste;
  }
  function vanFase(f, bron, extra) { var r = { id: f.id, naam: f.naam, kleur: f.kleur, bron: bron }; if (extra) Object.keys(extra).forEach(function (x) { r[x] = extra[x]; }); return r; }
  /** De fase van elk kozijn. z = { fasen, tekeningen (met fv), kozijnen }; res = het model (Koppel.bereken) of leeg (dan rekent hij het zelf uit als het kan).
      Geeft { kid: { id, naam, kleur, bron } }; bron: 'hand', 'vlak', 'plattegrond' of '' (geen fase). */
  function bepaal(z, res) {
    var lijst = (z && z.fasen) || [], perId = {}, tk = {}, uit = {};
    lijst.forEach(function (f, i) { perId[f.id] = f; f.nr = i + 1; });
    ((z && z.tekeningen) || []).forEach(function (t) { tk[t.id] = t; });
    var kozijnen = (z && z.kozijnen) || [];
    var heeftVlak = ((z && z.tekeningen) || []).some(function (t) { return t.fv && t.fv.length; });
    if (res === undefined && heeftVlak && window.Koppel) { try { res = window.Koppel.bereken(z); } catch (e) { res = null; } }
    var m = res && res.model;
    // de plattegronden met vlakken (voor de kozijnen op een gekoppelde gevel)
    var vloeren = m ? (m.vloeren || []).filter(function (v) { var t = tk[v.t.id]; return t && t.fv && t.fv.length; }) : [];
    kozijnen.forEach(function (k) {
      var hand = String(k.fase || '');
      if (hand === GEEN) { uit[k.id] = { id: '', naam: '', kleur: '', bron: 'hand' }; return; }
      if (hand) { uit[k.id] = perId[hand] ? vanFase(perId[hand], 'hand') : { id: hand, naam: hand, kleur: GRIJS, bron: 'hand', onbekend: true }; return; }
      var t = tk[k.tekening], c = midden(k), v = t ? vlakBij(t.fv, c, perId) : null;
      if (v) { uit[k.id] = vanFase(perId[v.fase], 'vlak', { vlak: v.id }); return; }
      var pk = m && t && t.gebruik !== 'plattegrond' ? m.kozijnen[k.id] : null;
      if (pk && pk._lo && pk._r && vloeren.length) {
        var b = Number(pk.breedte) || 0, x = pk._lo[0] + pk._r[0] * b / 2, y = pk._lo[1] + pk._r[1] * b / 2, zz = pk._lo[2] + 1;
        // eerst de plattegrond van de laag waar het kozijn op staat, dan de andere
        var lagen = vloeren.slice().sort(function (a, c2) {
          function past(vl) { var l = (m.lagen || []).filter(function (q) { return q.tid === vl.t.id; })[0]; return l && zz >= l.lo && zz < l.hi ? 0 : 1; }
          return past(a) - past(c2);
        });
        for (var i = 0; i < lagen.length; i++) {
          var vl = lagen[i], u = m.n0[0] + x / vl.sp.x, w = m.n0[1] - y / vl.sp.y, pv = vlakBij(tk[vl.t.id].fv, [u, w], perId);
          if (pv) { uit[k.id] = vanFase(perId[pv.fase], 'plattegrond', { vlak: pv.id, tekening: vl.t.id }); return; }
        }
      }
      uit[k.id] = { id: '', naam: '', kleur: '', bron: '' };
    });
    return uit;
  }
  /** Het aantal kozijnen per fase (sleutel '' = geen fase). */
  function tel(perKozijn) { var r = {}; Object.keys(perKozijn).forEach(function (kid) { var f = perKozijn[kid].id || ''; r[f] = (r[f] || 0) + 1; }); return r; }
  /** Een vlak knippen op een rechthoek [x1, y1, x2, y2] (Sutherland-Hodgman); geeft de punten of []. */
  function knip(pts, R) {
    function zijde(lijst, binnenF, snij) {
      var r = [];
      for (var i = 0; i < lijst.length; i++) {
        var a = lijst[i], b = lijst[(i + 1) % lijst.length], ia = binnenF(a), ib = binnenF(b);
        if (ia) r.push(a);
        if (ia !== ib) r.push(snij(a, b));
      }
      return r;
    }
    function sx(x0) { return function (a, b) { var f = (x0 - a[0]) / ((b[0] - a[0]) || 1e-12); return [x0, a[1] + f * (b[1] - a[1])]; }; }
    function sy(y0) { return function (a, b) { var f = (y0 - a[1]) / ((b[1] - a[1]) || 1e-12); return [a[0] + f * (b[0] - a[0]), y0]; }; }
    var l = pts.slice();
    l = zijde(l, function (p) { return p[0] >= R[0]; }, sx(R[0])); if (!l.length) return [];
    l = zijde(l, function (p) { return p[0] <= R[2]; }, sx(R[2])); if (!l.length) return [];
    l = zijde(l, function (p) { return p[1] >= R[1]; }, sy(R[1])); if (!l.length) return [];
    l = zijde(l, function (p) { return p[1] <= R[3]; }, sy(R[3]));
    return l.length >= 3 && oppervlak(l) > 1e-6 ? l : [];
  }

  // ------------------------------------------------------------------ 1.0 wens 43: opnieuw merken (deze gevel, het hele project, per fase)
  /** Een koppelnummer om op te sorteren: "5a" = 5, dan de letter. Zonder nummer: achteraan (in de volgorde van de lijst). */
  function nrSleutel(nr) { var m = /^\s*(\d+)\s*(.*)$/.exec(String(nr || '')); return m ? [0, Number(m[1]), m[2].toLowerCase()] : String(nr || '').trim() ? [1, 0, String(nr).toLowerCase()] : [2, 0, '']; }
  function vergelijkNr(a, b) { var x = nrSleutel(a), y = nrSleutel(b); return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0); }
  function kNummer(merk) { var m = /^K(\d+)$/.exec(merk || ''); return m ? Number(m[1]) : null; }
  /** De volgorde van de tekeningen voor het hele project: de gevels op koppelnummer (zonder nummer daarna, in de volgorde van de lijst),
      dan de plattegronden per laag van onder naar boven, dan de kozijnen zonder plek. */
  function tekVolgorde(z) {
    var tek = (z.tekeningen || []).map(function (t, i) { return { t: t, i: i }; });
    function nrVan(t) { return (t.kp && t.kp.nr) || (t.kp && t.kp.lijnen && t.kp.lijnen[0] && t.kp.lijnen[0].nr) || ''; }
    var gev = tek.filter(function (x) { return x.t.gebruik !== 'plattegrond' && !x.t.los; }).sort(function (a, b) { return vergelijkNr(nrVan(a.t), nrVan(b.t)) || a.i - b.i; });
    var pl = tek.filter(function (x) { return x.t.gebruik === 'plattegrond'; }).sort(function (a, b) { var pa = window.Koppel ? window.Koppel.peilVan(a.t) : 0, pb = window.Koppel ? window.Koppel.peilVan(b.t) : 0; return pa - pb || a.i - b.i; });
    var los = tek.filter(function (x) { return x.t.los; });
    return gev.concat(pl, los).map(function (x) { return x.t; });
  }
  /** De kozijnen van een tekening per kolom (wens 6). */
  function kolom(z, t) { var V = window.Vorm; return V.kolomVolgorde(z.kozijnen.filter(function (k) { return k.tekening === t.id; }).map(function (k) { return { id: k.id, r: V.kader(k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(V.geoVan(k))) }; })); }
  /** Het plan: z = het project zoals de schermen het zien (met faseNu); soort = 'gevel' (tid), 'project' of 'fase'; eerste = het eerste nummer (project, fase).
      Geeft { lijst: [{ id, merk, oud }], blokken: [{ naam, van, tot, n }], melding }. */
  function merkPlan(z, soort, tid, eerste) {
    var V = window.Vorm, perId = {}, volg = [], blokken = [], melding = '';
    z.kozijnen.forEach(function (k) { perId[k.id] = k; });
    if (soort === 'gevel') {
      var t = (z.tekeningen || []).filter(function (x) { return x.id === tid; })[0];
      if (!t) return { lijst: [], blokken: [], melding: 'Die tekening bestaat niet (meer).' };
      volg = kolom(z, t);
      var bezet = {}, eigen = [];
      z.kozijnen.forEach(function (k) { var n = kNummer(k.merk); if (n === null) return; if (k.tekening === t.id) eigen.push(n); else bezet[n] = 1; });
      var start = eigen.length ? Math.min.apply(null, eigen) : 1, n = volg.length;
      function vrij(s) { for (var i = 0; i < n; i++) if (bezet[s + i]) return false; return true; }
      if (!vrij(start)) { var s = 1; while (!vrij(s)) s++; melding = 'De reeks vanaf ' + V.merkNummer(start) + ' botst met een andere gevel; deze gevel krijgt het eerste vrije blok vanaf ' + V.merkNummer(s) + '.'; start = s; }
      eerste = start;
      blokken.push({ naam: t.naam, n: n });
    } else {
      eerste = Number(eerste) >= 1 ? Math.floor(Number(eerste)) : 1;
      var proj = [];
      tekVolgorde(z).forEach(function (t) { proj = proj.concat(kolom(z, t)); });
      if (soort === 'fase') {
        var fasen = z.fasen || [];
        if (!fasen.length) return { lijst: [], blokken: [], melding: 'Er zijn nog geen fases.' };
        fasen.forEach(function (f) { var l = proj.filter(function (id) { return perId[id].faseNu && perId[id].faseNu.id === f.id; }); blokken.push({ naam: f.naam, n: l.length }); volg = volg.concat(l); });
        var geen = proj.filter(function (id) { return !(perId[id].faseNu && perId[id].faseNu.id); });
        if (geen.length) { blokken.push({ naam: 'geen fase', n: geen.length }); melding = geen.length + (geen.length === 1 ? ' kozijn heeft' : ' kozijnen hebben') + ' geen fase: ' + (geen.length === 1 ? 'dat komt' : 'die komen') + ' als laatste blok.'; }
        volg = volg.concat(geen);
      } else { volg = proj; blokken.push({ naam: 'het hele project', n: proj.length }); }
    }
    var i = eerste;
    blokken.forEach(function (b) { b.van = b.n ? V.merkNummer(i) : ''; b.tot = b.n ? V.merkNummer(i + b.n - 1) : ''; i += b.n; });
    return { lijst: volg.map(function (id, j) { return { id: id, merk: V.merkNummer(eerste + j), oud: perId[id].merk }; }), blokken: blokken, melding: melding, eerste: eerste };
  }

  // ------------------------------------------------------------------ 1.2.2 wens 58: alle gevels naast elkaar; wens 60: het kleine plattegrondje bij een gevel
  function gevelNrs(t) {
    var l = [];
    if (t.kp && t.kp.nr) l.push(String(t.kp.nr));
    ((t.kp && t.kp.lijnen) || []).forEach(function (x) { if (x && x.nr) l.push(String(x.nr)); });
    return l;
  }
  /** De volgorde van de gevels voor "naast elkaar": rond het gebouw volgens de koppellijnen in de plattegrond (het eind van de ene lijn = het begin
      van de volgende, zoals een uitslag), per plattegrond van onder naar boven; gevels zonder koppeling daarna in de volgorde van de lijst.
      Zonder koppellijnen: de volgorde van de lijst Gevels. Geeft { lijst: [tekening], bron: 'koppeling' | 'lijst' }. */
  function rondVolgorde(z) {
    var tek = (z && z.tekeningen) || [];
    var gev = tek.filter(function (t) { return t && !t.weg && t.gebruik !== 'plattegrond' && !t.los; });
    var perNr = {};
    gev.forEach(function (t) { gevelNrs(t).forEach(function (nr) { var s = nr.toLowerCase(); (perNr[s] = perNr[s] || []).indexOf(t) < 0 && perNr[s].push(t); }); });
    var volg = [], gehad = {};
    tekVolgorde(z).filter(function (t) { return t.gebruik === 'plattegrond' && !t.weg; }).forEach(function (pt) {
      var lijnen = ((pt.kp && pt.kp.lijnen) || []).filter(function (l) { return l && l.nr && l.punten && l.punten.length >= 2; });
      if (!lijnen.length) return;
      var tol = Math.max(1e-6, 0.02 * Math.hypot(pt.w || 0, pt.h || 0));
      function a(l) { return l.punten[0]; }
      function b(l) { return l.punten[l.punten.length - 1]; }
      var volgende = lijnen.map(function (l, i) {
        var best = -1, bd = tol;
        lijnen.forEach(function (m, j) { if (j === i) return; var d = Math.hypot(b(l)[0] - a(m)[0], b(l)[1] - a(m)[1]); if (d <= bd) { bd = d; best = j; } });
        return best;
      });
      var heeftVoor = lijnen.map(function () { return false; });
      volgende.forEach(function (j) { if (j >= 0) heeftVoor[j] = true; });
      var opNr = lijnen.map(function (l, i) { return i; }).sort(function (x, y) { return vergelijkNr(lijnen[x].nr, lijnen[y].nr) || x - y; });
      var bezocht = {}, rij = [];
      function loop(i) { while (i >= 0 && !bezocht[i]) { bezocht[i] = 1; rij.push(lijnen[i]); i = volgende[i]; } }
      opNr.forEach(function (i) { if (!heeftVoor[i]) loop(i); });   // eerst de ketens met een begin
      opNr.forEach(function (i) { loop(i); });                       // dan een rondgang: beginnen bij het laagste nummer
      rij.forEach(function (l) { (perNr[String(l.nr).toLowerCase()] || []).forEach(function (t) { if (!gehad[t.id]) { gehad[t.id] = 1; volg.push(t); } }); });
    });
    var bron = volg.length ? 'koppeling' : 'lijst';
    gev.forEach(function (t) { if (!gehad[t.id]) volg.push(t); });
    return { lijst: volg, bron: bron };
  }
  /** De bladen naast elkaar, in mm: per gevel de schaal (eigen schaal, anders uit de koppeling, anders zo breed als de middelste gevel),
      de plek (x0 links, y0 boven; y omlaag) en de maat (w, h). Een gekoppelde gevel staat op zijn echte hoogte (peil), een andere met de onderkant op 0.
      Tussen de bladen een vaste ruimte. Geeft { bladen, tussen, rand, kader: [x0, y0, x1, y1] }. */
  function naastBladen(lijst, model) {
    var bladen = lijst.map(function (t) {
      var P = null;
      if (model) model.gevels.forEach(function (g) { if (!P && g.P && g.P.tg && g.P.tg.id === t.id) P = g.P; });
      var b = { t: t, P: P, fx: 0, fy: 0, geschat: false };
      if (t.schaal && t.schaal.x > 0 && t.schaal.y > 0) { b.fx = t.schaal.x; b.fy = t.schaal.y; }
      else if (P && Math.abs(P.du) > 1e-9 && P.L > 0) { b.fx = P.L / Math.abs(P.du); b.fy = P.sy > 0 ? P.sy : b.fx; }
      return b;
    });
    function midden(l) { l = l.slice().sort(function (x, y) { return x - y; }); return l.length ? l[Math.floor(l.length / 2)] : 0; }
    var midW = midden(bladen.filter(function (b) { return b.fx > 0; }).map(function (b) { return b.t.w * b.fx; })) || 10000;
    bladen.forEach(function (b) {
      if (!(b.fx > 0)) { b.fx = midW / (b.t.w || 1); b.fy = b.fx * V().ky(b.t); b.geschat = true; }
      b.w = (b.t.w || 1) * b.fx; b.h = (b.t.h || 1) * b.fy;
    });
    var tussen = Math.max(800, Math.min(4000, (midden(bladen.map(function (b) { return b.w; })) || 10000) * 0.1)), rand = tussen * 0.3;
    var x = 0, k = [Infinity, Infinity, -Infinity, -Infinity];
    bladen.forEach(function (b) {
      var boven = b.P && !b.geschat ? (b.P.peil || 0) + (b.P.v0 || 0) * b.fy : b.h;   // de z van de bovenkant van het blad
      b.x0 = x; b.y0 = -boven;
      x += b.w + tussen;
      k[0] = Math.min(k[0], b.x0 - rand); k[1] = Math.min(k[1], b.y0 - rand); k[2] = Math.max(k[2], b.x0 + b.w + rand); k[3] = Math.max(k[3], b.y0 + b.h + rand);
    });
    if (!bladen.length) k = [0, 0, 1, 1];
    return { bladen: bladen, tussen: tussen, rand: rand, kader: k };
  }
  /** Het kleine plattegrondje bij een gevel (wens 60), in mm met y omhoog: de koppellijnen van de plattegrond(en) waar deze gevel aan hangt (grijs),
      de lijn(en) van deze gevel (eigen) en een pijl van buiten naar het midden van de langste lijn ervan. Niet gekoppeld: null. */
  /** De bolle omhullende (monotone ketting) van punten [x, y]; tegen de klok in, zonder dubbele punten. */
  function omhullende(p) {
    p = p.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (p.length < 3) return p;
    function kr(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var lo = [], hi = [], i;
    for (i = 0; i < p.length; i++) { while (lo.length >= 2 && kr(lo[lo.length - 2], lo[lo.length - 1], p[i]) <= 0) lo.pop(); lo.push(p[i]); }
    for (i = p.length - 1; i >= 0; i--) { while (hi.length >= 2 && kr(hi[hi.length - 2], hi[hi.length - 1], p[i]) <= 0) hi.pop(); hi.push(p[i]); }
    lo.pop(); hi.pop();
    return lo.concat(hi);
  }
  function miniPlat(model, tid) {
    if (!model || !model.gevels) return null;
    var eigen = model.gevels.filter(function (g) { return g.P && g.P.tg && g.P.tg.id === tid && g.P.pts && g.P.pts.length >= 2; });
    if (!eigen.length) return null;
    var plat = {}, n0 = model.n0 || [0, 0], grijs = [];
    eigen.forEach(function (g) { if (g.P.tp) plat[g.P.tp.id] = 1; });
    (model.vloeren || []).forEach(function (v) {
      if (!plat[v.t.id] || !v.sp) return;
      ((v.t.kp && v.t.kp.lijnen) || []).forEach(function (l) { if (l && l.punten && l.punten.length >= 2) grijs.push(l.punten.map(function (q) { return [(q[0] - n0[0]) * v.sp.x, (n0[1] - q[1]) * v.sp.y]; })); });
    });
    if (!grijs.length) model.gevels.forEach(function (g) { if (g.P && g.P.tp && plat[g.P.tp.id] && g.P.pts) grijs.push(g.P.pts.map(function (q) { return [q[0], q[1]]; })); });
    var lijnen = eigen.map(function (g) { return g.P.pts.map(function (q) { return [q[0], q[1]]; }); });
    // de pijl: het midden (op lengte) van de langste eigen lijn, naar binnen; buiten = rechts van de looprichting
    var lang = null, L = -1;
    lijnen.forEach(function (pts) { var s = 0; for (var i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (s > L) { L = s; lang = pts; } });
    var half = L / 2, p = lang[0], n = [0, -1];
    for (var i = 1; i < lang.length; i++) {
      var A = lang[i - 1], B = lang[i], d = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (d < 1e-9) continue;
      if (half <= d || i === lang.length - 1) { var f = Math.min(1, half / d); p = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]; n = [(B[1] - A[1]) / d, -(B[0] - A[0]) / d]; break; }
      half -= d;
    }
    var k = [Infinity, Infinity, -Infinity, -Infinity];
    grijs.concat(lijnen).forEach(function (pts) { pts.forEach(function (q) { k[0] = Math.min(k[0], q[0]); k[1] = Math.min(k[1], q[1]); k[2] = Math.max(k[2], q[0]); k[3] = Math.max(k[3], q[1]); }); });
    // 1.2.3 (T11): de omtrek altijd dicht: de bolle omhullende van alle koppellijnen (ook als een gevel nog geen koppellijn heeft)
    var alle = []; grijs.concat(lijnen).forEach(function (pts) { pts.forEach(function (q) { alle.push([q[0], q[1]]); }); });
    return { grijs: grijs, eigen: lijnen, pijl: { p: p, n: n }, kader: k, omtrek: omhullende(alle) };
  }

  window.Fase = {
    PALET: PALET, KLEURNAAM: KLEURNAAM, GRIJS: GRIJS, GEEN: GEEN, MAX_FASES: MAX_FASES,
    controleerLijst: controleerLijst, controleerVlakken: controleerVlakken, oppervlak: oppervlak, binnen: binnen, tekstKleur: tekstKleur,
    midden: midden, bepaal: bepaal, tel: tel, knip: knip,
    merkPlan: merkPlan, tekVolgorde: tekVolgorde, vergelijkNr: vergelijkNr,   // 1.0 wens 43
    rondVolgorde: rondVolgorde, naastBladen: naastBladen, miniPlat: miniPlat   // 1.2.2 wens 58 en 60
  };
})();
