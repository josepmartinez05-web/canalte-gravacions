/* ============================================================================
   CanalTE Gravacions → fulla de planificació
   Escriu a la pestanya "Planning Gravacions", al costat de cada gravació:
     columna J  «ANAT?»        ✅ Sí / ❌ No, qui ho ha marcat i quan (des de l'app)
     columna K  «CAM CANVIADA» la CAM que s'ha posat a l'app, si algú l'ha canviat
     columna L  (amagada) el color de la cel·la REPOR, perquè l'app el mostri igual
     columna M  (amagada) «x» si la gravació està ratllada a la fulla (vol dir que no es fa)
   S'actualitza sol cada 10 minuts. També: menú «CanalTE → Actualitzar ara».
   A més, fa de «rellotge» dels avisos al mòbil: a les 8 i 1 hora abans de cada gravació
   demana a GitHub que els enviï (cal posar-hi una vegada el token: menú «CanalTE → Configurar els avisos»).
   INSTAL·LAR: Extensions → Apps Script → enganxa aquest fitxer → Desa → tria la funció
   «activar» → Executa → accepta els permisos. Fet.
   ============================================================================ */

var CANALTE = {
  projecte: 'laproductora-9f0bf',
  apiKey: 'AIzaSyCZsL4QrmbPJpvencD03usxJX6qlV1YFnc',
  pestanya: 'Planning Gravacions',
  colAnat: 10, // J
  colCam: 11, // K
  colColor: 12, // L (amagada)
  colRatllat: 13, // M (amagada): «x» si la gravació està ratllada (no es fa)
  minuts: 10,
  repo: 'josepmartinez05-web/canalte-gravacions',
  horaAvis: 8,
  gidReportatges: 1801376764, // pestanya «Control Reportatges i Especials»
};

// Menú a la fulla
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('CanalTE')
    .addItem('Actualitzar ara les columnes ANAT? i CAM', 'actualitzar')
    .addItem('Activar l’actualització automàtica', 'activar')
    .addItem('Aturar l’actualització automàtica', 'aturar')
    .addSeparator()
    .addItem('Configurar els avisos al mòbil (token de GitHub)', 'configurarAvisos')
    .addToUi();
}

// Executa-la una vegada: crea l'actualització automàtica cada 10 minuts
function activar() {
  aturar();
  ScriptApp.newTrigger('actualitzar').timeBased().everyMinutes(CANALTE.minuts).create();
  actualitzar();
  try {
    SpreadsheetApp.getActive().toast('Fet: les columnes J i K s’actualitzaran soles cada ' + CANALTE.minuts + ' minuts.', 'CanalTE Gravacions', 8);
  } catch (e) {}
}
function aturar() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['actualitzar', 'enEditar', 'revisioRapida'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
}

// ---------- Rellotge dels avisos al mòbil ----------
// GitHub no és puntual amb els seus horaris; aquest script sí. Quan toca, li demana que enviï l'avís.
function configurarAvisos() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Avisos al mòbil', 'Enganxa el token de GitHub (comença per github_pat_…).\nDeixa-ho buit i prem D’acord per treure’l.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var token = r.getResponseText().trim();
  var props = PropertiesService.getScriptProperties();
  if (!token) {
    props.deleteProperty('GITHUB_TOKEN');
    return ui.alert('Token tret. L’script ja no llançarà els avisos.');
  }
  // comprovar que funciona
  var c = UrlFetchApp.fetch('https://api.github.com/repos/' + CANALTE.repo + '/actions/workflows', {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
    muteHttpExceptions: true,
  });
  if (c.getResponseCode() !== 200) return ui.alert('Aquest token no funciona (GitHub respon ' + c.getResponseCode() + '). Revisa que tingui permís «Actions: Read and write» al repositori canalte-gravacions.');
  props.setProperty('GITHUB_TOKEN', token);
  ui.alert('Fet! A partir d’ara l’avís de les 8 i el d’1 hora abans sortiran puntuals.');
}

function llancar_(workflow, inputs) {
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) return false;
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + CANALTE.repo + '/actions/workflows/' + workflow + '/dispatches', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'main', inputs: inputs || {} }),
    muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 204) console.log('GitHub (' + workflow + '): ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  return r.getResponseCode() === 204;
}

