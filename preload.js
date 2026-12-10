const { contextBridge, ipcRenderer } = require('electron');

// Només per a proves: CT_EMULADOR=host:port fa servir l'emulador de Firestore
const argEmu = (process.argv || []).find((a) => a.startsWith('--ct-emulador='));
const emulador = argEmu ? (([host, port, auth]) => ({ host, port: +port, auth: +auth || 0 }))(argEmu.split('=')[1].split(':')) : null;

contextBridge.exposeInMainWorld('api', {
  emulador,
  llegirFulla: (url) => ipcRenderer.invoke('fulla:llegir', url),
  avis: (titol, cos, dia) => ipcRenderer.invoke('avis:mostrar', { titol, cos, dia }),
  onAvisObrir: (fn) => ipcRenderer.on('avis:obrir', (_e, dia) => fn(dia)),
  obrirExtern: (url) => ipcRenderer.invoke('obrir:extern', url),
  iniciEstat: () => ipcRenderer.invoke('inici:estat'),
  iniciPosar: (si) => ipcRenderer.invoke('inici:posar', si),
  teClauAvisos: () => ipcRenderer.invoke('avisos:teClau'),
  posarClauAvisos: (clau, publica) => ipcRenderer.invoke('avisos:posarClau', { clau, publica }),
  treureClauAvisos: () => ipcRenderer.invoke('avisos:treureClau'),
  enviarAvis: (subs, avis, publica, web) => ipcRenderer.invoke('avisos:enviar', { subs, avis, publica, web }),
  versio: () => ipcRenderer.invoke('app:versio'),
  actEstat: () => ipcRenderer.invoke('act:estat'),
  actBuscar: () => ipcRenderer.invoke('act:buscar'),
  actInstallar: () => ipcRenderer.invoke('act:instal·lar'),
  onActEstat: (fn) => ipcRenderer.on('act:estat', (_e, e) => fn(e)),
});
