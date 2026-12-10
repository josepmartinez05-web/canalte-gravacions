'use strict';
/* Base compartida (Firebase): tot va dins canalte/{clau}/..., on la clau surt de l'enllaç de la fulla.
     marques/{idGravacio}   «Hi hem anat / No hi hem anat»
     canvis/{idGravacio}    CAM canviada des de l'app
     subs/{id}              mòbils amb avisos
     dispositius/{uid}      cada mòbil (pendent / aprovat / bloquejat). Cada mòbil entra en silenci (anònim).
     historial/{id}         qui ha marcat o canviat què (el veuen els administradors)
     avisos/{id}            avisos enviats des de l'ordinador
     config/admins          { emails: [...] } administradors (entren amb correu i contrasenya a l'ordinador)
     config/avisos          { mati: true, hora: true } avís de les 8 i d'1 hora abans activats */
const Nuvol = (() => {
  let app = null;
  let auth = null;
  let db = null;
  let clau = null;
  const parades = {};
  const C = window.CANALTE_CONFIG;
  const norm = (e) => String(e || '').trim().toLowerCase();
  const emu = () => window.CANALTE_EMULADOR || null; // només per a proves

  function iniciar(clauFulla) {
    clau = clauFulla;
    if (db || typeof FB === 'undefined') return !!db;
    app = FB.initializeApp(C.firebase, 'canalte');
    auth = FB.getAuth(app);
    let cache;
    try {
      cache = emu() ? FB.memoryLocalCache() : FB.persistentLocalCache({ tabManager: FB.persistentMultipleTabManager() });
    } catch (_) {
      cache = FB.memoryLocalCache();
    }
    db = FB.initializeFirestore(app, { localCache: cache, ignoreUndefinedProperties: true });
    if (emu()) {
      FB.connectFirestoreEmulator(db, emu().host, emu().port);
      if (emu().auth) FB.connectAuthEmulator(auth, `http://${emu().host}:${emu().auth}`, { disableWarnings: true });
    }
    return true;
  }
  const ref = (...p) => FB.doc(db, 'canalte', clau, ...p);
  const col = (...p) => FB.collection(db, 'canalte', clau, ...p);
  const parar = (k) => {
    if (parades[k]) parades[k]();
    delete parades[k];
  };
  const pararTot = () => Object.keys(parades).forEach(parar);
  const data = (t) => (t && t.toDate ? t.toDate() : null);

  // ---------- Sessió ----------
  const usuari = () => (auth && auth.currentUser) || null;
  const uid = () => (usuari() ? usuari().uid : null);
  const email = () => norm(usuari() && usuari().email);
  const onSessio = (fn) => FB.onAuthStateChanged(auth, fn);
  const entrarAnonim = () => (usuari() ? Promise.resolve(usuari()) : FB.signInAnonymously(auth).then((c) => c.user));
  const entrar = (correo, pass) => FB.signInWithEmailAndPassword(auth, norm(correo), pass);
  const recuperar = (correo) => FB.sendPasswordResetEmail(auth, norm(correo));
  async function sortir() {
    pararTot();
    await FB.signOut(auth);
  }

  // ---------- Mòbil (dispositiu) ----------
  // Registra aquest mòbil: si és nou queda pendent d'aprovació
  async function registrarDispositiu(nom, alies) {
    const r = ref('dispositius', uid());
    const ua = String(navigator.userAgent || '');
    const plataforma = (ua.match(/iPhone|iPad|Android|Windows|Macintosh|Linux/i) || ['web'])[0];
    const camps = { nom: String(nom || '').slice(0, 60), alies: String(alies || '').slice(0, 120), plataforma, vist: FB.serverTimestamp() };
    let existeix = false;
    try {
      existeix = (await FB.getDoc(r)).exists();
    } catch (_) {}
    if (existeix) await FB.updateDoc(r, camps);
    else await FB.setDoc(r, { ...camps, estat: 'pendent', creat: FB.serverTimestamp() });
  }
  // Avisa de cada canvi de l'estat d'aquest mòbil: fn(dades|null, error)
  function escoltarDispositiu(fn) {
    parar('disp');
    parades.disp = FB.onSnapshot(ref('dispositius', uid()), (s) => fn(s.exists() ? s.data() : null, null), (e) => fn(null, e));
  }

  // ---------- Administradors ----------
  // { admin: bool, primer: bool }. El primer que entra queda com a administrador.
  async function comprovarAdmin() {
    const r = ref('config', 'admins');
    let s;
    try {
      s = await FB.getDoc(r);
    } catch (e) {
      if (e.code === 'permission-denied') return { admin: false };
      throw e;
    }
    if (!s.exists()) {
      await FB.setDoc(r, { emails: [email()] });
      return { admin: true, primer: true };
    }
    return { admin: (s.data().emails || []).map(norm).includes(email()) };
  }
  function escoltarAdmins(fn) {
    parar('admins');
    parades.admins = FB.onSnapshot(ref('config', 'admins'), (s) => fn((s.exists() && s.data().emails) || []), () => {});
  }
  // Afegeix un administrador (i li crea el compte si cal, sense tancar la sessió actual)
  async function afegirAdmin(correo, pass) {
    correo = norm(correo);
    let jaExistia = false;
    if (pass) {
      const sec = FB.initializeApp(C.firebase, 'alta-' + Date.now());
      const secAuth = FB.getAuth(sec);
      await FB.setPersistence(secAuth, FB.inMemoryPersistence);
      if (emu() && emu().auth) FB.connectAuthEmulator(secAuth, `http://${emu().host}:${emu().auth}`, { disableWarnings: true });
      try {
        await FB.createUserWithEmailAndPassword(secAuth, correo, pass);
        await FB.signOut(secAuth);
      } catch (e) {
        if (e.code === 'auth/email-already-in-use') jaExistia = true;
        else throw e;
      } finally {
        await FB.deleteApp(sec).catch(() => {});
      }
    }
    await FB.updateDoc(ref('config', 'admins'), { emails: FB.arrayUnion(correo) });
    return { jaExistia };
  }
  const treureAdmin = (correo) => FB.updateDoc(ref('config', 'admins'), { emails: FB.arrayRemove(norm(correo)) });

  // ---------- Marques i CAM ----------
  function escoltarMarques(fn) {
    parar('marques');
    parades.marques = FB.onSnapshot(
      col('marques'),
      (snap) => {
        const m = {};
        snap.forEach((d) => {
          const x = d.data();
          m[d.id] = { estat: x.estat, nom: x.nom || '', quan: data(x.quan) || new Date() };
        });
        fn(m, null, snap.metadata.fromCache);
      },
      (e) => fn(null, e)
    );
  }
  function escoltarCanvis(fn) {
    parar('canvis');
    parades.canvis = FB.onSnapshot(
      col('canvis'),
      (snap) => {
        const m = {};
        snap.forEach((d) => {
          const x = d.data();
          m[d.id] = { material: x.material || '', nom: x.nom || '', original: x.original || '', quan: data(x.quan) || new Date() };
        });
        fn(m, null);
      },
      (e) => fn(null, e)
    );
  }
  // Apunta a l'historial qui ha fet què (si falla, no passa res)
  function apuntar(tipus, g, valor, nom) {
    return FB.addDoc(col('historial'), {
      tipus,
      gravacio: g.id,
      data: g.data,
      titol: String(g.nom || g.tipus || '').slice(0, 300),
      valor: String(valor == null ? '' : valor).slice(0, 200),
      nom: String(nom || '').slice(0, 60),
      uid: uid(),
      quan: FB.serverTimestamp(),
    }).catch(() => {});
  }
  async function marcar(g, estat, nom) {
    const r = ref('marques', g.id);
    if (!estat) await FB.deleteDoc(r);
    else await FB.setDoc(r, { estat, nom: String(nom || '').slice(0, 60), quan: FB.serverTimestamp(), data: g.data, titol: String(g.nom || g.tipus || '').slice(0, 300) });
    apuntar('marca', g, estat || 'treta', nom);
  }
  async function canviarMaterial(g, material, nom) {
    const r = ref('canvis', g.id);
    if (material == null) await FB.deleteDoc(r);
    else await FB.setDoc(r, { material: String(material).slice(0, 200), original: String(g.material || '').slice(0, 200), nom: String(nom || '').slice(0, 60), quan: FB.serverTimestamp(), data: g.data });
    apuntar('cam', g, material == null ? '(com a la fulla)' : material, nom);
  }

  // ---------- Avisos al mòbil ----------
  async function guardarSub(id, sub, extra) {
    const j = sub.toJSON ? sub.toJSON() : sub;
    return FB.setDoc(ref('subs', id), {
      endpoint: j.endpoint,
      claus: { p256dh: j.keys.p256dh, auth: j.keys.auth },
      nom: String(extra.nom || '').slice(0, 60),
      alies: String(extra.alies || '').slice(0, 120),
      filtre: extra.filtre === 'meves' ? 'meves' : 'totes',
      uid: uid(),
      quan: FB.serverTimestamp(),
    });
  }
  const esborrarSub = (id) => FB.deleteDoc(ref('subs', id));
  async function llistarSubs() {
    const snap = await FB.getDocs(col('subs'));
    const out = [];
    snap.forEach((d) => {
      const x = d.data();
      out.push({ id: d.id, endpoint: x.endpoint, keys: x.claus, nom: x.nom || '', alies: x.alies || '', uid: x.uid || '', quan: data(x.quan) });
    });
    return out;
  }

  // ---------- Administració (només administradors) ----------
  function escoltarDispositius(fn) {
    parar('dispositius');
    parades.dispositius = FB.onSnapshot(
      col('dispositius'),
      (snap) => {
        const out = [];
        snap.forEach((d) => {
          const x = d.data();
          out.push({ uid: d.id, nom: x.nom || '', alies: x.alies || '', estat: x.estat || 'pendent', plataforma: x.plataforma || '', creat: data(x.creat), vist: data(x.vist) });
        });
        fn(out);
      },
      () => fn([])
    );
  }
  const posarEstat = (uidDisp, estat) => FB.updateDoc(ref('dispositius', uidDisp), { estat });
  const esborrarDispositiu = (uidDisp) => FB.deleteDoc(ref('dispositius', uidDisp));
  function escoltarHistorial(fn, quants = 300) {
    parar('historial');
    parades.historial = FB.onSnapshot(
      FB.query(col('historial'), FB.orderBy('quan', 'desc'), FB.limit(quants)),
      (snap) => {
        const out = [];
        snap.forEach((d) => out.push({ id: d.id, ...d.data(), quan: data(d.data().quan) || new Date() }));
        fn(out);
      },
      () => fn([])
    );
  }
  function escoltarConfigAvisos(fn) {
    parar('cfgAvisos');
    parades.cfgAvisos = FB.onSnapshot(
      ref('config', 'avisos'),
      (s) => fn(Object.assign({ mati: true, hora: true }, s.exists() ? s.data() : {})),
      () => fn({ mati: true, hora: true })
    );
  }
  const posarConfigAvisos = (c) => FB.setDoc(ref('config', 'avisos'), { mati: !!c.mati, hora: !!c.hora });
  const apuntarAvis = (a) =>
    FB.addDoc(col('avisos'), {
      titol: String(a.titol).slice(0, 120),
      cos: String(a.cos).slice(0, 600),
      desti: String(a.desti).slice(0, 120),
      enviats: a.enviats | 0,
      per: email(),
      quan: FB.serverTimestamp(),
    }).catch(() => {});
  function escoltarAvisosEnviats(fn) {
    parar('avisos');
    parades.avisos = FB.onSnapshot(
      FB.query(col('avisos'), FB.orderBy('quan', 'desc'), FB.limit(50)),
      (snap) => {
        const out = [];
        snap.forEach((d) => out.push({ id: d.id, ...d.data(), quan: data(d.data().quan) || new Date() }));
        fn(out);
      },
      () => fn([])
    );
  }

  return {
    iniciar, actiu: () => !!db, usuari, uid, email, onSessio, entrarAnonim, entrar, recuperar, sortir,
    registrarDispositiu, escoltarDispositiu, comprovarAdmin, escoltarAdmins, afegirAdmin, treureAdmin,
    escoltarMarques, escoltarCanvis, marcar, canviarMaterial, guardarSub, esborrarSub, llistarSubs,
    escoltarDispositius, posarEstat, esborrarDispositiu, escoltarHistorial,
    escoltarConfigAvisos, posarConfigAvisos, apuntarAvis, escoltarAvisosEnviats,
  };
})();