// ---------- Avís immediat quan s'apunta alguna cosa a la fulla ----------
// Quan algú escriu a la fulla, d'aquí a 2 minuts (el temps d'acabar d'omplir la fila) es mira si hi ha
// alguna gravació que comenci aviat i s'avisa de seguida a qui la té.
function assegurarAvisImmediat_() {
  var hi = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'enEditar';
  });
  if (!hi) ScriptApp.newTrigger('enEditar').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
}
function enEditar(e) {
  try {
    var full = e && e.range && e.range.getSheet();
    if (full && full.getName() !== CANALTE.pestanya && full.getSheetId() !== CANALTE.gidReportatges) return;
  } catch (err) {}
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('GITHUB_TOKEN')) return;
  var ara = Date.now();
  if (+(props.getProperty('REVISIO') || 0) > ara) return; // ja n'hi ha una de programada
  props.setProperty('REVISIO', String(ara + 2 * 60 * 1000));
  ScriptApp.newTrigger('revisioRapida').timeBased().after(2 * 60 * 1000).create();
}
function revisioRapida() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'revisioRapida') ScriptApp.deleteTrigger(t);
  });
  PropertiesService.getScriptProperties().deleteProperty('REVISIO');
  var ss = SpreadsheetApp.getActive();
  var full = ss.getSheetByName(CANALTE.pestanya);
  var files = full.getRange(1, 1, full.getLastRow(), 13).getDisplayValues();
  rellotgeAvisos_(Dades.llegirFulla(files).gravacions);
}

function rellotgeAvisos_(gravacions) {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('GITHUB_TOKEN')) return;
  var ara = new Date();
  var dia = Utilities.formatDate(ara, 'Europe/Madrid', 'yyyy-MM-dd');
  var hm = Utilities.formatDate(ara, 'Europe/Madrid', 'HH:mm').split(':');
  var minuts = +hm[0] * 60 + +hm[1];
  // Avís del matí: una vegada al dia, de 8:00 a 9:30
  if (minuts >= CANALTE.horaAvis * 60 && minuts <= CANALTE.horaAvis * 60 + 90 && props.getProperty('MATI') !== dia) {
    if (llancar_('avisos.yml', { mode: 'programat' })) props.setProperty('MATI', dia);
  }
  // Reportatges: si ha canviat qui edita algun reportatge, que GitHub avisi les persones noves
  try {
    var fr = SpreadsheetApp.getActive().getSheets().filter(function (f) {
      return f.getSheetId() === CANALTE.gidReportatges;
    })[0];
    if (fr && fr.getLastRow() > 0) {
      var v = fr.getRange(1, 1, fr.getLastRow(), 12).getDisplayValues();
      // Reportatges per fer amb algú assignat: s'envien directament a GitHub (així no depèn d'una còpia antiga de la fulla)
      var perFer = Dades.llegirReportatges(v)
        .filter(function (r) { return r.estat !== 'fet' && r.edita; })
        .map(function (r) {
          return { id: r.id, nom: r.nom.slice(0, 150), tipus: r.tipus.slice(0, 60), durada: r.durada.slice(0, 30), notes: r.notes.slice(0, 120), edita: r.edita.slice(0, 60) };
        });
      var json = JSON.stringify(perFer);
      if (json.length > 40000) json = JSON.stringify(perFer.map(function (r) { return { id: r.id, nom: r.nom.slice(0, 80), tipus: r.tipus, edita: r.edita }; }));
      var firma = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, json, Utilities.Charset.UTF_8));
      if (firma !== props.getProperty('REPOR_SIG') && llancar_('avis-reportatges.yml', { dades: json })) props.setProperty('REPOR_SIG', firma);
    }
  } catch (err) {
    console.log('Reportatges: ' + err);
  }
  // Avís 1 hora abans: només si hi ha alguna gravació d'aquí a 0–72 minuts
  var properes = gravacions.filter(function (g) {
    if (g.data !== dia || g.nota || g.cancellat || !g.grava) return false;
    var h = Dades.horaInici(g.hora);
    return h != null && h - minuts > 0 && h - minuts <= 72;
  });
  if (properes.length) llancar_('avis-hora.yml');
}

