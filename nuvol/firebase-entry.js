// Punt d'entrada per empaquetar Firebase (només Firestore) en un sol fitxer: src/vendor/firebase.js
// Es regenera amb: npm run build:firebase
export { initializeApp } from 'firebase/app';
export {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache, connectFirestoreEmulator,
  collection, doc, getDocs, setDoc, deleteDoc, onSnapshot, serverTimestamp,
} from 'firebase/firestore';
