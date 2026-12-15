// CanalTE Gravacions — app d'escriptori (Windows)
const { app, BrowserWindow, ipcMain, dialog, shell, net, Notification, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { autoUpdater } = require('electron-updater');

const URL_DESCARREGUES = 'https://github.com/josepmartinez05-web/canalte-gravacions/releases/latest';
const NOM = 'CanalTE Gravacions';
const amagada = process.argv.includes('--amagada'); // s'obre sola en encendre l'ordinador

// Una sola finestra encara que s'obri dues vegades
if (!app.requestSingleInstanceLock()) app.quit();

let win;
function crearFinestra() {
  win = new BrowserWindow({
    width: 1300,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    title: NOM,
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#f3f7f9',
    show: !amagada,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // perquè l'avís de les 8 arribi encara que estigui minimitzada
      additionalArguments: process.env.CT_EMULADOR ? ['--ct-emulador=' + process.env.CT_EMULADOR] : [],
    },
  });
  if (amagada) win.showInactive(), win.minimize();
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  // Els enllaços s'obren al navegador
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});

// Llegir la fulla (des d'aquí no hi ha limitacions del navegador)
ipcMain.handle('fulla:llegir', async (_e, url) => {
  if (!/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]+\/export\?format=csv&gid=\d+$/.test(url)) throw new Error('Enllaç no vàlid');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await net.fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if ([401, 403, 404].includes(r.status)) throw new Error('No es pot obrir la fulla. Ha d’estar compartida com «Qualsevol persona amb l’enllaç: lector».');
    if (!r.ok) throw new Error('Google ha respost ' + r.status);
    if (/text\/html/i.test(r.headers.get('content-type') || '')) throw new Error('No es pot obrir la fulla. Ha d’estar compartida com «Qualsevol persona amb l’enllaç: lector».');
    return await r.text();
  } finally {
    clearTimeout(t);
  }
});

// Avís de Windows
ipcMain.handle('avis:mostrar', (_e, { titol, cos, dia }) => {
  if (!Notification.isSupported()) return false;
  const n = new Notification({ title: titol, body: cos, icon: path.join(__dirname, 'build', 'icon.png') });
  n.on('click', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.webContents.send('avis:obrir', dia);
  });
  n.show();
  return true;
});

ipcMain.handle('obrir:extern', (_e, url) => {
  if (/^https:\/\//i.test(url)) shell.openExternal(url);
});

// ---------- Enviar un avís al mòbil des d'aquest ordinador ----------
// Cal la clau privada dels avisos (VAPID_PRIVADA). Es guarda només en aquest ordinador, xifrada.
const fitxerClau = () => path.join(app.getPath('userData'), 'clau-avisos.dat');
function llegirClau() {
  try {
    const buf = fs.readFileSync(fitxerClau());
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8');
  } catch (_) {
    return null;
  }
}
ipcMain.handle('avisos:teClau', () => !!llegirClau());
ipcMain.handle('avisos:posarClau', (_e, { clau, publica }) => {
  clau = String(clau || '').trim();
  let pub = '';
  try {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(Buffer.from(clau, 'base64url'));
    pub = ecdh.getPublicKey().toString('base64url');
  } catch (_) {}
  if (!clau || pub !== publica) throw new Error('Aquesta clau no és la correcta.');
  fs.mkdirSync(path.dirname(fitxerClau()), { recursive: true });
  fs.writeFileSync(fitxerClau(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(clau) : Buffer.from(clau, 'utf8'));
  return true;
});
ipcMain.handle('avisos:treureClau', () => {
  try {
    fs.unlinkSync(fitxerClau());
  } catch (_) {}
  return true;
});
ipcMain.handle('avisos:enviar', async (_e, { subs, avis, publica, web }) => {
  const clau = llegirClau();
  if (!clau) throw new Error('Falta la clau per enviar avisos.');
  const webpush = require('web-push');
  webpush.setVapidDetails(web, publica, clau);
  const res = [];
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(avis), { TTL: 24 * 3600, urgency: 'high' });
      res.push({ id: s.id, ok: true });
    } catch (e) {
      res.push({ id: s.id, ok: false, codi: e.statusCode || 0, error: String(e.body || e.message || e).slice(0, 200) });
    }
  }
  return res;
});

// Obrir l'app en encendre l'ordinador (per rebre l'avís del matí)
const potInici = process.platform === 'win32' || process.platform === 'darwin';
ipcMain.handle('inici:estat', () => (potInici && app.isPackaged ? app.getLoginItemSettings({ args: ['--amagada'] }).openAtLogin : null));
ipcMain.handle('inici:posar', (_e, si) => {
  if (!potInici || !app.isPackaged) return null;
  app.setLoginItemSettings({ openAtLogin: !!si, args: ['--amagada'] });
  return app.getLoginItemSettings({ args: ['--amagada'] }).openAtLogin;
});

// ---------- Actualitzacions automàtiques (GitHub Releases) ----------
let estatAct = { estat: 'inactiu' };
function avisarEstat(e) {
  estatAct = e;
  if (win && !win.isDestroyed()) win.webContents.send('act:estat', e);
}
function configurarActualitzacions() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => avisarEstat({ estat: 'buscant' }));
  autoUpdater.on('update-not-available', () => avisarEstat({ estat: 'al-dia' }));
  autoUpdater.on('update-available', (info) => avisarEstat({ estat: 'descarregant', versio: info.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => avisarEstat({ estat: 'descarregant', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('error', (err) => avisarEstat({ estat: 'error', missatge: String((err && err.message) || err).slice(0, 200) }));
  autoUpdater.on('update-downloaded', async (info) => {
    avisarEstat({ estat: 'llesta', versio: info.version });
    const r = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Actualització llesta',
      message: `La versió nova de ${NOM} (${info.version}) està llesta.`,
      detail: 'Vols reiniciar l’app ara per actualitzar-la? Si tries «Més tard», s’instal·larà en tancar-la.',
      buttons: ['Reiniciar i actualitzar', 'Més tard'],
      defaultId: 0,
    });
    if (r.response === 0) setImmediate(() => autoUpdater.quitAndInstall());
  });
  const comprovar = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(comprovar, 5000);
  setInterval(comprovar, 4 * 60 * 60 * 1000);
}
ipcMain.handle('app:versio', () => app.getVersion());
ipcMain.handle('act:estat', () => estatAct);
ipcMain.handle('act:buscar', async () => {
  if (!app.isPackaged) return { estat: 'error', missatge: 'Només funciona a l’app instal·lada.' };
  try {
    await autoUpdater.checkForUpdates();
  } catch (e) {
    avisarEstat({ estat: 'error', missatge: String(e.message || e).slice(0, 200) });
  }
  return estatAct;
});
ipcMain.handle('act:instal·lar', () => {
  if (estatAct.estat === 'llesta') autoUpdater.quitAndInstall();
  else shell.openExternal(URL_DESCARREGUES);
});

app.setName(NOM);
app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('cat.canalte.gravacions');
  crearFinestra();
  configurarActualitzacions();
});
app.on('window-all-closed', () => app.quit());
