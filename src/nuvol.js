'use strict';
/* Base compartida (Firestore): marques "Hi hem anat / No hi hem anat" i mòbils amb avisos.
   Tot va dins canalte/{clau}/..., on la clau surt de l'enllaç de la fulla. */
const Nuvol = (() => {
  let db = null;
  let clau = null;
  let parar = null;
  const C = window.CANALTE_CONFIG;

  function iniciar(clauFulla) {
    clau = clauFulla;
    if (db || typeof FB === 'undefined') return !!db;
    const app = FB.initializeApp(C.firebase, 'canalte');
    const emu = window.CANALTE_EMULADOR; // només per a proves
    let cache;
    try {
      cache = emu ? FB.memoryLocalCache() : FB.persistentLocalCache({ tabManager: FB.persistentMultipleTabManager() });
    } catch (_) {
      cache = FB.memoryLocalCache();
    }
    db = FB.initializeFirestore(app, { localCache: cache, ignoreUndefinedProperties: true });
    if (emu) FB.connectFirestoreEmulator(db, emu.host, emu.port);
    return true;
  }

  // Avisa cada vegada que algú canvia una marca: fn({ id: {estat, nom, quan} }, error)
  function escoltarMarques(fn) {
    if (parar) parar();
    if (!db || !clau) return;
    parar = FB.onSnapshot(
      FB.collection(db, 'canalte', clau, 'marques'),
      (snap) => {
        const m = {};
        snap.forEach((d) => {
          const x = d.data();
          m[d.id] = { estat: x.estat, nom: x.nom || '', quan: x.quan && x.quan.toDate ? x.quan.toDate() : new Date() };
        });
        fn(m, null, snap.metadata.fromCache);
      },
      (e) => fn(null, e)
    );
  }

  // Canvis de material (CAM) fets des de l'app: fn({ id: {material, nom, quan, original} }, error)
  let pararCanvis = null;
  function escoltarCanvis(fn) {
    if (pararCanvis) pararCanvis();
    if (!db || !clau) return;
    pararCanvis = FB.onSnapshot(
      FB.collection(db, 'canalte', clau, 'canvis'),
      (snap) => {
        const m = {};
        snap.forEach((d) => {
          const x = d.data();
          m[d.id] = { material: x.material || '', nom: x.nom || '', original: x.original || '', quan: x.quan && x.quan.toDate ? x.quan.toDate() : new Date() };
        });
        fn(m, null);
      },
      (e) => fn(null, e)
    );
  }
  async function canviarMaterial(g, material, nom) {
    const ref = FB.doc(db, 'canalte', clau, 'canvis', g.id);
    if (material == null) return FB.deleteDoc(ref);
    return FB.setDoc(ref, {
      material: String(material).slice(0, 200),
      original: String(g.material || '').slice(0, 200),
      nom: String(nom || '').slice(0, 60),
      quan: FB.serverTimestamp(),
      data: g.data,
    });
  }

  async function marcar(g, estat, nom) {
    const ref = FB.doc(db, 'canalte', clau, 'marques', g.id);
    if (!estat) return FB.deleteDoc(ref);
    return FB.setDoc(ref, {
      estat,
      nom: String(nom || '').slice(0, 60),
      quan: FB.serverTimestamp(),
      data: g.data,
      titol: String(g.nom || g.tipus || '').slice(0, 300),
    });
  }

  const subRef = (id) => FB.doc(db, 'canalte', clau, 'subs', id);
  async function guardarSub(id, sub, extra) {
    const j = sub.toJSON ? sub.toJSON() : sub;
    return FB.setDoc(subRef(id), {
      endpoint: j.endpoint,
      claus: { p256dh: j.keys.p256dh, auth: j.keys.auth },
      nom: String(extra.nom || '').slice(0, 60),
      alies: String(extra.alies || '').slice(0, 120),
      filtre: extra.filtre === 'meves' ? 'meves' : 'totes',
      quan: FB.serverTimestamp(),
    });
  }
  const esborrarSub = (id) => FB.deleteDoc(subRef(id));
  // Tots els mòbils amb avisos (per enviar un avís des de l'ordinador)
  async function llistarSubs() {
    const snap = await FB.getDocs(FB.collection(db, 'canalte', clau, 'subs'));
    const out = [];
    snap.forEach((d) => {
      const x = d.data();
      out.push({ id: d.id, endpoint: x.endpoint, keys: x.claus, nom: x.nom || '', alies: x.alies || '' });
    });
    return out;
  }

  return { iniciar, escoltarMarques, escoltarCanvis, canviarMaterial, marcar, guardarSub, esborrarSub, llistarSubs, actiu: () => !!db };
})();
