// Punt d'entrada per empaquetar Firebase (Auth + Firestore) en un sol fitxer: src/vendor/firebase.js
// Es regenera amb: npm run build:firebase
export { initializeApp, deleteApp } from 'firebase/app';
export {
  getAuth, onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
  createUserWithEmailAndPassword, setPersistence, inMemoryPersistence, connectAuthEmulator,
} from 'firebase/auth';
export {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache, connectFirestoreEmulator,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, serverTimestamp,
  query, where, orderBy, limit, writeBatch, arrayUnion, arrayRemove,
} from 'firebase/firestore';
