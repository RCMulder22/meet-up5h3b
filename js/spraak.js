/* Inmeten - wens 49: maten en vakken inspreken (module 0.1, los van de schermen).
   1. Spraak naar tekst: de spraakherkenning van de browser (taal nl-NL, doorlopend, met tussenresultaten). Is die er niet, of mag de
      microfoon niet, dan werkt alles via het tekstvak (typen, of de dicteertoets van het toetsenbord). Geen server, geen sleutel.
   2. Tekst naar voorstel: vaste regels, geen AI, werkt zonder internet zodra er tekst is: Spraak.ontleed(tekst, kozijn, opties).
   3. Voorstel tonen, dan pas invullen: Spraak.paneel(...) toont de lijst met per regel aan/uit en de knop Overnemen;
      Spraak.overnemen(...) zet alles in een keer door (een stap Terug), via functies die de app meegeeft.
   4. De gehoorde tekst bewaren: per kozijn een lijst opnames in het veld 'spraak' (een map id -> opname; samenvoegen = aanvullen).
   Gebruikt window.Maten (maten.js) en window.Vorm (vorm.js). Alles wat iemand zegt of typt komt als textContent in het scherm.
   Let op: v, n, t en hist zijn velden van de opslag; de opnames gebruiken die namen niet (wel: id, tijd, tekst, regels, zijde). */
