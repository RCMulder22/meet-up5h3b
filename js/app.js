/* Inmeten 0.4 (online) - de schermen voor kantoor (pc) en bouw (telefoon), helemaal in de browser, zonder server en zonder inloggen.
   Alles wat iemand intypt komt als tekst in de pagina (textContent), nooit als HTML.
   De gegevens staan op dit toestel (opslag.js); delen tussen kantoor en bouw gaat met een projectbestand (exporteren en inlezen).
   Een botsing wordt gemeld, nooit stil overschreven. De maatregels staan in maten.js. */
'use strict';
(function () {
  var VERSIE = '1.2.7';
  var V = window.Vorm, O = window.Opmeting, KP = window.Koppel, FA = window.Fase, OPN = window.Opname;
  var KP_KLEUR = '#3f6f8f';   // 1.2.3 (T10): geen paars meer   // 0.8: koppellijnen
  var P0_KLEUR = '#1b7a4a';   // 1.1 (wens 46): de peil-0-lijn van een gevel
  var ONDEXTRA = ['f', 'begin', 'eind', 'vx', 'vy', 'vulling', 'tek', 'boogsoort', 'breedte', 'diepte', 'dieptemaat', 'dieptevanaf', 'hout', 'zijde', 'werk', 'staand', 'liggend', 'roedesoort', 'plek', 'draait'];   // 1.0 wens 39: draait (binnen/buiten)
  var ROLSLEUTEL = 'inmeten-rol';
  function leesRol() { try { var r = localStorage.getItem(ROLSLEUTEL); if (r === 'KAN' || r === 'BOUW') return r; } catch (e) { } return null; }
  var ROL = leesRol();
  var M = window.Maten;
  var S = {
    sessie: null, stand: null, proj: null, projId: null, bewaardOp: null,
    wachtrij: [], conflicten: [], bezig: false, laatsteSync: null, syncFout: '',
    route: { naam: 'projecten' }, doekStand: {}, gekozen: null, modus: 'kiezen', toonVoorstellen: true,
    filter: 'alle', archief: false, klaar: {}, dialoog: false,
    // 0.5: meerdere kozijnen gekozen (wens 24), een stap terug, Stretch (wens 15), de zijde in de gevel (wens 22), kruismaat kiezen (wens 20)
    keuze: [], meerKiezen: false, terug: null, stretch: null, gevelZijde: {}, kruisKies: null
  };
  // 0.9 (wens 29): het project van kantoor in vijf tabbladen; elke tab naar rechts bouwt voort op de vorige
  var PTABS = [['tekeningen', 'Tekeningen'], ['kozijnen', 'Kozijnen'], ['opname', 'Opname'], ['eindresultaat', 'Eindresultaat'], ['rapporten', 'Rapporten']];
  var PTAB_NAMEN = PTABS.map(function (x) { return x[0]; });
  // 1.0 (wens 30): de bouw heeft drie tabbladen: Project (bekijken en inmeten), Kozijnen (de lijst, Kozijn toevoegen), Dag afronden
  var BTABS = [['project', 'Project'], ['kozijnen', 'Kozijnen'], ['dag', 'Dag afronden']];
  var BTAB_NAMEN = BTABS.map(function (x) { return x[0]; });
  var KLEUR = { rood: '#c62828', oranje: '#e07b00', groen: '#2e7d4f' };
  var KLEUR_VLAK = { rood: 'rgba(198,40,40,.22)', oranje: 'rgba(224,123,0,.25)', groen: 'rgba(46,125,79,.25)' };
  var STATUSTEKST = { rood: 'Niets ingevuld', oranje: 'Deels', groen: 'Compleet' };
  /** 1.0 (wens 32): het merklabel. Het kozijn houdt de kleur van zijn stand; de merktekst krijgt de kleur van zijn fase (leesbare letters).
      Zonder fase het gewone labeltje (groen met een vinkje als het ingemeten is). Geeft { vul, tekst, rand, tx }. */
  function merkStijl(k, metStand) {
    var f = k.faseNu, groen = metStand !== false && k.status === 'groen', tx = (groen ? '✓ ' : '') + k.merk;
    if (f && f.id && f.kleur) return { vul: f.kleur, tekst: FA.tekstKleur(f.kleur), rand: k.bouw ? '#1f5fa8' : KLEUR[k.status] || '#333', tx: tx, fase: true };
    if (k.bouw) return { vul: '#1f5fa8', tekst: '#fff', rand: '#1f5fa8', tx: tx, fase: true };   // later op de bouw toegevoegd: een eigen kleur (blauw)
    return { vul: groen ? '#2e7d4f' : 'rgba(255,255,255,.92)', tekst: groen ? '#fff' : '#121212', rand: KLEUR[k.status] || '#333', tx: tx, fase: false };
  }
  /** Een klein vlakje met de kleur en de naam van de fase (lijsten, invulblad). */
  function faseChip(k, kort) {
    var f = k.faseNu;
    if (!f || !f.id) return kort ? null : el('span', { class: 'fase-chip geen', title: 'Geen fase' }, el('i'), 'geen fase');
    return el('span', { class: 'fase-chip' + (f.bron === 'hand' ? ' hand' : ''), title: 'Fase ' + f.naam + (f.bron === 'hand' ? ' (met de hand)' : f.bron === 'plattegrond' ? ' (uit het vlak in de plattegrond)' : ' (uit het vlak)') },
      el('i', { style: 'background:' + f.kleur }), f.naam + (f.bron === 'hand' ? ' (hand)' : ''));
  }

  // ------------------------------------------------------------------ hulp
  function el(tag, a) {
    var e = document.createElement(tag), i, k;
    if (a) {
      for (k in a) {
        if (!a.hasOwnProperty(k) || a[k] === undefined || a[k] === null || a[k] === false) continue;
        var v = a[k];
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = String(v);
        else if (k.indexOf('on') === 0) e.addEventListener(k.substring(2), v);
        else if (k === 'value') e.value = v;
        else if (k === 'style') e.style.cssText = v;
        else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly' || k === 'multiple') e[k] = !!v;
        else e.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (i = 2; i < arguments.length; i++) voeg(e, arguments[i]);
    return e;
  }
  function voeg(e, x) {
    if (x === null || x === undefined || x === false) return;
    if (Array.isArray(x)) { x.forEach(function (y) { voeg(e, y); }); return; }
    if (typeof x === 'string' || typeof x === 'number') { e.appendChild(document.createTextNode(String(x))); return; }
    e.appendChild(x);
  }
  function svg(tag, a) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in a) if (a.hasOwnProperty(k)) e.setAttribute(k, String(a[k]));
    return e;
  }
  function getal(n) { return (Number(n) || 0).toLocaleString('nl-NL'); }
  function tijd(s) { if (!s) return ''; var p = s.substring(0, 10).split('-'); return p[2] + '-' + p[1] + ' ' + s.substring(11, 16); }
  function nuIso() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()); }
  function nieuwId() {
    var b = new Uint8Array(12), s = '';
    (window.crypto || window.msCrypto).getRandomValues(b);
    for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
    return 'w' + s;
  }
  function rolNaam(r) { return r === 'KAN' ? 'kantoor' : r === 'BOUW' ? 'bouw' : (r || ''); }
  function st(status) { return el('span', { class: 'st ' + status }, STATUSTEKST[status]); }
  function isKantoor() { return S.sessie && S.sessie.rol === 'KAN'; }
  function toast(tekst, soort) {
    var t = el('div', { class: 'toast ' + (soort || ''), role: 'status' }, tekst), m = document.getElementById('meldingen');
    // 1.2.2 (wens 72): nooit meer dan een melding tegelijk (een nieuwe vervangt de oude); in het werkvlak klein in de regel onder de schets, niet eroverheen
    S.meldingen = (S.meldingen || 0) + 1;
    var cap = document.body.classList.contains('tw-blad') ? document.querySelector('.tw-werkvlak .tw-cap') : null;
    if (cap) {
      m.textContent = '';
      S.twMelding = { tekst: tekst, fout: soort === 'fout', tot: Date.now() + (soort === 'fout' ? 7000 : 3500) };   // blijft staan als het werkvlak opnieuw getekend wordt
      twMeldingZet(cap);
      return;
    }
    m.textContent = '';
    m.appendChild(t);
    plaatsMeldingen(m);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, soort === 'fout' ? 7000 : 3500);
  }
  /** 1.2.2 (wens 72): de melding in de regel onder de schets (cap); daarna weer de gewone tekst. */
  function twMeldingZet(cap) {
    var x = S.twMelding;
    if (!cap || !x || x.tot <= Date.now()) return;
    if (cap.__oud === undefined) { cap.__oud = cap.textContent; cap.__oudK = cap.className; }
    cap.textContent = x.tekst; cap.className = 'tw-fl tw-cap tw-melding' + (x.fout ? ' fout' : ''); cap.setAttribute('role', 'status');
    clearTimeout(cap.__tijd);
    cap.__tijd = setTimeout(function () { if (S.twMelding === x) S.twMelding = null; if (cap.isConnected && cap.__oud !== undefined) { cap.textContent = cap.__oud; cap.className = cap.__oudK; } cap.__oud = undefined; }, x.tot - Date.now());
  }
  /** 1.2.1 (B9): in het werkvlak staat een melding net boven de strook of het cijferblok (dwars: onderin de schets), niet over de knoppen bovenin. */
  function plaatsMeldingen(m) {
    m.style.top = ''; m.style.bottom = '';
    if (!document.body.classList.contains('tw-blad')) return;
    var dwars = window.innerWidth > window.innerHeight && window.innerHeight <= 500,   // 1.2.2 (wens 75): de pc (kolom) telt als staand
        ref = dwars ? document.querySelector('.tw-werkvlak') : document.querySelector('.tw-onder > .tw-pn, .tw-onder > .tw-strook');
    if (!ref) return;
    var r = ref.getBoundingClientRect(), y = dwars ? r.bottom - 26 : r.top - 30;
    m.style.top = 'auto'; m.style.bottom = Math.max(8, Math.round(window.innerHeight - y)) + 'px';
  }
  // 0.6 (wens 16, 18): de fase van een project en de afwijkingen van een kozijn
  function faseBadge(f) { f = f || 'voorbereiding'; return el('span', { class: 'fase ' + f, title: 'Fase van het project' }, O.FASENAAM[f] || f); }
  function faseNu() { return S.proj && S.proj.project ? S.proj.project.fase || 'voorbereiding' : 'voorbereiding'; }
  function afwVan(k, t) { return O.afwijkingen(k, t, S.proj ? S.proj.afwijkingMm : O.STANDAARD_MM); }
  function velden() { return S.stand ? S.stand.velden : M.VELDEN; }
  function veldDef(s) { return M.zoek(s); }
  function compleetLijst() { return (S.proj && S.proj.compleet) || (S.stand && S.stand.compleet) || M.STANDAARD_COMPLEET; }

  var DB = Lokaal.DB;   // de opslag op het toestel (IndexedDB), zie opslag.js
  function bewaarWachtrij() {
    return DB.put('kv', 'wachtrij', S.wachtrij).then(function () { return DB.put('kv', 'conflicten', S.conflicten); })
      .catch(function () { toast('Let op: de wijzigingen konden niet op het toestel worden bewaard (opslag vol?). Laat de pagina open tot alles verstuurd is.', 'fout'); });
  }
  var urls = {};
  /** Een tekening of foto van dit toestel. */
  function haalBlob(naam) {
    return Lokaal.blob(naam).then(function (b) { if (!b) throw new Error('Dit bestand staat niet op dit toestel. Vraag de ander om het project opnieuw te delen.'); return b; });
  }
  function haalUrl(naam) {
    if (urls[naam]) return Promise.resolve(urls[naam]);
    return haalBlob(naam).then(function (b) { urls[naam] = URL.createObjectURL(b); return urls[naam]; });
  }
  function lokaalUrl(sleutel) {
    if (urls[sleutel]) return Promise.resolve(urls[sleutel]);
    return DB.get('blobs', sleutel).then(function (b) { if (!b) return ''; urls[sleutel] = URL.createObjectURL(b); return urls[sleutel]; });
  }
  var vectoren = {};
  function haalVector(naam) {
    if (vectoren[naam]) return Promise.resolve(vectoren[naam]);
    return haalBlob(naam).then(function (b) { return b.text ? b.text() : new Response(b).text(); }).then(function (t) { vectoren[naam] = JSON.parse(t); return vectoren[naam]; });
  }
  /** 1.2.2: de ondergrond (beeld of lijnen) van een tekening, per bestand een keer geladen en bewaard voor alle tekenvlakken (gevel, Naast elkaar, 3D, fases, plek).
      Zo tekent een nieuw tekenvlak (na elke klik wordt het scherm opnieuw gemaakt) meteen met de ondergrond: geen frame zonder, geen flikkeren.
      Geeft { img | vec, klein } als hij klaar is, anders null; klaar() komt een keer als hij geladen is (of niet geladen kon worden: dan fout). */
  var tekBeelden = {}, tekLaad = 0;
  function tekBeeld(t, klaar) {
    var sl = t && (t.vector ? 'v:' + t.vector : t.beeld ? 'b:' + t.beeld : null);
    if (!sl) return null;
    var x = tekBeelden[sl];
    if (x) { if (!x.klaar && klaar) x.wacht.push(klaar); return x.klaar && !x.fout ? x : null; }
    x = tekBeelden[sl] = { klaar: false, wacht: klaar ? [klaar] : [] };
    tekLaad++;
    function af() { x.klaar = true; var w = x.wacht; x.wacht = []; w.forEach(function (f) { try { f(x); } catch (e) { } }); }
    function mis(e) { x.fout = (e && e.message) || 'onbekend'; delete tekBeelden[sl]; af(); }   // de volgende keer opnieuw proberen
    if (t.vector) haalVector(t.vector).then(function (v) { x.vec = v; af(); }, mis);
    else haalUrl(t.beeld).then(function (u) {
      var img = new Image();
      img.onload = function () {
        function klaarMet() {
          x.img = img;
          var f = Math.min(1, 1200 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));   // een kleine kopie voor als hij klein in beeld staat (Naast elkaar)
          if (f < 1) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); x.klein = c; }
          af();
        }
        if (img.decode) img.decode().then(klaarMet, klaarMet); else klaarMet();   // pas wisselen als het beeld helemaal klaar is
      };
      img.onerror = function () { mis(new Error('het beeld kon niet worden gelezen')); };
      img.src = u;
    }, mis);
    return null;
  }

  // ------------------------------------------------------------------ de "server" staat op het toestel (opslag.js), met dezelfde paden als de pc-versie
  function api(methode, pad, body) { return Lokaal.api(methode, pad, body); }
  function doe(pad, body, ok) {
    stapVoorPad(pad, body);   // 1.0 wens 35: de toestand van voor deze handeling, voor Terug
    return api('POST', pad, body).then(function (j) { stapNaPad(pad, j); if (ok) toast(ok, 'ok'); return j; });
  }

  // ------------------------------------------------------------------ 1.0 (wens 40): de ondergrond (de tekening zelf) lichter, per tekening op dit toestel
  // Een weergave-instelling: niet in het project, niet bij Delen. 1 = zoals de tekening is, 0,15 = heel licht. Kozijnen, merken, lijnen en vlakken blijven vol.
  var ONDERGROND = 'inmeten-ondergrond';
  function ondergrondAlles() { if (!S.ondergrond) { try { S.ondergrond = JSON.parse(localStorage.getItem(ONDERGROND) || '{}') || {}; } catch (e) { S.ondergrond = {}; } } return S.ondergrond; }
  function ondergrond(tid) { var v = Number(ondergrondAlles()[tid]); return v >= 0.15 && v <= 1 ? v : 1; }
  function zetOndergrond(tid, v) { var a = ondergrondAlles(); v = Math.max(0.15, Math.min(1, Number(v) || 1)); if (v >= 0.995) delete a[tid]; else a[tid] = Math.round(v * 100) / 100; try { localStorage.setItem(ONDERGROND, JSON.stringify(a)); } catch (e) { } }
  /** De schuif Ondergrond (100 % tot 15 %). opNu = na elke stap (opnieuw tekenen). */
  function ondergrondSchuif(tid, opNu) {
    var w = Math.round(ondergrond(tid) * 100), tx = el('span', { class: 'zacht klein og-waarde' }, w + ' %');
    var inp = el('input', { type: 'range', min: 15, max: 100, step: 5, value: w, 'aria-label': 'Ondergrond lichter of donkerder', 'data-ondergrond': tid });
    inp.addEventListener('input', function () { zetOndergrond(tid, inp.value / 100); tx.textContent = inp.value + ' %'; if (opNu) opNu(); });
    return el('label', { class: 'og-schuif', title: 'De tekening eronder lichter, zodat de kozijnen eruit springen (alleen op dit toestel)' }, el('span', { class: 'klein' }, 'Ondergrond'), inp, tx);
  }

  // ------------------------------------------------------------------ dialoog
  var dlgOpen = [];
  function dialoog(titel, inhoud, knoppen, breed) {
    return new Promise(function (klaar) {
      S.dialoog = true;
      var terug = document.activeElement, achter;
      var foutvak = el('div', { class: 'fout-tekst verborgen', role: 'alert' });
      // 1.2.3 (T16): een melding zonder handeling (zoals Project ingelezen) gaat dicht als je naar een ander scherm gaat
      var info = !(knoppen || []).some(function (k) { return k.actie; }), reg = { t: Date.now(), info: info, sluit: function () { sluit(null); } };
      dlgOpen.push(reg);
      function sluit(w) {
        var ri = dlgOpen.indexOf(reg); if (ri >= 0) dlgOpen.splice(ri, 1);
        S.dialoog = false;
        if (achter.parentNode) achter.parentNode.removeChild(achter);
        document.removeEventListener('keydown', toets);
        if (terug && terug.focus && document.body.contains(terug) && (geenAanraak() || !/^(INPUT|TEXTAREA|SELECT)$/.test(terug.tagName))) try { terug.focus(); } catch (e) { }   // 1.2.6 (wens 88)
        klaar(w);
      }
      function toets(e) { if (e.key === 'Escape') sluit(null); }
      var kn = el('div', { class: 'knoppen' });
      (knoppen || [{ tekst: 'Sluiten', klasse: 'hoofd' }]).forEach(function (k) {
        kn.appendChild(el('button', {
          class: 'knop ' + (k.klasse || ''), type: 'button', onclick: function () {
            if (!k.actie) { sluit(k.waarde === undefined ? k.tekst : k.waarde); return; }
            foutvak.classList.add('verborgen');
            Promise.resolve().then(k.actie).then(function (w) { if (w !== false) sluit(w === undefined ? k.tekst : w); },
              function (e) { foutvak.textContent = e.message; foutvak.classList.remove('verborgen'); });
          }
        }, k.tekst));
      });
      var d = el('div', { class: 'dialoog' + (breed ? ' breed' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': titel },
        el('h2', null, titel), el('div', { class: 'inhoud-d' }, inhoud), foutvak, kn);
      achter = el('div', { class: 'dialoog-achter' }, d);
      klikErnaast(achter, function () { sluit(null); });
      document.body.appendChild(achter);
      document.addEventListener('keydown', toets);
      var eerste = d.querySelector('input:not([data-geen-focus]), textarea:not([data-geen-focus]), select');
      // 1.2.6 (wens 88): op een aanraakscherm geen invulveld vanzelf in focus (dan komt het toetsenbord pas als je het veld aantikt); met een muis wel
      setTimeout(function () { if (eerste && geenAanraak()) eerste.focus(); else { var b = kn.querySelector('.hoofd, .goud'); if (b) try { b.focus({ preventScroll: true }); } catch (e) { } } }, 30);
    });
  }
  /** 1.2.6 (wens 88): een pc met een muis, zonder aanraakscherm (dan mag een invulveld vanzelf de focus krijgen). */
  function geenAanraak() { try { return matchMedia('(pointer: fine)').matches && !(navigator.maxTouchPoints > 0); } catch (e) { return false; } }
  /** 1.0 (wens 34): een klik naast een venster of uitklappaneel sluit het alleen als het indrukken EN het loslaten op de achtergrond gebeurden.
      Tekst selecteren door te slepen dat in het venster begint en erbuiten eindigt, sluit het dus niet. Muis, pen en vinger (pointer-events). */
  function klikErnaast(achter, sluit) {
    var neer = false;
    achter.addEventListener('pointerdown', function (e) { neer = e.target === achter; });
    achter.addEventListener('click', function (e) {
      var ok = neer && e.target === achter;
      neer = false;
      if (ok) sluit();
    });
  }
  function bevestig(titel, tekst, ja) {
    return dialoog(titel, el('p', null, tekst), [{ tekst: 'Annuleren', waarde: false }, { tekst: ja || 'Ja', klasse: 'hoofd', waarde: true }]);
  }

  // ------------------------------------------------------------------ status en maten: de regels staan in maten.js (de opslag gebruikt dezelfde)
  function waarde(k, s) { return M.waarde(k, s); }
  function geldt(k, v) { return M.geldt(k, v); }
  function ontbreekt(k) { return M.ontbreekt(k, compleetLijst()); }
  function nodigVan(k) { return M.nodigVan(k, compleetLijst()); }
  function statusVan(k) { return M.statusVan(k, compleetLijst()); }
  function reken(k) { return M.reken(k); }
  var MSETS = M.MSETS, ZIJDEN = M.ZIJDEN, SETNAAM = M.SETNAAM, RE_KETTING = M.RE_KETTING, RE_OND = M.RE_OND;
  var LENGTE = { x: ['b_boven', 'b_onder', 'b_midden', 'bu_b_boven', 'bu_b_onder', 'bu_b_midden'], y: ['h_links', 'h_rechts', 'h_midden', 'bu_h_links', 'bu_h_rechts', 'bu_h_midden'] };
  var heel = M.heel, totaalSleutel = M.totaalSleutel, dynDef = M.dynDef;
  var matenVan = M.matenVan, kettingSleutels = M.kettingSleutels;
  /** Voor het invulvak: bij welke set hoort de maat en wat is het precies (vak 2 van 3 ...). */
  function maatUitleg(k, s) {
    if (String(s).indexOf(M.ZIJDE_BINNEN) === 0) {   // 0.5: een maat vanuit binnen: uitleggen zoals de binnenzijde hem ziet
      var u0 = maatUitleg(kozijnZijde(k, 'binnen'), s.substring(M.ZIJDE_BINNEN.length));
      u0.tekst += ' · vanuit binnen'; u0.binnen = true;
      return u0;
    }
    var m = k.maten || matenVan(k), r = RE_KETTING.exec(s), o;
    var sp = M.RE_SPRONG.exec(s);
    if (sp) return { set: sp[1], tekst: 'hoogte van de sprong in de ' + sp[2] + 'zijde' };
    if (r) {
      var ket = kettingSleutels(r[1], r[2], m.zg[r[2]]), i = ket.indexOf(s);
      return { set: r[1], tekst: (r[2] === 'boven' || r[2] === 'onder' ? 'breedte ' : 'hoogte ') + r[2] + ' · vak ' + (i + 1) + ' van ' + ket.length + (r[2] === 'boven' || r[2] === 'onder' ? ' (vanaf links)' : ' (vanaf onder)') };
    }
    r = RE_OND.exec(s);
    if (r) {
      o = k.onderdelen.filter(function (x) { return x.id === r[1]; })[0];
      if (r[2] === 'pijl' || r[2] === 'bu_pijl') return { set: r[2] === 'pijl' ? 'bi' : 'bu', tekst: 'boog · pijlhoogte (van de aanzet tot de top)' };
      if (M.VAKMATEN.indexOf(r[2]) >= 0) {   // 1.2.6 (wens 85): een vakmaat; zolang de kruismaat van het vak nog niet bestaat: het vak van de vakmaatvoering
        var pv = o ? null : twPendVan(r[1]), vs = o ? (o.werk === 'buiten' ? 'bu' : 'bi') : pv ? pv.set : 'bi';
        return { set: vs, tekst: M.vakMaatNaam(r[2]) + ' · ' + (o ? kruisNaam(k, o).split(' · ')[0] : pv && pv.vi >= 0 ? 'vak ' + (pv.vi + 1) : 'vak') };
      }
      if (r[2] === 'd1' || r[2] === 'd2') {   // 1.2.6 (wens 90): ook een kruismaat die nog wacht op zijn eerste maat
        var pd = o ? null : twPendVan(r[1]);
        return { set: '', tekst: 'Kruismaat ' + (r[2] === 'd1' ? 'D1 (linksonder - rechtsboven)' : 'D2 (linksboven - rechtsonder)') + (o ? ' · ' + kruisNaam(k, o) : pd ? ' · ' + (pd.vi < 0 ? 'heel kozijn' : 'vak ' + (pd.vi + 1)) + (pd.set === 'bu' ? ', buitenwerks' : ', binnenwerks') : '') };
      }
      if (/^r[sl]\d$/.test(r[2])) return { set: '', tekst: (r[2].charAt(1) === 's' ? 'Staande roede ' : 'Liggende roede ') + r[2].charAt(2) + ' · hart vanaf ' + (r[2].charAt(1) === 's' ? 'links' : 'onder') + ' van het vak (mag leeg: dan gelijk verdeeld)' + (o ? ' · ' + roedeNaam(k, o) : '') };
      return { set: '', tekst: 'Ventilatierooster · ' + (r[2] === 'h' ? 'hoogte' : 'breedte (alleen als hij niet over de hele breedte gaat)') + (o && o.opm ? ' · ' + o.opm : '') };
    }
    var t = { b_boven: ['bi', 'breedte boven (hoofdmaat)'], b_onder: ['bi', 'breedte onder (hoofdmaat)'], h_links: ['bi', 'hoogte links (hoofdmaat)'], h_rechts: ['bi', 'hoogte rechts (hoofdmaat)'],
      bu_b_boven: ['bu', 'breedte boven (hoofdmaat)'], bu_b_onder: ['bu', 'breedte onder (hoofdmaat)'], bu_h_links: ['bu', 'hoogte links (hoofdmaat)'], bu_h_rechts: ['bu', 'hoogte rechts (hoofdmaat)'],
      b_midden: ['bi', 'breedte midden (op de hartlijn)'], h_midden: ['bi', 'hoogte midden (op de hartlijn)'], bu_b_midden: ['bu', 'breedte midden (op de hartlijn)'], bu_h_midden: ['bu', 'hoogte midden (op de hartlijn)'] }[s];
    if (t) return { set: t[0], tekst: t[1] + (k.onderdelen.some(function (x) { return x.soort === 'Ronding/boog' && x.boogsoort !== 'in'; }) && /h_/.test(s) ? ', tot de aanzet van de boog' : '') };
    var v = veldDef(s);
    return { set: '', tekst: v ? v.label : s };
  }
  /** De volgorde van invullen: per set rondom met de klok mee (boven van links naar rechts, rechts naar beneden, onder naar links, links omhoog), daarna de losse maten. */
  function maatVolgorde(k, sets) {
    var m = k.maten || matenVan(k), r = [];
    sets.forEach(function (set) {
      var pijl = k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog'; }).map(function (o) { return 'o.' + o.id + (set === 'bi' ? '.pijl' : '.bu_pijl'); });
      function sp(z) { return ((m.sprong || {})[z] || []).map(function (t) { return 's.' + set + '.' + z + '.' + t; }); }
      r = r.concat(kettingSleutels(set, 'boven', m.zg.boven), [totaalSleutel(set, 'boven')], pijl, sp('boven'),
        kettingSleutels(set, 'rechts', m.zg.rechts).reverse(), [totaalSleutel(set, 'rechts')], sp('rechts'),
        kettingSleutels(set, 'onder', m.zg.onder).reverse(), [totaalSleutel(set, 'onder')], sp('onder'),
        kettingSleutels(set, 'links', m.zg.links), [totaalSleutel(set, 'links')], sp('links'), M.middenSleutels(set));   // 0.8 wens 26: dan de middenmaten
    });
    r = r.concat(['diag_1', 'diag_2']);
    k.onderdelen.forEach(function (o) { if (o.soort === 'Ventilatierooster') r.push('o.' + o.id + '.h', 'o.' + o.id + '.b'); });
    k.onderdelen.forEach(function (o) { if (o.soort === 'Kruismaat') r.push('o.' + o.id + '.d1', 'o.' + o.id + '.d2'); });
    return r;
  }

  // ------------------------------------------------------------------ 0.5 wens 22: de schakelaar vanuit buiten / vanuit binnen (per kozijn onthouden op dit toestel)
  var ZIJDESLEUTEL = 'inmeten-zijde';
  function zijdeVan(kid) {
    if (!S.zijden) { try { S.zijden = JSON.parse(localStorage.getItem(ZIJDESLEUTEL) || '{}') || {}; } catch (e) { S.zijden = {}; } }
    return S.zijden[kid] === 'binnen' ? 'binnen' : 'buiten';
  }
  function zetZijde(kid, z) {
    zijdeVan(kid);
    if (z === 'binnen') S.zijden[kid] = 'binnen'; else delete S.zijden[kid];
    try { localStorage.setItem(ZIJDESLEUTEL, JSON.stringify(S.zijden)); } catch (e) { }
  }
  /** Het kozijn zoals de gekozen zijde het ziet: vanuit binnen gespiegeld met de maten van binnen (de opslag blijft vanuit buiten). */
  function kozijnZijde(k, z) {
    if (z !== 'binnen') return k;
    var c = V.zijde(k, 'binnen');
    c.maten = matenVan(c); c.reken = reken(c);
    return c;
  }
  /** Een wijziging van een onderdeel, gemaakt in het beeld van een zijde, zoals hij opgeslagen wordt (vanuit buiten). */
  function naarOpslag(w, z) { return z === 'binnen' ? V.spiegelOnderdeel(w) : w; }
  /** De schakelaar zelf: twee knoppen. */
  function zijdeKnop(z, op, extraKlasse) {
    return el('div', { class: 'zijde-keuze' + (extraKlasse ? ' ' + extraKlasse : ''), role: 'group', 'aria-label': 'Gezien vanuit' }, [['buiten', 'Vanuit buiten'], ['binnen', 'Vanuit binnen']].map(function (x) {
      return el('button', { type: 'button', class: (z === x[0] ? 'aan ' : '') + x[0], 'aria-pressed': z === x[0] ? 'true' : 'false', 'data-zijde': x[0], onclick: function () { if (z !== x[0]) op(x[0]); } }, x[1]);
    }));
  }
  /** 0.7: de roeden van een vak in woorden: "vak 2 van 3 · 2 staand, 1 liggend". */
  function roedeNaam(k, o) {
    var I = V.indeling(k), x = V.roedenVan(k, I).filter(function (y) { return y.o.id === o.id; })[0];
    return (x && x.vak >= 0 ? 'vak ' + (x.vak + 1) + ' van ' + I.vakken.length : 'vak ?') + ' · ' + (x ? x.staand : 0) + ' staand, ' + (x ? x.liggend : 0) + ' liggend';
  }
  function roosterNaam(k, o) {
    if (o.vx === undefined || o.vx === '') return o.positie ? getal(o.positie) + ' mm' + (o.vanaf ? ' vanaf ' + o.vanaf : '') : 'zonder vak';
    var I = V.indeling(k), vi = V.roosterVak(o, I);
    return (vi >= 0 ? 'vak ' + (vi + 1) + ' van ' + I.vakken.length : 'vak ?') + ' · ' + V.ROOSTERNAAM[o.plek || 'glas'];
  }
  function kruisNaam(k, o) {
    var I = V.indeling(k), km = V.kruismaten(k, I).filter(function (x) { return x.o.id === o.id; })[0];
    return (km && km.vak >= 0 ? 'vak ' + (km.vak + 1) + ' van ' + I.vakken.length : 'heel kozijn') + ' · ' + (o.werk === 'buiten' ? 'buitenwerks' : 'binnenwerks');
  }

  /** Het project zoals de gebruiker het ziet: de stand van de server plus de eigen wijzigingen die nog in de wachtrij staan. */
  function zicht() {
    if (!S.proj) return null;
    var p = JSON.parse(JSON.stringify(S.proj)), perId = {};
    p.kozijnen.forEach(function (k) { perId[k.id] = k; });
    S.wachtrij.forEach(function (w) {
      var k = perId[w.kozijn], i;
      if (!k) return;
      if (w.soort === 'veld') { var oud = k.velden[w.veld]; k.velden[w.veld] = { w: w.waarde, n: oud ? oud.n : 0, lokaal: true, t: w.tijd, rol: S.sessie ? S.sessie.rol : '' }; }
      else if (w.soort === 'onderdeel') {
        var o = { id: w.oid, soort: w.onderdeel, positie: w.positie, vanaf: w.vanaf, opm: w.opm, lokaal: true };
        ONDEXTRA.forEach(function (x) { if (w[x] !== undefined) o[x] = w[x]; });
        for (i = 0; i < k.onderdelen.length; i++) if (k.onderdelen[i].id === w.oid) {
          var vo = k.onderdelen[i];
          ONDEXTRA.forEach(function (x) { if (o[x] === undefined && vo[x] !== undefined) o[x] = vo[x]; });
          o.n = vo.n; k.onderdelen[i] = o; o = null; break;
        }
        if (o) k.onderdelen.push(o);
      }
      else if (w.soort === 'onderdeelweg') k.onderdelen = k.onderdelen.filter(function (x) { return x.id !== w.oid; });
      else if (w.soort === 'foto') { if (!k.fotos.some(function (x) { return x.id === w.fid; })) k.fotos.push({ id: w.fid, bestand: w.bestand || '', lokaal: w.lokaal, soort: w.fotosoort, notitie: w.notitie, t: w.tijd, rol: S.sessie ? S.sessie.rol : '', wacht: true }); }
      else if (w.soort === 'fotoweg') k.fotos = k.fotos.filter(function (x) { return x.id !== w.fid; });
      else if (w.soort === 'opmerking') { if (!k.opmerkingen.some(function (x) { return x.id === w.mid; })) k.opmerkingen.push({ id: w.mid, tekst: w.tekst, t: w.tijd, rol: S.sessie ? S.sessie.rol : '', lokaal: true }); }
    });
    var tk = {}; p.tekeningen.forEach(function (t) { tk[t.id] = t; });
    p.kozijnen.forEach(function (k) { k.maten = matenVan(k); k.status = statusVan(k); k.ontbreekt = ontbreekt(k); k.reken = reken(k); k.ky = V.ky(tk[k.tekening]); k.plat = !!(tk[k.tekening] && tk[k.tekening].gebruik === 'plattegrond'); });
    return p;
  }
  function serverKozijn(id) { return S.proj ? S.proj.kozijnen.filter(function (k) { return k.id === id; })[0] : null; }

  // ------------------------------------------------------------------ wachtrij en synchroniseren
  function zetInWachtrij(w) {
    if (w.soort === 'onderdeel' || w.soort === 'onderdeelweg' || w.soort === 'veld') stapNoteer([w.kozijn]);   // 1.0 wens 35: een stap voor Terug; 1.1: ook een maat
    w.wid = nieuwId();
    w.project = S.projId;
    w.tijd = nuIso();
    if (w.soort === 'veld')
      S.wachtrij = S.wachtrij.filter(function (x) { return !(x.soort === 'veld' && x.kozijn === w.kozijn && x.veld === w.veld && !x.onderweg); });
    S.wachtrij.push(w);
    bewaarWachtrij();
    planSync(30);
    tekenSyncbalk();
  }
  var syncWekker = null;
  function planSync(ms) { clearTimeout(syncWekker); syncWekker = setTimeout(function () { synchroniseer(true); }, ms); }
  function pasBasisAan(w, n) {
    S.wachtrij.forEach(function (x) {
      if (x.kozijn !== w.kozijn) return;
      if (w.soort === 'veld' && x.soort === 'veld' && x.veld === w.veld) x.basis = n;
      if ((w.soort === 'onderdeel' || w.soort === 'onderdeelweg') && (x.soort === 'onderdeel' || x.soort === 'onderdeelweg') && x.oid === w.oid) x.basis = n;
    });
  }
  function kaal(w) {
    var r = {};
    for (var k in w) if (w.hasOwnProperty(k) && k !== 'project' && k !== 'tijd' && k !== 'lokaal' && k !== 'onderweg') r[k] = w[k];
    return r;
  }
  function uploadFoto(w) {
    return DB.get('blobs', w.lokaal).then(function (b) {
      if (!b) {
        S.wachtrij = S.wachtrij.filter(function (x) { return x !== w; });
        S.conflicten.push({ w: w, status: 'fout', tekst: 'Een foto staat niet meer op dit toestel en kan niet worden verstuurd.', tijd: nuIso() });
        return bewaarWachtrij();
      }
      return api('POST', '/api/bestand', b, true).then(function (j) {
        w.bestand = j.bestand;
        return DB.put('blobs', 'b:' + j.bestand, b).catch(function () { }).then(bewaarWachtrij);
      });
    });
  }
  function stap(teVerversen) {
    var foto = S.wachtrij.filter(function (w) { return w.soort === 'foto' && !w.bestand; })[0];
    if (foto) return uploadFoto(foto).then(function () { return stap(teVerversen); });
    var batch = S.wachtrij.slice(0, 100);
    if (!batch.length) return Promise.resolve();
    batch.forEach(function (w) { w.onderweg = true; });
    return api('POST', '/api/sync', { wijzigingen: batch.map(kaal) }).then(function (j) {
      (j.uit.resultaten || []).forEach(function (r) {
        var w = batch.filter(function (x) { return x.wid === r.wid; })[0];
        if (!w) return;
        S.wachtrij = S.wachtrij.filter(function (x) { return x !== w; });
        if (w.project) teVerversen[w.project] = true;
        if (r.status === 'ok' || r.status === 'al') { if (r.n > 0) pasBasisAan(w, r.n); }
        else S.conflicten.push({ w: w, status: r.status, tekst: r.tekst || 'Niet opgeslagen.', server: r.server || null, tijd: nuIso() });
      });
      batch.forEach(function (w) { w.onderweg = false; });
      return bewaarWachtrij().then(function () { return stap(teVerversen); });
    }, function (e) { batch.forEach(function (w) { w.onderweg = false; }); throw e; });
  }
  var bezigBelofte = null;
  var bezigBelofte = null;
  /** De wachtrij verwerken in de opslag op het toestel. Een botsing komt in de rode balk; er wordt nooit iets stil overschreven. */
  function synchroniseer(stil) {
    if (bezigBelofte) return bezigBelofte;
    S.bezig = true; tekenSyncbalk();
    var teVerversen = {}, conflictVoor = S.conflicten.length;
    if (S.projId) teVerversen[S.projId] = true;
    bezigBelofte = stap(teVerversen).then(function () {
      S.syncFout = ''; S.laatsteSync = new Date();
      return Promise.all(Object.keys(teVerversen).map(function (pid) { return laadProject(pid).catch(function () { }); }));
    }).then(function () {
      return api('GET', '/api/stand').then(function (j) { S.stand = j; }).catch(function () { });
    }).then(function () {
      if (S.conflicten.length > conflictVoor) toast((S.conflicten.length - conflictVoor) + ' wijziging(en) niet opgeslagen: botsing of fout. Bekijk de rode balk.', 'fout');
      else if (!stil) toast('Opgeslagen.', 'ok');
    }, function (e) {
      S.syncFout = e.message;
      toast(e.message, 'fout');
    }).then(function () {
      S.bezig = false; bezigBelofte = null;
      if (S.wachtrij.length) planSync(5000);
      naSync();
    });
    return bezigBelofte;
  }
  /** Na het opslaan opnieuw tekenen, behalve als iemand nog in een veld aan het typen is. */
  function naSync() {
    tekenSyncbalk();
    var a = document.activeElement;
    if (S.dialoog || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    render(true);
  }
  setInterval(function () { if (!S.bezig && S.wachtrij.length) synchroniseer(true); }, 20000);

  function tekenSyncbalk() {
    var b = document.querySelector('.syncbalk'), ds = document.querySelector('.tw-delstip');
    if (!b && !ds) return;
    var n = S.wachtrij.length, c = S.conflicten.length, p = S.route && S.route.pid && S.proj ? S.proj : null;
    var tekst;
    if (S.bezig || n) tekst = 'Opslaan op dit toestel ...';
    else if (S.syncFout) tekst = 'Niet opgeslagen: ' + S.syncFout;
    else {
      tekst = 'Alles staat op dit toestel';
      if (p) tekst += p.gedeeld ? ' · gedeeld ' + tijd(p.gedeeld.t) : ' · nog niet gedeeld';
      if (p && p.ingelezen) tekst += ' · ingelezen ' + tijd(p.ingelezen.t);
    }
    if (c) tekst = c + (c === 1 ? ' botsing' : ' botsingen') + ': kies per regel welke waarde blijft';
    if (ds) {   // 1.2: de stip op de knop delen in de balk van de telefoon (groen = gedeeld, oranje = nog niet gedeeld of nog bezig, rood = botsing)
      ds.className = 'tw-delstip ' + (c || S.syncFout ? 'rood' : S.bezig || n || (p && !p.gedeeld) ? 'oranje' : 'groen');
      ds.parentNode.title = tekst; ds.parentNode.setAttribute('aria-label', (c ? 'Botsingen bekijken: ' : 'Project delen: ') + tekst);
    }
    if (!b) return;
    b.className = 'syncbalk' + (c ? ' botsing' : n || S.syncFout ? ' wacht' : '');
    b.querySelector('.tekst').textContent = tekst;
    var kb = b.querySelector('.knop-botsing');
    if (kb) kb.classList.toggle('verborgen', !c);
  }
  function syncbalk() {
    var pid = S.route && S.route.pid;
    var b = el('div', { class: 'syncbalk' }, el('span', { class: 'stip' }), el('span', { class: 'tekst' }),
      el('button', { class: 'knop klein knop-botsing verborgen', type: 'button', onclick: toonBotsingen }, 'Bekijken'),
      pid ? el('button', { class: 'knop klein hoofd', type: 'button', onclick: function () { delen(pid); } }, 'Project delen')
        : S.route && S.route.naam === 'projecten' ? null : el('button', { class: 'knop klein', type: 'button', onclick: inlezen }, 'Project inlezen'));   // 1.2.5 (U13): op Projecten staat hij al op de pagina
    setTimeout(tekenSyncbalk, 0);
    return b;
  }
  function toonBotsingen() {
    var lijst = el('div', { style: 'display:grid;gap:10px' });
    function weg(i) { S.conflicten.splice(i, 1); bewaarWachtrij(); vul(); tekenSyncbalk(); }
    function kies(c, i, keuze) {
      Lokaal.kiesBotsing(c, keuze).then(function () {
        weg(i);
        toast(keuze === 'hun' ? 'De waarde uit het bestand staat er nu.' : 'De waarde van dit toestel blijft staan.', 'ok');
        if (c.pid === S.projId) return laadProject(c.pid);
      }, function (e) { toast(e.message, 'fout'); weg(i); });
    }
    function vul() {
      lijst.textContent = '';
      if (!S.conflicten.length) lijst.appendChild(el('p', null, 'Geen botsingen meer.'));
      S.conflicten.forEach(function (c, i) {
        if (c.bron === 'bestand') {
          lijst.appendChild(el('div', { class: 'botsing-item' },
            el('div', null, c.tekst),
            el('div', { class: 'botsing-keus' },
              el('div', null, el('div', { class: 'zacht klein' }, 'Op dit toestel'), el('b', null, c.mijn)),
              el('div', null, el('div', { class: 'zacht klein' }, 'In het bestand van ' + c.van), el('b', null, c.hun))),
            el('div', { class: 'knoppenrij' },
              el('button', { class: 'knop klein hoofd', type: 'button', onclick: function () { kies(c, i, 'hun'); } }, 'Waarde uit het bestand nemen'),
              el('button', { class: 'knop klein', type: 'button', onclick: function () { kies(c, i, 'mijn'); } }, 'Waarde van dit toestel houden'))));
          return;
        }
        var w = c.w, kan = w.soort === 'veld' && c.server && !c.server.weg;
        lijst.appendChild(el('div', { class: 'botsing-item' },
          el('div', null, c.tekst),
          el('div', { class: 'klein zacht' }, 'Ingevuld: ' + tijd(w.tijd) + (w.soort === 'veld' ? ' · jouw waarde: ' + (w.waarde || '(leeg)') : '')),
          el('div', { class: 'knoppenrij' },
            kan ? el('button', {
              class: 'knop klein hoofd', type: 'button', onclick: function () {
                S.conflicten.splice(i, 1);
                var nw = { soort: 'veld', kozijn: w.kozijn, veld: w.veld, waarde: w.waarde, basis: c.server.n || 0 };
                var oudP = S.projId; S.projId = w.project; zetInWachtrij(nw); S.projId = oudP;
                vul(); tekenSyncbalk();
              }
            }, 'Mijn waarde toch opslaan') : null,
            el('button', { class: 'knop klein', type: 'button', onclick: function () { weg(i); render(true); } }, kan ? 'Laat de andere waarde staan' : 'Weggooien'))));
      });
    }
    vul();
    dialoog('Botsingen', [el('p', { class: 'zacht' }, 'Deze waarden zijn op twee plekken veranderd (of klopten niet). Er is niets stil overschreven. Kies per regel welke blijft.'), lijst]).then(function () { render(true); });
  }

  // ------------------------------------------------------------------ delen: het project als bestand (exporteren) en een bestand van de ander inlezen
  function wachtVak(titel, tekst) {
    var w = el('div', { class: 'dialoog-achter' }, el('div', { class: 'dialoog' }, el('h2', null, titel), el('p', null, tekst)));
    document.body.appendChild(w);
    return { weg: function () { if (w.parentNode) w.parentNode.removeChild(w); } };
  }
  function bewaarAls(blob, naam) {
    var u = URL.createObjectURL(blob), a = el('a', { href: u, download: naam, style: 'display:none' });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(u); }, 4000);
  }
  /** Een keer per toestel: een naam, zodat de ander ziet van wie het bestand komt. */
  function vraagNaam() {
    var ovs = false; try { ovs = localStorage.getItem('inmeten-naam-gevraagd') === '1'; } catch (e) { }   // 1.2.4 (U14): een keer gevraagd = klaar, ook na Overslaan en herladen
    if (S.naamGevraagd || ovs || (S.stand && S.stand.toestel && S.stand.toestel.naam)) return Promise.resolve();
    if (S.dialoog) return new Promise(function (ok) { setTimeout(ok, 60); }).then(vraagNaam);   // 1.2.1 (B7): een ander venster gaat nog dicht: daarna vragen
    S.naamGevraagd = true;
    try { localStorage.setItem('inmeten-naam-gevraagd', '1'); } catch (e) { }
    var inp = el('input', { type: 'text', maxlength: 40, placeholder: ROL === 'BOUW' ? 'bv. telefoon Jan' : 'bv. pc kantoor', 'aria-label': 'Naam van dit toestel' });
    return dialoog('Naam van dit toestel', [el('p', null, 'Geef dit toestel een naam. Die staat in het projectbestand, zodat de ander ziet van wie het komt. Eenmalig; wijzigen kan onder Instellingen.'),
      el('label', { class: 'veld' }, el('span', null, 'Naam'), inp)],
      [{ tekst: 'Overslaan', waarde: null }, { tekst: 'Opslaan', klasse: 'hoofd', actie: function () { return Promise.resolve().then(function () { return Lokaal.toestelNaam(inp.value); }).then(laadStand).then(function () { return true; }); } }]);
  }
  function delen(pid) {
    if (S.delenBezig) return;   // 1.2.1 (B7): niet twee keer tegelijk
    S.delenBezig = true;
    vraagNaam().then(function () { return S.wachtrij.length ? synchroniseer(true) : null; }).then(function () {
      var wacht = wachtVak('Project delen', 'Het projectbestand wordt gemaakt ...');
      return Lokaal.exporteer(pid, ROL).then(function (r) {
        wacht.weg();
        var file = null;
        try { file = new File([r.blob], r.naam, { type: 'application/json' }); } catch (e) { }
        var kanDelen = false;
        try { kanDelen = !!(file && navigator.canShare && navigator.canShare({ files: [file] })); } catch (e2) { }
        var mb = (r.grootte / 1048576).toLocaleString('nl-NL', { maximumFractionDigits: 1 });
        var knoppen = [{ tekst: 'Sluiten', waarde: null }, { tekst: 'Opslaan als bestand', klasse: kanDelen ? '' : 'hoofd', actie: function () { bewaarAls(r.blob, r.naam); return Lokaal.gedeeld(pid).then(function () { return true; }); } }];   // 1.2.5 (V10): pas nu gedeeld
        if (kanDelen) knoppen.push({
          tekst: 'Delen (WhatsApp, mail ...)', klasse: 'hoofd', actie: function () {
            return navigator.share({ files: [file], title: r.naam }).then(function () { return Lokaal.gedeeld(pid).then(function () { return true; }); }, function (e) {
              if (e && e.name === 'AbortError') return false;
              throw new Error('Delen lukt niet (' + (e && e.message || e) + '). Kies Opslaan als bestand en stuur het bestand zelf.');
            });
          }
        });
        return dialoog('Project delen', [
          el('p', null, 'Het hele project in een bestand: ', el('b', null, r.naam), ' (' + mb + ' MB), met de tekeningen, maten, onderdelen, foto\'s en opmerkingen.'),
          el('p', { class: 'zacht' }, ROL === 'BOUW' ? 'Stuur het naar kantoor (WhatsApp, mail of OneDrive). Kantoor kiest Project inlezen; de maten komen dan bij elkaar.' : 'Stuur het naar wie inmeet (WhatsApp, mail of OneDrive). Op de telefoon: Project inlezen en dit bestand kiezen.'),
          r.missen ? el('p', { class: 'let-op' }, r.missen + ' bestand(en) stonden niet op dit toestel en zitten er niet in.') : null], knoppen);
      });
    }).then(function () { return laadStand().then(function () { return laadProject(pid); }).catch(function () { }); }).then(function () { S.delenBezig = false; render(true); }, function (e) { S.delenBezig = false; dialoog('Delen lukt niet', el('p', null, e.message)); });
  }
  function inlezen() {
    var oud = document.getElementById('inlees-invoer');
    if (oud && oud.parentNode) oud.parentNode.removeChild(oud);
    var inp = el('input', { type: 'file', id: 'inlees-invoer', accept: '.json,application/json', style: 'display:none' });
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files[0];
      if (inp.parentNode) inp.parentNode.removeChild(inp);
      if (!f) return;
      var wacht = wachtVak('Project inlezen', f.name + ' wordt ingelezen ...');
      (S.wachtrij.length ? synchroniseer(true) : Promise.resolve()).then(function () { return f.text ? f.text() : new Response(f).text(); })
        .then(function (t) { return Lokaal.importeer(t, ROL); }).then(function (u) {
          wacht.weg();
          u.botsingen.forEach(function (b) {
            S.conflicten = S.conflicten.filter(function (c) { return !(c.bron === 'bestand' && c.pid === b.pid && c.wat === b.wat && JSON.stringify(c.sleutels) === JSON.stringify(b.sleutels)); });
            S.conflicten.push(b);
          });
          bewaarWachtrij();
          return laadStand().then(function () { S.projId = null; return laadProject(u.pid); }).then(function () {
            // 1.2.1 (B19): kwam het voorbeeldproject via een projectbestand binnen, dan blijft het ook na herladen in de lijst
            if ((S.stand.projecten || []).some(function (p) { return p.id === u.pid && p.voorbeeld; })) zetVoorbeeldTonen(true);
            ga('#/p/' + u.pid);
            var t = u.tel, regels = [];
            if (u.nieuw) regels.push('Project ' + u.werknummer + ' staat nu op dit toestel (' + t.nieuw + ' kozijnen).');
            else {
              regels.push('Samengevoegd met het bestand van ' + u.van + ':');
              regels.push(t.nieuw + ' nieuwe kozijnen, ' + t.over + ' waarden bijgewerkt, ' + t.fotos + ' foto\'s en ' + t.opmerkingen + ' opmerkingen erbij.');
              regels.push(t.botsing ? t.botsing + (t.botsing === 1 ? ' botsing' : ' botsingen') + ': op beide toestellen veranderd. Niets is overschreven; kies per regel.' : 'Geen botsingen.');
            }
            var kn = [{ tekst: 'Sluiten', klasse: t.botsing ? '' : 'hoofd', waarde: null }];
            if (t.botsing) kn.push({ tekst: 'Botsingen bekijken', klasse: 'hoofd', waarde: 'b' });
            return dialoog('Project ingelezen', [regels.map(function (x) { return el('p', null, x); }),
              u.meldingen.length ? el('div', { class: 'let' }, u.meldingen.map(function (m) { return el('div', null, m); })) : null], kn).then(function (x) { if (x === 'b') toonBotsingen(); });
          });
        }).catch(function (e) { wacht.weg(); dialoog('Inlezen lukt niet', el('p', null, e.message)); });
    });
    inp.click();
  }

  // ------------------------------------------------------------------ laden
  function laadStand() {
    return api('GET', '/api/stand').then(function (j) { S.stand = j; return j; });
  }
  function laadProject(pid) {
    return api('GET', '/api/project/' + encodeURIComponent(pid)).then(function (j) {
      if (S.projId === pid || !S.projId) { S.proj = j; S.projId = pid; S.bewaardOp = new Date(); }
      return j;
    });
  }

  // ------------------------------------------------------------------ routes
  function leesRoute() {
    var h = location.hash.replace(/^#\/?/, '').split('/');
    if (h[0] === 'p' && h[1]) {
      if (h[2] === 't' && h[3]) return { naam: 'tekening', pid: h[1], id: h[3] };
      if (h[2] === 'k' && h[3]) return { naam: 'kozijn', pid: h[1], id: h[3] };
      if (h[2] === 'overzicht') return { naam: 'overzicht', pid: h[1] };
      if (h[2] === 'rapport') return { naam: 'rapport', pid: h[1] };
      if (h[2] === '3d') return { naam: '3d', pid: h[1] };
      if (h[2] === '3dmaken') return { naam: '3dmaken', pid: h[1], id: h[3] || null };   // 0.9: tab Tekeningen, 3D maken
      if (h[2] === 'fases') return { naam: 'fases', pid: h[1] };
      if (h[2] === 'allegevels') return { naam: 'naast', pid: h[1] };   // 1.1 wens 45; 1.2.2 (wens 58b): Alle gevels = alle gevels naast elkaar op een veld
      if (h[2] === 'naast') return { naam: 'naast', pid: h[1] };   // 1.2.2 wens 58: alle gevels naast elkaar op een veld
      if (h[2] === 'opname' && h[3] && h[4]) return { naam: 'opnamekz', pid: h[1], oid: h[3], id: h[4] };   // 1.0: een kozijn uit een opname, alleen lezen
      if (h[2] === 'opname' && h[3]) return { naam: 'opnamescherm', pid: h[1], oid: h[3] };   // 1.0 wens 48: een opname openen   // 1.0: een kozijn uit een opname, alleen lezen   // 1.0: fase aangeven
      if (h[2] === 'toevoegen') return { naam: 'toevoegen', pid: h[1] };   // 1.0: de bouw voegt een kozijn toe (stap 1)
      if (h[2] === 'plek' && h[3]) return { naam: 'plek', pid: h[1], id: h[3] };   // 1.0: stap 3, de plek
      if (PTAB_NAMEN.indexOf(h[2]) >= 0 || BTAB_NAMEN.indexOf(h[2]) >= 0) return { naam: 'project', pid: h[1], tab: h[2] };   // 0.9: de vijf tabbladen; 1.0: de drie van de bouw
      return { naam: 'project', pid: h[1] };
    }
    if (h[0] === 'beheer') return { naam: 'beheer' };
    if (h[0] === 'welkom') return { naam: 'welkom' };   // 1.2.7 (wens 94)
    return { naam: 'projecten' };
  }
  function ga(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  window.addEventListener('hashchange', function () { dlgOpen.filter(function (d) { return d.info && Date.now() - d.t > 600; }).forEach(function (d) { d.sluit(); });   // 1.2.3 (T16)
    spoorBij(); S.zbOpen = false; if (S.mee) meeStop(true); S.gekozen = null; S.keuze = []; S.lijnKeuze = null; S.modus = S.naModus || 'kiezen'; S.naModus = null; S.naast = null; S.setKeuze = null; S.stretch = null; S.kruisKies = null; S.roedeTek = false; S.roosterTek = false; if (S.naGekozen) { S.gekozen = S.naGekozen; S.keuze = [S.naGekozen]; S.naGekozen = null; } render(); });

  var doek = null, doek2 = null, naastD = null;
  function render(stil) {
    if (doek) { doek.weg(); doek = null; }
    if (doek2) { doek2.weg(); doek2 = null; }
    if (S.d3) { S.d3.weg(); S.d3 = null; }
    alleWeg();   // 1.1 wens 45: de tekenvlakken van Alle gevels
    if (S.spoorNu === undefined) S.spoorNu = location.hash;   // 1.2.2 (wens 62): het begin van het spoor
    if (naastD) { naastD.weg(); naastD = null; }   // 1.2.2 wens 58
    S.naastD = null;
    var app = document.getElementById('app');
    var scroll = stil ? window.scrollY : 0;
    app.textContent = '';
    if (!ROL) { app.appendChild(welkomGezien() ? kiesScherm() : welkomScherm(true)); return; }   // 1.2.7 (wens 94): de eerste keer eerst de uitleg
    if (!S.sessie || !S.stand) { app.appendChild(inlogVak(el('p', null, 'Laden ...'))); return; }
    var vorigeNaam = S.route ? S.route.naam : null;
    S.route = leesRoute();
    var r = S.route;
    if (r.naam === '3dmaken' && vorigeNaam && vorigeNaam !== '3dmaken' && S.m3) { if (S.m3.vast) S.m3.vast = false; else { S.m3.mp = S.m3.mp === 'nulpunt' ? 'nulpunt' : 'kiezen'; S.m3.mg = 'kiezen'; } }   // 1.2.2: terug in 3D maken: het beeld blijft, het gereedschap begint weer op Kiezen
    if (S.bewerk && !(r.naam === 'kozijn' && r.id === S.bewerk.kid)) sluitPaneel();   // weg van het kozijn: het invulvak dicht
    if (spraakNu && !(r.naam === 'kozijn' && r.id === spraakNu.kid)) spraakStop();   // 1.1: weg van het kozijn: de microfoon uit
    if (S.live && !(r.naam === 'kozijn' && r.id === S.live.kid)) liveMicUit();   // 1.2.5: de voorstellen blijven, de microfoon gaat uit
    if (r.pid && r.pid !== S.projId) {
      S.projId = r.pid; S.proj = null;
      voeg(app, kop('Laden ...'));
      laadProject(r.pid).then(function () { render(); }, function (e) { app.appendChild(el('div', { class: 'inhoud' }, el('div', { class: 'fout-tekst' }, e.message), el('button', { class: 'knop', onclick: function () { ga('#/'); } }, 'Naar de projecten'))); });
      return;
    }
    if (!r.pid) { S.projId = null; S.proj = null; }
    var scherm;
    if (r.naam === 'projecten') scherm = projectenScherm();
    else if (r.naam === 'beheer') scherm = beheerScherm();
    else if (r.naam === 'welkom') scherm = welkomScherm(false);
    else if (r.naam === 'project') scherm = projectScherm();
    else if (r.naam === 'overzicht') scherm = overzichtScherm();
    else if (r.naam === 'rapport') scherm = rapportScherm();
    else if (r.naam === '3d') scherm = drieDScherm();
    else if (r.naam === '3dmaken') scherm = isKantoor() ? maak3DScherm(r.id) : drieDScherm();
    else if (r.naam === 'fases') scherm = faseScherm();
    else if (r.naam === 'naast') scherm = naastScherm();
    else if (r.naam === 'opnamekz') scherm = opnameKozijnScherm(r.oid, r.id);
    else if (r.naam === 'opnamescherm') scherm = opnameScherm(r.oid);
    else if (r.naam === 'toevoegen') scherm = toevoegScherm();
    else if (r.naam === 'plek') scherm = plekScherm(r.id);
    else if (r.naam === 'tekening') scherm = tekeningScherm(r.id);
    else if (r.naam === 'kozijn') scherm = werkvlakBouw() ? kozijnSchermTelefoon(r.id) : kozijnScherm(r.id);   // 1.2: de bouw op de telefoon: het werkvlak
    var werkvlak = r.naam === 'kozijn' && werkvlakBouw();
    if (!werkvlak && S.tw) { S.tw = null; S.twTeken = null; }
    document.body.classList.toggle('tw-blad', werkvlak);
    document.body.classList.toggle('tw-bouw', telefoonBouw());   // 1.2: de bouwschermen op de telefoon in de stijl van het werkvlak
    document.body.classList.toggle('rapport-open', r.naam === 'rapport');   // 0.6: afdrukken = het rapport zoals het op het scherm staat
    voeg(app, scherm);
    vasteKop(app, r);   // 1.2.2 (wens 62)
    var tabVast = telefoonBouw() && !werkvlak && !!S.proj && !!r.pid && (r.naam === 'tekening' || r.naam === 'naast');
    if (tabVast) app.appendChild(bouwTabsVast());   // 1.2.3 (T4, T5): de bouw: ook in een gevel en in Alle gevels de tabs vast onderin
    document.body.classList.toggle('met-tabvast', tabVast);
    var zb = !!app.querySelector('.zijbalk');   // 1.2.3 (wens 83): de zijbalk links (pc vast, smal en bouw als lade)
    document.body.classList.toggle('met-zijbalk', zb && !telefoonBouw());
    document.body.classList.toggle('zb-in', zijIn());
    document.body.classList.toggle('zb-open', zb && !!S.zbOpen);
    if (!werkvlak && ((r.naam !== 'tekening' && r.naam !== 'naast') || window.innerWidth < 761)) app.appendChild(voet());
    if (stil) window.scrollTo(0, scroll);
    tekenSyncbalk();
    vastHoogte();
  }

  // ------------------------------------------------------------------ 1.2.2 (wens 62): de projecttabs op een vaste plek, met een duidelijke terugknop
  // Kantoor: in elk projectscherm (tab, gevel, kozijn, 3D, naast elkaar, fases, opname, rapport) een balk met de tabs, direct onder de kop, die blijft staan
  // bij scrollen (sticky). Links daarin "‹ Terug naar ...": precies het vorige scherm (zoals de terugknop van de browser; zoom en plek blijven bewaard).
  // Op tab Kozijnen gaat hij naar het overzicht (tab Tekeningen). De bouw op de telefoon houdt zijn eigen balk.
  /** 1.2.3 (T4, T5): de tabs van de bouw (Project, Kozijnen, Dag afronden) vast onderin, ook buiten de tabbladen (een gevel, Alle gevels). */
  function bouwTabsVast() {
    var p = zicht().project, bt = (S.btab && S.btab[p.id]) || 'project';
    return el('div', { class: 'bouw-scherm bouw-tabvast' }, el('nav', { class: 'proj-tabs', 'aria-label': 'Tabbladen van het project' }, BTABS.map(function (x) {
      return el('a', { class: 'proj-tab' + (bt === x[0] ? ' actief' : ''), href: '#/p/' + p.id + '/' + x[0], 'data-ptab': x[0] }, twIco({ project: 'tekening', kozijnen: 'vakken', dag: 'klaar' }[x[0]]), x[1]);
    })));
  }
  function tabVanRoute(r) {
    if (r.naam === 'project') return PTAB_NAMEN.indexOf(r.tab) >= 0 ? r.tab : (S.ptab && S.ptab[r.pid]) || 'tekeningen';
    if (r.naam === '3d' || r.naam === '3dmaken') return 'tekeningen';
    if (r.naam === 'opnamekz' || r.naam === 'opnamescherm' || r.naam === 'overzicht') return 'opname';
    if (r.naam === 'rapport') return 'rapporten';
    return 'kozijnen';
  }
  function routeNaam(hash) {
    var h = String(hash || '').replace(/^#\/?/, '').split('/'), z = null;
    if (h[0] !== 'p' || !h[1]) return h[0] === 'beheer' ? 'Instellingen' : 'de projecten';
    try { z = S.proj && S.projId === h[1] ? zicht() : null; } catch (e) { z = null; }
    if (h[2] === 't') { var t = z && z.tekeningen.filter(function (x) { return x.id === h[3]; })[0]; return t ? t.naam : 'de tekening'; }
    if (h[2] === 'k') { var k = z && z.kozijnen.filter(function (x) { return x.id === h[3]; })[0]; return k ? 'kozijn ' + k.merk : 'het kozijn'; }
    var n = { naast: 'alle gevels naast elkaar', allegevels: 'Alle gevels', fases: 'Fases', '3d': '3D', '3dmaken': '3D maken', rapport: 'het rapport', overzicht: 'het overzicht', opname: 'de opname', toevoegen: 'Kozijn toevoegen', plek: 'de plek' }[h[2]];
    if (n) return n;
    var tb = PTABS.concat(BTABS).filter(function (x) { return x[0] === h[2]; })[0];
    return tb ? tb[1] : 'het project';
  }
  /** Het spoor: waar je vandaan kwam (bij elke wissel van scherm; terug met de browser = een stap eraf). */
  function spoorBij() {
    var nieuw = location.hash, sp = S.spoor || (S.spoor = []);
    if (S.spoorNu !== undefined && S.spoorNu !== nieuw) {
      if (sp.length && sp[sp.length - 1].hash === nieuw) sp.pop();
      else { sp.push({ hash: S.spoorNu, naam: routeNaam(S.spoorNu) }); if (sp.length > 40) sp.shift(); }
    }
    S.spoorNu = nieuw;
  }
  function vasteKop(app, r) {
    if (!isKantoor() || !r.pid || !S.proj || telefoonBouw()) return;
    var z = zicht(), tab = tabVanRoute(r), p = z.project;
    var mid = app.querySelector('header.kop .kop-midden');
    if (!mid) return;
    [].forEach.call(app.querySelectorAll('.proj-kop-vak'), function (x) { x.parentNode.removeChild(x); });
    [].forEach.call(app.querySelectorAll('.proj-kop'), function (x) { x.parentNode.removeChild(x); });
    var sp = S.spoor || [], top = sp[sp.length - 1], terug = null;
    if (r.naam === 'project') terug = null;   // 1.2.3 (T6): op een tab van het project zelf geen terugknop (de tabs staan in de zijbalk)
    else if (top && top.hash.indexOf('#/p/') === 0) terug = { tekst: 'Terug naar ' + top.naam, titel: 'Het vorige scherm (zoals de terugknop van de browser)', doe: function () { history.back(); } };
    // 1.2.3 (wens 83): de tabs staan in de zijbalk; in de balk bovenin de terugknop en het project (naam, fase, telling)
    mid.textContent = '';
    mid.appendChild(el('button', { class: 'knop klein terug-vast' + (terug ? '' : ' leeg'), type: 'button', 'data-knop': 'terug-vast', disabled: !terug, title: terug ? terug.titel : null, onclick: function () { if (terug) terug.doe(); } }, '‹ ', terug && /^Terug naar /.test(terug.tekst) ? [el('span', { class: 'terug-lang' }, 'Terug naar '), terug.tekst.slice(11)] : (terug ? terug.tekst : 'Terug')));   // 1.2.5 (V9): smal: alleen de naam
    mid.appendChild(projKop(z, tab, false));
  }
  function vastHoogte() {
    var k = document.querySelector('header.kop'), sb = document.querySelector('.syncbalk'), v = document.querySelector('.proj-kop-vak.vast');
    var top = (k ? k.offsetHeight : 0) + (sb && getComputedStyle(sb).position === 'sticky' ? sb.offsetHeight : 0);
    document.documentElement.style.setProperty('--vast-top', top + 'px');
    document.documentElement.style.setProperty('--vast-top2', (top + (v ? v.offsetHeight : 0)) + 'px');
  }
  window.addEventListener('resize', function () { vastHoogte(); });
  /** 1.2.2: het muiswiel boven een 3D- of tekenvlak zoomt alleen dat vlak, ook als de browser het wiel nog aan de pagina "vastgeplakt" heeft
      (scrollen tot het 3D onder de muis komt en doordraaien: Edge en Chrome sturen dan het wiel nog een tijd naar de pagina). Dan gaat het wiel
      alsnog naar het vlak onder de muis en de pagina blijft staan. Alle gevels (wens 45) scrolt juist de pagina met het wiel: die niet. */
  window.addEventListener('wheel', function (e) {
    if (e.__doorgestuurd || !document.elementFromPoint) return;
    var o = document.elementFromPoint(e.clientX, e.clientY), vlak = o && o.closest ? o.closest('.d3-doek, .tek-doek, .fase-doek, .plek-doek') : null;
    if (!vlak || vlak.classList.contains('alle-doek') || (e.target && vlak.contains(e.target))) return;
    e.preventDefault(); e.stopPropagation();
    var n = new WheelEvent('wheel', { deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, clientX: e.clientX, clientY: e.clientY, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, bubbles: true, cancelable: true });
    n.__doorgestuurd = true;
    (vlak.querySelector('canvas') || vlak).dispatchEvent(n);
  }, { passive: false, capture: true });

  // ------------------------------------------------------------------ stijl: beeldmerk, licht en donker
  var THEMA = 'inmeten-thema';
  function leesThema() { try { var t = localStorage.getItem(THEMA); if (t === 'licht' || t === 'donker') return t; } catch (e) { } return 'licht'; }  // 1.2.2 (wens 67): zonder eigen keuze altijd licht, ook als het toestel op donker staat
  function zetThema(t) { document.documentElement.setAttribute('data-thema', t); var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', t === 'donker' ? '#121417' : '#ffffff'); }
  zetThema(leesThema());
  function wisselThema() {
    var t = document.documentElement.getAttribute('data-thema') === 'donker' ? 'licht' : 'donker';
    zetThema(t);
    try { localStorage.setItem(THEMA, t); } catch (e) { }
    render(true);
  }
  function themaKnop() {
    var donker = document.documentElement.getAttribute('data-thema') === 'donker';
    return el('button', { class: 'thema-knop', type: 'button', onclick: wisselThema, title: donker ? 'Naar de lichte modus' : 'Naar de donkere modus', 'aria-label': donker ? 'Naar de lichte modus' : 'Naar de donkere modus' },
      el('span', { class: 'icoon', 'aria-hidden': 'true' }), el('span', { class: 'tekst' }, donker ? 'Licht' : 'Donker'));
  }
  function cssKleur(naam, terug) { try { return getComputedStyle(document.documentElement).getPropertyValue(naam).trim() || terug; } catch (e) { return terug; } }
  /** Het beeldmerk (1.0, punt 53): een raam met vier ruiten in perspectief, zwarte omlijning en kruis op het gouden vlak. Alleen de vorm: geen tekst, geen naam. */
  function icoon(h) {
    var s = svg('svg', { class: 'logo', viewBox: '0 0 64 64', width: h, height: h, 'aria-hidden': 'true' });
    s.appendChild(svg('rect', { x: 2, y: 2, width: 60, height: 60, rx: 12, style: 'fill:var(--goud)' }));
    s.appendChild(svg('path', { d: 'M15.25 11L48.75 19.95V44.05L15.25 53Z', style: 'fill:none;stroke:var(--op-goud);stroke-width:3;stroke-linejoin:miter' }));
    s.appendChild(svg('path', { d: 'M36.6 16.7V47.3M15.25 32H48.75', style: 'fill:none;stroke:var(--op-goud);stroke-width:2.5' }));
    return s;
  }
  function merk(groot) {
    return el(groot ? 'div' : 'a', { class: 'merk' + (groot ? ' merk-groot' : ''), href: groot ? null : '#/' }, icoon(groot ? 96 : 40), el('span', { class: 'merk-naam' }, 'Inmeten'));
  }
  function datumLang() { try { return new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
  function inlogVak(inhoud) { return el('div', { class: 'inlog-scherm' }, el('div', { class: 'inlog' }, merk(true), inhoud)); }

  function kop(titel, sub, terug) {
    if (telefoonBouw()) return kopTelefoon(titel, sub, terug);   // 1.2 (wens 56): op de telefoon voor de bouw een smalle balk
    // 1.2.3 (wens 83): links een vaste zijbalk (projecten, de tabs van het project, instellingen); de balk bovenin is rustig:
    // de knop voor de zijbalk, de terugknop en de projectnaam (die vult vasteKop in), rechts de stand van het opslaan en Kantoor/Bouw.
    var r = S.route || {};
    var hdr = el('header', { class: 'kop' }, el('div', { class: 'kop-binnen' },
      el('button', { class: 'zb-knop', type: 'button', 'data-knop': 'zijbalk', 'aria-label': 'Zijbalk openen of sluiten', title: 'Zijbalk', onclick: zijKnop }, twIco('balk')),
      el('div', { class: 'kop-midden' }, el('div', { class: 'kop-titel' }, titel, sub && !(S.proj && r.pid) ? el('span', { class: 'kop-sub zacht' }, ' ' + sub) : null)),
      el('div', { class: 'kop-rechts' }, syncbalk(), r.naam === 'kozijn' ? null : rolKnop())));   // 1.1 (wens 54): in het invulblad geen Kantoor/Bouw
    return [zijbalk(), hdr];
  }
  // ------------------------------------------------------------------ 1.2.3 (wens 83): de zijbalk links
  // Pc: vast links, in te vouwen tot een smalle strook met pictogrammen (de stand blijft op dit toestel). Smal scherm (tot 760 px): een lade over
  // het scherm, standaard dicht; de knop links in de balk opent hem, een tik ernaast of op een onderdeel sluit hem.
  var ZIJ = 'inmeten-zijbalk';
  function zijIn() { try { return localStorage.getItem(ZIJ) === 'in' || zijAuto(); } catch (e) { return false; } }
  function zijSmal() { return (document.documentElement.clientWidth || window.innerWidth) < 761; }
  /** 1.2.4 (U10): op een tekenscherm (gevel of plattegrond) op een pc tot 1680 breed vanzelf ingevouwen: de tekening krijgt de ruimte. 1.2.5 (V8): ook Alle gevels.
      Uitvouwen met de knop blijft gelden zolang de app open is. */
  function zijAuto() { var r = S.route || {}, w = document.documentElement.clientWidth || window.innerWidth; return (r.naam === 'tekening' || r.naam === 'naast') && w >= 761 && w < 1680 && !S.zbTekUit; }
  function zijOpen(b) { S.zbOpen = !!b; document.body.classList.toggle('zb-open', !!b); }
  function zijKnop() {
    if (zijSmal() || document.body.classList.contains('tw-bouw')) { zijOpen(!S.zbOpen); return; }
    if (zijAuto()) { S.zbTekUit = true; try { localStorage.setItem(ZIJ, 'uit'); } catch (e) { } document.body.classList.remove('zb-in'); render(true); return; }
    if (((S.route || {}).naam === 'tekening' || (S.route || {}).naam === 'naast') && S.zbTekUit) { S.zbTekUit = false; render(true); return; }
    var nu = !zijIn();
    try { localStorage.setItem(ZIJ, nu ? 'in' : 'uit'); } catch (e) { }
    document.body.classList.toggle('zb-in', nu);
    render(true);
  }
  function zbItem(href, ico, tekst, actief, data, op) {
    return el(href ? 'a' : 'button', { class: 'zb-item' + (actief ? ' actief' : ''), href: href || null, type: href ? null : 'button', title: tekst, 'data-zb': data, 'aria-current': actief ? 'page' : null,
      onclick: function () { zijOpen(false); if (op) op(); } }, twIco(ico), el('span', { class: 'zb-tekst' }, tekst));
  }
  var PTAB_ICO = { tekeningen: 'tekening', kozijnen: 'vakken', opname: 'foto', eindresultaat: 'klaar', rapporten: 'rapport', project: 'tekening', dag: 'klaar' };
  function zijbalk() {
    var r = S.route || {}, p = S.proj && r.pid && S.projId === r.pid ? S.proj.project : null, kan = isKantoor(), tab = p ? tabVanRoute(r) : null, inG = zijIn();
    var tabs = null;
    if (p && kan) tabs = el('nav', { class: 'proj-tabs zb-tabs', 'aria-label': 'Tabbladen van het project' }, PTABS.map(function (x, i) {
      return el('a', { class: 'proj-tab zb-item' + (tab === x[0] ? ' actief' : ''), href: '#/p/' + p.id + '/' + x[0], 'data-ptab': x[0], title: x[1], 'aria-current': tab === x[0] ? 'page' : null, onclick: function () { zijOpen(false); } },
        twIco(PTAB_ICO[x[0]]), el('span', { class: 'nr' }, String(i + 1)), el('span', { class: 'zb-tekst' }, x[1]));
    }));
    else if (p) tabs = el('nav', { class: 'zb-tabs', 'aria-label': 'Project' }, [   // de bouw met de instelling Zoals op de pc
      zbItem('#/p/' + p.id, 'tekening', 'Project', r.naam === 'project', 'project'),
      faseNu() !== 'voorbereiding' ? zbItem('#/p/' + p.id + '/rapport', 'rapport', 'Rapport', r.naam === 'rapport', 'rapport') : null,
      zbItem('#/p/' + p.id + '/3d', 'lijst', '3D', r.naam === '3d', '3d')]);
    return [el('div', { class: 'zb-achter', 'aria-hidden': 'true', onclick: function () { zijOpen(false); } }),
      el('aside', { class: 'zijbalk', 'aria-label': 'Zijbalk' },
        el('div', { class: 'zb-kop' }, merk(false),
          el('button', { class: 'zb-inklap', type: 'button', 'data-knop': 'zijbalk-inklap', 'aria-label': inG ? 'Zijbalk uitvouwen' : 'Zijbalk invouwen', title: inG ? 'Uitvouwen' : 'Invouwen', onclick: zijKnop }, twIco(inG ? 'volgend' : 'vorig'))),
        el('nav', { class: 'zb-nav', 'aria-label': 'Onderdelen' },
          zbItem('#/', 'map', 'Projecten', r.naam === 'projecten', 'projecten'),
          p ? el('div', { class: 'zb-groep' }, el('div', { class: 'zb-project', title: p.werknummer + ' · ' + p.adres }, el('b', null, p.werknummer), el('span', { class: 'zb-tekst' }, p.adres)), tabs) : null),
        el('div', { class: 'zb-onder' },
          zbItem('#/beheer', 'instel', 'Instellingen', r.naam === 'beheer', 'instellingen'),
          themaKnop(),
          el('div', { class: 'zb-versie zacht klein' }, 'Inmeten ' + VERSIE)))];
  }
  /** De bouw (werkvlakstijl): dezelfde lade, met wat er in het menu stond. Standaard dicht; de knop rechts in de balk opent hem. */
  function zijbalkBouw() {
    var r = S.route || {}, p = S.proj && r.pid && S.projId === r.pid ? S.proj.project : null, donker = document.documentElement.getAttribute('data-thema') === 'donker';
    function m(ico, t, op, data, actief) { var b = zbItem(null, ico, t, actief, data, op); b.setAttribute('data-menu', data); return b; }
    var bt = p ? ((S.btab && S.btab[p.id]) || 'project') : null;
    return [el('div', { class: 'zb-achter', 'aria-hidden': 'true', onclick: function () { zijOpen(false); } }),
      el('aside', { class: 'zijbalk zb-bouw', 'aria-label': 'Menu' },
        el('div', { class: 'zb-kop' }, merk(false), el('button', { class: 'zb-inklap', type: 'button', 'aria-label': 'Sluiten', title: 'Sluiten', 'data-knop': 'zijbalk-dicht', onclick: function () { zijOpen(false); } }, twIco('sluit'))),
        el('nav', { class: 'zb-nav', 'aria-label': 'Onderdelen' },
          m('map', 'Projecten', function () { ga('#/'); }, 'projecten', r.naam === 'projecten'),
          p ? el('div', { class: 'zb-groep' }, el('div', { class: 'zb-project', title: p.werknummer + ' · ' + p.adres }, el('b', null, p.werknummer), el('span', { class: 'zb-tekst' }, p.adres)),
            el('nav', { class: 'zb-tabs', 'aria-label': 'Project' }, BTABS.map(function (x) { return m(PTAB_ICO[x[0]], x[1], function () { ga('#/p/' + p.id + '/' + x[0]); }, 'tab-' + x[0], r.naam === 'project' && bt === x[0]); }))) : null,
          m('inlezen', 'Project inlezen', inlezen, 'inlezen')),
        el('div', { class: 'zb-onder' },
          m('instel', 'Instellingen', function () { ga('#/beheer'); }, 'instellingen', r.naam === 'beheer'),
          m('oog', donker ? 'Lichte modus' : 'Donkere modus', wisselThema, 'thema'),
          m('wissel', 'Wisselen naar kantoor', wisselRol, 'rol'),
          el('div', { class: 'zb-versie zacht klein' }, 'Inmeten ' + VERSIE + ' · bouw')))];
  }
  /** 1.2 (wens 56): de balk bovenin voor de bouw op de telefoon: de knop voor de zijbalk (1.2.3 wens 83: een lade links met projecten, inlezen,
      licht/donker, instellingen, kantoor/bouw), terug (of het beeldmerk), de titel en delen met een stip voor de stand. Geen gouden strook, geen balk "Alles staat op dit toestel". */
  function kopTelefoon(titel, sub, terug) {
    var pid = S.route && S.route.pid;
    var h = el('header', { class: 'tw-kop' },
      twKnop('balk', 'Menu', kopMenu, { 'data-tw': 'kop-menu' }),
      terug ? twKnop('terugpijl', 'Terug', function () { ga(terug); }, { 'data-tw': 'kop-terug' }) : el('a', { class: 'tw-ic tw-home', href: '#/', 'aria-label': 'Projecten' }, icoon(32)),
      el('div', { class: 'tw-kop-titel' }, el('b', null, titel), sub ? el('small', null, sub) : null),
      pid ? twKnop('delen', 'Project delen', function () { if (S.conflicten.length) toonBotsingen(); else delen(pid); }, { 'data-tw': 'kop-delen', class: 'tw-delen' }) : null);
    var d = h.querySelector('.tw-delen');
    if (d) d.appendChild(el('span', { class: 'tw-delstip' }));
    setTimeout(tekenSyncbalk, 0);
    return zijbalkBouw().concat([h]);
  }
  function kopMenu() { zijOpen(!S.zbOpen); }
  function rolKnop() {
    return el('button', { class: 'rol-knop', type: 'button', title: 'Wisselen tussen kantoor en bouw', 'aria-label': 'Rol: ' + (ROL === 'KAN' ? 'kantoor' : 'bouw') + '. Tik om te wisselen.', onclick: wisselRol },
      el('span', { class: ROL === 'KAN' ? 'aan' : '' }, 'Kantoor'), el('span', { class: ROL === 'BOUW' ? 'aan' : '' }, 'Bouw'));
  }
  function zetRol(r) {
    ROL = r === 'BOUW' ? 'BOUW' : 'KAN';
    try { localStorage.setItem(ROLSLEUTEL, ROL); } catch (e) { }
    Lokaal.zetRol(ROL);
    S.sessie = { ingelogd: true, rol: ROL, rolNaam: ROL === 'KAN' ? 'Kantoor' : 'Bouw', proef: false };
  }
  /** 1.0 (wens 33): wisselen tussen kantoor en bouw gaat altijd naar de projectlijst van die rol (de schermen verschillen te veel).
      Wat nog niet is opgeslagen gaat eerst naar de opslag; de adresregel volgt (terug in de browser komt niet in een scherm van de andere rol). */
  function wisselRol() {
    if (paneel) { if (!bewaarMaat()) return; sluitPaneel(); }
    var pid = S.projId;   // 1.2.4 (U12): in het project blijven (op de startpagina van het project voor de andere rol)
    (S.wachtrij.length ? synchroniseer(true) : Promise.resolve()).catch(function () { }).then(function () {
      zetRol(ROL === 'KAN' ? 'BOUW' : 'KAN');
      S.gekozen = null; S.modus = 'kiezen'; S.keuze = []; S.projId = null; S.proj = null; S.toevoegen = null; S.terugNaar = null;
      return laadStand();
    }).then(function () {
      var nog = pid && S.stand && (S.stand.projecten || []).some(function (p) { return p.id === pid && (ROL !== 'BOUW' || (!p.archief && (p.fase || 'voorbereiding') !== 'voorbereiding')); });   // de bouw alleen in een vrijgegeven project
      var doel = nog ? '#/p/' + pid + (ROL === 'BOUW' ? '/project' : '') : '#/';
      if (location.hash !== doel) location.replace(location.pathname + location.search + doel);
      render();
      toast('Je werkt nu als ' + S.sessie.rolNaam.toLowerCase() + '.', 'ok');
    }, function (e) { toast(e.message, 'fout'); });
  }
  function voet() {
    return el('footer', { class: 'voet' }, el('span', null, 'Inmeten ' + VERSIE + ' · ' + (S.sessie && S.sessie.rolNaam || '')),
      el('span', null, 'Alles staat op dit toestel' + (S.stand && S.stand.toestel && S.stand.toestel.naam ? ' (' + S.stand.toestel.naam + ')' : '') + (S.stand && !S.stand.opslag ? ' · LET OP: deze browser bewaart niets (privévenster?)' : '')));
  }

  // ------------------------------------------------------------------ kiezen, inloggen, eerste keer
  function kiesScherm() {
    function kies(r) { zetRol(r); start2(); }
    return inlogVak([el('p', { class: 'zacht' }, 'Kozijnen inmeten bij renovatie. Werkt in de browser, ook zonder netwerk; alles blijft op dit toestel. Wie ben je?'),
      el('div', { class: 'kiesrol' },
        el('button', { class: 'knop hoofd', type: 'button', onclick: function () { kies('KAN'); } }, 'Kantoor', el('small', null, 'op de pc: projecten, tekeningen, kozijnen aanklikken')),
        el('button', { class: 'knop donker', type: 'button', onclick: function () { kies('BOUW'); } }, 'Bouw', el('small', null, 'op de telefoon: maten, onderdelen, foto\'s'))),
      el('p', { class: 'zacht klein' }, 'Wisselen kan later altijd met de knop Kantoor / Bouw bovenin.'),
      el('p', { class: 'klein' }, el('a', { href: '#/welkom', 'data-knop': 'welkom-terug', onclick: function (e) { e.preventDefault(); welkomZet(false); render(); } }, 'Uitleg en installeren')),
      el('div', { class: 'onder' }, 'Inmeten ' + VERSIE), el('div', { class: 'ruimte' }), themaKnop()]);
  }

  // ------------------------------------------------------------------ 1.2.7 (wens 94): welkom en installeren
  // Bij de eerste start (nog geen kantoor of bouw gekozen) eerst een korte uitleg: wat de app is en hoe je hem installeert, per toestel.
  // Daarna "Naar de app". Later terug te vinden onder Instellingen (en met de link op het startscherm).
  var WELKOMSLEUTEL = 'inmeten-welkom', installVraag = null;
  function welkomGezien() { try { return localStorage.getItem(WELKOMSLEUTEL) === '1'; } catch (e) { return true; } }
  function welkomZet(gezien) { try { if (gezien) localStorage.setItem(WELKOMSLEUTEL, '1'); else localStorage.removeItem(WELKOMSLEUTEL); } catch (e) { } }
  window.addEventListener('beforeinstallprompt', function (e) {   // Android Chrome en Edge/Chrome op de pc: de browser biedt installeren aan; dat doen we met een eigen knop
    e.preventDefault(); installVraag = e;
    var k = document.querySelector('[data-knop=welkom-installeer]'); if (k) k.hidden = false;
  });
  window.addEventListener('appinstalled', function () { installVraag = null; var k = document.querySelector('[data-knop=welkom-installeer]'); if (k) k.hidden = true; toast('De app staat erop. Je vindt hem bij je apps.', 'ok'); });
  /** Welk toestel: 'iphone' (ook iPad), 'android' of 'pc'. */
  function welkToestel() {
    var ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
    if (/Android/.test(ua)) return 'android';
    return 'pc';
  }
  function alsApp() { try { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; } catch (e) { return false; } }
  function welkomInhoud() {
    var nu = welkToestel(), app = alsApp();
    var stappen = {
      android: ['Android (Chrome)', ['Tik rechtsboven op ⋮ (de drie puntjes).', 'Kies App installeren (of Toevoegen aan startscherm) en tik op Installeren.', 'De app staat daarna bij je apps en op het startscherm.']],
      iphone: ['iPhone en iPad (Safari)', ['Open de link in Safari (niet in een andere app).', 'Tik onderin op Deel (het vierkantje met de pijl omhoog).', 'Kies Zet op beginscherm en tik op Voeg toe.']],
      pc: ['Pc (Edge of Chrome)', ['Klik rechts in de adresbalk op het installatie-icoon (een schermpje met een pijltje of een plusje).', 'Of in het menu (⋯ of ⋮): Apps > Deze site als app installeren (Edge) of Opslaan en delen > App installeren (Chrome).', 'De app opent dan in een eigen venster, met een icoon in het startmenu.']]
    };
    var volgorde = [nu].concat(['android', 'iphone', 'pc'].filter(function (x) { return x !== nu; }));
    var knop = el('button', { class: 'knop hoofd', type: 'button', 'data-knop': 'welkom-installeer', onclick: function () {
      if (!installVraag) return;
      var v = installVraag; installVraag = null;
      v.prompt(); (v.userChoice || Promise.resolve({})).then(function (c) { if (c && c.outcome === 'accepted') toast('De app wordt geïnstalleerd.', 'ok'); }, function () { });
    } }, 'Installeren op dit toestel');
    knop.hidden = !installVraag;
    return [el('h1', null, 'Welkom'),
      el('p', null, 'Met deze app meet je kozijnen in bij renovatie. Op kantoor zet je de tekeningen en de kozijnen klaar; op de bouw vul je de maten, foto' + String.fromCharCode(39) + 's en opmerkingen in. Alles blijft op dit toestel en werkt ook zonder netwerk.'),
      el('h2', null, app ? 'De app is geïnstalleerd' : 'Installeren'),
      app ? el('p', { class: 'zacht' }, 'Je gebruikt de app al vanaf het beginscherm. De uitleg hieronder is voor een ander toestel.') : el('p', { class: 'zacht' }, 'Zet de app op je beginscherm: dan start hij als een gewone app, ook zonder netwerk, en bewaart de browser de gegevens beter.'),
      app ? null : knop,
      el('div', { class: 'welkom-toestellen' }, volgorde.map(function (x) {
        var s = stappen[x];
        return el('div', { class: 'welkom-toestel' + (x === nu ? ' nu' : ''), 'data-welkom-toestel': x },
          el('h3', null, s[0], x === nu ? el('span', { class: 'welkom-nu' }, 'dit toestel') : null),
          el('ol', null, s[1].map(function (t) { return el('li', null, t); })));
      })),
      el('div', { class: 'let klein', 'data-welkom': 'delen' }, el('b', null, 'Delen tussen toestellen: '), 'dat gaat nog met het projectbestand (Project delen > Opslaan als bestand; op het andere toestel Project inlezen). Er is geen server die het vanzelf doet.')];
  }
  function welkomScherm(eerste) {
    var verder = el('button', { class: 'knop hoofd groot', type: 'button', 'data-knop': 'welkom-verder', onclick: function () {
      welkomZet(true);
      if (eerste || !ROL) render(); else if (S.welkomTerug) { var tg = S.welkomTerug; S.welkomTerug = null; ga(tg); } else ga('#/beheer');
    } }, eerste || !ROL ? 'Naar de app' : 'Terug naar de app');
    var inhoud = el('div', { class: 'welkom', 'data-welkom': 'scherm' }, welkomInhoud(), el('div', { class: 'ruimte' }), verder, el('div', { class: 'onder zacht klein' }, 'Inmeten ' + VERSIE));
    if (eerste || !ROL) return inlogVak(inhoud);
    return [kop('Welkom en installeren', '', '#/beheer'), el('div', { class: 'inhoud' }, inhoud)];
  }

  // ------------------------------------------------------------------ projecten
  function telling(p) {
    return el('span', { class: 'telling' },
      el('span', null, el('i', { class: 'r' }), String(p.rood)), el('span', null, el('i', { class: 'o' }), String(p.oranje)), el('span', null, el('i', { class: 'g' }), String(p.groen)));
  }
  function balkje(p) {
    var t = p.rood + p.oranje + p.groen || 1;
    return el('div', { class: 'balkje', title: p.groen + ' compleet, ' + p.oranje + ' deels, ' + p.rood + ' niets' },
      el('div', { class: 'g', style: 'width:' + (100 * p.groen / t) + '%' }), el('div', { class: 'o', style: 'width:' + (100 * p.oranje / t) + '%' }), el('div', { class: 'r', style: 'width:' + (100 * p.rood / t) + '%' }));
  }
  function projectenScherm() {
    var lijst = (S.stand.projecten || []).filter(function (p) { return !p.archief; });   // 1.2.2 (wens 77): het archief staat apart onderaan (in- en uitklapbaar)
    var archief = (S.stand.projecten || []).filter(function (p) { return p.archief; });
    // 1.1: het voorbeeldproject staat alleen in de lijst met de schakelaar Voorbeeldproject tonen (Instellingen); standaard uit
    var vbVerborgen = voorbeeldTonen() ? 0 : lijst.filter(function (p) { return p.voorbeeld; }).length;
    if (vbVerborgen) lijst = lijst.filter(function (p) { return !p.voorbeeld; });
    // 0.6 (wens 18): de bouw ziet de vrijgegeven projecten bovenaan (daarna ingemeten, dan in voorbereiding)
    if (!isKantoor()) { var volg = { vrijgegeven: 0, ingemeten: 1, voorbereiding: 2 }; lijst = lijst.map(function (p, i) { return { p: p, i: i }; }).sort(function (a, b) { return (volg[a.p.fase] - volg[b.p.fase]) || a.i - b.i; }).map(function (x) { return x.p; }); }
    var vb = heeftVoorbeeld();
    var vbNoot = vbVerborgen ? el('div', { class: 'zacht klein', 'data-voorbeeld-verborgen': String(vbVerborgen) }, 'Het voorbeeldproject (verzonnen gegevens) staat op dit toestel maar wordt niet getoond. ', el('button', { class: 'knop klein', type: 'button', 'data-knop': 'voorbeeld-tonen', onclick: function () { zetVoorbeeldTonen(true); render(true); } }, 'Toch tonen')) : null;
    var leeg = el('div', { class: 'info', 'data-leeg': 'projecten' }, isKantoor() ? 'Nog geen projecten op dit toestel. Begin met + Nieuw project, lees een projectbestand in, of probeer eerst het voorbeeldproject (verzonnen gegevens).'
      : 'Nog geen projecten op dit toestel. Kantoor stuurt je een projectbestand (WhatsApp, mail of OneDrive): tik op Project inlezen en kies dat bestand. Of probeer eerst het voorbeeldproject.');
    var knoppen = el('div', { class: 'knoppenrij' },
      el('button', { class: 'knop' + (isKantoor() ? '' : ' hoofd'), type: 'button', onclick: inlezen }, 'Project inlezen'),
      vb || lijst.length ? null : el('button', { class: 'knop', type: 'button', onclick: voorbeeldLaden }, 'Voorbeeldproject laden'),
      isKantoor() ? el('button', { class: 'knop hoofd', type: 'button', onclick: function () { projectDialoog(null); } }, '+ Nieuw project') : null);
    var inh;
    if (isKantoor()) {
      inh = el('div', { class: 'inhoud' },
        el('div', { class: 'rij tussen' }, el('h1', null, 'Projecten'),
          knoppen),
        el('div', { class: 'ruimte' }), vbNoot,
        lijst.length ? el('div', { class: 'tabelvak' }, el('table', { class: 'lijst' },
          el('thead', null, el('tr', null, el('th', null, 'Werknummer'), el('th', null, 'Fase'), el('th', null, 'Adres'), el('th', null, 'Omschrijving'), el('th', { class: 'getal' }, 'Tekeningen'), el('th', { class: 'getal' }, 'Kozijnen'), el('th', null, 'Status'), el('th', null, ''), el('th', null, 'Gedeeld / ingelezen'))),
          el('tbody', null, lijst.map(function (p) {
            return el('tr', { class: 'klik', onclick: function () { ga('#/p/' + p.id); } },
              el('td', null, el('b', null, p.werknummer), p.archief ? el('span', { class: 'zacht klein' }, ' (archief)') : null), el('td', null, faseBadge(p.fase)), el('td', null, p.adres), el('td', { class: 'zacht' }, p.omschrijving),
              el('td', { class: 'getal' }, String(p.tekeningen)), el('td', { class: 'getal' }, String(p.kozijnen)), el('td', null, telling(p)), el('td', null, balkje(p)),
              el('td', { class: 'zacht klein' }, (p.gedeeld ? 'gedeeld ' + tijd(p.gedeeld.t) : 'nog niet gedeeld') + (p.ingelezen ? ' · ingelezen ' + tijd(p.ingelezen.t) : '')));
          })))) : leeg,
        archief.length ? el('details', { class: 'blok archief-vak', 'data-blok': 'archief', open: S.archief ? 'open' : null, ontoggle: function (e) { S.archief = e.target.open; } },   // 1.2.2 (wens 77)
          el('summary', null, el('b', null, 'Archief'), el('span', { class: 'zacht' }, ' (' + archief.length + ')')),
          el('div', { class: 'tabelvak' }, el('table', { class: 'lijst' }, el('tbody', null, archief.map(function (p) {
            return el('tr', { 'data-archief': p.werknummer },
              el('td', null, el('b', null, p.werknummer)), el('td', null, p.adres), el('td', { class: 'zacht' }, p.omschrijving), el('td', { class: 'getal' }, p.kozijnen + ' kozijnen'),
              el('td', null, el('div', { class: 'knoppenrij' },
                el('button', { class: 'knop klein', type: 'button', onclick: function () { ga('#/p/' + p.id); } }, 'Openen'),
                el('button', { class: 'knop klein', type: 'button', 'data-knop': 'terugzetten', onclick: function () { archiveren(p); } }, 'Terugzetten'))));
          }))))) : null);
    } else {
      // 1.0 (wens 30): de bouw ziet alleen de vrijgegeven projecten (en die al ingemeten zijn)
      var nogNiet = lijst.filter(function (p) { return (p.fase || 'voorbereiding') === 'voorbereiding'; }).length;
      lijst = lijst.filter(function (p) { return (p.fase || 'voorbereiding') !== 'voorbereiding'; });
      inh = el('div', { class: 'inhoud' }, el('h1', null, 'Projecten'), el('div', { class: 'ruimte' }), knoppen, el('div', { class: 'ruimte' }), vbNoot,
        nogNiet ? el('div', { class: 'zacht klein', 'data-nog-niet': String(nogNiet) }, nogNiet + (nogNiet === 1 ? ' project staat nog in voorbereiding bij kantoor en staat' : ' projecten staan nog in voorbereiding bij kantoor en staan') + ' daarom niet in deze lijst.') : null,
        lijst.length ? el('div', { class: 'kaarten bouw-projecten' }, lijst.map(function (p) {
          if (telefoonBouw()) return el('button', { class: 'kaart tw-projkaart', type: 'button', 'data-project': p.werknummer, onclick: function () { ga('#/p/' + p.id); } },   // 1.2 (wens 56): nummer, adres, het balkje
            el('div', { class: 'rij tussen' }, el('b', { class: 'groot' }, p.werknummer), el('span', { class: 'zacht klein' }, p.groen + ' van ' + p.kozijnen + ' ingevuld')), el('div', { class: 'mid' }, p.adres), balkje(p));
          return el('button', { class: 'kaart' + (p.fase === 'voorbereiding' ? ' nog-niet' : ''), type: 'button', onclick: function () { ga('#/p/' + p.id); } },
            el('div', { class: 'rij tussen' }, el('div', { class: 'groot' }, p.werknummer), faseBadge(p.fase)), el('div', { class: 'mid' }, p.adres),
            p.fase === 'voorbereiding' ? el('div', { class: 'zacht klein' }, 'nog niet vrijgegeven door kantoor') : null,
            el('div', { class: 'rij tussen' }, el('span', { class: 'zacht' }, p.kozijnen + ' kozijnen'), telling(p)), el('div', { class: 'ruimte' }), balkje(p),
            el('div', { class: 'zacht klein' }, p.gedeeld ? 'gedeeld ' + tijd(p.gedeeld.t) : 'nog niet gedeeld'));
        })) : leeg);
    }
    return [kop('Projecten'), inh];
  }
  function heeftVoorbeeld() { return ((S.stand && S.stand.projecten) || []).some(function (p) { return p.werknummer === '99101'; }); }
  // 1.1: de schakelaar Voorbeeldproject tonen (alleen op dit toestel; standaard uit: een nieuwe gebruiker begint met een lege lijst)
  var VBSLEUTEL = 'inmeten-voorbeeld';
  function voorbeeldTonen() { try { return localStorage.getItem(VBSLEUTEL) === 'aan'; } catch (e) { return false; } }
  function zetVoorbeeldTonen(aan) { try { if (aan) localStorage.setItem(VBSLEUTEL, 'aan'); else localStorage.removeItem(VBSLEUTEL); } catch (e) { } }
  function voorbeeldLaden() {
    var w = wachtVak('Voorbeeldproject', 'Het voorbeeldproject (verzonnen gegevens) wordt op dit toestel gezet ...');
    zetVoorbeeldTonen(true);   // 1.1: wie het voorbeeld laadt, wil het ook zien
    window.Voorbeeld.laad().then(function (pid) {
      w.weg();
      return laadStand().then(function () { S.projId = null; return laadProject(pid); }).then(function () { toast('Voorbeeldprojecten 99101 en 99102 staan op dit toestel (verzonnen gegevens).', 'ok'); ga('#/p/' + pid); });
    }).catch(function (e) { w.weg(); laadStand().then(function () { render(); }, function () { }); dialoog('Voorbeeldproject', el('p', null, e.message)); });
  }
  function vanToestel(p) {
    // 1.2.2 (wens 77): met de projectnaam en hoeveel kozijnen en foto's; eerst delen kan nog (Project delen = het projectbestand bewaren of versturen)
    var z = S.proj && S.projId === p.id ? zicht() : null, nk = z ? z.kozijnen.length : p.kozijnen || 0;
    var nf = z ? z.kozijnen.reduce(function (a, k) { return a + (k.fotos || []).length; }, 0) + (z.opnames || []).reduce(function (a, o) { return a + ((o.fotos || []).length || 0); }, 0) : null;
    dialoog('Project verwijderen', [el('p', null, el('b', null, 'Project ' + p.werknummer + (p.adres ? ', ' + p.adres : '')), ': ' + nk + (nk === 1 ? ' kozijn' : ' kozijnen') + (nf !== null ? ', ' + nf + (nf === 1 ? ' foto' : ' foto' + String.fromCharCode(39) + 's') : '') + '.'),
      el('p', null, 'Dit haalt het project van dit toestel: tekeningen, kozijnen, maten, foto' + String.fromCharCode(39) + 's, opnames en ingesproken teksten. Niet gedeelde wijzigingen zijn dan weg. Op andere toestellen blijft het staan. Dit kan niet ongedaan worden.')],
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Eerst delen / opslaan als bestand', waarde: 'delen' }, { tekst: 'Verwijderen', klasse: 'gevaar', waarde: 'weg' }]).then(function (ja) {
      if (ja === 'delen') { delen(p.id); return; }
      if (ja !== 'weg') return;
      S.wachtrij = S.wachtrij.filter(function (w) { return w.project !== p.id; });
      S.conflicten = S.conflicten.filter(function (c) { return (c.pid || (c.w && c.w.project)) !== p.id; });
      bewaarWachtrij();
      Lokaal.projectVanToestel(p.id).then(laadStand).then(function () { S.projId = null; S.proj = null; toast('Project ' + p.werknummer + ' staat niet meer op dit toestel.', 'ok'); ga('#/'); }, function (e) { toast(e.message, 'fout'); });
    });
  }
  function csvExport(p) {
    try { bewaarAls(new Blob([Lokaal.csv(p.id)], { type: 'text/csv;charset=utf-8' }), 'inmeten-' + String(p.werknummer).replace(/[^A-Za-z0-9_\-]+/g, '-') + '.csv'); }
    catch (e) { toast(e.message, 'fout'); }
  }
  function projectDialoog(p) {
    var w = el('input', { type: 'text', value: p ? p.werknummer : '', maxlength: 30 }), a = el('input', { type: 'text', value: p ? p.adres : '', maxlength: 200 }),
      o = el('textarea', { maxlength: 500 }); o.value = p ? p.omschrijving : '';
    dialoog(p ? 'Project wijzigen' : 'Nieuw project', [el('label', { class: 'veld' }, el('span', null, 'Werknummer'), w), el('label', { class: 'veld' }, el('span', null, 'Adres'), a), el('label', { class: 'veld' }, el('span', null, 'Omschrijving'), o)],
      (p ? [{ tekst: p.archief ? 'Terugzetten uit het archief' : 'Archiveren', klasse: 'links', waarde: '#archief' }, { tekst: 'Verwijderen', klasse: 'gevaar', waarde: '#weg' }] : []).concat([{ tekst: 'Annuleren', waarde: null }, {   // 1.2.2 (wens 77)
        tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
          return doe('/api/k/project', { id: p ? p.id : '', werknummer: w.value, adres: a.value, omschrijving: o.value }, 'Opgeslagen.').then(function (j) { return j.uit.id; });
        }
      }])).then(function (id) {
        if (!id) return;
        if (id === '#archief') { archiveren(p); return; }
        if (id === '#weg') { vanToestel(p); return; }
        laadStand().then(function () { if (p) { laadProject(p.id).then(function () { render(); }); } else ga('#/p/' + id); });
      });
  }

  // ------------------------------------------------------------------ project
  /** Een kleine tekening met de kozijnen. laag (0.6, wens 16): leeg = de stand van het inmeten (rood/oranje/groen); 'voor' = de voorbereiding van kantoor
      (ongewijzigd); 'opmeting' = zoals op het werk vastgelegd: op de gemeten maat (vast punt linksonder) als de tekening geschaald is, oranje rand = afwijkend,
      blauw = nieuw op de bouw, grijs gestippeld = vervalt. B, Hh = de grootte in pixels (standaard 400 x 300). */
  function tekDuim(t, kz, laag, B, Hh) {
    B = B || 400; Hh = Hh || 300;
    var c = el('canvas', { class: 'duim', width: B, height: Hh });
    var tel = { rood: 0, oranje: 0, groen: 0 };
    kz.forEach(function (k) { tel[k.status]++; });
    var tek = function (achter) {
      var ctx = c.getContext('2d'), ky = V.ky(t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, B, Hh);
      var s = Math.min((B - 20) / t.w, (Hh - 20) / (t.h * ky)), ox = (B - t.w * s) / 2, oy = (Hh - t.h * ky * s) / 2;
      ctx.setTransform(s, 0, 0, s * ky, ox, oy);
      achter(ctx, s);
      var getekend = [];
      kz.forEach(function (k) {
        var pts = k.pts, rand = KLEUR[k.status], vlak = KLEUR_VLAK[k.status], dik = 2, streep = false;
        if (laag === 'voor') { pts = O.voorOmtrek(k); if (!pts) return; rand = '#8c6d3a'; vlak = 'rgba(191,155,95,.16)'; }
        else if (laag === 'opmeting') {
          pts = O.opmetingOmtrek(k, t).pts;
          if (k.bouw) { rand = '#1f5fa8'; vlak = 'rgba(31,95,168,.16)'; dik = 3; }
          else if (k.vv) { rand = '#8a8a8a'; vlak = 'rgba(138,138,138,.10)'; streep = true; }
          else if (afwVan(k, t).length) { rand = '#e07b00'; vlak = 'rgba(224,123,0,.14)'; dik = 3.5; }
          else { rand = '#3b3326'; vlak = 'rgba(59,51,38,.06)'; }
        }
        ctx.beginPath(); pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath();
        ctx.setLineDash(streep ? [6 / s, 4 / s] : []);
        ctx.fillStyle = vlak; ctx.fill(); ctx.lineWidth = dik / s; ctx.strokeStyle = rand; ctx.stroke();
        if (streep) { var q = kader(pts); ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.moveTo(q[2], q[1]); ctx.lineTo(q[0], q[3]); ctx.lineWidth = 1 / s; ctx.stroke(); }
        ctx.setLineDash([]);
        getekend.push({ k: k, pts: pts, rand: rand });
      });
      // de merken op hun plek (groen = ingemeten, met een vinkje)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = '600 ' + (B > 500 ? 12 : 11) + 'px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (getekend.length <= 60) getekend.forEach(function (g) {
        var k = g.k, r = kader(g.pts), x = ox + (r[0] + r[2]) / 2 * s, y = oy + (r[1] + r[3]) / 2 * s * ky, ms = merkStijl(k, !laag), tx = ms.tx, w = ctx.measureText(tx).width + 6;   // 1.0: merktekst in de kleur van de fase
        ctx.fillStyle = ms.vul; ctx.fillRect(x - w / 2, y - 7, w, 14);
        if (laag || ms.fase) { ctx.strokeStyle = laag ? g.rand : ms.rand; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + .5, y - 6.5, w - 1, 13); }
        ctx.fillStyle = ms.tekst; ctx.fillText(tx, x, y + .5);
      });
    };
    var og = laag ? 1 : ondergrond(t.id);   // 1.0 wens 40 (het rapport: vaste stand)
    if (t.vector) haalVector(t.vector).then(function (v) { tek(function (ctx, s) { ctx.globalAlpha = og; tekenVector(ctx, v, s, true); ctx.globalAlpha = 1; }); }, function () { });
    else if (t.beeld) haalUrl(t.beeld).then(function (u) { var img = new Image(); img.onload = function () { tek(function (ctx) { ctx.globalAlpha = og; ctx.drawImage(img, 0, 0, t.w, t.h); ctx.globalAlpha = 1; }); }; img.src = u; }, function () { });
    else setTimeout(function () { tek(function () { }); }, 0);   // 1.0: een tekening zonder beeld (kozijnen zonder plek)
    return { doek: c, tel: tel };
  }
  /** 0.4 (wens 8): het overzicht om aan te klikken: elke ingeladen gevel en plattegrond met de kozijnen en hun merk op hun plek. */
  /** zonderLaag (1.0 wens 47/48): alleen de stand, zonder de schakelaar Inmeten / Voorbereiding / Opmeting (tab Kozijnen en Opname). */
  function overzichtKaarten(z, zonderLaag) {
    var p = z.project, laag = !zonderLaag && p.fase && p.fase !== 'voorbereiding' ? S.laag || '' : '';
    var kaarten = el('div', { class: 'kaarten overzicht-kaarten' }, z.tekeningen.map(function (t) {
      var kz = z.kozijnen.filter(function (k) { return k.tekening === t.id; });
      var d = tekDuim(t, kz, laag);
      return el('button', { class: 'kaart', type: 'button', 'aria-label': 'Open ' + t.naam + ' met ' + kz.length + ' kozijnen', onclick: function () { ga('#/p/' + p.id + '/t/' + t.id); } }, d.doek,
        el('div', { class: 'rij tussen' }, el('b', null, t.naam), el('span', { class: 'zacht klein' }, (t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel') + ' · ' + (t.soort === 'dxf' ? 'DXF' : 'beeld'))),
        el('div', { class: 'rij tussen' }, el('span', { class: 'zacht' }, kz.length + ' kozijnen' + (d.tel.groen ? ', ' + d.tel.groen + ' ingemeten' : '')), telling(d.tel)));
    }));
    if (!p.fase || p.fase === 'voorbereiding' || zonderLaag) return kaarten;
    // 0.6 wens 16: de tweede tekening. Inmeten = de stand (rood/oranje/groen); Voorbereiding = de tekening van kantoor; Opmeting = zoals op het werk vastgelegd
    // 1.2.1 (B15): op de bouw (telefoon) staat de schakelaar dicht onder "Andere weergave"; standaard alleen de gevels met de kozijnen
    var schakel = telefoonBouw() ? el('details', { class: 'laag-dicht', open: laag ? 'open' : null }, el('summary', { class: 'zacht klein' }, 'Andere weergave (voorbereiding, opmeting)'), laagSchakel()) : laagSchakel();
    return el('div', null, schakel, laag ? laagLegenda(laag) : null, kaarten);
  }
  function laagSchakel() {
    var laag = S.laag || '';
    return el('div', { class: 'laag-keuze knoppenrij', role: 'group', 'aria-label': 'Welke tekening' }, [['', 'Inmeten'], ['voor', 'Voorbereiding'], ['opmeting', 'Opmeting']].map(function (x) {
      return el('button', { type: 'button', class: 'knop klein' + (laag === x[0] ? ' aan' : ''), 'aria-pressed': laag === x[0] ? 'true' : 'false', 'data-laag': x[0] || 'inmeten', onclick: function () { S.laag = x[0]; render(true); } }, x[1]);
    }));
  }
  function laagLegenda(laag) {
    if (laag === 'voor') return el('div', { class: 'tek-legenda klein' }, el('span', null, el('i', { class: 'lv' }), 'de voorbereiding van kantoor (zoals vrijgegeven, ongewijzigd)'));
    return el('div', { class: 'tek-legenda klein' }, el('span', null, el('i', { class: 'lg' }), 'gelijk aan de voorbereiding'), el('span', null, el('i', { class: 'la' }), 'afwijkend'),
      el('span', null, el('i', { class: 'ln' }), 'nieuw op de bouw'), el('span', null, el('i', { class: 'lx' }), 'vervalt'), el('span', { class: 'zacht' }, 'geschaalde tekening: op de gemeten maat (vast punt linksonder)'));
  }
  function projectScherm() {
    if (isKantoor()) return kantoorProject(S.route.tab);   // 0.9: kantoor: het project in vijf tabbladen
    return bouwProject(S.route.tab);   // 1.0 (wens 30): de bouw in drie tabbladen
  }
  // ------------------------------------------------------------------ 0.9 (wens 29): het project van kantoor in vijf tabbladen
  // Bovenin alleen de naam, de status, Project delen (Kantoor/Bouw staat in de kop); per tab een hoofdknop, de rest in de tab zelf. Bestaande functies zijn verplaatst, niet opnieuw gebouwd.
  function telVan(kz) { var t = { rood: 0, oranje: 0, groen: 0 }; kz.forEach(function (k) { t[k.status] = (t[k.status] || 0) + 1; }); return t; }
  function projStand(p) { return ((S.stand && S.stand.projecten) || []).filter(function (x) { return x.id === p.id; })[0] || p; }
  /** tabs = de tabbladen ([naam, tekst]); standaard die van kantoor. Los van de rol, zodat de bouw later een eigen tabbalk kan krijgen. */
  function projKop(z, tab, tabs) {
    var p = z.project, fz = p.fase || 'voorbereiding';
    if (tabs !== false) tabs = tabs || PTABS;   // 1.2.3 (wens 83): false = zonder tabs (die staan in de zijbalk)
    return el('div', { class: 'proj-kop' },
      el('div', { class: 'proj-naam' },
        el('h1', null, isKantoor() ? el('button', { class: 'proj-titel', type: 'button', title: 'Projectgegevens wijzigen', 'data-knop': 'project-wijzigen', onclick: function () { projectDialoog(projStand(p)); } }, p.werknummer + ' · ' + p.adres) : el('span', { class: 'proj-titel' }, p.werknummer + ' · ' + p.adres), ' ', faseBadge(fz)),
        telling(telVan(z.kozijnen))),
      tabs === false ? null : el('nav', { class: 'proj-tabs', 'aria-label': 'Tabbladen van het project' }, tabs.map(function (x, i) {
        return el('a', { class: 'proj-tab' + (tab === x[0] ? ' actief' : ''), href: '#/p/' + p.id + '/' + x[0], 'data-ptab': x[0], 'aria-current': tab === x[0] ? 'page' : null }, el('span', { class: 'nr' }, String(i + 1)), telefoonBouw() ? twIco({ project: 'tekening', kozijnen: 'vakken', dag: 'klaar' }[x[0]] || 'lijst') : null, x[1]);
      })),
      el('button', { class: 'knop proj-delen', type: 'button', 'data-knop': 'delen', onclick: function () { delen(p.id); } }, 'Project delen'));
  }
  function kantoorProject(tab) {
    var z = zicht(), p = z.project;
    S.ptab = S.ptab || {};
    if (PTAB_NAMEN.indexOf(tab) < 0) tab = S.ptab[p.id] || 'tekeningen';
    S.ptab[p.id] = tab;
    var inh = tab === 'kozijnen' ? tabKozijnen(z) : tab === 'opname' ? tabOpname(z) : tab === 'eindresultaat' ? tabEind() : tab === 'rapporten' ? tabRapporten(z) : tabTekeningen(z);
    return [kop(p.werknummer, p.adres, '#/'), el('div', { class: 'inhoud proj-scherm', 'data-tab': tab },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', p.werknummer),
      projKop(z, tab), p.archief ? el('div', { class: 'let', 'data-blok': 'in-archief' }, 'Dit project staat in het archief. ', isKantoor() ? el('button', { class: 'knop klein', type: 'button', 'data-knop': 'terugzetten', onclick: function () { archiveren(projStand(p)); } }, 'Terugzetten') : null) : null, inh)];
  }
  /** De kop van het project boven een scherm dat bij een tab hoort (tekening, 3D, overzicht, rapport). */
  function projKopVak(z, tab) { return isKantoor() ? el('div', { class: 'proj-kop-vak' }, projKop(z, tab)) : null; }

  // ---- tab 1: Tekeningen
  function tabTekeningen(z) {
    var p = z.project, sub = S.sub1 || 'gevels';
    var gev = z.tekeningen.filter(function (t) { return t.gebruik !== 'plattegrond'; }), plat = z.tekeningen.filter(function (t) { return t.gebruik === 'plattegrond'; });
    var subs = el('div', { class: 'sub-tabs', role: 'tablist' }, [['gevels', 'Gevels (' + gev.length + ')'], ['plattegronden', 'Plattegronden (' + plat.length + ')'], ['3d', '3D']].map(function (x) {
      return el('button', { type: 'button', class: 'sub-tab' + (sub === x[0] ? ' actief' : ''), role: 'tab', 'aria-selected': sub === x[0] ? 'true' : 'false', 'data-sub': x[0], onclick: function () { S.sub1 = x[0]; render(true); } }, x[1]);
    }));
    var body = sub === '3d' ? drieDTab(z) : tekLijst(z, sub === 'plattegronden' ? plat : gev, sub === 'plattegronden');
    var vak = el('div', { class: 'tab-tekeningen' },
      el('div', { class: 'tab-hoofd' }, el('button', { class: 'knop hoofd', type: 'button', 'data-knop': 'importeren', onclick: function () { importDialoog(p.id, null); } }, 'Tekening importeren'),
        el('span', { class: 'zacht klein' }, 'Gevel of plattegrond: PNG, JPG, PDF of DXF. Kies uit een map, of sleep de bestanden hierheen.')),
      subs, body,
      el('div', { class: 'proj-beheer' }, el('h3', null, 'Project'), el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop klein', type: 'button', 'data-knop': 'wijzigen', onclick: function () { projectDialoog(projStand(p)); } }, 'Wijzigen'),
        el('button', { class: 'knop klein', type: 'button', 'data-knop': 'archief', onclick: function () { archiveren(projStand(p)); } }, p.archief ? 'Uit het archief' : 'Archiveren'),
        el('button', { class: 'knop klein gevaar', type: 'button', 'data-knop': 'van-toestel', onclick: function () { vanToestel(projStand(p)); } }, 'Van dit toestel'))));
    sleepVak(vak, function (files) { importDialoog(p.id, files); });
    return vak;
  }
  /** Bestanden op een vak slepen. */
  function sleepVak(vak, op) {
    vak.addEventListener('dragover', function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { e.preventDefault(); vak.classList.add('sleep-erover'); } });
    vak.addEventListener('dragleave', function (e) { if (e.target === vak) vak.classList.remove('sleep-erover'); });
    vak.addEventListener('drop', function (e) { vak.classList.remove('sleep-erover'); var f = e.dataTransfer && e.dataTransfer.files; if (!f || !f.length) return; e.preventDefault(); e.stopPropagation(); op([].slice.call(f)); });
  }
  /** Tekening importeren: eerst Gevel of Plattegrond, dan bestanden kiezen uit een map of inslepen (meer tegelijk: dezelfde soort). */
  function importDialoog(pid, files) {
    var soort = null, gekozen = files && files.length ? [].slice.call(files) : [];
    var keuze = el('div', { class: 'import-keuze', role: 'group', 'aria-label': 'Soort tekening' }), lijst = el('div', { class: 'zacht klein import-lijst' });
    var inp = el('input', { type: 'file', id: 'import-invoer', multiple: true, accept: '.png,.jpg,.jpeg,.pdf,.dxf,.dwg', class: 'verborgen-invoer', 'aria-label': 'Bestanden kiezen' });
    var vak = el('div', { class: 'import-vak' }, el('p', null, 'Sleep de bestanden hierheen'),
      el('button', { class: 'knop', type: 'button', 'data-knop': 'uit-map', onclick: function () { if (!soort) { toonFout('Kies eerst: Gevel of Plattegrond.'); return; } inp.click(); } }, 'Kies uit een map'), lijst, inp);
    function toonFout(t) { var f = document.querySelector('.dialoog .fout-tekst'); if (f) { f.textContent = t; f.classList.remove('verborgen'); } }
    function toon() {
      keuze.textContent = '';
      [['gevel', 'Gevel', 'aanzicht: kozijnen tekenen zoals ze in de gevel staan'], ['plattegrond', 'Plattegrond', 'bovenaanzicht: breedte, TS en de laag']].forEach(function (x) {
        keuze.appendChild(el('button', { type: 'button', class: 'import-soort' + (soort === x[0] ? ' aan' : ''), 'data-soort': x[0], 'aria-pressed': soort === x[0] ? 'true' : 'false', onclick: function () { soort = x[0]; toon(); } }, el('b', null, x[1]), el('small', null, x[2])));
      });
      vak.classList.toggle('uit', !soort);
      lijst.textContent = gekozen.length ? (gekozen.length === 1 ? '1 bestand: ' : gekozen.length + ' bestanden: ') + gekozen.map(function (f) { return f.name; }).join(', ') : '';
    }
    function klaar() { var b = [].filter.call(document.querySelectorAll('.dialoog .knoppen button'), function (x) { return x.textContent === 'Inladen'; })[0]; if (b) b.click(); }
    inp.addEventListener('change', function () { gekozen = [].slice.call(inp.files || []); toon(); if (soort && gekozen.length) klaar(); });
    sleepVak(vak, function (f) { gekozen = f; toon(); if (soort && gekozen.length) klaar(); });
    toon();
    dialoog('Tekening importeren', [el('p', null, 'Wat voor tekening is het?'), keuze, vak], [{ tekst: 'Annuleren', waarde: null }, {
      tekst: 'Inladen', klasse: 'hoofd', actie: function () {
        if (!soort) throw new Error('Kies eerst: Gevel of Plattegrond.');
        if (!gekozen.length) throw new Error('Kies een bestand uit een map, of sleep het in het vak.');
        return { soort: soort, files: gekozen };
      }
    }]).then(function (w) { if (w && w.files) laadBestanden(pid, w.soort, w.files); });
  }
  function laadBestanden(pid, gebruik, files) {
    var ids = [], vs = 0, fout = [], i = 0, w = wachtVak('Tekening inladen', files.length === 1 ? files[0].name + ' wordt ingeladen en omgezet ...' : files.length + ' bestanden worden ingeladen en omgezet ...');
    function volgende() {
      if (i >= files.length) return Promise.resolve();
      var f = files[i++];
      if (/\.dwg$/i.test(f.name)) { fout.push(f.name + ': een DWG kan de app niet lezen. Sla hem in het tekenprogramma op als DXF (ASCII), of maak er een PNG of JPG van.'); return volgende(); }
      return api('POST', '/api/k/tekening?project=' + encodeURIComponent(pid) + '&naam=' + encodeURIComponent(f.name) + '&gebruik=' + (gebruik === 'plattegrond' ? 'plattegrond' : 'gevel'), f, true).then(function (j) {
        ids = ids.concat(j.uit.ids || []); vs += j.uit.voorstellen || 0; (j.uit.meldingen || []).forEach(function (m) { toast(m); });
      }, function (e) { fout.push(f.name + ': ' + e.message); }).then(volgende);
    }
    return volgende().then(function () {
      w.weg();
      S.sub1 = gebruik === 'plattegrond' ? 'plattegronden' : 'gevels';
      if (ids.length) toast(ids.length + (ids.length === 1 ? (gebruik === 'plattegrond' ? ' plattegrond' : ' gevel') : (gebruik === 'plattegrond' ? ' plattegronden' : ' gevels')) + ' ingeladen' + (vs ? ', ' + vs + ' kozijnen herkend als voorstel (open de gevel in Kozijnen)' : '') + '.', 'ok');
      if (fout.length) dialoog('Niet alles ingeladen', fout.map(function (x) { return el('p', null, x); }));
      return laadStand().then(function () { return laadProject(pid); }).then(function () { ga('#/p/' + pid + '/tekeningen'); });
    }).catch(function (e) { w.weg(); toast(e.message, 'fout'); });
  }
  /** De lijst gevels of plattegronden: plaatje, naam, koppelnummer (gevel) of laag en peil (plattegrond), geschaald, kozijnen, verwijderen. */
  function tekLijst(z, lijst, plat) {
    var p = z.project;
    if (!lijst.length) return el('div', { class: 'info' }, plat ? 'Nog geen plattegrond. Tekening importeren > Plattegrond.' : 'Nog geen gevel. Tekening importeren > Gevel.');
    return el('div', { class: 'tek-lijst' + (plat ? ' plat' : '') }, lijst.map(function (t) {
      var kz = z.kozijnen.filter(function (k) { return k.tekening === t.id; }), d = tekDuim(t, kz, '', 150, 100);
      // 1.2.2 (wens 79): een tekening aantikken opent hem hier in Tekeningen (de documentweergave = 3D maken: bekijken, schalen, koppelen), niet in Kozijnen
      var open = function (m) { docOpen(p, t, m); };
      var naam = el('input', { type: 'text', value: t.naam, maxlength: 80, 'aria-label': 'Naam van ' + t.naam, 'data-veld-tek': 'naam' });
      naam.addEventListener('change', function () { tekNaamOpslaan(t, naam.value); });
      var cel3;
      if (plat) {
        var lg = KP.laagVan(t);
        var ln = el('input', { type: 'text', value: lg ? lg.naam : '', maxlength: 40, placeholder: 'bv. begane grond', 'aria-label': 'Laag van ' + t.naam, 'data-veld-tek': 'laag-naam' });
        var lp = el('input', { type: 'text', inputmode: 'numeric', value: lg ? String(lg.peil) : '', maxlength: 8, placeholder: 'peil', 'aria-label': 'Peil van de laag in mm', 'data-veld-tek': 'laag-peil' });
        var bew = function () { laagOpslaan(t, ln.value, lp.value); };
        ln.addEventListener('change', bew); lp.addEventListener('change', bew);
        cel3 = el('div', { class: 'tek-cel laag-cel' }, el('span', { class: 'cel-label' }, 'Laag en peil (mm)'), el('div', { class: 'laag-invoer' }, ln, lp));
      } else {
        var kn = el('input', { type: 'text', value: (t.kp && t.kp.nr) || '', maxlength: 12, placeholder: 'bv. 1', 'aria-label': 'Koppelnummer van ' + t.naam, 'data-veld-tek': 'koppelnr' });
        kn.addEventListener('change', function () { var n = kn.value.trim(); if (n && !KP.nrVan(n)) { toast('Een koppelnummer is kort: letters en cijfers, bv. 1 of 5a.', 'fout'); return; } kpOpslaan(t, { nr: n }, n ? t.naam + ' heeft koppelnummer ' + n + '.' : 'Koppelnummer weggehaald.'); });
        cel3 = el('div', { class: 'tek-cel' }, el('span', { class: 'cel-label' }, 'Koppelnummer'), kn);
      }
      var sch = t.schaal ? (t.kp && t.kp.schaalVan ? 'ja (uit koppeling ' + t.kp.schaalVan + ')' : 'ja') : 'nee';
      return el('div', { class: 'tek-rij', 'data-tek': t.id },
        el('button', { class: 'tek-duim', type: 'button', 'aria-label': 'Open ' + t.naam, title: 'Openen', onclick: function () { open(); } }, d.doek),
        el('div', { class: 'tek-cel naam-cel' }, el('span', { class: 'cel-label' }, 'Naam'), naam),
        cel3,
        el('div', { class: 'tek-cel' }, el('span', { class: 'cel-label' }, 'Geschaald'), el('span', { class: t.schaal ? '' : 'let-op', 'data-geschaald': t.schaal ? 'ja' : 'nee' }, sch)),
        el('div', { class: 'tek-cel' }, el('span', { class: 'cel-label' }, 'Kozijnen'), el('b', null, String(kz.length))),
        el('div', { class: 'tek-cel knoppen-cel' }, el('button', { class: 'knop klein', type: 'button', 'data-knop': 'tek-open', onclick: function () { open(); } }, 'Openen'),
          el('button', { class: 'knop klein', type: 'button', 'data-knop': 'tek-schalen', title: 'Twee punten in de tekening en de echte afstand', onclick: function () { open('schalen'); } }, 'Schalen'),   // 1.2.2 (ontwerpregel 65): schalen hoort bij Tekeningen
          el('button', { class: 'knop klein', type: 'button', 'data-knop': 'tek-meer', title: 'Naam, soort (gevel of plattegrond), het bestand bewaren', onclick: function () { tekeningMenu(t, p); } }, 'Meer ...'),
          el('button', { class: 'knop klein gevaar', type: 'button', 'data-knop': 'tek-weg', onclick: function () { tekeningVerwijderen(t, p); } }, 'Verwijderen')));
    }));
  }
  function tekNaamOpslaan(t, naam) {
    doe('/api/k/tekeningnaam', { id: t.id, naam: naam, gebruik: t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel' }, 'Naam opgeslagen.').then(function () { return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); render(true); });
  }
  function laagOpslaan(t, naam, peil) {
    naam = String(naam || '').trim(); peil = String(peil || '').replace(/[\s.]/g, '').replace(',', '.');
    if (!naam && !peil) { kpOpslaan(t, { laag: null }, 'Laag weggehaald.'); return; }
    if (!naam) { toast('Geef de laag een naam, bv. begane grond of 1e verdieping.', 'fout'); return; }
    if (peil && !/^-?\d+(\.\d+)?$/.test(peil)) { toast('Het peil is een getal in mm, bv. 0 of 3000.', 'fout'); return; }
    kpOpslaan(t, { laag: { naam: naam, peil: peil || '0' } }, 'Laag ' + naam + ' opgeslagen (peil ' + getal(Math.round(+(peil || 0))) + ' mm).');
  }
  /** 1.2.2 (wens 79): de documentweergave van een tekening in tab Tekeningen (3D maken met deze tekening: links de plattegrond, rechts de gevel).
      m = 'schalen': meteen met Schalen aan. */
  function docOpen(p, t, m) {
    if (!S.m3 || S.m3.pid !== p.id) S.m3 = { pid: p.id, plat: null, gevel: null, mp: 'kiezen', mg: 'kiezen', wachtNr: null };
    S.m3.vast = true;   // render: het gereedschap niet terugzetten op Kiezen
    if (t.gebruik === 'plattegrond') { S.m3.mp = m === 'schalen' ? 'schalen' : 'kiezen'; ga('#/p/' + p.id + '/3dmaken/' + t.id); }
    else { S.m3.gevel = t.id; S.m3.mg = m === 'schalen' ? 'schalen' : 'kiezen'; ga('#/p/' + p.id + '/3dmaken'); }
  }
  function tekeningVerwijderen(t, p) {
    bevestig('Tekening verwijderen', 'Tekening ' + t.naam + ' met alle kozijnen erop verwijderen?', 'Verwijderen').then(function (ja) {
      if (!ja) return;
      doe('/api/k/tekeningweg', { id: t.id, toch: true }, 'Verwijderd.').then(function () { return laadStand(); }).then(function () { return laadProject(p.id); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
    });
  }
  /** Per koppelnummer: de gevel, of er een lijn in de gevel en in een plattegrond is, en de lengtecontrole. */
  function koppelStatus(z) {
    var res = KP.bereken(z), rij = {}, volg = [];
    function r(nr) { var k = nr.toLowerCase(); if (!rij[k]) { rij[k] = { nr: nr, gevel: null, plat: null, g: false, p: false, ctl: null }; volg.push(k); } return rij[k]; }
    z.tekeningen.forEach(function (t) {
      if (!t.kp) return;
      if (t.gebruik === 'plattegrond') (t.kp.lijnen || []).forEach(function (l) { var x = r(l.nr); x.p = true; x.plat = x.plat || t; });
      else { (t.kp.lijnen || []).forEach(function (l) { var x = r(l.nr); x.g = true; x.gevel = x.gevel || t; }); if (t.kp.nr) { var y = r(t.kp.nr); y.gevel = y.gevel || t; } }
    });
    res.controles.forEach(function (c) { var x = rij[c.nr.toLowerCase()]; if (x) x.ctl = c; });
    return volg.map(function (k) { return rij[k]; }).sort(function (a, b) { return a.nr.localeCompare(b.nr, 'nl', { numeric: true }); });
  }
  function koppelTabel(st) {
    if (!st.length) return el('p', { class: 'zacht' }, 'Nog geen koppelnummers.');
    return el('div', { class: 'tabelvak' }, el('table', { class: 'lijst koppel-tabel' },
      el('thead', null, el('tr', null, ['Nr', 'Gevel', 'Lijn in de gevel', 'Lijn in de plattegrond', 'Controle'].map(function (x) { return el('th', null, x); }))),
      el('tbody', null, st.map(function (x) {
        return el('tr', { 'data-koppelrij': x.nr }, el('td', null, el('b', null, x.nr)), el('td', null, x.gevel ? x.gevel.naam : '–'),
          el('td', { class: x.g ? 'ok' : 'let-op' }, x.g ? '✓' : 'nog niet'), el('td', { class: x.p ? 'ok' : 'let-op' }, x.p ? '✓ ' + x.plat.naam : 'nog niet'),
          el('td', { class: 'klein' + (x.ctl && x.ctl.waarschuwing ? ' let-op' : ' zacht') }, x.ctl ? x.ctl.tekst.replace(/^Koppeling [^:]+: /, '') : ''));
      }))));
  }
  /** Tab 1, 3D: de knop 3D maken, de koppelingen en het resultaat klein. */
  function drieDTab(z) {
    var p = z.project, res = KP.bereken(z), m = res.model, vak = el('div', { class: 'd3-doek d3-klein' });
    if (m) setTimeout(function () { if (S.d3) S.d3.weg(); S.d3 = DrieD(vak, z, res, { opGevel: function (t) { ga('#/p/' + p.id + '/t/' + t.id); } }); }, 0);
    return el('div', { class: 'tab-3d' },
      el('div', { class: 'knoppenrij' }, el('button', { class: 'knop hoofd', type: 'button', 'data-knop': '3d-maken', onclick: function () { ga('#/p/' + p.id + '/3dmaken'); } }, '3D maken'),
        m ? el('button', { class: 'knop', type: 'button', 'data-knop': '3d-groot', onclick: function () { ga('#/p/' + p.id + '/3d'); } }, 'Groot openen') : null),
      el('p', { class: 'zacht klein' }, '3D maken: links de plattegrond, rechts de gevels. Klik een gevel aan, trek daar de liggende lijn en trek daarna de lijn langs die gevel in de plattegrond (andersom kan ook). Schalen op twee punten kan daar ook.'),
      el('h3', null, 'Koppelingen'), koppelTabel(koppelStatus(z)),
      res.meldingen.length ? el('div', { class: 'let klein' }, res.meldingen.map(function (x) { return el('div', null, x); })) : null,
      m ? vak : el('div', { class: 'info' }, 'Nog geen 3D: koppel eerst een gevel met de plattegrond (3D maken).'));
  }
  /** 3D maken: links de plattegrond, rechts de lijst met gevels (twee vinkjes per koppelnummer) en de gekozen gevel; onderaan het resultaat klein. */
  function maak3DScherm(platId) {
    var z = zicht(), p = z.project;
    var plats = z.tekeningen.filter(function (t) { return t.gebruik === 'plattegrond'; }), gevels = z.tekeningen.filter(function (t) { return t.gebruik !== 'plattegrond' && !t.los; });
    if (!S.m3 || S.m3.pid !== p.id) S.m3 = { pid: p.id, plat: null, gevel: null, mp: 'kiezen', mg: 'kiezen', wachtNr: null };
    var M3 = S.m3;
    var basis = el('div', { class: 'inhoud breed m3-scherm' }, el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: '#/p/' + p.id + '/tekeningen' }, p.werknummer), ' / 3D maken'), projKop(z, 'tekeningen'));
    var res = [kop('3D maken', p.werknummer, '#/p/' + p.id + '/tekeningen'), basis];
    var geenPlat = !plats.length;   // 1.2.2 (wens 79): zonder plattegrond kun je een gevel toch bekijken en schalen (koppelen pas met een plattegrond)
    function nrVanGevel(g) { return (g.kp && g.kp.nr) || (g.kp && g.kp.lijnen && g.kp.lijnen[0] ? g.kp.lijnen[0].nr : ''); }
    function lijnIn(t, nr) { return !!nr && ((t.kp && t.kp.lijnen) || []).some(function (l) { return l.nr.toLowerCase() === String(nr).toLowerCase(); }); }
    function inPlat(nr) { return plats.some(function (t) { return lijnIn(t, nr); }); }
    if (S.naast) {   // na een nieuwe lijn in de plattegrond (met de vraag om het nummer): de gevel met dat nummer rechts openen
      var nn = String(S.naast.nr), gg = gevels.filter(function (g) { return lijnIn(g, nn); })[0] || gevels.filter(function (g) { return g.kp && g.kp.nr && g.kp.nr.toLowerCase() === nn.toLowerCase(); })[0];
      if (gg) { M3.gevel = gg.id; M3.mg = lijnIn(gg, nn) ? 'kiezen' : 'koppel'; M3.wachtNr = null; } else { M3.gevel = null; M3.wachtNr = nn; }
      S.naast = null;
    }
    var tp = geenPlat ? null : plats.filter(function (t) { return t.id === platId; })[0] || plats.filter(function (t) { return t.id === M3.plat; })[0] || plats[0];
    if (tp && M3.plat !== tp.id) { M3.plat = tp.id; M3.mp = M3.mp === 'nulpunt' ? 'nulpunt' : 'kiezen'; }
    var tg = gevels.filter(function (t) { return t.id === M3.gevel; })[0] || null;
    var kres = KP.bereken(z);
    function mk(wie, m, tekst, titel) {
      var aan = (wie === 'p' ? M3.mp : M3.mg) === m;
      return el('button', { class: 'knop klein' + (aan ? ' aan' : ''), type: 'button', title: titel || null, 'data-m3': wie + '-' + m, onclick: function () { var n = aan && m !== 'kiezen' ? 'kiezen' : m; if (wie === 'p') M3.mp = n; else M3.mg = n; render(true); } }, tekst);
    }
    // links: de plattegrond
    var links, vakP = null, optP = null;
    if (geenPlat) links = el('div', { class: 'm3-links' }, el('h2', null, 'Plattegrond'), el('div', { class: 'info' }, 'Nog geen plattegrond. Voor het 3D: importeer een plattegrond (Tekening importeren > Plattegrond). Een gevel bekijken en schalen kan al.'),
      el('button', { class: 'knop hoofd', type: 'button', onclick: function () { importDialoog(p.id, null); } }, 'Tekening importeren'));
    else {
    var lg = KP.laagVan(tp);
    var keus = plats.length > 1 ? el('select', { 'aria-label': 'Plattegrond', 'data-m3': 'plattegrond', onchange: function (e) { ga('#/p/' + p.id + '/3dmaken/' + e.target.value); } },
      plats.map(function (t) { var l = KP.laagVan(t); return el('option', { value: t.id, selected: t.id === tp.id }, t.naam + (l ? ' (' + l.naam + ')' : '')); })) : el('b', null, tp.naam);
    vakP = el('div', { class: 'tek-doek m3-doek' + (M3.mp !== 'kiezen' ? ' tekenen' : '') });
    var koP = koppelOpties(tp, z, null), oNul = koP.opNulpunt;
    koP.opNieuw = function (pts) { m3NieuwPlat(tp, z, pts, tg, nrVanGevel, lijnIn, inPlat); };
    koP.opNulpunt = function (pt) { M3.mp = 'kiezen'; oNul(pt); };
    koP.opKaart = function (pt) { M3.mp = 'kiezen'; kaartPuntDialoog(tp, pt); };   // 1.2.3 (wens 82)
    koP.kaart = (tp.kaart && tp.kaart.punten || []).concat(S.kaartEerste && S.kaartEerste.tid === tp.id ? [S.kaartEerste.p] : []);
    optP = { kozijnen: [], voorstellen: null, gekozen: null, lijn: null, modus: M3.mp, kantoor: false, keuze: [], spiegel: false, plattegrond: true,
      koppel: koP, opKozijn: function () { }, opVoorstel: function () { }, opSchaal: function (a, b) { M3.mp = 'kiezen'; schaalDialoog(tp, a, b); } };
    links = el('div', { class: 'm3-links' },
      el('div', { class: 'm3-kop' }, el('h2', null, 'Plattegrond'), keus, el('span', { class: 'klein' + (tp.schaal ? ' zacht' : ' let-op') }, (tp.schaal ? 'geschaald' : 'nog niet geschaald') + (lg ? ' · laag ' + lg.naam + ', peil ' + getal(lg.peil) + ' mm' : ''))),
      el('div', { class: 'tek-balk m3-balk' }, mk('p', 'kiezen', 'Kiezen'), mk('p', 'koppel', 'Koppellijn', 'Klik de punten langs de buitenkant van een gevel, van links naar rechts gezien van buiten (dubbelklik of Enter = klaar)'),
        mk('p', 'nulpunt', 'Nulpunt', 'Klik het punt dat (0, 0, 0) wordt in het 3D-model'), mk('p', 'schalen', 'Schalen', 'Twee punten en de echte afstand'),
        mk('p', 'kaart', 'Op de kaart', 'Klik een hoek van het gebouw en plak zijn coordinaten (twee hoeken, of een hoek en het noorden)')),
      vakP, kaartRegel(tp, z), koppelVak(tp, z));
    }   // 1.2.2 (wens 79): kozijnen staan hier niet (die horen bij tab Kozijnen)
    // rechts: de gevels met twee vinkjes, en de gekozen gevel
    var rijen = gevels.map(function (g) {
      var nr = nrVanGevel(g), hg = lijnIn(g, nr), hp = inPlat(nr);
      return el('button', { type: 'button', class: 'm3-gevel' + (tg && tg.id === g.id ? ' gekozen' : ''), 'data-m3g': g.id, onclick: function () {
        if (M3.wachtNr && !nr) { var w = M3.wachtNr; M3.wachtNr = null; M3.gevel = g.id; M3.mg = 'koppel'; kpOpslaan(g, { nr: w }, g.naam + ' heeft nu koppelnummer ' + w + ': trek de liggende lijn.'); return; }
        M3.gevel = g.id; M3.mg = hg ? 'kiezen' : 'koppel'; M3.wachtNr = null; render(true);
      } },
        el('span', { class: 'kp-nr' }, nr ? '⇄ ' + nr : '–'), el('span', { class: 'm3-gnaam' }, g.naam),
        el('span', { class: 'm3-vink' + (hg ? ' ja' : ''), 'data-vink': 'gevel', title: hg ? 'lijn in de gevel: ja' : 'nog geen lijn in de gevel' }, (hg ? '✓' : '○') + ' gevel'),
        el('span', { class: 'm3-vink' + (hp ? ' ja' : ''), 'data-vink': 'plattegrond', title: hp ? 'lijn in de plattegrond: ja' : 'nog geen lijn in de plattegrond' }, (hp ? '✓' : '○') + ' plattegrond'));
    });
    var rechts = el('div', { class: 'm3-rechts' }, el('h2', null, 'Gevels'),
      M3.wachtNr ? el('div', { class: 'let klein' }, 'Lijn ' + M3.wachtNr + ' staat in de plattegrond. Welke gevel hoort erbij? Klik een gevel zonder nummer aan: hij krijgt nummer ' + M3.wachtNr + '.') : null,
      el('div', { class: 'm3-lijst' }, rijen.length ? rijen : el('div', { class: 'zacht' }, 'Nog geen gevels: importeer eerst een gevel.')));
    var vakG = null, optG = null;
    if (tg) {
      var nrG = nrVanGevel(tg), heeftG = lijnIn(tg, nrG);
      vakG = el('div', { class: 'tek-doek m3-doek m3-gdoek' + (M3.mg !== 'kiezen' ? ' tekenen' : '') });
      var koG = koppelOpties(tg, z, nrG ? { nr: nrG } : null);
      koG.opNieuw = function (pts) { m3NieuwGevel(tg, z, pts, nrG, inPlat); };
      var vlakNu = tg.kp && tg.kp.vlak ? tg.kp.vlak : null;   // 1.2.7 (wens 63): het vlak, alleen hier (de koppelplek); in Vlak met een greep op elke hoek
      if (vlakNu || M3.mg === 'vlak') koG.vlak = { punten: vlakNu || vlakStart(tg, nrG), opWijzig: function (pts) { kpOpslaan(tg, { vlak: pts.map(function (q) { return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; }) }, vlakNu ? null : 'Vlak opgeslagen.'); } };
      optG = { kozijnen: [], voorstellen: null, gekozen: null, lijn: null, modus: M3.mg, kantoor: false, keuze: [], spiegel: false, plattegrond: false,
        koppel: koG, opKozijn: function () { }, opVoorstel: function () { }, opSchaal: function (a, b) { M3.mg = 'kiezen'; schaalDialoog(tg, a, b); } };
      rechts.appendChild(el('div', { class: 'm3-gkop' }, el('b', null, tg.naam), el('span', { class: 'klein' + (tg.schaal ? ' zacht' : ' let-op') }, tg.schaal ? (tg.kp && tg.kp.schaalVan ? 'geschaald (uit koppeling ' + tg.kp.schaalVan + ')' : 'geschaald') : 'nog niet geschaald'),
        el('span', { class: 'zacht klein' }, heeftG ? 'koppellijn ' + nrG + ' (sleep een punt om te verleggen)' : 'trek de liggende lijn: klik links en rechts')));
      rechts.appendChild(el('div', { class: 'tek-balk m3-balk' }, mk('g', 'kiezen', 'Kiezen'), mk('g', 'koppel', heeftG ? 'Opnieuw trekken' : 'Koppellijn', 'Een liggende lijn tussen dezelfde twee punten als in de plattegrond (twee klikken)'), mk('g', 'schalen', 'Schalen', 'Twee punten en de echte afstand'), mk('g', 'peil0', 'Peil 0', 'Klik de hoogte van peil 0 in de gevel (bv. bovenkant vloer); het 3D gaat daarvan uit'), mk('g', 'vlak', 'Vlak', 'Geef de gevel aan met een vierhoek: sleep elke hoek los (ook op een schuine foto)'),
        el('button', { class: 'knop klein', type: 'button', onclick: function () { kpNrDialoog(tg); } }, 'Koppelnummer ...'),
        el('button', { class: 'knop klein', type: 'button', 'data-knop': 'naar-kozijnen', title: 'De kozijnen in deze gevel bekijken en bewerken (tab Kozijnen)', onclick: function () { ga('#/p/' + p.id + '/t/' + tg.id); } }, 'Kozijnen in deze gevel ›')));
      rechts.appendChild(vakG);
      if (vlakNu || M3.mg === 'vlak') rechts.appendChild(vlakVak(tg, z, koG.vlak.punten, !!vlakNu, nrG));   // 1.2.7 (wens 63)
      rechts.appendChild(koppelVak(tg, z));   // 1.2.2 (wens 61): koppelnummer, koppellijn, peil en peil 0 van deze gevel staan alleen hier
    } else rechts.appendChild(el('p', { class: 'zacht klein' }, 'Klik een gevel aan: hij opent hier, klaar om de liggende lijn te trekken. Daarna trek je dezelfde lijn in de plattegrond.'));
    var vak3 = el('div', { class: 'd3-doek d3-klein' });
    basis.appendChild(el('div', { class: 'm3-vak' }, links, rechts));
    basis.appendChild(el('div', { class: 'm3-onder' }, el('div', { class: 'rij tussen' }, el('h2', null, 'Resultaat in 3D'),
      kres.model ? el('button', { class: 'knop', type: 'button', 'data-knop': '3d-groot', onclick: function () { ga('#/p/' + p.id + '/3d'); } }, 'Groot openen') : null),
      kres.controles.length ? el('div', { class: 'klein' }, kres.controles.map(function (c) { return el('div', { class: c.waarschuwing ? 'let-op' : 'zacht' }, (c.waarschuwing ? '⚠ ' : '') + c.tekst); })) : null,
      kres.model ? vak3 : el('div', { class: 'info' }, 'Nog geen 3D: trek een lijn in een gevel en dezelfde lijn in de plattegrond, en schaal de plattegrond (of de gevel).')));
    setTimeout(function () {
      if (doek) doek.weg(); doek = vakP ? Doek(vakP, tp, optP) : null;
      if (doek2) doek2.weg(); doek2 = vakG ? Doek(vakG, tg, optG) : null; S.doek2 = doek2;
      if (kres.model) { if (S.d3) S.d3.weg(); S.d3 = DrieD(vak3, z, kres, { toonNr: tg ? nrVanGevel(tg) : null, opGevel: function (t) { M3.gevel = t.id; M3.mg = 'kiezen'; render(true); } }); }
    }, 0);
    return res;
  }
  // ------------------------------------------------------------------ 1.2.7 (wens 63, 44): het vlak van een gevel en een schuine foto rechtzetten
  /** Het vlak waarmee je begint: de koppellijn als onderrand (anders peil 0, anders onderin), tot bijna bovenin; de breedte van de koppellijn (anders 5 % van de rand). */
  function vlakStart(t, nr) {
    var l = ((t.kp && t.kp.lijnen) || []).filter(function (x) { return x.nr.toLowerCase() === String(nr || '').toLowerCase(); })[0] || ((t.kp && t.kp.lijnen) || [])[0];
    var x0 = l ? Math.min(l.p1[0], l.p2[0]) : t.w * 0.1, x1 = l ? Math.max(l.p1[0], l.p2[0]) : t.w * 0.9;
    var yo = l ? l.p1[1] : t.kp && typeof t.kp.peil0 === 'number' ? t.kp.peil0 : t.h * 0.9, yb = Math.min(t.h * 0.1, yo - 1);
    return [[x0, yb], [x1, yb], [x1, yo], [x0, yo]].map(function (q) { return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; });
  }
  /** Onder de gevel in 3D maken: wat het vlak is en wat je ermee doet (onderrand als koppellijn en peil 0, rechtzetten, weghalen). */
  function vlakVak(t, z, vl, bewaard, nr) {
    var recht = KP.vlakRecht(vl), foto = !!t.beeld && !t.vector, lijn = Math.abs(vl[3][1] - vl[2][1]) <= 0.01 * Math.abs(vl[2][0] - vl[3][0]);
    var maat = t.schaal && recht ? ' · ' + getal(Math.round(Math.abs(vl[2][0] - vl[3][0]) * t.schaal.x)) + ' x ' + getal(Math.round(Math.abs(vl[3][1] - vl[0][1]) * t.schaal.y)) + ' mm' : '';
    return el('div', { class: 'vlak-vak klein', 'data-vlak': recht ? 'recht' : 'scheef' },
      el('b', null, 'Vlak: '), bewaard ? (recht ? 'een rechte rechthoek' + maat : 'scheef (perspectief, bv. een schuine foto)') : 'nog niet opgeslagen: sleep een hoek',
      el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop klein', type: 'button', 'data-knop': 'vlak-onderrand', disabled: !bewaard, title: 'De onderrand van het vlak wordt de koppellijn en peil 0 van deze gevel', onclick: function () {
          if (!lijn) { toast('De onderrand van het vlak is scheef. Zet de foto eerst recht (Rechtzetten); de onderrand van de nieuwe gevel ligt dan recht.', 'fout'); return; }
          var n = nr || volgendKoppelNr(z), v = Math.round((vl[3][1] + vl[2][1]) / 2 * 100) / 100, oud = kpKloon((t.kp && t.kp.lijnen) || []), vor = oud.filter(function (x) { return x.nr.toLowerCase() === n.toLowerCase(); })[0];
          var l = oud.filter(function (x) { return x !== vor; }).concat([{ nr: n, p1: [Math.min(vl[3][0], vl[2][0]), v], p2: [Math.max(vl[3][0], vl[2][0]), v], hoogte: vor ? vor.hoogte : 0 }]);
          var body = { lijnen: l, peil0: v }; if (!(t.kp && t.kp.nr)) body.nr = n;
          kpOpslaan(t, body, 'De onderrand van het vlak is nu koppellijn ' + n + ' en peil 0 van ' + t.naam + '.');
        } }, 'Onderrand = koppellijn en peil 0'),
        foto && bewaard && !recht ? el('button', { class: 'knop klein hoofd', type: 'button', 'data-knop': 'vlak-recht', title: 'Maakt van het vlak op de foto een rechte gevel (een nieuwe gevel; de foto blijft)', onclick: function () { rechtzetDialoog(t, vl); } }, 'Rechtzetten ...') : null,
        bewaard ? el('button', { class: 'knop klein', type: 'button', 'data-knop': 'vlak-weg', onclick: function () { if (S.m3) S.m3.mg = 'kiezen'; kpOpslaan(t, { vlak: null }, 'Vlak weggehaald.'); } }, 'Vlak weghalen') : null));
  }
  /** Rechtzetten: de echte maat van het vlak (mag leeg), dan een nieuwe gevel met het rechtgezette beeld. */
  function rechtzetDialoog(t, vl) {
    var b = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'bv. 12000', 'aria-label': 'Breedte in mm', 'data-vlak': 'breedte' }), h = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'bv. 6000', 'aria-label': 'Hoogte in mm', 'data-vlak': 'hoogte' });
    dialoog('Foto rechtzetten', [el('p', null, 'Het vlak wordt een rechte gevel. Dat wordt een nieuwe gevel naast deze; de foto zelf blijft zoals hij is.'),
      el('p', { class: 'zacht klein' }, 'Weet je de echte maat van het vlak? Dan klopt de verhouding en is de nieuwe gevel meteen geschaald. Leeg = de verhouding uit de foto.'),
      el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px' }, el('label', { class: 'veld' }, el('span', null, 'Breedte (mm)'), b), el('label', { class: 'veld' }, el('span', null, 'Hoogte (mm)'), h))],
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Rechtzetten', klasse: 'hoofd', actie: function () {
        var bm = b.value.trim() ? Number(b.value.replace(',', '.')) : 0, hm = h.value.trim() ? Number(h.value.replace(',', '.')) : 0;
        if ((b.value.trim() || h.value.trim()) && !(bm > 100 && hm > 100 && bm < 1e6 && hm < 1e6)) throw new Error('Vul beide maten in mm in (meer dan 100), of laat ze allebei leeg.');
        return { b: bm, h: hm };
      } }]).then(function (w) { if (w) rechtzetten(t, vl, w.b, w.h); });
  }
  /** Het rechtgezette beeld maken (perspectief eruit) en als nieuwe gevel inladen; met een echte maat ook de schaal zetten. */
  function rechtzetten(t, vl, bm, hm) {
    var pid = S.projId, wv = wachtVak('Rechtzetten', 'De foto wordt rechtgezet ...');
    return new Promise(function (klaar, mis) {
      var x = tekBeeld(t, function (y) { if (y.fout || !y.img) mis(new Error('Het beeld van deze gevel is niet te laden.')); else klaar(y.img); });
      if (x && x.img) klaar(x.img);
    }).then(function (img) {
      var c = rechtBeeld(img, t, vl, bm, hm);
      return new Promise(function (k) { c.toBlob(k, 'image/jpeg', 0.9); }).then(function (blob) { return { blob: blob, w: c.width, h: c.height }; });
    }).then(function (r) {
      var naam = t.naam.replace(/\.[a-z0-9]+$/i, '') + ' rechtgezet.jpg';
      return api('POST', '/api/k/tekening?project=' + encodeURIComponent(pid) + '&naam=' + encodeURIComponent(naam) + '&gebruik=gevel', r.blob, true).then(function (j) {
        var id = (j.uit.ids || [])[0];
        if (!id) throw new Error('De rechtgezette gevel kon niet worden ingeladen.');
        return (bm > 0 && hm > 0 ? doe('/api/k/schaal', { id: id, x: bm / r.w, y: hm / r.h }) : Promise.resolve()).then(function () { return id; });
      });
    }).then(function (id) {
      wv.weg();
      if (S.m3) { S.m3.gevel = id; S.m3.mg = 'kiezen'; }
      toast('Rechtgezet: een nieuwe gevel' + (bm > 0 ? ', meteen geschaald' : '') + '. Geef hem een koppelnummer en trek de koppellijn (of zet het vlak en kies Onderrand). De foto blijft staan.', 'ok');
      return laadStand().then(function () { return laadProject(pid); }).then(function () { render(true); });
    }).catch(function (e) { wv.weg(); toast(e.message, 'fout'); });
  }
  /** Het rechtgezette beeld (canvas): elk beeldpunt van de rechthoek komt van zijn plek in de vierhoek (perspectief), met lineaire menging. */
  function rechtBeeld(img, t, vl, bm, hm) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, fx = iw / t.w, fy = ih / t.h;
    var q = vl.map(function (p) { return [p[0] * fx, p[1] * fy]; }), mt = KP.vlakMaat(q, bm, hm), W = mt[0], H = mt[1], F = KP.vierhoek(q);
    var c0 = document.createElement('canvas'); c0.width = iw; c0.height = ih;
    var g0 = c0.getContext('2d'); g0.drawImage(img, 0, 0);
    var bron = g0.getImageData(0, 0, iw, ih).data;
    var c1 = document.createElement('canvas'); c1.width = W; c1.height = H;
    var g1 = c1.getContext('2d'), uit = g1.createImageData(W, H), d = uit.data;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var p = F((x + 0.5) / W, (y + 0.5) / H), px = Math.max(0, Math.min(iw - 1.001, p[0] - 0.5)), py = Math.max(0, Math.min(ih - 1.001, p[1] - 0.5));
      var x0 = Math.floor(px), y0 = Math.floor(py), ax = px - x0, ay = py - y0, i00 = (y0 * iw + x0) * 4, i10 = i00 + 4, i01 = i00 + iw * 4, i11 = i01 + 4, o = (y * W + x) * 4;
      for (var k = 0; k < 4; k++) d[o + k] = (bron[i00 + k] * (1 - ax) + bron[i10 + k] * ax) * (1 - ay) + (bron[i01 + k] * (1 - ax) + bron[i11 + k] * ax) * ay;
    }
    g1.putImageData(uit, 0, 0);
    return c1;
  }
  /** 3D maken, plattegrond: een nieuwe lijn. Is er rechts een gevel gekozen waarvan het nummer nog geen lijn in een plattegrond heeft, dan krijgt de lijn dat nummer meteen (volgorde: eerst de gevel). Anders de vraag om het nummer (volgorde van 0.8). */
  function m3NieuwPlat(tp, z, pts, tg, nrVanGevel, lijnIn, inPlat) {
    var M3 = S.m3, nr = tg ? nrVanGevel(tg) : '';
    if (!tg || (nr && inPlat(nr))) { M3.mp = 'kiezen'; kpNieuwPlat(tp, z, pts); return; }
    if (!nr) nr = volgendKoppelNr(z);
    var l = kpKloon((tp.kp && tp.kp.lijnen) || []);
    l.push({ nr: nr, punten: pts });
    kpBewaar(tp, { lijnen: l }).then(function () { return tg.kp && tg.kp.nr ? null : kpBewaar(tg, { nr: nr }); }).then(function () {
      M3.mp = 'kiezen'; if (!lijnIn(tg, nr)) M3.mg = 'koppel';
      toast('Koppellijn ' + nr + ' in ' + tp.naam + ' opgeslagen' + (lijnIn(tg, nr) ? ': ' + tg.naam + ' is gekoppeld.' : '. Trek nu de liggende lijn in ' + tg.naam + '.'), 'ok');
      return kpNa();
    }).catch(function (e) { toast(e.message, 'fout'); });
  }
  /** 3D maken, gevel: de liggende lijn (twee klikken). Zonder nummer krijgt de gevel het volgende vrije nummer. Heeft de plattegrond die lijn nog niet, dan staat de plattegrond daarna klaar om hem te trekken. */
  function m3NieuwGevel(tg, z, pts, nr, inPlat) {
    var M3 = S.m3;
    nr = nr || volgendKoppelNr(z);
    var oud = kpKloon((tg.kp && tg.kp.lijnen) || []), vorige = oud.filter(function (x) { return x.nr.toLowerCase() === nr.toLowerCase(); })[0];
    var l = oud.filter(function (x) { return x !== vorige; }).concat([{ nr: nr, p1: pts[0], p2: pts[1], hoogte: vorige ? vorige.hoogte : 0 }]);
    var body = { lijnen: l }; if (!(tg.kp && tg.kp.nr)) body.nr = nr;
    kpBewaar(tg, body).then(function () {
      M3.mg = 'kiezen'; if (!inPlat(nr)) M3.mp = 'koppel';
      toast('Koppellijn ' + nr + ' in ' + tg.naam + ' opgeslagen (peil ' + getal(vorige ? vorige.hoogte || 0 : 0) + ' mm; klik het nummer om het peil te wijzigen).' + (inPlat(nr) ? '' : ' Trek nu dezelfde lijn in de plattegrond.'), 'ok');
      return kpNa();
    }).catch(function (e) { toast(e.message, 'fout'); });
  }

  // ---- tab 2: Kozijnen
  /** De smalle lijst om te kiezen waar je tekent: gevels en plattegronden met het aantal kozijnen. */
  function tekKeuze(z, actief, opGevel) {
    var p = z.project, gev = z.tekeningen.filter(function (t) { return t.gebruik !== 'plattegrond'; }), plat = z.tekeningen.filter(function (t) { return t.gebruik === 'plattegrond'; });
    function knop(t) {
      var n = z.kozijnen.filter(function (k) { return k.tekening === t.id; }).length, lg = KP.laagVan(t);
      // 1.2.2 (wens 58): in Naast elkaar schuift een gevel uit de lijst het veld naar die gevel
      return el('button', { type: 'button', class: 'tk-knop' + (t.id === actief ? ' actief' : ''), 'data-tk': t.id, onclick: function () { if (opGevel && t.gebruik !== 'plattegrond' && !t.los) opGevel(t); else ga('#/p/' + p.id + '/t/' + t.id); } },
        el('span', { class: 'tk-naam' }, t.naam), el('span', { class: 'zacht klein' }, (lg ? lg.naam + ' · ' : '') + n + (n === 1 ? ' kozijn' : ' kozijnen')));
    }
    return el('div', { class: 'tk-lijst' }, el('h3', null, 'Gevels'), gev.length ? gev.map(knop) : el('div', { class: 'zacht klein' }, 'nog geen'),
      el('h3', null, 'Plattegronden'), plat.length ? plat.map(knop) : el('div', { class: 'zacht klein' }, 'nog geen'));
  }
  function tabKozijnen(z) {
    var p = z.project, fz = p.fase || 'voorbereiding', res = KP.bereken(z), m = res.model;
    var ft = {}; z.kozijnen.forEach(function (k) { var f = (k.faseNu && k.faseNu.id) || ''; ft[f] = (ft[f] || 0) + 1; });
    var hoofd = el('div', { class: 'tab-hoofd' },   // 1.0 wens 48: vrijgeven staat in tab Opname
      // 1.0 (wens 32): Fase aangeven, met de fases en hun aantallen
      el('button', { class: 'knop', type: 'button', 'data-knop': 'alle-gevels', title: 'Alle gevels naast elkaar op een veld: kijken, kiezen en tekenen', disabled: !z.tekeningen.some(function (t) { return t.gebruik !== 'plattegrond' && !t.los; }), onclick: function () { ga('#/p/' + p.id + '/naast'); } }, 'Alle gevels naast elkaar'),   // 1.1 wens 45; 1.2.2 (wens 58b): een plek, een veld
      el('button', { class: 'knop', type: 'button', 'data-knop': 'fase-aangeven', onclick: function () { ga('#/p/' + p.id + '/fases'); } }, 'Fase aangeven'),
      el('button', { class: 'knop', type: 'button', 'data-knop': 'opnieuw-merken', disabled: !z.kozijnen.length, onclick: function () { hermerkDialoog(null, null, z); } }, 'Opnieuw merken'),   // 1.0 wens 43
      terugKnoppen(true),   // 1.2.3 (T1): Terug gaat alleen over dit scherm, dus ook hier Terug (opnieuw merken)
      (z.fasen || []).length ? el('span', { class: 'fase-som' }, (z.fasen || []).map(function (f) { return el('span', { class: 'fase-chip' }, el('i', { style: 'background:' + f.kleur }), f.naam + ' ' + (ft[f.id] || 0)); }),
        el('span', { class: 'fase-chip geen' }, el('i'), 'geen fase ' + (ft[''] || 0))) : null,
      el('span', { class: 'zacht klein' }, fz === 'voorbereiding' ? 'Kies een gevel of plattegrond en teken de kozijnen. Klaar? Tab Opname: bekijk het geheel en Vrijgeven voor de bouw.'
        : 'Vrijgegeven ' + tijd(p.vrijgegeven) + '. Verander je nu de vorm van een kozijn, dan geldt dat als nieuwe voorbereiding; wat de bouw al heeft aangepast, blijft staan.'));
    var vak = el('div', { class: 'd3-doek d3-midden' }), rechts;
    if (m) {
      rechts = el('div', { class: 'kz-3d' }, d3Snede(m, false), vak, el('p', { class: 'zacht klein' }, 'Klik een gevel om erin te tekenen; klik een kozijn voor zijn invulblad. Slepen = draaien, wiel of twee vingers = zoomen, Shift + slepen = schuiven.'));
      setTimeout(function () { if (S.d3) S.d3.weg(); S.d3 = DrieD(vak, z, res, { opGevel: function (t) { ga('#/p/' + p.id + '/t/' + t.id); } }); }, 0);
    } else rechts = el('div', null, el('div', { class: 'info' }, 'Nog geen 3D: kies hieronder of links een gevel of plattegrond om de kozijnen te tekenen. Het 3D maak je in Tekeningen > 3D.'),
      z.tekeningen.length ? overzichtKaarten(z, true) : el('div', { class: 'info' }, 'Nog geen tekening. Importeer eerst een gevel of plattegrond in Tekeningen.'));   // 1.0 wens 47: geen schakelaar in tab Kozijnen
    return el('div', { class: 'tab-kozijnen' }, hoofd, el('div', { class: 'kz-landing' }, tekKeuze(z, null), rechts));
  }
  /** Lagen-knoppen en de vrije snede voor het 3D. */
  function d3Bereik(m) {
    var lo = Infinity, hi = -Infinity;
    function z(x) { if (isFinite(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }
    m.gevels.forEach(function (g) { var P = g.P; z(P.peil + P.v0 * P.sy); z(P.peil + (P.v0 - P.tg.h) * P.sy); });
    (m.vloeren || []).forEach(function (v) { z(v.peil); });
    Object.keys(m.kozijnen).forEach(function (id) { (m.kozijnen[id].hoekpunten || []).forEach(function (q) { z(q[2]); }); });
    if (!(hi > lo)) { lo = 0; hi = 3000; }
    return [Math.floor(lo / 50) * 50, Math.ceil(hi / 50) * 50];   // op 50 mm, zodat de schuif op ronde maten staat
  }
  function snedeNu() { var s = S.d3snede; return s && s.pid === S.projId ? s : null; }
  function d3Snede(m, klein) {
    var lagen = m.lagen || [], sn = snedeNu(), b = d3Bereik(m);
    var lr = el('div', { class: 'knoppenrij d3-lagen', role: 'group', 'aria-label': 'Lagen' }, el('span', { class: 'zacht klein' }, 'Lagen'),
      el('button', { class: 'knop klein' + (!sn ? ' aan' : ''), type: 'button', 'data-laag3d': 'alles', onclick: function () { S.d3snede = null; render(true); } }, 'Alles'),
      lagen.map(function (l, i) {
        var aan = !!(sn && sn.soort === 'laag' && sn.i === i);
        return el('button', { class: 'knop klein' + (aan ? ' aan' : ''), type: 'button', 'data-laag3d': String(i), title: l.naam + ': peil ' + getal(l.peil) + ' mm', onclick: function () { S.d3snede = { pid: S.projId, soort: 'laag', i: i, lo: l.lo, hi: l.hi, naam: l.naam }; render(true); } }, l.naam);
      }),
      lagen.length ? null : el('span', { class: 'zacht klein' }, klein ? 'geen lagen' : 'Geef de plattegronden een laag (Tekeningen > Plattegronden) voor de lagen-knoppen.'));
    var waarde = sn && sn.soort === 'vrij' ? sn.hi : b[1];
    var lab = el('span', { class: 'klein d3-snede-tekst' }, snedeTekst(waarde, b));
    var sch = el('input', { type: 'range', min: b[0], max: b[1], step: 50, value: waarde, 'aria-label': 'Vrije snede: hoogte in mm', 'data-d3': 'snede' });
    sch.addEventListener('input', function () {
      var h = Number(sch.value);
      S.d3snede = h >= b[1] ? null : { pid: S.projId, soort: 'vrij', lo: -Infinity, hi: h };
      lab.textContent = snedeTekst(h, b);
      [].forEach.call(lr.querySelectorAll('button'), function (x) { x.classList.toggle('aan', x.getAttribute('data-laag3d') === 'alles' && !S.d3snede); });
      if (S.d3) S.d3.teken();
    });
    return el('div', { class: 'd3-snijden' + (klein ? ' klein' : '') }, lr, el('label', { class: 'd3-snede klein' }, el('span', null, 'Snede'), sch, lab));
  }
  function snedeTekst(h, b) { return h >= b[1] ? 'heel model' : 'tot ' + getal(Math.round(h)) + ' mm'; }
  /** Staat deze tekening in het 3D (gevel gekoppeld, plattegrond met een schaal)? */
  function inDrieD(t, res) {
    var m = res && res.model;
    if (!m) return false;
    if (t.gebruik === 'plattegrond') return (m.vloeren || []).some(function (v) { return v.t.id === t.id; });
    return m.gevels.some(function (g) { return g.P.tg.id === t.id; });
  }
  /** Links naast de tekening (kantoor): het 3D klein (met lagen en snede) en de lijst gevels en plattegronden. */
  function tekLinks(z, t, naast) {
    var p = z.project, res = KP.bereken(z), m = res.model, blok = el('div', { class: 'tek-links' });
    // 1.2.2 (wens 58): bij de kop 3D de knop Naast elkaar: alle gevels naast elkaar op een veld (nog een keer = terug naar een gevel)
    var aantalG = z.tekeningen.filter(function (x) { return x.gebruik !== 'plattegrond' && !x.los; }).length;
    var naastKnop = el('button', { class: 'knop klein' + (naast ? ' aan' : ''), type: 'button', 'data-knop': 'naast', 'aria-pressed': naast ? 'true' : 'false', disabled: !aantalG,
      title: naast ? 'Terug naar een gevel' : 'Alle gevels naast elkaar op een veld (slepen = naar de gevel ernaast)',
      onclick: function () { if (naast) { if (t) ga('#/p/' + p.id + '/t/' + t.id); else ga('#/p/' + p.id + '/kozijnen'); } else { S.naastT = t && t.gebruik !== 'plattegrond' ? t.id : null; S.naastNaar = null; ga('#/p/' + p.id + '/naast'); } } }, 'Naast elkaar');
    // 1.2.2 (ontwerpregel 65): geen koppelknop in tab Kozijnen; koppelen en peil 0 staan alleen in Tekeningen > 3D maken
    if (m) {
      var vak = el('div', { class: 'd3-doek d3-mini' });
      blok.appendChild(el('div', { class: 'rij tussen tek-links-kop' }, el('b', null, '3D'), el('span', { class: 'knoppen-klein' }, naastKnop, el('button', { class: 'knop klein', type: 'button', 'data-knop': '3d-groot', onclick: function () { ga('#/p/' + p.id + '/kozijnen'); } }, 'Groot'))));
      blok.appendChild(vak);
      blok.appendChild(d3Snede(m, true));
      if (t && !naast && !inDrieD(t, res)) blok.appendChild(el('div', { class: 'let klein', 'data-melding': 'niet-gekoppeld' }, t.gebruik === 'plattegrond' ? 'Deze plattegrond heeft nog geen schaal: de kozijnen staan nog niet in 3D.' : 'Deze gevel is nog niet gekoppeld: de kozijnen staan alleen in de tekening. Koppelen: Tekeningen > 3D maken.'));
      // 1.2.2 (wens 59): het kleine 3D alleen met de geveltekeningen; een klik op een gevel gaat naar die gevel (in Naast elkaar: het veld schuift erheen)
      setTimeout(function () { if (S.d3) S.d3.weg(); S.d3 = DrieD(vak, z, res, { klein: true, actief: naast ? S.naastT : t && t.id, opGevel: function (g) { if (naast) naast.naar(g.id); else if (!t || g.id !== t.id) ga('#/p/' + p.id + '/t/' + g.id); } }); }, 0);
    } else {
      blok.appendChild(el('div', { class: 'rij tussen tek-links-kop' }, el('b', null, 'Gevels'), naastKnop));
      if (t && !naast) blok.appendChild(el('div', { class: 'let klein', 'data-melding': 'geen-3d' }, (t.gebruik === 'plattegrond' ? 'Nog geen 3D' : 'Deze gevel is nog niet gekoppeld') + ': de kozijnen staan alleen in de tekening. Het 3D maak je in Tekeningen > 3D.'));
    }
    blok.appendChild(tekKeuze(z, naast ? S.naastT : t && t.id, naast ? function (g) { naast.naar(g.id); } : null));
    return blok;
  }

  // ------------------------------------------------------------------ 1.0 (wens 32): fases aangeven
  // Knop Fase aangeven (tab Kozijnen): via gevels of via plattegrond, alle tekeningen onder elkaar op een vlak; rechts de lijst fases (naam, kleur);
  // een vlak trekken (slepen = rechthoek, klikken = veelhoek, dubbelklik = klaar). Elk kozijn met zijn midden in een vlak hoort bij die fase; met de hand gaat voor.
  function faseNieuwId(l) { return l + nieuwId().substring(1, 13); }
  function faseLijstOpslaan(p, lijst, tekst) {
    return doe('/api/k/fasering', { id: p.id, fasen: lijst }, tekst || null).then(function () { return laadProject(p.id); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); render(true); });
  }
  function vlakkenOpslaan(t, vlakken) { return doe('/api/k/fasevlakken', { id: t.id, vlakken: vlakken }); }
  function faseHand(ids, fase) {
    return doe('/api/k/fase', { ids: ids, fase: fase }).then(function () { return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
  }
  function faseScherm() {
    var z = zicht(), p = z.project, via = S.faseVia === 'plattegrond' ? 'plattegrond' : 'gevels';
    if (!isKantoor()) return [kop('Fases', p.werknummer, '#/p/' + p.id), el('div', { class: 'inhoud' }, el('div', { class: 'let' }, 'Fases geeft kantoor aan (tab Kozijnen).'))];
    var tek = z.tekeningen.filter(function (t) { return !t.los && (via === 'plattegrond' ? t.gebruik === 'plattegrond' : t.gebruik !== 'plattegrond'); });
    var fasen = z.fasen || [], tel = {}, perId = {};
    z.kozijnen.forEach(function (k) { var f = (k.faseNu && k.faseNu.id) || ''; tel[f] = (tel[f] || 0) + 1; });
    fasen.forEach(function (f) { perId[f.id] = f; });
    if (S.faseActief && !perId[S.faseActief]) S.faseActief = null;
    if (!S.faseActief && fasen.length) S.faseActief = fasen[0].id;
    if (S.faseModus === 'vlak' && !S.faseActief) S.faseModus = 'kiezen';
    var keuze = (S.faseKeuze || []).filter(function (id) { return z.kozijnen.some(function (k) { return k.id === id; }); });
    S.faseKeuze = keuze;
    var vk = S.faseVlak && z.tekeningen.filter(function (t) { return t.id === S.faseVlak.tid; })[0];
    var gekozenVlak = vk && (vk.fv || []).filter(function (v) { return v.id === S.faseVlak.id; })[0];
    if (!gekozenVlak) S.faseVlak = null;
    var vak = el('div', { class: 'fase-doek' });
    var wissel = el('div', { class: 'laag-keuze knoppenrij', role: 'group', 'aria-label': 'Via gevels of via plattegrond' }, [['gevels', 'Via gevels'], ['plattegrond', 'Via plattegrond']].map(function (x) {
      return el('button', { type: 'button', class: 'knop' + (via === x[0] ? ' aan' : ''), 'data-fase-via': x[0], 'aria-pressed': via === x[0] ? 'true' : 'false', onclick: function () { S.faseVia = x[0]; S.faseStand = null; S.faseVlak = null; render(true); } }, x[1]);
    }));
    // het paneel rechts: de fases
    function lijstMet(f, i, wijzig) { var l = fasen.map(function (x) { return { id: x.id, naam: x.naam, kleur: x.kleur }; }); if (wijzig) wijzig(l); return l; }
    var rijen = fasen.map(function (f, i) {
      var naam = el('input', { type: 'text', value: f.naam, maxlength: 30, 'aria-label': 'Naam van de fase', 'data-fase-naam': f.id });
      naam.addEventListener('change', function () { var n = naam.value.trim(); if (!n) { naam.value = f.naam; toast('Een fase heeft een naam.'); return; } faseLijstOpslaan(p, lijstMet(f, i, function (l) { l[i].naam = n; }), 'Naam opgeslagen.'); });
      var palet = el('div', { class: 'fase-palet verborgen', 'data-palet': f.id }, FA.PALET.map(function (c) {
        return el('button', { type: 'button', class: 'fase-kleur' + (c === f.kleur ? ' aan' : ''), style: 'background:' + c, title: FA.KLEURNAAM[c], 'aria-label': 'Kleur ' + FA.KLEURNAAM[c], 'data-kleur': c, onclick: function () { faseLijstOpslaan(p, lijstMet(f, i, function (l) { l[i].kleur = c; })); } });
      }));
      return el('div', { class: 'fase-rij' + (S.faseActief === f.id ? ' actief' : ''), 'data-fase': f.id },
        el('button', { type: 'button', class: 'fase-kleur groot', style: 'background:' + f.kleur, title: 'Kleur wijzigen', 'aria-label': 'Kleur van ' + f.naam + ' wijzigen', onclick: function () { palet.classList.toggle('verborgen'); } }),
        naam,
        el('span', { class: 'zacht klein fase-tel' }, String(tel[f.id] || 0)),
        el('button', { type: 'button', class: 'knop klein' + (S.faseActief === f.id ? ' aan' : ''), 'data-knop': 'fase-kies', title: 'Met deze fase vlakken trekken', onclick: function () { S.faseActief = f.id; S.faseModus = 'vlak'; render(true); } }, 'Vlak trekken'),
        el('button', { type: 'button', class: 'knop klein', 'aria-label': 'Hoger in de lijst', disabled: i === 0, onclick: function () { faseLijstOpslaan(p, lijstMet(f, i, function (l) { var x = l[i]; l[i] = l[i - 1]; l[i - 1] = x; })); } }, '▲'),
        el('button', { type: 'button', class: 'knop klein', 'aria-label': 'Lager in de lijst', disabled: i === fasen.length - 1, onclick: function () { faseLijstOpslaan(p, lijstMet(f, i, function (l) { var x = l[i]; l[i] = l[i + 1]; l[i + 1] = x; })); } }, '▼'),
        el('button', { type: 'button', class: 'knop klein gevaar', 'aria-label': 'Fase ' + f.naam + ' verwijderen', onclick: function () {
          var n = tel[f.id] || 0, vl = 0;
          z.tekeningen.forEach(function (t) { (t.fv || []).forEach(function (v) { if (v.fase === f.id) vl++; }); });
          (n || vl ? bevestig('Fase verwijderen', 'Fase ' + f.naam + ' verwijderen? ' + (n ? n + (n === 1 ? ' kozijn hoort' : ' kozijnen horen') + ' bij deze fase; die krijgen geen fase (of die van een ander vlak). ' : '') + (vl ? vl + (vl === 1 ? ' vlak gaat' : ' vlakken gaan') + ' ook weg.' : ''), 'Verwijderen') : Promise.resolve(true))
            .then(function (ja) { if (ja) faseLijstOpslaan(p, lijstMet(f, i, function (l) { l.splice(i, 1); }), 'Fase verwijderd.'); });
        } }, '×'),
        palet);
    });
    var vrijeKleur = FA.PALET.filter(function (c) { return !fasen.some(function (f) { return f.kleur === c; }); })[0] || FA.PALET[fasen.length % FA.PALET.length];
    var plus = el('button', { class: 'knop hoofd', type: 'button', 'data-knop': 'fase-erbij', disabled: fasen.length >= FA.MAX_FASES, onclick: function () {
      var id = faseNieuwId('F'), l = lijstMet(null, 0); l.push({ id: id, naam: 'Fase ' + (fasen.length + 1), kleur: vrijeKleur });
      S.faseActief = id; S.faseModus = 'vlak';
      faseLijstOpslaan(p, l, 'Fase erbij: geef hem een naam en trek een vlak over de tekening.');
    } }, '+ Fase');
    var paneel = el('div', { class: 'fase-paneel' },
      el('div', { class: 'rij tussen' }, el('h2', null, 'Fases'), plus),
      fasen.length ? el('div', { class: 'fase-lijst' }, rijen) : el('div', { class: 'info klein' }, 'Nog geen fases. Klik + Fase, geef hem een naam en een kleur, en trek dan een vlak over de tekening.'),
      el('div', { class: 'fase-geen' + ((tel[''] || 0) ? ' let' : ' zacht'), 'data-geen': String(tel[''] || 0) }, el('span', { class: 'fase-chip geen' }, el('i'), 'Geen fase'), ' ' + (tel[''] || 0) + ' kozijnen',
        (tel[''] || 0) && (tel[''] || 0) <= 30 ? el('div', { class: 'klein' }, z.kozijnen.filter(function (k) { return !(k.faseNu && k.faseNu.id); }).map(function (k) { return k.merk; }).join(', ')) : null),
      el('div', { class: 'knoppenrij' },
        el('button', { type: 'button', class: 'knop' + (S.faseModus !== 'vlak' ? ' aan' : ''), 'data-knop': 'fase-kiezen', onclick: function () { S.faseModus = 'kiezen'; render(true); } }, 'Kiezen'),
        el('button', { type: 'button', class: 'knop' + (S.faseModus === 'vlak' ? ' aan' : ''), 'data-knop': 'vlak-trekken', disabled: !fasen.length, onclick: function () { S.faseModus = 'vlak'; render(true); } }, 'Vlak trekken' + (S.faseActief && perId[S.faseActief] ? ': ' + perId[S.faseActief].naam : '')), terugKnoppen(true)),
      el('p', { class: 'zacht klein' }, S.faseModus === 'vlak' ? 'Slepen = een rechthoek. Of klik de hoekpunten en dubbelklik (of Enter) om af te sluiten. Esc = stoppen. Een vlak over twee tekeningen wordt per tekening opgeknipt.'
        : 'Klik een vlak om het te verslepen of een hoek te verplaatsen. Klik een kozijn (Ctrl + klik voor meer) om het met de hand een fase te geven. Slepen op leeg = schuiven, wiel = zoomen.'));
    if (gekozenVlak) {
      var ft = perId[gekozenVlak.fase];
      paneel.appendChild(el('div', { class: 'gekozen-vak fase-vlak-vak' },
        el('h3', null, 'Vlak' + (ft ? ' van ' + ft.naam : '') + ' op ' + vk.naam),
        el('div', { class: 'knoppenrij' }, fasen.filter(function (f) { return f.id !== gekozenVlak.fase; }).map(function (f) {
          return el('button', { type: 'button', class: 'knop klein', onclick: function () { var l = (vk.fv || []).map(function (v) { return v.id === gekozenVlak.id ? { id: v.id, fase: f.id, punten: v.punten } : v; }); vlakkenOpslaan(vk, l).then(function () { return laadProject(p.id); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); }); } }, 'Wordt ' + f.naam);
        }), el('button', { type: 'button', class: 'knop klein gevaar', 'data-knop': 'vlak-weg', onclick: function () { faseVlakWeg(vk, gekozenVlak.id); } }, 'Vlak weg'))));
    }
    if (keuze.length) {
      var gk = z.kozijnen.filter(function (k) { return keuze.indexOf(k.id) >= 0; });
      paneel.appendChild(el('div', { class: 'gekozen-vak fase-hand-vak' },
        el('h3', null, keuze.length === 1 ? 'Kozijn ' + gk[0].merk : keuze.length + ' kozijnen: ' + gk.map(function (k) { return k.merk; }).join(', ')),
        el('div', { class: 'zacht klein' }, gk.length === 1 ? 'Nu: ' + (gk[0].faseNu && gk[0].faseNu.id ? gk[0].faseNu.naam + (gk[0].faseNu.bron === 'hand' ? ' (met de hand)' : ' (uit het vlak)') : gk[0].faseNu && gk[0].faseNu.bron === 'hand' ? 'geen fase (met de hand)' : 'geen fase') : 'Met de hand gaat voor het vlak; terug met Volgt het vlak.'),
        el('div', { class: 'knoppenrij' }, fasen.map(function (f) { return el('button', { type: 'button', class: 'knop klein fase-knop', 'data-hand': f.id, onclick: function () { faseHand(keuze, f.id); } }, el('i', { style: 'background:' + f.kleur }), f.naam); }),
          el('button', { type: 'button', class: 'knop klein', 'data-hand': '-', onclick: function () { faseHand(keuze, FA.GEEN); } }, 'Geen fase'),
          el('button', { type: 'button', class: 'knop klein', 'data-hand': '', onclick: function () { faseHand(keuze, ''); } }, 'Volgt het vlak'),
          el('button', { type: 'button', class: 'knop klein', onclick: function () { S.faseKeuze = []; render(true); } }, 'Keuze leeg'))));
    }
    var hint = el('div', { class: 'tek-hint' });
    vak.appendChild(hint);
    var zoom = el('div', { class: 'tek-knoppen' },
      el('button', { type: 'button', 'aria-label': 'Inzoomen', onclick: function () { if (S.fd) S.fd.zoom(1.4); } }, '+'),
      el('button', { type: 'button', 'aria-label': 'Uitzoomen', onclick: function () { if (S.fd) S.fd.zoom(1 / 1.4); } }, '−'),
      el('button', { type: 'button', 'aria-label': 'Passend', onclick: function () { if (S.fd) S.fd.passend(); } }, '⤢'));
    vak.appendChild(zoom);
    if (tek.length) setTimeout(function () { if (S.fd) S.fd.weg(); S.fd = FaseDoek(vak, z, tek, { via: via, hint: hint, perId: perId }); }, 0);
    var leegTekst = via === 'plattegrond' ? 'Nog geen plattegrond. Importeer er een in Tekeningen.' : 'Nog geen gevel. Importeer er een in Tekeningen.';
    return [kop('Fases', p.werknummer, '#/p/' + p.id + '/kozijnen'), el('div', { class: 'inhoud breed fase-scherm' },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: '#/p/' + p.id + '/kozijnen' }, p.werknummer), ' / fases'),
      projKopVak(z, 'kozijnen'),
      el('div', { class: 'rij tussen fase-kop' }, el('h2', null, 'Fase aangeven', el('span', { class: 'zacht' }, via === 'plattegrond' ? 'alle plattegronden onder elkaar' : 'alle gevels onder elkaar')), wissel,
        el('button', { class: 'knop', type: 'button', onclick: function () { ga('#/p/' + p.id + '/kozijnen'); } }, 'Klaar, terug naar Kozijnen')),
      el('div', { class: 'fase-raster' }, tek.length ? vak : el('div', { class: 'info' }, leegTekst), paneel))];
  }
  function faseVlakWeg(t, id) {
    var l = (t.fv || []).filter(function (v) { return v.id !== id; });
    vlakkenOpslaan(t, l).then(function () { S.faseVlak = null; toast('Vlak weg.', 'ok'); return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
  }
  /** De grote tekening van Fase aangeven: alle gevels (of plattegronden) onder elkaar, elk even breed (1000 eenheden), met de naam erboven. */
  function FaseDoek(houder, z, tek, opt) {
    var cv = el('canvas', { 'aria-label': 'Alle tekeningen onder elkaar met de vlakken van de fases' }), ctx = cv.getContext('2d');
    houder.insertBefore(cv, houder.firstChild);
    var dpr = window.devicePixelRatio || 1, W = 0, H = 0, weg = false, BREED = 1000, KOP = 70, TUSSEN = 60;
    var st = S.faseStand && S.faseStand.via === opt.via && S.faseStand.pid === S.projId ? S.faseStand : { via: opt.via, pid: S.projId, s: 0, ox: 0, oy: 0 };
    S.faseStand = st;
    // de bladen: per tekening een plek (y0) en een schaal (f = wereld per tekeningeenheid)
    var bladen = [], y = 0;
    tek.forEach(function (t) { var f = BREED / t.w, ky = V.ky(t), h = t.h * ky * f; bladen.push({ t: t, f: f, ky: ky, y0: y + KOP, h: h }); y += KOP + h + TUSSEN; });
    var hoogte = y, beelden = {};
    function naarWereld(b, q) { return [q[0] * b.f, b.y0 + q[1] * b.ky * b.f]; }
    function naarTek(b, w) { return [w[0] / b.f, (w[1] - b.y0) / (b.ky * b.f)]; }
    function scherm(w) { return [st.ox + w[0] * st.s, st.oy + w[1] * st.s]; }
    function wereld(x, y2) { return [(x - st.ox) / st.s, (y2 - st.oy) / st.s]; }
    function bladBij(w) { return bladen.filter(function (b) { return w[1] >= b.y0 - KOP && w[1] <= b.y0 + b.h + TUSSEN / 2; })[0] || null; }
    function passend() { st.s = Math.min((W - 30) / BREED, (H - 30) / Math.max(1, hoogte)); if (W < 700) st.s = (W - 20) / BREED; st.ox = (W - BREED * st.s) / 2; st.oy = 12; }
    function maat() { var r = houder.getBoundingClientRect(); W = Math.max(50, r.width); H = Math.max(50, r.height); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    // de kozijnen per blad (via plattegrond: ook de kozijnen van de gekoppelde gevels op hun plek in de plattegrond, als stip)
    var res = KP.bereken(z), m = res.model, stippen = [];
    if (opt.via === 'plattegrond' && m) {
      var vloer = {}; (m.vloeren || []).forEach(function (v) { vloer[v.t.id] = v; });
      z.kozijnen.forEach(function (k) {
        var pk = m.kozijnen[k.id], t = z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0];
        if (!pk || !t || t.gebruik === 'plattegrond' || !pk._lo) return;
        var b = Number(pk.breedte) || 0, x = pk._lo[0] + pk._r[0] * b / 2, yy = pk._lo[1] + pk._r[1] * b / 2, zz = pk._lo[2] + 1;
        var kies = bladen.filter(function (bl) { var l = (m.lagen || []).filter(function (q) { return q.tid === bl.t.id; })[0]; return vloer[bl.t.id] && (!l || (zz >= l.lo && zz < l.hi)); })[0] || bladen.filter(function (bl) { return vloer[bl.t.id]; })[0];
        if (!kies) return;
        var v = vloer[kies.t.id];
        stippen.push({ k: k, b: kies, q: [m.n0[0] + x / v.sp.x, m.n0[1] - yy / v.sp.y] });
      });
    }
    var punten = [], muis = null, sleep = null, keuze = {};
    (S.faseKeuze || []).forEach(function (id) { keuze[id] = 1; });
    function zetHint() {
      var t = S.faseModus === 'vlak' ? (punten.length ? 'Klik het volgende hoekpunt; dubbelklik, Enter of klik op het eerste punt = klaar (' + punten.length + ' punten). Esc = stoppen.' : 'Vlak trekken (' + (opt.perId[S.faseActief] ? opt.perId[S.faseActief].naam : '') + '): sleep een rechthoek, of klik de hoekpunten van een veelhoek.') : '';
      opt.hint.textContent = t; opt.hint.classList.toggle('verborgen', !t);
    }
    function pad(pts) { ctx.beginPath(); pts.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); }
    function vlakPunten(b, v) { if (sleep && sleep.vlak && sleep.vlak.id === v.id && sleep.nieuw) return sleep.nieuw; return v.punten; }
    function teken() {
      if (weg) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = cssKleur('--doek', '#ecebe8'); ctx.fillRect(0, 0, cv.width, cv.height);
      var labels = [];
      bladen.forEach(function (b) {
        var t = b.t;
        ctx.setTransform(dpr * st.s, 0, 0, dpr * st.s, dpr * st.ox, dpr * st.oy);
        ctx.fillStyle = '#fff'; ctx.fillRect(0, b.y0, BREED, b.h);
        // de tekening zelf
        ctx.save(); ctx.translate(0, b.y0); ctx.scale(b.f, b.f * b.ky);
        var bb = beelden[t.id];
        ctx.globalAlpha = ondergrond(t.id); if (bb && bb.img) ctx.drawImage(bb.img, 0, 0, t.w, t.h); else if (bb && bb.vec) tekenVector(ctx, bb.vec, st.s * b.f, true); ctx.globalAlpha = 1;
        ctx.restore();
        ctx.lineWidth = 1 / st.s; ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.strokeRect(0, b.y0, BREED, b.h);
        // de vlakken
        (t.fv || []).forEach(function (v) {
          var f = opt.perId[v.fase]; if (!f) return;
          var pts = vlakPunten(b, v).map(function (q) { return naarWereld(b, q); }), gek = S.faseVlak && S.faseVlak.id === v.id;
          pad(pts); ctx.globalAlpha = 0.28; ctx.fillStyle = f.kleur; ctx.fill(); ctx.globalAlpha = 1;
          ctx.lineWidth = (gek ? 3.5 : 2) / st.s; ctx.strokeStyle = f.kleur; ctx.setLineDash(gek ? [8 / st.s, 4 / st.s] : []); ctx.stroke(); ctx.setLineDash([]);
          var c = [0, 0]; pts.forEach(function (q) { c[0] += q[0] / pts.length; c[1] += q[1] / pts.length; });
          labels.push({ c: c, tekst: f.naam, kleur: f.kleur, vlak: true });
          if (gek) pts.forEach(function (q) { labels.push({ greep: q }); });
        });
        // de kozijnen (de kleur van hun stand)
        z.kozijnen.forEach(function (k) {
          if (k.tekening !== t.id) return;
          var pts = (k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(V.geoVan(k))).map(function (q) { return naarWereld(b, q); });
          pad(pts); ctx.fillStyle = KLEUR_VLAK[k.status]; ctx.fill(); ctx.lineWidth = (keuze[k.id] ? 3.5 : 1.6) / st.s; ctx.strokeStyle = keuze[k.id] ? '#d4a017' : KLEUR[k.status]; ctx.stroke();
          var r = kader(pts); labels.push({ k: k, c: [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2] });
        });
        stippen.forEach(function (sp) { if (sp.b === b) labels.push({ k: sp.k, c: naarWereld(b, sp.q), stip: true }); });
        labels.push({ naam: t.naam + (t.gebruik === 'plattegrond' && t.kp && t.kp.laag ? ' · ' + t.kp.laag.naam : ''), c: [0, b.y0 - 12] });
      });
      // wat er nu getrokken wordt
      ctx.setTransform(dpr * st.s, 0, 0, dpr * st.s, dpr * st.ox, dpr * st.oy);
      var actief = opt.perId[S.faseActief], ak = actief ? actief.kleur : '#bf9b5f';
      if (sleep && sleep.soort === 'rechthoek' && sleep.w1) { var a = sleep.w0, c2 = sleep.w1; ctx.globalAlpha = 0.25; ctx.fillStyle = ak; ctx.fillRect(Math.min(a[0], c2[0]), Math.min(a[1], c2[1]), Math.abs(c2[0] - a[0]), Math.abs(c2[1] - a[1])); ctx.globalAlpha = 1; ctx.lineWidth = 2 / st.s; ctx.strokeStyle = ak; ctx.strokeRect(Math.min(a[0], c2[0]), Math.min(a[1], c2[1]), Math.abs(c2[0] - a[0]), Math.abs(c2[1] - a[1])); }
      if (punten.length) { var l2 = punten.concat(muis ? [muis] : []); ctx.beginPath(); l2.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.lineWidth = 2 / st.s; ctx.strokeStyle = ak; ctx.stroke(); punten.forEach(function (q) { ctx.fillStyle = ak; ctx.fillRect(q[0] - 4 / st.s, q[1] - 4 / st.s, 8 / st.s, 8 / st.s); }); }
      // schermpunten: namen, merken (in de kleur van hun fase), grepen
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      labels.forEach(function (l) {
        if (l.naam) { var q0 = scherm(l.c); ctx.font = '700 14px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = cssKleur('--tekst', '#121212'); ctx.fillText(l.naam, q0[0], q0[1]); ctx.textAlign = 'center'; return; }
        if (l.greep) { var g = scherm(l.greep); ctx.beginPath(); ctx.rect(g[0] - 5, g[1] - 5, 10, 10); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#121212'; ctx.stroke(); return; }
        if (l.vlak) { var qv = scherm(l.c); ctx.font = '700 12px "Segoe UI", system-ui, sans-serif'; var wv = ctx.measureText(l.tekst).width + 10; ctx.globalAlpha = 0.85; ctx.fillStyle = l.kleur; ctx.fillRect(qv[0] - wv / 2, qv[1] - 22, wv, 16); ctx.globalAlpha = 1; ctx.fillStyle = FA.tekstKleur(l.kleur); ctx.fillText(l.tekst, qv[0], qv[1] - 14); return; }
        var q = scherm(l.c), ms = merkStijl(l.k);
        ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
        var w = ctx.measureText(ms.tx).width + 8;
        if (l.stip) { ctx.beginPath(); ctx.arc(q[0], q[1] + 12, 4, 0, 2 * Math.PI); ctx.fillStyle = ms.rand; ctx.fill(); }
        ctx.fillStyle = ms.vul; ctx.fillRect(q[0] - w / 2, q[1] - 8, w, 16);
        ctx.lineWidth = keuze[l.k.id] ? 2.5 : 1; ctx.strokeStyle = keuze[l.k.id] ? '#d4a017' : ms.rand; ctx.strokeRect(q[0] - w / 2 + .5, q[1] - 7.5, w - 1, 15);
        ctx.fillStyle = ms.tekst; ctx.fillText(ms.tx, q[0], q[1] + .5);
        l.r = [q[0] - w / 2, q[1] - 8, q[0] + w / 2, q[1] + 8];
      });
      raak.labels = labels;
    }
    function raak(x, y2) {   // wat ligt er onder de muis: een greep van het gekozen vlak, een kozijn (merk of omtrek), een vlak, of niets
      var w = wereld(x, y2);
      if (S.faseVlak) {
        var b0 = bladen.filter(function (b) { return b.t.id === S.faseVlak.tid; })[0], v0 = b0 && (b0.t.fv || []).filter(function (v) { return v.id === S.faseVlak.id; })[0];
        if (v0) for (var i = 0; i < v0.punten.length; i++) { var g = scherm(naarWereld(b0, v0.punten[i])); if (Math.hypot(g[0] - x, g[1] - y2) < 10) return { soort: 'greep', b: b0, v: v0, i: i }; }
      }
      var lb = (raak.labels || []).filter(function (l) { return l.k && l.r && x >= l.r[0] && x <= l.r[2] && y2 >= l.r[1] && y2 <= l.r[3]; });
      if (lb.length) return { soort: 'kozijn', k: lb[lb.length - 1].k };
      var b = bladBij(w);
      if (!b) return null;
      var tq = naarTek(b, w);
      var kk = z.kozijnen.filter(function (k) { return k.tekening === b.t.id && V.inVeelhoek(tq[0], tq[1], k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(V.geoVan(k))); })[0];
      if (kk) return { soort: 'kozijn', k: kk };
      var vl = (b.t.fv || []).filter(function (v) { return opt.perId[v.fase] && FA.binnen(tq[0], tq[1], v.punten); }).sort(function (a, c) { return FA.oppervlak(a.punten) - FA.oppervlak(c.punten); })[0];
      if (vl) return { soort: 'vlak', b: b, v: vl };
      return { soort: 'leeg', b: b };
    }
    function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    /** Een getrokken vlak (in wereldpunten) opslaan: per tekening die het raakt een vlak, geknipt op die tekening. */
    function nieuwVlak(wpts) {
      if (!S.faseActief) return;
      var per = [];
      bladen.forEach(function (b) {
        var g = FA.knip(wpts, [0, b.y0, BREED, b.y0 + b.h]);
        if (g.length >= 3 && FA.oppervlak(g) * st.s * st.s > 30) per.push({ t: b.t, pts: g.map(function (q) { var x = naarTek(b, q); return [Math.round(x[0] * 10) / 10, Math.round(x[1] * 10) / 10]; }) });
      });
      if (!per.length) { toast('Trek het vlak over een tekening.'); return; }
      var keten = Promise.resolve(), laatst = null;
      per.forEach(function (x) { var id = faseNieuwId('V'); laatst = { tid: x.t.id, id: id }; keten = keten.then(function () { return vlakkenOpslaan(x.t, (x.t.fv || []).concat([{ id: id, fase: S.faseActief, punten: x.pts }])); }); });
      keten.then(function () { S.faseVlak = laatst; S.faseModus = 'kiezen'; toast(per.length === 1 ? 'Vlak getrokken: de kozijnen erin horen nu bij ' + opt.perId[S.faseActief].naam + '.' : 'Vlak getrokken over ' + per.length + ' tekeningen (per tekening een vlak).', 'ok'); return laadProject(S.projId); })
        .then(function () { render(true); }, function (e) { toast(e.message, 'fout'); render(true); });
    }
    /** 1.0 wens 36: een lijn van de veelhoek die tot 3 graden van liggend of staand afwijkt, precies recht; met Ctrl (of Ctrl vast) alleen stappen van 45 graden. */
    function rechtZet(a, p, e) {
      var dx = (p[0] - a[0]) * s * (SP ? -1 : 1), dy = (p[1] - a[1]) * s * KY, L = Math.hypot(dx, dy);
      if (L < 1e-9) return p;
      var hk = Math.atan2(dy, dx) * 180 / Math.PI, c45 = e && ctrl(e), stap = c45 ? 45 : 90, doel = Math.round(hk / stap) * stap;
      if (!c45 && Math.abs(hk - doel) > 3) return p;
      if (!c45 || doel % 90 === 0) return Math.abs(doel) % 180 === 0 ? [p[0], a[1]] : [a[0], p[1]];
      var r = doel * Math.PI / 180, Lp = Math.abs(dx * Math.cos(r) + dy * Math.sin(r));
      return [a[0] + Lp * Math.cos(r) / s * (SP ? -1 : 1), a[1] + Lp * Math.sin(r) / (s * KY)];
    }
    function sluitVeelhoek() { if (punten.length < 3) { toast('Een vlak heeft minstens drie punten.'); return; } var l = punten; punten = []; muis = null; nieuwVlak(l); }
    var wijs = null, bewogen = false;
    cv.addEventListener('pointerdown', function (e) {
      var p = pos(e); cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
      wijs = { p: p, w: wereld(p[0], p[1]), ox: st.ox, oy: st.oy, ctrl: e.ctrlKey || e.metaKey }; bewogen = false;
      if (S.faseModus === 'vlak') { if (!punten.length) sleep = { soort: 'rechthoek', w0: wijs.w, w1: null }; return; }
      var h = raak(p[0], p[1]);
      if (h && h.soort === 'greep') sleep = { soort: 'greep', vlak: h.v, b: h.b, i: h.i, nieuw: null };
      else if (h && h.soort === 'vlak' && S.faseVlak && S.faseVlak.id === h.v.id) sleep = { soort: 'vlakschuif', vlak: h.v, b: h.b, nieuw: null };
      else sleep = { soort: 'schuif', h: h };
    });
    cv.addEventListener('pointermove', function (e) {
      var p = pos(e);
      if (S.faseModus === 'vlak' && punten.length && !wijs) { muis = wereld(p[0], p[1]); teken(); return; }
      if (!wijs) return;
      if (!bewogen && Math.hypot(p[0] - wijs.p[0], p[1] - wijs.p[1]) > 6) bewogen = true;
      if (!bewogen || !sleep) return;
      var w = wereld(p[0], p[1]);
      if (sleep.soort === 'rechthoek') sleep.w1 = w;
      else if (sleep.soort === 'schuif') { st.ox = wijs.ox + p[0] - wijs.p[0]; st.oy = wijs.oy + p[1] - wijs.p[1]; }
      else if (sleep.soort === 'greep') { var q = naarTek(sleep.b, w); sleep.nieuw = sleep.vlak.punten.map(function (x, i) { return i === sleep.i ? q : x; }); }
      else if (sleep.soort === 'vlakschuif') { var a = naarTek(sleep.b, wijs.w), c = naarTek(sleep.b, w); sleep.nieuw = sleep.vlak.punten.map(function (x) { return [x[0] + c[0] - a[0], x[1] + c[1] - a[1]]; }); }
      teken();
    });
    function op(e) {
      if (!wijs) return;
      var p = pos(e), w = wereld(p[0], p[1]), was = wijs; wijs = null;
      if (S.faseModus === 'vlak') {
        if (sleep && sleep.soort === 'rechthoek' && bewogen && sleep.w1) { var a = sleep.w0; sleep = null; nieuwVlak([[a[0], a[1]], [w[0], a[1]], [w[0], w[1]], [a[0], w[1]]]); return; }
        sleep = null;
        if (punten.length >= 3) { var e0 = scherm(punten[0]); if (Math.hypot(e0[0] - p[0], e0[1] - p[1]) < 10) { sluitVeelhoek(); return; } }
        punten.push(w); zetHint(); teken(); return;
      }
      var s = sleep; sleep = null;
      if (s && (s.soort === 'greep' || s.soort === 'vlakschuif') && s.nieuw && bewogen) {
        var l = (s.b.t.fv || []).map(function (v) { return v.id === s.vlak.id ? { id: v.id, fase: v.fase, punten: s.nieuw.map(function (q) { return [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]; }) } : v; });
        vlakkenOpslaan(s.b.t, l).then(function () { return laadProject(S.projId); }).then(function () { render(true); }, function (er) { toast(er.message, 'fout'); render(true); });
        return;
      }
      if (bewogen) { st.s = st.s; return; }
      var h = s && s.h ? s.h : raak(p[0], p[1]);
      if (h && h.soort === 'kozijn') {
        var lijst = was.ctrl ? (S.faseKeuze || []).slice() : [], i = lijst.indexOf(h.k.id);
        if (i >= 0) lijst.splice(i, 1); else lijst.push(h.k.id);
        S.faseKeuze = lijst; S.faseVlak = null; render(true); return;
      }
      if (h && h.soort === 'vlak') { S.faseVlak = { tid: h.b.t.id, id: h.v.id }; S.faseKeuze = []; render(true); return; }
      if (S.faseVlak || (S.faseKeuze || []).length) { S.faseVlak = null; S.faseKeuze = []; render(true); }
    }
    cv.addEventListener('pointerup', op);
    cv.addEventListener('pointercancel', function () { wijs = null; sleep = null; teken(); });
    cv.addEventListener('dblclick', function () { if (S.faseModus === 'vlak' && punten.length >= 3) sluitVeelhoek(); });
    houder.addEventListener('wheel', function (e) { e.preventDefault(); var p = pos(e); zoomOm(e.deltaY < 0 ? 1.15 : 1 / 1.15, p[0], p[1]); }, { passive: false });   // 1.0 (50)
    function zoomOm(f, x, y2) { var w = wereld(x, y2); st.s = Math.max(0.02, Math.min(st.s * f, 40)); st.ox = x - w[0] * st.s; st.oy = y2 - w[1] * st.s; teken(); }
    function toets(e) {
      if (S.dialoog) return;
      if (e.key === 'Escape') { punten = []; muis = null; if (S.faseModus === 'vlak') { S.faseModus = 'kiezen'; render(true); } else teken(); }
      else if (e.key === 'Enter' && S.faseModus === 'vlak' && punten.length >= 3) { e.preventDefault(); sluitVeelhoek(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && S.faseVlak && document.activeElement === document.body) { var b = bladen.filter(function (x) { return x.t.id === S.faseVlak.tid; })[0]; if (b) faseVlakWeg(b.t, S.faseVlak.id); }
    }
    document.addEventListener('keydown', toets);
    function grootte() { maat(); teken(); }
    window.addEventListener('resize', grootte);
    maat();
    if (!st.s || Math.abs((st.W || 0) - W) > 40) { passend(); st.W = W; }
    teken(); zetHint();
    tek.forEach(function (t) {
      var x0 = tekBeeld(t, function (x) { if (weg || x.fout) return; beelden[t.id] = x; teken(); });   // 1.2.2: gedeelde voorraad
      if (x0) beelden[t.id] = x0;
    });
    return {
      teken: teken, zoom: function (f) { zoomOm(f, W / 2, H / 2); }, passend: function () { passend(); teken(); },
      scherm: function (t, q) { var b = bladen.filter(function (x) { return x.t.id === t; })[0]; return b ? (function (s2) { var r = cv.getBoundingClientRect(); return [r.left + s2[0], r.top + s2[1]]; })(scherm(naarWereld(b, q))) : null; },
      bladen: function () { return bladen.map(function (b) { return { id: b.t.id, naam: b.t.naam, y0: b.y0, h: b.h }; }); },
      weg: function () { weg = true; window.removeEventListener('resize', grootte); document.removeEventListener('keydown', toets); }
    };
  }

  // ------------------------------------------------------------------ 1.0 (wens 30): de bouwomgeving in drie tabbladen
  function opnameNr(z, id) { return (OPN.nummers(z.opnames || [])[id]) || ''; }
  function opnameNaam(z, o) { return 'dag ' + opnameNr(z, o.id) + ' · ' + OPN.datumTekst(o.klaarT || o.begin); }
  function bouwProject(tab) {
    var z = zicht(), p = z.project;
    S.btab = S.btab || {};
    if (BTAB_NAMEN.indexOf(tab) < 0) tab = S.btab[p.id] || 'project';
    S.btab[p.id] = tab;
    var fz = p.fase || 'voorbereiding';
    var inh = fz === 'voorbereiding' ? el('div', { class: 'let' }, 'Dit project is nog niet vrijgegeven door kantoor. Wacht op een nieuw projectbestand van kantoor.')
      : tab === 'kozijnen' ? bouwKozijnen(z) : tab === 'dag' ? bouwDag(z) : bouwOverzicht(z);
    return [kop(p.werknummer, p.adres, '#/'), el('div', { class: 'inhoud proj-scherm bouw-scherm', 'data-tab': tab },
      projKop(z, tab, BTABS), fz !== 'voorbereiding' ? dagKaart(z, tab) : null, inh)];
  }
  /** Een nieuwe dag op de bouw: kaal op de kantoorinfo, of verder op een vaste opname. Staat er bovenaan zolang er op dit toestel geen opname loopt. */
  function dagKaart(z, tab) {
    var p = z.project, vast = (z.opnames || []).filter(function (o) { return o.status === 'klaar'; }), lop = (z.opnames || []).filter(function (o) { return o.id === z.lopend; })[0];
    if (telefoonBouw() && tab !== 'dag' && (lop || !vast.length)) return null;   // 1.2 (wens 56): op de telefoon staat de regel over de opname van vandaag alleen bij Dag
    if (telefoonBouw() && tab === 'dag' && !lop && !vast.length) return el('div', { class: 'zacht klein dag-regel' }, 'Eerste dag inmeten.');
    if (lop) return el('div', { class: 'zacht klein dag-regel', 'data-opname': lop.id }, 'Opname van vandaag: ' + opnameNaam(z, lop) + (lop.verderOp ? ', verder op ' + opnameNaam(z, (z.opnames || []).filter(function (o) { return o.id === lop.verderOp; })[0] || { id: lop.verderOp }) : lop.soort === 'kaal' ? ', kaal op de kantoorinfo' : '') + '.');
    if (!vast.length) return tab === 'dag' ? null : el('div', { class: 'zacht klein dag-regel' }, 'Eerste dag inmeten. Klaar? Tab Dag afronden.');
    var nw = vast[0];
    return el('div', { class: 'blok dag-kaart', 'data-dag': 'nieuw' }, el('h2', null, 'Nieuwe dag'),
      el('p', { class: 'zacht klein' }, 'Er ' + (vast.length === 1 ? 'is een vaste opname' : 'zijn ' + vast.length + ' vaste opnames') + '. Ga verder op een dag (alles van die dag staat er dan in) of begin kaal op de kantoorinfo. De vaste opnames blijven zoals ze zijn.'),
      el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop hoofd groot', type: 'button', 'data-knop': 'dag-verder', onclick: function () { startDag(p, 'verder', nw.id); } }, 'Verder op ' + opnameNaam(z, nw)),
        vast.length > 1 ? el('select', { 'aria-label': 'Verder op een andere dag', onchange: function (e) { if (e.target.value) startDag(p, 'verder', e.target.value); } },
          el('option', { value: '' }, 'Andere dag ...'), vast.slice(1).map(function (o) { return el('option', { value: o.id }, opnameNaam(z, o)); })) : null,
        el('button', { class: 'knop groot', type: 'button', 'data-knop': 'dag-kaal', onclick: function () { startDag(p, 'kaal', null); } }, 'Kaal op de kantoorinfo')));
  }
  function startDag(p, soort, van) {
    (soort === 'kaal' ? bevestig('Kaal beginnen', 'Een nieuwe opname op de kantoorinfo: de kozijnen zoals kantoor ze voorbereidde, zonder maten, foto\'s en opmerkingen. Wat de bouw nieuw maakte, staat er niet in. Alles van de vorige dagen blijft bewaard in de vaste opnames.', 'Kaal beginnen') : Promise.resolve(true))
      .then(function (ja) {
        if (!ja) return;
        var vb = [];
        return eerstOpslaan().then(function () { return doe('/api/opname/start', { id: p.id, soort: soort, van: van }); }).then(function (j) { vb = (j && j.uit && j.uit.verborgen) || []; return laadProject(p.id); })
          .then(function () {
            toast(soort === 'kaal' ? 'Nieuwe dag, kaal op de kantoorinfo.' : 'Nieuwe dag: je gaat verder waar die dag ophield.' + (vb.length ? ' ' + vb.join(', ') + (vb.length === 1 ? ' hoort' : ' horen') + ' niet bij die dag (nieuw op de bouw op een andere dag) en ' + (vb.length === 1 ? 'staat' : 'staan') + ' hier niet in de lijst; op kantoor blijft ' + (vb.length === 1 ? 'het' : 'alles') + ' bewaard.' : ''), 'ok');
            render();
          });
      }).catch(function (e) { toast(e.message, 'fout'); });
  }
  /** Een regel in een kozijnlijst (bouw en kantoor): merk, tekening, wat mist, fase, nieuw/vervalt, stand. terug = waar Terug in het invulblad heen gaat. */
  function kozijnRij(z, k, terug) {
    var p = z.project, fz = p.fase || 'voorbereiding', t = z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0];
    var mist = k.status === 'groen' ? 'ingemeten' : k.status === 'rood' ? 'nog niets' : 'mist: ' + (k.ontbreekt.length > 2 ? k.ontbreekt.slice(0, 2).join(', ') + ' + ' + (k.ontbreekt.length - 2) : k.ontbreekt.join(', '));
    var zt = k.status === 'rood' ? '' : ' · ' + M.zijdeTekst(M.zijdeStatus(k, compleetLijst()));
    if (telefoonBouw()) {   // 1.2 (wens 56): op de telefoon kort: merk, gevel, hoeveel er nog open is, een balkje in de kleur van de stand (de fase als een stip)
      var nog = 0; k.ontbreekt.forEach(function (x) { var mm = /\((\d+) maten?\)/.exec(x); nog += mm ? +mm[1] : 1; });
      var fn = k.faseNu;
      var nm = !k.vv && k.status !== 'rood' ? nametenVan(k) : '';   // 1.2.1 (B3): niet stil groen bij maten die niet kloppen
      return el('button', { type: 'button', class: 'tw-kzrij ' + (k.vv ? 'vv' : k.status), 'data-kz': k.id, 'data-merk': String(k.merk).toLowerCase(), onclick: function () { S.terugNaar = terug || null; ga('#/p/' + p.id + '/k/' + k.id); } },
        el('span', { class: 'merk' }, (k.status === 'groen' ? '✓ ' : '') + k.merk, nm ? el('span', { class: 'kz-label nameten ' + nm, 'data-nameten': nm }, 'nameten?') : null),
        el('span', { class: 'tw-kzwaar' }, fn && fn.id && fn.kleur ? el('i', { class: 'tw-fasestip', style: 'background:' + fn.kleur, title: 'Fase ' + fn.naam }) : null, t ? (t.los ? 'zonder plek' : t.naam) : '', k.bouw ? ' · nieuw' : ''),
        el('span', { class: 'tw-kznog' }, k.vv ? 'vervalt' : k.status === 'groen' ? 'ingevuld' : k.status === 'rood' ? 'nog niets' : 'nog ' + nog + (nog === 1 ? ' maat' : ' maten')));
    }
    var aw = fz !== 'voorbereiding' ? afwVan(k, t) : [];
    return el('button', { type: 'button', 'data-kz': k.id, onclick: function () { S.terugNaar = terug || null; ga('#/p/' + p.id + '/k/' + k.id); } }, el('span', { class: 'merk' }, (k.status === 'groen' ? '✓ ' : '') + k.merk),
      el('span', { class: 'zacht klein' }, (t ? (t.los ? 'zonder plek' : t.naam) + ' · ' : '') + mist + zt, ' ', faseChip(k, true),
        k.bouw ? el('span', { class: 'kz-label nieuw' }, 'later op de bouw toegevoegd') : k.vv ? el('span', { class: 'kz-label vervalt' }, 'vervalt') : aw.length ? el('span', { class: 'kz-label afwijkend', title: aw.map(function (a) { return a.tekst; }).join('\n') }, aw.length === 1 ? '1 afwijking' : aw.length + ' afwijkingen') : null), st(k.status));
  }
  /** Bouwtab 1 Project: het 3D, of de gevels en plattegronden. Alleen kozijnen aanklikken. */
  function bouwOverzicht(z) {
    var p = z.project, res = KP.bereken(z), m = res.model, zz = S.bouwZicht || (m ? '3d' : 'gevels');
    if (zz === '3d' && !m) zz = 'gevels';
    var gev = z.tekeningen.filter(function (t) { return t.gebruik !== 'plattegrond' && (!t.los || z.kozijnen.some(function (k) { return k.tekening === t.id; })); }), plat = z.tekeningen.filter(function (t) { return t.gebruik === 'plattegrond'; });
    var wissel = el('div', { class: 'sub-tabs bouw-zicht', role: 'tablist' }, [['3d', '3D'], ['gevels', 'Gevels (' + gev.length + ')'], ['plattegronden', 'Plattegronden (' + plat.length + ')']].map(function (x) {
      return el('button', { type: 'button', class: 'sub-tab' + (zz === x[0] ? ' actief' : ''), role: 'tab', 'data-zicht': x[0], disabled: x[0] === '3d' && !m, onclick: function () { S.bouwZicht = x[0]; render(true); } }, x[1]);
    }));
    var body;
    if (zz === '3d') {
      var Lk = kaartVan(z, res), Mk = S.mee && S.mee.L && Lk && S.mee.L.tid === Lk.tid ? S.mee : null;   // 1.2.3 (wens 82): Meekijken alleen als de plattegrond op de kaart ligt
      if (S.mee && !Mk) meeStop(true);
      if (Mk) Mk.L = Lk;
      var vak = el('div', { class: 'd3-doek bouw-3d' + (Mk ? ' mee' + (Mk.camera ? ' met-camera' : '') : '') });
      if (Mk && Mk.camera && Mk.stroom) { var vid = el('video', { class: 'mee-video', autoplay: '', muted: '', playsinline: '', 'aria-hidden': 'true' }); vid.muted = true; vid.srcObject = Mk.stroom; vak.appendChild(vid); var sp0 = vid.play && vid.play(); if (sp0 && sp0.catch) sp0.catch(function () { }); }
      var mb = Mk ? meeBalk(m) : null;
      if (mb && mb.laag) vak.appendChild(mb.laag);
      body = Mk ? el('div', { class: 'mee-scherm' }, mb.balk, vak)
        : el('div', null, (function () {   // Meekijken vooraan in de rij met de lagen: het 3D houdt zijn hoogte (wens 57: niets scrolt)
          var sn = d3Snede(m, true), lr = sn && sn.classList && sn.classList.contains('d3-lagen') ? sn : sn && sn.querySelector ? sn.querySelector('.d3-lagen') : null;
          var mk = Lk ? el('button', { class: 'knop hoofd mee-start', type: 'button', 'data-knop': 'meekijken', title: 'Het 3D vanaf jouw plek, in de richting waarin de telefoon wijst', onclick: function () { meeStart(Lk); } }, 'Meekijken') : null;
          if (mk) { if (lr) lr.insertBefore(mk, lr.firstChild); else return el('div', null, mk, sn); }
          return sn;
        })(),
          vak, el('p', { class: 'zacht klein bouw-tip' }, 'Tik een kozijn: ' + vlakNaam() + ' gaat open. Tik een gevel om hem plat te zien. Slepen = draaien, twee vingers = zoomen.'));
      var sleepVan = null;
      setTimeout(function () {
        if (S.d3) S.d3.weg();
        S.d3 = DrieD(vak, z, res, { opKozijn: function (k) { S.terugNaar = { hash: '#/p/' + p.id + '/project', tekst: 'Terug naar 3D' }; ga('#/p/' + p.id + '/k/' + k.id); }, opGevel: Mk ? null : function (t) { ga('#/p/' + p.id + '/t/' + t.id); },
          oogSleep: function (dx, dy, begin) {   // zonder kompas: rondkijken; met kompas alleen bij Richten (de bijsturing)
            var M2 = S.mee; if (!M2) return;
            if (begin) { sleepVan = { corr: M2.corr, kant: M2.handKant }; return; }
            if (!sleepVan || (M2.kompas !== null && !M2.richten)) return;
            M2.corr = window.Geo.hoek180(sleepVan.corr - dx);
            if (M2.kompas === null) M2.handKant = Math.max(-60, Math.min(60, sleepVan.kant + dy));
            meeNu();
          },
          oogZoom: function (f) { var M2 = S.mee; if (!M2) return; M2.fov = Math.max(20, Math.min(100, M2.fov * f)); meeNu(); } });
        if (Mk) S.d3.oog(meeOog());
      }, 0);
    } else {
      if (S.mee) meeStop(true);   // 1.2.3: Meekijken hoort bij het 3D
      var lijst = zz === 'plattegronden' ? plat : gev, zk = {}; Object.keys(z).forEach(function (x) { zk[x] = z[x]; }); zk.tekeningen = lijst;
      body = lijst.length ? overzichtKaarten(zk) : el('div', { class: 'info' }, zz === 'plattegronden' ? 'Geen plattegronden in dit project.' : 'Geen gevels in dit project.');
      if (zz === 'gevels' && lijst.filter(function (t) { return !t.los; }).length > 1)   // 1.2.2 (wens 58): ook op de bouw alle gevels naast elkaar (alleen kijken en aantikken)
        body = el('div', null, el('div', { class: 'knoppenrij' }, el('button', { class: 'knop klein', type: 'button', 'data-knop': 'naast', onclick: function () { S.naastT = null; ga('#/p/' + p.id + '/naast'); } }, 'Alle gevels naast elkaar')), body);
    }
    return el('div', { class: 'bouw-overzicht' }, wissel, body);
  }
  /** Bouwtab 2 Kozijnen: de lijst (wat is ingevuld, wat staat open), een filter per fase, en bovenin Kozijn toevoegen. */
  function bouwKozijnen(z) {
    var p = z.project, f = S.bouwFilter || 'alle', ff = S.bouwFase || '';
    var tel = { alle: 0, open: 0, klaar: 0 }, ft = {};
    z.kozijnen.forEach(function (k) { tel.alle++; if (k.vv || k.status === 'groen') tel.klaar++; else tel.open++; var x = (k.faseNu && k.faseNu.id) || ''; ft[x] = (ft[x] || 0) + 1; });
    var lijst = z.kozijnen.filter(function (k) { return (f === 'alle' || (f === 'open' ? !k.vv && k.status !== 'groen' : k.vv || k.status === 'groen')) && (!ff || ((k.faseNu && k.faseNu.id) || '-') === ff); });
    var filters = el('div', { class: 'knoppenrij bouw-filter' }, [['alle', 'Alle (' + tel.alle + ')'], ['open', 'Open (' + tel.open + ')'], ['klaar', 'Ingevuld (' + tel.klaar + ')']].map(function (x) {
      return el('button', { type: 'button', class: 'knop klein' + (f === x[0] ? ' aan' : ''), 'data-filter': x[0], onclick: function () { S.bouwFilter = x[0]; render(true); } }, x[1]);
    }));
    var fasen = z.fasen || [];
    var faseFilter = fasen.length ? el('div', { class: 'knoppenrij bouw-fasefilter' }, el('span', { class: 'zacht klein' }, 'Alleen fase'),
      el('button', { type: 'button', class: 'knop klein' + (!ff ? ' aan' : ''), 'data-fasefilter': '', onclick: function () { S.bouwFase = ''; render(true); } }, 'alle'),
      fasen.map(function (x) { return el('button', { type: 'button', class: 'knop klein fase-knop' + (ff === x.id ? ' aan' : ''), 'data-fasefilter': x.id, onclick: function () { S.bouwFase = x.id; render(true); } }, el('i', { style: 'background:' + x.kleur }), x.naam + ' (' + (ft[x.id] || 0) + ')'); }),
      ft[''] ? el('button', { type: 'button', class: 'knop klein' + (ff === '-' ? ' aan' : ''), 'data-fasefilter': '-', onclick: function () { S.bouwFase = '-'; render(true); } }, 'geen fase (' + ft[''] + ')') : null) : null;
    // 1.2.1 (B20): een zoekveld op merk (filtert de lijst terwijl je typt, zonder het scherm opnieuw te tekenen); (B22) de stip uitgelegd
    var lijstVak = lijst.length ? el('div', { class: 'kozijnlijst totaal' }, lijst.map(function (k) { return kozijnRij(z, k, { hash: '#/p/' + p.id + '/kozijnen', tekst: 'Terug naar de lijst', lijst: true }); })) : el('div', { class: 'zacht' }, 'Geen kozijnen bij dit filter.');
    var geen = el('div', { class: 'zacht verborgen', 'data-zoek-leeg': '1' }, 'Geen merk gevonden.');
    function zoekNu(q) {
      q = String(q || '').trim().toLowerCase(); S.bouwZoek = q; var n = 0;
      [].forEach.call(lijstVak.querySelectorAll('[data-merk]'), function (b) { var ja = !q || b.getAttribute('data-merk').indexOf(q) >= 0; b.classList.toggle('verborgen', !ja); if (ja) n++; });
      geen.classList.toggle('verborgen', !q || n > 0);
    }
    var zoek = telefoonBouw() ? el('input', { type: 'search', class: 'tw-zoek', 'data-tw': 'zoek-merk', placeholder: 'Zoek op merk, bv. K12', 'aria-label': 'Zoek op merk', inputmode: 'search', autocomplete: 'off', value: S.bouwZoek || '' }) : null;
    if (zoek) { zoek.addEventListener('input', function () { zoekNu(zoek.value); }); if (S.bouwZoek) setTimeout(function () { zoekNu(S.bouwZoek); }, 0); }
    var stipUitleg = telefoonBouw() && fasen.length && z.kozijnen.some(function (k) { return k.faseNu && k.faseNu.kleur; }) ? el('p', { class: 'zacht klein tw-stipuitleg' }, 'Stip = fase: ', fasen.map(function (x) { return el('span', { class: 'tw-stipleg' }, el('i', { class: 'tw-fasestip', style: 'background:' + x.kleur }), x.naam); })) : null;
    return el('div', { class: 'bouw-kozijnen' },
      el('button', { class: 'knop goud groot breed-knop', type: 'button', 'data-knop': 'toevoegen', onclick: function () { ga('#/p/' + p.id + '/toevoegen'); } }, '+ Kozijn toevoegen'),
      zoek, filters, faseFilter && telefoonBouw() ? el('details', { class: 'tw-meer' }, el('summary', null, 'Filter op fase'), faseFilter) : faseFilter, stipUitleg,
      lijstVak, geen);
  }
  /** Bouwtab 3 Dag afronden: algemene opmerkingen en foto's van vandaag, wat nog openstaat, Opslaan en afronden. */
  function bouwDag(z) {
    var p = z.project, lop = (z.opnames || []).filter(function (o) { return o.id === z.lopend; })[0] || null;
    var open = z.kozijnen.filter(function (k) { return !k.vv && k.status !== 'groen'; }), nieuw = z.kozijnen.filter(function (k) { return k.bouw; });
    var opm = el('textarea', { maxlength: 1000, placeholder: 'Bv. steiger staat er tot vrijdag, sleutel bij de buren', 'aria-label': 'Algemene opmerking' });
    var opmLijst = el('div', { class: 'opmlijst' }, (lop ? lop.opm : []).map(function (m) { return el('div', { class: 'opm' }, m.tekst, el('div', { class: 'wie' }, tijd(m.tijd))); }));
    var fotoRaster = el('div', { class: 'fotos dag-fotos' }, (lop ? lop.fotos : []).map(function (f) {
      var img = el('img', { alt: 'algemene foto', loading: 'lazy' }), tn = z.tekeningen.filter(function (t) { return t.id === f.tekening; })[0];
      haalUrl(f.bestand).then(function (u) { img.src = u; }, function () { img.alt = 'foto staat niet op dit toestel'; });
      return el('div', { class: 'foto' }, img, el('div', { class: 'onder' }, tn ? el('b', null, tn.naam) : null, f.notitie ? (tn ? ' · ' : '') + f.notitie : ''),
        el('button', { class: 'knop klein gevaar foto-weg', type: 'button', 'aria-label': 'Foto weghalen', onclick: function () { bevestig('Foto weghalen', 'Deze algemene foto weghalen?', 'Weghalen').then(function (ja) { if (ja) doe('/api/opname/foto', { id: p.id, fid: f.id, weg: true }).then(function () { return laadProject(p.id); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); }); }); } }, '×'));
    }));
    var fotoBlok = el('div', { class: 'blok dag-fotoblok' }, el('h2', null, 'Algemene foto\'s', el('span', { class: 'zacht' }, 'niet bij een kozijn, bv. van een gevel')),
      el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop goud groot', type: 'button', 'data-knop': 'dagfoto-maken', onclick: function () { dagFotoKiezen(z, true); } }, 'Foto maken'),
        el('button', { class: 'knop groot', type: 'button', 'data-knop': 'dagfoto-kiezen', onclick: function () { dagFotoKiezen(z, false); } }, 'Uit de galerij')),
      telefoonBouw() ? null : el('p', { class: 'zacht klein' }, 'Of sleep foto\'s hierheen.'), fotoRaster);   // 1.2.1 (B16): slepen heeft op een telefoon geen zin
    sleepVak(fotoBlok, function (files) { dagFotos(z, files); });
    if (telefoonBouw()) {   // 1.2 (wens 56): op de telefoon: opmerking en foto's van vandaag, wat nog open is (tik = de lijst), een knop Afronden en delen; Rapport en Export horen bij kantoor
      return el('div', { class: 'bouw-dag tw-dag' },
        el('button', { class: 'knop groot breed-knop tw-open', type: 'button', 'data-knop': 'naar-open', 'data-open': String(open.length), onclick: function () { S.bouwFilter = 'open'; ga('#/p/' + p.id + '/kozijnen'); } },
          open.length ? 'Nog ' + open.length + (open.length === 1 ? ' kozijn' : ' kozijnen') + ' open ›' : 'Alle kozijnen zijn compleet (of vervallen)'),
        afrondBlok(),   // 1.2.1 (B16): de knop bovenaan, nooit onder de tabs
        el('div', { class: 'blok' }, el('h2', null, 'Opmerking van vandaag'), opmLijst, opm, el('div', { class: 'ruimte' }),
          el('button', { class: 'knop hoofd', type: 'button', 'data-knop': 'dagopm', onclick: function () {
            var tx = opm.value.trim();
            if (!tx) { toast('Typ eerst een opmerking.'); return; }
            doe('/api/opname/opm', { id: p.id, tekst: tx }, 'Opmerking bewaard.').then(function () { return laadProject(p.id); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
          } }, 'Opmerking toevoegen')),
        fotoBlok);
    }
    function afrondBlok() {
      return el('div', { class: 'blok dag-afronden' },
          el('button', { class: 'knop goud groot breed-knop', type: 'button', 'data-knop': 'afronden', onclick: function () { dagAfronden(p); } }, 'Afronden en delen'),
          el('p', { class: 'klein' }, 'Legt de opname van vandaag vast; daarna stuur je het projectbestand naar kantoor.'),
          el('details', { class: 'tw-meer' }, el('summary', null, 'Meer uitleg'),
            el('p', { class: 'klein' }, 'Afronden legt de opname van deze dag vast. Daarna verandert hij niet meer, door niemand.' + (nieuw.length ? ' Later op de bouw toegevoegd: ' + nieuw.map(function (k) { return k.merk; }).join(', ') + '.' : '')),
            el('p', { class: 'klein' }, 'Deze site heeft geen server en geen account: er gaat niets vanzelf naar kantoor. Na het afronden stuur je het projectbestand met Project delen (WhatsApp, mail of OneDrive); kantoor leest het in. Delen kan ook tussendoor met de knop bovenin.')));
    }
    return el('div', { class: 'bouw-dag' },
      el('div', { class: 'blok' }, el('h2', null, 'Algemene opmerkingen', el('span', { class: 'zacht' }, 'van vandaag')), opmLijst, opm, el('div', { class: 'ruimte' }),
        el('button', { class: 'knop hoofd', type: 'button', 'data-knop': 'dagopm', onclick: function () {
          var tx = opm.value.trim();
          if (!tx) { toast('Typ eerst een opmerking.'); return; }
          doe('/api/opname/opm', { id: p.id, tekst: tx }, 'Opmerking bewaard.').then(function () { return laadProject(p.id); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
        } }, 'Opmerking toevoegen')),
      fotoBlok,
      el('div', { class: 'blok' }, el('h2', null, 'Wat nog openstaat'),
        el('p', { 'data-open': String(open.length) }, open.length ? open.length + (open.length === 1 ? ' kozijn is' : ' kozijnen zijn') + ' nog niet compleet: ' + open.slice(0, 12).map(function (k) { return k.merk; }).join(', ') + (open.length > 12 ? ' en nog ' + (open.length - 12) : '') + '.' : 'Alle kozijnen zijn compleet (of vervallen).'),
        nieuw.length ? el('p', { class: 'zacht klein' }, nieuw.length + ' later op de bouw toegevoegd: ' + nieuw.map(function (k) { return k.merk; }).join(', ') + '.') : null),
      el('div', { class: 'blok dag-afronden' },
        el('button', { class: 'knop goud groot breed-knop', type: 'button', 'data-knop': 'afronden', onclick: function () { dagAfronden(p); } }, 'Opslaan en afronden'),
        el('p', { class: 'klein' }, 'Klaar voor vandaag legt de opname van deze dag vast. Daarna verandert hij niet meer, door niemand.'),
        el('div', { class: 'info klein eerlijk' }, el('b', null, 'Naar kantoor: '), 'deze site heeft geen server en geen account. Er gaat dus niets vanzelf naar kantoor. Na het afronden stuur je het projectbestand met Project delen (WhatsApp, mail of OneDrive); kantoor leest het in en ziet de opname dan in de tab Opname.'),
        el('div', { class: 'knoppenrij' },
          el('button', { class: 'knop', type: 'button', 'data-knop': 'rapport', onclick: function () { ga('#/p/' + p.id + '/rapport'); } }, 'Rapport'),
          el('button', { class: 'knop', type: 'button', 'data-knop': 'export', onclick: function () { exportDialoog(p); } }, 'Export opmeting'),
          el('button', { class: 'knop hoofd', type: 'button', 'data-knop': 'delen-dag', onclick: function () { delen(p.id); } }, 'Project delen'))));
  }
  function dagFotoKiezen(z, camera) {
    var inp = el('input', { type: 'file', accept: 'image/*', style: 'display:none', 'data-dagfoto': '1' });
    if (camera) inp.setAttribute('capture', 'environment'); else inp.multiple = true;
    document.body.appendChild(inp);
    inp.addEventListener('change', function () { var files = [].slice.call(inp.files || []); if (inp.parentNode) inp.parentNode.removeChild(inp); if (files.length) dagFotos(z, files); });
    inp.click();
  }
  /** Algemene foto's: verkleinen, een korte tekst en naar keuze de gevel, dan bij de opname van vandaag. */
  function dagFotos(z, files) {
    var p = z.project;
    files = files.filter(function (f) { return /^image\//.test(f.type || '') || /\.(jpe?g|png)$/i.test(f.name || ''); });
    if (!files.length) { toast('Alleen foto\'s (JPG of PNG).', 'fout'); return; }
    Promise.all(files.slice(0, 20).map(verklein)).then(function (blobs) {
      var url = URL.createObjectURL(blobs[0]);
      var notitie = el('input', { type: 'text', maxlength: 300, placeholder: 'korte tekst (mag leeg)', 'aria-label': 'Tekst bij de foto' });
      var tek = el('select', { 'aria-label': 'Bij welke gevel' }, el('option', { value: '' }, 'geen gevel'), z.tekeningen.filter(function (t) { return !t.los; }).map(function (t) { return el('option', { value: t.id }, t.naam); }));
      return dialoog(blobs.length > 1 ? blobs.length + ' algemene foto\'s' : 'Algemene foto', [el('img', { class: 'groot', src: url, alt: 'voorbeeld' }),
        el('label', { class: 'veld' }, el('span', null, 'Tekst'), notitie), el('label', { class: 'veld' }, el('span', null, 'Hoort bij (mag leeg)'), tek)],
        [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Opslaan', klasse: 'hoofd goud', actie: function () {
          var keten = Promise.resolve();
          blobs.forEach(function (b) { keten = keten.then(function () { return Lokaal.bewaarBlob(b, 'jpg'); }).then(function (naam) { return api('POST', '/api/opname/foto', { id: p.id, bestand: naam, notitie: notitie.value.trim(), tekening: tek.value }); }); });
          return keten.then(function () { return true; });
        } }]).then(function (ok) { URL.revokeObjectURL(url); if (ok) { toast('Bewaard bij de opname van vandaag.', 'ok'); return laadProject(p.id).then(function () { render(true); }); } });
    }).catch(function (e) { toast(e.message, 'fout'); });
  }
  /** Opslaan en afronden (= Klaar voor vandaag): wat nog mist, een bevestiging, dan de vaste opname met de datum; daarna Project delen. */
  function dagAfronden(p) {
    eerstOpslaan().then(function () {
      var z = zicht(), kz = z.kozijnen, vv = kz.filter(function (k) { return k.vv; }), nieuw = kz.filter(function (k) { return k.bouw; });
      var open = kz.filter(function (k) { return !k.vv && k.status !== 'groen'; }), nk = kz.length - vv.length - open.length;
      var inh = [el('p', null, nk + ' van de ' + (kz.length - vv.length) + ' kozijnen ' + (nk === 1 ? 'is' : 'zijn') + ' compleet' + (nieuw.length ? ', ' + nieuw.length + ' nieuw op de bouw' : '') + (vv.length ? ', ' + vv.length + ' vervalt' : '') + '.')];
      function regel(k) { return el('div', null, k.merk + ': ' + (k.status === 'rood' ? 'nog niets ingevuld' : 'mist ' + (k.ontbreekt.length > 3 ? k.ontbreekt.slice(0, 3).join(', ') + ' + ' + (k.ontbreekt.length - 3) : k.ontbreekt.join(', ')))); }
      if (open.length > 6) {   // 1.2.1 (B7): bij veel open kozijnen kort, met de lijst uitklapbaar (Toch afronden blijft in beeld)
        var niets = open.filter(function (k) { return k.status === 'rood'; }).length, deels = open.length - niets;
        inh.push(el('div', { class: 'let afronden-mist', 'data-open': String(open.length) }, el('b', null, 'Nog niet compleet (' + open.length + ')'),
          el('div', null, [niets ? niets + ' nog niet ingevuld' : '', deels ? deels + ' deels ingevuld' : ''].filter(function (x) { return x; }).join(' · ')),
          el('details', { class: 'afronden-lijst' }, el('summary', null, 'Lijst bekijken'), el('div', { class: 'afronden-lijst-in' }, open.map(regel)))));
      } else if (open.length) inh.push(el('div', { class: 'let afronden-mist', 'data-open': String(open.length) }, el('b', null, 'Nog niet compleet (' + open.length + ')'), open.map(regel)));
      inh.push(el('p', { class: 'zacht' }, 'Klaar voor vandaag maakt van deze dag een vaste opname met de datum van vandaag. Die verandert daarna niet meer. Morgen ga je verder op deze dag, of begin je kaal.'));
      return dialoog('Klaar voor vandaag', inh, [{ tekst: 'Annuleren', waarde: null }, { tekst: open.length ? 'Toch afronden' : 'Afronden', klasse: 'hoofd', actie: function () { return doe('/api/opname/klaar', { id: p.id }).then(function () { return 'ok'; }); } }]);
    }).then(function (w) {
      if (w !== 'ok') return;
      return laadStand().then(function () { return laadProject(p.id); }).then(function () {
        render(true);
        return dialoog('Vastgelegd', [el('p', null, 'De opname van vandaag is vast en het project staat op Ingemeten.'),
          el('p', { class: 'zacht' }, 'Stuur het projectbestand naar kantoor met Project delen: er gaat niets vanzelf (geen server).' + (telefoonBouw() ? '' : ' Het rapport en het exportbestand kun je ook hier maken.'))],
          telefoonBouw() ? [{ tekst: 'Later', waarde: null }, { tekst: 'Project delen', klasse: 'hoofd', waarde: 'delen' }]   // 1.2 (V130): op de telefoon geen Rapport en Export
            : [{ tekst: 'Rapport', waarde: 'rapport' }, { tekst: 'Export opmeting', waarde: 'export' }, { tekst: 'Project delen', klasse: 'hoofd', waarde: 'delen' }]).then(function (x) {
            if (x === 'rapport') ga('#/p/' + p.id + '/rapport');
            if (x === 'export') exportDialoog(zicht().project);
            if (x === 'delen') setTimeout(function () { delen(p.id); }, 30);   // 1.2.1 (B7): pas als dit venster echt dicht is (dan komt de naamvraag zeker in beeld)
          });
      });
    }).catch(function (e) { toast(e.message, 'fout'); });
  }

  // ---- Kozijn toevoegen op de bouw: 1 de vorm, 2 vakvulling en maten (het invulblad), 3 naar keuze een plek (plattegrond, gevel, 3D) of overslaan
  function toevoegScherm() {
    var z = zicht(), p = z.project;
    if (isKantoor() || (p.fase || 'voorbereiding') === 'voorbereiding') return [kop('Kozijn toevoegen', p.werknummer, '#/p/' + p.id), el('div', { class: 'inhoud' }, el('div', { class: 'let' }, 'Kozijn toevoegen doet de bouw, na de vrijgave.'))];
    var k0 = S.nieuwVorm || { vorm: 'rechthoek', ts: 0, to: 0 };
    S.nieuwVorm = k0;
    function keus(veld, waarden, tekst) {
      return el('div', { class: 'toevoeg-keus' }, el('div', { class: 'zacht klein' }, tekst), el('div', { class: 'knoppenrij' }, waarden.map(function (x) {
        return el('button', { type: 'button', class: 'knop groot' + (k0[veld] === x[0] ? ' aan' : ''), 'data-nieuw': veld + '-' + x[0], 'aria-pressed': k0[veld] === x[0] ? 'true' : 'false', onclick: function () { k0[veld] = x[0]; render(true); } }, x[1]);
      })));
    }
    // een klein plaatje van de vorm
    var sv = svg('svg', { viewBox: '0 0 120 150', class: 'toevoeg-voorbeeld', 'aria-hidden': 'true' }), d = 'stroke:#3b3326;stroke-width:3;fill:#eef3f8';
    if (k0.vorm === 'rond') sv.appendChild(svg('ellipse', { cx: 60, cy: 80, rx: 50, ry: 50, style: d }));
    else if (k0.vorm === 'boog') sv.appendChild(svg('path', { d: 'M10 145 L10 45 Q60 -5 110 45 L110 145 Z', style: d }));
    else sv.appendChild(svg('rect', { x: 10, y: 10, width: 100, height: 135, style: d }));
    if (k0.vorm !== 'rond') {
      for (var i = 1; i <= k0.ts; i++) sv.appendChild(svg('line', { x1: 10 + 100 * i / (k0.ts + 1), y1: k0.vorm === 'boog' ? 40 : 10, x2: 10 + 100 * i / (k0.ts + 1), y2: 145, style: 'stroke:#3b3326;stroke-width:3' }));
      if (k0.to) sv.appendChild(svg('line', { x1: 10, y1: 55, x2: 110, y2: 55, style: 'stroke:#3b3326;stroke-width:3' }));
    }
    return [kop('Kozijn toevoegen', p.werknummer, '#/p/' + p.id + '/kozijnen'), el('div', { class: 'inhoud toevoeg-scherm' },
      el('div', { class: 'stappen' }, el('span', { class: 'aan' }, '1 Vorm'), el('span', null, '2 Vulling en maten'), el('span', null, '3 Plek')),
      el('h1', null, 'Kozijn toevoegen'), el('p', { class: 'zacht' }, 'Voor een kozijn dat kantoor niet had voorbereid. Het krijgt het volgende vrije merk en een andere kleur (later op de bouw toegevoegd).'),
      el('div', { class: 'toevoeg-raster' }, sv, el('div', null,
        keus('vorm', [['rechthoek', 'Rechthoek'], ['boog', 'Boog bovenop'], ['rond', 'Rond']], 'Vorm'),
        k0.vorm === 'rond' ? null : keus('ts', [[0, 'geen'], [1, '1'], [2, '2'], [3, '3']], 'Tussenstijlen (TS)'),
        k0.vorm === 'rond' ? null : keus('to', [[0, 'geen'], [1, '1']], 'Tussendorpel (TD)'))),
      el('p', { class: 'zacht klein' }, 'De vorm pas je straks nog aan in ' + vlakNaam() + ' (tab Vorm): Stretch, boog binnen de hoogte, extra TS of TD.'),
      el('div', { class: 'knoppenrij' }, el('button', { class: 'knop', type: 'button', onclick: function () { ga('#/p/' + p.id + '/kozijnen'); } }, 'Annuleren'),
        el('button', { class: 'knop goud groot', type: 'button', 'data-knop': 'toevoeg-volgende', onclick: function () { kozijnToevoegen(z, k0); } }, 'Volgende: vulling en maten')))];
  }
  function kozijnToevoegen(z, k0) {
    var p = z.project, losId;
    eerstOpslaan().then(function () { return doe('/api/lostekening', { id: p.id }); }).then(function (j) {
      losId = j.uit.id;
      return laadProject(p.id);
    }).then(function () {
      var z2 = zicht(), n = z2.kozijnen.filter(function (k) { return k.tekening === losId; }).length, x = 500 + (n % 8) * 2900, y = 900, geo;
      if (k0.vorm === 'rond') geo = { soort: 'ellips', c: [x + 600, y + 1600], rx: 600, ry: 600 };
      else geo = { soort: 'hoeken', hoeken: [[x, y], [x + 1200, y], [x + 1200, y + 2400], [x, y + 2400]], bogen: k0.vorm === 'boog' ? { 0: 400 } : {} };
      return doe('/api/k/kozijn', { tekening: losId, geo: geo });
    }).then(function (j) {
      var kid = j.uit.id, merk = j.uit.merk, i;
      if (k0.vorm === 'boog') zetInWachtrij({ soort: 'onderdeel', kozijn: kid, oid: nieuwId(), onderdeel: 'Ronding/boog', positie: '', vanaf: '', opm: '', tek: true, basis: 0 });
      if (k0.vorm !== 'rond') {
        for (i = 1; i <= k0.ts; i++) zetInWachtrij({ soort: 'onderdeel', kozijn: kid, oid: nieuwId(), onderdeel: 'TS', positie: '', vanaf: 'links', opm: '', f: Math.round(10000 * i / (k0.ts + 1)) / 10000, begin: '', eind: '', tek: true, basis: 0 });
        if (k0.to) zetInWachtrij({ soort: 'onderdeel', kozijn: kid, oid: nieuwId(), onderdeel: 'TO', positie: '', vanaf: 'onder', opm: '', f: 0.75, begin: '', eind: '', tek: true, basis: 0 });
      }
      S.toevoegen = { kid: kid }; S.nieuwVorm = null; S.kzTab = 'maat';
      S.terugNaar = { hash: '#/p/' + p.id + '/kozijnen', tekst: 'Terug naar de lijst', lijst: true };
      toast('Kozijn ' + merk + ' toegevoegd (later op de bouw). Vul de vakvulling en de maten in.', 'ok');
      return synchroniseer(true).then(function () { ga('#/p/' + p.id + '/k/' + kid); });
    }).catch(function (e) { toast(e.message, 'fout'); });
  }
  /** Een geo naar een andere tekening: zelfde vorm, midden op c, breedte en hoogte in tekeningeenheden. */
  function geoNaar(g, c, w, h) {
    var R = V.romp(g), fx = w / ((R[2] - R[0]) || 1), fy = h / ((R[3] - R[1]) || 1), mx = (R[0] + R[2]) / 2, my = (R[1] + R[3]) / 2;
    if (g.soort === 'ellips') return { soort: 'ellips', c: [c[0], c[1]], rx: g.rx * fx, ry: g.ry * fy };
    var b = {}; Object.keys(g.bogen || {}).forEach(function (i) { b[i] = Number(g.bogen[i]) * fy; });
    return { soort: 'hoeken', hoeken: g.hoeken.map(function (q) { return [c[0] + (q[0] - mx) * fx, c[1] + (q[1] - my) * fy]; }), bogen: b };
  }
  /** De maat van het kozijn in mm: gemeten, anders uit de vorm (op de tekening zonder plek is 1 eenheid 1 mm). */
  function maatMm(k, t) {
    var m = O.gemeten(k), R = V.romp(V.geoVan(k)), s = t && t.schaal;
    return [m.b || Math.round((R[2] - R[0]) * (s ? s.x : 1)), m.h || Math.round((R[3] - R[1]) * (s ? s.y : 1))];
  }
  function plekScherm(kid) {
    var z = zicht(), p = z.project, k = z.kozijnen.filter(function (x) { return x.id === kid; })[0];
    if (!k) return [kop('Plek', p.werknummer, '#/p/' + p.id), el('div', { class: 'inhoud' }, el('div', { class: 'fout-tekst' }, 'Dit kozijn bestaat niet (meer).'))];
    var tk = z.tekeningen.filter(function (t) { return t.id === k.tekening; })[0];
    var pk = S.plekKeuze && S.plekKeuze.kid === kid ? S.plekKeuze : (S.plekKeuze = { kid: kid, soort: null, tid: null, staand: false });
    var res = KP.bereken(z), m = res.model;
    var soorten = el('div', { class: 'knoppenrij plek-soort' }, [['gevel', 'Gevel'], ['plattegrond', 'Plattegrond'], ['3d', '3D']].map(function (x) {
      return el('button', { type: 'button', class: 'knop groot' + (pk.soort === x[0] ? ' aan' : ''), 'data-plek': x[0], disabled: x[0] === '3d' && !m, onclick: function () { pk.soort = x[0]; pk.tid = null; render(true); } }, x[1]);
    }), el('button', { type: 'button', class: 'knop groot', 'data-plek': 'overslaan', onclick: function () { S.toevoegen = null; S.plekKeuze = null; toast('Kozijn ' + k.merk + ' staat in de lijst, zonder plek.', 'ok'); ga('#/p/' + p.id + '/kozijnen'); } }, 'Overslaan'));
    var body = null;
    if (pk.soort === 'gevel' || pk.soort === 'plattegrond') {
      var lijst = z.tekeningen.filter(function (t) { return !t.los && (pk.soort === 'plattegrond' ? t.gebruik === 'plattegrond' : t.gebruik !== 'plattegrond'); });
      if (!pk.tid) body = lijst.length ? el('div', { class: 'knoppenrij plek-tekeningen' }, lijst.map(function (t) { return el('button', { type: 'button', class: 'knop groot', 'data-plek-tek': t.id, onclick: function () { pk.tid = t.id; pk.c = null; render(true); } }, t.naam); }))
        : el('div', { class: 'info' }, pk.soort === 'plattegrond' ? 'Geen plattegrond in dit project.' : 'Geen gevel in dit project.');
      else {
        var t = z.tekeningen.filter(function (x) { return x.id === pk.tid; })[0], vak = el('div', { class: 'plek-doek' });
        // 1.2.1 (B16): Opslaan boven de tekening, zodat hij op de telefoon niet onder de rand valt
        body = el('div', null, el('p', { class: 'zacht klein' }, 'Tik waar het kozijn zit, of sleep het gouden kozijn op zijn plek. Dan Opslaan.'),
          el('div', { class: 'knoppenrij plek-knoppen' }, el('button', { type: 'button', class: 'knop', onclick: function () { pk.tid = null; render(true); } }, 'Andere ' + (pk.soort === 'plattegrond' ? 'plattegrond' : 'gevel')),
            pk.soort === 'plattegrond' ? el('button', { type: 'button', class: 'knop', 'data-knop': 'plek-draai', onclick: function () { pk.staand = !pk.staand; render(true); } }, pk.staand ? 'Liggend' : 'Staand') : null,
            el('button', { type: 'button', class: 'knop goud groot', 'data-knop': 'plek-opslaan', onclick: function () { plekOpslaan(p, k, t, S.plekDoek ? S.plekDoek.geo() : null); } }, 'Opslaan')), vak);
        setTimeout(function () { if (S.plekDoek) S.plekDoek.weg(); S.plekDoek = PlekDoek(vak, z, t, k, tk, pk); }, 0);
      }
    } else if (pk.soort === '3d') {
      var v3 = el('div', { class: 'd3-doek bouw-3d' });
      body = el('div', null, el('p', { class: 'zacht klein' }, 'Draai het model en tik op de gevel waar het kozijn zit: dat punt wordt de plek (als referentie). Daarna kun je het nog verschuiven.'), v3);
      setTimeout(function () { if (S.d3) S.d3.weg(); S.d3 = DrieD(v3, z, res, { opPunt: function (gp) {
        var mm = maatMm(k, tk), s = gp.t.schaal, w = s ? mm[0] / s.x : gp.t.w * 0.08, h = s ? mm[1] / s.y : w * mm[1] / mm[0];
        var geo = geoNaar(V.geoVan(k), [gp.u, gp.v - h / 2], w, h);
        doe('/api/kozijnplek', { id: k.id, tekening: gp.t.id, geo: geo }).then(function () {
          toast('Kozijn ' + k.merk + ' staat op ' + gp.t.naam + ' (punt ' + gp.xyz.map(function (x) { return getal(x); }).join(', ') + ' mm).', 'ok');
          pk.soort = 'gevel'; pk.tid = gp.t.id; pk.c = null;
          return laadProject(p.id);
        }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
      } }); }, 0);
    }
    return [kop('Plek van ' + k.merk, p.werknummer, '#/p/' + p.id + '/k/' + k.id), el('div', { class: 'inhoud plek-scherm' },
      el('div', { class: 'stappen' }, el('span', null, '1 Vorm'), el('span', null, '2 Vulling en maten'), el('span', { class: 'aan' }, '3 Plek')),
      el('h1', null, 'Plek van ' + k.merk), el('p', { class: 'zacht' }, 'Naar keuze: koppel het kozijn aan een plek via een gevel, een plattegrond of het 3D. Overslaan kan: dan staat het in de lijst zonder plek.' + (tk && !tk.los ? ' Nu: op ' + tk.naam + '.' : '')),
      soorten, body)];
  }
  function plekOpslaan(p, k, t, geo) {
    if (!geo) { toast('Tik eerst waar het kozijn zit.'); return; }
    doe('/api/kozijnplek', { id: k.id, tekening: t.id, geo: geo.geo, aanzicht: geo.aanzicht }).then(function () {
      toast('Kozijn ' + k.merk + ' staat op ' + t.naam + '.', 'ok');
      S.toevoegen = null; S.plekKeuze = null; S.laatst = k.id;
      return laadProject(p.id);
    }).then(function () { ga('#/p/' + p.id + '/t/' + t.id); }, function (e) { toast(e.message, 'fout'); });
  }
  /** De tekening om een nieuw kozijn op zijn plek te zetten: tikken = het midden daar, het gouden kozijn slepen = verschuiven. */
  function PlekDoek(houder, z, t, k, tk, pk) {
    var cv = el('canvas', { 'aria-label': 'Tekening: tik waar het kozijn zit' }), ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, W = 0, H = 0, s = 1, ox = 0, oy = 0, KY = V.ky(t), bg = null, vec = null, weg = false;
    houder.appendChild(cv);
    var plat = t.gebruik === 'plattegrond', mm = maatMm(k, tk), sch = t.schaal, bw, bh;
    if (plat) { var dm = 150; bw = sch ? (pk.staand ? dm / sch.x : mm[0] / sch.x) : (pk.staand ? t.w * 0.012 : t.w * 0.08); bh = sch ? (pk.staand ? mm[0] / sch.y : dm / sch.y) : (pk.staand ? t.w * 0.08 : t.w * 0.012); }
    else { bw = sch ? mm[0] / sch.x : t.w * 0.08; bh = sch ? mm[1] / sch.y : bw * mm[1] / mm[0]; }
    if (!pk.c) { var R0 = k.tekening === t.id ? V.romp(V.geoVan(k)) : null; pk.c = R0 ? [(R0[0] + R0[2]) / 2, (R0[1] + R0[3]) / 2] : [t.w / 2, t.h / 2]; }
    function geo() {
      if (plat) return { geo: { soort: 'hoeken', hoeken: [[pk.c[0] - bw / 2, pk.c[1] - bh / 2], [pk.c[0] + bw / 2, pk.c[1] - bh / 2], [pk.c[0] + bw / 2, pk.c[1] + bh / 2], [pk.c[0] - bw / 2, pk.c[1] + bh / 2]], bogen: {} }, aanzicht: { hoeken: V.omtrek(V.geoVan(k)) } };
      return { geo: geoNaar(V.geoVan(k), pk.c, bw, bh) };
    }
    function maat() { var r = houder.getBoundingClientRect(); W = Math.max(50, r.width); H = Math.max(50, r.height); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); s = Math.min((W - 16) / t.w, (H - 16) / (t.h * KY)); ox = (W - t.w * s) / 2; oy = (H - t.h * KY * s) / 2; }
    function teken() {
      if (weg) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = cssKleur('--doek', '#ecebe8'); ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.setTransform(dpr * s, 0, 0, dpr * s * KY, dpr * ox, dpr * oy);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, t.w, t.h);
      ctx.globalAlpha = ondergrond(t.id); if (bg) ctx.drawImage(bg, 0, 0, t.w, t.h); if (vec) tekenVector(ctx, vec, s, true); ctx.globalAlpha = 1;
      z.kozijnen.forEach(function (x) { if (x.tekening !== t.id || x.id === k.id) return; var pts = x.pts; ctx.beginPath(); pts.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.lineWidth = 1.5 / s; ctx.strokeStyle = KLEUR[x.status]; ctx.stroke(); });
      var g = V.omtrek(geo().geo);
      ctx.beginPath(); g.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath();
      ctx.fillStyle = 'rgba(212,160,23,.35)'; ctx.fill(); ctx.lineWidth = 3 / s; ctx.strokeStyle = '#d4a017'; ctx.stroke();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.font = '700 13px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var q = [ox + pk.c[0] * s, oy + pk.c[1] * s * KY], w = ctx.measureText(k.merk).width + 10; ctx.fillStyle = '#1f5fa8'; ctx.fillRect(q[0] - w / 2, q[1] - 10, w, 20); ctx.fillStyle = '#fff'; ctx.fillText(k.merk, q[0], q[1] + 1);
    }
    function tekPunt(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / (s * KY)]; }
    var neer = null;
    cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture && cv.setPointerCapture(e.pointerId); var q = tekPunt(e); neer = { q: q, c: pk.c.slice() }; });
    cv.addEventListener('pointermove', function (e) { if (!neer) return; var q = tekPunt(e); pk.c = [neer.c[0] + q[0] - neer.q[0], neer.c[1] + q[1] - neer.q[1]]; teken(); });
    cv.addEventListener('pointerup', function (e) { if (!neer) return; var q = tekPunt(e), was = neer; neer = null; if (Math.hypot((q[0] - was.q[0]) * s, (q[1] - was.q[1]) * s * KY) < 6) pk.c = q; pk.c = [Math.max(0, Math.min(t.w, pk.c[0])), Math.max(0, Math.min(t.h, pk.c[1]))]; teken(); });
    function grootte() { maat(); teken(); }
    window.addEventListener('resize', grootte);
    maat(); teken();
    var bb0 = tekBeeld(t, function (x) { if (weg || x.fout) return; bg = x.img || null; vec = x.vec || null; teken(); });   // 1.2.2: gedeelde voorraad
    if (bb0) { bg = bb0.img || null; vec = bb0.vec || null; teken(); }
    return { geo: geo, scherm: function (q) { var r = cv.getBoundingClientRect(); return [r.left + ox + q[0] * s, r.top + oy + q[1] * s * KY]; }, weg: function () { weg = true; window.removeEventListener('resize', grootte); } };
  }

  // ---- tab 3: Opname (1.0): per opnamedag wat er van de bouw terugkomt. Een vaste opname is alleen te lezen, door niemand te wijzigen.
  function alleKozijnen(z) {
    if (!z.kozijnen.length) return el('div', { class: 'zacht' }, 'Nog geen kozijnen.');
    return el('div', { class: 'kozijnlijst totaal' }, z.kozijnen.map(function (k) { return kozijnRij(z, k, null); }));
  }
  var OPN_KLEUR = { ingemeten: '#2e7d4f', deels: '#e07b00', niets: '#c62828', afwijkend: '#c2185b', nieuw: '#1f5fa8', vervalt: '#8a8a8a' };
  /** Een opname ophalen (een vaste blijft in het geheugen: hij verandert niet meer). */
  function opnameLaden(pid, oid) {
    S.opnData = S.opnData || {};
    var c = S.opnData[oid];
    if (c && c.vast) return Promise.resolve(c);
    return api('GET', '/api/opname/' + encodeURIComponent(pid) + '/' + encodeURIComponent(oid)).then(function (r) { S.opnData[oid] = r; return r; });
  }
  /** De kozijnen van een opname zoals de schermen ze zien (alleen lezen), met wat er die dag gebeurde: de categorie, de afwijkingen,
      en wat anders is dan de opname waar hij op verder ging. */
  function opnameZicht(z, r, vorige) {
    var tk = {}; z.tekeningen.forEach(function (t) { tk[t.id] = t; });
    var vk = {}; ((vorige && vorige.kozijnen) || []).forEach(function (s) { vk[s.id] = s; });
    var mm = S.proj ? S.proj.afwijkingMm : O.STANDAARD_MM;
    return r.kozijnen.map(function (s) {
      var k = OPN.zicht(s), t = tk[k.tekening] || null;
      k.maten = matenVan(k); k.status = statusVan(k); k.ontbreekt = ontbreekt(k); k.reken = reken(k); k.ky = t ? V.ky(t) : 1; k.plat = !!(t && t.gebruik === 'plattegrond');
      k.wat = OPN.kozijnInOpname(k, t, vk[s.id] ? OPN.zicht(vk[s.id]) : null, compleetLijst(), mm);
      if (vorige && !vk[s.id] && k.bouw) k.wat.erbij = true;
      k.cat = OPN.categorie(k.wat);
      return k;
    }).sort(function (a, b) { return M.merkVolgorde(a.merk, b.merk); });
  }
  /** Een gevel uit een opname: de kozijnen in de kleur van wat er gebeurde (ingemeten, deels, niets, afwijkend, nieuw, vervalt). */
  function opnameDuim(t, kz, B, Hh, opKlik) {
    var c = el('canvas', { class: 'duim', width: B, height: Hh }), hits = [];
    function tek(achter) {
      var ctx = c.getContext('2d'), ky = V.ky(t);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, B, Hh);
      var s = Math.min((B - 20) / t.w, (Hh - 20) / (t.h * ky)), ox = (B - t.w * s) / 2, oy = (Hh - t.h * ky * s) / 2;
      ctx.setTransform(s, 0, 0, s * ky, ox, oy); ctx.globalAlpha = ondergrond(t.id); achter(ctx, s); ctx.globalAlpha = 1;
      kz.forEach(function (k) {
        var pts = k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(V.geoVan(k)), kl = OPN_KLEUR[k.cat] || '#333';
        ctx.beginPath(); pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath();
        ctx.setLineDash(k.cat === 'vervalt' ? [6 / s, 4 / s] : []); ctx.globalAlpha = 0.2; ctx.fillStyle = kl; ctx.fill(); ctx.globalAlpha = 1;
        ctx.lineWidth = (k.cat === 'afwijkend' || k.cat === 'nieuw' ? 3.5 : 2.2) / s; ctx.strokeStyle = kl; ctx.stroke(); ctx.setLineDash([]);
        var r = kader(pts); hits.push({ k: k, r: [ox + r[0] * s, oy + r[1] * s * ky, ox + r[2] * s, oy + r[3] * s * ky] });
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.font = '600 11px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (hits.length <= 60) hits.forEach(function (h) {
        var ms = merkStijl(h.k, false), x = (h.r[0] + h.r[2]) / 2, y = (h.r[1] + h.r[3]) / 2, w = ctx.measureText(ms.tx).width + 6;
        ctx.fillStyle = ms.vul; ctx.fillRect(x - w / 2, y - 7, w, 14); ctx.strokeStyle = OPN_KLEUR[h.k.cat]; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + .5, y - 6.5, w - 1, 13);
        ctx.fillStyle = ms.tekst; ctx.fillText(ms.tx, x, y + .5);
      });
    }
    if (t.vector) haalVector(t.vector).then(function (v) { tek(function (ctx, s) { tekenVector(ctx, v, s, true); }); }, function () { tek(function () { }); });
    else if (t.beeld) haalUrl(t.beeld).then(function (u) { var img = new Image(); img.onload = function () { tek(function (ctx) { ctx.drawImage(img, 0, 0, t.w, t.h); }); }; img.src = u; }, function () { tek(function () { }); });
    else setTimeout(function () { tek(function () { }); }, 0);
    c.addEventListener('click', function (e) {
      var rr = c.getBoundingClientRect(), x = (e.clientX - rr.left) * B / rr.width, y = (e.clientY - rr.top) * Hh / rr.height;
      var h = hits.filter(function (q) { return x >= q.r[0] - 3 && x <= q.r[2] + 3 && y >= q.r[1] - 3 && y <= q.r[3] + 3; }).sort(function (a, b) { return (a.r[2] - a.r[0]) * (a.r[3] - a.r[1]) - (b.r[2] - b.r[0]) * (b.r[3] - b.r[1]); })[0];
      if (h && opKlik) opKlik(h.k);
    });
    return c;
  }
  function opnameLegenda() {
    return el('div', { class: 'tek-legenda klein opn-legenda' }, ['ingemeten', 'deels', 'niets', 'afwijkend', 'nieuw', 'vervalt'].map(function (c) {
      return el('span', null, el('i', { style: 'background:' + OPN_KLEUR[c] }), OPN.CATNAAM[c]);
    }));
  }
  function opnameTitel(z, o) { return 'Dag ' + opnameNr(z, o.id) + ' · ' + OPN.datumTekst(o.klaarT || o.begin); }
  /** 1.0 (wens 48): kantoortab 3 Opname. Voor het vrijgeven: alleen bekijken (de gevels en het 3D met de kozijnen en merken) en de knop Vrijgeven voor de bouw.
      Na het vrijgeven: "Vrijgegeven op ..." met Opnieuw vrijgeven, en per opname een kaart met de datum, wie, de aantallen, de opmerkingen en foto's.
      Een klik op de kaart opent die opname (alleen bekijken). Geen schakelaar, geen lijst "wat mist er nog" (die hoort bij de bouw en bij een opname). */
  /** 1.2.1 (B18): de tellers op de kaart van een opname zijn dezelfde als in de geopende opname (wat er die dag gebeurde), niet de stand van het hele project. */
  function opnTalKort(z, p, o) {
    var vak = el('div', { class: 'opn-tal-kort', 'data-opn-tal': o.id }, el('span', { class: 'zacht klein' }, 'tellen ...'));
    opnameLaden(p.id, o.id).then(function (r) {
      return (r.verderOp ? opnameLaden(p.id, r.verderOp).catch(function () { return null; }) : Promise.resolve(null)).then(function (v) { return opnameZicht(z, r, v); });
    }).then(function (kz) {
      var tel = {}; kz.forEach(function (k) { tel[k.cat] = (tel[k.cat] || 0) + 1; });
      vak.textContent = '';
      ['ingemeten', 'deels', 'niets', 'afwijkend', 'nieuw', 'vervalt'].forEach(function (c) { if (tel[c]) vak.appendChild(el('span', { 'data-tal': c }, el('b', null, String(tel[c])), ' ' + OPN.CATNAAM[c].toLowerCase())); });
      if (!vak.firstChild) vak.appendChild(el('span', { class: 'zacht klein' }, 'geen kozijnen'));
    }, function () { vak.textContent = ''; vak.appendChild(el('span', { class: 'zacht klein' }, 'kon de opname niet tellen')); });
    return vak;
  }
  function tabOpname(z) {
    var p = z.project, fz = p.fase || 'voorbereiding', opns = z.opnames || [];
    if (fz === 'voorbereiding') {
      var res = KP.bereken(z), m = res.model, vak = m ? el('div', { class: 'd3-doek d3-klein opn-3d-voor' }) : null;
      if (m) setTimeout(function () { if (S.d3) S.d3.weg(); S.d3 = DrieD(vak, z, res, {}); }, 0);
      return el('div', { class: 'tab-opname', 'data-stand': 'voor' },
        el('div', { class: 'tab-hoofd' }, el('button', { class: 'knop goud groot', type: 'button', 'data-knop': 'vrijgeven', onclick: function () { vrijgeven(p); } }, 'Vrijgeven voor de bouw'),
          el('span', { class: 'zacht klein' }, 'Zo is het project opgebouwd uit Tekeningen en Kozijnen (alleen bekijken). Klopt het? Vrijgeven legt de voorbereiding vast; daarna Project delen met de bouw.')),
        vak, z.tekeningen.length ? overzichtKaarten(z, true) : el('div', { class: 'info' }, 'Nog geen tekeningen (tab Tekeningen).'));
    }
    var kop2 = el('div', { class: 'tab-hoofd opn-vrij' }, el('b', { 'data-vrijgegeven': '1' }, 'Vrijgegeven op ' + OPN.datumTekst(p.vrijgegeven || '') + (p.vrijgegeven ? ' ' + p.vrijgegeven.substring(11, 16) : '')),
      el('button', { class: 'knop', type: 'button', 'data-knop': 'vrijgeven', onclick: function () { vrijgeven(p); } }, 'Opnieuw vrijgeven'));
    if (!opns.length) return el('div', { class: 'tab-opname' }, kop2, el('div', { class: 'info', 'data-geen-opname': '1' }, 'Nog geen opname terug van de bouw.'));
    return el('div', { class: 'tab-opname' }, kop2, el('h2', null, 'Opnames (' + opns.length + ')'), el('div', { class: 'opn-kaarten' }, opns.map(function (o) {
      var vo = o.verderOp ? opns.filter(function (x) { return x.id === o.verderOp; })[0] : null, tl = o.tel || null;
      var fotos = el('div', { class: 'opn-mini-fotos' }, (o.fotos || []).slice(0, 4).map(function (f) { var img = el('img', { alt: 'algemene foto', loading: 'lazy' }); haalUrl(f.bestand).then(function (u) { img.src = u; }, function () { }); return img; }));
      return el('button', { type: 'button', class: 'kaart opn-kaart', 'data-opname': o.id, onclick: function () { ga('#/p/' + p.id + '/opname/' + o.id); } },
        el('div', { class: 'rij tussen' }, el('b', { class: 'groot' }, opnameTitel(z, o)), el('span', { class: 'opn-st ' + (o.status === 'klaar' ? 'vast' : 'bezig') }, o.status === 'klaar' ? 'vast' : 'loopt nog')),
        el('div', { class: 'zacht klein' }, (o.door || 'onbekend') + ' · ' + (o.soort === 'verder' ? 'verder op ' + (vo ? opnameTitel(z, vo).toLowerCase() : 'een eerdere dag') : OPN.SOORTNAAM[o.soort] || '')),
        tl ? opnTalKort(z, p, o) : el('div', { class: 'zacht klein' }, 'nog niet afgerond'),
        (o.opm || []).length ? el('div', { class: 'klein opn-kaart-opm' }, (o.opm || []).slice(0, 3).map(function (mm) { return el('div', null, '“' + mm.tekst + '”'); })) : null,
        (o.fotos || []).length ? fotos : null);
    })));
  }
  /** Een opname openen (alleen bekijken): de kop, de opmerkingen en foto's, de gevels met de kozijnen in hun kleur, het 3D en de lijst kozijnen. */
  function opnameScherm(oid) {
    var z = zicht(), p = z.project, o = (z.opnames || []).filter(function (x) { return x.id === oid; })[0], terug = '#/p/' + p.id + '/opname';
    var vak = el('div', { class: 'opn-inhoud', 'data-opname-inhoud': oid }, el('p', { class: 'zacht' }, 'Laden ...'));
    if (!o) vak = el('div', { class: 'fout-tekst' }, 'Deze opname bestaat niet (meer).');
    else opnameLaden(p.id, oid).then(function (r) {
      return (r.verderOp ? opnameLaden(p.id, r.verderOp).catch(function () { return null; }) : Promise.resolve(null)).then(function (v) { return [r, v]; });
    }).then(function (x) { vak.textContent = ''; voeg(vak, opnameBeeld(z, o, x[0], opnameZicht(z, x[0], x[1]))); }, function (e) { vak.textContent = ''; vak.appendChild(el('div', { class: 'fout-tekst' }, e.message)); });
    return [kop('Opname', p.werknummer, terug), el('div', { class: 'inhoud breed opn-scherm' },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: terug }, p.werknummer), ' / opname'),
      projKopVak(z, 'opname'), el('div', { class: 'knoppenrij' }, el('button', { class: 'knop', type: 'button', onclick: function () { ga(terug); } }, '← Alle opnames')), vak)];
  }
  /** Wat er in een opname staat: de kop, de algemene opmerkingen en foto's, de gevels in kleur, het 3D en de lijst kozijnen. */
  function opnameBeeld(z, o, r, kz) {
    var p = z.project, tel = {};
    kz.forEach(function (k) { tel[k.cat] = (tel[k.cat] || 0) + 1; });
    var vo = r.verderOp ? (z.opnames || []).filter(function (x) { return x.id === r.verderOp; })[0] : null;
    function open(k) { ga('#/p/' + p.id + '/opname/' + r.id + '/' + k.id); }
    var kop2 = el('div', { class: 'opn-kop' },
      el('h2', null, opnameTitel(z, o), ' ', el('span', { class: 'opn-st ' + (r.vast ? 'vast' : 'bezig') }, r.vast ? 'vast' : 'bezig')),
      el('div', { class: 'zacht klein' }, 'Begonnen ' + tijd(r.begin) + (r.klaarT ? ' · vastgelegd ' + tijd(r.klaarT) : '') + ' · ' + (r.door || 'onbekend') + ' · ' +
        (r.soort === 'verder' ? 'verder op ' + (vo ? opnameTitel(z, vo).toLowerCase() : 'een eerdere dag') : OPN.SOORTNAAM[r.soort] || '')),
      r.vast ? el('div', { class: 'zacht klein' }, 'Vast: deze opname verandert niet meer, ook niet op kantoor. Een fout herstelt de bouw door erop verder te gaan.')
        : el('div', { class: 'let klein' }, 'Deze opname loopt nog op de bouw: je ziet de stand van het laatst ingelezen bestand.'),
      el('div', { class: 'rapport-tal opn-tal' }, ['ingemeten', 'deels', 'niets', 'afwijkend', 'nieuw', 'vervalt'].map(function (c) { return el('div', { 'data-cat': c }, el('b', { style: 'color:' + OPN_KLEUR[c] }, String(tel[c] || 0)), el('span', null, OPN.CATNAAM[c])); })));
    var alg = [];
    if ((r.opm || []).length) alg.push(el('div', { class: 'blok opn-opm' }, el('h3', null, 'Algemene opmerkingen'), r.opm.map(function (m) { return el('div', { class: 'opm' }, m.tekst, el('div', { class: 'wie' }, (m.door ? m.door + ' ' : '') + tijd(m.tijd))); })));
    if ((r.fotos || []).length) alg.push(el('div', { class: 'blok opn-fotos' }, el('h3', null, 'Algemene foto\'s'), el('div', { class: 'fotos' }, r.fotos.map(function (f) {
      var img = el('img', { alt: 'algemene foto', loading: 'lazy' }), tn = z.tekeningen.filter(function (t) { return t.id === f.tekening; })[0];
      haalUrl(f.bestand).then(function (u) { img.src = u; }, function () { img.alt = 'foto staat niet op dit toestel'; });
      return el('div', { class: 'foto' }, img, el('div', { class: 'onder' }, tn ? el('b', null, tn.naam) : null, f.notitie ? (tn ? ' · ' : '') + f.notitie : ''));
    }))));
    var vw = document.documentElement.clientWidth || window.innerWidth, B = vw <= 760 ? Math.max(280, vw - 40) : 420, Hh = Math.round(B * 0.7);
    var gevels = el('div', { class: 'kaarten overzicht-kaarten opn-gevels' }, z.tekeningen.filter(function (t) { return kz.some(function (k) { return k.tekening === t.id; }); }).map(function (t) {
      var k2 = kz.filter(function (k) { return k.tekening === t.id; });
      return el('div', { class: 'kaart' }, opnameDuim(t, k2, B, Hh, open), el('div', { class: 'rij tussen' }, el('b', null, t.los ? 'Zonder plek' : t.naam), el('span', { class: 'zacht klein' }, k2.length + ' kozijnen')));
    }));
    // het 3D van deze opname (als er een 3D is): de kozijnen van die dag op hun plek
    var d3 = null, res = null, zo = null;
    try { zo = JSON.parse(JSON.stringify(z)); zo.kozijnen = kz; res = KP.bereken(zo); } catch (e) { res = null; }
    if (res && res.model) {
      var vak = el('div', { class: 'd3-doek opn-3d' });
      d3 = el('div', null, el('h3', null, '3D', el('span', { class: 'zacht' }, 'de kozijnen van deze opname; tik een kozijn')), vak);
      setTimeout(function () { if (S.d3) S.d3.weg(); try { S.d3 = DrieD(vak, zo, res, { opKozijn: open }); } catch (e) { vak.textContent = ''; } }, 0);
    }
    var rijen = el('div', { class: 'kozijnlijst totaal opn-kozijnen' }, kz.map(function (k) {
      var t = z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0];
      var wat = [];
      if (k.wat.anders.length) wat.push(k.wat.anders.length + (k.wat.anders.length === 1 ? ' maat' : ' maten') + ' anders dan ' + (vo ? 'dag ' + opnameNr(z, vo.id) : 'de vorige dag'));
      if (k.wat.afwijkingen.length) wat.push(k.wat.afwijkingen.map(function (a) { return a.tekst; }).join('; '));
      if (k.ontbreekt.length && !k.wat.vervalt && k.status !== 'rood') wat.push('mist: ' + (k.ontbreekt.length > 2 ? k.ontbreekt.slice(0, 2).join(', ') + ' + ' + (k.ontbreekt.length - 2) : k.ontbreekt.join(', ')));
      var nSp = spraakVanOpname(k.id, r).length; if (nSp) wat.push(nSp + ' keer ingesproken');   // 1.2.5 (wens 78)
      return el('button', { type: 'button', 'data-kz': k.id, 'data-cat': k.cat, onclick: function () { open(k); } },
        el('span', { class: 'merk' }, k.merk), el('span', { class: 'zacht klein' }, (t ? (t.los ? 'zonder plek' : t.naam) + ' · ' : '') + (wat.join(' · ') || OPN.CATNAAM[k.cat]), ' ', faseChip(k, true),
          k.bouw ? el('span', { class: 'kz-label nieuw' }, 'later op de bouw toegevoegd') : null),
        el('span', { class: 'opn-cat', style: 'border-color:' + OPN_KLEUR[k.cat] + ';color:' + OPN_KLEUR[k.cat] }, OPN.CATNAAM[k.cat]));
    }));
    return [kop2, alg, el('h3', null, 'Gevels en plattegronden', el('span', { class: 'zacht' }, 'tik een kozijn')), opnameLegenda(), gevels, d3,
      el('h3', null, 'Kozijnen (' + kz.length + ')', el('span', { class: 'zacht' }, 'tik: het invulblad van deze opname, alleen lezen')), rijen];
  }
  /** Het invulblad van een kozijn uit een opname: alleen lezen (de tekening met de maten, onderdelen, kozijnhout, opmerkingen en foto's van die dag). */
  function opnameKozijnScherm(oid, kid) {
    var z = zicht(), p = z.project, terug = '#/p/' + p.id + '/opname/' + oid, o = (z.opnames || []).filter(function (x) { return x.id === oid; })[0];
    var vak = el('div', null, el('p', { class: 'zacht' }, 'Laden ...'));
    if (!o) vak = el('div', { class: 'fout-tekst' }, 'Deze opname bestaat niet (meer).');
    else opnameLaden(p.id, oid).then(function (r) {
      return (r.verderOp ? opnameLaden(p.id, r.verderOp).catch(function () { return null; }) : Promise.resolve(null)).then(function (v) { return [r, v]; });
    }).then(function (x) {
      var kz = opnameZicht(z, x[0], x[1]), k = kz.filter(function (y) { return y.id === kid; })[0], i = kz.indexOf(k);
      vak.textContent = '';
      if (!k) { vak.appendChild(el('div', { class: 'fout-tekst' }, 'Dit kozijn staat niet in deze opname.')); return; }
      var t = z.tekeningen.filter(function (y) { return y.id === k.tekening; })[0];
      var vw = document.documentElement.clientWidth || window.innerWidth;
      voeg(vak, [el('div', { class: 'let klein opn-alleen-lezen' }, 'Alleen lezen: ' + opnameTitel(z, o) + (x[0].vast ? ' (vast)' : ' (loopt nog)') + '. ' + OPN.CATNAAM[k.cat] + (k.wat.anders.length ? ' · anders dan de vorige dag: ' + k.wat.anders.map(function (s) { var v = M.zoek(s); return v ? v.label : s; }).slice(0, 6).join(', ') : '') + '.'),
        el('div', { class: 'kz-fase rij' }, el('span', { class: 'zacht klein' }, 'Fase:'), faseChip(k)),
        rapportBlad(k, t, k.wat.afwijkingen, vw <= 760 ? vw - 24 : 680),
        ingesprokenLijst(kozijnNu(kid) || k, spraakVanOpname(kid, x[0]), true, 'Ingesproken op deze dag'),   // 1.2.5 (wens 78): het transcript met wat ermee gedaan is
        el('div', { class: 'kz-nav' }, kz[i - 1] ? el('button', { class: 'knop', type: 'button', onclick: function () { ga('#/p/' + p.id + '/opname/' + oid + '/' + kz[i - 1].id); } }, '← ' + kz[i - 1].merk) : el('span'),
          (function () { var sp = S.spoor || [], t = sp[sp.length - 1]; return t && t.hash.indexOf('#/p/') === 0; })() ? el('span')   // 1.2.6 (T8): geen tweede terugknop (bovenin staat '‹ Terug naar de opname')
            : el('button', { class: 'knop', type: 'button', onclick: function () { ga(terug); } }, 'Terug naar de opname'),   // rechtstreeks geopend (geen vorig scherm): dan wel hier
          kz[i + 1] ? el('button', { class: 'knop hoofd', type: 'button', onclick: function () { ga('#/p/' + p.id + '/opname/' + oid + '/' + kz[i + 1].id); } }, kz[i + 1].merk + ' →') : el('span'))]);
    }, function (e) { vak.textContent = ''; vak.appendChild(el('div', { class: 'fout-tekst' }, e.message)); });
    return [kop('Opname', p.werknummer, terug), el('div', { class: 'inhoud opn-kozijn' },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: terug }, p.werknummer), ' / opname'),
      projKopVak(z, 'opname'), vak)];
  }
  // ---- tab 4: Eindresultaat (1.0)
  function tabEind() {
    return el('div', { class: 'leeg-staat', 'data-leeg': 'eindresultaat' }, el('h2', null, 'Eindresultaat'),
      el('p', null, 'Het eindresultaat komt in een volgende versie: het project zoals het wordt, uit de opnames en op kantoor aangevuld.'),
      el('p', { class: 'zacht klein' }, 'Wat je daar aanvult of aanpast, verandert de opnames en de voorbereiding niet.'));
  }
  // ---- tab 5: Rapporten (0.9: wat er nu is)
  function tabRapporten(z) {
    var p = z.project, fz = p.fase || 'voorbereiding';
    function kaart(titel, tekst, knop) { return el('div', { class: 'kaart rap-kaart' }, el('h3', null, titel), el('p', { class: 'zacht klein' }, tekst), knop); }
    return el('div', { class: 'tab-rapporten kaarten' },
      kaart('Rapport', fz === 'voorbereiding' ? 'Het opmeetrapport en het afwijkingenrapport komen er na het vrijgeven (tab Kozijnen).' : 'Opmeetrapport of afwijkingenrapport; afdrukken of als PDF bewaren via de browser.',
        fz === 'voorbereiding' ? null : el('button', { class: 'knop hoofd', type: 'button', 'data-knop': 'rapport', onclick: function () { ga('#/p/' + p.id + '/rapport'); } }, 'Rapport')),
      kaart('Export opmeting', 'Het bestand voor het 3D-programma (3D-model, IFC en de kozijnstaat maakt dat programma): alle kozijnen met maten, vorm, onderdelen en het 3D-model (JSON), plus een CSV.',
        el('button', { class: 'knop', type: 'button', 'data-knop': 'export', onclick: function () { exportDialoog(p); } }, 'Export opmeting')),
      kaart('Export (Excel)', 'Alle kozijnen en maten als CSV voor Excel.', el('button', { class: 'knop', type: 'button', 'data-knop': 'csv', onclick: function () { csvExport(projStand(p)); } }, 'Export (Excel)')),
      kaart('Overzicht (tabel)', 'Alle kozijnen met hun maten in een tabel of als tekeningen met maten, met filters (stand en fase) en Inmeten / Voorbereiding / Opmeting.', el('button', { class: 'knop', type: 'button', 'data-knop': 'overzicht', onclick: function () { ga('#/p/' + p.id + '/overzicht'); } }, 'Overzicht (tabel)')),
      kaart('Alles afdrukken', 'Per kozijn een blad met de tekening en de maten.', el('button', { class: 'knop', type: 'button', 'data-knop': 'afdrukken', onclick: function () { afdrukken(z.kozijnen, z); } }, 'Alles afdrukken')));
  }

  // ------------------------------------------------------------------ 0.6 wens 18: vrijgeven, inmeten afronden; wens 17: het exportbestand
  function eerstOpslaan() { return S.wachtrij.length ? synchroniseer(true) : Promise.resolve(); }
  /** Kantoor: vrijgeven voor inmeten. Eerst de controle (merken, schaal, dubbele merken), dan vastleggen en Project delen aanbieden. */
  function vrijgeven(p) {
    eerstOpslaan().then(function () { return doe('/api/k/vrijgeven', { id: p.id, controle: true }); }).then(function (j) {
      var c = j.uit, opnieuw = (p.fase || 'voorbereiding') !== 'voorbereiding';
      var inh = [el('p', null, opnieuw ? 'Opnieuw vrijgeven: de kozijnen waar de bouw niets aan de vorm veranderd heeft, krijgen de huidige vorm als voorbereiding. Wat de bouw al heeft aangepast, blijft staan.'
        : 'Vrijgeven legt de voorbereiding vast: van elk kozijn (' + c.kozijnen + ') wordt de vorm met TS, TD, boog en vullingen bewaard. Wat de bouw daarna verandert, komt in de opmeting en in het afwijkingenrapport.')];
      if (c.fouten.length) inh.push(el('div', { class: 'fout-tekst' }, c.fouten.map(function (x) { return el('div', null, x); })));
      if (c.waarschuwingen.length) inh.push(el('div', { class: 'let' }, el('b', null, 'Let op'), c.waarschuwingen.map(function (x) { return el('div', null, x); })));
      if (!c.fouten.length && !c.waarschuwingen.length) inh.push(el('p', { class: 'zacht' }, 'Controle: elk kozijn heeft een merk, geen dubbele merken, elke tekening heeft een schaal.'));
      return dialoog(opnieuw ? 'Opnieuw vrijgeven' : 'Vrijgeven voor inmeten', inh, c.fouten.length ? [{ tekst: 'Sluiten', klasse: 'hoofd', waarde: null }]
        : [{ tekst: 'Annuleren', waarde: null }, { tekst: c.waarschuwingen.length ? 'Toch vrijgeven' : 'Vrijgeven', klasse: 'hoofd', actie: function () { return doe('/api/k/vrijgeven', { id: p.id }).then(function (r) { return r.uit; }); } }]);
    }).then(function (u) {
      if (!u || typeof u !== 'object') return;
      return laadStand().then(function () { return laadProject(p.id); }).then(function () {
        render(true);
        return dialoog('Vrijgegeven', [el('p', null, 'Het project staat op Vrijgegeven: ' + u.vast + ' kozijnen hebben hun voorbereiding vast.'),
          u.gehouden.length ? el('p', { class: 'let' }, 'Op de bouw al aangepast (niet overschreven): ' + u.gehouden.join(', ') + '.') : null,
          el('p', { class: 'zacht' }, 'Stuur het project nu naar wie inmeet: Project delen.')],
          [{ tekst: 'Sluiten', waarde: null }, { tekst: 'Project delen', klasse: 'hoofd', waarde: 'delen' }]).then(function (w) { if (w === 'delen') delen(p.id); });
      });
    }).catch(function (e) { toast(e.message, 'fout'); });
  }
  /** Bouw: inmeten afronden. Toont wat er nog mist, zet de status op Ingemeten en biedt het rapport, het exportbestand en Project delen aan. */
  function afronden(p) {
    eerstOpslaan().then(function () {
      var z = zicht(), kz = z.kozijnen, vv = kz.filter(function (k) { return k.vv; }), nieuw = kz.filter(function (k) { return k.bouw; });
      var open = kz.filter(function (k) { return !k.vv && k.status !== 'groen'; });
      var nk = kz.length - vv.length - open.length;
      var inh = [el('p', null, nk + ' van de ' + (kz.length - vv.length) + ' kozijnen ' + (nk === 1 ? 'is' : 'zijn') + ' compleet' + (nieuw.length ? ', ' + nieuw.length + ' nieuw op de bouw' : '') + (vv.length ? ', ' + vv.length + ' vervalt' : '') + '.')];
      function regel(k) { return el('div', null, k.merk + ': ' + (k.status === 'rood' ? 'nog niets ingevuld' : 'mist ' + (k.ontbreekt.length > 3 ? k.ontbreekt.slice(0, 3).join(', ') + ' + ' + (k.ontbreekt.length - 3) : k.ontbreekt.join(', ')))); }
      if (open.length > 6) {   // 1.2.1 (B7): bij veel open kozijnen kort, met de lijst uitklapbaar (Toch afronden blijft in beeld)
        var niets = open.filter(function (k) { return k.status === 'rood'; }).length, deels = open.length - niets;
        inh.push(el('div', { class: 'let afronden-mist', 'data-open': String(open.length) }, el('b', null, 'Nog niet compleet (' + open.length + ')'),
          el('div', null, [niets ? niets + ' nog niet ingevuld' : '', deels ? deels + ' deels ingevuld' : ''].filter(function (x) { return x; }).join(' · ')),
          el('details', { class: 'afronden-lijst' }, el('summary', null, 'Lijst bekijken'), el('div', { class: 'afronden-lijst-in' }, open.map(regel)))));
      } else if (open.length) inh.push(el('div', { class: 'let afronden-mist', 'data-open': String(open.length) }, el('b', null, 'Nog niet compleet (' + open.length + ')'), open.map(regel)));
      inh.push(el('p', { class: 'zacht' }, 'Na afronden staat het project op Ingemeten. Aanvullen kan daarna nog; deel het project dan opnieuw.'));
      return dialoog('Inmeten afronden', inh, [{ tekst: 'Annuleren', waarde: null }, { tekst: open.length ? 'Toch afronden' : 'Afronden', klasse: 'hoofd', actie: function () { return doe('/api/afronden', { id: p.id }).then(function () { return 'ok'; }); } }]);
    }).then(function (w) {
      if (w !== 'ok') return;
      return laadStand().then(function () { return laadProject(p.id); }).then(function () {
        render(true);
        return dialoog('Ingemeten', [el('p', null, 'Het project staat op Ingemeten. Bekijk het rapport, maak het exportbestand en stuur het project naar kantoor.')],
          [{ tekst: 'Rapport', waarde: 'rapport' }, { tekst: 'Export opmeting', waarde: 'export' }, { tekst: 'Project delen', klasse: 'hoofd', waarde: 'delen' }]).then(function (x) {
            if (x === 'rapport') ga('#/p/' + p.id + '/rapport');
            if (x === 'export') exportDialoog(zicht().project);
            if (x === 'delen') setTimeout(function () { delen(p.id); }, 30);   // 1.2.1 (B7): pas als dit venster echt dicht is (dan komt de naamvraag zeker in beeld)
          });
      });
    }).catch(function (e) { toast(e.message, 'fout'); });
  }
  /** Wens 17: het exportbestand (JSON met een eigen versienummer en een CSV voor Excel). */
  function exportDialoog(p) {
    eerstOpslaan().then(function () {
      var fz = (zicht() || { project: p }).project.fase;
      return fz === 'ingemeten' ? true : bevestig('Export opmeting', 'Het inmeten is nog niet afgerond. Toch exporteren? Het bestand bevat dan de stand van nu.', 'Toch exporteren');
    }).then(function (ja) {
      if (!ja) return;
      var r = Lokaal.exportOpmeting(p.id, ROL), o = r.object;
      return dialoog('Export opmeting', [el('p', null, 'De opmeting van ' + o.kozijnen.length + ' kozijnen (' + o.aantallen.nieuw + ' nieuw, ' + o.aantallen.vervalt + ' vervalt, ' + o.aantallen.met_afwijking + ' met een afwijking): per kozijn het merk, de plek, de vorm, alle maten per zijde, TS/TD, vakken, kozijnhout, kruismaten, opmerkingen, de namen van de foto\'s en de afwijkingen.'),
        el('p', { class: 'zacht klein' }, r.json.naam + ' (' + getal(Math.round(r.json.tekst.length / 1024)) + ' kB, exportversie ' + o.opmeting + ') en ' + r.csv.naam + ' voor Excel.')],
        [{ tekst: 'Sluiten', waarde: null }, { tekst: 'CSV voor Excel', actie: function () { bewaarAls(r.csv.blob, r.csv.naam); toast(r.csv.naam + ' opgeslagen.', 'ok'); return false; } },
          { tekst: 'Exportbestand (JSON)', klasse: 'hoofd', actie: function () { bewaarAls(r.json.blob, r.json.naam); toast(r.json.naam + ' opgeslagen.', 'ok'); return false; } }]);
    }).catch(function (e) { toast(e.message, 'fout'); });
  }
  /** Een kozijn van kantoor op vervalt / niet aanwezig (of terug), met een opmerking. */
  function vervaltDialoog(k) {
    if (k.vv) { doe('/api/vervalt', { id: k.id, aan: false }, 'Kozijn ' + k.merk + ' is weer aanwezig.').then(function () { return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); }); return; }
    var opm = el('textarea', { maxlength: 300, placeholder: 'bv. dichtgemetseld, al vervangen, hoort niet bij de opdracht', 'aria-label': 'Opmerking bij vervalt' });
    dialoog('Vervalt / niet aanwezig', [el('p', null, 'Kozijn ' + k.merk + ' is er niet of hoeft niet ingemeten te worden. Het blijft in het project (kantoor ziet het in het afwijkingenrapport), maar telt niet meer mee bij wat nog mist.'), opm],
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Vervalt', klasse: 'hoofd', actie: function () { return doe('/api/vervalt', { id: k.id, aan: true, opm: opm.value }).then(function () { return 'ok'; }); } }]).then(function (w) {
        if (w !== 'ok') return;
        toast('Kozijn ' + k.merk + ' vervalt.', 'ok');
        return laadProject(S.projId).then(function () { render(true); });
      });
  }
  function archiveren(p) {   // 1.2.2 (wens 77): archiveren = weg uit de gewone lijst (naar Archief onderaan); terugzetten = weer in de lijst
    var naar = !p.archief;
    doe('/api/k/archief', { id: p.id, aan: naar }, naar ? 'Project ' + p.werknummer + ' staat in het archief (onderaan de projectlijst).' : 'Project ' + p.werknummer + ' staat weer in de projectlijst.').then(function () { return laadStand(); })
      .then(function () { if (naar) { S.projId = null; S.proj = null; ga('#/'); return; } return (S.route && S.route.naam !== 'projecten' ? laadProject(p.id) : null); }).then(function () { render(); }, function (e) { toast(e.message, 'fout'); });
  }
  function tekeningInladen(pid, gebruik) {
    var oud = document.getElementById('tekening-invoer');
    if (oud && oud.parentNode) oud.parentNode.removeChild(oud);
    var inp = el('input', { type: 'file', id: 'tekening-invoer', accept: '.png,.jpg,.jpeg,.pdf,.dxf,.dwg', style: 'display:none' });
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files[0];
      if (inp.parentNode) inp.parentNode.removeChild(inp);
      if (!f) return;
      if (/\.dwg$/i.test(f.name)) {
        dialoog('DWG eerst naar DXF', el('p', null, 'Een DWG kan de app niet lezen. Open de tekening in het tekenprogramma en kies Opslaan als > DXF (ASCII), en laad die DXF hier in. Een PNG of JPG van de tekening kan ook.'));
        return;
      }
      var wacht = el('div', { class: 'dialoog-achter' }, el('div', { class: 'dialoog' }, el('h2', null, 'Tekening inladen'), el('p', null, f.name + ' (' + getal(Math.round(f.size / 1024)) + ' kB) wordt ingeladen en omgezet ...')));
      document.body.appendChild(wacht);
      api('POST', '/api/k/tekening?project=' + encodeURIComponent(pid) + '&naam=' + encodeURIComponent(f.name) + '&gebruik=' + (gebruik === 'plattegrond' ? 'plattegrond' : 'gevel'), f, true).then(function (j) {
        document.body.removeChild(wacht);
        var u = j.uit;
        toast(u.ids.length + (u.ids.length === 1 ? ' tekening' : ' tekeningen') + ' ingeladen' + (u.voorstellen ? ', ' + u.voorstellen + ' kozijnen herkend als voorstel' : '') + '.', 'ok');
        (u.meldingen || []).forEach(function (m) { toast(m); });
        return laadProject(pid).then(function () { ga('#/p/' + pid + '/t/' + u.ids[0]); });
      }).catch(function (e) { if (wacht.parentNode) document.body.removeChild(wacht); dialoog('Inladen lukt niet', el('p', null, e.message)); });
    });
    inp.click();
  }

  // ------------------------------------------------------------------ overzicht (kantoor)
  function overzichtScherm() {
    var z = zicht(), p = z.project;
    var ff = S.overFase || '', fasen = z.fasen || [], ftel = {};   // 1.0 (wens 32): een filter per fase, met aantallen
    z.kozijnen.forEach(function (k) { var x = (k.faseNu && k.faseNu.id) || '-'; ftel[x] = (ftel[x] || 0) + 1; });
    var lijst = z.kozijnen.filter(function (k) { return (S.filter === 'alle' || k.status === S.filter) && (!ff || ((k.faseNu && k.faseNu.id) || '-') === ff); });
    var tn = {}; z.tekeningen.forEach(function (t) { tn[t.id] = t.naam; });
    var m = function (k, s) { return el('td', { class: 'getal' }, waarde(k, s)); };
    var tel = { rood: 0, oranje: 0, groen: 0 }; z.kozijnen.forEach(function (k) { tel[k.status]++; });
    var filters = el('div', { class: 'knoppenrij' }, [['alle', 'Alle (' + z.kozijnen.length + ')'], ['rood', 'Niets (' + tel.rood + ')'], ['oranje', 'Deels (' + tel.oranje + ')'], ['groen', 'Compleet (' + tel.groen + ')']].map(function (f) {
      return el('button', { class: 'knop klein' + (S.filter === f[0] ? ' aan' : ''), type: 'button', onclick: function () { S.filter = f[0]; render(); } }, f[1]);
    }));
    var faseFilter = fasen.length ? el('div', { class: 'knoppenrij over-fasefilter' }, el('span', { class: 'zacht klein' }, 'Fase'), el('button', { class: 'knop klein' + (!ff ? ' aan' : ''), type: 'button', 'data-overfase': '', onclick: function () { S.overFase = ''; render(true); } }, 'alle'),
      fasen.map(function (x) { return el('button', { class: 'knop klein fase-knop' + (ff === x.id ? ' aan' : ''), type: 'button', 'data-overfase': x.id, onclick: function () { S.overFase = x.id; render(true); } }, el('i', { style: 'background:' + x.kleur }), x.naam + ' (' + (ftel[x.id] || 0) + ')'); }),
      ftel['-'] ? el('button', { class: 'knop klein' + (ff === '-' ? ' aan' : ''), type: 'button', 'data-overfase': '-', onclick: function () { S.overFase = '-'; render(true); } }, 'geen fase (' + ftel['-'] + ')') : null) : null;
    var weergave = S.overzicht || 'tabel';
    var wissel = el('div', { class: 'knoppenrij' }, [['tabel', 'Tabel'], ['tekeningen', 'Tekeningen met maten']].map(function (x) {
      return el('button', { class: 'knop klein' + (weergave === x[0] ? ' aan' : ''), type: 'button', onclick: function () { S.overzicht = x[0]; render(true); } }, x[1]);
    }));
    var vw = document.documentElement.clientWidth || window.innerWidth, kaartB = Math.max(300, Math.min(600, vw <= 760 ? vw - 34 : (vw - 64 - 16) / 2 - 30));
    var kaarten = weergave !== 'tekeningen' ? null : el('div', { class: 'tek-kaarten' }, lijst.map(function (k) {
      return el('div', { class: 'blok tek-kaart' },
        el('div', { class: 'rij tussen' }, el('a', { href: '#/p/' + p.id + '/k/' + k.id, class: 'merk-link' }, k.merk), el('span', { class: 'zacht klein' }, tn[k.tekening] || ''), st(k.status)),
        tekeningVak(k, { sets: MSETS, breedte: kaartB, maxH: 360, maxB: 360, nodig: nodigVan(k) }),
        el('div', { class: 'zacht klein' }, chipSleutels(k).map(function (c) { return c[1].replace(/ [⟋⟍]/, '') + ' ' + (waarde(k, c[0]) || '–'); }).join(' · ')),
        k.reken.ketting.length ? el('div', { class: 'let-op klein' }, 'Telt niet op: ' + k.reken.ketting.join('; ')) : null,
        k.maten.los.length ? el('div', { class: 'zacht klein' }, k.maten.los.length + ' losse maat/maten (tellen niet mee)') : null);
    }));
    return [kop(p.werknummer, 'overzicht', '#/p/' + p.id + '/opname'), el('div', { class: 'inhoud breed' },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: '#/p/' + p.id }, p.werknummer), ' / overzicht'),
      projKopVak(z, 'opname'),
      el('div', { class: 'rij tussen' }, el('h2', null, 'Overzicht ' + p.werknummer), el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop', type: 'button', onclick: function () { csvExport(p); } }, 'Export (Excel)'),
        el('button', { class: 'knop', type: 'button', onclick: function () { afdrukken(lijst, z); } }, 'Afdrukken (' + lijst.length + ')'))),
      el('div', { class: 'ruimte' }), el('h2', null, 'Overzicht: gevels en plattegronden', el('span', { class: 'zacht' }, 'klik een gevel aan, dan het kozijn')), el('div', { class: 'ruimte' }),
      z.tekeningen.length ? overzichtKaarten(z) : el('div', { class: 'zacht' }, 'Nog geen tekeningen.'),
      el('div', { class: 'ruimte' }), el('h2', null, 'Lijst', el('span', { class: 'zacht' }, 'totaaloverzicht')),
      el('div', { class: 'ruimte' }), el('div', { class: 'rij tussen' }, filters, wissel), faseFilter, el('div', { class: 'ruimte' }),
      kaarten ? [setLegenda(MSETS), kaarten] :
      el('div', { class: 'tabelvak' }, el('table', { class: 'lijst' },
        el('thead', null, el('tr', null, ['Merk', 'Tekening', 'Status', 'Fase', 'Ingemeten', 'B boven', 'B midden', 'B onder', 'H links', 'H midden', 'H rechts', 'Diag 1', 'Diag 2', 'Kleinste b x h', 'Buiten sp. kleinste b x h', 'Materiaal', 'Onderdelen', 'Foto\'s', 'Opm.', 'Nog nodig'].map(function (x, i) { return el('th', { class: i >= 5 && i <= 14 ? 'getal' : '' }, x); }))),
        el('tbody', null, lijst.map(function (k) {
          return el('tr', { class: 'klik', onclick: function () { ga('#/p/' + p.id + '/k/' + k.id); } },
            el('td', null, el('b', null, k.merk)), el('td', { class: 'zacht' }, tn[k.tekening] || ''), el('td', null, st(k.status)), el('td', null, faseChip(k, true)), el('td', { class: 'zacht klein' }, M.zijdeTekst(M.zijdeStatus(k, compleetLijst()))),
            m(k, 'b_boven'), m(k, 'b_midden'), m(k, 'b_onder'), m(k, 'h_links'), m(k, 'h_midden'), m(k, 'h_rechts'), m(k, 'diag_1'), m(k, 'diag_2'),
            el('td', { class: 'getal' }, k.reken.kleinsteB !== '' && k.reken.kleinsteH !== '' ? k.reken.kleinsteB + ' x ' + k.reken.kleinsteH : ''),
            el('td', { class: 'getal' }, k.reken.sets.bu.kleinsteB !== '' && k.reken.sets.bu.kleinsteH !== '' ? k.reken.sets.bu.kleinsteB + ' x ' + k.reken.sets.bu.kleinsteH : ''),
            el('td', null, waarde(k, 'materiaal')),
            el('td', null, k.onderdelen.map(function (o) { return M.soortNaam(o.soort) + (o.positie ? ' ' + o.positie : ''); }).join(', ')),
            el('td', { class: 'getal' }, String(k.fotos.length)), el('td', { class: 'getal' }, String(k.opmerkingen.length)),
            el('td', { class: 'zacht klein', title: k.ontbreekt.join(', ') }, k.status === 'rood' ? 'alles' : k.ontbreekt.length > 3 ? k.ontbreekt.slice(0, 3).join(', ') + ' + ' + (k.ontbreekt.length - 3) + ' meer' : k.ontbreekt.join(', ')));
        })))))];
  }

  // ------------------------------------------------------------------ de tekening op het scherm
  function tekenVector(ctx, v, s, dun) {
    ctx.lineWidth = (dun ? 1 : 1.2) / s;
    ctx.strokeStyle = '#222';
    ctx.lineJoin = 'round';
    if (!v._pad && window.Path2D) {
      var pad = new Path2D();
      v.p.forEach(function (l) { pad.moveTo(l[0], l[1]); for (var i = 2; i + 1 < l.length; i += 2) pad.lineTo(l[i], l[i + 1]); });
      v._pad = pad;
    }
    if (v._pad) ctx.stroke(v._pad);
    if (dun) return;
    ctx.fillStyle = '#333';
    v.t.forEach(function (t) {
      if (t[2] * s < 5) return;
      ctx.save();
      ctx.translate(t[0], t[1]);
      if (t[3]) ctx.rotate(-t[3] * Math.PI / 180);
      ctx.font = t[2] + 'px Arial, sans-serif';
      ctx.fillText(t[4], 0, 0);
      ctx.restore();
    });
  }
  function inVeelhoek(x, y, pts) {
    var binnen = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) binnen = !binnen;
    }
    return binnen;
  }
  function kader(pts) {
    var r = [Infinity, Infinity, -Infinity, -Infinity];
    pts.forEach(function (p) { r[0] = Math.min(r[0], p[0]); r[1] = Math.min(r[1], p[1]); r[2] = Math.max(r[2], p[0]); r[3] = Math.max(r[3], p[1]); });
    return r;
  }
  function overlap(a, b) {
    var x = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), y = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    var i = x * y, u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
    return u > 0 ? i / u : 0;
  }

  /** Het tekenvlak (0.4): tonen, zoomen (wiel, knoppen, twee vingers), schuiven, aantikken. Op kantoor: rechthoek, veelhoek en rond tekenen;
      Bewerken (hoeken en randen slepen, Ctrl + slepen op een rand = boog, ovaal oprekken, verplaatsen, een TS/TO verschuiven);
      TS / TO tekenen; vakvulling; Ctrl + slepen met Kiezen = kopie; schalen (twee punten). De tekening wordt getoond met de schaal (ky). */
  function Doek(houder, t, o) {
    var cv = el('canvas'), ctx = cv.getContext('2d');
    houder.appendChild(cv);
    var dpr = window.devicePixelRatio || 1, W = 0, H = 0, s = 1, ox = 0, oy = 0, KY = V.ky(t);
    var bg = null, vec = null, punten = [], muis = null, weg = false, wijs = {}, start = null, knijp = null, bewogen = false, hover = null, sleep = null, lijnK = null;
    // 0.5: vanuit binnen gespiegeld (wens 22); snappen op de buren (wens 15); meerdere kiezen (wens 24)
    var SP = !!o.spiegel, snaps = [], keuze = {};
    (o.keuze || []).forEach(function (id) { keuze[id] = true; });
    // 1.2.2 (wens 58b): alle gevels naast elkaar: dit tekenvlak tekent en bewerkt zijn eigen gevel (t) en tekent de andere eromheen, op dezelfde schaal (mm)
    var NA = o.naast || null, NB = NA ? NA.veld.blad(t.id) : null;
    if (!NB) NA = null;
    function naastSt() { var sg = s / NB.fx; return { s: sg, ox: ox - NB.x0 * sg, oy: oy - NB.y0 * sg }; }   // de stand van het hele veld (schermpunt = ox + mm * s)
    function zetWereld(w) { s = w.s * NB.fx; ox = w.ox + NB.x0 * w.s; oy = w.oy + NB.y0 * w.s; }
    var naWacht = false;
    function naVraag() { if (naWacht || weg) return; naWacht = true; (window.requestAnimationFrame || setTimeout)(function () { naWacht = false; teken(); }); }
    function binnenEigen(x, y) { var q = naarTek(x, y); return q[0] >= 0 && q[0] <= t.w && q[1] >= 0 && q[1] <= t.h; }
    function anderOp(x, y) { if (!NA) return null; var h = NA.veld.raak(naastSt(), x, y); return h && h.b && h.b.t.id !== t.id && !binnenEigen(x, y) ? h : null; }
    function sx(x) { return SP ? t.w - x : x; }
    var hint = el('div', { class: 'tek-hint verborgen' }), hintKlok = null, hintUitleg = false;
    houder.appendChild(hint);
    houder.addEventListener('pointerenter', function () { if (hintUitleg) hint.classList.add('weg'); });
    var cache = {};
    function ind(k) { if (!cache[k.id]) cache[k.id] = k.muur && o.plattegrond ? V.platIndeling(k) : V.indeling(k); return cache[k.id]; }   // 0.7: in de plattegrond langs de muur
    var pijlen = [];   // 0.7: de pijltjes naar buiten (plattegrond), in schermpunten: { k, a, b }
    var kpPijlen = [], kpGrepen = [], kpLabels = [], vlakGrepen = [];   // 0.8: de koppellijnen in schermpunten; 1.2.7: de hoeken van het vlak
    var kpHover = null;   // 1.2.2 (wens 64): de koppellijn onder de muis (dan de sleeppunten tonen)
    function kpKleur(nr) { return o.koppel && o.koppel.kleur ? o.koppel.kleur(nr) : KP_KLEUR; }
    /** 0.8: de koppellijnen zoals ze nu getekend worden (tijdens het slepen de nieuwe ligging). */
    function kpLijnen() {
      var l = (o.koppel && o.koppel.lijnen) || [];
      if (sleep && sleep.soort === 'kp' && sleep.lijn && bewogen) { l = l.slice(); l[sleep.li] = sleep.lijn; }
      return l;
    }
    /** 1.1 (wens 46): de hoogte (v) van de peil-0-lijn zoals hij nu getekend wordt (tijdens het slepen de nieuwe), of null. */
    function peil0Nu() {
      if (!o.koppel || o.koppel.plat || o.koppel.peil0 === null || o.koppel.peil0 === undefined) return null;
      return sleep && sleep.soort === 'peil0' && bewogen ? sleep.v : o.koppel.peil0;
    }
    /** Ligt dit schermpunt op de peil-0-lijn (binnen 7 px)? */
    function opPeil0Lijn(x, y) {
      if (!o.koppel || !o.koppel.bewerk || o.koppel.plat || typeof o.koppel.peil0 !== 'number') return false;
      var a = scherm([0, o.koppel.peil0]), b = scherm([t.w, o.koppel.peil0]);
      return Math.abs(y - a[1]) < 7 && x >= Math.min(a[0], b[0]) - 4 && x <= Math.max(a[0], b[0]) + 4;
    }
    /** 0.8: wat er onder de muis ligt van de koppellijnen: een punt (slepen), het pijltje (omdraaien), het nummer of de lijn (kiezen). */
    function kpPak(x, y) {
      if (!o.koppel) return null;
      var g = kpGrepen.filter(function (q) { return Math.hypot(q.q[0] - x, q.q[1] - y) < 11; })[0];
      if (g) return { soort: 'kp', li: g.li, pi: g.pi };
      var pl = kpPijlen.filter(function (q) { return afst([x, y], q.a, q.b) < 9; })[0];
      if (pl) return { soort: 'kpom', li: pl.li };
      var lb = kpLabels.filter(function (q) { return x >= q.r[0] && x <= q.r[2] && y >= q.r[1] && y <= q.r[3]; })[0];
      if (lb) return { soort: 'kplijn', li: lb.li };
      var hit = null;
      kpLijnen().some(function (l, i) { var pts = (l.punten || [l.p1, l.p2]).map(scherm); for (var j = 1; j < pts.length; j++) if (afst([x, y], pts[j - 1], pts[j]) < 6) { hit = { soort: 'kplijn', li: i }; return true; } return false; });
      return hit;
    }
    function sluitKoppel() {
      if (punten.length < 2) { toast('Een koppellijn heeft minstens twee punten.'); return; }
      var pts = punten; punten = []; muis = null;
      o.koppel.opNieuw(pts);
      teken(); zetHint();
    }
    function maat() {
      var r = houder.getBoundingClientRect();
      W = Math.max(50, r.width); H = Math.max(50, r.height);
      var cw = Math.round(W * dpr), ch = Math.round(H * dpr);
      if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; setTimeout(function () { if (!weg) teken(); }, 0); }   // 1.2.2: de maat zetten wist het beeld: alleen bij een andere maat, en dan meteen opnieuw tekenen
    }
    function passend() {
      if (NA) { zetWereld(NA.veld.passendStand(W, H)); bewaar(); return; }   // 1.2.2 (wens 58b): alle gevels in beeld
      var m = o.koppel && o.koppel.bewerk ? 46 : 16, r = !o.kantoor && W < 700 ? 56 : 0;   // 1.2.3 (T10): met koppellijnen ruimte voor de bolletjes buiten het gebouw   // 1.2.1 (B20): op de telefoon rechts ruimte voor de zoomknoppen, die liggen dan niet over een kozijn
      var mpE = houder.querySelector('.mini-plat'), on = 0;   // 1.2.4: het plattegrondje linksonder ligt niet over de tekening: onderin een strook vrij
      if (mpE) { var hr = houder.getBoundingClientRect(), mr = mpE.getBoundingClientRect(); if (mr.height) on = Math.max(0, hr.bottom - mr.top + 6 - m); }
      s = Math.min((W - 2 * m - r) / t.w, (H - 2 * m - on) / (t.h * KY)); ox = (W - t.w * s) / 2;   /* 1.2.3 (T5): in het midden */ oy = (H - on - t.h * KY * s) / 2; bewaar();
    }
    function bewaar() {
      if (NA) { var w = naastSt(); S.naastStand = { pid: S.projId, sleutel: NA.veld.sleutel, s: w.s, ox: w.ox, oy: w.oy, W: W, H: H }; return; }   // 1.2.2: de stand van het veld, niet die van de losse gevel
      S.doekStand[t.id] = { s: s, ox: ox, oy: oy, W: W, H: H, ky: KY, auto: !!vanzelf };
    }
    function naarTek(x, y) { return [sx((x - ox) / s), (y - oy) / (s * KY)]; }
    function scherm(p) { return [ox + sx(p[0]) * s, oy + p[1] * s * KY]; }
    function ctrl(e) { return !!(e && (e.ctrlKey || e.metaKey)) || !!S.ctrlVast; }
    function echt(a, b) {   // de echte maat van een kader uit de schaal, als tekst
      var m = V.echteMaat(t, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
      return m ? ' (≈ ' + getal(m[0]) + ' x ' + getal(m[1]) + ' mm)' : '';
    }
    function zetHint() {
      var tekst = '', m = o.modus;
      if (m === 'rechthoek') tekst = punten.length ? 'Klik de tweede hoek van het kozijn' + (muis ? echt(punten[0], muis) : '') + '. Esc = stoppen.' : 'Rechthoek: klik een hoek van het kozijn, daarna de hoek er schuin tegenover.';
      else if (m === 'veelhoek') tekst = punten.length < 3 ? 'Veelhoek: klik de hoekpunten van het kozijn (' + punten.length + ' gezet).' : 'Klik op het eerste punt, dubbelklik of Enter om af te sluiten (' + punten.length + ' punten). Esc = stoppen.';
      else if (m === 'rond') tekst = punten.length ? 'Klik een punt op de rand: dan staat de cirkel. Oprekken tot een ovaal: met Bewerken.' : 'Rond kozijn: klik het midden van de cirkel.';
      else if (m === 'lijn') tekst = punten.length ? 'Klik het eind van de lijn. Liggend = tussendorpel (TD), staand = tussenstijl (TS). Hij sluit aan op de kozijnlijn of de TS/TD die hij raakt.' : 'TS / TD: klik in een kozijn het begin van de lijn.';
      else if (m === 'vulling') tekst = 'Vakvulling: klik in een vak en kies wat erin zit (draaiend deel, vast glas ...).';
      else if (m === 'roede') tekst = punten.length ? 'Klik het eind van de roede. Liggend of staand: de app zet hem netjes, alle roeden in het vak gelijk verdeeld.' : 'Roede: klik in een vak het begin van een roede (ruw tekenen mag).';
      else if (m === 'rooster') tekst = 'Rooster: klik in een vak; het ventilatierooster komt over de hele vakbreedte, bovenin het vak.';
      else if (m === 'bewerken') tekst = 'Bewerken: sleep een hoek of rand · ' + (S.ctrlVast ? 'Ctrl vast: rand slepen' : 'Ctrl + rand slepen') + ' = boog · rond: greep = ovaal · binnenin = verplaatsen · TS/TD slepen · Delete = weg';
      else if (m === 'schalen') tekst = punten.length ? 'Klik het tweede punt.' : 'Schalen: klik twee punten waarvan je de echte afstand weet (bv. de breedte van de gevel of een maatlijn).';
      else if (m === 'kiezen' && o.kantoor && S.ctrlVast) tekst = 'Ctrl staat vast: sleep een kozijn naar een nieuwe plek voor een kopie (met een eigen merk); tik = erbij of eraf.';
      else if (m === 'kiezen' && o.kantoor && S.meerKiezen) tekst = 'Meer kiezen: elke tik zet een kozijn erbij of haalt het eraf; een kader slepen kiest alles erin. Sleep een gekozen kozijn: ze gaan allemaal mee.';
      if (o.plattegrond && m === 'lijn') tekst = punten.length ? 'Klik het eind van de lijn: in een plattegrond is het altijd een tussenstijl (TS), dwars op de muur, ook bij een staande of schuine muur.' : 'TS: klik in een kozijn het begin van een lijn dwars over de muur.';
      if (m === 'koppel' && o.koppel && o.koppel.plat) tekst = punten.length < 2 ? 'Koppellijn: klik de punten langs de buitenkant van de gevel, van links naar rechts zoals je er van buiten voor staat (' + punten.length + ' gezet).' : 'Nog een punt (knik of boog), of dubbelklik / Enter = klaar (' + punten.length + ' punten). Esc = stoppen.';
      else if (m === 'koppel' && o.koppel) tekst = punten.length ? 'Klik het rechterpunt: de lijn blijft liggend (op de hoogte van het eerste punt).' : 'Koppellijn in de gevel: klik links het punt dat bij het begin van de lijn in de plattegrond hoort, dan rechts. Liggend, bv. op maaiveld of vloer.';
      else if (m === 'nulpunt') tekst = 'Nulpunt: klik het punt in de plattegrond dat (0, 0, 0) wordt.';
      else if (m === 'kaart') tekst = S.kaartEerste ? 'Op de kaart: klik de tweede hoek (zo ver mogelijk van de eerste) en plak zijn coordinaten.' : 'Op de kaart: klik een hoek van het gebouw en plak daarna zijn coordinaten (bv. 52.650000, 5.400000).';
      else if (m === 'peil0') tekst = 'Peil 0: klik in de gevel op de hoogte van peil 0 (bv. bovenkant afgewerkte vloer). Er komt een groene lijn over de hele gevel; die versleep je daarna met Kiezen.';
      else if (m === 'vlak') tekst = 'Vlak: sleep elke hoek naar een hoek van de gevel (op een schuine foto: de hoeken van het gevelvlak). Binnenin slepen = het hele vlak. De groene onderrand wordt de koppellijn en peil 0.';
      if (m === 'kiezen' && o.koppel && o.koppel.bewerk && o.koppel.lijnen.length && !tekst) tekst = 'Gekleurde lijn = koppellijn (de kleur van de gevel): sleep een punt om hem te verleggen, klik het bolletje met het nummer om hem te wijzigen' + (o.koppel.plat ? ', klik ⇄ op de lijn om de kijkrichting te wisselen.' : '.');
      if (m === 'kiezen' && o.koppel && o.koppel.bewerk && !o.koppel.plat && typeof o.koppel.peil0 === 'number' && !(o.keuze || []).length) tekst = (tekst ? tekst + ' ' : '') + 'Groene lijn = peil 0: sleep hem om hem te verleggen.';   // 1.1 (wens 46)
      if (o.plattegrond && m === 'kiezen' && !tekst) tekst = 'Het blauwe pijltje wijst naar buiten; links en rechts zijn zoals je het van buiten ziet. Klik op het pijltje om het om te draaien.';
      if (m === 'kiezen' && o.kantoor && (o.keuze || []).length > 1) tekst = o.keuze.length + ' gekozen · slepen = samen verplaatsen · Ctrl + slepen = van elk een kopie · pijltjes = een stapje · Delete = weg · Esc = keuze leeg' + (tekst ? ' · ' + tekst : '');
      if (SP) tekst = 'Gezien vanuit binnen (gespiegeld)' + (tekst ? ' · ' + tekst : '');
      hint.textContent = tekst;
      hint.classList.toggle('verborgen', !tekst);
      // 1.2.3 (T10): alleen uitleg (Kiezen met koppellijnen): na 6 seconden of zodra je in het vlak komt weg, zodat hij niets bedekt
      var uitleg = !!tekst && ((m === 'kiezen' && !!o.koppel && !(o.keuze || []).length) || m === 'vlak');   // 1.2.7: ook de uitleg van Vlak gaat weg (hij lag over de bovenste hoeken)
      hint.classList.remove('weg'); clearTimeout(hintKlok);
      if (uitleg) hintKlok = setTimeout(function () { hint.classList.add('weg'); }, 6000);
      hintUitleg = uitleg;
    }
    function pad(pts) { ctx.beginPath(); pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); }
    /** Het kozijn tijdens het slepen: met een andere vorm of een verschoven TS/TO. */
    function tijdelijk(k, geo, lijn) {
      var c = { id: k.id, velden: k.velden, onderdelen: k.onderdelen, geo: geo || k.geo, pts: geo ? V.omtrek(geo) : k.pts, muur: k.muur, aanzicht: k.aanzicht };
      if (lijn) c.onderdelen = k.onderdelen.map(function (x) { if (x.id !== lijn.id) return x; var y = {}, a; for (a in x) if (x.hasOwnProperty(a)) y[a] = x[a]; y.f = lijn.f; y.positie = ''; return y; });
      if (!geo && !k.geo) c.geo = V.geoVan(k);
      return k.muur && o.plattegrond ? V.platIndeling(c) : V.indeling(c);
    }
    function huidig(k) {
      if (sleep && sleep.k === k && bewogen) {
        if (sleep.geo) return tijdelijk(k, sleep.geo, null);
        if (sleep.soort === 'lijn' && sleep.f !== undefined) return tijdelijk(k, null, { id: sleep.seg.id, f: sleep.f });
      }
      return ind(k);
    }
    function teken() {
      if (weg) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = cssKleur('--doek', '#ecebe8'); ctx.fillRect(0, 0, cv.width, cv.height);
      if (NA) {   // 1.2.2 (wens 58b): eerst de andere gevels (en van deze het kader, de naam en het plattegrondje)
        ctx.save(); NA.veld.tekenAlles(ctx, dpr, W, H, naastSt(), { actief: function () { return t.id; }, gekozen: function () { return o.gekozen; } }, t.id, naVraag); ctx.restore();
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
      if (SP) ctx.setTransform(-dpr * s, 0, 0, dpr * s * KY, dpr * (ox + t.w * s), dpr * oy);   // vanuit binnen: links-rechts gespiegeld
      else ctx.setTransform(dpr * s, 0, 0, dpr * s * KY, dpr * ox, dpr * oy);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, t.w, t.h);
      ctx.globalAlpha = ondergrond(t.id);   // 1.0 wens 40: de ondergrond lichter
      if (bg) ctx.drawImage(bg, 0, 0, t.w, t.h);
      if (vec) tekenVector(ctx, vec, s, false);
      ctx.globalAlpha = 1;
      S.frames = (S.frames || 0) + 1; if (!bg && !vec && (t.beeld || t.vector)) S.framesZonder = (S.framesZonder || 0) + 1;   // 1.2.2: voor de toets (een frame zonder ondergrond)
      if (o.voorstellen && S.toonVoorstellen) {
        ctx.setLineDash([6 / s, 4 / s]);
        o.voorstellen.forEach(function (v) {
          pad(v.pts);
          ctx.fillStyle = v === hover ? 'rgba(31,95,168,.22)' : 'rgba(31,95,168,.08)'; ctx.fill();
          ctx.lineWidth = 2 / s; ctx.strokeStyle = '#1f5fa8'; ctx.stroke();
        });
        ctx.setLineDash([]);
      }
      var labels = [];
      o.kozijnen.forEach(function (k) {
        var I = huidig(k), gek = k.id === o.gekozen || !!keuze[k.id];
        pad(I.poly);
        ctx.fillStyle = KLEUR_VLAK[k.status]; ctx.fill();
        if (k.vv) ctx.setLineDash([6 / s, 4 / s]);   // 0.6: vervalt = gestippeld
        ctx.lineWidth = (gek ? 4 : k === hover ? 3 : 2) / s; ctx.strokeStyle = KLEUR[k.status]; ctx.stroke();
        ctx.setLineDash([]);
        if (k.bouw) { ctx.lineWidth = 1.5 / s; ctx.strokeStyle = '#1f5fa8'; pad(I.poly); ctx.save(); ctx.setLineDash([4 / s, 3 / s]); ctx.stroke(); ctx.restore(); }   // 0.6: nieuw op de bouw = blauw
        I.vakken.forEach(function (v) {
          if (!v.vulling) return;
          if (I.frame) { labels.push({ p: [v.c[0], v.c[1]], b: 99, tekst: V.vulTeken(v.vulling.vulling, [0, 0, 1, 1], v.vulling.draait).tekst, midden: true }); return; }   // 0.7: in de plattegrond alleen de naam
          var tk = V.vulTeken(v.vulling.vulling, v.kader, v.vulling.draait);
          ctx.beginPath();
          tk.lijnen.forEach(function (l) { l.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); });
          ctx.lineWidth = 1.3 / s; ctx.strokeStyle = 'rgba(30,30,30,.75)'; ctx.stroke();
          labels.push({ p: [(v.kader[0] + v.kader[2]) / 2, v.kader[3]], b: (v.kader[2] - v.kader[0]) * s, tekst: SP ? V.vulTeken(V.spiegelNaam(v.vulling.vulling), v.kader, v.vulling.draait).tekst : tk.tekst });
        });
        I.lijnen.forEach(function (g) {
          var kies = o.lijn && o.lijn.kid === k.id && o.lijn.oid === g.id;
          ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2);
          ctx.lineWidth = (kies ? 6 : 3.2) / s; ctx.strokeStyle = kies ? '#bf9b5f' : '#3b3326'; ctx.stroke();
        });
        if (!I.frame) {   // 0.7 wens 13 en 14: roeden (gelijk verdeeld) en roosters (bovenin het vak) in de gevel
          V.roedenVan(k, I).forEach(function (x) {
            if (x.vak < 0) return;
            ctx.beginPath();
            V.roedeLijnen(I.vakken[x.vak].kader, V.roedePlekken(x.staand), V.roedePlekken(x.liggend)).forEach(function (l) { ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); });
            ctx.lineWidth = 1.6 / s; ctx.strokeStyle = '#6b5a3e'; ctx.stroke();
          });
          k.onderdelen.forEach(function (oo) {
            if (oo.soort !== 'Ventilatierooster') return;
            var vi = V.roosterVak(oo, I);
            if (vi < 0) return;
            var r = I.vakken[vi].kader, hh = Math.min((r[3] - r[1]) * 0.12, 10 / s);
            ctx.fillStyle = 'rgba(60,60,60,.35)'; ctx.fillRect(r[0], r[1], r[2] - r[0], hh);
            ctx.lineWidth = 1 / s; ctx.strokeStyle = '#3b3326'; ctx.strokeRect(r[0], r[1], r[2] - r[0], hh);
          });
        }
      });
      // 0.8: de koppellijnen; tijdens het slepen de nieuwe ligging. 1.2.2 (wens 64): een doorgetrokken lijn in de kleur van die gevel (geen paars, geen streepjes)
      if (o.koppel) kpLijnen().forEach(function (l, i) {
        var pts = l.punten || [l.p1, l.p2];
        ctx.beginPath(); pts.forEach(function (q, j) { if (j) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.lineWidth = (o.koppel.gekozen === i || kpHover === i ? 6.5 : 4.5) / s; ctx.strokeStyle = kpKleur(l.nr); ctx.stroke();
      });
      // 1.1 (wens 46): de peil-0-lijn van een gevel (groen, gestippeld, over de hele breedte); tijdens het slepen de nieuwe hoogte
      var p0v = peil0Nu();
      if (p0v !== null) { ctx.beginPath(); ctx.moveTo(0, p0v); ctx.lineTo(t.w, p0v); ctx.setLineDash([16 / s, 6 / s, 3 / s, 6 / s]); ctx.lineWidth = 3 / s; ctx.strokeStyle = P0_KLEUR; ctx.stroke(); ctx.setLineDash([]); }
      // kopie of verplaatsen tijdens het slepen (een of meer kozijnen)
      if (sleep && (sleep.soort === 'kopie' || sleep.soort === 'verplaats') && bewogen) {
        ctx.save(); ctx.translate(sleep.dx || 0, sleep.dy || 0);
        o.kozijnen.forEach(function (k) {
          if ((sleep.ids || [sleep.k.id]).indexOf(k.id) < 0) return;
          pad(k.pts); ctx.setLineDash(sleep.soort === 'kopie' ? [6 / s, 4 / s] : []); ctx.lineWidth = 2.5 / s; ctx.strokeStyle = '#bf9b5f'; ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(191,155,95,.18)'; ctx.fill();
        });
        ctx.restore();
      }
      // de hulplijnen van het snappen (dun, gestippeld, over de hele tekening)
      if (snaps.length) {
        ctx.setLineDash([5 / s, 4 / s]); ctx.lineWidth = 1 / s; ctx.strokeStyle = '#1f5fa8';
        snaps.forEach(function (sn) { ctx.beginPath(); if (sn.x !== undefined) { ctx.moveTo(sn.x, 0); ctx.lineTo(sn.x, t.h); } else { ctx.moveTo(0, sn.y); ctx.lineTo(t.w, sn.y); } ctx.stroke(); });
        ctx.setLineDash([]);
      }
      // wat er nu getekend wordt
      if (punten.length) {
        var p2 = punten.slice();
        if (muis) p2.push(muis);
        ctx.beginPath();
        if (o.modus === 'rechthoek' && p2.length === 2) { var a = p2[0], b = p2[1]; ctx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); }
        else if (o.modus === 'rond' && p2.length === 2) { var rr = rondR(p2[0], p2[1]); ctx.ellipse(p2[0][0], p2[0][1], rr[0], rr[1], 0, 0, 2 * Math.PI); }
        else p2.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
        var tk = o.modus === 'schalen' ? '#1f5fa8' : o.modus === 'koppel' ? KP_KLEUR : '#bf9b5f';
        ctx.lineWidth = (o.modus === 'koppel' ? 3 : 2) / s; ctx.strokeStyle = tk; ctx.stroke();
        punten.forEach(function (p) { ctx.fillStyle = tk; ctx.fillRect(p[0] - 4 / s, p[1] - 4 / (s * KY), 8 / s, 8 / (s * KY)); });
      }
      // schermpunten: grepen, merken, vullingen
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (o.modus === 'bewerken' && o.gekozen) o.kozijnen.forEach(function (k) {
        if (k.id !== o.gekozen) return;
        grepen(huidig(k).geo).forEach(function (g) {
          var q = scherm(g.p);
          ctx.beginPath();
          if (g.rond) ctx.arc(q[0], q[1], 5.5, 0, 2 * Math.PI); else ctx.rect(q[0] - 5, q[1] - 5, 10, 10);
          ctx.fillStyle = g.boog ? '#bf9b5f' : '#fff'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#121212'; ctx.stroke();
        });
      });
      if (sleep && sleep.soort === 'ander' && bewogen && NA) {   // 1.2.3 (T14): het kozijn uit een andere gevel tijdens het slepen
        var ab = sleep.h.b, ak = sleep.h.k, ast = naastSt(), adx = sleep.s1[0] - sleep.s0[0], ady = sleep.s1[1] - sleep.s0[1];
        var apts = (ak.pts && ak.pts.length >= 3 ? ak.pts : V.omtrek(V.geoVan(ak))).map(function (q) { var w = NA.veld.wq(ab, q); return [ast.ox + w[0] * ast.s + adx, ast.oy + w[1] * ast.s + ady]; });
        ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = '#1f5fa8'; ctx.fillStyle = 'rgba(31,95,168,.12)'; pad(apts); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      }
      if (sleep && sleep.soort === 'kader' && bewogen && sleep.s1) {   // wens 24: een kader slepen = alles erin kiezen
        var ka = sleep.s0, kb = sleep.s1;
        ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#1f5fa8'; ctx.fillStyle = 'rgba(31,95,168,.10)';
        ctx.fillRect(Math.min(ka[0], kb[0]), Math.min(ka[1], kb[1]), Math.abs(kb[0] - ka[0]), Math.abs(kb[1] - ka[1]));
        ctx.strokeRect(Math.min(ka[0], kb[0]), Math.min(ka[1], kb[1]), Math.abs(kb[0] - ka[0]), Math.abs(kb[1] - ka[1]));
        ctx.setLineDash([]);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
      labels.forEach(function (l) {
        if (l.b < 34) return;
        var q = scherm(l.p), w = ctx.measureText(l.tekst).width + 6;
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(q[0] - w / 2, q[1] - 16, w, 13);
        ctx.fillStyle = '#333'; ctx.fillText(l.tekst, q[0], q[1] - 9);
      });
      // 0.7 (wens 11-rest): in de plattegrond een pijltje op elk kozijn naar buiten; een klik erop draait hem om
      pijlen = [];
      if (o.plattegrond) o.kozijnen.forEach(function (k) {
        var I = huidig(k), F = I.frame, n = F ? F.n : V.muurOud(k), r = kader(I.poly), voet;
        if (F) voet = V.framePunt(F, 0.5, 1);
        else voet = [(r[0] + r[2]) / 2 + n[0] * (r[2] - r[0]) / 2, (r[1] + r[3]) / 2 + n[1] * (r[3] - r[1]) / 2];
        var a = scherm(voet), dx = n[0] * (SP ? -1 : 1), dy = n[1] * KY, L = Math.hypot(dx, dy) || 1;
        dx /= L; dy /= L;
        var b = [a[0] + dx * 30, a[1] + dy * 30], kl = F ? '#1f5fa8' : '#8a857d';
        a = [a[0] + dx * 3, a[1] + dy * 3];
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        ctx.lineWidth = 2.4; ctx.strokeStyle = kl; ctx.setLineDash(F ? [] : [4, 3]); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(b[0] + dx * 2, b[1] + dy * 2); ctx.lineTo(b[0] - dx * 9 - dy * 6, b[1] - dy * 9 + dx * 6); ctx.lineTo(b[0] - dx * 9 + dy * 6, b[1] - dy * 9 - dx * 6); ctx.closePath();
        ctx.fillStyle = kl; ctx.fill();
        pijlen.push({ k: k, a: a, b: b });
      });
      // 0.8: koppellijnen in schermpunten: grepen op de punten, het nummer, in de plattegrond een pijltje naar buiten; het nulpunt
      kpPijlen = []; kpGrepen = []; kpLabels = [];
      if (o.koppel) {
        // 1.2.2 (wens 64): rustig: per lijn een knopje op de lijn (kijkrichting wisselen), een bolletje met het nummer buiten het gebouw aan de kijkkant
        // (verder naar buiten als het een ander bolletje of een lijn zou raken, dan met een dun lijntje erheen); de sleeppunten alleen bij de muis of als de lijn gekozen is
        var kl = kpLijnen(), segs = [], bollen = [], RB = 12;
        kl.forEach(function (l) { var sc = (l.punten || [l.p1, l.p2]).map(scherm); for (var j = 1; j < sc.length; j++) segs.push([sc[j - 1], sc[j]]); });
        // 1.2.4 (U6): ook niet over tekst of lijnen van de tekening zelf (donkere punten onder het bolletje)
        function inkt(r) {
          try {
            var x0 = Math.max(0, Math.round(r[0] * dpr)), y0 = Math.max(0, Math.round(r[1] * dpr)), w = Math.round((r[2] - r[0]) * dpr), hh = Math.round((r[3] - r[1]) * dpr);
            if (w < 1 || hh < 1) return false;
            var d = ctx.getImageData(x0, y0, w, hh).data, n = 0;
            for (var i = 0; i < d.length; i += 4) if (d[i + 3] > 100 && 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2] < 185) n++;   // donker of gekleurd (tekst, lijnen)
            return n > 4 * dpr * dpr;
          } catch (e) { return false; }
        }
        function vrij(q) {
          if (bollen.some(function (b) { return Math.hypot(b[0] - q[0], b[1] - q[1]) < 2 * RB + 5; })) return false;
          if (segs.some(function (g) { return afst(q, g[0], g[1]) < RB + 4; })) return false;
          return !inkt([q[0] - RB - 2, q[1] - RB - 2, q[0] + RB + 2, q[1] + RB + 2]);
        }
        kl.forEach(function (l, i) {
          var pts = l.punten || [l.p1, l.p2], sc = pts.map(scherm), kleur = kpKleur(l.nr);
          if (kpHover === i || o.koppel.gekozen === i || (sleep && sleep.soort === 'kp' && sleep.li === i)) sc.forEach(function (q) {
            ctx.beginPath(); ctx.arc(q[0], q[1], 5.5, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = kleur; ctx.stroke();
          });
          sc.forEach(function (q, j) { kpGrepen.push({ li: i, pi: j, q: q }); });   // pakken kan altijd
          // het midden (over de lengte) voor het knopje en het nummer
          var L = 0, cum = [0]; for (var j = 1; j < pts.length; j++) { L += Math.hypot(pts[j][0] - pts[j - 1][0], (pts[j][1] - pts[j - 1][1]) * KY); cum.push(L); }
          var h = L / 2, a = 0; while (a < pts.length - 2 && cum[a + 1] < h) a++;
          var f = (h - cum[a]) / ((cum[a + 1] - cum[a]) || 1), A = pts[a], B = pts[a + 1], mid = [A[0] + f * (B[0] - A[0]), A[1] + f * (B[1] - A[1])], ms = scherm(mid);
          var dx = (B[0] - A[0]) * (SP ? -1 : 1), dy = (B[1] - A[1]) * KY, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;   // buiten = rechts van de looprichting (y omlaag)
          if (SP) { nx = -nx; ny = -ny; }
          if (!o.koppel.plat) { nx = 0; ny = -1; }   // in de gevel: het bolletje boven de liggende lijn
          if (o.koppel.plat) {   // het knopje op de lijn: de kijkrichting wisselen
            ctx.beginPath(); ctx.arc(ms[0], ms[1], 9, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = kleur; ctx.stroke();
            ctx.font = '700 11px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = kleur; ctx.fillText('⇄', ms[0], ms[1] + 1);
            kpPijlen.push({ li: i, a: ms, b: ms });
          }
          var af0 = o.koppel.plat ? 30 : 24, bq = null, vrijPlek = true;
          for (var stap = 0; stap < 10; stap++) { var dd = af0 + stap * 18; bq = [ms[0] + nx * dd, ms[1] + ny * dd]; if (vrij(bq)) break; }
          if (!vrij(bq)) vrijPlek = false;
          bollen.push(bq);
          var ver = Math.hypot(bq[0] - ms[0], bq[1] - ms[1]);
          if (ver > af0 + 1 || !vrijPlek) { ctx.beginPath(); ctx.moveTo(ms[0] + nx * 10, ms[1] + ny * 10); ctx.lineTo(bq[0] - nx * RB, bq[1] - ny * RB); ctx.lineWidth = 1; ctx.strokeStyle = kleur; ctx.stroke(); }
          ctx.beginPath(); ctx.arc(bq[0], bq[1], RB, 0, 2 * Math.PI); ctx.fillStyle = kleur; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
          var tx = String(l.nr);
          ctx.font = '700 ' + (tx.length > 2 ? 9 : 11) + 'px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText(tx, bq[0], bq[1] + 1);
          kpLabels.push({ li: i, r: [bq[0] - RB, bq[1] - RB, bq[0] + RB, bq[1] + RB] });
          if (!o.koppel.plat) {   // het peil naast het bolletje (de gevel)
            var pt = 'peil ' + (o.koppel.peilVan ? o.koppel.peilVan(l) : getal(l.hoogte || 0));
            ctx.font = '600 11px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = kleur; ctx.fillText(pt, bq[0] + RB + 5, bq[1] + 1); ctx.textAlign = 'center';
          }
        });
        if (o.koppel.plat && o.koppel.nulpunt) {
          var nq = scherm(o.koppel.nulpunt);
          // 1.2.4 (U6): het label waar het vrij is (niet over de spelden K1/K2, een bolletje of tekst van de tekening): boven, links, rechts of onder
          ctx.font = '700 11px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#c62828';
          var ntx = o.koppel.nulpuntEigen ? 'nulpunt' : 'nulpunt (standaard)', nw = ctx.measureText(ntx).width;
          var spelden = (o.koppel.kaart || []).map(function (q) { var kq = scherm([q.u, q.v]); return [kq[0] - 10, kq[1] - 25, kq[0] + 10, kq[1] + 1]; });
          var kand = [];
          [-18, 22, -34, 38, -50].forEach(function (dy) { [0, -(nw / 2 + 14), nw / 2 + 14, -(nw / 2 + 60), nw / 2 + 60].forEach(function (dx) { kand.push([nq[0] + dx, nq[1] + dy]); }); });
          kand.sort(function (p1, p2) { return Math.hypot(p1[0] - nq[0], p1[1] - nq[1]) - Math.hypot(p2[0] - nq[0], p2[1] - nq[1]); });
          var nplek = kand.filter(function (c) {
            var r = [c[0] - nw / 2 - 2, c[1] - 8, c[0] + nw / 2 + 2, c[1] + 8];
            if (r[0] < 2 || r[1] < 2 || r[2] > W - 2 || r[3] > H - 2) return false;   // binnen het vlak
            if (r[0] < nq[0] + 14 && r[2] > nq[0] - 14 && r[1] < nq[1] + 14 && r[3] > nq[1] - 14) return false;   // niet over het kruis
            if (spelden.some(function (s) { return r[0] < s[2] && r[2] > s[0] && r[1] < s[3] && r[3] > s[1]; })) return false;
            if (bollen.some(function (b) { return b[0] + RB > r[0] && b[0] - RB < r[2] && b[1] + RB > r[1] && b[1] - RB < r[3]; })) return false;
            return !inkt(r);
          })[0] || [nq[0], nq[1] - 18];
          ctx.fillText(ntx, nplek[0], nplek[1]);
          ctx.beginPath(); ctx.arc(nq[0], nq[1], 8, 0, 2 * Math.PI); ctx.fillStyle = 'rgba(198,40,40,.18)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#c62828'; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(nq[0] - 12, nq[1]); ctx.lineTo(nq[0] + 12, nq[1]); ctx.moveTo(nq[0], nq[1] - 12); ctx.lineTo(nq[0], nq[1] + 12); ctx.stroke();
        }
        if (o.koppel.plat && o.koppel.kaart && o.koppel.kaart.length) {   // 1.2.3 (wens 82): de punten op de kaart (K1, K2) met een speld
          o.koppel.kaart.forEach(function (q, i) {
            var kq = scherm([q.u, q.v]);
            ctx.beginPath(); ctx.arc(kq[0], kq[1] - 14, 9, 0, 2 * Math.PI); ctx.moveTo(kq[0] - 6, kq[1] - 9); ctx.lineTo(kq[0], kq[1]); ctx.lineTo(kq[0] + 6, kq[1] - 9);
            ctx.fillStyle = '#1f5fa8'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
            ctx.font = '700 10px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText('K' + (i + 1), kq[0], kq[1] - 13);
          });
        }
        vlakGrepen = [];
        var vl = o.koppel.vlak ? (sleep && (sleep.soort === 'vlak' || sleep.soort === 'vlakschuif') && sleep.nieuw ? sleep.nieuw : o.koppel.vlak.punten) : null;
        if (vl && vl.length === 4) {   // 1.2.7 (wens 63): het vlak van de gevel (alleen op de koppelplek): blauw omlijnd, met in Vlak een greep op elke hoek
          var vs = vl.map(scherm), bew = o.modus === 'vlak', goed = KP.vlakGoed(vl);
          pad(vs); ctx.fillStyle = bew ? 'rgba(31,95,168,.10)' : 'rgba(31,95,168,.05)'; ctx.fill();
          ctx.setLineDash(bew ? [] : [7, 5]); ctx.lineWidth = bew ? 2.2 : 1.5; ctx.strokeStyle = goed ? '#1f5fa8' : '#c62828'; ctx.stroke(); ctx.setLineDash([]);
          if (bew) {
            ctx.beginPath(); ctx.moveTo(vs[3][0], vs[3][1]); ctx.lineTo(vs[2][0], vs[2][1]); ctx.lineWidth = 4; ctx.strokeStyle = P0_KLEUR; ctx.stroke();   // de onderrand: koppellijn en peil 0
            vs.forEach(function (q, i) {
              ctx.beginPath(); ctx.arc(q[0], q[1], 9, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#1f5fa8'; ctx.stroke();
              vlakGrepen.push({ i: i, q: q });
            });
          }
        }
        var p0s = peil0Nu();   // 1.1 (wens 46): het label van de peil-0-lijn, links (en een greep)
        if (p0s !== null) {
          var la = scherm([0, p0s]), lb = scherm([t.w, p0s]), lx0 = Math.max(Math.min(la[0], lb[0]), 4) + 4, tx0 = 'peil 0';
          ctx.font = '700 12px "Segoe UI", system-ui, sans-serif'; var w0 = ctx.measureText(tx0).width + 12;
          ctx.fillStyle = P0_KLEUR; ctx.fillRect(lx0, la[1] - 10, w0, 20); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(tx0, lx0 + 6, la[1] + 1); ctx.textAlign = 'center';
        }
      }
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      // 1.2.1 (B20): bij een drukke gevel wordt een merk kleiner dan het kozijn en schuift het op als het een ander merk zou overlappen
      var gezet = [], LETTER = '"Segoe UI", system-ui, sans-serif';
      houder._merkPlek = [];
      // 1.2.6 (T7): de kleinste kozijnen eerst (die hebben het minst ruimte); past het merk niet in het kozijn, dan erboven, eronder of schuin ernaast (zoals Alle gevels)
      o.kozijnen.map(function (k) { var r = kader(huidig(k).poly); return { k: k, a: (r[2] - r[0]) * (r[3] - r[1]) }; }).sort(function (x1, x2) { return x1.a - x2.a; }).map(function (x1) { return x1.k; }).forEach(function (k) {
        var r = kader(huidig(k).poly), q = scherm([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]), ms = merkStijl(k), tx = ms.tx;   // 1.0: de merktekst in de kleur van de fase
        var a = scherm([r[0], r[1]]), b = scherm([r[2], r[3]]), kw = Math.abs(b[0] - a[0]), kh = Math.abs(b[1] - a[1]);
        var fs = 13; ctx.font = '600 13px ' + LETTER;
        var w = ctx.measureText(tx).width + 10, h = 20;
        if (w > kw * 0.95 || h > kh * 0.7) {
          fs = Math.max(9, Math.min(13, Math.floor(13 * Math.min(kw * 0.95 / w, kh * 0.7 / h))));
          ctx.font = '600 ' + fs + 'px ' + LETTER; w = ctx.measureText(tx).width + 6; h = fs + 5;
        }
        var y = null, x = q[0], st = h + 2, buiten = kh / 2 + h / 2 + 2, zij = w / 2 + 2;
        [[0, 0], [0, st], [0, -st], [0, 2 * st], [0, -2 * st], [0, -buiten, 1], [0, buiten, 1], [zij, -buiten, 1], [-zij, -buiten, 1], [zij, buiten, 1], [-zij, buiten, 1]].some(function (d) {
          if (!d[2] && d[1] && Math.abs(d[1]) > Math.max(0, kh / 2 - h / 2)) return false;   // binnen het eigen kozijn opschuiven; 1.2.6 (T7): of erbuiten
          var x0 = q[0] + d[0] - w / 2, y0 = q[1] + d[1] - h / 2;
          if (gezet.some(function (g) { return x0 < g[0] + g[2] && x0 + w > g[0] && y0 < g[1] + g[3] && y0 + h > g[1]; })) return false;
          x = q[0] + d[0]; y = q[1] + d[1]; return true;
        });
        if (y === null) { if (o.kantoor) y = q[1]; else return; }   // geen plek zonder overlap: dit merk pas bij inzoomen (de lijst eronder noemt ze allemaal)
        gezet.push([x - w / 2, y - h / 2, w, h]);
        ctx.fillStyle = ms.vul; ctx.fillRect(x - w / 2, y - h / 2, w, h);
        ctx.strokeStyle = ms.rand; ctx.lineWidth = ms.fase ? 2 : 1; ctx.strokeRect(x - w / 2 + .5, y - h / 2 + .5, w - 1, h - 1);
        ctx.fillStyle = ms.tekst; ctx.fillText(tx, x, y + 1);
        houder._merkPlek.push({ merk: k.merk, r: [x - w / 2, y - h / 2, x + w / 2, y + h / 2], kozijn: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] });   // 1.2.6 (T7): voor de toets
      });
      ctx.font = '600 13px ' + LETTER;
    }
    /** Een cirkel op het scherm (rond in de echte verhouding): de stralen in tekeningeenheden. */
    function rondR(c, p) { var d = Math.hypot((p[0] - c[0]) * s, (p[1] - c[1]) * s * KY); return [d / s, d / (s * KY)]; }
    /** De grepen van een vorm: hoeken (vierkant), midden van een rand of top van een boog (rond, goud bij een boog), ellips (vier). */
    function grepen(g) {
      if (g.soort === 'ellips') {   // 1.0 wens 37: de grepen draaien mee met een schuin ovaal; de gouden greep boven = draaien
        var ea = (Number(g.hoek) || 0) * Math.PI / 180, u = [Math.cos(ea), Math.sin(ea)], v = [-Math.sin(ea), Math.cos(ea)], c0 = g.c;
        function pt(fu, fv) { return [c0[0] + u[0] * fu + v[0] * fv, c0[1] + u[1] * fu + v[1] * fv]; }
        return [{ p: pt(g.rx, 0), kant: 'r' }, { p: pt(-g.rx, 0), kant: 'l' }, { p: pt(0, -g.ry), kant: 'b' }, { p: pt(0, g.ry), kant: 'o' }, { p: pt(0, -g.ry - 26 / s), kant: 'draai', rond: true, boog: true }];
      }
      var h = g.hoeken, r = [];
      h.forEach(function (p, i) { r.push({ p: p, hoek: i }); });
      h.forEach(function (p, i) {
        var q = h[(i + 1) % h.length], n = V.normaal(h, i), pijl = Number((g.bogen || {})[i]) || 0;
        r.push({ p: [(p[0] + q[0]) / 2 + n[0] * pijl, (p[1] + q[1]) / 2 + n[1] * pijl], rand: i, rond: true, boog: !!pijl });
      });
      return r;
    }
    function afst(p, a, b) {
      var dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
      return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
    }
    /** Wat er onder de muis ligt in Bewerken: greep, rand, TS/TO of het kozijn zelf (eerst het gekozen kozijn). */
    function pak(x, y) {
      var m = [x, y], lijst = o.kozijnen.filter(function (k) { return !o.magBewerken || o.magBewerken(k); }).sort(function (a, b) { return (b.id === o.gekozen) - (a.id === o.gekozen); }), i, r = null;
      for (i = 0; i < lijst.length && !r; i++) {
        var k = lijst[i], I = ind(k), g = I.geo;
        grepen(g).some(function (q) { if (Math.hypot(scherm(q.p)[0] - x, scherm(q.p)[1] - y) < 11) { r = q.kant ? { soort: 'ellips', k: k, kant: q.kant } : q.hoek !== undefined ? { soort: 'hoek', k: k, i: q.hoek } : { soort: 'rand', k: k, i: q.rand }; return true; } return false; });
        if (!r && g.soort === 'hoeken') g.hoeken.some(function (p, j) { if (afst(m, scherm(p), scherm(g.hoeken[(j + 1) % g.hoeken.length])) < 7 && !Number((g.bogen || {})[j])) { r = { soort: 'rand', k: k, i: j }; return true; } return false; });
      }
      for (i = 0; i < lijst.length && !r; i++) ind(lijst[i]).lijnen.some(function (g) { if (afst(m, scherm([g.x1, g.y1]), scherm([g.x2, g.y2])) < 7) { r = { soort: 'lijn', k: lijst[i], seg: g }; return true; } return false; });
      if (!r) { var k2 = raak(x, y); if (k2 && k2.id) r = { soort: 'romp', k: k2 }; }
      return r;
    }
    function raak(x, y) {
      var p = naarTek(x, y), tol = 8 / s, beste = null, bopp = Infinity;
      o.kozijnen.forEach(function (k) {
        var r = kader(k.pts);
        var klein = (r[2] - r[0]) * s < 30 || (r[3] - r[1]) * s * KY < 30;   // smal kozijn (bv. in een plattegrond): ook net ernaast telt
        var inKader = p[0] >= r[0] - tol && p[0] <= r[2] + tol && p[1] >= r[1] - tol / KY && p[1] <= r[3] + tol / KY;
        var in1 = inVeelhoek(p[0], p[1], k.pts) || (klein && inKader);
        var opp = (r[2] - r[0]) * (r[3] - r[1]);
        if (in1 && opp < bopp) { beste = k; bopp = opp; }
      });
      if (beste) return beste;
      if (o.voorstellen && S.toonVoorstellen)
        o.voorstellen.forEach(function (v) { var r = kader(v.pts), opp = (r[2] - r[0]) * (r[3] - r[1]); if (inVeelhoek(p[0], p[1], v.pts) && opp < bopp) { beste = v; bopp = opp; } });
      return beste;
    }
    function klik(x, y, e) {
      var p = naarTek(x, y), k;
      if (o.modus === 'nulpunt' && o.koppel) { o.koppel.opNulpunt(p); return; }   // 0.8
      if (o.modus === 'kaart' && o.koppel && o.koppel.opKaart) { o.koppel.opKaart(p); return; }   // 1.2.3 (wens 82)
      if (o.modus === 'peil0' && o.koppel && !o.koppel.plat && o.koppel.opPeil0) { o.koppel.opPeil0(p[1]); return; }   // 1.1 (wens 46)
      if (o.modus === 'koppel' && o.koppel) {   // 0.8: gevel: twee klikken, liggend; plattegrond: punten tot dubbelklik of Enter
        if (!o.koppel.plat) {
          if (!punten.length) { punten.push(p); teken(); zetHint(); return; }
          var ka = punten[0], kb = [p[0], ka[1]];
          punten = []; muis = null;
          if (Math.abs(kb[0] - ka[0]) * s < 8) toast('De koppellijn is te kort: klik twee punten naast elkaar.');
          else o.koppel.opNieuw([ka, kb]);
          teken(); zetHint(); return;
        }
        if (punten.length >= 2) { var ke = punten[punten.length - 1]; if (Math.hypot((ke[0] - p[0]) * s, (ke[1] - p[1]) * s * KY) < 10) { sluitKoppel(); return; } }
        punten.push(p); teken(); zetHint(); return;
      }
      if (o.modus === 'kiezen' && o.koppel && o.koppel.bewerk) {   // 0.8: het pijltje (omdraaien) of het nummer / de lijn (wijzigen)
        var kh = kpPak(x, y);
        if (kh && kh.soort === 'kpom') { o.koppel.opOm(kh.li); return; }
        if (kh) { o.koppel.opKies(kh.li); return; }
      }
      if (o.plattegrond && o.opMuur && (o.modus === 'kiezen' || o.modus === 'bewerken') && !punten.length) {   // 0.7: klik op een pijltje = de buitenzijde omdraaien
        var pl = pijlen.filter(function (q) { return afst([x, y], q.a, q.b) < 10; })[0];
        if (pl) { o.opMuur(pl.k); return; }
      }
      if (o.modus === 'roede') {   // 0.7 wens 13: twee klikken in een vak; liggend of staand, de app verdeelt de roeden gelijk over het vak
        if (!punten.length) {
          k = raak(x, y);
          if (!k || !k.id) { toast('Klik in een vak van een kozijn om een roede te tekenen.'); return; }
          lijnK = k; punten.push(p); teken(); zetHint(); return;
        }
        var kr = lijnK, rd = V.nieuweRoede(ind(kr), punten[0], p);
        punten = []; muis = null; lijnK = null;
        if (rd) o.opRoede(kr, rd); else toast('Teken de roede binnen een vak van het kozijn.');
        teken(); zetHint(); return;
      }
      if (o.modus === 'rooster') {   // 0.7 wens 14: klik in een vak: het rooster komt over de hele vakbreedte bovenin
        k = raak(x, y);
        if (!k || !k.id) { toast('Klik in een vak van een kozijn.'); return; }
        var I3 = ind(k), vi3 = V.vakBij(I3.vakken, p[0], p[1]);
        if (vi3 >= 0) o.opRooster(k, I3, vi3);
        return;
      }
      if (o.modus === 'rechthoek') {
        punten.push(p);
        if (punten.length === 2) {
          var a = punten[0], b = punten[1];
          punten = []; muis = null;
          if (Math.abs(a[0] - b[0]) * s < 4 || Math.abs(a[1] - b[1]) * s * KY < 4) { toast('Die rechthoek is te klein. Klik twee hoeken schuin tegenover elkaar.'); teken(); zetHint(); return; }
          var x1 = Math.min(a[0], b[0]), x2 = Math.max(a[0], b[0]), y1 = Math.min(a[1], b[1]), y2 = Math.max(a[1], b[1]);
          var hk = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
          o.opVorm('rechthoek', hk, { soort: 'hoeken', hoeken: hk, bogen: {} });
        }
        teken(); zetHint(); return;
      }
      if (o.modus === 'rond') {
        punten.push(p);
        if (punten.length === 2) {
          var c = punten[0], rr = rondR(c, p);
          punten = []; muis = null;
          if (rr[0] * s < 4) { toast('Die cirkel is te klein. Klik het midden en dan een punt op de rand.'); teken(); zetHint(); return; }
          o.opVorm('rond', null, { soort: 'ellips', c: c, rx: rr[0], ry: rr[1] });
        }
        teken(); zetHint(); return;
      }
      if (o.modus === 'veelhoek') {
        if (punten.length) p = rechtZet(punten[punten.length - 1], p, e);   // 1.0 wens 36: bijna liggend of staand = precies; met Ctrl in stappen van 45 graden
        if (punten.length >= 3) { var e0 = punten[0]; if (Math.abs(e0[0] - p[0]) * s < 12 && Math.abs(e0[1] - p[1]) * s * KY < 12) { sluitVeelhoek(); return; } }
        punten.push(p); teken(); zetHint(); return;
      }
      if (o.modus === 'schalen') {
        punten.push(p);
        if (punten.length === 2) { var q1 = punten[0]; punten = []; muis = null; teken(); zetHint(); o.opSchaal(q1, p); return; }
        teken(); zetHint(); return;
      }
      if (o.modus === 'lijn') {
        if (!punten.length) {
          k = raak(x, y);
          if (!k || !k.id) { toast(o.plattegrond ? 'Klik in een kozijn (of er vlak naast) om een tussenstijl te tekenen.' : 'Klik in een kozijn om een tussenstijl of tussendorpel te tekenen.'); return; }
          lijnK = k; punten.push(p); teken(); zetHint(); return;
        }
        var I = ind(lijnK), l = I.frame ? V.platLijn(I, punten[0], p) : V.nieuweLijn(I.poly, I.R, I.lijnen, punten[0], p), kk = lijnK;   // 0.7: in de plattegrond is elke lijn dwars op de muur een TS
        punten = []; muis = null; lijnK = null;
        if (l) o.opLijn(kk, l); else toast('Deze lijn ligt niet in het kozijn.');
        teken(); zetHint(); return;
      }
      if (o.modus === 'vulling') {
        k = raak(x, y);
        if (!k || !k.id) { toast('Klik in een vak van een kozijn.'); return; }
        var I2 = ind(k);
        o.opVak(k, I2, I2.frame ? V.platVak(I2, V.framePlek(I2.frame, p)[0]) : V.vakBij(I2.vakken, p[0], p[1]));
        return;
      }
      if (o.modus === 'bewerken') {
        var h = pak(x, y);
        if (h && h.soort === 'lijn') { o.opLijnKies(h.k, h.seg); return; }
        var rk = h || o.kantoor ? null : raak(x, y);   // de bouw: een kozijn van kantoor aantikken geeft een melding
        o.opKozijn(h ? h.k : rk && rk.id ? rk : null);
        return;
      }
      var r = raak(x, y);
      var erbij = o.kantoor && o.modus === 'kiezen' && (ctrl(e) || S.meerKiezen);   // wens 24: Ctrl + klik (of Meer kiezen) = erbij of eraf
      if (r && r.pts && r.id) o.opKozijn(r, erbij);
      else if (r) o.opVoorstel(r);
      else o.opKozijn(null, erbij);
    }
    /** 1.0 wens 36: een lijn van de veelhoek die tot 3 graden van liggend of staand afwijkt, precies recht; met Ctrl (of Ctrl vast) alleen stappen van 45 graden. */
    function rechtZet(a, p, e) {
      var dx = (p[0] - a[0]) * s * (SP ? -1 : 1), dy = (p[1] - a[1]) * s * KY, L = Math.hypot(dx, dy);
      if (L < 1e-9) return p;
      var hk = Math.atan2(dy, dx) * 180 / Math.PI, c45 = e && ctrl(e), stap = c45 ? 45 : 90, doel = Math.round(hk / stap) * stap;
      if (!c45 && Math.abs(hk - doel) > 3) return p;
      if (!c45 || doel % 90 === 0) return Math.abs(doel) % 180 === 0 ? [p[0], a[1]] : [a[0], p[1]];
      var r = doel * Math.PI / 180, Lp = Math.abs(dx * Math.cos(r) + dy * Math.sin(r));
      return [a[0] + Lp * Math.cos(r) / s * (SP ? -1 : 1), a[1] + Lp * Math.sin(r) / (s * KY)];
    }
    function sluitVeelhoek() {
      if (punten.length < 3) return;
      var pts = punten; punten = []; muis = null;
      o.opVorm('veelhoek', pts, { soort: 'hoeken', hoeken: pts, bogen: {} });
      teken(); zetHint();
    }
    function zoom(f, x, y) {
      var ns = Math.max(0.0005, Math.min(s * f, 400));
      var p = naarTek(x, y);
      s = ns; ox = x - sx(p[0]) * s; oy = y - p[1] * s * KY;
      bewaar(); teken();
    }
    /** Slepen in Bewerken of met Ctrl: de nieuwe vorm uitrekenen. */
    /** 0.5 (wens 15/24): snappen op de randen van de buurkozijnen (en de eigen hoeken), binnen ongeveer 8 schermpunten.
        xs, ys = de randen die bewegen (tekeningeenheden); geeft de verschuiving [dx, dy] die nodig is, en zet de hulplijnen. */
    function snapBuren(xs, ys, zonder, eigen) {
      var kx = [], ky = [], tol = 8 / s;
      o.kozijnen.forEach(function (k) { if (zonder[k.id]) return; var r = kader(k.pts); kx.push(r[0], r[2]); ky.push(r[1], r[3]); });
      (eigen || []).forEach(function (q) { kx.push(q[0]); ky.push(q[1]); });
      var bx = null, by = null;
      xs.forEach(function (x) { var sn = V.snap(x, kx, tol); if (sn.op !== null && (bx === null || Math.abs(sn.w - x) < Math.abs(bx.d))) bx = { d: sn.w - x, w: sn.w }; });
      ys.forEach(function (y) { var sn = V.snap(y, ky, tol / KY); if (sn.op !== null && (by === null || Math.abs(sn.w - y) < Math.abs(by.d))) by = { d: sn.w - y, w: sn.w }; });
      snaps = [];
      if (bx) snaps.push({ x: bx.w }); if (by) snaps.push({ y: by.w });
      return [bx ? bx.d : 0, by ? by.d : 0];
    }
    function sleepNaar(p) {
      var d = [p[0] - sleep.p0[0], p[1] - sleep.p0[1]], g0 = sleep.g0, k = sleep.k, zonder = {};
      snaps = [];
      if (sleep.soort === 'kader' || sleep.soort === 'ander') { sleep.s1 = scherm(p); return; }
      if (sleep.soort === 'peil0') { sleep.v = Math.max(0, Math.min(t.h, p[1])); return; }   // 1.1 (wens 46)
      if (sleep.soort === 'vlak') { sleep.nieuw = sleep.oud.map(function (q, j) { return j === sleep.i ? [Math.max(0, Math.min(t.w, q[0] + d[0])), Math.max(0, Math.min(t.h, q[1] + d[1]))] : q.slice(); }); return; }   // 1.2.7 (wens 63): een hoek los
      if (sleep.soort === 'vlakschuif') { sleep.nieuw = sleep.oud.map(function (q) { return [q[0] + d[0], q[1] + d[1]]; }); return; }   // het hele vlak
      if (sleep.soort === 'kp') {   // 0.8: koppellijn: in de gevel blijft hij liggend
        var l = JSON.parse(JSON.stringify(sleep.l0)), dd = d;
        if (l.punten) l.punten = l.punten.map(function (q, j) { return sleep.pi < 0 || sleep.pi === j ? [q[0] + dd[0], q[1] + dd[1]] : q; });
        else if (sleep.pi === 0) { l.p1 = [l.p1[0] + dd[0], l.p1[1] + dd[1]]; l.p2 = [l.p2[0], l.p1[1]]; }
        else if (sleep.pi === 1) { l.p2 = [l.p2[0] + dd[0], l.p2[1] + dd[1]]; l.p1 = [l.p1[0], l.p2[1]]; }
        else { l.p1 = [l.p1[0] + dd[0], l.p1[1] + dd[1]]; l.p2 = [l.p2[0] + dd[0], l.p2[1] + dd[1]]; }
        sleep.lijn = l; return;
      }
      if (sleep.soort === 'kopie' || sleep.soort === 'verplaats') {
        // snappen gemeten vanaf het kozijn dat je vasthoudt, op de buren die niet meegaan
        var rk = kader(k.pts);
        (sleep.soort === 'verplaats' ? sleep.ids : []).forEach(function (id) { zonder[id] = true; });
        zonder[k.id] = true;
        var c = snapBuren([rk[0] + d[0], rk[2] + d[0]], [rk[1] + d[1], rk[3] + d[1]], zonder);
        sleep.dx = d[0] + c[0]; sleep.dy = d[1] + c[1]; return;
      }
      if (sleep.soort === 'romp') {
        var rr = V.romp(g0); zonder[k.id] = true;
        var c2 = snapBuren([rr[0] + d[0], rr[2] + d[0]], [rr[1] + d[1], rr[3] + d[1]], zonder);
        sleep.geo = V.verschuif(g0, d[0] + c2[0], d[1] + c2[1]); return;
      }
      if (!sleep.gesnapt && (sleep.soort === 'hoek' || (sleep.soort === 'rand' && !sleep.boog) || (sleep.soort === 'ellips' && sleep.kant !== 'draai' && !sleep.ctrl && !g0.hoek))) {
        // eerst zonder snappen uitrekenen, dan de bewegende rand(en) op een buur of een eigen hoek laten springen
        sleep.gesnapt = true;
        sleepNaar(p);
        var ng = sleep.geo, eig = [], bx = [], by = [];
        sleep.gesnapt = false;
        if (!ng) return;
        zonder[k.id] = true;
        if (ng.soort === 'hoeken') {
          var oud = g0.hoeken;
          ng.hoeken.forEach(function (q, i) { var o0 = oud[i] || q; if (Math.abs(q[0] - o0[0]) > 1e-9) bx.push(q[0]); if (Math.abs(q[1] - o0[1]) > 1e-9) by.push(q[1]); });
          oud.forEach(function (q, i) { if (ng.hoeken[i] && Math.abs(ng.hoeken[i][0] - q[0]) < 1e-9 && Math.abs(ng.hoeken[i][1] - q[1]) < 1e-9) eig.push(q); });
        } else { var re = V.romp(ng); if (sleep.kant === 'r') bx.push(re[2]); if (sleep.kant === 'l') bx.push(re[0]); if (sleep.kant === 'o') by.push(re[3]); if (sleep.kant === 'b') by.push(re[1]); }
        var c3 = snapBuren(bx, by, zonder, eig);
        if (c3[0] || c3[1]) { var sn = snaps; sleep.gesnapt = true; sleepNaar([p[0] + c3[0], p[1] + c3[1]]); sleep.gesnapt = false; snaps = sn; }
        return;
      }
      if (sleep.soort === 'lijn') {
        var R = ind(k).R, FF = ind(k).frame, f = FF ? V.framePlek(FF, p)[0] : sleep.seg.soort === 'TS' ? (p[0] - R.x1) / (R.x2 - R.x1) : (R.yb - p[1]) / (R.yb - R.yt);
        if (!FF) { var fh = V.hoekSnap(ind(k).poly, R, sleep.seg.soort, f, 10 / (s * (sleep.seg.soort === 'TS' ? Math.abs(R.x2 - R.x1) : Math.abs(R.yb - R.yt) * KY) || 1)); if (fh !== null) f = fh; }   // 0.8 wens 28: op een hoek van de omtrek
        sleep.f = Math.round(Math.max(0.03, Math.min(0.97, f)) * 10000) / 10000; return;
      }
      if (sleep.soort === 'ellips' && (sleep.kant === 'draai' || sleep.ctrl || g0.hoek)) {   // 1.0 wens 37: draaien, Ctrl = gelijkmatig groter/kleiner, of een kant van een schuin ovaal
        var ea2 = (Number(g0.hoek) || 0) * Math.PI / 180, uu = [Math.cos(ea2), Math.sin(ea2)], vv = [-Math.sin(ea2), Math.cos(ea2)], dp = [p[0] - g0.c[0], p[1] - g0.c[1]];
        if (sleep.kant === 'draai') {
          var hk = Math.atan2(dp[1], dp[0]) * 180 / Math.PI + 90;
          if (sleep.ctrl) hk = Math.round(hk / 15) * 15;   // met Ctrl in stappen van 15 graden
          sleep.geo = { soort: 'ellips', c: g0.c.slice(), rx: g0.rx, ry: g0.ry, hoek: Math.round(hk * 10) / 10 }; return;
        }
        if (sleep.ctrl) {
          var gp = grepen(g0).filter(function (q) { return q.kant === sleep.kant; })[0].p, d0 = Math.hypot(gp[0] - g0.c[0], gp[1] - g0.c[1]) || 1, fct = Math.max(0.05, Math.hypot(dp[0], dp[1]) / d0);
          sleep.geo = { soort: 'ellips', c: g0.c.slice(), rx: g0.rx * fct, ry: g0.ry * fct, hoek: g0.hoek || 0 }; return;
        }
        var lx = dp[0] * uu[0] + dp[1] * uu[1], ly = dp[0] * vv[0] + dp[1] * vv[1], a1 = -g0.rx, a2 = g0.rx, b1 = -g0.ry, b2 = g0.ry, mn = 4 / s;
        if (sleep.kant === 'r') a2 = Math.max(a1 + mn, lx); if (sleep.kant === 'l') a1 = Math.min(a2 - mn, lx);
        if (sleep.kant === 'o') b2 = Math.max(b1 + mn, ly); if (sleep.kant === 'b') b1 = Math.min(b2 - mn, ly);
        var mu = (a1 + a2) / 2, mv = (b1 + b2) / 2;
        sleep.geo = { soort: 'ellips', c: [g0.c[0] + uu[0] * mu + vv[0] * mv, g0.c[1] + uu[1] * mu + vv[1] * mv], rx: (a2 - a1) / 2, ry: (b2 - b1) / 2, hoek: g0.hoek }; return;
      }
      if (sleep.soort === 'ellips') {
        var x1 = g0.c[0] - g0.rx, x2 = g0.c[0] + g0.rx, y1 = g0.c[1] - g0.ry, y2 = g0.c[1] + g0.ry, min = 4 / s;
        if (sleep.kant === 'r') x2 = Math.max(x1 + min, p[0]); if (sleep.kant === 'l') x1 = Math.min(x2 - min, p[0]);
        if (sleep.kant === 'o') y2 = Math.max(y1 + min, p[1]); if (sleep.kant === 'b') y1 = Math.min(y2 - min, p[1]);
        sleep.geo = { soort: 'ellips', c: [(x1 + x2) / 2, (y1 + y2) / 2], rx: (x2 - x1) / 2, ry: (y2 - y1) / 2 }; return;
      }
      var h = g0.hoeken.map(function (q) { return [q[0], q[1]]; }), bogen = JSON.parse(JSON.stringify(g0.bogen || {})), i = sleep.i, nn = h.length, j = (i + 1) % nn;
      if (sleep.soort === 'hoek') {
        if (V.isRechthoek(g0.hoeken)) {
          [(i + nn - 1) % nn, j].forEach(function (b) { if (g0.hoeken[b][0] === g0.hoeken[i][0]) h[b][0] = p[0]; if (g0.hoeken[b][1] === g0.hoeken[i][1]) h[b][1] = p[1]; });
          h[i] = [p[0], p[1]];
        } else h[i] = [g0.hoeken[i][0] + d[0], g0.hoeken[i][1] + d[1]];
      } else if (sleep.soort === 'rand') {
        var n = V.normaal(g0.hoeken, i);
        if (sleep.boog) {
          var mid = [(h[i][0] + h[j][0]) / 2, (h[i][1] + h[j][1]) / 2], pijl = (p[0] - mid[0]) * n[0] + (p[1] - mid[1]) * n[1], c = Math.hypot(h[j][0] - h[i][0], h[j][1] - h[i][1]);
          if (Math.abs(pijl) * s < 5) delete bogen[i]; else bogen[i] = Math.max(-c, Math.min(c, pijl));
        } else {
          var tt = d[0] * n[0] + d[1] * n[1];
          h[i] = [h[i][0] + n[0] * tt, h[i][1] + n[1] * tt]; h[j] = [h[j][0] + n[0] * tt, h[j][1] + n[1] * tt];
        }
      }
      sleep.geo = { soort: 'hoeken', hoeken: h, bogen: bogen };
    }
    function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function af(e) {
      var p = pos(e);
      cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
      wijs[e.pointerId] = p;
      var ids = Object.keys(wijs);
      if (ids.length === 1) {
        start = { x: p[0], y: p[1], ox: ox, oy: oy }; bewogen = false; sleep = null; snaps = [];
        if (NA && !punten.length) {   // 1.2.2 (wens 58b): in een andere gevel: tekenen gaat daar verder (die gevel wordt de gevel waarin je werkt), slepen schuift het veld
          start.ander = anderOp(p[0], p[1]);
          start.buiten = !binnenEigen(p[0], p[1]);
          if (start.ander && o.modus !== 'kiezen' && o.modus !== 'bewerken') { var ad = start.ander; wijs = {}; start = null; NA.wissel(ad.b.t.id, [e.clientX, e.clientY]); return; }
          // 1.2.3 (T14): slepen op een kozijn in een andere gevel = dat kozijn verplaatsen (niet het veld schuiven)
          if (start.ander && start.ander.soort === 'kozijn' && o.kantoor && o.modus === 'kiezen' && !ctrl(e) && e.pointerType === 'mouse' && NA.verplaats) sleep = { soort: 'ander', h: start.ander, s0: [p[0], p[1]], s1: [p[0], p[1]], p0: naarTek(p[0], p[1]) };
        }
        if (o.koppel && o.koppel.vlak && o.modus === 'vlak') {   // 1.2.7 (wens 63): een hoek van het vlak slepen (elke hoek los), of binnenin het hele vlak
          var vg = vlakGrepen.filter(function (q) { return Math.hypot(q.q[0] - p[0], q.q[1] - p[1]) < (e.pointerType === 'mouse' ? 13 : 24); })[0];
          if (vg) sleep = { soort: 'vlak', i: vg.i, p0: naarTek(p[0], p[1]), oud: o.koppel.vlak.punten.map(function (q) { return q.slice(); }) };
          else if (vlakGrepen.length === 4 && inVeelhoek(p[0], p[1], vlakGrepen.map(function (q) { return q.q; }))) sleep = { soort: 'vlakschuif', p0: naarTek(p[0], p[1]), oud: o.koppel.vlak.punten.map(function (q) { return q.slice(); }) };
        }
        if (o.koppel && o.koppel.bewerk && o.modus === 'kiezen') {   // 0.8: een punt van een koppellijn slepen, of de lijn zelf
          var kh = kpPak(p[0], p[1]);
          // 1.1 (wens 46): een greep van een koppellijn gaat voor, dan de peil-0-lijn (ligt vaak vlak bij de koppellijn), dan de koppellijn zelf
          if (kh && kh.soort === 'kp') sleep = { soort: 'kp', li: kh.li, pi: kh.pi, p0: naarTek(p[0], p[1]), l0: JSON.parse(JSON.stringify(o.koppel.lijnen[kh.li])) };
          else if (opPeil0Lijn(p[0], p[1])) sleep = { soort: 'peil0', p0: naarTek(p[0], p[1]), v: o.koppel.peil0 };
          else if (kh && kh.soort === 'kplijn') sleep = { soort: 'kp', li: kh.li, pi: -1, p0: naarTek(p[0], p[1]), l0: JSON.parse(JSON.stringify(o.koppel.lijnen[kh.li])) };
        }
        if (!sleep && o.kantoor && o.modus === 'kiezen') {
          var k = raak(p[0], p[1]), pan = e.button === 1 || e.shiftKey;
          if (k && k.id && !pan && (ctrl(e) || keuze[k.id] || e.pointerType === 'mouse')) {   // 1.2.3 (T14): slepen op een kozijn = dat kozijn verplaatsen, ook als het nog niet gekozen was; schuiven alleen buiten de kozijnen
            // wens 24: een gekozen kozijn slepen = de hele keuze mee; met Ctrl = van elk een kopie (wens 5). Een niet-gekozen kozijn slepen = de tekening schuiven (zoals 0.4)
            var ids2 = keuze[k.id] ? (o.keuze || []).slice() : [k.id];
            sleep = { soort: ctrl(e) ? 'kopie' : 'verplaats', k: k, ids: ids2, p0: naarTek(p[0], p[1]) };
          } else if (!pan && (e.pointerType === 'mouse' || S.meerKiezen) && !k && !(NA && start.buiten)) sleep = { soort: 'kader', s0: [p[0], p[1]], p0: naarTek(p[0], p[1]), erbij: ctrl(e) || S.meerKiezen };
        }
        if ((o.kantoor || o.bouwTekenen) && o.modus === 'bewerken') {
          var h = pak(p[0], p[1]);
          if (h) { sleep = h; sleep.p0 = naarTek(p[0], p[1]); sleep.g0 = ind(h.k).geo; sleep.boog = h.soort === 'rand' && ctrl(e); sleep.ctrl = ctrl(e); }
        }
      }
      if (ids.length === 2) {
        sleep = null;
        var a = wijs[ids[0]], b = wijs[ids[1]];
        knijp = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s: s, ox: ox, oy: oy };
        bewogen = true;
      }
    }
    function beweeg(e) {
      var p = pos(e);
      if (wijs[e.pointerId]) wijs[e.pointerId] = p;
      var ids = Object.keys(wijs);
      if (ids.length >= 2 && knijp) {
        var a = wijs[ids[0]], b = wijs[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        var ns = Math.max(0.0005, Math.min(knijp.s * d / knijp.d, 400));
        var tp = [(knijp.m[0] - knijp.ox) / knijp.s, (knijp.m[1] - knijp.oy) / (knijp.s * KY)];
        s = ns; ox = m[0] - tp[0] * s; oy = m[1] - tp[1] * s * KY;
        bewaar(); teken(); return;
      }
      if (ids.length === 1 && start) {
        var dx = p[0] - start.x, dy = p[1] - start.y;
        if (!bewogen && Math.abs(dx) + Math.abs(dy) > (sleep ? 4 : 7)) bewogen = true;
        if (bewogen && sleep) { sleepNaar(naarTek(p[0], p[1])); teken(); return; }
        if (bewogen) { ox = start.ox + dx; oy = start.oy + dy; bewaar(); teken(); return; }
      }
      if (o.modus !== 'kiezen' && o.modus !== 'bewerken' && punten.length) { muis = naarTek(p[0], p[1]); if (o.modus === 'veelhoek') muis = rechtZet(punten[punten.length - 1], muis, e); if (o.modus === 'koppel' && o.koppel && !o.koppel.plat) muis[1] = punten[0][1]; teken(); if (o.modus === 'rechthoek') zetHint(); }
      else if (e.pointerType === 'mouse' && (o.modus === 'kiezen' || o.modus === 'bewerken')) {
        if (o.koppel && o.modus === 'kiezen') {   // 1.2.2 (wens 64): de sleeppunten van een koppellijn alleen als de muis erop staat
          var kh0 = kpPak(p[0], p[1]), nh = kh0 ? kh0.li : null;
          if (nh !== kpHover) { kpHover = nh; cv.style.cursor = kh0 ? (kh0.soort === 'kp' ? 'move' : 'pointer') : ''; teken(); }
          if (kh0) return;
        }
        var hh = o.modus === 'bewerken' ? pak(p[0], p[1]) : null, h = o.modus === 'bewerken' ? (hh ? hh.k : null) : raak(p[0], p[1]);
        cv.style.cursor = hh ? (hh.soort === 'romp' ? 'move' : hh.soort === 'lijn' ? (hh.seg.soort === 'TS' ? 'ew-resize' : 'ns-resize') : 'crosshair') : h ? (o.kantoor && (e.ctrlKey || S.ctrlVast) ? 'copy' : 'pointer') : '';
        if (h !== hover) { hover = h; teken(); }
      }
    }
    function op(e) {
      var p = pos(e);
      var was = Object.keys(wijs).length;
      delete wijs[e.pointerId];
      if (Object.keys(wijs).length < 2) knijp = null;
      if (was === 1 && start && sleep && bewogen) {
        var sl = sleep; sleep = null; snaps = [];
        if (sl.soort === 'kopie') { if (sl.ids.length > 1) o.opKopieMeer(sl.ids, sl.dx || 0, sl.dy || 0); else o.opKopie(sl.k, sl.dx || 0, sl.dy || 0); }
        else if (sl.soort === 'verplaats') o.opVerplaats(sl.ids, sl.dx || 0, sl.dy || 0);
        else if (sl.soort === 'ander') { var ast2 = naastSt(), ab2 = sl.h.b; NA.verplaats(sl.h.k, (sl.s1[0] - sl.s0[0]) / (ast2.s * ab2.fx), (sl.s1[1] - sl.s0[1]) / (ast2.s * ab2.fy)); return; }   // 1.2.3 (T14)
        else if (sl.soort === 'kader') {
          var a = sl.p0, b = naarTek(p[0], p[1]), r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
          o.opKader(o.kozijnen.filter(function (k) { var q = kader(k.pts); return q[0] >= r[0] && q[2] <= r[2] && q[1] >= r[1] && q[3] <= r[3]; }), sl.erbij);
        }
        else if (sl.soort === 'lijn') { if (sl.f !== undefined) o.opLijnF(sl.k, sl.seg.o, sl.f); }
        else if (sl.soort === 'kp') { if (sl.lijn) o.koppel.opVerplaats(sl.li, sl.lijn); }
        else if (sl.soort === 'peil0') { if (sl.v !== undefined && o.koppel.opPeil0) o.koppel.opPeil0(sl.v, true); }
        else if (sl.soort === 'vlak' || sl.soort === 'vlakschuif') { if (sl.nieuw) o.koppel.vlak.opWijzig(sl.nieuw); }   // 1.2.7 (wens 63)
        else if (sl.geo) o.opGeo(sl.k, sl.geo);
        teken();
      } else if (was === 1 && start && !bewogen) {
        sleep = null;
        if (NA && start.ander) { var ad = start.ander; wijs = {}; start = null; NA.wissel(ad.b.t.id, [e.clientX, e.clientY]); return; }   // 1.2.2: een klik in een andere gevel
        if (NA && o.modus === 'kiezen' && NA.open) {   // 1.2.2 (wens 58): dubbelklik op een kozijn = het invulblad (het tekenvlak wordt na de eerste klik opnieuw gemaakt: daarom de tijd in S)
          var kk = raak(p[0], p[1]), nu = Date.now(), vk = S.naastKlikT;
          S.naastKlikT = kk && kk.id ? { t: nu, id: kk.id } : null;
          if (kk && kk.id && vk && vk.id === kk.id && nu - vk.t < 450) { S.naastKlikT = null; NA.open(kk); return; }
        }
        klik(p[0], p[1], e);
      }
      if (!Object.keys(wijs).length) { start = null; sleep = null; }
      else { var rest = wijs[Object.keys(wijs)[0]]; start = { x: rest[0], y: rest[1], ox: ox, oy: oy }; }
    }
    function wiel(e) { if (o.wielMetCtrl && !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); var p = pos(e); zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, p[0], p[1]); }   // 1.1: in Alle gevels schuift het wiel de pagina, Ctrl + wiel zoomt
    function toets(e) {
      if (S.dialoog) return;
      var a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if (e.key === 'Escape' && punten.length) { punten = []; muis = null; lijnK = null; teken(); zetHint(); }
      else if (e.key === 'Escape' && sleep) { sleep = null; bewogen = false; snaps = []; teken(); }
      else if (e.key === 'Escape' && o.kantoor && o.modus === 'kiezen' && o.opKader && ((o.keuze || []).length || o.gekozen)) { o.opKader([], false); return; }   // wens 24: Esc = keuze leeg
      // wens 24: de pijltjes schuiven de keuze een stapje op (Shift: tien stapjes); vanuit binnen gespiegeld
      var pijl = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (pijl && o.kantoor && o.modus === 'kiezen' && (o.keuze || []).length && o.opVerplaats) {
        e.preventDefault();
        var stap = (e.shiftKey ? 10 : 1) * 4 / s;
        o.opVerplaats(o.keuze.slice(), pijl[0] * stap * (SP ? -1 : 1), pijl[1] * stap / KY, true);
        return;
      }
      if (e.key === 'Enter' && o.modus === 'veelhoek') sluitVeelhoek();
      if (e.key === 'Enter' && o.modus === 'koppel' && o.koppel && o.koppel.plat && punten.length) sluitKoppel();
      if ((e.key === 'Delete' || e.key === 'Backspace') && o.kantoor && !punten.length && o.opWeg) { e.preventDefault(); o.opWeg(); }
    }
    function dubbel(e) {
      if (o.modus === 'koppel' && o.koppel && o.koppel.plat && punten.length >= 2) { e.preventDefault(); sluitKoppel(); return; }
      if (o.modus === 'veelhoek') { e.preventDefault(); if (punten.length > 3) punten.pop(); sluitVeelhoek(); } }
    function grootte() { var oud = { W: W, H: H }; maat(); if (oud.W && (Math.abs(W - oud.W) > 2 || Math.abs(H - oud.H) > 60)) { passend(); teken(); return; }   /* 1.2.5 (V6): gedraaid of een ander formaat = weer Passend, ook in een losse gevel */ if (oud.W) { ox += (W - oud.W) / 2; oy += (H - oud.H) / 2; } bewaar(); teken(); }
    cv.addEventListener('pointerdown', af);
    cv.addEventListener('pointermove', beweeg);
    cv.addEventListener('pointerup', op);
    cv.addEventListener('pointercancel', function (e) { sleep = null; op(e); });
    cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { muis = null; if (punten.length) teken(); } });
    houder.addEventListener('wheel', wiel, { passive: false });   // 1.0 (50): het hele vlak, de pagina scrolt niet mee
    cv.addEventListener('dblclick', dubbel);
    document.addEventListener('keydown', toets);
    window.addEventListener('resize', grootte);
    maat();
    var oud = S.doekStand[t.id];
    var vanzelf = false;
    if (NA) {   // 1.2.2 (wens 58b): de stand van het veld blijft bij het wisselen van gevel en bij opnieuw tekenen
      var ns = S.naastStand;
      if (ns && ns.pid === S.projId && ns.sleutel === NA.veld.sleutel && ns.s > 0 && ns.W && Math.abs(ns.W - W) <= 2 && Math.abs(ns.H - H) <= 60) {   /* 1.2.3 (T13): bij een ander schermformaat weer Passend */ zetWereld({ s: ns.s, ox: ns.ox + (W - ns.W) / 2, oy: ns.oy + (H - ns.H) / 2 }); bewaar(); } else { vanzelf = true; passend(); }
    } else if (oud && !oud.auto && Math.abs(oud.W - W) < 2 && Math.abs(oud.H - H) < 2 && oud.ky === KY) { s = oud.s; ox = oud.ox; oy = oud.oy; } else { vanzelf = true; passend(); }
    // 1.2.1: was het vak bij het openen nog niet op zijn maat (de opmaak eronder kwam later), dan opnieuw passend zolang er niet gezoomd of geschoven is
    cv.addEventListener('pointerdown', function () { vanzelf = false; }); houder.addEventListener('wheel', function () { vanzelf = false; }, { passive: true });
    window.addEventListener('resize', function () { setTimeout(nogEens, 50); });
    var pasW = W, pasH = H;
    function nogEens() { if (!vanzelf || weg) return; maat(); if (Math.abs(W - pasW) > 1 || Math.abs(H - pasH) > 1) { pasW = W; pasH = H; passend(); teken(); } }
    setTimeout(nogEens, 150); setTimeout(nogEens, 700); setTimeout(function () { vanzelf = false; }, 2000);
    // 1.2.2: de ondergrond uit de gedeelde voorraad: staat hij er al, dan meteen in het eerste frame (geen flikkeren bij opnieuw tekenen of wisselen)
    var bb0 = tekBeeld(t, function (x) { if (weg) return; if (x.fout) { toast('De tekening kon niet worden geladen: ' + x.fout, 'fout'); return; } bg = x.img || null; vec = x.vec || null; teken(); });
    if (bb0) { bg = bb0.img || null; vec = bb0.vec || null; }
    teken(); zetHint();
    return {
      teken: teken,
      passend: function () { passend(); teken(); },
      zoom: function (f) { vanzelf = false; zoom(f, W / 2, H / 2); },
      modus: function (m) { o.modus = m; punten = []; muis = null; houder.classList.toggle('tekenen', m !== 'kiezen'); zetHint(); teken(); },
      // voor de toetsen: tekeningpunt naar schermpunt
      scherm: scherm,
      // 1.2.2 (wens 58b): een klik (schermpunt van de pagina) opnieuw uitvoeren na het wisselen van gevel; de stand van het veld
      klikScherm: function (cx, cy) {
        var r = cv.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
        if (NA && o.modus === 'kiezen') { var kk = raak(x, y); S.naastKlikT = kk && kk.id ? { t: Date.now(), id: kk.id } : null; }
        klik(x, y, {});
      },
      naastSt: function () { return NA ? naastSt() : null; },
      weg: function () { weg = true; document.removeEventListener('keydown', toets); window.removeEventListener('resize', grootte); }
    };
  }

  // ------------------------------------------------------------------ 1.1 (wens 45): alle gevels tegelijk, onder elkaar, elk in een eigen veld (tab Kozijnen)
  // De gevels op volgorde (koppelnummer), een gedeelde knoppenbalk bovenaan (sticky), in elk veld tekenen, kiezen en bewerken zoals in een losse gevel.
  // Een veld krijgt zijn tekenvlak pas als het (bijna) in beeld komt, en geeft het weer af als het ver uit beeld is: zo blijft het licht met veel gevels.
  // Het muiswiel schuift de pagina (met Ctrl: zoomen in het veld); op een telefoon veeg je de pagina, twee vingers = zoomen.
  var alleDoeken = {}, alleObs = null;
  function alleWeg() {
    if (alleObs) { try { alleObs.disconnect(); } catch (e) { } alleObs = null; }
    Object.keys(alleDoeken).forEach(function (id) { try { alleDoeken[id].weg(); } catch (e) { } });
    alleDoeken = {};
  }
  function gevelNr(t) { return (t.kp && t.kp.nr) || (t.kp && t.kp.lijnen && t.kp.lijnen[0] ? t.kp.lijnen[0].nr : ''); }
  // 1.2.2 (wens 58b): Alle gevels (wens 45, de gevels onder elkaar in losse velden) is vervangen door een veld met alle gevels naast elkaar (naastScherm)
  // ------------------------------------------------------------------ 1.2.2 (wens 60): het kleine plattegrondje bij een gevel
  var MINI_KLEUR = '#1f5fa8';
  /** Teken het plattegrondje (FA.miniPlat) in het vak x, y, w, h (schermpunten): de koppellijnen grijs, deze gevel dik en gekleurd, een pijl van buiten naar de gevel. */
  function tekenMiniPlat(ctx, mp, x, y, w, h, achter) {
    if (!mp) return;
    var k = mp.kader, bw = Math.max(1e-6, k[2] - k[0]), bh = Math.max(1e-6, k[3] - k[1]), m0 = Math.min(w, h);
    var L = Math.max(6, m0 * 0.13), pad = L + 6;
    var s = Math.min((w - 2 * pad) / bw, (h - 2 * pad) / bh);
    if (!(s > 0) || !isFinite(s)) s = 1e-3;
    var ox = x + (w - bw * s) / 2, oy = y + (h - bh * s) / 2;
    function q(p) { return [ox + (p[0] - k[0]) * s, oy + (k[3] - p[1]) * s]; }
    ctx.save();
    if (achter) { ctx.fillStyle = achter; ctx.fillRect(x, y, w, h); ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); }
    function lijn(pts) { ctx.beginPath(); pts.forEach(function (p, i) { var a = q(p); if (i) ctx.lineTo(a[0], a[1]); else ctx.moveTo(a[0], a[1]); }); ctx.stroke(); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var donker = document.documentElement.getAttribute('data-thema') === 'donker', blauw = donker ? '#7fb3ff' : MINI_KLEUR, grijsK = donker ? '#b9bec5' : '#8a8f96';   // 1.2.3 (T11): ook op donker leesbaar
    if (mp.omtrek && mp.omtrek.length >= 3) { ctx.strokeStyle = grijsK; ctx.lineWidth = 1.3; lijn(mp.omtrek.concat([mp.omtrek[0]])); }   // 1.2.3 (T11): de omtrek altijd dicht
    ctx.strokeStyle = grijsK; ctx.lineWidth = 1.3; mp.grijs.forEach(lijn);
    ctx.strokeStyle = blauw; ctx.lineWidth = 3.5; mp.eigen.forEach(lijn);
    var a = q(mp.pijl.p), n = [mp.pijl.n[0], -mp.pijl.n[1]], dw = [-n[1], n[0]];   // op het scherm staat y omlaag
    var tip = [a[0] + n[0] * 4, a[1] + n[1] * 4], voet = [tip[0] + n[0] * L, tip[1] + n[1] * L];
    ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(voet[0] + dw[0] * L * 0.55, voet[1] + dw[1] * L * 0.55); ctx.lineTo(voet[0] - dw[0] * L * 0.55, voet[1] - dw[1] * L * 0.55); ctx.closePath();
    ctx.fillStyle = blauw; ctx.fill();
    ctx.restore();
  }
  /** Het plattegrondje als los vlakje onderin een geveltekening (geen klikken: het ligt niet in de weg). */
  function miniPlatVak(z, t, klasse) {
    if (!t || t.gebruik === 'plattegrond') return null;
    var mp = FA.miniPlat(KP.bereken(z).model, t.id);
    if (!mp) return null;
    var W0 = telefoonBouw() ? 84 : 128, H0 = telefoonBouw() ? 64 : 96;
    // als SVG (geen tweede canvas in het tekenvlak): dezelfde tekening als tekenMiniPlat, via een kleine opnamelaag die de paden als SVG neerzet
    var s = svg('svg', { class: 'mini-plat' + (klasse ? ' ' + klasse : ''), 'data-mini-plat': t.id, role: 'img', 'aria-label': 'Plattegrond: de pijl wijst naar deze gevel', width: W0, height: H0, viewBox: '0 0 ' + W0 + ' ' + H0 });
    var rec = {
      _d: '', strokeStyle: '', fillStyle: '', lineWidth: 1, lineCap: '', lineJoin: '',
      save: function () { }, restore: function () { }, fillRect: function () { }, strokeRect: function () { },
      beginPath: function () { this._d = ''; }, moveTo: function (x, y) { this._d += 'M' + x.toFixed(1) + ' ' + y.toFixed(1); }, lineTo: function (x, y) { this._d += 'L' + x.toFixed(1) + ' ' + y.toFixed(1); }, closePath: function () { this._d += 'Z'; },
      stroke: function () { s.appendChild(svg('path', { d: this._d, fill: 'none', stroke: this.strokeStyle, 'stroke-width': this.lineWidth, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); },
      fill: function () { s.appendChild(svg('path', { d: this._d, fill: this.fillStyle, stroke: 'none', 'data-pijl': '1' })); }
    };
    tekenMiniPlat(rec, mp, 0, 0, W0, H0, null);
    return s;
  }

  // ------------------------------------------------------------------ 1.2.2 (wens 58): alle gevels naast elkaar op een veld
  /** 1.2.2 (wens 58/58b): het veld met alle gevels naast elkaar, in mm (FA.naastBladen). Tekent alle gevels in een canvas op een stand st { s, ox, oy }
      (schermpunten = st.ox + mm * st.s); zonder = de gevel die het tekenvlak zelf tekent (de gevel waarin je werkt): daarvan alleen het kader, de naam en het plattegrondje. */
  function NaastVeld(z, lijst, m) {
    var L = FA.naastBladen(lijst, m), bladen = L.bladen, R = L.rand;
    var fasen = {}; (z.fasen || []).forEach(function (f) { fasen[f.id] = f; });
    var kzPer = {}; z.kozijnen.forEach(function (k) { (kzPer[k.tekening] = kzPer[k.tekening] || []).push(k); });
    bladen.forEach(function (b, i) { b.i = i; b.kz = kzPer[b.t.id] || []; b.mini = FA.miniPlat(m, b.t.id); });
    var cache = {}, labels = [], namen = [], getekend = 0, BOVEN = 34, ONDER = 112;
    // 1.2.6 (T6): een laag tekenvlak (telefoon dwars, boven de tabs): minder ruimte onder de gevels voor de plattegrondjes (die worden dan kleiner), zodat de gevels groter in beeld komen
    function onderVoor(H) { ONDER = H < 340 ? 58 : 112; return ONDER; }
    function ind(k) { return cache[k.id] || (cache[k.id] = V.indeling(k)); }
    function poly(k) { return k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(V.geoVan(k)); }
    function wq(b, q) { return [b.x0 + q[0] * b.fx, b.y0 + q[1] * b.fy]; }
    function blad(tid) { return bladen.filter(function (x) { return x.t.id === tid; })[0] || null; }
    function tekenAlles(ctx, dpr, W, H, st, opt, zonder, vraag) {
      opt = opt || {};
      function scherm(w) { return [st.ox + w[0] * st.s, st.oy + w[1] * st.s]; }
      labels = []; namen = []; getekend = 0; onderVoor(H);
      var tekst = cssKleur('--tekst', '#121212'), minis = [], actief = opt.actief ? opt.actief() : null, gekozen = opt.gekozen ? opt.gekozen() : null;
      bladen.forEach(function (b) {
        var fr = [b.x0 - R, b.y0 - R, b.x0 + b.w + R, b.y0 + b.h + R], a = scherm([fr[0], fr[1]]), c = scherm([fr[2], fr[3]]);
        b.scherm = [a[0], a[1], c[0], c[1]];
        if (c[0] < -20 || a[0] > W + 20 || c[1] < -ONDER - 20 || a[1] > H + BOVEN + 20) return;   // niet in beeld: niet tekenen
        getekend++;
        ctx.setTransform(dpr * st.s, 0, 0, dpr * st.s, dpr * st.ox, dpr * st.oy);
        var akt = actief === b.t.id;
        ctx.lineWidth = (akt ? 2.5 : 1) / st.s; ctx.strokeStyle = akt ? '#d4a017' : 'rgba(0,0,0,.38)';
        ctx.strokeRect(fr[0], fr[1], fr[2] - fr[0], fr[3] - fr[1]);
        namen.push({ b: b, p: [a[0], a[1] - 9] });
        if (b.mini) minis.push({ b: b, a: a, c: c });
        if (b.t.id === zonder) return;   // die tekent het tekenvlak zelf
        var ps = st.s * b.fx;   // schermpunten per tekeningeenheid (liggend)
        ctx.save(); ctx.translate(b.x0, b.y0); ctx.scale(b.fx, b.fy);
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, b.t.w, b.t.h);
        var bb = tekBeeld(b.t, vraag);
        ctx.globalAlpha = ondergrond(b.t.id);
        if (bb && bb.img) ctx.drawImage(bb.klein && b.t.w * ps * dpr < bb.klein.width * 1.3 ? bb.klein : bb.img, 0, 0, b.t.w, b.t.h);
        else if (bb && bb.vec) tekenVector(ctx, bb.vec, ps, true);
        ctx.globalAlpha = 1;
        (b.t.fv || []).forEach(function (v) {   // de vlakken van de fases
          var f = fasen[v.fase]; if (!f || !v.punten || v.punten.length < 3) return;
          ctx.beginPath(); v.punten.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath();
          ctx.globalAlpha = 0.2; ctx.fillStyle = f.kleur; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 1.5 / ps; ctx.strokeStyle = f.kleur; ctx.stroke();
        });
        b.kz.forEach(function (k) {   // de kozijnen: de kleur van hun stand, de indeling (TS/TO) en de vulling als ze groot genoeg in beeld zijn
          var I = ind(k), r = kader(I.poly), wS = (r[2] - r[0]) * ps, gek = gekozen === k.id;
          ctx.beginPath(); I.poly.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath();
          ctx.fillStyle = KLEUR_VLAK[k.status] || 'rgba(0,0,0,.08)'; ctx.fill();
          if (k.vv) ctx.setLineDash([6 / ps, 4 / ps]);
          ctx.lineWidth = (gek ? 4 : 1.8) / ps; ctx.strokeStyle = gek ? '#d4a017' : KLEUR[k.status] || '#333'; ctx.stroke(); ctx.setLineDash([]);
          if (wS > 26) {
            I.vakken.forEach(function (v) {
              if (!v.vulling || I.frame) return;
              var tk = V.vulTeken(v.vulling.vulling, v.kader, v.vulling.draait);
              ctx.beginPath(); tk.lijnen.forEach(function (l) { l.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); });
              ctx.lineWidth = 1 / ps; ctx.strokeStyle = 'rgba(30,30,30,.7)'; ctx.stroke();
            });
            I.lijnen.forEach(function (g) { ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.lineWidth = 2.4 / ps; ctx.strokeStyle = '#3b3326'; ctx.stroke(); });
          }
          // 1.2.4 (U15): ook bij een klein kozijn het merk (klein); is het kozijn smaller dan het merk, dan erboven of eronder (zie hieronder)
          labels.push({ k: k, b: b, c: wq(b, [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]), klein: wS < 34, hk: (r[3] - r[1]) * st.s * b.fy, wk: wS });
        });
        ctx.restore();
      });
      // schermpunten: merken, namen, de plattegrondjes
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var bezet = [];   // 1.2.4 (U15): merken niet over elkaar: op het kozijn, anders erboven of eronder; past het nergens, dan niet (inzoomen)
      function vrij(a) { return !bezet.some(function (z) { return a[0] < z[2] && a[2] > z[0] && a[1] < z[3] && a[3] > z[1]; }); }
      labels.sort(function (a, b) { return (a.klein ? 1 : 0) - (b.klein ? 1 : 0); });
      labels.forEach(function (l) {
        var q = scherm(l.c), ms = merkStijl(l.k), hh = l.klein ? 13 : 16;
        ctx.font = '600 ' + (l.klein ? 9 : 11) + 'px "Segoe UI", system-ui, sans-serif';
        var w = ctx.measureText(ms.tx).width + (l.klein ? 5 : 8), gek = gekozen === l.k.id;
        var hk2 = (l.hk || 0) / 2 + hh / 2 + 1, sx = w / 2 + 2;
        // 1.2.5 (V4): ook schuin erboven/eronder en een rij verder, zodat een klein kozijn naast een groter (K09 naast K08) zijn merk houdt
        var plek = [q, [q[0], q[1] - hk2], [q[0], q[1] + hk2], [q[0] + sx, q[1] - hk2], [q[0] - sx, q[1] - hk2], [q[0] + sx, q[1] + hk2], [q[0] - sx, q[1] + hk2],
          [q[0], q[1] - hk2 - hh - 2], [q[0], q[1] + hk2 + hh + 2],
          // 1.2.6 (T6): Alle gevels dwars is nu lager (boven de tabs): ook links of rechts naast het kozijn, en schuin een rij verder
          [q[0] + (l.wk || 0) / 2 + w / 2 + 2, q[1]], [q[0] - (l.wk || 0) / 2 - w / 2 - 2, q[1]], [q[0] + sx, q[1] - hk2 - hh - 2], [q[0] - sx, q[1] - hk2 - hh - 2], [q[0] + sx, q[1] + hk2 + hh + 2], [q[0] - sx, q[1] + hk2 + hh + 2]].filter(function (p) { return vrij([p[0] - w / 2 - 1, p[1] - hh / 2 - 1, p[0] + w / 2 + 1, p[1] + hh / 2 + 1]); })[0];
        if (!plek) { l.r = null; return; }
        q = plek; bezet.push([q[0] - w / 2 - 1, q[1] - hh / 2 - 1, q[0] + w / 2 + 1, q[1] + hh / 2 + 1]);
        ctx.fillStyle = ms.vul; ctx.fillRect(q[0] - w / 2, q[1] - hh / 2, w, hh);
        ctx.lineWidth = gek ? 2.5 : 1; ctx.strokeStyle = gek ? '#d4a017' : ms.rand; ctx.strokeRect(q[0] - w / 2 + 0.5, q[1] - hh / 2 + 0.5, w - 1, hh - 1);
        ctx.fillStyle = ms.tekst; ctx.fillText(ms.tx, q[0], q[1] + 0.5);
        l.r = [q[0] - w / 2, q[1] - hh / 2, q[0] + w / 2, q[1] + hh / 2];
      });
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      namen.forEach(function (n) {
        var b = n.b, br = b.scherm[2] - b.scherm[0];
        ctx.font = '700 ' + (br < 160 ? 12 : 14) + 'px "Segoe UI", system-ui, sans-serif';
        var tx = b.t.naam, sub = ' ' + b.kz.length + (b.kz.length === 1 ? ' kozijn' : ' kozijnen');
        if (br < 26) { n.r = null; return; }   // te klein in beeld: geen naam (ze lopen anders door elkaar)
        var w = ctx.measureText(tx).width;
        if (w > br) {   // ingekort tot de breedte van het kader
          var lo = 0, hi = tx.length;
          while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (ctx.measureText(tx.slice(0, mid) + '…').width <= br) lo = mid; else hi = mid - 1; }
          tx = lo ? tx.slice(0, lo) + '…' : ''; w = ctx.measureText(tx).width;
          if (!tx) { n.r = null; return; }
        }
        ctx.fillStyle = actief === b.t.id ? '#b8860b' : tekst; ctx.fillText(tx, n.p[0], n.p[1]);
        ctx.font = '400 12px "Segoe UI", system-ui, sans-serif'; ctx.globalAlpha = 0.65; if (br > w + 90) ctx.fillText(sub, n.p[0] + w, n.p[1]); ctx.globalAlpha = 1;
        n.r = [n.p[0] - 2, n.p[1] - 16, n.p[0] + w + 4, n.p[1] + 5];
      });
      minis.forEach(function (x) {
        var br = x.c[0] - x.a[0], mw = Math.min(Math.max(48, Math.min(128, br * 0.4)), (ONDER - 12) / 0.75);   // 1.2.3 (T11): altijd te zien, ook bij een smalle gevel op de telefoon
        if (br < 6) return;
        tekenMiniPlat(ctx, x.b.mini, x.a[0], x.c[1] + 6, mw, mw * 0.75, cssKleur('--vlak', '#ffffff'));
      });
    }
    function wereld(st, x, y) { return [(x - st.ox) / st.s, (y - st.oy) / st.s]; }
    function bladOp(w) { return bladen.filter(function (b) { return w[0] >= b.x0 - R && w[0] <= b.x0 + b.w + R && w[1] >= b.y0 - R && w[1] <= b.y0 + b.h + R; })[0] || null; }
    /** Wat ligt er onder dit schermpunt: een merk of kozijn, de naam van een gevel, een gevel, of niets. */
    function raak(st, x, y) {
      var lb = labels.filter(function (l) { return l.r && x >= l.r[0] && x <= l.r[2] && y >= l.r[1] && y <= l.r[3]; });
      if (lb.length) return { soort: 'kozijn', k: lb[lb.length - 1].k, b: lb[lb.length - 1].b };
      var nm = namen.filter(function (n) { return n.r && x >= n.r[0] && x <= n.r[2] && y >= n.r[1] && y <= n.r[3]; })[0];
      if (nm) return { soort: 'naam', b: nm.b };
      var w = wereld(st, x, y), b = bladOp(w);
      if (!b) return null;
      var q = [(w[0] - b.x0) / b.fx, (w[1] - b.y0) / b.fy];
      var kk = b.kz.filter(function (k) { return V.inVeelhoek(q[0], q[1], poly(k)); })[0];
      if (kk) return { soort: 'kozijn', k: kk, b: b };
      return { soort: 'gevel', b: b };
    }
    function passendStand(W, H) {
      var k = L.kader, bw = Math.max(1, k[2] - k[0]), bh = Math.max(1, k[3] - k[1]), mg = 16; onderVoor(H);
      var s = Math.min((W - 2 * mg) / bw, (H - BOVEN - ONDER) / bh);
      return { s: s, ox: (W - bw * s) / 2 - k[0] * s, oy: BOVEN + (H - BOVEN - ONDER - bh * s) / 2 - k[1] * s };
    }
    function bladStand(b, W, H) {
      var bw = b.w + 2 * R, bh = b.h + 2 * R; onderVoor(H);
      var s = Math.min((W - 80) / bw, (H - BOVEN - ONDER) / bh);
      return { s: s, ox: W / 2 - (b.x0 + b.w / 2) * s, oy: BOVEN + (H - BOVEN - ONDER) / 2 - (b.y0 + b.h / 2) * s };
    }
    return {
      L: L, bladen: bladen, R: R, blad: blad, tekenAlles: tekenAlles, raak: raak, passendStand: passendStand, bladStand: bladStand, wq: wq, merkPlek: function () { return labels.map(function (l) { return { merk: l.k.merk, r: l.r }; }); },   // 1.2.5: voor de toets (V4)
      sleutel: lijst.map(function (t) { return t.id; }).join(','),
      getekend: function () { return getekend; }, merken: function () { return labels.map(function (l) { return l.k.merk; }); }
    };
  }
  /** Alle gevels naast elkaar om te bekijken (de bouw, wens 56: rustig, geen bewerkknoppen). Slepen of vegen = schuiven, wiel of knijpen = zoomen rond de muis.
      Tik een kozijn = opt.opKozijn; dubbelklik = opt.opOpen; de naam = opt.opGevel. Op kantoor staat dit veld in het tekenvlak van de gevel (tekeningScherm, naast). */
  function NaastDoek(houder, z, lijst, m, opt) {
    var cv = el('canvas', { 'aria-label': 'Alle gevels naast elkaar' }), ctx = cv.getContext('2d');
    houder.insertBefore(cv, houder.firstChild);
    var dpr = window.devicePixelRatio || 1, W = 0, H = 0, weg = false, wacht = false, anim = null;
    var veld = NaastVeld(z, lijst, m), bladen = veld.bladen;
    var st = S.naastStand && S.naastStand.pid === S.projId && S.naastStand.sleutel === veld.sleutel ? S.naastStand : { pid: S.projId, sleutel: veld.sleutel, s: 0, ox: 0, oy: 0 };
    S.naastStand = st;
    function scherm(w) { return [st.ox + w[0] * st.s, st.oy + w[1] * st.s]; }
    function wereld(x, y) { return [(x - st.ox) / st.s, (y - st.oy) / st.s]; }
    function maat() { var r = houder.getBoundingClientRect(); W = Math.max(50, r.width); H = Math.max(50, r.height); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    function zetStand(d, zacht) {
      if (anim) { anim.stop = true; anim = null; }
      if (!zacht || !window.requestAnimationFrame) { st.s = d.s; st.ox = d.ox; st.oy = d.oy; vraag(); return; }
      var a0 = { s: st.s, ox: st.ox, oy: st.oy }, t0 = Date.now(), dur = 280, me = { stop: false };
      anim = me;
      var c0 = wereld(W / 2, H / 2), c1 = [(W / 2 - d.ox) / d.s, (H / 2 - d.oy) / d.s];
      (function stap() {
        if (me.stop || weg) return;
        var f = Math.min(1, (Date.now() - t0) / dur), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
        var s = Math.exp(Math.log(a0.s) + (Math.log(d.s) - Math.log(a0.s)) * e), c = [c0[0] + (c1[0] - c0[0]) * e, c0[1] + (c1[1] - c0[1]) * e];
        st.s = s; st.ox = W / 2 - c[0] * s; st.oy = H / 2 - c[1] * s;
        if (f >= 1) { st.s = d.s; st.ox = d.ox; st.oy = d.oy; anim = null; }
        teken();
        if (f < 1) window.requestAnimationFrame(stap);
      })();
    }
    function teken() {
      if (weg) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = cssKleur('--doek', '#ecebe8'); ctx.fillRect(0, 0, cv.width, cv.height);
      veld.tekenAlles(ctx, dpr, W, H, st, opt, null, vraag);
    }
    function vraag() { if (wacht || weg) return; wacht = true; (window.requestAnimationFrame || setTimeout)(function () { wacht = false; teken(); }); }
    function raak(x, y) { return veld.raak(st, x, y); }
    function zoomOm(f, x, y) { if (anim) { anim.stop = true; anim = null; } var w = wereld(x, y); st.s = Math.max(1e-5, Math.min(st.s * f, 5)); st.ox = x - w[0] * st.s; st.oy = y - w[1] * st.s; vraag(); }
    function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    var wijs = {}, start = null, knijp = null, bewogen = false, vorigeKlik = null;
    cv.addEventListener('pointerdown', function (e) {
      if (anim) { anim.stop = true; anim = null; }
      var p = pos(e); cv.setPointerCapture && cv.setPointerCapture(e.pointerId); wijs[e.pointerId] = p;
      var ids = Object.keys(wijs);
      if (ids.length === 1) { start = { p: p, ox: st.ox, oy: st.oy }; bewogen = false; }
      if (ids.length === 2) { var a = wijs[ids[0]], b = wijs[ids[1]]; knijp = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s: st.s, ox: st.ox, oy: st.oy }; bewogen = true; }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!wijs[e.pointerId]) return;
      var p = pos(e); wijs[e.pointerId] = p;
      var ids = Object.keys(wijs);
      if (ids.length >= 2 && knijp) {   // knijpen = zoomen rond het midden van de vingers, samen schuiven = schuiven
        var a = wijs[ids[0]], b = wijs[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mm = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        var s = Math.max(1e-5, Math.min(knijp.s * d / knijp.d, 5)), w0 = [(knijp.m[0] - knijp.ox) / knijp.s, (knijp.m[1] - knijp.oy) / knijp.s];
        st.s = s; st.ox = mm[0] - w0[0] * s; st.oy = mm[1] - w0[1] * s; vraag(); return;
      }
      if (!start) return;
      if (!bewogen && Math.hypot(p[0] - start.p[0], p[1] - start.p[1]) > 5) bewogen = true;
      if (!bewogen) return;
      st.ox = start.ox + p[0] - start.p[0]; st.oy = start.oy + p[1] - start.p[1]; vraag();
    });
    function op(e) {
      var p = pos(e), was = Object.keys(wijs).length;
      delete wijs[e.pointerId];
      if (Object.keys(wijs).length < 2) knijp = null;
      if (was === 1 && start && !bewogen && e.type === 'pointerup') {
        var h = raak(p[0], p[1]), nu = Date.now();
        var dubbel = vorigeKlik && nu - vorigeKlik.t < 450 && Math.hypot(p[0] - vorigeKlik.p[0], p[1] - vorigeKlik.p[1]) < 12;
        vorigeKlik = dubbel ? null : { t: nu, p: p };
        if (dubbel) {
          if (h && h.soort === 'kozijn') { if (opt.opOpen) opt.opOpen(h.k); }
          else if (h && (h.soort === 'gevel' || h.soort === 'naam')) { if (opt.opGevel) opt.opGevel(h.b.t); }
        } else if (h && h.soort === 'kozijn') { if (opt.opKozijn) opt.opKozijn(h.k); }
        else if (h && h.soort === 'naam') { if (opt.opGevel) opt.opGevel(h.b.t); }
        else if (opt.opKozijn && opt.gekozen && opt.gekozen()) opt.opKozijn(null);
      }
      if (!Object.keys(wijs).length) start = null;
      else { var r = wijs[Object.keys(wijs)[0]]; start = { p: r, ox: st.ox, oy: st.oy }; bewogen = true; }
    }
    cv.addEventListener('pointerup', op);
    cv.addEventListener('pointercancel', op);
    houder.addEventListener('wheel', function (e) { e.preventDefault(); var p = pos(e); zoomOm(e.deltaY < 0 ? 1.15 : 1 / 1.15, p[0], p[1]); }, { passive: false });   // het muiswiel zoomt, de pagina blijft staan
    function grootte() {
      var oud = W, oudH = H; maat();
      if (oud && (Math.abs(oud - W) > 2 || Math.abs(oudH - H) > 60)) { var pz = veld.passendStand(W, H); st.s = pz.s; st.ox = pz.ox; st.oy = pz.oy; }   // 1.2.4 (U3): ander formaat of gedraaid = weer Passend
      else if (oud && Math.abs(oud - W) > 1) st.ox += (W - oud) / 2;
      st.W = W; st.H = H; teken();
    }
    window.addEventListener('resize', grootte);
    maat();
    if (!st.s || !st.W || Math.abs(st.W - W) > 2 || Math.abs(st.H - H) > 60) { var ps0 = veld.passendStand(W, H); st.s = ps0.s; st.ox = ps0.ox; st.oy = ps0.oy; }   // 1.2.3 (T13): ander schermformaat = Passend
    st.W = W; st.H = H;
    teken();
    return {
      teken: teken, staat: st, bladen: bladen,
      passend: function () { zetStand(veld.passendStand(W, H), true); },
      zoom: function (f) { zoomOm(f, W / 2, H / 2); },
      naar: function (tid) { var b = veld.blad(tid); if (b) zetStand(veld.bladStand(b, W, H), true); return !!b; },
      // voor de toetsen
      scherm: function (tid, q) { var b = veld.blad(tid); return b ? scherm(veld.wq(b, q)) : null; },
      raak: raak, getekend: veld.getekend, merken: veld.merken, merkPlek: veld.merkPlek, laden: function () { return tekLaad; },
      weg: function () { weg = true; if (anim) anim.stop = true; window.removeEventListener('resize', grootte); }
    };
  }

  /** 1.2.2 (wens 58/58b): alle gevels naast elkaar. Kantoor: een tekenvlak met alle gevels, en je tekent en bewerkt erin zoals in een gevel
      (tekeningScherm in de stand naast: de gevel waarin je werkt tekent het tekenvlak zelf, de andere eromheen). De bouw: alleen kijken en aantikken. */
  function naastScherm() {
    var z = zicht(), p = z.project, kan = isKantoor(), res = KP.bereken(z), m = res.model;
    var rv = FA.rondVolgorde(z), gev = rv.lijst, hash = '#/p/' + p.id + '/naast';
    if (!gev.some(function (t) { return t.id === S.naastT; })) S.naastT = gev.length ? gev[0].id : null;
    if (kan && gev.length) return tekeningScherm(S.naastT, { lijst: gev, model: m, bron: rv.bron });
    var vak = el('div', { class: 'tek-doek naast-doek', 'data-naast-doek': '1' });
    vak.appendChild(el('div', { class: 'tek-knoppen' },
      el('button', { type: 'button', 'aria-label': 'Inzoomen', onclick: function () { if (naastD) naastD.zoom(1.4); } }, '+'),
      el('button', { type: 'button', 'aria-label': 'Uitzoomen', onclick: function () { if (naastD) naastD.zoom(1 / 1.4); } }, '−'),
      el('button', { type: 'button', 'aria-label': 'Passend', title: 'Alle gevels in beeld', onclick: function () { if (naastD) naastD.passend(); } }, '⤢')));
    function invul(k) { S.terugNaar = { hash: hash, tekst: 'Terug naar alle gevels' }; ga('#/p/' + p.id + '/k/' + k.id); }
    var balk = el('div', { class: 'tek-balk gereedschap-rij naast-balk', role: 'toolbar', 'aria-label': 'Alle gevels naast elkaar' },
      el('div', { class: 'balk-groep' },
        el('button', { class: 'knop', type: 'button', 'data-knop': 'naast-passend', title: 'Alle gevels in beeld', onclick: function () { if (naastD) naastD.passend(); } }, 'Passend')),
      el('span', { class: 'zacht klein naast-uitleg' }, gev.length + (gev.length === 1 ? ' gevel' : ' gevels') + (telefoonScherm() ? ' · vegen = schuiven, knijpen = zoomen, tik een kozijn = invullen' : ' · slepen = schuiven, wiel = zoomen, klik een kozijn = invullen')));   // 1.2.3 (T4): geen telefoontaal op de pc
    var leeg = !gev.length ? el('div', { class: 'info' }, 'Nog geen gevels.') : null;
    if (gev.length) setTimeout(function () {
      if (naastD) naastD.weg();
      naastD = NaastDoek(vak, z, gev, m, { gekozen: function () { return null; }, actief: function () { return null; }, opKozijn: function (k) { if (k) invul(k); }, opOpen: invul, opGevel: function (t) { ga('#/p/' + p.id + '/t/' + t.id); } });
      S.naastD = naastD;
      if (S.naastNaar) { var nn = S.naastNaar; S.naastNaar = null; naastD.naar(nn); }
    }, 0);
    return [kop('Alle gevels', p.werknummer, '#/p/' + p.id + '/project'), el('div', { class: 'naast-los naast-scherm' }, el('div', { class: 'tek-midden' }, balk, leeg || vak))];
  }
  function tekeningScherm(tid, NA) {   // NA (1.2.2, wens 58b): { lijst, model, bron } = alle gevels naast elkaar, je werkt in gevel tid
    var z = zicht(), p = z.project;
    var t = z.tekeningen.filter(function (x) { return x.id === tid; })[0];
    if (!t) return [kop(p.werknummer, '', '#/p/' + p.id), el('div', { class: 'inhoud' }, el('div', { class: 'fout-tekst' }, 'Deze tekening bestaat niet (meer).'))];
    var kz = z.kozijnen.filter(function (k) { return k.tekening === t.id; });
    var voorstellen = null;
    if (isKantoor() && t.voorstellen) voorstellen = t.voorstellen.filter(function (v) { var a = kader(v.pts); return !kz.some(function (k) { return overlap(a, kader(k.pts)) > 0.6; }); });
    var vak = el('div', { class: 'tek-doek' + (NA ? ' naast-doek' : '') + (S.modus !== 'kiezen' ? ' tekenen' : ''), 'data-naast-doek': NA ? '1' : null });
    var gekozen = kz.filter(function (k) { return k.id === S.gekozen; })[0];
    var lijnKeuze = S.lijnKeuze && gekozen && S.lijnKeuze.kid === gekozen.id && gekozen.onderdelen.some(function (x) { return x.id === S.lijnKeuze.oid; }) ? S.lijnKeuze : null;
    var paneel = el('div', { class: 'tek-paneel' });
    // 0.5 wens 24: de keuze (een of meer kozijnen) op deze tekening; wens 22: de gevel vanuit binnen (gespiegeld)
    var ids = {}; kz.forEach(function (k) { ids[k.id] = true; });
    S.keuze = (S.keuze || []).filter(function (id) { return ids[id]; });
    if (isKantoor() && S.modus === 'kiezen' && !S.keuze.length && gekozen) S.keuze = [gekozen.id];
    var spiegel = false;   // 1.0 wens 38: de gevel altijd van buiten (ook als hij eerder gespiegeld stond)
    if (S.gevelZijde && S.gevelZijde[t.id]) { delete S.gevelZijde[t.id]; delete S.doekStand[t.id]; }
    // 0.6 wens 18: na de vrijgave tekent de bouw zelf nieuwe kozijnen (rechthoek, rond, TS/TO, vulling); Bewerken alleen bij een kozijn dat de bouw nieuw gemaakt heeft
    var bouwTekent = false;   // 1.0 (wens 30): op de bouw alleen kozijnen aanklikken; een nieuw kozijn gaat met Kozijn toevoegen (tab Kozijnen)
    var plat = t.gebruik === 'plattegrond';   // 0.7: in de plattegrond geen roede of rooster, en elke lijn is een TS
    if (plat && (S.modus === 'roede' || S.modus === 'rooster')) S.modus = 'kiezen';
    if (!isKantoor() && !bouwTekent) S.modus = 'kiezen';
    if (!isKantoor() && (S.modus === 'koppel' || S.modus === 'nulpunt')) S.modus = 'kiezen';   // 0.8: de bouw kijkt alleen naar de koppeling
    if (!plat && S.modus === 'nulpunt') S.modus = 'kiezen';
    function kiesLijst(l) { S.keuze = l; S.gekozen = l.length ? l[l.length - 1] : null; S.lijnKeuze = null; render(true); }
    var opties = {
      kozijnen: kz, voorstellen: voorstellen, gekozen: S.gekozen || (!isKantoor() ? S.laatst : null), lijn: lijnKeuze, modus: S.modus, kantoor: isKantoor(), keuze: S.keuze.slice(), spiegel: spiegel,
      bouwTekenen: bouwTekent, magBewerken: function (k) { return isKantoor() || !!k.bouw; },
      opKozijn: function (k, erbij) {
        if (!isKantoor()) {
          if (S.modus === 'bewerken') { S.gekozen = k ? k.id : null; S.lijnKeuze = null; if (k && !k.bouw) toast('Bewerken kan alleen bij een kozijn dat je hier nieuw gemaakt hebt. De vorm van ' + k.merk + ' pas je aan in ' + vlakNaam() + ' (tab Vorm).'); render(true); return; }
          if (k) { S.terugNaar = { hash: '#/p/' + p.id + '/t/' + t.id, tekst: 'Terug naar tekening' }; ga('#/p/' + p.id + '/k/' + k.id); }
          return;
        }
        if (erbij) {   // Ctrl + klik of Meer kiezen: erbij of eraf
          if (!k) return;
          var l = S.keuze.slice(), i = l.indexOf(k.id);
          if (i >= 0) l.splice(i, 1); else l.push(k.id);
          kiesLijst(l); return;
        }
        S.keuze = k ? [k.id] : [];
        S.gekozen = k ? k.id : null; S.lijnKeuze = null; render(true);
      },
      opKader: function (lijst, erbij) {
        var l = erbij ? S.keuze.slice() : [];
        lijst.forEach(function (k) { if (l.indexOf(k.id) < 0) l.push(k.id); });
        kiesLijst(l);
        if (lijst.length) toast(l.length + ' gekozen.', 'ok');
      },
      opVerplaats: function (lijst, dx, dy, stil) { verplaatsMeer(t, kz.filter(function (k) { return lijst.indexOf(k.id) >= 0; }), dx, dy, stil); },
      opKopieMeer: function (lijst, dx, dy) { kopieMeer(kz.filter(function (k) { return lijst.indexOf(k.id) >= 0; }), dx, dy); },
      opVoorstel: function (v) { maakKozijn(t, v.vorm, v.pts, null); },
      opVorm: function (vorm, pts, geo) { maakKozijn(t, vorm, pts, geo); },
      opGeo: function (k, geo) { vormWijzig(k, geo); },
      opKopie: function (k, dx, dy) { kopie(k, dx, dy); },
      opLijn: function (k, l) { lijnNieuw(k, l); },
      opLijnF: function (k, ond, f) { lijnVerschuif(k, ond, f); },
      opLijnKies: function (k, seg) { S.gekozen = k.id; S.lijnKeuze = { kid: k.id, oid: seg.id }; render(true); },
      opVak: function (k, I, vi) { vakDialoog(k, I, vi, spiegel); },
      plattegrond: t.gebruik === 'plattegrond',
      // 0.7 wens 13/14: roede en rooster tekenen in de gevel; wens 11-rest: de buitenzijde omdraaien in de plattegrond
      opRoede: function (k, r) { roedeErbij(k, r, 'buiten', true); },   // de gevel staat altijd vanuit buiten in de opslag (ook gespiegeld getoond)
      opRooster: function (k, I, vi) { var c = V.rompPlek(I.R, I.vakken[vi].c[0], I.vakken[vi].c[1]); roosterErbij(k, c[0], c[1], 'buiten', vi, true); },
      opMuur: function (k) { muurOmdraaien(k); },
      opSchaal: function (a, b) { schaalDialoog(t, a, b); },
      koppel: null,   // 1.2.2 (wens 61): koppellijnen, koppelnummers en peil 0 alleen in Tekeningen > 3D maken; de gevel en de plattegrond hier blijven schoon
      opWeg: function () {
        if (lijnKeuze) lijnWeg(gekozen, lijnKeuze.oid);
        else if (S.modus === 'kiezen' && S.keuze.length > 1) kozijnenWeg(kz.filter(function (k) { return S.keuze.indexOf(k.id) >= 0; }));
        else if (gekozen) kozijnWeg(gekozen);
      }
    };
    var naastLinks = null;
    if (NA) {   // 1.2.2 (wens 58b): alle gevels naast elkaar in dit tekenvlak; klik in een andere gevel = daarin verder werken
      opties.naast = {
        veld: NaastVeld(z, NA.lijst, NA.model),
        wissel: function (id, klik) { S.naastT = id; S.naastKlik = klik || null; S.gekozen = null; S.keuze = []; S.lijnKeuze = null; S.vormVoor = null; render(true); },
        verplaats: function (k, dx, dy) {   // 1.2.3 (T14): een kozijn uit een andere gevel verslepen: die gevel wordt de gevel waarin je werkt, het kozijn is gekozen
          var t2 = z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0]; if (!t2) return;
          S.naastT = t2.id; S.gekozen = k.id; S.keuze = [k.id]; S.lijnKeuze = null; S.vormVoor = null;
          if (Math.abs(dx) + Math.abs(dy) > 0) verplaatsMeer(t2, [k], dx, dy); else render(true);
        },
        open: function (k) { S.terugNaar = { hash: '#/p/' + p.id + '/naast', tekst: 'Terug naar alle gevels' }; ga('#/p/' + p.id + '/k/' + k.id); }
      };
      naastLinks = { naar: function (id) {   // de lijst Gevels links: het veld schuift en zoomt naar die gevel, en je werkt erin
        var b = opties.naast.veld.blad(id); if (!b) return;
        var r = vak.getBoundingClientRect(), W = Math.max(50, r.width), H = Math.max(50, r.height), w = opties.naast.veld.bladStand(b, W, H);
        S.naastStand = { pid: S.projId, sleutel: opties.naast.veld.sleutel, s: w.s, ox: w.ox, oy: w.oy, W: W, H: H };
        if (id !== t.id) opties.naast.wissel(id); else render(true);
      } };
    }
    var knoppen = el('div', { class: 'tek-knoppen' },
      el('button', { type: 'button', 'aria-label': 'Inzoomen', onclick: function () { doek.zoom(1.4); } }, '+'),
      el('button', { type: 'button', 'aria-label': 'Uitzoomen', onclick: function () { doek.zoom(1 / 1.4); } }, '−'),
      el('button', { type: 'button', 'aria-label': 'Passend', title: 'Hele tekening', onclick: function () { doek.passend(); } }, '⤢'));
    vak.appendChild(knoppen);
    if (isKantoor()) vak.appendChild(el('div', { class: 'og-vak' }, ondergrondSchuif(t.id, function () { if (doek) doek.teken(); })));   // 1.0 wens 40; 1.2.1 (B15): niet op de telefoon op de bouw
    var mpv = NA ? null : miniPlatVak(z, t, telefoonBouw() ? 'tel' : !isKantoor() ? 'bouw' : null);   // naast elkaar: het plattegrondje staat onder elk kader   // 1.2.2 (wens 60): het plattegrondje onderin, met de pijl naar deze gevel
    if (mpv) vak.appendChild(mpv);
    function modusKnop(m, tekst, titel) {
      return el('button', { class: 'knop' + (S.modus === m ? ' aan' : ''), type: 'button', title: titel || null, 'data-modus': m, onclick: function () { S.modus = m; if (m !== 'bewerken') S.gekozen = m === 'kiezen' ? S.gekozen : null; if (m !== 'kiezen') S.keuze = []; S.lijnKeuze = null; if (m === 'kiezen') S.vormVoor = null; render(true); } }, tekst);
    }
    var legenda = el('div', { class: 'tek-legenda klein' }, el('span', null, el('i', { class: 'r' }), 'niets'), el('span', null, el('i', { class: 'o' }), 'deels'), el('span', null, el('i', { class: 'g' }), '✓ ingemeten'));
    var balk = null;   // 0.9: kantoor: de tekenknoppen in een rij boven de tekening
    if (isKantoor()) {
      if (S.modus === 'koppel' || S.modus === 'nulpunt' || S.modus === 'peil0') S.modus = 'kiezen';   // 0.9: koppellijnen en het nulpunt staan in Tekeningen > 3D maken; 1.2.2 (wens 61): peil 0 ook
      opties.modus = S.modus;
      var sch = t.schaal ? (Math.abs(t.schaal.x - t.schaal.y) / t.schaal.x < 0.001 ? 'schaal: 1 eenheid = ' + getalD(t.schaal.x) + ' mm' : 'schaal: liggend ' + getalD(t.schaal.x) + ', staand ' + getalD(t.schaal.y) + ' mm per eenheid (bijgesteld)') : 'geen schaal (alleen verhouding)';
      if (NA) paneel.appendChild(el('div', { class: 'naast-paneel-kop', 'data-naast': 'kop' }, el('h2', null, 'Alle gevels naast elkaar'),
        el('div', { class: 'zacht klein' }, NA.lijst.length + ' gevels · ' + (NA.bron === 'koppeling' ? 'rond het gebouw (koppelingen)' : 'volgorde van de lijst') + ' · alles op dezelfde schaal. Klik in een gevel om erin te werken; slepen buiten de gevel = schuiven, wiel = zoomen, dubbelklik op een kozijn = het invulblad.'),
        el('div', { class: 'klein naast-nu' }, 'Je werkt in: ', el('b', null, t.naam))));
      paneel.appendChild(el('h2', null, t.naam));
      paneel.appendChild(el('div', { class: 'zacht klein' }, (t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel') + ' · ' + (t.soort === 'dxf' ? 'DXF' : 'beeld') + ' · ' + kz.length + ' kozijnen · ' + sch));
      // 0.9: alle tekenknoppen in een rij bij de tekening (Koppellijn en Nulpunt staan nu in Tekeningen > 3D maken)
      balk = el('div', { class: 'tek-balk gereedschap-rij', role: 'toolbar', 'aria-label': 'Tekenen' },
        el('div', { class: 'balk-groep' }, modusKnop('kiezen', 'Kiezen', 'Kiezen; Ctrl + slepen = kopie'), modusKnop('bewerken', 'Bewerken', 'Hoeken en randen slepen; Ctrl + slepen op een rand = boog')),
        el('div', { class: 'balk-groep' }, modusKnop('rechthoek', 'Rechthoek'), modusKnop('veelhoek', 'Veelhoek'), modusKnop('rond', 'Rond kozijn', 'Cirkel; met Bewerken oprekken tot een ovaal')),
        el('div', { class: 'balk-groep' }, modusKnop('lijn', plat ? 'TS' : 'TS / TD', plat ? 'Tussenstijl: een lijn dwars over de muur' : 'Tussenstijl of tussendorpel'),
          modusKnop('vulling', 'Vakvulling'), plat ? null : modusKnop('roede', 'Roede', 'Twee klikken in een vak; de roeden worden gelijk verdeeld'), plat ? null : modusKnop('rooster', 'Rooster', 'Klik in een vak: ventilatierooster over de hele vakbreedte')),
        el('div', { class: 'balk-groep' }, S.modus === 'schalen' ? modusKnop('schalen', 'Schalen', 'Twee punten en de echte afstand') : null,   // 1.2.2 (wens 61): Peil 0 staat in Tekeningen > 3D maken; (ontwerpregel 65) Schalen start in tab Tekeningen, hier alleen zolang het aan staat
          voorstellen ? el('button', { class: 'knop' + (S.toonVoorstellen ? ' aan' : ''), type: 'button', onclick: function () { S.toonVoorstellen = !S.toonVoorstellen; render(true); } }, 'Voorstellen (' + voorstellen.length + ')') : null,
          el('button', { class: 'knop' + (S.ctrlVast ? ' aan' : ''), type: 'button', title: 'Voor een tablet of telefoon: doet alsof Ctrl ingedrukt is', onclick: function () { S.ctrlVast = !S.ctrlVast; render(true); } }, 'Ctrl vast'),
          el('button', { class: 'knop' + (S.meerKiezen ? ' aan' : ''), type: 'button', 'data-knop': 'meer', title: 'Voor een tablet of telefoon: elke tik zet een kozijn erbij of haalt het eraf', onclick: function () { S.meerKiezen = !S.meerKiezen; if (S.meerKiezen) S.modus = 'kiezen'; render(true); } }, 'Meer kiezen')),
        el('div', { class: 'balk-groep' }, terugKnoppen()));   // 1.0 wens 35: Terug en Opnieuw
      if (NA) balk.insertBefore(el('div', { class: 'balk-groep naast-groep' },   // 1.2.2 (wens 58b)
        el('button', { class: 'knop', type: 'button', 'data-knop': 'een-gevel', title: 'Alleen de gevel waarin je werkt', onclick: function () { ga('#/p/' + p.id + '/t/' + t.id); } }, '← Eén gevel'),
        el('button', { class: 'knop', type: 'button', 'data-knop': 'naast-passend', title: 'Alle gevels in beeld', onclick: function () { if (doek) doek.passend(); } }, 'Passend')), balk.firstChild);
      // wens 22: ook het tekenen in de gevel kan vanuit binnen (gespiegeld); opnieuw merken en opslaan: in het paneel naast de tekening
      // 1.0 wens 38: een gevel is altijd van buitenaf; de schakelaar Vanuit buiten / Vanuit binnen staat alleen in het invulblad
      paneel.appendChild(el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop', type: 'button', disabled: !kz.length, onclick: function () { hermerkDialoog(t, kz, z); } }, 'Opnieuw merken'),
        el('button', { class: 'knop hoofd', type: 'button', onclick: function () { opslaanTekening(t); } }, 'Opslaan')));
      if (S.keuze.length > 1) {   // wens 24: meer kozijnen gekozen
        var gk = kz.filter(function (k) { return S.keuze.indexOf(k.id) >= 0; });
        paneel.appendChild(el('div', { class: 'gekozen-vak meer-vak' },
          el('div', { class: 'rij tussen' }, el('h2', null, S.keuze.length + ' gekozen'), el('span', { class: 'zacht klein' }, gk.map(function (k) { return k.merk; }).join(', '))),
          el('div', { class: 'zacht klein' }, 'Sleep een van de gekozen kozijnen: ze gaan allemaal mee (snappen op de buren). Ctrl + slepen = van elk een kopie met een eigen merk. Pijltjes = een stapje.'),
          el('div', { class: 'knoppenrij' },
            el('button', { class: 'knop', type: 'button', onclick: function () { var r = kader([].concat.apply([], gk.map(function (k) { return k.pts; }))); kopieMeer(gk, (r[2] - r[0]) * 1.1, 0); } }, 'Kopie ernaast (' + gk.length + ')'),
            el('button', { class: 'knop', type: 'button', onclick: function () { kiesLijst([]); } }, 'Keuze leeg'),
            el('button', { class: 'knop gevaar', type: 'button', onclick: function () { kozijnenWeg(gk); } }, 'Verwijderen (' + gk.length + ')'))));
      }
      if (voorstellen && voorstellen.length && S.toonVoorstellen && S.modus === 'kiezen')
        paneel.appendChild(el('div', { class: 'info klein' }, 'Blauw gestippeld = herkend als kozijn. Klik erop om het toe te voegen (alleen de vorm, de maten blijven leeg). ',
          el('button', { class: 'knop klein', type: 'button', onclick: function () { alleVoorstellen(t, voorstellen); } }, 'Alle ' + voorstellen.length + ' toevoegen')));
      if (gekozen && S.keuze.length <= 1) paneel.appendChild(gekozenVak(gekozen, t, p, lijnKeuze));
      paneel.appendChild(el('div', { class: 'rij tussen' }, el('h3', null, 'Kozijnen op deze tekening')));   // 1.2.2 (ontwerpregel 65): Tekening ... (naam, soort, verwijderen) staat in tab Tekeningen
    } else {
      paneel.appendChild(el('h2', null, t.naam));
      // 1.0 (wens 30): op de bouw is de tekening om te kijken en kozijnen aan te tikken
      paneel.appendChild(el('div', { class: 'zacht klein' }, 'Tik op een kozijn: ' + vlakNaam() + ' gaat open. Daarna het volgende kozijn, of terug naar deze tekening.'));
      if ((p.fase || 'voorbereiding') !== 'voorbereiding') paneel.appendChild(el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop', type: 'button', 'data-knop': 'toevoegen', onclick: function () { ga('#/p/' + p.id + '/toevoegen'); } }, 'Kozijn toevoegen'),
        telefoonBouw() ? null : el('button', { class: 'knop', type: 'button', onclick: function () { ga('#/p/' + p.id + '/project'); } }, 'Terug naar het overzicht')));   // 1.2.6 (T8): op de telefoon staat de terugpijl al bovenin
      if (bouwTekent) {
        paneel.appendChild(el('div', { class: 'gereedschap bouw-gereedschap' }, modusKnop('kiezen', 'Inmeten', 'Tik een kozijn om het in te meten'), modusKnop('rechthoek', 'Rechthoek', 'Een kozijn dat niet op de tekening staat (nieuw op de bouw)'),
          modusKnop('rond', 'Rond kozijn', 'Cirkel (nieuw op de bouw)'), modusKnop('lijn', plat ? 'TS' : 'TS / TD', 'Tussenstijl of tussendorpel'), modusKnop('vulling', 'Vakvulling'),
          plat ? null : modusKnop('roede', 'Roede', 'Twee klikken in een vak; de roeden worden gelijk verdeeld'), plat ? null : modusKnop('rooster', 'Rooster', 'Klik in een vak: ventilatierooster over de hele vakbreedte'),
          modusKnop('bewerken', 'Bewerken', 'Alleen een kozijn dat je hier nieuw gemaakt hebt: hoeken en randen slepen, Ctrl + rand slepen = boog'),
          el('button', { class: 'knop' + (S.ctrlVast ? ' aan' : ''), type: 'button', title: 'Doet alsof Ctrl ingedrukt is (rand slepen = boog)', onclick: function () { S.ctrlVast = !S.ctrlVast; render(true); } }, 'Ctrl vast'),
          terugKnoppen()));
        if (S.modus === 'kiezen') paneel.appendChild(el('div', { class: 'zacht klein' }, 'Tik op een kozijn om het in te meten; daarna Terug naar tekening voor het volgende. Staat een kozijn niet op de tekening? Teken het met Rechthoek of Rond kozijn: het krijgt het volgende vrije merk en "nieuw op de bouw".'));
        if (gekozen && S.modus !== 'kiezen') paneel.appendChild(el('div', { class: 'gekozen-vak' },
          el('div', { class: 'rij tussen' }, el('h2', null, gekozen.merk), gekozen.bouw ? el('span', { class: 'kz-label nieuw' }, 'nieuw op de bouw') : st(gekozen.status)),
          el('div', { class: 'knoppenrij' },
            el('button', { class: 'knop hoofd', type: 'button', onclick: function () { ga('#/p/' + p.id + '/k/' + gekozen.id); } }, 'Openen'),
            gekozen.bouw ? el('button', { class: 'knop gevaar', type: 'button', onclick: function () { kozijnWeg(gekozen); } }, 'Verwijderen') : null)));
      }
    }
    paneel.appendChild(legenda);
    // 1.2.2 (wens 61): de koppelkaart staat alleen in Tekeningen > 3D maken
    paneel.appendChild(el('div', { class: 'ruimte' }));
    paneel.appendChild(el('div', { class: 'kozijnlijst' }, kz.map(function (k) {
      return el('button', { type: 'button', class: k.id === S.gekozen || S.keuze.indexOf(k.id) >= 0 || (!isKantoor() && k.id === S.laatst) ? 'gekozen' : '', onclick: function (ev) { if (isKantoor()) { if (ev.ctrlKey || ev.metaKey || S.meerKiezen) opties.opKozijn(k, true); else { S.keuze = [k.id]; S.gekozen = k.id; S.lijnKeuze = null; render(true); } } else { S.terugNaar = { hash: '#/p/' + p.id + '/t/' + t.id, tekst: 'Terug naar tekening' }; ga('#/p/' + p.id + '/k/' + k.id); } } },
        el('span', { class: 'merk' }, (k.status === 'groen' ? '✓ ' : '') + k.merk), el('span', { class: 'zacht klein' }, vormTekst(k, true)), st(k.status));
    })));
    if (!kz.length) paneel.appendChild(el('div', { class: 'zacht' }, isKantoor() ? 'Nog geen kozijnen. Klik een voorstel aan, of teken een rechthoek, veelhoek of rond kozijn.' : 'Op deze tekening zijn nog geen kozijnen aangeklikt.'));
    // 0.8: de gevel met het koppelnummer ernaast (rechts; op een telefoon eronder), om daar meteen de liggende lijn te trekken
    var naast = null;   // 1.2.2 (wens 61): de gevel naast de plattegrond (koppelen) staat in Tekeningen > 3D maken
    if (balk) {   // 0.9 kantoor (tab Kozijnen): links het 3D en de lijst, in het midden de knoppen boven de tekening, rechts het paneel
      var midden = el('div', { class: 'tek-midden' }, balk, vak);
      var geheelK = el('div', { class: 'tek-vak kantoor-tek' + (naast ? ' met-naast' : ' met-links') + (NA ? ' naast-scherm' : '') }, naast ? null : tekLinks(z, t, NA ? naastLinks : null), midden, naast ? naast.vak : null, paneel);
      setTimeout(function () {
        if (doek) doek.weg(); doek = Doek(vak, t, opties); if (naast && naast.start) naast.start();
        if (NA) {   // 1.2.2: voor de toetsen, en de klik die in een andere gevel begon
          S.naastD = { doek: doek, veld: opties.naast.veld, bladen: opties.naast.veld.bladen, getekend: opties.naast.veld.getekend, merken: opties.naast.veld.merken, laden: function () { return tekLaad; },
            scherm: function (id, q) { var b = opties.naast.veld.blad(id), w = doek.naastSt(); if (!b || !w) return null; var m = opties.naast.veld.wq(b, q); return [w.ox + m[0] * w.s, w.oy + m[1] * w.s]; } };
          if (S.naastKlik) { var kl = S.naastKlik; S.naastKlik = null; doek.klikScherm(kl[0], kl[1]); }
        }
      }, 0);
      return [kop(NA ? 'Alle gevels naast elkaar' : t.naam, p.werknummer, '#/p/' + p.id + '/kozijnen'), projKopVak(z, 'kozijnen'), geheelK];
    }
    var geheel = el('div', { class: 'tek-vak' + (S.sessie.proef ? ' met-proef' : '') + (naast ? ' met-naast' : '') }, vak, naast ? naast.vak : null, paneel);
    setTimeout(function () { if (doek) doek.weg(); doek = Doek(vak, t, opties); if (naast && naast.start) naast.start(); }, 0);
    return [kop(t.naam, p.werknummer, '#/p/' + p.id), geheel];
  }
  // ------------------------------------------------------------------ 0.8: koppelen (koppelnummer, koppellijnen, nulpunt) in de tekening
  /** Opslaan (geeft de belofte; fout = melding in de dialoog). */
  function kpBewaar(t, body) {
    var b = { id: t.id }; Object.keys(body).forEach(function (x) { b[x] = body[x]; });
    return doe('/api/k/koppel', b).then(function (j) { (j.uit && j.uit.meldingen || []).forEach(function (m) { toast(m, 'ok'); }); return j; });
  }
  function kpNa() { return laadProject(S.projId).then(function () { render(true); }); }
  function kpOpslaan(t, body, ok) {
    return kpBewaar(t, body).then(function () { if (ok) toast(ok, 'ok'); return kpNa(); }, function (e) { toast(e.message, 'fout'); });
  }
  function kpKloon(l) { return JSON.parse(JSON.stringify(l || [])); }
  /** Wat het tekenvlak nodig heeft om de koppellijnen te tonen en te bewerken. naast = { nr } als dit de gevel naast de plattegrond is. */
  /** 1.2.2 (wens 64): de kleur van een koppelnummer = de kleur van die gevel: de fase van zijn fasevlak (of van de meeste kozijnen erop),
      zonder fase een vaste kleur per gevel uit een rustige reeks. Geeft function (nr) -> kleur. */
  var GEVEL_REEKS = ['#2f6f9f', '#c0703a', '#3f8a5a', '#6f7f8f', '#b08a2e', '#3f8f8f', '#a04a5a', '#5f7a2f', '#4a7f6a', '#8f6a4a'];
  /** 1.2.3 (T10): paars, lila of roze (tint 255-335 graden, niet grijs) */
  function paarsAchtig(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '')); if (!m) return false;
    var r = parseInt(m[1], 16) / 255, g = parseInt(m[2], 16) / 255, b = parseInt(m[3], 16) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h;
    if (d < 0.12) return false;
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360;
    return h >= 255 && h <= 335;
  }
  function gevelKleuren(z) {
    var fasen = {}; (z.fasen || []).forEach(function (f) { fasen[f.id] = f; });
    var per = {}, i = 0;
    FA.tekVolgorde(z).forEach(function (t) {
      if (t.gebruik === 'plattegrond' || t.los) return;
      var kl = null, v = (t.fv || []).filter(function (x) { return fasen[x.fase]; })[0];
      if (v) kl = fasen[v.fase].kleur;
      else {
        var tel = {}; z.kozijnen.forEach(function (k) { var f = k.tekening === t.id && k.faseNu && k.faseNu.id; if (f && fasen[f]) tel[f] = (tel[f] || 0) + 1; });
        var best = Object.keys(tel).sort(function (a, b) { return tel[b] - tel[a]; })[0];
        if (best) kl = fasen[best].kleur;
      }
      if (!kl || paarsAchtig(kl)) kl = GEVEL_REEKS[i % GEVEL_REEKS.length];   // 1.2.3 (T10, wens 64): geen paarse lijnen, ook niet bij een paarse fase
      i++;
      [t.kp && t.kp.nr].concat(((t.kp && t.kp.lijnen) || []).map(function (l) { return l.nr; })).forEach(function (n) { if (n && !per[String(n).toLowerCase()]) per[String(n).toLowerCase()] = kl; });
    });
    return function (nr) { return per[String(nr || '').toLowerCase()] || GEVEL_REEKS[Math.abs(String(nr || '').split('').reduce(function (a, c) { return a * 31 + c.charCodeAt(0) | 0; }, 7)) % GEVEL_REEKS.length]; };
  }
  function koppelOpties(t, z, naast) {
    var plat = t.gebruik === 'plattegrond', kp = t.kp || { nr: '', lijnen: [], nulpunt: null }, lijnen = kp.lijnen || [], nul = null, eigen = false;
    if (plat) {
      var res = KP.bereken(z);
      if (res.model && res.model.nulTek.id === t.id) { nul = res.model.n0; eigen = res.model.nulpunt.gekozen; }
      else if (kp.nulpunt) { nul = kp.nulpunt; eigen = true; }
    }
    return {
      plat: plat, lijnen: lijnen, nulpunt: nul, nulpuntEigen: eigen, bewerk: isKantoor(), gekozen: null, kleur: gevelKleuren(z),   // 1.2.2 (wens 64)
      peil0: !plat && typeof kp.peil0 === 'number' ? kp.peil0 : null,   // 1.1 (wens 46)
      peilVan: plat || typeof kp.peil0 !== 'number' ? null : (function () { var rk = KP.bereken(z); return function (l) { return peilTekst(t, l, rk); }; })(),
      opPeil0: function (v, gesleept) {
        if (S.modus === 'peil0') S.modus = 'kiezen';
        if (S.m3 && S.m3.mg === 'peil0') S.m3.mg = 'kiezen';
        kpOpslaan(t, { peil0: Math.round(Math.max(0, Math.min(t.h, v)) * 100) / 100 }, gesleept ? 'Peil 0 verlegd.' : 'Peil 0 gezet in ' + t.naam + ': de hoogtes in het 3D en in de export gaan daarvan uit. Sleep de groene lijn om hem te verleggen.');
      },
      opNieuw: function (pts) { if (plat) kpNieuwPlat(t, z, pts); else kpNieuwGevel(t, pts, naast); },
      opOm: function (i) { var l = kpKloon(lijnen); l[i].punten = l[i].punten.slice().reverse(); kpOpslaan(t, { lijnen: l }); },   // 1.2.3 (T7): geen melding, het pijltje laat het zien
      opKies: function (i) { kpLijnDialoog(t, i); },
      opVerplaats: function (i, nieuw) { var l = kpKloon(lijnen); l[i] = nieuw; kpOpslaan(t, { lijnen: l }); },
      opNulpunt: function (p) { S.modus = 'kiezen'; kpOpslaan(t, { nulpunt: p }, 'Nulpunt gezet: dit punt is (0, 0, 0) in het 3D-model.'); }
    };
  }
  function volgendKoppelNr(z) {
    var max = 0;
    z.tekeningen.forEach(function (t) { if (!t.kp) return; [t.kp.nr].concat((t.kp.lijnen || []).map(function (l) { return l.nr; })).forEach(function (n) { if (/^\d+$/.test(n || '') && +n > max) max = +n; }); });
    return String(max + 1);
  }
  /** Plattegrond: een nieuwe koppellijn; kies het nummer uit de gevels die nog geen lijn in een plattegrond hebben (of typ het). Daarna opent de gevel ernaast. */
  function kpNieuwPlat(t, z, pts) {
    var gebruikt = {};
    z.tekeningen.forEach(function (x) { if (x.gebruik === 'plattegrond' && x.kp) (x.kp.lijnen || []).forEach(function (l) { gebruikt[l.nr.toLowerCase()] = 1; }); });
    var vrij = volgendKoppelNr(z), gevels = z.tekeningen.filter(function (x) { return x.gebruik !== 'plattegrond' && !x.los; }).map(function (g) {
      var nr = (g.kp && g.kp.nr) || ((g.kp && g.kp.lijnen && g.kp.lijnen[0]) ? g.kp.lijnen[0].nr : '');
      return { g: g, nr: nr };
    }).filter(function (x) { return !x.nr || !gebruikt[x.nr.toLowerCase()]; });
    var inp = el('input', { type: 'text', maxlength: 12, placeholder: 'bv. ' + vrij, 'aria-label': 'Koppelnummer' });
    var knoppen = [{ tekst: 'Annuleren', waarde: null }];
    gevels.slice(0, 8).forEach(function (x) { knoppen.push({ tekst: (x.nr ? x.nr : vrij + ' (nieuw)') + ' · ' + x.g.naam, waarde: { nr: x.nr || vrij, gevel: x.g, geef: !x.nr } }); });
    knoppen.push({ tekst: 'Dit nummer', klasse: 'hoofd', actie: function () { var n = KP.nrVan(inp.value); if (!n) throw new Error('Typ een koppelnummer: letters en cijfers, bv. ' + vrij + '.'); return { nr: n }; } });
    dialoog('Koppellijn ' + pts.length + ' punten', [el('p', null, 'Welke gevel hoort bij deze lijn? Kies een gevel die nog geen lijn in de plattegrond heeft, of typ een nummer.'),
      el('label', { class: 'veld' }, el('span', null, 'Koppelnummer'), inp),
      el('p', { class: 'zacht klein' }, 'Daarna opent de gevel ernaast: trek daar de liggende lijn tussen dezelfde twee punten.')], knoppen).then(function (w) {
        if (!w || typeof w !== 'object') return;
        var l = kpKloon((t.kp && t.kp.lijnen) || []);
        if (l.some(function (x) { return x.nr.toLowerCase() === w.nr.toLowerCase(); })) { toast('Koppelnummer ' + w.nr + ' staat al op deze plattegrond. Klik die lijn aan om hem te wijzigen of te verwijderen.', 'fout'); return; }
        l.push({ nr: w.nr, punten: pts });
        return kpBewaar(t, { lijnen: l }).then(function () { return w.gevel && w.geef ? kpBewaar(w.gevel, { nr: w.nr }) : null; }).then(function () {
          toast('Koppellijn ' + w.nr + ' opgeslagen.', 'ok');
          S.naast = { nr: w.nr }; S.naastModus = null; S.modus = 'kiezen';
          return kpNa();
        });
      }).catch(function (e) { toast(e.message, 'fout'); });
  }
  /** Gevel: een nieuwe liggende koppellijn. Naast de plattegrond: meteen met dat nummer; anders een vraag om nummer en peil. */
  function kpNieuwGevel(t, pts, naast) {
    var oud = kpKloon((t.kp && t.kp.lijnen) || []);
    function bewaar(nr, peil) {
      var vorige = oud.filter(function (x) { return x.nr.toLowerCase() === nr.toLowerCase(); })[0];
      var l = oud.filter(function (x) { return x !== vorige; }).concat([{ nr: nr, p1: pts[0], p2: pts[1], hoogte: peil === undefined ? (vorige ? vorige.hoogte : 0) : peil }]);
      var body = { lijnen: l };
      if (!(t.kp && t.kp.nr)) body.nr = nr;
      return kpBewaar(t, body);
    }
    if (naast) {
      bewaar(naast.nr).then(function () { toast('Koppellijn ' + naast.nr + ' in ' + t.naam + ' opgeslagen (peil 0 mm; klik het nummer om het peil te wijzigen).', 'ok'); S.naastModus = null; return kpNa(); }).catch(function (e) { toast(e.message, 'fout'); });
      return;
    }
    var heeft = {}; oud.forEach(function (x) { heeft[x.nr.toLowerCase()] = 1; });
    var voorstel = t.kp && t.kp.nr && !heeft[t.kp.nr.toLowerCase()] ? t.kp.nr : (!oud.length && t.kp && t.kp.nr ? t.kp.nr : '');
    var nr = el('input', { type: 'text', maxlength: 12, value: voorstel, placeholder: 'bv. 1', 'aria-label': 'Koppelnummer' });
    var peil = el('input', { type: 'text', inputmode: 'numeric', value: '0', 'aria-label': 'Peil in mm' });
    dialoog('Koppellijn in de gevel', [el('label', { class: 'veld' }, el('span', null, 'Koppelnummer (hetzelfde als de lijn in de plattegrond)'), nr),
      el('label', { class: 'veld' }, el('span', null, 'Peil van de lijn (mm, bv. 0 = bovenkant vloer of maaiveld)'), peil),
      el('p', { class: 'zacht klein' }, 'Meer panelen in een gevel (een uitslag)? Elk paneel een eigen lijn met een eigen nummer.')],
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
        var n = KP.nrVan(nr.value), pl = String(peil.value || '0').replace(/\s/g, '').replace(',', '.');
        if (!n) throw new Error('Typ een koppelnummer: letters en cijfers, bv. 1 of 5a.');
        if (!/^-?\d+(\.\d+)?$/.test(pl)) throw new Error('Het peil is een getal in mm (bv. 0 of -600).');
        return bewaar(n, Math.round(+pl)).then(function () { return 'ok'; });
      } }]).then(function (w) { if (w === 'ok') { toast('Koppellijn opgeslagen.', 'ok'); S.modus = 'kiezen'; kpNa(); } });
  }
  /** Een koppellijn aanklikken: nummer, peil (gevel), omdraaien en de gevel ernaast (plattegrond), verwijderen. */
  function kpLijnDialoog(t, i) {
    var lijnen = kpKloon((t.kp && t.kp.lijnen) || []), l = lijnen[i], plat = t.gebruik === 'plattegrond';
    if (!l) return;
    var nr = el('input', { type: 'text', maxlength: 12, value: l.nr, 'aria-label': 'Koppelnummer' });
    var p0 = !plat && t.kp && typeof t.kp.peil0 === 'number';   // 1.1 (wens 46): met een peil-0-lijn volgt het peil van de lijn daaruit
    var peil = plat ? null : el('input', { type: 'text', inputmode: 'numeric', value: String(l.hoogte || 0), 'aria-label': 'Peil in mm', disabled: p0 });
    var knoppen = [{ tekst: 'Verwijderen', klasse: 'gevaar', actie: function () { lijnen.splice(i, 1); return kpBewaar(t, { lijnen: lijnen }).then(function () { return 'weg'; }); } }];
    if (plat) { knoppen.push({ tekst: 'Omdraaien', waarde: 'om' }); knoppen.push({ tekst: 'Gevel ernaast', waarde: 'naast' }); }
    knoppen.push({ tekst: 'Annuleren', waarde: null });
    knoppen.push({ tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
      var n = KP.nrVan(nr.value);
      if (!n) throw new Error('Typ een koppelnummer: letters en cijfers, bv. 1 of 5a.');
      l.nr = n;
      if (peil) { var pl = String(peil.value || '0').replace(/\s/g, '').replace(',', '.'); if (!/^-?\d+(\.\d+)?$/.test(pl)) throw new Error('Het peil is een getal in mm.'); l.hoogte = Math.round(+pl); }
      return kpBewaar(t, { lijnen: lijnen }).then(function () { return 'ok'; });
    } });
    dialoog('Koppellijn ' + l.nr, [el('label', { class: 'veld' }, el('span', null, 'Koppelnummer'), nr),
      peil ? el('label', { class: 'veld' }, el('span', null, p0 ? 'Peil van de lijn (mm): volgt nu uit de peil-0-lijn van deze gevel' : 'Peil van de lijn (mm)'), peil) : el('p', { class: 'zacht klein' }, (l.punten || []).length + ' punten, van links naar rechts gezien van buiten. Omdraaien wisselt links en rechts (en dus welke kant buiten is).')], knoppen).then(function (w) {
        if (w === 'om') { lijnen[i].punten = lijnen[i].punten.slice().reverse(); return kpOpslaan(t, { lijnen: lijnen }, 'Koppellijn ' + l.nr + ' omgedraaid.'); }
        if (w === 'naast') { S.naast = { nr: l.nr }; S.naastModus = null; render(true); return; }
        if (w === 'ok' || w === 'weg') { toast(w === 'weg' ? 'Koppellijn verwijderd.' : 'Koppellijn opgeslagen.', 'ok'); S.naast = w === 'weg' ? null : S.naast; return kpNa(); }
      });
  }
  function kpNrDialoog(t) {
    var nr = el('input', { type: 'text', maxlength: 12, value: (t.kp && t.kp.nr) || '', placeholder: 'bv. 1 of 5a', 'aria-label': 'Koppelnummer' });
    dialoog('Koppelnummer van ' + t.naam, [el('label', { class: 'veld' }, el('span', null, 'Koppelnummer'), nr), el('p', { class: 'zacht klein' }, 'Het nummer van de lijn in de plattegrond die bij deze gevel hoort. Leeg = geen nummer.')],
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Opslaan', klasse: 'hoofd', actie: function () { return kpBewaar(t, { nr: nr.value.trim() }).then(function () { return 'ok'; }); } }]).then(function (w) { if (w === 'ok') kpNa(); });
  }
  /** Het blok Koppeling in het paneel van de tekening: nummer, lijnen met de lengtecontrole, meldingen, knop 3D. */
  /** 1.1 (wens 46): het peil van een koppellijn in een gevel: met een peil-0-lijn uitgerekend (mm), anders het getypte peil. */
  function peilTekst(t, l, res) {
    var P = res && res.model && res.model.perNr ? res.model.perNr[String(l.nr).toLowerCase()] : null;
    if (P && P.tg && P.tg.id === t.id && P.peilBron === 'peil-0-lijn') return getal(Math.round(P.peil)) + ' (uit peil 0)';
    return getal(l.hoogte || 0);
  }
  function koppelVak(t, z) {
    var plat = t.gebruik === 'plattegrond', kp = t.kp || { nr: '', lijnen: [] }, lijnen = kp.lijnen || [], res = KP.bereken(z), nrs = {};
    lijnen.forEach(function (l) { nrs[l.nr.toLowerCase()] = 1; }); if (kp.nr) nrs[kp.nr.toLowerCase()] = 1;
    var ctl = res.controles.filter(function (c) { return nrs[c.nr.toLowerCase()]; });
    var meld = res.meldingen.filter(function (m) { var lm = m.toLowerCase(); return Object.keys(nrs).some(function (n) { return lm.indexOf('koppelnummer ' + n + ' ') >= 0 || lm.indexOf('koppelnummer ' + n + ':') >= 0 || lm.indexOf('koppeling ' + n + ':') >= 0; }) || m.indexOf(t.naam) >= 0; });
    var blok = el('div', { class: 'koppel-vak' }, el('div', { class: 'rij tussen' }, el('h3', null, 'Koppeling'), el('button', { class: 'knop klein', type: 'button', 'data-knop': 'naar-3d', onclick: function () { ga('#/p/' + S.projId + '/3d'); } }, '3D bekijken')));
    if (!plat) blok.appendChild(el('div', { class: 'klein rij' }, el('span', null, 'Koppelnummer: '), el('b', { 'data-koppelnr': kp.nr || '' }, kp.nr || '–'), isKantoor() ? el('button', { class: 'knop klein', type: 'button', onclick: function () { kpNrDialoog(t); } }, kp.nr ? 'Wijzigen' : 'Geven') : null));
    if (!lijnen.length) blok.appendChild(el('div', { class: 'zacht klein' }, plat ? 'Nog geen koppellijnen. Knop Koppellijn: klik de punten langs de buitenkant van een gevel, van links naar rechts zoals je er van buiten voor staat.' : 'Nog geen koppellijn. Knop Koppellijn: een liggende lijn tussen dezelfde twee punten als de lijn in de plattegrond.'));
    lijnen.forEach(function (l, i) {
      var c = ctl.filter(function (x) { return x.nr.toLowerCase() === l.nr.toLowerCase(); })[0];
      blok.appendChild(el('button', { class: 'koppel-rij' + (c && c.waarschuwing ? ' waarschuwing' : ''), type: 'button', 'data-koppel': l.nr, onclick: function () { if (isKantoor()) kpLijnDialoog(t, i); else if (plat) { S.naast = { nr: l.nr }; render(true); } } },
        el('span', { class: 'kp-nr' }, '⇄ ' + l.nr), el('span', { class: 'klein' }, (c ? c.tekst.replace(/^Koppeling [^:]+: /, '') : 'nog niet gekoppeld') + (plat ? '' : ' · peil ' + peilTekst(t, l, res) + ' mm'))));
    });
    if (!plat) {   // 1.1 (wens 46): de peil-0-lijn van deze gevel
      var heeftP0 = typeof kp.peil0 === 'number';
      blok.appendChild(el('div', { class: 'klein rij', 'data-peil0': heeftP0 ? 'ja' : 'nee' }, el('span', null, 'Peil 0: '), el('b', null, heeftP0 ? 'gezet (groene lijn)' : 'nog niet'),
        el('span', { class: 'zacht' }, heeftP0 ? ' · de hoogtes in het 3D gaan ervan uit' : ' · knop Peil 0: klik de hoogte van peil 0 in de gevel'),
        isKantoor() && heeftP0 ? el('button', { class: 'knop klein', type: 'button', 'data-knop': 'peil0-weg', onclick: function () { kpOpslaan(t, { peil0: null }, 'Peil 0 weggehaald: het peil van de koppellijn geldt weer.'); } }, 'Weghalen') : null));
    }
    if (plat && res.model && res.model.nulTek.id === t.id) blok.appendChild(el('div', { class: 'zacht klein' }, 'Nulpunt (rood kruis): ' + (res.model.nulpunt.gekozen ? 'zelf gekozen' : 'het eerste punt van de eerste koppellijn') + '.'));
    meld.forEach(function (m) { blok.appendChild(el('div', { class: 'let klein' }, m)); });
    return blok;
  }
  /** De gevel met koppelnummer nr naast de plattegrond (op een telefoon eronder). Geeft { vak, start }. */
  function naastVak(t, z, nr) {
    var lc = String(nr).toLowerCase();
    function heeftLijn(x) { return x.kp && (x.kp.lijnen || []).some(function (l) { return l.nr.toLowerCase() === lc; }); }
    var gevels = z.tekeningen.filter(function (x) { return x.gebruik !== 'plattegrond' && !x.los; });
    var gt = gevels.filter(heeftLijn)[0] || gevels.filter(function (x) { return x.kp && x.kp.nr && x.kp.nr.toLowerCase() === lc; })[0];
    var sluit = el('button', { class: 'knop klein', type: 'button', 'aria-label': 'Gevel sluiten', title: 'Sluiten', onclick: function () { S.naast = null; S.naastModus = null; render(true); } }, '×');
    if (!gt) return { vak: el('div', { class: 'tek-naast' }, el('div', { class: 'naast-kop' }, el('b', null, 'Koppelnummer ' + nr), sluit),
      el('div', { class: 'naast-leeg' }, el('p', null, 'Geen gevel met koppelnummer ' + nr + '. Welke gevel hoort bij deze lijn?'),
        isKantoor() ? el('div', { class: 'knoppenrij' }, gevels.map(function (g) { return el('button', { class: 'knop', type: 'button', onclick: function () { kpOpslaan(g, { nr: nr }, g.naam + ' heeft nu koppelnummer ' + nr + '.'); } }, g.naam + (g.kp && g.kp.nr ? ' (nu ' + g.kp.nr + ')' : '')); })) : null)), start: null };
    var heeft = heeftLijn(gt), mod = !isKantoor() ? 'kiezen' : S.naastModus || (heeft ? 'kiezen' : 'koppel');
    var dv = el('div', { class: 'tek-doek naast-doek' + (mod !== 'kiezen' ? ' tekenen' : '') });
    var kop = el('div', { class: 'naast-kop' }, el('b', null, gt.naam), el('span', { class: 'zacht klein' }, heeft ? 'koppellijn ' + nr + ' (sleep een punt om te verleggen)' : 'trek lijn ' + nr + ': klik links en rechts, liggend'),
      isKantoor() && heeft ? el('button', { class: 'knop klein' + (mod === 'koppel' ? ' aan' : ''), type: 'button', 'data-knop': 'naast-koppel', onclick: function () { S.naastModus = mod === 'koppel' ? 'kiezen' : 'koppel'; render(true); } }, 'Opnieuw trekken') : null,
      el('button', { class: 'knop klein', type: 'button', onclick: function () { ga('#/p/' + S.projId + '/t/' + gt.id); } }, 'Openen'), sluit);
    var opt = { kozijnen: z.kozijnen.filter(function (k) { return k.tekening === gt.id; }), voorstellen: null, gekozen: null, lijn: null, modus: mod, kantoor: false, keuze: [], spiegel: false, plattegrond: false,
      koppel: koppelOpties(gt, z, { nr: nr }), opKozijn: function () { }, opVoorstel: function () { } };
    return { vak: el('div', { class: 'tek-naast', 'data-naast': gt.id }, kop, dv), start: function () { if (doek2) doek2.weg(); doek2 = Doek(dv, gt, opt); S.doek2 = doek2; } };
  }

  // ------------------------------------------------------------------ 0.8: de tab 3D (loodrechte projectie, eigen rekenwerk op een tekenvlak)
  function drieDScherm() {
    var z = zicht(), p = z.project, res = KP.bereken(z), m = res.model;
    if (S.d3tek === undefined) S.d3tek = true;
    var vak = el('div', { class: 'd3-doek' });
    var knoppen = el('div', { class: 'knoppenrij d3-knoppen' },
      !isKantoor() ? null : [['boven', 'Boven'], ['voor', 'Voor'], ['schuin', 'Schuin']].map(function (x) { return el('button', { class: 'knop klein', type: 'button', 'data-d3': x[0], disabled: !m, onclick: function () { if (S.d3) S.d3.stand(x[0]); } }, x[1]); }),
      el('button', { class: 'knop klein', type: 'button', 'data-d3': 'passend', disabled: !m, onclick: function () { if (S.d3) S.d3.passend(); } }, 'Passend'),
      isKantoor() ? el('label', { class: 'vinkje klein' }, el('input', { type: 'checkbox', checked: S.d3tek, 'data-d3': 'tekeningen', onchange: function (e) { S.d3tek = e.target.checked; if (S.d3) S.d3.teken(); } }), ' tekeningen tonen') : null,
      isKantoor() ? el('label', { class: 'vinkje klein' }, el('input', { type: 'checkbox', checked: !!S.d3coord, 'data-d3': 'coordinaten', onchange: function (e) { S.d3coord = e.target.checked; if (S.d3) S.d3.teken(); } }), ' co' + String.fromCharCode(246) + 'rdinaten tonen') : null,
      isKantoor() && m ? el('button', { class: 'knop klein', type: 'button', 'data-d3': 'nulpunt', onclick: function () { S.m3 = { pid: p.id, plat: m.nulTek.id, gevel: null, mp: 'nulpunt', mg: 'kiezen', wachtNr: null }; ga('#/p/' + p.id + '/3dmaken/' + m.nulTek.id); } }, 'Nulpunt kiezen') : null);
    var info = [];
    if (!m) info.push(el('div', { class: 'info' }, el('b', null, 'Nog geen 3D. '), 'Zo werkt het: geef in Tekeningen > 3D maken een gevel een koppelnummer, trek in de plattegrond met Koppellijn een lijn langs die gevel (van links naar rechts gezien van buiten) en trek in de gevel een liggende lijn tussen dezelfde twee punten. Schaal de plattegrond (of de gevel). Dan staan de gevels hier rechtop op de plattegrond.'));
    if (res.meldingen.length && isKantoor()) info.push(el('div', { class: 'let klein d3-meldingen' }, res.meldingen.map(function (x) { return el('div', null, x); })));
    if (res.controles.length && isKantoor()) info.push(el('div', { class: 'd3-controles klein' }, el('h3', null, 'Lengtecontrole'), res.controles.map(function (c) { return el('div', { class: c.waarschuwing ? 'let-op' : 'zacht' }, (c.waarschuwing ? '⚠ ' : '') + c.tekst); })));
    if (m && !isKantoor()) info.push(el('div', { class: 'zacht klein' }, 'Tik een kozijn om het in te vullen. Slepen = draaien, twee vingers = zoomen.'));   // 1.1 (punt 56): op de bouw zo rustig mogelijk
    if (m && isKantoor()) {
      var zonder = z.kozijnen.filter(function (k) { return !m.kozijnen[k.id]; });
      info.push(el('div', { class: 'zacht klein' }, 'Sleep = draaien · wiel of twee vingers = zoomen · Shift + slepen (of rechts slepen) = schuiven · klik een kozijn = invulblad. ' + Object.keys(m.kozijnen).length + ' kozijnen in 3D' + (zonder.length ? ', ' + zonder.length + ' zonder plek (geen koppellijn op hun tekening)' : '') + '.'));
      info.push(el('h3', null, 'Referentiepunten (mm)'));
      info.push(el('div', { class: 'tabelvak' }, el('table', { class: 'lijst d3-ref' }, el('thead', null, el('tr', null, ['Punt', 'x', 'y', 'z'].map(function (x, i) { return el('th', { class: i ? 'getal' : '' }, x); }))),
        el('tbody', null, m.referenties.map(function (r) { return el('tr', null, el('td', null, r.naam), el('td', { class: 'getal' }, getal(r.x)), el('td', { class: 'getal' }, getal(r.y)), el('td', { class: 'getal' }, getal(r.z))); })))));
      info.push(el('p', { class: 'zacht klein' }, 'Nulpunt: ' + (m.nulpunt.gekozen ? 'zelf gekozen' : 'het eerste punt van de eerste koppellijn') + ' in ' + m.nulpunt.tekening + '. x naar rechts, y diep (naar boven in de plattegrond), z omhoog. Het exportbestand (Export opmeting) bevat dit model.'));
    }
    if (m) setTimeout(function () { if (S.d3) S.d3.weg(); S.d3 = DrieD(vak, z, res, { opGevel: isKantoor() ? function (t) { ga('#/p/' + p.id + '/t/' + t.id); } : null }); }, 0);
    return [kop('3D', p.werknummer, '#/p/' + p.id + (isKantoor() ? '/tekeningen' : '')), el('div', { class: 'inhoud breed d3-scherm' },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: '#/p/' + p.id }, p.werknummer), ' / 3D'),
      projKopVak(z, 'tekeningen'),
      el('div', { class: 'rij tussen' }, el(isKantoor() ? 'h2' : 'h1', null, '3D · ' + p.werknummer), knoppen), m ? d3Snede(m, false) : null, m ? vak : null, info)];
  }
  /** Het 3D-tekenvlak: de plattegrond plat, de gevels rechtop op hun lijn, de kozijnen erop. Loodrecht (geen perspectief): een gevelvlak wordt een parallellogram,
      dus de geveltekening past erop met een gewone transformatie. Draaien (slepen), zoomen (wiel, twee vingers), schuiven (Shift/rechts), klikken = invulblad. */
  // ------------------------------------------------------------------ 1.2.3 (wens 82): de plattegrond op de kaart
  // Twee hoeken met hun coordinaten (of een hoek en het noorden): daaruit volgen de plek en de draaiing (js/geo.js). Er gaat niets naar een kaartdienst.
  /** De ligging van een plattegrond (zicht) op de kaart, in modelcoordinaten (mm, zoals het 3D). Geeft het resultaat van Geo.leg met peil, of { fout }. */
  function kaartLigging(res, t) {
    if (!t || !t.kaart || !t.kaart.punten || !t.kaart.punten.length) return null;
    var m = res && res.model, vl = m ? (m.vloeren || []).filter(function (v) { return v.t.id === t.id; })[0] : null;
    var sp = vl ? vl.sp : t.schaal, n0 = vl ? m.n0 : [0, 0];
    if (!sp) return { fout: 'Schaal de plattegrond eerst: zonder schaal is er geen afstand op de tekening.' };
    var pts = t.kaart.punten.map(function (q) { return { m: [(q.u - n0[0]) * sp.x, (n0[1] - q.v) * sp.y], lat: q.lat, lon: q.lon }; });
    try { var L = window.Geo.leg(pts, t.kaart.noord); L.peil = vl ? vl.peil : 0; L.tid = t.id; L.inModel = !!vl; return L; } catch (e) { return { fout: e.message }; }
  }
  /** De eerste plattegrond die op de kaart ligt en in het 3D staat (voor Meekijken), of null. */
  function kaartVan(z, res) {
    var r = null;
    z.tekeningen.forEach(function (t) { if (r || t.gebruik !== 'plattegrond' || !t.kaart) return; var L = kaartLigging(res, t); if (L && !L.fout && L.inModel) r = L; });
    return r;
  }
  function graden(x) { return Math.round(x).toLocaleString('nl-NL') + '°'; }
  function kaartTekst(L) {
    if (!L) return 'Nog niet op de kaart.';
    if (L.fout) return L.fout;
    var d = Math.round(window.Geo.hoek180(L.D));
    var dr = d === 0 ? 'niet gedraaid (boven = noord)' : graden(Math.abs(d)) + (d > 0 ? ' met de klok mee' : ' tegen de klok in') + ' gedraaid';
    if (L.punten === 1) return 'Op de kaart met een punt en het noorden; de plattegrond ligt ' + dr + '.';
    return 'Op de kaart: tussen de punten ' + getalD(Math.round(L.kaartM * 10) / 10) + ' m op de kaart en ' + getalD(Math.round(L.tekeningM * 10) / 10) + ' m op de tekening (' +
      (Math.abs(L.verschil) < 0.05 ? '0' : (L.verschil > 0 ? '+' : '') + getalD(Math.round(L.verschil * 10) / 10)) + ' % verschil); de plattegrond ligt ' + dr + '.' +
      (L.waarschuwing ? ' Let op: meer dan ' + window.Geo.MAX_SCHAAL_PCT + ' % verschil. Klopt de schaal, of ligt een punt verkeerd?' : '');
  }
  function kaartBewaar(t, body) {
    var b = { id: t.id }; Object.keys(body).forEach(function (x) { b[x] = body[x]; });
    // 1.2.4 (U7): meer dan 20 % verschil tussen kaart en tekening: eerst vragen (anders klopt Meekijken niet zonder dat iemand het merkt)
    var vraag = Promise.resolve(true);
    if (!body.weg && body.punten && body.punten.length >= 2) {
      var tv = Object.create(t); tv.kaart = { punten: body.punten, noord: body.noord };
      var Lv = null; try { Lv = kaartLigging(KP.bereken(zicht()), tv); } catch (e) { Lv = null; }
      if (Lv && !Lv.fout && Math.abs(Lv.verschil) > 20) vraag = bevestig('Groot verschil', 'Tussen de punten ' + getalD(Math.round(Lv.kaartM * 10) / 10) + ' m op de kaart en ' + getalD(Math.round(Lv.tekeningM * 10) / 10) + ' m op de tekening (' + (Lv.verschil > 0 ? '+' : '') + getalD(Math.round(Lv.verschil * 10) / 10) + ' %). Dan klopt de schaal niet of ligt een punt verkeerd, en klopt Meekijken op de bouw niet. Toch bewaren?', 'Toch bewaren');
    }
    return vraag.then(function (ja) {
      if (!ja) return false;   // het venster met de coordinaten blijft open: aanpassen of Annuleren
      if (!body.weg) S.kaartEerste = null;
      return doe('/api/k/kaart', b).then(function () { return laadProject(S.projId); }).then(function () {
        var z = zicht(), tt = z.tekeningen.filter(function (x) { return x.id === t.id; })[0], L = body.weg ? null : kaartLigging(KP.bereken(z), tt);
        // kort: de hele uitleg staat in de regel onder de plattegrond (een lange melding viel eroverheen)
        toast(body.weg ? 'De plattegrond ligt niet meer op de kaart.' : L && L.fout ? L.fout : L && L.waarschuwing ? 'Bewaard, met een groot verschil: zie de regel onder de plattegrond.' : 'Op de kaart bewaard.', L && (L.fout || L.waarschuwing) ? 'fout' : 'ok'); render(true);
      });
    });
  }
  /** Een geklikt punt op de plattegrond: de coordinaten plakken. Eerste punt: met de noordrichting meteen klaar, anders een tweede hoek klikken. */
  function kaartPuntDialoog(t, pt) {
    var Gx = window.Geo, k = t.kaart, pend = S.kaartEerste && S.kaartEerste.tid === t.id ? S.kaartEerste : null;
    function r3(x) { return Math.round(x * 1000) / 1000; }
    var inp = el('input', { type: 'text', placeholder: '52.650000, 5.400000', autocomplete: 'off', spellcheck: 'false', 'data-kaart': 'coord' });
    var noord = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'leeg: ik klik een tweede hoek', 'data-kaart': 'noord' });
    var gelezen = el('p', { class: 'zacht klein', 'data-kaart': 'gelezen' }, '');
    inp.addEventListener('input', function () { var c = Gx.leesCoord(inp.value); gelezen.textContent = c ? 'Gelezen: ' + Gx.coordTekst(c) : inp.value.trim() ? 'Nog geen coordinaat: eerst de breedtegraad, dan de lengtegraad.' : ''; });
    var inhoud = [el('p', null, pend ? 'Tweede hoek: plak de coordinaten van dit punt.' : 'Plak de coordinaten van deze hoek, bijvoorbeeld uit een kaart op internet (de plek aanwijzen en de coordinaten kopieren).'),
      el('label', { class: 'veld' }, el('span', null, 'Breedtegraad, lengtegraad'), inp), gelezen,
      pend ? null : el('label', { class: 'veld' }, el('span', null, 'Of meteen klaar: de noordrichting op de tekening (graden met de klok mee vanaf boven: 0 = boven, 90 = rechts)'), noord),
      !pend && k && k.punten && k.punten.length ? el('p', { class: 'zacht klein' }, 'Deze plattegrond ligt al op de kaart. Dit punt begint een nieuwe ligging; de oude blijft staan tot de nieuwe bewaard is.') : null,
      el('p', { class: 'zacht klein' }, 'De app zoekt niets op en stuurt niets weg: alleen deze getallen worden bij de plattegrond bewaard.')];
    dialoog(pend ? 'Op de kaart: tweede hoek' : 'Op de kaart', inhoud, [{ tekst: 'Annuleren' }, { tekst: pend ? 'Opslaan' : 'Verder', klasse: 'hoofd', actie: function () {
      var c = Gx.leesCoord(inp.value);
      if (!c) throw new Error('Plak de coordinaten zo: 52.650000, 5.400000 (breedtegraad, lengtegraad).');
      var p = { u: r3(pt[0]), v: r3(pt[1]), lat: c.lat, lon: c.lon };
      if (pend) return kaartBewaar(t, { punten: [pend.p, p] });
      var n = noord.value.trim().replace(',', '.');
      if (n !== '') { if (!isFinite(Number(n))) throw new Error('De noordrichting is een getal in graden (0 = boven, 90 = rechts).'); return kaartBewaar(t, { punten: [p], noord: Number(n) }); }
      S.kaartEerste = { tid: t.id, p: p };
      if (S.m3) S.m3.mp = 'kaart';
      toast('Eerste hoek staat klaar. Klik nu een tweede hoek, zo ver mogelijk van de eerste.', 'ok'); render(true);
    } }]);
  }
  /** De regel Op de kaart onder de plattegrond (3D maken): de stand, de controle op de schaal en Weghalen. */
  function kaartRegel(t, z) {
    var L = kaartLigging(KP.bereken(z), t), pend = S.kaartEerste && S.kaartEerste.tid === t.id;
    return el('div', { class: 'klein kaart-regel' + (L && (L.fout || L.waarschuwing) ? ' let-op' : ''), 'data-kaart': L ? (L.fout ? 'fout' : L.waarschuwing ? 'waarschuwing' : 'ja') : 'nee' },
      el('b', null, 'Op de kaart: '), el('span', null, pend ? 'eerste hoek klaar, klik de tweede hoek.' : L ? kaartTekst(L).replace(/^Op de kaart: ?/, '') : 'nog niet (knop Op de kaart: klik een hoek en plak zijn coordinaten).'),
      isKantoor() && (L || pend) ? el('button', { class: 'knop klein', type: 'button', 'data-knop': 'kaart-weg', onclick: function () {
        if (pend && !L) { S.kaartEerste = null; render(true); return; }
        bevestig('Van de kaart halen', 'De punten op de kaart van ' + t.naam + ' weghalen? Meekijken op de bouw kan dan niet meer.', 'Weghalen').then(function (ja) { if (ja) { S.kaartEerste = null; kaartBewaar(t, { weg: true }).catch(function (e) { toast(e.message, 'fout'); }); } });
      } }, 'Weghalen') : null);
  }

  // ------------------------------------------------------------------ 1.2.3 (wens 82): Meekijken (de bouw): het 3D vanaf je eigen plek, in de richting waarin de telefoon wijst
  // De plek (gps) en de richting (kompas, kantelen) blijven in het geheugen van deze pagina: niet bewaard, niet gedeeld, niet geexporteerd.
  // Met de hand bijsturen (Ik sta hier, Richten) geldt alleen voor deze sessie. Ooghoogte 1,6 m boven peil 0.
  function meeStart(L) {
    meeStop(true);
    var Gx = window.Geo, was = S.meeWas || {};
    var Mk = S.mee = { L: L, plek: null, nauw: null, kompas: null, kant: 0, corr: was.corr || 0, handKant: was.handKant || 0, hand: was.hand || null, fov: was.fov || 55,
      gps: 'zoekt', sensor: 'wacht', richten: false, kaartje: false, camera: false, stroom: null, uit: [] };
    if (!navigator.geolocation || !window.isSecureContext) { Mk.gps = 'geen'; Mk.kaartje = !Mk.hand; }
    else {
      var wid = navigator.geolocation.watchPosition(function (pos) {
        if (S.mee !== Mk) return;
        var nieuw = Mk.gps !== 'ja'; Mk.plek = { lat: pos.coords.latitude, lon: pos.coords.longitude }; Mk.nauw = pos.coords.accuracy; Mk.gps = 'ja'; meeNu(nieuw);
      }, function (e) {
        if (S.mee !== Mk) return;
        Mk.gps = e && e.code === 1 ? 'geweigerd' : 'geen'; if (!Mk.hand && !Mk.plek) Mk.kaartje = true; meeNu(true);
      }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 });
      Mk.uit.push(function () { navigator.geolocation.clearWatch(wid); });
    }
    function opDraai(e, abs) {
      if (S.mee !== Mk) return;
      var a = null;
      if (typeof e.webkitCompassHeading === 'number' && isFinite(e.webkitCompassHeading) && e.webkitCompassHeading >= 0) a = Gx.alphaUitKompas(e.webkitCompassHeading);   // iPhone
      else if ((abs || e.absolute) && typeof e.alpha === 'number') a = e.alpha;   // Android: ten opzichte van het noorden
      if (a === null || typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
      var r = Gx.cameraRichting(a, e.beta, e.gamma), eerst = Mk.kompas === null;
      Mk.kompas = eerst ? r.kompas : Gx.hoek360(Mk.kompas + 0.3 * Gx.hoek180(r.kompas - Mk.kompas));   // een beetje gedempt: het beeld trilt niet
      Mk.kant = eerst ? r.kanteling : Mk.kant + 0.3 * (r.kanteling - Mk.kant);
      Mk.sensor = 'ja'; meeNu(eerst);
    }
    function luister() {
      var h1 = function (e) { opDraai(e, true); }, h2 = function (e) { opDraai(e, false); };
      if ('ondeviceorientationabsolute' in window) { window.addEventListener('deviceorientationabsolute', h1); Mk.uit.push(function () { window.removeEventListener('deviceorientationabsolute', h1); }); }
      window.addEventListener('deviceorientation', h2); Mk.uit.push(function () { window.removeEventListener('deviceorientation', h2); });
    }
    var DOE = window.DeviceOrientationEvent;
    if (!DOE) Mk.sensor = 'geen';
    else if (typeof DOE.requestPermission === 'function') DOE.requestPermission().then(function (s) { if (s !== 'granted') Mk.perm = 'nee'; luister(); }, function () { Mk.perm = 'nee'; luister(); });   // iPhone: vragen bij de tik (bij nee toch luisteren: sommige toestellen geven de richting zonder te vragen)
    else luister();
    var t0 = setTimeout(function () { if (S.mee === Mk && Mk.sensor === 'wacht') { Mk.sensor = Mk.perm === 'nee' ? 'geweigerd' : 'geen'; meeNu(true); } }, 3000);
    Mk.uit.push(function () { clearTimeout(t0); });
    render(true);
  }
  /** Stoppen: gps, kompas en camera uit. De bijsturing met de hand blijft voor deze sessie (in het geheugen) bewaard. */
  function meeStop(stil) {
    var Mk = S.mee;
    if (!Mk) return;
    S.meeWas = { corr: Mk.corr, handKant: Mk.handKant, hand: Mk.hand, fov: Mk.fov };
    Mk.uit.forEach(function (f) { try { f(); } catch (e) { } });
    if (Mk.stroom) Mk.stroom.getTracks().forEach(function (t) { t.stop(); });
    S.mee = null;
    if (S.d3 && S.d3.oog) S.d3.oog(null);
    if (!stil) render(true);
  }
  /** Het oog voor het 3D, of null zolang de plek onbekend is. */
  function meeOog() {
    var Mk = S.mee, Gx = window.Geo;
    if (!Mk) return null;
    var p = Mk.hand || (Mk.plek ? Gx.naarModel(Mk.L, Mk.plek) : null);
    if (!p) return null;
    var met = Mk.kompas !== null;
    return { p: [p[0], p[1], Gx.OOGHOOGTE], kijk: Gx.hoek360((met ? Gx.kompasNaarModel(Mk.L, Mk.kompas) : 0) + Mk.corr), kanteling: met ? Mk.kant : Mk.handKant, fov: Mk.fov, camera: Mk.camera };
  }
  function meeStandTekst() {
    var Mk = S.mee;
    if (!Mk) return '';
    var plek = Mk.hand ? 'plek met de hand' : Mk.gps === 'ja' ? 'gps ± ' + Math.max(1, Math.round(Mk.nauw || 0)) + ' m' : Mk.gps === 'zoekt' ? 'zoekt de plek ...' : 'geen gps';
    var richt = Mk.sensor === 'ja' ? 'kompas' + (Math.abs(Mk.corr) >= 0.5 ? ' (bijgestuurd ' + (Mk.corr > 0 ? '+' : '') + Math.round(Mk.corr) + '°)' : '') : Mk.sensor === 'wacht' ? 'kompas ...' : 'slepen om rond te kijken';
    return plek + ' · ' + richt;
  }
  var meeVraag = false;
  /** Na nieuwe gps of kompas: het 3D bijwerken (een keer per beeld). opnieuw = ook de knoppen en uitleg opnieuw opbouwen. */
  function meeNu(opnieuw) {
    if (opnieuw) { render(true); return; }
    if (meeVraag) return;
    meeVraag = true;
    (window.requestAnimationFrame || setTimeout)(function () {
      meeVraag = false;
      if (!S.mee) return;
      if (S.d3 && S.d3.oog) S.d3.oog(meeOog());
      if (S.meeMini && S.meeMini.isConnected) S.meeMini._teken();   // 1.2.4 (U8): de stip loopt mee (de eerste plek geeft al een nieuwe opbouw)
      var s = document.querySelector('[data-mee=stand]'); if (s) s.textContent = meeStandTekst();
    });
  }
  /** De uitleg zonder gps of kompas: rustig, geen foutmelding. */
  function meeUitleg() {
    var Mk = S.mee, r = [];
    if (!Mk.hand && Mk.gps === 'geweigerd') r.push('De plek mag niet gebruikt worden. Tik op het plattegrondje waar je staat, of geef de browser toestemming voor de locatie.');
    else if (!Mk.hand && Mk.gps === 'geen') r.push('Deze telefoon geeft nu geen plek door. Tik op het plattegrondje waar je staat.');
    else if (!Mk.hand && Mk.gps === 'zoekt') r.push('De plek wordt gezocht (buiten gaat dat het best). Sneller: Ik sta hier.');
    if (Mk.sensor === 'geweigerd') r.push('Het kompas mag niet gebruikt worden: sleep het beeld om rond te kijken.');
    else if (Mk.sensor === 'geen') r.push('Geen kompas gevonden: sleep het beeld om rond te kijken.');
    if (Mk.gps === 'ja' && Mk.nauw > 15 && !Mk.hand) r.push('De gps is nu niet nauwkeurig (± ' + Math.round(Mk.nauw) + ' m). Klopt het beeld niet: Ik sta hier.');
    return r;
  }
  /** Het plattegrondje (van boven) om je plek aan te tikken: de koppellijnen van de gevels, de plattegrond, je plek en kijkrichting. */
  /** 1.2.4 (U8): klein = het vaste plattegrondje in de hoek van Meekijken (je stip en kijkrichting, loopt mee met gps en kompas; tik = Ik sta hier). */
  function meeKaartje(m, klein) {
    var Mk = S.mee, Gx = window.Geo, cv = el('canvas', { class: klein ? 'mee-mini' : 'mee-kaartje', 'aria-label': klein ? 'Plattegrondje: jij en je kijkrichting. Tik om je plek aan te wijzen.' : 'Plattegrondje: tik waar je staat', 'data-mee': klein ? 'mini' : 'kaartje' }), ctx = cv.getContext('2d');
    var W = klein ? 132 : 300, H = klein ? 100 : 220, dpr = window.devicePixelRatio || 1, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    var lijnen = m.gevels.map(function (g) { return g.P.pts; });
    var vl = (m.vloeren || []).filter(function (v) { return v.t.id === Mk.L.tid; })[0] || (m.vloeren || [])[0];
    var omtrek = vl ? [[0, 0], [vl.t.w, 0], [vl.t.w, vl.t.h], [0, vl.t.h]].map(function (q) { return [(q[0] - m.n0[0]) * vl.sp.x, (m.n0[1] - q[1]) * vl.sp.y]; }) : [];
    lijnen.concat([omtrek]).forEach(function (l) { l.forEach(function (q) { lo[0] = Math.min(lo[0], q[0]); lo[1] = Math.min(lo[1], q[1]); hi[0] = Math.max(hi[0], q[0]); hi[1] = Math.max(hi[1], q[1]); }); });
    var marge = klein ? 4000 : 6000; lo = [lo[0] - marge, lo[1] - marge]; hi = [hi[0] + marge, hi[1] + marge];
    var s = Math.min(W / (hi[0] - lo[0] || 1), H / (hi[1] - lo[1] || 1)), ox = (W - (hi[0] - lo[0]) * s) / 2, oy = (H - (hi[1] - lo[1]) * s) / 2;
    function sc(q) { return [ox + (q[0] - lo[0]) * s, H - oy - (q[1] - lo[1]) * s]; }
    function terug(x, y) { return [lo[0] + (x - ox) / s, lo[1] + (H - oy - y) / s]; }
    function teken() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = cssKleur('--doek', '#ecebe8'); ctx.fillRect(0, 0, W, H);
    if (omtrek.length) { ctx.beginPath(); omtrek.map(sc).forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = 1; ctx.stroke(); }
    lijnen.forEach(function (l) { ctx.beginPath(); l.map(sc).forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.strokeStyle = '#333'; ctx.lineWidth = 3; ctx.stroke(); });
    var o = meeOog();
    if (o) {
      var q = sc(o.p), a = o.kijk * Math.PI / 180, h = o.fov * Math.PI / 360, Lk = klein ? 26 : 40;
      q = [Math.max(6, Math.min(W - 6, q[0])), Math.max(6, Math.min(H - 6, q[1]))];   // buiten het kaartje: aan de rand
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] + Math.sin(a - h) * Lk, q[1] - Math.cos(a - h) * Lk); ctx.lineTo(q[0] + Math.sin(a + h) * Lk, q[1] - Math.cos(a + h) * Lk); ctx.closePath();
      ctx.fillStyle = 'rgba(31,95,168,.25)'; ctx.fill();
      ctx.beginPath(); ctx.arc(q[0], q[1], 6, 0, 2 * Math.PI); ctx.fillStyle = '#1f5fa8'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }
    // het noorden
    var n = Gx.kompasNaarModel(Mk.L, 0) * Math.PI / 180, nc = [W - 18, 20];
    ctx.beginPath(); ctx.moveTo(nc[0] + Math.sin(n) * 11, nc[1] - Math.cos(n) * 11); ctx.lineTo(nc[0] - Math.sin(n) * 11, nc[1] + Math.cos(n) * 11); ctx.strokeStyle = '#c62828'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#c62828'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nc[0] + Math.sin(n) * 18, nc[1] - Math.cos(n) * 18);
    }
    teken(); cv._teken = teken;
    if (klein) { cv.addEventListener('click', function () { Mk.kaartje = true; Mk.richten = false; render(true); }); return cv; }
    cv.addEventListener('click', function (e) {
      var r = cv.getBoundingClientRect(), p = terug((e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height);
      Mk.hand = [Math.round(p[0]), Math.round(p[1])]; Mk.kaartje = false;
      toast('Je plek staat vast (alleen nu). Weer de gps: Ik sta hier > Gps gebruiken.', 'ok'); meeNu(true);
    });
    return cv;
  }
  /** De balk en de lagen van Meekijken boven het 3D. Geeft { balk, laag } (laag ligt over het 3D: het kruis bij Richten). */
  function meeBalk(m) {
    var Mk = S.mee;
    function knop(wat, tekst, op, aan) { return el('button', { class: 'knop klein' + (aan ? ' aan' : ''), type: 'button', 'data-mee': wat, onclick: op }, tekst); }
    var knoppen = el('div', { class: 'mee-knoppen' },
      knop('hier', 'Ik sta hier', function () { Mk.kaartje = !Mk.kaartje; Mk.richten = false; render(true); }, Mk.kaartje),
      knop('richten', 'Richten', function () { Mk.richten = !Mk.richten; Mk.kaartje = false; render(true); }, Mk.richten),
      navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? knop('camera', 'Camera', function () { meeCamera(!Mk.camera); }, Mk.camera) : null,
      knop('stop', 'Stop', function () { meeStop(); }));
    var uitleg = meeUitleg();
    var balk = el('div', { class: 'mee-balk' }, el('div', { class: 'mee-stand zacht klein', 'data-mee': 'stand' }, meeStandTekst()), knoppen,
      uitleg.length && !Mk.richten ? el('div', { class: 'mee-uitleg klein' }, uitleg.map(function (x) { return el('p', null, x); })) : null,
      Mk.kaartje ? el('div', { class: 'mee-hier' }, el('p', { class: 'klein' }, 'Tik op het plattegrondje waar je staat.'), meeKaartje(m),
        Mk.hand ? el('button', { class: 'knop klein', type: 'button', 'data-mee': 'gps', onclick: function () { Mk.hand = null; Mk.kaartje = false; meeNu(true); } }, 'Gps gebruiken') : null) : null,
      Mk.richten ? el('div', { class: 'mee-richten klein' }, el('p', null, 'Richt de telefoon op een hoek van het gebouw. Sleep het beeld tot dezelfde hoek in het kruis staat, en tik Klaar.'),
        el('div', { class: 'knoppenrij' }, knop('klaar', 'Klaar', function () { Mk.richten = false; toast('Gericht (alleen nu).', 'ok'); render(true); }), Math.abs(Mk.corr) >= 0.5 ? knop('nul', 'Bijsturing weg', function () { Mk.corr = 0; meeNu(true); }) : null)) : null);
    var laag = Mk.richten ? el('div', { class: 'mee-kruis', 'aria-hidden': 'true' }) : null;
    // 1.2.4 (U8): zolang je plek bekend is: rechtsonder in het 3D het plattegrondje met jouw stip en kijkrichting
    S.meeMini = null;
    if (!Mk.kaartje && !Mk.richten && meeOog()) { S.meeMini = meeKaartje(m, true); var mw = el('div', { class: 'mee-mini-vak' }, S.meeMini); laag = laag ? el('div', null, laag, mw) : mw; }
    return { balk: balk, laag: laag };
  }
  /** Het camerabeeld achter het model (alleen op dit toestel, nergens opgenomen of bewaard). */
  function meeCamera(aan) {
    var Mk = S.mee;
    if (!Mk) return;
    if (!aan) { if (Mk.stroom) Mk.stroom.getTracks().forEach(function (t) { t.stop(); }); Mk.stroom = null; Mk.camera = false; meeNu(true); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(function (s) {
      if (S.mee !== Mk) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      Mk.stroom = s; Mk.camera = true; meeNu(true);
    }, function () { toast('De camera is niet beschikbaar (of mag niet gebruikt worden). Meekijken werkt ook zonder.', ''); });
  }

  function DrieD(houder, z, res, opt) {
    opt = opt || {};
    if (S.d3tek === undefined) S.d3tek = true;   // de tekeningen op de vlakken (vinkje in het grote 3D)
    var BOUW3D = !isKantoor(), refLabels = 0;   // 1.1 (punt 56): op de bouw alleen het gebouw, de kozijnen en hun merk
    var KLEIN = !!opt.klein;   // 1.2.2 (wens 59): het kleine 3D in de zijbalk: alleen de geveltekeningen; geen kozijnen, merken, punten, assen of koppellijnen; een klik gaat naar de gevel
    var m = res.model, cv = el('canvas', { 'aria-label': '3D-weergave van de gevels en kozijnen' }), ctx = cv.getContext('2d');
    houder.appendChild(cv);
    var dpr = window.devicePixelRatio || 1, W = 0, H = 0, weg = false, hits = [], gHits = [], wacht = false;
    var oog = null;   // 1.2.3 (wens 82): Meekijken: het 3D vanuit een oog (perspectief) in plaats van van buitenaf
    var st = S.d3staat && S.d3staat.pid === S.projId ? S.d3staat : { pid: S.projId, draai: KP.STANDEN.schuin[0], hoogte: KP.STANDEN.schuin[1], S: 0, c: null };
    S.d3staat = st;
    var tk = {}, kzm = {}; z.tekeningen.forEach(function (t) { tk[t.id] = t; }); z.kozijnen.forEach(function (k) { kzm[k.id] = k; });
    var beelden = {};
    // de onderdelen van de scène
    var vloeren = [], panelen = [], platKz = [];
    // 0.9: elke plattegrond met een schaal ligt plat op het peil van zijn laag
    (m.vloeren || []).forEach(function (vl) { var sp = vl.sp, pz = vl.peil; vloeren.push({ t: vl.t, peil: pz, f: function (x, y) { return [(x - m.n0[0]) * sp.x, (m.n0[1] - y) * sp.y, pz]; } }); });
    var laagste = vloeren.reduce(function (a, v) { return Math.min(a, v.peil); }, Infinity);   // 1.2.2 (wens 80)
    var gladVan = {};   // 1.2.7 (wens 92): per koppelnummer de lijn met de rondingen glad (een eigen P met dezelfde gevel, peil en schaal)
    m.gevels.forEach(function (g) {
      var P = g.P, tg = P.tg, zt = P.peil + P.v0 * P.sy, zb = P.peil + (P.v0 - tg.h) * P.sy, G = KP.glad(P.pts), Q = P;
      if (G.bogen.length) { var pl = KP.polylijn(G.pts); Q = Object.create(P); Q.pts = pl.pts; Q.cum = pl.cum; Q.L = pl.L; }
      gladVan[P.nr.toLowerCase()] = Q;
      for (var i = 0; i < Q.pts.length - 1; i++) {
        var A = Q.pts[i], B = Q.pts[i + 1], len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, rd = G.bogen.length ? G.rond[i] : -1;
        panelen.push({ P: Q, t: tg, i: i, ua: Q.u0 + Q.cum[i] / Q.L * Q.du, ub: Q.u0 + Q.cum[i + 1] / Q.L * Q.du, A: A, B: B, zt: zt, zb: zb, n: [(B[1] - A[1]) / len, -(B[0] - A[0]) / len, 0], kz: [],
          boog: rd >= 0 ? P.nr + '|' + rd : null, eerste: rd >= 0 && (i === 0 || G.rond[i - 1] !== rd), laatste: rd >= 0 && (i === Q.pts.length - 2 || G.rond[i + 1] !== rd) });
      }
    });
    Object.keys(m.kozijnen).forEach(function (kid) {
      var pk = m.kozijnen[kid], k = kzm[kid];
      if (!k) return;
      if (pk._omtrek && pk.koppel) {
        var P = gladVan[pk.koppel.toLowerCase()] || m.perNr[pk.koppel.toLowerCase()], K = V.romp(V.geoVan(k)), sMid = (((K[0] + K[2]) / 2) - P.u0) / P.du * P.L, deel = KP.opLijn(P, sMid).deel;
        var bu = [pk._r[1], -pk._r[0]], pts = pk._omtrek.map(function (q) { return [q[0] + bu[0] * 30, q[1] + bu[1] * 30, q[2]]; });
        if (P !== m.perNr[pk.koppel.toLowerCase()]) {   // 1.2.7 (wens 92): op een ronde gevel volgt het kozijn de boog: de randen in stukjes, elk punt op de gladde lijn, 30 mm ervoor
          var bron = k.pts && k.pts.length >= 3 ? k.pts : V.omtrek(V.geoVan(k)), stapU = Math.abs(P.du) / P.L * 200, dicht = [];
          bron.forEach(function (q, j) {
            var r2 = bron[(j + 1) % bron.length], n2 = Math.max(1, Math.min(40, Math.ceil(Math.abs(r2[0] - q[0]) / (stapU || 1))));
            for (var s2 = 0; s2 < n2; s2++) dicht.push([q[0] + (r2[0] - q[0]) * s2 / n2, q[1] + (r2[1] - q[1]) * s2 / n2]);
          });
          pts = dicht.map(function (q) { var x = KP.naarXyz(P, q[0], q[1]), o = KP.opLijn(P, (q[0] - P.u0) / P.du * P.L); return [x[0] + o.buiten[0] * 30, x[1] + o.buiten[1] * 30, x[2]]; });
        }
        var pn = panelen.filter(function (x) { return x.P === P && x.i === deel; })[0];
        if (pn) pn.kz.push({ k: k, pts: pts });
      } else platKz.push({ k: k, pts: pk.hoekpunten });
    });
    var proj = KP.kijk(st.draai, st.hoogte);
    function assen() { var a = st.draai * Math.PI / 180, b = st.hoogte * Math.PI / 180; return { ex: [Math.cos(a), -Math.sin(a), 0], ey: [Math.sin(a) * Math.sin(b), Math.cos(a) * Math.sin(b), Math.cos(b)] }; }
    function sc(q) { var r = proj(q), c = proj(st.c); return [W / 2 + (r[0] - c[0]) * st.S, H / 2 - (r[1] - c[1]) * st.S, r[2]]; }
    function allePunten() {
      var l = [];
      vloeren.forEach(function (v) { [[0, 0], [v.t.w, 0], [v.t.w, v.t.h], [0, v.t.h]].forEach(function (q) { l.push(v.f(q[0], q[1])); }); });
      panelen.forEach(function (pn) { l.push([pn.A[0], pn.A[1], pn.zt], [pn.A[0], pn.A[1], pn.zb], [pn.B[0], pn.B[1], pn.zt], [pn.B[0], pn.B[1], pn.zb]); });
      return l;
    }
    function passend() {
      var l = allePunten(), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      l.forEach(function (q) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i]); hi[i] = Math.max(hi[i], q[i]); } });
      st.c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      var c = proj(st.c), bx = 0, by = 0;
      l.forEach(function (q) { var r = proj(q); bx = Math.max(bx, Math.abs(r[0] - c[0])); by = Math.max(by, Math.abs(r[1] - c[1])); });
      st.S = Math.min((W - 30) / (2 * bx || 1), (H - 30) / (2 * by || 1));
    }
    function maat() { var r = houder.getBoundingClientRect(); W = Math.max(50, r.width); H = Math.max(50, r.height); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    function pad(pts) { ctx.beginPath(); pts.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); }
    /** Een tekening op een vlak: f = tekeningpunt naar wereldpunt (lineair), hoek = de omtrek op het scherm (clip). */
    function textuur(t, f, hoek, alfa, vul) {
      var b = beelden[t.id];
      var s0 = sc(f(0, 0)), sx = sc(f(1, 0)), sy = sc(f(0, 1));
      var a1 = sx[0] - s0[0], b1 = sx[1] - s0[1], c1 = sy[0] - s0[0], d1 = sy[1] - s0[1], det = a1 * d1 - b1 * c1;
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); pad(hoek);
      ctx.globalAlpha = alfa; ctx.fillStyle = vul || (BOUW3D && document.documentElement.getAttribute('data-thema') === 'donker' ? '#8a929b' : '#fff'); ctx.fill();   // 1.2.1 (B22): op de bouw in donker geen felle witte wanden
      if (b && S.d3tek && !BOUW3D && Math.abs(det) > 1e-9) {   // 1.1 (punt 56): op de bouw geen tekeningvellen
        ctx.clip();
        ctx.setTransform(dpr * a1, dpr * b1, dpr * c1, dpr * d1, dpr * s0[0], dpr * s0[1]);
        ctx.globalAlpha = alfa * ondergrond(t.id);   // 1.0 wens 40
        if (b.img) ctx.drawImage(b.img, 0, 0, t.w, t.h);
        else if (b.vec) tekenVector(ctx, b.vec, Math.sqrt(Math.abs(det)), true);
      }
      ctx.restore();
    }
    function kozijn(x) {
      if (KLEIN) return;   // 1.2.2 (wens 59)
      var k = x.k, sp = x.sp || x.pts.map(sc);
      if (sp.length < 2) return;
      ctx.beginPath(); sp.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      if (sp.length > 2) { ctx.closePath(); ctx.fillStyle = KLEUR_VLAK[k.status] || 'rgba(0,0,0,.1)'; ctx.fill(); }
      ctx.lineWidth = sp.length > 2 ? 2 : 5; ctx.strokeStyle = KLEUR[k.status] || '#333'; ctx.stroke();
      // 0.9: het kozijn dat je net tekende (even) en het gekozen kozijn opgelicht
      if ((S.oplicht && S.oplicht.id === k.id && Date.now() < S.oplicht.tot) || (opt.gekozen && opt.gekozen === k.id)) { ctx.lineWidth = sp.length > 2 ? 4.5 : 8; ctx.strokeStyle = '#d4a017'; ctx.stroke(); }
      var c = [0, 0]; sp.forEach(function (q) { c[0] += q[0] / sp.length; c[1] += q[1] / sp.length; });
      hits.push({ k: k, poly: sp.length > 2 ? sp : null, c: c });
      ctx.font = '600 11px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var ms = merkStijl(k), tx = ms.tx, w = ctx.measureText(tx).width + 8;   // 1.0: de merktekst in de kleur van de fase
      ctx.fillStyle = ms.vul; ctx.fillRect(c[0] - w / 2, c[1] - 8, w, 16);
      ctx.strokeStyle = ms.rand; ctx.lineWidth = ms.fase ? 2 : 1; ctx.strokeRect(c[0] - w / 2 + .5, c[1] - 7.5, w - 1, 15);
      ctx.fillStyle = ms.tekst; ctx.fillText(tx, c[0], c[1] + .5);
    }
    /** 1.2.3 (wens 82): Meekijken: het gebouw, de kozijnen (kleur van hun stand) en hun merk vanuit het oog, in perspectief.
        Vlakken worden afgeknipt vlak voor het oog; van ver naar dichtbij getekend. Met de camera: het model half doorzichtig. */
    function tekenOog() {
      var Gx = window.Geo, cam = Gx.camera(oog), N = 250, cam0 = oog.camera;
      hits = []; gHits = [];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (cam0) ctx.clearRect(0, 0, cv.width, cv.height);
      else { ctx.fillStyle = cssKleur('--doek', '#ecebe8'); ctx.fillRect(0, 0, cv.width, cv.height); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      function scr(pts) {
        var c = Gx.knipVoor(pts.map(function (q) { return Gx.inCamera(cam, q); }), N);
        return c.length >= 2 ? c.map(function (q) { return Gx.opScherm(cam, q, W, H, N - 1); }) : null;
      }
      if (!cam0) {   // de grond tot de horizon, heel licht
        var F = (W / 2) / Math.tan(cam.fov * Math.PI / 360), yh = H / 2 + Math.tan((oog.kanteling || 0) * Math.PI / 180) * F;
        if (yh < H) { ctx.fillStyle = 'rgba(90,110,80,.10)'; ctx.fillRect(0, Math.max(0, yh), W, H - Math.max(0, yh)); }
      }
      vloeren.filter(function (v) { return v.peil === laagste; }).forEach(function (v) {
        var s = scr([[0, 0], [v.t.w, 0], [v.t.w, v.t.h], [0, v.t.h]].map(function (q) { return v.f(q[0], q[1]); }));
        if (s && s.length > 2) { pad(s); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.stroke(); }
      });
      function kz(x) { var s = scr(x.pts); if (s) kozijn({ k: x.k, sp: s }); }
      platKz.forEach(kz);
      var e = oog.p;
      panelen.map(function (pn) { var c = [(pn.A[0] + pn.B[0]) / 2, (pn.A[1] + pn.B[1]) / 2, (pn.zt + pn.zb) / 2]; return { pn: pn, c: c, d: Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2]) }; })
        .sort(function (a, b) { return b.d - a.d; }).forEach(function (x) {
          var pn = x.pn, voor = pn.n[0] * (x.c[0] - e[0]) + pn.n[1] * (x.c[1] - e[1]) < 0;
          var s = scr([[pn.A[0], pn.A[1], pn.zt], [pn.B[0], pn.B[1], pn.zt], [pn.B[0], pn.B[1], pn.zb], [pn.A[0], pn.A[1], pn.zb]]);
          if (!voor) pn.kz.forEach(kz);
          if (s && s.length > 2) {
            pad(s); ctx.fillStyle = cam0 ? 'rgba(255,255,255,' + (voor ? 0.3 : 0.18) + ')' : BOUW3D && document.documentElement.getAttribute('data-thema') === 'donker' ? 'rgba(138,146,155,' + (voor ? 0.95 : 0.8) + ')' : 'rgba(255,255,255,' + (voor ? 0.95 : 0.8) + ')';
            ctx.fill();
            if (pn.boog && s.length === 4) {   // 1.2.7 (wens 92): een ronding zonder lijnen tussen de stukjes
              ctx.beginPath(); ctx.moveTo(s[0][0], s[0][1]); ctx.lineTo(s[1][0], s[1][1]); ctx.moveTo(s[3][0], s[3][1]); ctx.lineTo(s[2][0], s[2][1]);
              if (pn.eerste) { ctx.moveTo(s[0][0], s[0][1]); ctx.lineTo(s[3][0], s[3][1]); }
              if (pn.laatste) { ctx.moveTo(s[1][0], s[1][1]); ctx.lineTo(s[2][0], s[2][1]); }
            }
            ctx.lineWidth = 1.2; ctx.strokeStyle = cam0 ? 'rgba(255,255,255,.85)' : 'rgba(40,40,40,.55)'; ctx.stroke();
          }
          if (voor) pn.kz.forEach(kz);
        });
    }
    function teken() {
      if (weg) return;
      if (oog) { tekenOog(); return; }
      proj = KP.kijk(st.draai, st.hoogte);
      if (!st.S || !st.c || Math.abs((st.W || 0) - W) > 40) { passend(); st.W = W; }   // nieuw, of een ander scherm (bv. telefoon): passend maken
      hits = []; gHits = [];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = cssKleur('--doek', '#ecebe8'); ctx.fillRect(0, 0, cv.width, cv.height);
      // 0.9: snijden (een laag, of de vrije snede van boven naar beneden)
      var sn = snedeNu(), lo = sn && sn.soort === 'laag' ? sn.lo : -Infinity, hi = sn ? sn.hi : Infinity;
      function kzZicht(x) { if (!sn) return true; var a = Infinity, b = -Infinity; x.pts.forEach(function (q) { a = Math.min(a, q[2]); b = Math.max(b, q[2]); }); return a < hi - 1e-6 && (b > lo + 1e-6 || (a === b && a >= lo)); }
      function vlZicht(v) { return !sn ? v.peil === laagste : sn.soort === 'laag' ? v.peil >= lo && v.peil < hi : v.peil <= hi; }   // 1.2.2 (wens 80): bij Alles alleen de laagste plattegrond (anders liggen alle lagen over elkaar)
      // de plattegrond plat op de grond (0.9: elke laag op zijn peil)
      vloeren.filter(vlZicht).forEach(function (v) {
        var hoek = [[0, 0], [v.t.w, 0], [v.t.w, v.t.h], [0, v.t.h]].map(function (q) { return sc(v.f(q[0], q[1])); });
        if (!BOUW3D && !KLEIN && S.d3tek) textuur(v.t, v.f, hoek, 0.4);   // 1.1: het vel half doorzichtig; tekeningen uit (en op de bouw) = alleen de omtrek; 1.2.2 (wens 59): klein = alleen de omtrek
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); pad(hoek); ctx.lineWidth = 1; ctx.strokeStyle = KLEIN ? 'rgba(0,0,0,.15)' : 'rgba(0,0,0,.25)'; ctx.stroke();
      });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      platKz.filter(kzZicht).forEach(kozijn);
      // de koppellijnen op de grond
      if (!BOUW3D && !KLEIN) m.gevels.forEach(function (g) { if (sn && (g.P.peil < lo || g.P.peil > hi)) return; var s = (gladVan[g.P.nr.toLowerCase()] || g.P).pts.map(function (q) { return sc([q[0], q[1], g.P.peil]); }); ctx.beginPath(); s.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.lineWidth = 3; ctx.strokeStyle = KP_KLEUR; ctx.stroke(); });
      // de gevels: van ver naar dichtbij; de kozijnen op de kant die naar je toe staat erna, anders ervoor
      var n0 = proj([0, 0, 0])[2];
      /** Een gevelvlak klaarzetten: voor (naar je toe), de zichtbare kozijnen en een functie die het vlak tekent (null als de snede het helemaal weghaalt). */
      function deelVan(pn) {
        var voor = proj(pn.n)[2] - n0 < 0, P = pn.P, ua = pn.ua, ub = pn.ub;
        function f(u, v) { var a = (u - ua) / ((ub - ua) || 1); return [pn.A[0] + a * (pn.B[0] - pn.A[0]), pn.A[1] + a * (pn.B[1] - pn.A[1]), P.peil + (P.v0 - v) * P.sy]; }
        // 0.9: een snede knipt het gevelvlak af; kozijnen die door de snede gaan blijven heel
        var vt = 0, vb = pn.t.h, kzz = pn.kz.filter(kzZicht);
        if (sn) {
          var zt = Math.max(pn.zt, pn.zb), zb = Math.min(pn.zt, pn.zb), ct = Math.min(zt, hi), cb = Math.max(zb, lo);
          if (ct <= cb + 1) return { voor: voor, kzz: kzz, teken: null };
          vt = P.v0 - (ct - P.peil) / P.sy; vb = P.v0 - (cb - P.peil) / P.sy;
        }
        return { voor: voor, kzz: kzz, teken: function () {
          var hoek = [sc(f(ua, vt)), sc(f(ub, vt)), sc(f(ub, vb)), sc(f(ua, vb))], vul = null;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          if (pn.boog) {   // 1.2.7 (wens 92): een stukje van een ronde gevel: licht gearceerd naar de rand toe, zodat hij rond oogt; een halve beeldpunt breder, zodat er geen naadjes tussen de stukjes te zien zijn
            var ex = hoek[1][0] - hoek[0][0], ey = hoek[1][1] - hoek[0][1], el2 = Math.hypot(ex, ey) || 1; ex = ex / el2 * 0.6; ey = ey / el2 * 0.6;
            if (!pn.eerste) { hoek[0] = [hoek[0][0] - ex, hoek[0][1] - ey]; hoek[3] = [hoek[3][0] - ex, hoek[3][1] - ey]; }
            if (!pn.laatste) { hoek[1] = [hoek[1][0] + ex, hoek[1][1] + ey]; hoek[2] = [hoek[2][0] + ex, hoek[2][1] + ey]; }
            var dk = Math.max(0, Math.min(1, -(proj(pn.n)[2] - n0))), fc = 0.8 + 0.2 * dk, bs = BOUW3D && document.documentElement.getAttribute('data-thema') === 'donker' ? [138, 146, 155] : [255, 255, 255];
            vul = 'rgb(' + bs.map(function (c) { return Math.round(c * fc); }).join(',') + ')';
          }
          textuur(pn.t, f, hoek, sn ? (voor ? 0.5 : 0.35) : voor ? 0.95 : 0.8, vul);   // 0.9: gesneden: de gevels half doorzichtig, zodat de laag zichtbaar is
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          if (pn.boog) {   // 1.2.7: geen lijnen tussen de stukjes van een ronding, alleen boven- en onderrand (en de uiteinden)
            ctx.beginPath(); ctx.moveTo(hoek[0][0], hoek[0][1]); ctx.lineTo(hoek[1][0], hoek[1][1]); ctx.moveTo(hoek[3][0], hoek[3][1]); ctx.lineTo(hoek[2][0], hoek[2][1]);
            if (pn.eerste) { ctx.moveTo(hoek[0][0], hoek[0][1]); ctx.lineTo(hoek[3][0], hoek[3][1]); }
            if (pn.laatste) { ctx.moveTo(hoek[1][0], hoek[1][1]); ctx.lineTo(hoek[2][0], hoek[2][1]); }
          } else pad(hoek);
          ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(40,40,40,.55)'; ctx.stroke();
          if (KLEIN && opt.actief === pn.t.id) { ctx.lineWidth = 2.5; ctx.strokeStyle = '#d4a017'; ctx.stroke(); }   // 1.2.2: de gevel die open staat
          gHits.push({ t: pn.t, poly: hoek, f: f, ua: ua });
        } };
      }
      function diepte(pn) { return proj([(pn.A[0] + pn.B[0]) / 2, (pn.A[1] + pn.B[1]) / 2, (pn.zt + pn.zb) / 2])[2]; }
      // 1.2.7 (wens 92): een ronding is een geheel: eerst de kozijnen en vlakken aan de achterkant, dan de vlakken en kozijnen aan de voorkant
      var groepen = {}, eenheden = [];
      panelen.forEach(function (pn) {
        if (!pn.boog) { eenheden.push({ pn: pn, d: diepte(pn) }); return; }
        if (!groepen[pn.boog]) { groepen[pn.boog] = { lijst: [], d: 0 }; eenheden.push(groepen[pn.boog]); }
        groepen[pn.boog].lijst.push({ pn: pn, d: diepte(pn) });
      });
      eenheden.forEach(function (e) { if (e.lijst) e.d = e.lijst.reduce(function (a, x) { return a + x.d; }, 0) / e.lijst.length; });
      eenheden.sort(function (a, b) { return b.d - a.d; }).forEach(function (e) {
        if (!e.lijst) {
          var x = deelVan(e.pn);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          if (!x.teken) { x.kzz.forEach(kozijn); return; }
          if (!x.voor) x.kzz.forEach(kozijn);
          x.teken();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          if (x.voor) x.kzz.forEach(kozijn);
          return;
        }
        var delen = e.lijst.sort(function (a, b) { return b.d - a.d; }).map(function (y) { return deelVan(y.pn); });
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        delen.forEach(function (x) { if (!x.voor || !x.teken) x.kzz.forEach(kozijn); });
        delen.forEach(function (x) { if (!x.voor && x.teken) x.teken(); });
        delen.forEach(function (x) { if (x.voor && x.teken) x.teken(); });
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        delen.forEach(function (x) { if (x.voor && x.teken) x.kzz.forEach(kozijn); });
      });
      // de referentiepunten
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = '600 10px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      refLabels = 0;
      if (!BOUW3D && !KLEIN && ('toonNr' in opt || S.d3coord)) m.referenties.forEach(function (r, i) {   // 1.2.3 (T12, wens 61): het nulpunt en de koppelpunten alleen in 3D maken (of met het vinkje coordinaten)   // 1.1: op de bouw geen punten; op kantoor de tekst alleen bij de gekozen koppellijn, het nulpunt, of met het vinkje coordinaten tonen
        if (sn && (r.z < lo - 1 || r.z > hi + 1)) return;
        var q = sc([r.x, r.y, r.z]), nul = i === 0;
        ctx.beginPath(); ctx.arc(q[0], q[1], nul ? 6 : 4, 0, 2 * Math.PI); ctx.fillStyle = nul ? '#c62828' : KP_KLEUR; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
        if (!(S.d3coord || nul || (opt.toonNr && r.naam.toLowerCase().indexOf(String(opt.toonNr).toLowerCase() + ' ') === 0))) return;
        refLabels++;
        var tx = r.naam + ' (' + getal(r.x) + ', ' + getal(r.y) + ', ' + getal(r.z) + ')', w = ctx.measureText(tx).width + 6;
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(q[0] + 7, q[1] - 7, w, 14);
        ctx.fillStyle = nul ? '#c62828' : '#4a2560'; ctx.fillText(tx, q[0] + 10, q[1]);
      });
      // de assen linksonder
      var as = [[[1, 0, 0], 'x', '#c62828'], [[0, 1, 0], 'y', '#2e7d4f'], [[0, 0, 1], 'z', '#1f5fa8']], o0 = [36, H - 30], pr0 = proj([0, 0, 0]);
      if (!KLEIN) as.forEach(function (a) { var r = proj(a[0]), dx = (r[0] - pr0[0]) * 24, dy = -(r[1] - pr0[1]) * 24; ctx.beginPath(); ctx.moveTo(o0[0], o0[1]); ctx.lineTo(o0[0] + dx, o0[1] + dy); ctx.lineWidth = 2; ctx.strokeStyle = a[2]; ctx.stroke(); ctx.fillStyle = a[2]; ctx.fillText(a[1], o0[0] + dx * 1.2 - 3, o0[1] + dy * 1.2); });
    }
    function vraag() { if (wacht) return; wacht = true; (window.requestAnimationFrame || setTimeout)(function () { wacht = false; teken(); }); }
    function raak(x, y) {
      for (var i = hits.length - 1; i >= 0; i--) {
        var h = hits[i];
        if (h.poly ? inVeelhoek(x, y, h.poly) : Math.hypot(h.c[0] - x, h.c[1] - y) < 14) return h.k;
      }
      return null;
    }
    /** 1.0 (52): het draaipunt onder de muis: het punt op een gevel (ook een kozijn daarop); anders op de diepte van het midden van het beeld. */
    function draaipunt(x, y) {
      var k = raak(x, y), kp = null;   // eerst het kozijn onder de muis: zijn midden in 3D
      if (k) { panelen.forEach(function (pn) { pn.kz.forEach(function (q) { if (q.k.id === k.id) kp = q.pts; }); }); platKz.forEach(function (q) { if (q.k.id === k.id) kp = q.pts; }); }
      if (kp && kp.length) { var mdl = [0, 0, 0]; kp.forEach(function (q) { for (var i = 0; i < 3; i++) mdl[i] += (q[i] || 0) / kp.length; }); return mdl; }
      var gp = puntOpGevel(x, y);
      if (gp && gp.xyz && isFinite(gp.xyz[0])) return gp.xyz.slice();
      var A = assen(), ux = (x - W / 2) / st.S, uy = -(y - H / 2) / st.S;
      return [0, 1, 2].map(function (i) { return st.c[i] + A.ex[i] * ux + A.ey[i] * uy; });
    }
    function raakGevel(x, y) { for (var i = gHits.length - 1; i >= 0; i--) if (inVeelhoek(x, y, gHits[i].poly)) return gHits[i].t; return null; }
    /** 1.0: het punt op de gevel onder de muis: { t (de gevel), u, v (tekeningeenheden), xyz } of null. */
    function puntOpGevel(x, y) {
      for (var i = gHits.length - 1; i >= 0; i--) {
        var h = gHits[i];
        if (!h.f || !inVeelhoek(x, y, h.poly)) continue;
        var a = sc(h.f(h.ua, 0)), bu = sc(h.f(h.ua + 1, 0)), bv = sc(h.f(h.ua, 1));
        var ux = bu[0] - a[0], uy = bu[1] - a[1], vx = bv[0] - a[0], vy = bv[1] - a[1], det = ux * vy - uy * vx;
        if (Math.abs(det) < 1e-12) continue;
        var dx = x - a[0], dy = y - a[1], du = (dx * vy - dy * vx) / det, dv = (ux * dy - uy * dx) / det;
        var u = h.ua + du, v = dv;
        return { t: h.t, u: u, v: v, xyz: h.f(u, v).map(Math.round) };
      }
      return null;
    }
    // bediening
    var wijs = {}, start = null, knijp = null, bewogen = false;
    function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function schuif(dx, dy) { var a = assen(); st.c = [st.c[0] - (a.ex[0] * dx - a.ey[0] * dy) / st.S, st.c[1] - (a.ex[1] * dx - a.ey[1] * dy) / st.S, st.c[2] - (a.ex[2] * dx - a.ey[2] * dy) / st.S]; }
    function zoom(f, x, y) { var dx = x - W / 2, dy = y - H / 2; schuif(-dx, -dy); st.S = Math.max(1e-5, Math.min(st.S * f, 50)); schuif(dx, dy); vraag(); }
    cv.addEventListener('pointerdown', function (e) {
      var p = pos(e); cv.setPointerCapture && cv.setPointerCapture(e.pointerId); wijs[e.pointerId] = p;
      var ids = Object.keys(wijs);
      if (ids.length === 1) { start = { x: p[0], y: p[1], draai: st.draai, hoogte: st.hoogte, c: st.c.slice(), schuif: e.shiftKey || e.button === 1 || e.button === 2 }; bewogen = false; if (oog) { start.oog = true; if (opt.oogSleep) opt.oogSleep(0, 0, true); } else { start.piv = draaipunt(p[0], p[1]); start.s0 = sc(start.piv); } }
      if (ids.length === 2) { var a = wijs[ids[0]], b = wijs[ids[1]]; knijp = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], S: st.S, c: st.c.slice() }; bewogen = true; }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!wijs[e.pointerId]) return;
      var p = pos(e); wijs[e.pointerId] = p;
      var ids = Object.keys(wijs);
      if (ids.length >= 2 && knijp) {
        var a = wijs[ids[0]], b = wijs[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mm = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (oog) { if (opt.oogZoom) opt.oogZoom((knijp.vorig || knijp.d) / d); knijp.vorig = d; return; }   // 1.2.3: meekijken: knijpen = in- en uitzoomen (de kijkhoek)
        st.c = knijp.c.slice(); st.S = knijp.S;
        schuif(mm[0] - knijp.m[0], mm[1] - knijp.m[1]);
        zoom(d / knijp.d, mm[0], mm[1]); return;
      }
      if (!start) return;
      var dx = p[0] - start.x, dy = p[1] - start.y;
      if (!bewogen && Math.abs(dx) + Math.abs(dy) > 5) bewogen = true;
      if (!bewogen) return;
      if (start.oog) { if (opt.oogSleep && oog) opt.oogSleep(dx * oog.fov / W, dy * oog.fov / W, false); return; }   // 1.2.3: meekijken: slepen = rondkijken of richten (de app bepaalt wat)
      if (start.schuif) { st.c = start.c.slice(); schuif(dx, dy); }
      else {   // 1.0 (51): het model draait met de muis mee (naar rechts slepen = de voorkant naar rechts); (52): om het punt dat je vastpakte, dat blijft op zijn plek
        st.draai = start.draai + dx * 0.4; st.hoogte = Math.max(-5, Math.min(90, start.hoogte + dy * 0.35));
        if (start.piv) { var A = assen(), ux = (start.s0[0] - W / 2) / st.S, uy = -(start.s0[1] - H / 2) / st.S; st.c = [0, 1, 2].map(function (i) { return start.piv[i] - A.ex[i] * ux - A.ey[i] * uy; }); }
      }
      vraag();
    });
    function op(e) {
      var p = pos(e), was = Object.keys(wijs).length;
      delete wijs[e.pointerId];
      if (Object.keys(wijs).length < 2) knijp = null;
      if (was === 1 && start && !bewogen && e.type === 'pointerup') {
        var k = opt.opPunt || KLEIN ? null : raak(p[0], p[1]);   // 1.2.2 (wens 59): in het kleine 3D nooit naar een kozijn
        if (k) { if (opt.opKozijn) opt.opKozijn(k); else ga('#/p/' + S.projId + '/k/' + k.id); }
        else if (opt.opPunt) { var gp = puntOpGevel(p[0], p[1]); if (gp) opt.opPunt(gp); else toast('Tik op een gevel: daar komt het kozijn.'); }   // 1.0: Kozijn toevoegen, de plek via 3D
        else if (opt.opGevel) { var g = raakGevel(p[0], p[1]); if (g) opt.opGevel(g); }   // 0.9: een gevel aanklikken = hem openen
      }
      if (!Object.keys(wijs).length) start = null;
      else { var r = wijs[Object.keys(wijs)[0]]; start = { x: r[0], y: r[1], draai: st.draai, hoogte: st.hoogte, c: st.c.slice(), schuif: false, oog: !!oog }; bewogen = true; if (oog && opt.oogSleep) opt.oogSleep(0, 0, true); }
    }
    cv.addEventListener('pointerup', op);
    cv.addEventListener('pointercancel', op);
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    houder.addEventListener('wheel', function (e) { e.preventDefault(); if (oog) { if (opt.oogZoom) opt.oogZoom(e.deltaY < 0 ? 1 / 1.1 : 1.1); return; } var p = pos(e); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, p[0], p[1]); }, { passive: false });   // 1.0 (50): op het hele vlak (ook boven de knoppen erin): alleen zoomen, de pagina blijft staan
    function grootte() { maat(); teken(); }
    window.addEventListener('resize', grootte);
    maat();
    teken();
    // de tekeningen inladen (beeld of lijnen)
    var nodig = {}; vloeren.forEach(function (v) { nodig[v.t.id] = v.t; }); panelen.forEach(function (pn) { nodig[pn.t.id] = pn.t; });
    Object.keys(nodig).forEach(function (id) {
      var t = nodig[id];
      var x0 = tekBeeld(t, function (x) { if (weg || x.fout) return; beelden[id] = x; vraag(); });   // 1.2.2: gedeelde voorraad (geen flikkeren bij opnieuw tekenen)
      if (x0) beelden[id] = x0;
    });
    return {
      teken: teken, staat: st, labels: function () { return refLabels; },   // 1.1: hoeveel punten met coordinaten er nu staan (voor de toets)
      rond: function () {   // 1.2.7 (wens 92, voor de toets): de stukjes van de rondingen en de kozijnen erop
        var bp = panelen.filter(function (x) { return x.boog; }), g = {}; bp.forEach(function (x) { g[x.boog] = (g[x.boog] || 0) + 1; });
        return { panelen: panelen.length, rond: bp.length, rondingen: Object.keys(g).length, kozijnen: bp.reduce(function (a, x) { return a + x.kz.length; }, 0), punten: bp.reduce(function (a, x) { return a.concat(x.kz.map(function (z) { return z.pts.length; })); }, []),
          naden: bp.filter(function (x) { return !x.eerste; }).map(function (x) { return [x.A[0], x.A[1]]; }), boven: bp.length ? bp[0].zt : 0 };
      },
      stand: function (n) { var x = KP.STANDEN[n] || KP.STANDEN.schuin; st.draai = x[0]; st.hoogte = x[1]; proj = KP.kijk(st.draai, st.hoogte); passend(); teken(); },
      passend: function () { proj = KP.kijk(st.draai, st.hoogte); passend(); teken(); },
      hits: function () { return hits; }, gevels: function () { return gHits; }, scherm: function (q) { return sc(q); }, draaipunt: function (x, y) { return draaipunt(x, y); }, geladen: function () { return Object.keys(beelden).length; },
      vloeren: function () { var sn = snedeNu(); return vloeren.filter(function (v) { return !sn ? v.peil === laagste : sn.soort === 'laag' ? v.peil >= sn.lo && v.peil < sn.hi : v.peil <= sn.hi; }).map(function (v) { return v.t.id; }); },
      oog: function (o) { oog = o || null; teken(); }, oogAan: function () { return !!oog; },   // 1.2.3 (wens 82)
      weg: function () { weg = true; window.removeEventListener('resize', grootte); }
    };
  }
  function getalD(x) { return Number(x).toLocaleString('nl-NL', { maximumFractionDigits: x < 1 ? 3 : 2 }); }
  /** De vorm en de indeling in een paar woorden. */
  function vormTekst(k, kort) {
    var g = V.geoVan(k), I = V.indeling(k), tel = { TS: 0, TO: 0 }, vul = I.vakken.filter(function (v) { return v.vulling; }).length;
    I.lijnen.forEach(function (l) { tel[l.soort]++; });
    var v = k.vorm === 'rond' ? (Math.abs(g.rx - g.ry) / Math.max(g.rx, g.ry) < 0.01 ? 'rond' : 'ovaal') : k.vorm === 'boog' ? 'boog' : k.vorm === 'veelhoek' ? 'vorm' : '';
    var d = [];
    if (I.vakken.length > 1) d.push(I.vakken.length + ' vakken');
    if (vul) d.push(vul + ' vulling' + (vul > 1 ? 'en' : ''));
    if (kort) return [v].concat(d).filter(function (x) { return x; }).join(' · ');
    return { vorm: v || 'rechthoek', vakken: I.vakken.length, ts: tel.TS, to: tel.TO, vullingen: vul };
  }
  function maakKozijn(t, vorm, pts, geo) {
    if (S.vormVoor) {   // een vorm opnieuw tekenen: het getekende vlak wordt de nieuwe vorm van het gekozen kozijn
      var id = S.vormVoor; S.vormVoor = null; S.modus = 'kiezen';
      doe('/api/k/vorm', geo ? { id: id, geo: geo } : { id: id, vorm: vorm, pts: pts }, 'Vorm aangepast.').then(function () { S.gekozen = id; return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
      return;
    }
    doe('/api/k/kozijn', geo ? { tekening: t.id, geo: geo } : { tekening: t.id, vorm: vorm, pts: pts }).then(function (j) {
      var los = isKantoor() && !inDrieD(t, KP.bereken(zicht()));   // 0.9: meteen in 3D, of zeggen dat de gevel nog niet gekoppeld is
      // 1.2.3 (T7, wens 72): geen melding bij tekenen (de tekening laat het zien); alleen als het kozijn nog niet in 3D kan staan
      if (los) toast('Kozijn ' + j.uit.merk + ': ' + (t.gebruik === 'plattegrond' ? 'deze plattegrond staat nog niet in 3D.' : 'deze gevel is nog niet gekoppeld, het kozijn staat alleen in de tekening.'));
      S.gekozen = j.uit.id; S.oplicht = { id: j.uit.id, tot: Date.now() + 6000 };
      return laadProject(S.projId);
    }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
  }
  function alleVoorstellen(t, vs) {
    var i = 0;
    function volgende() {
      if (i >= vs.length) { toast(vs.length + ' kozijnen toegevoegd.', 'ok'); return laadProject(S.projId).then(function () { render(true); }); }
      var v = vs[i++];
      return doe('/api/k/kozijn', { tekening: t.id, vorm: v.vorm, pts: v.pts }).then(volgende);
    }
    volgende().catch(function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); });
  }
  /** Een onderdeel uit de tekening weghalen (TS, TO, boog of vulling). */
  function ondWeg(kid, oid) {
    var so = serverOnderdeel(kid, oid);
    if (!so) { S.wachtrij = S.wachtrij.filter(function (x) { return !(x.kozijn === kid && x.oid === oid && !x.onderweg); }); bewaarWachtrij(); }
    else zetInWachtrij({ soort: 'onderdeelweg', kozijn: kid, oid: oid, basis: so.n });
  }
  /** Bewerken: de nieuwe vorm opslaan. Een boog in de bovendorpel van een rechthoek krijgt bij het inmeten een pijlhoogte (onderdeel Ronding/boog). */
  function vormWijzig(k, geo) {
    bewaarTerug([k], 'geo');
    doe('/api/k/vorm', { id: k.id, geo: geo }).then(function () {
      var bb = V.bovenBoog(geo) !== null, bo = k.onderdelen.filter(function (x) { return x.soort === 'Ronding/boog'; })[0];
      if (bb && !bo) { zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: 'Ronding/boog', positie: '', vanaf: '', opm: '', tek: true, basis: 0 }); toast('Kozijn ' + k.merk + ': boog in de bovendorpel. Bij het inmeten komt de pijlhoogte erbij.', 'ok'); }
      if (!bb && bo && bo.tek) ondWeg(k.id, bo.id);
      S.gekozen = k.id;
      return laadProject(S.projId);
    }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); });
  }
  function kopie(k, dx, dy) {
    doe('/api/k/kopie', { id: k.id, dx: dx, dy: dy }).then(function (j) {
      toast('Kopie van ' + k.merk + ' staat er als ' + j.uit.merk + ' (eigen merk; de maten zijn leeg).', 'ok');
      S.gekozen = j.uit.id;
      return laadProject(S.projId);
    }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
  }
  function lijnNieuw(k, l) {
    zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: l.soort, positie: '', vanaf: l.soort === 'TS' ? 'links' : 'onder', opm: '', f: l.f, begin: l.begin, eind: l.eind, tek: true, basis: 0 });
    S.gekozen = k.id;
    render(true);
    var z = zicht(), k2 = z.kozijnen.filter(function (x) { return x.id === k.id; })[0];
    // 1.2.2 (wens 72): geen melding, de tekening laat het zien
  }
  // ------------------------------------------------------------------ 0.7 wens 13: roeden; wens 14: rooster; wens 11-rest: buitenzijde in de plattegrond
  /** Een getekende roede (r = { vak, soort, vx, vy } in het beeld van de zijde) erbij: een roede meer in dat vak; alle roeden van het vak gelijk verdeeld. */
  function roedeErbij(k, r, zijde, uitGevel) {
    var kv = kozijnZijde(k, zijde), I = V.indeling(kv), vi = V.vakBij(I.vakken, V.xVan(I.R, r.vx), V.yVan(I.R, r.vy));
    var al = V.roedenVan(kv, I).filter(function (x) { return x.vak === vi && vi >= 0; })[0], w;
    if (al) {
      var ns = al.staand + (r.soort === 'staand' ? 1 : 0), nl = al.liggend + (r.soort === 'liggend' ? 1 : 0);
      if (ns > V.MAX_ROEDEN || nl > V.MAX_ROEDEN) { toast('Hooguit ' + V.MAX_ROEDEN + ' staande en ' + V.MAX_ROEDEN + ' liggende roeden per vak.', 'fout'); return null; }
      var so = serverOnderdeel(k.id, al.o.id);
      w = { soort: 'onderdeel', kozijn: k.id, oid: al.o.id, onderdeel: 'Roeden', positie: '', vanaf: '', opm: al.o.opm || '', staand: ns, liggend: nl, basis: so ? so.n : 0 };
    } else w = { soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: 'Roeden', positie: '', vanaf: '', opm: '', vx: r.vx, vy: r.vy, staand: r.soort === 'staand' ? 1 : 0, liggend: r.soort === 'liggend' ? 1 : 0, basis: 0 };
    if (uitGevel && !al) w.tek = true;
    zetInWachtrij(naarOpslag(w, zijde));
    S.gekozen = k.id;
    render(true);
    // 1.2.2 (wens 72): geen melding, de tekening laat het zien
    return w;
  }
  /** Een rooster in een vak (vx, vy in het beeld van de zijde): over de hele vakbreedte bovenin. Staat er al een in dat vak: dat rooster wijzigen. */
  function roosterErbij(k, vx, vy, zijde, vi, uitGevel) {
    var kv = kozijnZijde(k, zijde), I = V.indeling(kv), v2 = V.vakBij(I.vakken, V.xVan(I.R, vx), V.yVan(I.R, vy));
    var al = kv.onderdelen.filter(function (o) { return o.soort === 'Ventilatierooster' && V.roosterVak(o, I) === v2 && v2 >= 0; })[0];
    if (al) { onderdeelDialoog(k, 'Ventilatierooster', al, zijde); return null; }
    var w = { soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: 'Ventilatierooster', positie: '', vanaf: '', opm: '', vx: vx, vy: vy, plek: 'glas', basis: 0 };
    if (uitGevel) w.tek = true;
    zetInWachtrij(naarOpslag(w, zijde));
    S.gekozen = k.id;
    render(true);
    // 1.2.2 (wens 72): geen melding, de tekening laat het zien
    return w;
  }
  /** 0.7: de buitenzijde van een kozijn in de plattegrond omdraaien: links en rechts wisselen (het aanzicht, de TS en de vullingen spiegelen mee). */
  function muurOmdraaien(k) {
    doe('/api/k/vorm', { id: k.id, omdraaien: true }).then(function () { S.gekozen = k.id; return laadProject(S.projId); }).then(function () {
      render(true);
      toast('Buitenzijde van ' + k.merk + ' omgedraaid: links en rechts (gezien van buiten) zijn gewisseld.', 'ok');
    }, function (e) { toast(e.message, 'fout'); });
  }
  /** De roeden van een vak wijzigen: aantal staand en liggend, soort, breedte; of weghalen. */
  function roedenDialoog(k, o, zijde) {
    var ns = V.telRoeden(o.staand), nl = V.telRoeden(o.liggend), soort = o.roedesoort || '';
    var sk = el('div', { class: 'keuzes' }), tellers = el('div', { class: 'roede-tellers' });
    var br = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', value: o.breedte || '', 'aria-label': 'Breedte roede in mm' });
    var opm = el('input', { type: 'text', maxlength: 300, value: o.opm || '', 'aria-label': 'Opmerking' });
    function teller(naam, get, zet) {
      return el('div', { class: 'roede-teller' }, el('span', null, naam),
        el('button', { type: 'button', class: 'knop klein', 'aria-label': naam + ' min', onclick: function () { zet(Math.max(0, get() - 1)); vul(); } }, '−'),
        el('b', { 'data-teller': naam }, String(get())),
        el('button', { type: 'button', class: 'knop klein', 'aria-label': naam + ' plus', onclick: function () { zet(Math.min(V.MAX_ROEDEN, get() + 1)); vul(); } }, '+'));
    }
    function vul() {
      tellers.textContent = ''; sk.textContent = '';
      tellers.appendChild(teller('Staand', function () { return ns; }, function (x) { ns = x; }));
      tellers.appendChild(teller('Liggend', function () { return nl; }, function (x) { nl = x; }));
      [['', 'Onbekend']].concat(V.ROEDESOORTEN.map(function (x) { return [x, x.charAt(0).toUpperCase() + x.substring(1)]; })).forEach(function (x) {
        sk.appendChild(el('button', { type: 'button', class: soort === x[0] ? 'aan' : '', onclick: function () { soort = x[0]; vul(); } }, x[1]));
      });
    }
    vul();
    dialoog('Roeden · ' + k.merk + (zijde === 'binnen' ? ' (vanuit binnen)' : ''), [el('p', { class: 'zacht' }, roedeNaam(kozijnZijde(k, zijde), o) + '. De roeden staan gelijk verdeeld over het vak; is de verdeling anders, vul dan de maten in (tab Maatvoering of Extra\'s, naast de tekening).'),
      tellers, el('div', null, el('div', { class: 'zacht klein' }, 'Soort'), sk),
      el('label', { class: 'veld' }, el('span', null, 'Breedte van de roede (mm, mag leeg)'), br), el('label', { class: 'veld' }, el('span', null, 'Opmerking'), opm)],
      [{ tekst: 'Weghalen', klasse: 'gevaar', waarde: 'weg' }, { tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
          var b = br.value.replace(/[\s.]/g, '');
          if (b && (!/^\d+$/.test(b) || +b < 1 || +b > 20000)) throw new Error('Breedte: alleen een heel getal in mm.');
          if (!ns && !nl) { ondWeg(k.id, o.id); return 'ok'; }
          var so = serverOnderdeel(k.id, o.id);
          zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: 'Roeden', positie: '', vanaf: '', opm: opm.value.trim(), staand: ns, liggend: nl, roedesoort: soort, breedte: b ? String(+b) : '', basis: so ? so.n : 0 });
          return 'ok';
        }
      }]).then(function (w) {
        if (w === 'weg') { ondWeg(k.id, o.id); }
        if (w) render(true);
      });
  }
  /** 0.5 wens 24: de gekozen kozijnen samen verschuiven (dx, dy in tekeningeenheden); ze blijven op de tekening. */
  function verplaatsMeer(t, lijst, dx, dy, stil) {
    if (!lijst.length || (!dx && !dy)) return;
    var r = kader([].concat.apply([], lijst.map(function (k) { return V.omtrek(V.geoVan(k)); })));
    dx = Math.max(-r[0], Math.min(t.w - r[2], dx)); dy = Math.max(-r[1], Math.min(t.h - r[3], dy));
    bewaarTerug(lijst, 'geo');
    var keten = Promise.resolve();
    lijst.forEach(function (k) { keten = keten.then(function () { return doe('/api/k/vorm', { id: k.id, geo: V.verschuif(V.geoVan(k), dx, dy) }); }); });
    keten.then(function () { return laadProject(S.projId); }).then(function () {
      // 1.2.3 (T7): geen melding bij verplaatsen (je ziet het in de tekening)
      render(true);
    }, function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); });
  }
  /** Wens 24 + 5 + 6: van elk gekozen kozijn een kopie, elk met een eigen nieuw merk, in de volgorde van opnieuw merken (per kolom, linksonder omhoog). */
  function kopieMeer(lijst, dx, dy) {
    var volg = V.kolomVolgorde(lijst.map(function (k) { return { id: k.id, r: kader(k.pts) }; })), perId = {}, nieuw = [], merken = [];
    lijst.forEach(function (k) { perId[k.id] = k; });
    var keten = Promise.resolve();
    volg.forEach(function (id) { keten = keten.then(function () { return doe('/api/k/kopie', { id: id, dx: dx, dy: dy }).then(function (j) { nieuw.push(j.uit.id); merken.push(j.uit.merk); }); }); });
    keten.then(function () { return laadProject(S.projId); }).then(function () {
      S.keuze = nieuw; S.gekozen = nieuw[nieuw.length - 1] || null;
      toast(nieuw.length + ' kopieën met een eigen merk: ' + merken.join(', ') + '.', 'ok');
      render(true);
    }, function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); });
  }
  /** Wens 24: de hele keuze verwijderen, met een vraag vooraf (met het aantal). */
  function kozijnenWeg(lijst) {
    var ingevuld = lijst.filter(function (k) { return k.status !== 'rood'; }).length;
    bevestig('Kozijnen verwijderen', lijst.length + ' kozijnen verwijderen (' + lijst.map(function (k) { return k.merk; }).join(', ') + ')?' + (ingevuld ? ' Bij ' + ingevuld + ' is al iets ingevuld; dat gaat mee weg uit het overzicht.' : ''), 'Verwijderen (' + lijst.length + ')').then(function (ja) {
      if (!ja) return;
      var keten = Promise.resolve();
      lijst.forEach(function (k) { keten = keten.then(function () { return doe('/api/k/kozijnweg', { id: k.id, toch: true }); }); });
      keten.then(function () { S.keuze = []; S.gekozen = null; toast(lijst.length + ' kozijnen verwijderd.', 'ok'); return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
    });
  }
  function lijnVerschuif(k, ond, f) {
    bewaarTerug([k], 'lijn');
    var so = serverOnderdeel(k.id, ond.id);
    zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: ond.id, onderdeel: ond.soort, positie: ond.positie || '', vanaf: ond.vanaf || '', opm: ond.opm || '', f: f, basis: so ? so.n : 0 });
    if (ond.positie) toast('Deze ' + M.soortNaam(ond.soort) + ' heeft al een gemeten positie (' + ond.positie + ' mm vanaf ' + ond.vanaf + '); bij het inmeten telt die.');
    S.gekozen = k.id; S.lijnKeuze = { kid: k.id, oid: ond.id };
    render(true);
  }
  function lijnWeg(k, oid) {
    var o = k.onderdelen.filter(function (x) { return x.id === oid; })[0];
    if (!o) return;
    var ingevuld = Object.keys(k.velden).some(function (s) { return s.indexOf(oid) >= 0 && k.velden[s].w; });
    var doeHet = function () { ondWeg(k.id, oid); S.lijnKeuze = null; render(true); };
    if (!ingevuld && (!o.positie || o.tek)) { doeHet(); return; }
    bevestig('Lijn weghalen', M.soortNaam(o.soort) + ' weghalen? Ingevulde maten van deze lijn blijven bewaard, maar tellen niet meer mee.', 'Weghalen').then(function (ja) { if (ja) doeHet(); });
  }
  /** 0.8 wens 27: de vullingen in categorieen onder elkaar (Vast, Enkel raam, Dubbel raam, Enkele deur, Dubbele deur), elke categorie met zijn naam ervoor. */
  function vulKiezer(keuze, metGeen, zet) {
    return el('div', { class: 'vul-groepen' }, V.VULGROEPEN.map(function (g) {
      return el('div', { class: 'vul-groep' }, el('div', { class: 'vul-groep-naam' }, g.naam),
        el('div', { class: 'keuzes' }, g.items.filter(function (i) { return metGeen || i[0] !== 'Geen'; }).map(function (i) {
          return el('button', { type: 'button', class: i[0] === keuze ? 'aan' : '', 'data-vulling': i[0], title: i[0] === 'Geen' ? 'Vulling weghalen' : i[0], onclick: function () { zet(i[0]); } }, i[1]);
        })));
    }));
  }
  /** Vakvulling: kiezen wat er in het vak zit. */
  function vakDialoog(k, I, vi, spiegel) {
    var vak = I.vakken[vi];
    if (!vak) return;
    var nu = vak.vulling, keuze = nu ? (spiegel ? V.spiegelNaam(nu.vulling) : nu.vulling) : 'Vast glas';   // vanuit binnen: links en rechts zoals je ze ziet
    var rij = el('div', { class: 'vul-keuzes' }), draait = nu ? nu.draait || '' : '';   // 1.0 wens 39: naar binnen of naar buiten draaiend (standaard leeg)
    function vul() {
      rij.textContent = ''; rij.appendChild(vulKiezer(keuze, true, function (s) { keuze = s; vul(); }));
      if (V.draaitKeuze(keuze)) rij.appendChild(el('div', { class: 'vul-draait knoppenrij' }, el('span', { class: 'zacht klein' }, 'Draait:'), [['binnen', 'naar binnen'], ['buiten', 'naar buiten']].map(function (x) {
        return el('button', { type: 'button', class: 'knop klein' + (draait === x[0] ? ' aan' : ''), 'data-draait': x[0], 'aria-pressed': draait === x[0] ? 'true' : 'false', onclick: function () { draait = draait === x[0] ? '' : x[0]; vul(); } }, x[1]);
      }), el('span', { class: 'zacht klein' }, draait ? '' : 'niet ingevuld')));
    }
    vul();
    dialoog('Vakvulling ' + k.merk + ' · vak ' + (vi + 1) + ' van ' + I.vakken.length + (spiegel ? ' (vanuit binnen)' : ''), [el('p', { class: 'zacht klein' }, 'L en R = de kant van de scharnieren (bij draaien wijst de punt van het teken naar de scharnierkant; bij kiep wijst de punt omhoog, bij klep omlaag); bij een dubbel raam of dubbele deur: de kant van de loopvleugel. Draait: bi = naar binnen, bu = naar buiten (staat klein in het vak)' + (spiegel ? '. Zoals je het vanuit binnen ziet; binnen en buiten wisselen niet.' : '.')), rij],
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Opslaan', klasse: 'hoofd', waarde: 'ok' }]).then(function (ok) {
        if (!ok) return;
        if (spiegel) keuze = V.spiegelNaam(keuze);   // opgeslagen wordt vanuit buiten
        I.vullingen.forEach(function (x) { if (x.vak === vi && (!nu || x.o.id !== nu.id)) ondWeg(k.id, x.o.id); });   // dubbel in een vak: alleen de laatste blijft
        if (!V.draaitKeuze(keuze)) draait = '';
        if (keuze === 'Geen') { if (nu) ondWeg(k.id, nu.id); }
        else if (nu) { var so = serverOnderdeel(k.id, nu.id); zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: nu.id, onderdeel: 'Vulling', positie: '', vanaf: '', opm: nu.opm || '', vulling: keuze, draait: draait, basis: so ? so.n : 0 }); }
        else { var uv = vak.uv || V.rompPlek(I.R, vak.c[0], vak.c[1]); zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: 'Vulling', positie: '', vanaf: '', opm: '', vx: uv[0], vy: uv[1], vulling: keuze, draait: draait, tek: true, basis: 0 }); }
        S.gekozen = k.id;
        render(true);
      });
  }
  /** Schalen: twee punten en de echte afstand. */
  function schaalDialoog(t, a, b) {
    var mm = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', 'aria-label': 'Echte afstand in mm', placeholder: 'bv. 5400' });
    var dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]), liggend = dy < dx * 0.15, staand = dx < dy * 0.15;
    var richting = 'beide';
    var nu = t.schaal ? Math.round(Math.hypot(dx * t.schaal.x, dy * t.schaal.y)) : null;
    var keus = el('div', { class: 'keuzes' });
    function vul() {
      keus.textContent = '';
      var l = [['beide', 'Hele tekening (gelijk)']];
      if (t.schaal && liggend) l.push(['x', 'Alleen liggend bijstellen']);
      if (t.schaal && staand) l.push(['y', 'Alleen staand bijstellen']);
      if (l.length > 1) l.forEach(function (x) { keus.appendChild(el('button', { type: 'button', class: richting === x[0] ? 'aan' : '', onclick: function () { richting = x[0]; vul(); } }, x[1])); });
    }
    vul();
    var knoppen = [{ tekst: 'Annuleren', waarde: null }];
    if (t.schaal) knoppen.push({ tekst: 'Schaal weghalen', klasse: 'gevaar', actie: function () { return doe('/api/k/schaal', { id: t.id, weg: true }, 'Schaal weggehaald.').then(function () { return 'weg'; }); } });
    knoppen.push({
      tekst: 'Schalen', klasse: 'hoofd', actie: function () {
        var x = mm.value.replace(/[\s.]/g, '');
        if (!/^\d+$/.test(x) || +x < 1 || +x > 200000) throw new Error('Typ de echte afstand in mm (een heel getal).');
        var n = V.nieuweSchaal(t.schaal, a, b, +x, richting);
        return doe('/api/k/schaal', { id: t.id, x: n.x, y: n.y }, 'Schaal ingesteld: de tekening klopt nu met ' + getal(+x) + ' mm.').then(function () { return 'ok'; });
      }
    });
    dialoog('Schalen', [el('p', null, 'Hoe lang is de afstand tussen de twee punten in het echt?'),
      el('label', { class: 'veld' }, el('span', null, 'Echte afstand (mm)'), mm),
      nu ? el('p', { class: 'zacht klein' }, 'Volgens de huidige schaal: ≈ ' + getal(nu) + ' mm.') : el('p', { class: 'zacht klein' }, 'Daarna toont de app bij elk kozijn de maat uit de tekening (alleen ter controle; ingemeten wordt op de bouw).'),
      t.schaal && (liggend || staand) ? el('div', null, el('div', { class: 'zacht klein' }, 'Klopt de tekening in de andere richting al? Dan kun je alleen deze richting bijstellen (de tekening wordt uitgerekt).'), keus) : null], knoppen).then(function (w) {
        if (!w) return;
        S.modus = 'kiezen'; delete S.doekStand[t.id];
        laadProject(S.projId).then(function () { render(true); });
      });
  }
  /** 1.0 (wens 43): Opnieuw merken. Drie keuzes: alleen deze gevel (de reeks van die gevel), het hele project (gevels op koppelnummer, dan de plattegronden per laag)
      of per fase (een aaneengesloten blok per fase, geen fase als laatste). Vooraf het aantal; na de vrijgave of een opname een waarschuwing. Een keer Terug = alles terug. */
  function hermerkDialoog(t, kz, z) {
    z = z || zicht();
    var p = z.project, soort = t ? 'gevel' : 'project', heeftFase = (z.fasen || []).length > 0;
    var eerste = el('input', { type: 'text', inputmode: 'numeric', value: '1', 'aria-label': 'Eerste nummer' });
    var uitleg = el('div', { class: 'hermerk-uitleg' }), eersteVak = el('label', { class: 'veld' }, el('span', null, 'Eerste nummer (K..)'), eerste);
    var keuzes = el('div', { class: 'laag-keuze knoppenrij hermerk-keuze', role: 'group', 'aria-label': 'Wat opnieuw merken' });
    var plan = null;
    function knoppen() {
      keuzes.textContent = '';
      [['gevel', t ? 'Alleen ' + t.naam : 'Alleen deze gevel', !t], ['project', 'Het hele project', false], ['fase', 'Per fase', !heeftFase]].forEach(function (x) {
        keuzes.appendChild(el('button', { type: 'button', class: 'knop klein' + (soort === x[0] ? ' aan' : ''), 'data-hermerk': x[0], disabled: x[2], title: x[0] === 'fase' && !heeftFase ? 'Er zijn nog geen fases (Fase aangeven)' : null, 'aria-pressed': soort === x[0] ? 'true' : 'false', onclick: function () { soort = x[0]; toon(); } }, x[1]));
      });
    }
    function toon() {
      knoppen();
      plan = FA.merkPlan(z, soort, t ? t.id : null, parseInt(eerste.value, 10) || 1);
      eersteVak.style.display = soort === 'gevel' ? 'none' : '';
      var anders = plan.lijst.filter(function (x) { return x.oud !== x.merk; }).length;
      uitleg.textContent = '';
      voeg(uitleg, [
        el('p', { 'data-aantal': String(anders) }, el('b', null, anders + (anders === 1 ? ' kozijn krijgt' : ' kozijnen krijgen') + ' een nieuw merk'), ' (' + plan.lijst.length + ' in de reeks).'),
        el('p', { class: 'zacht klein' }, soort === 'gevel' ? 'Per kolom: linksonder beginnen, helemaal omhoog, dan de kolom rechts ernaast; de nummers die deze gevel al gebruikt.'
          : soort === 'project' ? 'De gevels in de volgorde van hun koppelnummer (1, 2, 3 ...; zonder nummer daarna), per gevel per kolom; daarna de kozijnen in de plattegronden, per laag van onder naar boven.'
            : 'Per fase een aaneengesloten blok, in de volgorde van de faselijst; binnen een fase zoals bij het hele project. Kozijnen zonder fase als laatste blok.'),
        plan.blokken.length > 1 || soort === 'fase' ? el('div', { class: 'hermerk-blokken klein' }, plan.blokken.map(function (b) { return el('div', null, b.naam + ': ' + (b.n ? b.van + ' t/m ' + b.tot + ' (' + b.n + ')' : 'geen kozijnen')); })) : null,
        plan.melding ? el('div', { class: 'let klein' }, plan.melding) : null,
        el('p', { class: 'zacht klein hermerk-voorbeeld' }, plan.lijst.slice(0, 12).map(function (x) { return x.oud + ' → ' + x.merk; }).join(', ') + (plan.lijst.length > 12 ? ' ...' : ''))]);
    }
    eerste.addEventListener('input', toon); toon();
    var vrij = (p.fase || 'voorbereiding') !== 'voorbereiding' || (z.opnames || []).length > 0;
    dialoog('Opnieuw merken', [keuzes, eersteVak, uitleg,
      vrij ? el('div', { class: 'let', 'data-waarschuwing': 'merken' }, el('b', null, 'Let op: '), 'dit project is al vrijgegeven' + ((z.opnames || []).length ? ' en er is al een opname' : '') + '. De bouw gebruikt de merken al. Het oude merk blijft bij elk kozijn bewaard ("was K07"); in een vaste opname verandert niets.') : null,
      el('p', { class: 'zacht klein' }, 'Ingevulde maten, foto\'s en opmerkingen blijven bij hun kozijn. Een keer Terug zet alle merken terug.')],
      [{ tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opnieuw merken', klasse: 'hoofd', actie: function () {
          if (soort !== 'gevel') { var n = parseInt(eerste.value, 10); if (!(n >= 1 && n < 10000)) throw new Error('Typ een eerste nummer (1 of hoger).'); }
          if (!plan.lijst.length) throw new Error('Geen kozijnen om te merken.');
          return eerstOpslaan().then(function () { return doe('/api/k/hermerk', { lijst: plan.lijst.map(function (x) { return { id: x.id, merk: x.merk }; }) }); })
            .then(function () { stapSluit(); return plan.lijst[0].merk + ' t/m ' + plan.lijst[plan.lijst.length - 1].merk; });
        }
      }], true).then(function (w) {
        if (!w) return;
        toast(plan.lijst.length + ' kozijnen opnieuw gemerkt: ' + w + '.', 'ok');
        laadProject(S.projId).then(function () { render(true); });
      });
  }
  /** Opslaan: alles staat al op het toestel; dit maakt de wachtrij leeg en zegt wat er klaarstaat voor het inmeten. */
  function opslaanTekening(t) {
    (S.wachtrij.length ? synchroniseer(true) : Promise.resolve()).then(function () {
      var z = zicht(), kz = z.kozijnen.filter(function (k) { return k.tekening === t.id; }), tel = { vakken: 0, ts: 0, to: 0, vullingen: 0 };
      kz.forEach(function (k) { var v = vormTekst(k, false); tel.vakken += v.vakken; tel.ts += v.ts; tel.to += v.to; tel.vullingen += v.vullingen; });
      return dialoog('Opgeslagen', [el('p', null, t.naam + ': ' + kz.length + ' kozijnen, ' + tel.vakken + ' vakken, ' + tel.ts + ' tussenstijlen, ' + tel.to + ' tussendorpels, ' + tel.vullingen + ' vakvullingen.'),
        el('p', { class: 'zacht' }, 'De merken blijven zoals ze zijn. Bij het inmeten staan de kozijnen met hun vakken, TS, TD en vullingen klaar: daar vul je alleen nog de maten in. Stuur het project naar de bouw met Project delen.')],
        [{ tekst: 'Sluiten', waarde: null }, { tekst: 'Project delen', klasse: 'hoofd', waarde: 'delen' }]).then(function (w) { if (w === 'delen') delen(z.project.id); });
    }, function (e) { toast(e.message, 'fout'); });
  }
  function gekozenVak(k, t, p, lijnKeuze) {
    var merk = el('input', { type: 'text', value: k.merk, maxlength: 20, 'aria-label': 'Merk' });
    var r = kader(k.pts), w = r[2] - r[0], h = (r[3] - r[1]) * V.ky(t), vt = vormTekst(k, false), em = V.echteMaat(t, r);
    var lijn = lijnKeuze ? k.onderdelen.filter(function (x) { return x.id === lijnKeuze.oid; })[0] : null;
    return el('div', { class: 'gekozen-vak' },
      el('div', { class: 'rij tussen' }, el('h2', null, k.merk), st(k.status)),
      el('label', { class: 'veld' }, el('span', null, 'Merk of nummer'),
        el('div', { class: 'rij', style: 'flex-wrap:nowrap' }, merk, el('button', {
          class: 'knop', type: 'button', onclick: function () {
            doe('/api/k/merk', { id: k.id, merk: merk.value }, 'Merk gewijzigd.').then(function () { return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
          }
        }, 'Opslaan'))),
      el('div', { class: 'zacht klein' }, 'Vorm: ' + vt.vorm + (k.vorm === 'veelhoek' ? ' (' + V.geoVan(k).hoeken.length + ' punten)' : '') + ' · b : h = 1 : ' + (h / w).toLocaleString('nl-NL', { maximumFractionDigits: 2 }) +
        (em ? ' · uit de schaal ≈ ' + getal(em[0]) + ' x ' + getal(em[1]) + ' mm' : ' (geen maat)')),
      el('div', { class: 'zacht klein' }, 'Indeling: ' + vt.vakken + (vt.vakken === 1 ? ' vak' : ' vakken') + ', ' + vt.ts + ' TS, ' + vt.to + ' TD, ' + vt.vullingen + ' vakvulling' + (vt.vullingen === 1 ? '' : 'en')),
      lijn ? el('div', { class: 'info klein' }, 'Gekozen: ' + (lijn.soort === 'TS' ? 'tussenstijl' : 'tussendorpel') + '. Sleep hem om te verschuiven. ',
        el('button', { class: 'knop klein gevaar', type: 'button', onclick: function () { lijnWeg(k, lijn.id); } }, 'Lijn weghalen')) : null,
      el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop hoofd', type: 'button', 'data-knop': 'openen', onclick: function () { if (S.route && S.route.naam === 'naast') S.terugNaar = { hash: '#/p/' + p.id + '/naast', tekst: 'Terug naar alle gevels' }; ga('#/p/' + p.id + '/k/' + k.id); } }, 'Openen'),
        el('button', { class: 'knop', type: 'button', title: 'Kopie rechts ernaast, met een eigen merk (of Ctrl + slepen)', onclick: function () { kopie(k, (r[2] - r[0]) * 1.15, 0); } }, 'Kopie ernaast'),
        el('button', { class: 'knop', type: 'button', onclick: function () { vormOpnieuw(k, t); } }, 'Vorm opnieuw'),
        el('button', { class: 'knop gevaar', type: 'button', onclick: function () { kozijnWeg(k); } }, 'Verwijderen')));
  }
  function vormOpnieuw(k, t) {
    dialoog('Vorm opnieuw', el('p', null, 'Kies Rechthoek, Veelhoek of Rond en teken de vorm van ' + k.merk + ' opnieuw. De ingevulde maten blijven staan. Kleine aanpassingen (een rand, een boog) gaan sneller met Bewerken.'),
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Rond', waarde: 'rond' }, { tekst: 'Veelhoek', waarde: 'veelhoek' }, { tekst: 'Rechthoek', klasse: 'hoofd', waarde: 'rechthoek' }]).then(function (m) {
        if (!m) return;
        S.vormVoor = k.id;   // het volgende getekende vlak wordt de nieuwe vorm van dit kozijn
        S.modus = m; S.gekozen = null; render(true);
      });
  }
  function kozijnWeg(k) {
    bevestig('Kozijn verwijderen', 'Kozijn ' + k.merk + ' verwijderen?' + (k.status !== 'rood' ? ' Er is al iets ingevuld (maten, foto\'s of opmerkingen); dat gaat mee weg uit het overzicht.' : ''), 'Verwijderen').then(function (ja) {
      if (!ja) return;
      doe('/api/k/kozijnweg', { id: k.id, toch: true }, 'Verwijderd.').then(function () { S.gekozen = null; return laadProject(S.projId); }).then(function () { if (S.route && S.route.naam === 'kozijn') ga('#/p/' + S.projId + '/t/' + k.tekening); else render(true); }, function (e) { toast(e.message, 'fout'); });
    });
  }
  function tekeningMenu(t, p) {
    var naam = el('input', { type: 'text', value: t.naam, maxlength: 80 }), gebruik = t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel', gk = el('div', { class: 'keuzes' });
    var vulG = function () { gk.textContent = ''; [['gevel', 'Gevel (aanzicht)'], ['plattegrond', 'Plattegrond (bovenaanzicht)']].forEach(function (x) { gk.appendChild(el('button', { type: 'button', class: gebruik === x[0] ? 'aan' : '', onclick: function () { gebruik = x[0]; vulG(); } }, x[1])); }); };
    vulG();
    dialoog('Tekening', [el('label', { class: 'veld' }, el('span', null, 'Naam'), naam), el('div', null, el('div', { class: 'zacht klein' }, 'Soort tekening'), gk),
      // 1.2.2 (wens 61): het koppelnummer geef je in Tekeningen > 3D maken (of in de lijst in tab Tekeningen)
      t.bron ? el('button', { class: 'knop klein', type: 'button', onclick: function () { haalBlob(t.bron).then(function (b) { bewaarAls(b, t.naam + (/\.png$/.test(t.bron) ? '.png' : /\.jpg$/.test(t.bron) ? '.jpg' : '.dxf')); }, function (e) { toast(e.message, 'fout'); }); } }, 'Het ingeladen bestand opslaan') : null],
      [{
        tekst: 'Verwijderen', klasse: 'gevaar', actie: function () {
          return bevestig('Tekening verwijderen', 'Tekening ' + t.naam + ' met alle kozijnen erop verwijderen?', 'Verwijderen').then(function (ja) {
            if (!ja) return false;
            return doe('/api/k/tekeningweg', { id: t.id, toch: true }, 'Verwijderd.').then(function () { return laadProject(p.id); }).then(function () { ga('#/p/' + p.id); return 'weg'; });
          });
        }
      }, { tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
          return doe('/api/k/tekeningnaam', { id: t.id, naam: naam.value, gebruik: gebruik }, 'Opgeslagen.')
            .then(function () { return laadProject(p.id); }).then(function () { render(true); });
        }
      }]);
  }

  // ------------------------------------------------------------------ de tekening van het kozijn met de maatvoering eromheen (0.2)
  // Wens (02-12): het kozijn met de vorm en alle onderdelen, en daaromheen per onderdeel de maten, links en rechts (en boven en onder) apart,
  // binnen en buiten sponning. Zoals een hoofdmaatvoering in CAD: hulplijnen, schuine streepjes, de maat buiten de lijn; kettingmaten binnen, hoofdmaten buiten.
  var tekTeller = 0;
  function svgA(tag, a) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in a) if (a.hasOwnProperty(k) && a[k] !== null && a[k] !== undefined) e.setAttribute(k, String(a[k]));
    return e;
  }
  function tekKleuren(afdruk) {
    if (afdruk) return { bi: '#1d5fae', bu: '#7b3aa6', kruis: '#2e7d4f', lijn: '#1a1a1a', zacht: '#8a857d', vlak: '#ffffff', glas: '#f1f6fb', hout: '#ece4d6', leeg: '#fff1b0', leegTekst: '#6b5a1c' };
    return {
      bi: cssKleur('--maat-bi', '#1d5fae'), bu: cssKleur('--maat-bu', '#7b3aa6'), kruis: cssKleur('--maat-kruis', '#2e7d4f'), lijn: cssKleur('--tekst', '#121212'), zacht: cssKleur('--flauw', '#77726a'), vlak: cssKleur('--vlak', '#ffffff'),
      glas: cssKleur('--maat-glas', '#f1f6fb'), hout: cssKleur('--maat-hout', '#ece4d6'), leeg: cssKleur('--maat-leeg', '#fff1b0'), leegTekst: cssKleur('--maat-leeg-tekst', '#8a7a3a'),
      actief: cssKleur('--wv-actief', '#c8001a'), actiefTekst: cssKleur('--wv-actief-tekst', '#ffffff'), leegRand: cssKleur('--wv-leeg-rand', '#b08f00'), tekstZacht: cssKleur('--zacht', '#6f6b65')   // 1.2: het werkvlak
    };
  }
  /** Rechthoek met een boog bovenin (0..1, y omlaag): aanzet op pf, top op 0; een cirkelboog (de hoogte telt met de verhouding r = h/b). */
  function boogVorm(pf, ratio) {
    // 1.2.2 (boog A1 van de foto): een pijl hoger dan de halve breedte gaf een cirkel die buiten de stijlen uitstak en niet op de aanzet aansloot;
    // dan nu een halve ellips (de breedte van het kozijn, de pijl als hoogte), zodat de boog altijd precies van aanzet tot aanzet loopt
    var c = 0.5, s = pf * ratio, pts = [[0, 1], [1, 1], [1, pf]], n = 28, i, t;
    if (s <= c) {
      var R = (c * c + s * s) / (2 * s), a = Math.asin(Math.min(1, c / R));
      for (i = 0; i <= n; i++) { t = a - 2 * a * i / n; pts.push([0.5 + R * Math.sin(t), (R - R * Math.cos(t)) / ratio]); }
    } else for (i = 0; i <= n; i++) { t = Math.PI / 2 - Math.PI * i / n; pts.push([0.5 + c * Math.sin(t), (s - s * Math.cos(t)) / ratio]); }
    pts.push([0, pf]);
    return pts;
  }
  /** opt: sets (['bi'], ['bu'] of beide), breedte (px), maxH, maxB, afdruk, bewerk (sleutel), nodig {sleutel: true}, opMaat(sleutel), opOnderdeel(o), altijd.
      Geeft null als alle ringen niet passen (dan per set een tekening, zie tekeningVak). */
  function kozijnTekening(k, opt) {
    var m = k.maten || matenVan(k), K = tekKleuren(opt.afdruk), sets = opt.sets, nr = ++tekTeller;
    // 1.1 (wens 54): op een telefoon grotere maatvakjes (44 px hoog, tekst 17 px) en ook de staande maten liggend geschreven
    var TEL = !opt.afdruk && (opt.breedte || 999) <= 760, LIG = TEL;   // LIG: de staande maten liggend geschreven (alleen als het past)
    var WV = !!opt.werkvlak;   // 1.2 (wens 54-57): het werkvlak op de telefoon: compacte vakjes (28 px hoog, 15 px vet), altijd liggend, leeg = een streepje
    // 1.2.6 (wens 86): de indeling van de maatvoering in het werkvlak: elk vakje op een maatlijn, een hoogte 90 graden gedraaid; de drie totaalmaten aan een kant
    // (hoogte L/M/R links of rechts, breedte B/M/O boven of onder, met een lettertje), de deelmaten (TS, TD) aan de andere kant; niets in het kozijn zelf
    var N86 = WV && !opt.oudeIndeling;
    var INS = WV ? 7 : 0;   // 1.2.6 (wens 87): de afstand tussen de buitenlijn en de binnenlijn (de sponning) in de schets van het werkvlak
    var BL = WV ? 48 : TEL ? 60 : 48, BD = WV ? 28 : TEL ? 44 : 26, G = WV ? 4 : 6, M = 4;
    function langs(z) { return WV && !N86 && (z === 'links' || z === 'rechts') ? BD : BL; }   // 1.2: de lengte van een vakje langs zijn maatlijn (1.2.6: gedraaid = BL)
    function bandVan(z, twee) { var zij = z === 'links' || z === 'rechts', b = WV ? (zij && !N86 ? BL + 8 : BD + 10) : TEL ? (zij && LIG ? 66 : 52) : 44; return twee ? (WV ? b + (zij && !N86 ? BL + 4 : BD + 4) : TEL ? b + 48 : 74) : b; }
    var r0 = kader(k.pts), w0 = (r0[2] - r0[0]) || 1, h0 = (r0[3] - r0[1]) || 1, ratio = h0 / w0 * (k.ky || 1);
    var boog = k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog'; })[0] || null;
    var boogIn = !!(boog && boog.boogsoort === 'in');   // wens 12: de boog ligt binnen de hoogte (begint lager op de stijlen); het kozijn blijft rechthoekig
    var geo = k.geo ? V.geoVan(k) : null, geoBoog = geo ? V.bovenBoog(geo) : null;
    // de vorm (0..1, y omlaag); een boog in de bovendorpel volgt de gemeten pijlhoogte
    var poly, nep = false, pkTop = 0;   // pkTop: waar het kader van de punten (k.pts) begint in de schets (Boog erop: onder de boog)
    if (k.plat) {   // wens 11: uit een plattegrond: de breedte en de TS in verhouding; de hoogte uit de maten (zolang die er niet is: schematisch)
      var bm = heel(waarde(k, 'b_boven')) || heel(waarde(k, 'b_onder')) || heel(waarde(k, 'bu_b_boven')) || heel(waarde(k, 'bu_b_onder'));
      var hm = heel(waarde(k, 'h_links')) || heel(waarde(k, 'h_rechts')) || heel(waarde(k, 'bu_h_links')) || heel(waarde(k, 'bu_h_rechts'));
      ratio = bm && hm ? hm / bm : 1.3;
      geo = null; geoBoog = null;
      // 0.5 (wens 11-rest, 15): het aanzicht uit Stretch (bv. een hoger zijlicht); zonder aanzicht een rechthoek
      if (!boog) { poly = V.aanzichtVan(k).map(function (p) { return [p[0], p[1]]; }); nep = true; }
    }
    var aanz = !!(k.plat && poly);
    if (poly) { nep = true; }
    else if (boog && (k.plat || k.vorm === 'rechthoek' || geoBoog !== null || (!geo && k.vorm !== 'veelhoek'))) {
      var pw = heel(waarde(k, 'o.' + boog.id + '.pijl')) || heel(waarde(k, 'o.' + boog.id + '.bu_pijl'));
      var hz = heel(waarde(k, 'h_links')) || heel(waarde(k, 'h_rechts')) || heel(waarde(k, 'bu_h_links')) || heel(waarde(k, 'bu_h_rechts'));
      var pf;
      if (boogIn) {   // 1.2.2 (wens 68): ook de boog binnen de hoogte is de omtrek: de rechte bovenhoeken vervallen (de hoogte blijft de hele hoogte)
        var paI = heel(boog.positie), fa = paI !== null && hz ? (boog.vanaf === 'boven' ? 1 - paI / hz : paI / hz) : pw !== null && hz ? 1 - pw / hz : boog.f || 0.7;
        pf = 1 - Math.max(0.2, Math.min(0.97, fa));
      } else if (geoBoog !== null || k.plat) pf = Math.max(0.05, Math.min(0.5, pw !== null && hz !== null ? pw / (hz + pw) : boog.f ? boog.f : geoBoog !== null ? geoBoog : 0.22));
      else {   // 1.2.3 (T2): Boog erop: de rechthoek blijft zoals hij is en de boog komt erbovenop: het kozijn wordt hoger (de omtrek groeit)
        var pRel = pw !== null && hz !== null ? pw / hz * ratio : boog.f ? boog.f / (1 - boog.f) * ratio : 0.25;   // de pijl in breedtes; zonder maat een kwart van de breedte
        pRel = Math.max(0.04, Math.min(1.2, pRel));
        pf = pRel / (ratio + pRel); ratio = ratio + pRel; pkTop = pf;   // 1.2.4: de punten van het kozijn liggen onder de boog
      }
      poly = boogVorm(pf, ratio);
      var boogOmtrek = poly.slice(2);   // van de aanzet rechts over de top naar de aanzet links
      nep = true;
    }
    else poly = k.pts.map(function (p) { return [(p[0] - r0[0]) / w0, (p[1] - r0[1]) / h0]; });
    function snijV(u) {   // verticale lijn door u: [boven, onder]
      var lo = Infinity, hi = -Infinity, n = poly.length;
      for (var a = 0; a < n; a++) {
        var p = poly[a], q = poly[(a + 1) % n];
        if (p[0] === q[0] || (p[0] - u) * (q[0] - u) > 0) continue;
        var v = p[1] + (u - p[0]) / (q[0] - p[0]) * (q[1] - p[1]);
        if (v < lo) lo = v; if (v > hi) hi = v;
      }
      return lo === Infinity ? [0, 1] : [lo, hi];
    }
    function snijU(v) {   // liggende lijn door v: [links, rechts]
      var lo = Infinity, hi = -Infinity, n = poly.length;
      for (var a = 0; a < n; a++) {
        var p = poly[a], q = poly[(a + 1) % n];
        if (p[1] === q[1] || (p[1] - v) * (q[1] - v) > 0) continue;
        var u = p[0] + (v - p[1]) / (q[1] - p[1]) * (q[0] - p[0]);
        if (u < lo) lo = u; if (u > hi) hi = u;
      }
      return lo === Infinity ? [0, 1] : [lo, hi];
    }
    function cl(x) { return Math.max(0.002, Math.min(0.998, x)); }
    var vTopL = snijV(0.002)[0], vTopR = snijV(0.998)[0], vTop = Math.max(vTopL, vTopR), vBL = snijV(0.002)[1], vBR = snijV(0.998)[1], vApex = snijV(0.5)[0];
    // de romp (zonder bogen): daarin liggen de plekken van TS, TO en vullingen uit de tekening
    if (boogIn && boogOmtrek) { vTopL = vTopR = vTop = 0; }   // 1.2.2 (wens 68): de maten en de plekken (TS/TO) over de hele hoogte, zoals voorheen
    var RN = { x1: 0, x2: 1, yt: vTop, yb: 1 };
    if (geo && !nep) { var rr = V.romp(geo); RN = { x1: (rr[0] - r0[0]) / w0, x2: (rr[2] - r0[0]) / w0, yt: (rr[1] - r0[1]) / h0, yb: (rr[3] - r0[1]) / h0 }; }
    if (aanz) { RN = { x1: 0, x2: 1, yt: 0, yb: 1 }; vTop = 0; }
    if (k.vorm === 'rond') { vTopL = vTopR = vTop = 0; vBL = vBR = 1; }   // rond of ovaal: de hoogte over het hele kozijn
    function vTO(f) { return RN.yb - f * (RN.yb - RN.yt); }   // een TO in het rechte deel (onder de aanzet van een boog)

    // de maatlagen per zijde, van binnen naar buiten: de kettingmaten (per set), dan de hoofdmaten (per set)
    function lagen(z) {
      var gr = m.zg[z], l = [];
      if (gr.length > 2) sets.forEach(function (set) { l.push({ z: z, set: set, gr: gr, keys: kettingSleutels(set, z, gr), rijen: 1 }); });
      if (N86) {   // 1.2.6 (wens 86): de drie totaalmaten alleen aan de totaalkant, de eigen maat het dichtst bij het kozijn
        var hz = z === 'boven' || z === 'onder';
        if (z === (hz ? TB86 : TH86)) sets.forEach(function (set) {
          var volg = hz ? (z === 'onder' ? ['onder', 'midden', 'boven'] : ['boven', 'midden', 'onder']) : (z === 'rechts' ? ['rechts', 'midden', 'links'] : ['links', 'midden', 'rechts']);
          volg.forEach(function (w) {
            l.push({ z: z, set: set, gr: [gr[0], gr[gr.length - 1]], keys: [w === 'midden' ? window.Maten.middenSleutels(set)[hz ? 0 : 1] : totaalSleutel(set, w)], rijen: 1, van: w, letter: { boven: 'B', onder: 'O', links: 'L', rechts: 'R', midden: 'M' }[w] });
          });
        });
      } else sets.forEach(function (set) { l.push({ z: z, set: set, gr: [gr[0], gr[gr.length - 1]], keys: [totaalSleutel(set, z)], rijen: 1 }); });
      // de pijlhoogte van een boog: rechts, als verlenging van de binnenste maat van die set (van de aanzet tot de top)
      if (boog && !boogIn && z === 'rechts' && !N86) sets.forEach(function (set) { var e = l.filter(function (x) { return x.set === set; })[0]; e.pijl = 'o.' + boog.id + (set === 'bi' ? '.pijl' : '.bu_pijl'); });
      return l;
    }
    // 1.2.6 (wens 86): de totaalkant = de kant zonder (of met de minste) deelmaten; gelijk: hoogte rechts, breedte onder (zijlicht links: deelmaten links, totaal rechts)
    var TH86 = m.zg.rechts.length <= m.zg.links.length ? 'rechts' : 'links', TB86 = m.zg.onder.length <= m.zg.boven.length ? 'onder' : 'boven';
    var L = { boven: lagen('boven'), onder: lagen('onder'), links: lagen('links'), rechts: lagen('rechts') };
    if (N86 && boog && !boogIn) sets.forEach(function (set) {   // de pijlhoogte: aan de binnenste maat rechts, anders links
      var e = L.rechts.filter(function (x) { return x.set === set; })[0] || L.links.filter(function (x) { return x.set === set; })[0];
      if (e) e.pijl = 'o.' + boog.id + (set === 'bi' ? '.pijl' : '.bu_pijl');
    });
    function dikte(z) { if (opt.ruimte && opt.ruimte[z] >= 0) return opt.ruimte[z]; return G + L[z].reduce(function (a, l) { return a + bandVan(z, l.rijen > 1); }, 0); }   // 1.2.4a (V3): opt.ruimte = de ruimte per zijde vastgehouden
    var cw = opt.breedte, DW, DH, avail;
    function maatVoeg() {
      avail = cw - dikte('links') - dikte('rechts') - 2 * M;
      DW = Math.min(avail, opt.maxB || 560);
      DH = DW * ratio;
      var mh = opt.maxH || 440;
      if (DH > mh) { DH = mh; DW = DH / ratio; }
      if (DH < (WV ? 80 : 130)) DH = WV ? 80 : 130;   // heel plat: iets hoger getekend (schematisch), anders past de maatvoering er niet naast
    }
    maatVoeg();
    for (var ronde = 0; ronde < 2; ronde++) {   // te korte vakken: de maten om en om in twee rijen
      ZIJDEN.forEach(function (z) {
        L[z].forEach(function (l) {
          var hor = z === 'boven' || z === 'onder', segs = [], j;
          var ps = l.gr.map(function (g) { return hor ? g.f * DW : (1 - vTO(g.f)) * DH; });
          for (j = 0; j + 1 < ps.length; j++) segs.push(Math.abs(ps[j + 1] - ps[j]));
          if (l.pijl) segs.push((vTop - vApex) * DH);
          if (segs.length > 1 && !(WV && !hor) && segs.some(function (s) { return s < langs(z) + 6; })) l.rijen = 2;   // 1.2: in het werkvlak links en rechts geen tweede rij (die kost 52 px breedte); de vakjes schuiven langs de maatlijn
        });
      });
      maatVoeg();
    }
    if (LIG && avail < 170 && !WV) { LIG = false; maatVoeg(); }   // 1.1: te smal voor liggende staande maten: dan toch staand (1.2: het werkvlak schaalt liever)
    if (DW < 120 && !opt.altijd) return null;
    if (DW < 60) DW = 60;

    var ox = M + dikte('links') + Math.max(0, (avail - DW) / 2), oy = M + dikte('boven');
    var W = Math.max(cw, Math.ceil(ox + DW + dikte('rechts') + M)), H = Math.ceil(oy + DH + dikte('onder') + M);
    function X(u) { return ox + u * DW; }
    function Y(v) { return oy + v * DH; }
    var e = svgA('svg', { class: 'kz-tek' + (opt.vrij ? ' vrij' : ''), width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': 'Tekening van ' + k.merk + ' met de maatvoering' });
    var defs = svgA('defs', {}), pat = svgA('pattern', { id: 'kzr' + nr, width: 5, height: 5, patternUnits: 'userSpaceOnUse' });
    pat.appendChild(svgA('path', { d: 'M0,5 L5,0', stroke: K.zacht, 'stroke-width': 1 }));
    defs.appendChild(pat); e.appendChild(defs);
    var gVorm = svgA('g', {}), gMaat = svgA('g', { 'stroke-linecap': 'butt' }), gVak = svgA('g', {});
    e.appendChild(gVorm); e.appendChild(gMaat); e.appendChild(gVak);
    function lijn(g, x1, y1, x2, y2, a) { var o = { x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1) }; for (var x in a) o[x] = a[x]; g.appendChild(svgA('line', o)); }
    function punten(l) { return l.map(function (p) { return X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' '); }

    // ---- de vorm: glas, diagonalen, aanzet, roosters, TO en TS, omtrek
    gVorm.appendChild(svgA('polygon', { points: punten(poly), fill: K.glas }));
    var dAct = /diag_([12])$/.exec(String(opt.bewerk || ''));   // 1.2.2 (wens 76): geen gestippeld kruis door het hele kozijn; alleen bij het invullen van een kruismaat die ene diagonaal als hulplijn
    if (dAct && dAct[1] === '1') lijn(gVorm, X(0), Y(vBL), X(1), Y(vTopR), { class: 'kz-diag', stroke: K.actief, 'stroke-width': 1.6, 'stroke-dasharray': '6 4' });
    if (dAct && dAct[1] === '2') lijn(gVorm, X(0), Y(vTopL), X(1), Y(vBR), { class: 'kz-diag', stroke: K.actief, 'stroke-width': 1.6, 'stroke-dasharray': '6 4' });
    if (boog) lijn(gVorm, X(0), Y(boogOmtrek ? boogOmtrek[0][1] : vTopL), X(1), Y(boogOmtrek ? boogOmtrek[0][1] : vTopR), { class: 'kz-aanzet', stroke: K.zacht, 'stroke-width': 1, 'stroke-dasharray': '2 3' });
    function eersteGetal(l) { for (var i = 0; i < l.length; i++) { var n = heel(waarde(k, l[i])); if (n !== null) return n; } return null; }
    var lx = eersteGetal(LENGTE.x), ly = eersteGetal(LENGTE.y);
    function klikbaar(g, o) {
      if (!opt.opOnderdeel) return;
      g.setAttribute('class', ((g.getAttribute('class') || '') + ' kz-ond klikbaar').trim());
      g.addEventListener('click', function () { opt.opOnderdeel(o); });
    }
    k.onderdelen.filter(function (o) { return o.soort === 'Ventilatierooster' && (o.vx === undefined || o.vx === ''); }).forEach(function (o) {   // een rooster zonder vak (zoals voor 0.7): op zijn positie
      var p = heel(o.positie), f = p !== null && ly ? p / ly : 0.86;
      if (p !== null && ly && o.vanaf === 'boven') f = 1 - f;
      f = Math.max(0.02, Math.min(0.98, f));
      var v = vTO(f), hm = heel(waarde(k, 'o.' + o.id + '.h')), hpx = hm !== null && ly ? Math.max(8, Math.min(30, hm / ly * DH * (1 - vTop))) : 12;
      var uu = snijU(cl(v - hpx / DH / 2)), bm = heel(waarde(k, 'o.' + o.id + '.b')), u1 = uu[0], u2 = uu[1];
      if (bm !== null && lx && bm < lx) { u1 = Math.max(uu[0], 0.5 - bm / lx / 2); u2 = Math.min(uu[1], 0.5 + bm / lx / 2); }
      var g = svgA('g', { 'data-ond': o.id });
      g.appendChild(svgA('rect', { x: (X(u1) + 3).toFixed(1), y: (Y(v) - hpx).toFixed(1), width: Math.max(4, X(u2) - X(u1) - 6).toFixed(1), height: hpx.toFixed(1), fill: 'url(#kzr' + nr + ')', stroke: K.lijn, 'stroke-width': 0.9 }));
      g.appendChild(svgA('rect', { x: X(u1).toFixed(1), y: (Y(v) - hpx - 6).toFixed(1), width: (X(u2) - X(u1)).toFixed(1), height: (hpx + 12).toFixed(1), fill: 'rgba(0,0,0,0)' }));
      klikbaar(g, o);
      gVorm.appendChild(g);
    });
    function staaf(x1, y1, x2, y2, o) {
      var g = svgA('g', { 'data-ond': o.id });
      lijn(g, x1, y1, x2, y2, { stroke: K.lijn, 'stroke-width': 7 });
      lijn(g, x1, y1, x2, y2, { stroke: K.hout, 'stroke-width': 4.6 });
      lijn(g, x1, y1, x2, y2, { stroke: 'rgba(0,0,0,0)', 'stroke-width': 22 });
      klikbaar(g, o);
      gVorm.appendChild(g);
    }
    // TS en TO: tot de kozijnlijn of tot de TS/TO waar ze op aansluiten (0.4); de vullingen per vak
    var segs = V.lijnen(poly, RN, m.gx, m.gy), vakL = V.vakken(poly, segs);
    k.onderdelen.filter(function (o) { return o.soort === 'Vulling' && o.vulling; }).forEach(function (o) {
      var u = Number(o.vx), v = Number(o.vy), i = V.vakBij(vakL, V.xVan(RN, isFinite(u) ? u : 0.5), V.yVan(RN, isFinite(v) ? v : 0.5));
      if (i >= 0) vakL[i].vulling = o;
    });
    // 1.2.5 (V11): de draaitekening onder de boog en onder een rooster in het glas (niet erdoorheen)
    var IR0 = { R: RN, vakken: vakL };
    function vulKader(vk, vi) {
      var r = vk.kader.slice();
      if (poly.length > 4) { var t1 = snijV(r[0] + 0.002)[0], t2 = snijV(r[2] - 0.002)[0]; if (Math.max(t1, t2) > r[1]) r[1] = Math.max(t1, t2); }
      k.onderdelen.forEach(function (o) {
        if (o.soort !== 'Ventilatierooster' || o.vx === undefined || o.vx === '' || (o.plek || 'glas') !== 'glas' || V.roosterVak(o, IR0) !== vi) return;
        var hm = heel(waarde(k, 'o.' + o.id + '.h')), hpx = hm !== null && ly ? Math.max(8, Math.min(30, hm / ly * DH * (1 - vTop))) : 12;
        r[1] += (hpx + 4) / DH;
      });
      return r[3] - r[1] > 0.05 ? r : vk.kader;
    }
    vakL.forEach(function (vk, vi) {
      if (!vk.vulling) return;
      var tk = V.vulTeken(vk.vulling.vulling, vulKader(vk, vi), vk.vulling.draait), g = svgA('g', { 'data-ond': vk.vulling.id, class: 'kz-vul' });
      tk.lijnen.forEach(function (l) { g.appendChild(svgA('polyline', { points: l.map(function (p) { return X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' '), fill: 'none', stroke: K.zacht, 'stroke-width': 1.1 })); });
      var tx = svgA('text', { x: X((vk.kader[0] + vk.kader[2]) / 2).toFixed(1), y: (Y(vk.kader[3]) - 6).toFixed(1), 'text-anchor': 'middle', 'font-size': 10.5, fill: K.zacht });
      tx.textContent = (X(vk.kader[2]) - X(vk.kader[0])) > 44 ? tk.tekst : '';
      g.appendChild(tx);
      klikbaar(g, vk.vulling);
      gVorm.appendChild(g);
    });
    // 0.7 wens 13: de roeden per vak, gelijk verdeeld (of op de ingevulde maat: de maat is leidend)
    var IR = { R: RN, vakken: vakL };
    V.roedenVan(k, IR).forEach(function (x) {
      if (x.vak < 0) return;
      var r = vakL[x.vak].kader, fx = [(r[0] - RN.x1) / (RN.x2 - RN.x1), (r[2] - RN.x1) / (RN.x2 - RN.x1)], fy = [(RN.yb - r[3]) / (RN.yb - RN.yt), (RN.yb - r[1]) / (RN.yb - RN.yt)];
      var B = vakMaat(k, 'x', fx[0], fx[1]), Hh = vakMaat(k, 'y', fy[0], fy[1]);
      function mm(s, n) { var l = []; for (var i = 1; i <= n; i++) l.push(heel(waarde(k, 'o.' + x.o.id + '.' + s + i))); return l; }
      var g = svgA('g', { 'data-ond': x.o.id, class: 'kz-roede' });
      V.roedeLijnen(r, V.roedePlekken(x.staand, mm('rs', x.staand), B), V.roedePlekken(x.liggend, mm('rl', x.liggend), Hh)).forEach(function (l) {
        lijn(g, X(l.x1), Y(l.y1), X(l.x2), Y(l.y2), { stroke: K.lijn, 'stroke-width': 3.2 });
        lijn(g, X(l.x1), Y(l.y1), X(l.x2), Y(l.y2), { stroke: K.hout, 'stroke-width': 1.6 });
        lijn(g, X(l.x1), Y(l.y1), X(l.x2), Y(l.y2), { stroke: 'rgba(0,0,0,0)', 'stroke-width': 16 });
      });
      klikbaar(g, x.o);
      gVorm.appendChild(g);
    });
    var roosterLaag = [];
    // 0.7 wens 14: een rooster met een vak: over de hele vakbreedte (of de ingevulde breedte), bovenin het vak, in het glas, op het kozijn of in de tussendorpel
    k.onderdelen.filter(function (o) { return o.soort === 'Ventilatierooster' && o.vx !== undefined && o.vx !== ''; }).forEach(function (o) {
      var vi = V.roosterVak(o, IR);
      if (vi < 0) return;
      var r = vakL[vi].kader, plek = o.plek || 'glas', hm = heel(waarde(k, 'o.' + o.id + '.h')), hpx = hm !== null && ly ? Math.max(8, Math.min(30, hm / ly * DH * (1 - vTop))) : 12;
      var bm = heel(waarde(k, 'o.' + o.id + '.b')), bv = vakMaat(k, 'x', (r[0] - RN.x1) / (RN.x2 - RN.x1), (r[2] - RN.x1) / (RN.x2 - RN.x1)), u1 = r[0], u2 = r[2];
      if (bm !== null && bv && bm < bv) { var mid = (r[0] + r[2]) / 2, half = (r[2] - r[0]) * bm / bv / 2; u1 = mid - half; u2 = mid + half; }
      // in de tussendorpel: de TO boven het vak, of anders de TO eronder (bv. een bovenlicht); op het kozijn: de bovendorpel van het vak
      var toBoven = segs.some(function (s) { return s.soort === 'TO' && Math.abs(s.y1 - r[1]) < 1e-6; }), toOnder = segs.some(function (s) { return s.soort === 'TO' && Math.abs(s.y1 - r[3]) < 1e-6; });
      var yd = plek === 'tussendorpel' && !toBoven && toOnder ? Y(r[3]) : Y(r[1]);
      if (plek === 'glas' && poly.length > 4) { var t1 = snijV(Math.max(r[0], u1) + 0.002)[0], t2 = snijV(Math.min(r[2], u2) - 0.002)[0]; if (Math.max(t1, t2) > r[1]) { r = [r[0], Math.max(t1, t2), r[2], r[3]]; yd = Y(r[1]); } }   // 1.2.2: in een boogvak onder de boog
      var y0 = plek === 'glas' ? Y(r[1]) + 2 : yd - hpx / 2, x1 = X(u1) + (plek === 'glas' ? 3 : 0), x2 = X(u2) - (plek === 'glas' ? 3 : 0);
      var g = svgA('g', { 'data-ond': o.id, class: 'kz-rooster' });
      g.appendChild(svgA('rect', { x: x1.toFixed(1), y: y0.toFixed(1), width: Math.max(4, x2 - x1).toFixed(1), height: hpx.toFixed(1), fill: K.hout }));
      g.appendChild(svgA('rect', { x: x1.toFixed(1), y: y0.toFixed(1), width: Math.max(4, x2 - x1).toFixed(1), height: hpx.toFixed(1), fill: 'url(#kzr' + nr + ')', stroke: K.lijn, 'stroke-width': plek === 'glas' ? 0.9 : 1.6 }));
      g.appendChild(svgA('rect', { x: x1.toFixed(1), y: (y0 - 6).toFixed(1), width: Math.max(4, x2 - x1).toFixed(1), height: (hpx + 12).toFixed(1), fill: 'rgba(0,0,0,0)' }));
      klikbaar(g, o);
      roosterLaag.push(g);
    });
    segs.forEach(function (s) { staaf(X(s.x1), Y(s.y1), X(s.x2), Y(s.y2), s.o); });
    roosterLaag.forEach(function (g) { gVorm.appendChild(g); });   // boven op de TS/TO (een rooster in de tussendorpel)
    if (boog && boogOmtrek) {   // 1.2.2 (wens 68): de boog is de omtrek; aantikken = de boog kiezen
      var bo2 = boogOmtrek.map(function (q) { return X(q[0]).toFixed(1) + ',' + Y(q[1]).toFixed(1); }).join(' '), gb2 = svgA('g', { 'data-ond': boog.id, class: 'kz-boog' });
      gb2.appendChild(svgA('polyline', { points: bo2, fill: 'none', stroke: K.hout, 'stroke-width': 4.6 }));
      gb2.appendChild(svgA('polyline', { points: bo2, fill: 'none', stroke: 'rgba(0,0,0,0)', 'stroke-width': 22 }));
      klikbaar(gb2, boog);
      gVorm.appendChild(gb2);
    }
    else if (boogIn) {   // de boog binnen de hoogte bij een vorm uit de tekening die geen rechthoek is: van het aanzetpunt op de stijlen tot de bovendorpel
      var hT = heel(waarde(k, 'h_links')) || heel(waarde(k, 'h_rechts')) || heel(waarde(k, 'bu_h_links')) || heel(waarde(k, 'bu_h_rechts'));
      var pa = heel(boog.positie), pwI = heel(waarde(k, 'o.' + boog.id + '.pijl')) || heel(waarde(k, 'o.' + boog.id + '.bu_pijl'));
      var fa = pa !== null && hT ? (boog.vanaf === 'boven' ? 1 - pa / hT : pa / hT) : pwI !== null && hT ? 1 - pwI / hT : boog.f || 0.7;
      fa = Math.max(0.2, Math.min(0.97, fa));
      var vA = vTO(fa), bp = [X(0), Y(vA)], bq = [X(1), Y(vA)], bh = Y(vA) - Y(snijV(0.5)[0]);
      var bpts = [bp].concat(V.boogPunten(bp, bq, [0, -1], bh, 36), [bq]).map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ');
      var gb = svgA('g', { 'data-ond': boog.id });
      gb.appendChild(svgA('polyline', { points: bpts, fill: 'none', stroke: K.lijn, 'stroke-width': 7 }));
      gb.appendChild(svgA('polyline', { points: bpts, fill: 'none', stroke: K.hout, 'stroke-width': 4.6 }));
      gb.appendChild(svgA('polyline', { points: bpts, fill: 'none', stroke: 'rgba(0,0,0,0)', 'stroke-width': 20 }));
      klikbaar(gb, boog);
      gVorm.appendChild(gb);
    }
    if (poly.length > 4) {   // 1.2.2 (wens 68): bij een boog, rond of veelhoek niets buiten de omtrek (diagonalen, draaitekening, roosters, TS/TO)
      var cp = svgA('clipPath', { id: 'kzc' + nr }); cp.appendChild(svgA('polygon', { points: punten(poly) })); defs.appendChild(cp);
      var gk = svgA('g', { class: 'kz-clip', 'clip-path': 'url(#kzc' + nr + ')' });
      while (gVorm.firstChild) gk.appendChild(gVorm.firstChild);
      gVorm.appendChild(gk);
    }
    if (INS) {   // 1.2.6 (wens 87): twee contouren: de buitenlijn (buiten sponning) en op INS px daarbinnen de binnenlijn (binnen sponning), met het kozijnhout ertussen
      var cpk = svgA('clipPath', { id: 'kzk' + nr }); cpk.appendChild(svgA('polygon', { points: punten(poly) })); defs.appendChild(cpk);
      var gkr = svgA('g', { class: 'kz-kader', 'clip-path': 'url(#kzk' + nr + ')', 'pointer-events': 'none' });
      gkr.appendChild(svgA('polygon', { points: punten(poly), fill: 'none', stroke: K.lijn, 'stroke-width': 2 * INS + 2.4, 'stroke-linejoin': 'miter' }));
      gkr.appendChild(svgA('polygon', { class: 'kz-binnenlijn', points: punten(poly), fill: 'none', stroke: K.hout, 'stroke-width': 2 * INS, 'stroke-linejoin': 'miter' }));
      gVorm.appendChild(gkr);
    }
    gVorm.appendChild(svgA('polygon', { class: 'kz-omtrek', points: punten(poly), fill: 'none', stroke: K.lijn, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
    if (!INS && (k.vorm === 'rechthoek' || !k.vorm) && !boog && poly.length === 4) gVorm.appendChild(svgA('rect', { x: X(0) + 5, y: Y(0) + 5, width: Math.max(1, DW - 10), height: Math.max(1, DH - 10), fill: 'none', stroke: K.lijn, 'stroke-width': 0.8, opacity: 0.55 }));

    // ---- de maatvakken: tikken om in te vullen
    function maatVak(key, cx, cy, rot, kl) {
      if (opt.alleenVorm) return;   // 1.0 wens 42: tab Vorm zonder maatvakjes (ook geen kruismaat-, roede- of roostermaat)
      if (opt.toonMaat && !opt.toonMaat(key)) return;   // 1.2.6: buiten Maatvoering (Extra's) alleen de eigen maten (rooster, roede), geen B/H midden
      var sk = window.Maten.opZijde(key, opt.zijde);   // 0.5: vanuit binnen staat de maat bewaard met 'vb.' ervoor (M is hier de marge)
      var w = waarde(k, key), leeg = !w, act = opt.bewerk === sk, nodig = opt.nodig ? !!opt.nodig[key] : true;
      if (LIG && !N86) rot = false;
      var bw = rot ? BD : BL, bh = rot ? BL : BD;
      if (WV) {   // 1.2: het werkvlak: leeg en nodig = geel met een streepje, de maat die aan de beurt is rood met witte letters
        var gw = svgA('g', { class: 'mvak wv' + (leeg ? ' leeg' : '') + (leeg && nodig ? ' nodig' : '') + (act ? ' bewerk' : '') + (opt.opMaat ? ' klikbaar' : '') + (rot ? ' staand' : ''), 'data-veld': sk });
        var tw = w ? Math.max(BL, w.length * 9.6 + 12) : BL;
        // 1.2.6 (wens 86): een hoogte (staande maatlijn) staat 90 graden gedraaid; tikken geeft het gewone cijferblok
        if (rot) gw.appendChild(svgA('rect', { x: (cx - 22).toFixed(1), y: (cy - Math.max(tw, 48) / 2).toFixed(1), width: 44, height: Math.max(tw, 48), fill: 'rgba(0,0,0,0)' }));
        else gw.appendChild(svgA('rect', { x: (cx - Math.max(tw, 48) / 2).toFixed(1), y: (cy - 22).toFixed(1), width: Math.max(tw, 48), height: 44, fill: 'rgba(0,0,0,0)' }));   // tikvlak 48 x 44
        gw.appendChild(svgA('rect', { class: 'mvak-r', x: (cx - (rot ? BD : tw) / 2).toFixed(1), y: (cy - (rot ? tw : BD) / 2).toFixed(1), width: (rot ? BD : tw).toFixed(1), height: (rot ? tw : BD).toFixed(1), rx: 7, fill: act ? K.actief : leeg && nodig ? K.leeg : K.vlak, stroke: act ? K.actief : leeg && nodig ? K.leegRand : kl, 'stroke-width': act ? 2.4 : 1.5, 'stroke-dasharray': leeg && !nodig && !act ? '3 2' : null }));
        var tt = svgA('text', { class: 'mvak-t', x: cx.toFixed(1), y: (cy + 0.5).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 15, 'font-weight': 800, fill: act ? K.actiefTekst : leeg ? (nodig ? K.leegTekst : K.tekstZacht) : K.lijn, transform: rot ? 'rotate(-90 ' + cx.toFixed(1) + ' ' + (cy + 0.5).toFixed(1) + ')' : null });
        tt.textContent = leeg ? '–' : w;
        gw.appendChild(tt);
        if (opt.opMaat) {
          var u2 = maatUitleg(k, key);
          gw.setAttribute('role', 'button');
          gw.setAttribute('aria-label', (u2.set ? SETNAAM[u2.set] + ', ' : '') + u2.tekst + ': ' + (w ? w + ' mm' : 'leeg'));
          gw.addEventListener('click', function () { opt.opMaat(key); });
        }
        gVak.appendChild(gw);
        return;
      }
      var g = svgA('g', { class: 'mvak' + (leeg ? ' leeg' : '') + (act ? ' bewerk' : '') + (opt.opMaat ? ' klikbaar' : '') + (TEL ? ' tel' : ''), 'data-veld': sk });
      g.appendChild(svgA('rect', { x: (cx - (rot ? 22 : 24)).toFixed(1), y: (cy - (rot ? 24 : 22)).toFixed(1), width: rot ? 44 : 48, height: rot ? 48 : 44, fill: 'rgba(0,0,0,0)' }));   // tikvlak 44 x 48
      g.appendChild(svgA('rect', { class: 'mvak-r', x: (cx - bw / 2).toFixed(1), y: (cy - bh / 2).toFixed(1), width: bw, height: bh, rx: 4, fill: leeg && nodig ? K.leeg : K.vlak, stroke: kl, 'stroke-width': act ? 2.8 : 1.2, 'stroke-dasharray': leeg && !nodig ? '3 2' : null }));
      var t = svgA('text', { class: 'mvak-t', x: cx.toFixed(1), y: (cy + (rot ? 0 : 0.5)).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': TEL ? (leeg ? 16 : 17) : leeg ? 11 : w.length > 4 ? 12.5 : 14, 'font-weight': leeg ? 400 : 700, fill: leeg ? K.leegTekst : K.lijn, transform: rot ? 'rotate(-90 ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')' : null });
      t.textContent = leeg ? 'mm' : w;
      g.appendChild(t);
      if (opt.opMaat) {
        var u = maatUitleg(k, key);
        g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
        g.setAttribute('aria-label', (u.set ? SETNAAM[u.set] + ', ' : '') + u.tekst + ': ' + (w ? w + ' mm' : 'leeg'));
        g.addEventListener('click', function () { opt.opMaat(key); });
        g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); opt.opMaat(key); } });
      }
      gVak.appendChild(g);
    }
    /** Middens van de maatvakken langs de as, zonder overlap (om en om in twee rijen als de vakken te kort zijn). */
    function spreid(c, rij, lo, hi, z) {
      var pos = c.slice(), rijen = {};
      c.forEach(function (x, i) { (rijen[rij[i]] = rijen[rij[i]] || []).push(i); });
      Object.keys(rijen).forEach(function (r) {
        var ix = rijen[r], gap = langs(z) + 6, j;
        for (j = 1; j < ix.length; j++) if (pos[ix[j]] < pos[ix[j - 1]] + gap) pos[ix[j]] = pos[ix[j - 1]] + gap;
        if (ix.length && pos[ix[ix.length - 1]] > hi) pos[ix[ix.length - 1]] = hi;
        for (j = ix.length - 2; j >= 0; j--) if (pos[ix[j]] > pos[ix[j + 1]] - gap) pos[ix[j]] = pos[ix[j + 1]] - gap;
        if (ix.length && pos[ix[0]] < lo) { pos[ix[0]] = lo; for (j = 1; j < ix.length; j++) if (pos[ix[j]] < pos[ix[j - 1]] + gap) pos[ix[j]] = pos[ix[j - 1]] + gap; }
      });
      return pos;
    }
    function maatLaag(z, l, start) {
      var kl = K[l.set], hor = z === 'boven' || z === 'onder', uit = z === 'boven' || z === 'links' ? -1 : 1, d = WV ? start + (hor || N86 ? BD / 2 + 4 : BL / 2 + 4) : start + 8;   // 1.2: in het werkvlak staat het vakje op zijn maatlijn
      // de grenzen: plek op de as (px) en het punt op de vorm waar de hulplijn begint
      var mv = l.van === 'midden' ? snijV(0.5) : null;   // 1.2.6 (wens 86): hoogte midden op de hartlijn (bij een boog tot de aanzet, rond: de hele hoogte)
      var ib = INS && l.set === 'bi' ? INS : 0;   // 1.2.6 (wens 87): binnen sponning: de hulplijnen en de maat tot de binnenlijn; buiten sponning tot de buitenlijn
      var gr = l.gr.map(function (g) {
        var r = maatGrens(g);
        if (ib) {
          if (hor) { r.vorm += z === 'boven' ? ib : -ib; if (g.tok === 'L') r.as += ib; if (g.tok === 'R') r.as -= ib; }
          else { r.vorm += z === 'links' ? ib : -ib; if (g.tok === 'O') r.as -= ib; if (g.tok === 'B') r.as += ib; }
        }
        return r;
      });
      function maatGrens(g) {
        if (hor) { var u = g.f, vv = snijV(cl(u)); return { as: X(u), vorm: z === 'boven' ? Y(vv[0]) : Y(vv[1]) }; }
        var zz = l.van === 'links' || l.van === 'rechts' ? l.van : z;   // 1.2.6 (wens 86): de hoogte links of rechts aan de totaalkant: de hoogte van die zijde
        var v = mv ? (g.tok === 'O' ? mv[1] : k.vorm === 'rond' ? mv[0] : Math.max(mv[0], vTop)) : g.tok === 'O' ? (zz === 'links' ? vBL : vBR) : g.tok === 'B' ? (zz === 'links' ? vTopL : vTopR) : vTO(g.f), uu = snijU(cl(v));
        return { as: Y(v), vorm: z === 'links' ? X(uu[0]) : X(uu[1]) };
      }
      var keys = l.keys.slice();
      if (l.pijl) { gr.push({ as: Y(vApex), vorm: X(0.5), top: true }); keys.push(l.pijl); }
      var ln = hor ? (z === 'boven' ? oy - d : oy + DH + d) : (z === 'links' ? ox - d : ox + DW + d);
      var dun = { stroke: kl, 'stroke-width': 0.8, opacity: 0.6 };
      gr.forEach(function (g) {
        var a = g.vorm + uit * 3, b = ln + uit * 3;
        if (g.top) a = g.vorm + 3;   // hulplijn van de top van de boog naar rechts
        if (hor) lijn(gMaat, g.as, a, g.as, b, dun); else lijn(gMaat, a, g.as, b, g.as, dun);
        if (hor) lijn(gMaat, g.as - 4, ln + 4, g.as + 4, ln - 4, { stroke: kl, 'stroke-width': 1.6 });
        else lijn(gMaat, ln - 4, g.as + 4, ln + 4, g.as - 4, { stroke: kl, 'stroke-width': 1.6 });
      });
      var asx = gr.map(function (g) { return g.as; }), mn = Math.min.apply(null, asx), mx = Math.max.apply(null, asx);
      if (hor) lijn(gMaat, mn, ln, mx, ln, { stroke: kl, 'stroke-width': 1 }); else lijn(gMaat, ln, mn, ln, mx, { stroke: kl, 'stroke-width': 1 });
      if (l.letter) {   // 1.2.6 (wens 86): het vaste lettertje bij een totaalmaat (B/M/O, L/M/R): voor het begin van de maatlijn
        var lt = svgA('text', { class: 'kz-mletter', x: (hor ? mn - 9 : ln).toFixed(1), y: (hor ? ln : mn - 9).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 11, 'font-weight': 800, fill: kl, 'pointer-events': 'none' });
        lt.textContent = l.letter;
        gMaat.appendChild(lt);
      }
      var c = [], rij = [];
      for (var i = 0; i + 1 < gr.length; i++) { c.push((gr[i].as + gr[i + 1].as) / 2); rij.push(l.rijen > 1 ? i % 2 : 0); }
      var volg = c.map(function (x, i) { return i; }).sort(function (a, b) { return c[a] - c[b]; });
      var cs = volg.map(function (i) { return c[i]; }), rs = volg.map(function (i) { return rij[i]; });
      var lo = mn + langs(z) / 2 + 2, hi = mx - langs(z) / 2 - 2;   // de vakken binnen de maatlijn houden (niet over de hulplijnen van de buitenste maat)
      if (lo > hi) { lo = (mn + mx) / 2; hi = lo; }
      var ps = spreid(cs, rs, lo, hi, z), pos = [];
      volg.forEach(function (i, j) { pos[i] = ps[j]; });
      keys.forEach(function (key, i) {
        var dw = WV ? d + rij[i] * (hor || N86 ? BD + 4 : BL + 4) : d + 4 + BD / 2 + rij[i] * (TEL ? 48 : 30), mid = hor ? (z === 'boven' ? oy - dw : oy + DH + dw) : (z === 'links' ? ox - dw : ox + DW + dw);
        if (Math.abs(pos[i] - c[i]) > 2 || rij[i]) {   // aanwijslijntje van het vak naar zijn maat
          var rand = mid - uit * (WV && !hor && !N86 ? BL : BD) / 2;
          if (hor) lijn(gMaat, pos[i], rand, c[i], ln, { stroke: kl, 'stroke-width': 0.8 }); else lijn(gMaat, rand, pos[i], ln, c[i], { stroke: kl, 'stroke-width': 0.8 });
        }
        if (hor) maatVak(key, pos[i], mid, false, kl); else maatVak(key, mid, pos[i], true, kl);
      });
    }
    e._kz = { ruimte: { boven: dikte('boven'), onder: dikte('onder'), links: dikte('links'), rechts: dikte('rechts') }, X0: ox, Y0: oy, DW: DW, DH: DH, RN: RN, poly: poly, gx: m.gx, gy: m.gy, segs: segs, vakken: vakL, nep: nep, aanz: aanz, k: k, pk: [0, pkTop, 1, 1] };   // voor vrij tekenen (wens 12), Stretch (15), kruismaat (20)
    ZIJDEN.forEach(function (z) {
      var start = G;
      L[z].forEach(function (l) { if (!opt.maatRuimte) maatLaag(z, l, start); start += bandVan(z, l.rijen > 1); });
    });

    // ---- 0.5 wens 15: de hoogte van elke sprong in de omtrek (na Stretch deel), naast de sprong in de lege hoek
    var spr = m.sprong || {}, segId = {};
    segs.forEach(function (s) { segId[s.id] = s; });
    ZIJDEN.forEach(function (z) {
      (opt.maatRuimte ? [] : spr[z] || []).forEach(function (tok) {   // 1.2.2 (wens 69): Vorm en Extra's: alleen de ruimte, geen maten
        var s = segId[tok];
        if (!s) return;
        var hor = z === 'onder' || z === 'boven', e1, e2, a, b, uit;
        if (hor) {
          var x0 = s.x1, l1 = snijV(cl(x0 - 0.004)), r1 = snijV(cl(x0 + 0.004)), ii = z === 'onder' ? 1 : 0;
          a = l1[ii]; b = r1[ii];
          var leegLinks = z === 'onder' ? a < b : a > b;   // aan die kant van de TS is de rand verschoven: daar is ruimte voor de maat
          uit = leegLinks ? -1 : 1;
          sets.forEach(function (set, si) {
            var xl = X(x0) + uit * (12 + si * 34);
            lijn(gMaat, xl, Y(a), xl, Y(b), { stroke: K[set], 'stroke-width': 1 });
            lijn(gMaat, xl - 4, Y(a) + 4, xl + 4, Y(a) - 4, { stroke: K[set], 'stroke-width': 1.6 }); lijn(gMaat, xl - 4, Y(b) + 4, xl + 4, Y(b) - 4, { stroke: K[set], 'stroke-width': 1.6 });
            maatVak('s.' + set + '.' + z + '.' + tok, xl + uit * (BD / 2 + 2), (Y(a) + Y(b)) / 2, true, K[set]);
          });
        } else {
          var y0 = s.y1, o1 = snijU(cl(y0 - 0.004)), u1 = snijU(cl(y0 + 0.004)), jj = z === 'links' ? 0 : 1;
          a = o1[jj]; b = u1[jj];
          var leegBoven = z === 'links' ? a > b : a < b;
          uit = leegBoven ? -1 : 1;
          sets.forEach(function (set, si) {
            var yl = Y(y0) + uit * (12 + si * 34);
            lijn(gMaat, X(a), yl, X(b), yl, { stroke: K[set], 'stroke-width': 1 });
            lijn(gMaat, X(a) - 4, yl + 4, X(a) + 4, yl - 4, { stroke: K[set], 'stroke-width': 1.6 }); lijn(gMaat, X(b) - 4, yl + 4, X(b) + 4, yl - 4, { stroke: K[set], 'stroke-width': 1.6 });
            maatVak('s.' + set + '.' + z + '.' + tok, (X(a) + X(b)) / 2, yl + uit * (BD / 2 + 2), false, K[set]);
          });
        }
      });
    });

    // ---- 0.8 wens 26: de middenmaten op een dunne hartlijn door het kozijn: breedte midden (liggend) en hoogte midden (staand), per set,
    //      met het maatvakje in het grootste stuk tussen de TS-en / TO's, niet op een TO, TS of de naam van een vulling
    (function () {
      if (N86) return;   // 1.2.6 (wens 86): in het werkvlak staan de middenmaten op een maatlijn aan de totaalkant, niet in het kozijn
      function vrij(l, w, marge) { return l.every(function (y) { return Math.abs(y - w) > marge; }); }
      var TO = segs.filter(function (s) { return s.soort === 'TO'; }), TS = segs.filter(function (s) { return s.soort === 'TS'; });
      var labY = vakL.filter(function (vk) { return vk.vulling; }).map(function (vk) { return Y(vk.kader[3]) - 9; });
      var hBoven = k.vorm === 'rond' ? 0 : vTop;   // een boog bovenop: de hoogte midden tot de aanzet, zoals links en rechts (VRAGEN); rond: over de hele hoogte
      function tick(x, y) { lijn(gMaat, x - 4, y + 4, x + 4, y - 4, { stroke: 'currentColor', 'stroke-width': 1.4 }); }
      sets.forEach(function (set, si) {
        var kl = K[set], keys = window.Maten.middenSleutels(set), i, j;   // (M is hier de marge)
        // breedte midden: een liggende hartlijn
        var basis = (hBoven + 1) / 2, kand = [0, 0.1, -0.1, 0.18, -0.18, 0.26, -0.26], v = null, toY = TO.map(function (s) { return Y(s.y1); });
        for (i = 0; i < kand.length && v === null; i++) {
          var vv = basis + kand[i] + si * 34 / DH;
          if (vv <= hBoven + 0.03 || vv >= 0.97) continue;
          if (vrij(toY, Y(vv), BD / 2 + 6) && vrij(labY, Y(vv), BD / 2 + 2)) v = vv;
        }
        if (v === null) v = Math.min(0.9, basis + si * 34 / DH);
        var uu = snijU(cl(v)), xa = X(uu[0]), xb = X(uu[1]), py = Y(v);
        var gh = svgA('g', { class: 'hartlijn', color: kl });
        gMaat.appendChild(gh);
        // 1.2.3 (T9, wens 76): geen gestippeld plus-kruis door het kozijn; de hartlijn alleen als hulplijn bij de maat die nu ingevuld wordt
        if (opt.bewerk && opt.bewerk === window.Maten.opZijde(keys[0], opt.zijde)) {
          lijn(gh, xa + 3, py, xb - 3, py, { stroke: kl, 'stroke-width': 0.9, 'stroke-dasharray': '7 3 1.5 3' });
          lijn(gh, xa + 3 - 4, py + 4, xa + 3 + 4, py - 4, { stroke: kl, 'stroke-width': 1.4 }); lijn(gh, xb - 3 - 4, py + 4, xb - 3 + 4, py - 4, { stroke: kl, 'stroke-width': 1.4 });
        }
        var xs = [xa, xb].concat(TS.filter(function (s) { return Math.min(s.y1, s.y2) < v && Math.max(s.y1, s.y2) > v; }).map(function (s) { return X(s.x1); })).sort(function (a, b) { return a - b; }), best = [xa, xb], bl = -1;
        for (j = 0; j + 1 < xs.length; j++) if (xs[j + 1] - xs[j] > bl) { bl = xs[j + 1] - xs[j]; best = [xs[j], xs[j + 1]]; }
        maatVak(keys[0], (best[0] + best[1]) / 2, py, false, kl);
        // hoogte midden: een staande hartlijn
        var ub = 0.5, kandU = [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24], u = null, tsX = TS.map(function (s) { return X(s.x1); });
        for (i = 0; i < kandU.length && u === null; i++) {
          var cu = ub + kandU[i] + si * 34 / DW;
          if (cu <= 0.04 || cu >= 0.96) continue;
          if (vrij(tsX, X(cu), BD / 2 + 6)) u = cu;
        }
        if (u === null) u = Math.min(0.9, ub + si * 34 / DW);
        var vv2 = snijV(cl(u)), ya = Y(Math.max(vv2[0], k.vorm === 'rond' ? vv2[0] : hBoven)), yb = Y(vv2[1]), px = X(u);
        if (opt.bewerk && opt.bewerk === window.Maten.opZijde(keys[1], opt.zijde)) {   // 1.2.3 (T9)
          lijn(gh, px, ya + 3, px, yb - 3, { stroke: kl, 'stroke-width': 0.9, 'stroke-dasharray': '7 3 1.5 3' });
          lijn(gh, px - 4, ya + 3 + 4, px + 4, ya + 3 - 4, { stroke: kl, 'stroke-width': 1.4 }); lijn(gh, px - 4, yb - 3 + 4, px + 4, yb - 3 - 4, { stroke: kl, 'stroke-width': 1.4 });
        }
        var ys = [ya, yb].concat(TO.filter(function (s) { return Math.min(s.x1, s.x2) < u && Math.max(s.x1, s.x2) > u; }).map(function (s) { return Y(s.y1); }), [py]).sort(function (a, b) { return a - b; }), bv = [ya, yb], bvl = -1;
        for (j = 0; j + 1 < ys.length; j++) if (ys[j + 1] - ys[j] > bvl) { bvl = ys[j + 1] - ys[j]; bv = [ys[j], ys[j + 1]]; }
        var cy = (bv[0] + bv[1]) / 2;
        if (!vrij(labY, cy, BL / 2)) cy = Math.max(bv[0] + BL / 2 + 2, cy - BL / 2 - 4);
        // 1.2.3 (T15): het vakje Hoogte midden niet over het vakje Breedte midden (dwars en bij een schuine bovenkant)
        var bmx = (best[0] + best[1]) / 2, hvW = LIG ? BL : BD, hvH = LIG ? BD : BL, ox2 = (BL + hvW) / 2 + 4, oy2 = (BD + hvH) / 2 + 4;
        if (Math.abs(px - bmx) < ox2 && Math.abs(cy - py) < oy2) { var cOnder = py + oy2, cBoven = py - oy2; cy = cOnder + hvH / 2 <= bv[1] ? cOnder : cBoven - hvH / 2 >= bv[0] ? cBoven : cOnder; }
        maatVak(keys[1], px, cy, true, kl);
      });
    })();
    // ---- 1.2.6 (wens 90): Kruismaat aan (werkvlak): alleen de kruisen, in de kleur van de sponning; het hele kozijn met D1 en D2 rechts naast het kozijn, elk vak met D1 en D2 in het vak
    var KM = opt.kruisModus;
    if (KM) {
      var kk = KM.set === 'bu' ? K.bu : K.bi, ins = KM.set === 'bu' ? 0 : INS;   // binnenwerks: tussen de binnenlijn (de sponning), buitenwerks: tussen de buitenlijn
      var gx = svgA('g', { class: 'kz-kruis kz-kruismodus', 'data-set': KM.set });
      var q1 = [X(0) + ins, Y(vBL) - ins], q2 = [X(1) - ins, Y(vTopR) + ins], q3 = [X(0) + ins, Y(vTopL) + ins], q4 = [X(1) - ins, Y(vBR) - ins];
      lijn(gx, q1[0], q1[1], q2[0], q2[1], { stroke: kk, 'stroke-width': 2, class: 'kz-kruislijn heel' });
      lijn(gx, q3[0], q3[1], q4[0], q4[1], { stroke: kk, 'stroke-width': 2, class: 'kz-kruislijn heel' });
      // D1 eindigt rechtsboven, D2 rechtsonder: daar het vakje, rechts naast het kozijn, met een lijntje naar de hoek en de naam erbij
      var fx = X(1) + 12 + BL / 2, f1 = Y(vTopR) + 14 + BD / 2, f2 = Y(vBR) - 14 - BD / 2;
      if (f2 - f1 < BD + 4) { var fm = (f1 + f2) / 2; f1 = fm - BD / 2 - 2; f2 = fm + BD / 2 + 2; }
      lijn(gx, q2[0], q2[1], fx - BL / 2, f1, { stroke: kk, 'stroke-width': 1, 'stroke-dasharray': '3 3' });
      lijn(gx, q4[0], q4[1], fx - BL / 2, f2, { stroke: kk, 'stroke-width': 1, 'stroke-dasharray': '3 3' });
      gVorm.appendChild(gx);
      [['D1', f1 - BD / 2 - 3], ['D2', f2 + BD / 2 + 11]].forEach(function (t) { var tx = svgA('text', { class: 'kz-mletter', x: fx.toFixed(1), y: t[1].toFixed(1), 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: kk }); tx.textContent = t[0]; gMaat.appendChild(tx); });
      maatVak(KM.heel[0], fx, f1, false, kk);
      maatVak(KM.heel[1], fx, f2, false, kk);
      var kmBezet = [[fx, f1], [fx, f2]];   // de middens van de geplaatste vakjes
      vakL.forEach(function (vk) {
        var keys = KM.vak ? KM.vak(vk.kader, RN) : null; if (!keys) return;
        var r = vk.kader, a = 4, x0 = X(r[0]) + a, x1 = X(r[2]) - a, y0 = Y(r[1]) + a, y1 = Y(r[3]) - a, w = x1 - x0, h = y1 - y0;
        var gv = svgA('g', { class: 'kz-kruis kz-kruisvak' });
        lijn(gv, x0, y1, x1, y0, { stroke: kk, 'stroke-width': 1.6, class: 'kz-kruislijn' });
        lijn(gv, x0, y0, x1, y1, { stroke: kk, 'stroke-width': 1.6, class: 'kz-kruislijn' });
        gVorm.appendChild(gv);
        // de twee vakjes in het vak, elk op zijn eigen diagonaal: onder elkaar (links) of naast elkaar (onder), waar het meeste ruimte is
        var ruimV = 0.5 * h - (BD + 4), ruimH = 0.5 * w - (BL + 4);
        // 1.2.6 (wens 90): elk vakje op zijn eigen diagonaal, op de eerste plek waar het geen ander vakje raakt (ook bij een smal vak naast D1/D2 van het hele kozijn)
        var t0 = ruimV >= ruimH ? [0.25, 0.25] : [0.25, 0.75], ts = [0.5, 0.35, 0.65, 0.2, 0.8, 0.42, 0.58, 0.12, 0.88];
        [0, 1].forEach(function (d) {
          var p = [t0[d]].concat(ts).map(function (t) { return [x0 + t * w, d === 0 ? y1 - t * h : y0 + t * h]; });
          var vrijK = function (c) { return c[0] >= BL / 2 + 2 && c[0] <= W - BL / 2 - 2 && c[1] >= BD / 2 + 2 && c[1] <= H - BD / 2 - 2 && !kmBezet.some(function (b) { return Math.abs(c[0] - b[0]) < BL + 2 && Math.abs(c[1] - b[1]) < BD + 2; }); };
          var q = p.filter(vrijK)[0];
          if (!q) {   // een klein vak: het vakje ernaast (eerst erboven/eronder, dan naar binnen), met een lijntje naar zijn diagonaal
            var rk = [[0, -1], [0, 1], [-1, 0], [-1, -1], [-1, 1], [1, 0], [1, -1], [1, 1]], c0 = p[0];
            for (var ri = 1; ri <= 5 && !q; ri++) q = rk.map(function (o) { return [c0[0] + o[0] * ri * (BL + 4), c0[1] + o[1] * ri * (BD + 4)]; }).filter(vrijK)[0];
            q = q || p[0];
            lijn(gv, c0[0], c0[1], q[0], q[1], { stroke: kk, 'stroke-width': 1, 'stroke-dasharray': '3 3' });
          }
          kmBezet.push(q); maatVak(keys[d], q[0], q[1], false, kk);
        });
      });
      e._kz.kruisModus = KM.set;
      return e;
    }
    // ---- 0.5 wens 20: de kruismaten (twee diagonalen met elk een maatvak), per vak of over het hele kozijn; 1.2.6 (wens 90): in de kleur van de sponning (binnenwerks blauw, buitenwerks paars)
    k.onderdelen.filter(function (o) { return o.soort === 'Kruismaat'; }).forEach(function (o) {
      var heelK = !(o.vx !== undefined && o.vx !== '' && isFinite(Number(o.vx))), r;
      // 1.2.6 (wens 85): een kruismaat die er alleen is voor de vakmaten (D1 en D2 leeg) staat niet in de gewone maatvoering: die blijft zoals hij was
      if (!heelK && !waarde(k, 'o.' + o.id + '.d1') && !waarde(k, 'o.' + o.id + '.d2') && window.Maten.VAKMATEN.some(function (x) { return waarde(k, 'o.' + o.id + '.' + x); })) return;
      if (heelK) r = [0, Math.min(vTopL, vTopR), 1, Math.max(vBL, vBR)];
      else { var vi = V.vakBij(vakL, V.xVan(RN, Number(o.vx)), V.yVan(RN, Number(o.vy))); if (vi < 0) return; r = vakL[vi].kader; }
      var p1 = [X(r[0]), Y(r[3])], p2 = [X(r[2]), Y(r[1])], p3 = [X(r[0]), Y(r[1])], p4 = [X(r[2]), Y(r[3])];
      var gk = svgA('g', { 'data-ond': o.id, class: 'kz-kruis' });
      [[p1, p2], [p3, p4]].forEach(function (d) {
        lijn(gk, d[0][0], d[0][1], d[1][0], d[1][1], { stroke: (o.werk === 'buiten' ? K.bu : K.bi), 'stroke-width': 2 });
        lijn(gk, d[0][0], d[0][1], d[1][0], d[1][1], { stroke: 'rgba(0,0,0,0)', 'stroke-width': 16 });
      });
      klikbaar(gk, o);
      gVorm.appendChild(gk);
      var t1 = 0.28, t2 = 0.28;
      maatVak('o.' + o.id + '.d1', p1[0] + (p2[0] - p1[0]) * t1, p1[1] + (p2[1] - p1[1]) * t1, false, (o.werk === 'buiten' ? K.bu : K.bi));
      maatVak('o.' + o.id + '.d2', p3[0] + (p4[0] - p3[0]) * t2, p3[1] + (p4[1] - p3[1]) * t2, false, (o.werk === 'buiten' ? K.bu : K.bi));
    });
    return e;
  }
  /** De tekening; passen alle ringen niet (beide sets op een smalle telefoon), dan per set een tekening onder elkaar. */
  function tekeningVak(k, opt) {
    var t = kozijnTekening(k, opt);
    if (t) return el('div', { class: 'kz-tek-vak' }, t);
    if (!opt.sets.length) { var o0 = {}, y; for (y in opt) if (opt.hasOwnProperty(y)) o0[y] = opt[y]; o0.altijd = true; return el('div', { class: 'kz-tek-vak' }, kozijnTekening(k, o0)); }   // 1.0 wens 42: tab Vorm, zonder maten
    return el('div', { class: 'kz-tek-vak' }, opt.sets.map(function (s) {
      var o = {}, x;
      for (x in opt) if (opt.hasOwnProperty(x)) o[x] = opt[x];
      o.sets = [s]; o.altijd = true;
      return el('div', { class: 'kz-tek-deel' }, el('div', { class: 'kz-tek-kop ' + s }, SETNAAM[s]), kozijnTekening(k, o));
    }));
  }
  var SETKEUZE = 'inmeten-sets';
  function smal() { return (document.documentElement.clientWidth || window.innerWidth) <= 760; }
  function setKeuze() {
    if (S.setKeuze) return S.setKeuze;
    var t = null;
    try { t = localStorage.getItem(SETKEUZE); } catch (e) { }
    S.setKeuze = 'bi';   // 0.8 wens 26: het blad opent altijd op Binnen sponning (de keuze Buiten sponning / Beide blijft, tot een ander kozijn of scherm)
    return S.setKeuze;
  }
  function huidigeSets() { var t = setKeuze(); return t === 'beide' ? ['bi', 'bu'] : [t]; }
  /** De breedte voor de tekening (px), uit de breedte van het scherm en de vaste marges van de pagina. */
  function tekBreedte() {
    var vw = document.documentElement.clientWidth || window.innerWidth;
    if (vw <= 760) return vw - 32;   // 1.1: de echte breedte van het vak (de pagina heeft marges)
    var inh = Math.min(vw, 1400) - 64 - 30;
    return Math.max(300, Math.min(760, inh - 340 - 20));
  }
  function setLegenda(sets) {
    return el('div', { class: 'set-legenda' }, sets.map(function (s) { return el('span', { class: 'leg ' + s }, el('i'), SETNAAM[s]); }));
  }
  function controleVak(k) {
    var r = k.reken, f = function (x) { return x === '' ? '–' : getal(x); };
    function rij(naam, sl, grens) {
      return el('tr', null, el('th', null, naam), MSETS.map(function (s) { var x = r.sets[s][sl]; return el('td', { class: grens && x !== '' && x > grens ? 'let-op' : '' }, f(x)); }));
    }
    var scheef = r.diagVerschil !== '' && r.diagVerschil > 10;
    return el('div', { class: 'controle' },
      el('table', null, el('thead', null, el('tr', null, el('th', null, 'Controle (mm)'), el('th', { class: 'bi' }, 'Binnen sp.'), el('th', { class: 'bu' }, 'Buiten sp.'))),
        el('tbody', null, rij('Kleinste breedte', 'kleinsteB'), rij('Kleinste hoogte', 'kleinsteH'), rij('Verschil links - rechts', 'verschilLR', 10), rij('Verschil boven - onder', 'verschilBO', 10),
          rij('Breedtes: grootste verschil (3)', 'verschilB3', 10), rij('Hoogtes: grootste verschil (3)', 'verschilH3', 10))),
      el('div', { class: scheef ? 'let-op' : '' }, 'Verschil diagonalen ', el('b', null, r.diagVerschil === '' ? '–' : getal(r.diagVerschil) + ' mm'), scheef ? ' (scheef?)' : ''),
      r.ketting.map(function (t) { return el('div', { class: 'let-op' }, 'Telt niet op: ' + t); }),
      kruisRegels(k).map(function (t) { return el('div', { class: 'kruis-regel' + (t.let ? ' let-op' : '') }, t.tekst); }),
      k.maten.los.length ? el('div', { class: 'los' }, el('b', null, 'Losse maten'), ' (bewaard, tellen niet mee; het onderdeel of vak is er niet meer): ',
        k.maten.los.map(function (s) { var d = dynDef(s); return (d ? d.label : s) + ' ' + waarde(k, s); }).join(' · ')) : null);
  }
  /** 0.5 wens 20: de breedte (as 'x') of hoogte ('y') tussen twee grenzen (plek f) uit de maten binnen sponning: een hoofdmaat of de som van kettingmaten. */
  function vakMaat(k, as, a, b) {
    var m = k.maten || matenVan(k), gr = as === 'x' ? m.gx : m.gy, i = -1, j = -1;
    gr.forEach(function (g, n) { if (Math.abs(g.f - a) < 0.002) i = n; if (Math.abs(g.f - b) < 0.002) j = n; });
    if (i < 0 || j < 0 || j <= i) return null;
    var zs = as === 'x' ? ['onder', 'boven'] : ['links', 'rechts'], z, v;
    if (i === 0 && j === gr.length - 1) { for (z = 0; z < 2; z++) { v = heel(waarde(k, totaalSleutel('bi', zs[z]))); if (v) return v; } return null; }
    for (z = 0; z < 2; z++) {
      var zg = m.zg[zs[z]], toks = zg.map(function (g) { return g.tok; }), ti = toks.indexOf(gr[i].tok), tj = toks.indexOf(gr[j].tok);
      if (ti < 0 || tj <= ti) continue;
      var ks = kettingSleutels('bi', zs[z], zg).slice(ti, tj), som = 0, ok = ks.length > 0;
      ks.forEach(function (s) { var x = heel(waarde(k, s)); if (x === null) ok = false; else som += x; });
      if (ok) return som;
    }
    return null;
  }
  /** De controle bij de kruismaten: het verschil D1 - D2 ("6 mm uit haaks") en de diagonaal berekend uit breedte en hoogte. Alleen tonen, niets afkeuren. */
  function kruisRegels(k) {
    var I = null, r = [];
    k.onderdelen.filter(function (o) { return o.soort === 'Kruismaat'; }).forEach(function (o) {
      I = I || V.indeling(k);
      var km = V.kruismaten(k, I).filter(function (x) { return x.o.id === o.id; })[0], d1 = heel(waarde(k, 'o.' + o.id + '.d1')), d2 = heel(waarde(k, 'o.' + o.id + '.d2')), B = null, H = null;
      if (km && km.vak >= 0) {
        var vk = I.vakken[km.vak].kader, R = I.R;
        var fx = [(vk[0] - R.x1) / (R.x2 - R.x1), (vk[2] - R.x1) / (R.x2 - R.x1)], fy = [(R.yb - vk[3]) / (R.yb - R.yt), (R.yb - vk[1]) / (R.yb - R.yt)];
        B = vakMaat(k, 'x', fx[0], fx[1]); H = vakMaat(k, 'y', fy[0], fy[1]);
      } else { B = vakMaat(k, 'x', 0, 1); H = vakMaat(k, 'y', 0, 1); }
      var ber = B && H ? Math.round(Math.hypot(B, H)) : null, t = 'Kruismaat ' + kruisNaam(k, o) + ': ';
      t += d1 && d2 ? 'D1 ' + getal(d1) + ', D2 ' + getal(d2) + ' · ' + (d1 === d2 ? 'haaks' : getal(Math.abs(d1 - d2)) + ' mm uit haaks') : 'D1 ' + (d1 ? getal(d1) : '–') + ', D2 ' + (d2 ? getal(d2) : '–');
      if (ber) t += ' · berekend uit b ' + getal(B) + ' x h ' + getal(H) + ' (binnen sponning): ' + getal(ber) + ' mm';
      r.push({ tekst: t, let: !!(d1 && d2 && Math.abs(d1 - d2) > 10) });
    });
    return r;
  }
  /** De losse maten naast de tekening: breedte en hoogte midden, de diagonalen, de roosters. */
  function chipSleutels(k) {
    var r = [['diag_1', 'Diag 1 ⟋'], ['diag_2', 'Diag 2 ⟍']];   // 0.8 wens 26: B midden en H midden staan nu in de tekening
    k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog' && o.boogsoort === 'in'; }).forEach(function (o) { r.push(['o.' + o.id + '.pijl', 'Boog pijl binnen'], ['o.' + o.id + '.bu_pijl', 'Boog pijl buiten']); });
    k.onderdelen.filter(function (o) { return o.soort === 'Ventilatierooster'; }).forEach(function (o, i, l) {
      var n = l.length > 1 ? ' ' + (i + 1) : '';
      r.push(['o.' + o.id + '.h', 'Rooster' + n + ' hoogte'], ['o.' + o.id + '.b', 'Rooster' + n + ' breedte']);
    });
    // 0.7 wens 13: de roedeverdeling (mag leeg: dan gelijk verdeeld)
    var ri = k.onderdelen.filter(function (o) { return o.soort === 'Roeden'; }), I = ri.length ? V.indeling(k) : null;
    ri.forEach(function (o) {
      var x = V.roedenVan(k, I).filter(function (y) { return y.o.id === o.id; })[0], v = x && x.vak >= 0 ? 'vak ' + (x.vak + 1) + ' ' : '', i;
      for (i = 1; i <= (x ? x.staand : 0); i++) r.push(['o.' + o.id + '.rs' + i, 'Roede ' + v + 'staand ' + i]);
      for (i = 1; i <= (x ? x.liggend : 0); i++) r.push(['o.' + o.id + '.rl' + i, 'Roede ' + v + 'liggend ' + i]);
    });
    return r;
  }
  function maatChips(k, nodig, opMaat, bewerk, zijde) {
    return el('div', { class: 'mchips' }, chipSleutels(k).map(function (c) {
      var w = waarde(k, c[0]), sk = M.opZijde(c[0], zijde);
      return el('button', {
        type: 'button', class: 'mchip' + (w ? '' : nodig[c[0]] ? ' leeg' : ' leeg vrij') + (bewerk === sk ? ' bewerk' : ''), 'data-veld': sk,
        onclick: opMaat ? function () { opMaat(c[0]); } : null, disabled: !opMaat
      }, el('span', { class: 'l' }, c[1]), el('span', { class: 'w' }, w || 'mm'));
    }));
  }

  // ------------------------------------------------------------------ het invulvak voor een maat: groot, cijferblok; Volgende = de volgende lege maat rondom
  var paneel = null;
  function huidigKozijn() { var z = zicht(); return z && S.bewerk ? z.kozijnen.filter(function (x) { return x.id === S.bewerk.kid; })[0] : null; }
  function openMaat(kid, key) {
    S.bewerk = { kid: kid, key: key };
    if (!paneel) bouwPaneel();
    vulPaneel();
    render(true);
    toonActief();
    paneel.inp.focus();
    try { paneel.inp.select(); } catch (e) { }
  }
  function bouwPaneel() {
    var inp = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', enterkeyhint: 'next', autocomplete: 'off', 'aria-label': 'Maat in mm', class: 'mp-invoer' });
    var kop = el('div', { class: 'mp-kop' }), teller = el('span', { class: 'mp-teller' }), fout = el('div', { class: 'mp-fout verborgen', role: 'alert' });
    var p = el('div', { class: 'maat-paneel', role: 'dialog', 'aria-label': 'Maat invullen' },
      el('div', { class: 'mp-binnen' }, kop,
        el('div', { class: 'mp-rij' }, el('div', { class: 'mp-veld' }, inp, el('span', { class: 'eenheid' }, 'mm')),
          el('button', { type: 'button', class: 'knop', onclick: function () { inp.value = ''; live(); inp.focus(); } }, 'Wissen')),
        fout,
        el('div', { class: 'mp-knoppen' }, teller,
          el('button', { type: 'button', class: 'knop', onclick: function () { if (bewaarMaat()) sluitMaat(); } }, 'Klaar'),
          el('button', { type: 'button', class: 'knop hoofd', onclick: function () { if (bewaarMaat()) volgendeMaat(1, true); } }, 'Volgende ›'))));
    inp.addEventListener('input', live);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); if (bewaarMaat()) volgendeMaat(1, true); }
      else if (e.key === 'Tab') { e.preventDefault(); if (bewaarMaat()) volgendeMaat(e.shiftKey ? -1 : 1, false); }
      else if (e.key === 'Escape') { e.preventDefault(); sluitMaat(); }
    });
    document.body.appendChild(p);
    paneel = { el: p, inp: inp, kop: kop, teller: teller, fout: fout };
  }
  function vulPaneel() {
    var k = huidigKozijn();
    if (!k) { sluitMaat(); return; }
    var key = S.bewerk.key, u = maatUitleg(k, key);
    paneel.kop.textContent = '';
    paneel.kop.appendChild(el('span', { class: 'mp-merk' }, k.merk));
    if (u.binnen) paneel.kop.appendChild(el('span', { class: 'mp-zijde' }, 'vanuit binnen'));
    if (u.set) paneel.kop.appendChild(el('span', { class: 'mp-set ' + u.set }, SETNAAM[u.set]));
    paneel.kop.appendChild(el('span', { class: 'mp-wat' }, u.tekst.replace(/ · vanuit binnen$/, '')));
    paneel.inp.value = waarde(k, key);
    paneel.fout.classList.add('verborgen');
    var leeg = volgordeOpZijde(k).filter(function (s) { return !waarde(k, s); }).length;
    paneel.teller.textContent = leeg ? leeg + (leeg === 1 ? ' maat leeg' : ' maten leeg') : 'alles ingevuld';
    paneel.el.className = 'maat-paneel ' + (u.set || 'los');
  }
  function live() {   // het getal staat meteen in de tekening
    if (!S.bewerk || !paneel) return;
    var x = paneel.inp.value.replace(/[\s.]/g, '');
    [].forEach.call(document.querySelectorAll('[data-veld="' + S.bewerk.key + '"]'), function (g) {
      var t = g.querySelector('.mvak-t, .w'), r = g.querySelector('.mvak-r');
      if (t) t.textContent = x || 'mm';
      if (t && r && x) { t.setAttribute('font-size', g.classList.contains('tel') ? 17 : x.length > 4 ? 12.5 : 14); t.setAttribute('font-weight', 700); t.setAttribute('fill', r.getAttribute('stroke')); }
      g.classList.toggle('leeg', !x);
    });
  }
  function basisVeld(kid, veld) { var sk = serverKozijn(kid); return sk && sk.velden[veld] ? sk.velden[veld].n : 0; }
  function bewaarMaat() {
    var k = huidigKozijn();
    if (!k) return false;
    var key = S.bewerk.key, x = paneel.inp.value.replace(/[\s.]/g, '');
    if (x !== '' && (!/^\d+$/.test(x) || +x < 1 || +x > 20000)) { paneel.fout.textContent = 'Alleen een heel getal in mm (1 tot 20.000).'; paneel.fout.classList.remove('verborgen'); return false; }
    if (x !== '') x = String(+x);
    if (x !== waarde(k, key)) zetInWachtrij({ soort: 'veld', kozijn: k.id, veld: key, waarde: x, basis: basisVeld(k.id, key) });
    return true;
  }
  function volgendeMaat(stap, alleenLeeg) {
    var k = huidigKozijn();
    if (!k) { sluitMaat(); return; }
    var vg = volgordeOpZijde(k), i = vg.indexOf(S.bewerk.key), n = vg.length, j;
    if (i < 0) i = stap > 0 ? -1 : n;
    for (j = 1; j <= n; j++) {
      var s = vg[(((i + stap * j) % n) + n) % n];
      if (!alleenLeeg || !waarde(k, s)) {
        S.bewerk.key = s;
        vulPaneel(); render(true); toonActief();
        paneel.inp.focus();
        try { paneel.inp.select(); } catch (e) { }
        return;
      }
    }
    sluitMaat();
    toast('Alle maten van ' + k.merk + ' zijn ingevuld.', 'ok');
  }
  /** De volgorde van invullen voor de zijde van de maat die open staat (de sleutels zoals ze bewaard worden). */
  function volgordeOpZijde(k) {
    var z = S.bewerk && String(S.bewerk.key).indexOf(M.ZIJDE_BINNEN) === 0 ? 'binnen' : zijdeVan(k.id);
    return maatVolgorde(kozijnZijde(k, z), huidigeSets()).map(function (s) { return M.opZijde(s, z); });
  }
  function sluitPaneel() { S.bewerk = null; if (paneel && paneel.el.parentNode) paneel.el.parentNode.removeChild(paneel.el); paneel = null; }
  function sluitMaat() { sluitPaneel(); render(true); }
  function toonActief() {
    if (!paneel || !S.bewerk) return;
    var a = document.querySelector('.kz-tek-vak [data-veld="' + S.bewerk.key + '"]') || document.querySelector('.mchips [data-veld="' + S.bewerk.key + '"]');
    if (!a) return;
    var r = a.getBoundingClientRect(), boven = paneel.el.getBoundingClientRect().bottom + 8;
    var onder = (window.visualViewport ? window.visualViewport.height : window.innerHeight) - 8;
    if (r.top < boven) window.scrollBy(0, r.top - boven - 16);
    else if (r.bottom > onder) window.scrollBy(0, r.bottom - onder + 16);
  }

  // ------------------------------------------------------------------ het kozijnscherm
  function veldWie(v) {
    if (!v) return '';
    if (v.lokaal) return 'op dit toestel, nog niet verstuurd';
    return rolNaam(v.rol) + ' ' + tijd(v.t);
  }
  // ------------------------------------------------------------------ 1.1 (wens 49): maten en vakken inspreken (de module js/spraak.js; hier de koppeling met de app)
  // Een blok per kozijn dat blijft bestaan zolang je op dat kozijn bent (de microfoon en de tekst blijven bij het opnieuw tekenen).
  var spraakNu = null;   // { kid, p }
  function spraakStop() { if (spraakNu) { try { spraakNu.p.stop(); } catch (e) { } spraakNu = null; } }
  function kozijnNu(kid) { var z = zicht(); return z ? z.kozijnen.filter(function (x) { return x.id === kid; })[0] || null : null; }
  /** Overnemen als een stap in Terug: alle wijzigingen in de wachtrij binnen een stap (maten, posities van een TS/TO, vullingen). */
  function spraakOvernemen(kid, regels) {
    var k = kozijnNu(kid);
    if (!k) return { aantal: 0, nrs: [] };
    if (paneel) { bewaarMaat(); sluitPaneel(); }
    var r = Spraak.overnemen(k, regels, {
      stapBegin: function () { stapSluit(); stapNoteer([kid]); },
      wijzig: function (w) {
        w.kozijn = kid;
        w.basis = w.soort === 'veld' ? basisVeld(kid, w.veld) : (serverOnderdeel(kid, w.oid) || { n: 0 }).n;
        zetInWachtrij(w);
      },
      stapEind: function () { stapSluit(); },
      nieuwId: nieuwId
    });
    if (r.aantal) toast(r.aantal + (r.aantal === 1 ? ' wijziging' : ' wijzigingen') + ' overgenomen in ' + k.merk + '. Terug draait dit in een keer terug.', 'ok');
    render(true);
    return r;
  }
  function spraakBlok(kid, t) {
    if (spraakNu && spraakNu.kid !== kid) spraakStop();
    if (!spraakNu) {
      var p = Spraak.paneel(null, {
        kozijn: function () { return kozijnNu(kid); },
        zijde: function () { return zijdeVan(kid); },
        verwacht: function () { var k = kozijnNu(kid); if (!k || k.plat || !t) return null; try { return V.echteMaat(t, kader(k.pts)); } catch (e) { return null; } },
        overnemen: function (regels) { return spraakOvernemen(kid, regels); },
        bewaar: function (o) {
          doe('/api/k/spraak', { id: kid, opname: o }).then(function () { return laadProject(S.projId); })
            .then(function () { if (spraakNu && spraakNu.kid === kid) spraakNu.p.toonOpnames(); }, function (e) { toast(e.message, 'fout'); });
        },
        opnames: function () { var k = kozijnNu(kid); return k ? k.spraak || [] : []; }
      });
      spraakNu = { kid: kid, p: p };
    }
    return el('div', { class: 'blok spraak-vak', 'data-blok': 'inspreken' }, el('h2', null, 'Inspreken', el('span', { class: 'zacht' }, 'maten en vakken; eerst een voorstel')), spraakNu.p.blok);
  }
  function spraakTijd(s) { var d = new Date(s || ''), z2 = function (n) { return (n < 10 ? '0' : '') + n; }; return isNaN(d.getTime()) ? String(s || '') : z2(d.getDate()) + '-' + z2(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + z2(d.getHours()) + ':' + z2(d.getMinutes()); }
  /** De ingesproken teksten van een kozijn om na te lezen (tijd, tekst, wat is overgenomen), ook als het blok dicht is. */
  /** 1.2.5 (wens 78): de ingesproken teksten van een kozijn tijdens een opname (van het begin tot Klaar voor vandaag; een lopende opname tot nu). */
  function spraakVanOpname(kid, r) {
    // de tijd van een ingesproken tekst is in UTC (met Z), die van een opname in lokale tijd: vergelijken als tijdstip, niet als tekst
    function ms(x) { var d = x ? new Date(x).getTime() : NaN; return isNaN(d) ? null : d; }
    var k = kozijnNu(kid), van = ms(r && r.begin), tot = ms(r && r.klaarT);
    return k && van !== null ? (k.spraak || []).filter(function (o) { var t = ms(o.tijd); return t !== null && t >= van && (tot === null || t <= tot); }) : [];
  }
  function ingesprokenLijst(k, l, open, kopTekst) {
    l = l || k.spraak || [];
    if (!l.length) return null;
    return el('details', { class: 'blok ingesproken', 'data-blok': 'ingesproken', open: open ? 'open' : null }, el('summary', null, el('b', null, kopTekst || 'Ingesproken'), el('span', { class: 'zacht' }, ' ' + l.length + (l.length === 1 ? ' tekst' : ' teksten') + ' bij ' + (k.merk || 'dit kozijn'))),
      el('ul', { class: 'klein' }, l.slice().reverse().map(function (o) {
        // 1.2.5 (wens 78): per maat (of vak) wat ermee gedaan is: overgenomen, aangepast, weggehaald, de oude maat gehouden ...
        var rs = (o.regels || []).filter(function (r) { return (r.soort === 'maat' && (r.veld || r.mm)) || r.soort === 'vak'; });
        return el('li', { 'data-spraak-opname': o.id }, el('b', null, spraakTijd(o.tijd)), (o.rol ? ' · ' + rolNaam(o.rol) : '') + (o.zijde === 'binnen' ? ' · vanuit binnen' : '') + ': "' + o.tekst + '"',
          rs.length ? el('ul', { class: 'spr-bev' }, rs.map(function (r) {
            var wat = r.soort === 'maat' ? (r.label || r.veld || 'maat') + (r.mm ? ' ' + getal(r.mm) + ' mm' : '') : 'vak ' + (r.vak === null ? '?' : r.vak + 1) + ' ' + r.vulling + (r.richting ? ', naar ' + r.richting : '');
            var u = Spraak.uitTekst(r);
            // 1.2.6 (T4): staat de overgenomen maat nog in het blad? Na Terug (of een latere wijziging) zegt het transcript dat ook
            var ov = r.soort === 'maat' && r.veld && r.mm && (r.uit === 'over' || r.uit === 'aangepast' || (!r.uit && r.over)), nu = ov ? waarde(k, r.veld) : null;
            if (ov && String(nu) !== String(r.mm)) u += nu ? ' · nu ' + getal(nu) + ' mm' : ' · teruggedraaid (niet meer in het blad)';
            return el('li', { class: 'spr-' + (r.uit || (r.over ? 'over' : 'niet')), 'data-uit': r.uit || (r.over ? 'over' : 'niet') }, wat + ': ', el('b', null, u));
          })) : el('div', { class: 'zacht' }, 'Geen maten of vakken herkend.'));
      })));
  }
  // ------------------------------------------------------------------ 1.2.5 (wens 74, 74b): live inspreken in het werkvlak
  // De microfoon in de balk: praten, en de maatvakjes in de schets vullen zich met voorstellen (kleur A: nieuw, kleur B: er stond al een andere maat).
  // Microfoon uit: Alles opslaan / Alles annuleren. Een voorstel aantikken: weghalen, veranderen, of bij kleur B de oude of de nieuwe maat.
  // Bij opslaan gaan de maten in een stap het blad in (een keer Terug) en wordt de tekst met per maat de uitkomst bewaard (wens 78).
  // S.live = { kid, L (Spraak.live), h (herkenner), typ (geen microfoon: typen of dicteren in de strook), melding }
  function liveVan(kid) { return S.live && S.live.kid === kid ? S.live : null; }
  function liveMicUit() { if (S.live && S.live.h && S.live.h.aan) { try { S.live.h.stop(); } catch (e) { } } }
  function liveTekening(kid) { var k = kozijnNu(kid), z = zicht(); return k && z ? z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0] || null : null; }
  function liveNieuw(kid) {
    var LV = { kid: kid, h: null, typ: false, melding: '', laatsteNr: 0 };
    LV.L = Spraak.live({ kozijn: function () { return kozijnNu(kid); }, zijde: function () { return zijdeVan(kid); },
      verwacht: function () { var k = kozijnNu(kid), t = liveTekening(kid); if (!k || k.plat || !t) return null; try { return V.echteMaat(t, kader(k.pts)); } catch (e) { return null; } } });
    return LV;
  }
  function liveStart(kid) {
    var LV = liveVan(kid);
    if (!LV && S.live && !S.live.L.leeg()) {   // nog voorstellen bij een ander kozijn
      var ak = kozijnNu(S.live.kid);
      bevestig('Ingesproken voorstellen', 'Bij ' + (ak ? ak.merk : 'een ander kozijn') + ' staan nog ingesproken maten die niet zijn opgeslagen. Weggooien en hier beginnen?', 'Weggooien').then(function (ja) { if (ja) { liveMicUit(); S.live = null; liveStart(kid); } });
      return;
    }
    spraakStop();
    if (!LV) { liveMicUit(); LV = S.live = liveNieuw(kid); }
    if (!LV.h) LV.h = Spraak.herkenner({
      venster: window.__spraakVenster || window,
      opTussen: function (x) { if (S.live !== LV) return; LV.L.voeg(x, false); liveVerder(); },
      opDefinitief: function (x) { if (S.live !== LV) return; LV.L.voeg(x, true); liveVerder(); },
      opFout: function (c, m) { if (S.live !== LV) return; LV.melding = m; if (!LV.h.aan) LV.typ = true; if (c === 'stilte') toast(m); render(true); },   // 1.2.6 (T2): na een lange stilte niet stil uit
      opStop: function () { if (S.live === LV) render(true); }
    });
    LV.melding = '';
    if (LV.h.kan && !LV.h.geweigerd) { if (!LV.h.start()) LV.typ = true; } else LV.typ = true;
    var tw = twStaat(kid); tw.tab = 'maat'; tw.pn = null; tw.key = null; tw.vel = null; S.twSel = null;
    S.vrij = false; S.stretch = null; S.kruisKies = null; S.roedeTek = false; S.roosterTek = false; S.lijnTek = null; S.vormTek = false;
    render(true);
  }
  /** Het laatste stuk van wat er gehoord is (de strook loopt mee). */
  function liveStaart(LV) { var s = LV.L.alles(); return !s ? 'Praat maar: bv. "hoogte links 2050"' : s.length > 46 ? '… ' + s.slice(-44) : s; }
  /** 1.2.6 (T3): de echte reden waarom de microfoon niet luistert, kort (geen toestemming, geen verbinding, geen microfoon, uit na een stilte), of ''. */
  function liveReden(LV) {
    var h = LV.h, c = h ? h.reden || (h.geweigerd ? 'not-allowed' : '') : '';
    if (h && !h.kan) return 'Geen spraakherkenning in deze browser';
    return { 'not-allowed': 'Microfoon niet toegestaan', 'service-not-allowed': 'Spraakherkenning staat uit', network: 'Geen verbinding voor spraak', 'audio-capture': 'Geen microfoon gevonden', 'language-not-supported': 'Nederlands niet herkend', stilte: 'Microfoon uit na stilte', start: 'Spraak start niet' }[c] || (LV.melding ? 'Microfoon uit' : '');
  }
  function liveCap(LV) {
    var vs = LV.L.voorstellen(), vk = LV.L.regels.filter(function (g) { return g.soort === 'vak' && g.aan; }).length, b = vs.filter(function (x) { return x.botsing; }).length;
    if (!vs.length && !vk) return LV.h && LV.h.aan ? 'Luistert: zeg de maat en de plek' : liveReden(LV) ? liveReden(LV) + ' · typ de maten' : 'Nog niets gehoord';   // 1.2.6 (T3): de reden in de regel onder de schets
    return vs.length + (vs.length === 1 ? ' voorstel' : ' voorstellen') + (b ? ', ' + b + ' met een andere maat' : '') + (vk ? ', ' + vk + (vk === 1 ? ' vak' : ' vakken') : '') + ' · tik er een om te wijzigen';
  }
  /** Na elk stukje tekst: de schets en de strook bijwerken (zonder het hele scherm opnieuw); "stop" zet de microfoon uit. */
  function liveVerder() {
    var LV = S.live; if (!LV) return;
    if (LV.L.stop && LV.h && LV.h.aan) { LV.h.stop(); render(true); return; }
    var tw = twStaat(LV.kid), laatste = null, kruisWissel = false;
    LV.L.voorstellen().forEach(function (x) { if (!laatste || x.nr > laatste.nr) laatste = x; });
    if (laatste && laatste.nr !== LV.laatsteNr) {   // de nieuwste maat in beeld: Binnen of Buiten sponning
      LV.laatsteNr = laatste.nr;
      var st = twSetVan(String(laatste.veld).replace(/^vb\./, ''));
      if (st && st !== tw.set && tw.tab === 'maat') tw.set = st;   // de schets tekent opnieuw met die set (de strook staat op de plek van de setknop)
      // 1.2.6 (T1): een ingesproken kruismaat in beeld: de schets schakelt naar Kruismaat aan (en terug bij een andere maat), dan staat het voorstel in zijn vakje
      var isKr = /^(diag_[12]|o\.[^.]+\.d[12])$/.test(String(laatste.veld).replace(/^vb\./, ''));
      if (tw.tab === 'maat' && !tw.vakM && !!tw.kruis !== isKr) { tw.kruis = isKr; kruisWissel = true; }
    }
    var r = S.route || {};
    if (r.naam !== 'kozijn' || r.id !== LV.kid) return;
    if (kruisWissel) { render(true); return; }
    var st2 = document.querySelector('[data-live=tekst]'); if (st2) st2.textContent = liveStaart(LV);
    var cap = document.querySelector('.tw-werkvlak .tw-cap'); if (cap && !S.twMelding) cap.textContent = liveCap(LV);
    if (S.twTeken) S.twTeken();
  }
  /** De voorstellen in de maatvakjes van de schets: kleur A (nieuw), kleur B (er stond al een andere maat), gestippeld bij twijfel. */
  function liveVakken(s, LV) {
    LV.L.voorstellen().forEach(function (x) {
      var g = s.querySelector('g.mvak[data-veld="' + x.veld + '"]');
      if (!g) return;
      var g2 = g.cloneNode(true); g.parentNode.replaceChild(g2, g);   // zonder de gewone tik (die opent het cijferblok)
      var oud = x.keuze === 'oud', soort = x.botsing ? (oud ? 'spr-oud' : 'spr-b') : 'spr-a', w = String(oud ? x.oud : x.mm);
      g2.setAttribute('class', g2.getAttribute('class').replace(/\b(leeg|nodig|bewerk|afw-let|afw-fout)\b/g, '') + ' spr ' + soort + (x.twijfel ? ' spr-tw' : ''));
      g2.setAttribute('data-spraak', soort.replace('spr-', '') + (x.twijfel ? '-twijfel' : ''));
      var r = g2.querySelector('.mvak-r'), t = g2.querySelector('.mvak-t');
      if (r) {
        var cx = +r.getAttribute('x') + +r.getAttribute('width') / 2, bw = Math.max(+r.getAttribute('width'), w.length * 9.6 + 14);
        r.setAttribute('x', (cx - bw / 2).toFixed(1)); r.setAttribute('width', bw.toFixed(1)); r.removeAttribute('stroke-dasharray');
        if (x.botsing) {   // de andere maat klein erboven
          var ot = svgA('text', { class: 'spr-was', x: cx.toFixed(1), y: (+r.getAttribute('y') - 3).toFixed(1), 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700 });
          ot.textContent = oud ? 'gehoord ' + x.mm : 'was ' + x.oud;
          g2.appendChild(ot);
        }
      }
      if (t) t.textContent = w;
      g2.setAttribute('aria-label', (x.label || x.veld) + ': voorstel ' + w + ' mm' + (x.botsing ? ', er stond ' + x.oud : '') + (x.twijfel ? ', twijfel' : ''));
      g2.addEventListener('click', function (e) { e.stopPropagation(); liveTik(LV.kid, x.veld); });
    });
  }
  function liveMm(v) { v = String(v || '').replace(/[\s.]/g, ''); if (!/^\d+$/.test(v) || +v < 1 || +v > 20000) throw new Error('Alleen een heel getal in mm (1 tot 20.000).'); return +v; }
  /** Een voorstel aangetikt: weghalen, veranderen, bij twijfel toch nemen, bij een andere maat kiezen welke blijft. */
  function liveTik(kid, veld) {
    var LV = liveVan(kid); if (!LV) return;
    var x = LV.L.voorstel(veld); if (!x) return;
    var inp = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', value: String(x.mm), 'aria-label': 'Maat in mm', 'data-live': 'maat', autocomplete: 'off' });
    var inh = [el('p', null, el('b', null, x.label || veld)),
      el('p', { class: 'klein' }, 'Ingesproken: ' + getal(x.mm) + ' mm' + (x.eigen ? ' (veranderd)' : '') + (x.twijfel ? '. Twijfel: ' + (x.reden || 'niet zeker') + '.' : '')),
      x.botsing ? el('p', { class: 'klein spr-b-tekst' }, 'Er stond al: ' + getal(x.oud) + ' mm. Kies welke blijft.') : null,
      el('label', { class: 'veld' }, el('span', null, 'Maat (mm)'), inp)];
    var kn = [{ tekst: 'Weghalen', waarde: 'weg' }];
    if (x.botsing) kn.push({ tekst: 'Oude houden (' + getal(x.oud) + ')', waarde: 'oud' });
    kn.push({ tekst: x.botsing ? 'Deze nemen' : x.twijfel ? 'Toch nemen' : 'Goed', klasse: 'hoofd', actie: function () { return 'neem:' + liveMm(inp.value); } });
    if (geenAanraak()) setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) { } }, 50);   // 1.2.6 (wens 88): op de telefoon pas het toetsenbord als je het veld aantikt
    dialoog('Voorstel ' + getal(x.mm) + ' mm', inh, kn).then(function (w) {
      if (!w || S.live !== LV) return;
      if (w === 'weg') LV.L.weghalen(veld);
      else if (w === 'oud') LV.L.kies(veld, 'oud');
      else if (/^neem:/.test(w)) {
        var mm = +w.substring(5);
        if (mm !== x.mm) LV.L.veranderen(veld, mm);
        if (x.twijfel) LV.L.houden(veld);
        if (x.botsing) LV.L.kies(veld, 'spraak');
      }
      render(true);
    });
  }
  /** Er stonden al maten: per maat kiezen of de ingesproken maat eroverheen gaat (standaard ja). */
  function liveKeuze(LV) {
    var open = LV.L.open(), tw = LV.L.voorstellen().filter(function (x) { return x.twijfel && !x.keuze; });   // twijfel (gestippeld): staat uit, hier aan te vinken; 1.2.6 (T5): een gemaakte keuze (Oude houden) niet nog eens vragen
    if (!open.length && !tw.length) return Promise.resolve(true);
    var vink = {}, vinkT = {};
    var rijen = open.map(function (x) {
      var c = el('input', { type: 'checkbox', checked: 'checked', 'data-live-over': x.veld }); vink[x.veld] = c;
      return el('label', { class: 'spr-keuze-rij' }, c, el('span', null, (x.label || x.veld) + ': ', el('b', null, getal(x.mm)), ' in plaats van ' + getal(x.oud)));
    });
    var rijenT = tw.map(function (x) {
      var c = el('input', { type: 'checkbox', 'data-live-twijfel': x.veld }); vinkT[x.veld] = c;
      return el('label', { class: 'spr-keuze-rij' }, c, el('span', null, (x.label || x.veld) + ': ', el('b', null, getal(x.mm)), x.botsing ? ' (stond ' + getal(x.oud) + ')' : '', el('br'), el('span', { class: 'zacht klein' }, x.reden || 'niet zeker gehoord')));
    });
    var inh = [];
    if (rijen.length) inh.push(el('p', null, 'Er stonden al maten. Welke overschrijven met wat je insprak? Zonder vinkje blijft de maat die er al stond.'), el('div', { class: 'spr-keuze', 'data-live': 'botsingen' }, rijen));
    if (rijenT.length) inh.push(el('p', null, 'Twijfel (gestippeld): deze gaan alleen mee met een vinkje.'), el('div', { class: 'spr-keuze', 'data-live': 'twijfels' }, rijenT));
    return dialoog(rijen.length ? 'Er stonden al maten' : 'Twijfel', inh,
      [{ tekst: 'Terug', waarde: false }, { tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
        open.forEach(function (x) { LV.L.kies(x.veld, vink[x.veld].checked ? 'spraak' : 'oud'); });
        tw.forEach(function (x) { if (vinkT[x.veld].checked) { LV.L.houden(x.veld); if (x.botsing) LV.L.kies(x.veld, 'spraak'); } });
        return true;
      } }]);
  }
  /** Alles opslaan: de maten in een stap het blad in, de tekst met de uitkomst per maat bij het kozijn (en zo bij de opname van vandaag). */
  function liveOpslaan(kid) {
    var LV = liveVan(kid); if (!LV) return Promise.resolve(false);
    liveMicUit();
    return liveKeuze(LV).then(function (ok) {
      if (!ok || S.live !== LV) return false;
      var regels = LV.L.opslaan(), uit = LV.L.uitkomst(), tekst = LV.L.alles();
      S.live = null;
      if (!tekst) { render(true); return true; }
      var res = spraakOvernemen(kid, regels);
      var o = Spraak.opname(tekst, regels, res.nrs, { zijde: zijdeVan(kid), uit: uit });
      return doe('/api/k/spraak', { id: kid, opname: o }).then(function () { return laadProject(S.projId); }).then(function () { render(true); return true; }, function (e) { toast(e.message, 'fout'); return true; });
    });
  }
  function liveAnnuleren(kid) {
    var LV = liveVan(kid); if (!LV) return;
    liveMicUit();
    if (LV.L.leeg()) { S.live = null; render(true); return; }
    bevestig('Alles annuleren', 'Wil je echt annuleren? De ingesproken maten gaan niet in het blad en de tekst wordt niet bewaard.', 'Ja, annuleren').then(function (ja) {
      if (ja && S.live === LV) { S.live = null; render(true); }
    });
  }
  /** De strook bovenin het werkvlak (op de plek van Vanuit buiten / Binnen sponning): de nieuwste woorden, of Alles opslaan / Alles annuleren. */
  function liveStrook(kid, LV) {
    var aan = !!(LV.h && LV.h.aan), n = LV.L.voorstellen().length + LV.L.regels.filter(function (g) { return g.soort === 'vak' && g.aan; }).length;
    var vak = el('div', { class: 'tw-fl tw-lb tw-spraak' + (aan ? ' luistert' : LV.typ ? ' typen' : ' klaar'), 'data-live': aan ? 'luistert' : LV.typ ? 'typen' : 'klaar' });
    if (aan) {
      vak.appendChild(el('span', { class: 'tw-spr-stip', 'aria-hidden': 'true' }));
      vak.appendChild(el('div', { class: 'tw-spr-tekst', 'data-live': 'tekst', 'aria-live': 'polite' }, liveStaart(LV)));
      return vak;
    }
    if (LV.typ) {   // geen spraakherkenning (of geweigerd): typen, of de microfoontoets van het toetsenbord (dicteren)
      var inp = el('input', { type: 'text', class: 'tw-spr-in', 'data-live': 'typ', value: LV.L.tekst, placeholder: liveReden(LV) ? liveReden(LV) + ': typ of dicteer' : 'Typ of dicteer: bv. hoogte links 2050', 'aria-label': 'Maten typen of dicteren', autocomplete: 'off', enterkeyhint: 'done' });
      inp.addEventListener('input', function () { LV.L.tekst = inp.value; LV.L.tussen = ''; LV.L.ververs(); liveVerder(); var o = vak.querySelector('[data-live=opslaan]'); if (o) o.textContent = 'Alles opslaan (' + (LV.L.voorstellen().length + LV.L.regels.filter(function (g) { return g.soort === 'vak' && g.aan; }).length) + ')'; });
      vak.appendChild(inp);
    }
    vak.appendChild(el('button', { type: 'button', class: 'tw-spr-op', 'data-live': 'opslaan', onclick: function () { liveOpslaan(kid); } }, 'Alles opslaan (' + n + ')'));
    vak.appendChild(el('button', { type: 'button', class: 'tw-spr-weg', 'data-live': 'annuleren', onclick: function () { liveAnnuleren(kid); } }, 'Alles annuleren'));
    return vak;
  }
  /** 1.2: de blokken van het invulblad (vaste velden, onderdelen, roosters, kozijnhout, roeden, foto's, opmerkingen), voor de pc en de telefoon: zelfde velden, zelfde opslag. */
  function kzBlokken(k, kv, zijde, nodig, werkBij) {
    var kid = k.id;
    function basisVan(veld) { return basisVeld(kid, veld); }
    function getalVeld(v) {
      var w = waarde(k, v.sleutel), info = k.velden[v.sleutel];
      var hout = v.soort === 'hout';
      var inp = el('input', { type: 'text', inputmode: hout ? 'text' : 'numeric', pattern: hout ? null : '[0-9]*', placeholder: hout ? 'bv. 67x114' : null, enterkeyhint: 'next', autocomplete: 'off', value: w, 'aria-label': v.label, 'data-veld': v.sleutel });
      var wie = el('div', { class: 'wie' }, veldWie(info));
      var vak = el('div', { class: 'maat' + (nodig[v.sleutel] ? ' nodig' : '') + (w ? '' : ' leeg') + (info && info.lokaal ? ' lokaal' : '') },
        el('label', null, v.label), el('div', { class: 'invoer' }, inp, el('span', { class: 'eenheid' }, 'mm')), wie);
      inp.addEventListener('change', function () {
        var x = hout ? inp.value.trim() : inp.value.replace(/[\s.]/g, '');
        if (hout) { try { x = M.controleer(v, x); } catch (e) { vak.classList.add('fout'); toast(e.message, 'fout'); return; } }
        else if (x !== '' && (!/^\d+$/.test(x) || +x < 1 || +x > 20000)) { vak.classList.add('fout'); toast(v.label + ': alleen een heel getal in mm (1 tot 20.000).', 'fout'); return; }
        vak.classList.remove('fout');
        if (x !== '' && !hout) x = String(+x);
        inp.value = x;
        if (x === waarde(k, v.sleutel)) return;
        zetInWachtrij({ soort: 'veld', kozijn: kid, veld: v.sleutel, waarde: x, basis: basisVan(v.sleutel) });
        k.velden[v.sleutel] = { w: x, lokaal: true };
        vak.classList.toggle('leeg', !x); vak.classList.add('lokaal'); wie.textContent = 'op dit toestel, nog niet verstuurd';
        werkBij();
      });
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var alle = [].slice.call(document.querySelectorAll('.maat input'));
        var i = alle.indexOf(inp);
        inp.blur();
        if (alle[i + 1]) alle[i + 1].focus();
      });
      return vak;
    }
    function keuzeVeld(v) {
      var w = waarde(k, v.sleutel), info = k.velden[v.sleutel];
      return el('div', { class: 'maat breed' + (nodig[v.sleutel] ? ' nodig' : '') + (w ? '' : ' leeg') },
        el('label', null, v.label),
        el('div', { class: 'keuzes', role: 'group', 'aria-label': v.label }, v.keuzes.map(function (c) {
          return el('button', {
            type: 'button', class: w === c ? 'aan' : '', 'aria-pressed': w === c ? 'true' : 'false', onclick: function () {
              var nw = w === c ? '' : c;   // nog een keer tikken = wissen
              zetInWachtrij({ soort: 'veld', kozijn: kid, veld: v.sleutel, waarde: nw, basis: basisVan(v.sleutel) });
              render(true);
            }
          }, c);
        })),
        el('div', { class: 'wie' }, veldWie(info)));
    }
    // de vaste velden buiten de tekening (de sponningmaten staan in de tekening)
    var groepen = [];
    velden().forEach(function (v) { if (groepen.indexOf(v.groep) < 0 && v.groep !== 'Binnen sponning' && v.groep !== 'Buiten sponning' && v.groep !== 'Kozijnhout') groepen.push(v.groep); });
    var blokken = groepen.map(function (g) {
      var vs = velden().filter(function (v) { return v.groep === g && geldt(k, v); });
      return el('div', { class: 'blok' }, el('h2', null, g), el('div', { class: 'maten' }, vs.map(function (v) { return v.soort === 'keuze' ? keuzeVeld(v) : getalVeld(v); })));
    });

    // onderdelen
    function ondBlok(titel, soorten, knoppen) {
     return el('div', { class: 'blok' }, el('h2', null, titel, el('span', { class: 'zacht' }, 'staan meteen in de tekening')),
      el('div', { class: 'ondlijst' }, kv.onderdelen.filter(function (o) { return soorten.indexOf(o.soort) >= 0; }).map(function (o) {
        return el('div', { class: 'ond' + (o.lokaal ? ' lokaal' : '') }, el('span', { class: 'soort' }, M.soortNaam(o.soort)),
          el('span', { class: 'tekst' }, ((o.soort === 'Ronding/boog' ? (o.boogsoort === 'in' ? 'boog binnen de hoogte' : 'boog bovenop') + (o.positie ? ', aanzet ' + getal(o.positie) + ' mm vanaf ' + o.vanaf : '') : o.soort === 'Vulling' ? o.vulling + (o.draait ? ', naar ' + o.draait + ' draaiend' : '') + (o.lokaal || o.rol === 'BOUW' ? ' (op de bouw gekozen)' : ' (uit de tekening)')
            : o.soort === 'Roeden' ? roedeNaam(kv, o) + (o.roedesoort ? ' · ' + o.roedesoort : '') + (o.breedte ? ' · breedte ' + getal(o.breedte) + ' mm' : '')
              : o.soort === 'Ventilatierooster' ? roosterNaam(kv, o) : o.positie ? getal(o.positie) + ' mm' + (o.vanaf ? ' vanaf ' + o.vanaf : '') : '') + (o.soort === 'Roeden' ? '' : ondExtraTekst(o)) + (o.opm ? ' · ' + o.opm : '')).replace(/^ · /, '')),
          el('button', { class: 'knop klein', type: 'button', onclick: function () { onderdeelDialoog(k, o.soort, o, zijde); } }, 'Wijzig'),
          el('button', {
            class: 'knop klein gevaar', type: 'button', 'aria-label': 'Weghalen', onclick: function () {
              bevestig('Onderdeel weghalen', M.soortNaam(o.soort) + ' weghalen? Ingevulde maten van dit onderdeel blijven bewaard, maar tellen niet meer mee.', 'Weghalen').then(function (ja) {
                if (!ja) return;
                var so = serverOnderdeel(kid, o.id);
                if (!so) { S.wachtrij = S.wachtrij.filter(function (x) { return !(x.kozijn === kid && x.oid === o.id && !x.onderweg); }); bewaarWachtrij(); }
                else zetInWachtrij({ soort: 'onderdeelweg', kozijn: kid, oid: o.id, basis: so.n });
                render(true);
              });
            }
          }, '×'));
      })),
      el('div', { class: 'knoppenrij' }, knoppen));
    }
    var ond = ondBlok('Vorm en onderdelen', ['TO', 'TS', 'Ronding/boog', 'Vulling'], [
      el('button', { class: 'knop', type: 'button', onclick: function () { onderdeelDialoog(k, 'TO', null, zijde); } }, '+ TD'),
      el('button', { class: 'knop', type: 'button', onclick: function () { onderdeelDialoog(k, 'TS', null, zijde); } }, '+ TS'),
      el('button', { class: 'knop', type: 'button', 'data-knop': 'boog-op', onclick: function () { boogDirect(k, 'op'); } }, 'Boog erop'),   // 1.2.2 (wens 68)
      el('button', { class: 'knop', type: 'button', 'data-knop': 'boog-in', onclick: function () { boogDirect(k, 'in'); } }, 'Boog erin'),
      el('button', { class: 'knop hoofd', type: 'button', onclick: function () { vormDialoog(k); } }, 'Vorm aanpassen'),
      el('button', { class: 'knop', type: 'button', onclick: function () { S.vrij = true; S.stretch = null; render(true); var a = document.querySelector('.tek-blok'); if (a) a.scrollIntoView({ block: 'start' }); } }, 'Vrij tekenen')].concat(terugKnoppen(true)));
    function tekenAan(wat) { S.roedeTek = wat === 'roede'; S.roosterTek = wat === 'rooster'; render(true); var a = document.querySelector('.tek-blok'); if (a) a.scrollIntoView({ block: 'start' }); }
    var roosters = ondBlok('Roosters', ['Ventilatierooster'], [el('button', { class: 'knop hoofd', type: 'button', onclick: function () { tekenAan('rooster'); } }, 'Rooster tekenen'),
      el('button', { class: 'knop', type: 'button', onclick: function () { onderdeelDialoog(k, 'Ventilatierooster', null, zijde); } }, '+ Ventilatierooster (met maat)')]);
    // wens 21: het kozijnhout per onderdeel, dikte x breedte (LS, RS, BD, OD en elke TS/TO)
    var houtVelden = velden().filter(function (v) { return v.groep === 'Kozijnhout'; }).map(getalVeld);
    var tel = { TS: 0, TO: 0 };
    k.onderdelen.filter(function (o) { return o.soort === 'TS' || o.soort === 'TO'; }).forEach(function (o) {
      var naam = M.soortNaam(o.soort) + (++tel[o.soort]), inp = el('input', { type: 'text', placeholder: 'bv. 67x114', value: o.hout || '', 'aria-label': 'Kozijnhout ' + naam });
      var vak = el('div', { class: 'maat' + (o.hout ? '' : ' leeg') }, el('label', null, (o.soort === 'TS' ? 'Tussenstijl ' : 'Tussendorpel ') + '(' + naam + ')' + (o.positie ? ' · ' + getal(o.positie) + ' mm' : '')), el('div', { class: 'invoer' }, inp, el('span', { class: 'eenheid' }, 'mm')));
      inp.addEventListener('change', function () {
        var x = inp.value.trim();
        try { if (x) x = M.controleer({ label: 'Kozijnhout ' + naam, soort: 'hout' }, x); } catch (e) { vak.classList.add('fout'); toast(e.message, 'fout'); return; }
        var so = serverOnderdeel(kid, o.id);
        zetInWachtrij({ soort: 'onderdeel', kozijn: kid, oid: o.id, onderdeel: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '', hout: x, basis: so ? so.n : 0 });
        inp.value = x; vak.classList.remove('fout'); vak.classList.toggle('leeg', !x);
      });
      houtVelden.push(vak);
    });
    var houtBlok = el('div', { class: 'blok' }, el('h2', null, 'Kozijnhout', el('span', { class: 'zacht' }, 'dikte x breedte per onderdeel, bv. 67x114')), el('div', { class: 'maten' }, houtVelden));
    var roeden = ondBlok('Roeden', ['Roeden'], [el('button', { class: 'knop hoofd', type: 'button', onclick: function () { tekenAan('roede'); } }, 'Roede tekenen')]);

    // foto's
    var fotoRaster = el('div', { class: 'fotos' });
    k.fotos.forEach(function (f) {
      var img = el('img', { alt: 'foto ' + (f.soort || ''), loading: 'lazy' });
      if (f.bestand && !f.wacht) haalUrl(f.bestand).then(function (u) { img.src = u; }, function () { img.alt = 'foto staat niet op dit toestel'; });
      else lokaalUrl(f.lokaal).then(function (u) { if (u) img.src = u; });
      fotoRaster.appendChild(el('button', { class: 'foto', type: 'button', onclick: function () { fotoGroot(k, f, img.src); } }, img,
        f.wacht ? el('span', { class: 'wacht' }, 'nog niet verstuurd') : null,
        el('div', { class: 'onder' }, el('b', null, f.soort || ''), f.notitie ? ' · ' + f.notitie : '')));
    });
    var fotos = el('div', { class: 'blok' }, el('h2', null, 'Foto\'s', el('span', { class: 'zacht' }, String(k.fotos.length))),
      el('div', { class: 'knoppenrij foto-knoppen' },   // 1.2.1 (B18): in het werkvlak staan Foto en Galerij al in de strook
        el('button', { class: 'knop goud groot', type: 'button', onclick: function () { fotoKiezen(k, true); } }, 'Foto maken'),
        el('button', { class: 'knop', type: 'button', onclick: function () { fotoKiezen(k, false); } }, 'Uit de galerij')),
      fotoRaster);

    // opmerkingen
    var nieuw = el('textarea', { maxlength: 1000, placeholder: 'Opmerking (bv. asbest, steiger nodig, bereikbaarheid)', 'aria-label': 'Nieuwe opmerking' });
    var opm = el('div', { class: 'blok' }, el('h2', null, 'Opmerkingen'),
      el('div', { class: 'opmlijst' }, k.opmerkingen.map(function (o) {
        return el('div', { class: 'opm' + (o.lokaal ? ' lokaal' : '') }, o.tekst, el('div', { class: 'wie' }, o.lokaal ? 'op dit toestel, nog niet verstuurd' : rolNaam(o.rol) + ' ' + tijd(o.t)));
      })),
      nieuw, el('div', { class: 'ruimte' }),
      el('button', {
        class: 'knop hoofd', type: 'button', onclick: function () {
          var tekst = nieuw.value.trim();
          if (!tekst) { toast('Typ eerst een opmerking.'); return; }
          zetInWachtrij({ soort: 'opmerking', kozijn: kid, mid: nieuwId(), tekst: tekst });
          render(true);
        }
      }, 'Opmerking toevoegen'));

    return { getalVeld: getalVeld, keuzeVeld: keuzeVeld, blokken: blokken, ond: ond, roosters: roosters, houtBlok: houtBlok, roeden: roeden, fotos: fotos, opm: opm, tekenAan: tekenAan };
  }
  function kozijnScherm(kid) {
    var z = zicht(), p = z.project;
    var k = z.kozijnen.filter(function (x) { return x.id === kid; })[0];
    if (!k) return [kop(p.werknummer, '', '#/p/' + p.id), el('div', { class: 'inhoud' }, el('div', { class: 'fout-tekst' }, 'Dit kozijn bestaat niet (meer). Misschien is het op kantoor verwijderd.'))];
    var t = z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0];
    // 1.0 (wens 30): op de bouw terug naar waar je vandaan kwam (de gevel, het 3D of de lijst); vanuit het 3D of de lijst is het volgende kozijn het volgende in de lijst
    var terugB = (!isKantoor() || (S.terugNaar && /\/(allegevels|naast)$/.test(S.terugNaar.hash))) && S.terugNaar && S.terugNaar.hash.indexOf('#/p/' + p.id + '/') === 0 ? S.terugNaar : null;   // 1.1: ook kantoor terug naar Alle gevels
    var opT = terugB && !/\/t\//.test(terugB.hash) ? z.kozijnen : z.kozijnen.filter(function (x) { return x.tekening === k.tekening; });
    var idx = opT.indexOf(k), vorige = opT[idx - 1], volgende = opT[idx + 1];
    var nieuwStap = !isKantoor() && S.toevoegen && S.toevoegen.kid === kid;
    var zijde = zijdeVan(kid), kv = kozijnZijde(k, zijde);   // 0.5 wens 22: alles in beeld zoals de gekozen zijde het ziet
    var nodig = nodigVan(kv);
    var stVak = el('span', null, st(k.status));
    var nodigVak = el('div', { class: 'nodig-lijst' }), zijdeStand = el('span', { class: 'zijde-stand' });
    function werkBij() {
      var z2 = zicht(), k2 = z2.kozijnen.filter(function (x) { return x.id === kid; })[0];
      if (!k2) return;
      stVak.textContent = ''; stVak.appendChild(st(k2.status));
      nodigVak.textContent = k2.ontbreekt.length ? 'Nog nodig voor compleet: ' + k2.ontbreekt.join(', ') : 'Alles uit de lijst voor compleet is ingevuld.';
      zijdeStand.textContent = 'Ingemeten: ' + M.zijdeTekst(M.zijdeStatus(k2, compleetLijst()));
    }
    var B = kzBlokken(k, kv, zijde, nodig, werkBij), blokken = B.blokken, ond = B.ond, roosters = B.roosters, houtBlok = B.houtBlok, roeden = B.roeden, fotos = B.fotos, opm = B.opm;
    // de tekening met de maatvoering
    var keuze = setKeuze(), sets = huidigeSets(), bewerk = S.bewerk && S.bewerk.kid === kid ? S.bewerk.key : null;
    function opMaat(key) { openMaat(kid, M.opZijde(key, zijde)); }
    var tab = S.kzTab || 'maat';
    if (tab !== 'vorm') S.stretch = null;
    if (tab !== 'maat') S.kruisKies = null;
    if (tab !== 'extra') { S.roedeTek = false; S.roosterTek = false; }
    var tekenModus = S.vrij || S.stretch || S.kruisKies || S.roedeTek || S.roosterTek;   // dan is tikken in de tekening tekenen, geen maat invullen
    var schakel = el('div', { class: 'set-keuze', role: 'group', 'aria-label': 'Welke maten tonen' }, [['bi', 'Binnen sponning', 'Binnen'], ['bu', 'Buiten sponning', 'Buiten'], ['beide', 'Beide', 'Beide']].map(function (x) {
      return el('button', {
        type: 'button', class: (keuze === x[0] ? 'aan ' : '') + x[0], 'aria-pressed': keuze === x[0] ? 'true' : 'false',
        onclick: function () { S.setKeuze = x[0]; try { localStorage.setItem(SETKEUZE, x[0]); } catch (e) { } if (paneel) vulPaneel(); render(true); }
      }, el('i'), el('span', { class: 'lang' }, x[1]), el('span', { class: 'kort' }, x[2]));
    }));
    var r = kader(k.pts), vh = (r[3] - r[1]) / ((r[2] - r[0]) || 1), pm = k.plat && k.muur ? V.platMaat(t, k) : null, em = pm ? null : V.echteMaat(t, r);
    // 1.0 wens 42: Maatvoering = alleen de maten (geen onderdeel aanklikken); Vorm = alleen de vorm en de onderdelen (geen maatvakjes); Extra's zoals het was
    var tek = tekeningVak(kv, { sets: tab === 'vorm' ? [] : sets, breedte: tekBreedte(), nodig: nodig, opMaat: tekenModus || tab === 'vorm' ? null : opMaat, bewerk: bewerk, vrij: !!tekenModus, zijde: zijde, alleenVorm: tab === 'vorm',
      opOnderdeel: tekenModus || tab === 'maat' ? null : function (o) { onderdeelDialoog(k, o.soort, o, zijde); } });
    setTimeout(function () {   // alle tekeningen (op een smalle telefoon een per set)
      [].forEach.call(tek.querySelectorAll('svg.kz-tek'), function (sv) {
        if (S.vrij) vrijTekenen(sv, kid, zijde);
        else if (S.stretch) stretchSlepen(sv, kid, zijde);
        else if (S.kruisKies) kruisKlik(sv, kid, zijde);
        else if (S.roedeTek) roedeTekenen(sv, kid, zijde);
        else if (S.roosterTek) roosterTekenen(sv, kid, zijde);
      });
    }, 0);
    var vrijKnop = el('button', { class: 'knop klein' + (S.vrij ? ' aan' : ''), type: 'button', title: 'Trek een lijn in de tekening: recht = TS of TD, gebogen = boog', onclick: function () { S.vrij = !S.vrij; S.stretch = null; render(true); } }, S.vrij ? 'Vrij tekenen: aan' : 'Vrij tekenen');
    // wens 15: Stretch deel / Stretch geheel (tab Vorm); wens 20: Kruismaat (tab Maatvoering)
    function stretchKnop(s, tekst, titel) {
      return el('button', { class: 'knop klein' + (S.stretch === s ? ' aan' : ''), type: 'button', 'data-stretch': s, title: titel, onclick: function () { S.stretch = S.stretch === s ? null : s; S.vrij = false; render(true); } }, tekst);
    }
    var terugKnop = terugKnoppen(true);   // 1.0 wens 35: Terug en Opnieuw (ook voor + TS, + TO, boog, rooster bij Onderdelen)
    var kruisKnop = el('button', { class: 'knop klein' + (S.kruisKies ? ' aan' : ''), type: 'button', title: 'De twee diagonalen van een vak of van het hele kozijn', onclick: function () { if (S.kruisKies) { S.kruisKies = null; render(true); } else kruisDialoog(k, zijde); } }, S.kruisKies ? 'Kruismaat: tik een vak' : 'Kruismaat');
    // 1.1 wens 49: Inspreken (tab Maatvoering): maten en vakken; het blok komt onder de tekening en blijft open tot je hem weer uitzet
    var spraakKnop = el('button', { class: 'knop klein' + (S.spraakOpen ? ' aan' : ''), type: 'button', 'data-knop': 'inspreken', title: 'Maten en vakken inspreken (of typen): je krijgt eerst een voorstel, daarna Overnemen', onclick: function () { S.spraakOpen = !S.spraakOpen; if (!S.spraakOpen) spraakStop(); render(true); if (S.spraakOpen) { var a = document.querySelector('[data-blok=inspreken]'); if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' }); } } }, S.spraakOpen ? 'Inspreken: aan' : 'Inspreken');
    // 0.7 wens 13 en 14: roede en rooster tekenen (tab Extra's)
    var roedeKnop = el('button', { class: 'knop klein' + (S.roedeTek ? ' aan' : ''), type: 'button', 'data-knop': 'roede', title: 'Twee tikken (of een streep) in een vak: een roede erbij; de roeden in het vak worden gelijk verdeeld', onclick: function () { S.roedeTek = !S.roedeTek; S.roosterTek = false; render(true); } }, S.roedeTek ? 'Roede: aan' : 'Roede');
    var roosterKnop = el('button', { class: 'knop klein' + (S.roosterTek ? ' aan' : ''), type: 'button', 'data-knop': 'rooster', title: 'Tik in een vak (of trek een streep bovenin): ventilatierooster over de hele vakbreedte', onclick: function () { S.roosterTek = !S.roosterTek; S.roedeTek = false; render(true); } }, S.roosterTek ? 'Rooster: aan' : 'Rooster');
    var tekKnoppen = tab === 'vorm' ? [stretchKnop('deel', 'Stretch deel', 'Sleep een stuk van een zijde (tot een TS of TD); er komt een sprong in de omtrek'), stretchKnop('geheel', 'Stretch geheel', 'Sleep een hele zijde; TS en TD blijven staan'), vrijKnop].concat(terugKnop)
      : tab === 'maat' ? [spraakKnop, kruisKnop].concat(terugKnop) : tab === 'extra' ? [roedeKnop, roosterKnop].concat(terugKnop) : [vrijKnop];
    var tekUitleg = S.vrij ? 'Vrij tekenen: trek met de vinger of muis een lijn in de tekening. Recht en liggend = tussendorpel, recht en staand = tussenstijl (hij sluit aan op de kozijnlijn of een TS/TD), gebogen = boog (bovenop of binnen de hoogte, de app maakt er een nette boog van). Daarna Vrij tekenen uit om maten in te vullen.'
      : S.stretch === 'deel' ? 'Stretch deel: pak een stuk van een zijde (tussen de hoek en een TS of TD) en sleep het. Alleen dat stuk gaat mee; er komt een sprong in de omtrek met een eigen maat. Terug op een lijn met de buren = de sprong is weer weg. Een TS of TD kun je ook verslepen. In de buurt van een rand, hoek of TS/TD springt hij erop (stippellijn).'
        : S.stretch === 'geheel' ? 'Stretch geheel: pak een zijde en sleep hem; de hele zijde gaat mee. TS en TD blijven op hun plek staan (tenzij ze buiten de nieuwe rand vallen). Een TS of TD kun je ook verslepen. In de buurt van een rand, hoek of TS/TD springt hij erop (stippellijn).'
          : S.kruisKies ? 'Kruismaat: tik het vak aan waarvan je de diagonalen meet.'
            : S.roedeTek ? 'Roede: tik twee punten in een vak (of trek een streep), liggend of staand; ruw is goed. De app zet de roede netjes: alle roeden in dat vak gelijk verdeeld. Klaar? Tik nog een keer op Roede.'
              : S.roosterTek ? 'Rooster: tik in een vak (of trek een streep bovenin). Het ventilatierooster komt over de hele vakbreedte, boven in het glas. Tik daarna op het rooster voor de plek (op het kozijn, in de tussendorpel) en de hoogte.' : null;
    var tekBlok = el('div', { class: 'blok tek-blok' },
      el('div', { class: 'tek-kop' }, el('h2', null, tab === 'vorm' ? 'Vorm' : tab === 'extra' ? 'Tekening' : 'Maatvoering', el('span', { class: 'zacht' }, tab === 'vorm' ? 'zonder maten' : 'in mm')), tekKnoppen, tab === 'vorm' ? null : schakel),
      tekUitleg ? el('div', { class: 'info klein' }, tekUitleg) : null,
      el('div', { class: 'tek-raster' },
        el('div', { class: 'tek-links' }, tek),
        tab === 'vorm' ? el('div', { class: 'tek-rechts' }, el('p', { class: 'zacht klein' }, 'Hier bepaal je de vorm en de onderdelen: tik een TS of TD aan (positie, breedte, afwijkende diepte), tik een vak voor de vulling, of gebruik Stretch, Vrij tekenen en de knoppen bij Vorm en onderdelen. De maten (ook de positie van een TS of TD in mm) vul je in bij Maatvoering.')) : el('div', { class: 'tek-rechts' },
          maatChips(kv, nodig, opMaat, bewerk, zijde),
          el('p', { class: 'zacht klein tek-uitleg' }, 'Tik op een maat om hem in te vullen; Volgende gaat rondom naar de volgende lege maat. Geel = nog nodig. Tik op een TS of TD om de positie in te vullen, op een vak om de vulling te wijzigen. Vorm, vakken en vullingen uit de tekening (b : h = 1 : ' + (vh * (k.ky || 1)).toLocaleString('nl-NL', { maximumFractionDigits: 2 }) + '), geen maat' + (em ? '; uit de schaal ≈ ' + getal(em[0]) + ' x ' + getal(em[1]) + ' mm' : '') + (pm ? '; breedte langs de muur uit de schaal ≈ ' + getal(pm[0]) + ' mm' : '') + '.'),
          nodigVak, el('div', { class: 'zacht klein' }, zijdeStand), controleVak(kv))));
    werkBij();

    // wens 21/22: tabbladen bovenaan, de velden van het gekozen tabblad, onderin vorig / terug naar tekening / volgend
    var zKnop = zijdeKnop(zijde, function (z) {
      if (paneel) { if (!bewaarMaat()) return; sluitPaneel(); }
      zetZijde(kid, z); S.kruisKies = null;
      render(true);
      // 1.2.2 (wens 72): geen melding, de tekening laat het zien
    }, 'in-tabs');
    var tabs = el('div', { class: 'kz-tabs', role: 'tablist', 'aria-label': 'Onderdelen van het invulblad' }, [['maat', 'Maatvoering'], ['vorm', 'Vorm'], ['extra', 'Extra' + String.fromCharCode(39) + 's'], ['opm', 'Opmerkingen']].map(function (x) {
      return el('button', { type: 'button', role: 'tab', class: tab === x[0] ? 'aan' : '', 'aria-selected': tab === x[0] ? 'true' : 'false', 'data-tab': x[0], onclick: function () { S.kzTab = x[0]; render(true); } }, x[1],
        x[0] === 'opm' && (k.opmerkingen.length + k.fotos.length) ? el('span', { class: 'tel' }, String(k.opmerkingen.length + k.fotos.length)) : null);
    }), el('button', { type: 'button', class: 'foto-knop', 'aria-label': 'Foto bij dit kozijn', onclick: function () { fotoMenu(k); } }, 'Foto'));
    var midden;
    if (tab === 'vorm') midden = [el('p', { class: 'zacht klein' }, 'Klopt de vorm niet? Pas hem hier eerst aan: boog, TD, TS of vrij tekenen. Tik een TS of TD aan voor de positie, de breedte en een afwijkende diepte.'), tekBlok, ond];
    else if (tab === 'extra') midden = [tekBlok, el('div', { class: 'kz-raster' }, el('div', null, roeden, roosters), el('div', null, houtBlok))];   // 0.7: met de tekening, om roeden en roosters te tekenen
    else if (tab === 'opm') midden = el('div', { class: 'kz-raster' }, el('div', null, opm), el('div', null, fotos));
    else midden = [tekBlok, S.spraakOpen ? spraakBlok(kid, t) : ingesprokenLijst(k), el('div', { class: 'kz-raster' }, el('div', null, blokken.slice(0, 2)), el('div', null, blokken.slice(2)))];
    if (tab !== 'maat' && spraakNu) spraakStop();   // 1.1: de microfoon gaat uit buiten de tab Maatvoering
    return [kop('Kozijn ' + k.merk, p.werknummer + (t ? ' · ' + t.naam : ''), t ? '#/p/' + p.id + '/t/' + t.id : '#/p/' + p.id),
      el('div', { class: 'inhoud' + (zijde === 'binnen' ? ' vanuit-binnen' : '') },
        el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: '#/p/' + p.id }, p.werknummer), t ? [' / ', el('a', { href: '#/p/' + p.id + '/t/' + t.id }, t.naam)] : null),
        nieuwStap ? el('div', { class: 'toevoeg-balk', 'data-stap': '2' }, el('div', { class: 'stappen' }, el('span', null, '1 Vorm'), el('span', { class: 'aan' }, '2 Vulling en maten'), el('span', null, '3 Plek')),
          el('span', { class: 'klein' }, 'Tik in de tekening op een vak voor de vulling; vul de maten in.'),
          el('button', { class: 'knop goud', type: 'button', 'data-knop': 'naar-plek', onclick: function () { if (paneel) { if (!bewaarMaat()) return; sluitPaneel(); } eerstOpslaan().then(function () { ga('#/p/' + p.id + '/plek/' + kid); }); } }, 'Volgende: plek')) : null,
        el('div', { class: 'kz-kop' }, el('span', { class: 'merk' }, k.merk), stVak,
          k.bouw ? el('span', { class: 'kz-label nieuw' }, 'nieuw op de bouw') : k.vv ? el('span', { class: 'kz-label vervalt' }, 'vervalt') : null,
          t && !t.los && !terugB ? el('button', { class: 'knop klein hoofd', type: 'button', onclick: terugNaarTekening }, 'Opslaan, terug naar ' + t.naam) : null,
          k.bouw && !isKantoor() && t && t.los && !nieuwStap ? el('button', { class: 'knop klein', type: 'button', 'data-knop': 'plek-geven', onclick: function () { S.toevoegen = null; ga('#/p/' + p.id + '/plek/' + kid); } }, 'Plek geven') : null,
          isKantoor() ? el('button', { class: 'knop klein', type: 'button', onclick: function () { afdrukken([k], z); } }, 'Afdrukken') : null,
          // 0.6 wens 18: een kozijn van kantoor kan de bouw niet verwijderen, wel op vervalt zetten; een eigen nieuw kozijn wel verwijderen
          !k.bouw && (p.fase || 'voorbereiding') !== 'voorbereiding' ? el('button', { class: 'knop klein', type: 'button', 'data-knop': 'vervalt', onclick: function () { vervaltDialoog(k); } }, k.vv ? 'Toch aanwezig' : 'Vervalt / niet aanwezig') : null,
          k.bouw && !isKantoor() ? el('button', { class: 'knop klein gevaar', type: 'button', onclick: function () { kozijnWeg(k); } }, 'Verwijderen') : null),
        // 1.0 (wens 32): de fase bovenaan het invulblad (kantoor kan hem hier met de hand zetten); wens 30: later op de bouw toegevoegd, door wie en wanneer
        el('div', { class: 'kz-fase rij' }, el('span', { class: 'zacht klein' }, 'Fase:'), faseChip(k), k.wasMerk && k.wasMerk.length ? el('span', { class: 'zacht klein was-merk', title: 'Opnieuw gemerkt na de vrijgave; een rapport van een eerdere opname gebruikt het oude merk' }, 'was ' + k.wasMerk.join(', ')) : null,
          isKantoor() && (z.fasen || []).length ? el('select', { 'aria-label': 'Fase met de hand', 'data-fase-hand': '1', onchange: function (e) { faseHand([kid], e.target.value); } },
            el('option', { value: '', selected: !k.fase }, 'volgt het vlak'), (z.fasen || []).map(function (f) { return el('option', { value: f.id, selected: k.fase === f.id }, f.naam + ' (met de hand)'); }),
            el('option', { value: FA.GEEN, selected: k.fase === FA.GEEN }, 'geen fase (met de hand)')) : null,
          k.bouw ? el('span', { class: 'zacht klein bouw-van' }, 'later op de bouw toegevoegd' + (k.bouwVan ? ' · ' + (k.bouwVan.door || '') + ' ' + tijd(k.bouwVan.tijd) : '') + (t && t.los ? ' · nog zonder plek' : '')) : null),
        k.vv ? el('div', { class: 'let vervalt-melding' }, 'Vervalt / niet aanwezig' + (k.vv.opm ? ': ' + k.vv.opm : '') + ' (' + rolNaam(k.vv.rol) + ' ' + tijd(k.vv.t) + '). Dit kozijn telt niet mee bij wat nog mist.') : null,
        (function () {   // wens 16: wat je op het werk verandert, zie je meteen terug
          var aw = (p.fase || 'voorbereiding') !== 'voorbereiding' && !k.bouw && !k.vv ? afwVan(k, t) : [];
          return aw.length ? el('div', { class: 'afw-vak' }, el('b', null, 'Anders dan de voorbereiding: '), aw.map(function (a) { return a.tekst; }).join(' · ')) : null;
        })(),
        // 0.7 (wens 11-rest): de melding blijft staan tot de hoogte gemeten is
        k.plat && O.gemeten(k).h === null ? el('div', { class: 'let plat-melding' }, el('b', null, 'Uit de plattegrond: hoogte en vorm nog open. '), 'De breedte en de TS staan in verhouding' + (k.muur ? ', links en rechts gezien van buiten (het pijltje in de plattegrond)' : '') + '. Vul de hoogte in (dan rekt het aanzicht mee) en maak de vorm af in tab Vorm: Stretch deel of geheel (bv. een hoger zijlicht), een TO, TS of boog.') : null,
        k.plat && O.gemeten(k).h !== null ? el('div', { class: 'zacht klein plat-klaar' }, 'Uit de plattegrond' + (k.muur ? ' (links en rechts gezien van buiten)' : '') + '; de hoogte is gemeten. De vorm pas je aan in tab Vorm.') : null,
        zijde === 'binnen' ? el('div', { class: 'zijde-banner', role: 'status' }, 'Gezien vanuit binnen', el('span', null, 'gespiegeld · de maten van binnen')) : null,
        el('div', { class: 'kz-tabrij' }, zKnop, tabs),
        midden,
        el('div', { class: 'kz-nav' },
          vorige ? el('button', { class: 'knop', type: 'button', onclick: function () { ga('#/p/' + p.id + '/k/' + vorige.id); } }, '← ' + vorige.merk) : el('span'),
          terugB ? el('button', { class: 'knop terug-tek', type: 'button', onclick: terugNaarBron }, terugB.tekst) : t ? el('button', { class: 'knop terug-tek', type: 'button', onclick: terugNaarTekening }, 'Terug naar tekening') : el('span'),
          volgende ? el('button', { class: 'knop hoofd', type: 'button', onclick: function () { ga('#/p/' + p.id + '/k/' + volgende.id); } }, volgende.merk + ' →') : el('span')))];
    /** Wens 8 en 10: opslaan en terug naar de gevel met de kozijnen; het kozijn van net is daar dikker omrand. */
    function terugNaarTekening() {
      if (paneel) { if (!bewaarMaat()) return; sluitPaneel(); }
      S.laatst = kid;
      (S.wachtrij.length ? synchroniseer(true) : Promise.resolve()).then(function () { ga('#/p/' + p.id + '/t/' + t.id); });
    }
    /** 1.0: opslaan en terug naar waar je vandaan kwam (de gevel, het 3D of de lijst). */
    function terugNaarBron() {
      if (paneel) { if (!bewaarMaat()) return; sluitPaneel(); }
      S.laatst = kid;
      (S.wachtrij.length ? synchroniseer(true) : Promise.resolve()).then(function () { ga(terugB.hash); });
    }
  }
  // ------------------------------------------------------------------ 1.2 (wens 54-57): het invulblad op de telefoon voor de bouw, het "werkvlak"
  // Bovenin een balk met pictogrammen, in het midden groot de schets (vast), onderin de categorieen Vorm, Maatvoering, Extra's, Opmerkingen met daarboven
  // een strook keuzes. Een maat vul je in op een eigen cijferblok dat de strook en de categorieen tijdelijk vervangt. De pagina scrolt nooit;
  // Extra's, Opmerkingen, de lijst met alle maten en Klaar staan in een paneel over de schets dat zelf scrolt.
  // Zelfde gegevens als het invulblad op de pc (zetInWachtrij, dezelfde sleutels, vanuit binnen met 'vb.'); niets nieuws in de opslag.
  // Alleen voor de rol bouw op een smal scherm (tot 760 px); instelling "Invullen op de telefoon: zoals op de pc" zet het uit (op dit toestel).
  var TWINST = 'inmeten-telefoon';
  function twInst() { if (!S.twInst) { try { S.twInst = JSON.parse(localStorage.getItem(TWINST) || '{}') || {}; } catch (e) { S.twInst = {}; } } return S.twInst; }
  function zetTwInst(x, w) { twInst()[x] = w; try { localStorage.setItem(TWINST, JSON.stringify(S.twInst)); } catch (e) { } }
  /** 1.2.1 (B5): een telefoon, ook dwars: smal (tot 760 px), of een aanraakscherm waarvan de kleinste zijde hooguit 500 px is (dwars 852 x 393, 915 x 412, 740 x 360).
      Een pc met een muis houdt de pc-opmaak, ook in een smal of laag venster boven 760 px. */
  function telefoonScherm() {
    if (smal()) return true;
    var w = document.documentElement.clientWidth || window.innerWidth, h = window.innerHeight || document.documentElement.clientHeight, grof = false;
    try { grof = matchMedia('(pointer: coarse)').matches || (matchMedia('(hover: none)').matches && navigator.maxTouchPoints > 0); } catch (e) { }
    return grof && Math.min(w, h) <= 500 && Math.max(w, h) <= 1100;
  }
  /** 1.2.1 (B18): op de telefoon heet het invulblad het werkvlak */
  function vlakNaam() { return werkvlakBouw() ? 'het werkvlak' : 'het invulblad'; }
  /** 1.2.3 (wens 83, plan punt 6): de rol bepaalt de opmaak, niet de schermmaat. Bouw = de schermen in de stijl van het werkvlak, ook op de pc (in een kolom);
      de instelling "Zoals op de pc" zet het uit (op dit toestel). */
  function telefoonBouw() { return ROL === 'BOUW' && twInst().blad !== 'pc'; }
  /** 1.2.2 (wens 75): het werkvlak voor de bouw op elk scherm, ook de pc (in een kolom); de instelling "Zoals op de pc" zet het uit. */
  function werkvlakBouw() { return ROL === 'BOUW' && twInst().blad !== 'pc'; }
  // pictogrammen (24 x 24, lijnen in de tekstkleur)
  var TWPAD = {
    tekening: 'M3 21V9l9-6 9 6v12H3zM8 21v-6h8v6M8 11h2M14 11h2', vorig: 'M15 5l-7 7 7 7', volgend: 'M9 5l7 7-7 7', terug: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3',
    opnieuw: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h3', klaar: 'M4 12.5l5 5L20 6.5', zoom: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6',
    uitzoom: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L21 21M7.5 10.5h6', lijst: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
    vorm: 'M4 3h16v18H4zM4 12h16M12 12v9', maat: 'M3 8h18M3 5v6M21 5v6M3 16h18M7 14v4M11 14v4M15 14v4', extra: 'M5 4h14v16H5zM9 4v16M15 4v16M5 10h14', opm: 'M4 4h16v12H9l-5 4V4zM8 8h8M8 12h5',
    breedte: 'M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3M3 5v14M21 5v14', hoogte: 'M12 3v18M9 6l3-3 3 3M9 18l3 3 3-3M5 3h14M5 21h14', to: 'M5 3h14v18H5zM5 9h14M2 9h2M20 9h2',
    kruis: 'M5 3h14v18H5zM5 21L19 3M5 3l14 18', sponning: 'M4 4h16v16H4zM8 8h8v8H8z', dagkant: 'M3 4h6v16H3zM9 8h12M9 16h12', mat: 'M4 7l8-4 8 4-8 4-8-4zM4 7v10l8 4 8-4V7',
    boogop: 'M5 20V10a7 6 0 0 1 14 0v10H5z', boogin: 'M5 20V3h14v17H5zM5 12a7 7 0 0 1 14 0', vrij: 'M4 20c3-1 4-5 7-8s6-5 9-8M4 20l3-.5', plusto: 'M4 4h12v16H4zM4 12h12M19 9v6M16 12h6', plusts: 'M4 4h12v16H4zM10 4v16M19 9v6M16 12h6',
    vakken: 'M4 3h16v18H4zM4 11h16M8 15l3 3 5-6', stretch: 'M4 4h10v16H4zM14 12h7M18 9l3 3-3 3', hout: 'M3 7h18v4H3zM3 13h18v4H3zM7 7v4M15 13v4', roede: 'M5 3h14v18H5zM12 3v18M5 12h14',
    rooster: 'M5 3h14v18H5zM7 5h10v3H7zM8 6.5h8', opmerking: 'M4 4h16v12H9l-5 4V4z', foto: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z',
    galerij: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9h.01', velden: 'M4 5h16M4 12h16M4 19h10', ond: 'M4 6h16M4 12h16M4 18h16M8 4v4M14 10v4M10 16v4',
    menu: 'M12 5h.01M12 12h.01M12 19h.01', balk: 'M4 6h16M4 12h16M4 18h16', map: 'M3 6h6l2 2h10v11H3z', instel: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
    oog: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z', rapport: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7', inlezen: 'M12 15V3M7 10l5 5 5-5M5 14v6h14v-6', wissel: 'M4 8h13l-3-3M20 16H7l3 3',
    delen: 'M12 3v12M7 8l5-5 5 5M5 14v6h14v-6', terugpijl: 'M19 12H5M11 6l-6 6 6 6', plus: 'M12 5v14M5 12h14', sluit: 'M6 6l12 12M18 6L6 18',
    weg: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6', vormnieuw: 'M4 20V9h7V4h9v16H4zM14 9l3-3'   // 1.2.4: prullenbak, vorm opnieuw tekenen
  };
  function twIco(n) { var s = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'tw-ico' }); s.appendChild(svg('path', { d: TWPAD[n] || '', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); return s; }
  function twMic() {
    var s = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'tw-ico' });
    s.appendChild(svg('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3, fill: 'currentColor' }));
    s.appendChild(svg('path', { d: 'M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7', stroke: 'currentColor', 'stroke-width': 2, fill: 'none', 'stroke-linecap': 'round' }));
    return s;
  }
  function twKnop(ico, label, op, a) {
    var o = { type: 'button', class: 'tw-ic', 'aria-label': label, title: label, onclick: op }, x;
    for (x in (a || {})) if (a.hasOwnProperty(x)) o[x] = a[x];
    o.class = 'tw-ic' + (a && a.class ? ' ' + a.class : '');
    return el('button', o, typeof ico === 'string' ? twIco(ico) : ico);
  }

  /** De sleutels van een set in de volgorde "zoals je meet" (V127): breedte boven, midden, onder; hoogte links, midden, rechts; de pijl van een boog;
      de kettingmaten (TS en TO); de sprongen. Met de instelling "rondom" de volgorde van de pc (met de klok mee). */
  function twSetKeys(kv, set) {
    var m = kv.maten || matenVan(kv), p = set === 'bi' ? '' : 'bu_', r;
    if (twInst().volgorde === 'rondom') return maatVolgorde(kv, [set]).filter(function (s) { return !/^diag_/.test(s) && !/\.(d1|d2|h|b)$/.test(s); });
    r = [p + 'b_boven', p + 'b_midden', p + 'b_onder', p + 'h_links', p + 'h_midden', p + 'h_rechts'];
    kv.onderdelen.forEach(function (o) { if (o.soort === 'Ronding/boog') r.push('o.' + o.id + (set === 'bi' ? '.pijl' : '.bu_pijl')); });
    ['boven', 'onder', 'links', 'rechts'].forEach(function (z) { r = r.concat(kettingSleutels(set, z, m.zg[z])); });
    ZIJDEN.forEach(function (z) { ((m.sprong || {})[z] || []).forEach(function (t) { r.push('s.' + set + '.' + z + '.' + t); }); });
    return r;
  }
  /** De maten die bij geen set horen: de diagonalen en de kruismaten. */
  function twKruisKeys(kv) {
    var r = ['diag_1', 'diag_2'];
    kv.onderdelen.forEach(function (o) { if (o.soort === 'Kruismaat') r.push('o.' + o.id + '.d1', 'o.' + o.id + '.d2'); });
    return r;
  }
  /** Rooster- en roedematen (tab Extra's). */
  function twExtraKeys(kv) {
    var r = [];
    kv.onderdelen.forEach(function (o) { if (o.soort === 'Ventilatierooster') r.push('o.' + o.id + '.h', 'o.' + o.id + '.b'); });
    chipSleutels(kv).forEach(function (c) { if (/\.r[sl]\d$/.test(c[0])) r.push(c[0]); });
    return r;
  }
  var TW_DAG = ['dagkant_binnen', 'dagkant_buiten', 'onder_soort', 'borstwering_h', 'vensterbank', 'vensterbank_d', 'waterslag', 'waterslag_d'];
  var TW_MAT = ['materiaal', 'profiel_b', 'profiel_d', 'sponning', 'aanslag'];
  function twVeldKeys(kv, l) { return l.filter(function (s) { var v = veldDef(s); return v && geldt(kv, v); }); }
  /** De volgorde van Volgende: de set die open staat (V128: buiten sponning alleen als je hem aantikt; met de instelling "binnen en buiten" ook de andere),
      dan de diagonalen en kruismaten, de dagkanten en de onderzijde, het bestaande kozijn, de roosters. */
  function twVolgorde(kv, set) {
    var sets = twInst().sets === 'beide' ? (set === 'bu' ? ['bu', 'bi'] : ['bi', 'bu']) : [set], r = [];
    sets.forEach(function (s) { r = r.concat(twSetKeys(kv, s)); });
    return r.concat(twKruisKeys(kv), twVeldKeys(kv, TW_DAG), twVeldKeys(kv, TW_MAT), twExtraKeys(kv));
  }
  function twAlleKeys(kv) { return twSetKeys(kv, 'bi').concat(twSetKeys(kv, 'bu'), twKruisKeys(kv), twVeldKeys(kv, TW_DAG), twVeldKeys(kv, TW_MAT), twExtraKeys(kv)); }
  /** De set van een sleutel ('bi', 'bu') of '' (diagonaal, kruismaat, veld). */
  function twSetVan(key) {
    var s = String(key || '');
    if (/^bu_/.test(s) || /^k\.bu\./.test(s) || /^s\.bu\./.test(s) || /\.bu_pijl$/.test(s)) return 'bu';
    if (/^[bh]_(boven|onder|midden|links|rechts)$/.test(s) || /^k\.bi\./.test(s) || /^s\.bi\./.test(s) || /\.pijl$/.test(s)) return 'bi';
    return '';
  }
  /** Wat de maat is, kort (Breedte boven) en de uitleg eronder (binnen sponning · vanuit buiten). */
  function twLabel(kv, key, zijde) {
    var d = veldDef(key), u = maatUitleg(kv, key), t = (u.tekst || '').replace(' (hoofdmaat)', '').replace(' (op de hartlijn)', '');
    if (d && !M.isDyn(key) && !u.set) t = d.label;
    var delen = t.split(' · '), n0 = RE_KETTING.test(key) && delen.length > 1 ? 2 : 1, w0 = delen.slice(0, n0).join(', ').replace(/ \(vanaf [a-z]+\)/, ''), wat = w0.charAt(0).toUpperCase() + w0.substring(1), rest = delen.slice(n0);
    if (u.set) rest.unshift(SETNAAM[u.set].toLowerCase());
    if (M.isZijdeMaat(key)) rest.push(zijde === 'binnen' ? 'vanuit binnen' : 'vanuit buiten');
    return { wat: wat, sub: rest.join(' · '), soort: d ? d.soort : 'getal', def: d };
  }
  /** De voorbereiding (V129): de maat uit de schaal van de gevel, alleen als het kan (geen boog bij hoogtes). */
  function twVoorb(kv, key, em) {
    if (!em) return null;
    var boog = kv.onderdelen.some(function (o) { return o.soort === 'Ronding/boog'; }) || kv.vorm === 'rond', r;
    if (/^(bu_)?b_(boven|onder|midden)$/.test(key)) return em[0];
    if (/^(bu_)?h_(links|rechts|midden)$/.test(key)) return boog ? null : em[1];
    if (key === 'diag_1' || key === 'diag_2') return boog ? null : Math.round(Math.hypot(em[0], em[1]));
    r = RE_KETTING.exec(key);
    if (r) {
      var gr = (kv.maten || matenVan(kv)).zg[r[2]] || [], toks = gr.map(function (g) { return g.tok; }), a = toks.indexOf(r[3]), b = toks.indexOf(r[4]), hor = r[2] === 'boven' || r[2] === 'onder';
      if (a < 0 || b < 0 || (!hor && boog)) return null;
      return Math.round(Math.abs(gr[b].f - gr[a].f) * (hor ? em[0] : em[1]));
    }
    return null;
  }
  function twAfw(d) { if (d === null || d === undefined) return ''; var a = Math.abs(d); return a <= 10 ? 'd-ok' : a <= 30 ? 'd-let' : 'd-fout'; }
  function twD(d) { return d === 0 ? '0' : (d > 0 ? '+' : '−') + getal(Math.abs(d)); }
  /** 1.2.1 (B3, B21): de maten onderling. Breedte boven/midden/onder en hoogte links/midden/rechts (per set): verschil > 10 mm oranje, > 30 mm rood
      (dezelfde grenzen als het verschil met de voorbereiding). De diagonalen: D1 en D2 onderling, en tegen breedte en hoogte (een diagonaal moet passen
      bij het kozijn; bij een boog alleen: hij kan niet korter zijn dan de breedte of de hoogte). nuKey/nuW: een maat die nog getypt wordt.
      Geeft { per: { sleutel: 'let' | 'fout' }, regels: [{ ernst, keys, tekst }] }. Alleen tonen: niets wordt afgekeurd. */
  function ernstVan(d) { var a = Math.abs(d); return a > 30 ? 'fout' : a > 10 ? 'let' : ''; }
  function twControle(kv, nuKey, nuW) {
    var per = {}, regels = [], boog = kv.vorm === 'rond' || kv.onderdelen.some(function (o) { return o.soort === 'Ronding/boog'; });
    function w(s) { return s === nuKey && nuW !== undefined ? nuW : heel(waarde(kv, s)); }
    function zet(s, e) { if (e && per[s] !== 'fout') per[s] = e; }
    function rang(e) { return e === 'fout' ? 2 : e === 'let' ? 1 : 0; }
    function groep(keys, naam, namen) {
      var gevuld = keys.filter(function (s) { return w(s) !== null; });
      if (gevuld.length < 2) return;
      var vals = gevuld.map(w), mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals), e = ernstVan(mx - mn);
      if (!e) return;
      var med = vals.length === 3 ? vals.slice().sort(function (a, b) { return a - b; })[1] : null;
      gevuld.forEach(function (s) { var x = w(s); if (med === null) zet(s, e); else if (Math.abs(x - med) > 10) zet(s, ernstVan(x - med)); });
      regels.push({ ernst: e, keys: gevuld, tekst: naam + ': ' + gevuld.map(function (s) { return namen[keys.indexOf(s)] + ' ' + getal(w(s)); }).join(', ') + ' (verschil ' + getal(mx - mn) + ' mm)' });
    }
    function mid(keys) { var v = keys.map(w).filter(function (x) { return x !== null; }).sort(function (a, b) { return a - b; }); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; }
    ['bi', 'bu'].forEach(function (set) {
      var p = set === 'bi' ? '' : 'bu_', sn = set === 'bi' ? 'binnen sp.' : 'buiten sp.';
      groep([p + 'b_boven', p + 'b_midden', p + 'b_onder'], 'Breedte ' + sn, ['boven', 'midden', 'onder']);
      if (boog) groep([p + 'h_links', p + 'h_rechts'], 'Hoogte ' + sn, ['links', 'rechts']);   // bij een boog is de hoogte in het midden anders
      else groep([p + 'h_links', p + 'h_midden', p + 'h_rechts'], 'Hoogte ' + sn, ['links', 'midden', 'rechts']);
    });
    function diag(k1, k2, naam, maten) {
      var a = w(k1), b = w(k2);
      if (a !== null && b !== null) { var e = ernstVan(a - b); if (e) { zet(k1, e); zet(k2, e); regels.push({ ernst: e, keys: [k1, k2], tekst: naam + ': D1 ' + getal(a) + ', D2 ' + getal(b) + ' (verschil ' + getal(Math.abs(a - b)) + ' mm: scheef?)' }); } }
      if (!maten) return;
      [[k1, a], [k2, b]].forEach(function (x) {
        if (x[1] === null) return;
        var best = null;
        maten.forEach(function (bh) { if (bh[0] === null || bh[1] === null) return; var d = boog ? (x[1] < Math.max(bh[0], bh[1]) ? x[1] - Math.max(bh[0], bh[1]) : 0) : x[1] - Math.round(Math.hypot(bh[0], bh[1])); if (best === null || Math.abs(d) < Math.abs(best.d)) best = { d: d, b: bh[0], h: bh[1] }; });
        if (!best) return;
        var e2 = Math.abs(best.d) > 40 ? 'fout' : Math.abs(best.d) > 15 ? 'let' : '';
        if (!e2) return;
        zet(x[0], e2);
        regels.push({ ernst: e2, keys: [x[0]], tekst: (x[0] === k1 ? 'D1 ' : 'D2 ') + getal(x[1]) + (boog ? ' is korter dan de breedte of de hoogte (' + getal(best.b) + ' x ' + getal(best.h) + ')' : ' past niet bij ' + getal(best.b) + ' x ' + getal(best.h) + ' (verwacht ' + getal(Math.round(Math.hypot(best.b, best.h))) + ', ' + twD(best.d) + ')') });
      });
    }
    diag('diag_1', 'diag_2', 'Diagonalen', [[mid(['b_boven', 'b_midden', 'b_onder']), mid(['h_links', 'h_midden', 'h_rechts'])], [mid(['bu_b_boven', 'bu_b_midden', 'bu_b_onder']), mid(['bu_h_links', 'bu_h_midden', 'bu_h_rechts'])]]);
    kv.onderdelen.forEach(function (o) {
      if (o.soort !== 'Kruismaat') return;
      var p = 'o.' + o.id + '.';
      if (o.vx !== undefined && o.vx !== '') {   // 1.2.6 (wens 85): de vakmaten onderling, en de diagonalen tegen de breedte en hoogte van het vak
        groep([p + 'b_boven', p + 'b_midden', p + 'b_onder'], 'Vak breedte', ['boven', 'midden', 'onder']);
        groep([p + 'h_links', p + 'h_midden', p + 'h_rechts'], 'Vak hoogte', ['links', 'midden', 'rechts']);
        var bv = mid([p + 'b_boven', p + 'b_midden', p + 'b_onder']), hv = mid([p + 'h_links', p + 'h_midden', p + 'h_rechts']);
        diag(p + 'd1', p + 'd2', 'Kruismaat', bv !== null && hv !== null ? [[bv, hv]] : null);
      } else diag(p + 'd1', p + 'd2', 'Kruismaat', null);
    });
    regels.sort(function (a, b) { return rang(b.ernst) - rang(a.ernst); });
    return { per: per, regels: regels, ergst: regels.length ? regels[0].ernst : '' };
  }
  /** De ergste controle van een kozijn over beide zijden (voor de lijst): 'fout', 'let' of ''. */
  function nametenVan(k) {
    var e = twControle(k).ergst;
    if (e !== 'fout' && M.heeftZijde(k, 'binnen')) { var e2 = twControle(kozijnZijde(k, 'binnen')).ergst; if (e2 === 'fout' || !e) e = e2 || e; }
    return e;
  }
  /** 1.2.1 (B4): per richting alle maten die anders zijn dan de voorbereiding (> 10 mm), de grootste eerst. */
  function voorbAfw(kv, em) {
    var r = [];
    if (!em) return r;
    [['bi', ''], ['bu', 'bu_']].forEach(function (sp) {
      [['Breedte', ['b_boven', 'b_midden', 'b_onder'], ['boven', 'midden', 'onder']], ['Hoogte', ['h_links', 'h_midden', 'h_rechts'], ['links', 'midden', 'rechts']]].forEach(function (g) {
        var l = [];
        g[1].forEach(function (s, i) { var key = sp[1] + s, vb = twVoorb(kv, key, em), x = heel(waarde(kv, key)); if (vb !== null && x !== null && Math.abs(x - vb) > 10) l.push({ naam: g[2][i], w: x, d: x - vb, vb: vb }); });
        if (!l.length) return;
        l.sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); });
        r.push({ ernst: twAfw(l[0].d) === 'd-fout' ? 'fout' : 'let', tekst: g[0] + ' ' + SETNAAM[sp[0]].toLowerCase() + ' (voorb. ' + getal(l[0].vb) + '): ' + l.map(function (x) { return x.naam + ' ' + getal(x.w) + ' (' + twD(x.d) + ')'; }).join(', ') });
      });
    });
    return r;
  }

  // de toestand van het werkvlak (alleen in het geheugen): kozijn, categorie, set, de open maat en wat er getypt is, het paneel over de schets
  function twStaat(kid) {
    if (!S.tw || S.tw.kid !== kid) {
      S.tw = { kid: kid, tab: 'maat', set: null, key: null, soort: null, buf: '', vers: true, vel: null, zoom: 1, pn: null, fout: '' };
      // 1.2.1 (B19): een getal dat nog getypt werd (zonder Volgende) staat na herladen weer in het vakje
      var bw = null; try { bw = JSON.parse(localStorage.getItem('inmeten-tw-buf') || 'null'); } catch (e) { bw = null; }
      if (bw && bw.kid === kid && bw.key && /^\d{1,5}$/.test(String(bw.buf || ''))) { S.tw.key = bw.key; S.tw.pn = 'getal'; S.tw.buf = String(bw.buf); S.tw.vers = false; S.tw.set = twSetVan(bw.key) || null; }
      else if (bw) try { localStorage.removeItem('inmeten-tw-buf'); } catch (e) { }
    }
    return S.tw;
  }
  function twKozijn(kid) { var k = kozijnNu(kid); return k ? { k: k, zijde: zijdeVan(kid), kv: kozijnZijde(k, zijdeVan(kid)) } : null; }
  /** Een maat (of keuze) openen in het paneel onderin. */
  function twOpen(key) {
    var tw = S.tw; if (!tw) return;
    if (tw.pn === 'getal' && !twBewaar()) { render(true); return; }
    var x = twKozijn(tw.kid); if (!x) return;
    var d = veldDef(key), soort = d && d.soort === 'keuze' ? 'keuze' : d && d.soort === 'hout' ? 'hout' : 'getal';
    if (soort === 'hout') { tw.pn = null; tw.tab = 'extra'; tw.vel = 'hout'; render(true); return; }
    var sv = twSetVan(key); if (sv) tw.set = sv;
    tw.key = key; tw.pn = soort; tw.buf = waarde(x.kv, key); tw.vers = true; tw.fout = ''; tw.vel = null;
    if (tw.tab !== 'maat' && !/\.(h|b|r[sl]\d)$/.test(key)) tw.tab = 'maat';
    render(true);
  }
  /** Het getal dat getypt is bewaren (zoals bewaarMaat op de pc). false = geen goed getal (dan blijft het paneel open met een melding). */
  function twBewaar() {
    var tw = S.tw;
    if (!tw || tw.pn !== 'getal' || !tw.key) return true;
    var x = twKozijn(tw.kid); if (!x) return true;
    var sk = M.opZijde(tw.key, x.zijde), w = String(tw.buf || '');
    if (w !== '' && (!/^\d+$/.test(w) || +w < 1 || +w > 20000)) { tw.fout = 'Alleen een heel getal in mm (1 tot 20.000).'; return false; }
    if (w !== '') w = String(+w);
    tw.fout = '';
    if (w !== '' && w !== waarde(x.k, sk)) twVakMaak(x, tw.key);   // 1.2.6 (wens 85): de eerste vakmaat maakt de kruismaat van het vak
    if (w !== waarde(x.k, sk)) zetInWachtrij({ soort: 'veld', kozijn: x.k.id, veld: sk, waarde: w, basis: basisVeld(x.k.id, sk) });
    try { localStorage.removeItem('inmeten-tw-buf'); } catch (e) { }
    return true;
  }
  function twKeuzeZet(key, c) {
    var tw = S.tw, x = twKozijn(tw.kid); if (!x) return;
    var sk = M.opZijde(key, x.zijde), nw = waarde(x.k, sk) === c ? '' : c;   // nog een keer tikken = wissen (zoals op de pc)
    zetInWachtrij({ soort: 'veld', kozijn: x.k.id, veld: sk, waarde: nw, basis: basisVeld(x.k.id, sk) });
    return nw;
  }
  /** De volgende lege nodige maat na vanKey (stap 1) of de vorige maat (stap -1). */
  function twZoek(vanKey, stap) {
    var tw = S.tw, x = twKozijn(tw.kid); if (!x) return null;
    var vg = twVolgorde(x.kv, twSetVan(vanKey) || tw.set), nodig = nodigVan(x.kv), n, i, j;
    if (stap < 0) {
      var l = vg.filter(function (s) { return nodig[s] || s === vanKey; });
      i = l.indexOf(vanKey);
      if (i < 0) { l = vg; i = l.indexOf(vanKey); }
      return i > 0 ? l[i - 1] : null;
    }
    var d1 = /^(o\.[^.]+\.)d1$/.exec(String(vanKey || ''));   // 1.2.1 (B11): na D1 van een kruismaat altijd D2
    if (d1 && !waarde(x.kv, d1[1] + 'd2')) return d1[1] + 'd2';
    var nl = vg.filter(function (s) { return nodig[s]; });
    n = nl.length; i = nl.indexOf(vanKey);
    if (i < 0) { var vi = vg.indexOf(vanKey); i = -1; if (vi >= 0) for (j = 0; j < nl.length; j++) if (vg.indexOf(nl[j]) < vi) i = j; }
    for (j = 1; j <= n; j++) { var s = nl[(((i + j) % n) + n) % n]; if (!waarde(x.kv, s)) return s; }
    return null;
  }
  function twVolgende() {
    var tw = S.tw;
    if (tw.pn === 'getal' && !twBewaar()) { twToon(); return; }
    var vl = twVakLijst() || twKruisLijst(), vi0 = vl ? vl.indexOf(tw.key) : -1;
    if (vi0 >= 0) {   // 1.2.6 (wens 85): in de vakmaatvoering de volgende lege maat van het vak; daarna het cijferblok dicht (het vak blijft open)
      var xv = twKozijn(tw.kid), nv = vl.slice(vi0 + 1).filter(function (s) { return !waarde(xv.kv, s); })[0];
      if (nv) { twOpen(nv); return; }
      tw.pn = null; tw.key = null; render(true);
      toast(tw.vakM ? 'Vak ' + (tw.vakM.vi + 1) + ': de maten staan erin. Vinkje = terug naar het kozijn.' : 'De kruismaten staan erin. Kruismaat uit = de andere maten weer in beeld.', 'ok');   // 1.2.6 (wens 90): ook bij Kruismaat aan
      return;
    }
    var van = tw.key, nx = twZoek(van, 1);
    if (nx) { twOpen(nx); return; }
    // 1.2.1 (B8): de set die open staat is klaar, maar de andere set is nodig voor compleet: Volgende loopt daar vanzelf heen
    var x = twKozijn(tw.kid), ander = tw.set === 'bi' ? 'bu' : 'bi', nd = x ? nodigVan(x.kv) : {};
    var eerste = x && twInst().sets !== 'beide' ? twSetKeys(x.kv, ander).filter(function (s) { return nd[s] && !waarde(x.kv, s); })[0] : null;
    if (eerste) { tw.set = ander; twOpen(eerste); toast('Nu ' + SETNAAM[ander].toLowerCase() + '.', 'ok'); return; }
    tw.pn = null; tw.key = null;
    render(true);
    toast('Alle nodige maten van ' + (x ? x.k.merk : 'dit kozijn') + ' zijn ingevuld.', 'ok');
  }
  function twVorige() {
    var tw = S.tw;
    if (tw.pn === 'getal' && !twBewaar()) { twToon(); return; }
    var vl = twVakLijst() || twKruisLijst(), vi0 = vl ? vl.indexOf(tw.key) : -1;
    if (vi0 >= 0) { if (vi0 > 0) twOpen(vl[vi0 - 1]); else { tw.pn = null; tw.key = null; render(true); } return; }   // 1.2.6 (wens 85)
    var v = twZoek(tw.key, -1);
    if (v) twOpen(v); else { tw.pn = null; tw.key = null; render(true); }
  }
  function twSluitPn() { var tw = S.tw; if (!tw) return true; if (tw.pn === 'getal' && !twBewaar()) { twToon(); return false; } tw.pn = null; tw.key = null; return true; }
  function twDruk(c) {
    var tw = S.tw; if (!tw || tw.pn !== 'getal') return;
    if (tw.vers) { tw.buf = ''; tw.vers = false; }
    if (tw.buf.length >= 5) return;
    tw.buf = (tw.buf === '0' ? '' : tw.buf) + c; tw.fout = '';
    twBufBewaar();
    twToon();
  }
  function twBufBewaar() {
    var tw = S.tw;
    try {
      if (tw && tw.pn === 'getal' && !tw.vers && tw.buf) localStorage.setItem('inmeten-tw-buf', JSON.stringify({ kid: tw.kid, key: tw.key, buf: tw.buf }));
      else localStorage.removeItem('inmeten-tw-buf');
    } catch (e) { }
  }
  function twWis() { var tw = S.tw; if (!tw || tw.pn !== 'getal') return; tw.buf = tw.vers ? '' : tw.buf.slice(0, -1); tw.vers = false; tw.fout = ''; twBufBewaar(); twToon(); }
  /** Het getal in het paneel en in de schets bijwerken (zonder alles opnieuw te tekenen). */
  function twToon() {
    var tw = S.tw, x = tw && twKozijn(tw.kid); if (!x) return;
    var g = document.querySelector('.tw-getal .w'); if (g) g.textContent = tw.buf;
    var sch = document.querySelector('.tw-getal'); if (sch) sch.classList.toggle('vers', !!tw.vers && !!tw.buf);
    var f = document.querySelector('.tw-pn .tw-fout'); if (f) { f.textContent = tw.fout || ''; f.classList.toggle('verborgen', !tw.fout); }
    var rv = document.querySelector('.tw-pn .tw-rv');
    if (rv) { rv.textContent = ''; voeg(rv, twRv(x, tw.key, tw.buf)); }
    var cv = document.querySelector('.tw-pn .tw-ctrl');
    if (cv) { cv.textContent = ''; voeg(cv, twCtrl(x, tw.key, tw.vers ? undefined : tw.buf)); }
    twKleur(document.querySelector('.tw-schets svg'), x, tw.key, tw.vers ? undefined : twGetypt(tw.buf));
    var tb = document.querySelector('.tw-top [data-knop=terug]'); if (tb) tb.disabled = !kanTerug(tw.kid) && !(tw.pn === 'getal' && !tw.vers);
    var sk = M.opZijde(tw.key, x.zijde);
    [].forEach.call(document.querySelectorAll('.tw-werkvlak [data-veld="' + sk + '"] .mvak-t'), function (t) { t.textContent = tw.buf || '–'; });
  }
  /** 1.2.1 (B3): wat er getypt wordt telt mee in de controle zodra het een echte maat kan zijn (3 cijfers of meer). */
  function twGetypt(buf) { buf = String(buf || ''); return buf.length >= 3 ? heel(buf) : null; }
  /** De regel(s) van de controle bij de maat die open staat (oranje of rood), voor het cijferblok. */
  function twCtrl(x, key, buf) {
    var c = twControle(x.kv, key, buf === undefined ? undefined : twGetypt(buf)), l = c.regels.filter(function (r) { return r.keys.indexOf(key) >= 0; });
    return l.slice(0, 2).map(function (r) { return el('div', { class: 'tw-melding twee ' + r.ernst }, r.tekst + (r.ernst === 'fout' ? '. Nameten?' : '')); });
  }
  /** 1.2.1 (B21): de vakjes in de schets houden hun kleur: oranje of rood bij een afwijking van de voorbereiding of een tegenstrijdige maat. */
  function twKleur(root, x, nuKey, nuW) {
    if (!root || !x) return;
    var c = twControle(x.kv, nuKey, nuW), em = twEm(x);
    [].forEach.call(root.querySelectorAll('.mvak.wv[data-veld]'), function (g) {
      var sk = g.getAttribute('data-veld'), key = x.zijde === 'binnen' ? sk.replace(/^vb\./, '') : sk, e = c.per[key] || '';
      var w = key === nuKey && nuW !== undefined ? nuW : heel(waarde(x.kv, key)), vb = w !== null ? twVoorb(x.kv, key, em) : null;
      if (vb !== null) { var a = twAfw(w - vb), e2 = a === 'd-fout' ? 'fout' : a === 'd-let' ? 'let' : ''; if (e2 === 'fout' || (e2 && !e)) e = e2; }
      g.classList.toggle('afw-let', e === 'let'); g.classList.toggle('afw-fout', e === 'fout');
    });
  }
  function twEm(x) {
    var z = zicht(), t = z.tekeningen.filter(function (y) { return y.id === x.k.tekening; })[0];
    if (!t || x.k.plat) return null;
    try { return V.echteMaat(t, kader(x.k.pts)); } catch (e) { return null; }
  }
  /** Rechts in het paneel: de voorbereiding en het verschil (groen tot 10 mm, oranje tot 30, rood daarboven). */
  function twRv(x, key, buf) {
    var vb = twVoorb(x.kv, key, twEm(x)), w = heel(buf);
    var dm = /^(diag_|o\.[^.]+\.d)([12])$/.exec(String(key || ''));   // 1.2.1 (B11): bij een diagonaal het verschil D1 - D2 (scheefstand)
    if (dm) {
      var ander = heel(waarde(x.kv, dm[1] + (dm[2] === '1' ? '2' : '1'))), dd = w !== null && ander !== null && String(buf).length >= String(ander).length ? Math.abs(w - ander) : null;
      var r = [vb !== null ? el('div', null, 'voorb. ≈ ' + getal(vb)) : null, ander !== null ? el('div', null, (dm[2] === '1' ? 'D2 ' : 'D1 ') + getal(ander)) : null, dd !== null ? el('div', { class: 'tw-d ' + twAfw(dd), 'data-tw': 'd1d2' }, 'D1−D2 ' + getal(dd)) : null];
      return r;
    }
    if (vb === null) return null;
    var vol = w !== null && String(w).length >= String(vb).length, d = vol ? w - vb : null;
    return [el('div', null, 'voorb. ≈ ' + getal(vb)), d !== null ? el('div', { class: 'tw-d ' + twAfw(d) }, twD(d)) : null];
  }
  // het toetsenbord van de pc doet ook mee (handig op een tablet met toetsenbord en bij het toetsen)
  document.addEventListener('keydown', function (e) {
    var tw = S.tw, a = document.activeElement;
    if (!tw || !tw.pn || S.dialoog || !document.body.classList.contains('tw-blad') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (tw.pn === 'getal' && /^[0-9]$/.test(e.key)) { e.preventDefault(); twDruk(e.key); }
    else if (tw.pn === 'getal' && e.key === 'Backspace') { e.preventDefault(); twWis(); }
    else if (e.key === 'Enter' && (tw.pn === 'getal' || tw.pn === 'keuze')) { e.preventDefault(); twVolgende(); }
    else if (e.key === 'Escape') { e.preventDefault(); if (twSluitPn()) render(true); }
  });

  /** De vakvulling van vak vi zetten zoals Vakvulling op de pc (vakDialoog): een vulling per vak, draait naar binnen/buiten, vanuit binnen gespiegeld bewaard. */
  function twVulZet(k, kv, zijde, vi, keuze, draait) {
    var I = V.indeling(kv), vak = I.vakken[vi];
    if (!vak) return;
    var nu = vak.vulling;
    I.vullingen.forEach(function (x) { if (x.vak === vi && (!nu || x.o.id !== nu.id)) ondWeg(k.id, x.o.id); });
    if (!V.draaitKeuze(keuze)) draait = '';
    if (keuze === 'Geen') { if (nu) ondWeg(k.id, nu.id); return; }
    if (nu) { var so = serverOnderdeel(k.id, nu.id); zetInWachtrij(naarOpslag({ soort: 'onderdeel', kozijn: k.id, oid: nu.id, onderdeel: 'Vulling', positie: '', vanaf: '', opm: nu.opm || '', vulling: keuze, draait: draait || '', basis: so ? so.n : 0 }, zijde)); }
    else { var uv = vak.uv || V.rompPlek(I.R, vak.c[0], vak.c[1]); zetInWachtrij(naarOpslag({ soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: 'Vulling', positie: '', vanaf: '', opm: '', vx: uv[0], vy: uv[1], vulling: keuze, draait: draait || '', basis: 0 }, zijde)); }
  }
  /** Het eerste vak dat nog open is: geen vulling, een vulling uit de tekening (kantoor) of draaiend zonder richting. */
  function twOpenVak(kv, na) {
    var I = V.indeling(kv), i;
    for (i = (na === undefined ? 0 : na + 1); i < I.vakken.length; i++) { var v = I.vakken[i].vulling; if (!v || v.tek || (V.draaitKeuze(v.vulling) && !v.draait)) return i; }
    return na === undefined ? (I.vakken.length ? 0 : -1) : -1;
  }
  /** Een vak in de schets (index in de tekening) naar het vak van de indeling (zoals Vakvulling op de gevel). */
  function twVakVan(kv, kz, i) {
    var r = kz.vakken[i].kader, RN = kz.RN, u = ((r[0] + r[2]) / 2 - RN.x1) / ((RN.x2 - RN.x1) || 1), v = (RN.yb - (r[1] + r[3]) / 2) / ((RN.yb - RN.yt) || 1);
    var I = V.indeling(kv);
    return V.vakBij(I.vakken, V.xVan(I.R, u), V.yVan(I.R, v));
  }

  // ------------------------------------------------------------------ 1.2.6 (wens 85): de vakmaatvoering
  // Een vak lang ingedrukt houden (LANG_MS) en loslaten in tab Maatvoering: de maten van dat vak in beeld (breedte boven/midden/onder, hoogte links/midden/rechts,
  // D1 en D2), per set (binnen of buiten sponning). Ze horen bij de kruismaat van dat vak (bestaand onderdeel, vx/vy, werk binnen/buiten); die wordt pas aangemaakt bij de eerste maat.
  // Het vinkje = terug naar de gewone maatvoering. Een gewone tik op een vak doet niets anders dan voorheen.
  var BL_KRUIS = 62, LANG_MS = 1500, TW_VAKMATEN = ['b_boven', 'b_midden', 'b_onder', 'h_links', 'h_midden', 'h_rechts', 'd1', 'd2'];
  var TW_VAKKORT = { b_boven: 'B boven', b_midden: 'B midden', b_onder: 'B onder', h_links: 'H links', h_midden: 'H midden', h_rechts: 'H rechts', d1: 'Diag 1', d2: 'Diag 2' };
  /** De kruismaat van vak vi (vi = -1: het hele kozijn) voor een set; bestaat hij nog niet, dan een vast id dat bij de eerste maat wordt aangemaakt (S.tw.pendK). */
  function twVakKruis(kv, vi, set) {
    var werk = set === 'bu' ? 'buiten' : 'binnen', I = V.indeling(kv), tw = S.tw;
    var x = V.kruismaten(kv, I).filter(function (y) { return y.vak === vi && (y.o.werk === 'buiten' ? 'buiten' : 'binnen') === werk; })[0];
    if (x) return { oid: x.o.id, nieuw: false };
    if (!tw) return { oid: '', nieuw: true };
    tw.pendK = tw.pendK && tw.pendK.kid === tw.kid ? tw.pendK : { kid: tw.kid };
    var pk = set + ':' + vi;
    if (!tw.pendK[pk]) tw.pendK[pk] = nieuwId();
    return { oid: tw.pendK[pk], nieuw: true };
  }
  function twVakKeys(oid) { return TW_VAKMATEN.map(function (x) { return 'o.' + oid + '.' + x; }); }
  /** De sleutels van het vak dat open staat (of null). */
  function twVakLijst() {
    var tw = S.tw, x = tw && tw.vakM ? twKozijn(tw.kid) : null;
    return x ? twVakKeys(twVakKruis(x.kv, tw.vakM.vi, tw.set).oid) : null;
  }
  function twVakAan(vi) {
    var tw = S.tw; if (!tw || !twSluitPn()) return;
    tw.vakM = { vi: vi }; tw.vel = null; tw.zoom = 1; S.kruisKies = null; tw.kruis = false;
    var x = twKozijn(tw.kid), l = twVakLijst(), eerste = l ? l.filter(function (s) { return !waarde(x.kv, s); })[0] : null;
    if (eerste) { twOpen(eerste); return; }   // meteen het cijferblok bij de eerste lege vakmaat
    render(true);
  }
  function twVakUit() { var tw = S.tw; if (!tw || !twSluitPn()) return; tw.vakM = null; render(true); }
  /** Het vak en de set van een kruismaat die nog wacht op zijn eerste maat (of null). */
  function twPendVan(oid) {
    var p = S.tw && S.tw.pendK, x;
    if (!p || !oid) return null;
    for (x in p) if (x !== 'kid' && p.hasOwnProperty(x) && p[x] === oid) return { set: x.split(':')[0], vi: Number(x.split(':')[1]), pk: x };
    return null;
  }
  /** Bij de eerste maat van een kruismaat die nog niet bestaat (vakmaatvoering of Kruismaat aan): eerst het onderdeel aanmaken, dan pas de maat. */
  function twVakMaak(x, key) {
    var m = /^o\.([^.]+)\./.exec(String(key || '')), pv = m ? twPendVan(m[1]) : null;
    if (!pv || x.kv.onderdelen.some(function (o) { return o.id === m[1]; })) return;
    var w = { soort: 'onderdeel', kozijn: x.k.id, oid: m[1], onderdeel: 'Kruismaat', positie: '', vanaf: '', opm: '', werk: pv.set === 'bu' ? 'buiten' : 'binnen', basis: 0 };
    if (pv.vi < 0) zetInWachtrij(w);   // over het hele kozijn: zonder vak (zoals bij Kruismaat > Heel kozijn)
    else {
      var I = V.indeling(x.kv), vak = I.vakken[pv.vi]; if (!vak) return;
      var uv = vak.uv || V.rompPlek(I.R, vak.c[0], vak.c[1]);
      w.vx = uv[0]; w.vy = uv[1];
      zetInWachtrij(naarOpslag(w, x.zijde));
    }
    delete S.tw.pendK[pv.pk];
  }
  // ------------------------------------------------------------------ 1.2.6 (wens 90): Kruismaat aan in Maatvoering
  // Alleen de kruismaten in beeld: een kruis door het hele kozijn met D1 en D2 naast het kozijn, en (bij meer vakken) in elk vak een kruis met D1 en D2 in dat vak.
  // Binnen sponning = binnenwerks (blauw), Buiten sponning = buitenwerks (paars). Wat nog niet bestaat wordt vanzelf aangemaakt bij de eerste maat.
  /** De twee sleutels van de kruismaat over het hele kozijn voor een set. Binnenwerks = Diag 1 en Diag 2 (een oude kruismaat 'heel kozijn binnenwerks' met maten gaat voor als de diagonalen leeg zijn). */
  function twKruisHeel(kv, set) {
    if (set !== 'bu') {
      var oud = V.kruismaten(kv, V.indeling(kv)).filter(function (y) { return y.vak < 0 && y.o.werk !== 'buiten'; })[0];
      if (oud && !waarde(kv, 'diag_1') && !waarde(kv, 'diag_2') && (waarde(kv, 'o.' + oud.o.id + '.d1') || waarde(kv, 'o.' + oud.o.id + '.d2'))) return ['o.' + oud.o.id + '.d1', 'o.' + oud.o.id + '.d2'];
      return ['diag_1', 'diag_2'];
    }
    var oid = twVakKruis(kv, -1, 'bu').oid;
    return ['o.' + oid + '.d1', 'o.' + oid + '.d2'];
  }
  /** De sleutels D1 en D2 per vak (alleen bij meer dan een vak; bij een vak is het kruis van het hele kozijn genoeg). */
  function twKruisPerVak(kv, set) {
    var I = V.indeling(kv);
    if (I.vakken.length < 2) return [];
    return I.vakken.map(function (vk, vi) { var oid = twVakKruis(kv, vi, set).oid; return { vi: vi, keys: ['o.' + oid + '.d1', 'o.' + oid + '.d2'] }; });
  }
  /** De volgorde van de kruismaten als Kruismaat aan staat (of null). */
  function twKruisLijst() {
    var tw = S.tw, x = tw && tw.kruis && tw.tab === 'maat' && !tw.vakM ? twKozijn(tw.kid) : null;
    if (!x) return null;
    var l = twKruisHeel(x.kv, tw.set).slice();
    twKruisPerVak(x.kv, tw.set).forEach(function (v) { l = l.concat(v.keys); });
    return l;
  }
  /** Lang drukken op een vak in de schets van Maatvoering: het vak licht op en vult zich; na LANG_MS loslaten = de vakmaatvoering. Bewegen of een maatvakje = niets. */
  function vakLangDruk(s, kv) {
    var kz = s._kz, t = null, p0 = null, vi = -1, ring = null;
    s.classList.add('lang-druk');
    s.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    function stop() { if (t) clearTimeout(t); t = null; if (ring && ring.parentNode) ring.parentNode.removeChild(ring); ring = null; p0 = null; }
    s.addEventListener('pointerdown', function (e) {
      stop(); vi = -1;
      if (e.button > 0 || (e.target && e.target.closest && e.target.closest('.mvak, .tw-live'))) return;
      var m = s.getScreenCTM(); if (!m) return;
      var pt = s.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; pt = pt.matrixTransform(m.inverse());
      var u = (pt.x - kz.X0) / kz.DW, v = (pt.y - kz.Y0) / kz.DH;
      if (u < 0 || u > 1 || v < 0 || v > 1) return;
      var i = V.vakBij(kz.vakken, u, v); if (i < 0) return;
      vi = twVakVan(kv, kz, i); p0 = [e.clientX, e.clientY];
      var r = kz.vakken[i].kader;
      ring = svgA('rect', { class: 'tw-vakdruk', 'data-vak': vi, x: (kz.X0 + r[0] * kz.DW + 3).toFixed(1), y: (kz.Y0 + r[1] * kz.DH + 3).toFixed(1), width: Math.max(1, (r[2] - r[0]) * kz.DW - 6).toFixed(1), height: Math.max(1, (r[3] - r[1]) * kz.DH - 6).toFixed(1), rx: 4, 'pointer-events': 'none' });
      ring.style.animationDuration = LANG_MS + 'ms';
      s.appendChild(ring);
      t = setTimeout(function () { t = null; if (ring) { ring.classList.add('klaar'); var c = document.querySelector('.tw-werkvlak .tw-cap'); if (c) { c.textContent = 'Loslaten: de maten van vak ' + (vi + 1); c.classList.remove('rust'); } } }, LANG_MS);
    });
    s.addEventListener('pointermove', function (e) { if (p0 && Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) > 14) stop(); });
    s.addEventListener('pointerup', function () { var ok = !!(ring && ring.classList.contains('klaar')), x = vi; stop(); if (ok && x >= 0) twVakAan(x); });
    s.addEventListener('pointercancel', stop);
    s.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') stop(); });
  }
  /** De schets van het vak met zijn maten (in plaats van het kozijn): rondom breedte boven/onder en hoogte links/rechts, binnenin midden en de diagonalen; rechtsboven het kozijn met het vak. */
  function twTekenVak(box, kv, zijde) {
    var W = box.clientWidth, H = box.clientHeight, tw = S.tw, vm = tw && tw.vakM;
    if (!vm || W < 40 || H < 40) return null;
    var I = V.indeling(kv), vak = I.vakken[vm.vi];
    if (!vak) { tw.vakM = null; setTimeout(function () { render(true); }, 0); return null; }
    var keys = twVakKeys(twVakKruis(kv, vm.vi, tw.set).oid), K = tekKleuren(false), kl = K[tw.set] || K.bi, R = I.R, kd = vak.kader;
    var fx = [(kd[0] - R.x1) / ((R.x2 - R.x1) || 1), (kd[2] - R.x1) / ((R.x2 - R.x1) || 1)], fy = [(R.yb - kd[3]) / ((R.yb - R.yt) || 1), (R.yb - kd[1]) / ((R.yb - R.yt) || 1)];
    function mid(l) { var v = l.map(function (s) { return heel(waarde(kv, s)); }).filter(function (n) { return n !== null; }).sort(function (a, b) { return a - b; }); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; }
    var Bm = mid(keys.slice(0, 3)) || vakMaat(kv, 'x', fx[0], fx[1]), Hm = mid(keys.slice(3, 6)) || vakMaat(kv, 'y', fy[0], fy[1]);
    var ratio = Bm && Hm ? Hm / Bm : (kd[3] - kd[1]) / ((kd[2] - kd[0]) || 1) * (kv.ky || 1);
    ratio = Math.max(0.15, Math.min(6, ratio || 1));
    // 1.2.6 (wens 85 + 86): niets in het vak zelf: de breedtes B/M/O op drie maatlijnen onder, de hoogtes L/M/R gedraaid op drie maatlijnen rechts, de diagonalen links
    var boven = 60, onder = 22 + 2 * 38 + 22, links = 84, rechts = 22 + 2 * 38 + 20, aw = Math.max(60, W - links - rechts), ah = Math.max(60, H - boven - onder), w = aw, h = w * ratio;
    if (h > ah) { h = ah; w = h / ratio; }
    var x0 = links + (aw - w) / 2, y0 = boven + (ah - h) / 2, x1 = x0 + w, y1 = y0 + h, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    var s = svgA('svg', { class: 'tw-vakschets', viewBox: '0 0 ' + W + ' ' + H, 'data-vak': vm.vi, role: 'group', 'aria-label': 'Vak ' + (vm.vi + 1) + ': de vakmaten' });
    s.style.width = W + 'px'; s.style.height = H + 'px';
    function lijn(a, b, c, d, at) { var o = { x1: a.toFixed(1), y1: b.toFixed(1), x2: c.toFixed(1), y2: d.toFixed(1) }, q; for (q in at) o[q] = at[q]; s.appendChild(svgA('line', o)); }
    s.appendChild(svgA('rect', { class: 'tw-vakvlak', x: x0.toFixed(1), y: y0.toFixed(1), width: w.toFixed(1), height: h.toFixed(1), fill: K.glas, stroke: K.lijn, 'stroke-width': 2.4 }));
    var dAct = tw.key && /\.d([12])$/.exec(tw.key);   // de diagonaal die je invult als hulplijn
    if (dAct && dAct[1] === '1') lijn(x0, y1, x1, y0, { stroke: kl, 'stroke-width': 1.4, 'stroke-dasharray': '6 4' });
    if (dAct && dAct[1] === '2') lijn(x0, y0, x1, y1, { stroke: kl, 'stroke-width': 1.4, 'stroke-dasharray': '6 4' });
    function letter(t, x, y) { var e = svgA('text', { class: 'kz-mletter', x: x.toFixed(1), y: y.toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 11, 'font-weight': 800, fill: kl, 'pointer-events': 'none' }); e.textContent = t; s.appendChild(e); }
    function tik(x, y) { lijn(x - 4, y + 4, x + 4, y - 4, { stroke: kl, 'stroke-width': 1.6 }); }
    var BY = [y1 + 22, y1 + 60, y1 + 98], HX = [x1 + 22, x1 + 60, x1 + 98];   // van binnen naar buiten: O, M, B en R, M, L
    BY.forEach(function (y, i) { lijn(x0, y, x1, y, { stroke: kl, 'stroke-width': 1 }); tik(x0, y); tik(x1, y); letter(['O', 'M', 'B'][i], x0 - 10, y); });
    HX.forEach(function (x, i) { lijn(x, y0, x, y1, { stroke: kl, 'stroke-width': 1 }); tik(x, y0); tik(x, y1); letter(['R', 'M', 'L'][i], x, y0 - 10); });
    lijn(x0, y1 + 3, x0, BY[2] + 4, { stroke: kl, 'stroke-width': 0.8, opacity: 0.6 }); lijn(x1, y1 + 3, x1, BY[2] + 4, { stroke: kl, 'stroke-width': 0.8, opacity: 0.6 });
    lijn(x1 + 3, y0, HX[2] + 4, y0, { stroke: kl, 'stroke-width': 0.8, opacity: 0.6 }); lijn(x1 + 3, y1, HX[2] + 4, y1, { stroke: kl, 'stroke-width': 0.8, opacity: 0.6 });
    var vul = vak.vulling && vak.vulling.vulling ? vak.vulling.vulling : '';
    if (vul) { var vt = svgA('text', { class: 'tw-vakvul', x: (x1 - 6).toFixed(1), y: (y0 + 15).toFixed(1), 'text-anchor': 'end', 'font-size': 11, fill: K.tekstZacht, 'pointer-events': 'none' }); vt.textContent = vul; s.appendChild(vt); }
    function vakje(i, x, y, kleur, rot) {   // rot: een hoogte, 90 graden gedraaid op zijn staande maatlijn (zoals wens 86)
      var key = keys[i], sk = M.opZijde(key, zijde), wv = waarde(kv, key), act = (tw.pn === 'getal' || tw.pn === 'keuze') && tw.key === key, leeg = !wv;
      var tekst = act && !tw.vers ? (tw.buf || '–') : leeg ? '–' : wv, bw = Math.max(48, String(tekst).length * 9.6 + 12), rw = rot ? 28 : bw, rh = rot ? bw : 28;
      var g = svgA('g', { class: 'mvak wv klikbaar tw-vakmaat' + (leeg ? ' leeg nodig' : '') + (act ? ' bewerk' : '') + (rot ? ' staand' : ''), 'data-veld': sk, 'data-vakmaat': TW_VAKMATEN[i], role: 'button', 'aria-label': TW_VAKKORT[TW_VAKMATEN[i]] + ': ' + (wv ? wv + ' mm' : 'leeg') });
      g.appendChild(svgA('rect', { x: (x - Math.max(rw, 44) / 2).toFixed(1), y: (y - Math.max(rh, 44) / 2).toFixed(1), width: Math.max(rw, 44), height: Math.max(rh, 44), fill: 'rgba(0,0,0,0)' }));
      g.appendChild(svgA('rect', { class: 'mvak-r', x: (x - rw / 2).toFixed(1), y: (y - rh / 2).toFixed(1), width: rw.toFixed(1), height: rh.toFixed(1), rx: 7, fill: act ? K.actief : leeg ? K.leeg : K.vlak, stroke: act ? K.actief : leeg ? K.leegRand : kleur, 'stroke-width': act ? 2.4 : 1.5 }));
      var t = svgA('text', { class: 'mvak-t', x: x.toFixed(1), y: (y + 0.5).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 15, 'font-weight': 800, fill: act ? K.actiefTekst : leeg ? K.leegTekst : K.lijn, transform: rot ? 'rotate(-90 ' + x.toFixed(1) + ' ' + (y + 0.5).toFixed(1) + ')' : null });
      t.textContent = tekst;
      g.appendChild(t);
      var lb = svgA('text', { class: 'tw-vaklbl', x: x.toFixed(1), y: (y - rh / 2 - 4).toFixed(1), 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700, fill: kleur, 'pointer-events': 'none' });
      lb.textContent = TW_VAKKORT[TW_VAKMATEN[i]];
      if (i >= 6) g.appendChild(lb);   // de breedtes en hoogtes hebben hun lettertje op de maatlijn
      g.addEventListener('click', function () { twOpen(key); });
      s.appendChild(g);
    }
    vakje(2, cx, BY[0], kl); vakje(1, cx, BY[1], kl); vakje(0, cx, BY[2], kl);
    vakje(5, HX[0], cy, kl, true); vakje(4, HX[1], cy, kl, true); vakje(3, HX[2], cy, kl, true);
    vakje(7, x0 - 42, cy - 24, kl); vakje(6, x0 - 42, cy + 30, kl);
    // rechtsboven: het hele kozijn, het vak goud
    var mw = 50, mh = 34, rw = (R.x2 - R.x1) || 1, rh = (R.yb - R.yt) || 1, sc = Math.min(mw / rw, mh / rh), mx = W - 58 - rw * sc, my = 9;
    var gm = svgA('g', { class: 'tw-vakmini', 'pointer-events': 'none' });
    I.vakken.forEach(function (v2, j) { var k2 = v2.kader; gm.appendChild(svgA('rect', { x: (mx + (k2[0] - R.x1) * sc).toFixed(1), y: (my + (k2[1] - R.yt) * sc).toFixed(1), width: Math.max(1, (k2[2] - k2[0]) * sc).toFixed(1), height: Math.max(1, (k2[3] - k2[1]) * sc).toFixed(1), fill: j === vm.vi ? cssKleur('--goud', '#c9a227') : K.glas, stroke: K.lijn, 'stroke-width': 1 })); });
    s.appendChild(gm);
    box.textContent = '';
    box.appendChild(s);
    var xk = twKozijn(tw.kid); if (xk) twKleur(s, xk, tw.pn === 'getal' ? tw.key : null, tw.pn === 'getal' && !tw.vers ? twGetypt(tw.buf) : undefined);
    return s;
  }

  /** De schets tekenen in het vak van het werkvlak: zo groot als past, nooit groter dan het vak (dan schaalt hij); met Inzoomen 2x rond de maat die aan de beurt is. */
  function twTeken(box, kv, o, kid, zijde, tekenModus) {
    var W = box.clientWidth, H = box.clientHeight;
    if (W < 40 || H < 40) return null;
    var a = {}, x; for (x in o) if (o.hasOwnProperty(x)) a[x] = o[x];
    a.altijd = true; a.werkvlak = true;
    // 1.2.4a (V3): in Vorm en Extra's (geen maten in beeld) de ruimte rond het kozijn vasthouden zolang je in die tab blijft: een TS/TD erbij maakt het kozijn niet kleiner
    var rKey = o.maatRuimte && S.tw ? [kid, S.tw.tab, S.tw.vel || '', zijde, W, H].join('|') : null;
    if (!rKey && S.tw) S.tw.ruimte = null;
    if (rKey && S.tw.ruimte && S.tw.ruimte.key === rKey) a.ruimte = S.tw.ruimte.d;
    // veel maten rond een smal vak: de schets iets breder tekenen en dan kleiner in beeld (het kozijn zelf moet minstens ±40 % van de breedte of hoogte krijgen)
    var s, vb, f, fs = [1, 1.15, 1.3, 1.45, 1.6];
    for (var i = 0; i < fs.length; i++) {
      f = fs[i];
      a.breedte = Math.round(W * f); a.maxB = a.breedte; a.maxH = 4000;
      s = kozijnTekening(kv, a); vb = s.viewBox.baseVal;
      a.maxH = Math.max(80, H * f - (vb.height - s._kz.DH));
      s = kozijnTekening(kv, a); vb = s.viewBox.baseVal;
      if (s._kz.DW >= 0.4 * vb.width || s._kz.DH >= 0.4 * vb.height) break;
    }
    if (rKey && !a.ruimte) S.tw.ruimte = { key: rKey, d: s._kz.ruimte };
    var sc = Math.min(1, W / vb.width, H / vb.height);
    s.style.width = Math.floor(vb.width * sc) + 'px'; s.style.height = Math.floor(vb.height * sc) + 'px';
    s.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    box.textContent = '';
    box.appendChild(s);
    var kz = s._kz;
    if (o.alleenVorm && !tekenModus) {   // Vorm: elk vak is een groot tikvlak (de vulling), met zijn nummer
      var roosterBox = [].map.call(s.querySelectorAll('.kz-rooster'), function (r) { try { return r.getBBox(); } catch (e) { return null; } }).filter(function (b) { return b && b.width; });
      var gv = s.querySelector('g.kz-clip') || s.querySelector('g'), na = gv.firstChild ? gv.firstChild.nextSibling : null;   // 1.2.2: bij een boog binnen de omtrek (kz-clip)
      kz.vakken.forEach(function (vk, i) {
        var r = vk.kader, x1 = kz.X0 + r[0] * kz.DW, y1 = kz.Y0 + r[1] * kz.DH, x2 = kz.X0 + r[2] * kz.DW, y2 = kz.Y0 + r[3] * kz.DH;
        var vi = twVakVan(kv, kz, i), aan = S.tw && S.tw.pn === 'vul' && S.tw.vak === vi;
        var hit = svgA('rect', { class: 'tw-vakhit' + (aan ? ' aan' : ''), 'data-vak': vi, x: x1.toFixed(1), y: y1.toFixed(1), width: Math.max(1, x2 - x1).toFixed(1), height: Math.max(1, y2 - y1).toFixed(1), role: 'button', 'aria-label': 'Vak ' + (vi + 1) + ': vulling kiezen' });
        hit.addEventListener('click', function () { if (twNetGesleept()) return; S.twSel = null; S.tw.pn = 'vul'; S.tw.vak = vi; S.tw.cat = null; S.tw.vel = null; render(true); });
        gv.insertBefore(hit, na);
        var tv = kz.poly.length > 4 ? V.snijV(kz.poly, Math.min(r[2], r[0] + 0.04)) : null, yn = tv && tv[0] > r[1] ? kz.Y0 + tv[0] * kz.DH : y1;   // 1.2.2: in een boogvak onder de boog
        var nrY = yn + 15;
        var az = s.querySelector('.kz-aanzet'), azY = az ? +az.getAttribute('y1') : null;   // 1.2.5 (U9): het vaknummer niet op de aanzetlijn van een boog
        if (azY !== null && azY > y1 + 2 && azY < y2 - 2 && nrY > azY - 14 && nrY < azY + 14) nrY = azY + 16;
        roosterBox.forEach(function (b) { if (x1 + 5 < b.x + b.width && x1 + 14 > b.x && nrY - 12 < b.y + b.height && nrY > b.y) nrY = b.y + b.height + 14; });   // 1.2.3 (T16): niet onder een roosterbalk
        var nr = svgA('text', { class: 'tw-vaknr', x: (x1 + 5).toFixed(1), y: nrY.toFixed(1) });
        nr.textContent = String(vi + 1);
        s.appendChild(nr);
      });
    }
    if (S.tw && S.tw.zoom > 1 && !tekenModus) {   // inzoomen rond de maat die aan de beurt is (of het midden)
      var act = S.tw.key ? s.querySelector('[data-veld="' + M.opZijde(S.tw.key, zijde) + '"] .mvak-r') : null;
      var cx = kz.X0 + kz.DW / 2, cy = kz.Y0 + kz.DH / 2;
      if (act) { cx = +act.getAttribute('x') + +act.getAttribute('width') / 2; cy = +act.getAttribute('y') + +act.getAttribute('height') / 2; }
      var zw = vb.width / S.tw.zoom, zh = vb.height / S.tw.zoom;
      s.setAttribute('viewBox', Math.max(0, Math.min(vb.width - zw, cx - zw / 2)).toFixed(1) + ' ' + Math.max(0, Math.min(vb.height - zh, cy - zh / 2)).toFixed(1) + ' ' + zw.toFixed(1) + ' ' + zh.toFixed(1));
    }
    if (!o.alleenVorm) {
      var xk = twKozijn(kid); if (xk) twKleur(s, xk, S.tw && S.tw.pn === 'getal' ? S.tw.key : null, S.tw && S.tw.pn === 'getal' && !S.tw.vers ? twGetypt(S.tw.buf) : undefined);
      // 1.2.1 (B19): wat nog getypt wordt (ook na herladen) staat in de schets, niet de oude waarde
      if (xk && S.tw && S.tw.pn === 'getal' && !S.tw.vers) [].forEach.call(s.querySelectorAll('[data-veld="' + M.opZijde(S.tw.key, xk.zijde) + '"] .mvak-t'), function (q) { q.textContent = S.tw.buf || '–'; });
    }
    if (S.vrij) vrijTekenen(s, kid, zijde);
    else if (S.stretch) stretchSlepen(s, kid, zijde);
    else if (S.kruisKies) kruisKlik(s, kid, zijde);
    else if (S.roedeTek) roedeTekenen(s, kid, zijde);
    else if (S.roosterTek) roosterTekenen(s, kid, zijde);
    else if (S.lijnTek) lijnTekenen(s, kid, zijde, S.lijnTek);   // 1.2.4 (wens 66): + TS / + TD: een veeg of een tik
    else if (S.vormTek) vormTekenen(s, kid, zijde);   // 1.2.4 (wens 73): de vorm opnieuw tekenen
    else if (S.twSel && S.twSel.kid === kid) selTonen(s, kid, zijde);   // 1.2.4 (wens 66): het gekozen onderdeel, te slepen
    if (!o.alleenVorm && !tekenModus && liveVan(kid)) liveVakken(s, liveVan(kid));   // 1.2.5 (wens 74): de ingesproken voorstellen in de vakjes
    if (o.langDruk && !tekenModus && !S.kruisKies) vakLangDruk(s, kv);   // 1.2.6 (wens 85): een vak lang indrukken = de vakmaatvoering
    return s;
  }

  var TW_CATS = [['vorm', 'vorm', 'Vorm'], ['maat', 'maat', 'Maatvoering'], ['extra', 'extra', 'Extra' + String.fromCharCode(39) + 's'], ['opm', 'opm', 'Opmerkingen']];
  function kozijnSchermTelefoon(kid) {
    var z = zicht(), p = z.project;
    var k = z.kozijnen.filter(function (x) { return x.id === kid; })[0];
    if (!k) return el('div', { class: 'tw-leeg' }, el('div', { class: 'tw-top' }, twKnop('terugpijl', 'Terug', function () { ga('#/p/' + p.id + '/kozijnen'); })),
      el('div', { class: 'inhoud' }, el('div', { class: 'fout-tekst' }, 'Dit kozijn bestaat niet (meer). Misschien is het op kantoor verwijderd.')));
    var t = z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0];
    var terugB = S.terugNaar && S.terugNaar.hash.indexOf('#/p/' + p.id + '/') === 0 ? S.terugNaar : null;
    var opT = terugB && !/\/t\//.test(terugB.hash) ? z.kozijnen : z.kozijnen.filter(function (x) { return x.tekening === k.tekening; });
    var idx = opT.indexOf(k), vorige = opT[idx - 1], volgende = opT[idx + 1];
    var nieuwStap = S.toevoegen && S.toevoegen.kid === kid;
    var tw = twStaat(kid), zijde = zijdeVan(kid), kv = kozijnZijde(k, zijde), nodig = nodigVan(kv);
    if (!tw.set) tw.set = !nodig.b_boven && nodig.bu_b_boven ? 'bu' : 'bi';
    if (tw.key && twSetVan(tw.key)) tw.set = twSetVan(tw.key);
    var tab = tw.tab;
    if (tab !== 'vorm') S.stretch = null;
    if (tab !== 'extra') { S.roedeTek = false; S.roosterTek = false; }
    if (tab !== 'vorm' && tab !== 'maat') S.kruisKies = null;
    if (tab !== 'vorm') { S.vrij = false; S.lijnTek = null; S.vormTek = false; }
    if (tab !== 'maat') { tw.vakM = null; tw.kruis = false; }   // 1.2.6 (wens 85, 90): de vakmaatvoering en Kruismaat aan horen bij Maatvoering
    if (S.twSel && (S.twSel.kid !== kid || !k.onderdelen.some(function (o) { return o.id === S.twSel.oid && (tab === 'vorm' ? /^(TS|TO|Ronding\/boog)$/.test(o.soort) : tab === 'extra' && /^(Roeden|Ventilatierooster)$/.test(o.soort)); }))) S.twSel = null;   // 1.2.4: de keuze hoort bij de tab
    var tekenModus = S.vrij || S.stretch || S.kruisKies || S.roedeTek || S.roosterTek || S.lijnTek || S.vormTek;
    if (tekenModus) { tw.vel = null; S.twSel = null; if (tw.pn !== 'getal') tw.pn = null; }
    var selO = S.twSel ? k.onderdelen.filter(function (o) { return o.id === S.twSel.oid; })[0] : null, selVast = selO ? vastOpMaat(k, selO) : '';
    if (tw.pn === 'vul' && tab !== 'vorm') tw.pn = null;
    var B = kzBlokken(k, kv, zijde, nodig, function () { });
    var alle = twAlleKeys(kv).filter(function (s) { return nodig[s]; }), vol = alle.filter(function (s) { return waarde(kv, s); }).length;

    var LV = liveVan(kid);   // 1.2.5: live inspreken bij dit kozijn
    function opslaanEn(fn) {
      if (!twSluitPn()) return;
      if (LV && !LV.L.leeg()) {   // 1.2.5: nog ingesproken voorstellen: eerst opslaan of weggooien
        liveMicUit();
        dialoog('Ingesproken voorstellen', el('p', null, 'Er staan nog ingesproken maten die niet in het blad staan.'), [{ tekst: 'Terug', waarde: null }, { tekst: 'Weggooien', waarde: 'weg' }, { tekst: 'Alles opslaan', klasse: 'hoofd', waarde: 'op' }]).then(function (w) {
          if (!w) { render(true); return; }
          (w === 'weg' ? Promise.resolve(S.live = null) : liveOpslaan(kid)).then(function (ok) { if (ok === false) return; LV = null; opslaanEn(fn); });
        });
        return;
      }
      if (LV) { liveMicUit(); S.live = null; LV = null; }
      S.laatst = kid; (S.wachtrij.length ? synchroniseer(true) : Promise.resolve()).then(fn);
    }
    function naarKozijn(k2) { opslaanEn(function () { ga('#/p/' + p.id + '/k/' + k2.id); }); }
    function terugNaar() { opslaanEn(function () { ga(terugB ? terugB.hash : t && !t.los ? '#/p/' + p.id + '/t/' + t.id : '#/p/' + p.id + '/kozijnen'); }); }
    var terugTekst = terugB ? terugB.tekst : t && !t.los ? 'Terug naar de tekening' : 'Terug naar de lijst';
    /** 1.2.1 (B1, B2): Ongedaan maken / Opnieuw alleen in dit kozijn. Bij Opmerkingen eerst zeggen wat er weggaat (foto's en opmerkingen gaan niet terug). */
    function twTerug(opn) {
      if (!twSluitPn()) return;
      if (!opn && tab === 'opm') {   // 1.2.4 (U5): de vraag in een venster (een melding viel achter het paneel Opmerkingen weg)
        var vb = stapVoorbeeld(kid);
        if (vb) {
          bevestig('Ongedaan maken', 'Dit maakt ongedaan: ' + vb + '. Foto' + String.fromCharCode(39) + 's en opmerkingen gaan niet terug.', 'Ongedaan maken').then(function (ja) { if (ja) terugOfOpnieuw(false, kid); });
          return;
        }
      }
      S.twTerugOk = null;
      terugOfOpnieuw(opn, kid);
    }

    // de balk bovenin
    var top = el('div', { class: 'tw-top', role: 'toolbar', 'aria-label': 'Kozijn' },
      twKnop('tekening', terugTekst, terugNaar, { 'data-tw': 'terug-tek' }),
      twKnop('vorig', vorige ? 'Vorig kozijn: ' + vorige.merk : 'Geen vorig kozijn', function () { if (vorige) naarKozijn(vorige); }, { 'data-tw': 'vorig', disabled: !vorige }),
      el('div', { class: 'tw-naam' }, el('b', null, k.merk), k.vv ? el('small', { class: 'tw-vv', 'data-tw': 'vervalt' }, 'vervalt') : el('small', { 'data-tw': 'teller', title: 'Nodige maten ingevuld' }, vol + '/' + alle.length)),   // 1.2.3 (T15): vervalt ook in het werkvlak te zien
      twKnop('volgend', volgende ? 'Volgend kozijn: ' + volgende.merk : 'Geen volgend kozijn', function () { if (volgende) naarKozijn(volgende); }, { 'data-tw': 'volgend', disabled: !volgende }),
      el('span', { class: 'tw-sp' }),
      twKnop('terug', 'Ongedaan maken', function () { twTerug(false); }, { 'data-knop': 'terug', disabled: !kanTerug(kid) && !(tw.pn === 'getal' && !tw.vers) }),
      twKnop('opnieuw', 'Opnieuw', function () { twTerug(true); }, { 'data-knop': 'opnieuw', disabled: !kanOpnieuw(kid) }),
      // 1.2.5 (wens 74, 74b): de microfoon: aan = groen en luisteren, nog een tik = uit (dan Alles opslaan / Alles annuleren in de strook)
      twKnop(twMic(), LV && LV.h && LV.h.aan ? 'Microfoon uit' : 'Inspreken', function () { if (!twSluitPn()) return; if (LV && LV.h && LV.h.aan) { LV.h.stop(); render(true); } else liveStart(kid); }, { 'data-knop': 'inspreken', class: LV && LV.h && LV.h.aan ? 'aan mic-aan' : LV ? 'aan' : '', 'aria-pressed': LV && LV.h && LV.h.aan ? 'true' : 'false' }),
      twKnop('klaar', 'Kozijn klaar', function () { if (!twSluitPn()) return; tw.vel = tw.vel === 'klaar' ? null : 'klaar'; render(true); }, { 'data-tw': 'klaar', class: 'groen' + (tw.vel === 'klaar' ? ' aan' : '') }));

    // het werkvlak
    var wv = el('div', { class: 'tw-werkvlak' + (zijde === 'binnen' ? ' binnen' : '') + (tekenModus ? ' teken' : '') + (tw.vel ? ' vel-' + tw.vel : '') + (tw.vel && ['lijst', 'klaar', 'spraak'].indexOf(tw.vel) < 0 ? ' met-vel' : '') + (nieuwStap ? ' met-stap' : ''), 'data-tab': tab });
    var box = el('div', { class: 'tw-schets' });
    wv.appendChild(box);
    if (LV) wv.appendChild(liveStrook(kid, LV));   // 1.2.5 (wens 74b): de spraakstrook op de plek van Vanuit buiten / Binnen sponning
    else wv.appendChild(el('div', { class: 'tw-fl tw-lb' }, el('button', { type: 'button', class: 'tw-zijde' + (zijde === 'binnen' ? ' binnen' : ''), 'data-tw': 'zijde', 'aria-label': 'Wissel vanuit buiten of vanuit binnen',
      onclick: function () { if (!twSluitPn()) return; zetZijde(kid, zijde === 'binnen' ? 'buiten' : 'binnen'); S.kruisKies = null; render(true); } },
      'Vanuit ' + zijde + ' ⇄'),
      tab === 'maat' ? el('button', { type: 'button', class: 'tw-set ' + tw.set, 'data-tw': 'set', 'aria-label': SETNAAM[tw.set] + ': tik voor ' + SETNAAM[tw.set === 'bi' ? 'bu' : 'bi'].toLowerCase(),
        onclick: function () { if (!twSluitPn()) return; tw.set = tw.set === 'bi' ? 'bu' : 'bi'; render(true); } }, SETNAAM[tw.set]) : null,
      // 1.2.6 (wens 90): de derde knop: Kruismaat aan = alleen de kruismaten in beeld (heel kozijn en per vak), in de kleur van de sponning
      tab === 'maat' && !tw.vakM ? el('button', { type: 'button', class: 'tw-kruisk ' + tw.set + (tw.kruis ? ' aan' : ''), 'data-tw': 'kruis', 'aria-pressed': tw.kruis ? 'true' : 'false', 'aria-label': tw.kruis ? 'Kruismaat aan: tik voor de gewone maatvoering' : 'Kruismaat: alleen de kruismaten in beeld',
        onclick: function () { if (!twSluitPn()) return; tw.kruis = !tw.kruis; tw.zoom = 1; S.twSel = null; render(true); } }, 'Kruismaat') : null));
    wv.appendChild(twKnop('lijst', 'Alle maten', function () { if (!twSluitPn()) return; tw.vel = tw.vel === 'lijst' ? null : 'lijst'; render(true); }, { class: 'tw-fl tw-lijst' + (tw.vel === 'lijst' ? ' aan' : ''), 'data-tw': 'lijst' }));
    if (tw.vakM) wv.appendChild(twKnop('klaar', 'Klaar met vak ' + (tw.vakM.vi + 1) + ': terug naar de maatvoering van het kozijn', twVakUit, { class: 'tw-fl tw-vakklaar', 'data-tw': 'vak-klaar' }));   // 1.2.6 (wens 85): het vinkje
    else if ((tab === 'maat' && !tw.kruis) || tab === 'vorm') wv.appendChild(twKnop(tw.zoom > 1 ? 'uitzoom' : 'zoom', tw.zoom > 1 ? 'Uitzoomen' : 'Inzoomen', function () { tw.zoom = tw.zoom > 1 ? 1 : 2; render(true); }, { class: 'tw-fl tw-zoom' + (tw.zoom > 1 ? ' aan' : ''), 'data-tw': 'zoom' }));
    wv.addEventListener('wheel', function (e) {   // 1.2.2 (wens 75): op de pc zoomt het wiel (zoals de knop): omhoog = inzoomen, omlaag = uitzoomen
      e.preventDefault();
      if ((tab !== 'maat' && tab !== 'vorm') || (tab === 'maat' && tw.kruis)) return;
      var z = e.deltaY < 0 ? 2 : 1;
      if (z !== tw.zoom) { tw.zoom = z; render(true); }
    }, { passive: false });
    if (nieuwStap) wv.appendChild(el('button', { type: 'button', class: 'tw-fl tw-stap', 'data-knop': 'naar-plek', onclick: function () { opslaanEn(function () { ga('#/p/' + p.id + '/plek/' + kid); }); } }, 'Stap 2 van 3 · Volgende: plek ›'));
    var cap = '', capRust = true;
    if (S.vrij) cap = 'Vrij: recht = TS/TD, gebogen = boog';   // 1.2.3 (T16): past op de telefoon
    else if (S.stretch) cap = S.stretch === 'deel' ? 'Stretch deel: sleep een stuk van een zijde' : 'Stretch geheel: sleep een zijde';
    else if (S.kruisKies) cap = 'Kruismaat: tik een vak';
    else if (S.roedeTek) cap = 'Roede: tik twee punten in een vak';
    else if (S.roosterTek) cap = 'Rooster: tik in een vak';
    else if (S.lijnTek) cap = S.lijnTek === 'TS' ? 'TS: veeg omlaag of tik in een vak' : 'TD: veeg opzij of tik in een vak';   // 1.2.4 (wens 66)
    else if (S.vormTek) cap = 'Teken de nieuwe vorm in een keer rond';   // 1.2.4 (wens 73)
    else if (selO && tw.pn !== 'getal') { cap = selVast ? M.soortNaam(selO.soort) + ' vast op maat: verwijderen kan' : selO.soort === 'TS' || selO.soort === 'TO' ? M.soortNaam(selO.soort) + ': sleep om te verplaatsen' : selO.soort === 'Ronding/boog' ? 'Boog gekozen' : M.soortNaam(selO.soort) + ' gekozen'; capRust = false; }
    else if (tw.pn === 'getal' || tw.pn === 'keuze') { cap = 'Nu: ' + twLabel(kv, tw.key, zijde).wat; capRust = false; }
    else if (tw.pn === 'vul') { cap = 'Nu: vak ' + (tw.vak + 1); capRust = false; }
    else if (tw.vakM) cap = 'Vak ' + (tw.vakM.vi + 1) + ': tik een maat · vinkje = terug';   // 1.2.6 (wens 85)
    else if (tab === 'maat' && tw.kruis && !tekenModus) cap = 'Kruismaat ' + (tw.set === 'bu' ? 'buitenwerks' : 'binnenwerks') + ': tik een maat';   // 1.2.6 (wens 90)
    else if (tab === 'maat') cap = alle.length && vol === alle.length ? 'Alle nodige maten zijn ingevuld' : 'Tik een maat in de schets of kies hieronder';
    else if (tab === 'vorm') cap = 'Tik een vak (vulling) of een TS/TD (wijzigen)';   // 1.2.1 (B18): korter, past op 360
    else if (tab === 'extra') cap = 'Kozijnhout, roeden en roosters';
    else cap = 'Opmerkingen en foto' + String.fromCharCode(39) + 's';
    if (tekenModus) capRust = false;
    if (LV && !tekenModus && tw.pn !== 'getal' && tw.pn !== 'keuze') { cap = liveCap(LV); capRust = true; }   // 1.2.5: hoeveel voorstellen
    var capEl = el('div', { class: 'tw-fl tw-cap' + (capRust ? ' rust' : ''), 'aria-live': 'polite' }, cap); wv.appendChild(capEl); twMeldingZet(capEl);   // 1.2.2 (wens 72)
    // 1.2.4 (wens 71): geen knop "Klaar met tekenen" meer: een commando stopt na een keer; nog een keer op de knop = het commando uit
    if (tw.vel) wv.appendChild(twVel());

    var opMaat = (tab === 'maat' || tab === 'extra') && !tekenModus ? function (key) { twOpen(key); } : null;
    var opOnd = (tab === 'vorm' || tab === 'extra') && !tekenModus ? function (o) {
      if (twNetGesleept()) return;
      // 1.2.4 (wens 66, 71): aantikken = kiezen (oplichten, slepen, verwijderen in de strook onderin), geen venster met invulvelden
      var kiesbaar = tab === 'vorm' ? ['TS', 'TO', 'Ronding/boog'] : ['Roeden', 'Ventilatierooster'];
      if (kiesbaar.indexOf(o.soort) >= 0) { if (!twSluitPn()) return; S.twSel = S.twSel && S.twSel.oid === o.id ? null : { kid: kid, oid: o.id }; tw.vel = null; render(true); return; }
      if (tab !== 'vorm') return;
      if (o.soort === 'Vulling') { var I = V.indeling(kv), vi = -1; I.vullingen.forEach(function (x) { if (x.o.id === o.id) vi = x.vak; }); if (vi >= 0) { S.twSel = null; tw.pn = 'vul'; tw.vak = vi; tw.cat = null; render(true); return; } }
      onderdeelDialoog(k, o.soort, o, zijde);
    } : null;
    var schetsOpt = { sets: tab === 'maat' || tab === 'vorm' || (tab === 'extra' && !tw.vel) ? [tw.set] : [],   /* 1.2.5 (V5, U4): met een paneel open (Kozijnhout, Alle velden) geen maatruimte: het kozijn groot boven het paneel */ maatRuimte: tab === 'vorm' || tab === 'extra', toonMaat: tab === 'maat' ? null : function (key) { return tab === 'extra' && /\.(h|b|r[sl]\d)$/.test(key); },   /* 1.2.6: buiten Maatvoering geen B/H midden of andere maatvakjes */ langDruk: tab === 'maat' && !tekenModus, nodig: nodig, opMaat: opMaat, bewerk: tw.key && (tw.pn === 'getal' || tw.pn === 'keuze') ? M.opZijde(tw.key, zijde) : null, vrij: !!tekenModus, zijde: zijde, alleenVorm: tab === 'vorm', opOnderdeel: opOnd };
    var kruisAan = tab === 'maat' && tw.kruis && !tw.vakM && !tekenModus;   // 1.2.6 (wens 90): Kruismaat aan: de andere maten weg, alleen de kruisen
    if (kruisAan) { schetsOpt.sets = []; schetsOpt.ruimte = { boven: 8, onder: 8, links: 8, rechts: 16 + BL_KRUIS }; schetsOpt.toonMaat = function (key) { return /^diag_[12]$|\.d[12]$/.test(key); }; schetsOpt.langDruk = false; }
    function kruisOpt() {   // de sleutels: het hele kozijn en per vak, voor de set die nu open staat (wat nog niet bestaat krijgt een vast id)
      var set = tw.set, I = V.indeling(kv), per = twKruisPerVak(kv, set);
      return { set: set, heel: twKruisHeel(kv, set), vak: per.length ? function (kd, RN) {
        var u = ((kd[0] + kd[2]) / 2 - RN.x1) / ((RN.x2 - RN.x1) || 1), v = (RN.yb - (kd[1] + kd[3]) / 2) / ((RN.yb - RN.yt) || 1), vi = V.vakBij(I.vakken, V.xVan(I.R, u), V.yVan(I.R, v));
        var x = per.filter(function (p) { return p.vi === vi; })[0];
        return x ? x.keys : null;
      } : null };
    }
    function teken() { if (!box.isConnected) return; if (tw.vakM && tab === 'maat') { twTekenVak(box, kv, zijde); return; } if (schetsOpt.sets.length) schetsOpt.sets = [tw.set]; schetsOpt.kruisModus = kruisAan ? kruisOpt() : null; if (box.isConnected) twTeken(box, kv, schetsOpt, kid, zijde, tekenModus); }   // 1.2.5: de set kan tussendoor wisselen (inspreken)
    S.twTeken = teken;
    setTimeout(teken, 0);

    // onderin: het paneel (een maat, een keuze, een vulling) of de strook met keuzes en de categorieen
    var onder;
    if (tw.pn === 'getal' || tw.pn === 'keuze') onder = twPaneelMaat(k, kv, zijde);
    else if (tw.pn === 'vul') onder = twPaneelVul(k, kv, zijde);
    if (!onder) onder = [twStrook(), el('div', { class: 'tw-cats', role: 'tablist', 'aria-label': 'Onderdelen van het invulblad' }, TW_CATS.map(function (c) {
      var n = c[0] === 'opm' ? k.opmerkingen.length + k.fotos.length : 0;
      return el('button', { type: 'button', role: 'tab', class: 'tw-cat' + (tab === c[0] ? ' aan' : ''), 'aria-selected': tab === c[0] ? 'true' : 'false', 'data-tab': c[0],
        onclick: function () { tw.tab = c[0]; tw.pn = null; tw.key = null; tw.vakM = null; tw.vel = c[0] === 'opm' ? 'opm' : null;   /* 1.2.3 (T3): Extra's opent geen paneel meer over de schets */ S.vrij = false; S.stretch = null; S.kruisKies = null; S.roedeTek = false; S.roosterTek = false; render(true); } },
        twIco(c[1]), el('span', null, c[2]), n ? el('i', { class: 'tw-tel' }, String(n)) : null);
    }))];
    return el('div', { class: 'tw-scherm' + (zijde === 'binnen' ? ' vanuit-binnen' : '') + (tw.vel ? ' met-vel' : '') }, top, wv, el('div', { class: 'tw-onder' }, onder));   // 1.2.1 (B5): dwars staat dit rechts van de schets

    // ---- de strook met keuzes van de categorie
    function stip(keys) {
      var nk = keys.filter(function (s) { return nodig[s]; }), leeg = nk.filter(function (s) { return !waarde(kv, s); }).length;
      var afw = keys.some(function (s) { var vb = twVoorb(kv, s, twEm({ k: k, kv: kv })), w = heel(waarde(kv, s)); return vb !== null && w !== null && Math.abs(w - vb) > 30; });
      return el('span', { class: 'tw-stip ' + (afw ? 'afw' : leeg ? 'nodig' : nk.length || keys.some(function (s) { return waarde(kv, s); }) ? 'klaar' : '') });
    }
    function eersteVan(keys) { return keys.filter(function (s) { return nodig[s] && !waarde(kv, s); })[0] || keys.filter(function (s) { return !waarde(kv, s); })[0] || keys[0]; }
    function item(id, ico, tekst, op, keys, aan, extra) {
      return el('button', { type: 'button', class: 'tw-keuze' + (aan ? ' aan' : ''), 'data-tw-keuze': id, onclick: op }, twIco(ico), el('span', null, tekst), keys ? stip(keys) : null, extra || null);
    }
    function twStrook() {
      var r = el('div', { class: 'tw-strook', role: 'toolbar', 'aria-label': 'Keuzes' });
      // 1.2.5 (V2): de strook springt na een tik niet terug naar het begin; een knop die aan staat blijft in beeld
      var strookId = tab + (selO && !tekenModus ? ':sel' : '');
      r.addEventListener('scroll', function () { tw.strook = { id: strookId, x: r.scrollLeft }; });
      setTimeout(function () {
        if (!r.isConnected) return;
        if (tw.strook && tw.strook.id === strookId) r.scrollLeft = tw.strook.x;
        var a = r.querySelector('.tw-keuze.aan'), ra = a && a.getBoundingClientRect(), rr = r.getBoundingClientRect();
        if (ra && (ra.left < rr.left || ra.right > rr.right)) r.scrollLeft += ra.left - rr.left - 8;
      }, 0);
      var p0 =tw.set === 'bi' ? '' : 'bu_', m = kv.maten || matenVan(kv);
      if (selO && !tekenModus) {   // 1.2.4 (wens 66, 71): een onderdeel is gekozen: wat je ermee kunt
        r.classList.add('tw-selstrook'); r.setAttribute('data-sel', selO.soort);
        r.appendChild(el('span', { class: 'tw-selnaam' }, selNaam(kv, selO)));
        if (selO.soort === 'Ronding/boog') {
          var bs = selO.boogsoort === 'in' ? 'in' : 'op';
          r.appendChild(item('boogop', 'boogop', 'Boog erop', function () { boogDirect(k, 'op'); }, null, bs === 'op'));
          r.appendChild(item('boogin', 'boogin', 'Boog erin', function () { boogDirect(k, 'in'); }, null, bs === 'in'));
        }
        if (selO.soort === 'Roeden') r.appendChild(item('sel-wijzig', 'roede', 'Aantal', function () { roedenDialoog(k, selO, zijde); }));
        if (selO.soort === 'Ventilatierooster') r.appendChild(item('sel-wijzig', 'rooster', 'Plek', function () { onderdeelDialoog(k, 'Ventilatierooster', selO, zijde); }));
        r.appendChild(item('sel-weg', 'weg', 'Verwijderen', function () { selWeg(k, selO); }));
        r.appendChild(item('sel-klaar', 'klaar', 'Klaar', function () { S.twSel = null; render(true); }));
        return r;
      }
      if (tab === 'maat' && tw.vakM) {   // 1.2.6 (wens 85): de vakmaatvoering: de maten van het vak, de sponning, het vinkje terug
        var vl = twVakLijst() || [], vSet = tw.set === 'bi' ? 'bu' : 'bi';
        r.classList.add('tw-vakstrook');
        r.appendChild(el('span', { class: 'tw-selnaam' }, 'Vak ' + (tw.vakM.vi + 1)));
        r.appendChild(item('vbr', 'breedte', 'Breedte', function () { twOpen(eersteVan(vl.slice(0, 3))); }, vl.slice(0, 3)));
        r.appendChild(item('vho', 'hoogte', 'Hoogte', function () { twOpen(eersteVan(vl.slice(3, 6))); }, vl.slice(3, 6)));
        r.appendChild(item('vkr', 'kruis', 'Diagonalen', function () { twOpen(eersteVan(vl.slice(6, 8))); }, vl.slice(6, 8)));
        r.appendChild(item('vset', 'sponning', vSet === 'bu' ? 'Buiten sp.' : 'Binnen sp.', function () { tw.set = vSet; render(true); }));
        r.appendChild(item('vak-klaar', 'klaar', 'Klaar met vak', twVakUit));
        return r;
      }
      if (kruisAan) {   // 1.2.6 (wens 90): Kruismaat aan: het hele kozijn, de vakken, de sponning, uit
        var kh = twKruisHeel(kv, tw.set), kpv = [];
        twKruisPerVak(kv, tw.set).forEach(function (v) { kpv = kpv.concat(v.keys); });
        var kSet = tw.set === 'bi' ? 'bu' : 'bi';
        r.classList.add('tw-kruisstrook');
        r.appendChild(item('kheel', 'kruis', 'Heel kozijn', function () { twOpen(eersteVan(kh)); }, kh));
        if (kpv.length) r.appendChild(item('kvak', 'vakken', 'Per vak', function () { twOpen(eersteVan(kpv)); }, kpv));
        r.appendChild(item('kset', 'sponning', kSet === 'bu' ? 'Buitenwerks' : 'Binnenwerks', function () { if (!twSluitPn()) return; tw.set = kSet; render(true); }));
        r.appendChild(item('kuit', 'klaar', 'Kruismaat uit', function () { if (!twSluitPn()) return; tw.kruis = false; render(true); }));
        return r;
      }
      if (tab === 'maat') {
        var br = [p0 + 'b_boven', p0 + 'b_midden', p0 + 'b_onder'], ho = [p0 + 'h_links', p0 + 'h_midden', p0 + 'h_rechts'];
        kv.onderdelen.forEach(function (o) { if (o.soort === 'Ronding/boog') ho.push('o.' + o.id + (tw.set === 'bi' ? '.pijl' : '.bu_pijl')); });
        var ket = [];
        ['boven', 'onder', 'links', 'rechts'].forEach(function (zz) { ket = ket.concat(kettingSleutels(tw.set, zz, m.zg[zz])); });
        ZIJDEN.forEach(function (zz) { ((m.sprong || {})[zz] || []).forEach(function (tk) { ket.push('s.' + tw.set + '.' + zz + '.' + tk); }); });
        var lijnen = kv.onderdelen.filter(function (o) { return o.soort === 'TS' || o.soort === 'TO'; }), ketNaam = lijnen.length === 1 ? M.soortNaam(lijnen[0].soort) + '1' : lijnen.every(function (o) { return o.soort === 'TO'; }) ? 'TD' + String.fromCharCode(39) + 's' : lijnen.every(function (o) { return o.soort === 'TS'; }) ? 'TS' + String.fromCharCode(39) + 'en' : 'TS/TD';
        var kr = twKruisKeys(kv), dk = twVeldKeys(kv, TW_DAG), mt = twVeldKeys(kv, TW_MAT), anderSet = tw.set === 'bi' ? 'bu' : 'bi';
        r.appendChild(item('br', 'breedte', 'Breedte', function () { twOpen(eersteVan(br)); }, br));
        r.appendChild(item('ho', 'hoogte', 'Hoogte', function () { twOpen(eersteVan(ho)); }, ho));
        if (ket.length) r.appendChild(item('ket', 'to', ketNaam, function () { twOpen(eersteVan(ket)); }, ket));
        r.appendChild(item('kr', 'kruis', 'Kruismaat', function () { if (liveVan(kid)) { if (!twSluitPn()) return; tw.kruis = true; render(true); return; } twOpen(eersteVan(kr)); }, kr));   // 1.2.6 (T1): tijdens inspreken de kruismaten in beeld (met de voorstellen)
        r.appendChild(item('set', 'sponning', anderSet === 'bu' ? 'Buiten sp.' : 'Binnen sp.', function () { tw.set = anderSet; var ks = twSetKeys(kv, anderSet); twOpen(eersteVan(ks)); }, twSetKeys(kv, anderSet)));
        r.appendChild(item('dk', 'dagkant', 'Dagkant', function () { twOpen(eersteVan(dk)); }, dk));
        r.appendChild(item('mat', 'mat', 'Materiaal', function () { twOpen(eersteVan(mt)); }, mt));
      } else if (tab === 'vorm') {
        r.appendChild(item('vul', 'vakken', 'Vulling', function () { var vi = twOpenVak(kv); if (vi < 0) { toast('Dit kozijn heeft geen vakken.'); return; } S.twSel = null; tw.pn = 'vul'; tw.vak = vi; tw.cat = null; render(true); }));
        r.appendChild(item('boogop', 'boogop', 'Boog erop', function () { boogDirect(k, 'op'); }));   // 1.2.2 (wens 68): een tik, geen venster
        r.appendChild(item('boogin', 'boogin', 'Boog erin', function () { boogDirect(k, 'in'); }));
        // 1.2.4 (wens 66, 71): elk tekencommando een keer: + TS / + TD = een veeg of een tik in de schets, daarna staat het uit; nog een keer op de knop = uit
        function cmd(zet) { return function () { if (!twSluitPn()) return; var was = { lijn: S.lijnTek, vrij: S.vrij, sd: S.stretch, vorm: S.vormTek }; S.lijnTek = null; S.vrij = false; S.stretch = null; S.vormTek = false; S.kruisKies = null; S.twSel = null; zet(was); render(true); }; }
        r.appendChild(item('to', 'plusto', '+ TD', cmd(function (w) { if (w.lijn !== 'TO') S.lijnTek = 'TO'; }), null, S.lijnTek === 'TO'));
        r.appendChild(item('ts', 'plusts', '+ TS', cmd(function (w) { if (w.lijn !== 'TS') S.lijnTek = 'TS'; }), null, S.lijnTek === 'TS'));
        r.appendChild(item('vrij', 'vrij', 'Vrij', cmd(function (w) { S.vrij = !w.vrij; }), null, S.vrij));
        r.appendChild(item('vorm', 'vormnieuw', 'Vorm opnieuw', cmd(function (w) { S.vormTek = !w.vorm; }), null, S.vormTek));   // 1.2.4 (wens 73)
        r.appendChild(item('sd', 'stretch', 'Stretch deel', cmd(function (w) { if (w.sd !== 'deel') S.stretch = 'deel'; }), null, S.stretch === 'deel'));
        r.appendChild(item('sg', 'stretch', 'Stretch geheel', cmd(function (w) { if (w.sd !== 'geheel') S.stretch = 'geheel'; }), null, S.stretch === 'geheel'));
        r.appendChild(item('kruis', 'kruis', 'Kruismaat', function () { if (S.kruisKies) { S.kruisKies = null; render(true); } else kruisDialoog(k, zijde); }, null, !!S.kruisKies));
      } else if (tab === 'extra') {
        r.appendChild(item('hout', 'hout', 'Kozijnhout', function () { tw.vel = tw.vel === 'hout' ? null : 'hout'; render(true); }, null, tw.vel === 'hout'));
        // 1.2.4 (wens 71): Roede en Rooster zijn tekencommando's: een keer, daarna aantikken om te wijzigen of te verwijderen
        r.appendChild(item('roe', 'roede', 'Roede', function () { if (!twSluitPn()) return; S.roedeTek = !S.roedeTek; S.roosterTek = false; S.twSel = null; tw.vel = null; render(true); }, null, S.roedeTek));
        r.appendChild(item('roo', 'rooster', 'Rooster', function () { if (!twSluitPn()) return; S.roosterTek = !S.roosterTek; S.roedeTek = false; S.twSel = null; tw.vel = null; render(true); }, null, S.roosterTek));
        r.appendChild(item('velden', 'velden', 'Alle velden', function () { tw.vel = tw.vel === 'velden' ? null : 'velden'; render(true); }, null, tw.vel === 'velden'));
      } else {
        r.appendChild(item('opm', 'opmerking', 'Opmerking', function () { tw.vel = tw.vel === 'opm' ? null : 'opm'; render(true); }, null, tw.vel === 'opm'));
        r.appendChild(item('foto', 'foto', 'Foto', function () { fotoKiezen(k, true); }));
        r.appendChild(item('gal', 'galerij', 'Galerij', function () { fotoKiezen(k, false); }));
        r.appendChild(item('fotos', 'vakken', 'Foto' + String.fromCharCode(39) + 's (' + k.fotos.length + ')', function () { tw.vel = tw.vel === 'fotos' ? null : 'fotos'; render(true); }, null, tw.vel === 'fotos'));
        if ((k.spraak || []).length) r.appendChild(item('spr', 'opm', 'Ingesproken', function () { tw.vel = tw.vel === 'spr' ? null : 'spr'; render(true); }, null, tw.vel === 'spr'));
      }
      return r;
    }

    // ---- het paneel over de schets (scrollt zelf)
    function twVel() {
      var v = tw.vel, titel = { lijst: 'Alle maten van ' + k.merk, klaar: k.merk + ' afronden', spraak: 'Inspreken', hout: 'Kozijnhout', roe: 'Roeden', roo: 'Ventilatieroosters', velden: 'Alle velden', opm: 'Opmerkingen', fotos: 'Foto' + String.fromCharCode(39) + 's', spr: 'Ingesproken', ond: 'Vorm en onderdelen' }[v] || '';
      var inn = el('div', { class: 'tw-vel-in' }), heel2 = v === 'lijst' || v === 'klaar' || v === 'spraak';
      if (v === 'lijst') inn.appendChild(twLijst());
      else if (v === 'klaar') inn.appendChild(twKlaar());
      else if (v === 'spraak') {   // 1.2.1 (B18): een titel, en de microfoon gaat met dezelfde tik meteen aan
        inn.appendChild(spraakBlok(kid, t));
        if (S.twMicAan) { S.twMicAan = false; setTimeout(function () { var m = spraakNu && spraakNu.p.herkenner; var b = inn.querySelector('[data-spraak=mic]'); if (m && m.kan && !m.aan && b && !b.disabled) b.click(); }, 30); }
      }
      else if (v === 'hout') {
        // 1.2.1 (B17): een snelknop vult alle lege kozijnhoutvelden (LS, RS, BD, OD en elke TS/TO)
        inn.appendChild(el('div', { class: 'knoppenrij tw-snel' }, el('span', { class: 'zacht klein' }, 'Alle lege:'), ['67x114', '67x139', '56x114'].map(function (h) {
          return el('button', { type: 'button', class: 'knop klein', 'data-hout': h, onclick: function () {
            var leeg = [].slice.call(inn.querySelectorAll('.maat input')).filter(function (i) { return !i.value.trim(); });
            if (!leeg.length) { toast('Alle onderdelen hebben al kozijnhout. Wijzig een veld zelf.'); return; }
            leeg.forEach(function (i) { i.value = h; i.dispatchEvent(new Event('change')); });
            toast('Kozijnhout ' + h + ' bij ' + leeg.length + (leeg.length === 1 ? ' onderdeel.' : ' onderdelen.'));
            render(true);
          } }, 'Alles ' + h);
        }), el('button', { type: 'button', class: 'knop klein', onclick: function () {
          var ls = waarde(k, 'hout_ls'); if (!ls) { toast('Vul eerst de linkerstijl (LS) in.'); return; }
          ['hout_rs', 'hout_bd', 'hout_od'].forEach(function (s) { if (!waarde(k, s)) zetInWachtrij({ soort: 'veld', kozijn: kid, veld: s, waarde: ls, basis: basisVeld(kid, s) }); });
          render(true);
        } }, 'Rest zelfde als LS')));
        inn.appendChild(B.houtBlok);
      }
      else if (v === 'roe') inn.appendChild(B.roeden);
      else if (v === 'roo') inn.appendChild(B.roosters);
      else if (v === 'velden') { inn.appendChild(el('p', { class: 'zacht klein' }, 'Alle vaste velden van dit kozijn (zelfde als op de pc). Maten kun je ook bij Maatvoering met het cijferblok invullen.')); voeg(inn, B.blokken); }
      else if (v === 'opm') { inn.appendChild(B.opm); inn.appendChild(B.fotos); }
      else if (v === 'fotos') inn.appendChild(B.fotos);
      else if (v === 'spr') inn.appendChild(ingesprokenLijst(k) || el('p', { class: 'zacht' }, 'Nog niets ingesproken bij dit kozijn.'));
      else if (v === 'ond') inn.appendChild(B.ond);
      return el('div', { class: 'tw-vel' + (heel2 ? ' heel' : ''), 'data-vel': v, role: 'dialog', 'aria-label': titel },
        el('div', { class: 'tw-vel-kop' }, el('b', null, titel), twKnop('sluit', 'Sluiten', function () { if (v === 'spraak') spraakStop(); tw.vel = null; render(true); }, { 'data-tw': 'vel-dicht', class: 'dicht' })), inn);
    }
    function twLijst() {
      var d = el('div', { class: 'tw-mlijst' }), em = twEm({ k: k, kv: kv });
      function groep(naam, keys) {
        if (!keys.length) return;
        var nk = keys.filter(function (s) { return nodig[s]; }), nv = nk.filter(function (s) { return waarde(kv, s); }).length;
        d.appendChild(el('div', { class: 'tw-mcat' }, naam + (nk.length ? ' ' + nv + '/' + nk.length : '')));
        keys.forEach(function (s) {
          var w = waarde(kv, s), vb = twVoorb(kv, s, em), hw = heel(w), dd = vb !== null && hw !== null ? hw - vb : null, lb = twLabel(kv, s, zijde);
          d.appendChild(el('button', { type: 'button', class: 'tw-mrij' + (!w && nodig[s] ? ' nodig' : ''), 'data-sleutel': s, onclick: function () { twOpen(s); } },
            el('span', { class: 'l' }, lb.wat, el('small', null, (nodig[s] ? '' : 'mag leeg · ') + lb.sub)),
            el('span', { class: 'w' }, w || '–', dd !== null && Math.abs(dd) > 10 ? el('span', { class: 'tw-d ' + twAfw(dd) }, ' ' + twD(dd)) : null)));
        });
      }
      groep('Binnen sponning', twSetKeys(kv, 'bi'));
      groep('Buiten sponning', twSetKeys(kv, 'bu'));
      groep('Diagonalen en kruismaten', twKruisKeys(kv));
      d.appendChild(el('div', { class: 'knoppenrij' }, el('button', { type: 'button', class: 'knop klein', onclick: function () { tw.vel = null; kruisDialoog(k, zijde); } }, '+ Kruismaat per vak')));
      groep('Dagkanten en onderzijde', twVeldKeys(kv, TW_DAG));
      groep('Bestaand kozijn', twVeldKeys(kv, TW_MAT));
      groep('Roosters en roeden', twExtraKeys(kv));
      d.appendChild(el('div', { class: 'tw-mcat' }, 'Controle'));
      d.appendChild(controleVak(kv));
      return d;
    }
    function twKlaar() {
      var d = el('div', { class: 'tw-klaar' }), open = k.ontbreekt;
      // 1.2.1 (B4): de maten per richting (alle afwijkingen, de grootste eerst) in plaats van alleen de eerste maat; geen "uit de tekening" bij een eigen maat
      var aw = (p.fase || 'voorbereiding') !== 'voorbereiding' && !k.bouw && !k.vv ? afwVan(k, t).filter(function (a) { return a.soort !== 'maat'; }) : [];
      var va = !k.bouw && !k.vv ? voorbAfw(kv, twEm({ k: k, kv: kv })) : [], ctl = twControle(kv), nm = nametenVan(k);
      d.appendChild(el('div', { class: 'rij' }, st(k.status), nm ? el('span', { class: 'kz-label nameten ' + nm, 'data-tw': 'nameten' }, 'nameten?') : null, faseChip(k), k.bouw ? el('span', { class: 'kz-label nieuw' }, 'nieuw op de bouw') : k.vv ? el('span', { class: 'kz-label vervalt' }, 'vervalt') : null,
        k.wasMerk && k.wasMerk.length ? el('span', { class: 'zacht klein' }, 'was ' + k.wasMerk.join(', ')) : null));
      d.appendChild(el('p', { 'data-tw': 'klaar-tekst' }, vol + ' van ' + alle.length + ' nodige maten ingevuld. ' + (open.length ? 'Nog open: ' + open.join(', ') + '.' : 'Alles uit de lijst voor compleet is ingevuld.')));
      var zs = M.zijdeStatus(k, compleetLijst()), zw = ['buiten', 'binnen'].filter(function (x) { return zs[x] !== 'rood'; }).map(function (x) { return 'vanuit ' + x + (zs[x] === 'groen' ? ' ✓' : ' (deels)'); });
      d.appendChild(el('p', { class: 'zacht klein', 'data-tw': 'gemeten-vanuit' }, zw.length ? 'Gemeten ' + zw.join(' · ') : 'Nog niets gemeten'));   // 1.2.1 (B13)
      if (k.vv) d.appendChild(el('div', { class: 'let' }, 'Vervalt / niet aanwezig' + (k.vv.opm ? ': ' + k.vv.opm : '') + '. Dit kozijn telt niet mee bij wat nog mist.'));
      if (ctl.regels.length) d.appendChild(el('div', { class: 'tw-ctrlvak ' + ctl.ergst, 'data-tw': 'klaar-controle' }, el('b', null, ctl.ergst === 'fout' ? 'Maten kloppen niet met elkaar: nameten?' : 'Let op, maten wijken onderling af:'), ctl.regels.map(function (r) { return el('div', { class: r.ernst }, r.tekst); })));   // 1.2.1 (B3)
      if (va.length || aw.length) d.appendChild(el('div', { class: 'afw-vak', 'data-tw': 'klaar-afw' }, el('b', null, 'Anders dan de voorbereiding: '), va.map(function (a) { return el('div', { class: a.ernst }, a.tekst); }), aw.length ? el('div', null, aw.map(function (a) { return a.tekst; }).join(' · ')) : null));
      if (k.plat && O.gemeten(k).h === null) d.appendChild(el('div', { class: 'let plat-melding' }, el('b', null, 'Uit de plattegrond: hoogte en vorm nog open. '), 'Vul de hoogte in en maak de vorm af bij Vorm.'));
      var eerste = twZoek('', 1) || twAlleKeys(kv).filter(function (s) { return nodig[s] && !waarde(kv, s); })[0];   // 1.2.1 (B14): ook als de open maten in de andere set staan
      var kn = el('div', { class: 'tw-klaar-knoppen' });
      if (eerste) kn.appendChild(el('button', { type: 'button', class: 'knop', 'data-tw': 'eerste-open', onclick: function () { tw.vel = null; twOpen(eerste); } }, 'Naar de eerste open maat'));
      if (nieuwStap) kn.appendChild(el('button', { type: 'button', class: 'knop goud', 'data-knop': 'naar-plek', onclick: function () { opslaanEn(function () { ga('#/p/' + p.id + '/plek/' + kid); }); } }, 'Volgende: plek'));
      if (volgende) kn.appendChild(el('button', { type: 'button', class: 'knop hoofd', 'data-tw': 'klaar-volgend', onclick: function () { naarKozijn(volgende); } }, 'Volgend kozijn: ' + volgende.merk));
      else if (!nieuwStap && t && !t.los) {   // 1.2.1 (B14): het laatste kozijn van een gevel: door naar de volgende gevel
        var gev = z.tekeningen.filter(function (x) { return !x.los && x.gebruik === t.gebruik && z.kozijnen.some(function (y) { return y.tekening === x.id; }); }), gi = gev.indexOf(t), vg = gi >= 0 ? gev[gi + 1] : null;
        if (vg) kn.appendChild(el('button', { type: 'button', class: 'knop hoofd', 'data-tw': 'klaar-volgende-gevel', onclick: function () { opslaanEn(function () { ga('#/p/' + p.id + '/t/' + vg.id); }); } }, 'Volgende ' + (t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel') + ': ' + vg.naam));
      }
      kn.appendChild(el('button', { type: 'button', class: 'knop', 'data-tw': 'klaar-terug', onclick: terugNaar }, terugTekst));
      if (k.bouw && t && t.los && !nieuwStap) kn.appendChild(el('button', { type: 'button', class: 'knop', 'data-knop': 'plek-geven', onclick: function () { S.toevoegen = null; opslaanEn(function () { ga('#/p/' + p.id + '/plek/' + kid); }); } }, 'Plek geven'));
      if (!k.bouw && (p.fase || 'voorbereiding') !== 'voorbereiding') kn.appendChild(el('button', { type: 'button', class: 'knop', 'data-knop': 'vervalt', onclick: function () { vervaltDialoog(k); } }, k.vv ? 'Toch aanwezig' : 'Vervalt / niet aanwezig'));
      if (k.bouw) kn.appendChild(el('button', { type: 'button', class: 'knop gevaar', onclick: function () { kozijnWeg(k); } }, 'Verwijderen'));
      d.appendChild(kn);
      var ing = ingesprokenLijst(k); if (ing) d.appendChild(ing);
      return d;
    }
  }
  /** Het paneel voor een maat (eigen cijferblok) of een keuze (een rij knoppen). */
  function twPaneelMaat(k, kv, zijde) {
    var tw = S.tw, key = tw.key, lb = twLabel(kv, key, zijde), x = { k: k, kv: kv, zijde: zijde };
    if (!key) return null;
    var p = el('div', { class: 'tw-pn ' + (twSetVan(key) || 'los'), role: 'dialog', 'aria-label': 'Invullen: ' + lb.wat });
    p.appendChild(el('div', { class: 'tw-pn-kop' }, el('div', { class: 'tw-wat' }, el('b', null, lb.wat), el('small', null, lb.sub)), el('div', { class: 'tw-rv' }, tw.pn === 'getal' ? twRv(x, key, tw.buf) : null)));
    if (tw.pn === 'keuze') {
      var w = waarde(kv, key);
      p.appendChild(el('div', { class: 'tw-chips', role: 'group', 'aria-label': lb.wat }, lb.def.keuzes.map(function (c) {
        return el('button', { type: 'button', class: 'tw-chip' + (w === c ? ' aan' : ''), 'aria-pressed': w === c ? 'true' : 'false', 'data-keuze': c, onclick: function () { var nw = twKeuzeZet(key, c); if (nw) twVolgende(); else render(true); } }, c);
      })));
      p.appendChild(el('div', { class: 'tw-pn-rij' },
        el('button', { type: 'button', class: 'knop', 'data-tw': 'vorige', onclick: twVorige }, '‹ Vorige'),
        el('button', { type: 'button', class: 'knop', 'data-tw': 'overslaan', onclick: twVolgende }, 'Overslaan'),
        el('button', { type: 'button', class: 'knop hoofd', 'data-tw': 'pn-klaar', onclick: function () { if (twSluitPn()) render(true); } }, 'Klaar')));
      return p;
    }
    var ket = (kv.reken && kv.reken.ketting || []).filter(function (s) { var m = /\((\d+) mm verschil\)/.exec(s); return !m || +m[1] > 5; });   // 1.2.1 (B10): pas boven 5 mm
    p.appendChild(el('div', { class: 'tw-getal' + (tw.vers && tw.buf ? ' vers' : ''), 'data-tw': 'getal' }, el('span', { class: 'w' }, tw.buf), el('span', { class: 'mm' }, 'mm')));
    p.appendChild(el('div', { class: 'tw-fout' + (tw.fout ? '' : ' verborgen'), role: 'alert' }, tw.fout || ''));
    p.appendChild(el('div', { class: 'tw-ctrl', 'data-tw': 'controle' }, twCtrl(x, key, tw.vers ? undefined : tw.buf)));   // 1.2.1 (B3): tegenstrijdige maten
    if (ket.length && RE_KETTING.test(key)) p.appendChild(el('div', { class: 'tw-melding twee' }, 'Telt niet op: ' + ket[0]));
    var kp = el('div', { class: 'tw-kp' });
    function t(tekst, kl, op, a) { var o = { type: 'button', class: kl || '', onclick: op }, y; for (y in (a || {})) o[y] = a[y]; return el('button', o, tekst); }
    [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']].forEach(function (rij, ri) {
      rij.forEach(function (c) { kp.appendChild(t(c, 'c', function () { twDruk(c); }, { 'data-cijfer': c })); });
      if (ri === 0) kp.appendChild(t('⌫', 'fn', twWis, { 'aria-label': 'Wis een cijfer', 'data-tw': 'wis' }));
      if (ri === 1) kp.appendChild(t('‹ Vorige', 'fn', twVorige, { 'data-tw': 'vorige' }));
      if (ri === 2) kp.appendChild(t('Volgende ›', 'vg', twVolgende, { 'data-tw': 'volgende' }));
    });
    kp.appendChild(el('button', { type: 'button', class: 'fn', 'aria-label': 'Inspreken', 'data-tw': 'mic', onclick: function () { if (!twSluitPn()) return; liveStart(k.id); } }, twMic()));   // 1.2.5: live inspreken
    kp.appendChild(t('0', 'c', function () { twDruk('0'); }, { 'data-cijfer': '0' }));
    kp.appendChild(t('Klaar', 'fn', function () { if (twSluitPn()) render(true); }, { 'data-tw': 'pn-klaar' }));
    p.appendChild(kp);
    return p;
  }
  /** Het paneel voor de vulling van een vak: categorieen, tegels met een teken, draait naar binnen of buiten; na de keuze het volgende open vak. */
  function twPaneelVul(k, kv, zijde) {
    var tw = S.tw, I = V.indeling(kv), vi = tw.vak, vak = I.vakken[vi];
    if (!vak) { tw.pn = null; return null; }
    var nu = vak.vulling, keuze = nu ? nu.vulling : '', draait = nu ? nu.draait || '' : '';
    if (tw.cat === null || tw.cat === undefined) { tw.cat = 0; V.VULGROEPEN.forEach(function (g, gi) { if (g.items.some(function (it) { return it[0] === keuze; })) tw.cat = gi; }); }
    function verder() { var n = twOpenVak(kozijnZijde(kozijnNu(k.id), zijde), vi); if (n >= 0) { tw.vak = n; tw.cat = null; render(true); } else { tw.pn = null; render(true); toast('Alle vakken van ' + k.merk + ' zijn ingevuld.', 'ok'); } }
    var p = el('div', { class: 'tw-pn vul', role: 'dialog', 'aria-label': 'Vulling van vak ' + (vi + 1) });
    p.appendChild(el('div', { class: 'tw-pn-kop' }, el('div', { class: 'tw-wat' }, el('b', null, 'Vak ' + (vi + 1) + ' van ' + I.vakken.length + (zijde === 'binnen' ? ' · vanuit binnen' : '')),
      el('small', null, nu ? (nu.tek ? 'van kantoor: ' : 'nu: ') + keuze + (draait ? ', naar ' + draait : '') : 'nog geen vulling'))));
    p.appendChild(el('div', { class: 'tw-chips' }, V.VULGROEPEN.map(function (g, gi) { return el('button', { type: 'button', class: 'tw-chip' + (tw.cat === gi ? ' aan' : ''), onclick: function () { tw.cat = gi; render(true); } }, g.naam); })));
    p.appendChild(el('div', { class: 'tw-tegels' }, V.VULGROEPEN[tw.cat].items.map(function (it) {
      return el('button', { type: 'button', class: 'tw-tegel' + (keuze === it[0] ? ' aan' : ''), 'data-vulling': it[0], title: it[0], onclick: function () {
        twVulZet(k, kv, zijde, vi, it[0], V.draaitKeuze(it[0]) ? draait : '');
        if (it[0] === 'Geen' || !V.draaitKeuze(it[0]) || draait) verder(); else render(true);
      } }, twVulIco(it[0]), el('span', null, it[1]));
    })));
    p.appendChild(el('div', { class: 'tw-pn-rij' }, el('span', { class: 'tw-lbl' }, 'Draait'),
      [['binnen', 'naar binnen'], ['buiten', 'naar buiten']].map(function (x) {
        return el('button', { type: 'button', class: 'tw-chip' + (draait === x[0] ? ' aan' : ''), 'data-draait': x[0], disabled: !V.draaitKeuze(keuze), onclick: function () { twVulZet(k, kv, zijde, vi, keuze, draait === x[0] ? '' : x[0]); if (draait !== x[0]) verder(); else render(true); } }, x[1]);
      }),
      el('button', { type: 'button', class: 'knop hoofd', 'data-tw': 'vul-klaar', onclick: function () { tw.pn = null; render(true); } }, 'Klaar')));
    return p;
  }
  /** Een klein teken van een vulling voor de tegels. */
  function twVulIco(v) {
    var s = svg('svg', { viewBox: '0 0 30 30', 'aria-hidden': 'true' }), links = / links$/.test(v);
    s.appendChild(svg('rect', { x: 4, y: 3, width: 22, height: 24, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }));
    function pd(d) { s.appendChild(svg('path', { d: d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-dasharray': '3 2' })); }
    if (/Draai|Deur|Stolp|Dubbele/.test(v)) pd(links ? 'M24 5L6 15L24 25' : 'M6 5L24 15L6 25');
    if (/kiep|Valraam/.test(v)) pd('M6 25L15 5L24 25');
    if (/Klep/.test(v)) pd('M6 5L15 25L24 5');
    if (/Paneel/.test(v)) s.appendChild(svg('path', { d: 'M7 7l16 16M7 15l8 8M15 7l8 8', stroke: 'currentColor', 'stroke-width': 1, fill: 'none' }));
    if (/Schuif/.test(v)) s.appendChild(svg('path', { d: 'M8 15h14M18 11l4 4-4 4', stroke: 'currentColor', 'stroke-width': 1.6, fill: 'none' }));
    if (/Stolp|Dubbele/.test(v)) s.appendChild(svg('path', { d: 'M15 3v24', stroke: 'currentColor', 'stroke-width': 1.2 }));
    if (v === 'Geen') s.appendChild(svg('path', { d: 'M8 8l14 14M22 8L8 22', stroke: 'currentColor', 'stroke-width': 1.6 }));
    return s;
  }
  /** Wens 12: Vorm aanpassen in het invulblad. Boog bovenop (over de volle breedte, het kozijn wordt hoger) of binnen de hoogte (begint lager op de stijlen),
      of geen boog. Met een maat: de pijlhoogte of de hoogte van het aanzetpunt (vanaf onder of boven). Vrij tekenen kan ook (knop Vrij tekenen). */
  function vormDialoog(k) {
    var bo = k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog'; })[0] || null;
    var soort = bo ? (bo.boogsoort === 'in' ? 'in' : 'op') : 'op', maat = bo && bo.positie ? 'aanzet' : 'pijl', vanaf = bo && bo.vanaf === 'boven' ? 'boven' : 'onder';
    var inp = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', 'aria-label': 'Maat in mm', value: bo ? (maat === 'aanzet' ? bo.positie : waarde(k, 'o.' + bo.id + '.pijl')) : '' });
    var vk = el('div', { class: 'keuzes vorm-keuzes' }), mk = el('div', { class: 'keuzes' }), vf = el('div', { class: 'keuzes' }), uitleg = el('p', { class: 'zacht klein' }), veld = null;
    function schets(s) {   // klein plaatje: rechthoek met de boog erop of erin
      var g = svg('svg', { viewBox: '0 0 40 48', width: 30, height: 36, 'aria-hidden': 'true' });
      if (s === 'op') g.appendChild(svg('path', { d: 'M6 46V18H34V46ZM6 18Q20 0 34 18', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4 }));
      else if (s === 'in') g.appendChild(svg('path', { d: 'M6 46V4H34V46ZM6 22Q20 -4 34 22', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4 }));
      else g.appendChild(svg('path', { d: 'M6 46V4H34V46Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4 }));
      return g;
    }
    function vul() {
      vk.textContent = ''; mk.textContent = ''; vf.textContent = '';
      [['op', 'Boog bovenop'], ['in', 'Boog binnen de hoogte'], ['geen', 'Geen boog']].forEach(function (x) { vk.appendChild(el('button', { type: 'button', class: soort === x[0] ? 'aan' : '', 'data-vorm': x[0], onclick: function () { soort = x[0]; vul(); } }, schets(x[0]), x[1])); });
      if (soort !== 'geen') {
        [['pijl', 'Pijlhoogte'], ['aanzet', 'Hoogte aanzetpunt']].forEach(function (x) { mk.appendChild(el('button', { type: 'button', class: maat === x[0] ? 'aan' : '', onclick: function () { maat = x[0]; vul(); } }, x[1])); });
        if (maat === 'aanzet') ['onder', 'boven'].forEach(function (x) { vf.appendChild(el('button', { type: 'button', class: vanaf === x ? 'aan' : '', onclick: function () { vanaf = x; vul(); } }, 'vanaf ' + x)); });
      }
      uitleg.textContent = soort === 'op' ? 'De boog staat bovenop de rechthoek, over de volle breedte: het kozijn wordt hoger. De hoogtematen links en rechts gaan tot de aanzet.'
        : soort === 'in' ? 'De boog ligt binnen de hoogte: hij begint lager op de stijlen en raakt boven de bovendorpel. De hoogtematen gaan over het hele kozijn.'
          : 'Het kozijn is recht; een boog die er was gaat weg (ingevulde maten blijven bewaard).';
      if (veld) veld.style.display = soort === 'geen' ? 'none' : '';
    }
    veld = el('label', { class: 'veld' }, el('span', null, 'Maat (mm, mag leeg: dan de verhouding uit de tekening)'), inp);
    vul();
    dialoog('Vorm aanpassen · ' + k.merk, [vk, uitleg, el('div', { class: 'maatkeus' }, mk, vf, veld),
      el('p', { class: 'zacht klein' }, 'Vrij tekenen kan ook: sluit dit venster en kies Vrij tekenen. Teken de boog in de tekening; de app maakt er een nette boog van, in verhouding.')],
      [{ tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
          var x = inp.value.replace(/[\s.]/g, '');
          if (soort === 'geen') { if (bo) ondWeg(k.id, bo.id); return true; }
          if (x !== '' && (!/^\d+$/.test(x) || +x < 1 || +x > 20000)) throw new Error('Alleen een heel getal in mm.');
          var oid = bo ? bo.id : nieuwId(), so = bo ? serverOnderdeel(k.id, bo.id) : null;
          zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: oid, onderdeel: 'Ronding/boog', positie: maat === 'aanzet' && x ? String(+x) : '', vanaf: maat === 'aanzet' && x ? vanaf : '', opm: bo ? bo.opm || '' : '', boogsoort: soort, basis: so ? so.n : 0 });
          if (maat === 'pijl' && x) zetInWachtrij({ soort: 'veld', kozijn: k.id, veld: 'o.' + oid + '.pijl', waarde: String(+x), basis: basisVeld(k.id, 'o.' + oid + '.pijl') });
          return true;
        }
      }]).then(function (ok) { if (ok) render(true); });
  }
  /** 1.2.2 (wens 68): Boog erop / Boog erin met een tik: de boog wordt de omtrek (geen venster, geen invulveld; de pijlhoogte komt bij Maatvoering).
      Zelfde gegevens als het venster: onderdeel Ronding/boog met boogsoort; een boog die er al is krijgt de andere soort (aanzetmaat alleen bij dezelfde soort). */
  function boogDirect(k, soort) {
    var bo = k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog'; })[0] || null;
    // 1.2.6 (wens 91): bij een vorm die geen rechthoek is (schuin, getrapt, uit de tekening) tekende de schets het onderdeel niet: de boog kwam er niet bij.
    // Daar komt de boog nu in de vorm zelf, op de bovenste zijde (Boog erop: erboven; Boog erin: de hoeken zakken en de boog loopt tot de oude bovenkant).
    if (!boogAlsOnderdeel(k)) { boogInVorm(k, soort, bo); return; }
    if (bo && (bo.boogsoort === 'in' ? 'in' : 'op') === soort) { S.twSel = { kid: k.id, oid: bo.id }; render(true); return; }   // al zo: de boog is gekozen
    var oid = bo ? bo.id : nieuwId(), so = bo ? serverOnderdeel(k.id, bo.id) : null, zelfde = bo && (bo.boogsoort === 'in' ? 'in' : 'op') === soort;
    zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: oid, onderdeel: 'Ronding/boog', positie: zelfde ? bo.positie || '' : '', vanaf: zelfde ? bo.vanaf || '' : '', opm: bo ? bo.opm || '' : '', boogsoort: soort, basis: so ? so.n : 0 });
    S.twSel = { kid: k.id, oid: oid };
    render(true);
  }
  /** 1.2.6 (wens 91): tekent de schets een boog als onderdeel (Ronding/boog bovenin)? Alleen bij een rechthoek (zoals kozijnTekening); anders hoort de boog in de vorm (geo). */
  function boogAlsOnderdeel(k) {
    if (k.plat || k.vorm === 'rechthoek') return true;
    if (k.vorm === 'rond') return false;
    if (k.geo) return V.bovenBoog(V.geoVan(k)) !== null;
    return k.vorm !== 'veelhoek';
  }
  /** De bovenste zijde van een vorm (hoeken in tekeningmaat, y omlaag): de zijde die het meest liggend ligt en het hoogst, met de buitenkant naar boven; of -1. */
  function bovensteZijde(h) {
    var best = -1, by = Infinity;
    h.forEach(function (p, j) {
      var q = h[(j + 1) % h.length], n = V.normaal(h, j), my = (p[1] + q[1]) / 2;
      if (Math.abs(q[0] - p[0]) <= Math.abs(q[1] - p[1]) || n[1] > -0.5) return;
      if (my < by) { by = my; best = j; }
    });
    return best;
  }
  /** Boog erop / Boog erin bij een vorm die geen rechthoek is: de boog in de vorm (geo) op de bovenste zijde. */
  function boogInVorm(k, soort, bo) {
    if (k.vorm === 'rond') { toast('Een rond kozijn: daar kan geen boog bij.'); return; }
    var geo = V.geoVan(k);
    if (geo.soort !== 'hoeken') { toast('Een rond kozijn: daar kan geen boog bij.'); return; }
    if (bo || (!k.geo && geo.hoeken.length > 8)) { toast('Deze vorm heeft al een boog (uit de tekening). Een andere boog: teken de vorm opnieuw (Vorm opnieuw).'); return; }
    var h = geo.hoeken, j = bovensteZijde(h);
    if (j < 0) { toast('Geen bovenkant gevonden om een boog op te zetten. Teken de vorm opnieuw (Vorm opnieuw).'); return; }
    if (Number((geo.bogen || {})[j])) { toast('Er staat al een boog op de bovenkant. Weghalen kan met Ongedaan maken of Vorm opnieuw.'); return; }
    var p = h[j], q = h[(j + 1) % h.length], c = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (soort === 'op') { geoBoogZet(k, j, Math.round(c * 0.25 * 10) / 10, 0); return; }
    // erin: de twee hoeken zakken langs hun zijde, de boog loopt weer tot de oude bovenkant
    var o = h[(j - 1 + h.length) % h.length], r = h[(j + 2) % h.length], lo = Math.hypot(p[0] - o[0], p[1] - o[1]), lr = Math.hypot(r[0] - q[0], r[1] - q[1]);
    var d = Math.min(c * 0.25, lo * 0.6, lr * 0.6);
    if (d < c * 0.04) { toast('De zijkanten zijn te kort voor een boog erin. Probeer Boog erop.'); return; }
    geoBoogZet(k, j, Math.round(d * 10) / 10, d);
  }
  /** Een boog met pijl op zijde j van de vorm (positief = naar buiten); zakken > 0: de twee hoeken van die zijde eerst zo ver omlaag langs hun buurzijden. Met Ongedaan maken terug. */
  function geoBoogZet(k, j, pijl, zakken) {
    var geo = V.geoVan(k), h = geo.hoeken.map(function (p) { return [p[0], p[1]]; }), n = h.length, bogen = JSON.parse(JSON.stringify(geo.bogen || {}));
    if (zakken > 0) {
      var i1 = j, i2 = (j + 1) % n, o = h[(j - 1 + n) % n], r = h[(j + 2) % n];
      function langs(p, naar, d) { var L = Math.hypot(naar[0] - p[0], naar[1] - p[1]) || 1; return [p[0] + (naar[0] - p[0]) / L * d, p[1] + (naar[1] - p[1]) / L * d]; }
      var p1 = langs(h[i1], o, zakken), p2 = langs(h[i2], r, zakken);
      h[i1] = p1; h[i2] = p2;
    }
    bogen[j] = pijl;
    var Ko = kader(geo.hoeken), Kn = kader(h), wo = (Ko[2] - Ko[0]) || 1, ho = (Ko[3] - Ko[1]) || 1;
    var plek = V.herrekenPlekken(k.onderdelen, { x1: 0, x2: 1, yt: 0, yb: 1 }, { x1: (Kn[0] - Ko[0]) / wo, x2: (Kn[2] - Ko[0]) / wo, yt: (Kn[1] - Ko[1]) / ho, yb: (Kn[3] - Ko[1]) / ho });
    bewaarTerug([k], 'geo');
    doe('/api/k/vorm', { id: k.id, geo: { soort: 'hoeken', hoeken: h, bogen: bogen } }).then(function () {
      plek.forEach(function (x) {
        var o = x.o, so = serverOnderdeel(k.id, o.id), w = { soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '', basis: so ? so.n : 0 };
        if (x.f !== undefined) w.f = x.f; else { w.vx = x.vx; w.vy = x.vy; }
        zetInWachtrij(w);
      });
      return laadProject(S.projId);
    }).then(function () { S.twSel = null; render(true); }, function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); });
  }
  /** Wens 12: vrij tekenen in de tekening van het kozijn. Een rechte lijn wordt een TS of TO (aangesloten op de kozijnlijn of een TS/TO), een gebogen lijn een nette boog. */
  function vrijTekenen(sv, kid, zijde) {
    var pts = [], lijn = null;
    function punt(e) { var r = sv.getBoundingClientRect(), f = sv.viewBox.baseVal.width / r.width; return [(e.clientX - r.left) * f, (e.clientY - r.top) * f]; }
    sv.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { sv.setPointerCapture(e.pointerId); } catch (x) { }
      pts = [punt(e)];
      lijn = svgA('polyline', { fill: 'none', stroke: '#bf9b5f', 'stroke-width': 3, 'stroke-linecap': 'round', points: '' });
      sv.appendChild(lijn);
    });
    sv.addEventListener('pointermove', function (e) {
      if (!lijn) return;
      pts.push(punt(e));
      lijn.setAttribute('points', pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '));
    });
    function klaar() {
      if (!lijn) return;
      if (lijn.parentNode) lijn.parentNode.removeChild(lijn);
      lijn = null;
      var z = zicht(), k = z.kozijnen.filter(function (x) { return x.id === kid; })[0];
      if (k && pts.length >= 2) { var een = !!stapKid(); if (een) S.vrij = false; if (!vrijVerwerk(k, sv._kz, pts, zijde) && een) S.vrij = true; }   // 1.2.4 (wens 71): in het werkvlak een keer
    }
    sv.addEventListener('pointerup', klaar);
    sv.addEventListener('pointercancel', function () { if (lijn && lijn.parentNode) lijn.parentNode.removeChild(lijn); lijn = null; });
  }
  /** Een getekende streep (punten in px van de tekening) omzetten. Geeft wat er gemaakt is (voor de toets). */
  function vrijVerwerk(k, g, pts, zijde) {
    var a = pts[0], b = pts[pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 12) { toast('Trek een langere lijn.'); return null; }
    var afw = 0;
    pts.forEach(function (p) { afw = Math.max(afw, Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L); });
    var poly = g.poly.map(function (p) { return [g.X0 + p[0] * g.DW, g.Y0 + p[1] * g.DH]; });
    var R = { x1: g.X0 + g.RN.x1 * g.DW, x2: g.X0 + g.RN.x2 * g.DW, yt: g.Y0 + g.RN.yt * g.DH, yb: g.Y0 + g.RN.yb * g.DH };
    if (afw / L < 0.1) {   // recht: een TS of TO
      var segs = V.lijnen(poly, R, g.gx, g.gy), l = V.nieuweLijn(poly, R, segs, a, b);
      if (!l) { toast('Deze lijn ligt niet in het kozijn.'); return null; }
      zetInWachtrij(naarOpslag({ soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: l.soort, positie: '', vanaf: l.soort === 'TS' ? 'links' : 'onder', opm: '', f: l.f, begin: l.begin, eind: l.eind, basis: 0 }, zijde));   // vanuit binnen getekend: gespiegeld bewaard
      // 1.2.2 (wens 72): geen melding, de tekening laat het zien
      render(true);
      return l;
    }
    // gebogen: een boog. Begint hij (bijna) bovenaan de stijlen, dan bovenop; begint hij lager, dan binnen de hoogte.
    // 1.2.6 (wens 91): welke zijde volgt de boog? Van hoek tot hoek van een zijde = een boog op die zijde. Alleen de bovenkant van een rechthoek blijft het onderdeel (Boog erop),
    // van stijl tot stijl (lager) blijft Boog erin; elke andere zijde of vorm krijgt de boog in de vorm zelf. Anders een melding (was: stil een boog bovenin).
    var r0 = kader(k.pts), w0 = (r0[2] - r0[0]) || 1, h0 = (r0[3] - r0[1]) || 1, bin = zijde === 'binnen', pk = g.pk ? g.pk[1] : 0;
    function naarK(p) { var u = (p[0] - g.X0) / g.DW, v = (p[1] - g.Y0) / g.DH; if (bin) u = 1 - u; return [r0[0] + u * w0, r0[1] + (v - pk) / ((1 - pk) || 1) * h0]; }
    var geo = V.geoVan(k), zij = -1, alsOnd = boogAlsOnderdeel(k), hk = geo.soort === 'hoeken' ? geo.hoeken : [];
    if (hk.length) {
      var A = naarK(a), B = naarK(b), tol = 34 * w0 / g.DW, beste = Infinity;
      hk.forEach(function (p, j) {
        var q = hk[(j + 1) % hk.length], c = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.max(tol, 0.2 * c);
        if (c < 2 * tol) return;
        var e1 = Math.max(Math.hypot(A[0] - p[0], A[1] - p[1]), Math.hypot(B[0] - q[0], B[1] - q[1])), e2 = Math.max(Math.hypot(A[0] - q[0], A[1] - q[1]), Math.hypot(B[0] - p[0], B[1] - p[1])), e = Math.min(e1, e2);
        if (e <= t && e < beste) { beste = e; zij = j; }
      });
    }
    if (zij >= 0 && !(alsOnd && zij === bovensteZijde(hk))) {
      if (k.onderdelen.some(function (o) { return o.soort === 'Ronding/boog'; })) { toast('Dit kozijn heeft al een boog bovenin. Een boog op een andere zijde erbij: teken de hele vorm met Vorm opnieuw.'); return null; }
      if (k.plat) { toast('Een kozijn uit de plattegrond: een boog alleen bovenin (Boog erop).'); return null; }
      if (Number((geo.bogen || {})[zij])) { toast('Op deze zijde staat al een boog. Weghalen kan met Ongedaan maken of Vorm opnieuw.'); return null; }
      var zp = hk[zij], zq = hk[(zij + 1) % hk.length], nn = V.normaal(hk, zij), zc = Math.hypot(zq[0] - zp[0], zq[1] - zp[1]), zpijl = 0;
      pts.forEach(function (s) { var P = naarK(s), d = (P[0] - zp[0]) * nn[0] + (P[1] - zp[1]) * nn[1]; if (Math.abs(d) > Math.abs(zpijl)) zpijl = d; });
      zpijl = Math.round(Math.max(-zc / 2, Math.min(zc / 2, zpijl)) * 10) / 10;
      if (Math.abs(zpijl) < zc * 0.03) { toast('Trek de boog wat boller.'); return null; }
      geoBoogZet(k, zij, zpijl, 0);
      return { soort: 'boog in de vorm', zijde: zij, pijl: zpijl };
    }
    if (zij < 0 && !alsOnd) { toast('Een boog loopt van hoek tot hoek langs een zijde. Of gebruik Boog erop.'); return null; }
    if (zij < 0) {   // een rechthoek: anders dan van hoek tot hoek alleen van stijl tot stijl (Boog erin)
      var ua = (a[0] - g.X0) / g.DW, ub = (b[0] - g.X0) / g.DW;
      if (!((ua < 0.15 && ub > 0.85) || (ub < 0.15 && ua > 0.85))) { toast('Een boog loopt van hoek tot hoek langs een zijde, of (Boog erin) van de ene stijl naar de andere.'); return null; }
    }
    var top = Infinity; pts.forEach(function (p) { top = Math.min(top, p[1]); });
    var eind = (a[1] + b[1]) / 2, H = R.yb - R.yt, r;
    if (eind - R.yt < 0.15 * H) {
      var pijl = Math.max(H * 0.05, eind - top), pf = Math.round(Math.max(0.05, Math.min(0.5, pijl / (H + pijl))) * 1000) / 1000;
      r = { soort: 'Ronding/boog', boogsoort: 'op', f: pf };
    } else r = { soort: 'Ronding/boog', boogsoort: 'in', f: Math.round(Math.max(0.2, Math.min(0.97, (R.yb - eind) / H)) * 1000) / 1000 };
    var bo = k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog'; })[0], so = bo ? serverOnderdeel(k.id, bo.id) : null;
    zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: bo ? bo.id : nieuwId(), onderdeel: 'Ronding/boog', positie: bo && bo.boogsoort === r.boogsoort ? bo.positie || '' : '', vanaf: bo && bo.boogsoort === r.boogsoort ? bo.vanaf || '' : '', opm: bo ? bo.opm || '' : '', boogsoort: r.boogsoort, f: r.f, basis: so ? so.n : 0 });
    // 1.2.2 (wens 72): geen melding, de tekening laat het zien
    render(true);
    return r;
  }
  // ------------------------------------------------------------------ 1.2.4 (wens 66, 71, 73): tekenen in Vorm op de bouw
  // Een commando per keer (een veeg of tik, daarna staat het uit), aantikken = kiezen (oplichten, slepen, verwijderen), de vorm opnieuw tekenen.
  var twSleepTot = 0;
  /** Net een onderdeel gesleept: de klik die de browser daarna stuurt telt niet (anders gaat er een vak of een ander onderdeel open). */
  function twNetGesleept() { return Date.now() < twSleepTot; }
  /** Een TS of TD met een maat (de positie of een ingevulde kettingmaat aan deze lijn) staat vast op maat: niet te verslepen. Geeft die maat in woorden, anders ''. */
  function vastOpMaat(k, o) {
    if (!o || (o.soort !== 'TS' && o.soort !== 'TO')) return '';
    if (o.positie) return getal(o.positie) + ' mm vanaf ' + (o.vanaf || (o.soort === 'TS' ? 'links' : 'onder'));
    var r = '';
    Object.keys(k.velden || {}).some(function (s) {
      var m = /^(?:vb\.)?k\.[a-z]+\.[a-z]+\.([^.]+)\.([^.]+)$/.exec(s);
      if (!m || (m[1] !== o.id && m[2] !== o.id)) return false;
      var w = waarde(k, s);
      if (!w) return false;
      r = 'kettingmaat ' + getal(w) + ' mm'; return true;
    });
    return r;
  }
  /** De naam van het gekozen onderdeel in de strook: TS 2, TD 1, Boog, Roeden in vak 3, Rooster in vak 1. */
  function selNaam(kv, o) {
    if (o.soort === 'TS' || o.soort === 'TO') { var l = kv.onderdelen.filter(function (x) { return x.soort === o.soort; }), i = -1; l.forEach(function (x, j) { if (x.id === o.id) i = j; }); return M.soortNaam(o.soort) + ' ' + (i + 1); }
    if (o.soort === 'Ronding/boog') return 'Boog';
    var I = V.indeling(kv), vi = o.soort === 'Roeden' ? (V.roedenVan(kv, I).filter(function (x) { return x.o.id === o.id; })[0] || { vak: -1 }).vak : V.roosterVak(o, I);
    return (o.soort === 'Roeden' ? 'Roeden' : 'Rooster') + (vi >= 0 ? ' in vak ' + (vi + 1) : '');
  }
  /** Het gekozen onderdeel weghalen. Vast op maat: eerst de vraag. */
  function selWeg(k, o) {
    var vast = vastOpMaat(k, o);
    function weg() { ondWeg(k.id, o.id); S.twSel = null; render(true); }
    if (!vast) { weg(); return; }
    dialoog(M.soortNaam(o.soort) + ' verwijderen?', [el('p', null, 'Deze ' + (o.soort === 'TS' ? 'tussenstijl' : 'tussendorpel') + ' staat vast op maat (' + vast + '). Toch verwijderen?')],
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Verwijderen', klasse: 'gevaar', waarde: 'weg' }]).then(function (w) { if (w === 'weg') weg(); });
  }
  /** + TS / + TD: een veeg in de goede richting (die lengte), of een tik (of een veeg de andere kant op): over het hele vak op die plek. Daarna staat het commando uit. */
  function lijnTekenen(sv, kid, zijde, soort) {
    var neer = null, lijn = null;
    sv.classList.add('stretch');
    function weg() { if (lijn && lijn.parentNode) lijn.parentNode.removeChild(lijn); lijn = null; }
    sv.addEventListener('pointerdown', function (e) {
      e.preventDefault(); neer = svgPunt(sv, e);
      try { sv.setPointerCapture(e.pointerId); } catch (x) { }
      lijn = svgA('line', { x1: neer[0], y1: neer[1], x2: neer[0], y2: neer[1], class: 'stretch-lijn' }); sv.appendChild(lijn);
    });
    sv.addEventListener('pointermove', function (e) { if (!neer || !lijn) return; var p = svgPunt(sv, e); lijn.setAttribute('x2', p[0]); lijn.setAttribute('y2', p[1]); });
    sv.addEventListener('pointerup', function (e) {
      if (!neer) return;
      var a = neer, b = svgPunt(sv, e); neer = null; weg();
      var k = zicht().kozijnen.filter(function (x) { return x.id === kid; })[0];
      if (k) lijnPlaats(k, sv._kz, a, b, soort, zijde);
    });
    sv.addEventListener('pointercancel', function () { neer = null; weg(); });
  }
  /** De TS/TD uit lijnTekenen opslaan (punten in px van de tekening). Geeft de lijn (voor de toets) of null. */
  function lijnPlaats(k, g, a, b, soort, zijde) {
    var ts = soort === 'TS', dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], p1, p2;
    var poly = g.poly.map(function (p) { return [g.X0 + p[0] * g.DW, g.Y0 + p[1] * g.DH]; });
    var R = { x1: g.X0 + g.RN.x1 * g.DW, x2: g.X0 + g.RN.x2 * g.DW, yt: g.Y0 + g.RN.yt * g.DH, yb: g.Y0 + g.RN.yb * g.DH };
    if (Math.hypot(dx, dy) >= 14 && (ts ? dy >= dx : dx > dy)) { p1 = ts ? [m[0], a[1]] : [a[0], m[1]]; p2 = ts ? [m[0], b[1]] : [b[0], m[1]]; }
    else {
      var u = (m[0] - g.X0) / g.DW, v = (m[1] - g.Y0) / g.DH, vi = V.vakBij(g.vakken, u, v);
      if (vi < 0 || u < 0 || u > 1 || v < 0 || v > 1) { toast('Tik in een vak van het kozijn.'); return null; }
      var lo = Infinity, hi = -Infinity;   // het vak op deze plek: van onder tot boven (TS) of van links tot rechts (TD)
      g.vakken[vi].cellen.forEach(function (c) { if (ts ? (u >= c[0] && u <= c[2]) : (v >= c[1] && v <= c[3])) { lo = Math.min(lo, ts ? c[1] : c[0]); hi = Math.max(hi, ts ? c[3] : c[2]); } });
      if (lo === Infinity) { var kd = g.vakken[vi].kader; lo = ts ? kd[1] : kd[0]; hi = ts ? kd[3] : kd[2]; }
      var d = (hi - lo) * 0.02;
      p1 = ts ? [m[0], g.Y0 + (lo + d) * g.DH] : [g.X0 + (lo + d) * g.DW, m[1]];
      p2 = ts ? [m[0], g.Y0 + (hi - d) * g.DH] : [g.X0 + (hi - d) * g.DW, m[1]];
    }
    var segs = V.lijnen(poly, R, g.gx, g.gy), l = V.nieuweLijn(poly, R, segs, p1, p2);
    if (!l || l.soort !== soort) { toast('Deze lijn ligt niet in het kozijn.'); return null; }
    S.lijnTek = null;   // wens 71: het commando stopt
    zetInWachtrij(naarOpslag({ soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: l.soort, positie: '', vanaf: ts ? 'links' : 'onder', opm: '', f: l.f, begin: l.begin, eind: l.eind, basis: 0 }, zijde));
    render(true);
    return l;
  }
  /** Het gekozen onderdeel oplichten; een TS/TD die niet vast op maat staat is te slepen (springt op de hoeken en de andere lijnen). */
  function selTonen(sv, kid, zijde) {
    var g = sv._kz, sel = S.twSel, k = zicht().kozijnen.filter(function (x) { return x.id === kid; })[0];
    if (!k || !g) return;
    [].forEach.call(sv.querySelectorAll('[data-ond="' + sel.oid + '"]'), function (x) { x.classList.add('tw-sel'); });
    var s = g.segs.filter(function (x) { return x.id === sel.oid; })[0], o = k.onderdelen.filter(function (x) { return x.id === sel.oid; })[0];
    if (!s || !o || vastOpMaat(k, o)) return;
    sv.classList.add('stretch');   // 1.2.4a (V1): touch-action none, anders neemt de browser een veeg met de vinger over (pointercancel)
    function px(p) { return [g.X0 + p[0] * g.DW, g.Y0 + p[1] * g.DH]; }
    function norm(q) { return [(q[0] - g.X0) / g.DW, (q[1] - g.Y0) / g.DH]; }
    var ts = s.soort === 'TS', a = px([s.x1, s.y1]), b = px([s.x2, s.y2]), R = g.RN, sleep = null;
    var laag = svgA('g', { class: 'stretch-laag', 'pointer-events': 'none' }); sv.appendChild(laag);
    var greep = svgA('circle', { cx: ((a[0] + b[0]) / 2).toFixed(1), cy: ((a[1] + b[1]) / 2).toFixed(1), r: 9, class: 'tw-greep', 'data-tw': 'greep' });
    laag.appendChild(greep);
    sv.addEventListener('pointerdown', function (e) {
      var p = svgPunt(sv, e);
      if (lijnAfst(p, a, b) > 22) return;
      e.preventDefault();
      sleep = { p0: p, bewogen: false };
      try { sv.setPointerCapture(e.pointerId); } catch (x) { }
    });
    sv.addEventListener('pointermove', function (e) {
      if (!sleep) return;
      var p = svgPunt(sv, e);
      if (!sleep.bewogen && Math.hypot(p[0] - sleep.p0[0], p[1] - sleep.p0[1]) < 4) return;
      sleep.bewogen = true;
      while (laag.lastChild && laag.lastChild !== greep) laag.removeChild(laag.lastChild);
      var w = ts ? p[0] : p[1], kand = [];
      g.poly.forEach(function (q) { kand.push(px(q)[ts ? 0 : 1]); });
      g.segs.forEach(function (x) { if (x.id !== s.id && x.soort === s.soort) kand.push(ts ? px([x.x1, 0])[0] : px([0, x.y1])[1]); });
      var sn = V.snap(w, kand, 8), n = norm(ts ? [sn.w, 0] : [0, sn.w]);
      sleep.f = ts ? (n[0] - R.x1) / (R.x2 - R.x1) : (R.yb - n[1]) / (R.yb - R.yt);
      sleep.f = Math.round(Math.max(0.03, Math.min(0.97, sleep.f)) * 10000) / 10000;
      var c = ts ? px([R.x1 + sleep.f * (R.x2 - R.x1), 0])[0] : px([0, R.yb - sleep.f * (R.yb - R.yt)])[1];
      laag.appendChild(svgA('line', ts ? { x1: c, y1: a[1], x2: c, y2: b[1], class: 'stretch-lijn' } : { x1: a[0], y1: c, x2: b[0], y2: c, class: 'stretch-lijn' }));
      greep.setAttribute(ts ? 'cx' : 'cy', c.toFixed(1));
    });
    function klaar() {
      var sl = sleep; sleep = null;
      if (!sl || !sl.bewogen || sl.f === undefined) return;
      twSleepTot = Date.now() + 400;
      var f = zijde === 'binnen' && o.soort === 'TS' ? Math.round((1 - sl.f) * 10000) / 10000 : sl.f, so = serverOnderdeel(k.id, o.id);
      zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '', f: f, basis: so ? so.n : 0 });
      render(true);
    }
    sv.addEventListener('pointerup', klaar);
    sv.addEventListener('pointercancel', function () {   // 1.2.4a (V1): afgebroken: geen spooklijn, de greep terug
      sleep = null;
      while (laag.lastChild && laag.lastChild !== greep) laag.removeChild(laag.lastChild);
      greep.setAttribute(ts ? 'cx' : 'cy', (ts ? (a[0] + b[0]) / 2 : (a[1] + b[1]) / 2).toFixed(1));
    });
  }
  /** Vorm opnieuw: met de vinger de nieuwe omtrek tekenen (over of naast het kozijn). */
  function vormTekenen(sv, kid, zijde) {
    var pts = [], lijn = null;
    sv.classList.add('stretch');
    function weg() { if (lijn && lijn.parentNode) lijn.parentNode.removeChild(lijn); lijn = null; }
    sv.addEventListener('pointerdown', function (e) {
      e.preventDefault(); pts = [svgPunt(sv, e)];
      try { sv.setPointerCapture(e.pointerId); } catch (x) { }
      lijn = svgA('polyline', { fill: 'none', stroke: '#bf9b5f', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', points: '' }); sv.appendChild(lijn);
    });
    sv.addEventListener('pointermove', function (e) {
      if (!lijn) return;
      pts.push(svgPunt(sv, e));
      lijn.setAttribute('points', pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '));
    });
    sv.addEventListener('pointerup', function () {
      if (!lijn) return;
      weg();
      var k = zicht().kozijnen.filter(function (x) { return x.id === kid; })[0];
      if (k && pts.length >= 2) vormHerteken(k, sv._kz, pts, zijde);
    });
    sv.addEventListener('pointercancel', function () { pts = []; weg(); });
  }
  /** De getekende omtrek (px van de tekening) herkennen en als nieuwe vorm opslaan. Linksonder blijft op zijn plek op de gevel (breder en hoger groeit naar rechts en boven).
      TS en TD houden hun plek in de tekening; wat buiten de nieuwe vorm valt vervalt. Een boog zit in de nieuwe omtrek (de oude boog gaat weg). Terug zet alles terug.
      Geeft de nieuwe geo (voor de toets) of null. */
  function vormHerteken(k, g, pts, zijde) {
    if (k.plat || k.muur) { toast('Vorm opnieuw tekenen kan bij een kozijn in een gevel.'); return null; }
    var h = V.herkenVorm(pts, { oud: [g.X0, g.Y0, g.X0 + g.DW, g.Y0 + g.DH] });
    if (h.fout) { toast(h.fout); return null; }
    // van px naar de maat van de tekening (de kozijnZijde): het kader van de punten van het kozijn ligt in de schets op pk (0..1)
    var kv = kozijnZijde(k, zijde), r0 = kader(kv.pts), w0 = (r0[2] - r0[0]) || 1, h0 = (r0[3] - r0[1]) || 1, pk = g.pk || [0, 0, 1, 1];
    var sx = w0 / ((pk[2] - pk[0]) * g.DW), sy = h0 / ((pk[3] - pk[1]) * g.DH);
    function naar(q) { return [r0[0] + ((q[0] - g.X0) / g.DW - pk[0]) / (pk[2] - pk[0]) * w0, r0[1] + ((q[1] - g.Y0) / g.DH - pk[1]) / (pk[3] - pk[1]) * h0]; }
    var bo = {};
    Object.keys(h.bogen || {}).forEach(function (i) {
      var a = h.hoeken[+i], b = h.hoeken[(+i + 1) % h.hoeken.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
      bo[i] = Math.round(h.bogen[i] * Math.hypot(n[0] * sx, n[1] * sy) * 10) / 10;
    });
    var geo = { soort: 'hoeken', hoeken: h.hoeken.map(naar), bogen: bo };
    if (zijde === 'binnen') geo = V.spiegelGeo(geo, V.spiegelAs(V.geoVan(k)));   // vanuit binnen getekend: gespiegeld bewaard (zoals alles)
    var Ko = kader(k.pts), Kn = kader(geo.hoeken);
    geo = V.verschuif(geo, Ko[0] - Kn[0], Ko[3] - Kn[3]);
    geo.hoeken = geo.hoeken.map(function (p) { return [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]; });
    // de plekken: TS/TD op dezelfde plek in de tekening; buiten de nieuwe romp = weg; vullingen, roeden en roosters schuiven mee
    var ro = V.romp(V.geoVan(k)), rn = V.romp(geo), Ro = { x1: ro[0], x2: ro[2], yt: ro[1], yb: ro[3] }, Rn = { x1: rn[0], x2: rn[2], yt: rn[1], yb: rn[3] }, weg = [], nieuwF = [];
    k.onderdelen.forEach(function (o) {
      if (o.soort === 'Ronding/boog') { weg.push(o); return; }
      if ((o.soort !== 'TS' && o.soort !== 'TO') || o.f === undefined || o.f === '' || !isFinite(Number(o.f))) return;
      var ts = o.soort === 'TS', w = ts ? Ro.x1 + Number(o.f) * (Ro.x2 - Ro.x1) : Ro.yb - Number(o.f) * (Ro.yb - Ro.yt);
      var f = ts ? (w - Rn.x1) / (Rn.x2 - Rn.x1) : (Rn.yb - w) / (Rn.yb - Rn.yt);
      if (f <= 0.01 || f >= 0.99) weg.push(o); else nieuwF.push({ o: o, f: Math.round(f * 10000) / 10000 });
    });
    var rest = V.herrekenPlekken(k.onderdelen.filter(function (o) { return o.soort !== 'TS' && o.soort !== 'TO' && o.soort !== 'Ronding/boog'; }), Ro, Rn);
    S.vormTek = false;   // wens 71: het commando stopt
    bewaarTerug([k], 'geo');
    doe('/api/k/vorm', { id: k.id, geo: geo }).then(function () {
      weg.forEach(function (o) { ondWeg(k.id, o.id); });
      nieuwF.forEach(function (x) { var o = x.o, so = serverOnderdeel(k.id, o.id); zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '', f: x.f, basis: so ? so.n : 0 }); });
      rest.forEach(function (x) { var o = x.o, so = serverOnderdeel(k.id, o.id); zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '', vx: x.vx, vy: x.vy, basis: so ? so.n : 0 }); });
      if (V.bovenBoog(geo) !== null) zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: nieuwId(), onderdeel: 'Ronding/boog', positie: '', vanaf: '', opm: '', tek: true, basis: 0 });   // zoals Bewerken in de gevel: de pijlhoogte komt bij Maatvoering
      return laadProject(S.projId);
    }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); });
    return geo;
  }
  // ------------------------------------------------------------------ 0.5: een stap terug (wens 15: slepen op een telefoon gaat snel mis)
  function kloon(x) { return x === undefined || x === null ? x : JSON.parse(JSON.stringify(x)); }
  // 1.0 (wens 35): Terug en Opnieuw in meer stappen (40), voor elke wijziging aan een kozijn of tekening: vorm, slepen, TS/TO, vulling, roede, rooster,
  // boog, tekenen, kopie, verwijderen, opnieuw merken, koppellijn, fasevlak, schalen. Een stap = alles wat binnen een handeling verandert
  // (een sleepbeweging, een handeling op meer kozijnen). Na een nieuwe handeling is Opnieuw leeg. 1.1 (wens 49): de maten horen er ook bij (Overnemen van het inspreken, en met de hand); foto's en opmerkingen niet.
  var TERUG_MAX = 40, stapOpen = null, stapKlok = null, inTerug = false;
  function stapels() { if (!S.stappen || S.stappen.pid !== S.projId) S.stappen = { pid: S.projId, terug: [], opnieuw: [] }; return S.stappen; }
  // 1.2.1 (B1): in het werkvlak gaan Ongedaan maken en Opnieuw alleen over het kozijn dat open staat (een stap die alleen dat kozijn raakt)
  function stapAlleen(s, kid) { var ks = Object.keys(s.k); return ks.length === 1 && ks[0] === kid && !Object.keys(s.t).length; }
  // 1.2.3 (T1): een stap hoort bij het scherm (en de rol) waar hij gedaan is: Terug en Opnieuw gaan alleen over wat je op dit scherm deed
  function stapPlek() { var r = S.route || {}; return (ROL || '') + '|' + (r.naam || '') + (r.naam === 'tekening' || r.naam === 'kozijn' ? ':' + (r.id || '') : '') + (r.tab ? ':' + r.tab : ''); }
  function stapIndex(l, kid) { var pl = stapPlek(); for (var i = l.length - 1; i >= 0; i--) if (l[i].plek === pl && (!kid || stapAlleen(l[i], kid))) return i; return -1; }
  function kanTerug(kid) { var s = stapels(), open = !!stapOpen && stapOpen.plek === stapPlek(); if (kid) return (open && stapAlleen(stapOpen, kid)) || stapIndex(s.terug, kid) >= 0; return open || stapIndex(s.terug) >= 0; }
  function kanOpnieuw(kid) { var s = stapels(); return !(stapOpen && stapOpen.plek === stapPlek()) && stapIndex(s.opnieuw, kid) >= 0; }
  /** Het kozijn van het werkvlak (alleen als het werkvlak open is), anders null. */
  function stapKid() { return S.tw && document.body.classList.contains('tw-blad') ? S.tw.kid : null; }
  /** 1.2.1 (B1, B2): wat een stap terug (of opnieuw) doet, in woorden: "K08: hoogte rechts binnen sponning 786 weggehaald". doel = de toestand die terugkomt, nu = zoals het nu is. */
  function maatNaam(k, key) {
    var bin = /^vb\./.test(key), b = key.replace(/^vb\./, ''), t = key;
    try { var lb = twLabel(k, b, bin ? 'binnen' : 'buiten'), set = twSetVan(b); t = lb.wat.toLowerCase() + (set ? ' ' + SETNAAM[set].toLowerCase() : ''); } catch (e) { var d = veldDef(b); t = d ? d.label.toLowerCase() : b; }
    return t + (bin ? ' (vanuit binnen)' : '');
  }
  function stapTekst(doel, nu) {
    var z = zicht(), k = z && z.kozijnen.filter(function (x) { return x.id === (doel.id || nu.id); })[0], merk = (nu && nu.merk) || doel.merk || (k && k.merk) || 'kozijn', r = [];
    if (doel.weg && nu && !nu.weg) return merk + ': kozijn weggehaald';
    if (!doel.weg && nu && nu.weg) return merk + ': kozijn teruggezet';
    var dv = doel.velden || {}, nv = (nu && nu.velden) || {};
    Object.keys(dv).concat(Object.keys(nv)).filter(function (s, i, a) { return a.indexOf(s) === i; }).forEach(function (s) {
      var a = dv[s] || '', b = nv[s] || '';
      if (a === b) return;
      var naam = k ? maatNaam(k, s) : s;
      r.push(!a ? naam + ' ' + getal(b) + ' weggehaald' : !b ? naam + ' ' + getal(a) + ' teruggezet' : naam + ' ' + getal(b) + ' → ' + getal(a));
    });
    var dOnd = doel.onds || {}, nOnd = (nu && nu.onds) || {};
    Object.keys(nOnd).forEach(function (id) { if (!dOnd[id]) r.push(M.soortNaam(nOnd[id].soort) + ' weggehaald'); else if (JSON.stringify(dOnd[id]) !== JSON.stringify(nOnd[id])) r.push(M.soortNaam(nOnd[id].soort) + ' teruggezet'); });
    Object.keys(dOnd).forEach(function (id) { if (!nOnd[id]) r.push(M.soortNaam(dOnd[id].soort) + ' teruggezet'); });
    if (nu && JSON.stringify(doel.geo || null) !== JSON.stringify(nu.geo || null)) r.push('vorm teruggezet');
    if (nu && doel.merk && nu.merk && doel.merk !== nu.merk) r.push('merk ' + nu.merk + ' → ' + doel.merk);
    if (!r.length) return merk + ': een stap terug';
    return merk + ': ' + r.slice(0, 2).join(', ') + (r.length > 2 ? ' en nog ' + (r.length - 2) : '');
  }
  /** Wat Ongedaan maken in het werkvlak nu zou doen (zonder het te doen), of null. */
  function stapVoorbeeld(kid) {
    stapSluit();
    var st = stapels(), i = stapIndex(st.terug, kid);
    return i < 0 ? null : stapTekst(st.terug[i].k[kid], kzToestand(kid));
  }
  function ondToestand(o) { var r = { soort: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '' }; ONDEXTRA.forEach(function (x) { if (o[x] !== undefined && o[x] !== '') r[x] = kloon(o[x]); }); return r; }
  function kzToestand(id) {
    var z = zicht(), k = z && z.kozijnen.filter(function (x) { return x.id === id; })[0];
    if (!k) return { id: id, weg: true };
    var onds = {}; k.onderdelen.forEach(function (o) { onds[o.id] = ondToestand(o); });
    var velden = {}; Object.keys(k.velden || {}).forEach(function (s) { var v = k.velden[s]; velden[s] = v && v.w !== undefined && v.w !== null ? String(v.w) : ''; });   // 1.1: de maten (sleutel -> waarde)
    var r = { id: id, weg: false, merk: k.merk, geo: kloon(V.geoVan(k)), aanzicht: kloon(k.aanzicht) || null, onds: onds, velden: velden };
    if (k.muur) r.muur = kloon(k.muur);
    return r;
  }
  function tekToestand(id) {
    var z = zicht(), t = z && z.tekeningen.filter(function (x) { return x.id === id; })[0];
    return t ? { id: id, schaal: kloon(t.schaal) || null, kp: kloon(t.kp) || null, fv: kloon(t.fv) || [] } : null;
  }
  /** De toestand van deze kozijnen (en tekeningen) van voor de handeling onthouden; wat binnen 0,6 s na elkaar gebeurt is een stap. */
  function stapNoteer(kids, tids) {
    if (inTerug || !S.projId) return;
    if (stapOpen && (stapOpen.pid !== S.projId || stapOpen.plek !== stapPlek())) stapSluit();
    if (!stapOpen) stapOpen = { pid: S.projId, k: {}, t: {}, plek: stapPlek() };
    (kids || []).forEach(function (id) { if (id && !(id in stapOpen.k)) stapOpen.k[id] = kzToestand(id); });
    (tids || []).forEach(function (id) { if (id && !(id in stapOpen.t)) { var x = tekToestand(id); if (x) stapOpen.t[id] = x; } });
    clearTimeout(stapKlok); stapKlok = setTimeout(stapSluit, 600);
  }
  /** Een kozijn dat in deze stap nieuw is (tekenen, kopie): terug = weg. */
  function stapNieuw(id) { if (inTerug || !id) return; if (!stapOpen) stapNoteer([]); if (!(id in stapOpen.k)) stapOpen.k[id] = { id: id, weg: true }; }
  function stapSluit() {
    clearTimeout(stapKlok);
    var s = stapOpen; stapOpen = null;
    if (!s || (!Object.keys(s.k).length && !Object.keys(s.t).length)) return;
    var st = stapels(); if (st.pid !== s.pid) return;
    st.terug.push(s); if (st.terug.length > TERUG_MAX) st.terug.shift();
    st.opnieuw = st.opnieuw.filter(function (x) { return x.plek !== s.plek; });   // 1.2.3 (T1): alleen Opnieuw van dit scherm vervalt
    var kid = stapKid();
    document.querySelectorAll('[data-knop=terug],[data-knop=opnieuw]').forEach(function (b) { b.disabled = b.getAttribute('data-knop') === 'terug' ? !kanTerug(kid) : !kanOpnieuw(kid); });
  }
  var PAD_KZ = { '/api/k/vorm': 1, '/api/k/kozijnweg': 1, '/api/k/merk': 1, '/api/kozijnplek': 1 }, PAD_TK = { '/api/k/schaal': 1, '/api/k/koppel': 1, '/api/k/fasevlakken': 1 };
  function stapVoorPad(pad, b) {
    if (!b || inTerug) return;
    if (PAD_KZ[pad]) stapNoteer([b.id]);
    else if (PAD_TK[pad]) stapNoteer([], [b.id]);
    else if (pad === '/api/k/hermerk') stapNoteer((b.lijst || []).map(function (x) { return x.id; }));
    else if (pad === '/api/k/kozijn' || pad === '/api/k/kopie') stapNoteer(b.id ? [b.id] : []);
  }
  function stapNaPad(pad, j) { if ((pad === '/api/k/kozijn' || pad === '/api/k/kopie') && j && j.uit && j.uit.id) stapNieuw(j.uit.id); }
  /** Voor de oude plekken (0.5): de vorm van deze kozijnen onthouden. */
  function bewaarTerug(kozijnen) { stapNoteer(kozijnen.map(function (k) { return k.id; })); }
  /** Een stap terug (opnieuw = false) of opnieuw (true). */
  function terugOfOpnieuw(opnieuw, kid) {
    stapSluit();
    var st = stapels(), van = opnieuw ? st.opnieuw : st.terug, naar = opnieuw ? st.terug : st.opnieuw, si = stapIndex(van, kid), s = van[si], tekst = '';
    if (!s) { toast(opnieuw ? 'Er is niets om opnieuw te doen' + (kid ? ' in dit kozijn.' : '.') : 'Er is niets om terug te zetten' + (kid ? ' in dit kozijn.' : '.')); return Promise.resolve(false); }
    if (paneel) { if (!bewaarMaat()) return Promise.resolve(false); sluitPaneel(); }
    return eerstOpslaan().then(function () {
      var nu = { pid: s.pid, k: {}, t: {}, plek: s.plek };
      Object.keys(s.k).forEach(function (id) { nu.k[id] = kzToestand(id); });
      Object.keys(s.t).forEach(function (id) { var x = tekToestand(id); if (x) nu.t[id] = x; });
      var ks = Object.keys(s.k);
      if (ks.length === 1 && !Object.keys(s.t).length) tekst = stapTekst(s.k[ks[0]], nu.k[ks[0]]);   // 1.2.1 (B1): de melding zegt welk kozijn en welke maat
      // eerst de kozijnen die terugkomen, dan de rest (een merk dat vrijkomt)
      var kl = Object.keys(s.k).map(function (id) { return s.k[id]; }).sort(function (a, b) { return (a.weg ? 0 : 1) - (b.weg ? 0 : 1); });
      inTerug = true;
      return doe('/api/toestand', { kozijnen: kl, tekeningen: Object.keys(s.t).map(function (id) { return s.t[id]; }) }).then(function () {
        inTerug = false; van.splice(van.indexOf(s), 1); naar.push(nu);
        return laadProject(S.projId);
      }, function (e) { inTerug = false; throw e; });
    }).then(function () { toast(tekst ? (opnieuw ? 'Opnieuw: ' : 'Ongedaan: ') + tekst + '.' : opnieuw ? 'Opnieuw gedaan.' : 'Een stap terug.', 'ok'); render(true); return true; })
      .catch(function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); return false; });
  }
  function terugZetten() { return terugOfOpnieuw(false); }
  function opnieuwDoen() { return terugOfOpnieuw(true); }
  /** De knoppen Terug en Opnieuw (gevel, plattegrond, invulblad). */
  function terugKnoppen(klein) {
    return [el('button', { class: 'knop' + (klein ? ' klein' : ''), type: 'button', 'data-knop': 'terug', disabled: !kanTerug(), title: 'De laatste wijziging ongedaan maken (Ctrl+Z)', onclick: terugZetten }, '↶ Terug'),
      el('button', { class: 'knop' + (klein ? ' klein' : ''), type: 'button', 'data-knop': 'opnieuw', disabled: !kanOpnieuw(), title: 'Opnieuw doen (Ctrl+Y of Ctrl+Shift+Z)', onclick: opnieuwDoen }, '↷ Opnieuw')];
  }
  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    var k = String(e.key || '').toLowerCase(), terug = k === 'z' && !e.shiftKey, opn = k === 'y' || (k === 'z' && e.shiftKey);
    if (!terug && !opn) return;
    var a = document.activeElement;
    if (S.dialoog || !S.projId || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    var r = S.route && S.route.naam;
    if (r !== 'tekening' && r !== 'kozijn' && r !== 'fases' && r !== 'naast' && r !== '3dmaken' && !(r === 'project' && S.route.tab === 'kozijnen')) return;   // 1.2.3 (T1): ook in tab Kozijnen (opnieuw merken)   // 1.2.2 (wens 61): peil 0 en de koppellijnen staan nu in 3D maken
    e.preventDefault();
    var kid = stapKid();   // 1.2.1 (B1): in het werkvlak alleen het kozijn dat open staat
    if (kid) { if (!twSluitPn()) return; terugOfOpnieuw(!terug, kid); return; }
    if (terug) terugZetten(); else opnieuwDoen();
  });

  // ------------------------------------------------------------------ 0.5 wens 15: Stretch deel / Stretch geheel in de tekening van het invulblad, met snappen; TS/TO slepen
  function svgPunt(sv, e) { var r = sv.getBoundingClientRect(), f = sv.viewBox.baseVal.width / r.width; return [(e.clientX - r.left) * f, (e.clientY - r.top) * f]; }
  function lijnAfst(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
  }
  function stretchSlepen(sv, kid, zijde) {
    var g = sv._kz, sleep = null, laag = svgA('g', { class: 'stretch-laag', 'pointer-events': 'none' }), SNAP = 8;
    sv.appendChild(laag);
    sv.classList.add('stretch');
    var binnen = zijde === 'binnen';
    function px(p) { return [g.X0 + p[0] * g.DW, g.Y0 + p[1] * g.DH]; }
    function norm(q) { return [(q[0] - g.X0) / g.DW, (q[1] - g.Y0) / g.DH]; }
    function wis() { laag.textContent = ''; }
    function hulplijn(liggend, w) {   // de stippellijn waarop hij springt (w in px)
      var r = sv.viewBox.baseVal;
      laag.appendChild(svgA('line', liggend ? { x1: 0, y1: w, x2: r.width, y2: w, class: 'snaplijn' } : { x1: w, y1: 0, x2: w, y2: r.height, class: 'snaplijn' }));
    }
    function vormLijn(poly) {
      laag.appendChild(svgA('polygon', { points: poly.map(function (p) { var q = px(p); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '), class: 'stretch-vorm' }));
    }
    function kozijn() { return zicht().kozijnen.filter(function (x) { return x.id === kid; })[0]; }
    /** 1.2.6 (wens 89): de hoeken waar een staande en een liggende rand samenkomen (bij een boog niet bovenin). */
    function hoekGrepen() {
      var poly = g.poly, n = poly.length, r = [], boog = g.nep && !g.aanz;
      poly.forEach(function (q, i) {
        var a = (i - 1 + n) % n, ra = V.randRichting(poly, a, 1e-6), rb = V.randRichting(poly, i, 1e-6);
        if (!ra || !rb || ra === rb) return;
        var s = ra === 'staand' ? a : i, l = ra === 'liggend' ? a : i;
        if (boog && V.buitenNormaal(poly, l)[1] < -0.5) return;
        r.push({ q: q, s: s, l: l });
      });
      return r;
    }
    /** De grepen in beeld: een rondje midden op elke rechte rand, een vierkantje op elke hoek (alleen Stretch geheel). */
    function grepen() {
      if (S.stretch !== 'geheel') return;
      var gg = svgA('g', { class: 'stretch-grepen', 'pointer-events': 'none' }), poly = g.poly, n = poly.length, boog = g.nep && !g.aanz;
      if (k0 && ((g.nep && !g.aanz) || k0.vorm === 'rond') && (k0.vorm === 'rond' || !boogStretchKan(k0))) return;
      poly.forEach(function (q, i) {
        if (!V.randRichting(poly, i, 1e-6)) return;
        if (boog && V.buitenNormaal(poly, i)[1] < -0.5) return;
        var a = px(q), b = px(poly[(i + 1) % n]);
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 24) return;
        gg.appendChild(svgA('circle', { class: 'stretch-greep', cx: ((a[0] + b[0]) / 2).toFixed(1), cy: ((a[1] + b[1]) / 2).toFixed(1), r: 7 }));
      });
      hoekGrepen().forEach(function (h) { var c = px(h.q); gg.appendChild(svgA('rect', { class: 'stretch-greep hoek', x: (c[0] - 7).toFixed(1), y: (c[1] - 7).toFixed(1), width: 14, height: 14 })); });
      sv.appendChild(gg);
    }
    var k0 = kozijn();
    grepen();
    sv.addEventListener('pointerdown', function (e) {
      var p = svgPunt(sv, e), poly = g.poly, beste = null, bd = 14;
      e.preventDefault();
      g.segs.forEach(function (s) { var d = lijnAfst(p, px([s.x1, s.y1]), px([s.x2, s.y2])); if (d < bd) { bd = d; beste = { soort: 'lijn', s: s }; } });
      poly.forEach(function (q, i) { var d = lijnAfst(p, px(q), px(poly[(i + 1) % poly.length])); if (d < bd - 2) { bd = d; beste = { soort: 'rand', i: i }; } });
      if (S.stretch === 'geheel') hoekGrepen().forEach(function (h) { var d = Math.hypot(p[0] - px(h.q)[0], p[1] - px(h.q)[1]); if (d < 20 && (!beste || beste.soort !== 'hoek' || d < beste.dd)) beste = { soort: 'hoek', s1: h.s, s2: h.l, dd: d }; });   // 1.2.6 (wens 89): een hoekgreep gaat voor
      if (!beste) return;
      var k = kozijn();
      if (!k) return;
      var boogOk = (g.nep && !g.aanz) || k.vorm === 'rond' ? (k.vorm !== 'rond' && boogStretchKan(k) ? true : false) : null;   // null = rechte randen (zoals altijd), true = boog (1.2.6, wens 89), false = niet
      if (beste.soort === 'lijn') {
        var oo = k.onderdelen.filter(function (o) { return o.id === beste.s.id; })[0];
        if (oo && oo.positie) { toast('Deze ' + (oo.soort === 'TS' ? 'tussenstijl' : 'tussendorpel') + ' heeft een maat (' + getal(oo.positie) + ' mm vanaf ' + oo.vanaf + '): de maat is leidend, slepen verandert het beeld niet.'); return; }
        sleep = beste;
      } else if (beste.soort === 'hoek') {   // 1.2.6 (wens 89): een hoek slepen = de staande en de liggende rand samen (breder en hoger tegelijk)
        if (boogOk === false) { toast('Stretch werkt op een kozijn met rechte randen. Een boog pas je aan met Vorm aanpassen; een rond kozijn in de gevel met Bewerken.'); return; }
        sleep = beste;
      } else {
        if (boogOk === false) { toast('Stretch werkt op een kozijn met rechte randen. Een boog pas je aan met Vorm aanpassen; een rond kozijn in de gevel met Bewerken.'); return; }
        var richting = V.randRichting(poly, beste.i, 1e-6);
        if (!richting) { toast('Alleen een rechte liggende of staande rand kun je slepen.'); return; }
        beste.richting = richting; beste.n = V.buitenNormaal(poly, beste.i);
        if (boogOk && (S.stretch === 'deel' || beste.n[1] < -0.5)) { toast(S.stretch === 'deel' ? 'Bij een boog kan Stretch geheel: de zijkant of de onderkant slepen.' : 'De boog zelf pas je aan met de pijlhoogte; sleep de zijkant of de onderkant.'); return; }
        var a0 = poly[beste.i], b0 = poly[(beste.i + 1) % poly.length], L = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
        if (S.stretch === 'deel') {
          var cuts = V.randStukken(poly, beste.i, g.segs, 1e-4), q = norm(p), t = ((q[0] - a0[0]) * (b0[0] - a0[0]) + (q[1] - a0[1]) * (b0[1] - a0[1])) / L;
          beste.a = 0; beste.b = L;
          for (var j = 0; j + 1 < cuts.length; j++) if (t >= cuts[j] - 1e-9 && t <= cuts[j + 1] + 1e-9) { beste.a = cuts[j]; beste.b = cuts[j + 1]; break; }
        }
        sleep = beste;
      }
      sleep.p0 = p; sleep.d = 0; sleep.bewogen = false; sleep.boog = boogOk === true;
      try { sv.setPointerCapture(e.pointerId); } catch (x) { }
    });
    sv.addEventListener('pointermove', function (e) {
      if (!sleep) return;
      var p = svgPunt(sv, e), poly = g.poly;
      if (!sleep.bewogen && Math.hypot(p[0] - sleep.p0[0], p[1] - sleep.p0[1]) < 4) return;
      sleep.bewogen = true;
      wis();
      if (sleep.soort === 'lijn') {
        var s = sleep.s, ts = s.soort === 'TS', w = ts ? p[0] : p[1], kand = [];
        poly.forEach(function (q) { kand.push(px(q)[ts ? 0 : 1]); });
        g.segs.forEach(function (x) { if (x.id !== s.id && x.soort === s.soort) kand.push(ts ? px([x.x1, 0])[0] : px([0, x.y1])[1]); });
        var sn = V.snap(w, kand, SNAP);
        if (sn.op !== null) hulplijn(!ts, sn.w);
        var n = norm(ts ? [sn.w, 0] : [0, sn.w]), R = g.RN;
        sleep.f = ts ? (n[0] - R.x1) / (R.x2 - R.x1) : (R.yb - n[1]) / (R.yb - R.yt);
        sleep.f = Math.round(Math.max(0.03, Math.min(0.97, sleep.f)) * 10000) / 10000;
        var a = ts ? px([R.x1 + sleep.f * (R.x2 - R.x1), s.y1]) : px([s.x1, R.yb - sleep.f * (R.yb - R.yt)]), b = ts ? px([R.x1 + sleep.f * (R.x2 - R.x1), s.y2]) : px([s.x2, R.yb - sleep.f * (R.yb - R.yt)]);
        laag.appendChild(svgA('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'stretch-lijn' }));
        return;
      }
      if (sleep.soort === 'hoek') {   // 1.2.6 (wens 89): de staande en de liggende rand van de hoek samen
        var nS = V.buitenNormaal(poly, sleep.s1), nL = V.buitenNormaal(poly, sleep.s2), kx = [], ky = [];
        poly.forEach(function (v) { kx.push(px(v)[0]); ky.push(px(v)[1]); });
        g.segs.forEach(function (x) { if (x.soort === 'TS') kx.push(px([x.x1, 0])[0]); if (x.soort === 'TO') ky.push(px([0, x.y1])[1]); });
        var sx = V.snap(p[0], kx, SNAP), sy = V.snap(p[1], ky, SNAP), nq = norm([sx.w, sy.w]);
        var dS = (Math.max(-1, Math.min(2, nq[0])) - poly[sleep.s1][0]) * nS[0], dL = (Math.max(-1, Math.min(2, nq[1])) - poly[sleep.s2][1]) * nL[1];
        var h1 = V.stretchGeheel(poly, {}, sleep.s1, dS, 1e-4).hoeken, jl = -1;
        h1.forEach(function (v, jj) { if (jl < 0 && V.randRichting(h1, jj, 1e-6) === 'liggend' && Math.abs(V.buitenNormaal(h1, jj)[1] - nL[1]) < 1e-6) jl = jj; });
        var h2 = jl >= 0 ? V.stretchGeheel(h1, {}, jl, dL, 1e-4).hoeken : h1, K2 = kader(h2);
        if (K2[2] - K2[0] < 0.05 || K2[3] - K2[1] < 0.05) return;
        sleep.nieuw = { hoeken: h2 }; sleep.dS = dS; sleep.dL = dL; sleep.nS = nS; sleep.nL = nL; sleep.d = Math.abs(dS) + Math.abs(dL);
        if (sx.op !== null) hulplijn(false, sx.w);
        if (sy.op !== null) hulplijn(true, sy.w);
        vormLijn(h2);
        return;
      }
      var lig = sleep.richting === 'liggend', i = sleep.i, a0 = poly[i], kand2 = [];
      poly.forEach(function (q) { kand2.push(px(q)[lig ? 1 : 0]); });
      g.segs.forEach(function (x) { if (lig && x.soort === 'TO') kand2.push(px([0, x.y1])[1]); if (!lig && x.soort === 'TS') kand2.push(px([x.x1, 0])[0]); });
      var sn2 = V.snap(lig ? p[1] : p[0], kand2, SNAP), nw = norm(lig ? [0, sn2.w] : [sn2.w, 0])[lig ? 1 : 0];
      // niet voorbij de overkant: minstens 5 % van het kozijn blijft over
      var b0 = poly[(i + 1) % poly.length], mid = lig ? (a0[0] + b0[0]) / 2 : (a0[1] + b0[1]) / 2, ov = lig ? V.snijV(poly, mid) : V.snijU(poly, mid);
      if (ov) { if ((lig ? sleep.n[1] : sleep.n[0]) > 0) nw = Math.max(nw, ov[0] + 0.05); else nw = Math.min(nw, ov[1] - 0.05); }
      nw = Math.max(-1, Math.min(2, nw));
      sleep.d = (nw - (lig ? a0[1] : a0[0])) * (lig ? sleep.n[1] : sleep.n[0]);
      sleep.nieuw = S.stretch === 'deel' ? V.stretchDeel(poly, {}, i, sleep.a, sleep.b, sleep.d, 1e-4) : V.stretchGeheel(poly, {}, i, sleep.d, 1e-4);
      if (sn2.op !== null) hulplijn(lig, sn2.w);
      vormLijn(sleep.nieuw.hoeken);
    });
    function klaar() {
      var sl = sleep; sleep = null; wis();
      if (!sl || !sl.bewogen) return;
      var k = kozijn();
      if (!k) return;
      if (sl.soort === 'lijn') {
        if (sl.f === undefined) return;
        var o = k.onderdelen.filter(function (x) { return x.id === sl.s.id; })[0];
        if (!o) return;
        var f = binnen && o.soort === 'TS' ? Math.round((1 - sl.f) * 10000) / 10000 : sl.f, so = serverOnderdeel(k.id, o.id);
        if (stapKid()) S.stretch = null;   // 1.2.4 (wens 71): in het werkvlak een keer
        bewaarTerug([k], 'lijn');
        zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '', f: f, basis: so ? so.n : 0 });
        render(true);
        return;
      }
      if (!sl.nieuw || Math.abs(sl.d) < 1e-4) return;
      if (stapKid()) S.stretch = null;
      if (sl.boog) boogStretchOpslaan(k, sl, g, binnen);   // 1.2.6 (wens 89): bij een boog de rechthoek eronder breder of hoger
      else stretchOpslaan(k, sl.nieuw.hoeken.map(function (q) { return [binnen ? 1 - q[0] : q[0], q[1]]; }), !!g.aanz);
      stretchMelding(k);
    }
    sv.addEventListener('pointerup', klaar);
    sv.addEventListener('pointercancel', function () { sleep = null; wis(); });
  }
  /** 1.2.6 (wens 89): een kozijn met een boog (onderdeel Boog, de rechthoek eronder) kan breder of hoger: de zijkanten en de onderkant, niet de boog zelf. */
  function boogStretchKan(k) {
    if (!k || k.plat || k.vorm === 'rond' || !k.pts || !(k.vorm === 'rechthoek' || k.pts.length === 4)) return false;
    if (!k.onderdelen.some(function (o) { return o.soort === 'Ronding/boog'; })) return false;
    var geo = k.geo ? V.geoVan(k) : null;
    return !(geo && V.bovenBoog(geo) !== null);
  }
  /** De rechthoek onder de boog breder of hoger maken; de TS/TD en vakken houden hun plek als deel van de breedte en hoogte (ze schuiven mee). */
  function boogStretchOpslaan(k, sl, g, binnen) {
    var r0 = kader(k.pts), w0 = r0[2] - r0[0], h0 = r0[3] - r0[1], pk = g.pk ? g.pk[1] : 0, uy = h0 / Math.max(0.05, 1 - pk), x1 = r0[0], x2 = r0[2], y1 = r0[1], y2 = r0[3];
    function rand(n, d) {
      if (Math.abs(n[0]) > 0.5) { if ((binnen ? -n[0] : n[0]) > 0) x2 += d * w0; else x1 -= d * w0; }
      else if (n[1] > 0.5) y2 += d * uy;
    }
    if (sl.soort === 'hoek') { rand(sl.nS, sl.dS); rand(sl.nL, sl.dL); } else rand(sl.n, sl.d);
    if (x2 - x1 < w0 * 0.05 || y2 - y1 < h0 * 0.05) return;
    bewaarTerug([k], 'geo');
    doe('/api/k/vorm', { id: k.id, geo: { soort: 'hoeken', hoeken: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], bogen: {} } }).then(function () { return laadProject(S.projId); })
      .then(function () { render(true); }, function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); });
  }
  /** 1.2.6 (wens 89): Stretch verandert alleen de tekening; ingevulde maten blijven staan (een melding, niets stil overschreven). */
  function stretchMelding(k) {
    var l = ['b_boven', 'b_midden', 'b_onder', 'h_links', 'h_midden', 'h_rechts'].filter(function (s) { return waarde(k, s) || waarde(k, 'bu_' + s) || waarde(k, 'vb.' + s) || waarde(k, 'vb.bu_' + s); });
    if (l.length) toast('Alleen de tekening is groter of kleiner: de ingevulde maten (' + l.length + ' van breedte en hoogte) blijven zoals ze zijn.', 'ok');
  }
  /** De nieuwe vorm na Stretch opslaan (hoeken in 0..1 van het oude kader, vanuit buiten), met de plekken van TS/TO/vullingen omgerekend. */
  function stretchOpslaan(k, hn, aanz) {
    var Ro = { x1: 0, x2: 1, yt: 0, yb: 1 }, K = kader(hn), Rn = { x1: K[0], x2: K[2], yt: K[1], yb: K[3] };
    var plek = V.herrekenPlekken(k.onderdelen, Ro, Rn), body;
    if (aanz) body = { id: k.id, aanzicht: { hoeken: hn } };
    else {
      var r0 = kader(k.pts), w0 = r0[2] - r0[0], h0 = r0[3] - r0[1];
      body = { id: k.id, geo: { soort: 'hoeken', hoeken: hn.map(function (q) { return [r0[0] + q[0] * w0, r0[1] + q[1] * h0]; }), bogen: {} } };
    }
    bewaarTerug([k], aanz ? 'aanzicht' : 'geo');
    var hoeken = hn.length;
    doe('/api/k/vorm', body).then(function () {
      plek.forEach(function (x) {
        var o = x.o, so = serverOnderdeel(k.id, o.id), w = { soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: o.soort, positie: o.positie || '', vanaf: o.vanaf || '', opm: o.opm || '', basis: so ? so.n : 0 };
        if (x.f !== undefined) w.f = x.f; else { w.vx = x.vx; w.vy = x.vy; }
        zetInWachtrij(w);
      });
      return laadProject(S.projId);
    }).then(function () {
      // 1.2.2 (wens 72): geen melding, de tekening laat het zien
      render(true);
    }, function (e) { toast(e.message, 'fout'); laadProject(S.projId).then(function () { render(true); }); });
  }

  // ------------------------------------------------------------------ 0.5 wens 20: kruismaat
  function kruisDialoog(k, zijde) {
    var werk = 'binnen', soort = 'vak', wk = el('div', { class: 'keuzes' }), sk = el('div', { class: 'keuzes' });
    function vul() {
      sk.textContent = ''; wk.textContent = '';
      [['vak', 'Een vak aantikken'], ['heel', 'Heel kozijn']].forEach(function (x) { sk.appendChild(el('button', { type: 'button', class: soort === x[0] ? 'aan' : '', onclick: function () { soort = x[0]; vul(); } }, x[1])); });
      [['binnen', 'Binnenwerks'], ['buiten', 'Buitenwerks']].forEach(function (x) { wk.appendChild(el('button', { type: 'button', class: werk === x[0] ? 'aan' : '', onclick: function () { werk = x[0]; vul(); } }, x[1])); });
    }
    vul();
    dialoog('Kruismaat · ' + k.merk + (zijde === 'binnen' ? ' (vanuit binnen)' : ''), [el('p', { class: 'zacht' }, 'Twee diagonalen als extra controle: D1 van linksonder naar rechtsboven, D2 van linksboven naar rechtsonder.'),
      el('div', null, el('div', { class: 'zacht klein' }, 'Waarvan'), sk), el('div', null, el('div', { class: 'zacht klein' }, 'Gemeten'), wk),
      el('p', { class: 'zacht klein' }, 'Binnenwerks = binnen de dikte van dorpel en stijl; buitenwerks = erbuiten. De maten horen bij de zijde van de schakelaar bovenaan.')],
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Verder', klasse: 'hoofd', waarde: 'ok' }]).then(function (ok) {
        if (!ok) return;
        if (soort === 'vak') { S.kruisKies = { werk: werk }; render(true); toast('Tik het vak aan.'); return; }
        var wv = S.tw && S.tw.kid === k.id && werkvlakBouw();
        if (wv && werk === 'binnen') { S.tw.tab = 'maat'; S.tw.vel = null; twOpen('diag_1'); toast('De kruismaat over het hele kozijn binnenwerks zijn de diagonalen D1 en D2 bij Maatvoering.', 'ok'); return; }   // 1.2.1 (B11): niet twee keer dezelfde diagonalen
        var oid = nieuwId();
        zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: oid, onderdeel: 'Kruismaat', positie: '', vanaf: '', opm: '', werk: werk, basis: 0 });
        if (wv) { S.tw.vel = null; twOpen('o.' + oid + '.d1'); toast('Kruismaat over het hele kozijn: vul D1 en D2 in.', 'ok'); return; }   // 1.2.1 (B11): meteen het cijferblok
        render(true);
        toast('Kruismaat over het hele kozijn: vul D1 en D2 in de tekening in.', 'ok');
      });
  }
  /** In de tekening een vak aantikken voor de kruismaat. */
  function kruisKlik(sv, kid, zijde) {
    var g = sv._kz;
    sv.classList.add('stretch');
    sv.addEventListener('click', function (e) {
      if (!S.kruisKies) return;
      var p = svgPunt(sv, e), u = (p[0] - g.X0) / g.DW, v = (p[1] - g.Y0) / g.DH, vi = V.vakBij(g.vakken, u, v);
      if (vi < 0 || u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) { toast('Tik in een vak van het kozijn.'); return; }
      var c = g.vakken[vi].c, R = g.RN, werk = S.kruisKies.werk;
      var w = { soort: 'onderdeel', kozijn: kid, oid: nieuwId(), onderdeel: 'Kruismaat', positie: '', vanaf: '', opm: '', werk: werk, vx: Math.round((c[0] - R.x1) / (R.x2 - R.x1) * 10000) / 10000, vy: Math.round((R.yb - c[1]) / (R.yb - R.yt) * 10000) / 10000, basis: 0 };
      S.kruisKies = null;
      zetInWachtrij(naarOpslag(w, zijde));
      if (S.tw && S.tw.kid === kid && werkvlakBouw()) { S.tw.vel = null; twOpen('o.' + w.oid + '.d1'); toast('Kruismaat in vak ' + (vi + 1) + ': vul D1 en D2 in.', 'ok'); return; }   // 1.2.1 (B11)
      render(true);
      toast('Kruismaat in vak ' + (vi + 1) + ': vul D1 en D2 in de tekening in.', 'ok');
    });
  }
  /** 0.7 wens 13: roede tekenen in de tekening van het invulblad: twee tikken of een streep in een vak. */
  function roedeTekenen(sv, kid, zijde) {
    var g = sv._kz, laag = svgA('g', { class: 'stretch-laag', 'pointer-events': 'none' }), eerste = null, neer = null;
    sv.appendChild(laag); sv.classList.add('stretch');
    function norm(p) { return [(p[0] - g.X0) / g.DW, (p[1] - g.Y0) / g.DH]; }
    function klaar(a, b) {
      eerste = null; laag.textContent = '';
      var k = zicht().kozijnen.filter(function (x) { return x.id === kid; })[0];
      if (!k) return;
      var r = V.nieuweRoede({ R: g.RN, vakken: g.vakken }, norm(a), norm(b));
      if (!r) { toast('Teken de roede binnen een vak van het kozijn.'); return; }
      var een = !!stapKid(); if (een) S.roedeTek = false;   // 1.2.4 (wens 71): in het werkvlak een keer
      if (!roedeErbij(k, r, zijde, false) && een) { S.roedeTek = true; render(true); }
    }
    sv.addEventListener('pointerdown', function (e) { neer = svgPunt(sv, e); e.preventDefault(); });
    sv.addEventListener('pointerup', function (e) {
      if (!neer) return;
      var p = svgPunt(sv, e), a = neer; neer = null;
      if (Math.hypot(p[0] - a[0], p[1] - a[1]) > 14) { klaar(a, p); return; }   // een streep
      if (!eerste) { eerste = p; laag.appendChild(svgA('circle', { cx: p[0], cy: p[1], r: 5, class: 'roede-punt' })); return; }   // eerste tik
      klaar(eerste, p);   // tweede tik
    });
  }
  /** 0.7 wens 14: rooster tekenen: een tik in een vak (of een streep bovenin): over de hele vakbreedte. */
  function roosterTekenen(sv, kid, zijde) {
    var g = sv._kz, neer = null;
    sv.classList.add('stretch');
    sv.addEventListener('pointerdown', function (e) { neer = svgPunt(sv, e); e.preventDefault(); });
    sv.addEventListener('pointerup', function (e) {
      if (!neer) return;
      var p = svgPunt(sv, e), m = [(p[0] + neer[0]) / 2, (p[1] + neer[1]) / 2]; neer = null;
      var u = (m[0] - g.X0) / g.DW, v = (m[1] - g.Y0) / g.DH, vi = V.vakBij(g.vakken, u, v);
      if (vi < 0 || u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) { toast('Tik in een vak van het kozijn.'); return; }
      var k = zicht().kozijnen.filter(function (x) { return x.id === kid; })[0], c = V.rompPlek(g.RN, g.vakken[vi].c[0], g.vakken[vi].c[1]);
      if (stapKid()) S.roosterTek = false;   // 1.2.4 (wens 71): in het werkvlak een keer
      if (k) roosterErbij(k, c[0], c[1], zijde, vi, false);
    });
  }
  function kruisWijzig(k, o, zijde) {
    var werk = o.werk === 'buiten' ? 'buiten' : 'binnen', wk = el('div', { class: 'keuzes' });
    function vul() { wk.textContent = ''; [['binnen', 'Binnenwerks'], ['buiten', 'Buitenwerks']].forEach(function (x) { wk.appendChild(el('button', { type: 'button', class: werk === x[0] ? 'aan' : '', onclick: function () { werk = x[0]; vul(); } }, x[1])); }); }
    vul();
    var opm = el('input', { type: 'text', maxlength: 300, value: o.opm || '', 'aria-label': 'Opmerking' });
    dialoog('Kruismaat · ' + k.merk, [el('p', { class: 'zacht' }, kruisNaam(kozijnZijde(k, zijde), o) + '. D1 en D2 vul je in de tekening in.'), wk, el('label', { class: 'veld' }, el('span', null, 'Opmerking'), opm)],
      [{ tekst: 'Weghalen', klasse: 'gevaar', waarde: 'weg' }, { tekst: 'Annuleren', waarde: null }, { tekst: 'Opslaan', klasse: 'hoofd', waarde: 'ok' }]).then(function (w) {
        if (w === 'weg') { ondWeg(k.id, o.id); render(true); return; }
        if (w !== 'ok') return;
        var so = serverOnderdeel(k.id, o.id);
        zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: 'Kruismaat', positie: '', vanaf: '', opm: opm.value.trim(), werk: werk, basis: so ? so.n : 0 });
        render(true);
      });
  }

  /** Wens 19: breedte en afwijkende diepte van een TS of TO als tekst (met ' · ' ervoor), anders leeg. */
  function ondExtraTekst(o) {
    var r = [];
    if (o.breedte) r.push('breedte ' + getal(o.breedte) + ' mm');
    if (o.diepte) r.push((o.diepte === 'terug' ? 'terugliggend' : 'uitstekend') + (o.dieptemaat ? ' ' + getal(o.dieptemaat) + ' mm' : '') + (o.dieptevanaf ? ' vanaf ' + o.dieptevanaf + 'zijde' : ''));
    return r.length ? ' · ' + r.join(' · ') : '';
  }
  function serverOnderdeel(kid, oid) { var k = serverKozijn(kid); return k ? k.onderdelen.filter(function (o) { return o.id === oid; })[0] : null; }
  function onderdeelDialoog(k, soort, o, zijde) {
    zijde = zijde === 'binnen' ? 'binnen' : 'buiten';
    var vanZijde = zijde === 'binnen' ? ' (vanuit binnen)' : '';
    if (soort === 'Ronding/boog') { vormDialoog(k); return; }
    if (soort === 'Kruismaat') { kruisWijzig(k, o, zijde); return; }
    if (soort === 'Roeden') { roedenDialoog(k, o, zijde); return; }   // 0.7 wens 13
    var metVak = soort === 'Ventilatierooster' && o && o.vx !== undefined && o.vx !== '', plek = o && o.plek ? o.plek : 'glas', pk = el('div', { class: 'keuzes', 'data-keuze': 'roosterplek' });   // 0.7 wens 14
    function vulP() { pk.textContent = ''; V.ROOSTERPLEKKEN.forEach(function (x) { pk.appendChild(el('button', { type: 'button', class: plek === x ? 'aan' : '', 'data-plek': x, onclick: function () { plek = x; vulP(); } }, V.ROOSTERNAAM[x].charAt(0).toUpperCase() + V.ROOSTERNAAM[x].substring(1))); }); }
    vulP();
    if (soort === 'Vulling') {   // de vulling van een vak wijzigen (ook op de bouw: wat er echt zit); vanuit binnen: links en rechts zoals je ze ziet
      var keuze = o ? o.vulling : 'Vast glas', rij = el('div', { class: 'vul-keuzes' });
      var vulV = function () { rij.textContent = ''; rij.appendChild(el('p', { class: 'zacht klein' }, 'L en R = de kant van de scharnieren; bij een dubbel raam of dubbele deur: de loopvleugel.')); rij.appendChild(vulKiezer(keuze, false, function (s) { keuze = s; vulV(); })); };   // 0.8 wens 27
      vulV();
      var opmV = el('input', { type: 'text', maxlength: 300, value: o ? o.opm : '', placeholder: 'bv. met hor' });
      dialoog('Vakvulling ' + k.merk + vanZijde, [rij, el('label', { class: 'veld' }, el('span', null, 'Opmerking'), opmV)], [{ tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
          var so = o ? serverOnderdeel(k.id, o.id) : null;
          zetInWachtrij(naarOpslag({ soort: 'onderdeel', kozijn: k.id, oid: o.id, onderdeel: 'Vulling', positie: '', vanaf: '', opm: opmV.value.trim(), vulling: keuze, basis: so ? so.n : 0 }, zijde));
          return true;
        }
      }]).then(function (ok) { if (ok) render(true); });
      return;
    }
    var pos = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', value: o ? o.positie : '', 'aria-label': 'Positie in mm' });
    var vanaf = o ? o.vanaf : (soort === 'TS' ? 'links' : 'onder');
    var kz = el('div', { class: 'keuzes' });
    function vul() {
      kz.textContent = '';
      // 1.2.1 (B18): een TO meet je vanaf onder of boven, een TS vanaf links of rechts (een oude afwijkende keuze blijft zichtbaar)
      var mag = soort === 'TO' ? ['onder', 'boven'] : soort === 'TS' ? ['links', 'rechts'] : null;
      (S.stand.vanaf || []).filter(function (v) { return !mag || mag.indexOf(v) >= 0 || v === vanaf; }).forEach(function (v) { kz.appendChild(el('button', { type: 'button', class: v === vanaf ? 'aan' : '', onclick: function () { vanaf = v; vul(); } }, v)); });
    }
    vul();
    var opm = el('input', { type: 'text', maxlength: 300, value: o ? o.opm : '', placeholder: soort === 'Ventilatierooster' ? 'bv. wit, zelfregelend' : soort === 'Ronding/boog' ? 'bv. segmentboog' : '' });
    var isBoog = soort === 'Ronding/boog', lijnSoort = soort === 'TS' || soort === 'TO';
    // wens 19: breedte en afwijkende diepte (terugliggend of uitstekend, met een maat). 0.5 (V37): de zijde volgt de schakelaar bovenaan, geen losse keuze meer
    var breedte = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', value: o && o.breedte ? o.breedte : '', 'aria-label': 'Breedte in mm' });
    var diepte = o && o.diepte ? o.diepte : '';
    var dMaat = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', value: o && o.dieptemaat ? o.dieptemaat : '', 'aria-label': 'Diepte in mm' });
    var dk = el('div', { class: 'keuzes' }), diepteVak = el('div', null);
    function vulD() {
      dk.textContent = ''; diepteVak.textContent = '';
      [['', 'Gelijk'], ['terug', 'Terugliggend'], ['uit', 'Uitstekend']].forEach(function (x) { dk.appendChild(el('button', { type: 'button', class: diepte === x[0] ? 'aan' : '', onclick: function () { diepte = x[0]; vulD(); } }, x[1])); });
      if (diepte) {
        diepteVak.appendChild(el('label', { class: 'veld' }, el('span', null, (diepte === 'terug' ? 'Hoeveel terugliggend' : 'Hoeveel uitstekend') + ' (mm), vanaf de ' + zijde + 'zijde'), dMaat));
        diepteVak.appendChild(el('p', { class: 'zacht klein' }, 'Gemeten vanaf de ' + zijde + 'zijde: dat volgt de schakelaar Vanuit buiten / Vanuit binnen bovenaan het blad.'));
      }
    }
    vulD();
    var uitleg = soort === 'TS' ? 'Positie: hart van de tussenstijl (mm)' : soort === 'TO' ? 'Positie: hart van de tussendorpel (mm)' : 'Positie: onderkant van het rooster (mm)';
    dialoog((o ? 'Wijzig ' : 'Nieuw: ') + M.soortNaam(soort) + vanZijde, [
      isBoog ? el('p', { class: 'zacht' }, 'De boog komt bovenin de tekening. De pijlhoogte (van de aanzet tot de top) vul je in de tekening in, rechts naast de boog.') : null,
      metVak ? el('p', { class: 'zacht' }, roosterNaam(kozijnZijde(k, zijde), o) + '. Het rooster loopt over de hele vakbreedte, tenzij je naast de tekening een breedte invult. De hoogte vul je daar ook in (mag leeg).') : null,
      metVak ? el('div', null, el('div', { class: 'zacht klein' }, 'Plek'), pk) : null,
      isBoog || metVak ? null : el('label', { class: 'veld' }, el('span', null, uitleg), pos),
      isBoog || metVak ? null : el('div', null, el('div', { class: 'zacht klein' }, 'Gemeten vanaf'), kz),
      isBoog || metVak ? null : el('p', { class: 'zacht klein' }, 'Zonder positie toont de tekening hem op zijn plek uit de gevel (alleen het beeld; de maat is leidend).' + (soort === 'Ventilatierooster' ? ' Hoogte en breedte van het rooster vul je naast de tekening in. Een rooster in een vak tekenen: knop Rooster tekenen.' : '')),
      lijnSoort ? el('div', { class: 'extra-ond' }, el('label', { class: 'veld' }, el('span', null, 'Breedte ' + (soort === 'TS' ? 'van de stijl' : 'van de dorpel') + ' (mm, mag leeg)'), breedte),
        el('div', null, el('div', { class: 'zacht klein' }, 'Diepte t.o.v. het kozijn'), dk), diepteVak) : null,
      el('label', { class: 'veld' }, el('span', null, 'Opmerking'), opm)],
      [{ tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
          var x = isBoog ? '' : pos.value.replace(/[\s.]/g, '');
          if (isBoog) vanaf = '';
          if (x !== '' && (!/^\d+$/.test(x) || +x < 1 || +x > 20000)) throw new Error('Positie: alleen een heel getal in mm.');
          var so = o ? serverOnderdeel(k.id, o.id) : null;
          var w = { soort: 'onderdeel', kozijn: k.id, oid: o ? o.id : nieuwId(), onderdeel: soort, positie: x === '' ? '' : String(+x), vanaf: vanaf, opm: opm.value.trim(), basis: so ? so.n : 0 };
          if (metVak) { w.positie = ''; w.vanaf = ''; w.plek = plek; }
          if (lijnSoort) {
            var b = breedte.value.replace(/[\s.]/g, ''), dm = dMaat.value.replace(/[\s.]/g, '');
            if ((b && !/^\d+$/.test(b)) || (dm && !/^\d+$/.test(dm))) throw new Error('Breedte en diepte: alleen een heel getal in mm.');
            w.breedte = b; w.diepte = diepte; w.dieptemaat = diepte ? dm : ''; w.dieptevanaf = diepte ? zijde : '';
            if (diepte || (o && o.zijde)) w.zijde = diepte && zijde === 'binnen' ? 'binnen' : '';   // het onderdeel hoort bij de zijde van de schakelaar
          }
          zetInWachtrij(naarOpslag(w, zijde));
          return true;
        }
      }]).then(function (ok) { if (ok) render(true); });
  }

  // ------------------------------------------------------------------ foto's
  /** Verkleinen op het toestel: hooguit 1600 px, JPEG 80 %, zodat hij in de wachtrij past en snel verstuurd wordt. */
  function verklein(file) {
    return new Promise(function (klaar, mis) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var max = 1600, w = img.naturalWidth, h = img.naturalHeight, f = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.round(w * f); c.height = Math.round(h * f);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) klaar(b); else mis(new Error('De foto kon niet worden verkleind.')); }, 'image/jpeg', 0.8);
      };
      img.onerror = function () { URL.revokeObjectURL(url); mis(new Error('Dit bestand is geen foto die de browser kan lezen.')); };
      img.src = url;
    });
  }
  /** Wens 23: de knop Foto naast de tabbladen: camera of galerij; de foto wordt verkleind (1600 px, JPEG 80 %) en hoort bij dit kozijn. */
  function fotoMenu(k) {
    // de keuze opent het bestandsvenster meteen in de klik (een telefoon staat dat alleen direct bij een tik toe)
    function kies(camera) {
      fotoKiezen(k, camera);
      var d = document.querySelector('.dialoog-achter .dialoog .knoppen button');
      if (d) d.click();
    }
    dialoog('Foto bij ' + k.merk, [el('p', { class: 'zacht' }, 'De foto wordt verkleind bewaard bij dit kozijn en gaat mee bij delen en in de afdruk.'),
      el('div', { class: 'knoppenrij' }, el('button', { class: 'knop goud groot', type: 'button', onclick: function () { kies(true); } }, 'Foto maken'),
        el('button', { class: 'knop groot', type: 'button', onclick: function () { kies(false); } }, 'Uit de galerij'))],
      [{ tekst: 'Annuleren', waarde: null }]);
  }
  function fotoKiezen(k, camera) {
    var inp = el('input', { type: 'file', accept: 'image/*', style: 'display:none' });
    if (camera) inp.setAttribute('capture', 'environment'); else inp.multiple = true;
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var files = [].slice.call(inp.files || []);
      document.body.removeChild(inp);
      if (!files.length) return;
      Promise.all(files.slice(0, 20).map(verklein)).then(function (blobs) { fotoDialoog(k, blobs); }, function (e) { toast(e.message, 'fout'); });
    });
    inp.click();
  }
  function fotoDialoog(k, blobs) {
    var soort = 'buiten';
    var url = URL.createObjectURL(blobs[0]);
    var kz = el('div', { class: 'keuzes' });
    function vul() { kz.textContent = ''; (S.stand.fotoSoorten || ['buiten', 'binnen', 'detail']).forEach(function (s) { kz.appendChild(el('button', { type: 'button', class: s === soort ? 'aan' : '', onclick: function () { soort = s; vul(); } }, s)); }); }
    vul();
    var notitie = el('input', { type: 'text', maxlength: 300, placeholder: 'notitie (mag leeg)', 'data-geen-focus': telefoonScherm() ? '1' : null });   // 1.2.1 (B18): op de telefoon geen toetsenbord over de foto
    var kb = Math.round(blobs.reduce(function (a, b) { return a + b.size; }, 0) / 1024);
    dialoog(blobs.length > 1 ? blobs.length + ' foto\'s bij ' + k.merk : 'Foto bij ' + k.merk, [
      el('img', { class: 'groot', src: url, alt: 'voorbeeld' }),
      el('div', { class: 'zacht klein' }, (blobs.length > 1 ? 'De eerste van ' + blobs.length + ' · ' : '') + 'verkleind tot ' + getal(kb) + ' kB'),
      el('div', null, el('div', { class: 'zacht klein' }, 'Soort'), kz),
      el('label', { class: 'veld' }, el('span', null, 'Notitie'), notitie)],
      [{ tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opslaan', klasse: 'hoofd goud', actie: function () {
          return Promise.all(blobs.map(function (b) {
            var fid = nieuwId();
            return DB.put('blobs', 'f:' + fid, b).then(function () { return fid; });
          })).then(function (ids) {
            ids.forEach(function (fid) { zetInWachtrij({ soort: 'foto', kozijn: k.id, fid: fid, lokaal: 'f:' + fid, fotosoort: soort, notitie: notitie.value.trim() }); });
            return true;
          }, function () { throw new Error('De foto kon niet op het toestel worden bewaard (opslag vol?).'); });
        }
      }]).then(function (ok) { URL.revokeObjectURL(url); if (ok) { toast(blobs.length > 1 ? 'Foto\'s bewaard.' : 'Foto bewaard.', 'ok'); render(true); } });
  }
  function fotoGroot(k, f, src) {
    var knoppen = [{ tekst: 'Sluiten', klasse: 'hoofd' }];
    if (isKantoor() && !f.wacht) knoppen.unshift({
      tekst: 'Verwijderen', klasse: 'gevaar', actie: function () {
        return bevestig('Foto verwijderen', 'Deze foto bij ' + k.merk + ' verwijderen?', 'Verwijderen').then(function (ja) {
          if (!ja) return false;
          zetInWachtrij({ soort: 'fotoweg', kozijn: k.id, fid: f.id });
          render(true);
        });
      }
    });
    dialoog('Foto ' + k.merk + (f.soort ? ' · ' + f.soort : ''), [el('img', { class: 'groot', src: src, alt: 'foto' }),
      el('div', null, f.notitie || ''), el('div', { class: 'zacht klein' }, f.wacht ? 'Op dit toestel, nog niet verstuurd.' : rolNaam(f.rol) + ' ' + tijd(f.t))], knoppen, true);
  }

  // ------------------------------------------------------------------ 0.6 wens 16: het opmeetrapport en het afwijkingenrapport (een pagina om af te drukken of als PDF op te slaan)
  function rapportScherm() {
    var z = zicht(), p = z.project, tk = {}, soort = S.rapport === 'afwijkingen' ? 'afwijkingen' : 'alles';
    z.tekeningen.forEach(function (t) { tk[t.id] = t; });
    var kz = z.kozijnen, af = {}, wie = {};
    kz.forEach(function (k) {
      af[k.id] = afwVan(k, tk[k.tekening]);
      Object.keys(k.velden).forEach(function (s) { var v = k.velden[s]; if (v && v.rol === 'BOUW' && v.pc) wie[v.pc] = 1; });
    });
    var tel = { nieuw: 0, vervalt: 0, groen: 0, oranje: 0, rood: 0, afw: 0 };
    kz.forEach(function (k) { if (k.bouw) tel.nieuw++; if (k.vv) tel.vervalt++; else tel[k.status]++; if (af[k.id].length) tel.afw++; });
    var vw = document.documentElement.clientWidth || window.innerWidth, smalW = vw <= 760;
    var knoppen = el('div', { class: 'rapport-knoppen knoppenrij' },
      el('div', { class: 'laag-keuze knoppenrij', role: 'group', 'aria-label': 'Soort rapport' }, [['alles', 'Opmeetrapport'], ['afwijkingen', 'Afwijkingenrapport']].map(function (x) {
        return el('button', { type: 'button', class: 'knop klein' + (soort === x[0] ? ' aan' : ''), 'data-rapport': x[0], onclick: function () { S.rapport = x[0]; render(); } }, x[1]);
      })),
      el('button', { class: 'knop hoofd', type: 'button', onclick: function () { if (!window.__geenPrint) window.print(); } }, 'Afdrukken of PDF'),
      el('button', { class: 'knop', type: 'button', onclick: function () { exportDialoog(p); } }, 'Export opmeting'),
      isKantoor() ? null : el('button', { class: 'knop', type: 'button', onclick: function () { ga('#/p/' + p.id); } }, 'Terug naar het project'));   // 1.2.5 (U13): kantoor heeft bovenin al Terug naar Rapporten
    // 1. voorblad
    var rijen = [['Project', p.werknummer], ['Adres', p.adres], p.omschrijving ? ['Omschrijving', p.omschrijving] : null, ['Datum', datumLang()],
      ['Fase', (O.FASENAAM[p.fase] || 'Voorbereiding') + (p.vrijgegeven ? ' · vrijgegeven ' + tijd(p.vrijgegeven) : '') + (p.ingemeten ? ' · ingemeten ' + tijd(p.ingemeten) : '')],
      ['Ingemeten door', Object.keys(wie).join(', ') || p.ingemetenDoor || '–'], ['Gemaakt op', (S.stand.toestel.naam || 'toestel ' + S.stand.toestel.id) + ' (' + (isKantoor() ? 'kantoor' : 'bouw') + ')']].filter(function (x) { return x; });
    var tal = [['Kozijnen', kz.length], ['Compleet', tel.groen], ['Deels', tel.oranje], ['Nog niets', tel.rood], ['Nieuw op de bouw', tel.nieuw], ['Vervalt', tel.vervalt], ['Met een afwijking', tel.afw]];
    var lijstAf = kz.filter(function (k) { return af[k.id].length; });
    var voorblad = el('section', { class: 'rapport-deel voorblad' },
      el('h1', null, soort === 'afwijkingen' ? 'Afwijkingenrapport' : 'Opmeetrapport'),
      el('p', { class: 'zacht' }, soort === 'afwijkingen' ? 'Wat op het werk anders bleek dan voorbereid: de vorm, TS/TD, vullingen, nieuwe en vervallen kozijnen, en maten die meer dan ' + getal(S.proj.afwijkingMm) + ' mm afwijken van de geschaalde tekening.'
        : 'De uitkomst van het inmeten naast de voorbereiding van kantoor.'),
      el('table', { class: 'rapport-kop' }, el('tbody', null, rijen.map(function (x) { return el('tr', null, el('th', null, x[0]), el('td', null, String(x[1]))); }))),
      el('div', { class: 'rapport-tal' }, tal.map(function (x) { return el('div', null, el('b', null, String(x[1])), el('span', null, x[0])); })),
      el('h2', null, 'Afwijkingen (' + lijstAf.length + ')'),
      lijstAf.length ? el('table', { class: 'rapport-afw' }, el('thead', null, el('tr', null, el('th', null, 'Merk'), el('th', null, 'Tekening'), el('th', null, 'Wat is anders'))),
        el('tbody', null, lijstAf.map(function (k) {
          return el('tr', { class: 'afw-' + af[k.id][0].soort }, el('td', null, el('b', null, k.merk)), el('td', null, (tk[k.tekening] || {}).naam || ''), el('td', null, af[k.id].map(function (a) { return el('div', null, a.tekst); })));
        }))) : el('p', null, 'Geen afwijkingen: de opmeting is gelijk aan de voorbereiding.'));
    // 2. per tekening: voorbereiding en opmeting naast elkaar
    var tekDelen = z.tekeningen.map(function (t) {
      var k2 = kz.filter(function (k) { return k.tekening === t.id; }), B = smalW ? Math.max(280, vw - 40) : 560, Hh = Math.round(B * 0.7);
      return el('section', { class: 'rapport-deel rapport-tek' }, el('h2', null, t.naam, el('span', { class: 'zacht' }, (t.gebruik === 'plattegrond' ? 'plattegrond' : 'gevel') + ' · ' + k2.length + ' kozijnen' + (t.schaal ? '' : ' · geen schaal: alleen de vorm'))),
        el('div', { class: 'naast' },
          el('figure', null, el('figcaption', null, 'Voorbereiding (kantoor)'), tekDuim(t, k2, 'voor', B, Hh).doek),
          el('figure', null, el('figcaption', null, 'Opmeting (bouw)'), tekDuim(t, k2, 'opmeting', B, Hh).doek)),
        laagLegenda('opmeting'));
    });
    // 3. per kozijn een blad
    var bladen = soort === 'afwijkingen' ? [] : kz.map(function (k) { return rapportBlad(k, tk[k.tekening], af[k.id], smalW ? vw - 24 : 680); });
    return [kop('Rapport', p.werknummer, '#/p/' + p.id), el('div', { class: 'inhoud rapport' },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: '#/p/' + p.id }, p.werknummer), ' / rapport'),
      projKopVak(z, 'rapporten'), knoppen, el('div', { class: 'rapport-print-kop' }, 'Inmeten · ' + p.werknummer + ' · ' + p.adres), voorblad, tekDelen, bladen)];
  }
  /** Een blad per kozijn: de tekening met de maten (buiten en, als ingevuld, binnen), de onderdelen, het kozijnhout, kruismaten, opmerkingen en foto's. */
  function rapportBlad(k, t, aw, breedte) {
    var kb = M.heeftZijde(k, 'binnen') ? kozijnZijde(k, 'binnen') : null;
    var ond = k.onderdelen.filter(function (o) { return o.soort !== 'Kruismaat'; }).map(function (o) {
      if (o.soort === 'Roeden') {   // 0.7 wens 13: met de verdeling (gelijk, of de ingevulde maten)
        var mm = []; for (var i = 1; i <= 9; i++) ['rs', 'rl'].forEach(function (s) { var w = waarde(k, 'o.' + o.id + '.' + s + i); if (w) mm.push((s === 'rs' ? 'staand ' : 'liggend ') + i + ' ' + w); });
        return 'Roeden: ' + roedeNaam(k, o) + (o.roedesoort ? ', ' + o.roedesoort : '') + (o.breedte ? ', breedte ' + getal(o.breedte) + ' mm' : '') + (mm.length ? ' (vanuit buiten: ' + mm.join(', ') + ')' : ', gelijk verdeeld') + (o.opm ? ' (' + o.opm + ')' : '');
      }
      if (o.soort === 'Ventilatierooster' && o.vx !== undefined && o.vx !== '') return 'Ventilatierooster: ' + roosterNaam(k, o) + ', ' + (waarde(k, 'o.' + o.id + '.b') ? 'breedte ' + waarde(k, 'o.' + o.id + '.b') + ' mm' : 'over de hele vakbreedte') + (waarde(k, 'o.' + o.id + '.h') ? ', hoogte ' + waarde(k, 'o.' + o.id + '.h') + ' mm' : '') + (o.opm ? ' (' + o.opm + ')' : '');
      return M.soortNaam(o.soort) + (o.soort === 'Vulling' ? ': ' + o.vulling + (o.draait ? ', naar ' + o.draait + ' draaiend' : '') : o.soort === 'Ronding/boog' ? ' (' + (o.boogsoort === 'in' ? 'binnen de hoogte' : 'bovenop') + ')' : '') + (o.positie ? ' ' + getal(o.positie) + ' mm' + (o.vanaf ? ' vanaf ' + o.vanaf : '') : '') + ondExtraTekst(o) + (o.opm ? ' (' + o.opm + ')' : '');
    });
    var hout = [['LS', 'hout_ls'], ['RS', 'hout_rs'], ['BD', 'hout_bd'], ['OD', 'hout_od']].filter(function (x) { return waarde(k, x[1]); }).map(function (x) { return x[0] + ' ' + waarde(k, x[1]); });
    var tel = { TS: 0, TO: 0 };
    k.onderdelen.filter(function (o) { return o.soort === 'TS' || o.soort === 'TO'; }).forEach(function (o) { var n = M.soortNaam(o.soort) + (++tel[o.soort]); if (o.hout) hout.push(n + ' ' + o.hout); });
    var kruis = kruisRegels(k).map(function (x) { return 'vanuit buiten: ' + x.tekst; }).concat(kb ? kruisRegels(kb).map(function (x) { return 'vanuit binnen: ' + x.tekst; }) : []);
    var overig = [];
    velden().forEach(function (v) { if (['Binnen sponning', 'Buiten sponning', 'Kozijnhout'].indexOf(v.groep) >= 0 || !geldt(k, v)) return; var w = waarde(k, v.sleutel); if (w) overig.push(v.label + ' ' + w + (v.soort === 'getal' ? ' mm' : '')); });
    var fotos = k.fotos.filter(function (f) { return f.bestand && !f.wacht; }).map(function (f) {
      var img = el('img', { alt: 'foto ' + (f.soort || ''), loading: 'lazy' });
      haalUrl(f.bestand).then(function (u) { img.src = u; }, function () { img.alt = 'foto staat niet op dit toestel'; });
      return el('figure', null, img, el('figcaption', null, (f.soort || '') + (f.notitie ? ' · ' + f.notitie : '')));
    });
    function regel(titel, inh) { return el('div', { class: 'rapport-regel' }, el('b', null, titel + ': '), inh); }
    var tb = Math.min(breedte, kb ? 520 : 680);
    return el('section', { class: 'rapport-deel rapport-blad' + (aw.length ? ' met-afw' : '') },
      el('div', { class: 'rij tussen' }, el('h2', null, 'Kozijn ' + k.merk, el('span', { class: 'zacht' }, (t ? t.naam : '') + (k.plat ? ' · uit de plattegrond' : ''))),
        el('div', { class: 'rij' }, k.bouw ? el('span', { class: 'kz-label nieuw' }, 'nieuw op de bouw') : k.vv ? el('span', { class: 'kz-label vervalt' }, 'vervalt') : null, st(k.status))),
      el('div', { class: 'zacht klein' }, 'Ingemeten: ' + M.zijdeTekst(M.zijdeStatus(k, compleetLijst())) + (k.ontbreekt.length && !k.vv ? ' · nog nodig: ' + k.ontbreekt.join(', ') : '')),
      aw.length ? el('div', { class: 'afw-vak' }, el('b', null, 'Afwijkingen: '), aw.map(function (a) { return a.tekst; }).join(' · ')) : null,
      el('div', { class: 'naast' },
        el('figure', null, el('figcaption', null, 'Vanuit buiten'), tekeningVak(k, { sets: MSETS, breedte: tb, maxH: 360, maxB: 420, afdruk: true, nodig: nodigVan(k) })),
        kb ? el('figure', null, el('figcaption', null, 'Vanuit binnen (gespiegeld)'), tekeningVak(kb, { sets: MSETS, breedte: tb, maxH: 360, maxB: 420, afdruk: true, nodig: nodigVan(kb) })) : null),
      regel('Onderdelen', ond.length ? ond.join('; ') : 'geen'),
      regel('Kozijnhout', hout.length ? hout.join(' · ') : 'niet ingevuld'),
      kruis.length ? regel('Kruismaten', kruis.join(' | ')) : null,
      overig.length ? regel('Overige maten', overig.join(' · ')) : null,
      regel('Opmerkingen', k.opmerkingen.length ? k.opmerkingen.map(function (o) { return o.tekst + ' (' + rolNaam(o.rol) + ' ' + tijd(o.t) + ')'; }).join(' | ') : 'geen'),
      fotos.length ? el('div', { class: 'pfotos rapport-fotos' }, fotos) : null);
  }

  // ------------------------------------------------------------------ afdrukken
  function afdrukken(lijst, z) {
    if (!lijst.length) { toast('Niets om af te drukken.'); return; }
    var vak = document.getElementById('afdruk');
    vak.textContent = '';
    var p = z.project, tn = {}; z.tekeningen.forEach(function (t) { tn[t.id] = t.naam; });
    var beelden = [];
    lijst.forEach(function (k) {
      var rijen = [];
      var groepen = [];
      velden().forEach(function (v) { if (groepen.indexOf(v.groep) < 0 && v.groep !== 'Binnen sponning' && v.groep !== 'Buiten sponning') groepen.push(v.groep); });   // de sponningmaten staan in de tekening
      var r = k.reken, f = function (x) { return x === '' ? '–' : x + ''; };
      var extra = chipSleutels(k).map(function (c) { return c[1].replace(/ [⟋⟍]/, '') + ' ' + (waarde(k, c[0]) ? waarde(k, c[0]) : '–'); }).join(' · ');
      groepen.forEach(function (g) {
        rijen.push(el('tr', null, el('th', { colspan: 2 }, g)));
        velden().filter(function (v) { return v.groep === g && geldt(k, v); }).forEach(function (v) {
          var w = waarde(k, v.sleutel);
          rijen.push(el('tr', null, el('td', null, v.label), el('td', null, w ? w + (v.soort === 'getal' ? ' mm' : '') : '')));
        });
      });
      var fotos = k.fotos.filter(function (f) { return f.bestand && !f.wacht; }).map(function (f) {
        var img = el('img', { alt: 'foto' });
        beelden.push(haalUrl(f.bestand).then(function (u) { return new Promise(function (r) { img.onload = r; img.onerror = r; img.src = u; }); }, function () { img.alt = 'foto staat niet op dit toestel'; }));
        return el('figure', null, img, el('figcaption', null, (f.soort || '') + (f.notitie ? ' · ' + f.notitie : '')));
      });
      vak.appendChild(el('div', { class: 'pagina' },
        el('div', { class: 'pkop' }, el('span', null, 'Inmeten · ' + p.werknummer + ' · ' + p.adres), el('span', null, 'afgedrukt ' + tijd(nuIso()))),
        el('div', { class: 'p-titel' }, el('h1', null, 'Kozijn ' + k.merk), el('span', null, 'Tekening: ' + (tn[k.tekening] || '') + ' · status: ' + STATUSTEKST[k.status]), setLegenda(MSETS)),
        el('div', { class: 'p-tek' }, tekeningVak(k, { sets: MSETS, breedte: 700, maxH: 380, maxB: 420, afdruk: true, nodig: nodigVan(k) })),
        el('div', { class: 'twee' },
          el('div', null,
            el('p', null, el('b', null, 'Overige maten (mm): '), extra),
            el('p', null, el('b', null, 'Controle (mm): '), MSETS.map(function (s) { var x = r.sets[s]; return SETNAAM[s] + ': kleinste ' + f(x.kleinsteB) + ' x ' + f(x.kleinsteH) + ', verschil l-r ' + f(x.verschilLR) + ', b-o ' + f(x.verschilBO); }).join('; ') + '; verschil diagonalen ' + f(r.diagVerschil) + '.'),
            r.ketting.length ? el('p', null, el('b', null, 'Telt niet op: '), r.ketting.join('; ')) : null,
            k.maten.los.length ? el('p', null, el('b', null, 'Losse maten (tellen niet mee): '), k.maten.los.map(function (s) { var d = dynDef(s); return (d ? d.label : s) + ' ' + waarde(k, s); }).join('; ')) : null,
            k.ontbreekt.length ? el('p', null, el('b', null, 'Nog nodig: '), k.ontbreekt.join(', ')) : null,
            el('h3', null, 'Onderdelen'), el('p', null, k.onderdelen.length ? k.onderdelen.map(function (o) { return M.soortNaam(o.soort) + (o.positie ? ' ' + o.positie + ' mm' + (o.vanaf ? ' vanaf ' + o.vanaf : '') : '') + (o.opm ? ' (' + o.opm + ')' : ''); }).join('; ') : 'geen'),
            el('h3', null, 'Opmerkingen'), k.opmerkingen.length ? k.opmerkingen.map(function (o) { return el('p', null, o.tekst + ' (' + rolNaam(o.rol) + ' ' + tijd(o.t) + ')'); }) : el('p', null, 'geen')),
          el('div', null, el('table', null, el('tbody', null, rijen)))),
        fotos.length ? el('div', { class: 'pfotos' }, fotos) : null));
    });
    var klaar = Promise.all(beelden);
    var wekker = new Promise(function (r) { setTimeout(r, 8000); });
    Promise.race([klaar, wekker]).then(function () { if (!window.__geenPrint) window.print(); });
  }

  // ------------------------------------------------------------------ beheer (kantoor)
  function beheerScherm() {
    var blokken = [];
    var naam = el('input', { type: 'text', maxlength: 40, value: S.stand.toestel.naam || '', placeholder: 'bv. telefoon Jan of pc kantoor', 'aria-label': 'Naam van dit toestel' });
    var gebruik = el('span', { class: 'zacht' }, '...');
    Lokaal.opslagGebruik().then(function (e) { gebruik.textContent = e && e.usage !== undefined ? getal(Math.round(e.usage / 1048576)) + ' MB in gebruik' + (e.quota ? ' (er past ongeveer ' + getal(Math.round(e.quota / 1048576)) + ' MB)' : '') : 'onbekend'; });
    var vast = el('span', { class: 'zacht' }, '');
    if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(function (x) { vast.textContent = x ? 'De browser houdt de gegevens vast.' : 'De browser kan de gegevens opruimen als de opslag vol raakt of de app lang niet gebruikt is: installeer de app (zie de uitleg) of kies Vastzetten, en deel het project op tijd.'; }, function () { });
    blokken.push(el('div', { class: 'blok', 'data-blok': 'welkom' }, el('h2', null, 'Welkom en installeren'),   // 1.2.7 (wens 94)
      el('p', { class: 'zacht klein' }, 'Wat de app is, hoe je hem op een telefoon of pc installeert, en hoe je projecten tussen toestellen deelt.'),
      el('button', { class: 'knop', type: 'button', 'data-knop': 'welkom-open', onclick: function () { S.welkomTerug = location.hash || '#/beheer'; ga('#/welkom'); } }, 'Uitleg en installeren')));
    blokken.push(el('div', { class: 'blok' }, el('h2', null, 'Dit toestel'),
      el('label', { class: 'veld' }, el('span', null, 'Naam van dit toestel (staat bij wat je invult en in het projectbestand)'),
        el('div', { class: 'rij', style: 'flex-wrap:nowrap' }, naam, el('button', {
          class: 'knop', type: 'button', onclick: function () {
            Promise.resolve().then(function () { return Lokaal.toestelNaam(naam.value); }).then(laadStand).then(function () { toast('Opgeslagen.', 'ok'); render(true); }, function (e) { toast(e.message, 'fout'); });
          }
        }, 'Opslaan'))),
      el('p', null, 'Opslag: ', gebruik),
      el('p', null, vast, ' ', navigator.storage && navigator.storage.persist ? el('button', {
        class: 'knop klein', type: 'button', onclick: function () {
          navigator.storage.persist().then(function (x) { toast(x ? 'Vastgezet: de browser ruimt de gegevens niet zelf op.' : 'De browser staat vastzetten (nog) niet toe. Installeer de app op het beginscherm.', x ? 'ok' : ''); render(true); }, function () { });
        }
      }, 'Vastzetten') : null)));
    // 1.1: het voorbeeldproject (verzonnen gegevens): standaard niet in de lijst; met de schakelaar wel (ontbreekt het, dan wordt het geladen)
    var vbAan = voorbeeldTonen();
    blokken.push(el('div', { class: 'blok', 'data-blok': 'voorbeeld' }, el('h2', null, 'Voorbeeldproject'),
      el('p', { class: 'zacht klein' }, 'Een verzonnen project (99101 Voorbeeldstraat en 99102 Proefweg) om te zien hoe de app werkt. Standaard staat het niet in de projectlijst.'),
      el('label', { class: 'vinkje schakel-rij' }, el('input', { type: 'checkbox', checked: vbAan, 'data-knop': 'voorbeeld-schakel', onchange: function (e) {
        var aan = e.target.checked;
        zetVoorbeeldTonen(aan);
        if (aan && !heeftVoorbeeld()) { voorbeeldLaden(); return; }
        toast(aan ? 'Het voorbeeldproject staat weer in de projectlijst.' : 'Het voorbeeldproject staat niet meer in de projectlijst (het blijft op dit toestel; weghalen: Alles wissen of het project openen > Van dit toestel).', 'ok');
        render(true);
      } }), ' Voorbeeldproject tonen'),
      el('div', { class: 'knoppenrij' }, el('button', { class: 'knop', type: 'button', 'data-knop': 'voorbeeld-laden', onclick: voorbeeldLaden, disabled: heeftVoorbeeld() }, heeftVoorbeeld() ? 'Voorbeeldproject staat erop' : 'Voorbeeldproject laden'))));
    // 1.2 (wens 54-57, V126-V128): het invulblad op de telefoon (bouw); alleen op dit toestel
    function twKeus(sl, keuzes, uitleg) {
      var nu = twInst()[sl] || keuzes[0][0];
      return el('div', { class: 'tw-inst' }, el('div', { class: 'zacht klein' }, uitleg), el('div', { class: 'keuzes', role: 'group', 'aria-label': uitleg }, keuzes.map(function (x) {
        return el('button', { type: 'button', class: nu === x[0] ? 'aan' : '', 'aria-pressed': nu === x[0] ? 'true' : 'false', 'data-tw-inst': sl + '-' + x[0], onclick: function () { zetTwInst(sl, x[0]); render(true); } }, x[1]);
      })));
    }
    blokken.push(el('div', { class: 'blok', 'data-blok': 'telefoon' }, el('h2', null, 'Invullen op de telefoon (bouw)'),
      el('p', { class: 'zacht klein' }, 'Alleen op dit toestel. De bouw vult een kozijn in op het werkvlak: de schets vast in het midden, een eigen cijferblok onderin, nergens scrollen. Op de pc staat het werkvlak in een kolom in het midden (klik = tik, wiel = zoomen, cijfers typen, Enter = Volgende).'),
      twKeus('blad', [['werkvlak', 'Werkvlak (nieuw)'], ['pc', 'Zoals op de pc']], 'Het invulblad op de telefoon'),
      twKeus('volgorde', [['meten', 'Zoals je meet'], ['rondom', 'Rondom']], 'Volgende gaat: zoals je meet (breedtes, hoogtes, TS/TD, kruismaten) of rondom met de klok mee'),
      twKeus('sets', [['een', 'Alleen de gekozen sponning'], ['beide', 'Binnen en buiten sponning']], 'Volgende loopt door: alleen binnen sponning (buiten sponning als je hem aantikt) of allebei achter elkaar')));
    // 1.1: alles op dit toestel in een keer weghalen (met een duidelijke vraag en het advies eerst een projectbestand te bewaren)
    var nProj = (S.stand.projecten || []).length;
    blokken.push(el('div', { class: 'blok wis-blok', 'data-blok': 'wissen' }, el('h2', null, 'Alles op dit toestel wissen'),
      el('p', { class: 'zacht klein' }, 'Haalt alle ' + nProj + (nProj === 1 ? ' project' : ' projecten') + ' van dit toestel weg: tekeningen, kozijnen, maten, foto' + String.fromCharCode(39) + 's, opnames en ingesproken teksten. Op andere toestellen blijft alles staan. Bewaar eerst een projectbestand (Project delen) van wat je wilt houden: zonder dat bestand is het weg.'),
      el('div', { class: 'knoppenrij' }, el('button', { class: 'knop gevaar', type: 'button', 'data-knop': 'alles-wissen', onclick: allesWissen }, 'Alles op dit toestel wissen'))));
    var c = {}; compleetLijst().forEach(function (s) { c[s] = true; });
    var vinkjes = el('div', { class: 'vinkjes' });
    var kan = isKantoor();
    (S.stand.groepen || []).forEach(function (g) {
      vinkjes.appendChild(el('label', { class: 'groep' }, el('input', { type: 'checkbox', checked: !!c[g.sleutel], 'data-s': g.sleutel, disabled: !kan }), el('b', null, g.label)));
    });
    velden().forEach(function (v) {
      vinkjes.appendChild(el('label', null, el('input', { type: 'checkbox', checked: !!c[v.sleutel], 'data-s': v.sleutel, disabled: !kan }), v.label + (v.alsVeld ? ' (als het geldt)' : '')));
    });
    vinkjes.appendChild(el('label', null, el('input', { type: 'checkbox', checked: !!c.foto, 'data-s': 'foto', disabled: !kan }), 'Minstens een foto'));
    var h = S.stand.herkenning;
    var hk = ['minB', 'maxB', 'minH', 'maxH'].map(function (x) { return el('input', { type: 'text', inputmode: 'numeric', value: h[x], 'aria-label': x, disabled: !kan }); });
    // 0.5 wens 22: vanaf welke zijde moet het compleet zijn
    var zr = S.stand.zijdeRegel || 'een', zrk = el('div', { class: 'keuzes zijde-regel' });
    function vulZr() {
      zrk.textContent = '';
      [['een', 'Een van beide'], ['buiten', 'Vanuit buiten'], ['binnen', 'Vanuit binnen'], ['beide', 'Beide']].forEach(function (x) {
        zrk.appendChild(el('button', { type: 'button', class: zr === x[0] ? 'aan' : '', 'data-regel': x[0], disabled: !kan, onclick: function () { zr = x[0]; vulZr(); } }, x[1]));
      });
    }
    vulZr();
    var afwMm = el('input', { type: 'text', inputmode: 'numeric', value: String(S.stand.afwijkingMm || O.STANDAARD_MM), 'aria-label': 'Afwijking melden vanaf (mm)', 'data-veld': 'afwijkingMm', disabled: !kan });
    var afwBlok = [el('h3', { style: 'margin-top:16px' }, 'Afwijkingenrapport'),
      el('p', { class: 'zacht klein' }, 'Een gemeten breedte of hoogte die meer afwijkt dan dit van de maat uit de schaal van de tekening, komt in het afwijkingenrapport (alleen bij een geschaalde tekening). ' + (kan ? 'Gaat mee in het projectbestand.' : 'Dit kiest kantoor.')),
      el('label', { class: 'veld' }, el('span', null, 'Afwijking melden vanaf (mm)'), afwMm)];
    // 1.2.1 (B22): op de bouw staan de keuzes van kantoor dicht (alleen bekijken), zodat Instellingen kort blijft
    var compleetKop = kan ? el('h2', null, 'Wanneer is een kozijn compleet (groen)?') : null;
    blokken.push(el(kan ? 'div' : 'details', { class: 'blok' + (kan ? '' : ' compleet-dicht'), 'data-blok': 'compleet' }, kan ? compleetKop : el('summary', null, el('b', null, 'Wanneer is een kozijn compleet? '), el('span', { class: 'zacht klein' }, 'kiest kantoor, alleen bekijken')),
      el('p', { class: 'zacht' }, kan ? 'Vink de velden aan die ingevuld moeten zijn. Niets ingevuld = rood, deels = oranje. Een groep (vet) telt alle maten van de tekening van die soort: de hoofdmaten boven, onder, links en rechts, de kettingmaten per vak bij een TS of TD, en de pijlhoogte van een boog. Deze keuze gaat mee in het projectbestand: de bouw neemt hem over bij het inlezen.'
        : 'Dit kiest kantoor. Het komt mee met het projectbestand van kantoor en wordt bij het inlezen overgenomen.'),
      el('h3', null, 'Ingemeten vanaf welke zijde'), el('p', { class: 'zacht klein' }, 'De maten van het kozijn kun je vanuit buiten en vanuit binnen invullen (schakelaar bovenaan het invulblad). Compleet is het als de aangevinkte maten op deze zijde(n) allemaal ingevuld zijn.'), zrk,
      el('h3', null, 'Welke velden'), vinkjes, afwBlok,
      kan ? [el('h3', { style: 'margin-top:16px' }, 'Herkenning in DXF: kozijnmaten (mm)'),
        el('div', { class: 'vier' }, el('label', { class: 'veld' }, el('span', null, 'kleinste breedte'), hk[0]), el('label', { class: 'veld' }, el('span', null, 'grootste breedte'), hk[1]),
          el('label', { class: 'veld' }, el('span', null, 'kleinste hoogte'), hk[2]), el('label', { class: 'veld' }, el('span', null, 'grootste hoogte'), hk[3])),
        el('div', { class: 'ruimte' }),
        el('button', {
          class: 'knop hoofd', type: 'button', onclick: function () {
            var lijst = [].slice.call(vinkjes.querySelectorAll('input:checked')).map(function (i) { return i.getAttribute('data-s'); });
            doe('/api/k/instellingen', { compleet: lijst, zijdeRegel: zr, afwijkingMm: afwMm.value, herkenning: { minB: hk[0].value, maxB: hk[1].value, minH: hk[2].value, maxH: hk[3].value } }, 'Opgeslagen.')
              .then(laadStand).then(function () { if (S.projId) return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
          }
        }, 'Opslaan')] : null));
    if (!kan) blokken.pop();   // 1.2.2 (ontwerpregel 65): de bouw ziet de kantoorinstellingen (compleet, afwijking, herkenning) niet
    return [kop('Instellingen', '', '#/'), el('div', { class: 'inhoud' },
      el('h1', null, 'Instellingen'), el('div', { class: 'ruimte' }), blokken,
      el('div', { class: 'zacht klein' }, 'Inmeten ' + VERSIE + ' · toestel ' + S.stand.toestel.id))];
  }
  /** 1.1: alles op dit toestel wissen. Een duidelijke vraag met de lijst projecten, het advies eerst een projectbestand te bewaren (knop: een bestand per project)
      en een vinkje "ik begrijp het" voor de knop werkt. Daarna is de app leeg; de schakelaar Voorbeeldproject tonen staat weer uit. */
  function allesWissen() {
    var lijst = (S.stand.projecten || []).slice(), n = lijst.length;
    var ok = el('input', { type: 'checkbox', 'data-wis': 'begrepen' });
    var inhoud = [el('p', null, n ? 'Dit haalt alle ' + n + (n === 1 ? ' project' : ' projecten') + ' van dit toestel weg, met de tekeningen, kozijnen, maten, foto' + String.fromCharCode(39) + 's, opnames en ingesproken teksten:' : 'Er staan geen projecten op dit toestel. Wissen zet ook de instellingen terug.'),
      n ? el('ul', { class: 'klein wis-lijst' }, lijst.slice(0, 12).map(function (p) { return el('li', null, el('b', null, p.werknummer), ' ' + (p.adres || '') + (p.gedeeld ? ' · gedeeld ' + tijd(p.gedeeld.t) : ' · nog nooit gedeeld')); }), lijst.length > 12 ? el('li', null, '... en nog ' + (lijst.length - 12)) : null) : null,
      el('div', { class: 'let' }, el('b', null, 'Advies: '), 'bewaar eerst een projectbestand van wat je wilt houden. Wat je niet bewaard of gedeeld hebt, is na het wissen weg; dit kan niet ongedaan worden. Op andere toestellen blijft alles staan.'),
      el('label', { class: 'vinkje' }, ok, ' Ik begrijp dat alles op dit toestel weg is')];
    var knoppen = [{ tekst: 'Annuleren', waarde: false }];
    if (n) knoppen.push({ tekst: 'Eerst bewaren (' + n + (n === 1 ? ' bestand' : ' bestanden') + ')', actie: function () { return allesBewaren(lijst).then(function () { return false; }); } });
    knoppen.push({ tekst: 'Alles wissen', klasse: 'gevaar', actie: function () { if (!ok.checked) throw new Error('Vink eerst aan dat je begrijpt dat alles op dit toestel weg is.'); return true; } });
    dialoog('Alles op dit toestel wissen', inhoud, knoppen).then(function (ja) {
      if (ja !== true) return;
      spraakStop();
      Lokaal.wisAlles().then(function () { S.wachtrij = []; S.conflicten = []; S.stappen = null; S.naamGevraagd = false; liveMicUit(); S.live = null; zetVoorbeeldTonen(false); try { localStorage.removeItem('inmeten-naam-gevraagd'); } catch (e) { } return bewaarWachtrij(); }).then(laadStand)
        .then(function () { S.projId = null; S.proj = null; toast('Alles gewist. De app is leeg.', 'ok'); ga('#/'); }, function (e) { toast(e.message, 'fout'); });
    });
  }
  /** 1.1: van elk project een projectbestand opslaan (zoals Project delen > Opslaan als bestand), een voor een. */
  function allesBewaren(lijst) {
    var keten = Promise.resolve(), n = 0;
    lijst.forEach(function (p) {
      keten = keten.then(function () { return Lokaal.exporteer(p.id, S.sessie ? S.sessie.rol : 'KAN'); }).then(function (r) { bewaarAls(r.blob, r.naam); n++; return Lokaal.gedeeld(p.id); }).then(function () { return new Promise(function (k) { setTimeout(k, 400); }); });
    });
    return keten.then(function () { toast(n + (n === 1 ? ' projectbestand' : ' projectbestanden') + ' opgeslagen (kijk bij Downloads). Vraagt de browser of hij meer bestanden mag opslaan: kies Toestaan.', 'ok'); laadStand(); },
      function (e) { toast('Bewaren lukt niet: ' + e.message, 'fout'); });
  }

  // ------------------------------------------------------------------ start
  // 1.2.7 (wens 93): een nieuwe versie (een nieuwe service worker die wacht) = een balk "Er is een nieuwe versie (1.x.y)" met de knop Bijwerken.
  // Pas na die tik neemt de nieuwe versie het over en herlaadt de app; nooit vanzelf, dus nooit midden in het invullen.
  // Draait deze pagina al de nieuwe code (via het netwerk opgehaald), dan gaat de nieuwe service worker stil aan, zonder herladen.
  var UPD = { reg: null, gevraagd: false, stil: false, balk: null, versie: null, w: null };
  /** De versie van een service worker (bericht 'versie'), of null als hij niet antwoordt (een versie van voor 1.2.7). */
  function swVersie(w) {
    return new Promise(function (klaar) {
      if (!w || !window.MessageChannel) { klaar(null); return; }
      var c = new MessageChannel(), t = setTimeout(function () { klaar(null); }, 3000);
      c.port1.onmessage = function (e) { clearTimeout(t); klaar(typeof e.data === 'string' ? e.data : null); };
      try { w.postMessage({ soort: 'versie' }, [c.port2]); } catch (e) { clearTimeout(t); klaar(null); }
    });
  }
  function updateBalk(w, versie) {
    UPD.w = w || null; UPD.versie = versie || null;
    if (UPD.balk) UPD.balk.remove();
    var knop = el('button', { class: 'knop hoofd klein', type: 'button', 'data-knop': 'bijwerken', onclick: bijwerken }, 'Bijwerken');
    UPD.balk = el('div', { class: 'update-balk', role: 'status', 'data-update': versie || '?' },
      el('span', null, 'Er is een nieuwe versie' + (versie ? ' (' + versie + ')' : '') + '.'), knop,
      el('button', { class: 'update-later', type: 'button', 'aria-label': 'Later', title: 'Later (de balk komt terug bij de volgende start)', onclick: function () { UPD.balk.remove(); UPD.balk = null; } }, '×'));
    document.body.appendChild(UPD.balk);
  }
  /** De knop Bijwerken: eerst bewaren wat open staat en de wachtrij wegschrijven, dan de nieuwe versie laten overnemen en herladen. */
  function bijwerken() {
    if (paneel) { if (!bewaarMaat()) return; sluitPaneel(); }
    var w = UPD.w;
    UPD.gevraagd = true;
    if (UPD.balk) { var b = UPD.balk.querySelector('[data-knop=bijwerken]'); if (b) { b.disabled = true; b.textContent = 'Bezig ...'; } }
    (S.wachtrij.length ? synchroniseer(true) : Promise.resolve()).catch(function () { }).then(function () {
      if (w && w.state === 'installed') { w.postMessage({ soort: 'bijwerken' }); setTimeout(function () { location.reload(); }, 4000); }   // reserve: als het overnemen niet komt
      else location.reload();   // de nieuwe versie is al actief (een ander venster koos Bijwerken)
    });
  }
  function swStart() {
    var sw = navigator.serviceWorker, hadSw = !!sw.controller;
    sw.addEventListener('controllerchange', function () {
      if (!hadSw) { hadSw = true; return; }   // de eerste keer: niets te herladen
      if (UPD.gevraagd) { location.reload(); return; }   // na de tik op Bijwerken
      if (UPD.stil) { UPD.stil = false; return; }
      // een ander venster koos Bijwerken, of een oude versie nam het over: niet herladen, de balk tonen als deze pagina oudere code heeft
      swVersie(sw.controller).then(function (v) { if (v !== VERSIE) updateBalk(null, v); });
    });
    function bekijk(w) {
      if (!w || !sw.controller) return;   // geen vorige versie: niets bij te werken
      swVersie(w).then(function (v) {
        if (w.state !== 'installed') return;   // nam het al over (een app van voor 1.2.7)
        if (v === VERSIE) { UPD.stil = true; w.postMessage({ soort: 'bijwerken' }); return; }   // deze pagina draait al de nieuwe code
        updateBalk(w, v);
      });
    }
    function volg(w) { if (!w) return; if (w.state === 'installed') bekijk(w); else w.addEventListener('statechange', function () { if (w.state === 'installed') bekijk(w); }); }
    sw.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
      UPD.reg = reg;
      if (reg.waiting) bekijk(reg.waiting);
      if (reg.installing) volg(reg.installing);
      reg.addEventListener('updatefound', function () { volg(reg.installing); });
      // af en toe kijken of er een nieuwe versie is: elk half uur, en als de app weer in beeld komt
      setInterval(function () { reg.update().catch(function () { }); }, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () { }); });
    }).catch(function () { });
  }
  function start() {
    if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') {
      try { swStart(); } catch (e) { }
    }
    Lokaal.start().then(function () { return Promise.all([DB.get('kv', 'wachtrij'), DB.get('kv', 'conflicten')]); }).then(function (r) {
      S.wachtrij = r[0] || []; S.conflicten = r[1] || [];
      S.wachtrij.forEach(function (w) { w.onderweg = false; });
      start2();
    }).catch(startFout);
  }
  function startFout(e) {
    document.getElementById('app').textContent = '';
    document.getElementById('app').appendChild(inlogVak([el('div', { class: 'fout-tekst' }, 'De app kan niet starten: ' + (e && e.message || e)),
      el('button', { class: 'knop hoofd', type: 'button', onclick: function () { location.reload(); } }, 'Opnieuw proberen')]));
  }
  /** Na de keuze kantoor of bouw: de stand laden en tekenen. Met ?voorbeeld in het adres komt het voorbeeldproject klaar te staan. */
  function start2() {
    if (!ROL) { render(); return; }
    zetRol(ROL);
    laadStand().then(function () {
      render();
      if (S.wachtrij.length) synchroniseer(true);
      if (/[?&]voorbeeld\b/.test(location.search) && !heeftVoorbeeld()) voorbeeldLaden();
    }).catch(startFout);
  }
  // een andere schermbreedte (draaien, venster groter): de tekening opnieuw (niet bij een toetsenbord dat opent: dan verandert alleen de hoogte)
  var laatsteBreedte = document.documentElement.clientWidth, breedteWekker = null, laatsteHoogte = window.innerHeight, hoogteWekker = null;
  window.addEventListener('resize', function () {
    var b = document.documentElement.clientWidth;
    if (b === laatsteBreedte && Math.abs(window.innerHeight - laatsteHoogte) > 30 && S.twTeken) {   // 1.2: het werkvlak past de schets aan een andere hoogte aan (adresbalk weg, draaien)
      laatsteHoogte = window.innerHeight; clearTimeout(hoogteWekker); hoogteWekker = setTimeout(function () { if (S.twTeken) S.twTeken(); }, 200);
    }
    if (b === laatsteBreedte) return;
    laatsteHoogte = window.innerHeight;
    laatsteBreedte = b;
    clearTimeout(breedteWekker);
    breedteWekker = setTimeout(function () {
      var a = document.activeElement;
      if (S.dialoog || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !(paneel && a === paneel.inp))) return;
      if (S.route && (S.route.naam === 'kozijn' || S.route.naam === 'overzicht' || telefoonBouw() !== document.body.classList.contains('tw-bouw'))) render(true);   // 1.2.1 (B5): ook als het scherm van telefoon naar pc wisselt (of andersom)
    }, 250);
  });
  window.__inmeten = { S: S, synchroniseer: synchroniseer, zicht: zicht, vrijVerwerk: vrijVerwerk, matenVan: matenVan, openMaat: openMaat, inlezen: inlezen, delen: delen, leesThema: leesThema, upd: UPD };
  start();
})();
