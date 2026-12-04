/* Inmeten 0.3 - alles op het toestel, zonder server: de projecten, tekeningen, maten en foto's staan in de browser (IndexedDB).
   Dit bestand doet wat in de pc-versie de server deed (regels, controle van elke invoer, de wachtrij verwerken) en daarnaast het delen:
   een project als een bestand exporteren en het bestand van een ander toestel weer inlezen.

   Samenvoegen bij het inlezen: per veld (en per onderdeel, per kozijnvorm, per tekeningnaam en per projectkop) een versie met een geschiedenis.
   - Heeft het bestand een nieuwere versie van wat hier staat (onze versie zit in hun geschiedenis): die nemen we over.
   - Staat hier een nieuwere versie (hun versie zit in onze geschiedenis): die blijft staan.
   - Allebei veranderd sinds de laatste keer delen en een andere waarde: een botsing. Die wordt gemeld en NIET overschreven; de gebruiker kiest.
   Foto's en opmerkingen worden alleen toegevoegd (nooit overschreven); een foto die ergens is weggehaald, blijft weg.
   Een tekening of kozijn dat op kantoor is verwijderd, blijft verwijderd (met een melding als hier al iets was ingevuld). */
'use strict';
(function () {
  var M = window.Maten, V = window.Vorm, O = window.Opmeting, K = window.Koppel, F = window.Fase, OP = window.Opname;
  var VERSIE = '1.2.7', FORMAAT = 1;
  var KAN = 'KAN', BOUW = 'BOUW';
  var RE_ID = /^[A-Za-z0-9_\-]{6,64}$/;
  var RE_WERK = /^[A-Za-z0-9][A-Za-z0-9\-_.\/ ]{0,29}$/;
  var RE_MERK = /^[A-Za-z0-9][A-Za-z0-9\-_.\/ +]{0,19}$/;
  var RE_BESTAND = /^[0-9a-f]{16,64}\.(png|jpg|json)$/;
  var STANDAARD_HERKENNING = { minB: 300, maxB: 6000, minH: 300, maxH: 4000 };
  var MAX_HIST = 100;
  var EXTRA = ['f', 'begin', 'eind', 'vx', 'vy', 'vulling', 'tek', 'boogsoort', 'breedte', 'diepte', 'dieptemaat', 'dieptevanaf', 'hout', 'zijde', 'werk', 'staand', 'liggend', 'roedesoort', 'plek', 'draait'];   // 1.0 wens 39: draait (binnen/buiten) bij een vulling;   // 0.4: onderdelen uit de tekening (plek van TS/TO, aansluiting, vulling); 0.5: werk (kruismaat binnen- of buitenwerks); 0.7: roeden (staand, liggend, roedesoort) en de plek van een rooster

  /** De extra velden van een onderdeel (uit het scherm of een bestand) nakijken; geeft een schoon object. */
  function onderdeelExtra(w, soort) {
    var r = {};
    function deel(x, lo, hi) { if (x === undefined || x === null || x === '') return undefined; var n = Number(x); if (!isFinite(n)) throw Fout('Een plek in de tekening klopt niet.'); return Math.round(Math.max(lo, Math.min(hi, n)) * 10000) / 10000; }
    if (soort === 'TS' || soort === 'TO') {
      var f = deel(w.f, 0.01, 0.99); if (f !== undefined) r.f = f;
      ['begin', 'eind'].forEach(function (x) { var s = String(w[x] || ''); if (s && !RE_ID.test(s)) throw Fout('Een tussenstijl of -dorpel sluit aan op iets dat niet bestaat.'); r[x] = s; });
      // wens 19: breedte (mag leeg) en een afwijkende diepte: terugliggend of uitstekend t.o.v. het kozijn, met een maat vanaf de binnen- of buitenzijde
      ['breedte', 'dieptemaat'].forEach(function (x) { if (w[x] === undefined) return; var s = String(w[x] || ''); if (s) s = M.controleer({ label: x === 'breedte' ? 'Breedte' : 'Diepte', soort: 'getal' }, s); r[x] = s; });
      if (w.hout !== undefined) { r.hout = String(w.hout || ''); if (r.hout) r.hout = M.controleer({ label: 'Kozijnhout', soort: 'hout' }, r.hout); }
      if (w.diepte !== undefined) { r.diepte = String(w.diepte || ''); if (['', 'terug', 'uit'].indexOf(r.diepte) < 0) throw Fout('Kies bij de diepte: gelijk, terugliggend of uitstekend.'); }
      if (w.dieptevanaf !== undefined) { r.dieptevanaf = String(w.dieptevanaf || ''); if (['', 'binnen', 'buiten'].indexOf(r.dieptevanaf) < 0) throw Fout('Kies vanaf welke zijde de diepte gemeten is.'); }
    }
    if (soort === 'Vulling') {
      r.vx = deel(w.vx, -0.5, 1.5); r.vy = deel(w.vy, -0.5, 1.5);   // de plek in het vak (niet u/v: v is de versie van een register)
      if (r.vx === undefined || r.vy === undefined) throw Fout('Een vulling zonder plek in het kozijn.');
      r.vulling = String(w.vulling || '');
      if (V.VULLINGEN.indexOf(r.vulling) < 0) throw Fout('Kies de vulling van het vak (bv. vast glas of draaiend).');
    }
    if (soort === 'Kruismaat') {   // 0.5 wens 20: de diagonalen van een vak (punt vx/vy in het vak) of van het hele kozijn (geen punt); binnenwerks of buitenwerks
      var kx = deel(w.vx, -0.5, 1.5), ky = deel(w.vy, -0.5, 1.5);
      if ((kx === undefined) !== (ky === undefined)) throw Fout('Een kruismaat met een halve plek in het kozijn.');
      r.vx = kx === undefined ? '' : kx; r.vy = ky === undefined ? '' : ky;
      r.werk = String(w.werk || 'binnen');
      if (r.werk !== 'binnen' && r.werk !== 'buiten') throw Fout('Kies bij de kruismaat binnenwerks of buitenwerks.');
    }
    if (soort === 'Roeden') {   // 0.7 wens 13: de roeden van een vak (punt vx/vy in het vak): aantal staand en liggend, gelijk verdeeld; breedte en soort mogen leeg
      r.vx = deel(w.vx, -0.5, 1.5); r.vy = deel(w.vy, -0.5, 1.5);
      if (r.vx === undefined || r.vy === undefined) throw Fout('Roeden zonder vak in het kozijn.');
      ['staand', 'liggend'].forEach(function (x) {
        var s = String(w[x] === undefined || w[x] === null ? '' : w[x]);
        if (s && !/^\d+$/.test(s)) throw Fout('Het aantal roeden is een heel getal.');
        var n = s ? parseInt(s, 10) : 0;
        if (n > V.MAX_ROEDEN) throw Fout('Hooguit ' + V.MAX_ROEDEN + ' staande en ' + V.MAX_ROEDEN + ' liggende roeden per vak.');
        r[x] = n;
      });
      if (!r.staand && !r.liggend) throw Fout('Roeden: minstens een staande of liggende roede (anders weghalen).');
      if (w.breedte !== undefined) { var rb = String(w.breedte || ''); if (rb) rb = M.controleer({ label: 'Breedte roede', soort: 'getal' }, rb); r.breedte = rb; }
      if (w.roedesoort !== undefined) { r.roedesoort = String(w.roedesoort || ''); if (r.roedesoort && V.ROEDESOORTEN.indexOf(r.roedesoort) < 0) throw Fout('Kies de soort roede: plakroede, glasdelend of in de spouw (of leeg).'); }
    }
    if (soort === 'Ventilatierooster') {   // 0.7 wens 14: het vak (punt vx/vy) en de plek (in het glas, op het kozijn, in de tussendorpel); een rooster van voor 0.7 heeft geen vak
      var gx = deel(w.vx, -0.5, 1.5), gy = deel(w.vy, -0.5, 1.5);
      if ((gx === undefined) !== (gy === undefined)) throw Fout('Een rooster met een halve plek in het kozijn.');
      if (gx !== undefined) { r.vx = gx; r.vy = gy; }
      if (w.plek !== undefined) { r.plek = String(w.plek || ''); if (r.plek && V.ROOSTERPLEKKEN.indexOf(r.plek) < 0) throw Fout('Kies de plek van het rooster: in het glas, op het kozijn of in de tussendorpel.'); }
    }
    if (soort === 'Ronding/boog') {   // wens 12: boog bovenop (op) of binnen de hoogte (in); f = de plek uit vrij tekenen (op: pijl als deel van de hoogte, in: aanzet vanaf onder)
      var fb = deel(w.f, 0.01, 0.99); if (fb !== undefined) r.f = fb;
      if (w.boogsoort !== undefined && w.boogsoort !== '') { r.boogsoort = String(w.boogsoort); if (r.boogsoort !== 'op' && r.boogsoort !== 'in') throw Fout('Kies de soort boog: bovenop of binnen de hoogte.'); }
    }
    if (w.draait !== undefined && soort === 'Vulling') { r.draait = String(w.draait || ''); if (r.draait && r.draait !== 'binnen' && r.draait !== 'buiten') throw Fout('Kies naar binnen of naar buiten draaiend (of leeg).'); }   // 1.0 wens 39
    if (w.zijde !== undefined) { r.zijde = String(w.zijde || ''); if (r.zijde !== '' && r.zijde !== 'binnen') throw Fout('Een onderdeel hoort bij vanuit buiten (leeg) of vanuit binnen.'); }   // wens 22
    if (w.tek !== undefined) r.tek = !!w.tek;
    return r;
  }

  function Fout(tekst, status) { var e = new Error(tekst); e.status = status || 400; e.gebruiker = true; return e; }
  function kloon(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function nuIso() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()); }
  function rnd(n) {
    var b = new Uint8Array(Math.ceil(n / 2)), s = '';
    (window.crypto || window.msCrypto).getRandomValues(b);
    for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
    return s.substring(0, n);
  }
  function rolNaam(r) { return r === KAN ? 'Kantoor' : r === BOUW ? 'Bouw' : ''; }
  var gmTeller = 0;
  function gm() { var t = Date.now() * 1000; gmTeller = Math.max(gmTeller + 1, t); return gmTeller; }   // altijd oplopend: de volgorde van toevoegen

  // ------------------------------------------------------------------ IndexedDB (met een terugval in het geheugen als de browser geen opslag geeft)
  var DB = {
    db: null, geheugen: { kv: {}, blobs: {} },
    open: function (naam) {
      return new Promise(function (klaar) {
        try {
          var r = indexedDB.open(naam || 'inmeten', 1);
          r.onupgradeneeded = function () { r.result.createObjectStore('kv'); r.result.createObjectStore('blobs'); };
          r.onsuccess = function () { DB.db = r.result; klaar(); };
          r.onerror = function () { klaar(); };
          r.onblocked = function () { klaar(); };
        } catch (e) { klaar(); }
      });
    },
    get: function (store, k) {
      if (!DB.db) return Promise.resolve(DB.geheugen[store][k]);
      return new Promise(function (klaar) {
        try {
          var r = DB.db.transaction(store, 'readonly').objectStore(store).get(k);
          r.onsuccess = function () { klaar(r.result); };
          r.onerror = function () { klaar(undefined); };
        } catch (e) { klaar(undefined); }
      });
    },
    put: function (store, k, v) {
      if (!DB.db) { DB.geheugen[store][k] = v; return Promise.resolve(); }
      return new Promise(function (klaar, mis) {
        try {
          var t = DB.db.transaction(store, 'readwrite');
          t.objectStore(store).put(v, k);
          t.oncomplete = function () { klaar(); };
          t.onerror = function () { mis(t.error); };
          t.onabort = function () { mis(t.error || new Error('Opslag vol?')); };
        } catch (e) { mis(e); }
      });
    },
    del: function (store, k) {
      if (!DB.db) { delete DB.geheugen[store][k]; return Promise.resolve(); }
      return new Promise(function (klaar) {
        try { var t = DB.db.transaction(store, 'readwrite'); t.objectStore(store).delete(k); t.oncomplete = function () { klaar(); }; t.onerror = function () { klaar(); }; }
        catch (e) { klaar(); }
      });
    },
    leeg: function () {
      if (!DB.db) { DB.geheugen = { kv: {}, blobs: {} }; return Promise.resolve(); }
      return new Promise(function (klaar, mis) {
        try {
          var t = DB.db.transaction(['kv', 'blobs'], 'readwrite');
          t.objectStore('kv').clear(); t.objectStore('blobs').clear();
          t.oncomplete = function () { klaar(); }; t.onerror = function () { mis(t.error); };
        } catch (e) { mis(e); }
      });
    }
  };

  // ------------------------------------------------------------------ de stand in het geheugen
  var L = { toestel: null, instellingen: null, projecten: {}, rol: KAN, opslag: true };

  function start(dbNaam) {
    return DB.open(dbNaam).then(function () {
      L.opslag = !!DB.db;
      return Promise.all([DB.get('kv', 'toestel'), DB.get('kv', 'instellingen'), DB.get('kv', 'projectlijst')]);
    }).then(function (r) {
      L.toestel = r[0] || { id: rnd(6), naam: '' };
      L.instellingen = r[1] || {};
      M.zetZijdeRegel(L.instellingen.zijdeRegel);
      var lijst = r[2] || [];
      if (!r[0]) DB.put('kv', 'toestel', L.toestel).catch(function () { });
      L.projecten = {};
      return Promise.all(lijst.map(function (pid) { return DB.get('kv', 'project:' + pid).then(function (p) { if (p) L.projecten[pid] = p; }); }));
    });
  }
  function bewaar(p) {
    return DB.put('kv', 'project:' + p.id, p).then(function () { return DB.put('kv', 'projectlijst', Object.keys(L.projecten)); })
      .catch(function (e) { throw Fout('Kon niet op dit toestel bewaren (opslag vol?): ' + (e && e.message || e), 507); });
  }
  function wie() { return L.toestel.naam || ('toestel ' + L.toestel.id); }
  function meta(reg, rol) { reg.t = nuIso(); reg.rol = rol; reg.pc = wie(); }
  function nieuweVersie(reg) {
    var v = L.toestel.id + rnd(8);
    reg.v = v;
    reg.hist = (reg.hist || []).concat([v]);
    if (reg.hist.length > MAX_HIST) reg.hist = reg.hist.slice(-MAX_HIST);
  }
  function samenH(a, b) {
    var r = (a || []).slice();
    (b || []).forEach(function (x) { if (r.indexOf(x) < 0) r.push(x); });
    return r.length > MAX_HIST ? r.slice(-MAX_HIST) : r;
  }

  function compleet() { return M.compleetVan(L.instellingen.compleet); }
  /** 0.6: vanaf hoeveel mm een gemeten maat afwijkt van de maat uit de schaal van de tekening (instelling, standaard 50). */
  function afwijkingMm() { var x = Number(L.instellingen.afwijkingMm); return x > 0 ? x : O.STANDAARD_MM; }
  // ------------------------------------------------------------------ 0.6 (wens 18): de fase van een project en de vaste kopie 'voor'
  function fase(p) { return O.faseVan(p); }
  /** De vaste kopie van de vorm (bij het vrijgeven, of als kantoor daarna de vorm verandert van een kozijn waar de bouw niets aan veranderd heeft). */
  function zetVoor(k) {
    k.voor = O.voorVan(k, nuIso(), L.toestel.id + rnd(10), gm());
    var t = tekVan(k);
    k.voor.kp = t ? K.nrVanKozijn(k, t) : null;   // 0.8: het koppelnummer (de gevel met zijn koppellijn) bij het vrijgeven
    k.voor.fase = faseBij(k);   // 1.0: de fase bij het vrijgeven (met de hand, of uit het vlak)
  }
  /** 1.0: de fase van een kozijn nu (het id; met de hand of uit het vlak), of null. */
  function faseBij(k) {
    var hand = k.fase || '';
    if (hand === F.GEEN) return null;
    if (hand) return hand;
    for (var pid in L.projecten) if (L.projecten.hasOwnProperty(pid) && L.projecten[pid].kozijnen[k.id] === k) {
      var p = L.projecten[pid];
      if (!faseLijst(p).length) return null;
      var z = projectZicht(p, KAN), x = F.bepaal(z)[k.id];
      return x && x.id ? x.id : null;
    }
    return null;
  }
  function faseLijst(p) { return p.fasering && Array.isArray(p.fasering.lijst) ? p.fasering.lijst : []; }
  function tekVan(k) { for (var pid in L.projecten) if (L.projecten.hasOwnProperty(pid) && L.projecten[pid].tekeningen[k.tekening]) return L.projecten[pid].tekeningen[k.tekening]; return null; }
  function bouwVeranderd(k) { return !k.bouw && O.vormAnders(k); }
  function nietOverschrijven(k) {
    return Fout('Kozijn ' + k.merk + ' is op de bouw al aangepast (vorm, TS/TD of vulling). Er is niets overschreven: overleg met de bouw, of laat de bouw het aanpassen.', 409);
  }
  function herkenning() {
    var h = L.instellingen.herkenning || {}, r = {};
    ['minB', 'maxB', 'minH', 'maxH'].forEach(function (k) { var v = Number(h[k]); r[k] = v > 0 ? v : STANDAARD_HERKENNING[k]; });
    return r;
  }
  function moetKantoor(rol) { if (rol !== KAN) throw Fout('Dit kan alleen kantoor. Zet de schakelaar bovenin op Kantoor.', 403); }
  function moetProject(id) { var p = L.projecten[id]; if (!p) throw Fout('Dit project staat niet (meer) op dit toestel.', 404); return p; }
  function moetTekening(p, id) { var t = p.tekeningen[id]; if (!t || t.weg) throw Fout('Deze tekening bestaat niet (meer).', 404); return t; }
  function moetKozijn(p, id) { var k = p.kozijnen[id]; if (!k || k.weg) throw Fout('Dit kozijn bestaat niet (meer).', 404); return k; }
  function vrij(d, k, max, veld, nodig) {
    var s = String(d[k] === undefined || d[k] === null ? '' : d[k]).replace(/\r\n?/g, '\n');
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s)) throw Fout("'" + veld + "' bevat tekens die niet kunnen.");
    if (nodig && !s.length) throw Fout("Vul '" + veld + "' in.");
    if (s.length > max) throw Fout("'" + veld + "' is te lang (hooguit " + max + ' tekens).');
    return s;
  }

  // ------------------------------------------------------------------ wat de schermen zien (zoals de server het gaf)
  function lijstOp(obj) {
    return Object.keys(obj).map(function (k) { return obj[k]; }).sort(function (a, b) { return (a.gm || 0) - (b.gm || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  }
  /** Het kozijn zoals de schermen en de maatregels het zien: zonder weggehaalde onderdelen en foto's. */
  function kozijnZicht(k) {
    var velden = {};
    Object.keys(k.velden).forEach(function (s) { var v = k.velden[s]; velden[s] = { w: v.w, n: v.n, t: v.t, rol: v.rol, pc: v.pc || '' }; });
    return {
      id: k.id, tekening: k.tekening, merk: k.merk, vorm: k.vorm, pts: kloon(k.pts), geo: k.geo ? kloon(k.geo) : null, aanzicht: k.aanzicht ? kloon(k.aanzicht) : null, muur: k.muur ? kloon(k.muur) : null, fase: k.fase || '', velden: velden,
      onderdelen: lijstOp(k.onderdelen).filter(function (o) { return !o.weg; }).map(function (o) {
        var r = { id: o.id, soort: o.soort, positie: o.positie, vanaf: o.vanaf, opm: o.opm, n: o.n, t: o.t, rol: o.rol };
        EXTRA.forEach(function (x) { if (o[x] !== undefined && o[x] !== '') r[x] = o[x]; });
        return r;
      }),
      fotos: lijstOp(k.fotos).filter(function (f) { return !f.weg; }).map(function (f) { return { id: f.id, bestand: f.bestand, soort: f.soort, notitie: f.notitie, t: f.t, rol: f.rol }; }),
      opmerkingen: lijstOp(k.opmerkingen).filter(function (o) { return !o.weg; }).map(function (o) { return { id: o.id, tekst: o.tekst, t: o.t, rol: o.rol }; }),
      n: k.n || 0,
      // 0.6: de vaste kopie van kantoor, nieuw op de bouw, vervalt; 1.0: door wie en wanneer op de bouw toegevoegd
      voor: k.voor ? kloon(k.voor) : null, bouw: !!k.bouw, vv: k.vv && k.vv.aan ? { aan: true, opm: k.vv.opm || '', t: k.vv.t || '', rol: k.vv.rol || '' } : null,
      bouwVan: k.bouw && k.bouwVan ? { door: k.bouwVan.door || '', tijd: k.bouwVan.tijd || '' } : null,
      wasMerk: Array.isArray(k.wasMerk) && k.wasMerk.length ? k.wasMerk.slice() : null,   // 1.0 wens 43
      spraak: k.spraak ? kloon(window.Spraak.lijst(k.spraak)) : []   // 1.1 wens 49: de ingesproken teksten (alleen lezen; telt niet mee voor de stand)
    };
  }
  function kozijnMetStatus(k, c) {
    var z = kozijnZicht(k), m = M.matenVan(z);
    z.status = M.statusVan(z, c); z.ontbreekt = M.ontbreekt(z, c, m); z.reken = M.reken(z);
    z.actief = Object.keys(m.actief).sort(); z.los = m.los;
    return z;
  }
  /** 1.1: is dit het voorbeeldproject (verzonnen gegevens, 99101 of 99102 uit voorbeeld.js)? Het scherm verbergt het tot de schakelaar Voorbeeldproject tonen aan staat. */
  function isVoorbeeld(p) { return !!p.voorbeeld || ((p.info.werknummer === '99101' || p.info.werknummer === '99102') && /\(verzonnen voorbeeld\)/.test(p.info.omschrijving || '')); }
  function actieveKozijnen(p) { return Object.keys(p.kozijnen).map(function (k) { return p.kozijnen[k]; }).filter(function (k) { return !k.weg; }); }
  function standVoor(rol) {
    var c = compleet(), h = herkenning();
    var projecten = Object.keys(L.projecten).map(function (id) { return L.projecten[id]; })
      .filter(function (p) { return rol === KAN || !p.info.archief; })
      .sort(function (a, b) { return a.gemaakt < b.gemaakt ? 1 : a.gemaakt > b.gemaakt ? -1 : 0; })
      .map(function (p) {
        var tel = { rood: 0, oranje: 0, groen: 0 }, kz = actieveKozijnen(p);
        kz.forEach(function (k) { tel[M.statusVan(kozijnZicht(k), c)]++; });
        return { id: p.id, werknummer: p.info.werknummer, adres: p.info.adres, omschrijving: p.info.omschrijving, archief: !!p.info.archief,
          tekeningen: Object.keys(p.tekeningen).filter(function (t) { return !p.tekeningen[t].weg; }).length, kozijnen: kz.length,
          rood: tel.rood, oranje: tel.oranje, groen: tel.groen, gemaakt: p.gemaakt, gedeeld: p.gedeeld || null, ingelezen: p.ingelezen || null,
          fase: fase(p), vrijgegeven: p.fase && p.fase.vrijT || null, ingemeten: p.fase && p.fase.klaarT || null, voorbeeld: isVoorbeeld(p) };
      });
    return {
      versie: VERSIE, rol: rol, rolNaam: rolNaam(rol), proef: false, servertijd: nuIso(), projecten: projecten,
      velden: kloon(M.VELDEN), groepen: M.GROEPEN.map(function (g) { return { sleutel: g, label: M.GROEPLABEL[g] }; }), compleet: c, zijdeRegel: M.zijdeRegel(), afwijkingMm: afwijkingMm(), tolerantie: M.TOLERANTIE,
      onderdeelSoorten: M.ONDERDEEL_SOORTEN.slice(), vanaf: M.VANAF.slice(), fotoSoorten: M.FOTO_SOORTEN.slice(), herkenning: h,
      toestel: { id: L.toestel.id, naam: L.toestel.naam }, opslag: L.opslag
    };
  }
  /** 0.8: de koppeling van een tekening zoals de schermen haar zien (zonder de versievelden). */
  function kpZicht(kp) { if (!kp) return null; var r = { nr: kp.nr || '', lijnen: kloon(kp.lijnen || []), nulpunt: kp.nulpunt ? kloon(kp.nulpunt) : null }; if (kp.schaalVan) r.schaalVan = kp.schaalVan; if (kp.laag) r.laag = kloon(kp.laag); if (typeof kp.peil0 === 'number') r.peil0 = kp.peil0; if (kp.vlak) r.vlak = kloon(kp.vlak); return r; }
  /** De tekeningen en kozijnen zoals de schermen ze zien, met de fases (1.0). */
  function projectZicht(p, rol) {
    var c = compleet();
    var tek = Object.keys(p.tekeningen).map(function (t) { return p.tekeningen[t]; }).filter(function (t) { return !t.weg; })
      .sort(function (a, b) { return (a.gemaakt < b.gemaakt ? -1 : a.gemaakt > b.gemaakt ? 1 : 0) || (a.pagina - b.pagina) || (a.gm || 0) - (b.gm || 0); })
      .map(function (t) {
        var d = { id: t.id, naam: t.naam, soort: t.soort, beeld: t.beeld || '', vector: t.vector || '', bron: t.bron || '', w: t.w, h: t.h, mm: t.mm, pagina: t.pagina || 0, schaal: t.schaal ? kloon(t.schaal) : null, gebruik: t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel', kp: kpZicht(t.kp),
          fv: t.fv && t.fv.vlakken && t.fv.vlakken.length ? kloon(t.fv.vlakken) : null, los: !!t.los };   // 1.0: de vlakken van de fases; de tekening voor kozijnen zonder plek
        if (t.gebruik === 'plattegrond' && t.kaart && t.kaart.punten && t.kaart.punten.length) d.kaart = kaartZicht(t.kaart);   // 1.2.3 (wens 82): de plattegrond op de kaart
        if (rol === KAN) d.voorstellen = kloon(t.voorstellen || []);
        return d;
      });
    var kz = actieveKozijnen(p).sort(function (a, b) { return M.merkVolgorde(a.merk, b.merk); }).map(function (k) { return kozijnMetStatus(k, c); });
    return { tekeningen: tek, kozijnen: kz, fasen: kloon(faseLijst(p)), compleet: c };
  }
  function projectVoor(rol, id) {
    var p = moetProject(id);
    if (rol === BOUW && p.info.archief) throw Fout('Dit project staat in het archief.', 404);
    var z = projectZicht(p, rol), c = z.compleet;
    // 1.0: de fase van elk kozijn (met de hand, uit een vlak, of via de plattegrond)
    var fz = F.bepaal(z);
    z.kozijnen.forEach(function (k) { k.faseNu = fz[k.id] || { id: '', naam: '', kleur: '', bron: '' }; });
    // 1.0: de opnames (zonder de vaste kopie; die haalt het scherm apart op)
    var eigen = lopende(p);
    var opn = OP.opVolgorde(p.opnames || {}).map(function (o) { return opnameKort(o); });
    return { project: { id: p.id, werknummer: p.info.werknummer, adres: p.info.adres, omschrijving: p.info.omschrijving, archief: !!p.info.archief,
        fase: fase(p), vrijgegeven: p.fase && p.fase.vrijT || null, ingemeten: p.fase && p.fase.klaarT || null, ingemetenDoor: p.fase && p.fase.klaarPc || null },
      afwijkingMm: afwijkingMm(),
      tekeningen: z.tekeningen, kozijnen: z.kozijnen, fasen: z.fasen, opnames: opn, lopend: eigen ? eigen.id : null,
      n: p.n, compleet: c, volgendMerk: volgendMerk(p), servertijd: nuIso(), gedeeld: p.gedeeld || null, ingelezen: p.ingelezen || null };
  }

  // ------------------------------------------------------------------ projecten
  function projectOpslaan(rol, d) {
    moetKantoor(rol);
    var id = String(d.id || ''), werk = String(d.werknummer || '').trim();
    if (!RE_WERK.test(werk)) throw Fout('Vul een werknummer in (letters, cijfers, - _ . /, hooguit 30 tekens).');
    var adres = vrij(d, 'adres', 200, 'adres', true), oms = vrij(d, 'omschrijving', 500, 'omschrijving', false);
    if (id) moetProject(id);
    Object.keys(L.projecten).forEach(function (x) { if (x !== id && L.projecten[x].info.werknummer.toLowerCase() === werk.toLowerCase()) throw Fout('Werknummer ' + werk + ' staat al op dit toestel.'); });
    var p;
    if (id) { p = L.projecten[id]; }
    else {
      id = 'P' + rnd(12);
      p = { id: id, formaat: FORMAAT, gemaakt: nuIso(), n: 0, info: { archief: false }, tekeningen: {}, kozijnen: {}, gedaan: {} };
      L.projecten[id] = p;
    }
    p.info.werknummer = werk; p.info.adres = adres; p.info.omschrijving = oms;
    meta(p.info, rol); nieuweVersie(p.info);
    return bewaar(p).then(function () { return { id: id }; });
  }
  function projectArchief(rol, d) {
    moetKantoor(rol);
    var p = moetProject(d.id);
    p.info.archief = !!d.aan; meta(p.info, rol); nieuweVersie(p.info);
    return bewaar(p).then(function () { return null; });
  }
  /** Een project van dit toestel verwijderen (de tekeningen en foto's blijven in de opslag tot Alles wissen; ze kosten weinig). */
  /** De bestandsnamen (inhoud-hash + extensie) die in een stuk gegevens voorkomen (tekeningen, foto's, ook die van opnames). */
  function blobNamen(x) { var s = typeof x === 'string' ? x : JSON.stringify(x || {}), r = {}, m, re = /[0-9a-f]{24,64}\.[a-z0-9]{2,5}/g; while ((m = re.exec(s))) r[m[0]] = true; return r; }
  /** Een project van dit toestel halen. 1.2.2 (wens 77): ook de bestanden (tekeningen, foto's) die alleen dit project gebruikt;
      een bestand dat een ander project of de wachtrij nog noemt, blijft staan. Geeft het aantal weggehaalde bestanden. */
  function projectVanToestel(id) {
    var p = moetProject(id), eigen = blobNamen(p);
    delete L.projecten[id];
    var ander = blobNamen(L.projecten), los = '';
    try { for (var i = 0; i < localStorage.length; i++) los += localStorage.getItem(localStorage.key(i)) || ''; } catch (e) { }
    var nog = blobNamen(los), weg = Object.keys(eigen).filter(function (n) { return !ander[n] && !nog[n]; });
    return DB.del('kv', 'project:' + id).then(function () { return DB.put('kv', 'projectlijst', Object.keys(L.projecten)); })
      .then(function () { return Promise.all(weg.map(function (n) { return DB.del('blobs', 'b:' + n).catch(function () { }); })); })
      .then(function () { return weg.length; });
  }

  // ------------------------------------------------------------------ bestanden (tekeningen, foto's) met de inhoud-hash als naam
  function hex(buf) { var a = new Uint8Array(buf), s = ''; for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16); return s; }
  function zwakkeHash(buf) {   // alleen als de browser geen crypto.subtle heeft (geen https)
    var a = new Uint8Array(buf), h1 = 0x811c9dc5, h2 = 0x01000193 ^ a.length, i;
    for (i = 0; i < a.length; i++) { h1 = Math.imul(h1 ^ a[i], 16777619) >>> 0; h2 = Math.imul(h2 + a[i], 2246822519) >>> 0; h2 = ((h2 << 13) | (h2 >>> 19)) >>> 0; }
    return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8) + ('00000000' + (a.length >>> 0).toString(16)).slice(-8);
  }
  function hashVan(buf) {
    if (window.crypto && crypto.subtle && crypto.subtle.digest) return crypto.subtle.digest('SHA-1', buf).then(hex, function () { return zwakkeHash(buf); });
    return Promise.resolve(zwakkeHash(buf));
  }
  function leesBuffer(blob) {
    if (blob.arrayBuffer) return blob.arrayBuffer();
    return new Promise(function (klaar, mis) { var r = new FileReader(); r.onload = function () { klaar(r.result); }; r.onerror = function () { mis(r.error); }; r.readAsArrayBuffer(blob); });
  }
  function bewaarBlob(blob, ext) {
    return leesBuffer(blob).then(function (buf) {
      return hashVan(buf).then(function (h) {
        var naam = h + '.' + ext, type = ext === 'png' ? 'image/png' : ext === 'jpg' ? 'image/jpeg' : ext === 'json' ? 'application/json' : 'application/octet-stream';
        var b = new Blob([buf], { type: type });
        return DB.get('blobs', 'b:' + naam).then(function (al) { return al ? naam : DB.put('blobs', 'b:' + naam, b).then(function () { return naam; }); })
          .catch(function () { throw Fout('Het bestand kon niet op dit toestel worden bewaard (opslag vol?).', 507); });
      });
    });
  }
  function blob(naam) { return DB.get('blobs', 'b:' + naam); }

  // ------------------------------------------------------------------ tekeningen inladen: PNG/JPG als beeld, DXF als lijnen met herkenning
  var PDF_TEKST = 'Een PDF kan deze online versie (nog) niet lezen. Zet de bladzijde eerst om naar een PNG of JPG (bv. een schermafbeelding van de PDF, of in het PDF-programma: Exporteren/Opslaan als afbeelding) en laad die in. Een DXF kan ook.';
  var DWG_TEKST = 'Een DWG kan de app niet lezen. Open de tekening in het tekenprogramma en kies Opslaan als > DXF (ASCII), en laad die DXF hier in. Een PNG of JPG van de tekening kan ook.';
  function begint(a, s) { if (a.length < s.length) return false; for (var i = 0; i < s.length; i++) if (a[i] !== s.charCodeAt(i)) return false; return true; }
  function soortVan(a, naam) {
    var ext = (/\.([^.]+)$/.exec(naam || '') || ['', ''])[1].toLowerCase();
    if (begint(a, 'AC10') || ext === 'dwg') return 'dwg';
    if (a.length > 8 && a[0] === 0x89 && a[1] === 0x50 && a[2] === 0x4E && a[3] === 0x47) return 'png';
    if (a.length > 3 && a[0] === 0xFF && a[1] === 0xD8 && a[2] === 0xFF) return 'jpg';
    if (begint(a, '%PDF')) return 'pdf';
    var begin = ''; for (var i = 0; i < Math.min(a.length, 4096); i++) begin += String.fromCharCode(a[i]);
    if (ext === 'dxf' || begin.indexOf('SECTION') >= 0) return 'dxf';
    return '';
  }
  function beeldMaat(b) {
    return new Promise(function (klaar, mis) {
      var u = URL.createObjectURL(b), img = new Image();
      img.onload = function () { URL.revokeObjectURL(u); klaar([img.naturalWidth, img.naturalHeight]); };
      img.onerror = function () { URL.revokeObjectURL(u); mis(Fout('Het beeld kan niet worden gelezen (beschadigd of geen PNG/JPG).')); };
      img.src = u;
    });
  }
  function tekstUit(buf) {
    var t;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { try { t = new TextDecoder('windows-1252').decode(buf); } catch (e2) { t = new TextDecoder().decode(buf); } }
    return t;
  }
  function tekeningInladen(rol, pid, file, naamIn, gebruik) {
    moetKantoor(rol);
    var p = moetProject(pid);
    if (p.info.archief) return Promise.reject(Fout('Dit project staat in het archief.'));
    var naam = String(naamIn || file.name || 'tekening');
    var kaal = naam.replace(/\.[^.]*$/, '').substring(0, 80) || 'tekening';
    return leesBuffer(file).then(function (buf) {
      var a = new Uint8Array(buf);
      if (!a.length) throw Fout('Het bestand is leeg.');
      var soort = soortVan(a, naam);
      if (soort === 'dwg') throw Fout(DWG_TEKST);
      if (soort === 'pdf') throw Fout(PDF_TEKST);
      if (soort === 'png' || soort === 'jpg') {
        var b = new Blob([buf], { type: soort === 'png' ? 'image/png' : 'image/jpeg' });
        return Promise.all([beeldMaat(b), bewaarBlob(b, soort)]).then(function (r) {
          return [{ naam: kaal, soort: 'beeld', bron: r[1], beeld: r[1], vector: '', w: r[0][0], h: r[0][1], mm: 1, pagina: 0, voorstellen: [], melding: '' }];
        });
      }
      if (soort === 'dxf') {
        var u = window.Dxf.lees(tekstUit(buf), herkenning());
        var vec = JSON.stringify({ w: u.w, h: u.h, mm: u.mm, p: u.p, t: u.t });
        return Promise.all([bewaarBlob(new Blob([buf]), 'dxf').catch(function () { return ''; }), bewaarBlob(new Blob([vec], { type: 'application/json' }), 'json')]).then(function (r) {
          return [{ naam: kaal, soort: 'dxf', bron: r[0], beeld: '', vector: r[1], w: u.w, h: u.h, mm: u.mm, eenheid: u.eenheid, pagina: 0, voorstellen: u.voorstellen, melding: u.ingekort ? 'De tekening is groot: niet alle lijnen worden getoond.' : '' }];
        });
      }
      throw Fout('Dit soort bestand kan de app niet lezen. Laad een PNG, JPG of DXF in.');
    }).then(function (delen) {
      var ids = [], meldingen = [], vs = 0;
      delen.forEach(function (x) {
        var id = 'T' + rnd(12);
        var t = { id: id, gemaakt: nuIso(), gm: gm(), naam: x.naam, soort: x.soort, bron: x.bron, beeld: x.beeld, vector: x.vector, w: x.w, h: x.h, mm: x.mm, pagina: x.pagina, voorstellen: x.voorstellen, gebruik: gebruik === 'plattegrond' ? 'plattegrond' : 'gevel', weg: false };
        meta(t, rol); nieuweVersie(t);
        p.tekeningen[id] = t;
        ids.push(id); vs += x.voorstellen.length;
        if (x.melding) meldingen.push(x.melding);
      });
      return bewaar(p).then(function () { return { ids: ids, meldingen: meldingen, voorstellen: vs }; });
    });
  }
  function tekeningNaam(rol, d) {
    moetKantoor(rol);
    var p = projectVan(d.id, 'tekeningen'), t = moetTekening(p, d.id);
    t.naam = vrij(d, 'naam', 80, 'naam', true);
    if (d.gebruik === 'gevel' || d.gebruik === 'plattegrond') t.gebruik = d.gebruik;
    meta(t, rol); nieuweVersie(t);
    return bewaar(p).then(function () { return null; });
  }
  function tekeningWeg(rol, d) {
    moetKantoor(rol);
    var p = projectVan(d.id, 'tekeningen'), t = moetTekening(p, d.id);
    var metMaten = actieveKozijnen(p).filter(function (k) { return k.tekening === t.id && M.ietsIngevuld(kozijnZicht(k)); })[0];
    if (metMaten && !d.toch) throw Fout("Op deze tekening staan kozijnen met ingevulde maten of foto's (bv. " + metMaten.merk + '). Weet je het zeker?', 409);
    t.weg = true; t.wegT = nuIso();
    actieveKozijnen(p).forEach(function (k) { if (k.tekening === t.id) { k.weg = true; k.wegT = t.wegT; } });
    return bewaar(p).then(function () { return null; });
  }
  /** Het project waar een tekening of kozijn in staat. */
  function projectVan(id, waar) {
    for (var pid in L.projecten) if (L.projecten.hasOwnProperty(pid) && L.projecten[pid][waar][id]) return L.projecten[pid];
    throw Fout(waar === 'kozijnen' ? 'Dit kozijn bestaat niet (meer).' : 'Deze tekening bestaat niet (meer).', 404);
  }

  // ------------------------------------------------------------------ kozijnen (vorm en merk: alleen kantoor)
  function controleerPunten(d, t) {
    if (d.geo) {   // 0.4: de vorm als geo (boog, rond, ovaal); de punten van de omtrek rekent de opslag zelf uit
      var g;
      try { g = V.controleerGeo(d.geo, t.w, t.h); } catch (e) { throw Fout(e.message); }
      return { vorm: V.vormNaam(g), pts: V.omtrek(g), geo: g };
    }
    var vorm = String(d.vorm || '');
    if (vorm !== 'rechthoek' && vorm !== 'veelhoek') throw Fout('Kies de vorm: rechthoek of veelhoek.');
    var p = (Array.isArray(d.pts) ? d.pts : []).filter(function (x) { return Array.isArray(x) && x.length >= 2; }).map(function (x) { return [Number(x[0]), Number(x[1])]; });
    if (p.length < 3 || p.length > 300) throw Fout('Een kozijn heeft minstens 3 en hooguit 300 punten.');
    if (vorm === 'rechthoek' && p.length !== 4) throw Fout('Een rechthoek heeft 4 punten.');
    var r = p.map(function (x) {
      if (!isFinite(x[0]) || !isFinite(x[1])) throw Fout('Een punt van het kozijn klopt niet.');
      return [Math.round(Math.max(0, Math.min(t.w, x[0])) * 10) / 10, Math.round(Math.max(0, Math.min(t.h, x[1])) * 10) / 10];
    });
    var xs = r.map(function (q) { return q[0]; }), ys = r.map(function (q) { return q[1]; });
    if (Math.max.apply(null, xs) - Math.min.apply(null, xs) <= 0 || Math.max.apply(null, ys) - Math.min.apply(null, ys) <= 0) throw Fout('Het kozijn heeft geen breedte of hoogte.');
    return { vorm: vorm, pts: r };
  }
  /** Het volgende vrije merk (K + nummer). ruim (1.2.1, B6, de bouw): over alles wat dit toestel van het project kent: ook kozijnen die in deze stand
      verborgen zijn (een dag van een ander toestel), oude merken en de kozijnen in de vaste opnames. Een echt weggehaald kozijn geeft zijn merk vrij. Zo krijgt een nieuw kozijn op de bouw nooit
      een merk dat kantoor of een ander toestel al gebruikt. */
  function volgendMerk(p, ruim) {
    var max = 0;
    function zie(m0) { var m = /^K(\d+)$/i.exec(String(m0 || '')); if (m && +m[1] > max) max = +m[1]; }
    (ruim ? Object.keys(p.kozijnen).map(function (x) { return p.kozijnen[x]; }).filter(function (k) { return !k.weg || k.wegStand; }) : actieveKozijnen(p)).forEach(function (k) { zie(k.merk); if (ruim) (k.wasMerk || []).forEach(zie); });
    if (ruim) Object.keys(p.opnames || {}).forEach(function (o) { var kp = p.opnames[o].kopie; ((kp && kp.kozijnen) || []).forEach(function (k) { zie(k.merk); }); });
    var n = max + 1;
    return 'K' + (n < 10 ? '0' : '') + n;
  }
  function merkVrij(p, merk, behalve) {
    var ander = actieveKozijnen(p).filter(function (k) { return k.id !== behalve && String(k.merk).toLowerCase() === merk.toLowerCase(); })[0];
    if (ander) throw Fout('Merk ' + merk + ' bestaat al in dit project.');
  }
  /** 0.7 (wens 11-rest): de buitenzijde van een nieuw kozijn in een plattegrond: van het midden van de andere kozijnen op die plattegrond af
      (zonder andere kozijnen: van het midden van de tekening af). Een klik op het pijltje draait hem om. */
  function muurVoorstel(p, t, k) {
    var c = [0, 0], n = 0;
    actieveKozijnen(p).forEach(function (x) { if (x.tekening !== t.id || x.id === k.id) return; var r = V.kader(x.pts); c[0] += (r[0] + r[2]) / 2; c[1] += (r[1] + r[3]) / 2; n++; });
    c = n ? [c[0] / n, c[1] / n] : [t.w / 2, t.h / 2];
    return V.standaardMuur(V.geoVan(k), c, [t.w / 2, t.h / 2]);
  }
  /** Een kozijn aanmaken. Kantoor: altijd. 0.6 (wens 18): de bouw ook, als het project vrijgegeven is; het krijgt het volgende vrije merk en "nieuw op de bouw". */
  function kozijnMaken(rol, d) {
    var p = projectVan(d.tekening, 'tekeningen'), t = moetTekening(p, d.tekening);
    if (rol !== KAN) {
      if (rol !== BOUW) moetKantoor(rol);
      if (fase(p) === 'voorbereiding') throw Fout('Dit project is nog niet vrijgegeven voor het inmeten. Een nieuw kozijn tekenen kan pas na de vrijgave door kantoor.', 403);
    }
    var merkIn = String(d.merk || '');
    if (merkIn && !RE_MERK.test(merkIn)) throw Fout('Een merk heeft letters en cijfers (hooguit 20 tekens), bv. K01 of 1.03.');
    var c = controleerPunten(d, t), merk = merkIn || volgendMerk(p, rol === BOUW);
    merkVrij(p, merk, null);
    var id = 'Z' + rnd(12);
    var k = { id: id, gemaakt: nuIso(), gm: gm(), tekening: t.id, merk: merk, vorm: c.vorm, pts: c.pts, weg: false, n: ++p.n, velden: {}, onderdelen: {}, fotos: {}, opmerkingen: {} };
    if (c.geo) k.geo = c.geo;
    if (t.gebruik === 'plattegrond') k.muur = muurVoorstel(p, t, k);   // 0.7: de buitenzijde, voorstel: van het midden van de andere kozijnen af
    if (rol === BOUW) { k.bouw = true; k.bouwVan = { door: wie(), tijd: nuIso() }; }   // 1.0: door wie en wanneer op de bouw toegevoegd
    else if (fase(p) !== 'voorbereiding') zetVoor(k);   // kantoor na de vrijgave: een nieuw kozijn is meteen voorbereid
    meta(k, rol); nieuweVersie(k);
    p.kozijnen[id] = k;
    return bewaar(p).then(function () { return { id: id, merk: merk }; });
  }
  /** 0.4: een kopie van een kozijn op een andere plek (Ctrl + slepen), met een eigen nieuw merk.
      Mee: de vorm en de indeling (TS, TO, boog, vullingen, zonder maat). Niet mee: maten, foto's, opmerkingen (elk kozijn wordt apart ingemeten). */
  function kozijnKopie(rol, d) {
    moetKantoor(rol);
    var p = projectVan(d.id, 'kozijnen'), k = moetKozijn(p, d.id), t = moetTekening(p, k.tekening);
    var dx = Number(d.dx), dy = Number(d.dy);
    if (!isFinite(dx) || !isFinite(dy)) throw Fout('De plek van de kopie klopt niet.');
    var g = V.geoVan(k), kr = V.kader(V.omtrek(g));
    dx = Math.max(-kr[0], Math.min(t.w - kr[2], dx)); dy = Math.max(-kr[1], Math.min(t.h - kr[3], dy));   // de kopie blijft op de tekening
    var c = controleerPunten({ geo: V.verschuif(g, dx, dy) }, t), merk = volgendMerk(p), id = 'Z' + rnd(12);
    var n = { id: id, gemaakt: nuIso(), gm: gm(), tekening: t.id, merk: merk, vorm: c.vorm, pts: c.pts, geo: c.geo, weg: false, n: ++p.n, velden: {}, onderdelen: {}, fotos: {}, opmerkingen: {} };
    if (k.aanzicht) n.aanzicht = kloon(k.aanzicht);
    if (k.muur) n.muur = kloon(k.muur);   // 0.7: de buitenzijde gaat mee
    meta(n, rol); nieuweVersie(n);
    var nieuwId = {};
    Object.keys(k.onderdelen).forEach(function (oid) { var o = k.onderdelen[oid]; if (!o.weg && (['TS', 'TO', 'Ronding/boog', 'Vulling', 'Roeden'].indexOf(o.soort) >= 0 || (o.soort === 'Ventilatierooster' && o.vx !== undefined))) nieuwId[oid] = 'o' + rnd(12); });   // 0.7: ook roeden en een getekend rooster
    Object.keys(nieuwId).forEach(function (oid) {
      var o = k.onderdelen[oid], x = { id: nieuwId[oid], gm: gm(), soort: o.soort, positie: '', vanaf: o.vanaf || '', opm: o.opm || '', weg: false, tek: true, n: ++p.n };
      EXTRA.forEach(function (e) { if (o[e] !== undefined && e !== 'tek') x[e] = o[e]; });
      if (x.begin) x.begin = nieuwId[x.begin] || ''; if (x.eind) x.eind = nieuwId[x.eind] || '';
      meta(x, rol); nieuweVersie(x);
      n.onderdelen[x.id] = x;
    });
    if (fase(p) !== 'voorbereiding') zetVoor(n);
    p.kozijnen[id] = n;
    return bewaar(p).then(function () { return { id: id, merk: merk }; });
  }
  /** 0.4: opnieuw merken in een keer (lijst {id, merk}); de merken moeten daarna allemaal anders zijn. */
  function kozijnHermerk(rol, d) {
    moetKantoor(rol);
    var lijst = Array.isArray(d.lijst) ? d.lijst : [];
    if (!lijst.length) throw Fout('Geen kozijnen om te merken.');
    var p = projectVan(String(lijst[0].id || ''), 'kozijnen'), nieuw = {}, gezien = {};
    lijst.forEach(function (x) {
      var k = moetKozijn(p, String(x.id || '')), m = String(x.merk || '');
      if (!RE_MERK.test(m)) throw Fout('Een merk heeft letters en cijfers (hooguit 20 tekens), bv. K01 of 1.03.');
      if (gezien[m.toLowerCase()]) throw Fout('Merk ' + m + ' staat twee keer in de nieuwe nummering.');
      gezien[m.toLowerCase()] = 1; nieuw[k.id] = m;
    });
    actieveKozijnen(p).forEach(function (k) { if (!nieuw[k.id] && gezien[String(k.merk).toLowerCase()]) throw Fout('Merk ' + k.merk + ' bestaat al op een andere tekening. Kies een ander eerste nummer.'); });
    var anders = 0;
    var bewaarOud = fase(p) !== 'voorbereiding' || Object.keys(p.opnames || {}).length > 0;   // 1.0 wens 43: na de vrijgave of een opname blijft het oude merk bewaard ("was K07")
    Object.keys(nieuw).forEach(function (id) { var k = p.kozijnen[id]; if (k.merk === nieuw[id]) return; if (bewaarOud) { var w = Array.isArray(k.wasMerk) ? k.wasMerk.filter(function (x) { return x !== k.merk && x !== nieuw[id]; }) : []; w.push(k.merk); k.wasMerk = w.slice(-10); } k.merk = nieuw[id]; k.n = ++p.n; meta(k, rol); nieuweVersie(k); anders++; });
    return bewaar(p).then(function () { return { anders: anders }; });
  }
  /** 0.4: de schaal van een tekening (mm per eenheid, liggend en staand); leeg = geen schaal. */
  function tekeningSchaal(rol, d) {
    moetKantoor(rol);
    var p = projectVan(d.id, 'tekeningen'), t = moetTekening(p, d.id);
    if (t.kp && t.kp.schaalVan) { delete t.kp.schaalVan; meta(t.kp, rol); nieuweVersie(t.kp); }   // 0.8: zelf geschaald: niet meer uit de koppeling
    if (d.weg) delete t.schaal;
    else {
      var x = Number(d.x), y = Number(d.y);
      if (!(x > 0) || !(y > 0) || !isFinite(x) || !isFinite(y) || x > 1e6 || y > 1e6 || x / y > 20 || y / x > 20) throw Fout('Die schaal klopt niet. Klik twee punten die ver uit elkaar liggen en typ de echte afstand in mm.');
      t.schaal = { x: x, y: y };
    }
    meta(t, rol); nieuweVersie(t);
    return bewaar(p).then(function () { return null; });
  }
  /** 0.8: de koppeling van een tekening: het koppelnummer (gevel), de koppellijnen en het nulpunt (plattegrond). Alleen kantoor.
      d = { id, nr?, lijnen?, nulpunt? } (wat ontbreekt blijft). Daarna krijgt een gevel zonder eigen schaal zijn schaal uit de koppeling. */
  function koppelOpslaan(rol, d) {
    moetKantoor(rol);
    var p = projectVan(d.id, 'tekeningen'), t = moetTekening(p, d.id), oud = t.kp || {};
    if (d.laag !== undefined && d.laag !== null && t.gebruik !== 'plattegrond') throw Fout('Alleen een plattegrond heeft een laag.');
    var c = K.controleerKp({ nr: d.nr !== undefined ? d.nr : oud.nr, lijnen: d.lijnen !== undefined ? d.lijnen : oud.lijnen, nulpunt: d.nulpunt !== undefined ? d.nulpunt : oud.nulpunt, schaalVan: oud.schaalVan, laag: d.laag !== undefined ? d.laag : oud.laag, peil0: d.peil0 !== undefined ? d.peil0 : oud.peil0, vlak: d.vlak !== undefined ? d.vlak : oud.vlak }, t.gebruik, t.w, t.h, true);
    if (d.peil0 !== undefined && d.peil0 !== null && t.gebruik === 'plattegrond') throw Fout('Alleen een gevel heeft een peil-0-lijn.');
    var kp = t.kp || { hist: [] };
    kp.nr = c.nr; kp.lijnen = c.lijnen;
    if (c.nulpunt) kp.nulpunt = c.nulpunt; else delete kp.nulpunt;
    if (c.schaalVan) kp.schaalVan = c.schaalVan; else delete kp.schaalVan;
    if (c.laag) kp.laag = c.laag; else delete kp.laag;   // 0.9: de laag (naam en peil) van een plattegrond
    if (c.peil0 !== undefined) kp.peil0 = c.peil0; else delete kp.peil0;   // 1.1 (wens 46): de peil-0-lijn van een gevel
    if (c.vlak) kp.vlak = c.vlak; else delete kp.vlak;   // 1.2.7 (wens 63): het vlak van een gevel
    meta(kp, rol); nieuweVersie(kp); t.kp = kp;
    var meld = koppelSchaal(p, rol);
    return bewaar(p).then(function () { return { meldingen: meld }; });
  }
  /** 1.2.3 (wens 82): de plek van een plattegrond op de kaart zoals de schermen hem zien: twee punten (of een punt en de noordrichting). */
  function kaartZicht(k) { var r = { punten: kloon(k.punten || []) }; if (typeof k.noord === 'number') r.noord = k.noord; return r; }
  /** 1.2.3 (wens 82): een plattegrond op de kaart leggen. d = { id (tekening), punten: [{ u, v, lat, lon }], noord? } of { id, weg: true }. Alleen kantoor.
      Een vrij veld op de tekening (register 'kaart', formaat blijft 1). Er gaat niets naar een kaartdienst; de plek van een telefoon komt hier nooit. */
  function kaartOpslaan(rol, d) {
    moetKantoor(rol);
    var p = projectVan(d.id, 'tekeningen'), t = moetTekening(p, d.id);
    if (t.gebruik !== 'plattegrond') throw Fout('Alleen een plattegrond leg je op de kaart.');
    var reg = t.kaart || { hist: [] };
    if (d.weg) { reg.punten = []; delete reg.noord; }
    else { var c = window.Geo.controleerKaart(d, t.w, t.h, true); reg.punten = c.punten; if (c.noord !== undefined) reg.noord = c.noord; else delete reg.noord; }
    meta(reg, rol); nieuweVersie(reg); t.kaart = reg;
    return bewaar(p).then(function () { return { punten: reg.punten.length }; });
  }
  /** Een gevel zonder eigen schaal krijgt zijn schaal uit de koppeling met een geschaalde plattegrond (ontwerp 0.8, 3.4). */
  function koppelSchaal(p, rol) {
    var tek = Object.keys(p.tekeningen).map(function (x) { return p.tekeningen[x]; }).filter(function (t) { return !t.weg; }), meld = [];
    K.schaalUitKoppeling(tek).forEach(function (x) {
      var t = x.t, s = { x: Math.round(x.schaal.x * 1e6) / 1e6, y: Math.round(x.schaal.y * 1e6) / 1e6 };
      if (t.schaal && Math.abs(t.schaal.x - s.x) < 1e-6 && Math.abs(t.schaal.y - s.y) < 1e-6 && t.kp.schaalVan === x.nr) return;
      t.schaal = s; meta(t, rol); nieuweVersie(t);
      t.kp.schaalVan = x.nr; meta(t.kp, rol); nieuweVersie(t.kp);
      meld.push(t.naam + ' kreeg zijn schaal uit koppeling ' + x.nr + ' (1 eenheid = ' + s.x.toLocaleString('nl-NL', { maximumFractionDigits: 3 }) + ' mm).');
    });
    return meld;
  }
  /** De fase van een kozijn met de hand (0.9 het veld; 1.0 het scherm). Leeg = volgt het vlak, '-' = met de hand geen fase, anders het id van een fase
      (een onbekende waarde uit 0.9 geldt als naam). d.id = een kozijn, of d.ids = een keuze van kozijnen. Alleen kantoor. */
  function kozijnFase(rol, d) {
    moetKantoor(rol);
    var f = String(d.fase === undefined || d.fase === null ? '' : d.fase).replace(/[\u0000-\u001f]/g, ' ').trim();
    if (f.length > 40) throw Fout('Een fase is kort: hooguit 40 tekens.');
    var ids = Array.isArray(d.ids) ? d.ids.map(String) : [String(d.id || '')];
    if (!ids.length || ids.length > 500) throw Fout('Kies een of meer kozijnen.');
    var p = projectVan(ids[0], 'kozijnen'), anders = 0;
    ids.forEach(function (id) {
      var k = moetKozijn(p, id);
      if ((k.fase || '') === f) return;
      if (f) k.fase = f; else delete k.fase;
      k.n = ++p.n; meta(k, rol); nieuweVersie(k); anders++;
    });
    return bewaar(p).then(function () { return anders ? { anders: anders } : null; });
  }
  /** 1.1 (wens 49): de gehoorde tekst van het inspreken bij een kozijn bewaren (alleen tekst, nooit geluid). Kantoor en bouw.
      Een opname verandert nooit meer: dezelfde id = al bewaard. Hooguit 300 per kozijn: daarna weigeren (er gaat niets weg). */
  var MAX_SPRAAK = 300;
  function spraakBewaar(rol, d) {
    if (rol !== KAN && rol !== BOUW) moetKantoor(rol);
    var p = projectVan(String(d.id || ''), 'kozijnen'), k = moetKozijn(p, String(d.id || ''));
    if (!d.opname || typeof d.opname !== 'object') throw Fout('Er is geen ingesproken tekst om te bewaren.');
    var id = String(d.opname.id || ''), x = {}; x[id] = d.opname;
    var o = window.Spraak.controleer(x)[id];
    if (!o) throw Fout('De ingesproken tekst klopt niet en is niet bewaard.');
    o.rol = rol; o.pc = wie();
    k.spraak = k.spraak && typeof k.spraak === 'object' ? k.spraak : {};
    if (k.spraak[o.id]) return Promise.resolve({ al: true });
    if (Object.keys(k.spraak).length >= MAX_SPRAAK) throw Fout('Bij kozijn ' + k.merk + ' staan al ' + MAX_SPRAAK + ' ingesproken teksten; meer kan niet. Er is niets weggehaald.');
    k.spraak[o.id] = o; k.n = ++p.n;
    return bewaar(p).then(function () { return { id: o.id }; });
  }
  /** 1.0 (wens 32): de lijst fases van een project (naam, kleur, volgorde). Een fase die weg is: zijn vlakken gaan weg en kozijnen die hem met de hand hadden, volgen weer het vlak. */
  function faseringOpslaan(rol, d) {
    moetKantoor(rol);
    var p = moetProject(d.id), lijst = F.controleerLijst(d.fasen, true), oud = faseLijst(p);
    var weg = oud.filter(function (f) { return !lijst.some(function (x) { return x.id === f.id; }); }).map(function (f) { return f.id; });
    var reg = p.fasering || { hist: [] };
    reg.lijst = lijst; meta(reg, rol); nieuweVersie(reg); p.fasering = reg;
    if (weg.length) {
      Object.keys(p.tekeningen).forEach(function (id) {
        var t = p.tekeningen[id];
        if (!t.fv || !t.fv.vlakken) return;
        var nu = t.fv.vlakken.filter(function (v) { return weg.indexOf(v.fase) < 0; });
        if (nu.length === t.fv.vlakken.length) return;
        t.fv.vlakken = nu; meta(t.fv, rol); nieuweVersie(t.fv);
      });
      actieveKozijnen(p).forEach(function (k) { if (k.fase && weg.indexOf(k.fase) >= 0) { delete k.fase; k.n = ++p.n; meta(k, rol); nieuweVersie(k); } });
    }
    return bewaar(p).then(function () { return { weg: weg.length }; });
  }
  /** 1.0: de vlakken van de fases op een tekening (in tekeningeenheden). Alleen kantoor. */
  function faseVlakken(rol, d) {
    moetKantoor(rol);
    var p = projectVan(d.id, 'tekeningen'), t = moetTekening(p, d.id), ids = faseLijst(p).map(function (f) { return f.id; });
    var vl = F.controleerVlakken(d.vlakken, t.w, t.h, true);
    vl.forEach(function (v) { if (ids.indexOf(v.fase) < 0) throw Fout('Een vlak van een fase die niet (meer) bestaat.'); });
    var reg = t.fv || { hist: [] };
    reg.vlakken = vl; meta(reg, rol); nieuweVersie(reg); t.fv = reg;
    return bewaar(p).then(function () { return { vlakken: vl.length }; });
  }
  /** 1.0: de tekening voor kozijnen die de bouw toevoegt zonder plek (Kozijn toevoegen, Overslaan). Een gewone gevel zonder beeld, in mm; een per project. */
  function losTekening(rol, d) {
    if (rol !== KAN && rol !== BOUW) moetKantoor(rol);
    var p = moetProject(d.id);
    if (rol === BOUW && fase(p) === 'voorbereiding') throw Fout('Dit project is nog niet vrijgegeven voor het inmeten.', 403);
    var al = Object.keys(p.tekeningen).map(function (x) { return p.tekeningen[x]; }).filter(function (t) { return t.los && !t.weg; })[0];
    if (al) return Promise.resolve({ id: al.id });
    var id = 'T' + rnd(12);
    var t = { id: id, gemaakt: nuIso(), gm: gm(), naam: 'Zonder plek (op de bouw toegevoegd)', soort: 'beeld', bron: '', beeld: '', vector: '', w: 24000, h: 6000, mm: 1, pagina: 0, voorstellen: [], gebruik: 'gevel', schaal: { x: 1, y: 1 }, los: true, weg: false };
    meta(t, rol); nieuweVersie(t);
    p.tekeningen[id] = t;
    return bewaar(p).then(function () { return { id: id }; });
  }
  /** 1.0: een kozijn een plek geven (of een andere tekening): d = { id, tekening, geo, aanzicht? }. De bouw: alleen een kozijn dat de bouw zelf heeft toegevoegd. */
  function kozijnPlek(rol, d) {
    var p = projectVan(d.id, 'kozijnen'), k = moetKozijn(p, d.id), t = moetTekening(p, String(d.tekening || ''));
    if (rol !== KAN) {
      if (rol !== BOUW) moetKantoor(rol);
      if (!k.bouw) throw Fout('Alleen een kozijn dat op de bouw is toegevoegd, krijgt hier een plek. Een kozijn van kantoor staat al op zijn tekening.', 403);
    }
    var c = controleerPunten({ geo: d.geo }, t);
    k.tekening = t.id; k.vorm = c.vorm; k.pts = c.pts; k.geo = c.geo;
    if (d.aanzicht !== undefined) { var a = d.aanzicht ? V.controleerAanzicht(d.aanzicht) : null; if (a) k.aanzicht = a; else delete k.aanzicht; }
    if (t.gebruik === 'plattegrond') k.muur = muurVoorstel(p, t, k); else delete k.muur;
    k.n = ++p.n; meta(k, rol); nieuweVersie(k);
    return bewaar(p).then(function () { return null; });
  }

  // ------------------------------------------------------------------ 1.0: opnames per dag (ontwerp 1.0, tab 3)
  function opnamesVan(p) { if (!p.opnames || typeof p.opnames !== 'object') p.opnames = {}; return p.opnames; }
  /** De opname die op dit toestel loopt (de bouw), of null. */
  function lopende(p) { var o = p.opnames || {}; return Object.keys(o).map(function (x) { return o[x]; }).filter(function (x) { return x.status === 'bezig' && x.toestel === L.toestel.id; })[0] || null; }
  function vasteOpnames(p) { return OP.opVolgorde(p.opnames || {}).filter(function (o) { return o.status === 'klaar' && o.kopie; }); }
  function opnameKort(o) {
    return { id: o.id, dag: o.dag, begin: o.begin, klaarT: o.klaarT || '', status: o.status, door: o.door || '', toestel: o.toestel || '', rol: o.rol || '', soort: o.soort || '', verderOp: o.verderOp || '', tel: o.tel ? kloon(o.tel) : null,
      eigen: o.toestel === L.toestel.id,
      opm: lijstOp(o.opm || {}).filter(function (m) { return !m.weg; }).map(function (m) { return { id: m.id, tekst: m.tekst, tijd: m.tijd, door: m.door || '' }; }),
      fotos: lijstOp(o.fotos || {}).filter(function (f) { return !f.weg; }).map(function (f) { return { id: f.id, bestand: f.bestand, notitie: f.notitie || '', tekening: f.tekening || '', tijd: f.tijd, door: f.door || '' }; }) };
  }
  function nieuweOpname(p, rol, soort, van, tijd) {
    var id = 'O' + rnd(12), t = tijd || nuIso();
    var o = { id: id, dag: t.substring(0, 10), begin: t, klaarT: '', status: 'bezig', door: wie(), toestel: L.toestel.id, rol: rol, soort: soort, verderOp: van || '', opm: {}, fotos: {}, kopie: null, wijzT: t };
    opnamesVan(p)[id] = o;
    return o;
  }
  /** De lopende opname van dit toestel; zonder: een nieuwe, verder op de nieuwste vaste (of de eerste). */
  function zorgOpname(p, rol, tijd) {
    var o = lopende(p);
    if (o) return o;
    var v = vasteOpnames(p)[0];
    return nieuweOpname(p, rol, v ? 'verder' : 'eerste', v ? v.id : '', tijd);
  }
  function moetBouwOpname(rol, p) {
    if (rol !== BOUW) throw Fout('Een opname maakt de bouw. Zet de schakelaar bovenin op Bouw.', 403);
    if (fase(p) === 'voorbereiding') throw Fout('Dit project is nog niet vrijgegeven voor het inmeten.', 403);
  }
  /** Een nieuwe dag: kaal op de kantoorinfo (de voorbereiding zonder maten), of verder op een vaste opname (de stand van die dag; die opname blijft zoals hij was). */
  function opnameStart(rol, d) {
    var p = moetProject(d.id);
    moetBouwOpname(rol, p);
    if (lopende(p)) throw Fout('Op dit toestel loopt al een opname. Rond die eerst af met Klaar voor vandaag.', 409);
    var soort = d.soort === 'kaal' ? 'kaal' : 'verder', van = '';
    if (soort === 'verder') {
      var x = (p.opnames || {})[String(d.van || '')];
      if (!x || x.status !== 'klaar' || !x.kopie) throw Fout('Kies de vaste opname waar je op verder gaat.');
      van = x.id;
      var inStand = {}; x.kopie.kozijnen.forEach(function (k) { inStand[k.id] = 1; });
      var verborgen = actieveKozijnen(p).filter(function (k) { return k.bouw && !inStand[k.id]; }).map(function (k) { return k.merk; });   // 1.2.1 (B6): wat in deze stand niet meedoet
      zetStand(p, x.kopie.kozijnen, rol);
    } else zetStand(p, null, rol);
    var o = nieuweOpname(p, rol, soort, van, d.tijd);
    return bewaar(p).then(function () { return { id: o.id, verborgen: verborgen || [] }; });
  }
  /** Een algemene opmerking bij de opname van vandaag (niet bij een kozijn). */
  function opnameOpm(rol, d) {
    var p = moetProject(d.id);
    moetBouwOpname(rol, p);
    var tekst = vrij(d, 'tekst', 1000, 'opmerking', true), o = zorgOpname(p, rol), mid = String(d.mid || ('m' + rnd(12)));
    if (!RE_ID.test(mid)) throw Fout('Een opmerking zonder geldig nummer.');
    if (Object.keys(o.opm).length >= 200) throw Fout('Hooguit 200 algemene opmerkingen per opname.');
    if (!o.opm[mid]) { o.opm[mid] = { id: mid, gm: gm(), tekst: tekst, tijd: nuIso(), door: wie() }; o.wijzT = nuIso(); }
    return bewaar(p).then(function () { return { opname: o.id }; });
  }
  /** Een algemene foto bij de opname van vandaag: met een korte tekst en naar keuze de tekening (gevel) waar hij bij hoort. weg = de foto weghalen. */
  function opnameFoto(rol, d) {
    var p = moetProject(d.id);
    moetBouwOpname(rol, p);
    var o = zorgOpname(p, rol), fid = String(d.fid || ('f' + rnd(12)));
    if (!RE_ID.test(fid)) throw Fout('Een foto zonder geldig nummer.');
    if (d.weg) { var f0 = o.fotos[fid]; if (f0 && !f0.weg) { f0.weg = true; o.wijzT = nuIso(); } return bewaar(p).then(function () { return null; }); }
    var bestand = String(d.bestand || ''), not = vrij(d, 'notitie', 300, 'tekst bij de foto', false), tek = String(d.tekening || '');
    if (!/^[0-9a-f]{16,64}\.(jpg|png)$/.test(bestand)) throw Fout('De foto staat niet goed op het toestel. Probeer hem opnieuw toe te voegen.');
    if (tek && (!p.tekeningen[tek] || p.tekeningen[tek].weg)) throw Fout('Die tekening bestaat niet (meer).');
    return blob(bestand).then(function (b) {
      if (!b) throw Fout('De foto staat niet op dit toestel. Probeer hem opnieuw toe te voegen.');
      if (Object.keys(o.fotos).filter(function (x) { return !o.fotos[x].weg; }).length >= 60) throw Fout("Hooguit 60 algemene foto's per opname.");
      if (!o.fotos[fid]) { o.fotos[fid] = { id: fid, gm: gm(), bestand: bestand, notitie: not, tekening: tek, tijd: nuIso(), door: wie(), weg: false }; o.wijzT = nuIso(); }
      return bewaar(p).then(function () { return { opname: o.id, fid: fid }; });
    });
  }
  /** Klaar voor vandaag: de stand van alle kozijnen wordt een vaste kopie met de datum. Daarna verandert die opname door niemand meer.
      Het project staat dan op Ingemeten (0.6: Inmeten afronden gaat hierin op). */
  function opnameKlaar(rol, d) {
    var p = moetProject(d.id);
    moetBouwOpname(rol, p);
    var o = zorgOpname(p, rol, d.tijd), z = projectVoor(rol, p.id), tk = d.tijd || nuIso();
    var tel = { kozijnen: 0, compleet: 0, deels: 0, niets: 0, nieuw: 0, vervalt: 0 };
    var tkk = {}; z.tekeningen.forEach(function (t) { tkk[t.id] = t; }); tel.afw = 0;
    z.kozijnen.forEach(function (k) { tel.kozijnen++; if (k.bouw) tel.nieuw++; if (k.vv) tel.vervalt++; else tel[k.status === 'groen' ? 'compleet' : k.status === 'oranje' ? 'deels' : 'niets']++; if (!k.bouw && !k.vv && k.voor && tkk[k.tekening] && O.afwijkingen(k, tkk[k.tekening], afwijkingMm()).length) tel.afw++; });   // 1.0 wens 48: ook het aantal afwijkend
    o.kopie = { tijd: tk, kozijnen: z.kozijnen.map(function (k) { return OP.bevries(k, k.faseNu); }), tekeningen: z.tekeningen.map(function (t) { return { id: t.id, naam: t.naam, gebruik: t.gebruik }; }),
      fasen: kloon(z.fasen) };
    o.status = 'klaar'; o.klaarT = tk; o.wijzT = tk; o.tel = tel; o.dag = tk.substring(0, 10);   // de datum van de opname = de dag van Klaar voor vandaag
    var f = p.fase;
    f.s = 'ingemeten'; f.klaarT = tk; f.klaarPc = wie();
    meta(f, rol); nieuweVersie(f);
    return bewaar(p).then(function () { return { id: o.id, tel: tel }; });
  }
  /** Een opname met alles (de vaste kopie; bij een lopende opname de stand van nu). Alleen lezen. */
  function opnameVoor(rol, pid, oid) {
    var p = moetProject(pid), o = (p.opnames || {})[oid];
    if (!o) throw Fout('Deze opname bestaat niet (meer).', 404);
    var r = opnameKort(o);
    if (o.status === 'klaar' && o.kopie) { r.kozijnen = kloon(o.kopie.kozijnen); r.tekeningen = kloon(o.kopie.tekeningen); r.fasen = kloon(o.kopie.fasen || []); r.vast = true; }
    else { var z = projectVoor(rol, pid); r.kozijnen = z.kozijnen.map(function (k) { return OP.bevries(k, k.faseNu); }); r.tekeningen = z.tekeningen.map(function (t) { return { id: t.id, naam: t.naam, gebruik: t.gebruik }; }); r.fasen = z.fasen; r.vast = false; }
    return r;
  }
  /** De stand van de kozijnen terugzetten: doel = de kozijnen uit een vaste opname (verder op die dag), of null = kaal op de kantoorinfo
      (de voorbereiding zonder maten, foto's en opmerkingen; wat de bouw nieuw maakte gaat eruit). Alles met een nieuwe versie, zodat het bij delen meegaat.
      De vaste opnames zelf veranderen niet: daar staat alles nog in. */
  function zetStand(p, doel, rol) {
    var perId = {}, VS = O.VORMSOORTEN;
    (doel || []).forEach(function (s) { perId[s.id] = s; });
    function reg(x) { x.n = ++p.n; meta(x, rol); nieuweVersie(x); }
    function zetVeld(k, s, w) { var cur = k.velden[s]; if ((cur ? cur.w || '' : '') === (w || '')) return; var r = cur || {}; r.w = w || ''; reg(r); k.velden[s] = r; }
    function leeg(x) { return x === undefined || x === null || x === ''; }
    function zetOnd(k, o, d2) {   // het onderdeel o gelijk maken aan d2 (uit de opname of uit voor)
      var anders = !!o.weg || o.soort !== d2.soort || (o.positie || '') !== (d2.positie || '') || (o.vanaf || '') !== (d2.vanaf || '') || (d2.opm !== undefined && (o.opm || '') !== (d2.opm || ''));
      EXTRA.forEach(function (x) { if (x === 'tek') return; var a = leeg(o[x]) ? null : o[x], b = leeg(d2[x]) ? null : d2[x]; if (a !== b) anders = true; });
      if (!anders) return;
      o.soort = d2.soort; o.positie = d2.positie || ''; o.vanaf = d2.vanaf || ''; if (d2.opm !== undefined) o.opm = d2.opm || ''; o.weg = false;
      EXTRA.forEach(function (x) { if (x === 'tek') return; if (leeg(d2[x])) delete o[x]; else o[x] = d2[x]; });
      reg(o);
    }
    // 1.2.1 (B6): een kozijn dat alleen verborgen was (wegStand: verder op een andere dag) en in deze stand wel staat, komt terug met zijn eigen nummer en merk
    if (doel) doel.forEach(function (s) {
      var k0 = p.kozijnen[s.id];
      if (!k0 || !k0.weg || !k0.wegStand || !p.tekeningen[k0.tekening] || p.tekeningen[k0.tekening].weg) return;
      k0.weg = false; delete k0.wegStand; delete k0.wegT;
      try { merkVrij(p, k0.merk, k0.id); } catch (e) { k0.wasMerk = (k0.wasMerk || []).concat([k0.merk]); k0.merk = volgendMerk(p, true); }
      meta(k0, rol); nieuweVersie(k0);
    });
    actieveKozijnen(p).forEach(function (k) {
      var s = doel ? perId[k.id] : null, t = p.tekeningen[k.tekening];
      if (k.bouw && !s) { k.weg = true; k.wegT = nuIso(); k.wegStand = true; return; }   // nieuw van de bouw: niet in deze stand (het blijft in de vaste opnames); 1.2.1 (B6): wegStand = alleen hier verborgen, niet echt verwijderd
      if (doel && !s) return;                                           // later door kantoor toegevoegd: blijft
      var dv = s ? s.velden : {};
      Object.keys(k.velden).forEach(function (x) { zetVeld(k, x, dv[x] ? dv[x].w : ''); });
      Object.keys(dv).forEach(function (x) { if (!k.velden[x] && M.zoek(x)) zetVeld(k, x, dv[x].w); });
      var vvAan = !!(s && s.vv), vvOpm = s && s.vv ? s.vv.opm || '' : '';
      if (k.vv ? (!!k.vv.aan !== vvAan || (vvAan && (k.vv.opm || '') !== vvOpm)) : vvAan) { k.vv = { aan: vvAan, opm: vvAan ? vvOpm : '', hist: k.vv ? k.vv.hist || [] : [] }; meta(k.vv, rol); nieuweVersie(k.vv); }
      // de vorm en de onderdelen: zoals in de opname, of (kaal) zoals kantoor ze voorbereidde
      var bron = s ? { geo: s.geo || V.geoVan(s), aanzicht: s.aanzicht, muur: s.muur, onderdelen: s.onderdelen }
        : k.voor ? { geo: k.voor.geo, aanzicht: k.voor.aanzicht, muur: k.voor.met07 ? k.voor.muur : k.muur, onderdelen: k.voor.onderdelen } : null;
      var g = null;
      if (bron && t) { try { g = V.controleerGeo(bron.geo, t.w, t.h); } catch (e) { g = null; } }
      if (g) {
        if (JSON.stringify(g) !== JSON.stringify(V.geoVan(k)) || JSON.stringify(bron.aanzicht || null) !== JSON.stringify(k.aanzicht || null) || JSON.stringify(bron.muur || null) !== JSON.stringify(k.muur || null)) {
          k.geo = g; k.pts = V.omtrek(g); k.vorm = V.vormNaam(g);
          if (bron.aanzicht) k.aanzicht = kloon(bron.aanzicht); else delete k.aanzicht;
          if (bron.muur) k.muur = kloon(bron.muur); else delete k.muur;
          reg(k);
        }
        var doelO = {};
        (bron.onderdelen || []).forEach(function (o) { doelO[o.id] = o; });
        Object.keys(k.onderdelen).forEach(function (oid) {
          var o = k.onderdelen[oid], d2 = doelO[oid];
          if (d2) { zetOnd(k, o, d2); return; }
          if (o.weg) return;
          if (!s && VS.indexOf(o.soort) < 0 && o.rol !== BOUW) return;   // kaal: wat kantoor bij het meten klaarzette (geen vorm) blijft
          o.weg = true; reg(o);
        });
        (bron.onderdelen || []).forEach(function (d2) { if (!k.onderdelen[d2.id]) { var o = { id: d2.id, gm: gm(), soort: d2.soort, positie: '', vanaf: '', opm: '', weg: false }; k.onderdelen[d2.id] = o; o.weg = true; zetOnd(k, o, d2); } });
      }
      var fIds = s ? s.fotos.map(function (f) { return f.id; }) : [], mIds = s ? s.opmerkingen.map(function (o) { return o.id; }) : [];
      Object.keys(k.fotos).forEach(function (fid) { var f = k.fotos[fid]; if (!f.weg && fIds.indexOf(fid) < 0) { f.weg = true; f.wegT = nuIso(); ++p.n; } });
      Object.keys(k.opmerkingen).forEach(function (mid) { var o = k.opmerkingen[mid]; if (!o.weg && mIds.indexOf(mid) < 0) { o.weg = true; o.wegT = nuIso(); ++p.n; } });
      k.n = p.n;
    });
    // kozijnen uit de opname die hier niet meer zijn (bv. een nieuw kozijn van de bouw na een kale opname): opnieuw erin, met een eigen nummer
    if (doel) doel.forEach(function (s) {
      var k0 = p.kozijnen[s.id], t = p.tekeningen[s.tekening];
      if ((k0 && !k0.weg) || !t || t.weg || !s.bouw) return;
      var id = 'Z' + rnd(12), merk = s.merk, c;
      try { merkVrij(p, merk, null); } catch (e) { merk = volgendMerk(p, true); }
      try { c = controleerPunten({ geo: s.geo || V.geoVan(s) }, t); } catch (e) { return; }
      var k = { id: id, gemaakt: nuIso(), gm: gm(), tekening: t.id, merk: merk, vorm: c.vorm, pts: c.pts, geo: c.geo, weg: false, n: ++p.n, velden: {}, onderdelen: {}, fotos: {}, opmerkingen: {}, bouw: true, bouwVan: kloon(s.bouwVan) || { door: wie(), tijd: nuIso() } };
      if (s.aanzicht) k.aanzicht = kloon(s.aanzicht);
      if (s.muur) k.muur = kloon(s.muur);
      Object.keys(s.velden || {}).forEach(function (x) { if (M.zoek(x)) { var r = { w: s.velden[x].w }; reg(r); k.velden[x] = r; } });
      (s.onderdelen || []).forEach(function (d2) { var o = { id: d2.id, gm: gm(), soort: d2.soort, positie: d2.positie || '', vanaf: d2.vanaf || '', opm: d2.opm || '', weg: false }; EXTRA.forEach(function (x) { if (!leeg(d2[x])) o[x] = d2[x]; }); reg(o); k.onderdelen[o.id] = o; });
      (s.fotos || []).forEach(function (f) { k.fotos[f.id] = { id: f.id, gm: gm(), bestand: f.bestand, soort: f.soort, notitie: f.notitie, weg: false, t: f.tijd, rol: f.rol }; });
      (s.opmerkingen || []).forEach(function (o) { k.opmerkingen[o.id] = { id: o.id, gm: gm(), tekst: o.tekst, t: o.tijd, rol: o.rol }; });
      meta(k, rol); nieuweVersie(k);
      p.kozijnen[id] = k;
    });
  }
  function kozijnMerk(rol, d) {
    moetKantoor(rol);
    var merk = String(d.merk || '');
    if (!RE_MERK.test(merk)) throw Fout('Een merk heeft letters en cijfers (hooguit 20 tekens), bv. K01 of 1.03.');
    var p = projectVan(d.id, 'kozijnen'), k = moetKozijn(p, d.id);
    merkVrij(p, merk, k.id);
    k.merk = merk; k.n = ++p.n; meta(k, rol); nieuweVersie(k);
    return bewaar(p).then(function () { return null; });
  }
  /** De vorm van een kozijn. Kantoor: alles. 0.5 (wens 15, Stretch in het invulblad): ook de bouw past de vorm aan (geo), of het aanzicht van een kozijn uit een plattegrond. */
  function kozijnVorm(rol, d) {
    if (!d.geo && d.aanzicht === undefined && !d.omdraaien) moetKantoor(rol);
    var p = projectVan(d.id, 'kozijnen'), k = moetKozijn(p, d.id);
    // 0.6 (wens 18): kantoor na de vrijgave: een nieuwe voorbereiding, behalve bij een kozijn dat de bouw al heeft aangepast (melding, niets overschreven)
    var kantoorVoor = rol === KAN && !!k.voor;
    if (kantoorVoor && bouwVeranderd(k)) throw nietOverschrijven(k);
    if (d.omdraaien) {   // 0.7 (wens 11-rest): de buitenzijde omdraaien (klik op het pijltje): links en rechts wisselen, dus het aanzicht en de indeling spiegelen
      var t0 = moetTekening(p, k.tekening);
      if (t0.gebruik !== 'plattegrond') throw Fout('De buitenzijde draai je om bij een kozijn in een plattegrond.');
      var oud = k.muur ? k.muur.n : V.muurOud(k), spiegel = !!k.muur || V.muurOud(k)[1] === 1;   // een liggend kozijn van voor 0.7 had buiten = onder; een staand had nog geen goede links/rechts
      k.muur = { n: [-oud[0] || 0, -oud[1] || 0] };
      if (spiegel) {
        if (k.aanzicht) k.aanzicht = { hoeken: k.aanzicht.hoeken.map(function (q) { return [Math.round((1 - q[0]) * 10000) / 10000, q[1]]; }) };
        Object.keys(k.onderdelen).forEach(function (oid) {
          var o = k.onderdelen[oid];
          if (o.weg || ['TS', 'TO', 'Vulling', 'Kruismaat', 'Roeden', 'Ventilatierooster'].indexOf(o.soort) < 0) return;
          var s = V.spiegelOnderdeel(o), anders = false;
          ['f', 'begin', 'eind', 'vx', 'vulling', 'vanaf'].forEach(function (x) { if (s[x] !== o[x]) { anders = true; if (s[x] === undefined) delete o[x]; else o[x] = s[x]; } });
          if (anders) { o.n = ++p.n; meta(o, rol); nieuweVersie(o); }
        });
      }
    } else if (d.aanzicht !== undefined) {
      if (d.aanzicht === null) delete k.aanzicht;
      else { var a = V.controleerAanzicht(d.aanzicht); if (!a) throw Fout('Het aanzicht van het kozijn klopt niet.'); k.aanzicht = a; }
    } else {
      var c = controleerPunten(d, moetTekening(p, k.tekening));
      k.vorm = c.vorm; k.pts = c.pts; if (c.geo) k.geo = c.geo; else delete k.geo;
    }
    if (kantoorVoor) zetVoor(k);
    k.n = ++p.n; meta(k, rol); nieuweVersie(k);
    return bewaar(p).then(function () { return null; });
  }
  /** 1.0 (wens 35): Terug en Opnieuw. Het scherm onthoudt voor elke handeling hoe de kozijnen (vorm, merk, onderdelen, bestaan) en tekeningen
      (schaal, koppeling, fasevlakken) eruitzagen; dit zet die toestand terug. Alles met een nieuwe versie, zodat het bij Delen meegaat.
      De maten, foto's en opmerkingen horen er niet bij. De bouw: geen tekeningen, en alleen bij een eigen nieuw kozijn het merk of het bestaan. */
  function toestandTerug(rol, d) {
    if (rol !== KAN && rol !== BOUW) moetKantoor(rol);
    var ks = Array.isArray(d.kozijnen) ? d.kozijnen : [], ts = Array.isArray(d.tekeningen) ? d.tekeningen : [];
    if (!ks.length && !ts.length) return Promise.resolve(null);
    if (ks.length + ts.length > 500) throw Fout('Te veel tegelijk.');
    var p = ks.length ? projectVan(String(ks[0].id || ''), 'kozijnen') : projectVan(String(ts[0].id || ''), 'tekeningen'), kpAnders = false;
    function reg(x) { x.n = ++p.n; meta(x, rol); nieuweVersie(x); }
    function gelijk(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }
    ts.forEach(function (x) {
      if (rol !== KAN) throw Fout('Een tekening zet alleen kantoor terug.', 403);
      var t = moetTekening(p, String(x.id || ''));
      if (x.schaal !== undefined && !gelijk(x.schaal, t.schaal)) {
        if (x.schaal && Number(x.schaal.x) > 0 && Number(x.schaal.y) > 0) t.schaal = { x: Number(x.schaal.x), y: Number(x.schaal.y) }; else delete t.schaal;
        meta(t, rol); nieuweVersie(t);
      }
      if (x.kp !== undefined && !gelijk(x.kp, kpZicht(t.kp))) {
        var c = K.controleerKp(x.kp || { nr: '', lijnen: [] }, t.gebruik, t.w, t.h, false), kp = t.kp || { hist: [] };
        kp.nr = c.nr || ''; kp.lijnen = c.lijnen || [];
        ['nulpunt', 'schaalVan', 'laag'].forEach(function (s) { if (c[s]) kp[s] = c[s]; else delete kp[s]; });
        if (c.peil0 !== undefined) kp.peil0 = c.peil0; else delete kp.peil0;   // 1.1 (wens 46)
        if (c.vlak) kp.vlak = c.vlak; else delete kp.vlak;   // 1.2.7 (wens 63)
        meta(kp, rol); nieuweVersie(kp); t.kp = kp; kpAnders = true;
      }
      if (x.fv !== undefined) {
        var ids = faseLijst(p).map(function (f) { return f.id; }), vl = F.controleerVlakken(x.fv || [], t.w, t.h, false).filter(function (v) { return ids.indexOf(v.fase) >= 0; });
        if (!gelijk(vl, t.fv ? t.fv.vlakken : [])) { var reg2 = t.fv || { hist: [] }; reg2.vlakken = vl; meta(reg2, rol); nieuweVersie(reg2); t.fv = reg2; }
      }
    });
    if (kpAnders) koppelSchaal(p, rol);
    var merkNieuw = [];
    ks.forEach(function (x) {
      var k = p.kozijnen[String(x.id || '')];
      if (!k) throw Fout('Dit kozijn bestaat niet (meer).', 404);
      var eigen = rol === KAN || !!k.bouw, vorm = false, magVoor = rol === KAN && !!k.voor && fase(p) !== 'voorbereiding' && !k.weg && !bouwVeranderd(k);   // voor de wijziging bepalen
      if (x.weg !== undefined && !!x.weg !== !!k.weg) {
        if (!eigen) throw Fout('Een kozijn van kantoor kan de bouw niet verwijderen of terughalen.', 403);
        if (!x.weg) merkVrij(p, k.merk, k.id);
        k.weg = !!x.weg; if (k.weg) k.wegT = nuIso(); else delete k.wegT;
        reg(k);
      }
      if (k.weg) return;
      if (x.merk !== undefined && String(x.merk) !== k.merk) {   // de merken samen (een ruil van merken botst niet met zichzelf)
        if (!eigen || !RE_MERK.test(String(x.merk))) throw Fout('Het merk kan niet terug.', 403);
        merkNieuw.push({ k: k, merk: String(x.merk) });
      }
      var t = moetTekening(p, k.tekening);
      if (x.geo) { var c2 = controleerPunten({ geo: x.geo }, t); if (!gelijk(c2.geo, V.geoVan(k))) { k.geo = c2.geo; k.pts = c2.pts; k.vorm = c2.vorm; vorm = true; } }
      if (x.aanzicht !== undefined && !gelijk(x.aanzicht, k.aanzicht)) { var a = x.aanzicht ? V.controleerAanzicht(x.aanzicht) : null; if (a) k.aanzicht = a; else delete k.aanzicht; vorm = true; }
      if (x.muur !== undefined && x.muur && !gelijk(x.muur, k.muur)) { var m = V.controleerMuur ? V.controleerMuur(x.muur) : x.muur; if (m) { k.muur = m; vorm = true; } }
      if (x.onds && typeof x.onds === 'object') {
        Object.keys(k.onderdelen).forEach(function (oid) {
          var o = k.onderdelen[oid], d2 = x.onds[oid];
          if (!d2) { if (!o.weg) { o.weg = true; reg(o); vorm = true; } return; }
          var anders = !!o.weg || o.soort !== d2.soort || (o.positie || '') !== (d2.positie || '') || (o.vanaf || '') !== (d2.vanaf || '') || (o.opm || '') !== (d2.opm || '');
          EXTRA.forEach(function (e) { if (!gelijk(o[e] === '' ? undefined : o[e], d2[e] === '' ? undefined : d2[e])) anders = true; });
          if (!anders) return;
          o.soort = d2.soort; o.positie = d2.positie || ''; o.vanaf = d2.vanaf || ''; o.opm = d2.opm || ''; o.weg = false;
          EXTRA.forEach(function (e) { if (d2[e] === undefined || d2[e] === '') delete o[e]; else o[e] = kloon(d2[e]); });
          reg(o); vorm = true;
        });
        Object.keys(x.onds).forEach(function (oid) {
          var d2 = x.onds[oid];
          if (k.onderdelen[oid] || !RE_ID.test(oid) || !d2 || M.ALLE_ONDERDELEN.indexOf(d2.soort) < 0) return;
          var o = { id: oid, gm: gm(), soort: d2.soort, positie: d2.positie || '', vanaf: d2.vanaf || '', opm: d2.opm || '', weg: false };
          EXTRA.forEach(function (e) { if (d2[e] !== undefined && d2[e] !== '') o[e] = kloon(d2[e]); });
          reg(o); k.onderdelen[oid] = o; vorm = true;
        });
      }
      if (x.velden && typeof x.velden === 'object' && !Array.isArray(x.velden)) {   // 1.1 (wens 49): ook de maten terug (Overnemen van het inspreken, en met de hand ingevulde maten)
        var alleS = {}, veldAnders = false;
        Object.keys(k.velden).forEach(function (s) { alleS[s] = 1; }); Object.keys(x.velden).forEach(function (s) { alleS[s] = 1; });
        Object.keys(alleS).forEach(function (s) {
          var doel = x.velden[s] === undefined || x.velden[s] === null ? '' : String(x.velden[s]), cur = k.velden[s], nu = cur ? cur.w || '' : '';
          if (nu === doel) return;
          var vd = M.zoek(s), wa;
          if (!vd) return;
          try { wa = M.controleer(vd, doel); } catch (e) { return; }
          var rv = cur || { hist: [] }; rv.w = wa; reg(rv); k.velden[s] = rv; veldAnders = true;
        });
        if (veldAnders && !vorm) k.n = p.n;
      }
      if (vorm) { if (magVoor) zetVoor(k); reg(k); }   // kantoor na de vrijgave: de teruggezette vorm is weer de voorbereiding (zoals bij een gewone wijziging)
    });
    if (merkNieuw.length) {
      var ids = merkNieuw.map(function (m) { return m.k.id; }), gezien = {};
      merkNieuw.forEach(function (m) { var l = m.merk.toLowerCase(); if (gezien[l]) throw Fout('Merk ' + m.merk + ' staat twee keer in de terug te zetten merken.'); gezien[l] = 1; });
      actieveKozijnen(p).forEach(function (k) { if (ids.indexOf(k.id) < 0 && gezien[String(k.merk).toLowerCase()]) throw Fout('Merk ' + k.merk + ' bestaat al in dit project.'); });
      merkNieuw.forEach(function (m) { m.k.merk = m.merk; reg(m.k); });
    }
    return bewaar(p).then(function () { return null; });
  }
  /** Een kozijn verwijderen: kantoor; 0.6: de bouw alleen een kozijn dat hij zelf nieuw gemaakt heeft (een kozijn van kantoor: Vervalt). */
  function kozijnWeg(rol, d) {
    var p = projectVan(d.id, 'kozijnen'), k = moetKozijn(p, d.id);
    if (rol !== KAN) {
      if (rol !== BOUW) moetKantoor(rol);
      if (!k.bouw) throw Fout('Een kozijn van kantoor kan de bouw niet verwijderen. Zet het op Vervalt / niet aanwezig, met een opmerking.', 403);
    }
    if (M.ietsIngevuld(kozijnZicht(k)) && !d.toch) throw Fout('Bij kozijn ' + k.merk + " is al iets ingevuld (maten, onderdelen, foto's of opmerkingen). Weet je het zeker?", 409);
    k.weg = true; k.wegT = nuIso();
    return bewaar(p).then(function () { return null; });
  }
  /** 0.6 (wens 18): een kozijn van kantoor op "vervalt / niet aanwezig" zetten (of terug), met een opmerking. Beide rollen. */
  function kozijnVervalt(rol, d) {
    var p = projectVan(d.id, 'kozijnen'), k = moetKozijn(p, d.id);
    if (k.bouw) throw Fout('Dit kozijn is op de bouw nieuw gemaakt. Niet aanwezig? Verwijder het dan.');
    var opm = vrij(d, 'opm', 300, 'opmerking bij vervalt', false);
    k.vv = { aan: !!d.aan, opm: d.aan ? opm : '', hist: (k.vv && k.vv.hist) || [] };
    meta(k.vv, rol); nieuweVersie(k.vv);
    k.n = ++p.n;
    return bewaar(p).then(function () { return null; });
  }
  /** 0.6: de controle voor het vrijgeven. Fouten houden het vrijgeven tegen; waarschuwingen niet. */
  function vrijgaveControle(p) {
    var fouten = [], waar = [], kz = actieveKozijnen(p), merken = {};
    var tek = Object.keys(p.tekeningen).map(function (t) { return p.tekeningen[t]; }).filter(function (t) { return !t.weg; });
    if (!tek.length) fouten.push('Er staat nog geen tekening in dit project.');
    if (!kz.length) fouten.push('Er staan nog geen kozijnen in dit project.');
    kz.forEach(function (k) {
      if (!RE_MERK.test(String(k.merk || ''))) fouten.push('Een kozijn op ' + (p.tekeningen[k.tekening] ? p.tekeningen[k.tekening].naam : 'een tekening') + ' heeft geen merk.');
      var m = String(k.merk || '').toLowerCase();
      if (m) merken[m] = (merken[m] || 0) + 1;
    });
    Object.keys(merken).forEach(function (m) { if (merken[m] > 1) waar.push('Merk ' + kz.filter(function (k) { return String(k.merk).toLowerCase() === m; })[0].merk + ' staat ' + merken[m] + ' keer in het project.'); });
    tek.forEach(function (t) { if (!t.schaal) waar.push('Tekening ' + t.naam + ' heeft geen schaal: het kozijn op zijn gemeten maat en de maat uit de tekening kunnen daar niet.'); });
    return { fouten: fouten, waarschuwingen: waar, kozijnen: kz.length };
  }
  /** 0.6 (wens 18): vrijgeven voor het inmeten. Elk kozijn krijgt de vaste kopie 'voor' (ook opnieuw vrijgeven: alleen waar de bouw niets aan de vorm veranderd heeft).
      d.controle: alleen de controle teruggeven. */
  function projectVrijgeven(rol, d) {
    moetKantoor(rol);
    var p = moetProject(d.id), c = vrijgaveControle(p);
    if (d.controle) return Promise.resolve(c);
    if (c.fouten.length) throw Fout(c.fouten.join(' '));
    var vast = 0, gehouden = [];
    actieveKozijnen(p).forEach(function (k) {
      if (k.bouw) return;
      if (k.voor && bouwVeranderd(k)) { gehouden.push(k.merk); return; }
      zetVoor(k); vast++;
    });
    var f = p.fase || { hist: [] };
    f.s = 'vrijgegeven'; f.vrijT = nuIso(); delete f.klaarT; delete f.klaarPc;
    meta(f, rol); nieuweVersie(f); p.fase = f;
    return bewaar(p).then(function () { return { vast: vast, gehouden: gehouden, waarschuwingen: c.waarschuwingen }; });
  }
  /** 0.6 (wens 18): inmeten afronden (de bouw). Status Ingemeten; geeft wat er nog mist. */
  function inmetenAfronden(rol, d) {
    var p = moetProject(d.id);
    if (fase(p) === 'voorbereiding') throw Fout('Dit project is nog niet vrijgegeven voor het inmeten.');
    var f = p.fase;
    f.s = 'ingemeten'; f.klaarT = nuIso(); f.klaarPc = wie();
    meta(f, rol); nieuweVersie(f);
    return bewaar(p).then(function () { return { fase: 'ingemeten' }; });
  }

  // ------------------------------------------------------------------ de wachtrij van de schermen verwerken: maten, onderdelen, foto's, opmerkingen
  function Botsing(tekst, server) { var e = new Error(tekst); e.botsing = true; e.server = server || null; return e; }
  function wieWanneer(r) { return { rol: r.rol || '', rolNaam: rolNaam(r.rol), pc: r.pc || '', tijd: r.t || '', n: r.n || 0 }; }
  function tijdTekst(t) { return t ? t.substring(8, 10) + '-' + t.substring(5, 7) + ' ' + t.substring(11, 16) : ''; }
  function sync(rol, d) {
    var lijst = Array.isArray(d.wijzigingen) ? d.wijzigingen : [];
    if (lijst.length > 500) throw Fout('Te veel wijzigingen tegelijk (hooguit 500).');
    var uit = [], teBewaren = {};
    var keten = Promise.resolve();
    lijst.forEach(function (w) {
      keten = keten.then(function () {
        var wid = w && w.wid ? String(w.wid) : '', r = { wid: wid };
        uit.push(r);
        return Promise.resolve().then(function () {
          if (!w || !RE_ID.test(wid)) throw Fout('Een wijziging zonder geldig nummer.');
          return eenWijziging(rol, w, wid);
        }).then(function (x) {
          if (x.p) teBewaren[x.p.id] = x.p;
          r.status = x.n < 0 ? 'al' : 'ok'; if (x.n >= 0) r.n = x.n;
        }, function (e) {
          if (e.botsing) { r.status = 'conflict'; r.tekst = e.message; r.server = e.server; }
          else { r.status = 'fout'; r.tekst = e.message; }
        });
      });
    });
    return keten.then(function () {
      return Promise.all(Object.keys(teBewaren).map(function (pid) { return bewaar(teBewaren[pid]); }));
    }).then(function () { return { resultaten: uit }; });
  }
  function eenWijziging(rol, w, wid) {
    var soort = String(w.soort || ''), kid = String(w.kozijn || '');
    var basis = w.basis === undefined || w.basis === null || w.basis === '' ? 0 : Number(w.basis);
    if (!isFinite(basis)) throw Fout('Een wijziging met een ongeldige basis.');
    var p = null;
    for (var pid in L.projecten) if (L.projecten.hasOwnProperty(pid) && L.projecten[pid].kozijnen[kid]) { p = L.projecten[pid]; break; }
    if (!p) throw Fout('Dit kozijn bestaat niet.');
    if (p.gedaan[wid]) return { n: -1, p: null };
    var k = p.kozijnen[kid];
    if (k.weg) throw Botsing('Kozijn ' + k.merk + ' is op kantoor verwijderd; deze wijziging is niet opgeslagen.', { weg: true });
    function klaar(niets) { p.gedaan[wid] = 1; if (niets) return { n: -1, p: p }; k.n = p.n; return { n: p.n, p: p }; }
    if (soort === 'veld') {
      var v = M.zoek(String(w.veld || ''));
      if (!v) throw Fout('Onbekend veld.');
      var wa = M.controleer(v, w.waarde);
      var cur = k.velden[v.sleutel], nu = cur ? cur.w || '' : '';
      if (nu === wa) return klaar(true);
      if (cur && (cur.n || 0) !== basis) {
        var s = wieWanneer(cur); s.waarde = nu;
        throw Botsing('Kozijn ' + k.merk + ', ' + v.label + ': intussen ' + (nu ? 'veranderd in ' + nu : 'gewist') + ' (' + rolNaam(cur.rol).toLowerCase() + ', ' + tijdTekst(cur.t) + '). Jouw waarde ' + (wa || '(leeg)') + ' is niet opgeslagen.', s);
      }
      var reg = cur || {};
      reg.w = wa; reg.n = ++p.n; meta(reg, rol); nieuweVersie(reg);
      k.velden[v.sleutel] = reg;
      return klaar(false);
    }
    if (soort === 'onderdeel') {
      var oid = String(w.oid || ''), os = String(w.onderdeel || ''), vanaf = String(w.vanaf || '');
      if (!RE_ID.test(oid)) throw Fout('Een onderdeel zonder geldig nummer.');
      if (M.ALLE_ONDERDELEN.indexOf(os) < 0) throw Fout('Kies het soort onderdeel (TD, TS, ronding/boog, ventilatierooster, vulling, roeden).');
      if (vanaf && M.VANAF.indexOf(vanaf) < 0) throw Fout('Kies vanaf waar de positie gemeten is.');
      var pos = String(w.positie || '');
      if (pos) pos = M.controleer({ label: 'Positie', soort: 'getal' }, pos);
      var opm = vrij(w, 'opm', 300, 'opmerking bij het onderdeel', false);
      var o = k.onderdelen[oid];
      if (o && !o.weg && o.soort !== os) throw Fout('Een onderdeel kan niet van soort veranderen.');
      var ex = onderdeelExtra(o ? Object.keys(w).reduce(function (a, x) { a[x] = w[x]; return a; }, EXTRA.reduce(function (a, x) { if (o[x] !== undefined) a[x] = o[x]; return a; }, {})) : w, os);   // niet meegestuurd = blijft zoals het was
      if (o && o.weg) throw Botsing('Kozijn ' + k.merk + ': onderdeel ' + M.soortNaam(o.soort) + ' is intussen verwijderd; jouw wijziging is niet opgeslagen.', { weg: true });
      if (o && (o.n || 0) !== basis) {
        if (o.soort === os && o.positie === pos && o.vanaf === vanaf && o.opm === opm && EXTRA.every(function (x) { return x === 'tek' || o[x] === ex[x] || (o[x] === undefined && ex[x] === ''); })) return klaar(true);
        throw Botsing('Kozijn ' + k.merk + ': onderdeel ' + M.soortNaam(o.soort) + ' is intussen veranderd (' + rolNaam(o.rol).toLowerCase() + '); jouw wijziging is niet opgeslagen.', wieWanneer(o));
      }
      if (!o && Object.keys(k.onderdelen).filter(function (x) { return !k.onderdelen[x].weg; }).length >= 80) throw Fout('Hooguit 80 onderdelen per kozijn.');
      // 0.6: kantoor na de vrijgave: een TS/TO, boog of vulling veranderen = nieuwe voorbereiding, behalve als de bouw de vorm al heeft aangepast
      var cand = { soort: os, weg: false }; EXTRA.forEach(function (x) { cand[x] = ex[x] !== undefined ? ex[x] : o ? o[x] : undefined; });
      var nieuweVoor = rol === KAN && !!k.voor && O.raaktVorm(o, cand);
      if (nieuweVoor && bouwVeranderd(k)) throw nietOverschrijven(k);
      if (!o) { o = { id: oid, gm: gm() }; k.onderdelen[oid] = o; }
      o.soort = os; o.positie = pos; o.vanaf = vanaf; o.opm = opm; o.weg = false;
      EXTRA.forEach(function (x) { if (ex[x] !== undefined) o[x] = ex[x]; });
      o.n = ++p.n; meta(o, rol); nieuweVersie(o);
      if (nieuweVoor) zetVoor(k);
      return klaar(false);
    }
    if (soort === 'onderdeelweg') {
      var o2 = k.onderdelen[String(w.oid || '')];
      if (!o2 || o2.weg) return klaar(true);
      if ((o2.n || 0) !== basis) throw Botsing('Kozijn ' + k.merk + ': onderdeel ' + M.soortNaam(o2.soort) + ' is intussen veranderd; het is niet verwijderd.', wieWanneer(o2));
      var weg06 = rol === KAN && !!k.voor && O.raaktVorm(o2, null);
      if (weg06 && bouwVeranderd(k)) throw nietOverschrijven(k);
      o2.weg = true; o2.n = ++p.n; meta(o2, rol); nieuweVersie(o2);
      if (weg06) zetVoor(k);
      return klaar(false);
    }
    if (soort === 'foto') {
      var fid = String(w.fid || ''), bestand = String(w.bestand || ''), fs = String(w.fotosoort || '');
      if (!RE_ID.test(fid)) throw Fout('Een foto zonder geldig nummer.');
      if (M.FOTO_SOORTEN.indexOf(fs) < 0) fs = 'detail';
      if (!/^[0-9a-f]{16,64}\.(jpg|png)$/.test(bestand)) throw Fout('De foto staat niet goed op het toestel. Probeer hem opnieuw toe te voegen.');
      var not = vrij(w, 'notitie', 300, 'notitie bij de foto', false);
      return blob(bestand).then(function (b) {
        if (!b) throw Fout('De foto staat niet op dit toestel. Probeer hem opnieuw toe te voegen.');
        if (k.fotos[fid]) return klaar(true);
        if (Object.keys(k.fotos).filter(function (x) { return !k.fotos[x].weg; }).length >= 60) throw Fout("Hooguit 60 foto's per kozijn.");
        var f = { id: fid, gm: gm(), bestand: bestand, soort: fs, notitie: not, weg: false };
        meta(f, rol);
        k.fotos[fid] = f; ++p.n;
        return klaar(false);
      });
    }
    if (soort === 'fotoweg') {
      moetKantoor(rol);
      var f2 = k.fotos[String(w.fid || '')];
      if (!f2 || f2.weg) return klaar(true);
      f2.weg = true; f2.wegT = nuIso(); ++p.n;
      return klaar(false);
    }
    if (soort === 'opmerking') {
      var mid = String(w.mid || '');
      if (!RE_ID.test(mid)) throw Fout('Een opmerking zonder geldig nummer.');
      var tekst = vrij(w, 'tekst', 1000, 'opmerking', true);
      if (k.opmerkingen[mid]) return klaar(true);
      if (Object.keys(k.opmerkingen).length >= 200) throw Fout('Hooguit 200 opmerkingen per kozijn.');
      var om = { id: mid, gm: gm(), tekst: tekst };
      meta(om, rol);
      k.opmerkingen[mid] = om; ++p.n;
      return klaar(false);
    }
    throw Fout("Onbekend soort wijziging '" + soort + "'.");
  }

  // ------------------------------------------------------------------ instellingen
  function zetInstellingen(rol, d) {
    moetKantoor(rol);
    var lijst = (Array.isArray(d.compleet) ? d.compleet : []).map(String).filter(function (s, i, a) { return a.indexOf(s) === i; });
    lijst.forEach(function (s) { if (s !== M.FOTO && !M.isGroep(s) && !M.VELDEN.some(function (v) { return v.sleutel === s; })) throw Fout("Onbekend veld '" + s + "'."); });
    if (!lijst.length) throw Fout('Kies minstens een veld dat nodig is voor compleet.');
    var h = d.herkenning || {}, namen = ['kleinste breedte', 'grootste breedte', 'kleinste hoogte', 'grootste hoogte'];
    var w = ['minB', 'maxB', 'minH', 'maxH'].map(function (k, i) { var s = String(h[k] === undefined ? '' : h[k]).trim(); if (!/^\d+$/.test(s)) throw Fout("Vul bij '" + namen[i] + "' een heel getal in."); return parseInt(s, 10); });
    if (w[0] < 50 || w[2] < 50 || w[1] <= w[0] || w[3] <= w[2] || w[1] > 50000 || w[3] > 50000) throw Fout('De kozijnmaten voor de herkenning kloppen niet (kleinste minstens 50 mm, grootste groter dan kleinste, hooguit 50.000 mm).');
    L.instellingen.compleet = lijst;
    L.instellingen.herkenning = { minB: w[0], maxB: w[1], minH: w[2], maxH: w[3] };
    if (d.zijdeRegel !== undefined) {   // 0.5 (wens 22): ingemeten als buiten, binnen, een van beide (standaard) of beide compleet is
      if (M.ZIJDEREGELS.indexOf(d.zijdeRegel) < 0) throw Fout('Kies wanneer een kozijn ingemeten is: buiten, binnen, een van beide of beide.');
      L.instellingen.zijdeRegel = d.zijdeRegel; M.zetZijdeRegel(d.zijdeRegel);
    }
    if (d.afwijkingMm !== undefined) {   // 0.6: vanaf hoeveel mm een maat afwijkt van de maat uit de schaal
      var am = String(d.afwijkingMm).trim();
      if (!/^\d+$/.test(am) || +am < 1 || +am > 5000) throw Fout('Vul bij de afwijking een heel getal in mm in (1 tot 5000).');
      L.instellingen.afwijkingMm = +am;
    }
    return DB.put('kv', 'instellingen', L.instellingen).then(function () { return null; });
  }
  function toestelNaam(naam) {
    naam = String(naam || '').trim();
    if (naam.length > 40 || /[\u0000-\u001f]/.test(naam)) throw Fout('Een naam van hooguit 40 tekens.');
    L.toestel.naam = naam;
    // 1.2.1 (B18): de opnames van dit toestel die nog de oude naam (of 'toestel ...') dragen, krijgen de nieuwe naam (ook in het projectbestand voor kantoor)
    var oud = [];
    if (naam) Object.keys(L.projecten).forEach(function (pid) { var p = L.projecten[pid], hier = false; Object.keys(p.opnames || {}).forEach(function (id) { var o = p.opnames[id]; if (o.toestel === L.toestel.id && o.door !== naam) { o.door = naam; hier = true; } }); if (hier) oud.push(p); });
    return Promise.all(oud.map(bewaar)).then(function () { return DB.put('kv', 'toestel', L.toestel); });
  }

  // ------------------------------------------------------------------ export naar Excel (CSV met ; zoals de pc-versie)
  function cel(s) {
    s = String(s === null || s === undefined ? '' : s);
    if (s.length && '=+-@'.indexOf(s[0]) >= 0) s = "'" + s;   // geen formule in Excel
    if (/[;"\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function csv(pid) {
    var p = moetProject(pid), c = compleet(), r = [];
    var kop = ['Werknummer', 'Adres', 'Tekening', 'Merk', 'Status'].concat(M.VELDEN.map(function (v) { return v.label + (v.soort === 'getal' ? ' (mm)' : ''); }),
      ['Kleinste breedte (mm)', 'Kleinste hoogte (mm)', 'Verschil diagonalen (mm)', 'Kettingmaten (mm)', 'Boog en rooster (mm)', 'Controle', 'Onderdelen', "Foto's", 'Opmerkingen', 'Ontbreekt']);
    r.push(kop.map(cel).join(';'));
    actieveKozijnen(p).sort(function (a, b) { return M.merkVolgorde(a.merk, b.merk); }).forEach(function (k0) {
      var k = kozijnZicht(k0), t = p.tekeningen[k.tekening], m = M.matenVan(k), rk = M.reken(k), status = M.statusVan(k, c);
      var rij = [p.info.werknummer, p.info.adres, t ? t.naam : '', k.merk, status === 'groen' ? 'compleet' : status === 'oranje' ? 'deels' : 'niets ingevuld'];
      M.VELDEN.forEach(function (v) { rij.push(M.waarde(k, v.sleutel)); });
      rij.push(rk.kleinsteB, rk.kleinsteH, rk.diagVerschil, M.kettingTekst(k), M.onderdeelTekst(k));
      var ctl = rk.ketting.slice();
      if (m.los.length) ctl.push(m.los.length + (m.los.length === 1 ? ' losse maat' : ' losse maten') + ' (onderdeel of vak weg, bewaard)');
      rij.push(ctl.join(' | '));
      rij.push(k.onderdelen.map(function (o) { return M.soortNaam(o.soort) + (o.vulling ? ' ' + o.vulling : '') + (o.breedte ? ' b ' + o.breedte + ' mm' : '') + (o.diepte ? ' ' + (o.diepte === 'terug' ? 'terugliggend' : 'uitstekend') + (o.dieptemaat ? ' ' + o.dieptemaat + ' mm' : '') + (o.dieptevanaf ? ' v.a. ' + o.dieptevanaf : '') : '') + (o.positie ? ' ' + o.positie + ' mm' + (o.vanaf ? ' v.a. ' + o.vanaf : '') : '') + (o.opm ? ' (' + o.opm + ')' : ''); }).join(' | '));
      rij.push(k.fotos.length, k.opmerkingen.map(function (o) { return o.tekst.replace(/\n/g, ' '); }).join(' | '), M.ontbreekt(k, c, m).join(', '));
      r.push(rij.map(cel).join(';'));
    });
    return '﻿' + r.join('\r\n') + '\r\n';
  }

  // ------------------------------------------------------------------ delen: een project als bestand
  function naarDataUrl(b) {
    return new Promise(function (klaar, mis) { var r = new FileReader(); r.onload = function () { klaar(r.result); }; r.onerror = function () { mis(r.error); }; r.readAsDataURL(b); });
  }
  function bestandsnaam(p) {
    var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; };
    var w = String(p.info.werknummer || 'project').replace(/[^A-Za-z0-9_\-]+/g, '-');
    return 'inmeten-' + w + '-' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + '.json';
  }
  /** Het hele project in een bestand: project, tekeningen, maten, onderdelen, foto's en opmerkingen. Geeft { naam, blob, grootte }. */
  function exporteer(pid, rol) {
    var p = moetProject(pid), namen = {};
    Object.keys(p.tekeningen).forEach(function (t) { var x = p.tekeningen[t]; if (x.weg) return; if (x.beeld) namen[x.beeld] = 1; if (x.vector) namen[x.vector] = 1; });
    Object.keys(p.kozijnen).forEach(function (kk) { var k = p.kozijnen[kk]; if (k.weg) return; Object.keys(k.fotos).forEach(function (f) { if (!k.fotos[f].weg) namen[k.fotos[f].bestand] = 1; }); });
    // 1.0: de foto's van de opnames (algemene foto's en die in een vaste kopie); elke foto een keer
    Object.keys(p.opnames || {}).forEach(function (oid) {
      var o = p.opnames[oid];
      Object.keys(o.fotos || {}).forEach(function (f) { if (!o.fotos[f].weg) namen[o.fotos[f].bestand] = 1; });
      if (o.kopie) (o.kopie.kozijnen || []).forEach(function (k) { (k.fotos || []).forEach(function (f) { if (f.bestand) namen[f.bestand] = 1; }); });
    });
    var bestanden = {}, missen = [];
    return Promise.all(Object.keys(namen).map(function (n) {
      return blob(n).then(function (b) { if (!b) { missen.push(n); return; } return naarDataUrl(b).then(function (u) { bestanden[n] = u; }); });
    })).then(function () {
      var doc = kloon(p);
      delete doc.gedaan; delete doc.gedeeld; delete doc.ingelezen;
      var inhoud = { soort: 'inmeten-project', formaat: FORMAAT, versie: VERSIE, gemaakt: nuIso(), van: { toestel: L.toestel.id, naam: wie(), rol: rol || '' },
        compleet: compleet(), zijdeRegel: M.zijdeRegel(), afwijkingMm: afwijkingMm(), project: doc, bestanden: bestanden, ontbreekt: missen };
      var tekst = JSON.stringify(inhoud);
      return { naam: bestandsnaam(p), blob: new Blob([tekst], { type: 'application/json' }), grootte: tekst.length, missen: missen.length };
    });
  }
  /** 1.2.5 (V10): pas gedeeld als het bestand echt bewaard of gedeeld is (niet al bij het maken). */
  function gedeeld(pid) { var p = moetProject(pid); p.gedeeld = { t: nuIso() }; return bewaar(p); }

  function velden(reg, lijst) { var r = {}; lijst.forEach(function (k) { r[k] = reg[k]; }); return JSON.stringify(r); }
  /** Een register van hier (a) tegen dat uit het bestand (b): 'neem', 'hou', 'gelijk', 'samen' (zelfde waarde, geschiedenis samen) of 'botsing'. */
  function vergelijk(a, b, lijst) {
    if (!a) return 'neem';
    if (!b.v || a.v === b.v) return 'gelijk';
    if ((b.hist || []).indexOf(a.v) >= 0) return 'neem';
    if ((a.hist || []).indexOf(b.v) >= 0) return 'hou';
    if (velden(a, lijst) === velden(b, lijst)) return 'samen';
    return 'botsing';
  }
  function neemOver(a, b, lijst, p) {
    lijst.forEach(function (k) { a[k] = kloon(b[k]); });
    a.v = b.v; a.hist = samenH(a.hist, b.hist); a.t = b.t; a.rol = b.rol; a.pc = b.pc;
    if (p) a.n = ++p.n;
  }
  var KPV = ['nr', 'lijnen', 'nulpunt', 'schaalVan', 'laag', 'peil0', 'vlak'];   // 1.2.7: ook het vlak van een gevel   // 1.1: ook de peil-0-lijn van een gevel   // 0.9: ook de laag van een plattegrond   // 0.8: de koppeling van een tekening (eigen register 'kp')
  var VELD_W = ['w'], OND = ['soort', 'positie', 'vanaf', 'opm', 'weg'].concat(EXTRA), KOZ = ['merk', 'vorm', 'pts', 'geo', 'aanzicht', 'muur', 'fase', 'tekening', 'wasMerk'], TEK = ['naam', 'schaal', 'gebruik'], INFO = ['werknummer', 'adres', 'omschrijving', 'archief'];
  var FASV = ['lijst'], FVV = ['vlakken'];   var KAARTV = ['punten', 'noord'];   // 1.2.3 (wens 82): de plek van een plattegrond op de kaart (eigen register; de nieuwste wint)
    // 1.0: de fases van een project, de vlakken op een tekening (elk een eigen register; de nieuwste wint)

  function schoonTekst(s, max) { s = String(s === null || s === undefined ? '' : s); return s.length > max ? s.substring(0, max) : s; }
  /** Het project uit een bestand nakijken: ids, teksten, getallen. Wat niet klopt gaat eruit, met een melding. */
  function controleerDoc(doc, meldingen) {
    if (!doc || typeof doc !== 'object' || !RE_ID.test(String(doc.id || '')) || !doc.info) throw Fout('Dit bestand is geen project van deze app (of het is beschadigd).');
    var info = doc.info;
    info.werknummer = schoonTekst(info.werknummer, 30); info.adres = schoonTekst(info.adres, 200); info.omschrijving = schoonTekst(info.omschrijving, 500); info.archief = !!info.archief;
    if (!RE_WERK.test(info.werknummer)) throw Fout('Het werknummer in het bestand klopt niet.');
    if (doc.fase) {   // 0.6: voorbereiding, vrijgegeven of ingemeten (een oud bestand zonder fase = voorbereiding)
      if (typeof doc.fase !== 'object' || O.FASEN.indexOf(doc.fase.s) < 0) delete doc.fase;
      else { ['vrijT', 'klaarT', 't'].forEach(function (x) { if (doc.fase[x] !== undefined) doc.fase[x] = schoonTekst(doc.fase[x], 25); }); doc.fase.klaarPc = schoonTekst(doc.fase.klaarPc, 60); if (!Array.isArray(doc.fase.hist)) doc.fase.hist = []; }
    }
    ['tekeningen', 'kozijnen'].forEach(function (x) { if (!doc[x] || typeof doc[x] !== 'object') doc[x] = {}; });
    if (doc.fasering) {   // 1.0: de fases (naam, kleur); wat niet klopt gaat eruit
      if (typeof doc.fasering !== 'object') delete doc.fasering;
      else { doc.fasering.lijst = F.controleerLijst(doc.fasering.lijst, false); versieSchoon(doc.fasering); }
    }
    if (doc.opnames) controleerOpnames(doc, meldingen);
    Object.keys(doc.tekeningen).forEach(function (id) {
      var t = doc.tekeningen[id];
      if (!RE_ID.test(id) || !t || t.id !== id) { delete doc.tekeningen[id]; return; }
      t.naam = schoonTekst(t.naam, 80); t.w = Number(t.w) || 1; t.h = Number(t.h) || 1; t.mm = Number(t.mm) || 1;
      ['beeld', 'vector', 'bron'].forEach(function (x) { if (t[x] && !RE_BESTAND.test(t[x])) t[x] = ''; });
      if (!Array.isArray(t.voorstellen)) t.voorstellen = [];
      if (t.schaal) { var sx = Number(t.schaal.x), sy = Number(t.schaal.y); t.schaal = sx > 0 && sy > 0 && isFinite(sx) && isFinite(sy) ? { x: sx, y: sy } : undefined; if (!t.schaal) delete t.schaal; }
      if (t.kp) {   // 0.8: de koppeling (nummer, lijnen, nulpunt); wat niet klopt gaat eruit
        var ok = K.controleerKp(t.kp, t.gebruik, t.w, t.h, false);
        if (!ok) delete t.kp;
        else { ok.v = typeof t.kp.v === 'string' ? t.kp.v.substring(0, 60) : undefined; ok.hist = Array.isArray(t.kp.hist) ? t.kp.hist.slice(-MAX_HIST).map(String) : []; ok.t = schoonTekst(t.kp.t, 25); ok.rol = t.kp.rol === KAN || t.kp.rol === BOUW ? t.kp.rol : ''; ok.pc = schoonTekst(t.kp.pc, 60); if (!ok.v) delete ok.v; t.kp = ok; }
      }
      if (t.fv) {   // 1.0: de vlakken van de fases
        if (typeof t.fv !== 'object') delete t.fv;
        else { t.fv.vlakken = F.controleerVlakken(t.fv.vlakken, t.w, t.h, false); versieSchoon(t.fv); }
      }
      if (t.kaart !== undefined) {   // 1.2.3 (wens 82): de plek op de kaart (een vrij veld; wat niet klopt gaat eruit)
        if (!t.kaart || typeof t.kaart !== 'object' || t.gebruik !== 'plattegrond') delete t.kaart;
        else { var ck = window.Geo.controleerKaart(t.kaart, t.w, t.h, false), kr = { punten: ck ? ck.punten : [], v: t.kaart.v, hist: t.kaart.hist, t: t.kaart.t, rol: t.kaart.rol, pc: t.kaart.pc }; if (ck && ck.noord !== undefined) kr.noord = ck.noord; versieSchoon(kr); t.kaart = kr; }
      }
      if (t.los !== undefined) { if (t.los) t.los = true; else delete t.los; }
    });
    Object.keys(doc.kozijnen).forEach(function (id) {
      var k = doc.kozijnen[id];
      if (!RE_ID.test(id) || !k || k.id !== id || !doc.tekeningen[k.tekening]) { delete doc.kozijnen[id]; return; }
      k.merk = schoonTekst(k.merk, 20);
      if (!Array.isArray(k.pts)) k.pts = [];
      ['velden', 'onderdelen', 'fotos', 'opmerkingen'].forEach(function (x) { if (!k[x] || typeof k[x] !== 'object') k[x] = {}; });
      Object.keys(k.velden).forEach(function (s) {
        var v = M.zoek(s), r = k.velden[s];
        try { if (!v) throw new Error('onbekend'); r.w = M.controleer(v, r.w); }
        catch (e) { delete k.velden[s]; meldingen.push('Kozijn ' + k.merk + ': een maat uit het bestand klopt niet en is overgeslagen (' + s + ').'); }
      });
      Object.keys(k.onderdelen).forEach(function (s) {
        var o = k.onderdelen[s];
        if (!RE_ID.test(s) || !o || M.ALLE_ONDERDELEN.indexOf(o.soort) < 0) { delete k.onderdelen[s]; return; }
        o.id = s; o.positie = /^\d{0,5}$/.test(String(o.positie || '')) ? String(o.positie || '') : ''; o.vanaf = M.VANAF.indexOf(o.vanaf) >= 0 ? o.vanaf : ''; o.opm = schoonTekst(o.opm, 300); o.weg = !!o.weg;
        var ex = null;
        try { ex = onderdeelExtra(o, o.soort); } catch (e) { if (o.soort === 'Vulling' || o.soort === 'Roeden') { delete k.onderdelen[s]; meldingen.push('Kozijn ' + k.merk + ': een vulling uit het bestand klopt niet en is overgeslagen.'); return; } ex = {}; }
        EXTRA.forEach(function (x) { delete o[x]; if (ex[x] !== undefined) o[x] = ex[x]; });
      });
      if (k.geo) { try { var t = doc.tekeningen[k.tekening]; k.geo = V.controleerGeo(k.geo, t.w, t.h); k.pts = V.omtrek(k.geo); k.vorm = V.vormNaam(k.geo); } catch (e) { delete k.geo; } }
      if (k.aanzicht) { k.aanzicht = V.controleerAanzicht(k.aanzicht); if (!k.aanzicht) delete k.aanzicht; }   // 0.5: het aanzicht van een kozijn uit een plattegrond
      if (k.muur) { k.muur = V.controleerMuur(k.muur); if (!k.muur) delete k.muur; }
      if (k.fase !== undefined) { k.fase = schoonTekst(k.fase, 40).trim(); if (!k.fase) delete k.fase; }   // 0.9: de fase (nog geen scherm)   // 0.7: de buitenzijde van een kozijn uit een plattegrond
      // 0.6: de vaste kopie van kantoor, nieuw op de bouw, vervalt
      if (k.voor) { var tv = doc.tekeningen[k.tekening]; k.voor = O.controleerVoor(k.voor, tv.w, tv.h); if (!k.voor) { delete k.voor; meldingen.push('Kozijn ' + k.merk + ': de voorbereiding uit het bestand klopt niet en is overgeslagen.'); } }
      if (k.bouw !== undefined) { if (k.bouw) k.bouw = true; else delete k.bouw; }
      if (k.bouwVan) { if (typeof k.bouwVan !== 'object') delete k.bouwVan; else k.bouwVan = { door: schoonTekst(k.bouwVan.door, 60), tijd: schoonTekst(k.bouwVan.tijd, 25) }; }
      if (k.wasMerk !== undefined) { if (Array.isArray(k.wasMerk)) k.wasMerk = k.wasMerk.map(function (x) { return schoonTekst(x, 20); }).filter(function (x) { return x; }).slice(-10); else delete k.wasMerk; }   // 1.0 wens 43
      if (k.vv) { if (typeof k.vv !== 'object') delete k.vv; else { k.vv.aan = !!k.vv.aan; k.vv.opm = schoonTekst(k.vv.opm, 300); k.vv.t = schoonTekst(k.vv.t, 25); if (!Array.isArray(k.vv.hist)) k.vv.hist = []; } }
      if (k.spraak !== undefined) { k.spraak = window.Spraak.controleer(k.spraak); if (!Object.keys(k.spraak).length) delete k.spraak; }   // 1.1 wens 49: de ingesproken teksten
      Object.keys(k.fotos).forEach(function (s) { var f = k.fotos[s]; if (!RE_ID.test(s) || !f || !RE_BESTAND.test(String(f.bestand || ''))) { delete k.fotos[s]; return; } f.id = s; f.notitie = schoonTekst(f.notitie, 300); });
      Object.keys(k.opmerkingen).forEach(function (s) { var o = k.opmerkingen[s]; if (!RE_ID.test(s) || !o) { delete k.opmerkingen[s]; return; } o.id = s; o.tekst = schoonTekst(o.tekst, 1000); if (o.weg !== undefined) o.weg = !!o.weg; });
    });
  }
  /** De versievelden van een register uit een bestand nakijken. */
  function versieSchoon(r) {
    r.v = typeof r.v === 'string' ? r.v.substring(0, 60) : undefined; if (!r.v) delete r.v;
    r.hist = Array.isArray(r.hist) ? r.hist.slice(-MAX_HIST).map(String) : [];
    r.t = schoonTekst(r.t, 25); r.rol = r.rol === KAN || r.rol === BOUW ? r.rol : ''; r.pc = schoonTekst(r.pc, 60);
  }
  /** 1.0: de opnames uit een bestand nakijken (teksten, foto's, de vaste kopie). Wat niet klopt gaat eruit, met een melding. */
  function controleerOpnames(doc, meldingen) {
    if (typeof doc.opnames !== 'object' || Array.isArray(doc.opnames)) { delete doc.opnames; return; }
    Object.keys(doc.opnames).forEach(function (id) {
      var o = doc.opnames[id];
      if (!RE_ID.test(id) || !o || typeof o !== 'object' || o.id !== id || (o.status !== 'bezig' && o.status !== 'klaar')) { delete doc.opnames[id]; return; }
      ['dag', 'begin', 'klaarT', 'wijzT'].forEach(function (x) { o[x] = schoonTekst(o[x], 25); });
      o.door = schoonTekst(o.door, 60); o.toestel = schoonTekst(o.toestel, 20); o.rol = o.rol === KAN || o.rol === BOUW ? o.rol : '';
      o.soort = ['eerste', 'verder', 'kaal'].indexOf(o.soort) >= 0 ? o.soort : 'eerste'; o.verderOp = RE_ID.test(String(o.verderOp || '')) ? o.verderOp : '';
      ['opm', 'fotos'].forEach(function (x) { if (!o[x] || typeof o[x] !== 'object') o[x] = {}; });
      Object.keys(o.opm).forEach(function (s) { var m = o.opm[s]; if (!RE_ID.test(s) || !m) { delete o.opm[s]; return; } m.id = s; m.tekst = schoonTekst(m.tekst, 1000); m.tijd = schoonTekst(m.tijd, 25); m.door = schoonTekst(m.door, 60); m.weg = !!m.weg; });
      Object.keys(o.fotos).forEach(function (s) { var f = o.fotos[s]; if (!RE_ID.test(s) || !f || !RE_BESTAND.test(String(f.bestand || ''))) { delete o.fotos[s]; return; } f.id = s; f.notitie = schoonTekst(f.notitie, 300); f.tekening = RE_ID.test(String(f.tekening || '')) ? f.tekening : ''; f.tijd = schoonTekst(f.tijd, 25); f.door = schoonTekst(f.door, 60); f.weg = !!f.weg; });
      if (o.status === 'klaar') {
        var kp = o.kopie;
        if (!kp || typeof kp !== 'object' || !Array.isArray(kp.kozijnen)) { delete doc.opnames[id]; meldingen.push('Een vaste opname uit het bestand klopt niet en is overgeslagen.'); return; }
        kp.tijd = schoonTekst(kp.tijd, 25);
        kp.tekeningen = (Array.isArray(kp.tekeningen) ? kp.tekeningen : []).filter(function (t) { return t && RE_ID.test(String(t.id || '')); }).map(function (t) { return { id: t.id, naam: schoonTekst(t.naam, 80), gebruik: t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel' }; });
        kp.fasen = F.controleerLijst(kp.fasen || [], false);
        kp.kozijnen = kp.kozijnen.filter(function (k) { return k && RE_ID.test(String(k.id || '')) && Array.isArray(k.pts); }).map(function (k) {
          k.merk = schoonTekst(k.merk, 20); k.fase = schoonTekst(k.fase, 40);
          ['velden'].forEach(function (x) { if (!k[x] || typeof k[x] !== 'object') k[x] = {}; });
          ['onderdelen', 'fotos', 'opmerkingen'].forEach(function (x) { if (!Array.isArray(k[x])) k[x] = []; });
          Object.keys(k.velden).forEach(function (s) { var v = M.zoek(s), r = k.velden[s]; try { if (!v || !r) throw new Error('x'); r.w = M.controleer(v, r.w); } catch (e) { delete k.velden[s]; } });
          k.onderdelen = k.onderdelen.filter(function (x) { return x && RE_ID.test(String(x.id || '')) && M.ALLE_ONDERDELEN.indexOf(x.soort) >= 0; }).map(function (x) { x.opm = schoonTekst(x.opm, 300); return x; });
          k.fotos = k.fotos.filter(function (f) { return f && RE_BESTAND.test(String(f.bestand || '')); }).map(function (f) { f.notitie = schoonTekst(f.notitie, 300); return f; });
          k.opmerkingen = k.opmerkingen.filter(function (x) { return x && typeof x === 'object'; }).map(function (x) { x.tekst = schoonTekst(x.tekst, 1000); return x; });
          if (k.vv && typeof k.vv === 'object') k.vv.opm = schoonTekst(k.vv.opm, 300); else k.vv = null;
          return k;
        });
      } else delete o.kopie;
    });
  }
  function opmLabel(s) { var v = M.zoek(s); return v ? v.label : s; }
  function toon(x) { return x === '' || x === null || x === undefined ? '(leeg)' : String(x); }

  /** Een projectbestand inlezen. Geeft { pid, nieuw, meldingen, botsingen, tel }. */
  function importeer(tekst, rol) {
    var inh;
    try { inh = JSON.parse(tekst); } catch (e) { return Promise.reject(Fout('Dit bestand is geen projectbestand van deze app (geen geldige inhoud).')); }
    if (!inh || inh.soort !== 'inmeten-project') return Promise.reject(Fout('Dit bestand is geen projectbestand van deze app.'));
    if (Number(inh.formaat) > FORMAAT) return Promise.reject(Fout('Dit bestand komt uit een nieuwere versie van de app (' + schoonTekst(inh.versie, 10) + '). Werk de app bij (pagina vernieuwen) en probeer het opnieuw.'));
    var meldingen = [], botsingen = [], tel = { nieuw: 0, over: 0, botsing: 0, fotos: 0, opmerkingen: 0 };
    var doc = inh.project, van = schoonTekst(inh.van && inh.van.naam, 60) || 'het andere toestel';
    try { controleerDoc(doc, meldingen); } catch (e) { return Promise.reject(e); }
    var bestanden = inh.bestanden && typeof inh.bestanden === 'object' ? inh.bestanden : {};
    // eerst de bestanden (alleen wat hier nog niet staat)
    return Promise.all(Object.keys(bestanden).filter(function (n) { return RE_BESTAND.test(n); }).map(function (n) {
      return blob(n).then(function (al) {
        if (al) return;
        var u = String(bestanden[n] || ''), m = /^data:([^;,]*)(;base64)?,(.*)$/.exec(u);
        if (!m) return;
        var bin;
        try { bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]); } catch (e) { meldingen.push('Een tekening of foto in het bestand is beschadigd en is overgeslagen (' + n + ').'); return; }   // 1.1: een kapot bestand houdt de rest niet tegen
        var a = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
        var type = /\.png$/.test(n) ? 'image/png' : /\.jpg$/.test(n) ? 'image/jpeg' : 'application/json';
        return DB.put('blobs', 'b:' + n, new Blob([a], { type: type }));
      });
    })).then(function () {
      var p = L.projecten[doc.id], nieuw = !p;
      if (nieuw) {
        var dubbel = Object.keys(L.projecten).filter(function (x) { return L.projecten[x].info.werknummer.toLowerCase() === doc.info.werknummer.toLowerCase(); })[0];
        if (dubbel) meldingen.push('Op dit toestel staat al een ander project met werknummer ' + doc.info.werknummer + ' (niet uit dit bestand). Het bestand is als apart project ingelezen; kijk welke je houdt.');
        p = doc; p.gedaan = {}; p.n = Math.max(Number(p.n) || 0, 0);
        Object.keys(p.kozijnen).forEach(function (x) { if (!p.kozijnen[x].weg) tel.nieuw++; });   // 1.2.1 (B6): alleen wat in de lijst staat
        L.projecten[p.id] = p;
      } else {
        samenvoegen(p, doc, van, meldingen, botsingen, tel);
      }
      p.ingelezen = { t: nuIso(), van: van };
      // de bouw volgt kantoor: de lijst voor compleet komt mee met een bestand van kantoor
      var cl = Array.isArray(inh.compleet) ? inh.compleet.map(String).filter(function (s) { return s === M.FOTO || M.isGroep(s) || M.VELDEN.some(function (v) { return v.sleutel === s; }); }) : [];
      var naar = Promise.resolve();
      if (rol === BOUW && inh.van && inh.van.rol === KAN && cl.length && JSON.stringify(cl) !== JSON.stringify(compleet())) {
        L.instellingen.compleet = cl;
        naar = DB.put('kv', 'instellingen', L.instellingen);
        meldingen.push('De lijst voor compleet (groen) van kantoor is overgenomen.');
      }
      if (rol === BOUW && inh.van && inh.van.rol === KAN && M.ZIJDEREGELS.indexOf(inh.zijdeRegel) >= 0 && inh.zijdeRegel !== M.zijdeRegel()) {   // 0.5: ook de zijderegel
        L.instellingen.zijdeRegel = inh.zijdeRegel; M.zetZijdeRegel(inh.zijdeRegel);
        naar = naar.then(function () { return DB.put('kv', 'instellingen', L.instellingen); });
      }
      var am = Number(inh.afwijkingMm);
      if (rol === BOUW && inh.van && inh.van.rol === KAN && am >= 1 && am <= 5000 && am !== afwijkingMm()) {   // 0.6: ook de grens voor een afwijkende maat
        L.instellingen.afwijkingMm = Math.round(am);
        naar = naar.then(function () { return DB.put('kv', 'instellingen', L.instellingen); });
      }
      var merken = {};
      actieveKozijnen(p).forEach(function (k) { var m = String(k.merk).toLowerCase(); if (merken[m]) meldingen.push('Merk ' + k.merk + ' staat twee keer in het project. Geef een van beide op kantoor een ander merk.'); merken[m] = 1; });
      if (Array.isArray(inh.ontbreekt) && inh.ontbreekt.length) meldingen.push(inh.ontbreekt.length + " tekening(en) of foto('s) ontbraken op het andere toestel en zitten niet in het bestand.");
      return naar.then(function () { return bewaar(p); }).then(function () { return { pid: p.id, werknummer: p.info.werknummer, nieuw: nieuw, meldingen: meldingen, botsingen: botsingen, tel: tel, van: van }; });
    });
  }
  function samenvoegen(p, doc, van, meldingen, botsingen, tel) {
    function botsing(wat, sleutels, tekst, mijn, hun, reg) {
      tel.botsing++;
      botsingen.push({ bron: 'bestand', pid: p.id, wat: wat, sleutels: sleutels, tekst: tekst, mijn: mijn, hun: hun, reg: kloon(reg), van: van, tijd: nuIso() });
    }
    // projectkop
    var r = vergelijk(p.info, doc.info, INFO);
    if (r === 'neem') { neemOver(p.info, doc.info, INFO, null); tel.over++; }
    else if (r === 'samen') p.info.hist = samenH(p.info.hist, doc.info.hist);
    else if (r === 'botsing') botsing('project', {}, 'Project: werknummer, adres of omschrijving is op beide toestellen veranderd.', p.info.werknummer + ' · ' + p.info.adres, doc.info.werknummer + ' · ' + doc.info.adres, doc.info);
    // 0.6: de fase (voorbereiding, vrijgegeven, ingemeten): nieuwer overnemen; allebei veranderd = de verste fase (geen botsing)
    if (doc.fase) {
      var fz = vergelijk(p.fase, doc.fase, ['s']), FV = ['s', 'vrijT', 'klaarT', 'klaarPc'];
      if (fz === 'neem' && !p.fase) { p.fase = kloon(doc.fase); tel.over++; }
      else if (fz === 'neem') { neemOver(p.fase, doc.fase, FV, null); tel.over++; }
      else if (fz === 'samen') p.fase.hist = samenH(p.fase.hist, doc.fase.hist);
      else if (fz === 'botsing') {
        if (O.FASEN.indexOf(doc.fase.s) > O.FASEN.indexOf(p.fase.s)) { neemOver(p.fase, doc.fase, FV, null); tel.over++; }
        else p.fase.hist = samenH(p.fase.hist, doc.fase.hist);
        if ((p.fase.hist || []).indexOf(doc.fase.v) < 0) p.fase.hist.push(doc.fase.v);
      }
    }
    // 1.0: de lijst fases: nieuwer overnemen; allebei veranderd = de nieuwste (geen botsing, wel een melding)
    if (doc.fasering) {
      var fr = vergelijk(p.fasering, doc.fasering, FASV);
      if (fr === 'neem' || (fr === 'botsing' && String(doc.fasering.t || '') > String(p.fasering.t || ''))) { var oudFH = p.fasering ? p.fasering.hist : []; p.fasering = kloon(doc.fasering); p.fasering.hist = samenH(oudFH, doc.fasering.hist); tel.over++; }
      else if (fr === 'samen' || fr === 'botsing') { p.fasering.hist = samenH(p.fasering.hist, doc.fasering.hist); if ((p.fasering.hist || []).indexOf(doc.fasering.v) < 0) p.fasering.hist.push(doc.fasering.v); }
      if (fr === 'botsing') meldingen.push('De fases (namen, kleuren of volgorde) zijn op beide toestellen veranderd; de nieuwste is gehouden.');
    }
    // 1.0: de opnames. Een nieuwe erbij; een vaste opname verandert nooit meer; een lopende krijgt de opmerkingen en foto's van de ander erbij (alleen toevoegen)
    if (doc.opnames) {
      var po = opnamesVan(p);
      Object.keys(doc.opnames).forEach(function (id) {
        var b = doc.opnames[id], a = po[id];
        if (!a) { po[id] = b; tel.opnames = (tel.opnames || 0) + 1; return; }
        if (b.door && a.toestel === b.toestel && a.door !== b.door && /^toestel /.test(a.door || '')) a.door = b.door;   // 1.2.1: de naam die het toestel later kreeg
        if (a.status === 'klaar') return;
        if (b.status === 'klaar') { po[id] = b; a = b; tel.opnames = (tel.opnames || 0) + 1; return; }
        Object.keys(b.opm || {}).forEach(function (m) { if (!a.opm[m]) a.opm[m] = b.opm[m]; else if (b.opm[m].weg) a.opm[m].weg = true; });
        Object.keys(b.fotos || {}).forEach(function (f) { if (!a.fotos[f]) a.fotos[f] = b.fotos[f]; else if (b.fotos[f].weg) a.fotos[f].weg = true; });
        if (String(b.wijzT || '') > String(a.wijzT || '')) a.wijzT = b.wijzT;
      });
    }
    // tekeningen
    Object.keys(doc.tekeningen).forEach(function (id) {
      var b = doc.tekeningen[id], a = p.tekeningen[id];
      if (!a) { p.tekeningen[id] = b; return; }
      if (b.weg && !a.weg) { a.weg = true; a.wegT = b.wegT || nuIso(); meldingen.push('Tekening ' + a.naam + ' is op het andere toestel verwijderd (met de kozijnen erop).'); actieveKozijnen(p).forEach(function (k) { if (k.tekening === id) { k.weg = true; k.wegT = a.wegT; } }); }
      var x = vergelijk(a, b, TEK);
      if (x === 'neem') { neemOver(a, b, TEK, null); tel.over++; }
      else if (x === 'samen') a.hist = samenH(a.hist, b.hist);
      else if (x === 'botsing') botsing('tekening', { tid: id }, 'Tekening: de naam is op beide toestellen veranderd.', a.naam, b.naam, b);
      // 0.8: de koppeling: nieuwer overnemen; allebei veranderd = de nieuwste (geen botsing, wel een melding)
      if (b.kp) {
        var kz = vergelijk(a.kp, b.kp, KPV);
        if (kz === 'neem' || (kz === 'botsing' && String(b.kp.t || '') > String(a.kp.t || ''))) { var oudH = a.kp ? a.kp.hist : []; a.kp = kloon(b.kp); a.kp.hist = samenH(oudH, b.kp.hist); tel.over++; }
        else if (kz === 'samen' || kz === 'botsing') { a.kp.hist = samenH(a.kp.hist, b.kp.hist); if ((a.kp.hist || []).indexOf(b.kp.v) < 0) a.kp.hist.push(b.kp.v); }
        if (kz === 'botsing') meldingen.push('Tekening ' + a.naam + ': de koppeling (koppelnummer of koppellijnen) is op beide toestellen veranderd; de nieuwste is gehouden.');
      }
      // 1.0: de vlakken van de fases: nieuwer overnemen; allebei veranderd = de nieuwste
      if (b.fv) {
        var fz2 = vergelijk(a.fv, b.fv, FVV);
        if (fz2 === 'neem' || (fz2 === 'botsing' && String(b.fv.t || '') > String(a.fv.t || ''))) { var oudVH = a.fv ? a.fv.hist : []; a.fv = kloon(b.fv); a.fv.hist = samenH(oudVH, b.fv.hist); tel.over++; }
        else if (fz2 === 'samen' || fz2 === 'botsing') { a.fv.hist = samenH(a.fv.hist, b.fv.hist); if ((a.fv.hist || []).indexOf(b.fv.v) < 0) a.fv.hist.push(b.fv.v); }
        if (fz2 === 'botsing') meldingen.push('Tekening ' + a.naam + ': de vlakken van de fases zijn op beide toestellen veranderd; de nieuwste zijn gehouden.');
      }
      // 1.2.3 (wens 82): de plek op de kaart: nieuwer overnemen; allebei veranderd = de nieuwste
      if (b.kaart) {
        var kz3 = vergelijk(a.kaart, b.kaart, KAARTV);
        if (kz3 === 'neem' || (kz3 === 'botsing' && String(b.kaart.t || '') > String(a.kaart.t || ''))) { var oudKH = a.kaart ? a.kaart.hist : []; a.kaart = kloon(b.kaart); a.kaart.hist = samenH(oudKH, b.kaart.hist); tel.over++; }
        else if (kz3 === 'samen' || kz3 === 'botsing') { a.kaart.hist = samenH(a.kaart.hist, b.kaart.hist); if ((a.kaart.hist || []).indexOf(b.kaart.v) < 0) a.kaart.hist.push(b.kaart.v); }
        if (kz3 === 'botsing') meldingen.push('Tekening ' + a.naam + ': de plek op de kaart is op beide toestellen veranderd; de nieuwste is gehouden.');
      }
      if (b.los) a.los = true;
    });
    // kozijnen
    Object.keys(doc.kozijnen).forEach(function (id) {
      var b = doc.kozijnen[id], a = p.kozijnen[id];
      if (!a) {
        // 1.2.1 (B6): een ander kozijn met hetzelfde merk staat hier al (twee toestellen gaven hetzelfde merk): allebei houden, het nieuwe een vrij merk
        var zelfde = b.weg ? null : actieveKozijnen(p).filter(function (x) { return String(x.merk).toLowerCase() === String(b.merk).toLowerCase(); })[0];
        p.kozijnen[id] = b; b.n = ++p.n;
        Object.keys(b.velden).forEach(function (s) { b.velden[s].n = ++p.n; });
        Object.keys(b.onderdelen).forEach(function (s) { b.onderdelen[s].n = ++p.n; });
        if (zelfde) {
          var oudM = b.merk, nwM = volgendMerk(p, true);
          b.wasMerk = (Array.isArray(b.wasMerk) ? b.wasMerk : []).concat([oudM]).slice(-10); b.merk = nwM;
          b.t = nuIso(); b.pc = wie(); nieuweVersie(b);
          meldingen.push('Kozijn ' + oudM + ' uit het bestand is een ander kozijn dan ' + zelfde.merk + ' hier. Beide blijven; het kozijn uit het bestand heet nu ' + nwM + ' (was ' + oudM + ').');
        }
        if (!b.weg) tel.nieuw++;
        return;
      }
      if (b.weg && b.wegStand && !a.weg) return;   // 1.2.1 (B6): op het andere toestel alleen verborgen (het ging verder op een andere dag), niet verwijderd: hier blijft het
      if (b.weg && !a.weg) {
        var hadIets = M.ietsIngevuld(kozijnZicht(a));
        a.weg = true; a.wegT = b.wegT || nuIso();
        meldingen.push('Kozijn ' + a.merk + ' is op het andere toestel verwijderd' + (hadIets ? '; wat hier was ingevuld telt niet meer mee (het blijft bewaard in de opslag).' : '.'));
      }
      // 0.6: 'voor' botst nooit (de nieuwste wint), nieuw op de bouw blijft, vervalt: de nieuwste stand wint
      var nv = O.nieuwsteVoor(a.voor, b.voor);
      if (nv && nv !== a.voor) { a.voor = kloon(nv); tel.over++; }
      if (b.bouw) a.bouw = true;
      if (b.vv) {
        var vz = vergelijk(a.vv, b.vv, ['aan', 'opm']);
        if (vz === 'neem' || (vz === 'botsing' && String(b.vv.t || '') > String(a.vv.t || ''))) { var oudH = a.vv ? a.vv.hist : []; a.vv = kloon(b.vv); a.vv.hist = samenH(oudH, b.vv.hist); ++p.n; tel.over++; }
        else if (vz === 'samen' || vz === 'botsing') a.vv.hist = samenH(a.vv.hist, b.vv.hist);
      }
      var x = vergelijk(a, b, KOZ);
      if (x === 'neem') { neemOver(a, b, KOZ, p); tel.over++; }
      else if (x === 'samen') a.hist = samenH(a.hist, b.hist);
      else if (x === 'botsing') botsing('kozijn', { kid: id }, 'Kozijn ' + a.merk + ': merk of vorm is op beide toestellen veranderd.', a.merk + ' (' + a.vorm + ')', b.merk + ' (' + b.vorm + ')', b);
      Object.keys(b.velden).forEach(function (s) {
        var bv = b.velden[s], av = a.velden[s], y = vergelijk(av, bv, VELD_W);
        if (y === 'neem') { if (!av) { av = {}; a.velden[s] = av; } neemOver(av, bv, VELD_W, p); av.n = p.n; tel.over++; }
        else if (y === 'samen') av.hist = samenH(av.hist, bv.hist);
        else if (y === 'botsing') botsing('veld', { kid: id, veld: s }, 'Kozijn ' + a.merk + ', ' + opmLabel(s) + ': op beide toestellen ingevuld, met een andere waarde.', toon(av.w), toon(bv.w), bv);
      });
      Object.keys(b.onderdelen).forEach(function (s) {
        var bo = b.onderdelen[s], ao = a.onderdelen[s], y = vergelijk(ao, bo, OND);
        if (y === 'neem') { if (!ao) { ao = { id: s, gm: bo.gm || gm() }; a.onderdelen[s] = ao; } neemOver(ao, bo, OND, p); ao.n = p.n; tel.over++; }
        else if (y === 'samen') ao.hist = samenH(ao.hist, bo.hist);
        else if (y === 'botsing') botsing('onderdeel', { kid: id, oid: s }, 'Kozijn ' + a.merk + ': onderdeel ' + M.soortNaam(ao.soort) + ' is op beide toestellen veranderd.', ao.weg ? 'weggehaald' : M.soortNaam(ao.soort) + ' ' + toon(ao.positie) + (ao.vanaf ? ' vanaf ' + ao.vanaf : ''), bo.weg ? 'weggehaald' : M.soortNaam(bo.soort) + ' ' + toon(bo.positie) + (bo.vanaf ? ' vanaf ' + bo.vanaf : ''), bo);
      });
      Object.keys(b.fotos).forEach(function (s) {
        var bf = b.fotos[s], af = a.fotos[s];
        if (!af) { a.fotos[s] = bf; if (!bf.weg) tel.fotos++; ++p.n; }
        else if (bf.weg && !af.weg) { af.weg = true; af.wegT = bf.wegT || nuIso(); ++p.n; }
      });
      Object.keys(b.opmerkingen).forEach(function (s) { if (!a.opmerkingen[s]) { a.opmerkingen[s] = b.opmerkingen[s]; tel.opmerkingen++; ++p.n; } else if (b.opmerkingen[s].weg && !a.opmerkingen[s].weg) { a.opmerkingen[s].weg = true; ++p.n; } });   // 1.0: weg (kale opname) blijft weg
      if (b.bouwVan && !a.bouwVan) a.bouwVan = b.bouwVan;
      if (b.spraak) {   // 1.1 wens 49: de ingesproken teksten aanvullen per id (een tekst verandert nooit meer: geen botsing, nooit iets weg)
        var spVoor = Object.keys(a.spraak || {}).length;
        a.spraak = window.Spraak.samenvoegen(a.spraak, b.spraak);
        var spErbij = Object.keys(a.spraak).length - spVoor;
        if (spErbij > 0) { ++p.n; tel.spraak = (tel.spraak || 0) + spErbij; }
      }
      a.n = p.n;
    });
  }
  function zoekRegister(p, c) {
    var s = c.sleutels || {}, k = s.kid ? p.kozijnen[s.kid] : null;
    if (c.wat === 'project') return { reg: p.info, lijst: INFO, n: false };
    if (c.wat === 'tekening') return { reg: p.tekeningen[s.tid], lijst: TEK, n: false };
    if (!k) return null;
    if (c.wat === 'kozijn') return { reg: k, lijst: KOZ, n: true };
    if (c.wat === 'veld') { if (!k.velden[s.veld]) k.velden[s.veld] = { w: '', n: 0, hist: [] }; return { reg: k.velden[s.veld], lijst: VELD_W, n: true }; }
    if (c.wat === 'onderdeel') return k.onderdelen[s.oid] ? { reg: k.onderdelen[s.oid], lijst: OND, n: true } : null;
    return null;
  }
  /** Een botsing uit een bestand afhandelen: keuze 'hun' (de waarde uit het bestand) of 'mijn' (de waarde van dit toestel houden).
      Beide keren onthoudt het register dat het de versie van de ander gezien heeft: bij het volgende delen komt dezelfde botsing niet terug. */
  function kiesBotsing(c, keuze, rol) {
    var p = L.projecten[c.pid];
    if (!p) return Promise.reject(Fout('Dit project staat niet meer op dit toestel.'));
    var z = zoekRegister(p, c);
    if (!z || !z.reg) return Promise.reject(Fout('Dit onderdeel bestaat niet meer; de botsing vervalt.'));
    var a = z.reg, b = c.reg;
    if (keuze === 'hun') {
      z.lijst.forEach(function (k) { a[k] = kloon(b[k]); });
      a.hist = samenH(a.hist, b.hist); nieuweVersie(a);
      a.t = b.t; a.rol = b.rol; a.pc = b.pc;
      if (z.n) a.n = ++p.n;
      if (c.wat === 'kozijn' || c.sleutels.kid) { var k = p.kozijnen[c.sleutels.kid]; if (k) k.n = p.n; }
    } else {
      a.hist = samenH(a.hist, b.hist);
      if ((a.hist || []).indexOf(b.v) < 0) a.hist.push(b.v);
    }
    return bewaar(p);
  }

  /** Alles van dit toestel wissen: terug naar leeg (de keuze kantoor/bouw en licht/donker blijven). */
  function wisAlles() {
    return DB.leeg().then(function () { L.projecten = {}; L.instellingen = {}; M.zetZijdeRegel('een'); L.toestel = { id: rnd(6), naam: L.toestel ? L.toestel.naam : '' }; return DB.put('kv', 'toestel', L.toestel); });
  }
  function opslagGebruik() {
    if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate().catch(function () { return null; });
    return Promise.resolve(null);
  }

  // ------------------------------------------------------------------ de "server" voor de schermen: dezelfde paden als in de pc-versie
  function api(methode, pad, body) {
    var rol = L.rol;
    return Promise.resolve().then(function () {
      var q = pad.split('?'), pa = q[0], params = {};
      (q[1] || '').split('&').forEach(function (x) { if (!x) return; var i = x.indexOf('='); params[decodeURIComponent(x.substring(0, i))] = decodeURIComponent(x.substring(i + 1)); });
      if (methode === 'GET' && pa === '/api/stand') return standVoor(rol);
      if (methode === 'GET' && pa.indexOf('/api/project/') === 0) return projectVoor(rol, decodeURIComponent(pa.substring(13)));
      if (methode === 'GET' && pa.indexOf('/api/opname/') === 0) { var po = pa.substring(12).split('/'); return opnameVoor(rol, decodeURIComponent(po[0] || ''), decodeURIComponent(po[1] || '')); }   // 1.0
      if (methode !== 'POST') throw Fout('Onbekende vraag.', 404);
      if (pa === '/api/bestand') return bewaarBlob(body, 'jpg').then(function (n) { return { bestand: n }; });
      var f = {
        '/api/sync': sync, '/api/k/project': projectOpslaan, '/api/k/archief': projectArchief, '/api/k/tekeningnaam': tekeningNaam, '/api/k/tekeningweg': tekeningWeg,
        '/api/k/kozijn': kozijnMaken, '/api/k/merk': kozijnMerk, '/api/k/kopie': kozijnKopie, '/api/k/hermerk': kozijnHermerk, '/api/k/schaal': tekeningSchaal, '/api/k/vorm': kozijnVorm, '/api/k/kozijnweg': kozijnWeg, '/api/k/instellingen': zetInstellingen,
        '/api/k/vrijgeven': projectVrijgeven, '/api/k/koppel': koppelOpslaan, '/api/k/kaart': kaartOpslaan, '/api/k/fase': kozijnFase, '/api/afronden': inmetenAfronden, '/api/vervalt': kozijnVervalt,
        // 1.0: fases, opnames, kozijn toevoegen op de bouw (zonder plek, of met een plek)
        '/api/k/fasering': faseringOpslaan, '/api/k/fasevlakken': faseVlakken, '/api/lostekening': losTekening, '/api/kozijnplek': kozijnPlek,
        '/api/toestand': toestandTerug, '/api/k/spraak': spraakBewaar, '/api/opname/start': opnameStart, '/api/opname/opm': opnameOpm, '/api/opname/foto': opnameFoto, '/api/opname/klaar': opnameKlaar
      }[pa];
      if (pa === '/api/k/tekening') return tekeningInladen(rol, params.project, body, params.naam, params.gebruik);
      if (!f) throw Fout('Onbekende vraag.', 404);
      if (body && pa.indexOf('/api/opname/') === 0) delete body.tijd;   // de tijd van een opname is altijd nu (alleen het voorbeeld en de toets zetten hem zelf)
      return f(rol, body || {});
    }).then(function (j) { return pad.indexOf('/api/bestand') === 0 || methode === 'GET' ? kloon(j) : { uit: kloon(j) }; });
  }

  /** 0.6 (wens 17): het exportbestand van de opmeting: opmeting-<werknummer>.json (0.8: "opmeting": 2, met het blok model als er gekoppeld is) en dezelfde inhoud als CSV voor Excel. */
  function exportOpmeting(pid, rol) {
    var z = projectVoor(rol || KAN, pid);
    var o = O.exportObject(z, { versie: VERSIE, gemaakt: nuIso(), mm: afwijkingMm(), zijdeRegel: M.zijdeRegel(), compleet: compleet(), van: wie() });
    var json = JSON.stringify(o, null, 1), c = O.exportCsv(o);
    return { object: o, json: { naam: O.bestandsnaam(z.project.werknummer, 'json'), tekst: json, blob: new Blob([json], { type: 'application/json' }) },
      csv: { naam: O.bestandsnaam(z.project.werknummer, 'csv'), tekst: c, blob: new Blob([c], { type: 'text/csv;charset=utf-8' }) } };
  }

  window.Lokaal = {
    VERSIE: VERSIE, KAN: KAN, BOUW: BOUW, DB: DB, L: L,
    start: start, api: api, blob: blob, bewaarBlob: bewaarBlob, csv: csv, exporteer: exporteer, gedeeld: gedeeld, importeer: importeer, kiesBotsing: kiesBotsing, exportOpmeting: exportOpmeting,
    wisAlles: wisAlles, projectVanToestel: projectVanToestel, toestelNaam: toestelNaam, opslagGebruik: opslagGebruik,
    zetRol: function (r) { L.rol = r === BOUW ? BOUW : KAN; },
    vergelijk: vergelijk,
    // voor het voorbeeldproject en de toetsen: rechtstreeks met een rol
    intern: { projectOpslaan: projectOpslaan, tekeningInladen: tekeningInladen, kozijnMaken: kozijnMaken, kozijnVorm: kozijnVorm, kozijnKopie: kozijnKopie, kozijnHermerk: kozijnHermerk, tekeningSchaal: tekeningSchaal, sync: sync, zetInstellingen: zetInstellingen, standVoor: standVoor, projectVoor: projectVoor,
      projectVrijgeven: projectVrijgeven, inmetenAfronden: inmetenAfronden, kozijnVervalt: kozijnVervalt, kozijnWeg: kozijnWeg, kozijnMerk: kozijnMerk, koppelOpslaan: koppelOpslaan, kaartOpslaan: kaartOpslaan, tekeningNaam: tekeningNaam, kozijnFase: kozijnFase,
      faseringOpslaan: faseringOpslaan, faseVlakken: faseVlakken, losTekening: losTekening, kozijnPlek: kozijnPlek, opnameStart: opnameStart, opnameOpm: opnameOpm, opnameFoto: opnameFoto, opnameKlaar: opnameKlaar, opnameVoor: opnameVoor, lopende: lopende, toestandTerug: toestandTerug, spraakBewaar: spraakBewaar }
  };
})();