function clauDeFulla_(id) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'canalte-gravacions:' + id, Utilities.Charset.UTF_8);
  return bytes
    .map(function (b) {
      return ('0' + (b & 0xff).toString(16)).slice(-2);
    })
    .join('')
    .slice(0, 32);
}

// Llegeix una col·lecció de la base compartida: { id: camps }
function llegirColleccio_(clau, nom) {
  var base = 'https://firestore.googleapis.com/v1/projects/' + CANALTE.projecte + '/databases/(default)/documents/canalte/' + clau + '/' + nom;
  var out = {};
  var pagina = '';
  do {
    var r = UrlFetchApp.fetch(base + '?key=' + CANALTE.apiKey + '&pageSize=300' + (pagina ? '&pageToken=' + encodeURIComponent(pagina) : ''), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('Base compartida (' + nom + '): ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
    var j = JSON.parse(r.getContentText());
    (j.documents || []).forEach(function (d) {
      var f = d.fields || {};
      var v = {};
      Object.keys(f).forEach(function (k) {
        v[k] = f[k].stringValue != null ? f[k].stringValue : f[k].timestampValue || '';
      });
      out[d.name.split('/').pop()] = v;
    });
    pagina = j.nextPageToken || '';
  } while (pagina);
  return out;
}

// Text que ve de l'app: mai com a fórmula (un text que comenci per = + - @ la fulla l'executaria)
function text_(t) {
  t = String(t == null ? '' : t).replace(/[\r\n]+/g, ' ').slice(0, 250);
  return /^[=+\-@\t]/.test(t) ? "'" + t : t;
}

function quan_(ts) {
  if (!ts) return '';
  return Utilities.formatDate(new Date(ts), 'Europe/Madrid', 'd/M HH:mm');
}

// ---------- Sincronització immediata ----------
// Si l'script es publica com a «Aplicació web», l'app el crida cada vegada que algú marca o canvia una CAM
// i les columnes J i K s'actualitzen en uns segons. (No rep cap dada: només torna a copiar de la base.)
function doGet() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return ContentService.createTextOutput('ocupat');
  try {
    actualitzar();
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput('ok');
}
function urlServei_() {
  try {
    var u = ScriptApp.getService().getUrl() || '';
    return /^https:\/\/script\.google\.com\/.*\/exec$/.test(u) ? u : '';
  } catch (e) {
    return '';
  }
}

function actualitzar() {
  var ss = SpreadsheetApp.getActive();
  var full = ss.getSheetByName(CANALTE.pestanya) || ss.getSheets().filter(function (s) { return s.getSheetId() === 0; })[0];
  var files = full.getRange(1, 1, full.getLastRow(), 9).getDisplayValues();
  var gravacions = Dades.llegirFulla(files).gravacions;

  var clau = clauDeFulla_(ss.getId());
  var marques = llegirColleccio_(clau, 'marques');
  var canvis = llegirColleccio_(clau, 'canvis');

  // Columnes noves si la fulla no en té prou
  if (full.getMaxColumns() < CANALTE.colRatllat) full.insertColumnsAfter(full.getMaxColumns(), CANALTE.colRatllat - full.getMaxColumns());
  var colors = full.getRange(1, 2, files.length, 1).getBackgrounds();
  // Text ratllat (columna D, el nom; si està buida, qualsevol de A–H)
  var linies = full.getRange(1, 1, files.length, 8).getFontLines();
  var ratllat = function (fila) {
    var l = linies[fila];
    if (String(files[fila][3]).trim()) return l[3] === 'line-through';
    for (var c = 0; c < 8; c++) if (String(files[fila][c]).trim() && l[c] === 'line-through') return true;
    return false;
  };

  var n = files.length;
  var url = urlServei_();
  var nou = [];
  for (var i = 0; i < n; i++) nou.push(['', '', '', '']);
  // Títols (a la fila de QUI / REPOR / HORA…)
  for (var t = 0; t < Math.min(n, 10); t++) {
    if (/^qui$/i.test(String(files[t][0]).trim())) {
      nou[t] = ['ANAT? (app)', 'CAM CANVIADA (app)', 'color REPOR (app)', 'ratllat (app)'];
      break;
    }
  }
  // L1 (amagada): l'adreça del servei, perquè l'app la trobi en llegir la fulla
  nou[0][2] = url;
  gravacions.forEach(function (g) {
    var m = marques[g.id];
    var c = canvis[g.id];
    var fila = g.fila - 1;
    if (m) nou[fila][0] = text_((m.estat === 'anat' ? '✅ Sí' : '❌ No') + ' – ' + (m.nom || '?') + ' ' + quan_(m.quan));
    if (c) nou[fila][1] = text_(c.material + ' – ' + (c.nom || '?') + ' ' + quan_(c.quan));
    var color = String(colors[fila][0] || '').toLowerCase();
    if (g.tipus && /^#[0-9a-f]{6}$/.test(color) && color !== '#ffffff') nou[fila][2] = color;
    if (ratllat(fila)) {
      nou[fila][3] = 'x';
      g.cancellat = true; // que no s'enviïn avisos d'aquesta gravació
    }
  });

  // Només escriure si ha canviat alguna cosa (no omplir l'historial de versions)
  var rang = full.getRange(1, CANALTE.colAnat, n, 4);
  var ara = rang.getDisplayValues();
  var diferent = false;
  for (var k = 0; k < n && !diferent; k++) if (ara[k][0] !== nou[k][0] || ara[k][1] !== nou[k][1] || ara[k][2] !== nou[k][2] || ara[k][3] !== nou[k][3]) diferent = true;
  if (diferent) rang.setValues(nou);
  if (!full.isColumnHiddenByUser(CANALTE.colColor)) full.hideColumns(CANALTE.colColor);
  if (!full.isColumnHiddenByUser(CANALTE.colRatllat)) full.hideColumns(CANALTE.colRatllat);
  try {
    assegurarAvisImmediat_();
    rellotgeAvisos_(gravacions);
  } catch (e) {
    console.log('Avisos: ' + e);
  }
  console.log(gravacions.length + ' gravacions · ' + Object.keys(marques).length + ' marques · ' + Object.keys(canvis).length + ' CAM canviades · ' + (diferent ? 'actualitzat' : 'sense canvis'));
}


// ---- Lector de la fulla (el mateix que l'app: src/dades.js) ----
/* Lectura de la fulla de planificació (pestanya "Planning Gravacions").
   Funciona igual al navegador (app i mòbil) i a Node (avís del matí a GitHub Actions).

   Columnes de la fulla:
     A QUI (qui ho ha apuntat) · B REPOR (tipus de reportatge) · C HORA · D NOM TEMA
     E POBLE (lloc) · F GRAVA (qui grava) · G CAM (material) · H OBSERVACIONS · I data
   Les files de capçalera de cada dia porten a la columna A: "dijous 3 de desembre del 2026 ▶ notes del dia" */
(function (arrel, fabrica) {
  const m = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = m;
  else arrel.Dades = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MESOS = {
    gener: 1, febrer: 2, 'març': 3, marc: 3, abril: 4, maig: 5, juny: 6, juliol: 7, agost: 8,
    setembre: 9, octubre: 10, novembre: 11, desembre: 12,
    enero: 1, febrero: 2, marzo: 3, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, noviembre: 11, diciembre: 12,
  };
  const NOMS_MES = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
  const NOMS_MES_DE = ['de gener', 'de febrer', 'de març', "d'abril", 'de maig', 'de juny', 'de juliol', "d'agost", 'de setembre', "d'octubre", 'de novembre', 'de desembre'];
  const NOMS_DIA = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
  const pad = (n) => String(n).padStart(2, '0');

  // ID de la fulla a partir d'un enllaç de Google Sheets (o d'un enllaç d'invitació #fulla=ID)
  function idFulla(text) {
    const t = String(text || '').trim();
    let m = t.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/) || t.match(/[#&?]fulla=([a-zA-Z0-9_-]{20,})/);
    if (m) return m[1];
    return /^[a-zA-Z0-9_-]{20,}$/.test(t) ? t : null;
  }
  const urlCSV = (id, gid) => `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid || 0}`;

  // "dijous 20 d'agost del 2026" -> "2026-08-20"
  function dataDe(v) {
    const m = String(v || '')
      .toLowerCase()
      .match(/(\d{1,2})\s+(?:de\s+|d['’`´]\s*)([a-zçàéèíïòóúü·]+)\s+(?:del?|de\s+l['’])\s*(\d{4})/);
    if (!m || !MESOS[m[2]]) return null;
    return `${m[3]}-${pad(MESOS[m[2]])}-${pad(+m[1])}`;
  }

  // CSV (RFC 4180) -> files de cel·les
  function llegirCSV(text) {
    const files = [];
    let fila = [];
    let cel = '';
    let cometes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (cometes) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            cel += '"';
            i++;
          } else cometes = false;
        } else cel += c;
      } else if (c === '"') cometes = true;
      else if (c === ',') {
        fila.push(cel);
        cel = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        fila.push(cel);
        files.push(fila);
        fila = [];
        cel = '';
      } else cel += c;
    }
    if (cel !== '' || fila.length) {
      fila.push(cel);
      files.push(fila);
    }
    return files;
  }

  const net = (s) => String(s || '').replace(/\r/g, '').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  // Per comparar noms: minúscules, sense accents ni signes
  const normal = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // Files del CSV -> { gravacions: [...], dies: { 'AAAA-MM-DD': 'notes del dia' } }
  function llegirFulla(files) {
    const gravacions = [];
    const dies = {};
    const vistos = new Map();
    let dataActual = null;
    let ordre = 0;
    for (let numFila = 0; numFila < files.length; numFila++) {
      const f = files[numFila];
      const c = (n) => net(f[n]);
      const a = c(0);
      const capcalera = /▶/.test(a) || (/^\s*(dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge)\b/i.test(a) && dataDe(a));
      if (capcalera && dataDe(a)) {
        dataActual = dataDe(a);
        const nota = net(a.split('▶').slice(1).join('▶'));
        if (nota) dies[dataActual] = nota;
        continue;
      }
      if (!dataActual) continue; // capçalera de la fulla
      const data = dataDe(c(8)) || dataActual;
      const g = {
        data,
        apuntat: a,
        tipus: c(1),
        hora: c(2),
        nom: c(3),
        lloc: c(4),
        grava: c(5),
        material: c(6),
        observacions: c(7),
        color: /^#[0-9a-f]{6}$/i.test(c(11)) ? c(11).toLowerCase() : '', // color de la cel·la REPOR (columna L, l'escriu l'script de la fulla)
      };
      if (!g.hora && !g.nom && !g.lloc && !g.grava && !g.material && !g.observacions) continue;
      if (/^qui$/i.test(a) && /^repor/i.test(g.tipus)) continue; // fila de títols repetida
      g.nota = !g.hora && !g.lloc && !g.grava && !g.tipus; // text apuntat al dia, no és una gravació
      g.cancellat = /cancel[·.l]*at|anul[·.l]*at|suspès|suspes/i.test([g.nom, g.observacions, g.hora].join(' '));
      if (/^x$/i.test(c(12))) { g.cancellat = true; g.ratllat = true; } // ratllada a la fulla (columna M, l'escriu l'script)
      g.ordre = ordre++;
      g.fila = numFila + 1; // número de fila a la fulla (1 = primera)
      const base = hash([g.data, normal(g.nom) || normal(g.hora + ' ' + g.grava + ' ' + g.observacions)].join('|'));
      const n = (vistos.get(base) || 0) + 1;
      vistos.set(base, n);
      g.id = g.data.replace(/-/g, '') + '-' + base + (n > 1 ? '-' + n : '');
      gravacions.push(g);
    }
    gravacions.sort((x, y) => (x.data < y.data ? -1 : x.data > y.data ? 1 : x.ordre - y.ordre));
    // Adreça del servei de l'script de la fulla (cel·la L1), per escriure al moment les marques a la fulla
    const sincro = files[0] && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(net(files[0][11])) ? net(files[0][11]) : '';
    return { gravacions, dies, sincro };
  }

  // Té aquesta persona en aquesta gravació? alies: "Martinez, Josep M." (separats per comes)
  function esMeva(g, alies) {
    const qui = ' ' + normal(g.grava) + ' ';
    return String(alies || '')
      .split(/[,;\/]/)
      .map(normal)
      .filter(Boolean)
      .some((a) => qui.includes(' ' + a + ' '));
  }

  // Clau privada de la fulla per a la base compartida (només la sap qui té l'enllaç de la fulla)
  async function clauFulla(id) {
    const bytes = new TextEncoder().encode('canalte-gravacions:' + id);
    const h = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(h))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 32);
  }

  // Dates
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const deIso = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const sumaDies = (s, n) => {
    const d = deIso(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  };
  // Data d'avui a Espanya (per a l'avís del matí, que s'executa en UTC)
  function avuiMadrid(ara = new Date()) {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(ara)
        .map((x) => [x.type, x.value])
    );
    return { data: `${p.year}-${p.month}-${p.day}`, hora: +p.hour, minut: +p.minute };
  }
  function dataLlarga(s, ambAny) {
    const d = deIso(s);
    return `${NOMS_DIA[d.getDay()]} ${d.getDate()} ${NOMS_MES_DE[d.getMonth()]}${ambAny ? ' de ' + d.getFullYear() : ''}`;
  }

  // ---------- Pestanya «Control Reportatges i Especials» ----------
  // Columnes: A TIPUS · B DURACIÓ · C DATA (aammdd) · D NOM · E EDITA · F GRAFISME · G PATROCINIS · H NOTES
  //           I FET (buit = pendent, «EDICIÓ», «FET») · J YOUTUBE · K DELTA.CAT · L ENLLAÇ
  function llegirReportatges(files) {
    const out = [];
    const vistos = new Map();
    let capcalera = false;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const c = (n) => net(f[n]);
      if (!capcalera) {
        if (/^tipus$/i.test(c(0)) && /^nom$/i.test(c(3))) capcalera = true;
        continue;
      }
      const r = {
        fila: i + 1, tipus: c(0), durada: c(1), dataText: c(2), nom: c(3), edita: c(4), grafisme: c(5),
        patrocinis: c(6), notes: c(7), fet: c(8), youtube: c(9), delta: c(10), enllac: c(11),
      };
      if (!r.nom && !r.tipus) continue;
      const m = r.dataText.match(/^(\d{2})(\d{2})(\d{2})$/);
      r.data = m ? `20${m[1]}-${m[2]}-${m[3]}` : '';
      r.estat = /^fet/i.test(r.fet) ? 'fet' : /edici/i.test(r.fet) ? 'edicio' : 'pendent';
      const base = 'r' + hash([normal(r.tipus), normal(r.nom), r.dataText].join('|'));
      const n = (vistos.get(base) || 0) + 1;
      vistos.set(base, n);
      r.id = base + (n > 1 ? '-' + n : '');
      out.push(r);
    }
    return out;
  }

  // Hora d'inici en minuts des de mitjanit ("16.45h" -> 1005, "10-10:30 h" -> 600). Sense hora clara: null
  function horaInici(hora) {
    const m = String(hora || '').match(/(\d{1,2})(?:\s*[:.,'h]\s*(\d{2}))?/i);
    if (!m) return null;
    const h = +m[1];
    const mi = m[2] ? +m[2] : 0;
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  // Línies de les observacions que són una ubicació (per obrir-les al mapa).
  // Torna, per a cada línia, el text a buscar al mapa o null.
  const ETIQUETA_LLOC = /^\s*(lloc|localitzacio|ubicacio|adreca|direccio|on)\s*:\s*/;
  const PARAULES_LLOC = /(^|[^a-z])(carrer|c\/|c\.|avinguda|avda|av\.|placa|pl\.|passeig|cami|carretera|ctra|poligon|sala|salo|ajuntament|pavello|poliesportiu|pista|escola|institut|col.?legi|parc|esglesia|ermita|teatre|auditori|casal|ateneu|centre|mercat|port|platja|biblioteca|museu|hotel|restaurant|camp|piscina|convent|castell|edifici|local|nau|celler|cooperativa|residencia|hospital|cap|seu|consell|llotja|estacio|rambla|recinte|firal|embarcador|oficina|comissaria|memorial|zona|exterior|davant|pati|espai|torre|moli|pont|riu|carpa|associacio|fundacio|club|finca|mas|urbanitzacio|barri)([^a-z]|$)|\b\d{5}\b/;
  const NO_LLOC = /^(contacte|tel|telefon|gravacio|comunicat|nota|la finestra|material|horari|programa|realitzacio)\b|agafar|gravar|portar|pendent|cancel|tenim|intentar|aprofit|avisar|trucar|preguntar|recorda|muntatge|montatge|no cal|calen|haura|farem|fara |ens fan|comenca|començarà/;
  function ubicacions(observacions, poble) {
    const linies = String(observacions || '').split('\n');
    const reals = linies.filter((l) => l.trim());
    return linies.map((l) => {
      let t = l.replace(/https?:\/\/\S+/g, '').replace(/[-–:·\s]+$/, '').trim();
      if (t.length < 3 || t.length > 140) return null;
      const n = normal(t.replace(/\//g, ' / ')) + ' ' + t.toLowerCase();
      const ambEtiqueta = ETIQUETA_LLOC.test(normal(t).replace(/ /, ' ') + ' ') || /^\s*(lloc|localització|ubicació|adreça|direcció)\s*:/i.test(t);
      if (ambEtiqueta) t = t.replace(/^[^:]*:\s*/, '');
      else {
        if (NO_LLOC.test(normal(t))) return null;
        if (/[6789]\d{2} ?\d{3} ?\d{3}|[6789]\d{2} \d{2} \d{2} \d{2}/.test(t)) return null; // telèfons
        const sola = reals.length === 1 && t.length <= 60 && t.split(' ').length <= 7;
        if (!PARAULES_LLOC.test(n) && !sola) return null;
      }
      t = t.replace(/[-–.\s]+$/, '').trim();
      if (t.length < 3) return null;
      const p = String(poble || '').trim();
      return p && p !== '??' && !normal(t).includes(normal(p)) ? `${t}, ${p}` : t;
    });
  }

  // Color habitual de cada tipus de reportatge (com a la fulla), per si encara no hi ha el color exacte
  const COLORS_TIPUS = [
    [/finestra/, '#f4cccc'], [/^(cx|c10c)|c10c/, '#ff9900'], [/^bolo|bolo|reportatge|directe|documental|talaia/, '#ffff00'],
    [/^info|ebre noticies|protagonistes|capsules? (fem )?salut|reel salut|peticio xarxa|fitur|nex /, '#c9daf8'],
    [/furgoneta|alerta|alarma|revisio cotxe|^180/, '#ff0000'], [/eleccions/, '#d9d9d9'], [/eclips/, '#000000'],
    [/corporati|capsula ccmo|capsula promocio/, '#ffd966'], [/desti 2030|copate|ccta|ccbe/, '#b6d7a8'], [/delta fusio|partit integre/, '#f1c232'],
    [/efecte mosaic/, '#d9ead3'], [/se fa saber/, '#b4a7d6'], [/adn urv/, '#cc0000'], [/animals tortosins|reel circ/, '#00ff00'],
    [/podcast|espot/, '#d9ead3'], [/la cadira/, '#fff2cc'], [/programa|plato/, '#00ffff'],
  ];
  function colorTipus(g) {
    if (g.color && g.color !== '#ffffff') return g.color;
    const t = normal(g.tipus);
    if (!t) return '';
    for (const [re, c] of COLORS_TIPUS) if (re.test(t)) return c;
    return '';
  }
  // Text fosc o blanc segons el color de fons
  function textSobre(hex) {
    const n = parseInt(hex.slice(1), 16);
    const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    return l > 0.6 ? '#1b1b1b' : '#ffffff';
  }

  // Text de l'avís del matí
  function textAvis(llista, dia) {
    const grav = llista.filter((g) => !g.nota && !g.cancellat);
    const titol = grav.length === 1 ? '🎬 Avui: 1 gravació' : `🎬 Avui: ${grav.length} gravacions`;
    const linies = grav.map((g) => {
      const parts = [g.hora, g.nom || g.tipus].filter(Boolean).join(' · ');
      const on = g.lloc ? ` (${g.lloc})` : '';
      return `${parts}${on}${g.grava ? ' — ' + g.grava : ''}`;
    });
    let cos = linies.join('\n');
    if (cos.length > 1400) cos = cos.slice(0, 1390).replace(/\n[^\n]*$/, '') + '\n…';
    return { titol, cos, dia, tag: 'canalte-' + dia, total: grav.length };
  }

  return { MESOS, NOMS_MES, NOMS_DIA, idFulla, urlCSV, dataDe, llegirCSV, llegirFulla, esMeva, normal, hash, clauFulla, llegirReportatges, horaInici, ubicacions, colorTipus, textSobre, iso, deIso, sumaDies, avuiMadrid, dataLlarga, textAvis, pad };
});
