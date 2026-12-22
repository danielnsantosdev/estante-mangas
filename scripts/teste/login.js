// Página só de teste: entra na conta de teste com um token da rotina (sem senha) e guarda a sessão no navegador.
import { initializeApp } from "firebase/app";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, signInWithCustomToken } from "firebase/auth";
import { firebaseConfig } from "../../src/firebase-config.js";
const auth = initializeAuth(initializeApp(firebaseConfig), { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
signInWithCustomToken(auth, decodeURIComponent(location.hash.slice(1))).then(() => { document.title = "ok"; }).catch((e) => { document.title = "erro: " + e.message; });
