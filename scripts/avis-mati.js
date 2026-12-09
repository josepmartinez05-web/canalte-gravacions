// Avís del matí: llegeix la fulla i envia als mòbils les gravacions del dia.
// L'executa GitHub Actions cada matí (.github/workflows/avisos.yml).
//
// Variables d'entorn (secrets del repositori):
//   FULLA         enllaç (o ID) de la fulla de planificació
//   VAPID_PRIVADA clau privada dels avisos
//   MODE          'auto' (cada matí: envia a les 8, hora d'Espanya) o 'ara' (prova: envia de seguida)
//   PROGRAMACIO   el cron que l'ha llançat (github.event.schedule)
const webpush = require('web-push');
const D = require('../src/dades.js');
const C = require('../src/config.js');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.FIRESTORE_URL || 'https://firestore.googleapis.com/v1'; // FIRESTORE_URL: només per a proves (emulador)
const FS = `${BASE}/projects/${C.firebase.projectId}/databases/(default)/documents`;

// Hora d'Espanya: +1 a l'hivern, +2 a l'estiu
function desfasMadrid(ara = new Date()) {
  const t = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', timeZoneName: 'shortOffset' }).formatToParts(ara).find((p) => p.type === 'timeZoneName').value;
  return +(t.match(/[+-]\d+/) || [0])[0];
}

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
        nomDoc: d.name,
        endpoint: s('endpoint'),
        keys: { p256dh: (claus.p256dh || {}).stringValue, auth: (claus.auth || {}).stringValue },
        nom: s('nom'),
        alies: s('alies'),
        filtre: s('filtre') || 'totes',
      });
    }
    pagina = j.nextPageToken || '';
  } while (pagina);
  return subs;
}

async function main() {
  const mode = process.env.MODE || 'auto';
  const id = D.idFulla(process.env.FULLA);
  if (!id) throw new Error('Falta el secret FULLA (enllaç de la fulla de planificació).');
  if (!process.env.VAPID_PRIVADA) throw new Error('Falta el secret VAPID_PRIVADA.');

  if (mode === 'auto') {
    // Dos crons (5:40 i 6:40 UTC): només un toca segons sigui hivern o estiu
    const prog = process.env.PROGRAMACIO || '';
    const desfas = desfasMadrid();
    if ((prog.startsWith('40 5 ') && desfas !== 2) || (prog.startsWith('40 6 ') && desfas !== 1)) {
      console.log(`No toca (programació ${prog}, hora d'Espanya UTC+${desfas}).`);
      return;
    }
    // Esperar fins a les 8 (GitHub sovint arrenca uns minuts tard)
    for (;;) {
      const a = D.avuiMadrid();
      if (a.hora >= C.horaAvis) break;
      const falten = (C.horaAvis - a.hora) * 60 - a.minut;
      if (falten > 40) {
        console.log('Massa d’hora (' + a.hora + ':' + a.minut + '), no s’envia.');
        return;
      }
      console.log(`Esperant ${falten} min fins a les ${C.horaAvis}:00…`);
      await espera(Math.min(falten, 5) * 60000);
    }
  }

  const dia = D.avuiMadrid().data;
  const r = await fetch(D.urlCSV(id));
  if (!r.ok) throw new Error('No es pot llegir la fulla: ' + r.status);
  const { gravacions } = D.llegirFulla(D.llegirCSV(await r.text()));
  const delDia = gravacions.filter((g) => g.data === dia && !g.nota && !g.cancellat);
  console.log(`${dia}: ${delDia.length} gravacions`);

  const clau = await D.clauFulla(id);
  const subs = await llistarSubs(clau);
  console.log(`${subs.length} mòbils amb avisos`);
  if (!delDia.length && mode !== 'ara') return console.log('Avui no hi ha gravacions: no s’envia res.');

  webpush.setVapidDetails(C.web, C.vapidPublica, process.env.VAPID_PRIVADA);
  let enviats = 0;
  let errors = 0;
  for (const s of subs) {
    const llista = s.filtre === 'meves' ? delDia.filter((g) => D.esMeva(g, s.alies)) : delDia;
    if (!llista.length && mode !== 'ara') continue;
    const a = D.textAvis(llista, dia);
    if (!a.total) {
      a.titol = s.filtre === 'meves' ? '🎬 Avui no tens gravacions' : '🎬 Avui no hi ha gravacions';
      a.cos = 'Avís de prova de CanalTE Gravacions.';
    }
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(a), { TTL: 6 * 3600, urgency: 'high' });
      enviats++;
    } catch (e) {
      errors++;
      console.log(`Error (${s.nom || 'sense nom'}): ${e.statusCode || ''} ${(e.body || e.message || '').toString().slice(0, 200)}`);
      if (e.statusCode === 404 || e.statusCode === 410) {
        // mòbil que ja no existeix: esborrar-lo
        await fetch(`${BASE}/${s.nomDoc}?key=${C.firebase.apiKey}`, { method: 'DELETE' }).catch(() => {});
      }
    }
  }
  console.log(`Enviats: ${enviats} · errors: ${errors}`);
}

main().catch((e) => {
  console.error('❌ ' + (e.message || e));
  process.exit(1);
});