'use strict';
(function () {
  var M = window.Maten, V = window.Vorm;
  var VERSIE = '0.1';
  var VELD = 'spraak';                 // het opslagveld op een kozijn: { <id>: opname }
  var MAX_TEKST = 4000, MAX_OPNAMES = 300, MAX_REGELS = 120;
  var GRENS_AFWIJKING = 0.2;           // 20 %: een maat die zoveel afwijkt van de andere maten van dezelfde richting is twijfel

  // ------------------------------------------------------------------ 1. de tekst plat maken (kleine letters, zonder accenten; even lang als het origineel)
  var ACC = 'áàäâãéèëêíìïîóòöôõúùüûýÿç', PLAT = 'aaaaaeeeeiiiiooooouuuuyyc';
  function plat(t) {
    var s = String(t === undefined || t === null ? '' : t), r = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i), l = c.toLowerCase();
      if (l.length !== 1) l = c;
      var j = ACC.indexOf(l);
      r += j >= 0 ? PLAT.charAt(j) : l;
    }
    return r;
  }
  function getal(n) { var s = String(Math.round(Number(n) || 0)); return s.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  // ------------------------------------------------------------------ 2. woorden en getallen (tokens met hun plek in de tekst)
  function tokens(p) {
    var re = /(\d+(?:[.,]\d+)*)|([a-z]+(?:-[a-z]+)*)|([.;!?:,])/g, m, r = [];
    while ((m = re.exec(p))) {
      if (m[1]) r.push(getalToken(m[1], m.index));
      else if (m[2]) r.push({ t: 'w', s: m[2].replace(/-/g, ''), a: m.index, e: m.index + m[0].length });
      else r.push({ t: 'p', s: m[3], a: m.index, e: m.index + 1 });
    }
    return r;
  }
  function getalToken(s, a) {
    var t = { t: 'n', raw: s, a: a, e: a + s.length, tel: false };
    if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) { t.v = parseInt(s.replace(/\./g, ''), 10); t.int = true; return t; }   // 12.500.000: punten als duizendtallen
    var d = /^(\d+)[.,](\d+)$/.exec(s);
    if (d) { t.v = parseFloat(d[1] + '.' + d[2]); t.int = false; t.dec = true; t.frac = d[2]; t.dz3 = d[2].length === 3; t.heel = parseInt(d[1], 10); return t; }
    if (/^\d+$/.test(s)) { t.v = parseInt(s, 10); t.int = true; return t; }
    var x = parseFloat(s.replace(/,/g, '.')); t.v = isFinite(x) ? x : 0; t.int = false; t.dec = true; return t;   // 1.2.3: wat er van te maken is
  }

  // Nederlandse telwoorden: twee, dertig, drieentachtig, achttienhonderd, tweeduizendvijfhonderd ...
  var EENHEID = { nul: 0, een: 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10, elf: 11, twaalf: 12, dertien: 13, veertien: 14, vijftien: 15, zestien: 16, zeventien: 17, achttien: 18, negentien: 19 };
  var TIENTAL = { twintig: 20, dertig: 30, veertig: 40, vijftig: 50, zestig: 60, zeventig: 70, tachtig: 80, negentig: 90 };
  function telwoord(w) {
    if (!w) return null;
    if (EENHEID.hasOwnProperty(w)) return EENHEID[w];
    if (TIENTAL.hasOwnProperty(w)) return TIENTAL[w];
    var m = /^(een|twee|drie|vier|vijf|zes|zeven|acht|negen)en(twintig|dertig|veertig|vijftig|zestig|zeventig|tachtig|negentig)$/.exec(w);
    if (m) return EENHEID[m[1]] + TIENTAL[m[2]];
    var g = [['duizend', 1000], ['honderd', 100]];
    for (var i = 0; i < g.length; i++) {
      var p = w.indexOf(g[i][0]);
      if (p < 0) continue;
      var voor = w.substring(0, p), na = w.substring(p + g[i][0].length);
      var a = voor ? telwoord(voor) : 1;
      if (a === null || a === 0) return null;
      if (na.indexOf('en') === 0) na = na.substring(2);
      var b = na ? telwoord(na) : 0;
      if (b === null || b >= g[i][1]) return null;
      return a * g[i][1] + b;
    }
    return null;
  }
  var EENHEDEN = { meter: 'm', meters: 'm', m: 'm', mtr: 'm', centimeter: 'cm', centimeters: 'cm', cm: 'cm', centi: 'cm', millimeter: 'mm', millimeters: 'mm', mm: 'mm', milli: 'mm' };
  function isEenheid(t) { return !!t && t.t === 'w' && EENHEDEN.hasOwnProperty(t.s); }

  /** Telwoorden worden getallen. 'een' alleen als er een eenheid of 'komma' achter staat, of als het "een" met accenten was. */
  function telwoorden(r, org) {
    var u = [], i;
    for (i = 0; i < r.length; i++) {
      var t = r[i];
      if (t.t !== 'w') { u.push(t); continue; }
      var v = telwoord(t.s);
      if (t.s === 'anderhalf' || t.s === 'anderhalve') { u.push({ t: 'n', v: 1.5, int: false, dec: true, raw: '1,5', a: t.a, e: t.e, tel: true }); continue; }
      if (v === null) { u.push(t); continue; }
      if (t.s === 'een') {
        var nx = r[i + 1], echt = /[éÉ]/.test(String(org).substring(t.a, t.e));
        if (!echt && !(isEenheid(nx) || (nx && nx.t === 'w' && (nx.s === 'komma' || nx.s === 'punt')))) { u.push(t); continue; }
      }
      u.push({ t: 'n', v: v, int: true, raw: String(v), a: t.a, e: t.e, tel: true });
    }
    // achttienhonderd dertig -> 1830; tweeduizend vijfhonderd -> 2500 (alleen telwoorden direct achter elkaar)
    var w = [];
    for (i = 0; i < u.length; i++) {
      var x = u[i], vorig = w[w.length - 1];
      if (x.t === 'n' && x.tel && x.int && vorig && vorig.t === 'n' && vorig.tel && vorig.int && vorig.v >= 100 &&
        ((vorig.v % 1000 === 0 && x.v < 1000) || (vorig.v % 100 === 0 && x.v < 100))) {
        vorig.v += x.v; vorig.raw = String(vorig.v); vorig.e = x.e; continue;
      }
      w.push(x);
    }
    return w;
  }
  /** "1 komma 80", "twee komma vijf", "1 punt 8" -> een kommagetal. */
  function kommas(r) {
    var u = [];
    for (var i = 0; i < r.length; i++) {
      var a = r[i], k = r[i + 1], b = r[i + 2];
      if (a.t === 'n' && a.int && k && k.t === 'w' && (k.s === 'komma' || k.s === 'punt') && b && b.t === 'n' && b.int) {
        var frac = b.tel ? String(b.v) : b.raw;
        u.push({ t: 'n', v: parseFloat(a.v + '.' + frac), int: false, dec: true, frac: frac, dz3: frac.length === 3, heel: a.v, raw: a.v + ',' + frac, a: a.a, e: b.e, tel: a.tel || b.tel });
        i += 2; continue;
      }
      u.push(a);
    }
    return u;
  }
  /** Getallen met hun eenheid worden een maat in mm (token 'q'), met twijfel waar het niet zeker is. */
  function hoeveelheden(r) {
    var u = [], i;
    function eenheid(j) { var t = r[j]; return isEenheid(t) ? EENHEDEN[t.s] : null; }
    for (i = 0; i < r.length; i++) {
      var a = r[i];
      if (a.t !== 'n') { u.push(a); continue; }
      var q = { t: 'q', a: a.a, e: a.e, zeker: true, reden: '', bare: false, v: a.v, int: a.int }, u1 = eenheid(i + 1), j = i + 1;
      if (u1) { q.e = r[i + 1].e; j = i + 2; }
      if (u1 === 'm' && a.int) {
        var k2 = j;
        if (r[k2] && r[k2].t === 'w' && r[k2].s === 'en') k2++;
        var b = r[k2], u2 = eenheid(k2 + 1);
        if (b && b.t === 'n' && b.int && u2 !== 'm' && b.v < 1000) {
          var digits = b.tel ? '' : b.raw;
          if (u2 === 'cm') { q.mm = a.v * 1000 + b.v * 10; q.e = r[k2 + 1].e; i = k2 + 1; }
          else if (u2 === 'mm') { q.mm = a.v * 1000 + b.v; q.e = r[k2 + 1].e; i = k2 + 1; }
          else if (b.v < 10 && digits.length !== 2) { q.mm = a.v * 1000 + b.v * 10; q.zeker = false; q.reden = getal(a.v) + ' meter ' + b.v + ': gelezen als ' + getal(q.mm) + ' mm; of bedoel je ' + getal(a.v * 1000 + b.v * 100) + ' mm?'; q.e = b.e; i = k2; }
          else if (b.v < 100) { q.mm = a.v * 1000 + b.v * 10; q.e = b.e; i = k2; }
          else { q.mm = a.v * 1000 + b.v; q.e = b.e; i = k2; }
          u.push(q); continue;
        }
      }
      if (u1 === 'm') q.mm = Math.round(a.v * 1000);
      else if (u1 === 'cm') q.mm = Math.round(a.v * 10);
      else if (u1 === 'mm') q.mm = a.dz3 && a.heel > 0 ? a.heel * 1000 + parseInt(a.frac, 10) : Math.round(a.v);
      else if (a.dec) {
        if (a.v < 10) q.mm = Math.round(a.v * 1000);
        else if (a.dz3) q.mm = Math.round(a.v * 1000);
        else { q.mm = Math.round(a.v * 10); q.zeker = false; q.reden = 'kommagetal zonder eenheid (' + a.raw + '): gelezen als centimeters'; }
      } else if (a.int && a.v >= 100) q.mm = a.v;
      else {
        // een kaal getal onder 100: "twee dertig" (2 m 30) of een losse 2 (meter?) of 83 (centimeter?)
        var n2 = r[i + 1];
        if (a.v < 10 && n2 && n2.t === 'n' && n2.int && n2.v >= 10 && n2.v < 100 && !eenheid(i + 2)) {
          q.mm = a.v * 1000 + n2.v * 10; q.e = n2.e; q.zeker = false; q.reden = 'twee getallen zonder eenheid: gelezen als ' + a.v + ' meter ' + n2.v; j = i + 2;
        } else {
          q.bare = true;
          q.mm = a.v < 10 ? a.v * 1000 : a.v * 10;
          q.zeker = false; q.reden = 'getal zonder eenheid (' + a.raw + '): gelezen als ' + (a.v < 10 ? 'meter' : 'centimeter');
        }
      }
      q.mm = Math.round(q.mm);
      if (q.mm < 1 || q.mm > 20000) { q.zeker = false; q.reden = (q.reden ? q.reden + '; ' : '') + getal(q.mm) + ' mm ligt buiten 1 - 20.000 mm'; }
      u.push(q);
      i = j - 1;
    }
    return u;
  }

  // ------------------------------------------------------------------ 3. woordenlijsten
  var STOP = {};
  ('eh ehm uh uhm euh hm hmm even kijken kijk dus en is de het een die dat dan als ik hij zij ze we wij je jij u meet meten gemeten meting met van vanaf vanuit tot aan ook nog maar zo nou oke okay ok ja nee hier daar deze ' +
    'wordt worden zijn er in op om maat maten kozijn kozijnen onderkant bovenkant zijkant kant staat nu wel precies ongeveer zeg zegt toch gewoon eigenlijk eens zit zitten heb hebben heeft ' +
    'gaat gaan te naar dit al allemaal beide bij voor door over uit nummer stuk circa plusminus iets wat zie zien ziet neem nemen doe doen hart sponning raam vak vakje is wel dus goed ' +
    'die daarvan hiervan alles komt kom moet moeten mag kan kunnen ben bent was waren graag eerst dan daarna nogmaals weer opnieuw zelfde hetzelfde ongeveer net heel erg punt komma ' +
    'gemeten gemeen we hebben hier totaal dus dat hem haar ervan erop eraan zoals of bijvoorbeeld zeggen zeggen ok noteer noteren schrijf vul invullen in').split(' ').forEach(function (w) { if (w) STOP[w] = true; });
  delete STOP.totaal;   // totaal is een stuurwoord
  var HOOGTE = { hoogte: 1, hoogtes: 1, hoogtemaat: 1, hoogtematen: 1, hoog: 1 };
  var BREEDTE = { breedte: 1, breedtes: 1, breedtemaat: 1, breedtematen: 1, breed: 1 };
  var TOTAAL = { totaal: 1, totaalmaat: 1, totaalmaten: 1, totale: 1, hoofdmaat: 1, hoofdmaten: 1 };
  var POS = { links: 'links', linker: 'links', linkerkant: 'links', linkerzijde: 'links', rechts: 'rechts', rechter: 'rechts', rechterkant: 'rechts', rechterzijde: 'rechts',
    boven: 'boven', bovenin: 'boven', bovenaan: 'boven', onder: 'onder', onderin: 'onder', onderaan: 'onder', beneden: 'onder', midden: 'midden', middel: 'midden', middelste: 'midden', middenin: 'midden', middenvak: 'midden' };
  var HOEK = { linksonder: ['links', 'onder'], linksboven: ['links', 'boven'], rechtsonder: ['rechts', 'onder'], rechtsboven: ['rechts', 'boven'], onderlinks: ['links', 'onder'], bovenlinks: ['links', 'boven'], onderrechts: ['rechts', 'onder'], bovenrechts: ['rechts', 'boven'] };
  var VULWOORD = { deur: 'deur', deurvak: 'deur', voordeur: 'deur', achterdeur: 'deur', tuindeur: 'deur', loopdeur: 'deur',
    draaikiep: 'dk', draaikiepraam: 'dk', draaikiepvak: 'dk', dk: 'dk', draaikiepen: 'dk',
    draairaam: 'draai', draaivak: 'draai',
    valraam: 'val', kiepraam: 'val', kiepvak: 'val', kiep: 'val', klepraam: 'klep', klep: 'klep',
    glas: 'glas', glasvak: 'glas', vastglas: 'glas', vast: 'glas', vaste: 'glas', beglazing: 'glas',
    paneel: 'paneel', paneelvak: 'paneel', panelen: 'paneel', dichtpaneel: 'paneel',
    schuifdeur: 'schuif', schuifraam: 'schuif', schuifdeel: 'schuif', schuifpui: 'schuifpui', hefschuifpui: 'schuifpui',
    stolp: 'stolp', stolpraam: 'stolp', stolpramen: 'stolp', stolpdeur: 'dubbeldeur', stolpdeuren: 'dubbeldeur', openslaande: 'dubbeldeur' };
  var RICHTWOORD = { linksdraaiend: 'links', linksdraaiende: 'links', linksom: 'links', linksdraaiing: 'links', rechtsdraaiend: 'rechts', rechtsdraaiende: 'rechts', rechtsom: 'rechts', rechtsdraaiing: 'rechts' };
  var ORDINAAL = { eerste: 1, tweede: 2, derde: 3, vierde: 4, vijfde: 5, zesde: 6, zevende: 7, achtste: 8 };
  var NAAM = { deur: 'Deur', dk: 'Draai-kiep', draai: 'Draaiend' };
  var PLEKTEKST = { 'links|onder': 'linksonder', 'links|boven': 'linksboven', 'rechts|onder': 'rechtsonder', 'rechts|boven': 'rechtsboven' };

  // ------------------------------------------------------------------ 4. het kozijn (zoals de schermen hem zien, opgeslagen vanuit buiten)
  function normaal(k) {
    if (!k) return null;
    var c = {}, x;
    for (x in k) if (k.hasOwnProperty(x)) c[x] = k[x];
    c.velden = k.velden || {};
    c.onderdelen = (Array.isArray(k.onderdelen) ? k.onderdelen : Object.keys(k.onderdelen || {}).map(function (s) { return k.onderdelen[s]; })).filter(function (o) { return o && !o.weg; });
    c.fotos = Array.isArray(k.fotos) ? k.fotos : []; c.opmerkingen = Array.isArray(k.opmerkingen) ? k.opmerkingen : [];
    delete c.maten;
    return c;
  }
  function waardeVan(k, s) { var v = k && k.velden ? k.velden[s] : null; return v && v.w ? String(v.w) : ''; }

  // ------------------------------------------------------------------ 5. ontleden: tekst -> voorstel
  /** Tekst (zoals gehoord of getypt) -> { regels: [...], stop: bool }.
      kozijn: het kozijn zoals opgeslagen (vanuit buiten; velden {sleutel: {w}}, onderdelen []), mag null zijn.
      opties: { zijde: 'buiten' | 'binnen' (de schakelaar van het invulblad; standaard buiten), verwacht: [breedte, hoogte] in mm (de maat uit de voorbereiding, mag leeg) }.
      Elke regel: { nr, soort: 'maat' | 'vak' | 'onbekend', veld, label, waarde_mm, zijde, set, vak, vakNaam, vulling, draai ('links'|'rechts'|''),
                    richting ('binnen'|'buiten'|'': naar binnen of naar buiten draaiend), bron (het stuk tekst), zeker, reden, aan, oud, onderdeel } */
  function ontleed(tekst, kozijn, opties) {
    opties = opties || {};
    var org = String(tekst === undefined || tekst === null ? '' : tekst).substring(0, MAX_TEKST);
    var toks = hoeveelheden(kommas(telwoorden(tokens(plat(org)), org)));
    var kzB = normaal(kozijn), kzI = null, regels = [], vak = null, i, stop = false, stopIdx = -1;
    var c = { richting: null, doel: null, set: 'bi', kant: opties.zijde === 'binnen' ? 'binnen' : 'buiten', h: null, v: null, hIdx: -1, vIdx: -1, welke: null, kruisIdx: null, deelIdx: null, vast: null, gehad: {} };
    var bronVan = 0;   // het eerste token na de vorige regel (voor het gehoorde stuk tekst)

    function kzZijde() { if (!kzB) return null; if (c.kant !== 'binnen') return kzB; if (!kzI) kzI = V.zijde(kzB, 'binnen'); return kzI; }
    function sig(j) { var t = toks[j]; return t && !t.used && !(t.t === 'p') && !(t.t === 'w' && STOP[t.s]); }
    function volgendeSig(j) { for (var x = j + 1; x < toks.length; x++) { var t = toks[x]; if (t.t === 'p') continue; if (t.t === 'w' && STOP[t.s]) continue; return x; } return -1; }
    function isWoord(j, w) { var t = toks[j]; return !!t && t.t === 'w' && (typeof w === 'string' ? t.s === w : !!w[t.s]); }
    function bronStart(tot) {   // het eerste woord na de vorige regel dat iets zegt (geen stopwoord of leesteken)
      for (var x = bronVan; x < tot; x++) { var t = toks[x]; if (t.t === 'p' || (t.t === 'w' && STOP[t.s])) continue; return t.a; }
      return toks[tot].a;
    }
    function nieuw(soort, a, e, pos) { return { soort: soort, veld: null, label: '', waarde_mm: null, zijde: c.kant, set: c.set, vak: null, vakNaam: '', vulling: '', draai: '', richting: '', bron: org.substring(a, e).trim(), zeker: true, reden: '', aan: false, oud: '', onderdeel: null, _pos: pos, _tw: [], _noot: [] }; }
    function twijfel(r, w) { if (w) r._tw.push(w); }
    function noot(r, w) { if (w) r._noot.push(w); }
    function onbekend(a, e, pos, waarom, mm) { var r = nieuw('onbekend', a, e, pos); r._tw.push(waarom); if (mm !== undefined) r.waarde_mm = mm; regels.push(r); return r; }

    // ---- de context
    function wisPlek() { c.h = null; c.v = null; c.hIdx = -1; c.vIdx = -1; }
    function nieuweContext(richting, doel) { sluitVak(); c.richting = richting; c.doel = doel; wisPlek(); c.welke = null; c.kruisIdx = null; c.deelIdx = null; c.vast = null; }
    function zetPos(p, j) {
      if (p === 'links' || p === 'rechts') { c.h = p; c.hIdx = j; return; }
      if (p === 'boven' || p === 'onder') { c.v = p; c.vIdx = j; return; }
      // midden: alleen in de richting waar het om gaat
      var rel = slotVan();
      if (rel === 'h' || (!rel && c.richting !== 'b')) { c.h = 'midden'; c.hIdx = j; }
      if (rel === 'v' || (!rel && c.richting === 'b')) { c.v = 'midden'; c.vIdx = j; }
      if (!rel && !c.richting) { c.h = 'midden'; c.v = 'midden'; c.hIdx = c.vIdx = j; }
    }
    function slotVan() {
      var d = c.doel, r = c.richting;
      if (d === 'totaal') return r === 'h' ? 'h' : r === 'b' ? 'v' : null;
      if (d === 'hartTO' || d === 'bovenlicht') return 'h';
      if (d === 'hartTS') return 'v';
      if (d === 'deel') return r === 'b' ? 'h' : 'v';
      if (d === 'kruis') return 'idx';
      return null;
    }

    // ---- vakken
    function sluitVak() {
      if (!vak) return;
      var x = vak; vak = null;
      var pos = x.pos, r;
      if (!x.vulling) { if (x.plek) onbekend(toks[x.ai].a, toks[x.ei].e, pos, 'vak genoemd zonder vulling (zeg bijvoorbeeld deur, draaikiep, vast glas of paneel)'); return; }
      r = nieuw('vak', bronStart(x.ai), toks[x.ei].e, pos);
      var naam = vulNaam(x, r);
      r.vulling = naam; r.draai = x.draai || ''; r.richting = x.richting || '';
      if (r.richting && !V.draaitKeuze(naam)) { noot(r, naam + ' draait niet: naar ' + r.richting + ' telt niet'); r.richting = ''; }
      plaatsVak(r, x.plek);
      regels.push(r);
      bronVan = x.ei + 1;
    }
    function vulNaam(x, r) {
      var k = x.vulling, d = x.draai;
      if (k === 'glas') return 'Vast glas';
      if (k === 'paneel') return 'Paneel';
      if (k === 'val') return 'Valraam';
      if (k === 'klep') return 'Klepraam';
      if (k === 'schuif') return 'Schuifdeel';
      if (k === 'schuifpui') return 'Schuifpui';
      if (!d) { twijfel(r, 'draairichting niet gehoord: links aangenomen'); d = 'links'; }
      if (k === 'stolp') return x.stolpDk ? 'Stolp draai-kiep ' + d : 'Stolp draai ' + d;
      if (k === 'dubbeldeur') return 'Dubbele deur ' + d;
      return NAAM[k] + ' ' + d;
    }
    function plaatsVak(r, plek) {
      var kk = kzZijde();
      if (!kk) { twijfel(r, 'geen kozijn om het vak in te zoeken'); return; }
      var I;
      try { I = V.indeling(kk); } catch (e) { I = null; }
      if (!I || !I.vakken || !I.vakken.length) { twijfel(r, 'dit kozijn heeft (nog) geen vakken'); return; }
      var n = I.vakken.length, K = V.kader(I.poly), idx = -1, w = '';
      function pt(u, v) { return [K[0] + u * (K[2] - K[0]), K[3] - v * (K[3] - K[1])]; }
      function bij(u, v) { var p = pt(u, v); return V.vakBij(I.vakken, p[0], p[1]); }
      if (!plek) {
        if (n === 1) idx = 0;
        else { twijfel(r, 'niet gehoord welk vak (zeg bijvoorbeeld linksonder of vak 2)'); r.vak = null; r.vakNaam = '?'; return; }
      } else if (plek.index) {
        if (plek.index > n) { twijfel(r, 'vak ' + plek.index + ' bestaat niet: dit kozijn heeft ' + n + (n === 1 ? ' vak' : ' vakken')); r.vakNaam = 'vak ' + plek.index + '?'; return; }
        idx = plek.index - 1; w = 'vak ' + plek.index;
      } else if (plek.bovenlicht) {
        idx = bij(0.5, 0.97); w = 'bovenlicht';
        var vk = I.vakken[idx], onderkant = (K[3] - vk.kader[3]) / ((K[3] - K[1]) || 1);
        if (n === 1 || onderkant < 0.25) twijfel(r, 'dit kozijn heeft geen bovenlicht (geen tussendorpel bovenin)');
        else if (bij(0.08, 0.97) !== bij(0.92, 0.97)) twijfel(r, 'bovenin liggen meer vakken: het middelste aangenomen');
      } else {
        // een bovenlicht over de hele breedte heeft zijn eigen naam: linksboven, rechtsboven en boven zijn dan de vakken eronder
        var bl = bij(0.5, 0.97), blOnder = (K[3] - I.vakken[bl].kader[3]) / ((K[3] - K[1]) || 1), heeftBL = n > 2 && blOnder >= 0.25 && blOnder < 0.95 && bij(0.04, 0.97) === bl && bij(0.96, 0.97) === bl;
        var top = heeftBL ? blOnder - 0.03 : 0.96;
        var u = plek.h === 'links' ? 0.04 : plek.h === 'rechts' ? 0.96 : 0.5, v = plek.v === 'onder' ? 0.04 : plek.v === 'boven' ? top : heeftBL ? blOnder / 2 : 0.5;
        idx = bij(u, v);
        w = plek.h && plek.v && plek.h !== 'midden' && plek.v !== 'midden' ? PLEKTEKST[plek.h + '|' + plek.v] : [plek.h, plek.v].filter(function (x) { return x; }).join(' ');
        if (heeftBL && plek.v === 'boven') noot(r, 'onder het bovenlicht (zeg "bovenlicht" voor het bovenste vak)');
        if (n > 1 && (!plek.h || plek.h === 'midden') && plek.v && plek.v !== 'midden' && bij(0.08, v) !== bij(0.92, v)) twijfel(r, plek.v + 'in liggen meer vakken naast elkaar: zeg ook links of rechts');
        if (n > 1 && (!plek.v || plek.v === 'midden') && plek.h && plek.h !== 'midden' && bij(u, 0.04) !== bij(u, top)) twijfel(r, 'aan de ' + plek.h + 'kant liggen meer vakken boven elkaar: zeg ook boven of onder');
      }
      var vak2 = I.vakken[idx];
      r.vak = idx;
      r.vakNaam = 'vak ' + (idx + 1) + ' van ' + n + (w && w !== 'vak ' + (idx + 1) ? ' (' + w + ')' : '');
      if (vak2.vulling) { r.onderdeel = { oid: vak2.vulling.id }; r.oud = vak2.vulling.vulling + (vak2.vulling.draait ? ', naar ' + vak2.vulling.draait : ''); }
      else { var uv = vak2.uv || V.rompPlek(I.R, vak2.c[0], vak2.c[1]); r.onderdeel = { oid: null, vx: uv[0], vy: uv[1] }; }
      if (c.kant === 'binnen') noot(r, 'vanuit binnen gezien (wordt gespiegeld bewaard)');
    }
    function vakNodig(j) { if (!vak) { vak = { ai: j, ei: j, pos: j, plek: null, vulling: null, draai: null, richting: null }; } return vak; }
    function plekVan(vk) { if (!vk.plek) vk.plek = { h: null, v: null }; return vk.plek; }
    function laatsteVakRegel() { for (var x = regels.length - 1; x >= 0; x--) { if (regels[x].soort === 'vak') return regels[x]; if (regels[x].soort === 'maat') return null; } return null; }
    function zetRichting(j, rcht) {   // naar binnen / naar buiten
      if (vak) { vak.richting = rcht; vak.ei = Math.max(vak.ei, j); return true; }
      var lr = laatsteVakRegel();
      if (lr && !lr.richting) { if (V.draaitKeuze(lr.vulling)) { lr.richting = rcht; lr.bron = org.substring(bronBegin(lr), toks[j].e).trim(); } return true; }
      return false;
    }
    function bronBegin(r) { var x = org.indexOf(r.bron); return x >= 0 ? x : 0; }
    function zetDraai(j, d) {
      if (vak) { vak.draai = d; vak.ei = Math.max(vak.ei, j); return true; }
      var lr = laatsteVakRegel(), DN = 'draairichting niet gehoord: links aangenomen';
      if (lr && /links$|rechts$/.test(lr.vulling) && lr._tw.indexOf(DN) >= 0) {
        lr.vulling = lr.vulling.replace(/(links|rechts)$/, d); lr.draai = d;
        lr._tw = lr._tw.filter(function (x) { return x !== DN; });
        lr.bron = org.substring(bronBegin(lr), toks[j].e).trim();
        return true;
      }
      return false;
    }

    // ---- een maat: het veld zoeken
    function vooruit(i) {   // de plek die na de maat genoemd wordt ("1,80 meter vanaf links gemeten")
      var j = volgendeSig(i);
      if (j < 0 || toks[j].t !== 'w' || !POS[toks[j].s] || toks[j].used) return null;
      var k = volgendeSig(j);
      if (k < 0 || toks[k].t !== 'q') return j;
      var l = volgendeSig(k);
      if (l >= 0 && toks[l].t === 'w' && POS[toks[l].s]) return j;   // "2000 links, 2010 rechts"
      return null;
    }
    function volgorde(slot) {
      var d = c.doel;
      if (slot === 'h') return d === 'bovenlicht' ? ['links', 'rechts'] : ['links', 'rechts', 'midden'];
      if (slot === 'v') return d === 'hartTS' ? ['onder', 'boven', 'midden'] : ['boven', 'onder', 'midden'];
      return [];
    }
    function gehadSleutel() { return [c.doel, c.richting, c.set, c.kant, c.doel === 'deel' ? (c.richting === 'b' ? c.v || 'onder' : c.h || 'links') : '', c.welke || ''].join('|'); }
    function maat(q, i) {
      var r = nieuw('maat', bronStart(i), q.e, i);
      r.waarde_mm = q.mm;
      if (q.bare && c.doel === 'vast' && /^dagkant/.test(c.vast || '') && q.int) r.waarde_mm = q.v;   // een dagkant is vaak kleiner dan 100 mm: een kaal getal = mm
      else if (!q.zeker) twijfel(r, q.reden);
      if (!c.doel) {
        if (c.h === 'links' || c.h === 'rechts') { c.richting = 'h'; c.doel = 'totaal'; twijfel(r, 'hoogte aangenomen (alleen ' + c.h + ' gehoord)'); }
        else if (c.v === 'boven' || c.v === 'onder') { c.richting = 'b'; c.doel = 'totaal'; twijfel(r, 'breedte aangenomen (alleen ' + c.v + ' gehoord)'); }
        else if (c.richting) c.doel = 'totaal';
        else { r.soort = 'onbekend'; twijfel(r, 'niet gezegd welke maat dit is (zeg eerst hoogte, breedte, tussendorpel, kruismaat ...)'); regels.push(r); bronVan = i + 1; return; }
      }
      var slot = slotVan();
      if (slot === 'h' || slot === 'v') {
        if (!c[slot]) { var j = vooruit(i); if (j !== null) { zetPos(POS[toks[j].s], j); toks[j].used = true; r.bron = org.substring(bronStart(i), toks[j].e).trim(); bronVan = j + 1; } }
        if (!c[slot] && c.doel !== 'deel') {
          var gs = gehadSleutel(), al = c.gehad[gs] || {}, keus = volgorde(slot).filter(function (p) { return !al[p]; })[0];
          if (keus) { c[slot] = keus; twijfel(r, 'plek niet gehoord: ' + keus + ' aangenomen'); }
        }
      } else if (slot === 'idx' && !c.kruisIdx) {
        var al2 = c.gehad[gehadSleutel()] || {};
        c.kruisIdx = !al2[1] ? 1 : !al2[2] ? 2 : 0;
        if (!c.kruisIdx) { c.kruisIdx = 2; twijfel(r, 'derde kruismaat: als kruismaat 2 genomen'); }
      }
      var f = veldVoor(r);
      if (f.veld) {
        r.veld = f.veld; r.label = f.label; r.onderdeel = f.onderdeel || null;
        if (f.twijfel) twijfel(r, f.twijfel);
        r.oud = f.onderdeel ? f.oud || '' : waardeVan(kzB, f.veld);
      } else { r.label = f.label || ''; twijfel(r, f.reden || 'geen veld gevonden'); }
      // onthouden welke plek gehad is, en de plek wissen (de zijde van een deelmaat blijft staan)
      var gs2 = gehadSleutel(); c.gehad[gs2] = c.gehad[gs2] || {};
      if (slot === 'h' || slot === 'v') { if (c[slot]) c.gehad[gs2][c[slot]] = true; c[slot] = null; }
      if (slot === 'idx') { c.gehad[gs2][c.kruisIdx] = true; c.kruisIdx = null; }
      if (c.doel === 'deel' && c.deelIdx !== null) { c.gehad[gs2]['i' + c.deelIdx] = true; c.deelIdx = null; }
      regels.push(r);
      if (bronVan <= i) bronVan = i + 1;
    }
    function setPre(set) { return set === 'bu' ? 'bu_' : ''; }
    function metKant(s) { return c.kant === 'binnen' ? M.opZijde(s, 'binnen') : s; }
    function labelVan(s, extra) { var d = M.zoek(s); return (d ? d.label : s) + (extra || ''); }
    function setTekst() { return M.SETNAAM[c.set] || ''; }
    function kantTekst() { return c.kant === 'binnen' ? ' (vanuit binnen)' : ''; }
    function veldVoor(r) {
      var d = c.doel, s, kk, m, ket, zijde;
      if (d === 'vast') { s = c.vast; return { veld: s, label: labelVan(s) }; }
      if (d === 'kruis') { s = metKant('diag_' + c.kruisIdx); return { veld: s, label: labelVan(s) }; }
      if (d === 'totaal') {
        if (c.richting === 'h') { if (!c.h) return { reden: 'plek van de hoogte niet gehoord' }; s = setPre(c.set) + 'h_' + c.h; }
        else { if (!c.v) return { reden: 'plek van de breedte niet gehoord' }; s = setPre(c.set) + 'b_' + c.v; }
        s = metKant(s);
        return { veld: s, label: labelVan(s) };
      }
      kk = kzZijde();
      if (!kk) return { reden: 'geen kozijn: deze maat hoort bij de indeling' };
      try { m = M.matenVan(kk); } catch (e) { return { reden: 'de indeling van dit kozijn is niet te lezen' }; }
      if (d === 'hartTO' || d === 'hartTS') {
        var isTO = d === 'hartTO', soort = isTO ? 'TO' : 'TS', naam = isTO ? 'tussendorpel' : 'tussenstijl';
        zijde = isTO ? c.h : c.v;
        if (!zijde) return { reden: 'plek niet gehoord' };
        if (zijde === 'midden') {
          var I = V.indeling(kk), K = V.kader(I.poly), xm = (K[0] + K[2]) / 2, ym = (K[1] + K[3]) / 2;
          var l = I.lijnen.filter(function (x) { return x.soort === soort && (isTO ? Math.min(x.x1, x.x2) <= xm && Math.max(x.x1, x.x2) >= xm : Math.min(x.y1, x.y2) <= ym && Math.max(x.y1, x.y2) >= ym); });
          l.sort(function (a, b) { return isTO ? b.y1 - a.y1 : a.x1 - b.x1; });   // TO: de onderste eerst; TS: de linker eerst
          if (!l.length) return { reden: 'in het midden loopt geen ' + naam };
          var tw = '', g = kiesWelke(l.length, isTO);
          if (g.twijfel) tw = 'meer ' + naam + 's in het midden: ' + g.twijfel;
          var o = l[g.i].o, vanaf = isTO ? 'onder' : 'links';
          var ond = { oid: o.id, soort: soort, vanaf: c.kant === 'binnen' && !isTO ? 'rechts' : vanaf, opm: o.opm || '' };
          return { veld: 'positie:' + o.id, label: (isTO ? 'Tussendorpel: hart vanaf onder' : 'Tussenstijl: hart vanaf links') + ' (positie)' + kantTekst(), onderdeel: ond, oud: o.positie ? o.positie + (o.vanaf ? ' vanaf ' + o.vanaf : '') : '', twijfel: tw };
        }
        var chain = m.zg[zijde], tus = chain.slice(1, -1);
        if (!tus.length) return { reden: 'aan de ' + zijde + 'zijde komt geen ' + naam + ' uit' };
        var g2 = kiesWelke(tus.length, isTO);
        if (g2.i > 0) return { reden: 'tot de ' + (g2.i + 1) + 'e ' + naam + ' is een opgetelde maat: zeg de deelmaten (bijvoorbeeld deelhoogte)' };
        s = 'k.' + c.set + '.' + zijde + '.' + chain[0].tok + '.' + tus[0].tok;
        return { veld: metKant(s), label: setTekst() + ', ' + zijde + 'zijde: ' + (isTO ? 'onderkant tot hart tussendorpel' : 'links tot hart tussenstijl') + kantTekst(), twijfel: g2.twijfel ? 'meer ' + naam + 's aan de ' + zijde + 'zijde: ' + g2.twijfel : '' };
      }
      if (d === 'bovenlicht') {
        zijde = c.h === 'rechts' ? 'rechts' : 'links';
        if (c.h === 'midden') return { reden: 'bovenlicht in het midden heeft geen eigen veld (zeg links of rechts)' };
        ket = M.kettingSleutels(c.set, zijde, m.zg[zijde]);
        if (!ket.length) return { reden: 'dit kozijn heeft aan de ' + zijde + 'zijde geen tussendorpel: geen bovenlicht' };
        s = ket[ket.length - 1];
        return { veld: metKant(s), label: setTekst() + ', ' + zijde + 'zijde: bovenlicht (hart tussendorpel tot bovenkant)' + kantTekst() };
      }
      if (d === 'deel') {
        var hor = c.richting === 'b';
        zijde = hor ? (c.v === 'boven' ? 'boven' : 'onder') : (c.h === 'rechts' ? 'rechts' : 'links');
        ket = M.kettingSleutels(c.set, zijde, m.zg[zijde]);
        if (!ket.length) return { reden: 'aan de ' + zijde + 'zijde is geen ' + (hor ? 'tussenstijl' : 'tussendorpel') + ': geen deelmaten' };
        var deel = hor ? c.h : c.v, idx = null, al = c.gehad[gehadSleutel()] || {};
        if (c.deelIdx !== null) idx = c.deelIdx - 1;
        else if (deel === (hor ? 'links' : 'onder')) idx = 0;
        else if (deel === (hor ? 'rechts' : 'boven')) idx = ket.length - 1;
        else if (deel === 'midden') { idx = Math.floor(ket.length / 2); if (ket.length !== 3) twijfel(r, 'midden bij ' + ket.length + ' deelmaten: deel ' + (idx + 1) + ' aangenomen'); }
        else {
          for (var x = 0; x < ket.length; x++) if (!al['i' + (x + 1)]) { idx = x; break; }
          if (idx === null) idx = ket.length - 1;
          twijfel(r, 'welk deel niet gehoord: deel ' + (idx + 1) + ' van ' + ket.length + ' aangenomen');
        }
        if (idx < 0 || idx >= ket.length) return { reden: 'deel ' + (idx + 1) + ' bestaat niet (' + ket.length + ' delen)' };
        c.deelIdx = idx + 1;
        s = ket[idx];
        return { veld: metKant(s), label: setTekst() + ', ' + zijde + 'zijde: deel' + (hor ? 'breedte ' : 'hoogte ') + (idx + 1) + ' van ' + ket.length + (hor ? ' (vanaf links)' : ' (vanaf onder)') + kantTekst() };
      }
      return { reden: 'onbekende maat' };
    }
    function kiesWelke(n, isTO) {
      var w = c.welke;
      if (n <= 1) return { i: 0 };
      if (w === 'onderste' || w === 'eerste' || w === 'linker') return { i: 0 };
      if (w === 'bovenste' || w === 'rechter' || w === 'laatste') return { i: n - 1 };
      if (w === 'tweede') return { i: Math.min(1, n - 1) };
      return { i: 0, twijfel: 'de ' + (isTO ? 'onderste' : 'linker') + ' aangenomen' };
    }
    function wisLaatste(j) {
      sluitVak();
      for (var x = regels.length - 1; x >= 0; x--) {
        if (regels[x].gewist) continue;
        regels[x].gewist = true; regels[x]._tw.push('gewist met "' + org.substring(toks[j].a, toks[j].e) + '"');
        return;
      }
    }

    // ---- de lus over alle woorden en maten
    for (i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (t.used) continue;
      if (t.t === 'p') { t.used = true; continue; }
      if (t.t === 'q') {
        if (c.doel === 'kruis' && t.bare && (t.v === 1 || t.v === 2) && volgendeSig(i) >= 0 && toks[volgendeSig(i)].t === 'q') { c.kruisIdx = t.v; t.used = true; continue; }
        if (vak && !vak.plek && !vak.vulling && t.bare && t.v >= 1 && t.v <= 30) { plekVan(vak).index = t.v; vak.ei = i; t.used = true; continue; }
        if (vak && vak.vulling && !vak.plek && isWoord(i - 1, 'vak') && t.bare) { plekVan(vak).index = t.v; vak.ei = i; t.used = true; continue; }
        sluitVak();
        t.used = true;
        maat(t, i);
        continue;
      }
      var w = t.s, nx = toks[i + 1], nxw = nx && nx.t === 'w' ? nx.s : '';
      t.used = true;
      // stuurwoorden
      if ((w === 'wis' || w === 'verwijder' || w === 'schrap') && (nxw === 'laatste' || nxw === 'dat' || nxw === 'die' || nxw === 'vorige')) { nx.used = true; wisLaatste(i); bronVan = i + 2; continue; }
      if (w === 'herstel' || w === 'herstellen') { wisLaatste(i); bronVan = i + 1; continue; }
      if (w === 'stop' || w === 'stoppen') {
        sluitVak(); stop = true; stopIdx = i;
        var rest = toks.slice(i + 1).filter(function (x) { return x.t === 'q' || (x.t === 'w' && !STOP[x.s]); });
        if (rest.length) onbekend(toks[i + 1].a, toks[toks.length - 1].e, i + 1, 'na "stop" gezegd: niet gebruikt');
        break;
      }
      if (w === 'volgende' || w === 'volgend') { nieuweContext(null, null); c.gehad = {}; bronVan = i + 1; continue; }
      // set en zijde
      if ((w === 'binnen' || w === 'buiten') && (nxw === 'sponning' || nxw === 'sponningmaat')) { sluitVak(); c.set = w === 'binnen' ? 'bi' : 'bu'; nx.used = true; continue; }
      if (w === 'binnensponning' || w === 'binnensponningmaat') { sluitVak(); c.set = 'bi'; continue; }
      if (w === 'buitensponning' || w === 'buitensponningmaat') { sluitVak(); c.set = 'bu'; continue; }
      if ((w === 'vanuit' || w === 'van') && (nxw === 'binnen' || nxw === 'binnenaf' || nxw === 'buiten' || nxw === 'buitenaf') && !isWoord(i + 2, { sponning: 1, sponningmaat: 1 })) {
        sluitVak(); c.kant = nxw.indexOf('binnen') === 0 ? 'binnen' : 'buiten'; nx.used = true; continue;
      }
      if (w === 'binnenzijde' || w === 'buitenzijde') { sluitVak(); c.kant = w === 'binnenzijde' ? 'binnen' : 'buiten'; continue; }
      if (w === 'naar' && (nxw === 'binnen' || nxw === 'buiten')) { if (zetRichting(i + 1, nxw)) { nx.used = true; continue; } t.used = false; continue; }
      if (w === 'binnendraaiend' || w === 'binnendraaiende' || w === 'buitendraaiend' || w === 'buitendraaiende') { if (!zetRichting(i, w.indexOf('binnen') === 0 ? 'binnen' : 'buiten')) t.used = false; continue; }
      if ((w === 'binnen' || w === 'buiten') && vak && vak.vulling) { zetRichting(i, w); continue; }
      // wat er gemeten wordt
      if (HOOGTE[w]) { if (w !== 'hoog' || c.richting !== 'h') nieuweContext('h', 'totaal'); continue; }
      if (BREEDTE[w]) { if (w !== 'breed' || c.richting !== 'b') nieuweContext('b', 'totaal'); continue; }
      if (TOTAAL[w]) { sluitVak(); c.doel = 'totaal'; wisPlek(); continue; }
      if (w === 'deelbreedte' || w === 'deelbreedtes' || w === 'vakbreedte' || w === 'vakbreedtes') { nieuweContext('b', 'deel'); continue; }
      if (w === 'deelhoogte' || w === 'deelhoogtes' || w === 'vakhoogte' || w === 'vakhoogtes') { nieuweContext('h', 'deel'); continue; }
      if (w === 'deelmaat' || w === 'deelmaten' || w === 'kettingmaat' || w === 'kettingmaten') { sluitVak(); c.doel = 'deel'; if (!c.richting) c.richting = 'b'; continue; }
      if (w === 'tussendorpel' || w === 'tussendorpels' || w === 'tussenregel' || w === 'kalf' || w === 'tussenstijl' || w === 'tussenstijlen') {
        var welke = null;
        for (var b = i - 1; b >= Math.max(0, i - 3); b--) { var pw = toks[b].t === 'w' ? toks[b].s : ''; if (/^(bovenste|onderste|eerste|tweede|laatste|hoogste|laagste|linker|rechter)$/.test(pw)) { welke = pw === 'hoogste' ? 'bovenste' : pw === 'laagste' ? 'onderste' : pw; toks[b].used = true; break; } }
        var isTS = w.indexOf('stijl') > 0;
        if (c.doel === 'deel') { c.welke = welke; continue; }
        nieuweContext(isTS ? 'b' : 'h', isTS ? 'hartTS' : 'hartTO'); c.welke = welke;
        continue;
      }
      if (w === 'kruismaat' || w === 'kruismaten' || w === 'diagonaal' || w === 'diagonalen' || w === 'diagonaalmaat') { nieuweContext(null, 'kruis'); continue; }
      if (w === 'd' && nx && nx.t === 'q' && nx.bare && (nx.v === 1 || nx.v === 2)) { if (c.doel !== 'kruis') nieuweContext(null, 'kruis'); c.kruisIdx = nx.v; nx.used = true; continue; }
      if (c.doel === 'kruis' && ORDINAAL[w] && ORDINAAL[w] <= 2) { c.kruisIdx = ORDINAAL[w]; continue; }
      if (w === 'borstwering' || w === 'borstweringhoogte' || w === 'borstweringshoogte') { nieuweContext(null, 'vast'); c.vast = 'borstwering_h'; continue; }
      if (w === 'binnendagkant' || w === 'buitendagkant') { nieuweContext(null, 'vast'); c.vast = w === 'binnendagkant' ? 'dagkant_binnen' : 'dagkant_buiten'; continue; }
      if (w === 'dagkant' && (nxw === 'binnen' || nxw === 'buiten')) { nieuweContext(null, 'vast'); c.vast = 'dagkant_' + nxw; nx.used = true; continue; }
      if (w === 'bovenlicht' || w === 'bovenlichten') {
        var isVak = false;
        for (var f = i + 1; f < Math.min(toks.length, i + 6); f++) { var ft = toks[f]; if (ft.t === 'q' || ft.t === 'p') break; if (ft.t === 'w' && (VULWOORD[ft.s] || ft.s === 'draai' || ft.s === 'draaiend')) { isVak = true; break; } }
        if (isVak) { if (vak && (vak.vulling || vak.plek)) sluitVak(); var vb = vakNodig(i); vb.plek = { bovenlicht: true }; vb.ei = i; continue; }
        nieuweContext('h', 'bovenlicht'); continue;
      }
      // vakken: "vak 2", "het tweede vak", "vak linksonder"
      if (w === 'vak' || w === 'vakje' || w === 'vlak') {
        if (c.doel === 'deel' && nx && nx.t === 'q' && nx.bare) { c.deelIdx = nx.v; nx.used = true; continue; }
        if (c.doel === 'deel' && ORDINAAL[nxw]) { c.deelIdx = ORDINAAL[nxw]; nx.used = true; continue; }
        if (vak && (vak.vulling || vak.plek)) sluitVak();
        var vv = vakNodig(i);
        if (nxw === 'een' || ORDINAAL[nxw]) { plekVan(vv).index = nxw === 'een' ? 1 : ORDINAAL[nxw]; nx.used = true; vv.ei = i + 1; }
        for (var b2 = i - 1; b2 >= Math.max(0, i - 2); b2--) if (toks[b2].t === 'w' && ORDINAAL[toks[b2].s]) { plekVan(vv).index = ORDINAAL[toks[b2].s]; toks[b2].used = true; vv.ai = b2; break; }
        continue;
      }
      if (ORDINAAL[w] && (nxw === 'vak' || nxw === 'vakje')) { t.used = false; continue; }   // "het tweede vak": het woord vak pakt het op
      // hoeken: linksonder, rechtsboven ...
      if (HOEK[w]) {
        var hk = HOEK[w], vs = volgendeSig(i), maatNa = vs >= 0 && toks[vs].t === 'q';
        if (c.doel === 'kruis' && vs >= 0 && (maatNa || (toks[vs].t === 'w' && HOEK[toks[vs].s]))) {   // "kruismaat linksonder rechtsboven 2400"
          c.kruisIdx = (w === 'linksonder' || w === 'rechtsboven' || w === 'onderlinks' || w === 'bovenrechts') ? 1 : 2;
          if (vs >= 0 && toks[vs].t === 'w' && HOEK[toks[vs].s]) toks[vs].used = true;
          continue;
        }
        if (maatNa && !vak) { zetPos(hk[0], i); zetPos(hk[1], i); continue; }
        if (vak && vak.vulling && vak.plek) sluitVak();
        var vh = vakNodig(i);
        if (vh.plek && (vh.plek.index || vh.plek.bovenlicht || (vh.plek.h && vh.plek.v))) { sluitVak(); vh = vakNodig(i); }
        vh.plek = { h: hk[0], v: hk[1] }; vh.ei = Math.max(vh.ei, i);
        continue;
      }
      // draairichting
      if (RICHTWOORD[w]) { if (!zetDraai(i, RICHTWOORD[w])) t.used = false; continue; }
      if ((w === 'l' || w === 'r') && vak && vak.vulling && !vak.draai) { vak.draai = w === 'l' ? 'links' : 'rechts'; vak.ei = i; continue; }
      // vullingen
      var ij = i;   // het laatste woord van de vulling (twee woorden: "vast glas")
      if (w === 'draai' && nxw === 'kiep') { nx.used = true; w = 'draaikiep'; ij = i + 1; }
      if (w === 'dubbele' && /^deur/.test(nxw)) { nx.used = true; w = 'stolpdeuren'; ij = i + 1; }
      if ((w === 'vast' || w === 'vaste') && (nxw === 'glas' || nxw === 'beglazing')) { nx.used = true; w = 'glas'; ij = i + 1; }
      if (w === 'dicht' && nxw === 'paneel') { nx.used = true; w = 'paneel'; ij = i + 1; }
      if ((w === 'draai' || w === 'draaiend' || w === 'draaiende' || w === 'draait') && !(vak && vak.vulling)) {
        if (nxw === 'raam' || nxw === 'deel') { nx.used = true; ij = i + 1; }
        if (nxw === 'links' || nxw === 'rechts') { /* "draai links" = draairaam links */ }
        w = 'draairaam';
      } else if ((w === 'draai' || w === 'draaiend' || w === 'draaiende' || w === 'draait' || w === 'draaien') && vak && vak.vulling) continue;
      if (VULWOORD[w]) {
        var soortV = VULWOORD[w];
        if (vak && vak.vulling) {
          if (soortV === 'dk' && vak.vulling === 'stolp') { vak.stolpDk = true; vak.ei = ij; continue; }
          if (soortV === vak.vulling || (soortV === 'deur' && vak.vulling === 'dubbeldeur')) { vak.ei = ij; continue; }
          sluitVak();
        }
        var nv = vakNodig(i);
        if (!nv.plek && (c.h || c.v) && (c.hIdx >= bronVan || c.vIdx >= bronVan)) { nv.plek = { h: c.h, v: c.v }; nv.ai = Math.min(c.hIdx >= 0 ? c.hIdx : i, c.vIdx >= 0 ? c.vIdx : i); wisPlek(); }   // "links deur ..."
        nv.vulling = soortV; nv.ei = ij;
        continue;
      }
      // links, rechts, boven, onder, midden
      if (POS[w]) {
        var p = POS[w];
        if (vak && vak.vulling && !vak.draai && (p === 'links' || p === 'rechts') && vak.vulling !== 'glas' && vak.vulling !== 'paneel' && vak.vulling !== 'val' && vak.vulling !== 'klep') { vak.draai = p; vak.ei = i; continue; }
        if (vak && !vak.vulling && !(vak.plek && (vak.plek.index || vak.plek.bovenlicht))) { var pl = plekVan(vak); if (p === 'links' || p === 'rechts') pl.h = p; else if (p === 'boven' || p === 'onder') pl.v = p; else { pl.h = pl.h || 'midden'; pl.v = pl.v || 'midden'; } vak.ei = i; continue; }
        if (vak && vak.vulling && !vak.plek) { var pl2 = plekVan(vak); if (p === 'boven' || p === 'onder') pl2.v = p; else if (p === 'midden') { pl2.h = 'midden'; pl2.v = 'midden'; } else pl2.h = p; vak.ei = i; continue; }
        if (vak && vak.vulling) sluitVak();
        zetPos(p, i);
        continue;
      }
      if (w === 'raam' || w === 'ramen' || w === 'gaat' || w === 'draaien') continue;
      if (STOP[w] || EENHEDEN[w] || w === 'laatste') continue;
      t.used = false;   // onbekend woord
    }
    if (!stop) sluitVak();

    // ---- wat over is: onbekend (nooit stil weggooien)
    var run = null, eind = stop ? stopIdx : toks.length;
    function sluitRun() { if (run) { onbekend(toks[run.a].a, toks[run.e].e, run.a, 'niet begrepen: niet geplaatst'); run = null; } }
    for (i = 0; i < eind; i++) {
      var x = toks[i];
      if (!x.used && (x.t === 'w' && !STOP[x.s])) { if (!run) run = { a: i, e: i }; else run.e = i; }
      else if (x.t === 'p' || x.used) sluitRun();
    }
    sluitRun();

    regels.sort(function (a, b) { return a._pos - b._pos; });
    naControle(regels, kzB, opties);
    regels.forEach(function (r, j) {
      r.nr = j + 1; delete r._pos;
      if (r.soort === 'maat' && !r.veld) r._tw.push('geen veld voor deze maat');
      r.zeker = !r._tw.length && r.soort !== 'onbekend';
      r.reden = r._tw.concat(r._noot).join('; ');
      r.aan = !r.gewist && r.zeker && (r.soort === 'maat' ? !!r.veld : r.soort === 'vak' ? r.vak !== null && r.vak !== undefined : false);
      delete r._tw; delete r._noot; delete r.gewist;
    });
    if (regels.length > MAX_REGELS) regels.length = MAX_REGELS;
    return { regels: regels, stop: stop, tekst: org, versie: VERSIE };
  }

  /** Na het ontleden: dubbel ingesproken (de laatste telt), en meer dan 20 % afwijking binnen dezelfde richting of van de maat uit de voorbereiding. */
  function naControle(regels, kz, opties) {
    var laatste = {};
    regels.forEach(function (r, j) {
      if (r.gewist) return;
      var s = r.soort === 'maat' ? r.veld : r.soort === 'vak' && r.vak !== null ? 'vak' + r.vak : null;
      if (!s) return;
      if (laatste[s] !== undefined) {
        var o = regels[laatste[s]];
        if (r._tw.length) { r._tw.push('eerder al ingesproken (' + (o.soort === 'maat' ? getal(o.waarde_mm) + ' mm' : o.vulling) + '): die blijft staan tot je deze aanzet'); return; }   // een twijfelgeval verdringt een zekere regel niet
        o.gewist = true; o._tw.push('later opnieuw ingesproken: de laatste telt');
      }
      laatste[s] = j;
    });
    function basis(s) { s = String(s || ''); var binnen = s.indexOf('vb.') === 0; if (binnen) s = s.substring(3); var bu = s.indexOf('bu_') === 0; if (bu) s = s.substring(3); var as = /^h_/.test(s) ? 'h' : /^b_/.test(s) ? 'b' : ''; return as ? { as: as, groep: (binnen ? 'vb' : '') + (bu ? 'bu' : 'bi') + as } : null; }
    var groepen = {};
    regels.forEach(function (r) { if (r.soort !== 'maat' || !r.veld || r.gewist) return; var b = basis(r.veld); if (!b) return; (groepen[b.groep] = groepen[b.groep] || []).push(r); });
    var verwacht = opties && Array.isArray(opties.verwacht) ? opties.verwacht : null;
    Object.keys(groepen).forEach(function (g) {
      var l = groepen[g], velden = l.map(function (r) { return r.veld; }), extra = [];
      if (kz) Object.keys(kz.velden || {}).forEach(function (s) { var b = basis(s); if (b && b.groep === g && velden.indexOf(s) < 0) { var w = M.heel(waardeVan(kz, s)); if (w) extra.push(w); } });
      l.forEach(function (r) {
        var ander = l.filter(function (x) { return x !== r; }).map(function (x) { return x.waarde_mm; }).concat(extra).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; });
        if (ander.length) {
          var med = ander.length % 2 ? ander[(ander.length - 1) / 2] : (ander[ander.length / 2 - 1] + ander[ander.length / 2]) / 2;
          if (med > 0 && Math.abs(r.waarde_mm - med) / med > GRENS_AFWIJKING) r._tw.push('wijkt meer dan 20 % af van de andere ' + (basis(r.veld).as === 'h' ? 'hoogtes' : 'breedtes') + ' (rond ' + getal(med) + ' mm)');
        }
        var vw = verwacht ? Number(verwacht[basis(r.veld).as === 'b' ? 0 : 1]) : 0;
        if (vw > 0 && Math.abs(r.waarde_mm - vw) / vw > GRENS_AFWIJKING) r._tw.push('wijkt meer dan 20 % af van de voorbereiding (' + getal(vw) + ' mm)');
      });
    });
  }

  // ------------------------------------------------------------------ 6. van voorstel naar wijzigingen (in de vorm van de wachtrij van de app)
  /** De wijzigingen voor de regels die aan staan. Velden: { soort: 'veld', veld, waarde }. Onderdelen: { soort: 'onderdeel', oid (null = nieuw), onderdeel, ... }.
      Alles in opslagvorm (vanuit buiten): een vak vanuit binnen is hier al gespiegeld; de app moet het niet nog eens spiegelen.
      kozijn, basis en een nieuw oid vult de app zelf in. */
  function wijzigingen(kozijn, regels, opties) {
    var kz = normaal(kozijn), r = [];
    (regels || []).forEach(function (x) {
      if (!x || !x.aan) return;
      if (x.soort === 'maat' && x.veld) {
        if (x.veld.indexOf('positie:') === 0 && x.onderdeel) {
          var o = kz ? kz.onderdelen.filter(function (y) { return y.id === x.onderdeel.oid; })[0] : null;
          if (!o) return;
          r.push({ soort: 'onderdeel', oid: o.id, onderdeel: o.soort, positie: String(x.waarde_mm), vanaf: x.onderdeel.vanaf, opm: o.opm || '' });
          return;
        }
        r.push({ soort: 'veld', veld: x.veld, waarde: String(x.waarde_mm) });
        return;
      }
      if (x.soort === 'vak' && x.vulling && x.onderdeel) {
        var w;
        if (x.onderdeel.oid) {
          var oo = kz ? kz.onderdelen.filter(function (y) { return y.id === x.onderdeel.oid; })[0] : null;
          w = { soort: 'onderdeel', oid: x.onderdeel.oid, onderdeel: 'Vulling', positie: '', vanaf: '', opm: oo ? oo.opm || '' : '', vulling: x.vulling, draait: x.richting || '' };
        } else w = { soort: 'onderdeel', oid: null, onderdeel: 'Vulling', positie: '', vanaf: '', opm: '', vx: x.onderdeel.vx, vy: x.onderdeel.vy, vulling: x.vulling, draait: x.richting || '', tek: true };
        if (x.zijde === 'binnen') { var oid = w.oid; w = V.spiegelOnderdeel(w); w.oid = oid; }
        r.push(w);
      }
    });
    return r;
  }
  /** Overnemen als een stap: koppel = { wijzig: function (w) (de app zet hem in de wachtrij), stapBegin, stapEind (een stap Terug), nieuwId }.
      Geeft { aantal, nrs (de nummers van de overgenomen regels) }. */
  function overnemen(kozijn, regels, koppel) {
    koppel = koppel || {};
    var aan = (regels || []).filter(function (x) { return x && x.aan; }), w = wijzigingen(kozijn, aan);
    if (!w.length) return { aantal: 0, nrs: [] };
    if (koppel.stapBegin) koppel.stapBegin();
    try {
      w.forEach(function (x) { if (!x.oid && x.soort === 'onderdeel' && koppel.nieuwId) x.oid = koppel.nieuwId(); if (koppel.wijzig) koppel.wijzig(x); });
    } finally { if (koppel.stapEind) koppel.stapEind(); }
    return { aantal: w.length, nrs: aan.filter(function (x) { return (x.soort === 'maat' && x.veld) || x.soort === 'vak'; }).map(function (x) { return x.nr; }) };
  }
  /** Een stand van een kozijn in het geheugen bijwerken met de wijzigingen (voor de proefpagina en de toets; de app gebruikt zijn eigen wachtrij). */
  function pasToe(kozijn, w) {
    w.forEach(function (x) {
      if (x.soort === 'veld') { kozijn.velden[x.veld] = { w: x.waarde }; return; }
      var o = kozijn.onderdelen.filter(function (y) { return y.id === x.oid; })[0];
      if (!o) { o = { id: x.oid, soort: x.onderdeel }; kozijn.onderdelen.push(o); }
      ['positie', 'vanaf', 'opm', 'vulling', 'draait', 'vx', 'vy', 'tek'].forEach(function (s) { if (x[s] !== undefined) o[s] = x[s]; });
    });
    return kozijn;
  }

  // ------------------------------------------------------------------ 7. opnames bewaren (alleen tekst, nooit geluid)
  function nieuwOpnameId() { return 'sp' + Date.now().toString(36) + Math.random().toString(36).substring(2, 8); }
  /** Een opname: { id, tijd (ISO), tekst (volledig), zijde, regels: [{ nr, soort, veld, label, mm, vak, vulling, draai, richting, bron, zeker, reden, over }] }. */
  function opname(tekst, regels, nrs, extra) {
    var over = {}; (nrs || []).forEach(function (n) { over[n] = true; });
    var o = { id: nieuwOpnameId(), tijd: new Date().toISOString(), tekst: String(tekst || '').substring(0, MAX_TEKST), zijde: extra && extra.zijde === 'binnen' ? 'binnen' : 'buiten',
      regels: (regels || []).slice(0, MAX_REGELS).map(function (r) { return { nr: r.nr, soort: r.soort, veld: r.veld || '', label: r.label || '', mm: r.waarde_mm === null ? null : r.waarde_mm, vak: r.vak === null || r.vak === undefined ? null : r.vak, vulling: r.vulling || '', draai: r.draai || '', richting: r.richting || '', bron: r.bron || '', zeker: !!r.zeker, reden: r.reden || '', over: !!over[r.nr] }; }) };
    if (extra && extra.uit) o.regels.forEach(function (g) { var u = extra.uit[g.nr]; if (u && UIT_TEKST[u.uit]) { g.uit = u.uit; if (u.gehoord > 0) g.gehoord = Math.round(u.gehoord); } });   // 1.2.5 (wens 78)
    if (extra && extra.rol) o.rol = String(extra.rol).substring(0, 10);
    if (extra && extra.pc) o.pc = String(extra.pc).substring(0, 60);
    return o;
  }
  /** Samenvoegen van twee lijsten opnames (maps id -> opname): aanvullen, nooit iets weg; dezelfde id = dezelfde opname (de eerste blijft). */
  function samenvoegen(a, b) {
    var r = {}, x;
    a = a || {}; b = b || {};
    for (x in a) if (a.hasOwnProperty(x)) r[x] = a[x];
    for (x in b) if (b.hasOwnProperty(x) && !r.hasOwnProperty(x)) r[x] = b[x];
    return r;
  }
  function tekst(x, n) { return String(x === undefined || x === null ? '' : x).substring(0, n); }
  /** Nakijken bij het inlezen van een bestand: alleen bekende velden, met een lengte; geeft een schone map (of {}). */
  function controleer(x) {
    var r = {};
    if (!x || typeof x !== 'object' || Array.isArray(x)) return r;
    Object.keys(x).slice(0, MAX_OPNAMES).forEach(function (id) {
      var o = x[id];
      if (!/^[A-Za-z0-9_\-]{4,64}$/.test(id) || !o || typeof o !== 'object') return;
      var y = { id: id, tijd: tekst(o.tijd, 30), tekst: tekst(o.tekst, MAX_TEKST), zijde: o.zijde === 'binnen' ? 'binnen' : 'buiten', regels: [] };
      if (o.rol) y.rol = tekst(o.rol, 10);
      if (o.pc) y.pc = tekst(o.pc, 60);
      (Array.isArray(o.regels) ? o.regels : []).slice(0, MAX_REGELS).forEach(function (g) {
        if (!g || typeof g !== 'object') return;
        y.regels.push({ nr: Number(g.nr) || 0, soort: ['maat', 'vak', 'onbekend'].indexOf(g.soort) >= 0 ? g.soort : 'onbekend', veld: tekst(g.veld, 140), label: tekst(g.label, 200),
          mm: isFinite(Number(g.mm)) && g.mm !== null && g.mm !== '' ? Math.round(Number(g.mm)) : null, vak: isFinite(Number(g.vak)) && g.vak !== null && g.vak !== '' ? Number(g.vak) : null,
          vulling: tekst(g.vulling, 60), draai: g.draai === 'links' || g.draai === 'rechts' ? g.draai : '', richting: g.richting === 'binnen' || g.richting === 'buiten' ? g.richting : '',
          bron: tekst(g.bron, 400), zeker: !!g.zeker, reden: tekst(g.reden, 400), over: !!g.over });
        var y2 = y.regels[y.regels.length - 1];   // 1.2.5 (wens 78): wat ermee gedaan is (vrij veld, alleen als het er is)
        if (typeof g.uit === 'string' && UIT_TEKST.hasOwnProperty(g.uit)) y2.uit = g.uit;
        if (isFinite(Number(g.gehoord)) && Number(g.gehoord) > 0) y2.gehoord = Math.round(Number(g.gehoord));
      });
      r[id] = y;
    });
    return r;
  }
  /** De opnames als lijst, oudste eerst. */
  function lijst(map) { return Object.keys(map || {}).map(function (k) { return map[k]; }).sort(function (a, b) { return String(a.tijd) < String(b.tijd) ? -1 : String(a.tijd) > String(b.tijd) ? 1 : 0; }); }

  // ------------------------------------------------------------------ 8. de spraakherkenning van de browser (of niet)
  function herkenningKlasse(venster) { var W = venster || window; return W.SpeechRecognition || W.webkitSpeechRecognition || null; }
  /** Een herkenner: { kan, aan, start(), stop() }. opties: { venster, opTussen(tekst), opDefinitief(tekst), opFout(code, melding), opStop() }. */
  function herkenner(opties) {
    opties = opties || {};
    var SR = herkenningKlasse(opties.venster), h = { kan: !!SR, aan: false, geweigerd: false, start: function () { return false; }, stop: function () { } };
    if (!SR) return h;
    var rec = null, herstart = 0;
    function melding(code) {
      if (code === 'not-allowed' || code === 'service-not-allowed') return 'De microfoon mag niet gebruikt worden (of de spraakherkenning staat uit). Typ in het tekstvak, of gebruik de microfoontoets van je toetsenbord.';
      if (code === 'network') return 'Geen verbinding voor de spraakherkenning. Zonder internet: typ, of gebruik de microfoontoets van je toetsenbord.';
      if (code === 'audio-capture') return 'Geen microfoon gevonden.';
      if (code === 'language-not-supported') return 'Nederlands wordt hier niet herkend. Typ in het tekstvak.';
      if (code === 'no-speech') return '';
      return 'De spraakherkenning stopte (' + code + ').';
    }
    h.start = function () {
      if (h.aan) return true;
      try {
        rec = new SR();
        rec.lang = 'nl-NL'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
        rec.onresult = function (e) {
          var tus = '';
          for (var i = e.resultIndex; i < e.results.length; i++) {
            var x = e.results[i];
            if (x.isFinal) { if (opties.opDefinitief) opties.opDefinitief(x[0].transcript); }
            else tus += x[0].transcript;
          }
          if (opties.opTussen) opties.opTussen(tus);
          if (e.results.length) herstart = 0;   // 1.2.6 (T2): er is iets gehoord: de teller voor het herstarten na een stilte weer op 0
        };
        rec.onerror = function (e) {
          var code = e && e.error ? e.error : 'onbekend';
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture' || code === 'language-not-supported') { h.aan = false; h.geweigerd = code !== 'language-not-supported'; }
          if (code === 'network') h.aan = false;
          if (code !== 'no-speech' && code !== 'aborted') h.reden = code;   // 1.2.6 (T3): de reden bewaren (geen toestemming, geen verbinding, geen microfoon)
          var m = melding(code);
          if (m && opties.opFout) opties.opFout(code, m);
        };
        rec.onend = function () {
          if (h.aan && herstart < 30) { herstart++; try { rec.start(); return; } catch (x) { } }   // sommige toestellen stoppen na een stilte: dan weer aan
          if (h.aan && opties.opFout) { h.reden = 'stilte'; opties.opFout('stilte', 'De microfoon is uitgegaan na een lange stilte. Tik op de microfoon om verder te gaan.'); }   // 1.2.6 (T2): niet stil uit
          h.aan = false; if (opties.opStop) opties.opStop();
        };
        h.aan = true; herstart = 0; h.reden = '';
        rec.start();
        return true;
      } catch (x) { h.aan = false; h.reden = 'start'; if (opties.opFout) opties.opFout('start', 'De spraakherkenning start niet op dit toestel. Typ in het tekstvak.'); return false; }
    };
    h.stop = function () { h.aan = false; if (rec) { try { rec.stop(); } catch (x) { } } };
    return h;
  }

  // ------------------------------------------------------------------ 9. de uitleg voor de gebruiker
  var VOORBEELDEN = [
    'Hoogte. Links 2 meter, rechts 2,5 meter, midden 2 meter 30.',
    'Breedte boven 1 meter 20, onder 1210, midden 1205.',
    'Van onderkant tot hart tussendorpel: links 1,80, rechts 1,83, midden 1,83.',
    'Deelbreedte links 900, rechts 300. Bovenlicht links 480.',
    'Kruismaat 2400 en 2410.',
    'Vanuit binnen, buiten sponning, hoogte links 2050.',
    'Het vak linksonder is een deur, linksdraaiend, naar binnen.',
    'Vak rechtsboven draaikiep rechts. Rechtsonder paneel. Bovenlicht vast glas.'
  ];
  var UITLEG = [
    'Druk op de microfoon en spreek de maten in terwijl je meet. Geen microfoonknop of werkt hij niet? Typ dan in het tekstvak, of gebruik de microfoontoets van je toetsenbord (dicteren).',
    'Zeg eerst wat je meet (hoogte, breedte, tot hart tussendorpel, deelbreedte, bovenlicht, kruismaat), dan de plek en de maat. Dat blijft gelden tot je iets anders noemt. Maten mogen in meter, centimeter of millimeter: "2 meter 30", "2,3 meter", "2300".',
    'Stuurwoorden: "binnen sponning" of "buiten sponning", "vanuit binnen" of "vanuit buiten", "volgende" (nieuw onderwerp), "wis laatste" (de vorige regel uit), "stop" (microfoon uit).',
    'De spraakherkenning van je toestel of browser zet het geluid om in tekst. Daarvoor stuurt die het geluid meestal naar een dienst op internet: zonder internet werkt de microfoon vaak niet. Typen of dicteren werkt altijd; het voorstel maken gebeurt op het toestel zelf. De app bewaart alleen de tekst, nooit het geluid.',
    'Je krijgt eerst een voorstel. Kijk het altijd na: twijfel staat in oranje en staat uit; zet een regel zelf aan als hij klopt. Pas na Overnemen staat het in het blad, en met Terug draai je dat in een keer terug. De tekst blijft bij het kozijn bewaard, zodat je later kunt nakijken wat er gezegd is.'
  ];

  // ------------------------------------------------------------------ 10. het scherm (een blok dat de app ergens neerzet)
  function el(tag, at, kids) {
    var e = document.createElement(tag), x;
    for (x in (at || {})) if (at.hasOwnProperty(x) && at[x] !== null && at[x] !== undefined) { if (x === 'class') e.className = at[x]; else if (x === 'text') e.textContent = at[x]; else if (/^on/.test(x)) e.addEventListener(x.substring(2), at[x]); else e.setAttribute(x, at[x]); }
    (Array.isArray(kids) ? kids : kids === undefined || kids === null ? [] : [kids]).forEach(function (k) { if (k === null || k === undefined) return; e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return e;
  }
  /** 1.1: de tijd van een opname in de tijd van het toestel (de opname bewaart hem als ISO in UTC). */
  function tijdTekst(s) { var d = new Date(s || ''), z = function (n) { return (n < 10 ? '0' : '') + n; }; return isNaN(d.getTime()) ? String(s || '').replace('T', ' ').substring(0, 16) : z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  /** De tekst van een regel voor de lijst. */
  function regelTekst(r) {
    if (r.soort === 'maat') return (r.label || 'maat') + ': ' + getal(r.waarde_mm) + ' mm' + (r.oud ? ' (nu ' + r.oud + ')' : '');
    if (r.soort === 'vak') return (r.vakNaam || 'vak ?') + ': ' + (r.vulling || '?') + (r.richting ? ', naar ' + r.richting + ' draaiend' : '') + (r.oud ? ' (nu ' + r.oud + ')' : '');
    return 'Niet geplaatst' + (r.waarde_mm ? ' (' + getal(r.waarde_mm) + ' mm)' : '');
  }
  /** Het blok Inspreken. opties: {
        kozijn: function () -> het kozijn (opgeslagen vorm), zijde: function () -> 'buiten'|'binnen', verwacht: function () -> [b, h] of null,
        overnemen: function (regels) -> { aantal, nrs } (de app roept Spraak.overnemen aan met zijn koppel), bewaar: function (opname),
        opnames: function () -> lijst opnames (om te tonen), venster: (voor de toets) }
      Geeft { blok, herkenner, tekstvak, ververs() }. */
  function paneel(houder, opties) {
    opties = opties || {};
    function kz() { return typeof opties.kozijn === 'function' ? opties.kozijn() : opties.kozijn || null; }
    function zijde() { return typeof opties.zijde === 'function' ? opties.zijde() : opties.zijde || 'buiten'; }
    function verwacht() { return typeof opties.verwacht === 'function' ? opties.verwacht() : opties.verwacht || null; }
    var voorstel = { regels: [] }, tussen = '', klok = null;
    var tv = el('textarea', { class: 'spraak-tekst', 'data-spraak': 'tekst', rows: '4', spellcheck: 'false', 'aria-label': 'Gehoorde of getypte tekst', placeholder: 'Spreek in, typ, of gebruik de microfoontoets van je toetsenbord. Bijvoorbeeld: hoogte links 2 meter, rechts 2,5 meter, midden 2 meter 30.' });
    var tusV = el('div', { class: 'spraak-tussen zacht klein', 'data-spraak': 'tussen', 'aria-live': 'polite' });
    var stand = el('div', { class: 'spraak-stand klein', 'data-spraak': 'stand', 'aria-live': 'polite' });
    var lijstV = el('div', { class: 'spraak-voorstel', 'data-spraak': 'voorstel' });
    var mic = el('button', { type: 'button', class: 'knop spraak-mic', 'data-spraak': 'mic', 'aria-pressed': 'false' }, 'Microfoon aan');
    var maak = el('button', { type: 'button', class: 'knop', 'data-spraak': 'ontleed' }, 'Voorstel maken');
    var neem = el('button', { type: 'button', class: 'knop hoofd', 'data-spraak': 'overnemen', disabled: 'disabled' }, 'Overnemen');
    var leeg = el('button', { type: 'button', class: 'knop', 'data-spraak': 'leeg' }, 'Leegmaken');
    var uitleg = el('details', { class: 'spraak-uitleg' }, [el('summary', null, 'Hoe werkt inspreken?')].concat(UITLEG.map(function (p) { return el('p', { class: 'klein' }, p); }), [el('p', { class: 'klein' }, 'Voorbeelden:'), el('ul', { class: 'klein' }, VOORBEELDEN.map(function (v) { return el('li', null, v); }))]));
    var opnV = el('div', { class: 'spraak-opnames', 'data-spraak': 'opnames' });
    var h = herkenner({
      venster: opties.venster,
      opTussen: function (t) { tussen = t; tusV.textContent = t ? 'Hoort: ' + t : ''; },
      opDefinitief: function (t) {
        tv.value = (tv.value && !/\s$/.test(tv.value) ? tv.value + ' ' : tv.value) + String(t).trim();
        tusV.textContent = '';
        if (/\bstop\.?\s*$/i.test(String(t).trim())) h.stop();
        later();
      },
      opFout: function (code, m) { zet(m, 'fout'); if (!h.aan) knop(); },
      opStop: function () { knop(); }
    });
    function zet(t, soort) { stand.textContent = t || ''; stand.className = 'spraak-stand klein' + (soort ? ' ' + soort : ''); }
    function knop() { mic.textContent = h.aan ? 'Microfoon uit' : 'Microfoon aan'; mic.setAttribute('aria-pressed', h.aan ? 'true' : 'false'); mic.classList.toggle('aan', h.aan); }
    if (!h.kan) { mic.disabled = true; mic.hidden = true; zet('Dit toestel of deze browser heeft geen spraakherkenning voor de site. Typ in het tekstvak, of gebruik de microfoontoets van je toetsenbord.', 'let'); }
    mic.addEventListener('click', function () {
      if (h.aan) { h.stop(); knop(); return; }
      if (h.start()) { zet('Luistert ... spreek in. Zeg "stop" of druk nog eens om te stoppen.', ''); }
      knop();
    });
    function later() { clearTimeout(klok); klok = setTimeout(ververs, 250); }
    tv.addEventListener('input', later);
    maak.addEventListener('click', ververs);
    leeg.addEventListener('click', function () { tv.value = ''; ververs(); });
    neem.addEventListener('click', function () {
      if (!tv.value.trim()) return;
      ververs();
      var res = opties.overnemen ? opties.overnemen(voorstel.regels.filter(function (r) { return r.aan; })) : { aantal: 0, nrs: [] };
      res = res || { aantal: 0, nrs: [] };
      if (opties.bewaar) opties.bewaar(opname(tv.value, voorstel.regels, res.nrs, { zijde: zijde() }));
      zet(res.aantal ? res.aantal + (res.aantal === 1 ? ' wijziging' : ' wijzigingen') + ' overgenomen. Terug draait dit in een keer terug. De tekst is bij het kozijn bewaard.' : 'Niets overgenomen; de tekst is wel bewaard.', 'ok');
      tv.value = ''; voorstel = { regels: [] }; toonVoorstel(); toonOpnames();
    });
    function ververs() {
      clearTimeout(klok);
      voorstel = ontleed(tv.value, kz(), { zijde: zijde(), verwacht: verwacht() });
      toonVoorstel();
      return voorstel;
    }
    function toonVoorstel() {
      lijstV.textContent = '';
      var rs = voorstel.regels;
      if (!rs.length) { lijstV.appendChild(el('p', { class: 'zacht klein' }, tv.value.trim() ? 'Nog niets herkend.' : 'Hier komt het voorstel.')); neem.disabled = true; return; }
      rs.forEach(function (r) {
        var vink = el('input', { type: 'checkbox', 'data-nr': String(r.nr), 'aria-label': 'Regel ' + r.nr + ' overnemen' });
        vink.checked = !!r.aan;
        if (r.soort === 'onbekend' || (r.soort === 'maat' && !r.veld) || (r.soort === 'vak' && (r.vak === null || r.vak === undefined))) vink.disabled = true;
        vink.addEventListener('change', function () { r.aan = vink.checked; telAan(); });
        lijstV.appendChild(el('label', { class: 'spraak-regel' + (r.zeker ? '' : ' twijfel') + (r.soort === 'onbekend' ? ' onbekend' : ''), 'data-soort': r.soort }, [
          vink,
          el('span', { class: 'spraak-wat' }, [el('span', { class: 'spraak-veld' }, regelTekst(r)), el('span', { class: 'spraak-bron zacht klein' }, 'gehoord: "' + r.bron + '"'),
            r.reden ? el('span', { class: 'spraak-reden klein' }, (r.zeker ? '' : 'twijfel: ') + r.reden) : null])
        ]));
      });
      telAan();
    }
    function telAan() { var n = voorstel.regels.filter(function (r) { return r.aan; }).length; neem.disabled = !tv.value.trim(); neem.textContent = 'Overnemen (' + n + ')'; }
    function toonOpnames() {
      opnV.textContent = '';
      var l = opties.opnames ? opties.opnames() || [] : [];
      if (!l.length) return;
      opnV.appendChild(el('div', { class: 'zacht klein' }, 'Eerder ingesproken bij dit kozijn (' + l.length + '):'));
      l.slice().reverse().slice(0, 20).forEach(function (o) {
        var n = (o.regels || []).filter(function (r) { return r.over; }).length;
        opnV.appendChild(el('details', { class: 'spraak-opname klein' }, [el('summary', null, tijdTekst(o.tijd) + ' · ' + n + ' overgenomen'), el('p', null, o.tekst),
          el('ul', null, (o.regels || []).map(function (r) { return el('li', null, (r.over ? 'overgenomen: ' : 'niet overgenomen: ') + (r.soort === 'maat' ? (r.label || r.veld) + ' ' + getal(r.mm) + ' mm' : r.soort === 'vak' ? 'vak ' + (r.vak === null ? '?' : r.vak + 1) + ' ' + r.vulling + (r.richting ? ', naar ' + r.richting : '') : '"' + r.bron + '"')); }))]));
      });
    }
    var blok = el('div', { class: 'spraak', 'data-spraak': 'blok' }, [uitleg, el('div', { class: 'knoppenrij spraak-knoppen' }, [mic, maak, leeg]), stand, tusV, tv, lijstV, el('div', { class: 'knoppenrij' }, [neem]), opnV]);
    if (houder) houder.appendChild(blok);
    toonVoorstel(); toonOpnames();
    return { blok: blok, herkenner: h, tekstvak: tv, ververs: ververs, voorstel: function () { return voorstel; }, toonOpnames: toonOpnames, stop: function () { h.stop(); knop(); } };
  }


  // ------------------------------------------------------------------ 11. 1.2.3 (wens 74): live inspreken op het werkvlak
  /** Een ronde live inspreken. De tekst groeit (tussenresultaten en definitieve stukken); na elke stap een nieuw voorstel.
      Per veld een voorstel (de maat staat nog niet in het blad): weghalen, veranderen, bij twijfel houden; botst hij met een maat die er al stond,
      dan kies je welke blijft. opslaan() geeft de regels voor Spraak.overnemen (een stap Terug) en de opname (de tekst).
      opties = { kozijn(), zijde(), verwacht() } (zoals bij paneel). */
  function live(opties) {
    opties = opties || {};
    function f(x) { return typeof x === 'function' ? x() : x; }
    var r = { tekst: '', tussen: '', regels: [], stop: false, weg: {}, eigen: {}, keuze: {}, houd: {} };
    r.alles = function () { return (r.tekst + (r.tussen ? ' ' + r.tussen : '')).trim(); };
    r.ververs = function () {
      var v = ontleed(r.alles(), f(opties.kozijn), { zijde: f(opties.zijde) || 'buiten', verwacht: f(opties.verwacht) || null });
      r.regels = v.regels; r.stop = v.stop; return r;
    };
    /** Een stuk gehoorde tekst erbij: definitief = vast in de tekst, anders het lopende tussenresultaat (vervangt het vorige). */
    r.voeg = function (t, definitief) {
      t = String(t || '').trim();
      if (definitief) { t = zonderHerhaling(r.tekst, t); if (t) r.tekst = (r.tekst ? r.tekst + ' ' : '') + t; r.tussen = ''; } else r.tussen = t;
      return r.ververs();
    };
    /** 1.2.5: sommige toestellen geven na een herstart (stilte) het laatste stuk nog een keer, of de hele tekst opnieuw: wat al vaststaat niet dubbel. */
    function zonderHerhaling(oud, t) {
      function nm(x) { return plat(x).replace(/[.,;:!?]+$/, ''); }
      var a = String(oud).split(/\s+/).filter(Boolean).map(nm), w = String(t).split(/\s+/).filter(Boolean), b = w.map(nm);
      if (!a.length || !b.length) return t;
      if (b.length >= 3 && b.length <= a.length && a.slice(a.length - b.length).join(' ') === b.join(' ')) return '';   // precies het laatste stuk nog een keer
      if (b.length > a.length && b.slice(0, a.length).join(' ') === a.join(' ')) return w.slice(a.length).join(' ');   // de hele tekst opnieuw, met iets erbij
      for (var n = Math.min(a.length, b.length - 1); n >= 3; n--) if (a.slice(a.length - n).join(' ') === b.slice(0, n).join(' ')) return w.slice(n).join(' ');   // het begin overlapt het eind
      return t;
    }
    function oud(veld) { var k = f(opties.kozijn); return k ? M.heel(waardeVan(k, veld)) || null : null; }
    /** De voorstellen per veld (een maat met een veld in het blad; posities van een TS/TO en vullingen niet: die staan in regels()). */
    r.voorstellen = function () {
      var per = {}, volg = [];
      r.regels.forEach(function (g) {
        if (g.soort !== 'maat' || !g.veld || g.veld.indexOf('positie:') === 0 || !(g.waarde_mm > 0) || /gewist met|later opnieuw ingesproken/.test(g.reden || '')) return;
        if (!per[g.veld]) volg.push(g.veld);
        if (!per[g.veld] || g.aan || !per[g.veld].aan) per[g.veld] = g;
      });
      return volg.filter(function (s) { return !r.weg[s]; }).map(function (s) {
        var g = per[s], eigen = r.eigen.hasOwnProperty(s), mm = eigen ? r.eigen[s] : g.waarde_mm, o = oud(s);
        return { veld: s, label: g.label, mm: mm, oud: o, twijfel: !g.aan && !eigen && !r.houd[s], reden: g.reden || '', botsing: !!o && o !== mm, keuze: r.keuze[s] || '', eigen: eigen, nr: g.nr };
      });
    };
    r.voorstel = function (veld) { return r.voorstellen().filter(function (x) { return x.veld === veld; })[0] || null; };
    r.weghalen = function (veld) { r.weg[veld] = true; return r; };
    r.veranderen = function (veld, mm) { mm = Math.round(Number(mm)); if (!(mm > 0)) return false; r.eigen[veld] = mm; delete r.weg[veld]; return true; };
    r.houden = function (veld) { r.houd[veld] = true; return r; };
    /** Bij een botsing: 'spraak' (de ingesproken maat) of 'oud' (de maat die er al stond). Zonder veld: voor alle botsingen. */
    r.kies = function (veld, welke) {
      if (veld) { r.keuze[veld] = welke; return r; }
      r.voorstellen().forEach(function (x) { if (x.botsing) r.keuze[x.veld] = welke; });
      return r;
    };
    /** De botsingen die nog een keuze nodig hebben (alleen voorstellen die meegaan: geen twijfel die niet gehouden is). */
    r.open = function () { return r.voorstellen().filter(function (x) { return x.botsing && !x.twijfel && !x.keuze; }); };
    /** De regels om over te nemen (aan = gaat het blad in). Een voorstel dat weg is, twijfel die niet gehouden is of 'oud' gekozen: uit. Zelfde maat als er al stond: uit (geen wijziging). */
    r.opslaan = function () {
      var vs = {}; r.voorstellen().forEach(function (x) { vs[x.veld] = x; });
      return r.regels.map(function (g) {
        var c = {}, y; for (y in g) if (g.hasOwnProperty(y)) c[y] = g[y];
        if (g.soort === 'maat' && g.veld && g.veld.indexOf('positie:') !== 0) {
          var x = vs[g.veld];
          c.aan = !!x && x.nr === g.nr && !x.twijfel && x.keuze !== 'oud' && x.mm !== x.oud;
          if (x && x.nr === g.nr) c.waarde_mm = x.mm;
        }
        return c;
      });
    };
    /** 1.2.5 (wens 78): per regel (nr) wat ermee gedaan is, voor de opname: { uit, gehoord } (gehoord = de ingesproken maat als die is aangepast). */
    r.uitkomst = function () {
      var vs = {}, res = {};
      r.voorstellen().forEach(function (x) { vs[x.veld] = x; });
      r.regels.forEach(function (g) {
        var u, gh = null;
        if (/later opnieuw ingesproken/.test(g.reden || '')) u = 'vervangen';
        else if (/gewist met/.test(g.reden || '')) u = 'gewist';
        else if (g.soort === 'maat' && g.veld && g.veld.indexOf('positie:') !== 0 && g.waarde_mm > 0) {
          var x = vs[g.veld];
          if (r.weg[g.veld]) u = 'weg';
          else if (!x || x.nr !== g.nr) u = g.aan ? 'vervangen' : 'twijfel';   // een kaal getal dat het niet haalde: twijfel
          else if (x.keuze === 'oud') u = 'oud';   // 1.2.6 (T5): Oude houden, ook bij twijfel
          else if (x.twijfel) u = 'twijfel';
          else if (x.mm === x.oud) u = 'zelfde';
          else if (x.eigen && x.mm !== g.waarde_mm) { u = 'aangepast'; gh = g.waarde_mm; }
          else u = 'over';
        } else u = g.aan ? 'over' : 'niet';
        res[g.nr] = { uit: u, gehoord: gh };
      });
      return res;
    };
    r.leeg = function () { return !r.alles(); };
    return r;
  }
  /** 1.2.5 (wens 78): wat er met een ingesproken regel gedaan is, in woorden. */
  var UIT_TEKST = { over: 'overgenomen', aangepast: 'aangepast', weg: 'weggehaald', vervangen: 'later opnieuw ingesproken', twijfel: 'twijfel, niet overgenomen',
    oud: 'de maat die er al stond gehouden', zelfde: 'stond er al zo', gewist: 'gewist', niet: 'niet overgenomen' };
  function uitTekst(g) { return g && g.uit && UIT_TEKST[g.uit] ? UIT_TEKST[g.uit] + (g.uit === 'aangepast' && g.gehoord ? ' (gehoord ' + getal(g.gehoord) + ')' : '') : g && g.over ? 'overgenomen' : 'niet overgenomen'; }
  window.Spraak = {
    VERSIE: VERSIE, VELD: VELD, UITLEG: UITLEG, VOORBEELDEN: VOORBEELDEN, GRENS_AFWIJKING: GRENS_AFWIJKING,
    plat: plat, telwoord: telwoord, ontleed: ontleed, wijzigingen: wijzigingen, overnemen: overnemen, pasToe: pasToe,
    opname: opname, samenvoegen: samenvoegen, controleer: controleer, lijst: lijst,
    kanHerkennen: function (venster) { return !!herkenningKlasse(venster); }, herkenner: herkenner, paneel: paneel, regelTekst: regelTekst, live: live, uitTekst: uitTekst, UIT_TEKST: UIT_TEKST
  };
})();
