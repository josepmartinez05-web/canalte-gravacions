// Prepara la versió web / mòbil a dist-web/ (es publica a GitHub Pages amb cada versió).
const fs = require('fs');
const path = require('path');

const arrel = path.join(__dirname, '..');
const origen = path.join(arrel, 'src');
const desti = path.join(arrel, 'dist-web');
const { version } = require(path.join(arrel, 'package.json'));

fs.rmSync(desti, { recursive: true, force: true });
fs.cpSync(origen, desti, { recursive: true });

// Cada versió té la seva còpia al mòbil: així s'actualitza sola
const canvia = (f, de, a) => {
  const p = path.join(desti, f);
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(de, a));
};
canvia('sw.js', '__VERSION__', version + '-' + Date.now());
canvia('web.js', '__APP_VERSION__', version);
fs.writeFileSync(path.join(desti, 'version.json'), JSON.stringify({ version }));
// Noms amb la versió (?v=) perquè el navegador no faci servir fitxers vells
canvia('index.html', /(src|href)="((?!https?:)[^"?#]+\.(?:js|css|png|webmanifest))"/g, (_, at, f) => `${at}="${f}?v=${version}"`);
fs.writeFileSync(path.join(desti, '.nojekyll'), '');
console.log('Versió web ' + version + ' llesta a dist-web/');
