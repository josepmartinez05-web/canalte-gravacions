// Avís personalitzat a unes persones concretes (o a tothom), llançat a mà des de GitHub:
// Actions → Avís personalitzat → Run workflow. Variables: PERSONES («Simona, Martí» o «tothom»), TITOL, COS, VISTA.
const { D, llistarSubs, enviar } = require('./comu.js');

async function main() {
  const id = D.idFulla(process.env.FULLA);
  if (!id) throw new Error('Falta el secret FULLA.');
  const persones = String(process.env.PERSONES || '').trim();
  const titol = String(process.env.TITOL || 'CanalTE Gravacions').slice(0, 120);
  const cos = String(process.env.COS || '').slice(0, 600);
  if (!persones || !cos) throw new Error('Cal dir a qui (PERSONES) i el missatge (COS).');
  const subs = await llistarSubs(await D.clauFulla(id));
  const desti = /^tothom$/i.test(persones) ? subs : subs.filter((s) => s.alies && D.esMeva({ grava: persones }, s.alies));
  console.log(`Destinataris: ${desti.map((s) => s.nom).join(', ') || 'cap'}`);
  let enviats = 0;
  for (const s of desti) if (await enviar(s, { titol, cos, dia: '', vista: process.env.VISTA || '', tag: 'canalte-personal-' + Date.now() }, 24 * 3600)) enviats++;
  console.log(`Enviats: ${enviats} de ${desti.length}`);
}
main().catch((e) => {
  console.error('❌ ' + (e.message || e));
  process.exit(1);
});
