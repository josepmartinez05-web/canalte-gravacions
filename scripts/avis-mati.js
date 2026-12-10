// Avís del matí: llegeix la fulla i envia als mòbils les gravacions del dia.
// L'executa GitHub Actions cada matí (.github/workflows/avisos.yml).
//
// Variables d'entorn (secrets del repositori):
//   FULLA         enllaç (o ID) de la fulla de planificació
//   VAPID_PRIVADA clau privada dels avisos
//   MODE          'programat' (el llança l'script de la fulla a les 8), 'auto' (horari de reserva de GitHub)
//                 o 'ara' (prova: envia de seguida)
//   ESTAT         fitxer on es recorda si avui ja s'ha enviat (perquè no arribi dues vegades)
//   PROGRAMACIO   el cron que l'ha llançat (github.event.schedule)
const fs = require('fs');
const path = require('path');
const { D, C, llegirFulla, llistarSubs, enviar, desfasMadrid, configAvisos } = require('./comu.js');
const fitxerEstat = process.env.ESTAT || path.join(__dirname, '..', '.estat', 'enviats.json');
function llegirEstat() {
  try {
    return JSON.parse(fs.readFileSync(fitxerEstat, 'utf8'));
  } catch (_) {
    return {};
  }
}
function guardarEstat(e) {
  fs.mkdirSync(path.dirname(fitxerEstat), { recursive: true });
  fs.writeFileSync(fitxerEstat, JSON.stringify(e));
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Hi ha una altra execució d'aquest avís que hagi acabat bé avui, a partir de les 7:55?
async function jaEnviatAvui(avui) {
  const { GH_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
  if (!GH_TOKEN || !GITHUB_REPOSITORY) return false;
  try {
    const r = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/workflows/avisos.yml/runs?status=success&per_page=30`, {
      headers: { Authorization: 'Bearer ' + GH_TOKEN, Accept: 'application/vnd.github+json' },
    });
    if (!r.ok) return false;
    const { workflow_runs } = await r.json();
    return workflow_runs.some((w) => {
      if (String(w.id) === String(GITHUB_RUN_ID)) return false;
      const m = D.avuiMadrid(new Date(w.run_started_at || w.created_at));
      return m.data === avui.data && m.hora * 60 + m.minut >= C.horaAvis * 60 - 5;
    });
  } catch (_) {
    return false;
  }
}

async function main() {
  const mode = process.env.MODE || 'auto';
  const estat = llegirEstat();
  const avui = D.avuiMadrid();
  if (mode !== 'ara') {
    if (estat['mati-' + avui.data]) return console.log('L’avís d’avui ja s’ha enviat.');
    if (avui.hora < C.horaAvis - 1 || avui.hora >= 13) return console.log('Fora d’hora (' + avui.hora + ' h), no s’envia.');
  }
  // També mirar a GitHub si avui ja s'ha enviat (encara que fos a mà)
  if (mode !== 'ara' && (await jaEnviatAvui(avui))) return console.log('L’avís d’avui ja s’ha enviat (una altra execució).');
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
  const { clau, gravacions } = await llegirFulla();
  if (mode !== 'ara' && !(await configAvisos(clau)).mati) return console.log('L’avís del matí està aturat des de l’administració.');
  const delDia = gravacions.filter((g) => g.data === dia && !g.nota && !g.cancellat);
  console.log(`${dia}: ${delDia.length} gravacions`);
  const subs = await llistarSubs(clau);
  console.log(`${subs.length} mòbils amb avisos`);
  if (mode !== 'ara') {
    estat['mati-' + dia] = dia;
    for (const k of Object.keys(estat)) if (estat[k] < D.sumaDies(dia, -2)) delete estat[k];
    guardarEstat(estat);
  }
  if (!delDia.length && mode !== 'ara') return console.log('Avui no hi ha gravacions: no s’envia res.');

  let enviats = 0;
  for (const s of subs) {
    const llista = s.filtre === 'meves' ? delDia.filter((g) => D.esMeva(g, s.alies)) : delDia;
    if (!llista.length && mode !== 'ara') continue;
    const a = D.textAvis(llista, dia);
    if (!a.total) {
      a.titol = s.filtre === 'meves' ? '🎬 Avui no tens gravacions' : '🎬 Avui no hi ha gravacions';
      a.cos = 'Avís de prova de CanalTE Gravacions.';
    }
    if (await enviar(s, a)) enviats++;
  }
  console.log(`Enviats: ${enviats} de ${subs.length}`);
}

main().catch((e) => {
  console.error('❌ ' + (e.message || e));
  process.exit(1);
});
