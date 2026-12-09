/* ============================================================================
   CanalTE Gravacions → fulla de planificació
   Escriu a la pestanya "Planning Gravacions", al costat de cada gravació:
     columna J  «ANAT?»        ✅ Sí / ❌ No, qui ho ha marcat i quan (des de l'app)
     columna K  «CAM CANVIADA» la CAM que s'ha posat a l'app, si algú l'ha canviat
     columna L  (amagada) el color de la cel·la REPOR, perquè l'app el mostri igual
   S'actualitza sol cada 10 minuts. També: menú «CanalTE → Actualitzar ara».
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
  minuts: 10,
};

// Menú a la fulla
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('CanalTE')
    .addItem('Actualitzar ara les columnes ANAT? i CAM', 'actualitzar')
    .addItem('Activar l’actualització automàtica', 'activar')
    .addItem('Aturar l’actualització automàtica', 'aturar')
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
    if (t.getHandlerFunction() === 'actualitzar') ScriptApp.deleteTrigger(t);
  });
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

function actualitzar() {
  var ss = SpreadsheetApp.getActive();
  var full = ss.getSheetByName(CANALTE.pestanya) || ss.getSheets().filter(function (s) { return s.getSheetId() === 0; })[0];
  var files = full.getRange(1, 1, full.getLastRow(), 9).getDisplayValues();
  var gravacions = Dades.llegirFulla(files).gravacions;

  var clau = clauDeFulla_(ss.getId());
  var marques = llegirColleccio_(clau, 'marques');
  var canvis = llegirColleccio_(clau, 'canvis');

  // Columnes noves si la fulla no en té prou
  if (full.getMaxColumns() < CANALTE.colColor) full.insertColumnsAfter(full.getMaxColumns(), CANALTE.colColor - full.getMaxColumns());
  var colors = full.getRange(1, 2, files.length, 1).getBackgrounds();

  var n = files.length;
  var nou = [];
  for (var i = 0; i < n; i++) nou.push(['', '', '']);
  // Títols (a la fila de QUI / REPOR / HORA…)
  for (var t = 0; t < Math.min(n, 10); t++) {
    if (/^qui$/i.test(String(files[t][0]).trim())) {
      nou[t] = ['ANAT? (app)', 'CAM CANVIADA (app)', 'color REPOR (app)'];
      break;
    }
  }
  gravacions.forEach(function (g) {
    var m = marques[g.id];
    var c = canvis[g.id];
    var fila = g.fila - 1;
    if (m) nou[fila][0] = text_((m.estat === 'anat' ? '✅ Sí' : '❌ No') + ' – ' + (m.nom || '?') + ' ' + quan_(m.quan));
    if (c) nou[fila][1] = text_(c.material + ' – ' + (c.nom || '?') + ' ' + quan_(c.quan));
    var color = String(colors[fila][0] || '').toLowerCase();
    if (g.tipus && /^#[0-9a-f]{6}$/.test(color) && color !== '#ffffff') nou[fila][2] = color;
  });

  // Només escriure si ha canviat alguna cosa (no omplir l'historial de versions)
  var rang = full.getRange(1, CANALTE.colAnat, n, 3);
  var ara = rang.getDisplayValues();
  var diferent = false;
  for (var k = 0; k < n && !diferent; k++) if (ara[k][0] !== nou[k][0] || ara[k][1] !== nou[k][1] || ara[k][2] !== nou[k][2]) diferent = true;
  if (diferent) rang.setValues(nou);
  if (!full.isColumnHiddenByUser(CANALTE.colColor)) full.hideColumns(CANALTE.colColor);
  console.log(gravacions.length + ' gravacions · ' + Object.keys(marques).length + ' marques · ' + Object.keys(canvis).length + ' CAM canviades · ' + (diferent ? 'actualitzat' : 'sense canvis'));
}
