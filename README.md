# CanalTE Gravacions

Calendari **només de lectura** de totes les gravacions apuntades a la fulla de planificació
(pestanya *Planning Gravacions*), per a **ordinador (Windows)** i **mòbil (Android i iPhone)**.

- Per a cada gravació: **lloc** (POBLE), **qui grava** (GRAVA), **qui l'ha apuntat** (QUI),
  **tipus de reportatge** (REPOR), **material** (CAM), **observacions** i hora.
- Columna extra **«Hi hem anat / No hi hem anat»**: qualsevol la pot marcar i la veu tothom al moment
  (queda qui l'ha marcat i quan). La fulla no es toca mai.
- **Avís cada matí a les 8** amb les gravacions del dia (totes o només les meves).
- **Avís 1 hora abans** de cada gravació a qui la té: el nom posat a «Com surts a la fulla» ha de coincidir
  amb la columna GRAVA (`.github/workflows/avis-hora.yml`, cada 10 minuts de dia; mateixos secrets).
- Les **ubicacions de les observacions** ("Lloc: …", carrers, places, pavellons…) es poden prémer i s'obren al mapa.
- **Canviar la CAM**: si algú s'endú una altra càmera, ho pot corregir a l'app (ho veu tothom, amb qui ho ha canviat;
  la fulla no es toca). Es guarda a `canalte/{clau}/canvis`.
- **Enviar un avís personalitzat** al mòbil d'una persona (o de tothom) des de l'app de l'ordinador
  (*Configuració → Enviar un avís al mòbil*). Cal posar-hi una vegada la clau `VAPID_PRIVADA`; queda xifrada només en aquell ordinador.
- **Reportatges**: la pestanya «Control Reportatges i Especials» (per fer, en edició, fets), amb «Només els meus».
  Quan s'assigna un reportatge a algú (columna EDITA), li arriba un avís al mòbil
  (`.github/workflows/avis-reportatges.yml`, el llança l'script de la fulla quan canvia la pestanya).
- Vistes: *Agenda* (per dies, amb cercador i «Sense marcar»), *Mes* i *Taula*.

## Administració i accés
- **App de l'ordinador: només administradors** (correu i contrasenya de Firebase, el mateix sistema que LaProductora).
  El primer compte que hi entra queda com a administrador; des d'*Administració* se n'afegeixen més.
- **Mòbils:** entren sols (accés anònim de Firebase, sense contrasenya) però queden *pendents* fins que un
  administrador els aprova. Es poden bloquejar: no veuen el calendari a l'app, no poden marcar ni canviar la CAM
  i no reben avisos. (La fulla de Google es pot obrir igualment amb l'enllaç: per tallar-ho cal treure el permís a la fulla.)
- *Administració* (ordinador): mòbils (aprovar/bloquejar), historial de marques i CAM (i corregir-les),
  avisos automàtics (activar/aturar), enviar avisos, avisos enviats i administradors.
- Cal tenir activats a Firebase → Authentication els mètodes **Correu/contrasenya** i **Anònim**.

## Instal·lar
- **Windows:** descarrega `CanalTE-Gravacions-Instalar-X.Y.Z.exe` de
  https://github.com/josepmartinez05-web/canalte-gravacions/releases/latest
  (si surt «Windows protegió su PC» → *Más información → Ejecutar de todas formas*). S'actualitza sola.
- **Mòbil:** obre l'enllaç d'invitació (*Configuració → Passar l'app als companys*).
  - Android (Chrome): menú ⋮ → *Instal·la l'aplicació*.
  - iPhone (Safari): *Compartir → Afegeix a la pantalla d'inici*. Els avisos només funcionen amb l'app instal·lada.

## Com funciona
- L'app llegeix la fulla directament de Google (ha d'estar compartida com «Qualsevol persona amb l'enllaç: lector»)
  cada minut mentre està oberta i cada vegada que s'hi torna (només es redibuixa si ha canviat). **L'enllaç de la fulla no és al codi**: es posa a l'app la primera vegada
  (o ve dins l'enllaç d'invitació).
- Les marques i els mòbils amb avisos es guarden a Firestore (projecte Firebase de LaProductora),
  dins `canalte/{clau}`, on la clau surt de l'enllaç de la fulla. Regles: `firestore.rules`
  (s'enganxen **senceres** a Firebase → Firestore → Regles; inclouen també les de LaProductora).
- Avís del matí: `.github/workflows/avisos.yml` (GitHub Actions) llegeix la fulla i envia els avisos.
  **El «rellotge» és l'script de la fulla** (GitHub no és puntual amb els seus horaris): a les 8 i 1 hora abans de
  cada gravació llança els workflows (cal un token de GitHub amb *Actions: Read and write*, posat amb el menú
  *CanalTE → Configurar els avisos al mòbil*). Els horaris de GitHub queden de reserva; cada avís s'envia una sola vegada.
  Necessita els secrets `FULLA` (enllaç de la fulla) i `VAPID_PRIVADA`.
  A l'ordinador, l'app mostra l'avís de Windows a les 8 si està oberta (es pot obrir sola en encendre).

## Publicar una versió nova
1. Puja `version` a `package.json`.
2. Puja el canvi a `main` (o *Actions → Publicar versió → Run workflow*).
3. Es crea l'instal·lador a *Releases* i es publica la web a GitHub Pages. Les apps s'actualitzen soles.

## Desenvolupament
```bash
npm install
npm start                 # app d'escriptori
npm run build:web         # web a dist-web/
npm run build:firebase    # regenerar src/vendor/firebase.js
node scripts/prova-dades.js fulla.csv   # provar el lector amb un CSV de la fulla
```

## Columnes «ANAT?» i «CAM CANVIADA» a la fulla (opcional)
`apps-script/CanalTE-Gravacions.gs` és un script de Google que escriu a la pestanya *Planning Gravacions*
les marques de l'app (columna J), les CAM canviades (columna K) i, amagat a la columna L, el color de cada cel·la REPOR (l'app el mostra igual) i, a la M (amagada), si la fila està ratllada (no es fa), cada 10 minuts.
S'instal·la a la fulla: *Extensions → Apps Script* → enganxar el fitxer → *Desa* → executar `activar`.
Si es publica com a *Aplicació web* (accés: qualsevol), l'app el crida en marcar o canviar una CAM i les columnes s'actualitzen en segons
(l'adreça queda a la cel·la L1 amagada). Es genera amb `node scripts/build-apps-script.js` (porta el mateix lector que l'app, `src/dades.js`).
