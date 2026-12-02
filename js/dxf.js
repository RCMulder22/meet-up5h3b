/* Inmeten 0.3 - een DXF (ASCII) lezen in de browser: de lijnen om de tekening te tonen, en een eerste herkenning van kozijnen:
   gesloten rechthoeken en veelhoeken (polylijnen), blokken en rechthoeken van vier losse lijnen, in redelijke kozijnmaten.
   Een blok dat groter is dan een kozijn (bv. een hele gevel als blok) wordt doorzocht. Alleen een voorstel: kantoor klikt aan wat erbij hoort.
   Zelfde regels als Dxf.cs van de pc-versie 0.2, hier in JavaScript. */
'use strict';
(function () {
  var MAX_PUNTEN = 400000;
  function R(x) { return Math.round(x * 10) / 10; }
  function D(s) { var r = parseFloat(String(s).trim()); return isFinite(r) ? r : 0; }
  function fout(t) { var e = new Error(t); e.gebruiker = true; return e; }

  function nieuwEnt(type) { return { type: type, laag: '', blok: null, tekst: '', p: [], dicht: false, vlag: 0, x: 0, y: 0, x2: 0, y2: 0, sx: 1, sy: 1, rot: 0, r: 0, a1: 0, a2: 360, hgt: 0, bulge: 0, nz: 1 }; }

  function zet(e, c, v) {
    switch (c) {
      case 8: e.laag = v.trim(); break;
      case 1: case 3: e.tekst += v; break;
      case 2: e.blok = v.trim(); break;
      case 10: if (e.type === 'LWPOLYLINE') e.p.push([D(v), 0, 0]); else e.x = D(v); break;
      case 20: if (e.type === 'LWPOLYLINE') { if (e.p.length) e.p[e.p.length - 1][1] = D(v); } else e.y = D(v); break;
      case 11: e.x2 = D(v); break;
      case 21: e.y2 = D(v); break;
      case 40: e.r = D(v); e.hgt = D(v); break;
      case 41: if (e.type === 'INSERT') e.sx = D(v); break;
      case 42:
        if (e.type === 'INSERT') e.sy = D(v);
        else if (e.type === 'LWPOLYLINE') { if (e.p.length) e.p[e.p.length - 1][2] = D(v); }
        else e.bulge = D(v);
        break;
      case 50: e.rot = D(v); e.a1 = D(v); break;
      case 51: e.a2 = D(v); break;
      case 70: e.vlag = parseInt(v.trim(), 10) || 0; break;
      case 230: e.nz = D(v); break;
    }
  }

  // ------------------------------------------------------------------ meetkunde: matrix [a b c; d e f]
  function een() { return [1, 0, 0, 0, 1, 0]; }
  function maal(m, n) {
    return [m[0] * n[0] + m[1] * n[3], m[0] * n[1] + m[1] * n[4], m[0] * n[2] + m[1] * n[5] + m[2],
      m[3] * n[0] + m[4] * n[3], m[3] * n[1] + m[4] * n[4], m[3] * n[2] + m[4] * n[5] + m[5]];
  }
  function schuif(x, y) { return [1, 0, x, 0, 1, y]; }
  function draai(g) { var a = g * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0]; }
  function schaal(sx, sy) { return [sx, 0, 0, 0, sy, 0]; }
  function ocs(e) { return e.nz < 0 ? [-1, 0, 0, 0, 1, 0] : een(); }
  function pas(m, x, y) { return [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]]; }
  function insertMatrix(e, b) {
    var sx = e.sx === 0 ? 1 : e.sx, sy = e.sy === 0 ? 1 : e.sy;
    return maal(ocs(e), maal(schuif(e.x, e.y), maal(draai(e.rot), maal(schaal(sx, sy), schuif(-b.bx, -b.by)))));
  }

  /** De punten van een polylijn, met bogen (bulge) in stukjes. */
  function polyPunten(e) {
    var r = [], n = e.p.length;
    for (var i = 0; i < n; i++) {
      var a = e.p[i];
      r.push([a[0], a[1]]);
      var laatste = i === n - 1;
      if (laatste && !e.dicht) break;
      var b = e.p[laatste ? 0 : i + 1], bu = a[2];
      if (Math.abs(bu) > 1e-9) {
        var hoek = 4 * Math.atan(bu);
        var dx = b[0] - a[0], dy = b[1] - a[1], koorde = Math.sqrt(dx * dx + dy * dy);
        if (koorde < 1e-12) continue;
        var straal = koorde / (2 * Math.sin(Math.abs(hoek) / 2));
        var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        var hgt = straal * Math.cos(Math.abs(hoek) / 2);
        var nx = -dy / koorde, ny = dx / koorde, sgn = bu > 0 ? 1 : -1;
        var cx = mx + sgn * nx * hgt, cy = my + sgn * ny * hgt;
        if (Math.abs(hoek) > Math.PI) { cx = mx - sgn * nx * hgt; cy = my - sgn * ny * hgt; }
        var s = Math.atan2(a[1] - cy, a[0] - cx);
        var stukken = Math.max(4, Math.floor(Math.abs(hoek) / (Math.PI / 24)));
        for (var k = 1; k < stukken; k++) { var t = s + hoek * k / stukken; r.push([cx + straal * Math.cos(t), cy + straal * Math.sin(t)]); }
      }
    }
    if (e.dicht && r.length > 1) r.push([r[0][0], r[0][1]]);
    return r;
  }
  function boogPunten(e) {
    var r = [], a1 = e.type === 'CIRCLE' ? 0 : e.a1, a2 = e.type === 'CIRCLE' ? 360 : e.a2;
    if (a2 <= a1) a2 += 360;
    var stukken = Math.max(6, Math.floor((a2 - a1) / 7.5));
    for (var k = 0; k <= stukken; k++) { var t = (a1 + (a2 - a1) * k / stukken) * Math.PI / 180; r.push([e.x + e.r * Math.cos(t), e.y + e.r * Math.sin(t)]); }
    return r;
  }
  function plat(pts, m) { var f = []; pts.forEach(function (p) { var q = pas(m, p[0], p[1]); f.push(q[0], q[1]); }); return f; }

  function schoonTekst(t, mtext) {
    if (!mtext) return t.replace(/%%[cC]/g, 'Ø').replace(/%%d/g, '°').replace(/%%p/g, '±').trim();
    var sb = '';
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (c === '{' || c === '}') continue;
      if (c === '\\' && i + 1 < t.length) {
        var n = t[i + 1];
        if (n === 'P' || n === 'p') { sb += ' '; i++; continue; }
        if (n === '\\' || n === '{' || n === '}') { sb += n; i++; continue; }
        var pk = t.indexOf(';', i);
        if ('fFHhCcTtQqWwAa'.indexOf(n) >= 0 && pk > 0) { i = pk; continue; }
        if ('LlOoKk'.indexOf(n) >= 0) { i++; continue; }
        continue;
      }
      sb += c;
    }
    return sb.trim();
  }

  function teken(ents, m, diepte, blokken, uit) {
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i], f = null;
      if (uit.punten > MAX_PUNTEN) { uit.ingekort = true; return; }
      switch (e.type) {
        case 'LINE': f = plat([[e.x, e.y], [e.x2, e.y2]], m); break;
        case 'LWPOLYLINE': if (e.p.length >= 2) f = plat(polyPunten(e), maal(m, ocs(e))); break;
        case 'CIRCLE': case 'ARC': if (e.r > 0) f = plat(boogPunten(e), maal(m, ocs(e))); break;
        case 'INSERT': {
          var b = e.blok ? blokken[e.blok.toUpperCase()] : null;
          if (!b || diepte > 8 || b.bezig) break;
          b.bezig = true;
          teken(b.ents, maal(m, insertMatrix(e, b)), diepte + 1, blokken, uit);
          b.bezig = false;
          break;
        }
        case 'TEXT': case 'MTEXT': {
          if (!uit.teksten) break;
          var t = schoonTekst(e.tekst, e.type === 'MTEXT');
          if (!t.length || e.hgt <= 0) break;
          var mm = maal(m, ocs(e)), q = pas(mm, e.x, e.y);
          var sch = Math.sqrt(Math.abs(mm[0] * mm[4] - mm[1] * mm[3]));
          var hoek = e.rot + Math.atan2(mm[3], mm[0]) * 180 / Math.PI;
          if (e.type === 'MTEXT') q[1] -= e.hgt * sch;   // MTEXT hangt standaard onder het punt
          uit.teksten.push([q[0], q[1], e.hgt * sch, hoek, t.length > 120 ? t.substring(0, 120) : t]);
          break;
        }
      }
      if (f) { uit.lijnen.push(f); uit.punten += f.length / 2; }
    }
  }

  function kaderVan(lijnen) {
    if (!lijnen.length) return null;
    var a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    lijnen.forEach(function (l) { for (var j = 0; j + 1 < l.length; j += 2) { a = Math.min(a, l[j]); c = Math.max(c, l[j]); b = Math.min(b, l[j + 1]); d = Math.max(d, l[j + 1]); } });
    return [a, b, c, d];
  }
  function blokKader(b, blokken) {
    if (b.klaar) return b.kader;
    var uit = { lijnen: [], teksten: null, punten: 0, ingekort: false };
    teken(b.ents, schuif(-b.bx, -b.by), 1, blokken, uit);
    b.kader = kaderVan(uit.lijnen);
    b.klaar = true;
    return b.kader;
  }
  function inMaat(w, h, mm, g) { w *= mm; h *= mm; return w >= g.minB && w <= g.maxB && h >= g.minH && h <= g.maxH; }
  function isRechthoek(p) {
    if (p.length !== 4) return false;
    var xs = p.map(function (q) { return q[0]; }), ys = p.map(function (q) { return q[1]; });
    var w = Math.max.apply(null, xs) - Math.min.apply(null, xs), h = Math.max.apply(null, ys) - Math.min.apply(null, ys), tol = Math.max(w, h) * 0.005;
    for (var i = 0; i < 4; i++) { var a = p[i], b = p[(i + 1) % 4]; if (Math.abs(a[0] - b[0]) > tol && Math.abs(a[1] - b[1]) > tol) return false; }
    return true;
  }
  function zoek(ents, m, diepte, blokken, kand, los, mm, g) {
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (kand.length > 5000 || los.length > 200000) return;
      if (e.type === 'LINE') { var a = pas(m, e.x, e.y), b = pas(m, e.x2, e.y2); los.push([a[0], a[1], b[0], b[1]]); }
      else if (e.type === 'LWPOLYLINE' && e.p.length >= 2) {
        var f = plat(polyPunten(e), maal(m, ocs(e))), w = [];
        for (var j = 0; j + 1 < f.length; j += 2) w.push([f[j], f[j + 1]]);
        var zelfde = w.length > 2 && Math.abs(w[0][0] - w[w.length - 1][0]) < 1e-6 && Math.abs(w[0][1] - w[w.length - 1][1]) < 1e-6;
        var dicht = e.dicht || zelfde;
        if (dicht && zelfde) w.pop();
        if (dicht && w.length >= 3) {
          var xs = w.map(function (q) { return q[0]; }), ys = w.map(function (q) { return q[1]; });
          var k = { x1: Math.min.apply(null, xs), y1: Math.min.apply(null, ys), x2: Math.max.apply(null, xs), y2: Math.max.apply(null, ys) };
          if (inMaat(k.x2 - k.x1, k.y2 - k.y1, mm, g)) {
            if (isRechthoek(w)) k.bron = 'rechthoek (polylijn)'; else { k.pts = w; k.bron = 'vorm (polylijn)'; }
            kand.push(k);
          }
        } else for (var j2 = 0; j2 + 3 < f.length; j2 += 2) los.push([f[j2], f[j2 + 1], f[j2 + 2], f[j2 + 3]]);
      }
      else if (e.type === 'INSERT') {
        var bl = e.blok ? blokken[e.blok.toUpperCase()] : null;
        if (!bl || diepte > 6 || bl.bezig) continue;
        var kd = blokKader(bl, blokken);
        if (!kd) continue;
        var mi = maal(m, insertMatrix(e, bl));
        var hoeken = [pas(mi, kd[0] + bl.bx, kd[1] + bl.by), pas(mi, kd[2] + bl.bx, kd[1] + bl.by), pas(mi, kd[2] + bl.bx, kd[3] + bl.by), pas(mi, kd[0] + bl.bx, kd[3] + bl.by)];
        var hx = hoeken.map(function (q) { return q[0]; }), hy = hoeken.map(function (q) { return q[1]; });
        var c = { x1: Math.min.apply(null, hx), y1: Math.min.apply(null, hy), x2: Math.max.apply(null, hx), y2: Math.max.apply(null, hy), bron: 'blok ' + e.blok };
        var bw = c.x2 - c.x1, bh = c.y2 - c.y1;
        if (inMaat(bw, bh, mm, g)) kand.push(c);
        else if (bw * mm > g.maxB || bh * mm > g.maxH) { bl.bezig = true; zoek(bl.ents, mi, diepte + 1, blokken, kand, los, mm, g); bl.bezig = false; }
      }
    }
  }
  /** Rechthoeken van vier losse lijnen: twee liggende lijnen met dezelfde begin- en eind-x, en staande lijnen op die x die de hoogte overspannen. */
  function uitLijnen(los, kand, mm, g) {
    var tol = 1.5 / mm, raster = 4 / mm, lig = [], sta = [];
    los.forEach(function (l) {
      if (Math.abs(l[1] - l[3]) <= tol && Math.abs(l[0] - l[2]) > tol) lig.push([(l[1] + l[3]) / 2, Math.min(l[0], l[2]), Math.max(l[0], l[2])]);
      else if (Math.abs(l[0] - l[2]) <= tol && Math.abs(l[1] - l[3]) > tol) sta.push([(l[0] + l[2]) / 2, Math.min(l[1], l[3]), Math.max(l[1], l[3])]);
    });
    var perX = {};
    sta.forEach(function (s) { var k = Math.round(s[0] / raster); (perX[k] = perX[k] || []).push(s); });
    function staandeOp(x, ya, yb) {
      var k = Math.round(x / raster);
      for (var i = k - 1; i <= k + 1; i++) {
        var l = perX[i];
        if (!l) continue;
        for (var j = 0; j < l.length; j++) { var s = l[j]; if (Math.abs(s[0] - x) <= tol && s[1] <= ya + tol && s[2] >= yb - tol) return true; }
      }
      return false;
    }
    var groepen = {};
    lig.forEach(function (h) { var k = Math.round(h[1] / raster) + '|' + Math.round(h[2] / raster); (groepen[k] = groepen[k] || []).push(h); });
    var paren = 0;
    for (var gk in groepen) {
      if (!groepen.hasOwnProperty(gk)) continue;
      var l = groepen[gk].sort(function (a, b) { return a[0] - b[0]; });
      for (var i = 0; i < l.length; i++)
        for (var j = i + 1; j < l.length; j++) {
          if (++paren > 300000) return;
          var a = l[i], b = l[j];
          if (Math.abs(a[1] - b[1]) > tol || Math.abs(a[2] - b[2]) > tol) continue;
          if (!inMaat(a[2] - a[1], b[0] - a[0], mm, g)) continue;
          if (staandeOp(a[1], a[0], b[0]) && staandeOp(a[2], a[0], b[0])) kand.push({ x1: a[1], y1: a[0], x2: a[2], y2: b[0], bron: 'rechthoek (lijnen)' });
        }
    }
  }

  /** tekst: de inhoud van de DXF; g: {minB, maxB, minH, maxH} in mm. Geeft { w, h, mm, eenheid, p: [[x,y,x,y...]], t: [[x,y,hgt,hoek,tekst]], voorstellen, ingekort } (y omlaag, 0 linksboven). */
  function lees(tekst, g) {
    if (/^AutoCAD Binary DXF/.test(tekst)) throw fout('Dit is een binaire DXF. Sla de tekening in het tekenprogramma op als DXF (ASCII) en laad die in.');
    if (tekst.charCodeAt(0) === 0xFEFF) tekst = tekst.substring(1);
    var r = tekst.split('\n');
    var blokken = {}, model = [], sectie = null, kopVar = null, wachtSectie = false, blok = null, cur = null, poly = null, eenheden = 0, doel = null;
    function sluit(e) {
      if (e.type === 'BLOCK') return;
      if (e.type === 'LWPOLYLINE') e.dicht = (e.vlag & 1) !== 0;
      if (e.type === 'POLYLINE') { e.dicht = (e.vlag & 1) !== 0; e.p = []; poly = (e.vlag & (16 | 64)) !== 0 ? null : e; if (poly) e.type = 'LWPOLYLINE'; return; }
      if (e.type === 'VERTEX') { if (poly && (e.vlag & 128) === 0) poly.p.push([e.x, e.y, e.bulge]); return; }
      if (doel) doel.push(e);
    }
    for (var i = 0; i + 1 < r.length; i += 2) {
      var cs = r[i].trim();
      if (!/^-?\d+$/.test(cs)) throw fout('Deze DXF kan niet worden gelezen (regel ' + (i + 1) + '). Sla hem opnieuw op als DXF (ASCII).');
      var c = parseInt(cs, 10), v = r[i + 1].replace(/\r$/, '');
      if (c === 0) {
        if (cur) sluit(cur);
        cur = null;
        var vt = v.trim();
        if (vt === 'SECTION') { wachtSectie = true; continue; }
        if (vt === 'ENDSEC') { sectie = null; doel = null; continue; }
        if (vt === 'EOF') break;
        if (sectie === 'BLOCKS' && vt === 'BLOCK') { blok = { naam: '', bx: 0, by: 0, ents: [] }; cur = nieuwEnt('BLOCK'); doel = blok.ents; continue; }
        if (sectie === 'BLOCKS' && vt === 'ENDBLK') { if (blok && blok.naam.length) blokken[blok.naam.toUpperCase()] = blok; blok = null; doel = null; poly = null; continue; }
        if (vt === 'SEQEND') { if (poly && doel) doel.push(poly); poly = null; continue; }
        if (sectie === 'ENTITIES') doel = model;
        if ((sectie === 'ENTITIES' || (sectie === 'BLOCKS' && blok)) && doel) cur = nieuwEnt(vt);
        continue;
      }
      if (wachtSectie && c === 2) { sectie = v.trim().toUpperCase(); wachtSectie = false; continue; }
      if (sectie === 'HEADER') {
        if (c === 9) kopVar = v.trim();
        else if (kopVar === '$INSUNITS' && c === 70) eenheden = parseInt(v.trim(), 10) || 0;
        continue;
      }
      if (!cur) continue;
      if (cur.type === 'BLOCK') {
        if (c === 2) blok.naam = v.trim(); else if (c === 10) blok.bx = D(v); else if (c === 20) blok.by = D(v);
        continue;
      }
      zet(cur, c, v);
    }
    if (cur) sluit(cur);

    var uit = { lijnen: [], teksten: [], punten: 0, ingekort: false };
    teken(model, een(), 0, blokken, uit);
    if (!uit.lijnen.length) throw fout('In deze DXF staan geen lijnen die het programma kan tonen (lijnen, polylijnen, bogen, blokken).');
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    uit.lijnen.forEach(function (l) { for (var j = 0; j + 1 < l.length; j += 2) { minX = Math.min(minX, l[j]); maxX = Math.max(maxX, l[j]); minY = Math.min(minY, l[j + 1]); maxY = Math.max(maxY, l[j + 1]); } });
    uit.teksten.forEach(function (t) { minX = Math.min(minX, t[0]); minY = Math.min(minY, t[1]); maxY = Math.max(maxY, t[1] + t[2]); maxX = Math.max(maxX, t[0] + t[4].length * t[2] * 0.7); });
    var mm = eenheden === 1 ? 25.4 : eenheden === 2 ? 304.8 : eenheden === 5 ? 10 : eenheden === 6 ? 1000 : 1;
    var eenheid = eenheden === 1 ? 'inch' : eenheden === 2 ? 'voet' : eenheden === 5 ? 'cm' : eenheden === 6 ? 'm' : 'mm';
    if (eenheden === 0 && Math.max(maxX - minX, maxY - minY) < 100) { mm = 1000; eenheid = 'm (geschat)'; }
    var res = { w: R(Math.max(maxX - minX, 1e-6)), h: R(Math.max(maxY - minY, 1e-6)), mm: mm, eenheid: eenheid, ingekort: uit.ingekort, p: [], t: [], voorstellen: [] };
    uit.lijnen.forEach(function (l) { var f = []; for (var j = 0; j + 1 < l.length; j += 2) f.push(R(l[j] - minX), R(maxY - l[j + 1])); res.p.push(f); });
    uit.teksten.forEach(function (t) { res.t.push([R(t[0] - minX), R(maxY - t[1]), R(t[2]), R(t[3]), t[4]]); });

    // herkenning
    var kand = [], los = [];
    zoek(model, een(), 0, blokken, kand, los, mm, g);
    uitLijnen(los, kand, mm, g);
    var tol = 3 / mm, hou = [];
    kand.sort(function (a, b) { return (b.x2 - b.x1) * (b.y2 - b.y1) - (a.x2 - a.x1) * (a.y2 - a.y1); });
    for (var q = 0; q < kand.length; q++) {
      var k = kand[q];
      if (hou.some(function (h) { return k.x1 >= h.x1 - tol && k.y1 >= h.y1 - tol && k.x2 <= h.x2 + tol && k.y2 <= h.y2 + tol; })) continue;
      hou.push(k);
      if (hou.length >= 400) break;
    }
    hou.sort(function (a, b) { return (b.y2 - a.y2) || (a.x1 - b.x1); });
    hou.forEach(function (k) {
      var pts = k.pts ? k.pts.map(function (p) { return [R(p[0] - minX), R(maxY - p[1])]; })
        : [[R(k.x1 - minX), R(maxY - k.y2)], [R(k.x2 - minX), R(maxY - k.y2)], [R(k.x2 - minX), R(maxY - k.y1)], [R(k.x1 - minX), R(maxY - k.y1)]];
      res.voorstellen.push({ pts: pts, vorm: k.pts ? 'veelhoek' : 'rechthoek', bron: k.bron, b: Math.round((k.x2 - k.x1) * mm), h: Math.round((k.y2 - k.y1) * mm) });   // b en h alleen voor de verhouding; nooit als maat getoond
    });
    return res;
  }

  window.Dxf = { lees: lees };
})();
