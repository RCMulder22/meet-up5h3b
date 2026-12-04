/* Inmeten 0.3 - de maatregels: welke maten er bij een kozijn horen, de vakken bij een TS of TO, de controle, en wanneer een kozijn rood, oranje of groen is.
   Bron: het blok "maten van de tekening" en "status" uit app.js van de pc-versie 0.2 (daar ook in Maten.cs en Velden.cs voor de server).
   In de online versie is dit bestand de enige plek: de schermen (app.js) en de opslag op het toestel (opslag.js) gebruiken allebei deze functies.
   Een kozijn heeft hier de vorm zoals de schermen hem zien: { velden: {sleutel: {w}}, onderdelen: [], fotos: [], opmerkingen: [] } (zonder weggehaalde). */
'use strict';
(function () {
  // ------------------------------------------------------------------ de vaste velden (zoals Velden.cs)
  var BI = 'Binnen sponning', BU = 'Buiten sponning';
  function G(s, l, g, kort) { return { sleutel: s, label: l, groep: g, soort: 'getal', kort: kort }; }
  function K(s, l, g, keuzes) { return { sleutel: s, label: l, groep: g, soort: 'keuze', keuzes: keuzes, kort: l }; }
  function H(s, l) { return { sleutel: s, label: l, groep: 'Kozijnhout', soort: 'hout', kort: l }; }   // wens 21: dikte x breedte, bv. 67x114
  function Als(v, veld, is, niet) { v.alsVeld = veld; v.alsIs = is || ''; v.alsNiet = niet || ''; return v; }
  var VELDEN = [
    G('b_boven', 'Breedte boven binnen sponning', BI, 'B boven'), G('b_midden', 'Breedte midden binnen sponning', BI, 'B midden'), G('b_onder', 'Breedte onder binnen sponning', BI, 'B onder'),
    G('h_links', 'Hoogte links binnen sponning', BI, 'H links'), G('h_midden', 'Hoogte midden binnen sponning', BI, 'H midden'), G('h_rechts', 'Hoogte rechts binnen sponning', BI, 'H rechts'),
    G('diag_1', 'Diagonaal linksonder - rechtsboven', BI, 'Diag 1'), G('diag_2', 'Diagonaal linksboven - rechtsonder', BI, 'Diag 2'),
    G('bu_b_boven', 'Breedte boven buiten sponning', BU, 'Bu B boven'), G('bu_b_onder', 'Breedte onder buiten sponning', BU, 'Bu B onder'),
    G('bu_h_links', 'Hoogte links buiten sponning', BU, 'Bu H links'), G('bu_h_rechts', 'Hoogte rechts buiten sponning', BU, 'Bu H rechts'),
    G('bu_b_midden', 'Breedte midden buiten sponning', BU, 'Bu B midden'), G('bu_h_midden', 'Hoogte midden buiten sponning', BU, 'Bu H midden'),   // 0.8 wens 26: drie maten per richting, ook buiten sponning
    K('materiaal', 'Materiaal', 'Bestaand kozijn', ['hout', 'kunststof', 'aluminium', 'staal', 'anders']),
    G('profiel_b', 'Profiel breedte', 'Bestaand kozijn', 'Profiel b'), G('profiel_d', 'Profiel diepte', 'Bestaand kozijn', 'Profiel d'),
    G('sponning', 'Sponningdiepte', 'Bestaand kozijn', 'Sponning'), G('aanslag', 'Aanslagdiepte', 'Bestaand kozijn', 'Aanslag'),
    G('dagkant_binnen', 'Binnendagkant', 'Dagkanten', 'Dagkant binnen'), G('dagkant_buiten', 'Buitendagkant', 'Dagkanten', 'Dagkant buiten'),
    K('onder_soort', 'Onderzijde', 'Onderzijde', ['borstwering', 'vloer']),
    Als(G('borstwering_h', 'Hoogte borstwering', 'Onderzijde', 'Borstwering'), 'onder_soort', 'borstwering', null),
    K('vensterbank', 'Vensterbank', 'Onderzijde', ['geen', 'hout', 'steen', 'kunststof', 'composiet', 'anders']),
    Als(G('vensterbank_d', 'Diepte vensterbank', 'Onderzijde', 'Vensterbank d'), 'vensterbank', null, 'geen'),
    K('waterslag', 'Waterslag', 'Onderzijde', ['geen', 'aluminium', 'steen', 'zink', 'anders']),
    Als(G('waterslag_d', 'Diepte waterslag', 'Onderzijde', 'Waterslag d'), 'waterslag', null, 'geen'),
    H('hout_ls', 'Linkerstijl (LS)'), H('hout_rs', 'Rechterstijl (RS)'), H('hout_bd', 'Bovendorpel (BD)'), H('hout_od', 'Onderdorpel (OD)')
  ];
  var FOTO = 'foto';
  var GROEPEN = ['@binnen', '@buiten', '@rooster'];
  var GROEPLABEL = { '@binnen': 'Binnen sponning: alle hoofd- en kettingmaten', '@buiten': 'Buiten sponning: alle hoofd- en kettingmaten', '@rooster': 'Ventilatierooster: hoogte' };
  var GROEPKORT = { '@binnen': 'Binnen sponning', '@buiten': 'Buiten sponning', '@rooster': 'Ventilatierooster' };
  var STANDAARD_COMPLEET_01 = ['b_boven', 'b_midden', 'b_onder', 'h_links', 'h_midden', 'h_rechts', 'diag_1', 'diag_2', 'materiaal', 'dagkant_binnen', 'dagkant_buiten', 'onder_soort', 'borstwering_h'];
  var STANDAARD_COMPLEET = ['@binnen', '@buiten', 'b_midden', 'h_midden', 'diag_1', 'diag_2', 'materiaal', 'dagkant_binnen', 'dagkant_buiten', 'onder_soort', 'borstwering_h'];
  var ONDERDEEL_SOORTEN = ['TO', 'TS', 'Ronding/boog', 'Ventilatierooster'];
  var ALLE_ONDERDELEN = ONDERDEEL_SOORTEN.concat(['Vulling', 'Kruismaat', 'Roeden']);   // 0.4: de vakvulling (draaiend deel, vast glas ...) uit de tekening; 0.5: de kruismaat (wens 20); 0.7: de roeden per vak (wens 13)
  var VANAF = ['onder', 'boven', 'links', 'rechts'];
  var FOTO_SOORTEN = ['buiten', 'binnen', 'detail'];

  // ------------------------------------------------------------------ sleutels van de tekening
  // hoofdmaat b_boven/b_onder/h_links/h_rechts (binnen sponning) en bu_... (buiten sponning);
  // kettingmaat k.<set>.<zijde>.<van>.<tot> (van/tot: L, R, O, B of het id van een TS/TO); boog o.<id>.pijl / o.<id>.bu_pijl; rooster o.<id>.h / o.<id>.b.
  var MSETS = ['bi', 'bu'], ZIJDEN = ['boven', 'onder', 'links', 'rechts'];
  var SETNAAM = { bi: 'Binnen sponning', bu: 'Buiten sponning' };
  var TOLERANTIE = 2;
  var RE_KETTING = /^k\.(bi|bu)\.(boven|onder|links|rechts)\.([A-Za-z0-9_\-]{1,64})\.([A-Za-z0-9_\-]{1,64})$/;
  var RE_OND = /^o\.([A-Za-z0-9_\-]{6,64})\.(pijl|bu_pijl|h|b|d1|d2|rs[1-9]|rl[1-9]|b_boven|b_midden|b_onder|h_links|h_midden|h_rechts)$/;   // 1.2.6 (wens 85): + de vakmaten van een kruismaat per vak; 0.5: d1, d2 = de twee diagonalen van een kruismaat; 0.7: rs1.., rl1.. = de plek van een staande / liggende roede in zijn vak
  /** 1.2.6 (wens 85): de vakmaatvoering: per vak (bij de kruismaat van dat vak) breedte boven/midden/onder en hoogte links/midden/rechts, naast D1 en D2. */
  var VAKMATEN = ['b_boven', 'b_midden', 'b_onder', 'h_links', 'h_midden', 'h_rechts'];
  function vakMaatNaam(x) { var p = String(x).split('_'); return (p[0] === 'b' ? 'breedte ' : 'hoogte ') + p[1]; }
  // 0.5 (wens 15): de hoogte van een sprong in de omtrek (na Stretch deel), op de plek van een TS (onder/boven) of TO (links/rechts)
  var RE_SPRONG = /^s\.(bi|bu)\.(boven|onder|links|rechts)\.([A-Za-z0-9_\-]{1,64})$/;
  var LENGTE = { x: ['b_boven', 'b_onder', 'b_midden', 'bu_b_boven', 'bu_b_onder', 'bu_b_midden'], y: ['h_links', 'h_rechts', 'h_midden', 'bu_h_links', 'bu_h_rechts', 'bu_h_midden'] };
  /** 0.8 wens 26: de middenmaten per set (breedte midden, hoogte midden); altijd verplicht in de groep van hun set. */
  function middenSleutels(set) { var p = set === 'bi' ? '' : 'bu_'; return [p + 'b_midden', p + 'h_midden']; }

  function waarde(k, s) { var v = k.velden[s]; return v && v.w ? String(v.w) : ''; }
  function heel(s) { s = String(s === null || s === undefined ? '' : s); return /^\d+$/.test(s) ? parseInt(s, 10) : null; }
  function totaalSleutel(set, z) { var s = z === 'boven' ? 'b_boven' : z === 'onder' ? 'b_onder' : z === 'links' ? 'h_links' : 'h_rechts'; return set === 'bi' ? s : 'bu_' + s; }
  function isDyn(s) { return RE_KETTING.test(s) || RE_OND.test(s) || RE_SPRONG.test(s); }
  function isGroep(s) { return GROEPEN.indexOf(s) >= 0; }
  function groepKort(g) { return GROEPKORT[g] || g; }
  function dynDef(s) {
    var m = RE_KETTING.exec(s);
    if (m) return { sleutel: s, soort: 'getal', groep: SETNAAM[m[1]], label: SETNAAM[m[1]] + ' kettingmaat ' + m[2] };
    m = RE_OND.exec(s);
    if (m) return { sleutel: s, soort: 'getal', groep: 'Onderdelen', label: m[2] === 'pijl' ? 'Boog pijlhoogte binnen sponning' : m[2] === 'bu_pijl' ? 'Boog pijlhoogte buiten sponning' : m[2] === 'h' ? 'Ventilatierooster hoogte' : m[2] === 'b' ? 'Ventilatierooster breedte'
      : VAKMATEN.indexOf(m[2]) >= 0 ? 'Vakmaat ' + vakMaatNaam(m[2])
      : m[2] === 'd1' ? 'Kruismaat D1 (linksonder - rechtsboven)' : m[2] === 'd2' ? 'Kruismaat D2 (linksboven - rechtsonder)'
        : m[2].charAt(1) === 's' ? 'Staande roede ' + m[2].charAt(2) + ' (hart vanaf links van het vak)' : 'Liggende roede ' + m[2].charAt(2) + ' (hart vanaf onder van het vak)' };
    m = RE_SPRONG.exec(s);
    if (m) return { sleutel: s, soort: 'getal', groep: SETNAAM[m[1]], label: SETNAAM[m[1]] + ' sprong ' + m[2] + 'zijde' };
    return null;
  }
  /** Een vast veld, of een maat van de tekening (kettingmaat, boog, rooster).
      Wens 22 (datamodel vastgelegd in 0.4): elke zijde heeft zijn eigen maten. Een sleutel zonder voorvoegsel is gemeten VANUIT BUITEN
      (zo tellen alle oude projecten als buiten); dezelfde sleutel met 'vb.' ervoor is gemeten VANUIT BINNEN. De schakelaar in het scherm volgt later. */
  var ZIJDE_BINNEN = 'vb.';
  function zoek(s) {
    s = String(s || '');
    if (s.indexOf(ZIJDE_BINNEN) === 0) { var d = zoek(s.substring(ZIJDE_BINNEN.length)); if (!d) return null; var c = {}, x; for (x in d) if (d.hasOwnProperty(x)) c[x] = d[x]; c.sleutel = s; c.label = d.label + ' (vanuit binnen)'; c.zijde = 'binnen'; return c; }
    return VELDEN.filter(function (v) { return v.sleutel === s; })[0] || dynDef(s);
  }
  // ------------------------------------------------------------------ 0.5 (wens 22): de schakelaar vanuit buiten / vanuit binnen
  // Per zijde: de maten van het kozijn (binnen en buiten sponning, kettingmaten, sprongen, boog, rooster, kruismaat).
  // Een keer voor het kozijn (beide zijden samen): bestaand kozijn, dagkanten, onderzijde en het kozijnhout [A] V40.
  var ZIJDE_GROEPEN = [BI, BU];
  function isZijdeMaat(s) {
    s = String(s || '');
    if (s.indexOf(ZIJDE_BINNEN) === 0) return true;
    if (isDyn(s)) return true;
    var v = VELDEN.filter(function (x) { return x.sleutel === s; })[0];
    return !!v && ZIJDE_GROEPEN.indexOf(v.groep) >= 0;
  }
  /** De sleutel zoals hij bewaard wordt: vanuit binnen krijgt een maat 'vb.' ervoor; de rest blijft gelijk. */
  function opZijde(s, zijde) { return zijde === 'binnen' && isZijdeMaat(s) && String(s).indexOf(ZIJDE_BINNEN) !== 0 ? ZIJDE_BINNEN + s : s; }
  /** De velden zoals de ene zijde ze ziet (zonder voorvoegsel). Vanuit binnen: de 'vb.'-maten, plus wat voor het hele kozijn geldt. */
  function zijdeVelden(velden, zijde) {
    var r = {};
    Object.keys(velden || {}).forEach(function (s) {
      var binnen = s.indexOf(ZIJDE_BINNEN) === 0;
      if (zijde === 'binnen') { if (binnen) r[s.substring(ZIJDE_BINNEN.length)] = velden[s]; else if (!isZijdeMaat(s)) r[s] = velden[s]; }
      else if (!binnen) r[s] = velden[s];
    });
    return r;
  }
  function heeftZijde(k, zijde) {
    return Object.keys(k.velden).some(function (s) { var v = k.velden[s]; if (!v || !v.w) return false; return zijde === 'binnen' ? s.indexOf(ZIJDE_BINNEN) === 0 : s.indexOf(ZIJDE_BINNEN) !== 0 && isZijdeMaat(s); });
  }
  /** Wanneer telt een kozijn als ingemeten: 'een' (een van beide zijden compleet, standaard), 'buiten', 'binnen' of 'beide'. Gezet door de opslag (instellingen). */
  var ZIJDEREGELS = ['een', 'buiten', 'binnen', 'beide'], zijdeRegel = 'een';
  function zetZijdeRegel(r) { zijdeRegel = ZIJDEREGELS.indexOf(r) >= 0 ? r : 'een'; }
  /** Controleert een waarde; geeft de nette waarde (leeg = gewist) of gooit een fout met de melding. */
  function controleer(v, w) {
    w = String(w === null || w === undefined ? '' : w).trim();
    if (!w.length) return '';
    if (v.soort === 'getal') {
      w = w.replace(/[ .]/g, '');
      if (!/^\d+$/.test(w)) throw new Error("Bij '" + v.label + "' kan alleen een heel getal in mm (geen komma of letters).");
      var n = parseInt(w, 10);
      if (n < 1 || n > 20000) throw new Error("'" + v.label + "' moet tussen 1 en 20.000 mm liggen.");
      return String(n);
    }
    if (v.soort === 'hout') {   // dikte x breedte in mm, bv. 67x114
      var h = /^(\d{1,3})\s*[xX\u00d7*]\s*(\d{1,3})$/.exec(w.replace(/\s+/g, ' '));
      if (!h || +h[1] < 10 || +h[2] < 10) throw new Error("Bij '" + v.label + "' de dikte x breedte in mm, bv. 67x114.");
      return (+h[1]) + 'x' + (+h[2]);
    }
    if (v.soort === 'keuze') {
      if (v.keuzes.indexOf(w) < 0) throw new Error("Kies bij '" + v.label + "' een van de keuzes.");
      return w;
    }
    if (w.length > 200) throw new Error("'" + v.label + "' is te lang (hooguit 200 tekens).");
    return w;
  }

  /** De grenzen van de vakken langs een as met hun plek f (0..1 vanaf links of onder): x = L, TS..., R; y = O, TO..., B.
      Een onderdeel met een maat staat op die maat; zonder maat gelijk verdeeld; gelijk = volgorde van toevoegen. */
  function grenzenMet(k, as) {
    var x = as === 'x', soort = x ? 'TS' : 'TO', tegen = x ? 'rechts' : 'boven', i;
    var del = k.onderdelen.filter(function (o) { return o.soort === soort; });
    var lengte = null;
    for (i = 0; i < LENGTE[as].length; i++) { var n = heel(waarde(k, LENGTE[as][i])); if (n !== null) { lengte = n; break; } }
    if (lengte === null) { var max = 0; del.forEach(function (o) { var p = heel(o.positie); if (p !== null && p > max) max = p; }); lengte = Math.max(1000, 1.25 * max); }
    function uitTekening(o) { var f = Number(o.f); return o.f !== undefined && o.f !== null && o.f !== '' && isFinite(f) && f > 0 && f < 1 ? f : null; }
    var onbekend = del.filter(function (o) { return heel(o.positie) === null && uitTekening(o) === null; }).length, j = 0;
    var plek = del.map(function (o, idx) {
      var p = heel(o.positie), f;
      if (p !== null) { f = p / lengte; if (o.vanaf === tegen) f = 1 - f; if (f < 0.03) f = 0.03; if (f > 0.97) f = 0.97; }
      else if (uitTekening(o) !== null) f = uitTekening(o);   // 0.4: de plek zoals op kantoor in de tekening getekend (zolang er geen maat is)
      else { j++; f = j / (onbekend + 1); }
      return { f: f, i: idx, o: o };
    });
    plek.sort(function (a, b) { return a.f - b.f || a.i - b.i; });
    return [{ tok: x ? 'L' : 'O', f: 0 }].concat(plek.map(function (p) { return { tok: p.o.id, f: p.f, o: p.o }; }), [{ tok: x ? 'R' : 'B', f: 1 }]);
  }
  /** De grenzen langs een zijde (0.4): een TS die niet tot de bovenkant loopt (hij stopt op een TO) telt boven niet mee, enz.
      Een lijn zonder begin/eind (oud of op de bouw toegevoegd) loopt helemaal door; een lijn die nergens een zijde raakt telt aan beide kanten. */
  function zijdeGrenzen(k, z, gx, gy) {
    var hor = z === 'boven' || z === 'onder', gr = hor ? gx : gy, ander = hor ? gy : gx, ids = {};
    ander.forEach(function (g) { ids[g.tok] = true; });
    return gr.filter(function (g, i) {
      if (!i || i === gr.length - 1 || !g.o) return true;
      var b = g.o.begin && ids[g.o.begin] ? g.o.begin : '', e = g.o.eind && ids[g.o.eind] ? g.o.eind : '';
      if (b && e) return true;
      if (z === 'onder' || z === 'links') return !b;
      return !e;
    });
  }
  function kettingSleutels(set, z, gr) {
    var r = [];
    if (gr.length <= 2) return r;
    for (var i = 0; i + 1 < gr.length; i++) r.push('k.' + set + '.' + z + '.' + gr[i].tok + '.' + gr[i + 1].tok);
    return r;
  }
  /** 0.5 (wens 15): waar de omtrek een sprong maakt (na Stretch deel): per zijde de TS (onder/boven) of TO (links/rechts) waar dat gebeurt.
      De omtrek: het aanzicht (kozijn uit een plattegrond) of de punten; alleen rechte randen (geen boog, geen rond). */
  function sprongen(k, gx, gy, zg) {
    var r = { boven: [], onder: [], links: [], rechts: [] }, V = window.Vorm;
    if (!V) return r;
    var poly = k.aanzicht && k.aanzicht.hoeken ? k.aanzicht.hoeken : k.pts;
    if (!poly || poly.length < 5 || k.vorm === 'rond' || k.vorm === 'boog') return r;
    var K = V.kader(poly), w = K[2] - K[0], h = K[3] - K[1];
    if (!(w > 0) || !(h > 0)) return r;
    var eps = 1e-3, tol = 0.01;
    function plek(g) { var f = g.o && g.o.f !== undefined && g.o.f !== '' && isFinite(Number(g.o.f)) ? Number(g.o.f) : g.f; return f; }
    ['onder', 'boven'].forEach(function (z) {
      zg[z].slice(1, -1).forEach(function (g) {
        var x = K[0] + plek(g) * w, a = V.snijV(poly, x - eps * w), b = V.snijV(poly, x + eps * w);
        if (!a || !b) return;
        var i = z === 'onder' ? 1 : 0;
        if (Math.abs(a[i] - b[i]) > tol * h) r[z].push(g.tok);
      });
    });
    ['links', 'rechts'].forEach(function (z) {
      zg[z].slice(1, -1).forEach(function (g) {
        var y = K[3] - plek(g) * h, a = V.snijU(poly, y - eps * h), b = V.snijU(poly, y + eps * h);
        if (!a || !b) return;
        var i = z === 'links' ? 0 : 1;
        if (Math.abs(a[i] - b[i]) > tol * w) r[z].push(g.tok);
      });
    });
    return r;
  }
  /** Alles over de maten van een kozijn: grenzen, de maten per groep, wat bij de tekening van nu hoort, en losse maten (bewaard, tellen niet mee). */
  function matenVan(k) {
    var gx = grenzenMet(k, 'x'), gy = grenzenMet(k, 'y'), g = { '@binnen': [], '@buiten': [], '@rooster': [] }, actief = {}, zg = {};
    ZIJDEN.forEach(function (z) { zg[z] = zijdeGrenzen(k, z, gx, gy); });
    var sp = sprongen(k, gx, gy, zg);
    MSETS.forEach(function (set) {
      var l = g[set === 'bi' ? '@binnen' : '@buiten'];
      ZIJDEN.forEach(function (z) { l.push.apply(l, kettingSleutels(set, z, zg[z])); l.push(totaalSleutel(set, z)); sp[z].forEach(function (t) { l.push('s.' + set + '.' + z + '.' + t); }); });
      k.onderdelen.forEach(function (o) { if (o.soort === 'Ronding/boog') l.push('o.' + o.id + (set === 'bi' ? '.pijl' : '.bu_pijl')); });
      l.push.apply(l, middenSleutels(set));   // 0.8 wens 26
    });
    k.onderdelen.forEach(function (o) { if (o.soort === 'Ventilatierooster') g['@rooster'].push('o.' + o.id + '.h'); });
    GROEPEN.forEach(function (x) { g[x].forEach(function (s) { actief[s] = true; }); });
    k.onderdelen.forEach(function (o) {
      if (o.soort === 'Ventilatierooster') actief['o.' + o.id + '.b'] = true;
      if (o.soort === 'Kruismaat') { actief['o.' + o.id + '.d1'] = true; actief['o.' + o.id + '.d2'] = true; if (o.vx !== undefined && o.vx !== '') VAKMATEN.forEach(function (x) { actief['o.' + o.id + '.' + x] = true; }); }   // 1.2.6 (wens 85): de vakmaten tellen niet voor compleet   // wens 20: extra referentie, telt niet voor compleet
      if (o.soort === 'Roeden') {   // 0.7 wens 13: de roedeverdeling als hij niet gelijk is (mag leeg, telt niet voor compleet)
        var ns = Math.min(9, Math.max(0, Math.round(Number(o.staand)) || 0)), nl = Math.min(9, Math.max(0, Math.round(Number(o.liggend)) || 0)), i;
        for (i = 1; i <= ns; i++) actief['o.' + o.id + '.rs' + i] = true;
        for (i = 1; i <= nl; i++) actief['o.' + o.id + '.rl' + i] = true;
      }
    });
    var los = Object.keys(k.velden).filter(function (s) { return k.velden[s] && k.velden[s].w && isDyn(s) && !actief[s]; }).sort();
    return { gx: gx, gy: gy, zg: zg, groep: g, actief: actief, los: los, sprong: sp };
  }
  function kettingControle(k, m) {
    var r = [];
    m = m || matenVan(k);
    MSETS.forEach(function (set) {
      ZIJDEN.forEach(function (z) {
        var ket = kettingSleutels(set, z, m.zg ? m.zg[z] : z === 'boven' || z === 'onder' ? m.gx : m.gy);
        if (!ket.length) return;
        var w = ket.map(function (s) { return heel(waarde(k, s)); }), tot = heel(waarde(k, totaalSleutel(set, z)));
        if (tot === null || w.some(function (x) { return x === null; })) return;
        var som = w.reduce(function (a, b) { return a + b; }, 0);
        if (Math.abs(som - tot) > TOLERANTIE) r.push(SETNAAM[set] + ' ' + z + ': ' + w.join(' + ') + ' = ' + som + ', hoofdmaat ' + tot + ' (' + Math.abs(som - tot) + ' mm verschil)');
      });
    });
    return r;
  }

  // ------------------------------------------------------------------ status (rood / oranje / groen)
  function geldt(k, v) {
    if (!v.alsVeld) return true;
    var w = waarde(k, v.alsVeld);
    if (v.alsIs) return w === v.alsIs;
    if (v.alsNiet) return w.length > 0 && w !== v.alsNiet;
    return true;
  }
  /** Wat er uit de lijst voor compleet bij dit kozijn nog leeg is (labels). Een groep geeft een regel met het aantal. */
  function ontbreektZijde(k, compleet, m, pre) {
    var r = [], gehad = {};
    pre = pre || '';
    m = m || k.maten || matenVan(k);
    compleet.forEach(function (s) { if (isGroep(s)) m.groep[s].forEach(function (x) { gehad[x] = true; }); });   // een los veld dat ook in een gekozen groep zit, telt maar een keer
    compleet.forEach(function (s) {
      if (s === FOTO) { if (!k.fotos.length) r.push('Foto'); return; }
      if (isGroep(s)) { var n = m.groep[s].filter(function (x) { return !waarde(k, x); }).length; if (n) r.push(pre + groepKort(s) + ' (' + n + (n === 1 ? ' maat' : ' maten') + ')'); return; }
      if (gehad[s]) return;
      var v = zoek(s);
      if (!v || !geldt(k, v)) return;
      if (!waarde(k, s)) r.push((isZijdeMaat(s) ? pre : '') + v.label);
    });
    return r;
  }
  /** Het kozijn zoals de binnenzijde het ziet (gespiegeld, de maten van binnen); vorm.js doet het spiegelen. */
  function binnenKozijn(k) { return window.Vorm ? window.Vorm.zijde(k, 'binnen') : k; }
  /** Wat er nog leeg is, volgens de zijderegel (0.5). Een kozijn zonder maten van binnen werkt zoals in 0.4 (alles vanuit buiten). */
  function ontbreekt(k, compleet, m) {
    var bu = ontbreektZijde(k, compleet, m, '');
    if (zijdeRegel === 'buiten' || (zijdeRegel === 'een' && (!bu.length || !heeftZijde(k, 'binnen')))) return bu;
    var bi = ontbreektZijde(binnenKozijn(k), compleet, null, 'vanuit binnen: ');
    if (zijdeRegel === 'binnen') return bi;
    if (zijdeRegel === 'een') return !bi.length ? [] : bu.length <= bi.length || !heeftZijde(k, 'binnen') ? bu : bi;
    return bu.concat(bi.filter(function (x) { return bu.indexOf(x) < 0; }));
  }
  /** Per zijde: 'groen' (compleet), 'oranje' (deels) of 'rood' (nog niets), voor "buiten ✓ · binnen –". */
  function zijdeStatus(k, compleet) {
    var r = {};
    r.buiten = !heeftZijde(k, 'buiten') ? 'rood' : ontbreektZijde(k, compleet, null, '').length ? 'oranje' : 'groen';
    r.binnen = !heeftZijde(k, 'binnen') ? 'rood' : ontbreektZijde(binnenKozijn(k), compleet, null, '').length ? 'oranje' : 'groen';
    return r;
  }
  function zijdeTekst(z) {
    function t(s) { return s === 'groen' ? '✓' : s === 'oranje' ? 'deels' : '–'; }
    return 'buiten ' + t(z.buiten) + ' · binnen ' + t(z.binnen);
  }
  /** Welke maten nodig zijn voor compleet (los gekozen of in een gekozen groep). */
  function nodigVan(k, compleet) {
    var r = {}, m = k.maten || matenVan(k);
    compleet.forEach(function (s) { if (isGroep(s)) m.groep[s].forEach(function (x) { r[x] = true; }); else r[s] = true; });
    return r;
  }
  function ietsIngevuld(k) {
    for (var s in k.velden) if (k.velden.hasOwnProperty(s) && k.velden[s] && k.velden[s].w) return true;
    // 0.4: de indeling die kantoor in de tekening tekent (TS, TO, boog, vulling) is nog niet ingemeten
    return k.onderdelen.some(function (o) { return !o.tek || o.positie || o.opm; }) || k.fotos.length > 0 || k.opmerkingen.length > 0;
  }
  /** 1.1: is er iets gemeten? Voor de stand (rood/oranje/groen). Wat kantoor bij de voorbereiding zet (een opmerking, een foto, een keuze zoals het materiaal,
      een TS/TO of vulling uit de tekening) telt niet: de stand gaat over wat er gemeten is. Een maat in mm telt altijd (ook als kantoor hem invult: dat is meten).
      Zonder rol (bv. uit een bestand van een script) telt alleen een maat in mm. ietsIngevuld blijft voor de vraag "Weet je het zeker?" bij verwijderen. */
  function gemetenIets(k) {
    var bouw = function (x) { return x && x.rol === 'BOUW'; };
    for (var s in k.velden) if (k.velden.hasOwnProperty(s)) {
      var v = k.velden[s]; if (!v || !v.w) continue;
      var d = zoek(s);
      if (bouw(v) || (d && d.soort !== 'keuze')) return true;
    }
    return (k.onderdelen || []).some(function (o) { return bouw(o) && (!o.tek || o.positie || o.opm); }) || (k.fotos || []).some(bouw) || (k.opmerkingen || []).some(bouw);
  }
  function statusVan(k, compleet) { return !gemetenIets(k) ? 'rood' : ontbreekt(k, compleet).length ? 'oranje' : 'groen'; }
  /** Kleinste breedte en hoogte (binnen sponning), het verschil van de diagonalen, per set de controle, en de kettingcontrole. */
  function reken(k) {
    function getallen(l) { return l.map(function (s) { return heel(waarde(k, s)); }).filter(function (x) { return x !== null; }); }
    function kleinste(l) { var w = getallen(l); return w.length ? Math.min.apply(null, w) : ''; }
    function verschil(a, b) { var x = heel(waarde(k, a)), y = heel(waarde(k, b)); return x === null || y === null ? '' : Math.abs(x - y); }
    var r = { kleinsteB: kleinste(['b_boven', 'b_midden', 'b_onder']), kleinsteH: kleinste(['h_links', 'h_midden', 'h_rechts']), diagVerschil: verschil('diag_1', 'diag_2'), sets: {} };
    MSETS.forEach(function (set) {
      var p = set === 'bi' ? '' : 'bu_';
      function spreiding(l) { var w = getallen(l); return w.length >= 2 ? Math.max.apply(null, w) - Math.min.apply(null, w) : ''; }   // 0.8 wens 26: het grootste verschil tussen de drie
      r.sets[set] = { kleinsteB: set === 'bi' ? r.kleinsteB : kleinste(['bu_b_boven', 'bu_b_midden', 'bu_b_onder']), kleinsteH: set === 'bi' ? r.kleinsteH : kleinste(['bu_h_links', 'bu_h_midden', 'bu_h_rechts']),
        verschilLR: verschil(p + 'h_links', p + 'h_rechts'), verschilBO: verschil(p + 'b_boven', p + 'b_onder'),
        verschilB3: spreiding([p + 'b_boven', p + 'b_midden', p + 'b_onder']), verschilH3: spreiding([p + 'h_links', p + 'h_midden', p + 'h_rechts']) };
    });
    r.ketting = kettingControle(k, k.maten || matenVan(k));
    return r;
  }
  /** Voor de export: de kettingmaten en de onderdeelmaten als tekst (zoals Maten.cs). */
  function kettingTekst(k) {
    var m = matenVan(k), r = [];
    MSETS.forEach(function (set) {
      ZIJDEN.forEach(function (z) {
        var ket = kettingSleutels(set, z, m.zg[z]);
        if (!ket.length) return;
        r.push((set === 'bi' ? 'binnen ' : 'buiten ') + z + ': ' + ket.map(function (s) { return waarde(k, s) || '?'; }).join(' + '));
      });
    });
    return r.join(' | ');
  }
  function onderdeelTekst(k) {
    var r = [];
    k.onderdelen.forEach(function (o) {
      if (o.soort === 'Ronding/boog') r.push('boog pijl binnen ' + (waarde(k, 'o.' + o.id + '.pijl') || '?') + ', buiten ' + (waarde(k, 'o.' + o.id + '.bu_pijl') || '?'));
      if (o.soort === 'Ventilatierooster') r.push('rooster h ' + (waarde(k, 'o.' + o.id + '.h') || '?') + (waarde(k, 'o.' + o.id + '.b') ? ', b ' + waarde(k, 'o.' + o.id + '.b') : ''));
      if (o.soort === 'Vulling' && o.vulling) r.push('vak: ' + o.vulling);
      if (o.soort === 'Roeden') r.push('roeden ' + (Number(o.staand) || 0) + ' staand, ' + (Number(o.liggend) || 0) + ' liggend' + (o.roedesoort ? ' (' + o.roedesoort + ')' : ''));
      if (o.soort === 'Kruismaat') r.push('kruismaat ' + (o.vx !== undefined && o.vx !== '' ? 'vak' : 'kozijn') + ' ' + (o.werk === 'buiten' ? 'buitenwerks' : 'binnenwerks') + ' D1 ' + (waarde(k, 'o.' + o.id + '.d1') || '?') + ', D2 ' + (waarde(k, 'o.' + o.id + '.d2') || '?')
        + VAKMATEN.filter(function (x) { return waarde(k, 'o.' + o.id + '.' + x); }).map(function (x) { return ', ' + vakMaatNaam(x) + ' ' + waarde(k, 'o.' + o.id + '.' + x); }).join(''));   // 1.2.6 (wens 85)
    });
    return r.join(' | ');
  }
  /** De lijst voor compleet zoals hij geldt: een opgeslagen lijst die precies de oude standaard is, wordt de nieuwe standaard. */
  function compleetVan(lijst) {
    if (!lijst || !lijst.length) return STANDAARD_COMPLEET.slice();
    if (lijst.length === STANDAARD_COMPLEET_01.length && lijst.every(function (s) { return STANDAARD_COMPLEET_01.indexOf(s) >= 0; })) return STANDAARD_COMPLEET.slice();
    return lijst.slice();
  }
  /** K2 voor K10: cijfers in een merk als getal sorteren. */
  function merkVolgorde(a, b) {
    var x = String(a || '').replace(/\d+/g, function (m) { return ('00000000' + m).slice(-8); }).toLowerCase();
    var y = String(b || '').replace(/\d+/g, function (m) { return ('00000000' + m).slice(-8); }).toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }

  /** 1.2.3 (wens 84): de naam die de gebruiker ziet: een tussendorpel heet TD (in het projectbestand blijft de soort 'TO', formaat 1). */
  function soortNaam(s) { return s === 'TO' ? 'TD' : s; }
  window.Maten = {
    soortNaam: soortNaam,
    VELDEN: VELDEN, FOTO: FOTO, GROEPEN: GROEPEN, GROEPLABEL: GROEPLABEL, GROEPKORT: GROEPKORT, STANDAARD_COMPLEET: STANDAARD_COMPLEET, STANDAARD_COMPLEET_01: STANDAARD_COMPLEET_01,
    ONDERDEEL_SOORTEN: ONDERDEEL_SOORTEN, ALLE_ONDERDELEN: ALLE_ONDERDELEN, VANAF: VANAF, zijdeGrenzen: zijdeGrenzen, FOTO_SOORTEN: FOTO_SOORTEN,
    MSETS: MSETS, ZIJDEN: ZIJDEN, ZIJDE_BINNEN: 'vb.', middenSleutels: middenSleutels, SETNAAM: SETNAAM, TOLERANTIE: TOLERANTIE, RE_KETTING: RE_KETTING, RE_OND: RE_OND, VAKMATEN: VAKMATEN, vakMaatNaam: vakMaatNaam, RE_SPRONG: RE_SPRONG,
    isZijdeMaat: isZijdeMaat, opZijde: opZijde, zijdeVelden: zijdeVelden, heeftZijde: heeftZijde, ZIJDEREGELS: ZIJDEREGELS, zetZijdeRegel: zetZijdeRegel,
    zijdeRegel: function () { return zijdeRegel; }, ontbreektZijde: ontbreektZijde, zijdeStatus: zijdeStatus, zijdeTekst: zijdeTekst, sprongen: sprongen,
    waarde: waarde, heel: heel, totaalSleutel: totaalSleutel, isDyn: isDyn, isGroep: isGroep, groepKort: groepKort, dynDef: dynDef, zoek: zoek, controleer: controleer,
    grenzenMet: grenzenMet, kettingSleutels: kettingSleutels, matenVan: matenVan, kettingControle: kettingControle,
    geldt: geldt, ontbreekt: ontbreekt, nodigVan: nodigVan, ietsIngevuld: ietsIngevuld, gemetenIets: gemetenIets, statusVan: statusVan, reken: reken,
    kettingTekst: kettingTekst, onderdeelTekst: onderdeelTekst, compleetVan: compleetVan, merkVolgorde: merkVolgorde
  };
})();
