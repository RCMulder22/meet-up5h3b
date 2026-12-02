/* Inmeten 0.3 (online) - de schermen voor kantoor (pc) en bouw (telefoon), helemaal in de browser, zonder server en zonder inloggen.
   Alles wat iemand intypt komt als tekst in de pagina (textContent), nooit als HTML.
   De gegevens staan op dit toestel (opslag.js); delen tussen kantoor en bouw gaat met een projectbestand (exporteren en inlezen).
   Een botsing wordt gemeld, nooit stil overschreven. De maatregels staan in maten.js. */
'use strict';
(function () {
  var VERSIE = '0.3';
  var ROLSLEUTEL = 'inmeten-rol';
  function leesRol() { try { var r = localStorage.getItem(ROLSLEUTEL); if (r === 'KAN' || r === 'BOUW') return r; } catch (e) { } return null; }
  var ROL = leesRol();
  var M = window.Maten;
  var S = {
    sessie: null, stand: null, proj: null, projId: null, bewaardOp: null,
    wachtrij: [], conflicten: [], bezig: false, laatsteSync: null, syncFout: '',
    route: { naam: 'projecten' }, doekStand: {}, gekozen: null, modus: 'kiezen', toonVoorstellen: true,
    filter: 'alle', archief: false, klaar: {}, dialoog: false
  };
  var KLEUR = { rood: '#c62828', oranje: '#e07b00', groen: '#2e7d4f' };
  var KLEUR_VLAK = { rood: 'rgba(198,40,40,.22)', oranje: 'rgba(224,123,0,.25)', groen: 'rgba(46,125,79,.25)' };
  var STATUSTEKST = { rood: 'Niets ingevuld', oranje: 'Deels', groen: 'Compleet' };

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
    var t = el('div', { class: 'toast ' + (soort || ''), role: 'status' }, tekst);
    document.getElementById('meldingen').appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, soort === 'fout' ? 7000 : 3500);
  }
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

  // ------------------------------------------------------------------ de "server" staat op het toestel (opslag.js), met dezelfde paden als de pc-versie
  function api(methode, pad, body) { return Lokaal.api(methode, pad, body); }
  function doe(pad, body, ok) {
    return api('POST', pad, body).then(function (j) { if (ok) toast(ok, 'ok'); return j; });
  }

  // ------------------------------------------------------------------ dialoog
  function dialoog(titel, inhoud, knoppen, breed) {
    return new Promise(function (klaar) {
      S.dialoog = true;
      var terug = document.activeElement, achter;
      var foutvak = el('div', { class: 'fout-tekst verborgen', role: 'alert' });
      function sluit(w) {
        S.dialoog = false;
        if (achter.parentNode) achter.parentNode.removeChild(achter);
        document.removeEventListener('keydown', toets);
        if (terug && terug.focus && document.body.contains(terug)) try { terug.focus(); } catch (e) { }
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
      achter = el('div', { class: 'dialoog-achter', onclick: function (e) { if (e.target === achter) sluit(null); } }, d);
      document.body.appendChild(achter);
      document.addEventListener('keydown', toets);
      var eerste = d.querySelector('input, textarea, select');
      setTimeout(function () { if (eerste) eerste.focus(); else { var b = kn.querySelector('.hoofd, .goud'); if (b) b.focus(); } }, 30);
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
  var LENGTE = { x: ['b_boven', 'b_onder', 'b_midden', 'bu_b_boven', 'bu_b_onder'], y: ['h_links', 'h_rechts', 'h_midden', 'bu_h_links', 'bu_h_rechts'] };
  var heel = M.heel, totaalSleutel = M.totaalSleutel, dynDef = M.dynDef;
  var matenVan = M.matenVan, kettingSleutels = M.kettingSleutels;
  /** Voor het invulvak: bij welke set hoort de maat en wat is het precies (vak 2 van 3 ...). */
  function maatUitleg(k, s) {
    var m = k.maten || matenVan(k), r = RE_KETTING.exec(s), o;
    if (r) {
      var ket = kettingSleutels(r[1], r[2], r[2] === 'boven' || r[2] === 'onder' ? m.gx : m.gy), i = ket.indexOf(s);
      return { set: r[1], tekst: (r[2] === 'boven' || r[2] === 'onder' ? 'breedte ' : 'hoogte ') + r[2] + ' · vak ' + (i + 1) + ' van ' + ket.length + (r[2] === 'boven' || r[2] === 'onder' ? ' (vanaf links)' : ' (vanaf onder)') };
    }
    r = RE_OND.exec(s);
    if (r) {
      o = k.onderdelen.filter(function (x) { return x.id === r[1]; })[0];
      if (r[2] === 'pijl' || r[2] === 'bu_pijl') return { set: r[2] === 'pijl' ? 'bi' : 'bu', tekst: 'boog · pijlhoogte (van de aanzet tot de top)' };
      return { set: '', tekst: 'Ventilatierooster · ' + (r[2] === 'h' ? 'hoogte' : 'breedte (alleen als hij niet over de hele breedte gaat)') + (o && o.opm ? ' · ' + o.opm : '') };
    }
    var t = { b_boven: ['bi', 'breedte boven (hoofdmaat)'], b_onder: ['bi', 'breedte onder (hoofdmaat)'], h_links: ['bi', 'hoogte links (hoofdmaat)'], h_rechts: ['bi', 'hoogte rechts (hoofdmaat)'],
      bu_b_boven: ['bu', 'breedte boven (hoofdmaat)'], bu_b_onder: ['bu', 'breedte onder (hoofdmaat)'], bu_h_links: ['bu', 'hoogte links (hoofdmaat)'], bu_h_rechts: ['bu', 'hoogte rechts (hoofdmaat)'] }[s];
    if (t) return { set: t[0], tekst: t[1] + (k.onderdelen.some(function (x) { return x.soort === 'Ronding/boog'; }) && /h_/.test(s) ? ', tot de aanzet van de boog' : '') };
    var v = veldDef(s);
    return { set: '', tekst: v ? v.label : s };
  }
  /** De volgorde van invullen: per set rondom met de klok mee (boven van links naar rechts, rechts naar beneden, onder naar links, links omhoog), daarna de losse maten. */
  function maatVolgorde(k, sets) {
    var m = k.maten || matenVan(k), r = [];
    sets.forEach(function (set) {
      var pijl = k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog'; }).map(function (o) { return 'o.' + o.id + (set === 'bi' ? '.pijl' : '.bu_pijl'); });
      r = r.concat(kettingSleutels(set, 'boven', m.gx), [totaalSleutel(set, 'boven')], pijl,
        kettingSleutels(set, 'rechts', m.gy).reverse(), [totaalSleutel(set, 'rechts')],
        kettingSleutels(set, 'onder', m.gx).reverse(), [totaalSleutel(set, 'onder')],
        kettingSleutels(set, 'links', m.gy), [totaalSleutel(set, 'links')]);
    });
    r = r.concat(['diag_1', 'diag_2', 'b_midden', 'h_midden']);
    k.onderdelen.forEach(function (o) { if (o.soort === 'Ventilatierooster') r.push('o.' + o.id + '.h', 'o.' + o.id + '.b'); });
    return r;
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
        for (i = 0; i < k.onderdelen.length; i++) if (k.onderdelen[i].id === w.oid) { o.n = k.onderdelen[i].n; k.onderdelen[i] = o; o = null; break; }
        if (o) k.onderdelen.push(o);
      }
      else if (w.soort === 'onderdeelweg') k.onderdelen = k.onderdelen.filter(function (x) { return x.id !== w.oid; });
      else if (w.soort === 'foto') { if (!k.fotos.some(function (x) { return x.id === w.fid; })) k.fotos.push({ id: w.fid, bestand: w.bestand || '', lokaal: w.lokaal, soort: w.fotosoort, notitie: w.notitie, t: w.tijd, rol: S.sessie ? S.sessie.rol : '', wacht: true }); }
      else if (w.soort === 'fotoweg') k.fotos = k.fotos.filter(function (x) { return x.id !== w.fid; });
      else if (w.soort === 'opmerking') { if (!k.opmerkingen.some(function (x) { return x.id === w.mid; })) k.opmerkingen.push({ id: w.mid, tekst: w.tekst, t: w.tijd, rol: S.sessie ? S.sessie.rol : '', lokaal: true }); }
    });
    p.kozijnen.forEach(function (k) { k.maten = matenVan(k); k.status = statusVan(k); k.ontbreekt = ontbreekt(k); k.reken = reken(k); });
    return p;
  }
  function serverKozijn(id) { return S.proj ? S.proj.kozijnen.filter(function (k) { return k.id === id; })[0] : null; }

  // ------------------------------------------------------------------ wachtrij en synchroniseren
  function zetInWachtrij(w) {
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
    var b = document.querySelector('.syncbalk');
    if (!b) return;
    var n = S.wachtrij.length, c = S.conflicten.length, p = S.route && S.route.pid && S.proj ? S.proj : null;
    b.className = 'syncbalk' + (c ? ' botsing' : n || S.syncFout ? ' wacht' : '');
    var tekst;
    if (S.bezig || n) tekst = 'Opslaan op dit toestel ...';
    else if (S.syncFout) tekst = 'Niet opgeslagen: ' + S.syncFout;
    else {
      tekst = 'Alles staat op dit toestel';
      if (p) tekst += p.gedeeld ? ' · gedeeld ' + tijd(p.gedeeld.t) : ' · nog niet gedeeld';
      if (p && p.ingelezen) tekst += ' · ingelezen ' + tijd(p.ingelezen.t);
    }
    if (c) tekst = c + (c === 1 ? ' botsing' : ' botsingen') + ': kies per regel welke waarde blijft';
    b.querySelector('.tekst').textContent = tekst;
    var kb = b.querySelector('.knop-botsing');
    if (kb) kb.classList.toggle('verborgen', !c);
  }
  function syncbalk() {
    var pid = S.route && S.route.pid;
    var b = el('div', { class: 'syncbalk' }, el('span', { class: 'stip' }), el('span', { class: 'tekst' }),
      el('button', { class: 'knop klein knop-botsing verborgen', type: 'button', onclick: toonBotsingen }, 'Bekijken'),
      pid ? el('button', { class: 'knop klein hoofd', type: 'button', onclick: function () { delen(pid); } }, 'Project delen')
        : el('button', { class: 'knop klein', type: 'button', onclick: inlezen }, 'Project inlezen'));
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
    if (S.naamGevraagd || (S.stand && S.stand.toestel && S.stand.toestel.naam)) return Promise.resolve();
    S.naamGevraagd = true;
    var inp = el('input', { type: 'text', maxlength: 40, placeholder: ROL === 'BOUW' ? 'bv. telefoon Jan' : 'bv. pc kantoor', 'aria-label': 'Naam van dit toestel' });
    return dialoog('Naam van dit toestel', [el('p', null, 'Geef dit toestel een naam. Die staat in het projectbestand, zodat de ander ziet van wie het komt. Eenmalig; wijzigen kan onder Instellingen.'),
      el('label', { class: 'veld' }, el('span', null, 'Naam'), inp)],
      [{ tekst: 'Overslaan', waarde: null }, { tekst: 'Opslaan', klasse: 'hoofd', actie: function () { return Promise.resolve().then(function () { return Lokaal.toestelNaam(inp.value); }).then(laadStand).then(function () { return true; }); } }]);
  }
  function delen(pid) {
    vraagNaam().then(function () { return S.wachtrij.length ? synchroniseer(true) : null; }).then(function () {
      var wacht = wachtVak('Project delen', 'Het projectbestand wordt gemaakt ...');
      return Lokaal.exporteer(pid, ROL).then(function (r) {
        wacht.weg();
        var file = null;
        try { file = new File([r.blob], r.naam, { type: 'application/json' }); } catch (e) { }
        var kanDelen = false;
        try { kanDelen = !!(file && navigator.canShare && navigator.canShare({ files: [file] })); } catch (e2) { }
        var mb = (r.grootte / 1048576).toLocaleString('nl-NL', { maximumFractionDigits: 1 });
        var knoppen = [{ tekst: 'Sluiten', waarde: null }, { tekst: 'Opslaan als bestand', klasse: kanDelen ? '' : 'hoofd', actie: function () { bewaarAls(r.blob, r.naam); return true; } }];
        if (kanDelen) knoppen.push({
          tekst: 'Delen (WhatsApp, mail ...)', klasse: 'hoofd', actie: function () {
            return navigator.share({ files: [file], title: r.naam }).then(function () { return true; }, function (e) {
              if (e && e.name === 'AbortError') return false;
              throw new Error('Delen lukt niet (' + (e && e.message || e) + '). Kies Opslaan als bestand en stuur het bestand zelf.');
            });
          }
        });
        laadProject(pid).then(function () { tekenSyncbalk(); }, function () { });
        return dialoog('Project delen', [
          el('p', null, 'Het hele project in een bestand: ', el('b', null, r.naam), ' (' + mb + ' MB), met de tekeningen, maten, onderdelen, foto\'s en opmerkingen.'),
          el('p', { class: 'zacht' }, ROL === 'BOUW' ? 'Stuur het naar kantoor (WhatsApp, mail of OneDrive). Kantoor kiest Project inlezen; de maten komen dan bij elkaar.' : 'Stuur het naar wie inmeet (WhatsApp, mail of OneDrive). Op de telefoon: Project inlezen en dit bestand kiezen.'),
          r.missen ? el('p', { class: 'let-op' }, r.missen + ' bestand(en) stonden niet op dit toestel en zitten er niet in.') : null], knoppen);
      });
    }).then(function () { render(true); }, function (e) { dialoog('Delen lukt niet', el('p', null, e.message)); });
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
      return { naam: 'project', pid: h[1] };
    }
    if (h[0] === 'beheer') return { naam: 'beheer' };
    return { naam: 'projecten' };
  }
  function ga(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  window.addEventListener('hashchange', function () { S.gekozen = null; S.modus = 'kiezen'; render(); });

  var doek = null;
  function render(stil) {
    if (doek) { doek.weg(); doek = null; }
    var app = document.getElementById('app');
    var scroll = stil ? window.scrollY : 0;
    app.textContent = '';
    if (!ROL) { app.appendChild(kiesScherm()); return; }
    if (!S.sessie || !S.stand) { app.appendChild(inlogVak(el('p', null, 'Laden ...'))); return; }
    S.route = leesRoute();
    var r = S.route;
    if (S.bewerk && !(r.naam === 'kozijn' && r.id === S.bewerk.kid)) sluitPaneel();   // weg van het kozijn: het invulvak dicht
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
    else if (r.naam === 'project') scherm = projectScherm();
    else if (r.naam === 'overzicht') scherm = overzichtScherm();
    else if (r.naam === 'tekening') scherm = tekeningScherm(r.id);
    else if (r.naam === 'kozijn') scherm = kozijnScherm(r.id);
    voeg(app, scherm);
    if (r.naam !== 'tekening' || window.innerWidth < 761) app.appendChild(voet());
    if (stil) window.scrollTo(0, scroll);
    tekenSyncbalk();
  }

  // ------------------------------------------------------------------ stijl: beeldmerk, licht en donker
  var THEMA = 'inmeten-thema';
  function leesThema() { try { var t = localStorage.getItem(THEMA); if (t === 'licht' || t === 'donker') return t; } catch (e) { } try { if (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) return 'donker'; } catch (e2) { } return 'licht'; }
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
  /** Het beeldmerk: een eenvoudig kozijn in goud (geen logo), met de naam van de app. */
  function icoon(h) {
    var s = svg('svg', { class: 'logo', viewBox: '0 0 64 64', width: h, height: h, 'aria-hidden': 'true' });
    s.appendChild(svg('rect', { x: 2, y: 2, width: 60, height: 60, rx: 12, style: 'fill:var(--goud)' }));
    s.appendChild(svg('rect', { x: 16, y: 12, width: 32, height: 40, style: 'fill:none;stroke:var(--op-goud);stroke-width:4' }));
    s.appendChild(svg('path', { d: 'M32 12V52M16 26H48', style: 'fill:none;stroke:var(--op-goud);stroke-width:3' }));
    return s;
  }
  function merk(groot) {
    return el(groot ? 'div' : 'a', { class: 'merk' + (groot ? ' merk-groot' : ''), href: groot ? null : '#/' }, icoon(groot ? 96 : 40), el('span', { class: 'merk-naam' }, 'Inmeten'));
  }
  function datumLang() { try { return new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
  function inlogVak(inhoud) { return el('div', { class: 'inlog-scherm' }, el('div', { class: 'inlog' }, merk(true), inhoud)); }

  function kop(titel, sub, terug) {
    var r = S.route || {}, tabs = [['#/', 'Projecten', r.naam === 'projecten']];
    if (S.proj && r.pid) {
      tabs.push(['#/p/' + r.pid, S.proj.project.werknummer, r.naam === 'project' || r.naam === 'tekening' || r.naam === 'kozijn']);
      if (isKantoor()) tabs.push(['#/p/' + r.pid + '/overzicht', 'Overzicht', r.naam === 'overzicht']);
    }
    tabs.push(['#/beheer', 'Instellingen', r.naam === 'beheer']);
    var nav = el('nav', { class: 'tabs', 'aria-label': 'Onderdelen' }, tabs.map(function (x) { return el('a', { class: 'tab' + (x[2] ? ' actief' : ''), href: x[0] }, x[1]); }));
    var res = [el('div', { class: 'strook' }, el('div', { class: 'strook-binnen' }, el('span', null, 'Inmeten · kozijnen inmeten bij renovatie'), el('span', null, datumLang()))),
      el('header', { class: 'kop' }, el('div', { class: 'kop-binnen' },
        terug ? el('button', { class: 'terug-knop alleen-tel', type: 'button', onclick: function () { ga(terug); }, 'aria-label': 'Terug' }, '←') : null,
        merk(false), nav,
        el('div', { class: 'kop-titel alleen-tel' }, titel),
        el('div', { class: 'kop-rechts' }, rolKnop(), themaKnop())))];
    res.push(syncbalk());
    return res;
  }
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
  function wisselRol() {
    zetRol(ROL === 'KAN' ? 'BOUW' : 'KAN');
    S.gekozen = null; S.modus = 'kiezen';
    laadStand().then(function () { if (S.projId) return laadProject(S.projId).catch(function () { S.projId = null; S.proj = null; location.hash = '#/'; }); })
      .then(function () { render(); toast('Je werkt nu als ' + S.sessie.rolNaam.toLowerCase() + '.', 'ok'); }, function (e) { toast(e.message, 'fout'); });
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
      el('div', { class: 'onder' }, 'Inmeten ' + VERSIE), el('div', { class: 'ruimte' }), themaKnop()]);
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
    var lijst = (S.stand.projecten || []).filter(function (p) { return S.archief || !p.archief; });
    var vb = heeftVoorbeeld();
    var leeg = el('div', { class: 'info' }, isKantoor() ? 'Nog geen projecten op dit toestel. Begin met + Nieuw project, lees een projectbestand in, of probeer eerst het voorbeeldproject (verzonnen gegevens).'
      : 'Nog geen projecten op dit toestel. Kantoor stuurt je een projectbestand (WhatsApp, mail of OneDrive): tik op Project inlezen en kies dat bestand. Of probeer eerst het voorbeeldproject.');
    var knoppen = el('div', { class: 'knoppenrij' },
      el('button', { class: 'knop' + (isKantoor() ? '' : ' hoofd'), type: 'button', onclick: inlezen }, 'Project inlezen'),
      vb ? null : el('button', { class: 'knop', type: 'button', onclick: voorbeeldLaden }, 'Voorbeeldproject laden'),
      isKantoor() ? el('button', { class: 'knop hoofd', type: 'button', onclick: function () { projectDialoog(null); } }, '+ Nieuw project') : null);
    var inh;
    if (isKantoor()) {
      inh = el('div', { class: 'inhoud' },
        el('div', { class: 'rij tussen' }, el('h1', null, 'Projecten'),
          el('div', { class: 'rij' }, el('label', { class: 'rij klein' }, el('input', { type: 'checkbox', checked: S.archief, onchange: function (e) { S.archief = e.target.checked; render(); } }), 'ook het archief'), knoppen)),
        el('div', { class: 'ruimte' }),
        lijst.length ? el('div', { class: 'tabelvak' }, el('table', { class: 'lijst' },
          el('thead', null, el('tr', null, el('th', null, 'Werknummer'), el('th', null, 'Adres'), el('th', null, 'Omschrijving'), el('th', { class: 'getal' }, 'Tekeningen'), el('th', { class: 'getal' }, 'Kozijnen'), el('th', null, 'Status'), el('th', null, ''), el('th', null, 'Gedeeld / ingelezen'))),
          el('tbody', null, lijst.map(function (p) {
            return el('tr', { class: 'klik', onclick: function () { ga('#/p/' + p.id); } },
              el('td', null, el('b', null, p.werknummer), p.archief ? el('span', { class: 'zacht klein' }, ' (archief)') : null), el('td', null, p.adres), el('td', { class: 'zacht' }, p.omschrijving),
              el('td', { class: 'getal' }, String(p.tekeningen)), el('td', { class: 'getal' }, String(p.kozijnen)), el('td', null, telling(p)), el('td', null, balkje(p)),
              el('td', { class: 'zacht klein' }, (p.gedeeld ? 'gedeeld ' + tijd(p.gedeeld.t) : 'nog niet gedeeld') + (p.ingelezen ? ' · ingelezen ' + tijd(p.ingelezen.t) : '')));
          })))) : leeg);
    } else {
      inh = el('div', { class: 'inhoud' }, el('h1', null, 'Projecten'), el('div', { class: 'ruimte' }), knoppen, el('div', { class: 'ruimte' }),
        lijst.length ? el('div', { class: 'kaarten' }, lijst.map(function (p) {
          return el('button', { class: 'kaart', type: 'button', onclick: function () { ga('#/p/' + p.id); } },
            el('div', { class: 'groot' }, p.werknummer), el('div', { class: 'mid' }, p.adres),
            el('div', { class: 'rij tussen' }, el('span', { class: 'zacht' }, p.kozijnen + ' kozijnen'), telling(p)), el('div', { class: 'ruimte' }), balkje(p),
            el('div', { class: 'zacht klein' }, p.gedeeld ? 'gedeeld ' + tijd(p.gedeeld.t) : 'nog niet gedeeld'));
        })) : leeg);
    }
    return [kop('Inmeten'), inh];
  }
  function heeftVoorbeeld() { return ((S.stand && S.stand.projecten) || []).some(function (p) { return p.werknummer === '99101'; }); }
  function voorbeeldLaden() {
    var w = wachtVak('Voorbeeldproject', 'Het voorbeeldproject (verzonnen gegevens) wordt op dit toestel gezet ...');
    window.Voorbeeld.laad().then(function (pid) {
      w.weg();
      return laadStand().then(function () { S.projId = null; return laadProject(pid); }).then(function () { toast('Voorbeeldprojecten 99101 en 99102 staan op dit toestel (verzonnen gegevens).', 'ok'); ga('#/p/' + pid); });
    }).catch(function (e) { w.weg(); laadStand().then(function () { render(); }, function () { }); dialoog('Voorbeeldproject', el('p', null, e.message)); });
  }
  function vanToestel(p) {
    bevestig('Van dit toestel verwijderen', 'Project ' + p.werknummer + ' met alle tekeningen, maten en foto\'s van dit toestel verwijderen? Wat je nog niet gedeeld hebt, is daarna weg. Op andere toestellen blijft het staan. Dit kan niet ongedaan worden.', 'Verwijderen').then(function (ja) {
      if (!ja) return;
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
      [{ tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
          return doe('/api/k/project', { id: p ? p.id : '', werknummer: w.value, adres: a.value, omschrijving: o.value }, 'Opgeslagen.').then(function (j) { return j.uit.id; });
        }
      }]).then(function (id) {
        if (!id) return;
        laadStand().then(function () { if (p) { laadProject(p.id).then(function () { render(); }); } else ga('#/p/' + id); });
      });
  }

  // ------------------------------------------------------------------ project
  function tekDuim(t, kz) {
    var c = el('canvas', { class: 'duim', width: 400, height: 300 });
    var tel = { rood: 0, oranje: 0, groen: 0 };
    kz.forEach(function (k) { tel[k.status]++; });
    var tek = function (achter) {
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 400, 300);
      var s = Math.min(380 / t.w, 280 / t.h), ox = (400 - t.w * s) / 2, oy = (300 - t.h * s) / 2;
      ctx.setTransform(s, 0, 0, s, ox, oy);
      achter(ctx, s);
      kz.forEach(function (k) {
        ctx.beginPath(); k.pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath();
        ctx.fillStyle = KLEUR_VLAK[k.status]; ctx.fill(); ctx.lineWidth = 2 / s; ctx.strokeStyle = KLEUR[k.status]; ctx.stroke();
      });
    };
    if (t.vector) haalVector(t.vector).then(function (v) { tek(function (ctx, s) { tekenVector(ctx, v, s, true); }); }, function () { });
    else if (t.beeld) haalUrl(t.beeld).then(function (u) { var img = new Image(); img.onload = function () { tek(function (ctx) { ctx.drawImage(img, 0, 0, t.w, t.h); }); }; img.src = u; }, function () { });
    return { doek: c, tel: tel };
  }
  function projectScherm() {
    var z = zicht(), p = z.project;
    var kopKnoppen = el('div', { class: 'knoppenrij' },
      isKantoor() ? el('button', { class: 'knop hoofd', type: 'button', onclick: function () { tekeningInladen(p.id); } }, '+ Tekening inladen') : null,
      el('button', { class: 'knop' + (isKantoor() ? '' : ' hoofd'), type: 'button', onclick: function () { delen(p.id); } }, 'Project delen'),
      isKantoor() ? el('button', { class: 'knop', type: 'button', onclick: function () { ga('#/p/' + p.id + '/overzicht'); } }, 'Overzicht') : null,
      isKantoor() ? el('button', { class: 'knop', type: 'button', onclick: function () { csvExport(p); } }, 'Export (Excel)') : null,
      isKantoor() ? el('button', { class: 'knop', type: 'button', onclick: function () { afdrukken(z.kozijnen, z); } }, 'Alles afdrukken') : null,
      isKantoor() ? el('button', { class: 'knop', type: 'button', onclick: function () { projectDialoog(p); } }, 'Wijzigen') : null,
      isKantoor() ? el('button', { class: 'knop', type: 'button', onclick: function () { archiveren(p); } }, p.archief ? 'Uit het archief' : 'Archiveren') : null,
      el('button', { class: 'knop gevaar', type: 'button', onclick: function () { vanToestel(p); } }, 'Van dit toestel'));
    var kaarten = el('div', { class: 'kaarten' }, z.tekeningen.map(function (t) {
      var kz = z.kozijnen.filter(function (k) { return k.tekening === t.id; });
      var d = tekDuim(t, kz);
      return el('button', { class: 'kaart', type: 'button', onclick: function () { ga('#/p/' + p.id + '/t/' + t.id); } }, d.doek,
        el('div', { class: 'rij tussen' }, el('b', null, t.naam), el('span', { class: 'zacht klein' }, t.soort === 'dxf' ? 'DXF' : t.soort === 'pdf' ? 'PDF' : 'beeld')),
        el('div', { class: 'rij tussen' }, el('span', { class: 'zacht' }, kz.length + ' kozijnen'), telling(d.tel)));
    }));
    var alle = el('div', { class: 'kozijnlijst' }, z.kozijnen.map(function (k) {
      var t = z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0];
      return el('button', { type: 'button', onclick: function () { ga('#/p/' + p.id + '/k/' + k.id); } }, el('span', { class: 'merk' }, k.merk), el('span', { class: 'zacht klein' }, t ? t.naam : ''), st(k.status));
    }));
    return [kop(p.werknummer, p.adres, '#/'), el('div', { class: 'inhoud' },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', p.werknummer),
      el('div', { class: 'rij tussen' }, el('div', null, el('h1', null, p.werknummer + ' · ' + p.adres), p.omschrijving ? el('div', { class: 'zacht' }, p.omschrijving) : null), kopKnoppen),
      ROL === 'BOUW' ? el('div', { class: 'info' }, 'Alles wat je invult staat meteen op dit toestel, ook zonder netwerk. Klaar met inmeten? Tik op Project delen en stuur het bestand naar kantoor.') : null,
      p.archief ? el('div', { class: 'let' }, 'Dit project staat in het archief.') : null,
      el('div', { class: 'ruimte' }), el('h2', null, 'Tekeningen'), el('div', { class: 'ruimte' }),
      z.tekeningen.length ? kaarten : el('div', { class: 'info' }, isKantoor() ? 'Nog geen tekening. Laad een gevel of plattegrond in (PNG, JPG, PDF of DXF).' : 'Nog geen tekeningen in dit project.'),
      el('div', { class: 'ruimte' }), el('h2', null, 'Alle kozijnen (' + z.kozijnen.length + ')'), el('div', { class: 'ruimte' }),
      z.kozijnen.length ? alle : el('div', { class: 'zacht' }, 'Nog geen kozijnen aangeklikt.'))];
  }
  function archiveren(p) {
    doe('/api/k/archief', { id: p.id, aan: !p.archief }, p.archief ? 'Uit het archief gehaald.' : 'Gearchiveerd.').then(function () { return laadStand(); }).then(function () { return laadProject(p.id); }).then(function () { render(); }, function (e) { toast(e.message, 'fout'); });
  }
  function tekeningInladen(pid) {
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
      api('POST', '/api/k/tekening?project=' + encodeURIComponent(pid) + '&naam=' + encodeURIComponent(f.name), f, true).then(function (j) {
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
    var lijst = z.kozijnen.filter(function (k) { return S.filter === 'alle' || k.status === S.filter; });
    var tn = {}; z.tekeningen.forEach(function (t) { tn[t.id] = t.naam; });
    var m = function (k, s) { return el('td', { class: 'getal' }, waarde(k, s)); };
    var tel = { rood: 0, oranje: 0, groen: 0 }; z.kozijnen.forEach(function (k) { tel[k.status]++; });
    var filters = el('div', { class: 'knoppenrij' }, [['alle', 'Alle (' + z.kozijnen.length + ')'], ['rood', 'Niets (' + tel.rood + ')'], ['oranje', 'Deels (' + tel.oranje + ')'], ['groen', 'Compleet (' + tel.groen + ')']].map(function (f) {
      return el('button', { class: 'knop klein' + (S.filter === f[0] ? ' aan' : ''), type: 'button', onclick: function () { S.filter = f[0]; render(); } }, f[1]);
    }));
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
    return [kop(p.werknummer, 'overzicht', '#/p/' + p.id), el('div', { class: 'inhoud breed' },
      el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: '#/p/' + p.id }, p.werknummer), ' / overzicht'),
      el('div', { class: 'rij tussen' }, el('h1', null, 'Overzicht ' + p.werknummer), el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop', type: 'button', onclick: function () { csvExport(p); } }, 'Export (Excel)'),
        el('button', { class: 'knop', type: 'button', onclick: function () { afdrukken(lijst, z); } }, 'Afdrukken (' + lijst.length + ')'))),
      el('div', { class: 'ruimte' }), el('div', { class: 'rij tussen' }, filters, wissel), el('div', { class: 'ruimte' }),
      kaarten ? [setLegenda(MSETS), kaarten] :
      el('div', { class: 'tabelvak' }, el('table', { class: 'lijst' },
        el('thead', null, el('tr', null, ['Merk', 'Tekening', 'Status', 'B boven', 'B midden', 'B onder', 'H links', 'H midden', 'H rechts', 'Diag 1', 'Diag 2', 'Kleinste b x h', 'Buiten sp. kleinste b x h', 'Materiaal', 'Onderdelen', 'Foto\'s', 'Opm.', 'Nog nodig'].map(function (x, i) { return el('th', { class: i >= 3 && i <= 12 ? 'getal' : '' }, x); }))),
        el('tbody', null, lijst.map(function (k) {
          return el('tr', { class: 'klik', onclick: function () { ga('#/p/' + p.id + '/k/' + k.id); } },
            el('td', null, el('b', null, k.merk)), el('td', { class: 'zacht' }, tn[k.tekening] || ''), el('td', null, st(k.status)),
            m(k, 'b_boven'), m(k, 'b_midden'), m(k, 'b_onder'), m(k, 'h_links'), m(k, 'h_midden'), m(k, 'h_rechts'), m(k, 'diag_1'), m(k, 'diag_2'),
            el('td', { class: 'getal' }, k.reken.kleinsteB !== '' && k.reken.kleinsteH !== '' ? k.reken.kleinsteB + ' x ' + k.reken.kleinsteH : ''),
            el('td', { class: 'getal' }, k.reken.sets.bu.kleinsteB !== '' && k.reken.sets.bu.kleinsteH !== '' ? k.reken.sets.bu.kleinsteB + ' x ' + k.reken.sets.bu.kleinsteH : ''),
            el('td', null, waarde(k, 'materiaal')),
            el('td', null, k.onderdelen.map(function (o) { return o.soort + (o.positie ? ' ' + o.positie : ''); }).join(', ')),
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

  /** Het tekenvlak: tonen, zoomen (wiel, knoppen, twee vingers), schuiven, aantikken, en op kantoor een rechthoek of veelhoek trekken. */
  function Doek(houder, t, o) {
    var cv = el('canvas'), ctx = cv.getContext('2d');
    houder.appendChild(cv);
    var dpr = window.devicePixelRatio || 1, W = 0, H = 0, s = 1, ox = 0, oy = 0;
    var bg = null, vec = null, punten = [], muis = null, weg = false, wijs = {}, start = null, knijp = null, bewogen = false, hover = null;
    var hint = el('div', { class: 'tek-hint verborgen' });
    houder.appendChild(hint);
    function maat() {
      var r = houder.getBoundingClientRect();
      W = Math.max(50, r.width); H = Math.max(50, r.height);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    function passend() { var m = 16; s = Math.min((W - 2 * m) / t.w, (H - 2 * m) / t.h); ox = (W - t.w * s) / 2; oy = (H - t.h * s) / 2; bewaar(); }
    function bewaar() { S.doekStand[t.id] = { s: s, ox: ox, oy: oy, W: W, H: H }; }
    function naarTek(x, y) { return [(x - ox) / s, (y - oy) / s]; }
    function zetHint() {
      var tekst = '';
      if (o.modus === 'rechthoek') tekst = punten.length ? 'Klik de tweede hoek van het kozijn. Esc = stoppen.' : 'Rechthoek: klik een hoek van het kozijn, daarna de hoek er schuin tegenover.';
      else if (o.modus === 'veelhoek') tekst = punten.length < 3 ? 'Veelhoek: klik de hoekpunten van het kozijn (' + punten.length + ' gezet).' : 'Klik op het eerste punt, dubbelklik of Enter om af te sluiten (' + punten.length + ' punten). Esc = stoppen.';
      hint.textContent = tekst;
      hint.classList.toggle('verborgen', !tekst);
    }
    function pad(pts) { ctx.beginPath(); pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); }
    function teken() {
      if (weg) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = cssKleur('--doek', '#ecebe8'); ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, t.w, t.h);
      if (bg) ctx.drawImage(bg, 0, 0, t.w, t.h);
      if (vec) tekenVector(ctx, vec, s, false);
      if (o.voorstellen && S.toonVoorstellen) {
        ctx.setLineDash([6 / s, 4 / s]);
        o.voorstellen.forEach(function (v) {
          pad(v.pts);
          ctx.fillStyle = v === hover ? 'rgba(31,95,168,.22)' : 'rgba(31,95,168,.08)'; ctx.fill();
          ctx.lineWidth = 2 / s; ctx.strokeStyle = '#1f5fa8'; ctx.stroke();
        });
        ctx.setLineDash([]);
      }
      o.kozijnen.forEach(function (k) {
        pad(k.pts);
        ctx.fillStyle = KLEUR_VLAK[k.status]; ctx.fill();
        ctx.lineWidth = (k.id === o.gekozen ? 4 : k === hover ? 3 : 2) / s; ctx.strokeStyle = KLEUR[k.status]; ctx.stroke();
      });
      if (punten.length) {
        var p2 = punten.slice();
        if (muis) p2.push(muis);
        ctx.beginPath();
        if (o.modus === 'rechthoek' && p2.length === 2) { var a = p2[0], b = p2[1]; ctx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); }
        else p2.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
        ctx.lineWidth = 2 / s; ctx.strokeStyle = '#bf9b5f'; ctx.stroke();
        punten.forEach(function (p) { ctx.fillStyle = '#bf9b5f'; ctx.fillRect(p[0] - 4 / s, p[1] - 4 / s, 8 / s, 8 / s); });
      }
      // merken in schermpunten
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      o.kozijnen.forEach(function (k) {
        var r = kader(k.pts), x = ox + (r[0] + r[2]) / 2 * s, y = oy + (r[1] + r[3]) / 2 * s;
        var w = ctx.measureText(k.merk).width + 10;
        ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(x - w / 2, y - 10, w, 20);
        ctx.strokeStyle = KLEUR[k.status]; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + .5, y - 9.5, w - 1, 19);
        ctx.fillStyle = '#121212'; ctx.fillText(k.merk, x, y + 1);
      });
    }
    function raak(x, y) {
      var p = naarTek(x, y), tol = 8 / s, beste = null, bopp = Infinity;
      o.kozijnen.forEach(function (k) {
        var r = kader(k.pts);
        var klein = (r[2] - r[0]) * s < 30 || (r[3] - r[1]) * s < 30;   // smal kozijn (bv. in een plattegrond): ook net ernaast telt
        var inKader = p[0] >= r[0] - tol && p[0] <= r[2] + tol && p[1] >= r[1] - tol && p[1] <= r[3] + tol;
        var in1 = inVeelhoek(p[0], p[1], k.pts) || (klein && inKader);
        var opp = (r[2] - r[0]) * (r[3] - r[1]);
        if (in1 && opp < bopp) { beste = k; bopp = opp; }
      });
      if (beste) return beste;
      if (o.voorstellen && S.toonVoorstellen)
        o.voorstellen.forEach(function (v) { var r = kader(v.pts), opp = (r[2] - r[0]) * (r[3] - r[1]); if (inVeelhoek(p[0], p[1], v.pts) && opp < bopp) { beste = v; bopp = opp; } });
      return beste;
    }
    function klik(x, y) {
      var p = naarTek(x, y);
      if (o.modus === 'rechthoek') {
        punten.push(p);
        if (punten.length === 2) {
          var a = punten[0], b = punten[1];
          punten = []; muis = null;
          if (Math.abs(a[0] - b[0]) * s < 4 || Math.abs(a[1] - b[1]) * s < 4) { toast('Die rechthoek is te klein. Klik twee hoeken schuin tegenover elkaar.'); teken(); zetHint(); return; }
          var x1 = Math.min(a[0], b[0]), x2 = Math.max(a[0], b[0]), y1 = Math.min(a[1], b[1]), y2 = Math.max(a[1], b[1]);
          o.opVorm('rechthoek', [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]);
        }
        teken(); zetHint(); return;
      }
      if (o.modus === 'veelhoek') {
        if (punten.length >= 3) { var e = punten[0]; if (Math.abs(e[0] - p[0]) * s < 12 && Math.abs(e[1] - p[1]) * s < 12) { sluitVeelhoek(); return; } }
        punten.push(p); teken(); zetHint(); return;
      }
      var r = raak(x, y);
      if (r && r.pts && r.id) o.opKozijn(r);
      else if (r) o.opVoorstel(r);
      else o.opKozijn(null);
    }
    function sluitVeelhoek() {
      if (punten.length < 3) return;
      var pts = punten; punten = []; muis = null;
      o.opVorm('veelhoek', pts);
      teken(); zetHint();
    }
    function zoom(f, x, y) {
      var ns = Math.max(0.0005, Math.min(s * f, 400));
      var p = naarTek(x, y);
      s = ns; ox = x - p[0] * s; oy = y - p[1] * s;
      bewaar(); teken();
    }
    function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function af(e) {
      var p = pos(e);
      cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
      wijs[e.pointerId] = p;
      var ids = Object.keys(wijs);
      if (ids.length === 1) { start = { x: p[0], y: p[1], ox: ox, oy: oy }; bewogen = false; }
      if (ids.length === 2) {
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
        var tp = [(knijp.m[0] - knijp.ox) / knijp.s, (knijp.m[1] - knijp.oy) / knijp.s];
        s = ns; ox = m[0] - tp[0] * s; oy = m[1] - tp[1] * s;
        bewaar(); teken(); return;
      }
      if (ids.length === 1 && start) {
        var dx = p[0] - start.x, dy = p[1] - start.y;
        if (!bewogen && Math.abs(dx) + Math.abs(dy) > 7) bewogen = true;
        if (bewogen) { ox = start.ox + dx; oy = start.oy + dy; bewaar(); teken(); return; }
      }
      if (o.modus !== 'kiezen' && punten.length) { muis = naarTek(p[0], p[1]); teken(); }
      else if (e.pointerType === 'mouse' && o.modus === 'kiezen') {
        var h = raak(p[0], p[1]);
        if (h !== hover) { hover = h; cv.style.cursor = h ? 'pointer' : ''; teken(); }
      }
    }
    function op(e) {
      var p = pos(e);
      var was = Object.keys(wijs).length;
      delete wijs[e.pointerId];
      if (Object.keys(wijs).length < 2) knijp = null;
      if (was === 1 && start && !bewogen) klik(p[0], p[1]);
      if (!Object.keys(wijs).length) start = null;
      else { var rest = wijs[Object.keys(wijs)[0]]; start = { x: rest[0], y: rest[1], ox: ox, oy: oy }; }
    }
    function wiel(e) { e.preventDefault(); var p = pos(e); zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, p[0], p[1]); }
    function toets(e) {
      if (S.dialoog) return;
      if (e.key === 'Escape' && punten.length) { punten = []; muis = null; teken(); zetHint(); }
      if (e.key === 'Enter' && o.modus === 'veelhoek') sluitVeelhoek();
    }
    function dubbel(e) { if (o.modus === 'veelhoek') { e.preventDefault(); if (punten.length > 3) punten.pop(); sluitVeelhoek(); } }
    function grootte() { var oud = { W: W, H: H }; maat(); if (oud.W) { ox += (W - oud.W) / 2; oy += (H - oud.H) / 2; } bewaar(); teken(); }
    cv.addEventListener('pointerdown', af);
    cv.addEventListener('pointermove', beweeg);
    cv.addEventListener('pointerup', op);
    cv.addEventListener('pointercancel', op);
    cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { muis = null; if (punten.length) teken(); } });
    cv.addEventListener('wheel', wiel, { passive: false });
    cv.addEventListener('dblclick', dubbel);
    document.addEventListener('keydown', toets);
    window.addEventListener('resize', grootte);
    maat();
    var oud = S.doekStand[t.id];
    if (oud && Math.abs(oud.W - W) < 2 && Math.abs(oud.H - H) < 2) { s = oud.s; ox = oud.ox; oy = oud.oy; } else passend();
    if (t.vector) haalVector(t.vector).then(function (v) { vec = v; teken(); }, function (e) { toast('De tekening kon niet worden geladen: ' + e.message, 'fout'); });
    else if (t.beeld) haalUrl(t.beeld).then(function (u) { var img = new Image(); img.onload = function () { bg = img; teken(); }; img.src = u; }, function (e) { toast('De tekening kon niet worden geladen: ' + e.message, 'fout'); });
    teken(); zetHint();
    return {
      teken: teken,
      passend: function () { passend(); teken(); },
      zoom: function (f) { zoom(f, W / 2, H / 2); },
      modus: function (m) { o.modus = m; punten = []; muis = null; houder.classList.toggle('tekenen', m !== 'kiezen'); zetHint(); teken(); },
      weg: function () { weg = true; document.removeEventListener('keydown', toets); window.removeEventListener('resize', grootte); }
    };
  }

  function tekeningScherm(tid) {
    var z = zicht(), p = z.project;
    var t = z.tekeningen.filter(function (x) { return x.id === tid; })[0];
    if (!t) return [kop(p.werknummer, '', '#/p/' + p.id), el('div', { class: 'inhoud' }, el('div', { class: 'fout-tekst' }, 'Deze tekening bestaat niet (meer).'))];
    var kz = z.kozijnen.filter(function (k) { return k.tekening === t.id; });
    var voorstellen = null;
    if (isKantoor() && t.voorstellen) voorstellen = t.voorstellen.filter(function (v) { var a = kader(v.pts); return !kz.some(function (k) { return overlap(a, kader(k.pts)) > 0.6; }); });
    var vak = el('div', { class: 'tek-doek' + (S.modus !== 'kiezen' ? ' tekenen' : '') });
    var gekozen = kz.filter(function (k) { return k.id === S.gekozen; })[0];
    var paneel = el('div', { class: 'tek-paneel' });
    var opties = {
      kozijnen: kz, voorstellen: voorstellen, gekozen: S.gekozen, modus: S.modus,
      opKozijn: function (k) {
        if (!isKantoor()) { if (k) ga('#/p/' + p.id + '/k/' + k.id); return; }
        S.gekozen = k ? k.id : null; render(true);
      },
      opVoorstel: function (v) { maakKozijn(t, v.vorm, v.pts); },
      opVorm: function (vorm, pts) { maakKozijn(t, vorm, pts); }
    };
    var knoppen = el('div', { class: 'tek-knoppen' },
      el('button', { type: 'button', 'aria-label': 'Inzoomen', onclick: function () { doek.zoom(1.4); } }, '+'),
      el('button', { type: 'button', 'aria-label': 'Uitzoomen', onclick: function () { doek.zoom(1 / 1.4); } }, '−'),
      el('button', { type: 'button', 'aria-label': 'Passend', title: 'Hele tekening', onclick: function () { doek.passend(); } }, '⤢'));
    vak.appendChild(knoppen);
    function modusKnop(m, tekst) {
      return el('button', { class: 'knop' + (S.modus === m ? ' aan' : ''), type: 'button', onclick: function () { S.modus = m; S.gekozen = null; if (m === 'kiezen') S.vormVoor = null; render(true); } }, tekst);
    }
    if (isKantoor()) {
      paneel.appendChild(el('h2', null, t.naam));
      paneel.appendChild(el('div', { class: 'zacht klein' }, (t.soort === 'dxf' ? 'DXF' : t.soort === 'pdf' ? 'PDF, blz ' + t.pagina : 'beeld') + ' · ' + kz.length + ' kozijnen'));
      paneel.appendChild(el('div', { class: 'gereedschap' }, modusKnop('kiezen', 'Kiezen'), modusKnop('rechthoek', 'Rechthoek'), modusKnop('veelhoek', 'Veelhoek'),
        voorstellen ? el('button', { class: 'knop' + (S.toonVoorstellen ? ' aan' : ''), type: 'button', onclick: function () { S.toonVoorstellen = !S.toonVoorstellen; render(true); } }, 'Voorstellen (' + voorstellen.length + ')') : el('span')));
      if (voorstellen && voorstellen.length && S.toonVoorstellen && S.modus === 'kiezen')
        paneel.appendChild(el('div', { class: 'info klein' }, 'Blauw gestippeld = herkend als kozijn. Klik erop om het toe te voegen (alleen de vorm, de maten blijven leeg). ',
          el('button', { class: 'knop klein', type: 'button', onclick: function () { alleVoorstellen(t, voorstellen); } }, 'Alle ' + voorstellen.length + ' toevoegen')));
      if (gekozen) paneel.appendChild(gekozenVak(gekozen, t, p));
      paneel.appendChild(el('div', { class: 'rij tussen' }, el('h3', null, 'Kozijnen op deze tekening'),
        el('button', { class: 'knop klein', type: 'button', onclick: function () { tekeningMenu(t, p); } }, 'Tekening ...')));
    } else {
      paneel.appendChild(el('h2', null, t.naam));
      paneel.appendChild(el('div', { class: 'zacht klein' }, 'Tik op een kozijn in de tekening, of kies hieronder.'));
    }
    paneel.appendChild(el('div', { class: 'ruimte' }));
    paneel.appendChild(el('div', { class: 'kozijnlijst' }, kz.map(function (k) {
      return el('button', { type: 'button', class: k.id === S.gekozen ? 'gekozen' : '', onclick: function () { if (isKantoor()) { S.gekozen = k.id; render(true); } else ga('#/p/' + p.id + '/k/' + k.id); } },
        el('span', { class: 'merk' }, k.merk), el('span', { class: 'zacht klein' }, k.vorm === 'veelhoek' ? 'vorm' : ''), st(k.status));
    })));
    if (!kz.length) paneel.appendChild(el('div', { class: 'zacht' }, isKantoor() ? 'Nog geen kozijnen. Klik een voorstel aan, of trek een rechthoek of veelhoek om een kozijn.' : 'Op deze tekening zijn nog geen kozijnen aangeklikt.'));
    var geheel = el('div', { class: 'tek-vak' + (S.sessie.proef ? ' met-proef' : '') }, vak, paneel);
    setTimeout(function () { if (doek) doek.weg(); doek = Doek(vak, t, opties); }, 0);
    return [kop(t.naam, p.werknummer, '#/p/' + p.id), geheel];
  }
  function maakKozijn(t, vorm, pts) {
    doe('/api/k/kozijn', { tekening: t.id, vorm: vorm, pts: pts }).then(function (j) {
      toast('Kozijn ' + j.uit.merk + ' toegevoegd (alleen de vorm; de maten zijn leeg).', 'ok');
      S.gekozen = j.uit.id;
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
  function gekozenVak(k, t, p) {
    var merk = el('input', { type: 'text', value: k.merk, maxlength: 20, 'aria-label': 'Merk' });
    var r = kader(k.pts), w = r[2] - r[0], h = r[3] - r[1];
    return el('div', { class: 'gekozen-vak' },
      el('div', { class: 'rij tussen' }, el('h2', null, k.merk), st(k.status)),
      el('label', { class: 'veld' }, el('span', null, 'Merk of nummer'),
        el('div', { class: 'rij', style: 'flex-wrap:nowrap' }, merk, el('button', {
          class: 'knop', type: 'button', onclick: function () {
            doe('/api/k/merk', { id: k.id, merk: merk.value }, 'Merk gewijzigd.').then(function () { return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
          }
        }, 'Opslaan'))),
      el('div', { class: 'zacht klein' }, 'Vorm: ' + (k.vorm === 'veelhoek' ? 'veelhoek (' + k.pts.length + ' punten)' : 'rechthoek') + ' · verhouding b : h = 1 : ' + (h / w).toLocaleString('nl-NL', { maximumFractionDigits: 2 }) + ' (geen maat)'),
      el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop hoofd', type: 'button', onclick: function () { ga('#/p/' + p.id + '/k/' + k.id); } }, 'Openen'),
        el('button', { class: 'knop', type: 'button', onclick: function () { vormOpnieuw(k, t); } }, 'Vorm opnieuw'),
        el('button', { class: 'knop gevaar', type: 'button', onclick: function () { kozijnWeg(k); } }, 'Verwijderen')));
  }
  function vormOpnieuw(k, t) {
    dialoog('Vorm opnieuw', el('p', null, 'Kies Rechthoek of Veelhoek en teken de vorm van ' + k.merk + ' opnieuw. De ingevulde maten blijven staan.'),
      [{ tekst: 'Annuleren', waarde: null }, { tekst: 'Veelhoek', waarde: 'veelhoek' }, { tekst: 'Rechthoek', klasse: 'hoofd', waarde: 'rechthoek' }]).then(function (m) {
        if (!m) return;
        S.vormVoor = k.id;   // het volgende getekende vlak wordt de nieuwe vorm van dit kozijn
        S.modus = m; S.gekozen = null; render(true);
      });
  }
  function kozijnWeg(k) {
    bevestig('Kozijn verwijderen', 'Kozijn ' + k.merk + ' verwijderen?' + (k.status !== 'rood' ? ' Er is al iets ingevuld (maten, foto\'s of opmerkingen); dat gaat mee weg uit het overzicht.' : ''), 'Verwijderen').then(function (ja) {
      if (!ja) return;
      doe('/api/k/kozijnweg', { id: k.id, toch: true }, 'Verwijderd.').then(function () { S.gekozen = null; return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
    });
  }
  function tekeningMenu(t, p) {
    var naam = el('input', { type: 'text', value: t.naam, maxlength: 80 });
    dialoog('Tekening', [el('label', { class: 'veld' }, el('span', null, 'Naam'), naam),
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
          return doe('/api/k/tekeningnaam', { id: t.id, naam: naam.value }, 'Opgeslagen.').then(function () { return laadProject(p.id); }).then(function () { render(true); });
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
    if (afdruk) return { bi: '#1d5fae', bu: '#7b3aa6', lijn: '#1a1a1a', zacht: '#8a857d', vlak: '#ffffff', glas: '#f1f6fb', hout: '#ece4d6', leeg: '#fff1b0', leegTekst: '#8a7a3a' };
    return {
      bi: cssKleur('--maat-bi', '#1d5fae'), bu: cssKleur('--maat-bu', '#7b3aa6'), lijn: cssKleur('--tekst', '#121212'), zacht: cssKleur('--flauw', '#77726a'), vlak: cssKleur('--vlak', '#ffffff'),
      glas: cssKleur('--maat-glas', '#f1f6fb'), hout: cssKleur('--maat-hout', '#ece4d6'), leeg: cssKleur('--maat-leeg', '#fff1b0'), leegTekst: cssKleur('--maat-leeg-tekst', '#8a7a3a')
    };
  }
  /** Rechthoek met een boog bovenin (0..1, y omlaag): aanzet op pf, top op 0; een cirkelboog (de hoogte telt met de verhouding r = h/b). */
  function boogVorm(pf, ratio) {
    var c = 0.5, s = pf * ratio, R = (c * c + s * s) / (2 * s), a = Math.asin(Math.min(1, c / R)), pts = [[0, 1], [1, 1], [1, pf]], n = 28;
    for (var i = 0; i <= n; i++) { var t = a - 2 * a * i / n; pts.push([0.5 + R * Math.sin(t), (R - R * Math.cos(t)) / ratio]); }
    pts.push([0, pf]);
    return pts;
  }
  /** opt: sets (['bi'], ['bu'] of beide), breedte (px), maxH, maxB, afdruk, bewerk (sleutel), nodig {sleutel: true}, opMaat(sleutel), opOnderdeel(o), altijd.
      Geeft null als alle ringen niet passen (dan per set een tekening, zie tekeningVak). */
  function kozijnTekening(k, opt) {
    var m = k.maten || matenVan(k), K = tekKleuren(opt.afdruk), sets = opt.sets, nr = ++tekTeller;
    var BL = 48, BD = 26, BAND = 44, BAND2 = 74, G = 6, M = 4;
    var r0 = kader(k.pts), w0 = (r0[2] - r0[0]) || 1, h0 = (r0[3] - r0[1]) || 1, ratio = h0 / w0;
    var boog = k.onderdelen.filter(function (o) { return o.soort === 'Ronding/boog'; })[0] || null;
    // de vorm (0..1, y omlaag)
    var poly;
    if (boog && k.vorm !== 'veelhoek') {
      var pw = heel(waarde(k, 'o.' + boog.id + '.pijl')) || heel(waarde(k, 'o.' + boog.id + '.bu_pijl'));
      var hz = heel(waarde(k, 'h_links')) || heel(waarde(k, 'h_rechts')) || heel(waarde(k, 'bu_h_links')) || heel(waarde(k, 'bu_h_rechts'));
      var pf = pw !== null && hz !== null ? pw / (hz + pw) : 0.22;
      poly = boogVorm(Math.max(0.1, Math.min(0.5, pf)), ratio);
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
    function vTO(f) { return 1 - f * (1 - vTop); }   // een TO in het rechte deel (onder de aanzet van een boog)

    // de maatlagen per zijde, van binnen naar buiten: de kettingmaten (per set), dan de hoofdmaten (per set)
    function lagen(z) {
      var gr = z === 'boven' || z === 'onder' ? m.gx : m.gy, l = [];
      if (gr.length > 2) sets.forEach(function (set) { l.push({ z: z, set: set, gr: gr, keys: kettingSleutels(set, z, gr), rijen: 1 }); });
      sets.forEach(function (set) { l.push({ z: z, set: set, gr: [gr[0], gr[gr.length - 1]], keys: [totaalSleutel(set, z)], rijen: 1 }); });
      // de pijlhoogte van een boog: rechts, als verlenging van de binnenste maat van die set (van de aanzet tot de top)
      if (boog && z === 'rechts') sets.forEach(function (set) { var e = l.filter(function (x) { return x.set === set; })[0]; e.pijl = 'o.' + boog.id + (set === 'bi' ? '.pijl' : '.bu_pijl'); });
      return l;
    }
    var L = { boven: lagen('boven'), onder: lagen('onder'), links: lagen('links'), rechts: lagen('rechts') };
    function dikte(z) { return G + L[z].reduce(function (a, l) { return a + (l.rijen > 1 ? BAND2 : BAND); }, 0); }
    var cw = opt.breedte, DW, DH, avail;
    function maatVoeg() {
      avail = cw - dikte('links') - dikte('rechts') - 2 * M;
      DW = Math.min(avail, opt.maxB || 560);
      DH = DW * ratio;
      var mh = opt.maxH || 440;
      if (DH > mh) { DH = mh; DW = DH / ratio; }
      if (DH < 130) DH = 130;   // heel plat: iets hoger getekend (schematisch), anders past de maatvoering er niet naast
    }
    maatVoeg();
    for (var ronde = 0; ronde < 2; ronde++) {   // te korte vakken: de maten om en om in twee rijen
      ZIJDEN.forEach(function (z) {
        L[z].forEach(function (l) {
          var hor = z === 'boven' || z === 'onder', segs = [], j;
          var ps = l.gr.map(function (g) { return hor ? g.f * DW : (1 - vTO(g.f)) * DH; });
          for (j = 0; j + 1 < ps.length; j++) segs.push(Math.abs(ps[j + 1] - ps[j]));
          if (l.pijl) segs.push((vTop - vApex) * DH);
          if (segs.length > 1 && segs.some(function (s) { return s < BL + 6; })) l.rijen = 2;
        });
      });
      maatVoeg();
    }
    if (DW < 120 && !opt.altijd) return null;
    if (DW < 60) DW = 60;

    var ox = M + dikte('links') + Math.max(0, (avail - DW) / 2), oy = M + dikte('boven');
    var W = Math.max(cw, Math.ceil(ox + DW + dikte('rechts') + M)), H = Math.ceil(oy + DH + dikte('onder') + M);
    function X(u) { return ox + u * DW; }
    function Y(v) { return oy + v * DH; }
    var e = svgA('svg', { class: 'kz-tek', width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': 'Tekening van ' + k.merk + ' met de maatvoering' });
    var defs = svgA('defs', {}), pat = svgA('pattern', { id: 'kzr' + nr, width: 5, height: 5, patternUnits: 'userSpaceOnUse' });
    pat.appendChild(svgA('path', { d: 'M0,5 L5,0', stroke: K.zacht, 'stroke-width': 1 }));
    defs.appendChild(pat); e.appendChild(defs);
    var gVorm = svgA('g', {}), gMaat = svgA('g', { 'stroke-linecap': 'butt' }), gVak = svgA('g', {});
    e.appendChild(gVorm); e.appendChild(gMaat); e.appendChild(gVak);
    function lijn(g, x1, y1, x2, y2, a) { var o = { x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1) }; for (var x in a) o[x] = a[x]; g.appendChild(svgA('line', o)); }
    function punten(l) { return l.map(function (p) { return X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' '); }

    // ---- de vorm: glas, diagonalen, aanzet, roosters, TO en TS, omtrek
    gVorm.appendChild(svgA('polygon', { points: punten(poly), fill: K.glas }));
    lijn(gVorm, X(0), Y(vBL), X(1), Y(vTopR), { stroke: K.zacht, 'stroke-width': 1, 'stroke-dasharray': '5 4' });
    lijn(gVorm, X(0), Y(vTopL), X(1), Y(vBR), { stroke: K.zacht, 'stroke-width': 1, 'stroke-dasharray': '5 4' });
    if (boog) lijn(gVorm, X(0), Y(vTopL), X(1), Y(vTopR), { stroke: K.zacht, 'stroke-width': 1, 'stroke-dasharray': '2 3' });
    function eersteGetal(l) { for (var i = 0; i < l.length; i++) { var n = heel(waarde(k, l[i])); if (n !== null) return n; } return null; }
    var lx = eersteGetal(LENGTE.x), ly = eersteGetal(LENGTE.y);
    function klikbaar(g, o) {
      if (!opt.opOnderdeel) return;
      g.setAttribute('class', 'kz-ond klikbaar');
      g.addEventListener('click', function () { opt.opOnderdeel(o); });
    }
    k.onderdelen.filter(function (o) { return o.soort === 'Ventilatierooster'; }).forEach(function (o) {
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
    m.gy.slice(1, -1).forEach(function (g) { var v = vTO(g.f), uu = snijU(cl(v)); staaf(X(uu[0]), Y(v), X(uu[1]), Y(v), g.o); });
    m.gx.slice(1, -1).forEach(function (g) { var vv = snijV(cl(g.f)); staaf(X(g.f), Y(vv[0]), X(g.f), Y(vv[1]), g.o); });
    gVorm.appendChild(svgA('polygon', { points: punten(poly), fill: 'none', stroke: K.lijn, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
    if (k.vorm !== 'veelhoek' && !boog) gVorm.appendChild(svgA('rect', { x: X(0) + 5, y: Y(0) + 5, width: Math.max(1, DW - 10), height: Math.max(1, DH - 10), fill: 'none', stroke: K.lijn, 'stroke-width': 0.8, opacity: 0.55 }));

    // ---- de maatvakken: tikken om in te vullen
    function maatVak(key, cx, cy, rot, kl) {
      var w = waarde(k, key), leeg = !w, act = opt.bewerk === key, nodig = opt.nodig ? !!opt.nodig[key] : true;
      var bw = rot ? BD : BL, bh = rot ? BL : BD;
      var g = svgA('g', { class: 'mvak' + (leeg ? ' leeg' : '') + (act ? ' bewerk' : '') + (opt.opMaat ? ' klikbaar' : ''), 'data-veld': key });
      g.appendChild(svgA('rect', { x: (cx - (rot ? 22 : 24)).toFixed(1), y: (cy - (rot ? 24 : 22)).toFixed(1), width: rot ? 44 : 48, height: rot ? 48 : 44, fill: 'rgba(0,0,0,0)' }));   // tikvlak 44 x 48
      g.appendChild(svgA('rect', { class: 'mvak-r', x: (cx - bw / 2).toFixed(1), y: (cy - bh / 2).toFixed(1), width: bw, height: bh, rx: 4, fill: leeg && nodig ? K.leeg : K.vlak, stroke: kl, 'stroke-width': act ? 2.8 : 1.2, 'stroke-dasharray': leeg && !nodig ? '3 2' : null }));
      var t = svgA('text', { class: 'mvak-t', x: cx.toFixed(1), y: (cy + (rot ? 0 : 0.5)).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': leeg ? 11 : w.length > 4 ? 12.5 : 14, 'font-weight': leeg ? 400 : 700, fill: leeg ? K.leegTekst : kl, transform: rot ? 'rotate(-90 ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')' : null });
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
    function spreid(c, rij, lo, hi) {
      var pos = c.slice(), rijen = {};
      c.forEach(function (x, i) { (rijen[rij[i]] = rijen[rij[i]] || []).push(i); });
      Object.keys(rijen).forEach(function (r) {
        var ix = rijen[r], gap = BL + 6, j;
        for (j = 1; j < ix.length; j++) if (pos[ix[j]] < pos[ix[j - 1]] + gap) pos[ix[j]] = pos[ix[j - 1]] + gap;
        if (ix.length && pos[ix[ix.length - 1]] > hi) pos[ix[ix.length - 1]] = hi;
        for (j = ix.length - 2; j >= 0; j--) if (pos[ix[j]] > pos[ix[j + 1]] - gap) pos[ix[j]] = pos[ix[j + 1]] - gap;
        if (ix.length && pos[ix[0]] < lo) { pos[ix[0]] = lo; for (j = 1; j < ix.length; j++) if (pos[ix[j]] < pos[ix[j - 1]] + gap) pos[ix[j]] = pos[ix[j - 1]] + gap; }
      });
      return pos;
    }
    function maatLaag(z, l, start) {
      var kl = K[l.set], hor = z === 'boven' || z === 'onder', uit = z === 'boven' || z === 'links' ? -1 : 1, d = start + 8;
      // de grenzen: plek op de as (px) en het punt op de vorm waar de hulplijn begint
      var gr = l.gr.map(function (g) {
        if (hor) { var u = g.f, vv = snijV(cl(u)); return { as: X(u), vorm: z === 'boven' ? Y(vv[0]) : Y(vv[1]) }; }
        var v = g.tok === 'O' ? (z === 'links' ? vBL : vBR) : g.tok === 'B' ? (z === 'links' ? vTopL : vTopR) : vTO(g.f), uu = snijU(cl(v));
        return { as: Y(v), vorm: z === 'links' ? X(uu[0]) : X(uu[1]) };
      });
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
      var c = [], rij = [];
      for (var i = 0; i + 1 < gr.length; i++) { c.push((gr[i].as + gr[i + 1].as) / 2); rij.push(l.rijen > 1 ? i % 2 : 0); }
      var volg = c.map(function (x, i) { return i; }).sort(function (a, b) { return c[a] - c[b]; });
      var cs = volg.map(function (i) { return c[i]; }), rs = volg.map(function (i) { return rij[i]; });
      var lo = mn + BL / 2 + 2, hi = mx - BL / 2 - 2;   // de vakken binnen de maatlijn houden (niet over de hulplijnen van de buitenste maat)
      if (lo > hi) { lo = (mn + mx) / 2; hi = lo; }
      var ps = spreid(cs, rs, lo, hi), pos = [];
      volg.forEach(function (i, j) { pos[i] = ps[j]; });
      keys.forEach(function (key, i) {
        var dw = d + 4 + BD / 2 + rij[i] * 30, mid = hor ? (z === 'boven' ? oy - dw : oy + DH + dw) : (z === 'links' ? ox - dw : ox + DW + dw);
        if (Math.abs(pos[i] - c[i]) > 2 || rij[i]) {   // aanwijslijntje van het vak naar zijn maat
          var rand = mid - uit * BD / 2;
          if (hor) lijn(gMaat, pos[i], rand, c[i], ln, { stroke: kl, 'stroke-width': 0.8 }); else lijn(gMaat, rand, pos[i], ln, c[i], { stroke: kl, 'stroke-width': 0.8 });
        }
        if (hor) maatVak(key, pos[i], mid, false, kl); else maatVak(key, mid, pos[i], true, kl);
      });
    }
    ZIJDEN.forEach(function (z) {
      var start = G;
      L[z].forEach(function (l) { maatLaag(z, l, start); start += l.rijen > 1 ? BAND2 : BAND; });
    });
    return e;
  }
  /** De tekening; passen alle ringen niet (beide sets op een smalle telefoon), dan per set een tekening onder elkaar. */
  function tekeningVak(k, opt) {
    var t = kozijnTekening(k, opt);
    if (t) return el('div', { class: 'kz-tek-vak' }, t);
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
    S.setKeuze = t === 'bi' || t === 'bu' || t === 'beide' ? t : smal() ? 'bi' : 'beide';   // [A] telefoon: een set tegelijk; pc: beide
    return S.setKeuze;
  }
  function huidigeSets() { var t = setKeuze(); return t === 'beide' ? ['bi', 'bu'] : [t]; }
  /** De breedte voor de tekening (px), uit de breedte van het scherm en de vaste marges van de pagina. */
  function tekBreedte() {
    var vw = document.documentElement.clientWidth || window.innerWidth;
    if (vw <= 760) return vw - 8;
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
        el('tbody', null, rij('Kleinste breedte', 'kleinsteB'), rij('Kleinste hoogte', 'kleinsteH'), rij('Verschil links - rechts', 'verschilLR', 10), rij('Verschil boven - onder', 'verschilBO', 10))),
      el('div', { class: scheef ? 'let-op' : '' }, 'Verschil diagonalen ', el('b', null, r.diagVerschil === '' ? '–' : getal(r.diagVerschil) + ' mm'), scheef ? ' (scheef?)' : ''),
      r.ketting.map(function (t) { return el('div', { class: 'let-op' }, 'Telt niet op: ' + t); }),
      k.maten.los.length ? el('div', { class: 'los' }, el('b', null, 'Losse maten'), ' (bewaard, tellen niet mee; het onderdeel of vak is er niet meer): ',
        k.maten.los.map(function (s) { var d = dynDef(s); return (d ? d.label : s) + ' ' + waarde(k, s); }).join(' · ')) : null);
  }
  /** De losse maten naast de tekening: breedte en hoogte midden, de diagonalen, de roosters. */
  function chipSleutels(k) {
    var r = [['b_midden', 'B midden'], ['h_midden', 'H midden'], ['diag_1', 'Diag 1 ⟋'], ['diag_2', 'Diag 2 ⟍']];
    k.onderdelen.filter(function (o) { return o.soort === 'Ventilatierooster'; }).forEach(function (o, i, l) {
      var n = l.length > 1 ? ' ' + (i + 1) : '';
      r.push(['o.' + o.id + '.h', 'Rooster' + n + ' hoogte'], ['o.' + o.id + '.b', 'Rooster' + n + ' breedte']);
    });
    return r;
  }
  function maatChips(k, nodig, opMaat, bewerk) {
    return el('div', { class: 'mchips' }, chipSleutels(k).map(function (c) {
      var w = waarde(k, c[0]);
      return el('button', {
        type: 'button', class: 'mchip' + (w ? '' : nodig[c[0]] ? ' leeg' : ' leeg vrij') + (bewerk === c[0] ? ' bewerk' : ''), 'data-veld': c[0],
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
    if (u.set) paneel.kop.appendChild(el('span', { class: 'mp-set ' + u.set }, SETNAAM[u.set]));
    paneel.kop.appendChild(el('span', { class: 'mp-wat' }, u.tekst));
    paneel.inp.value = waarde(k, key);
    paneel.fout.classList.add('verborgen');
    var leeg = maatVolgorde(k, huidigeSets()).filter(function (s) { return !waarde(k, s); }).length;
    paneel.teller.textContent = leeg ? leeg + (leeg === 1 ? ' maat leeg' : ' maten leeg') : 'alles ingevuld';
    paneel.el.className = 'maat-paneel ' + (u.set || 'los');
  }
  function live() {   // het getal staat meteen in de tekening
    if (!S.bewerk || !paneel) return;
    var x = paneel.inp.value.replace(/[\s.]/g, '');
    [].forEach.call(document.querySelectorAll('[data-veld="' + S.bewerk.key + '"]'), function (g) {
      var t = g.querySelector('.mvak-t, .w'), r = g.querySelector('.mvak-r');
      if (t) t.textContent = x || 'mm';
      if (t && r && x) { t.setAttribute('font-size', x.length > 4 ? 12.5 : 14); t.setAttribute('font-weight', 700); t.setAttribute('fill', r.getAttribute('stroke')); }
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
    var vg = maatVolgorde(k, huidigeSets()), i = vg.indexOf(S.bewerk.key), n = vg.length, j;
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
  function kozijnScherm(kid) {
    var z = zicht(), p = z.project;
    var k = z.kozijnen.filter(function (x) { return x.id === kid; })[0];
    if (!k) return [kop(p.werknummer, '', '#/p/' + p.id), el('div', { class: 'inhoud' }, el('div', { class: 'fout-tekst' }, 'Dit kozijn bestaat niet (meer). Misschien is het op kantoor verwijderd.'))];
    var t = z.tekeningen.filter(function (x) { return x.id === k.tekening; })[0];
    var opT = z.kozijnen.filter(function (x) { return x.tekening === k.tekening; });
    var idx = opT.indexOf(k), vorige = opT[idx - 1], volgende = opT[idx + 1];
    var nodig = nodigVan(k);
    var stVak = el('span', null, st(k.status));
    var nodigVak = el('div', { class: 'nodig-lijst' });
    function werkBij() {
      var z2 = zicht(), k2 = z2.kozijnen.filter(function (x) { return x.id === kid; })[0];
      if (!k2) return;
      stVak.textContent = ''; stVak.appendChild(st(k2.status));
      nodigVak.textContent = k2.ontbreekt.length ? 'Nog nodig voor compleet: ' + k2.ontbreekt.join(', ') : 'Alles uit de lijst voor compleet is ingevuld.';
    }
    function basisVan(veld) { return basisVeld(kid, veld); }
    function getalVeld(v) {
      var w = waarde(k, v.sleutel), info = k.velden[v.sleutel];
      var inp = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', enterkeyhint: 'next', autocomplete: 'off', value: w, 'aria-label': v.label, 'data-veld': v.sleutel });
      var wie = el('div', { class: 'wie' }, veldWie(info));
      var vak = el('div', { class: 'maat' + (nodig[v.sleutel] ? ' nodig' : '') + (w ? '' : ' leeg') + (info && info.lokaal ? ' lokaal' : '') },
        el('label', null, v.label), el('div', { class: 'invoer' }, inp, el('span', { class: 'eenheid' }, 'mm')), wie);
      inp.addEventListener('change', function () {
        var x = inp.value.replace(/[\s.]/g, '');
        if (x !== '' && (!/^\d+$/.test(x) || +x < 1 || +x > 20000)) { vak.classList.add('fout'); toast(v.label + ': alleen een heel getal in mm (1 tot 20.000).', 'fout'); return; }
        vak.classList.remove('fout');
        if (x !== '') x = String(+x);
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
    velden().forEach(function (v) { if (groepen.indexOf(v.groep) < 0 && v.groep !== 'Binnen sponning' && v.groep !== 'Buiten sponning') groepen.push(v.groep); });
    var blokken = groepen.map(function (g) {
      var vs = velden().filter(function (v) { return v.groep === g && geldt(k, v); });
      return el('div', { class: 'blok' }, el('h2', null, g), el('div', { class: 'maten' }, vs.map(function (v) { return v.soort === 'keuze' ? keuzeVeld(v) : getalVeld(v); })));
    });

    // de tekening met de maatvoering
    var keuze = setKeuze(), sets = huidigeSets(), bewerk = S.bewerk && S.bewerk.kid === kid ? S.bewerk.key : null;
    function opMaat(key) { openMaat(kid, key); }
    var schakel = el('div', { class: 'set-keuze', role: 'group', 'aria-label': 'Welke maten tonen' }, [['bi', 'Binnen sponning', 'Binnen'], ['bu', 'Buiten sponning', 'Buiten'], ['beide', 'Beide', 'Beide']].map(function (x) {
      return el('button', {
        type: 'button', class: (keuze === x[0] ? 'aan ' : '') + x[0], 'aria-pressed': keuze === x[0] ? 'true' : 'false',
        onclick: function () { S.setKeuze = x[0]; try { localStorage.setItem(SETKEUZE, x[0]); } catch (e) { } if (paneel) vulPaneel(); render(true); }
      }, el('i'), el('span', { class: 'lang' }, x[1]), el('span', { class: 'kort' }, x[2]));
    }));
    var r = kader(k.pts), vh = (r[3] - r[1]) / ((r[2] - r[0]) || 1);
    var tek = tekeningVak(k, { sets: sets, breedte: tekBreedte(), nodig: nodig, opMaat: opMaat, bewerk: bewerk, opOnderdeel: function (o) { onderdeelDialoog(k, o.soort, o); } });
    var tekBlok = el('div', { class: 'blok tek-blok' },
      el('div', { class: 'tek-kop' }, el('h2', null, 'Maatvoering', el('span', { class: 'zacht' }, 'in mm')), schakel),
      el('div', { class: 'tek-raster' },
        el('div', { class: 'tek-links' }, tek),
        el('div', { class: 'tek-rechts' },
          maatChips(k, nodig, opMaat, bewerk),
          el('p', { class: 'zacht klein tek-uitleg' }, 'Tik op een maat om hem in te vullen; Volgende gaat rondom naar de volgende lege maat. Geel = nog nodig. Tik op een TS of TO om hem te verplaatsen. Vorm en verhouding uit de tekening (b : h = 1 : ' + vh.toLocaleString('nl-NL', { maximumFractionDigits: 2 }) + '), geen maat.'),
          nodigVak, controleVak(k))));
    werkBij();

    // onderdelen
    var ond = el('div', { class: 'blok' }, el('h2', null, 'Onderdelen', el('span', { class: 'zacht' }, 'staan meteen in de tekening')),
      el('div', { class: 'ondlijst' }, k.onderdelen.map(function (o) {
        return el('div', { class: 'ond' + (o.lokaal ? ' lokaal' : '') }, el('span', { class: 'soort' }, o.soort),
          el('span', { class: 'tekst' }, (o.soort === 'Ronding/boog' ? 'boog bovenin' : o.positie ? getal(o.positie) + ' mm' + (o.vanaf ? ' vanaf ' + o.vanaf : '') : 'geen positie (op het midden)') + (o.opm ? ' · ' + o.opm : '')),
          el('button', { class: 'knop klein', type: 'button', onclick: function () { onderdeelDialoog(k, o.soort, o); } }, 'Wijzig'),
          el('button', {
            class: 'knop klein gevaar', type: 'button', 'aria-label': 'Weghalen', onclick: function () {
              bevestig('Onderdeel weghalen', o.soort + ' weghalen? Ingevulde maten van dit onderdeel blijven bewaard, maar tellen niet meer mee.', 'Weghalen').then(function (ja) {
                if (!ja) return;
                var so = serverOnderdeel(kid, o.id);
                if (!so) { S.wachtrij = S.wachtrij.filter(function (x) { return !(x.kozijn === kid && x.oid === o.id && !x.onderweg); }); bewaarWachtrij(); }
                else zetInWachtrij({ soort: 'onderdeelweg', kozijn: kid, oid: o.id, basis: so.n });
                render(true);
              });
            }
          }, '×'));
      })),
      el('div', { class: 'knoppenrij' }, (S.stand.onderdeelSoorten || []).map(function (s) {
        return el('button', { class: 'knop', type: 'button', onclick: function () { onderdeelDialoog(k, s, null); } }, '+ ' + s);
      })));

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
      el('div', { class: 'knoppenrij' },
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

    var links = el('div', null, ond, blokken.slice(0, 2));
    var rechts = el('div', null, blokken.slice(2), fotos, opm);
    return [kop('Kozijn ' + k.merk, p.werknummer + (t ? ' · ' + t.naam : ''), t ? '#/p/' + p.id + '/t/' + t.id : '#/p/' + p.id),
      el('div', { class: 'inhoud' },
        el('div', { class: 'kruimel' }, el('a', { href: '#/' }, 'Projecten'), ' / ', el('a', { href: '#/p/' + p.id }, p.werknummer), t ? [' / ', el('a', { href: '#/p/' + p.id + '/t/' + t.id }, t.naam)] : null),
        el('div', { class: 'kz-kop' }, el('span', { class: 'merk' }, k.merk), stVak,
          isKantoor() ? el('button', { class: 'knop klein', type: 'button', onclick: function () { afdrukken([k], z); } }, 'Afdrukken') : null),
        tekBlok,
        el('div', { class: 'kz-raster' }, links, rechts),
        el('div', { class: 'kz-nav' },
          vorige ? el('button', { class: 'knop', type: 'button', onclick: function () { ga('#/p/' + p.id + '/k/' + vorige.id); } }, '← ' + vorige.merk) : el('span'),
          volgende ? el('button', { class: 'knop hoofd', type: 'button', onclick: function () { ga('#/p/' + p.id + '/k/' + volgende.id); } }, volgende.merk + ' →') : el('span')))];
  }
  function serverOnderdeel(kid, oid) { var k = serverKozijn(kid); return k ? k.onderdelen.filter(function (o) { return o.id === oid; })[0] : null; }
  function onderdeelDialoog(k, soort, o) {
    var pos = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', value: o ? o.positie : '', 'aria-label': 'Positie in mm' });
    var vanaf = o ? o.vanaf : (soort === 'TS' ? 'links' : 'onder');
    var kz = el('div', { class: 'keuzes' });
    function vul() {
      kz.textContent = '';
      (S.stand.vanaf || []).forEach(function (v) { kz.appendChild(el('button', { type: 'button', class: v === vanaf ? 'aan' : '', onclick: function () { vanaf = v; vul(); } }, v)); });
    }
    vul();
    var opm = el('input', { type: 'text', maxlength: 300, value: o ? o.opm : '', placeholder: soort === 'Ventilatierooster' ? 'bv. wit, zelfregelend' : soort === 'Ronding/boog' ? 'bv. segmentboog' : '' });
    var isBoog = soort === 'Ronding/boog';
    var uitleg = soort === 'TS' ? 'Positie: hart van de tussenstijl (mm)' : soort === 'TO' ? 'Positie: hart van de tussendorpel (mm)' : 'Positie: onderkant van het rooster (mm)';
    dialoog((o ? 'Wijzig ' : 'Nieuw: ') + soort, [
      isBoog ? el('p', { class: 'zacht' }, 'De boog komt bovenin de tekening. De pijlhoogte (van de aanzet tot de top) vul je in de tekening in, rechts naast de boog.') : null,
      isBoog ? null : el('label', { class: 'veld' }, el('span', null, uitleg), pos),
      isBoog ? null : el('div', null, el('div', { class: 'zacht klein' }, 'Gemeten vanaf'), kz),
      isBoog ? null : el('p', { class: 'zacht klein' }, 'Zonder positie staat hij op het midden (of gelijk verdeeld) in de tekening.' + (soort === 'Ventilatierooster' ? ' Hoogte en breedte van het rooster vul je naast de tekening in.' : '')),
      el('label', { class: 'veld' }, el('span', null, 'Opmerking'), opm)],
      [{ tekst: 'Annuleren', waarde: null }, {
        tekst: 'Opslaan', klasse: 'hoofd', actie: function () {
          var x = isBoog ? '' : pos.value.replace(/[\s.]/g, '');
          if (isBoog) vanaf = '';
          if (x !== '' && (!/^\d+$/.test(x) || +x < 1 || +x > 20000)) throw new Error('Positie: alleen een heel getal in mm.');
          var so = o ? serverOnderdeel(k.id, o.id) : null;
          zetInWachtrij({ soort: 'onderdeel', kozijn: k.id, oid: o ? o.id : nieuwId(), onderdeel: soort, positie: x === '' ? '' : String(+x), vanaf: vanaf, opm: opm.value.trim(), basis: so ? so.n : 0 });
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
    var notitie = el('input', { type: 'text', maxlength: 300, placeholder: 'notitie (mag leeg)' });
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
            el('h3', null, 'Onderdelen'), el('p', null, k.onderdelen.length ? k.onderdelen.map(function (o) { return o.soort + (o.positie ? ' ' + o.positie + ' mm' + (o.vanaf ? ' vanaf ' + o.vanaf : '') : '') + (o.opm ? ' (' + o.opm + ')' : ''); }).join('; ') : 'geen'),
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
      }, 'Vastzetten') : null),
      el('div', { class: 'knoppenrij' },
        el('button', { class: 'knop', type: 'button', onclick: voorbeeldLaden, disabled: heeftVoorbeeld() }, 'Voorbeeldproject laden'),
        el('button', { class: 'knop gevaar', type: 'button', onclick: allesWissen }, 'Alles wissen (terug naar leeg)'))));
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
    blokken.push(el('div', { class: 'blok' }, el('h2', null, 'Wanneer is een kozijn compleet (groen)?'),
      el('p', { class: 'zacht' }, kan ? 'Vink de velden aan die ingevuld moeten zijn. Niets ingevuld = rood, deels = oranje. Een groep (vet) telt alle maten van de tekening van die soort: de hoofdmaten boven, onder, links en rechts, de kettingmaten per vak bij een TS of TO, en de pijlhoogte van een boog. Deze keuze gaat mee in het projectbestand: de bouw neemt hem over bij het inlezen.'
        : 'Dit kiest kantoor. Het komt mee met het projectbestand van kantoor en wordt bij het inlezen overgenomen.'), vinkjes,
      kan ? [el('h3', { style: 'margin-top:16px' }, 'Herkenning in DXF: kozijnmaten (mm)'),
        el('div', { class: 'vier' }, el('label', { class: 'veld' }, el('span', null, 'kleinste breedte'), hk[0]), el('label', { class: 'veld' }, el('span', null, 'grootste breedte'), hk[1]),
          el('label', { class: 'veld' }, el('span', null, 'kleinste hoogte'), hk[2]), el('label', { class: 'veld' }, el('span', null, 'grootste hoogte'), hk[3])),
        el('div', { class: 'ruimte' }),
        el('button', {
          class: 'knop hoofd', type: 'button', onclick: function () {
            var lijst = [].slice.call(vinkjes.querySelectorAll('input:checked')).map(function (i) { return i.getAttribute('data-s'); });
            doe('/api/k/instellingen', { compleet: lijst, herkenning: { minB: hk[0].value, maxB: hk[1].value, minH: hk[2].value, maxH: hk[3].value } }, 'Opgeslagen.')
              .then(laadStand).then(function () { if (S.projId) return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
          }
        }, 'Opslaan')] : null));
    return [kop('Instellingen', '', '#/'), el('div', { class: 'inhoud' },
      el('h1', null, 'Instellingen'), el('div', { class: 'ruimte' }), blokken,
      el('div', { class: 'zacht klein' }, 'Inmeten ' + VERSIE + ' · toestel ' + S.stand.toestel.id))];
  }
  function allesWissen() {
    var n = (S.stand.projecten || []).length;
    bevestig('Alles wissen', 'Alle ' + n + (n === 1 ? ' project' : ' projecten') + ' met de tekeningen, maten en foto\'s van dit toestel wissen? Wat je nog niet gedeeld hebt, is daarna weg. Dit kan niet ongedaan worden.', 'Alles wissen').then(function (ja) {
      if (!ja) return;
      Lokaal.wisAlles().then(function () { S.wachtrij = []; S.conflicten = []; return bewaarWachtrij(); }).then(laadStand)
        .then(function () { S.projId = null; S.proj = null; toast('Alles gewist. De app is leeg.', 'ok'); ga('#/'); }, function (e) { toast(e.message, 'fout'); });
    });
  }

  // ------------------------------------------------------------------ start
  function start() {
    if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') { try { navigator.serviceWorker.register('sw.js').catch(function () { }); } catch (e) { } }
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
  // een vorm opnieuw tekenen: het volgende getekende vlak wordt de vorm van het gekozen kozijn in plaats van een nieuw kozijn
  var maakNieuw = maakKozijn;
  maakKozijn = function (t, vorm, pts) {
    if (S.vormVoor) {
      var id = S.vormVoor; S.vormVoor = null; S.modus = 'kiezen';
      doe('/api/k/vorm', { id: id, vorm: vorm, pts: pts }, 'Vorm aangepast.').then(function () { S.gekozen = id; return laadProject(S.projId); }).then(function () { render(true); }, function (e) { toast(e.message, 'fout'); });
      return;
    }
    maakNieuw(t, vorm, pts);
  };
  // een andere schermbreedte (draaien, venster groter): de tekening opnieuw (niet bij een toetsenbord dat opent: dan verandert alleen de hoogte)
  var laatsteBreedte = document.documentElement.clientWidth, breedteWekker = null;
  window.addEventListener('resize', function () {
    var b = document.documentElement.clientWidth;
    if (b === laatsteBreedte) return;
    laatsteBreedte = b;
    clearTimeout(breedteWekker);
    breedteWekker = setTimeout(function () {
      var a = document.activeElement;
      if (S.dialoog || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !(paneel && a === paneel.inp))) return;
      if (S.route && (S.route.naam === 'kozijn' || S.route.naam === 'overzicht')) render(true);
    }, 250);
  });
  window.__inmeten = { S: S, synchroniseer: synchroniseer, zicht: zicht, matenVan: matenVan, openMaat: openMaat, inlezen: inlezen, delen: delen };
  start();
})();
