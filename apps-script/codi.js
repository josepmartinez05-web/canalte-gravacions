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
