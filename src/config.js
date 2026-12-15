/* Configuració de CanalTE Gravacions.
   - firebase: base compartida on es guarden les marques "Hi hem anat / No hi hem anat" i els mòbils que volen avisos.
     Aquestes dades NO són secretes: identifiquen el projecte. Qui pot llegir i escriure ho decideixen les regles
     (firestore.rules) i la clau de la fulla, que només té qui té l'enllaç de la fulla.
   - vapidPublica: clau pública dels avisos al mòbil (la privada és un secret de GitHub: VAPID_PRIVADA).
   - L'enllaç de la fulla NO és aquí: es posa dins l'app (o amb l'enllaç d'invitació). */
(function (arrel) {
  const CONFIG = {
    firebase: {
      apiKey: 'AIzaSyCZsL4QrmbPJpvencD03usxJX6qlV1YFnc',
      authDomain: 'laproductora-9f0bf.firebaseapp.com',
      projectId: 'laproductora-9f0bf',
      storageBucket: 'laproductora-9f0bf.firebasestorage.app',
      messagingSenderId: '424781287810',
      appId: '1:424781287810:web:ef83f2614fb66c5a98ff9b',
    },
    vapidPublica: 'BFc2ioR-7_9kzKEo0gEP-MJTZ9wG9CT-O6DRcYK2vpY2taA2PzSsWhRxXsCj3W82Qpvj1YcHWKiK02oLe_NDJso',
    web: 'https://josepmartinez05-web.github.io/canalte-gravacions/',
    descarregues: 'https://github.com/josepmartinez05-web/canalte-gravacions/releases/latest',
    horaAvis: 8,
    gidReportatges: '1801376764', // pestanya «Control Reportatges i Especials»
  };
  if (typeof module === 'object' && module.exports) module.exports = CONFIG;
  else arrel.CANALTE_CONFIG = CONFIG;
})(typeof self !== 'undefined' ? self : this);
