'use strict';
/* Versió web / mòbil (app instal·lable a Android i iPhone)
   - A l'app d'escriptori no fa res.
   - Guarda l'app al mòbil perquè s'obri ràpid i sense connexió.
   - Quan es publica una versió nova, s'instal·la sola i es recarrega. */
(() => {
  if (typeof window.api !== 'undefined') return; // escriptori (Electron)
  const AQUESTA_VERSIO = '__APP_VERSION__';
  if (!AQUESTA_VERSIO.startsWith('__')) window.CT_VERSIO = AQUESTA_VERSIO;

  // Si a internet hi ha una versió més nova que la que s'està fent servir, forçar l'actualització
  let forcant = false;
  async function comprovarVersio() {
    if (forcant || AQUESTA_VERSIO.startsWith('__')) return;
    try {
      const v = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json());
      if (!v.version || v.version === AQUESTA_VERSIO) return;
      forcant = true;
      if (typeof toast === 'function') toast('⬆️ Actualitzant a la versió ' + v.version + '…');
      const reg = 'serviceWorker' in navigator && (await navigator.serviceWorker.getRegistration());
      if (reg) await reg.update().catch(() => {});
      setTimeout(async () => {
        try {
          if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
          if (reg) await reg.unregister();
        } catch (_) {}
        location.replace('./?v=' + encodeURIComponent(v.version) + location.hash);
      }, 6000);
    } catch (_) {
      /* sense connexió: seguir amb la versió guardada */
    }
  }
  setTimeout(comprovarVersio, 3000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && comprovarVersio());

  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const hiHaviaVersio = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      const comprovar = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && comprovar());
      setInterval(comprovar, 30 * 60 * 1000);
    })
    .catch((e) => console.warn('Sense mode app', e));

  // Versió nova instal·lada: recarregar (sense interrompre si s'està escrivint)
  let pendent = false;
  const ocupat = () => {
    const a = document.activeElement;
    return (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || !document.querySelector('#benvinguda.hidden');
  };
  const recarregar = () => pendent && (document.visibilityState === 'hidden' || !ocupat()) && location.reload();
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hiHaviaVersio || pendent) return;
    pendent = true;
    if (typeof toast === 'function') toast('⬆️ Versió nova. S’actualitza en un moment…');
    setTimeout(recarregar, 2500);
    document.addEventListener('focusout', () => setTimeout(recarregar, 1500));
    document.addEventListener('visibilitychange', recarregar);
  });
})();
