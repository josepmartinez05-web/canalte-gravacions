// Funcions compartides pels avisos que envia GitHub Actions (avís del matí i avís 1 h abans).
const webpush = require('web-push');
const D = require('../src/dades.js');
const C = require('../src/config.js');

const BASE = process.env.FIRESTORE_URL || 'https://firestore.googleapis.com/v1'; // FIRESTORE_URL: només per a proves (emulador)
const FS = `${BASE}/projects/${C.firebase.projectId}/databases/(default)/documents`;

// Llegeix la fulla i torna { id, clau, gravacions }
async function llegirFulla() {
  const id = D.idFulla(process.env.FULLA);
  if (!id) throw new Error('Falta el secret FULLA (enllaç de la fulla de planificació).');
  if (!process.env.VAPID_PRIVADA) throw new Error('Falta el secret VAPID_PRIVADA.');
  const r = await fetch(D.urlCSV(id));
  if (!r.ok) throw new Error('No es pot llegir la fulla: ' + r.status);
  const { gravacions } = D.llegirFulla(D.llegirCSV(await r.text()));
  return { id, clau: await D.clauFulla(id), gravacions };
}

// Mòbils que han activat els avisos
async function llistarSubs(clau) {
  const subs = [];
  let pagina = '';
  do {
    const u = `${FS}/canalte/${clau}/subs?key=${C.firebase.apiKey}&pageSize=300${pagina ? '&pageToken=' + encodeURIComponent(pagina) : ''}`;
    const r = await fetch(u);
    if (!r.ok) throw new Error('Firestore ' + r.status + ' ' + (await r.text()).slice(0, 300));
    const j = await r.json();
    for (const d of j.documents || []) {
      const f = d.fields || {};
      const s = (k) => (f[k] && f[k].stringValue) || '';
      const claus = (f.claus && f.claus.mapValue && f.claus.mapValue.fields) || {};
      subs.push({
        id: d.name.split('/').pop(),
        nomDoc: d.name,
        endpoint: s('endpoint'),
        keys: { p256dh: (claus.p256dh || {}).stringValue, auth: (claus.auth || {}).stringValue },
        nom: s('nom'),
        alies: s('alies'),
        filtre: s('filtre') || 'totes',
        uid: s('uid'),
      });
    }
    pagina = j.nextPageToken || '';
  } while (pagina);
  // Només els mòbils aprovats (els que s'han apuntat amb la versió amb aprovació porten uid)
  return subs.filter((x) => x.uid);
}

// Avisos automàtics activats o aturats des de l'administració: { mati, hora }
async function configAvisos(clau) {
  try {
    const r = await fetch(`${FS}/canalte/${clau}/config/avisos?key=${C.firebase.apiKey}`);
    if (!r.ok) return { mati: true, hora: true };
    const f = (await r.json()).fields || {};
    const b = (k) => (f[k] && typeof f[k].booleanValue === 'boolean' ? f[k].booleanValue : true);
    return { mati: b('mati'), hora: b('hora') };
  } catch (_) {
    return { mati: true, hora: true };
  }
}

// Material (CAM) canviat des de l'app: { idGravacio: 'material' }
async function llistarCanvis(clau) {
  const m = {};
  let pagina = '';
  do {
    const r = await fetch(`${FS}/canalte/${clau}/canvis?key=${C.firebase.apiKey}&pageSize=300${pagina ? '&pageToken=' + encodeURIComponent(pagina) : ''}`);
    if (!r.ok) return m; // sense regles noves: es fa servir el de la fulla
    const j = await r.json();
    for (const d of j.documents || []) m[d.name.split('/').pop()] = ((d.fields || {}).material || {}).stringValue || '';
    pagina = j.nextPageToken || '';
  } while (pagina);
  return m;
}

// Envia un avís; si el mòbil ja no existeix, l'esborra. Torna true si s'ha enviat.
let configurat = false;
async function enviar(sub, avis, ttl = 6 * 3600) {
  if (!configurat) webpush.setVapidDetails(C.web, C.vapidPublica, process.env.VAPID_PRIVADA), (configurat = true);
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(avis), { TTL: ttl, urgency: 'high' });
    return true;
  } catch (e) {
    console.log(`Error (${sub.nom || 'sense nom'}): ${e.statusCode || ''} ${(e.body || e.message || '').toString().slice(0, 200)}`);
    if (e.statusCode === 404 || e.statusCode === 410) {
      await fetch(`${BASE}/${sub.nomDoc}?key=${C.firebase.apiKey}`, { method: 'DELETE' }).catch(() => {});
    }
    return false;
  }
}

// Hora d'Espanya: +1 a l'hivern, +2 a l'estiu
function desfasMadrid(ara = new Date()) {
  const t = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', timeZoneName: 'shortOffset' }).formatToParts(ara).find((p) => p.type === 'timeZoneName').value;
  return +(t.match(/[+-]\d+/) || [0])[0];
}

module.exports = { D, C, llegirFulla, llistarSubs, llistarCanvis, configAvisos, enviar, desfasMadrid };
