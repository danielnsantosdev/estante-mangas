// Copia a estante do Daniel para a conta de teste. Da conta dele só LÊ; escreve só na conta de teste (trava em comum.mjs).
import { db, auth, soTeste, TESTE_UID, TESTE_EMAIL, DONO_EMAIL } from "./comum.mjs";
const COLECOES = ["mangas", "privados", "config", "leituras", "lixeira"];
// 1) conta de teste (sem senha: ninguém entra pelo app)
try { await auth.getUser(TESTE_UID); }
catch (e) { await auth.createUser({ uid: TESTE_UID, email: TESTE_EMAIL, emailVerified: true, displayName: "Teste (Claude)" }); console.log("conta de teste criada"); }
await auth.updateUser(TESTE_UID, { emailVerified: true, disabled: false });
await soTeste(db.doc(`convidados/${TESTE_EMAIL}`)).set({ nome: "Teste (Claude)", uid: TESTE_UID, em: Date.now() }, { merge: true });
// perfil privado: não aparece no ranking, na vitrine nem na comunidade
await soTeste(db.doc(`perfis/${TESTE_UID}`)).set({ apelido: "teste_claude", publico: false, oculto: false, foto: "", bio: "", cor: "", banner: "", bannerPos: 50, favoritos: [], membroDesde: Date.now(), atualizadoEm: Date.now() }, { merge: true });
// 2) apaga a cópia antiga
for (const c of COLECOES) {
  const s = await db.collection(`users/${TESTE_UID}/${c}`).get();
  let b = db.batch(), n = 0;
  for (const d of s.docs) { b.delete(soTeste(d.ref)); if (++n % 400 === 0) { await b.commit(); b = db.batch(); } }
  await b.commit();
}
// 3) copia (só leitura da conta do Daniel)
const dono = await auth.getUserByEmail(DONO_EMAIL);
const resumo = {};
for (const c of COLECOES) {
  const s = await db.collection(`users/${dono.uid}/${c}`).get();
  let b = db.batch(), n = 0;
  for (const d of s.docs) { b.set(soTeste(db.doc(`users/${TESTE_UID}/${c}/${d.id}`)), d.data()); if (++n % 400 === 0) { await b.commit(); b = db.batch(); } }
  await b.commit(); resumo[c] = s.size;
}
console.log("cópia feita:", JSON.stringify(resumo));
