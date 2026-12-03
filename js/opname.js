/* Inmeten 1.0 - opnames per dag (ontwerp 1.0, tab 3): het rekenwerk zonder scherm. Gebruikt door opslag.js, app.js en de toets.
   Een opname = een dag (of ronde) inmeten. Bij Klaar voor vandaag wordt de stand van de kozijnen bevroren: een vaste kopie die door niemand meer verandert.
   De kopie bewaart van de foto's alleen de bestandsnaam (de foto zelf staat een keer in de opslag).

   Let op: v, n, t en hist zijn velden van de opslag (versies). In een kopie heten tijden daarom 'tijd'. */
'use strict';
(function () {
  function M() { return window.Maten; }
  function O() { return window.Opmeting; }
  function kloon(x) { return x === undefined || x === null ? x : JSON.parse(JSON.stringify(x)); }
  var ONDVELD = ['f', 'begin', 'eind', 'vx', 'vy', 'vulling', 'tek', 'boogsoort', 'breedte', 'diepte', 'dieptemaat', 'dieptevanaf', 'hout', 'zijde', 'werk', 'staand', 'liggend', 'roedesoort', 'plek', 'draait'];
  var STATUSNAAM = { bezig: 'bezig', klaar: 'vast' };
  var SOORTNAAM = { eerste: 'eerste opname', verder: 'verder op een eerdere opname', kaal: 'kaal op de kantoorinfo' };

  /** De vaste kopie van een kozijn (k = het kozijn zoals de schermen het zien: velden, onderdelen als lijst, foto's, opmerkingen). */
  function bevries(k, fz) {
    var velden = {};
    Object.keys(k.velden || {}).forEach(function (s) { var v = k.velden[s]; if (v && v.w !== undefined && v.w !== '') velden[s] = { w: v.w, rol: v.rol || '', pc: v.pc || '', tijd: v.t || '' }; });
    return {
      id: k.id, tekening: k.tekening, merk: k.merk, vorm: k.vorm, pts: kloon(k.pts), geo: kloon(k.geo) || null, aanzicht: kloon(k.aanzicht) || null, muur: kloon(k.muur) || null,
      fase: k.fase || '', faseNu: fz ? { id: fz.id || '', naam: fz.naam || '', kleur: fz.kleur || '', bron: fz.bron || '' } : null, velden: velden,
      onderdelen: (k.onderdelen || []).map(function (o) { var r = { id: o.id, soort: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '', rol: o.rol || '', tijd: o.t || '' }; ONDVELD.forEach(function (x) { if (o[x] !== undefined && o[x] !== '') r[x] = o[x]; }); return r; }),
      fotos: (k.fotos || []).filter(function (f) { return f.bestand; }).map(function (f) { return { id: f.id, bestand: f.bestand, soort: f.soort || '', notitie: f.notitie || '', rol: f.rol || '', tijd: f.t || '' }; }),
      opmerkingen: (k.opmerkingen || []).map(function (o) { return { id: o.id, tekst: o.tekst, rol: o.rol || '', tijd: o.t || '' }; }),
      voor: kloon(k.voor) || null, bouw: !!k.bouw, bouwVan: kloon(k.bouwVan) || null, vv: k.vv && k.vv.aan ? { aan: true, opm: k.vv.opm || '', rol: k.vv.rol || '', tijd: k.vv.t || '' } : null
    };
  }
  /** Een kozijn uit een kopie terug zoals de schermen het zien (alleen lezen): tijden weer als t. */
  function zicht(s) {
    var velden = {};
    Object.keys(s.velden || {}).forEach(function (x) { var v = s.velden[x]; velden[x] = { w: v.w, rol: v.rol, pc: v.pc, t: v.tijd, n: 0 }; });
    return {
      id: s.id, tekening: s.tekening, merk: s.merk, vorm: s.vorm, pts: kloon(s.pts), geo: kloon(s.geo), aanzicht: kloon(s.aanzicht), muur: kloon(s.muur), fase: s.fase || '', faseNu: kloon(s.faseNu), velden: velden,
      onderdelen: (s.onderdelen || []).map(function (o) { var r = kloon(o); r.t = o.tijd; delete r.tijd; return r; }),
      fotos: (s.fotos || []).map(function (f) { return { id: f.id, bestand: f.bestand, soort: f.soort, notitie: f.notitie, rol: f.rol, t: f.tijd }; }),
      opmerkingen: (s.opmerkingen || []).map(function (o) { return { id: o.id, tekst: o.tekst, rol: o.rol, t: o.tijd }; }),
      n: 0, voor: kloon(s.voor), bouw: !!s.bouw, bouwVan: kloon(s.bouwVan), vv: s.vv ? { aan: true, opm: s.vv.opm, rol: s.vv.rol, t: s.vv.tijd } : null, uitOpname: true
    };
  }
  /** De opnames van een project, nieuwste boven. lijst = de registers (object of lijst). */
  function opVolgorde(lijst) {
    var l = Array.isArray(lijst) ? lijst.slice() : Object.keys(lijst || {}).map(function (x) { return lijst[x]; });
    return l.sort(function (a, b) { var x = a.klaarT || a.begin || '', y = b.klaarT || b.begin || ''; return x < y ? 1 : x > y ? -1 : (a.id < b.id ? 1 : -1); });
  }
  /** Een nummer per opname (1 = de oudste), op de begintijd. */
  function nummers(lijst) {
    var l = opVolgorde(lijst).reverse(), r = {};
    l.forEach(function (o, i) { r[o.id] = i + 1; });
    return r;
  }
  function datumTekst(iso) { if (!iso) return ''; return iso.substring(8, 10) + '-' + iso.substring(5, 7) + '-' + iso.substring(0, 4); }
  /** Wat er in een opname met een kozijn is gebeurd. k = het kozijn uit de opname (zicht), t = de tekening, vorige = hetzelfde kozijn in de opname waar hij op verder ging (of null),
      c = de lijst voor compleet, mm = de grens voor een afwijkende maat. Geeft { stand, nieuw, vervalt, afwijkingen, anders }. */
  function kozijnInOpname(k, t, vorige, c, mm) {
    var stand = M().statusVan(k, c), aw = k.bouw || (k.vv && k.vv.aan) || !k.voor || !t ? [] : O().afwijkingen(k, t, mm), anders = [];
    if (vorige) {
      var a = vorige.velden || {}, b = k.velden || {};
      Object.keys(b).forEach(function (s) { if (!a[s] || a[s].w !== b[s].w) anders.push(s); });
      Object.keys(a).forEach(function (s) { if (!b[s] && a[s].w) anders.push(s); });
    }
    return { stand: stand, nieuw: !!k.bouw, vervalt: !!(k.vv && k.vv.aan), afwijkingen: aw, anders: anders, gemeten: stand !== 'rood' };
  }
  /** De categorie voor de kleur in de tekening en de lijst: nieuw, vervalt, afwijkend, ingemeten (groen), deels (oranje), niets (rood). */
  function categorie(x) { return x.nieuw ? 'nieuw' : x.vervalt ? 'vervalt' : x.afwijkingen.length ? 'afwijkend' : x.stand === 'groen' ? 'ingemeten' : x.stand === 'oranje' ? 'deels' : 'niets'; }
  var CATNAAM = { nieuw: 'nieuw op de bouw', vervalt: 'vervalt', afwijkend: 'aangepast (afwijkend)', ingemeten: 'ingemeten', deels: 'deels', niets: 'nog niets' };

  window.Opname = { bevries: bevries, zicht: zicht, opVolgorde: opVolgorde, nummers: nummers, datumTekst: datumTekst, kozijnInOpname: kozijnInOpname, categorie: categorie, CATNAAM: CATNAAM, STATUSNAAM: STATUSNAAM, SOORTNAAM: SOORTNAAM };
})();
