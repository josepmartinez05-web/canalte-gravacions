// Avís de reportatges: quan a la pestanya «Control Reportatges i Especials» s'assigna un reportatge
// a algú (columna EDITA) i encara no està fet, li arriba un avís al mòbil.
// El llança l'script de la fulla quan canvia aquesta pestanya (i GitHub, de reserva, de tant en tant).
//
// Recorda a qui s'ha avisat de cada reportatge (fitxer ESTAT, que GitHub conserva a la memòria cau).
// La primera vegada només apunta l'estat actual, sense avisar, perquè no arribin centenars d'avisos.
const fs = require('fs');
const path = require('path');
const { D, C, llistarSubs, enviar, configAvisos } = require('./comu.js');

const fitxerEstat = process.env.ESTAT || path.join(__dirname, '..', '.estat', 'reportatges.json');
function llegirEstat() {
  try {
    return JSON.parse(fs.readFileSync(fitxerEstat, 'utf8'));
  } catch (_) {
    return null;
  }
}
function guardarEstat(e) {
  fs.mkdirSync(path.dirname(fitxerEstat), { recursive: true });
  fs.writeFileSync(fitxerEstat, JSON.stringify(e));
}

async function main() {
  const id = D.idFulla(process.env.FULLA);
  if (!id) throw new Error('Falta el secret FULLA.');
  if (!process.env.VAPID_PRIVADA) throw new Error('Falta el secret VAPID_PRIVADA.');
  let llista;
  if (process.env.DADES) {
    // L'script de la fulla ens envia els reportatges per fer tal com estan ara mateix
    llista = JSON.parse(process.env.DADES).map((x) => ({ ...x, estat: 'pendent' }));
    console.log('Dades rebudes de l’script de la fulla');
  } else {
    const r = await fetch(D.urlCSV(id, C.gidReportatges));
    if (!r.ok) throw new Error('No es pot llegir la pestanya de reportatges: ' + r.status);
    llista = D.llegirReportatges(D.llegirCSV(await r.text()));
  }
  console.log(`${llista.length} reportatges · ${llista.filter((x) => x.estat !== 'fet').length} per fer`);

  // Estat: per a cada reportatge, les persones a qui ja s'ha avisat (mai s'avisa dues vegades la mateixa).
  // No s'esborra res encara que una lectura no el vegi, perquè una còpia antiga de la fulla no faci repetir avisos.
  const abansCru = llegirEstat();
  const estat = {};
  for (const [k, v] of Object.entries(abansCru || {})) estat[k] = Array.isArray(v) ? v : [v];
  const nous = [];
  for (const x of llista) {
    if (!x.edita || x.estat === 'fet') continue;
    const qui = D.normal(x.edita);
    const ja = estat[x.id] || (estat[x.id] = []);
    if (!ja.includes(qui)) {
      ja.push(qui);
      if (abansCru) nous.push(x);
    }
  }
  guardarEstat(estat);
  if (!abansCru) return console.log('Primera vegada: s’apunta l’estat actual sense avisar.');
  console.log(`Encàrrecs nous: ${nous.length}`);
  if (!nous.length) return;

  const clau = await D.clauFulla(id);
  if (!(await configAvisos(clau)).hora) return console.log('Els avisos personals estan aturats des de l’administració.');
  const subs = (await llistarSubs(clau)).filter((s) => s.alies);
  let enviats = 0;
  for (const x of nous) {
    for (const s of subs.filter((s) => D.esMeva({ grava: x.edita }, s.alies))) {
      const avis = {
        titol: `🎬 Reportatge per editar${x.tipus ? ': ' + x.tipus : ''}`,
        cos: [x.nom, x.durada && '⏱ ' + x.durada, x.notes && '📝 ' + x.notes].filter(Boolean).join('\n').slice(0, 600),
        dia: '',
        vista: 'repor',
        tag: 'canalte-repor-' + x.id,
      };
      if (await enviar(s, avis, 24 * 3600)) {
        enviats++;
        console.log(`→ ${s.nom}: ${x.nom}`);
      }
    }
  }
  console.log(`Enviats: ${enviats}`);
}

main().catch((e) => {
  console.error('❌ ' + (e.message || e));
  process.exit(1);
});
