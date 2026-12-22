// Conta de teste do Claude: cópia da estante do Daniel para testar sem mexer na conta de verdade.
import admin from "firebase-admin";
export const TESTE_UID = "teste-claude";
export const TESTE_EMAIL = "teste-claude@estante-de-mangas.app";
export const DONO_EMAIL = "danielnsantos99@gmail.com";
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
export const db = admin.firestore();
export const auth = admin.auth();
// TRAVA: só deixa escrever dentro da conta de teste (e no convite dela). Qualquer outro caminho para tudo na hora.
export function soTeste(ref) {
  const p = ref.path;
  if (p === `convidados/${TESTE_EMAIL}` || p === `perfis/${TESTE_UID}` || p.startsWith(`users/${TESTE_UID}/`)) return ref;
  throw new Error("TRAVA: tentativa de escrever fora da conta de teste: " + p);
}
