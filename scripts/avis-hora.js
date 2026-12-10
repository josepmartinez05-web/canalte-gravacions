// Avís 1 hora abans: a qui té la gravació (el seu nom a l'app coincideix amb la columna GRAVA)
// li arriba un avís al mòbil una hora abans de l'hora de la gravació.
// L'executa GitHub Actions cada 10 minuts durant el dia (.github/workflows/avis-hora.yml).
//
// Variables d'entorn: FULLA, VAPID_PRIVADA (secrets) i ESTAT (fitxer on es guarda què ja s'ha enviat,
// perquè no arribi dues vegades; GitHub el conserva entre execucions amb la memòria cau).
const fs = require('fs');
const path = require('path');
const { D, llegirFulla, llistarSubs, llistarCanvis, enviar, configAvisos } = require('./comu.js');

const ara0 = process.env.ARA; // només per a proves: "AAAA-MM-DD HH:MM"

const ABANS = 60; // minuts
const MARGE = 12; // GitHub no sempre és puntual: s'accepta fins a 72 min abans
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

async function main() {
  const ara = ara0 ? { data: ara0.slice(0, 10), hora: +ara0.slice(11, 13), minut: +ara0.slice(14, 16) } : D.avuiMadrid();
  const dia = ara.data;
  const minuts = ara.hora * 60 + ara.minut;
  const { clau, gravacions } = await llegirFulla();
  if (!(await configAvisos(clau)).hora) return console.log('L’avís d’1 hora abans està aturat des de l’administració.');
  // Gravacions d'avui que comencen d'aquí a entre 0 i 72 minuts
  const properes = gravacions.filter((g) => {
    if (g.data !== dia || g.nota || g.cancellat || !g.grava) return false;
    const h = D.horaInici(g.hora);
    return h != null && h - minuts > 0 && h - minuts <= ABANS + MARGE;
  });
  console.log(`${dia} ${ara.hora}:${D.pad(ara.minut)} · gravacions properes: ${properes.length}`);
  const estat = llegirEstat();
  // oblidar el que és de fa més de 2 dies
  const limit = D.sumaDies(dia, -2);
  for (const k of Object.keys(estat)) if (estat[k] < limit) delete estat[k];
  if (!properes.length) return guardarEstat(estat);

  const subs = (await llistarSubs(clau)).filter((s) => s.alies);
  const canvis = await llistarCanvis(clau);
  let enviats = 0;
  for (const g of properes) {
    const falten = D.horaInici(g.hora) - minuts;
    for (const s of subs.filter((x) => D.esMeva(g, x.alies))) {
      const clauEnviat = g.id + '|' + s.id;
      if (estat[clauEnviat]) continue;
      const avis = {
        titol: `⏰ D’aquí ${falten >= 55 ? '1 hora' : falten + ' min'}: ${g.hora}`,
        cos: [g.nom || g.tipus, g.lloc && '📍 ' + g.lloc, (canvis[g.id] || g.material) && '🎒 ' + (canvis[g.id] || g.material), g.observacions && '📝 ' + g.observacions.split('\n')[0]]
          .filter(Boolean)
          .join('\n')
          .slice(0, 600),
        dia,
        tag: 'canalte-hora-' + g.id,
      };
      if (await enviar(s, avis, 3600)) {
        enviats++;
        console.log(`→ ${s.nom}: ${g.hora} ${g.nom}`);
      }
      estat[clauEnviat] = dia; // encara que falli, no reintentar cada 10 minuts
    }
  }
  guardarEstat(estat);
  console.log(`Enviats: ${enviats}`);
}

main().catch((e) => {
  console.error('❌ ' + (e.message || e));
  process.exit(1);
});
