// Genera apps-script/CanalTE-Gravacions.gs: un sol fitxer per enganxar a Extensions → Apps Script de la fulla.
// Porta el mateix lector de la fulla que l'app (src/dades.js), així troba les mateixes gravacions.
const fs = require('fs');
const path = require('path');
const arrel = path.join(__dirname, '..');
const dades = fs.readFileSync(path.join(arrel, 'src', 'dades.js'), 'utf8');
const codi = fs.readFileSync(path.join(arrel, 'apps-script', 'codi.js'), 'utf8');
const sortida = codi + '\n\n// ---- Lector de la fulla (el mateix que l\'app: src/dades.js) ----\n' + dades;
fs.writeFileSync(path.join(arrel, 'apps-script', 'CanalTE-Gravacions.gs'), sortida);
console.log('apps-script/CanalTE-Gravacions.gs llest (' + sortida.length + ' caràcters)');
