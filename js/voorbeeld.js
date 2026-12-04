/* Inmeten 0.4 - het voorbeeldproject: verzonnen gegevens (werknummers 99101 en 99102, Voorbeeldstraat, Proefweg) en tekeningen die de app zelf tekent.
   Zoals de voorbeeldgegevens van de pc-versie 0.2; de achtergevel is hier een PNG (de online versie leest geen PDF). */
'use strict';
(function () {
  var KAN = 'KAN', BOUW = 'BOUW';

  // ------------------------------------------------------------------ verzonnen tekeningen
  function ent(s, paren) { for (var i = 0; i + 1 < paren.length; i += 2) s.push(String(paren[i]), String(paren[i + 1])); }
  function rh(s, laag, x1, y1, x2, y2) { ent(s, [0, 'LWPOLYLINE', 8, laag, 90, 4, 70, 1, 10, x1, 20, y1, 10, x2, 20, y1, 10, x2, 20, y2, 10, x1, 20, y2]); }
  function lijn(s, laag, x1, y1, x2, y2) { ent(s, [0, 'LINE', 8, laag, 10, x1, 20, y1, 11, x2, 21, y2]); }
  /** Een verzonnen voorgevel in mm: deur, ramen als polylijn, als vier lijnen en als blok, een boogkozijn en een dakraam. */
  function gevelDxf() {
    var s = [];
    ent(s, [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC']);
    ent(s, [0, 'SECTION', 2, 'BLOCKS']);
    ent(s, [0, 'BLOCK', 8, '0', 2, 'RAAM1214', 70, 0, 10, 0, 20, 0]);
    rh(s, 'KOZIJN', 0, 0, 1200, 1400); rh(s, 'KOZIJN', 60, 60, 1140, 1340); lijn(s, 'KOZIJN', 600, 60, 600, 1340);
    ent(s, [0, 'ENDBLK', 8, '0']);
    ent(s, [0, 'ENDSEC']);
    ent(s, [0, 'SECTION', 2, 'ENTITIES']);
    ent(s, [0, 'LWPOLYLINE', 8, 'GEVEL', 90, 5, 70, 1, 10, 0, 20, 0, 10, 9000, 20, 0, 10, 9000, 20, 6500, 10, 4500, 20, 9000, 10, 0, 20, 6500]);
    lijn(s, 'MAAIVELD', -500, 0, 9500, 0);
    lijn(s, 'GEVEL', 0, 3300, 9000, 3300);
    rh(s, 'KOZIJN', 800, 0, 1800, 2300); rh(s, 'KOZIJN', 860, 60, 1740, 2240);                 // deur
    rh(s, 'KOZIJN', 2600, 900, 5000, 2400); lijn(s, 'KOZIJN', 3800, 900, 3800, 2400);           // raam met tussenstijl
    lijn(s, 'KOZIJN', 6000, 900, 7200, 900); lijn(s, 'KOZIJN', 7200, 900, 7200, 2400);           // raam van vier losse lijnen
    lijn(s, 'KOZIJN', 7200, 2400, 6000, 2400); lijn(s, 'KOZIJN', 6000, 2400, 6000, 900);
    [800, 2600, 4400].forEach(function (x) { ent(s, [0, 'INSERT', 8, 'KOZIJN', 2, 'RAAM1214', 10, x, 20, 3700, 41, 1, 42, 1, 50, 0]); });
    ent(s, [0, 'LWPOLYLINE', 8, 'KOZIJN', 90, 4, 70, 1, 10, 6400, 20, 3700, 10, 7600, 20, 3700, 10, 7600, 20, 4800, 42, 0.4167, 10, 6400, 20, 4800]);   // boogkozijn
    rh(s, 'KOZIJN', 4000, 7000, 5000, 7800);                                                    // dakraam
    ent(s, [0, 'TEXT', 8, 'TEKST', 10, 0, 20, -700, 40, 250, 1, 'VOORGEVEL - verzonnen voorbeeld']);
    ent(s, [0, 'TEXT', 8, 'TEKST', 10, 9200, 20, 1500, 40, 180, 1, 'begane grond']);
    ent(s, [0, 'TEXT', 8, 'TEKST', 10, 9200, 20, 4500, 40, 180, 1, 'verdieping']);
    ent(s, [0, 'ENDSEC', 0, 'EOF']);
    return s.join('\r\n') + '\r\n';
  }
  function canvasBlob(c, type, q) {
    return new Promise(function (klaar, mis) { c.toBlob(function (b) { if (b) klaar(b); else mis(new Error('Tekenen lukt niet in deze browser.')); }, type, q); });
  }
  // 0.8: het gebouwtje: de plattegrond is 1700 x 950 px = 9000 mm breed; de erker links steekt 110 px uit
  var PLAT_MM = 9000 / 1700;
  var ERKER = [[150, 450], [40, 520], [40, 780], [150, 850]];
  /** De koppellijn van de linkerzijgevel: van noord (links, gezien van buiten) naar zuid, over de erker. */
  var ZIJ_LIJN = [[150, 150]].concat(ERKER, [[150, 1100]]);
  function zijLengte() { var L = 0; for (var i = 1; i < ZIJ_LIJN.length; i++) L += Math.hypot(ZIJ_LIJN[i][0] - ZIJ_LIJN[i - 1][0], ZIJ_LIJN[i][1] - ZIJ_LIJN[i - 1][1]) * PLAT_MM; return L; }
  /** Een verzonnen zijgevel als uitslag (DXF in mm): de muur met de erker uitgeslagen, met de knikken als lijn, kozijnen in de erker en op de verdieping. */
  function zijgevelDxf() {
    var s = [], B = Math.round(zijLengte()), kn = [], c = 0;
    for (var i = 1; i < ZIJ_LIJN.length - 1; i++) { c += Math.hypot(ZIJ_LIJN[i][0] - ZIJ_LIJN[i - 1][0], ZIJ_LIJN[i][1] - ZIJ_LIJN[i - 1][1]) * PLAT_MM; kn.push(Math.round(c)); }
    ent(s, [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC']);
    ent(s, [0, 'SECTION', 2, 'ENTITIES']);
    ent(s, [0, 'LWPOLYLINE', 8, 'GEVEL', 90, 4, 70, 1, 10, 0, 20, 0, 10, B, 20, 0, 10, B, 20, 6500, 10, 0, 20, 6500]);
    lijn(s, 'MAAIVELD', -300, 0, B + 300, 0);
    lijn(s, 'GEVEL', kn[0], 3300, B, 3300);
    lijn(s, 'GEVEL', kn[0], 3000, kn[3], 3000);                                                   // dak van de erker
    kn.forEach(function (x) { lijn(s, 'KNIK', x, 0, x, 3000); });                                  // de knikken van de erker
    ZIJ_KOZ.forEach(function (r) { rh(s, 'KOZIJN', r[0], r[1], r[2], r[3]); });
    ent(s, [0, 'TEXT', 8, 'TEKST', 10, 0, 20, -700, 40, 250, 1, 'ZIJGEVEL LINKS (uitslag) - verzonnen voorbeeld']);
    ent(s, [0, 'ENDSEC', 0, 'EOF']);
    return s.join('\r\n') + '\r\n';
  }
  // de kozijnen van de zijgevel in mm (x1, y1, x2, y2): Z1 links in de erker (schuin stuk), Z2 midden, Z3 rechts (schuin stuk), Z4 op de verdieping
  var ZIJ_KOZ = [[1700, 900, 2170, 2400], [2500, 900, 3430, 2400], [3765, 900, 4235, 2400], [400, 3700, 1300, 4900]];
  /** Van mm in de DXF naar de tekening (y omlaag, vanaf linksboven): de DXF loopt van x = -300 en tot y = 6500. */
  function zijTek(x, y) { return [x + 300, 6500 - y]; }
  /** Een verzonnen plattegrond als PNG (zoals een scan of een plaatje). */
  function plattegrondPng() {
    var c = document.createElement('canvas'); c.width = 2000; c.height = 1300;
    var g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 2000, 1300);
    g.strokeStyle = '#000'; g.lineWidth = 14;
    g.strokeRect(150, 150, 1700, 950);
    g.beginPath(); g.moveTo(900, 150); g.lineTo(900, 1100); g.moveTo(900, 650); g.lineTo(1850, 650); g.stroke();
    // 0.8: een erker aan de linkerkant (drie schuine/rechte stukken), de muur daar open
    g.fillStyle = '#fff'; g.fillRect(140, 457, 20, 386);
    g.lineWidth = 14; g.beginPath(); ERKER.forEach(function (q, i) { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.stroke();
    [[34, 590, 12, 140]].forEach(function (r) { g.fillStyle = '#fff'; g.fillRect(r[0] - 4, r[1], r[2] + 8, r[3]); g.lineWidth = 3; g.strokeRect(r[0], r[1], r[2], r[3]); });
    [[330, 140, 360, 22], [1150, 140, 300, 22], [1840, 760, 22, 240], [450, 1090, 260, 22], [1300, 1090, 300, 22]].forEach(function (r) {
      g.fillStyle = '#fff'; g.fillRect(r[0], r[1] - 4, r[2], r[3] + 8);
      g.lineWidth = 3; g.strokeRect(r[0], r[1], r[2], r[3]);
    });
    g.fillStyle = '#000'; g.font = '37px Arial, sans-serif'; g.textBaseline = 'top';
    g.fillText('woonkamer', 400, 600); g.fillText('keuken', 1250, 380); g.fillText('slaapkamer', 1220, 850);
    g.fillText('PLATTEGROND BEGANE GROND - verzonnen voorbeeld', 150, 1180);
    return canvasBlob(c, 'image/png');
  }
  /** 0.9: de plattegrond van de verdieping (zelfde opzet van het blad als de begane grond), met een binnenwand en een binnendeur. */
  function verdiepingPng() {
    var c = document.createElement('canvas'); c.width = 2000; c.height = 1300;
    var g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 2000, 1300);
    g.strokeStyle = '#000'; g.lineWidth = 14;
    g.strokeRect(150, 150, 1700, 950);
    g.lineWidth = 10; g.beginPath(); g.moveTo(1000, 150); g.lineTo(1000, 1100); g.moveTo(150, 650); g.lineTo(1000, 650); g.stroke();
    [[989, 300, 22, 160]].forEach(function (r) { g.fillStyle = '#fff'; g.fillRect(r[0] - 4, r[1], r[2] + 8, r[3]); g.lineWidth = 3; g.strokeRect(r[0], r[1], r[2], r[3]); });
    [[330, 140, 360, 22], [1150, 140, 300, 22], [450, 1090, 260, 22], [1300, 1090, 300, 22]].forEach(function (r) { g.fillStyle = '#fff'; g.fillRect(r[0], r[1] - 4, r[2], r[3] + 8); g.lineWidth = 3; g.strokeRect(r[0], r[1], r[2], r[3]); });
    g.fillStyle = '#000'; g.font = '37px Arial, sans-serif'; g.textBaseline = 'top';
    g.fillText('slaapkamer 1', 380, 350); g.fillText('slaapkamer 2', 380, 850); g.fillText('badkamer', 1300, 600);
    g.fillText('PLATTEGROND 1E VERDIEPING - verzonnen voorbeeld', 150, 1180);
    return canvasBlob(c, 'image/png');
  }
  /** Een verzonnen achtergevel als PNG (in de pc-versie een PDF): 842 x 595 punten, 2 x zo groot getekend. */
  var ACHTER_S = 2;
  function achtergevelPng() {
    var s = ACHTER_S, c = document.createElement('canvas'); c.width = 842 * s; c.height = 595 * s;
    var g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#000'; g.lineWidth = 1.5 * s;
    [[60, 80, 720, 420], [120, 120, 90, 160], [260, 180, 180, 110], [500, 180, 90, 110], [640, 180, 90, 110], [260, 340, 180, 110], [500, 340, 230, 110]].forEach(function (r) {
      g.strokeRect(r[0] * s, (595 - r[1] - r[3]) * s, r[2] * s, r[3] * s);
    });
    g.fillStyle = '#000'; g.font = (16 * s) + 'px Arial, sans-serif';
    g.fillText('ACHTERGEVEL - verzonnen voorbeeld', 60 * s, (595 - 40) * s);
    return canvasBlob(c, 'image/png');
  }
  /** Een verzonnen "foto": een getekend kozijn in een muur (geen echte foto). */
  function fotoJpg(soort, kleur) {
    var c = document.createElement('canvas'); c.width = 1200; c.height = 900;
    var g = c.getContext('2d');
    var lg = g.createLinearGradient(0, 0, 1200, 900);
    lg.addColorStop(0, 'rgb(' + kleur.join(',') + ')'); lg.addColorStop(1, 'rgb(' + kleur.map(function (x) { return Math.round(x / 2); }).join(',') + ')');
    g.fillStyle = lg; g.fillRect(0, 0, 1200, 900);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
    for (var y = 0; y < 900; y += 45) { g.beginPath(); g.moveTo(0, y); g.lineTo(1200, y); for (var x = (y / 45) % 2 * 100; x < 1200; x += 200) { g.moveTo(x, y); g.lineTo(x, y + 45); } g.stroke(); }
    g.fillStyle = 'rgb(240,240,235)'; g.fillRect(300, 150, 600, 620);
    g.fillStyle = 'rgb(150,190,215)'; g.fillRect(345, 195, 510, 530);
    g.fillStyle = 'rgb(240,240,235)'; g.fillRect(585, 195, 30, 530);
    g.fillStyle = '#fff'; g.font = 'bold 45px Arial, sans-serif';
    g.fillText('voorbeeldfoto ' + soort + ' (verzonnen)', 40, 870);
    return canvasBlob(c, 'image/jpeg', 0.8);
  }

  // ------------------------------------------------------------------ vullen
  var teller = 0;
  function V(kozijn, veld, waarde) { teller++; return { wid: 'vb-veld-' + ('000' + teller).slice(-4), soort: 'veld', kozijn: kozijn, veld: veld, waarde: waarde, basis: 0 }; }
  function sync(rol, lijst) {
    return Lokaal.intern.sync(rol, { wijzigingen: lijst }).then(function (r) {
      r.resultaten.forEach(function (x) { if (x.status !== 'ok') throw new Error('Voorbeeld: ' + x.status + ' ' + (x.tekst || '')); });
    });
  }
  function rhPts(x1, y1, x2, y2) { return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]; }

  /** Zet het voorbeeldproject op dit toestel. Geeft het id van project 99101. */
  function laad() {
    var I = Lokaal.intern, p1, tGevel, tPlat, tAchter, kz = [], kp1, kp3, ka = [];
    teller = 0;
    var al = I.standVoor(KAN).projecten.filter(function (p) { return p.werknummer === '99101' || p.werknummer === '99102'; });
    if (al.length) return Promise.reject(new Error('Het voorbeeldproject staat al op dit toestel (99101). Verwijder het eerst (project openen > Van dit toestel) of kies Alles wissen onder Instellingen.'));
    return I.projectOpslaan(KAN, { werknummer: '99101', adres: 'Voorbeeldstraat 12, 9999 AA Voorbeeldstad', omschrijving: 'Renovatie: alle kozijnen voorgevel en achtergevel vervangen (verzonnen voorbeeld).' }).then(function (j) {
      p1 = j.id;
      return I.projectOpslaan(KAN, { werknummer: '99102', adres: 'Proefweg 3, 9999 ZZ Nergenshuizen', omschrijving: 'Nog geen tekeningen (verzonnen voorbeeld).' });
    }).then(function () {
      return I.tekeningInladen(KAN, p1, new Blob([gevelDxf()], { type: 'application/dxf' }), 'Voorgevel.dxf');
    }).then(function (u) {
      tGevel = u.ids[0];
      return plattegrondPng().then(function (b) { return I.tekeningInladen(KAN, p1, b, 'Plattegrond begane grond.png', 'plattegrond'); });
    }).then(function (u) {
      tPlat = u.ids[0];
      return achtergevelPng().then(function (b) { return I.tekeningInladen(KAN, p1, b, 'Achtergevel.png'); });
    }).then(function (u) {
      tAchter = u.ids[0];
      // kantoor klikt alle voorstellen aan (onderste rij eerst, van links naar rechts), en tekent er zelf een paar op de plattegrond en de achtergevel
      var t = I.projectVoor(KAN, p1).tekeningen.filter(function (x) { return x.id === tGevel; })[0];
      var vs = t.voorstellen.slice().sort(function (a, b) {
        var ya = Math.floor(Math.max.apply(null, a.pts.map(function (q) { return q[1]; })) / 1000), yb = Math.floor(Math.max.apply(null, b.pts.map(function (q) { return q[1]; })) / 1000);
        return (yb - ya) || (Math.min.apply(null, a.pts.map(function (q) { return q[0]; })) - Math.min.apply(null, b.pts.map(function (q) { return q[0]; })));
      });
      var keten = Promise.resolve();
      vs.forEach(function (v) { keten = keten.then(function () { return I.kozijnMaken(KAN, { tekening: tGevel, vorm: v.vorm, pts: v.pts }).then(function (j) { kz.push(j.id); }); }); });
      return keten;
    }).then(function () {
      return I.kozijnMaken(KAN, { tekening: tPlat, merk: 'P1', vorm: 'rechthoek', pts: rhPts(330, 140, 690, 162) });
    }).then(function (j) {
      kp1 = j.id;
      return I.kozijnMaken(KAN, { tekening: tPlat, merk: 'P2', vorm: 'rechthoek', pts: rhPts(1150, 140, 1450, 162) });
    }).then(function () {
      return I.kozijnMaken(KAN, { tekening: tPlat, merk: 'P3', vorm: 'rechthoek', pts: rhPts(1840, 760, 1862, 1000) });   // 0.7: langs een staande muur (buitenzijde rechts)
    }).then(function (j) {
      kp3 = j.id;
      var s = ACHTER_S;
      function pr(x, y, w, h) { return rhPts(x * s, (595 - y - h) * s, (x + w) * s, (595 - y) * s); }
      return I.kozijnMaken(KAN, { tekening: tAchter, merk: 'A1', vorm: 'rechthoek', pts: pr(120, 120, 90, 160) })
        .then(function (j) { ka.push(j.id); return I.kozijnMaken(KAN, { tekening: tAchter, merk: 'A2', vorm: 'rechthoek', pts: pr(260, 180, 180, 110) }); })
        .then(function (j) { ka.push(j.id); return I.kozijnMaken(KAN, { tekening: tAchter, merk: 'A3', vorm: 'veelhoek', pts: [[500 * s, (595 - 450) * s], [730 * s, (595 - 410) * s], [730 * s, (595 - 340) * s], [500 * s, (595 - 340) * s]] }); })
        .then(function (j) { ka.push(j.id); });
    }).then(function () {
      return koppel08(I, p1, tGevel, tPlat, tAchter);
    }).then(function () {
      // de bouw meet in: K01 compleet, K02 en K03 deels, het boogkozijn deels, de rest nog niets
      var k1 = kz[0], k2 = kz[1], k3 = kz[2], to1 = 'vb-o-000001';
      return sync(BOUW, [V(k1, 'b_boven', '1012'), V(k1, 'b_midden', '1010'), V(k1, 'b_onder', '1014'), V(k1, 'h_links', '2318'), V(k1, 'h_midden', '2320'), V(k1, 'h_rechts', '2316'),
        V(k1, 'diag_1', '2531'), V(k1, 'diag_2', '2534'), V(k1, 'materiaal', 'hout'), V(k1, 'profiel_b', '67'), V(k1, 'profiel_d', '114'), V(k1, 'sponning', '17'), V(k1, 'aanslag', '20'),
        V(k1, 'dagkant_binnen', '160'), V(k1, 'dagkant_buiten', '105'), V(k1, 'onder_soort', 'vloer'), V(k1, 'vensterbank', 'geen'), V(k1, 'waterslag', 'geen'),
        { wid: 'vb-ond-0001', soort: 'onderdeel', kozijn: k1, oid: to1, onderdeel: 'TO', positie: '2050', vanaf: 'onder', opm: 'bovenlicht met glas' },
        { wid: 'vb-ond-0002', soort: 'onderdeel', kozijn: k1, oid: 'vb-o-000002', onderdeel: 'Ventilatierooster', positie: '2150', vanaf: 'onder', opm: 'in het bovenlicht' }])
        .then(function () {
          return sync(BOUW, [V(k1, 'k.bi.links.O.' + to1, '2050'), V(k1, 'k.bi.links.' + to1 + '.B', '268'), V(k1, 'k.bi.rechts.O.' + to1, '2049'), V(k1, 'k.bi.rechts.' + to1 + '.B', '267'),
            V(k1, 'bu_b_boven', '1052'), V(k1, 'bu_b_onder', '1054'), V(k1, 'bu_h_links', '2338'), V(k1, 'bu_h_rechts', '2336'), V(k1, 'bu_b_midden', '1051'), V(k1, 'bu_h_midden', '2339'),
            V(k1, 'k.bu.links.O.' + to1, '2060'), V(k1, 'k.bu.links.' + to1 + '.B', '278'), V(k1, 'k.bu.rechts.O.' + to1, '2059'), V(k1, 'k.bu.rechts.' + to1 + '.B', '277'),
            V(k1, 'o.vb-o-000002.h', '60')]);
        })
        .then(function () { return Promise.all([fotoJpg('buiten', [150, 100, 80]), fotoJpg('binnen', [200, 195, 185]), fotoJpg('detail', [120, 120, 130])]); })
        .then(function (b) { return Promise.all(b.map(function (x) { return Lokaal.bewaarBlob(x, 'jpg'); })); })
        .then(function (f) {
          return sync(BOUW, [{ wid: 'vb-foto-0001', soort: 'foto', kozijn: k1, fid: 'vb-f-000001', bestand: f[0], fotosoort: 'buiten', notitie: 'bestaande deur, verf bladdert' },
            { wid: 'vb-foto-0002', soort: 'foto', kozijn: k1, fid: 'vb-f-000002', bestand: f[1], fotosoort: 'binnen', notitie: '' },
            { wid: 'vb-opm-0001', soort: 'opmerking', kozijn: k1, mid: 'vb-m-000001', tekst: 'Dorpel is aan de linkerkant rot. Steiger niet nodig.' },
            V(k2, 'b_boven', '2405'), V(k2, 'b_midden', '2402'), V(k2, 'b_onder', '2408'), V(k2, 'h_links', '1502'), V(k2, 'materiaal', 'hout'),
            { wid: 'vb-ond-0003', soort: 'onderdeel', kozijn: k2, oid: 'vb-o-000003', onderdeel: 'TS', positie: '1200', vanaf: 'links', opm: '' },
            { wid: 'vb-opm-0002', soort: 'opmerking', kozijn: k2, mid: 'vb-m-000002', tekst: 'Hoogte midden en rechts nog meten: gordijn zat ervoor.' },
            { wid: 'vb-ond-0004', soort: 'onderdeel', kozijn: k2, oid: 'vb-o-000004', onderdeel: 'TO', positie: '1150', vanaf: 'onder', opm: 'bovenlicht' },
            V(k2, 'k.bi.boven.L.vb-o-000003', '1200'), V(k2, 'k.bi.boven.vb-o-000003.R', '1203'), V(k2, 'k.bi.onder.L.vb-o-000003', '1201'), V(k2, 'k.bi.onder.vb-o-000003.R', '1199'),
            V(k2, 'k.bi.links.O.vb-o-000004', '1150'), V(k2, 'bu_b_boven', '2445'),
            { wid: 'vb-foto-0003', soort: 'foto', kozijn: k3, fid: 'vb-f-000003', bestand: f[2], fotosoort: 'detail', notitie: 'aansluiting op het metselwerk' }]);
        })
        .then(function () {
          var p = Lokaal.L.projecten[p1], k7 = kz.filter(function (x) { return p.kozijnen[x].vorm === 'veelhoek'; })[0];
          if (!k7) return;
          return sync(BOUW, [{ wid: 'vb-ond-0005', soort: 'onderdeel', kozijn: k7, oid: 'vb-o-000005', onderdeel: 'Ronding/boog', positie: '', vanaf: '', opm: 'segmentboog' },
            V(k7, 'b_boven', '1205'), V(k7, 'h_links', '1102'), V(k7, 'o.vb-o-000005.pijl', '248'), V(k7, 'materiaal', 'hout')]);
        })
        .then(function () { return sync(KAN, [V(kp1, 'materiaal', 'kunststof'), { wid: 'vb-opm-0003', soort: 'opmerking', kozijn: kp1, mid: 'vb-m-000003', tekst: 'Kantoor: klant wil hier een draaikiepraam.' }]); });
    }).then(function () { return keten06(I, p1, tGevel, kz, ka, kp3); }).then(function () { return p1; });
  }
  /** 0.8: het gebouwtje koppelen. De plattegrond krijgt een schaal (9000 mm breed), de zijgevel (uitslag met de erker) komt erbij.
      Koppelnummer 1 = voorgevel (onderkant van de plattegrond), 2 = zijgevel links met de erker (knikken), 3 = achtergevel (bovenkant, zonder eigen schaal:
      die krijgt zijn schaal uit de koppeling). Het nulpunt is het eerste punt van de eerste lijn: linksvoor. */
  function koppel08(I, p1, tGevel, tPlat, tAchter) {
    var tZij, s = ACHTER_S;
    return I.tekeningInladen(KAN, p1, new Blob([zijgevelDxf()], { type: 'application/dxf' }), 'Zijgevel links.dxf').then(function (u) {
      tZij = u.ids[0];
      var keten = Promise.resolve();
      ZIJ_KOZ.forEach(function (r, i) {
        keten = keten.then(function () { var a = zijTek(r[0], r[3]), b = zijTek(r[2], r[1]); return I.kozijnMaken(KAN, { tekening: tZij, merk: 'Z' + (i + 1), vorm: 'rechthoek', pts: rhPts(a[0], a[1], b[0], b[1]) }); });
      });
      return keten;
    }).then(function () { return I.tekeningSchaal(KAN, { id: tPlat, x: PLAT_MM, y: PLAT_MM }); })
      .then(function () { return I.tekeningSchaal(KAN, { id: tZij, x: 1, y: 1 }); })
      .then(function () { return I.koppelOpslaan(KAN, { id: tPlat, lijnen: [{ nr: '1', punten: [[150, 1100], [1850, 1100]] }, { nr: '2', punten: ZIJ_LIJN }, { nr: '3', punten: [[1850, 150], [150, 150]] }] }); })
      .then(function () { return I.koppelOpslaan(KAN, { id: tGevel, nr: '1', lijnen: [{ nr: '1', p1: [500, 9000], p2: [9500, 9000], hoogte: 0 }] }); })
      .then(function () { var a = zijTek(0, 0), b = zijTek(Math.round(zijLengte()), 0); return I.koppelOpslaan(KAN, { id: tZij, nr: '2', lijnen: [{ nr: '2', p1: a, p2: b, hoogte: 0 }] }); })
      .then(function () { return I.koppelOpslaan(KAN, { id: tAchter, nr: '3', lijnen: [{ nr: '3', p1: [60 * s, (595 - 80) * s], p2: [780 * s, (595 - 80) * s], hoogte: 0 }] }); })
      .then(function () { return lagen09(I, p1, tPlat); });
  }
  /** 0.9: twee lagen. De begane grond (peil 0) en de verdieping (peil 3000) op een eigen blad met dezelfde opzet; op de verdieping een binnendeur B1. */
  function lagen09(I, p1, tPlat) {
    var tVer;
    return I.koppelOpslaan(KAN, { id: tPlat, laag: { naam: 'begane grond', peil: 0 } })
      // 1.2.3 (wens 82): de plattegrond op de kaart, met verzonnen coordinaten (een plek in het water, geen adres): linksvoor en rechtsvoor (9 m), 20 graden gedraaid
      .then(function () { return I.kaartOpslaan(KAN, { id: tPlat, punten: [{ u: 400, v: 1100, lat: 52.6499959, lon: 5.4000184 }, { u: 1850, v: 1100, lat: 52.6499723, lon: 5.4001254 }] }); })
      .then(function () { return verdiepingPng(); })
      .then(function (b) { return I.tekeningInladen(KAN, p1, b, 'Plattegrond verdieping.png', 'plattegrond'); })
      .then(function (u) { tVer = u.ids[0]; return I.tekeningSchaal(KAN, { id: tVer, x: PLAT_MM, y: PLAT_MM }); })
      .then(function () { return I.koppelOpslaan(KAN, { id: tVer, laag: { naam: '1e verdieping', peil: 3000 } }); })
      .then(function () { return I.kozijnMaken(KAN, { tekening: tVer, merk: 'B1', vorm: 'rechthoek', pts: rhPts(989, 300, 1011, 460) }); });
  }
  /** 0.6 (wens 16-18): kantoor schaalt de voorgevel, bereidt de achtergevel voor en geeft vrij; daarna meet de bouw in met een paar afwijkingen:
      A1 een TS erbij en een andere vulling, A2 een sprong in de onderzijde (Stretch deel), A3 vervalt, een nieuw kozijn op de voorgevel,
      en de deur (K01) is gemeten 54 mm breder dan de tekening. 1.0: dag 1 is een vaste opname (01-12); dag 2 (03-12) loopt nog: K02 verder gemeten, een algemene opmerking en het nieuwe zolderraam. */
  function keten06(I, p1, tGevel, kz, ka, p3) {
    var a1 = ka[0], a2 = ka[1], a3 = ka[2], ts2 = 'vb-o-000010', vul1 = 'vb-o-000011';
    function n(kid, oid) { return Lokaal.L.projecten[p1].kozijnen[kid].onderdelen[oid].n; }
    return I.tekeningSchaal(KAN, { id: tGevel, x: 1, y: 1 }).then(function () {   // de DXF is in mm: 1 eenheid = 1 mm
      return sync(KAN, [{ wid: 'vb-ond-0010', soort: 'onderdeel', kozijn: a2, oid: ts2, onderdeel: 'TS', positie: '', vanaf: 'links', opm: '', f: 0.5, begin: '', eind: '', tek: true, basis: 0 },
        { wid: 'vb-ond-0011', soort: 'onderdeel', kozijn: a1, oid: vul1, onderdeel: 'Vulling', positie: '', vanaf: '', opm: '', vx: 0.5, vy: 0.5, vulling: 'Vast glas', tek: true, basis: 0 },
        // 0.7: A2 rechts een kruisroede (1 staand, 1 liggend), A1 een rooster boven in het glas; P3 (staande muur) een TS en een draaiend deel
        { wid: 'vb-ond-0020', soort: 'onderdeel', kozijn: a2, oid: 'vb-o-000020', onderdeel: 'Roeden', positie: '', vanaf: '', opm: '', vx: 0.75, vy: 0.5, staand: 1, liggend: 1, roedesoort: 'plakroede', tek: true, basis: 0 },
        { wid: 'vb-ond-0021', soort: 'onderdeel', kozijn: a1, oid: 'vb-o-000021', onderdeel: 'Ventilatierooster', positie: '', vanaf: '', opm: 'zelfregelend', vx: 0.5, vy: 0.5, plek: 'glas', tek: true, basis: 0 }].concat(p3 ? [
        { wid: 'vb-ond-0022', soort: 'onderdeel', kozijn: p3, oid: 'vb-o-000022', onderdeel: 'TS', positie: '', vanaf: 'links', opm: '', f: 0.5, begin: '', eind: '', tek: true, basis: 0 },
        { wid: 'vb-ond-0023', soort: 'onderdeel', kozijn: p3, oid: 'vb-o-000023', onderdeel: 'Vulling', positie: '', vanaf: '', opm: '', vx: 0.25, vy: 0.5, vulling: 'Draaiend links', tek: true, basis: 0 }] : []));
    }).then(function () {
      return fases10(I, p1, tGevel, kz);
    }).then(function () {
      return I.projectVrijgeven(KAN, { id: p1 });
    }).then(function () {
      // de bouw: A1 een tussenstijl erbij (gemeten) en de vulling is draai-kiep; A3 is dichtgemetseld
      return sync(BOUW, [{ wid: 'vb-ond-0012', soort: 'onderdeel', kozijn: a1, oid: 'vb-o-000012', onderdeel: 'TS', positie: '820', vanaf: 'links', opm: 'stond niet op de tekening', basis: 0 },
        { wid: 'vb-ond-0024', soort: 'onderdeel', kozijn: a2, oid: 'vb-o-000024', onderdeel: 'Roeden', positie: '', vanaf: '', opm: 'ook links roeden', vx: 0.25, vy: 0.5, staand: 2, liggend: 0, roedesoort: 'plakroede', basis: 0 },
        { wid: 'vb-ond-0013', soort: 'onderdeel', kozijn: a1, oid: vul1, onderdeel: 'Vulling', positie: '', vanaf: '', opm: '', vulling: 'Draai-kiep links', basis: n(a1, vul1) },
        V(a1, 'b_boven', '1745'), V(a1, 'h_links', '3080'), V(a1, 'materiaal', 'hout')]);
    }).then(function () {
      return I.kozijnVervalt(BOUW, { id: a3, aan: true, opm: 'dichtgemetseld' });
    }).then(function () {
      // A2: het deel links van de tussenstijl zit hoger (borstwering), met Stretch deel
      var k = Lokaal.L.projecten[p1].kozijnen[a2], r = Vorm.kader(k.pts), xm = (r[0] + r[2]) / 2, hoog = (r[3] - r[1]) * 0.27;
      return I.kozijnVorm(BOUW, { id: a2, geo: { soort: 'hoeken', hoeken: [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [xm, r[3]], [xm, r[3] - hoog], [r[0], r[3] - hoog]], bogen: {} } });
    }).then(function () {
      // 1.0: dag 1 rondt de bouw af (een vaste opname van 01-12), dag 2 (03-12) gaat verder op dag 1 en loopt nog
      return I.opnameKlaar(BOUW, { id: p1, tijd: '2026-12-01T16:30:00' });
    }).then(function (j) {
      return I.opnameStart(BOUW, { id: p1, soort: 'verder', van: j.id, tijd: '2026-12-03T07:45:00' });
    }).then(function () {
      return I.opnameOpm(BOUW, { id: p1, tekst: 'Steiger aan de achterzijde staat er tot vrijdag. De zolder alleen via het dakluik (verzonnen voorbeeld).' });
    }).then(function () {
      return sync(BOUW, [V(kz[1], 'h_midden', '1504'), V(kz[1], 'h_rechts', '1501')]);
    }).then(function () {
      // dag 2: een kozijn dat niet op de tekening stond (Kozijn toevoegen op de bouw): op zolder, rechts van het dakraam
      var p = Lokaal.L.projecten[p1], ref = p.kozijnen[kz[kz.length - 1]], r = Vorm.kader(ref.pts), b = r[2] - r[0], x1 = r[2] + b * 0.3, y1 = r[1] + (r[3] - r[1]) * 0.1, y2 = r[3] - (r[3] - r[1]) * 0.15;
      return I.kozijnMaken(BOUW, { tekening: tGevel, geo: { soort: 'hoeken', hoeken: [[x1, y1], [x1 + b * 0.9, y1], [x1 + b * 0.9, y2], [x1, y2]], bogen: {} } });
    }).then(function (j) {
      return sync(BOUW, [{ wid: 'vb-ond-0014', soort: 'onderdeel', kozijn: j.id, oid: 'vb-o-000014', onderdeel: 'Vulling', positie: '', vanaf: '', opm: '', vx: 0.5, vy: 0.5, vulling: 'Draaiend rechts', tek: true, basis: 0 },
        V(j.id, 'b_boven', '905'), V(j.id, 'b_onder', '903'), V(j.id, 'h_links', '1272'), V(j.id, 'h_rechts', '1275'), V(j.id, 'materiaal', 'kunststof'),
        { wid: 'vb-opm-0014', soort: 'opmerking', kozijn: j.id, mid: 'vb-m-000014', tekst: 'Stond niet op de tekening: klein zolderraam naast het dakraam.' }]);
    });
  }

  /** 1.0 (wens 32): twee fases. Fase 1 (blauw) = de linkerhelft van de voorgevel, fase 2 (paars) = de hele achtergevel; de rest heeft nog geen fase. */
  function fases10(I, p1, tGevel) {
    var p = Lokaal.L.projecten[p1], tA = Object.keys(p.tekeningen).map(function (x) { return p.tekeningen[x]; }).filter(function (t) { return t.naam === 'Achtergevel'; })[0], tg = p.tekeningen[tGevel];
    return I.faseringOpslaan(KAN, { id: p1, fasen: [{ id: 'Fvb00000001', naam: 'Fase 1', kleur: '#2f6fd0' }, { id: 'Fvb00000002', naam: 'Fase 2', kleur: '#8e44ad' }] })
      .then(function () { return I.faseVlakken(KAN, { id: tGevel, vlakken: [{ id: 'Vvb00000001', fase: 'Fvb00000001', punten: [[0, 0], [tg.w * 0.5, 0], [tg.w * 0.5, tg.h], [0, tg.h]] }] }); })
      .then(function () { return tA ? I.faseVlakken(KAN, { id: tA.id, vlakken: [{ id: 'Vvb00000002', fase: 'Fvb00000002', punten: [[tA.w * 0.05, tA.h * 0.05], [tA.w * 0.95, tA.h * 0.05], [tA.w * 0.95, tA.h * 0.95], [tA.w * 0.05, tA.h * 0.95]] }] }) : null; });
  }

  window.Voorbeeld = { laad: laad, gevelDxf: gevelDxf, zijgevelDxf: zijgevelDxf };
})();
