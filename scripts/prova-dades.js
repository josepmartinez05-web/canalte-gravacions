// Prova ràpida del lector: node scripts/prova-dades.js [fitxer.csv]
const fs = require('fs');
const D = require('../src/dades.js');
const f = process.argv[2];
if (!f) { console.log('Ús: node scripts/prova-dades.js fulla.csv'); process.exit(0); }
const { gravacions, dies } = D.llegirFulla(D.llegirCSV(fs.readFileSync(f, 'utf8')));
const n = gravacions.filter((g) => !g.nota).length;
console.log('Gravacions:', n, '· notes:', gravacions.length - n, '· dies amb nota:', Object.keys(dies).length);
const datesFull = new Set(gravacions.map((g) => g.data));
console.log('Dies amb coses:', datesFull.size, 'de', gravacions[0] && gravacions[0].data, 'a', gravacions.at(-1) && gravacions.at(-1).data);
const avui = process.argv[3] || D.avuiMadrid().data;
console.log('\n== ' + D.dataLlarga(avui, true) + ' ==', dies[avui] || '');
for (const g of gravacions.filter((x) => x.data === avui)) console.log(g.nota ? '  (nota)' : '  -', [g.hora, g.tipus, g.nom, g.lloc, g.grava, g.apuntat, g.material].join(' | '), g.cancellat ? 'CANCEL·LAT' : '');
console.log(D.textAvis(gravacions.filter((x) => x.data === avui), avui));
