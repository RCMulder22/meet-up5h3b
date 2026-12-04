/* Inmeten 0.6 - twee lagen: de voorbereiding (kantoor, vaste kopie 'voor' bij het vrijgeven) en de opmeting (wat de bouw vastlegt).
   Hier staat het rekenwerk zonder scherm: de vaste kopie maken, nagaan of de bouw de vorm al veranderd heeft, het afwijkingenrapport
   (het verschil tussen 'voor' en de opmeting, in gewone zinnen) en het exportbestand (JSON met een eigen versienummer en een CSV voor Excel).
   Gebruikt door opslag.js (de "server"), app.js (de schermen) en de toets.

   Let op: v, n, t en hist zijn velden van de opslag (versies). 'voor' heeft daarom eigen namen: tijd en id. */
'use strict';
(function () {
  var M = window.Maten, V = window.Vorm;
  var FASEN = ['voorbereiding', 'vrijgegeven', 'ingemeten'];
  var FASENAAM = { voorbereiding: 'Voorbereiding', vrijgegeven: 'Vrijgegeven', ingemeten: 'Ingemeten' };
  var VORMSOORTEN = ['TS', 'TO', 'Ronding/boog', 'Vulling', 'Roeden', 'Ventilatierooster'];   // wat bij de vorm hoort (de rest is meten); 0.7: roeden en rooster erbij
  // Een 'voor' van 0.6 (zonder met07) kende geen roeden (die bestonden nog niet: dus geen) en bewaarde de roosters niet: die vergelijken we dan niet.
  var VORMSOORTEN_06 = ['TS', 'TO', 'Ronding/boog', 'Vulling', 'Roeden'];
  var VORMVELDEN = ['soort', 'f', 'begin', 'eind', 'vx', 'vy', 'vulling', 'boogsoort', 'staand', 'liggend', 'roedesoort', 'plek', 'draait'];   // 1.0 wens 39: draait
  var VOORVELDEN = VORMVELDEN.concat(['breedte', 'diepte', 'dieptemaat', 'dieptevanaf', 'hout', 'positie', 'vanaf']);
  var DRAAIT = { '': 'niet ingevuld', binnen: 'naar binnen draaiend', buiten: 'naar buiten draaiend' };
  function soortenVan(vo) { return vo && vo.met07 ? VORMSOORTEN : VORMSOORTEN_06; }
  var EXPORT_VERSIE = 2;                                                              // "opmeting": 2 in het exportbestand (0.8: met het blok model en plek3d; 1 = zonder)
  var STANDAARD_MM = 50;                                                              // afwijking van de maat uit de schaal: melden vanaf 50 mm

  function kloon(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function leeg(x) { return x === undefined || x === null || x === ''; }
  function lijst(x) { return Array.isArray(x) ? x : Object.keys(x || {}).map(function (k) { return x[k]; }); }
  function getal(n) { return (Number(n) || 0).toLocaleString('nl-NL'); }
  function faseVan(p) { var s = p && p.fase && p.fase.s; return FASEN.indexOf(s) >= 0 ? s : 'voorbereiding'; }

  // ------------------------------------------------------------------ de vaste kopie 'voor'
  /** De onderdelen die bij de vorm horen (TS, TO, boog, vulling), zonder weggehaalde, op volgorde van id. */
  function vormOnderdelen(onderdelen, velden, soorten) {
    soorten = soorten || VORMSOORTEN;
    return lijst(onderdelen).filter(function (o) { return o && !o.weg && soorten.indexOf(o.soort) >= 0; })
      .map(function (o) { var r = { id: o.id }; (velden || VORMVELDEN).forEach(function (x) { r[x] = leeg(o[x]) ? null : o[x]; }); return r; })
      .sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
  }
  /** De vaste kopie van de vorm van een kozijn (omtrek, aanzicht, TS/TO, boog, vullingen). tijd en id: om bij het delen de nieuwste te nemen. */
  function voorVan(k, tijd, id, volg) {
    return { tijd: tijd, volg: Number(volg) || 0, id: id, geo: kloon(V.geoVan(k)), aanzicht: k.aanzicht ? kloon(k.aanzicht) : null, muur: k.muur ? kloon(k.muur) : null, met07: true, onderdelen: vormOnderdelen(k.onderdelen, VOORVELDEN) };
  }
  /** Een sleutel voor de vorm: gelijk = de bouw heeft niets aan de vorm veranderd. soorten: welke onderdelen meetellen (een 'voor' van 0.6: zonder roosters). */
  function sleutel(x, soorten) {
    var g = x.geo && (x.geo.soort === 'ellips' || (x.geo.hoeken && x.geo.hoeken.length >= 3)) ? x.geo : V.geoVan(x);
    var gg = g.soort === 'ellips' ? (g.hoek ? { s: 'e', c: g.c, rx: g.rx, ry: g.ry, d: g.hoek } : { s: 'e', c: g.c, rx: g.rx, ry: g.ry }) : { s: 'h', h: g.hoeken, b: g.bogen || {} };
    return JSON.stringify({ g: gg, a: x.aanzicht && x.aanzicht.hoeken ? x.aanzicht.hoeken : null, m: x.muur && x.muur.n ? x.muur.n : null, o: vormOnderdelen(x.onderdelen, null, soorten).map(function (o) { return VORMVELDEN.map(function (v) { return o[v]; }).concat([o.id]); }) });
  }
  /** Heeft de bouw (of wie dan ook na de vrijgave) de vorm van dit kozijn veranderd ten opzichte van 'voor'? */
  function vormAnders(k) { if (!(k && k.voor)) return false; var s = soortenVan(k.voor); return sleutel(k, s) !== sleutel(k.voor, s); }
  /** Verandert deze wijziging van een onderdeel de vorm? (oud = het onderdeel nu of null, nieuw = zoals het wordt, of null = weg) */
  function raaktVorm(oud, nieuw) {
    var s = (nieuw || oud || {}).soort;
    if (VORMSOORTEN.indexOf(s) < 0) return false;
    if (!oud || oud.weg) return !!nieuw && !nieuw.weg;
    if (!nieuw || nieuw.weg) return true;
    return VORMVELDEN.some(function (v) { return (leeg(oud[v]) ? null : oud[v]) !== (leeg(nieuw[v]) ? null : nieuw[v]); });
  }
  /** 'voor' uit een bestand nakijken; geeft een schone kopie of null. */
  function controleerVoor(x, w, h) {
    if (!x || typeof x !== 'object') return null;
    var r = { tijd: String(x.tijd || '').substring(0, 25), volg: isFinite(Number(x.volg)) ? Number(x.volg) : 0, id: String(x.id || '').substring(0, 40), geo: null, aanzicht: null };
    try { r.geo = V.controleerGeo(x.geo, w, h); } catch (e) { return null; }
    if (x.aanzicht) r.aanzicht = V.controleerAanzicht(x.aanzicht);
    if (x.met07) { r.muur = x.muur ? V.controleerMuur(x.muur) : null; r.met07 = true; }   // 0.7 (zelfde volgorde als voorVan)
    r.onderdelen = [];
    r.onderdelen = (Array.isArray(x.onderdelen) ? x.onderdelen : []).filter(function (o) { return o && /^[A-Za-z0-9_\-]{6,64}$/.test(String(o.id || '')) && VORMSOORTEN.indexOf(o.soort) >= 0; }).slice(0, 80).map(function (o) {
      var y = { id: String(o.id) };
      VOORVELDEN.forEach(function (v) { var w2 = o[v]; y[v] = leeg(w2) ? null : typeof w2 === 'number' ? (isFinite(w2) ? w2 : null) : String(w2).substring(0, 64); });
      return y;
    });
    if (x.kp !== undefined) r.kp = x.kp === null || x.kp === '' ? null : String(x.kp).substring(0, 12);   // 0.8: het koppelnummer bij het vrijgeven (na de onderdelen, zoals zetVoor)
    if (x.fase !== undefined) r.fase = x.fase === null || x.fase === '' ? null : String(x.fase).substring(0, 40);   // 0.9: de fase bij het vrijgeven
    return r;
  }
  /** Bij het delen: welke 'voor' blijft staan. De nieuwste (volgnummer: de tijd in microseconden, altijd oplopend; daarna id) wint; nooit een botsing. */
  function nieuwsteVoor(a, b) {
    if (!b) return a || null;
    if (!a) return b;
    var x = Number(a.volg) || 0, y = Number(b.volg) || 0;
    if (y > x || (y === x && (b.tijd > a.tijd || (b.tijd === a.tijd && b.id > a.id)))) return b;
    return a;
  }

  // ------------------------------------------------------------------ gemeten maat en eenheden
  function heel(s) { return M.heel(s); }
  /** De gemeten breedte en hoogte van het kozijn: buiten sponning vanuit buiten, anders binnen sponning, anders vanuit binnen. */
  function gemeten(k) {
    function eerste(paren) {
      for (var i = 0; i < paren.length; i++) {
        var w = paren[i][1].map(function (s) { return heel(M.waarde(k, s)); }).filter(function (x) { return x !== null; });
        if (w.length) return { mm: Math.max.apply(null, w), bron: paren[i][0] };
      }
      return null;
    }
    var b = eerste([['buiten sponning, vanuit buiten', ['bu_b_boven', 'bu_b_onder']], ['binnen sponning, vanuit buiten', ['b_boven', 'b_onder']], ['buiten sponning, vanuit binnen', ['vb.bu_b_boven', 'vb.bu_b_onder']], ['binnen sponning, vanuit binnen', ['vb.b_boven', 'vb.b_onder']]]);
    var h = eerste([['buiten sponning, vanuit buiten', ['bu_h_links', 'bu_h_rechts']], ['binnen sponning, vanuit buiten', ['h_links', 'h_rechts']], ['buiten sponning, vanuit binnen', ['vb.bu_h_links', 'vb.bu_h_rechts']], ['binnen sponning, vanuit binnen', ['vb.h_links', 'vb.h_rechts']]]);
    // een boog bovenop: de hoogtematen gaan tot de aanzet (V36); de totale hoogte = hoogte + pijl van dezelfde set (onbekend zonder pijl)
    var boog = lijst(k.onderdelen).filter(function (o) { return o && !o.weg && o.soort === 'Ronding/boog' && o.boogsoort !== 'in'; })[0];
    if (boog && h) {
      var pre = h.bron.indexOf('vanuit binnen') >= 0 ? 'vb.' : '', pijl = heel(M.waarde(k, pre + 'o.' + boog.id + (h.bron.indexOf('buiten sponning') === 0 ? '.bu_pijl' : '.pijl')));
      if (pijl === null) h = null; else h = { mm: h.mm + pijl, bron: h.bron + ' + pijl van de boog' };
    }
    return { b: b ? b.mm : null, h: h ? h.mm : null, bronB: b ? b.bron : '', bronH: h ? h.bron : '' };
  }
  /** Een afstand in de tekening als tekst: in mm als de tekening geschaald is, anders als deel van de breedte of hoogte van het kozijn. */
  function maatTekst(d, as, t, ref) {
    var s = t && t.schaal;
    if (s && s.x > 0 && s.y > 0) return getal(Math.round(Math.abs(d) * (as === 'x' ? s.x : s.y))) + ' mm';
    return 'ongeveer ' + Math.max(1, Math.round(100 * Math.abs(d) / (ref || 1))) + '% van de ' + (as === 'x' ? 'breedte' : 'hoogte');
  }

  // ------------------------------------------------------------------ het afwijkingenrapport
  /** De sprongen in een omtrek (na Stretch deel): elke rechte rand binnen het kader. Geeft { 'onderzijde links': diepte } (tekeningeenheden). */
  function sprongen(g) {
    var r = {};
    if (!g || g.soort !== 'hoeken') return r;
    var h = g.hoeken, K = V.kader(h), w = K[2] - K[0], hh = K[3] - K[1], tol = Math.max(w, hh) * 0.005, N = 40;   // de hoekpunten zonder bogen: een boog is iets anders
    // langs elke zijde van het kader kijken hoe ver de omtrek naar binnen ligt; een stuk dat naar binnen ligt is een sprong
    var alle = [];
    function zijde(naam, as, richting, plek, diepte) {
      var cur = null;
      for (var i = 0; i < N; i++) {
        var f = (i + 0.5) / N, d = diepte(f);
        if (d > tol) { if (cur && Math.abs(cur.d - d) <= tol) { cur.b = f; cur.ib = i; } else { cur = { naam: naam, as: as, richting: richting, plek: plek, a: f, b: f, ia: i, ib: i, d: d }; alle.push(cur); } } else cur = null;
      }
    }
    zijde('onderzijde', 'y', 'hoger', ['links', 'rechts'], function (f) { var s = V.snijV(h, K[0] + f * w); return s ? K[3] - s[1] : 0; });
    zijde('bovenzijde', 'y', 'lager', ['links', 'rechts'], function (f) { var s = V.snijV(h, K[0] + f * w); return s ? s[0] - K[1] : 0; });
    zijde('linkerzijde', 'x', 'naar rechts', ['boven', 'onder'], function (f) { var s = V.snijU(h, K[1] + f * hh); return s ? s[0] - K[0] : 0; });
    zijde('rechterzijde', 'x', 'naar links', ['boven', 'onder'], function (f) { var s = V.snijU(h, K[1] + f * hh); return s ? K[2] - s[1] : 0; });
    // een uitsparing op een hoek zie je vanaf twee zijden: tel hem bij de zijde waar het stuk het langst is (het stuk dat verschoven is)
    function opHoek(naam, eind) { return alle.filter(function (s) { return s.naam === naam && (eind ? s.ib === N - 1 : s.ia === 0); })[0]; }
    [['onderzijde', 0, 'linkerzijde', 1], ['onderzijde', 1, 'rechterzijde', 1], ['bovenzijde', 0, 'linkerzijde', 0], ['bovenzijde', 1, 'rechterzijde', 0]].forEach(function (c) {
      var x = opHoek(c[0], c[1]), y = opHoek(c[2], c[3]);
      if (x && y) { if ((y.b - y.a) > (x.b - x.a)) x.weg = true; else y.weg = true; }
    });
    alle.forEach(function (s) { if (s.weg) return; var sl = s.naam + ' ' + ((s.a + s.b) / 2 < 0.5 ? s.plek[0] : s.plek[1]); r[sl] = { d: Math.max(s.d, r[sl] ? r[sl].d : 0), as: s.as, richting: s.richting }; });
    return r;
  }
  function aantalBogen(g) { return g.soort === 'hoeken' ? Object.keys(g.bogen || {}).filter(function (i) { return Number(g.bogen[i]); }).length : 0; }
  /** 1.2.1 (B12): de plek van een vak in woorden uit de indeling zelf (links, rechts, midden; boven, onder), zodat het linker van twee vakken "links" heet
      ook als de TS niet in het midden staat. Lukt dat niet, dan plekWoord. */
  function vakWoord(k, o) {
    try {
      var I = V.indeling(k), x = I.vullingen.filter(function (y) { return y.o.id === o.id; })[0], R = I.R, vak = x && x.vak >= 0 ? I.vakken[x.vak] : null;
      if (!vak || I.vakken.length < 2) return plekWoord(o.vx, o.vy);
      var w = R.x2 - R.x1, h = R.yb - R.yt, u1 = (vak.kader[0] - R.x1) / w, u2 = (vak.kader[2] - R.x1) / w, t1 = (vak.kader[1] - R.yt) / h, t2 = (vak.kader[3] - R.yt) / h, e = 0.02;
      var hw = u1 <= e && u2 >= 1 - e ? '' : u1 <= e ? 'links' : u2 >= 1 - e ? 'rechts' : 'midden', vw = t1 <= e && t2 >= 1 - e ? '' : t1 <= e ? 'boven' : t2 >= 1 - e ? 'onder' : 'midden';
      var r = [hw, vw].filter(function (s) { return s; }).join(' ').replace('midden midden', 'midden');
      return r || plekWoord(o.vx, o.vy);
    } catch (e2) { return plekWoord(o.vx, o.vy); }
  }
  function plekWoord(vx, vy) {
    var a = Number(vx), b = Number(vy), h = !isFinite(a) ? '' : a < 0.4 ? 'links' : a > 0.6 ? 'rechts' : 'midden', v = !isFinite(b) ? '' : b < 0.4 ? 'onder' : b > 0.6 ? 'boven' : '';
    return [h, v].filter(function (x) { return x; }).join(' ') || 'midden';
  }
  /** Het verschil tussen 'voor' en de opmeting, per kozijn in gewone zinnen.
      k = het kozijn zoals de schermen het zien (onderdelen als lijst, velden, voor, bouw, vv); t = de tekening; mm = vanaf hoeveel mm een maat afwijkt.
      Geeft [{ soort, tekst }]; soort: nieuw, vervalt, vorm, ts, boog, vulling, aanzicht, maat. */
  function afwijkingen(k, t, mm) {
    var r = [];
    function zeg(soort, tekst) { r.push({ soort: soort, tekst: tekst }); }
    if (k.bouw) { zeg('nieuw', 'Nieuw op de bouw (niet voorbereid door kantoor)'); return r; }
    if (k.vv && k.vv.aan) { zeg('vervalt', 'Vervalt / niet aanwezig' + (k.vv.opm ? ': ' + k.vv.opm : '')); return r; }
    var vo = k.voor;
    if (!vo) return r;
    var vg = vo.geo, ng = V.geoVan(k), vK = V.romp(vg), nK = V.romp(ng), vw = vK[2] - vK[0], vh = vK[3] - vK[1], tol = Math.max(vw, vh) * 0.01;
    // de vorm
    if (vg.soort !== ng.soort) zeg('vorm', 'Vorm veranderd: ' + V.vormNaam(vg) + ' wordt ' + V.vormNaam(ng));
    else {
      var dl = nK[0] - vK[0], dr = nK[2] - vK[2], dt = nK[1] - vK[1], db = nK[3] - vK[3];
      if (Math.abs(dl - dr) <= tol && Math.abs(dt - db) <= tol && (Math.abs(dl) > tol || Math.abs(dt) > tol)) {
        var w = [];
        if (Math.abs(dl) > tol) w.push(maatTekst(dl, 'x', t, vw) + (dl > 0 ? ' naar rechts' : ' naar links'));
        if (Math.abs(dt) > tol) w.push(maatTekst(dt, 'y', t, vh) + (dt < 0 ? ' omhoog' : ' omlaag'));
        zeg('vorm', 'Verplaatst: ' + w.join(', '));
      } else {
        if (dt < -tol) zeg('vorm', 'Bovenzijde ' + maatTekst(dt, 'y', t, vh) + ' hoger'); else if (dt > tol) zeg('vorm', 'Bovenzijde ' + maatTekst(dt, 'y', t, vh) + ' lager');
        if (db > tol) zeg('vorm', 'Onderzijde ' + maatTekst(db, 'y', t, vh) + ' lager'); else if (db < -tol) zeg('vorm', 'Onderzijde ' + maatTekst(db, 'y', t, vh) + ' hoger');
        if (dl < -tol) zeg('vorm', 'Linkerzijde ' + maatTekst(dl, 'x', t, vw) + ' naar links (breder)'); else if (dl > tol) zeg('vorm', 'Linkerzijde ' + maatTekst(dl, 'x', t, vw) + ' naar rechts (smaller)');
        if (dr > tol) zeg('vorm', 'Rechterzijde ' + maatTekst(dr, 'x', t, vw) + ' naar rechts (breder)'); else if (dr < -tol) zeg('vorm', 'Rechterzijde ' + maatTekst(dr, 'x', t, vw) + ' naar links (smaller)');
      }
      if (ng.soort === 'hoeken') {
        var sv = sprongen(vg), sn = sprongen(ng);
        Object.keys(sn).forEach(function (s) {
          var x = sn[s], ref = x.as === 'x' ? vw : vh;
          if (!sv[s]) zeg('vorm', 'Sprong erbij: ' + s + ' ' + maatTekst(x.d, x.as, t, ref) + ' ' + x.richting);
          else if (Math.abs(sv[s].d - x.d) > tol) zeg('vorm', 'Sprong ' + s + ': was ' + maatTekst(sv[s].d, x.as, t, ref) + ', nu ' + maatTekst(x.d, x.as, t, ref) + ' ' + x.richting);
        });
        Object.keys(sv).forEach(function (s) { if (!sn[s]) zeg('vorm', 'Sprong ' + s + ' weg (weer recht)'); });
        var bv = aantalBogen(vg), bn = aantalBogen(ng);
        if (bn > bv) zeg('boog', bn - bv === 1 ? 'Boog erbij (in de omtrek)' : (bn - bv) + ' bogen erbij (in de omtrek)');
        else if (bn < bv) zeg('boog', bv - bn === 1 ? 'Boog weg (in de omtrek)' : (bv - bn) + ' bogen weg (in de omtrek)');
      }
      if (!r.length && sleutel({ geo: vg, onderdelen: [] }) !== sleutel({ geo: ng, onderdelen: [] })) zeg('vorm', 'Vorm aangepast');
    }
    if (JSON.stringify(vo.aanzicht ? vo.aanzicht.hoeken : null) !== JSON.stringify(k.aanzicht ? k.aanzicht.hoeken : null)) zeg('aanzicht', 'Aanzicht aangepast (bijvoorbeeld een hoger zijlicht)');
    if (JSON.stringify(vo.muur && vo.muur.n ? vo.muur.n : null) !== JSON.stringify(k.muur && k.muur.n ? k.muur.n : null)) zeg('vorm', 'Buitenzijde omgedraaid (links en rechts gewisseld)');   // 0.7
    // TS en TO, boog, vulling; 0.7: roeden en rooster (een 'voor' van 0.6 zonder roosters)
    var oud = {}, nu = {}, soorten = soortenVan(vo), F = V.muurFrame(k);
    vo.onderdelen.forEach(function (o) { if (soorten.indexOf(o.soort) >= 0) oud[o.id] = o; });
    vormOnderdelen(k.onderdelen, VOORVELDEN, soorten).forEach(function (o) { nu[o.id] = o; });
    function naam(o, l) {
      var zelf = l.filter(function (x) { return x.soort === o.soort; }).sort(function (a, b) { return (Number(a.f) || 0.5) - (Number(b.f) || 0.5); });
      return zelf.length > 1 ? ' ' + M.soortNaam(o.soort) + (zelf.indexOf(o) + 1) : '';
    }
    var lo = lijst(oud), ln = lijst(nu);
    function plekTs(o, R) { var f = leeg(o.f) ? 0.5 : Number(o.f); return o.soort === 'TS' ? R[0] + f * (R[2] - R[0]) : R[3] - f * (R[3] - R[1]); }
    ln.forEach(function (o) {
      var a = oud[o.id];
      if (o.soort === 'TS' || o.soort === 'TO') {
        var wat = o.soort === 'TS' ? 'Tussenstijl' : 'Tussendorpel';
        if (!a) { zeg('ts', wat + naam(o, ln) + ' erbij' + (o.positie ? ' (' + getal(o.positie) + ' mm vanaf ' + (o.vanaf || (o.soort === 'TS' ? 'links' : 'onder')) + ')' : !leeg(o.f) ? ' (op ongeveer ' + Math.round(Number(o.f) * 100) + '% vanaf ' + (o.soort === 'TS' ? 'links' : 'onder') + ')' : '')); return; }
        var d = plekTs(o, nK) - plekTs(a, vK), ref = o.soort === 'TS' ? vw : vh;
        if (F) {   // 0.7: een kozijn uit een plattegrond langs een muur: de plek langs de breedte (in mm uit de schaal, of in procenten)
          var df = (leeg(o.f) ? 0.5 : Number(o.f)) - (leeg(a.f) ? 0.5 : Number(a.f)), pm = V.platMaat(t, k);
          if (o.soort === 'TS' && Math.abs(df) > 0.01) zeg('ts', wat + naam(o, ln) + ' verplaatst: ' + (pm ? getal(Math.round(Math.abs(df) * pm[0])) + ' mm' : 'ongeveer ' + Math.round(100 * Math.abs(df)) + '% van de breedte') + (df > 0 ? ' naar rechts' : ' naar links'));
          else if (o.soort === 'TS' && (a.begin !== o.begin || a.eind !== o.eind)) zeg('ts', wat + naam(o, ln) + ': sluit nu anders aan');
          else if (o.soort === 'TO' && Math.abs(df) > 0.01) zeg('ts', wat + naam(o, ln) + ' verplaatst: ongeveer ' + Math.round(100 * Math.abs(df)) + '% van de hoogte' + (df > 0 ? ' omhoog' : ' omlaag'));
          return;
        }
        if (Math.abs(d) > ref * 0.01) zeg('ts', wat + naam(o, ln) + ' verplaatst: ' + maatTekst(d, o.soort === 'TS' ? 'x' : 'y', t, ref) + (o.soort === 'TS' ? (d > 0 ? ' naar rechts' : ' naar links') : (d < 0 ? ' omhoog' : ' omlaag')));
        else if (a.begin !== o.begin || a.eind !== o.eind) zeg('ts', wat + naam(o, ln) + ': sluit nu anders aan');
      }
      if (o.soort === 'Roeden') {   // 0.7 wens 13
        var rn = (Number(o.staand) || 0) + ' staand, ' + (Number(o.liggend) || 0) + ' liggend';
        if (!a) zeg('roeden', 'Roeden erbij (' + plekWoord(o.vx, o.vy) + '): ' + rn);
        else if ((Number(a.staand) || 0) !== (Number(o.staand) || 0) || (Number(a.liggend) || 0) !== (Number(o.liggend) || 0)) zeg('roeden', 'Roeden anders (' + plekWoord(o.vx, o.vy) + '): ' + (Number(a.staand) || 0) + ' staand, ' + (Number(a.liggend) || 0) + ' liggend wordt ' + rn);
        else if ((a.roedesoort || '') !== (o.roedesoort || '')) zeg('roeden', 'Roeden (' + plekWoord(o.vx, o.vy) + '): soort ' + (a.roedesoort || 'onbekend') + ' wordt ' + (o.roedesoort || 'onbekend'));
      }
      if (o.soort === 'Ventilatierooster') {   // 0.7 wens 14
        if (!a) zeg('rooster', 'Ventilatierooster erbij' + (leeg(o.vx) ? '' : ' (' + plekWoord(o.vx, o.vy) + ', ' + (V.ROOSTERNAAM[o.plek || 'glas']) + ')'));
        else if ((a.plek || 'glas') !== (o.plek || 'glas')) zeg('rooster', 'Ventilatierooster nu ' + V.ROOSTERNAAM[o.plek || 'glas'] + ' (was ' + V.ROOSTERNAAM[a.plek || 'glas'] + ')');
        else if (!leeg(o.vx) && !leeg(a.vx) && plekWoord(o.vx, o.vy) !== plekWoord(a.vx, a.vy)) zeg('rooster', 'Ventilatierooster verplaatst: ' + plekWoord(a.vx, a.vy) + ' wordt ' + plekWoord(o.vx, o.vy));
      }
      if (o.soort === 'Ronding/boog') {
        if (!a) zeg('boog', 'Boog erbij (' + (o.boogsoort === 'in' ? 'binnen de hoogte' : 'bovenop') + ')');
        else if ((a.boogsoort || 'op') !== (o.boogsoort || 'op')) zeg('boog', 'Boog nu ' + (o.boogsoort === 'in' ? 'binnen de hoogte' : 'bovenop') + ' (was ' + (a.boogsoort === 'in' ? 'binnen de hoogte' : 'bovenop') + ')');
      }
      if (o.soort === 'Vulling') {
        var vwd = vakWoord(k, o);
        if (!a) zeg('vulling', 'Vulling erbij (' + vwd + '): ' + o.vulling);
        else if (a.vulling !== o.vulling) zeg('vulling', 'Vulling anders (' + vwd + '): ' + a.vulling + ' wordt ' + o.vulling);
        else if ((a.draait || '') !== (o.draait || '')) zeg('vulling', 'Draairichting anders (' + vwd + '): ' + DRAAIT[a.draait || ''] + ' wordt ' + DRAAIT[o.draait || '']);   // 1.0 wens 39
      }
    });
    lo.forEach(function (a) {
      if (nu[a.id]) return;
      if (a.soort === 'TS' || a.soort === 'TO') zeg('ts', (a.soort === 'TS' ? 'Tussenstijl' : 'Tussendorpel') + naam(a, lo) + ' weg');
      if (a.soort === 'Ronding/boog') zeg('boog', 'Boog weg');
      if (a.soort === 'Vulling') zeg('vulling', 'Vulling weg (' + plekWoord(a.vx, a.vy) + '): ' + a.vulling);
      if (a.soort === 'Roeden') zeg('roeden', 'Roeden weg (' + plekWoord(a.vx, a.vy) + ')');
      if (a.soort === 'Ventilatierooster') zeg('rooster', 'Ventilatierooster weg' + (leeg(a.vx) ? '' : ' (' + plekWoord(a.vx, a.vy) + ')'));
    });
    // de gemeten maat tegen de maat uit de schaal van de tekening (alleen als er geschaald is); 0.7: in een plattegrond langs de muur
    var em = t ? (F ? V.platMaat(t, { geo: vg, muur: vo.muur || k.muur, onderdelen: [] }) : V.echteMaat(t, vK)) : null, x = Number(mm) > 0 ? Number(mm) : STANDAARD_MM;
    if (em) {
      var g = gemeten(k), plat = t.gebruik === 'plattegrond';
      if (g.b !== null && Math.abs(g.b - em[0]) > x) zeg('maat', 'Breedte gemeten ' + getal(g.b) + ' mm, uit de tekening ' + getal(em[0]) + ' mm (' + (g.b > em[0] ? '+' : '-') + getal(Math.abs(g.b - em[0])) + ')');
      if (!plat && g.h !== null && Math.abs(g.h - em[1]) > x) zeg('maat', 'Hoogte gemeten ' + getal(g.h) + ' mm, uit de tekening ' + getal(em[1]) + ' mm (' + (g.h > em[1] ? '+' : '-') + getal(Math.abs(g.h - em[1])) + ')');
    }
    return r;
  }

  // ------------------------------------------------------------------ de opmeting op de tekening: het kozijn op zijn gemeten maat (vast punt linksonder)
  /** De omtrek van het kozijn zoals het op het werk is vastgelegd, in tekeningeenheden. Is de tekening geschaald en zijn breedte en hoogte
      gemeten, dan op de gemeten maat met linksonder als vast punt (plattegrond: alleen de breedte). Geeft { pts, opMaat }. */
  function opmetingOmtrek(k, t) {
    var g = V.geoVan(k), pts = k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(g), K = V.romp(g), s = t && t.schaal;
    if (!s || !(s.x > 0) || !(s.y > 0) || k.bouw) return { pts: pts, opMaat: false };
    var m = gemeten(k), plat = t.gebruik === 'plattegrond';
    if (m.b === null || (!plat && m.h === null)) return { pts: pts, opMaat: false };
    var F = plat ? V.muurFrame(k) : null, pm = F ? V.platMaat(t, k) : null;
    if (F && pm && pm[0] > 0) {   // 0.7: langs de muur op de gemeten breedte, vast punt links (gezien van buiten)
      var fb = m.b / pm[0];
      return { pts: pts.map(function (p) { var ds = ((p[0] * F.u[0] + p[1] * F.u[1]) - F.s0) * (fb - 1); return [p[0] + F.u[0] * ds, p[1] + F.u[1] * ds]; }), opMaat: true };
    }
    var fx = (m.b / s.x) / ((K[2] - K[0]) || 1), fy = plat ? 1 : (m.h / s.y) / ((K[3] - K[1]) || 1);
    return { pts: pts.map(function (p) { return [K[0] + (p[0] - K[0]) * fx, K[3] - (K[3] - p[1]) * fy]; }), opMaat: true };
  }
  /** De voorbereide omtrek (uit 'voor'), of null voor een kozijn dat de bouw nieuw heeft gemaakt. */
  function voorOmtrek(k) { return k.voor && k.voor.geo ? V.omtrek(k.voor.geo) : (k.bouw ? null : (k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(V.geoVan(k)))); }

  // ------------------------------------------------------------------ het exportbestand
  function r1(x) { return Math.round(x * 10) / 10; }
  function zijdeMaten(k) {
    var r = { buiten: [], binnen: [], kozijn: [] };
    Object.keys(k.velden || {}).sort().forEach(function (s) {
      var w = M.waarde(k, s);
      if (!w) return;
      var v = M.zoek(s), binnen = s.indexOf(M.ZIJDE_BINNEN) === 0, kaal = binnen ? s.substring(M.ZIJDE_BINNEN.length) : s, d = M.zoek(kaal);
      if (v && v.groep === 'Kozijnhout') return;
      var x = { sleutel: kaal, label: d ? d.label : kaal, waarde: v && v.soort === 'getal' ? Number(w) : w };
      if (binnen) r.binnen.push(x); else if (M.isZijdeMaat(s)) r.buiten.push(x); else r.kozijn.push(x);
    });
    return r;
  }
  /** 0.7: een kozijn uit een plattegrond: de muurrichting en de buitenzijde (y omhoog, zoals de plek), de breedte langs de muur uit de schaal, en of hoogte en vorm nog open zijn. */
  /** 1.0: de naam van de fase van een kozijn (met de hand of uit een vlak), of null. Zonder berekende fase: het veld zelf (0.9). */
  function faseNaam(k) {
    if (k.faseNu) return k.faseNu.naam || null;
    return k.fase && k.fase !== '-' ? k.fase : null;
  }
  function platInfo(k, t) {
    var F = V.muurFrame(k), pm = F ? V.platMaat(t, k) : null, g = gemeten(k);
    return { buitenzijde: F ? [Math.round(F.n[0] * 1000) / 1000, Math.round(-F.n[1] * 1000) / 1000] : null, muur: F ? [Math.round(F.u[0] * 1000) / 1000, Math.round(-F.u[1] * 1000) / 1000] : null,
      breedte_tekening_mm: pm ? pm[0] : null, diepte_tekening_mm: pm ? pm[1] : null, hoogte_en_vorm_open: g.h === null };
  }
  /** Het exportbestand van een project. z = het project zoals de opslag het geeft (projectVoor), met de kozijnen en tekeningen.
      Geeft het object (JSON). opt: { versie, gemaakt, mm, zijdeRegel, compleet, van }. */
  function exportObject(z, opt) {
    opt = opt || {};
    var tk = {}; z.tekeningen.forEach(function (t) { tk[t.id] = t; });
    var p = z.project, mm = Number(opt.mm) > 0 ? Number(opt.mm) : STANDAARD_MM;
    var KP = window.Koppel, kres = KP ? KP.bereken(z) : null;   // 0.8: het xyz-model uit de koppelingen (of geen)
    var kozijnen = z.kozijnen.slice().sort(function (a, b) { return M.merkVolgorde(a.merk, b.merk); }).map(function (k) {
      var t = tk[k.tekening] || {}, s = t.schaal, g = V.geoVan(k), K = V.romp(g), I = V.indeling(k), m = gemeten(k), plat = t.gebruik === 'plattegrond';
      var w = K[2] - K[0] || 1, h = K[3] - K[1] || 1, ky = V.ky(t);
      // de vorm: de omtrek vanaf linksonder (y omhoog), in mm als breedte en hoogte gemeten zijn, anders in verhouding (0..1 van breedte en hoogte)
      var norm = plat && k.aanzicht ? V.aanzichtVan(k).map(function (q) { return [q[0], 1 - q[1]]; })
        : (k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(g)).map(function (q) { return [(q[0] - K[0]) / w, (K[3] - q[1]) / h]; });
      var inMm = m.b !== null && m.h !== null;
      var vorm = { soort: k.vorm === 'veelhoek' ? 'vorm' : (k.vorm || 'rechthoek'), eenheid: inMm ? 'mm' : 'verhouding', breedte: inMm ? m.b : 1, hoogte: inMm ? m.h : r1(100 * h * ky / w) / 100,
        omtrek: norm.map(function (q) { return inMm ? [Math.round(q[0] * m.b), Math.round(q[1] * m.h)] : [Math.round(q[0] * 10000) / 10000, Math.round(q[1] * 10000) / 10000]; }),
        bogen: g.soort === 'hoeken' ? Object.keys(g.bogen || {}).filter(function (i) { return Number(g.bogen[i]); }).map(function (i) { return { rand: Number(i), pijl_verhouding: Math.round(1000 * g.bogen[i] / h) / 1000 }; }) : [] };
      if (g.soort === 'ellips') vorm.draaihoek = Number(g.hoek) || 0;   // 1.0 wens 37: een schuin ovaal (graden, tegen de klok in vanuit buiten gezien negatief; 0 = recht)
      var tel = { TS: 0, TO: 0 };
      var tussen = k.onderdelen.filter(function (o) { return o.soort === 'TS' || o.soort === 'TO'; }).sort(function (a, b) { return a.soort < b.soort ? 1 : a.soort > b.soort ? -1 : (Number(a.f) || 0.5) - (Number(b.f) || 0.5); }).map(function (o) {
        var f = leeg(o.f) ? null : Number(o.f), maat = o.soort === 'TS' ? m.b : m.h, rec = { id: o.id, soort: o.soort, naam: M.soortNaam(o.soort) + (++tel[o.soort]) };
        rec.plek_mm = o.positie ? Number(o.positie) : null; rec.plek_vanaf = o.positie ? (o.vanaf || (o.soort === 'TS' ? 'links' : 'onder')) : null;
        rec.plek_verhouding = f; rec.plek_geschat_mm = !o.positie && f !== null && maat ? Math.round(f * maat) : null;
        rec.breedte_mm = o.breedte ? Number(o.breedte) : null;
        rec.diepte = o.diepte ? { soort: o.diepte === 'terug' ? 'terugliggend' : 'uitstekend', mm: o.dieptemaat ? Number(o.dieptemaat) : null, vanaf: o.dieptevanaf || 'buiten' } : null;
        rec.kozijnhout = o.hout || null; rec.begin = o.begin || null; rec.eind = o.eind || null;
        return rec;
      });
      var KV = k.muur ? [0, 0, 1, 1] : K, wv = KV[2] - KV[0] || 1, hv = KV[3] - KV[1] || 1;   // 0.7: een kozijn uit een plattegrond langs een muur: de vakken van het aanzicht
      var vakken = I.vakken.map(function (v, i) {
        return { nr: i + 1, vulling: v.vulling ? v.vulling.vulling : null, draait: v.vulling && v.vulling.draait ? (v.vulling.draait === 'binnen' ? 'BI' : 'BU') : null, vulling_groep: v.vulling ? V.vulGroep(v.vulling.vulling) || null : null, kader_verhouding: [(v.kader[0] - KV[0]) / wv, (KV[3] - v.kader[3]) / hv, (v.kader[2] - KV[0]) / wv, (KV[3] - v.kader[1]) / hv].map(function (x) { return Math.round(x * 10000) / 10000; }) };
      });
      // 0.7 wens 13: de roeden per vak, met de verdeling (gelijk, of de ingevulde maat per zijde)
      var roeden = V.roedenVan(k, I).map(function (x) {
        var id = x.o.id;
        function maten(pre, s, n) { var l = []; for (var i = 1; i <= n; i++) l.push(heel(M.waarde(k, pre + 'o.' + id + '.' + s + i))); return l; }
        return { id: id, vak: x.vak >= 0 ? x.vak + 1 : null, staand: x.staand, liggend: x.liggend, verdeling: 'gelijk tenzij een maat is ingevuld', breedte_mm: x.o.breedte ? Number(x.o.breedte) : null, soort: x.o.roedesoort || null,
          plek_verhouding: { staand: V.roedePlekken(x.staand), liggend: V.roedePlekken(x.liggend) },
          buiten: { staand_mm: maten('', 'rs', x.staand), liggend_mm: maten('', 'rl', x.liggend) }, binnen: { staand_mm: maten('vb.', 'rs', x.staand), liggend_mm: maten('vb.', 'rl', x.liggend) } };
      });
      var km = V.kruismaten(k, I).map(function (x) {
        var id = x.o.id;
        var r = { id: id, vak: x.vak >= 0 ? x.vak + 1 : 'heel kozijn', werk: x.o.werk === 'buiten' ? 'buitenwerks' : 'binnenwerks',
          buiten: { d1: heel(M.waarde(k, 'o.' + id + '.d1')), d2: heel(M.waarde(k, 'o.' + id + '.d2')) }, binnen: { d1: heel(M.waarde(k, 'vb.o.' + id + '.d1')), d2: heel(M.waarde(k, 'vb.o.' + id + '.d2')) } };
        // 1.2.6 (wens 85): de vakmaatvoering van dit vak (breedte boven/midden/onder, hoogte links/midden/rechts), alleen wat is ingevuld
        (M.VAKMATEN || []).forEach(function (s) {
          var b = heel(M.waarde(k, 'o.' + id + '.' + s)), bi = heel(M.waarde(k, 'vb.o.' + id + '.' + s));
          if (b !== null) r.buiten[s] = b;
          if (bi !== null) r.binnen[s] = bi;
        });
        return r;
      });
      var roosters = k.onderdelen.filter(function (o) { return o.soort === 'Ventilatierooster'; }).map(function (o) {
        var rv = V.roosterVak(o, I);   // 0.7 wens 14: het vak en de plek; zonder breedte = over de hele vakbreedte
        return { id: o.id, vak: rv >= 0 ? rv + 1 : null, plek: o.vx === undefined || o.vx === '' ? null : V.ROOSTERNAAM[o.plek || 'glas'], over_hele_vakbreedte: !heel(M.waarde(k, 'o.' + o.id + '.b')),
          plek_mm: o.positie ? Number(o.positie) : null, plek_vanaf: o.vanaf || null, hoogte_mm: heel(M.waarde(k, 'o.' + o.id + '.h')), breedte_mm: heel(M.waarde(k, 'o.' + o.id + '.b')), opmerking: o.opm || '' };
      });
      var bogen = k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog'; }).map(function (o) {
        return { id: o.id, soort: o.boogsoort === 'in' ? 'binnen de hoogte' : 'bovenop', aanzet_mm: o.positie ? Number(o.positie) : null, aanzet_vanaf: o.positie ? o.vanaf || 'onder' : null,
          pijl_binnen_sponning: heel(M.waarde(k, 'o.' + o.id + '.pijl')), pijl_buiten_sponning: heel(M.waarde(k, 'o.' + o.id + '.bu_pijl')) };
      });
      var hout = {};
      [['LS', 'hout_ls'], ['RS', 'hout_rs'], ['BD', 'hout_bd'], ['OD', 'hout_od']].forEach(function (x) { var w2 = M.waarde(k, x[1]); if (w2) hout[x[0]] = w2; });
      tussen.forEach(function (x) { if (x.kozijnhout) hout[x.naam] = x.kozijnhout; });
      var plek = null;
      if (s && s.x > 0 && s.y > 0) plek = { x: Math.round(K[0] * s.x), y: Math.round((t.h - K[3]) * s.y), b_tekening: Math.round(w * s.x), h_tekening: Math.round(h * s.y) };
      var zs = M.zijdeStatus(k, opt.compleet || M.STANDAARD_COMPLEET);
      return {
        merk: k.merk, id: k.id, tekening: t.naam || '', gebruik: plat ? 'plattegrond' : 'gevel',
        status: k.bouw ? 'nieuw' : k.vv && k.vv.aan ? 'vervalt' : 'voorbereid', vervalt_opmerking: k.vv && k.vv.aan ? k.vv.opm || '' : null,
        ingemeten: { buiten: zs.buiten === 'groen' ? 'compleet' : zs.buiten === 'oranje' ? 'deels' : 'niets', binnen: zs.binnen === 'groen' ? 'compleet' : zs.binnen === 'oranje' ? 'deels' : 'niets',
          kozijn: k.status === 'groen' ? 'compleet' : k.status === 'oranje' ? 'deels' : 'niets' },
        plek_mm: plek, gemeten_mm: { breedte: m.b, hoogte: m.h, bron_breedte: m.bronB || null, bron_hoogte: m.bronH || null },
        plattegrond: plat ? platInfo(k, t) : null,
        vorm: vorm, maten: zijdeMaten(k), tussenstijlen_en_dorpels: tussen, vakken: vakken, bogen: bogen, roeden: roeden, roosters: roosters, kozijnhout: hout, kruismaten: km,
        opmerkingen: k.opmerkingen.map(function (o) { return o.tekst; }), fotos: k.fotos.filter(function (f) { return f.bestand; }).map(function (f) { return { bestand: f.bestand, soort: f.soort || '', notitie: f.notitie || '' }; }),
        afwijkingen: afwijkingen(k, t, mm).map(function (a) { return a.tekst; }),
        // 0.8: het koppelnummer (de koppellijn van zijn gevel) en de plek in 3D (null zonder koppeling)
        koppel: KP && !plat ? KP.nrVanKozijn(k, t) : null, plek3d: KP ? KP.plekExport(kres, k.id) : null,
        // 0.9: de laag van zijn plattegrond; 1.0: de fase (de naam; met de hand of uit een vlak), het id en waar hij vandaan komt
        laag: plat && t.kp && t.kp.laag ? { naam: t.kp.laag.naam, peil: t.kp.laag.peil } : null, fase: faseNaam(k),
        fase_id: k.faseNu && k.faseNu.id ? k.faseNu.id : null, fase_bron: k.faseNu && k.faseNu.bron ? k.faseNu.bron : null,
        toegevoegd_op_de_bouw: k.bouw ? { door: k.bouwVan ? k.bouwVan.door || null : null, tijd: k.bouwVan ? k.bouwVan.tijd || null : null } : null
      };
    });
    // 1.0: de fases en hun vlakken; de opname waar deze stand bij hoort en de lijst opnames
    var fases = (z.fasen || []).map(function (f, i) { return { id: f.id, nr: i + 1, naam: f.naam, kleur: f.kleur }; });
    var vlakken = [];
    z.tekeningen.forEach(function (t) { (t.fv || []).forEach(function (v) { vlakken.push({ id: v.id, tekening: t.naam, tekening_id: t.id, fase: v.fase, punten: v.punten.map(function (q) { return [q[0], q[1]]; }) }); }); });
    var opns = z.opnames || [], OPm = window.Opname, nrs = OPm ? OPm.nummers(opns) : {};
    function opnKort(o) { return { id: o.id, nr: nrs[o.id] || null, datum: o.dag, status: o.status === 'klaar' ? 'vast' : 'bezig', door: o.door || null, soort: o.soort || null, verder_op: o.verderOp || null, begin: o.begin || null, klaar: o.klaarT || null }; }
    var huidig = opns.filter(function (o) { return o.id === z.lopend; })[0] || opns[0] || null, opname = null;
    if (huidig) {
      opname = opnKort(huidig);
      opname.opmerkingen = (huidig.opm || []).map(function (m) { return m.tekst; });
      opname.fotos = (huidig.fotos || []).map(function (f) { return { bestand: f.bestand, notitie: f.notitie || '', tekening: f.tekening && tk[f.tekening] ? tk[f.tekening].naam : null }; });
    }
    var blok = KP ? KP.exportBlok(kres) : null;
    var uit = {
      opmeting: EXPORT_VERSIE, soort: 'inmeten-opmeting', app: opt.versie || '', gemaakt: opt.gemaakt || '', van: opt.van || '',
      uitleg: 'Maten in mm. Plek vanaf het nulpunt linksonder van de tekening (alleen bij een geschaalde tekening). De omtrek loopt vanaf linksonder van het kozijn, y omhoog; eenheid mm als breedte en hoogte gemeten zijn, anders in verhouding.' +
        ' Blok model (alleen als gevels en plattegrond gekoppeld zijn): x naar rechts, y diep, z omhoog, mm, vanaf het nulpunt; per kozijn plek3d.',
      project: { werknummer: p.werknummer, adres: p.adres, omschrijving: p.omschrijving || '', fase: p.fase || 'voorbereiding', vrijgegeven: p.vrijgegeven || null, ingemeten: p.ingemeten || null },
      instellingen: { afwijking_mm: mm, zijde_compleet: opt.zijdeRegel || 'een' },
      tekeningen: z.tekeningen.map(function (t) { return { id: t.id, naam: t.naam, gebruik: t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel', schaal_mm_per_eenheid: t.schaal ? { x: t.schaal.x, y: t.schaal.y } : null, breedte_mm: t.schaal ? Math.round(t.w * t.schaal.x) : null, hoogte_mm: t.schaal ? Math.round(t.h * t.schaal.y) : null, laag: t.gebruik === 'plattegrond' && t.kp && t.kp.laag ? { naam: t.kp.laag.naam, peil: t.kp.laag.peil } : null }; }),
      aantallen: { kozijnen: kozijnen.length, voorbereid: kozijnen.filter(function (x) { return x.status === 'voorbereid'; }).length, nieuw: kozijnen.filter(function (x) { return x.status === 'nieuw'; }).length,
        vervalt: kozijnen.filter(function (x) { return x.status === 'vervalt'; }).length, met_afwijking: kozijnen.filter(function (x) { return x.afwijkingen.length; }).length },
      fases: fases, fasevlakken: vlakken, opname: opname, opnames: opns.map(opnKort),   // 1.0
      kozijnen: kozijnen
    };
    if (blok) {   // het model voor de kozijnen (een lezer zonder 'model' heeft gewoon geen 3D)
      var r = {};
      Object.keys(uit).forEach(function (x) { if (x === 'kozijnen') r.model = blok; r[x] = uit[x]; });
      uit = r;
    }
    return uit;
  }
  function cel(s) {
    s = String(s === null || s === undefined ? '' : s);
    if (s.length && '=+-@'.indexOf(s[0]) >= 0) s = "'" + s;
    if (/[;"\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  /** Dezelfde inhoud als een CSV voor Excel (; als scheiding, een regel per kozijn). */
  function exportCsv(o) {
    var vaste = M.VELDEN.filter(function (v) { return v.groep !== 'Kozijnhout'; });
    var kop = ['Werknummer', 'Tekening', 'Soort tekening', 'Merk', 'Status', 'Ingemeten buiten', 'Ingemeten binnen', 'X (mm)', 'Y (mm)', 'Breedte gemeten (mm)', 'Hoogte gemeten (mm)', 'Vorm', 'TS/TD', 'Vakken en vulling', 'Kozijnhout', 'Kruismaten', 'Roeden', 'Roosters', 'Afwijkingen', 'Opmerkingen', "Foto's", 'Fase']
      .concat(vaste.map(function (v) { return v.label + (v.soort === 'getal' ? ' (mm)' : ''); }), vaste.filter(function (v) { return M.isZijdeMaat(v.sleutel); }).map(function (v) { return v.label + ' vanuit binnen (mm)'; }),
        ['Koppelnummer', 'x linksonder 3D (mm)', 'y linksonder 3D (mm)', 'z linksonder 3D (mm)']);   // 0.8
    var r = [kop.map(cel).join(';')];
    o.kozijnen.forEach(function (k) {
      function w(l, s) { var x = l.filter(function (y) { return y.sleutel === s; })[0]; return x ? x.waarde : ''; }
      var rij = [o.project.werknummer, k.tekening, k.gebruik, k.merk, k.status + (k.vervalt_opmerking ? ' (' + k.vervalt_opmerking + ')' : ''), k.ingemeten.buiten, k.ingemeten.binnen,
        k.plek_mm ? k.plek_mm.x : '', k.plek_mm ? k.plek_mm.y : '', k.gemeten_mm.breedte === null ? '' : k.gemeten_mm.breedte, k.gemeten_mm.hoogte === null ? '' : k.gemeten_mm.hoogte, k.vorm.soort,
        k.tussenstijlen_en_dorpels.map(function (x) { return x.naam + (x.plek_mm !== null ? ' ' + x.plek_mm + ' v.a. ' + x.plek_vanaf : x.plek_geschat_mm !== null ? ' ca. ' + x.plek_geschat_mm : '') + (x.breedte_mm ? ' b ' + x.breedte_mm : ''); }).join(' | '),
        k.vakken.map(function (v) { return 'vak ' + v.nr + (v.vulling ? ': ' + v.vulling + (v.draait ? ' ' + v.draait : '') : ''); }).join(' | '),
        Object.keys(k.kozijnhout).map(function (x) { return x + ' ' + k.kozijnhout[x]; }).join(' | '),
        k.kruismaten.map(function (x) { return (x.vak === 'heel kozijn' ? 'kozijn' : 'vak ' + x.vak) + ' ' + x.werk + ' D1 ' + (x.buiten.d1 || '?') + ' D2 ' + (x.buiten.d2 || '?'); }).join(' | '),
        k.roeden.map(function (x) { return 'vak ' + (x.vak || '?') + ': ' + x.staand + ' staand, ' + x.liggend + ' liggend' + (x.soort ? ' (' + x.soort + ')' : ''); }).join(' | '),
        k.roosters.map(function (x) { return (x.vak ? 'vak ' + x.vak + ' ' + x.plek : 'rooster') + (x.hoogte_mm ? ' h ' + x.hoogte_mm : '') + (x.breedte_mm ? ' b ' + x.breedte_mm : ''); }).join(' | '),
        k.afwijkingen.join(' | '), k.opmerkingen.join(' | ').replace(/\n/g, ' '), k.fotos.length, k.fase || ''];   // 1.0: de fase
      vaste.forEach(function (v) { rij.push(w(M.isZijdeMaat(v.sleutel) ? k.maten.buiten : k.maten.kozijn, v.sleutel)); });
      vaste.filter(function (v) { return M.isZijdeMaat(v.sleutel); }).forEach(function (v) { rij.push(w(k.maten.binnen, v.sleutel)); });
      var p3 = k.plek3d;
      rij.push(k.koppel || (p3 && p3.koppel) || '', p3 ? p3.linksonder[0] : '', p3 ? p3.linksonder[1] : '', p3 ? p3.linksonder[2] : '');
      r.push(rij.map(cel).join(';'));
    });
    return '﻿' + r.join('\r\n') + '\r\n';
  }
  function bestandsnaam(werknummer, ext) { return 'opmeting-' + String(werknummer || 'project').replace(/[^A-Za-z0-9_\-]+/g, '-') + '.' + ext; }

  window.Opmeting = {
    FASEN: FASEN, FASENAAM: FASENAAM, VORMSOORTEN: VORMSOORTEN, EXPORT_VERSIE: EXPORT_VERSIE, STANDAARD_MM: STANDAARD_MM,
    faseVan: faseVan, voorVan: voorVan, sleutel: sleutel, vormAnders: vormAnders, raaktVorm: raaktVorm, controleerVoor: controleerVoor, nieuwsteVoor: nieuwsteVoor,
    gemeten: gemeten, sprongen: sprongen, afwijkingen: afwijkingen, opmetingOmtrek: opmetingOmtrek, voorOmtrek: voorOmtrek,
    exportObject: exportObject, exportCsv: exportCsv, bestandsnaam: bestandsnaam
  };
})();
