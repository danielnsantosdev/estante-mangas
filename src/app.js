// Estante de Mangás — app (Android/Windows) com Firebase: login por e-mail/senha + Firestore
import "./abertura.js";   // a abertura aparece antes de tudo, ao abrir o app
import { initializeApp } from "firebase/app";
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, onAuthStateChanged, signOut, reload,
  EmailAuthProvider, reauthenticateWithCredential, updatePassword, deleteUser,
} from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, onSnapshot, writeBatch,
  query, where, addDoc, updateDoc, deleteField, orderBy, limit, serverTimestamp,
  terminate, clearIndexedDbPersistence, arrayUnion, arrayRemove, documentId, increment,
} from "firebase/firestore";
import { firebaseConfig, adminEmail, downloadUrl } from "./firebase-config.js";
import { MARCOS, cenaMarco } from "./marcos.js";
import { SITES_LEITURA, buscarObra, moldeCapitulo, linkCapitulo, moldeValido, ehPaginaDeObra, moldeDireto, ultimoCapApi, capNum, capPartes, capDeTexto, siteManual, siteDe, linkPeloNome } from "./sites.js";
import { somLigado, definirSom, prepararMarco, tocarMarco, pararMarco, CREDITOS_MUSICA } from "./som.js";
import { registerPlugin } from "@capacitor/core";
import { traduzirCapitulo, mostrarTraducao } from "./traducao.js";
import { baixarVersao, abrirVersao, confirmarSeNova } from "./atualizador.js";
import { CLIMAS, MUSICAS, PLAYLISTS, playlistDe, musicaDe, guardada, apagarGuardada, baixarMusica, guardarPropria, tocarGuardada, pararMusica, volumeMusica, ouvirPrevia, pararPrevia } from "./musica.js";
import { NOVIDADES } from "./novidades.js";
import { CONQ, conqDe, MAX_AVANCO, diaKey, mesKey, diasDoDiario, avaliar, maisLidoSemana, semanaPassada, diasRecentes, diasNosUltimos7 } from "./conquistas.js";

const STATUS = {
  lendo:      { label: "Lendo" },
  fila:       { label: "Na fila" },
  pausado:    { label: "Pausado" },
  concluido:  { label: "Concluído" },
};
const $ = (s) => document.querySelector(s);
// Status antigo "acumulando" agora conta como "pausado".
const stOf = (it) => it && it.status === "acumulando" ? "pausado" : (it && STATUS[it.status] ? it.status : "lendo");
const show = (id) => ["setupScreen", "loginScreen", "verifyScreen", "deniedScreen", "appScreen"].forEach(x => $("#" + x).classList.toggle("hidden", x !== id));

let items = new Map();          // id -> mangá
const pending = new Map();      // id -> timer (alterações ainda não enviadas)
let col = null, colPriv = null, unsub = null, unsubPriv = null, loaded = false, currentUser = null;
let snapPub = new Map(), snapPriv = new Map();
const movendo = new Map();   // mangás trocando entre visível e privado: ficam na tela até o servidor confirmar
let netState = { pendingWrites: false, fromCache: true };
let savedSort = "recent"; try { savedSort = localStorage.getItem("estante-sort") || "recent"; } catch (e) {}
const ui = { filter: "todos", q: "", sort: savedSort, visit: null };
let arrasto = null, arrastouAgora = false;
const ORDENS = ["recent", "meu", "name", "stale", "nota", "acum"];
const sortEm = () => { try { return Number(localStorage.getItem("estante-sort-em")) || 0; } catch (e) { return 0; } };
// Primeira vez com a ordenação sincronizada: se algum aparelho já tinha montado "Minha ordem" (os cards já têm
// posição salva), todos passam a usar "Minha ordem", e o PC fica igual ao celular.
let cfgEstante;   // undefined = ainda não leu do servidor; null = não existe
function espelharOrdem() {
  if (cfgEstante !== null || !loaded || ui.visit) return;
  const temOrdem = [...items.values()].some(it => Number.isFinite(it.ordem));
  if (ui.sort !== "meu" && !temOrdem) return;
  cfgEstante = { sort: "meu" };
  salvarOrdenacao("meu"); const sel = $("#sort"); if (sel) sel.value = "meu"; render();
}
function salvarOrdenacao(v) {
  ui.sort = v; const em = Date.now();
  try { localStorage.setItem("estante-sort", v); localStorage.setItem("estante-sort-em", String(em)); } catch (x) {}
  if (currentUser && !ui.visit) setDoc(doc(db, "users", currentUser.uid, "config", "estante"), { sort: v, em }).catch(() => {});
}   // arrastar cards para ordenar (ver "arrastar para ordenar")   // visit = estante de outra pessoa aberta
let myProfile = null;            // { apelido, publico }
let myAvisos = [], forumDnd = false;
let amizades = [], minhasSalas = [], convitesSala = [];   // amigos e salas privadas
const ouvintesSocial = new Set();
const avisaSocial = () => ouvintesSocial.forEach(f => { try { f(); } catch (e) {} });   // menções/respostas no fórum (sino) e "Não perturbe"
let myAvals = {};                // notas que visitantes deram nos MEUS mangás: { idMangá: { idVisitante: {nota, apelido, em} } }
let extraUnsubs = [];
$("#sort").value = ui.sort;

// ---------- utilidades ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// capítulo com parte: 175,10 = parte 10 do 175 (ver capNum em sites.js)
const fmtCap = (n) => { const [i, pt] = capPartes(n); return pt ? i + "." + pt : String(i); };
const parseCap = (v) => typeof v === "number" ? (v >= 0 ? capNum(...capPartes(v)) : 0) : (capDeTexto(v) ?? 0);
const NOTAS = Array.from({ length: 19 }, (_, i) => 1 + i * 0.5);           // 1; 1,5; … 10
const fmtNota = (n) => Number.isInteger(n) ? String(n) : String(n).replace(".", ",");
const parseNota = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) && n >= 1 && n <= 10 ? Math.round(n * 2) / 2 : null; };
const media = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length * 10) / 10 : null;
function relTime(ms) {
  // "lido" some no celular (classe .lw) para caber no card compacto
  if (!ms) return "";
  const L = '<span class="lw">lido </span>';
  const d = (Date.now() - ms) / 86400000;
  if (d < 1) return L + "hoje";
  if (d < 2) return L + "ontem";
  if (d < 30) return `${L}há ${Math.floor(d)} dias`;
  const m = Math.floor(d / 30.4);
  if (m < 12) return m === 1 ? L + "há 1 mês" : `${L}há ${m} meses`;
  const y = Math.floor(d / 365);
  return y === 1 ? L + "há 1 ano" : `${L}há ${y} anos`;
}
function fixLink(u) {
  u = String(u || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch (e) { return ""; }
}
let toastT;
function toast(msg, ms = 2600) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms);
}
function updateSync() {
  const el = $("#sync"), txt = el.querySelector(".txt");
  if (!navigator.onLine) { el.className = "sync local"; txt.textContent = "Offline · salvo no aparelho"; return; }
  if (pending.size || netState.pendingWrites) { el.className = "sync saving"; txt.textContent = "Salvando…"; return; }
  if (netState.fromCache) { el.className = "sync"; txt.textContent = "Conectando…"; return; }
  el.className = "sync ok"; txt.textContent = "Sincronizado";
}
window.addEventListener("online", () => { updateSync(); if (avisouOffline) { avisouOffline = false; toast("Internet de volta: suas mudanças foram enviadas.", 3000); } });
window.addEventListener("offline", () => { updateSync(); if (currentUser) { avisouOffline = true; toast("Sem internet: suas mudanças ficam guardadas no aparelho e sobem quando a conexão voltar.", 5000); } });
let avisouOffline = false;

// ---------- Firebase ----------
const ADMIN = String(adminEmail || "").trim().toLowerCase();
const isAdmin = (u) => !!u && !!u.emailVerified && String(u.email || "").toLowerCase() === ADMIN && !!ADMIN;
const configured = firebaseConfig && firebaseConfig.apiKey && !/COLE|SEU_/i.test(firebaseConfig.apiKey);
let auth, db;
if (!configured) show("setupScreen");
else {
  const app = initializeApp(firebaseConfig);
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    experimentalAutoDetectLongPolling: true,
  });
  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    if (unsub) { unsub(); unsub = null; }
    items = new Map(); loaded = false;
    if (!user) { show("loginScreen"); return; }
    if (!user.emailVerified) { $("#verifyEmail").textContent = user.email; show("verifyScreen"); return; }
    checkInvite(user);
  });
}

// ---------- login por e-mail e senha ----------
let authMode = "login";
function setAuthMode(m) {
  authMode = m;
  document.querySelectorAll("#authTabs .chip").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
  const su = m === "signup";
  $("#pass2Wrap").classList.toggle("hidden", !su);
  $("#authBtn").textContent = su ? "Criar minha senha" : "Entrar";
  $("#forgotBtn").classList.toggle("hidden", su);
  $("#authHint").textContent = su
    ? "Primeira vez? Use o e-mail que foi liberado para você e crie uma senha (mínimo 6 caracteres)."
    : "Entre com seu e-mail e senha.";
  $("#loginForm [name=pass]").autocomplete = su ? "new-password" : "current-password";
  $("#loginErr").textContent = "";
}
$("#authTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) setAuthMode(b.dataset.mode); });
function authMsg(e) {
  const c = (e && e.code) || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "E-mail ou senha incorretos. Se é sua primeira vez, use a aba \"Primeiro acesso\".";
  if (c.includes("email-already-in-use")) return "Esse e-mail já tem senha. Use \"Entrar\" (ou \"Esqueci a senha\").";
  if (c.includes("weak-password")) return "A senha precisa ter pelo menos 6 caracteres.";
  if (c.includes("invalid-email")) return "Esse e-mail não parece válido.";
  if (c.includes("too-many-requests")) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  if (c.includes("network")) return "Sem internet. Conecte-se para entrar.";
  if (c.includes("operation-not-allowed")) return "O login por e-mail ainda não foi ativado no servidor (Firebase → Authentication).";
  return "Não foi possível continuar (" + c + ").";
}
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, email = f.email.value.trim().toLowerCase(), pass = f.pass.value;
  const err = $("#loginErr"); err.textContent = "";
  const btn = $("#authBtn"); btn.disabled = true;
  try {
    if (authMode === "signup") {
      if (pass !== f.pass2.value) { err.textContent = "As senhas não são iguais."; return; }
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      try { await sendEmailVerification(cred.user); } catch (x) {}
    } else await signInWithEmailAndPassword(auth, email, pass);
  } catch (x) { err.textContent = authMsg(x); }
  finally { btn.disabled = false; }
});
$("#forgotBtn").addEventListener("click", async () => {
  const email = $("#loginForm").email.value.trim();
  if (!email) { $("#loginErr").textContent = "Digite seu e-mail acima e toque de novo em \"Esqueci a senha\"."; return; }
  try { await sendPasswordResetEmail(auth, email); toast("Se esse e-mail tiver conta, enviamos um link para criar nova senha.", 5000); }
  catch (x) { $("#loginErr").textContent = authMsg(x); }
});
$("#verifiedBtn").addEventListener("click", async () => {
  if (!currentUser) return;
  $("#verifyErr").textContent = "";
  try {
    await reload(currentUser);
    if (currentUser.emailVerified) { await currentUser.getIdToken(true); checkInvite(currentUser); }
    else $("#verifyErr").textContent = "Ainda não aparece como confirmado. Clique no link do e-mail e tente de novo.";
  } catch (x) { $("#verifyErr").textContent = authMsg(x); }
});
$("#resendBtn").addEventListener("click", async () => {
  try { await sendEmailVerification(currentUser); toast("E-mail reenviado!"); } catch (x) { $("#verifyErr").textContent = authMsg(x); }
});

// ---------- lista de convidados ----------
// Quem decide de verdade é o servidor (firestore.rules). Esta checagem só mostra
// uma tela amigável para quem ainda não foi liberado.
async function checkInvite(user) {
  const email = String(user.email || "").toLowerCase();
  let invited = null;
  if (isAdmin(user)) invited = true;
  else {
    try {
      const cd = email ? await getDoc(doc(db, "convidados", email)) : null;
      invited = !!(cd && cd.exists());
      if (invited && (cd.data() || {}).uid !== user.uid) updateDoc(doc(db, "convidados", email), { uid: user.uid }).catch(() => {});
    }
    catch (e) { invited = (e.code === "unavailable") ? null : false; } // sem internet: abre com o que está no aparelho
  }
  if (currentUser !== user) return;
  if (invited === false) { $("#deniedEmail").textContent = email || "(sem e-mail)"; show("deniedScreen"); return; }
  show("appScreen");
  startSync(user.uid);
  checkUpdate();
}

// ---------- versão nova: aviso com botão Atualizar (opcional) ----------
// Android: baixa só a parte nova do app (sem APK) e reabre sozinho; quando a versão mexe na parte do Android, baixa o APK.
// PC: baixa o instalador novo por dentro do app, fecha e reabre já atualizado.
const SITE_URL = "https://danielnsantosdev.github.io/estante-mangas/";
const capCache = {};
const capPlugin = (nome) => capCache[nome] || (capCache[nome] = registerPlugin(nome));
// (calcula aqui mesmo: o isNativeApp lá de baixo ainda não existe neste ponto do código)
const noAndroid = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
if (noAndroid) confirmarSeNova().catch(() => {});   // a versão que acabou de ser baixada abriu direito: fica oficial
// para o teste automático do atualizador (roda num Android de testes no GitHub)
if (noAndroid) window.__estanteTesteAtualizar = async (v) => { const c = await baixarVersao(v, null); await abrirVersao(v, c); return c; };
let updateChecked = false;
async function checkUpdate() {
  if (updateChecked) return; updateChecked = true;
  if (!window.estanteNative && !isNativeApp) return;   // no navegador (iPhone) o site já se atualiza sozinho
  const mine = Number(window.APP_VERSION || 0);
  if (!mine) return;
  try {   // acabou de atualizar: avisa uma vez
    const antes = Number(localStorage.getItem("estante_versao_vista") || 0);
    if (antes && mine > antes) toast(`Atualizado para a v1.${mine} ✓`, 4000);
    localStorage.setItem("estante_versao_vista", String(mine));
  } catch (e) {}
  try {
    let latest = 0, info = {};
    if (isNativeApp) {
      const r = await fetch(SITE_URL + "versao.json?t=" + Date.now(), { cache: "no-store" });
      if (!r.ok) return;
      info = await r.json(); latest = Number(info.versao || 0);
    } else {
      const m = String(downloadUrl || "").match(/github\.com\/([^/]+)\/([^/]+)/); if (!m) return;
      const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
      if (!r.ok) return;
      latest = parseInt(String((await r.json()).tag_name || "").split(".").pop(), 10);
    }
    if (latest > mine) mostrarAtualizacao(latest, info);
  } catch (e) {}
}
function mostrarAtualizacao(latest, info) {
  const b = $("#banner");
  b.innerHTML = `<span class="updtx">📦 Tem versão nova do app (v1.${latest}).</span> <button type="button" class="btn primary updbtn" id="updBtn">Atualizar</button>`;
  b.classList.add("show", "upd");
  const tx = b.querySelector(".updtx"), bt = b.querySelector("#updBtn");
  const falhou = () => { tx.textContent = "Não consegui atualizar agora. Verifique a internet e tente de novo."; bt.disabled = false; bt.textContent = "Tentar de novo"; };
  const prog = (p) => { tx.textContent = `Baixando a v1.${latest}… ${Math.max(0, Math.min(100, Math.round(p || 0)))}%`; };
  const apk = (motivo) => {   // plano B: não abre sozinho; mostra o motivo e o botão
    tx.innerHTML = `Esta versão precisa do instalador.<small class="updmot">${esc(motivo || "")}</small>`;
    bt.disabled = false; bt.textContent = "Baixar instalador";
    bt.onclick = () => window.open(downloadUrl, "_blank");
  };
  bt.onclick = async () => {
    bt.disabled = true; bt.textContent = "Atualizando…"; prog(0);
    try {
      if (isNativeApp) {
        let build = 0;
        try { build = Number((await capPlugin("App").getInfo()).build || 0); } catch (e) {}
        if (build && build < Number(info.apkMin || 0)) { apk(`Motivo: o app instalado é o 1.${build} e esta versão exige o 1.${info.apkMin} ou mais novo.`); return; }
        const caminho = await baixarVersao(latest, prog);
        tx.textContent = "Pronto! Reabrindo…";
        await abrirVersao(latest, caminho);   // o app recarrega sozinho já na versão nova
      } else if (window.estanteNative && window.estanteNative.atualizar) {
        const ok = await window.estanteNative.atualizar(prog);   // baixa, fecha e reabre sozinho
        if (!ok) falhou();
      } else window.open(downloadUrl, "_blank");
    } catch (e) {
      falhou();
      const m = document.createElement("small"); m.className = "updmot"; m.textContent = "Motivo: " + String((e && e.message) || e).slice(0, 140); tx.appendChild(m);
      if (isNativeApp) {   // plano B sempre à mão: o instalador
        const l = document.createElement("a"); l.href = downloadUrl; l.target = "_blank"; l.className = "updmot"; l.textContent = "Ou baixe o instalador (APK) →"; tx.appendChild(l);
      }
    }
  };
}
async function fullSignOut() {
  // Sai da conta e apaga a cópia local dos dados neste aparelho.
  try { await signOut(auth); } catch (e) {}
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch (e) {}
  location.reload();
}
$("#retryBtn").addEventListener("click", () => currentUser && checkInvite(currentUser));
$("#deniedOut").addEventListener("click", fullSignOut);
$("#verifyOut").addEventListener("click", fullSignOut);

function startSync(uid) {
  col = collection(db, "users", uid, "mangas");
  colPriv = collection(db, "users", uid, "privados");
  extraUnsubs.forEach(f => { try { f(); } catch (e) {} }); extraUnsubs = [];
  extraUnsubs.push(onSnapshot(doc(db, "perfis", uid), (d) => {
    myProfile = d.exists() ? d.data() : null; updateMeBtn();
    // perfil antigo sem o campo "oculto", ou reativado pelo administrador: volta a aparecer
    if (myProfile && myProfile.apelido && (myProfile.oculto !== false || !myProfile.membroDesde) && !(d.metadata && d.metadata.fromCache))
      setDoc(doc(db, "perfis", uid), perfilData({})).catch(() => {});
  }, () => {}));
  extraUnsubs.push(onSnapshot(collection(db, "users", uid, "avaliacoes"), (snap) => {
    const m = {}; snap.forEach(d => { m[d.id] = (d.data() || {}).notas || {}; }); myAvals = m; updateBell();
  }, () => {}));
  extraUnsubs.push(onSnapshot(collection(db, "users", uid, "avisos"), (snap) => {
    myAvisos = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.em || 0) - (a.em || 0)); updateBell();
  }, () => {}));
  extraUnsubs.push(onSnapshot(query(collection(db, "amizades"), where("uids", "array-contains", uid)), (snap) => {
    amizades = snap.docs.map(d => ({ id: d.id, ...d.data() })); updateBell(); avisaSocial(); pintarAmigoVisita();
  }, () => {}));
  extraUnsubs.push(onSnapshot(query(collection(db, "salas"), where("membros", "array-contains", uid)), (snap) => {
    minhasSalas = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.criadaEm || 0) - (b.criadaEm || 0)); updateBell(); avisaSocial();
  }, () => {}));
  extraUnsubs.push(onSnapshot(query(collection(db, "salas"), where("convidados", "array-contains", uid)), (snap) => {
    convitesSala = snap.docs.map(d => ({ id: d.id, ...d.data() })); updateBell(); avisaSocial();
  }, () => {}));
  // ordenação da estante sincronizada entre os aparelhos (ex.: "Minha ordem" montada no celular vale no PC)
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "config", "estante"), (d) => {
    const v = d.exists() ? d.data() || {} : {};
    if (!d.metadata.fromCache) { cfgEstante = d.exists() ? v : null; espelharOrdem(); }
    if (!ORDENS.includes(v.sort) || !(Number(v.em) > sortEm())) return;
    ui.sort = v.sort; try { localStorage.setItem("estante-sort", v.sort); localStorage.setItem("estante-sort-em", String(v.em)); } catch (e) {}
    const sel = $("#sort"); if (sel) sel.value = v.sort; render();
  }, () => {}));
  iniciarDiario(uid);
  leitMes = { id: mesDe(Date.now()), m: {} };
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "leituras", leitMes.id), (d) => { const k = d.id; if (k === leitMes.id) leitMes = { id: k, m: (d.exists() && (d.data() || {}).m) || {} }; }, () => {}));
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "config", "spoiler"), (d) => { spoOff = (d.exists() && (d.data() || {}).off) || {}; }, () => {}));
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "config", "prefs"), (d) => { cfgPrefs = d.exists() ? d.data() || {} : {}; }, () => {}));
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "config", "musica"), (d) => { const v = (d.exists() && d.data()) || {}; musCfg = { lista: Array.isArray(v.lista) ? v.lista.slice(0, 5) : [], vol: Number.isFinite(v.vol) ? v.vol : 30 }; }, () => {}));
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "config", "favs"), (d) => { favs = new Set(((d.exists() && d.data().ids) || []).map(String)); if (loaded && !ui.visit) renderChips(); if (ui.filter === "fav") render(); }, () => {}));
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "config", "forum"), (d) => { forumDnd = !!(d.exists() && (d.data() || {}).dnd); updateBell(); }, () => {}));
  try { if (!localStorage.getItem(AVAL_KEY)) localStorage.setItem(AVAL_KEY, String(Date.now())); } catch (e) {}
  limparLixeira(uid);
  render();
  talvezTutorial(uid);
  carregarMarcos(uid);
  verNovidades(uid);
  setTimeout(atualizarAnimes, 20000);
  setTimeout(() => conferirSalas(true), 8000);
  setTimeout(reavaliarCapas18, 15000);
  const slowT = setTimeout(() => {
    if (!loaded) { loaded = true; render(); }
  }, 8000);
  // junta a estante pública (mangas) com a privada (privados) num mapa só
  const juntar = () => {
    const next = new Map();
    snapPub.forEach((v, k) => next.set(k, v));
    snapPriv.forEach((v, k) => next.set(k, v));
    for (const [id, it] of movendo) {
      const chegou = it.privado ? (snapPriv.has(id) && !snapPub.has(id)) : (snapPub.has(id) && !snapPriv.has(id));
      if (chegou) movendo.delete(id); else next.set(id, it);
    }
    for (const id of pending.keys()) { if (items.has(id)) next.set(id, items.get(id)); else next.delete(id); }
    items = next;
  };
  if (unsubPriv) { try { unsubPriv(); } catch (e) {} }
  unsubPriv = onSnapshot(colPriv, (snap) => {
    snapPriv = new Map(); snap.forEach(d => snapPriv.set(d.id, { id: d.id, ...d.data(), privado: true }));
    juntar(); render();
  }, () => {});
  unsub = onSnapshot(col, { includeMetadataChanges: true }, (snap) => {
    snapPub = new Map(); snap.forEach(d => snapPub.set(d.id, { id: d.id, ...d.data() }));
    juntar();
    netState = { pendingWrites: snap.metadata.hasPendingWrites, fromCache: snap.metadata.fromCache };
    if (!snap.metadata.fromCache || snap.size) { loaded = true; clearTimeout(slowT); }
    if (!snap.metadata.fromCache) setTimeout(checkNewChapters, 1500);
    if (!snap.metadata.fromCache) espelharOrdem();
    if (!snap.metadata.fromCache) converterCapitulosAntigos();
    render(); updateSync();
  }, (err) => {
    clearTimeout(slowT); loaded = true;
    const b = $("#banner");
    b.textContent = err.code === "permission-denied"
      ? "Acesso recusado pelo servidor: sua conta não está (ou não está mais) na lista de convidados."
      : "A sincronização parou. Feche e abra o app de novo.";
    b.classList.add("show"); render();
  });
}

// ---------- gravação ----------
const FIELDS = ["title", "chapter", "status", "link", "cover", "createdAt", "updatedAt", "lastReadAt"];
function safeCover(c) {
  c = String(c || "");
  if (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(c) && c.length <= 400000) return c;
  return /^https?:\/\//i.test(c) && c.length <= 2000 ? c : "";
}
// Limpa e valida um mangá antes de gravar (o servidor valida de novo).
// ---------- tags (opcionais, de 0 a 6 por mangá) ----------
const TAG_MAX = 6;
const TAG_GRUPOS = [
  { n: "História", c: "#1f9d55", t: ["Obra-prima", "Boa história", "História mediana", "História fraca", "Reviravoltas", "Final marcante", "Final ruim"] },
  { n: "Ritmo", c: "#2563eb", t: ["Avança rápido", "Ritmo equilibrado", "Ritmo lento", "Enrolado", "Viciante", "Repetitivo", "Muito diálogo"] },
  { n: "Personagens", c: "#c48a00", t: ["MC foda", "MC inteligente", "MC chato", "MC amadurece", "Do zero ao topo", "Desenvolvimento de personagem", "MC anti-herói", "MC frio e calculista", "Vilão marcante", "Bons secundários", "Elenco carismático", "Personagens rasos", "Sem mocinho"] },
  { n: "Lutas", c: "#ea580c", g: ["Ação", "Artes marciais"], t: ["Lutas épicas", "Boas lutas", "Lutas táticas", "Lutas arrastadas", "Lutas fracas"] },
  { n: "Cara da obra", c: "#e0312b", g: ["Ação", "Terror", "Mistério", "Suspense", "Psicológico", "Thriller"], t: ["Ação frenética", "Bem movimentada", "Violento", "Psicológico", "Épico", "Estratégico", "Política", "Tenso", "Assustador", "Realista", "Exagerado", "Descontraído", "Relaxante"] },
  { n: "Arte e mundo", c: "#7c3aed", g: ["Fantasia", "Aventura", "Ficção científica", "Sobrenatural"], t: ["Arte bonita", "Arte feia", "Mundo incrível", "Mundo genérico"] },
  { n: "Emoção", c: "#0e9f9a", g: ["Drama", "Comédia", "Slice of Life", "Cotidiano"], t: ["Emocionante", "Triste", "Trágico", "Me fez chorar", "Drama pesado", "Drama leve", "Leve e divertido", "Hilário"] },
  { n: "Romance", c: "#db2777", g: ["Romance"], t: ["Romance lento", "Romance rápido", "Romance maduro", "Casal com química", "Triângulo amoroso"] },
  { n: "Esporte", c: "#8a4b12", g: ["Esportes", "Esporte"], t: ["Trabalho em equipe", "Inspirador", "Rivalidade forte", "Jogos eletrizantes"] },
];
const TAG_COR = {}; TAG_GRUPOS.forEach(g => g.t.forEach(t => TAG_COR[t] = g.c));
const limparTags = (l) => [...new Set((Array.isArray(l) ? l : []).map(String).filter(t => TAG_COR[t]))].slice(0, TAG_MAX);
// ordem dos grupos no editor: História, Ritmo e Personagens primeiro; depois os que combinam com os gêneros da obra; depois o resto
function gruposDaObra(generos) {
  const gs = new Set((generos || []).map(String));
  const fixos = TAG_GRUPOS.filter(g => !g.g), resto = TAG_GRUPOS.filter(g => g.g);
  return [...fixos, ...resto.filter(g => g.g.some(x => gs.has(x))), ...resto.filter(g => !g.g.some(x => gs.has(x)))];
}
const FIO_TAG = `<svg class="tfio" viewBox="0 0 34 30" preserveAspectRatio="none" aria-hidden="true"><path d="M32 22 C 24 22, 18 26, 10 22 C 4 19, 2 12, 8 9"/></svg>`;
const etiquetaTag = (t) => `<span class="tetq" style="--c:${TAG_COR[t] || "#888"}">${FIO_TAG}<span class="tcorpo"><span>${esc(t)}</span></span></span>`;
function tagsLinhaHTML(it) {
  const l = limparTags(it && it.tags);
  return l.length ? `<div class="tagrow"><span class="tagrot">Tags:</span><div class="tagsx">${l.map(etiquetaTag).join("")}</div></div>` : "";
}
function clean(it) {
  const now = Date.now();
  const o = {
    title: String(it.title || "").trim().slice(0, 120) || "Sem nome",
    titulo2: String(it.titulo2 || "").trim().slice(0, 200),
    alias: String(it.alias || "").trim().slice(0, 1000),
    catId: /^((al|mal)[0-9]{1,10}|md[0-9a-f]{32})$/.test(String(it.catId || "")) ? String(it.catId) : "",
    chapter: Math.min(99999, parseCap(it.chapter)),
    status: stOf(it),
    link: fixLink(it.link).slice(0, 2000),
    cover: safeCover(it.cover),
    nota: parseNota(it.nota),
    comentario: String(it.comentario || "").trim().slice(0, 300),
  };
  if (it.capUrl && fixLink(it.link)) { o.capUrl = String(it.capUrl).slice(0, 600); o.capUrlN = Number(it.capUrlN) || 0; }
  if (it.capTpl && fixLink(it.link)) { o.capTpl = String(it.capTpl).slice(0, 500); o.capSep = String(it.capSep || ".").slice(0, 1); }
  if (Number.isFinite(Number(it.ordem)) && it.ordem !== "" && it.ordem != null) o.ordem = Number(it.ordem);   // posição escolhida arrastando ("Minha ordem") no "Todos"
  // posição própria dentro do filtro do status (Lendo, Na fila...): cada filtro tem a sua ordem
  if (Number.isFinite(Number(it.ordemS)) && it.ordemS !== "" && it.ordemS != null && STATUS[it.ordemSt]) { o.ordemS = Number(it.ordemS); o.ordemSt = it.ordemSt; }
  if (Number(it.capaHD) > 0 && String(it.cover || "").startsWith("data:")) o.capaHD = Number(it.capaHD);   // capa Quad HD guardada à parte (capasHD)
  if (it.capa18) o.capa18 = true;   // capa com conteúdo adulto: o mangá não pode ficar público
  { const tg = limparTags(it.tags); if (tg.length) o.tags = tg; }
  for (const k of ["createdAt", "updatedAt", "lastReadAt"]) { const n = Number(it[k]); o[k] = isFinite(n) && n > 0 ? n : now; }
  return o;
}
const strip = (it) => clean(it);
function scheduleWrite(id, delay = 500) {
  clearTimeout(pending.get(id));
  pending.set(id, setTimeout(() => flush(id), delay));
  updateSync();
}
function flush(id) {
  pending.delete(id);
  const it = items.get(id);
  // O Firestore guarda no aparelho na hora e envia quando houver internet.
  const p = it ? setDoc(doc(it.privado ? colPriv : col, id), strip(it)) : deleteDoc(doc(col, id));
  const nome = it ? `“${it.title}”` : "a exclusão";
  p.catch(e => {
    if (e.code === "invalid-argument" || e.code === "resource-exhausted") toast(`Não consegui salvar ${nome}: a imagem da capa é grande demais.`, 5000);
    else if (e.code === "permission-denied" && it) {
      // recusa por ser uma gravação velha (o outro aparelho já salvou algo mais novo): fica a do servidor, sem alarde
      getDoc(doc(it.privado ? colPriv : col, id)).then(sv => {
        const su = sv.exists() ? Number((sv.data() || {}).updatedAt) || 0 : 0;
        if (!(su > (Number(it.updatedAt) || 0))) toast(`O servidor recusou salvar ${nome}. Tente de novo; se continuar, me avise.`, 5000);
      }).catch(() => {});
    }
    else if (e.code === "permission-denied") toast(`O servidor recusou salvar ${nome}. Tente de novo; se continuar, me avise.`, 5000);
    else toast(`Não consegui salvar ${nome}. Tente de novo.`, 4000);
  });
  updateSync();
}
// troca entre visível e privado: muda o mangá de coleção (de uma vez só)
function trocarPrivado(id, privado) {
  const it = items.get(id); if (!it || !!it.privado === !!privado) return;
  if (!privado && bloqueioPublico(it)) { toast(MSG_BLOQ[bloqueioPublico(it)], 5000); return; }
  clearTimeout(pending.get(id)); pending.delete(id);
  const novo = { ...it, privado: !!privado, updatedAt: Date.now() };
  if (!privado) delete novo.privado;
  items.set(id, novo); movendo.set(id, novo); render();
  const b = writeBatch(db);
  b.set(doc(privado ? colPriv : col, id), strip(novo));
  b.delete(doc(privado ? col : colPriv, id));
  b.commit().then(() => toast(privado ? "Privado: só você vê este mangá." : "Visível: aparece na sua estante pública.", 2600))
    .catch(() => { movendo.delete(id); toast("Não foi possível mudar agora. Verifique a internet.", 3500); });
}
// v1.150: capítulo com parte antes era decimal de uma casa (175.5); agora é capítulo + parte/1000.
// Um valor de uma casa só pode ser do jeito antigo, então a conversão não se repete.
function converterCapitulosAntigos() {
  for (const it of items.values()) {
    const p = {};
    const novo = (v) => { const n = Number(v) || 0, f = n - Math.floor(n); return f >= 0.0995 ? capNum(...capPartes(n)) : null; };
    const c = novo(it.chapter); if (c != null) p.chapter = c;
    const u = novo(it.capUrlN); if (u != null) p.capUrlN = u;
    if (Object.keys(p).length) commit(it.id, p);
  }
}
let reconfT = 0;
const reconferir = () => { clearTimeout(reconfT); reconfT = setTimeout(() => { if (!checkStarted) return; checkStarted = false; checkNewChapters(); }, 2500); };
function commit(id, patch, antesEditor) {
  const old = items.get(id); if (!old) return;
  registrarLeitura(antesEditor || old, patch);
  if (patch.link && patch.link !== old.link) reconferir();
  const antes = nConcluidos();
  if (patch.status === "concluido" && stOf(old) !== "concluido") reflexoPendente.add(id);
  items.set(id, { ...old, ...patch, updatedAt: Date.now() });
  render(); scheduleWrite(id);
  checarMarco(antes, id);
}
function create(data) {
  const id = doc(col).id; const now = Date.now();
  if (data.link) reconferir();
  if (!data.privado) delete data.privado;
  // "Mangá novo entra no fim": ganha a última posição da "Minha ordem" do Todos e do filtro do status dele
  // (quem substitui um mangá que já existia traz a posição dele e não entra aqui)
  if (novoEntra() === "fim" && data.createdAt == null && data.ordem == null) {
    const st = data.status || "fila";
    let mx = -Infinity, mxS = -Infinity;
    for (const x of items.values()) {
      if (Number.isFinite(x.ordem)) mx = Math.max(mx, x.ordem);
      if (x.ordemSt === st && Number.isFinite(x.ordemS)) mxS = Math.max(mxS, x.ordemS);
    }
    data = { ...data, ordem: Number.isFinite(mx) ? mx + 1 : items.size, ordemS: Number.isFinite(mxS) ? mxS + 1 : items.size, ordemSt: st };
  }
  const antes = nConcluidos();
  items.set(id, { id, createdAt: now, updatedAt: now, lastReadAt: now, ...data });
  render(); scheduleWrite(id, 0);
  checarMarco(antes, id);
  return id;
}
function remove(id) {
  // Não apaga de vez: vai para a lixeira por 30 dias
  const it = items.get(id); if (!it) return;
  clearTimeout(pending.get(id)); pending.delete(id);
  items.delete(id); render();
  const b = writeBatch(db);
  b.set(doc(db, "users", currentUser.uid, "lixeira", id), { ...clean(it), ...(it.privado ? { privado: true } : {}), excluidoEm: Date.now() });
  b.delete(doc(it.privado ? colPriv : col, id));
  b.commit().catch(() => toast("Não foi possível mover para a lixeira agora."));
}

// ---------- capítulos novos (confere ao abrir o app) ----------
// Guarda, por aparelho, o último capítulo encontrado no site e o que já foi "visto" (ao tocar em Ler).
const CHK_KEY = "estante-chk-v1";
let chk = {};
try { chk = JSON.parse(localStorage.getItem(CHK_KEY) || "{}") || {}; } catch (e) { chk = {}; }
const saveChk = () => { try { localStorage.setItem(CHK_KEY, JSON.stringify(chk)); } catch (e) {} };
// v1.149: antes o número vinha também das listas de outros mangás da página (ex.: +1014). Apaga o que foi lido
// e confere de novo na primeira abertura.
try { if (!localStorage.getItem("estante-chk-fix3")) { for (const c of Object.values(chk)) if (c) delete c.t; saveChk(); localStorage.setItem("estante-chk-fix3", "1"); } } catch (e) {}
try { if (!localStorage.getItem("estante-chk-fix2")) { for (const c of Object.values(chk)) { if (!c) continue; delete c.latest; delete c.seen; delete c.anim; delete c.etqVisto; delete c.t; } saveChk(); localStorage.setItem("estante-chk-fix2", "1"); } } catch (e) {}
const canFetchSites = () => !!(window.estanteNative || isNativeApp);
async function fetchPage(url) {
  // PC: pede ao app (Electron). Celular: usa o acesso nativo do Android só para esta consulta,
  // sem mexer na conexão do banco de dados.
  const nativeHttp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorHttp;
  const job = window.estanteNative ? window.estanteNative.fetchText(url)
    : nativeHttp ? nativeHttp.request({ url, method: "GET", headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36" }, responseType: "text" })
        .then(r => { if (r.status >= 400) throw new Error("http " + r.status); return typeof r.data === "string" ? r.data : JSON.stringify(r.data || ""); })
    : fetch(url, { headers: { Accept: "text/html" } }).then(r => { if (!r.ok) throw new Error("http " + r.status); return r.text(); });
  return Promise.race([job, new Promise((_, rej) => setTimeout(() => rej(new Error("tempo")), 15000))]);
}
// Lê os capítulos da página da obra, contando SÓ os links que são daquela obra (dentro do endereço dela).
// Listas de outros mangás nas laterais ("Populares", "Atualizados") são ignoradas.
// Devolve { max, partes }: partes = capítulos que o site só tem divididos (ex.: 175 só existe como 175-1, 175-5…)
// → { 175: "<link da primeira parte>" }.
function capitulosDaObra(html, obraUrl) {
  let base; try { base = new URL(obraUrl); } catch (e) { return { max: null, partes: {} }; }
  const obraPath = base.pathname.replace(/\/$/, "");
  const slug = obraPath.split("/").filter(Boolean).pop() || "";
  const freak = (obraPath.match(/\/Manga\/([^/]+)$/i) || [])[1];
  const daObra = (u) => u.origin === base.origin && ((obraPath && u.pathname.startsWith(obraPath + "/")) || (slug.length >= 4 && u.pathname.includes("/" + slug)) || (freak && u.pathname.startsWith("/Read1_" + freak + "_")));
  const achados = new Map();   // número → link
  const add = (n, href) => { n = capDeTexto(n); if (n != null && n > 0 && n < 100000 && !achados.has(n)) achados.set(n, href); };
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), base); } catch (e) { continue; }
    if (!daObra(u)) continue;
    const href = u.href;
    const h = u.pathname.match(/(?:^|[/_-])(?:cap(?:itulo)?|chapter|chap|ch)[-_/.]?(\d{1,5})(?:[-.](\d{1,3}))?\/?$/i) || (freak && u.pathname.match(/_(\d{1,5})(?:[.](\d{1,3}))?$/));
    if (h) { add(h[2] ? h[1] + "-" + h[2] : h[1], href); continue; }
    const t = m[2].replace(/<[^>]+>/g, " ").match(/(?:cap[íi]tulo|cap\.|chapter|ch\.)\s*(\d{1,5}(?:(?:[.,:_-]|\s?\()\d{1,3}\)?)?)(?!\d)/i);   // sites com código no link (ex.: Nexus): o número vem do texto do link
    if (t) add(t[1], href);
  }
  let max = null; for (const n of achados.keys()) if (max === null || n > max) max = n;
  const partes = {};
  for (const [n, href] of achados) {
    const i = Math.floor(n); if (n === i || achados.has(i)) continue;
    const atual = partes[i]; if (!atual || n < atual.n) partes[i] = { n, href };
  }
  for (const k of Object.keys(partes)) partes[k] = partes[k].href;
  return { max, partes, todos: [...achados.entries()].sort((a, b) => a[0] - b[0]) };
}
// molde do link de capítulo: o salvo no mangá (vale em todos os aparelhos) ou o que este aparelho descobriu
const moldeDe = (it) => {
  const m = it.capTpl ? { t: it.capTpl, s: it.capSep || "." } : (chk[it.id] && chk[it.id].tpl && chk[it.id].tplLink === fixLink(it.link) ? { t: chk[it.id].tpl, s: chk[it.id].sep || "." } : moldeDireto(fixLink(it.link)));
  return m && moldeValido(m, fixLink(it.link)) ? m : null;
};
let checkStarted = false;
async function checkNewChapters() {
  if (checkStarted || !canFetchSites()) return; checkStarted = true;
  const now = Date.now();
  const list = [...items.values()].filter(it => ehPaginaDeObra(fixLink(it.link)) && !siteManual(fixLink(it.link))).filter(it => fixLink(it.link) && stOf(it) !== "concluido" && (!(chk[it.id] && now - (chk[it.id].t || 0) < 3 * 3600e3) || (chk[it.id].mapaLink !== fixLink(it.link) && !SITES_LEITURA.some(x => x.api && fixLink(it.link).startsWith(x.url))) || (!moldeDe(it) && !(chk[it.id] && chk[it.id].semTpl === fixLink(it.link)))));
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const it = list[i++];
      try {
        const stApi = SITES_LEITURA.find(x => x.api && fixLink(it.link).startsWith(x.url));
        let n;
        if (stApi) n = await ultimoCapApi(fixLink(it.link), httpSite);   // site com busca própria: o último capítulo vem dela
        else {
        const html = await fetchSite(fixLink(it.link));
        const lido = capitulosDaObra(html, fixLink(it.link)); n = lido.max;
        { const c1 = chk[it.id] || {}; if (Object.keys(lido.partes).length) c1.partes = lido.partes; else delete c1.partes;
          // mapa dos capítulos do site (o "+"/"−" seguem ele); o link só é guardado quando não dá para montar pelo número
          if (lido.todos.length) { const md = moldeDe(it) || (c1.tpl && c1.tplLink === fixLink(it.link) ? { t: c1.tpl, s: c1.sep } : null);
            c1.mapa = lido.todos.map(([n]) => n); c1.mapaLk = {}; for (const [n, h] of lido.todos) if (!md || linkCapitulo(md, n) !== h) c1.mapaLk[n] = h;
            c1.mapaLink = fixLink(it.link); }
          chk[it.id] = c1; }
        if (!it.capTpl) { const m = moldeCapitulo(html, fixLink(it.link)); const c0 = chk[it.id] || {}; if (m) { c0.tpl = m.t; c0.sep = m.s; c0.tplLink = fixLink(it.link); delete c0.semTpl; } else c0.semTpl = fixLink(it.link); chk[it.id] = c0; saveChk(); render(); }
        }
        if (chk[it.id] && chk[it.id].falhas) { delete chk[it.id].falhas; saveChk(); render(); }   // voltou a funcionar
        if (n == null) continue;
        reportarCapSite(it, n);
        const c = chk[it.id] || {};
        if (c.seen == null) c.seen = n;      // primeira vez: só marca a referência
        c.latest = n; c.t = Date.now(); chk[it.id] = c;
        saveChk(); render();
      } catch (e) {
        // Só conta como "link com problema" quando a página não existe (404/410) ou o endereço não responde.
        // Site que bloqueia leitura automática (403, 429, 5xx) não gera aviso: ele abre normal no navegador.
        const m = String((e && e.message) || ""); const cod = Number((m.match(/http (\d{3})/) || [])[1] || 0);
        if (cod && cod !== 404 && cod !== 410) continue;
        const c = chk[it.id] || {}; const dia = new Date().toISOString().slice(0, 10);
        c.falhas = [...new Set([...(c.falhas || []), dia])].slice(-3); c.t = Date.now(); chk[it.id] = c;
        saveChk(); render();
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
// O que o aparelho viu no site (último capítulo e o dia em que apareceu) vai para capSites/{obra}: a rotina do
// GitHub junta com o que ela mesma consegue ler (Mangá Livre e MangaFreak) para a ficha da obra.
const capSiteVisto = {};
function reportarCapSite(it, n) {
  try {
    const st = siteDe(fixLink(it.link)); if (!st || st.manual || !it.catId || !(n > 0)) return;
    const k = it.catId + ":" + st.id; if (capSiteVisto[k] === n) return; capSiteVisto[k] = n;
    const ref = doc(db, "capSites", it.catId);
    getDoc(ref).then(d => {
      const v = (d.exists() && (d.data() || {})[st.id]) || {};
      if (v.n === n && Date.now() - (v.t || 0) < 12 * 3600e3) return;
      const hn = Array.isArray(v.hn) ? [...v.hn] : [], he = Array.isArray(v.he) ? [...v.he] : [];
      const novo = !(v.n >= n);
      if (novo) { hn.unshift(n); he.unshift(Date.now()); }
      return setDoc(ref, { [st.id]: { n: Math.max(n, v.n || 0), em: novo ? Date.now() : (v.em || Date.now()), t: Date.now(), hn: hn.slice(0, 12), he: he.slice(0, 12) } }, { merge: true });
    }).catch(() => {});
  } catch (e) {}
}
// link com problema: falhou em 2 dias diferentes seguidos, sem funcionar no meio
const linkComProblema = (it) => { const c = chk[it.id]; return !!(c && c.falhas && c.falhas.length >= 2 && fixLink(it.link)); };
// capítulos acumulados: quanto falta do capítulo em que a pessoa está até o último lançado no site
// (aparece enquanto ela estiver atrás; some quando chega no último e volta quando lançar o próximo)
// "+" e "−" seguem os capítulos que o site tem (175 → 175.1 → … → 175.23 → 176). Sem mapa, ou se o mapa
// pular demais (site que só mostra parte da lista), vale o normal: próximo/anterior inteiro.
function capVizinho(it, dir) {
  const c = Number(it.chapter) || 0, m = chk[it.id] && chk[it.id].mapaLink === fixLink(it.link) ? chk[it.id].mapa : null;
  const normal = dir > 0 ? Math.floor(c) + 1 : Math.max(0, Math.ceil(c) - 1);
  if (!m || !m.length) return normal;
  if (dir > 0) { const n = m.find(x => x > c + 1e-9); return n != null && n < Math.floor(c) + 2 ? n : normal; }
  let n = null; for (const x of m) if (x < c - 1e-9) n = x;
  return n != null && n >= Math.ceil(c) - 2 ? n : normal;
}
const linkDoMapa = (it) => { const c = chk[it.id]; return c && c.mapaLk && c.mapaLink === fixLink(it.link) ? c.mapaLk[Number(it.chapter)] || "" : ""; };
function acumulados(it) {
  const c = chk[it.id]; const cur = Number(it.chapter) || 0;
  if (!c || c.latest == null) return 0;
  return c.latest > cur ? Math.ceil(c.latest - cur) : 0;
}
const etqAcum = (n) => "+" + n + (n === 1 ? " CAPÍTULO" : " CAPÍTULOS");
// A etiqueta "+N CAPÍTULOS" aparece só na ordenação "Mais acumulados"
const etiquetaCards = (it) => ui.sort === "acum" ? acumulados(it) : 0;
function unreadBadge(it) {
  const c = chk[it.id]; const cur = Number(it.chapter) || 0;
  if (!c || c.latest == null || c.seen == null) return 0;
  return (c.latest > c.seen && c.latest > cur) ? Math.ceil(c.latest - cur) : 0;
}

// ---------- catálogo: AniList (principal) + MyAnimeList (reserva) + MangaDex (português) ----------
async function httpReq(url, { method = "GET", headers = {}, body } = {}) {
  if (window.estanteNative && window.estanteNative.http) return window.estanteNative.http({ url, method, headers, body });
  const nh = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorHttp;
  if (nh) {
    const r = await nh.request({ url, method, headers, data: body ? JSON.parse(body) : undefined, responseType: "text" });
    if (r.status >= 400) throw new Error("http " + r.status);
    return typeof r.data === "string" ? r.data : JSON.stringify(r.data);
  }
  const r = await fetch(url, { method, headers, body });
  if (!r.ok) throw new Error("http " + r.status);
  return r.text();
}
const httpJSON = async (url, opt) => JSON.parse(await httpReq(url, opt));

// ---------- Celular: sites que recusam o acesso direto do Android ----------
// Alguns sites respondem ao Chrome, mas não ao acesso "direto" do Android. Para eles, a consulta passa
// por uma janela invisível do Chrome aberta no próprio site (o mesmo pedido que a busca do site faz).
// O app lembra quais sites precisam disso. No PC nada muda.
const ehAndroidApp = () => !window.estanteNative && !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const NAV_KEY = "estante-sites-nav";
let sitesNav; try { sitesNav = new Set(JSON.parse(localStorage.getItem(NAV_KEY) || "[]")); } catch (e) { sitesNav = new Set(); }
async function viaNavegador(url, { method = "GET", headers = {}, body } = {}) {
  const p = plugLeitor(); if (!p) throw new Error("sem navegador");
  const u = new URL(url); const h = { ...headers };
  ["User-Agent", "Origin", "Referer", "Accept-Language"].forEach(k => delete h[k]);
  const script = `fetch(${JSON.stringify(u.pathname + u.search)},{method:${JSON.stringify(method)},headers:${JSON.stringify(h)},credentials:"include"${body != null ? `,body:${JSON.stringify(body)}` : ""}}).then(function(r){if(!r.ok)throw new Error("http "+r.status);return r.text();})`;
  const r = await p.buscar({ origem: u.origin + "/", script, limite: 15000 });
  if (!r || !r.ok) throw new Error((r && r.valor) || "falhou");
  return r.valor;
}
function comNavegador(fn) {
  return async (url, opt) => {
    if (!ehAndroidApp()) return fn(url, opt);
    let o; try { o = new URL(url).origin; } catch (e) { return fn(url, opt); }
    if (sitesNav.has(o)) return viaNavegador(url, opt);
    try { return await fn(url, opt); }
    catch (e) {
      if (/http 404|http 410/.test(String(e && e.message))) throw e;   // página que não existe: não é recusa
      const r = await viaNavegador(url, opt).catch((e2) => { throw new Error(`${(e && e.message) || e} | janela: ${(e2 && e2.message) || e2}`); });
      sitesNav.add(o); try { localStorage.setItem(NAV_KEY, JSON.stringify([...sitesNav])); } catch (e2) { }
      return r;
    }
  };
}
const fetchSite = comNavegador((url) => fetchPage(url));
const httpSite = comNavegador((url, opt) => httpReq(url, opt));
// Gêneros sempre em português (o que não estiver na lista não aparece)
const GENEROS = {
  "Action": "Ação", "Adventure": "Aventura", "Comedy": "Comédia", "Drama": "Drama", "Ecchi": "Ecchi", "Fantasy": "Fantasia",
  "Horror": "Terror", "Mahou Shoujo": "Garota mágica", "Mecha": "Mecha", "Music": "Música", "Mystery": "Mistério",
  "Psychological": "Psicológico", "Romance": "Romance", "Sci-Fi": "Ficção científica", "Slice of Life": "Cotidiano",
  "Sports": "Esportes", "Supernatural": "Sobrenatural", "Thriller": "Suspense", "Suspense": "Suspense", "Avant Garde": "Vanguarda",
  "Award Winning": "Premiado", "Boys Love": "Yaoi (BL)", "Girls Love": "Yuri (GL)", "Gourmet": "Culinária", "Shounen": "Shounen",
  "Seinen": "Seinen", "Shoujo": "Shoujo", "Josei": "Josei", "Isekai": "Isekai", "Historical": "Histórico", "Martial Arts": "Artes marciais",
  "Military": "Militar", "School": "Escolar", "Super Power": "Superpoderes", "Harem": "Harém", "Reverse Harem": "Harém reverso",
  "Reincarnation": "Reencarnação", "Time Travel": "Viagem no tempo", "Workplace": "Trabalho", "Survival": "Sobrevivência",
  "Love Polygon": "Triângulo amoroso", "Vampire": "Vampiros", "Mythology": "Mitologia", "Gore": "Violência explícita",
  "Detective": "Detetive", "Samurai": "Samurais", "Space": "Espaço", "Strategy Game": "Estratégia", "Video Game": "Videogame",
  "Villainess": "Vilã", "Iyashikei": "Iyashikei", "Adult Cast": "Elenco adulto", "Anthropomorphic": "Antropomórfico",
  "CGDCT": "Garotas fofas", "Childcare": "Criação de filhos", "Combat Sports": "Esportes de combate", "Delinquents": "Delinquentes",
  "Educational": "Educativo", "Gag Humor": "Humor", "High Stakes Game": "Jogos de alto risco", "Idols (Female)": "Ídolos",
  "Idols (Male)": "Ídolos", "Medical": "Medicina", "Organized Crime": "Crime organizado", "Otaku Culture": "Cultura otaku",
  "Performing Arts": "Artes cênicas", "Pets": "Animais de estimação", "Racing": "Corrida", "Romantic Subtext": "Romance sutil",
  "Showbiz": "Mundo artístico", "Team Sports": "Esportes em equipe", "Visual Arts": "Artes visuais", "Urban Fantasy": "Fantasia urbana",
  "Magical Sex Shift": "Troca de gênero", "Crossdressing": "Crossdressing", "Memoir": "Memórias", "Kids": "Infantil",
};
const generosPT = (lista) => [...new Set((lista || []).map(g => GENEROS[g]).filter(Boolean))].slice(0, 12);
const TIPO = { JP: "Mangá", KR: "Manhwa", CN: "Manhua", TW: "Manhua" };
const decodeHTML = (s) => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };
function limpaSinopse(s) {
  return decodeHTML(String(s || "")).split(/\n\s*(?:-{3,}|_{3,}|\*{3,})\s*(?:\n|$)/)[0]   // o que vem depois de "---" são links (trailers, livros, traduções)
    .replace(/^\s*[-*>]\s*\[[^\]]*\]\([^)]*\).*$/gm, "").replace(/\[([^\]]*)\]\(https?:[^)]*\)/g, "$1")
    .replace(/\s+(Observação|Obs\.|Note)\s*:[^\n]*$/i, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/~!.*?!~/gs, "")
    .replace(/\((Source|Fonte)[^)]*\)/gi, "").replace(/\[Written by[^\]]*\]/gi, "").replace(/__|\*\*/g, "")
    .replace(/\n{3,}/g, "\n\n").trim().slice(0, 3500);
}
// ---------- anime: o AniList liga cada mangá às adaptações em anime ----------
async function buscaAniList(q) {
  try { return await buscaAniList1(q); }
  catch (e) { await new Promise(r => setTimeout(r, 2500)); return buscaAniList1(q); }
}
async function buscaAniList1(q) {
  const query = `query($q:String){Page(perPage:10){media(search:$q,type:MANGA,isAdult:false,sort:SEARCH_MATCH){id idMal title{romaji english native} synonyms coverImage{large} genres description(asHtml:false) countryOfOrigin format startDate{year}}}}`;
  const j = await httpJSON("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables: { q } }) });
  return ((j.data && j.data.Page && j.data.Page.media) || []).filter(m => m.format !== "NOVEL").map(m => ({
    key: m.idMal ? "mal" + m.idMal : "al" + m.id, alId: m.id, malId: m.idMal || null,
    original: (m.title.romaji || m.title.english || "").trim(), ingles: (m.title.english || "").trim(),
    capa: (m.coverImage && m.coverImage.large) || "", generos: generosPT(m.genres), desc: m.description || "",
    tipo: TIPO[m.countryOfOrigin] || "Mangá", sinonimos: (m.synonyms || []).filter(x => typeof x === "string"),
    nativo: (m.title.native || "").trim(), ano: (m.startDate && m.startDate.year) || null,
  }));
}
// MangaDex: obras que o AniList não tem (ex.: The Beginning After the End) entram por aqui
async function buscaMangaDex(q) {
  const j = await httpJSON(`https://api.mangadex.org/manga?limit=10&title=${encodeURIComponent(q)}&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive&order[relevance]=desc`);
  return ((j && j.data) || []).map(m => {
    const a = m.attributes || {}, l = a.links || {}, alts = a.altTitles || [];
    const en = ((a.title || {}).en || (alts.find(t => t.en) || {}).en || Object.values(a.title || {})[0] || "").trim();
    const cov = (m.relationships || []).find(x => x.type === "cover_art"), arq = cov && cov.attributes && cov.attributes.fileName;
    const mal = /^\d+$/.test(String(l.mal || "")) ? +l.mal : null, al = /^\d+$/.test(String(l.al || "")) ? +l.al : null;
    return {
      key: mal ? "mal" + mal : "md" + String(m.id || "").replace(/-/g, "").toLowerCase(), alId: al, malId: mal,
      original: en, ingles: en, capa: arq ? `https://uploads.mangadex.org/covers/${m.id}/${arq}.512.jpg` : "",
      generos: generosPT((a.tags || []).filter(t => t.attributes && ["genre", "theme"].includes(t.attributes.group)).map(t => (t.attributes.name || {}).en)),
      desc: (a.description || {}).en || "", tipo: { ko: "Manhwa", zh: "Manhua", "zh-hk": "Manhua" }[a.originalLanguage] || "Mangá",
      sinonimos: alts.flatMap(t => Object.values(t)).filter(x => typeof x === "string"), ano: a.year || null,
      nomePT: (alts.find(t => t["pt-br"]) || {})["pt-br"] || "", outros: alts.flatMap(t => Object.values(t)), md: true,
    };
  }).filter(r => r.original && /^((al|mal)\d+|md[0-9a-f]{32})$/.test(r.key));
}
async function buscaMAL(q) {
  const j = await httpJSON(`https://api.jikan.moe/v4/manga?q=${encodeURIComponent(q)}&limit=10&sfw=true`);
  return (j.data || []).filter(m => !/novel/i.test(m.type || "")).map(m => ({
    key: "mal" + m.mal_id, alId: null, malId: m.mal_id,
    original: (m.title || "").trim(), ingles: (m.title_english || "").trim(),
    capa: (m.images && m.images.jpg && m.images.jpg.large_image_url) || "",
    generos: generosPT([...(m.genres || []), ...(m.themes || []), ...(m.demographics || [])].map(g => g.name)),
    desc: m.synopsis || "", tipo: /manhwa/i.test(m.type || "") ? "Manhwa" : /manhua/i.test(m.type || "") ? "Manhua" : "Mangá",
    sinonimos: [...(m.title_synonyms || []), ...((m.titles || []).map(t => t.title))].filter(x => typeof x === "string"),
  }));
}
async function buscaCatalogo(q) { return buscaGeral(q); }   // a mesma busca completa da lupa
// Tradução automática (inglês → português), em pedaços de até ~450 caracteres
async function traduzPT(texto) {
  texto = String(texto || "").trim(); if (!texto) return "";
  const partes = []; let atual = "";
  for (const frase of texto.split(/(?<=[.!?])\s+|\n+/)) {
    if ((atual + " " + frase).length > 450) { if (atual) partes.push(atual); atual = frase.slice(0, 450); }
    else atual = atual ? atual + " " + frase : frase;
  }
  if (atual) partes.push(atual);
  const out = [];
  for (const p of partes) {
    const j = await httpJSON(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(p)}&langpair=en|pt-BR`);
    const t = j && j.responseData && j.responseData.translatedText;
    if (!t || Number(j.responseStatus) !== 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID/i.test(t)) throw new Error("tradução indisponível");
    out.push(decodeHTML(t));
  }
  return out.join(" ").replace(/\s+\n/g, "\n").trim();
}
// Procura no MangaDex o mesmo mangá, para pegar nome e sinopse em português quando existirem
async function mangaDexPT(r) {
  try {
    const j = await httpJSON(`https://api.mangadex.org/manga?limit=10&title=${encodeURIComponent(r.original)}&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic`);
    const m = (j.data || []).find(x => { const l = (x.attributes && x.attributes.links) || {}; return (r.alId && String(l.al) === String(r.alId)) || (r.malId && String(l.mal) === String(r.malId)); });
    if (!m) return {};
    const alts = m.attributes.altTitles || [];
    const alt = alts.find(t => t["pt-br"]);
    const nomes = [...Object.values(m.attributes.title || {}), ...alts.filter(t => t["pt-br"] || t.en || t["ja-ro"] || t["ko-ro"] || t["zh-ro"]).flatMap(t => Object.values(t))];
    return { titulo: alt ? alt["pt-br"] : "", sinopse: (m.attributes.description || {})["pt-br"] || "", nomes, rating: m.attributes.contentRating || "" };
  } catch (e) { return {}; }
}
const catCache = {};
async function lerCatalogo(key) {
  if (!key) return null;
  if (catCache[key]) return catCache[key];
  try { const d = await getDoc(doc(db, "catalogo", key)); if (d.exists()) return (catCache[key] = d.data()); } catch (e) {}
  return null;
}
// Nome mais conhecido: mangá japonês → nome em inglês (ou o japonês); manhwa/manhua → português (ou inglês)
function nomePopular(c) {
  const jp = !c.tipo || c.tipo === "Mangá";
  if (!c.nomes) return String(c.titulo2 || c.titulo || "").trim().slice(0, 120);   // catálogo antigo, sem a lista de nomes
  const ord = jp ? [c.nomeEN, c.titulo, c.nomePT] : [c.nomePT, c.nomeEN, c.titulo];
  return String(ord.find(x => x && String(x).trim()) || c.titulo || "").trim().slice(0, 120);
}
// segundo nome (o menor, embaixo): o nome conhecido do catálogo que for diferente do que está em cima
function nomeSecundario(c, principal) {
  return String([nomePopular(c), c.nomeEN, c.nomePT, c.titulo].find(x => x && norm(x) !== norm(principal)) || "").trim().slice(0, 200);
}
// Classificação etária (estilo brasileiro), pelos dados do catálogo
const IDADES = ["Livre", "10+", "12+", "14+", "16+", "18+"];
function idadeDe(c) {
  const g = (c && c.generos) || [], r = (c && c.rating) || "";
  // 18+ só para conteúdo adulto de verdade; "erotica" do MangaDex marca até seinen comum (ex.: Berserk) e vira 16+
  const adulto = r === "pornographic" || g.includes("Hentai") || g.includes("Erótico");
  if (c && IDADES.includes(c.idade)) return c.idade === "18+" && !adulto ? "16+" : c.idade;
  if (adulto) return "18+";
  if (r === "erotica" || r === "suggestive" || g.includes("Ecchi") || g.includes("Violência explícita")) return "16+";
  if (g.some(x => ["Terror", "Psicológico", "Suspense", "Seinen", "Josei", "Crime organizado"].includes(x))) return "14+";
  if (g.some(x => ["Ação", "Romance", "Drama", "Sobrenatural", "Shounen", "Mistério", "Artes marciais", "Militar", "Sobrevivência"].includes(x))) return "12+";
  if (g.includes("Infantil")) return "Livre";
  return g.length ? "10+" : "";
}
const IDADE_COR = { "Livre": "#1f9d55", "10+": "#0891b2", "12+": "#e0a100", "14+": "#ea580c", "16+": "#dc2626", "18+": "#111111" };
const seloIdade = (id) => id ? `<span class="idade" style="--ic:${IDADE_COR[id] || "#666"}" title="Classificação indicativa">${id === "Livre" ? "L" : esc(id)}</span>` : "";
const listaNomes = (arr) => { const v = new Set(), out = []; for (const x of arr) { const t = String(x || "").trim(); if (t && t.length <= 200 && !v.has(norm(t))) { v.add(norm(t)); out.push(t); } } return out.slice(0, 30); };
const aliasDe = (c) => (c.nomes || []).join(" | ").slice(0, 1000);
// Garante que o mangá escolhido está no catálogo compartilhado, já em português
async function prepararCatalogo(r) {
  const salvo = await lerCatalogo(r.key);
  if (salvo && salvo.nomes) return salvo;
  const pt = r.md && !r.malId && !r.alId ? { titulo: r.nomePT || "", sinopse: "", nomes: r.outros || [] } : await mangaDexPT(r);
  const nomes = listaNomes([r.original, r.ingles, pt.titulo, ...(pt.nomes || []), ...(r.sinonimos || [])]);
  if (salvo) {   // catálogo antigo, sem os nomes: completa
    const extra = { nomeEN: (r.ingles || "").slice(0, 200), nomePT: (pt.titulo || "").slice(0, 200), nomes, idade: idadeDe({ generos: salvo.generos, rating: pt.rating }), atualizadoEm: Date.now() };
    try { await updateDoc(doc(db, "catalogo", r.key), extra); } catch (e) {}
    return (catCache[r.key] = { ...salvo, ...extra });
  }
  const orig = limpaSinopse(r.desc);
  let sinopse = limpaSinopse(pt.sinopse || "");
  if (!sinopse && orig) { try { sinopse = await traduzPT(orig); } catch (e) { sinopse = ""; } }
  const titulo2 = (pt.titulo && norm(pt.titulo) !== norm(r.original) ? pt.titulo : (r.ingles && norm(r.ingles) !== norm(r.original) ? r.ingles : "")).slice(0, 200);
  const c = { titulo: r.original.slice(0, 200), titulo2, generos: r.generos, sinopse: sinopse.slice(0, 4000), sinopseOrig: pt.sinopse ? "" : orig.slice(0, 4000),   // original guardado: a rotina do GitHub retraduz com o DeepL
   
    capa: String(r.capa || "").slice(0, 500), tipo: r.tipo, alId: r.alId || null, malId: r.malId || null, atualizadoEm: Date.now(),
    nomeEN: (r.ingles || "").slice(0, 200), nomePT: (pt.titulo || "").slice(0, 200), nomes, idade: idadeDe({ generos: r.generos, rating: pt.rating }) };
  try { await setDoc(doc(db, "catalogo", r.key), c); } catch (e) {}
  return (catCache[r.key] = c);
}
// Tenta completar uma sinopse que ficou pendente (sem nunca mostrar inglês)
async function completarSinopse(key, c) {
  if (!c || c.sinopse || !c.sinopseOrig) return c;
  try {
    const s = (await traduzPT(c.sinopseOrig)).slice(0, 4000);
    if (s) { await updateDoc(doc(db, "catalogo", key), { sinopse: s, atualizadoEm: Date.now() }); c = { ...c, sinopse: s }; catCache[key] = c; }
  } catch (e) {}
  return c;
}
// Componente de busca no catálogo (usado no "Novo mangá" e no "Vincular ao catálogo")
function montarBuscaCatalogo(root, inicial, aoEscolher) {
  const box = root.querySelector("#catBox");
  box.innerHTML = `
    <div class="urlrow"><input id="catQ" placeholder="Buscar pelo nome…" value="${esc(inicial || "")}"><button type="button" class="btn primary" id="catGo">Buscar</button></div>
    <div id="catRes" class="catres"></div>`;
  const q = box.querySelector("#catQ"), res = box.querySelector("#catRes");
  const buscar = async () => {
    const termo = q.value.trim(); if (termo.length < 2) { toast("Digite pelo menos 2 letras."); return; }
    if (!navigator.onLine) { res.innerHTML = `<div class="hint">Sem internet: a busca no catálogo precisa de conexão.</div>`; return; }
    res.innerHTML = `<div class="hint">Buscando…</div>`;
    const lista = await buscaCatalogo(termo);
    res.innerHTML = lista.length ? lista.map((r, i) => `
      <button type="button" class="catitem" data-i="${i}">
        ${r.capa ? `<img src="${esc(r.capa)}" alt="" referrerpolicy="no-referrer">` : `<span class="nocapa">?</span>`}
        <span class="ct">${nomesBusca(r, termo)}<em>${esc(r.tipo)}${r.generos.length ? " · " + esc(r.generos.slice(0, 3).join(", ")) : ""}</em></span>
      </button>`).join("") + `<div class="hint">Não achou? Preencha manualmente abaixo.</div>`
      : `<div class="hint">Nada encontrado no catálogo. Você pode preencher manualmente abaixo.</div>`;
    res.querySelectorAll("[data-i]").forEach(b => b.onclick = async () => {
      const r = lista[Number(b.dataset.i)];
      res.innerHTML = `<div class="hint">Preparando "${esc(r.original)}" em português…</div>`;
      const c = await prepararCatalogo(r);
      aoEscolher(r.key, c);
      res.innerHTML = "";
    });
  };
  box.querySelector("#catGo").onclick = buscar;
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscar(); } });
  if (inicial) buscar();
}

// ---------- renderização ----------
const cardsHTML = new WeakMap();   // guarda o HTML de cada card para só redesenhar o que mudou
const source = () => ui.visit ? ui.visit.items : items;
function filtered() {
  const q = norm(ui.q);
  const arr = [...source().values()].filter(it => (ui.filter === "todos" || (ui.filter === "fav" ? !ui.visit && favs.has(it.id) : stOf(it) === ui.filter)) && (!q || norm(`${it.title} | ${it.titulo2 || ""} | ${it.alias || ""}`).includes(q)));
  if (ui.sort === "name") arr.sort((a, b) => norm(a.title).localeCompare(norm(b.title)));
  else if (ui.sort === "stale") arr.sort((a, b) => (a.lastReadAt || 0) - (b.lastReadAt || 0));
  // "Minha ordem": a ordem que a pessoa montou arrastando; mangá novo (ainda sem posição) entra no topo
  else if (ui.sort === "meu") arr.sort((a, b) => {
    // "Todos" usa a ordem do "Todos"; cada filtro de status usa a sua própria
    const pos = (x) => ui.filter === "todos" || ui.filter === "fav" ? (Number.isFinite(x.ordem) ? x.ordem : null) : (x.ordemSt === ui.filter && Number.isFinite(x.ordemS) ? x.ordemS : null);
    const oa = pos(a), ob = pos(b);
    if (oa == null && ob == null) return (b.createdAt || 0) - (a.createdAt || 0);
    if (oa == null) return -1; if (ob == null) return 1;
    return oa - ob || String(a.id).localeCompare(String(b.id));
  });
  else if (ui.sort === "acum") arr.sort((a, b) => acumulados(b) - acumulados(a) || norm(a.title).localeCompare(norm(b.title)));
  else if (ui.sort === "nota") arr.sort((a, b) => (parseNota(b.nota) || 0) - (parseNota(a.nota) || 0) || norm(a.title).localeCompare(norm(b.title)));
  // "Mais recentes" = ordem em que foi adicionado: mexer no card (capítulo, privado, editar) não muda a posição
  else arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
  return arr;
}
function renderChips() {
  const src = source();
  const counts = { todos: src.size };
  for (const k in STATUS) counts[k] = 0;
  for (const it of src.values()) counts[stOf(it)]++;
  // ★ Favoritos: só na sua estante (na de outra pessoa ninguém vê os favoritos dela)
  counts.fav = ui.visit ? 0 : [...src.values()].filter(it => favs.has(it.id)).length;
  if (ui.visit && ui.filter === "fav") ui.filter = "todos";
  $("#chips").innerHTML = ["todos", ...Object.keys(STATUS), ...(ui.visit ? [] : ["fav"])].map(k =>
    `<button class="chip ${k === "fav" ? "cfav " : ""}${ui.filter === k ? "on" : ""}" data-f="${k}">${k === "todos" ? "Todos" : k === "fav" ? "★ Favoritos" : STATUS[k].label}<span class="n">${counts[k]}</span></button>`).join("");
}
function phHTML(title, size) {
  const initials = esc((title || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase());
  return `<div class="ph"><span${size ? ` style="font-size:${size}px"` : ""}>${initials || "?"}</span></div>`;
}
// ícone de visibilidade: mangá aberto (visível) ou com a placa de proibido (privado)
const ICO_MANGA = `<path d="M12 6q-4-2-8-1v13q4-1 8 1q4-2 8-1V5q-4-1-8 1z"/><path d="M12 6v13"/>`;
const icoVis = (priv) => `<svg viewBox="0 0 24 24" width="15" height="15" class="icovis" aria-hidden="true">${ICO_MANGA}${priv ? `<path class="proib" d="M3.5 3.5L20.5 20.5"/>` : ""}</svg>`;
const botaoPrivado = (it) => `<button class="mini ic vis ${it.privado ? "priv" : ""}" data-act="vis" title="${it.privado ? "Privado: só você vê. Toque para deixar visível." : "Visível para quem visita. Toque para deixar privado."}" aria-label="${it.privado ? "Privado" : "Visível"}">${icoVis(it.privado)}</button>`;
function cardHTML(it) {
  const st = stOf(it), visit = !!ui.visit;
  const cc = capaCard(it), cv = String(cc || "").startsWith("blob:") ? cc : safeCover(cc), lk = fixLink(it.link);
  const cover = cv ? `<img src="${esc(cv)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-fallback>` : phHTML(it.title);
  const avisoLink = !visit && linkComProblema(it) ? `<button type="button" class="cwarn" data-act="warnlink" title="O link deste mangá não está funcionando">⚠️</button>` : "";
  const days = it.lastReadAt ? (Date.now() - it.lastReadAt) / 86400000 : 0;
  const old = !visit && days > 60 && st !== "concluido" && st !== "fila";
  const parte = chk[it.id] && chk[it.id].partes && chk[it.id].partes[capPartes(it.chapter)[0]];
  const lkCap = lk ? (linkDoMapa(it) || (!capPartes(it.chapter)[1] && parte) || linkCapitulo(moldeDe(it), it.chapter) || (it.capUrl && Number(it.capUrlN) === Number(it.chapter) ? it.capUrl : "") || lk) : "";
  const link = lk ? `<a class="mini read" data-act="read" href="${esc(lkCap)}" target="_blank" rel="noopener noreferrer" title="${lkCap !== lk ? "Abrir o capítulo " + esc(fmtCap(it.chapter)) : "Abrir site"}">Ler<span class="arr"> ↗</span></a>` : "";
  const chap = visit
    ? `<div class="chap ro"><span class="num"><small>LEU ATÉ O CAP.</small><b>${fmtCap(it.chapter)}</b></span></div>`
    : `<div class="chap">
        <button data-act="minus" aria-label="Capítulo anterior">−</button>
        <button class="num" data-act="goto" aria-label="Definir capítulo"><small>CAPÍTULO</small><b>${fmtCap(it.chapter)}</b></button>
        <button class="plus" data-act="plus" aria-label="Próximo capítulo">+</button>
      </div>`;
  const foot = visit
    ? ""   // visitando: sem "Ler" e sem estrela no card (as notas ficam no ⓘ)
    : `<div class="foot"><span class="when ${old ? "old" : ""}">${relTime(it.lastReadAt)}</span><span class="grow"></span>${botaoPrivado(it)}${link}</div>`;
  return `<article class="card" data-id="${esc(it.id)}">
    <div class="cover${ui.sort === "nota" && parseNota(it.nota) ? " comnota" : ""}" data-act="${visit ? "info" : "edit"}">${cover}${avisoLink}<span class="badge s-${st}"><i></i>${STATUS[st].label}</span>${!visit && etiquetaCards(it) ? `<span class="capnovo">${etqAcum(etiquetaCards(it))}</span>` : ""}${ui.sort === "nota" && parseNota(it.nota) ? `<span class="cnota">${fmtNota(parseNota(it.nota))}</span>` : ""}<button class="infob" data-act="info" title="Detalhes" aria-label="Detalhes">i</button></div>
    <div class="body">
      <div class="title" title="${esc(it.title)}"><span class="t1">${esc(it.title)}</span></div>
      ${chap}
      ${foot}
    </div>
  </article>`;
}
// ---------- anime e situação: vêm do MyAnimeList pela rotina do GitHub, gravados na ficha da obra ----------
// anime.st: "anu" (anunciado) | "dis" (disponível) | null; situacao: "Publishing", "Finished"…
const AVISO_ANIME_KEY = () => "estante-anime-avisos-v3-" + (currentUser ? currentUser.uid : "");
function lerJSON(k, d) { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch (e) { return d; } }
function salvarJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
const catLido = {};
async function lerCatalogoAtual(key) {   // relê a ficha se a cópia da memória tiver mais de 10 min
  if (!key) return null;
  if (catCache[key] && Date.now() - (catLido[key] || 0) < 10 * 60e3) return catCache[key];
  try { const d = await getDoc(doc(db, "catalogo", key)); catLido[key] = Date.now(); if (d.exists()) return (catCache[key] = d.data()); } catch (e) {}
  return catCache[key] || null;
}
const SIT_TXT = { "Publishing": "Lançando", "Finished": "Finalizada", "On Hiatus": "Em hiato", "Discontinued": "Cancelada", "Not yet published": "Em breve" };
function animeHTML(v) {
  if (!v || !v.st) return "";
  return `<span class="anl"><span class="an ${v.st}">${v.st === "anu" ? "Anime anunciado" : "Anime disponível"}</span><a class="alink" href="https://myanimelist.net/anime/${v.aid}" target="_blank" rel="noopener noreferrer">MyAnimeList ↗</a></span>`;
}
async function preencherAnime(el, catId) {
  if (!el) return; el.innerHTML = "";
  const c = await lerCatalogoAtual(catId);
  if (c && el.isConnected) el.innerHTML = animeHTML(c.anime);
}
async function preencherSit(el, catId) {
  if (!el) return; el.textContent = "—";
  const c = await lerCatalogoAtual(catId);
  if (c && el.isConnected) el.textContent = SIT_TXT[c.situacao] || "—";
}
let animeConferido = 0;
async function atualizarAnimes() {   // avisa no sino: mangá da estante ganhou anúncio de anime, e depois quando o anime ficou disponível
  if (!currentUser || !navigator.onLine || Date.now() - animeConferido < 3 * 3600e3) return;
  animeConferido = Date.now();
  const av = lerJSON(AVISO_ANIME_KEY(), {}); av.estado = av.estado || {}; av.lista = av.lista || [];
  const primeira = !av.iniciado;   // na primeira vez só anota a situação, sem encher o sino com anúncios antigos
  let mudou = false;
  av.prox = av.prox || {}; av.hoje = av.hoje || {};
  const primeiraProx = !av.proxIniciado;   // os avisos de temporada também começam só anotando
  const hoje = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const dataBR = (x) => x.split("-").reverse().join("/");
  const avisa = (it, chave, texto) => { av.lista.unshift({ key: "anime:" + it.catId + ":" + chave, mid: it.id, titulo: it.title, texto, em: Date.now() }); mudou = true; reflexoPendente.add(it.id); };
  for (const it of [...items.values()]) {
    if (!it.catId || !currentUser) continue;
    const c = await lerCatalogoAtual(it.catId); const v = c && c.anime;
    // próxima temporada / data de estreia (vem da rotina, pelo AniList)
    const p = c && c.animeProx, pa = av.prox[it.catId] || null;
    if (p && p.n) {
      const nome = p.n > 1 ? `a ${p.n}ª temporada do anime` : "o anime", Nome = nome.charAt(0).toUpperCase() + nome.slice(1);
      if (!primeiraProx) {
        if (!pa || pa.n !== p.n) {
          if (p.data === hoje) { /* estreia hoje: só o aviso de hoje, logo abaixo */ }
          else if (p.data) avisa(it, `t${p.n}:${p.data}`, `${Nome} estreia em ${dataBR(p.data)}`);
          else if (p.n > 1) avisa(it, `t${p.n}`, `Ganhou uma ${p.n}ª temporada do anime`);
        } else if (p.data && pa.data !== p.data && p.data !== hoje) {
          avisa(it, `t${p.n}:${p.data}`, pa.data ? `A estreia d${p.n > 1 ? `a ${p.n}ª temporada` : "o anime"} mudou: agora é ${dataBR(p.data)}` : `${Nome} estreia em ${dataBR(p.data)}`);
        }
        if (p.data === hoje && av.hoje[it.catId] !== p.n + ":" + hoje) { av.hoje[it.catId] = p.n + ":" + hoje; avisa(it, `t${p.n}:hoje`, `${Nome} estreia hoje`); }
      } else if (p.data === hoje) av.hoje[it.catId] = p.n + ":" + hoje;
      av.prox[it.catId] = { n: p.n, data: p.data || "" };
    } else if (pa) delete av.prox[it.catId];
    if (!v || !v.st) continue;
    const antes = av.estado[it.catId] || null;
    if (v.st === antes) continue;
    av.estado[it.catId] = v.st;
    if (primeira) continue;
    const texto = v.st === "anu" ? "vai ganhar anime" : antes === "anu" ? "o anime já está disponível" : "";
    if (!texto) continue;
    av.lista.unshift({ key: "anime:" + it.catId + ":" + v.aid + ":" + v.st, mid: it.id, titulo: it.title, texto, em: Date.now() }); mudou = true;
    reflexoPendente.add(it.id);
  }
  av.iniciado = true; av.proxIniciado = true; av.lista = av.lista.slice(0, 50);
  salvarJSON(AVISO_ANIME_KEY(), av);
  if (mudou) { updateBell(); render(); }
}
// ---------- pequenas animações dos cards ----------
// salto: capítulo novo (só na primeira vez que aparece) · reflexo: concluído ou anime anunciado/lançado · placar no número do capítulo
const reflexoPendente = new Set();
const capMostrado = new Map();
function animarCards(grid, arr, novos) {
  const porId = new Map([...grid.children].map(el => [el.dataset.id, el]));
  let gravar = false;
  for (const it of arr) {
    const el = porId.get(it.id); if (!el) continue;
    // placar: o número do capítulo rola quando muda
    const cap = fmtCap(it.chapter), velho = capMostrado.get(it.id);
    if (velho != null && velho !== cap && novos.includes(el)) rolarNumero(el.querySelector(".chap .num b"), velho, cap, (Number(it.chapter) || 0) >= (Number(String(velho).replace(",", ".")) || 0) ? 1 : -1);
    capMostrado.set(it.id, cap);
    // salto + etiqueta: capítulo novo que ainda não animou
    const c = chk[it.id];
    if (!ui.visit && c && unreadBadge(it) && c.anim !== c.latest) {
      c.anim = c.latest; gravar = true;
      el.classList.remove("salta"); void el.offsetWidth; el.classList.add("salta");
      el.addEventListener("animationend", (e) => { if (e.animationName === "salto") el.classList.remove("salta"); });
    }
    if (reflexoPendente.has(it.id)) {
      reflexoPendente.delete(it.id);
      const cov = el.querySelector(".cover");
      if (cov) { const f = document.createElement("span"); f.className = "reflexo"; cov.appendChild(f); setTimeout(() => f.remove(), 1400); }
    }
  }
  if (gravar) saveChk();
}
function rolarNumero(b, de, para, dir) {
  if (!b) return;
  const n = Math.max(de.length, para.length), a = de.padStart(n, " "), z = para.padStart(n, " ");
  b.classList.add("placar"); b.textContent = "";
  for (let i = 0; i < n; i++) {
    const cel = document.createElement("span"); cel.className = "dig";
    const v = document.createElement("span"); v.textContent = a[i] === " " ? "\u00a0" : a[i]; cel.appendChild(v);
    if (a[i] !== z[i]) {
      const nv = document.createElement("span"); nv.textContent = z[i] === " " ? "\u00a0" : z[i];
      nv.style.transform = `translateY(${dir > 0 ? 100 : -100}%)`; cel.appendChild(nv);
      requestAnimationFrame(() => requestAnimationFrame(() => { v.style.transform = `translateY(${dir > 0 ? -100 : 100}%)`; nv.style.transform = "translateY(0)"; }));
    }
    b.appendChild(cel);
  }
  setTimeout(() => { if (b.isConnected) { b.classList.remove("placar"); b.textContent = para; } }, 380);
}
function render() {
  if (arrasto) { arrasto.adiado = true; return; }   // não redesenha a estante no meio de um arraste
  if (!currentUser) return;
  renderChips();
  $("#visitBar").classList.toggle("hidden", !ui.visit);
  if (ui.visit) { $("#visitName").textContent = "@" + ui.visit.apelido; $("#visitAv").innerHTML = avatarHTML(ui.visit.foto, ui.visit.apelido); }
  $("#addBtn").classList.toggle("hidden", !!ui.visit);
  const vt = $("#vitrine"), vkey = ui.visit && !ui.visit.loading ? ui.visit.uid : "";
  vt.classList.toggle("hidden", !vkey);
  if (vkey && vt.dataset.uid !== vkey) { vt.dataset.uid = vkey; vt.innerHTML = vitrineHTML(ui.visit.perfil || { apelido: ui.visit.apelido }, ui.visit.items, true, vkey); ligarVitrine(vt, ui.visit.items); pintarAmigoVisita(); }
  if (!vkey) { vt.dataset.uid = ""; vt.innerHTML = ""; }
  updateBell();
  const grid = $("#grid"), empty = $("#empty");
  if (!loaded || (ui.visit && ui.visit.loading)) {
    if (!grid.querySelector(".esq")) grid.innerHTML = Array.from({ length: 6 }, () => `<article class="card esq" aria-hidden="true"><div class="cover"><span class="faixa"></span></div><div class="body"><div class="esq-l"></div><div class="esq-l curta"></div><div class="esq-b"></div></div></article>`).join("");
    empty.innerHTML = ""; return;
  }
  if (grid.querySelector(".esq")) grid.innerHTML = "";
  const arr = filtered();
  // o botão tocado (livrinho, +, −) fica com foco; se o card dele for trocado, o navegador joga a página para o topo.
  // tira o foco antes e devolve a rolagem onde estava.
  const yAntes = window.scrollY, ae = document.activeElement;
  if (ae && ae !== document.body && grid.contains(ae)) ae.blur();
  const antigos = new Map([...grid.children].map(el => [el.dataset.id, el]));
  const novos = [], els = [];
  for (const it of arr) {
    const html = cardHTML(it); let el = antigos.get(it.id);
    if (!el || cardsHTML.get(el) !== html) {
      const t = document.createElement("template"); t.innerHTML = html.trim();
      const novo = t.content.firstElementChild;
      if (!el) novo.classList.add("entra");          // animação só para card que acabou de aparecer
      // aproveita a imagem da capa já carregada (não pisca)
      if (el) { const vi = el.querySelector(".cover img"), ni = novo.querySelector(".cover img"); if (vi && ni && vi.getAttribute("src") === ni.getAttribute("src")) ni.replaceWith(vi); }
      // a capa que já tinha falhado continua no modo reserva, sem recarregar
      if (el && el.querySelector('[data-act="warnimg"]')) { const ci = novo.querySelector("img[data-fallback]"); if (ci) { ci.outerHTML = phHTML(it.title); novo.querySelector(".cover").insertAdjacentHTML("beforeend", `<button type="button" class="cwarn img" data-act="warnimg" title="A imagem desta capa não abriu">⚠️</button>`); } }
      cardsHTML.set(novo, html); el = novo; novos.push(novo);
    }
    els.push(el);
  }
  // só mexe na ordem/quantidade quando mudou
  const mesmaOrdem = els.length === grid.children.length && els.every((e, i) => grid.children[i] === e);
  if (!mesmaOrdem) grid.replaceChildren(...els);
  if (Math.abs(window.scrollY - yAntes) > 1) window.scrollTo(0, yAntes);
  novos.forEach(n => n.addEventListener("animationend", (e) => { if (e.animationName === "pop") n.classList.remove("entra"); }, { once: true }));
  if (!ui.visit) animarCards(grid, arr, novos);
  novos.flatMap(n => [...n.querySelectorAll("img[data-fallback]")]).forEach(img => img.addEventListener("error", () => {
    if (img.dataset.md === "tentando") return;   // capa do MangaDex: o app ainda vai tentar abrir por outro caminho
    const card = img.closest(".card"); const it = card && source().get(card.dataset.id);
    const cov = img.parentElement;
    img.outerHTML = phHTML(it ? it.title : "?");
    // a capa não abriu: avisa só o dono do mangá
    if (!ui.visit && cov && !cov.querySelector('[data-act="warnimg"]')) cov.insertAdjacentHTML("beforeend", `<button type="button" class="cwarn img" data-act="warnimg" title="A imagem desta capa não abriu">⚠️</button>`);
  }, { once: true }));
  if (ui.visit) grid.querySelectorAll(".card").forEach(card => {
    const it = source().get(card.dataset.id); if (!it || !it.catId) return;
    lerCatalogo(it.catId).then(c => { if (c && idadeDe(c) === "18+" && card.isConnected) card.querySelector(".cover").classList.add("borrado"); });
  });
  if (ui.visit && !source().size) empty.innerHTML = `<div class="empty"><p>A estante de @${esc(ui.visit.apelido)} está vazia.</p></div>`;
  else if (!source().size) empty.innerHTML = `<div class="empty"><div class="big">Estante vazia!</div><p>Adicione o primeiro mangá que você está lendo — nome, capítulo e, se quiser, uma capa.</p><button class="btn primary" id="emptyAdd">+ Adicionar mangá</button></div>`;
  else if (!arr.length) empty.innerHTML = `<div class="empty"><p>${ui.filter === "fav" && !ui.q ? "Nenhum favorito ainda. Para favoritar, abra Editar mangá e ligue “Favorito”." : "Nenhum mangá encontrado com esse filtro."}</p></div>`;
  else empty.innerHTML = "";
}

// ---------- modais ----------
let modalCleanup = null;
// Navegação entre janelas: quem abre uma janela a partir de outra ganha "‹ Voltar" (e o gesto de voltar do Android volta uma etapa).
let navPilha = [], navAtual = null, navManter = false, navAlto = false, navProx = null, navChave = null;
let navGaveta = false, navVoltando = false, gavSaiT = null;   // menu ☰ em gaveta: as telas abertas a partir dele abrem dentro dela
// celular: as janelas descem logo abaixo da barra de cima (só o Social abre no topo da tela, em tela cheia)
function marcarTopo() {
  try { const h = document.querySelector("body > .app header, header"); const b = h ? Math.max(0, Math.round(h.getBoundingClientRect().bottom)) : 0;
    document.documentElement.style.setProperty("--topo", (matchMedia("(max-width:520px)").matches ? b : 0) + "px"); } catch (e) {}
}
addEventListener("resize", marcarTopo);
function openModal(html, onMount, opts = {}) {
  marcarTopo();
  // a mesma janela se redesenhando (troca de aba, salvar) mantém o caminho de volta
  if (!navManter && !(opts.chave && opts.chave === navChave)) { navPilha = []; navAlto = !!opts.alto; navGaveta = !!opts.gaveta; }
  navManter = false; navChave = opts.chave || null;
  navAtual = opts.reabrir || navProx || null; navProx = null;
  const m = $("#modal"), bd = $("#bd");
  if (gavSaiT) { clearTimeout(gavSaiT); gavSaiT = null; bd.classList.remove("gvsai"); }
  const jaAberta = bd.classList.contains("open") && m.classList.contains("gaveta");
  m.classList.toggle("wide", !!opts.wide && !navGaveta);
  $("#bd").classList.toggle("btopo", opts.chave === "social");
  m.classList.toggle("alto", navAlto && !navGaveta);
  m.classList.toggle("gaveta", navGaveta); bd.classList.toggle("gvbd", navGaveta);
  m.classList.toggle("infoficha", !!opts.info && !navGaveta);   // ⓘ do card: largura da ficha da lupa
  m.classList.remove("gvin", "gvfrente", "gvtras");
  m.innerHTML = html; bd.classList.add("open");
  if (navGaveta) {
    // título vira a etiqueta vermelha; a gaveta desliza ao abrir, e as telas de dentro deslizam ao navegar
    const h = m.querySelector(".mhead"), h2 = h && h.querySelector("h2");
    if (h2 && !h2.querySelector(".mark")) { h2.classList.add("gvtit"); h2.innerHTML = `<span class="mark">${esc(tituloGaveta(h2.textContent))}</span>`; }
    void m.offsetWidth;
    m.classList.add(!jaAberta ? "gvin" : navVoltando ? "gvtras" : "gvfrente");
  }
  navVoltando = false;
  if (navPilha.length) {
    const h = m.querySelector(".mhead");
    if (h) { h.insertAdjacentHTML("afterbegin", navGaveta ? `<button type="button" class="gvvolta" data-voltar aria-label="Voltar"><i></i></button>` : `<button type="button" class="voltar" data-voltar><b>‹</b> Voltar</button>`); h.querySelector("[data-voltar]").onclick = voltarModal; }
  }
  m.scrollTop = 0; const mb = m.querySelector(".mbody"); if (mb) mb.scrollTop = 0;
  modalCleanup = onMount ? onMount(m) : null;
}
// abre uma janela "filha": guarda a atual para o Voltar
function abrirFilho(fn, ...args) {
  if (navAtual) navPilha.push(navAtual);
  navManter = true; navProx = () => fn(...args);
  return fn(...args);
}
function voltarModal() {
  const f = navPilha.pop();
  if (!f) { closeModal(); return; }
  navManter = true; navVoltando = true; f();
}
function closeModal() {
  const eraGaveta = navGaveta && $("#bd").classList.contains("open");
  navPilha = []; navAtual = null; navManter = false; navProx = null; navAlto = false; navChave = null; navGaveta = false; navVoltando = false;
  const fim = () => { gavSaiT = null; $("#bd").classList.remove("open", "gvbd", "gvsai"); $("#modal").innerHTML = ""; $("#modal").classList.remove("wide", "alto", "gaveta", "gvin", "gvfrente", "gvtras", "infoficha"); };
  if (typeof modalCleanup === "function") modalCleanup(); modalCleanup = null;
  if (gavSaiT) { clearTimeout(gavSaiT); gavSaiT = null; }
  // a gaveta sai deslizando para a direita antes de sumir
  if (eraGaveta && !matchMedia("(prefers-reduced-motion: reduce)").matches) { $("#bd").classList.add("gvsai"); gavSaiT = setTimeout(fim, 260); }
  else fim();
}
// título das telas dentro da gaveta: sem emoji e mais curto, para caber na etiqueta
function tituloGaveta(t) {
  t = String(t || "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  return ({ "Excluir minha conta": "Excluir conta", "Créditos das músicas": "Créditos", "Administrador": "Quem pode usar" })[t] || t;
}
$("#bd").addEventListener("click", (e) => {
  if (e.target.id !== "bd") return;
  // o nome "Estante de Mangás" no topo continua funcionando por cima das janelas (menos no editor)
  const lg = document.querySelector("#appScreen header .logo");
  if (lg) { const r = lg.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { if (!(navAtual && navAtual.w === openEditor)) irParaInicio(); return; } }
  closeModal();
});
// "Estante de Mangás" = botão de início: fecha tudo e volta para a estante, em Todos + Minha ordem, no topo
function irParaInicio() {
  if (leitorAberto) return;
  if ($("#bd").classList.contains("open") && navAtual && navAtual.w === openEditor) return;   // editor aberto: o logo fica "atrás" dele
  { const mb = $("#marcoBd"); if (mb) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); }
  if (document.querySelector(".rkfolha")) fecharFolha();
  { const v = document.querySelector(".sitesvela"); if (v) v.remove(); }
  if ($("#bd").classList.contains("open")) closeModal();
  if (ui.visit) ui.visit = null;
  ui.filter = "todos"; ui.q = ""; { const q = $("#q"); if (q) q.value = ""; }
  if (ui.sort !== "meu") salvarOrdenacao("meu");
  { const sel = $("#sort"); if (sel) sel.value = "meu"; }
  render(); window.scrollTo({ top: 0, behavior: "smooth" });
}
// uma etapa para trás: animação de marco › folha › janela › estante visitada
function voltarEtapa() {
  { const tc = document.querySelector(".telacheia"); if (tc) { tc.remove(); return true; } }
  { const cf = document.querySelector(".confm"); if (cf) { cf.remove(); return true; } }
  if (leitorAberto) { leitorVoltar(); return true; }
  if ($("#marcoBd")) { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); return true; }
  if (document.querySelector(".tut-bal")) { const tb = document.querySelector('.tut-bal [data-t="volta"]'); if (tb) tb.click(); return true; }   // tutorial: passo anterior
  { const v = document.querySelector(".sitesvela"); if (v) { v.classList.remove("on"); setTimeout(() => v.remove(), 260); return true; } }   // lista de sites
  if (document.querySelector(".rkfolha")) { fecharFolha(); return true; }
  if ($("#bd").classList.contains("open")) { voltarModal(); return true; }
  if (ui.visit) { closeVisit(); return true; }
  return false;
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#marcoBd") && $("#bd").classList.contains("open")) voltarModal(); });
(() => {   // Android: botão/gesto de voltar
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  const A = capPlugin("App");
  // na estante, sem nada aberto: o primeiro voltar só avisa; o segundo (em até 2 s) fecha o app
  let saida = 0;
  if (A && A.addListener) try { A.addListener("backButton", () => {
    if (voltarEtapa()) return;
    if (Date.now() - saida < 2000) { A.exitApp(); return; }
    saida = Date.now(); toast("Toque de novo para sair", 2000);
  }); } catch (e) {}
})();

// ---------- capa Quad HD ----------
// A capa enviada da galeria é guardada em 1440×1920 num documento só dela (users/{uid}/capasHD/{id}), fora do
// registro do mangá (que tem limite de 1 MB e é regravado a cada "+"). O registro do mangá guarda a versão leve
// (600×800) e "capaHD" = carimbo da versão. No aparelho, a Quad HD fica guardada (IndexedDB) e é a que o card mostra.
async function imageToCoverHD(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const W = 1440, H = 1920;
    const r = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    let src = img, sw = img.naturalWidth, sh = img.naturalHeight;
    while (sw * r < sw / 2) {
      const c2 = document.createElement("canvas"); c2.width = Math.round(sw / 2); c2.height = Math.round(sh / 2);
      const x2 = c2.getContext("2d"); x2.imageSmoothingEnabled = true; x2.imageSmoothingQuality = "high";
      x2.drawImage(src, 0, 0, c2.width, c2.height); src = c2; sw = c2.width; sh = c2.height;
    }
    const k = Math.max(W / sw, H / sh);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d"); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(src, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
    // nunca desce de 1440×1920: só alivia a compressão até caber (< 1 MB)
    for (const q of [0.95, 0.92, 0.88, 0.84, 0.8, 0.75, 0.7, 0.65, 0.6, 0.5]) {
      let out = c.toDataURL("image/webp", q);
      if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", q);
      if (out.length <= 950000) return out;
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}
const hdMem = new Map();      // id -> { t, img, url } (url = endereço curto "blob:" da imagem, usado no card)
const hdUrl = async (img) => { try { return URL.createObjectURL(await (await fetch(img)).blob()); } catch (e) { return ""; } };
const hdBuscando = new Set();
let hdDbP = null;
const hdDb = () => hdDbP || (hdDbP = new Promise((res, rej) => { const r = indexedDB.open("estante-capas", 1); r.onupgradeneeded = () => r.result.createObjectStore("hd"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
const hdLer = async (id) => { const d = await hdDb(); return await new Promise((res) => { const q = d.transaction("hd").objectStore("hd").get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); };
const hdGravar = async (id, v) => { const d = await hdDb(); await new Promise((res) => { const t = d.transaction("hd", "readwrite"); t.objectStore("hd").put(v, id); t.oncomplete = res; t.onerror = res; }); };
// capa que o card deve mostrar: a Quad HD (se já está no aparelho) ou a leve, buscando a Quad HD por trás
// Modo leve (por aparelho): o card usa a capa leve (600×800) e nem baixa a Quad HD
const MODO_LEVE_KEY = "estante-modo-leve";
const modoLeve = (() => { try { return localStorage.getItem(MODO_LEVE_KEY) === "1"; } catch (e) { return false; } })();
function capaCard(it) {
  if (!(Number(it.capaHD) > 0) || ui.visit || !currentUser || modoLeve) return it.cover;
  const m = hdMem.get(it.id); if (m && m.t === it.capaHD && m.url) return m.url;
  const chave = it.id + ":" + it.capaHD;
  if (!hdBuscando.has(chave)) {
    hdBuscando.add(chave);
    (async () => {
      let v = null; try { v = await hdLer(it.id); } catch (e) {}
      if (!(v && v.t === it.capaHD)) {
        try { const d = await getDoc(doc(db, "users", currentUser.uid, "capasHD", it.id)); const x = d.exists() ? d.data() : null; v = x && x.t === it.capaHD ? { t: x.t, img: x.img } : null; if (v) hdGravar(it.id, v).catch(() => {}); } catch (e) {}
      }
      if (v) { const url = await hdUrl(v.img); if (url) { hdMem.set(it.id, { t: v.t, img: v.img, url }); render(); } }
    })();
  }
  return it.cover;
}
function salvarCapaHD(id, img) {
  const t = Date.now(); hdUrl(img).then(url => { if (url) { hdMem.set(id, { t, img, url }); render(); } }); hdGravar(id, { t, img }).catch(() => {});
  setDoc(doc(db, "users", currentUser.uid, "capasHD", id), { img, t }).catch(() => toast("A capa em alta qualidade não subiu agora. Ela fica só neste aparelho por enquanto.", 4000));
  return t;
}
// imagem em tela cheia (toque fecha; "voltar" também)
function telaCheia(src) {
  if (!src) return;
  const v = document.createElement("div"); v.className = "telacheia";
  v.innerHTML = `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">`;
  v.onclick = () => v.remove();
  document.body.appendChild(v);
}
async function imageToCover(blob) {
  // Capa em alta qualidade: 600×800, redução em etapas (mais nítida), WebP ou JPEG.
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const W = 600, H = 800;
    const r = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    let src = img, sw = img.naturalWidth, sh = img.naturalHeight;
    // reduz pela metade até chegar perto do tamanho final (evita serrilhado)
    while (sw * r < sw / 2) {
      const c2 = document.createElement("canvas"); c2.width = Math.round(sw / 2); c2.height = Math.round(sh / 2);
      const x2 = c2.getContext("2d"); x2.imageSmoothingEnabled = true; x2.imageSmoothingQuality = "high";
      x2.drawImage(src, 0, 0, c2.width, c2.height); src = c2; sw = c2.width; sh = c2.height;
    }
    const k = Math.max(W / sw, H / sh);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d"); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(src, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
    for (const q of [0.9, 0.82, 0.72, 0.6]) {
      let out = c.toDataURL("image/webp", q);
      if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", q);
      if (out.length <= 380000) return out;
    }
    return c.toDataURL("image/jpeg", 0.5);
  } finally { URL.revokeObjectURL(url); }
}

// ---------- editar / cadastrar mangá: modo ficha (tudo numa tela) ou modo abas (Leitura · Obra · Capa) ----------
const ED_MODO_KEY = "estante-editor-modo";
const ED_ICO = {
  ficha: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>`,
  abas: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M3 9h18v11H3z"/><path d="M3 9V5h6v4M9 5h6v4"/></svg>`,
};
// ---------- escolher o site de leitura (editor) ----------
function siteDoLink(link) { try { const h = new URL(link).hostname.replace(/^www\./, ""); return SITES_LEITURA.find(x => new URL(x.url).hostname.replace(/^www\./, "") === h) || null; } catch (e) { return null; } }
function montarSites(root, titulo) {
  const inp = root.querySelector('[name="link"]'); if (!inp || !SITES_LEITURA.length) return;
  const caixa = document.createElement("div"); caixa.className = "lnkbox";
  inp.parentNode.insertBefore(caixa, inp);
  caixa.innerHTML = `<div class="lnklinha"></div><div class="lnkok" hidden></div>`;
  const linha = caixa.querySelector(".lnklinha"), ok = caixa.querySelector(".lnkok");
  linha.appendChild(inp);
  const bt = document.createElement("button"); bt.type = "button"; bt.className = "btnsite"; bt.textContent = "Escolher site"; linha.appendChild(bt);
  inp.placeholder = "Cole o link ou escolha →";
  const mostrar = () => {
    const st = siteDoLink(inp.value.trim());
    if (st) {
      let cam = ""; try { const u = new URL(inp.value.trim()); cam = (u.hostname.replace(/^www\./, "") + u.pathname).replace(/\/$/, "/"); } catch (e) {}
      const busca = !ehPaginaDeObra(inp.value.trim());
      ok.innerHTML = `<span class="sfav" style="background:${st.cor}">${esc(st.sigla)}</span><span class="stx"><b>${esc(st.nome)}</b><small${busca ? ' class="saviso"' : ""}>${busca ? "Este link é de uma busca, não da obra. Toque em Trocar." : esc(cam)}</small></span><button type="button" class="strocar">Trocar</button>`;
      ok.hidden = false; linha.hidden = true;
      ok.querySelector(".strocar").onclick = () => abrirFolhaSites(titulo(), aplicar, () => { linha.hidden = false; ok.hidden = true; inp.focus(); });
    } else { ok.hidden = true; linha.hidden = false; }
  };
  const hT = document.createElement("input"); hT.type = "hidden"; hT.name = "capTpl"; caixa.appendChild(hT);
  const hS = document.createElement("input"); hS.type = "hidden"; hS.name = "capSep"; caixa.appendChild(hS);
  const aplicar = (href) => {
    inp.value = href; inp.dispatchEvent(new Event("input", { bubbles: true })); mostrar();
    hT.value = ""; hS.value = "";
    const md = moldeDireto(href); if (md) { hT.value = md.t; hS.value = md.s; return; }
    if (canFetchSites()) fetchSite(href).then(html => { const m = moldeCapitulo(html, href); if (m && inp.value === href) { hT.value = m.t; hS.value = m.s; } }).catch(() => {});
  };
  bt.onclick = () => abrirFolhaSites(titulo(), aplicar, () => inp.focus());
  mostrar();
}
// ⓘ colorido no fim de cada linha da lista de sites: verde = funciona 100%, amarelo = pela metade,
// vermelho = o app só abre o site, cinza = em teste. Tocar abre o aviso logo embaixo (tocar de novo fecha).
let siteAvisoAberto = "";
const siteInfo = (st) => st.nv ? `<span class="sinfo n${st.nv}" data-i="${st.id}" role="button" aria-label="Aviso do site">i</span>` : "";
const siteAviso = (st) => st.av ? `<div class="savs n${st.nv}${siteAvisoAberto === st.id ? " on" : ""}" data-av="${st.id}"><b>${esc(st.av[0])}</b>${esc(st.av[1])}</div>` : "";
function abrirFolhaSites(titulo, aplicar, manual) {
  const old = document.querySelector(".sitesvela"); if (old) old.remove();
  const vela = document.createElement("div"); vela.className = "sitesvela";
  vela.innerHTML = `<div class="sitesfolha" role="dialog" aria-label="Escolher site"><div class="salca"></div><div class="scorpo"></div></div>`;
  document.body.appendChild(vela);
  const corpo = vela.querySelector(".scorpo");
  const fechar = () => { vela.classList.remove("on"); setTimeout(() => vela.remove(), 260); };
  vela.onclick = (e) => { if (e.target === vela) fechar(); };
  requestAnimationFrame(() => vela.classList.add("on"));
  const nomes = (Array.isArray(titulo) ? titulo : [titulo]).map(x => String(x || "").trim()).filter(Boolean);
  const nome = nomes[0] || "";
  const buscaUrl = (st) => `${st.url}/?s=${encodeURIComponent(nome).replace(/%20/g, "+")}`;
  // procura a obra em todos os sites ao mesmo tempo (uma vez por abertura da lista)
  const achados = {};   // id -> [] (não tem) | [resultados]
  let buscando = false;
  const buscarTodos = () => {
    if (buscando || !nome || !canFetchSites()) return; buscando = true;
    SITES_LEITURA.filter(st => !st.manual).forEach(st => {
      buscarObra(st, nomes, fetchSite, httpSite).catch(() => []).then(r => { r = r || [];
        // site "pelonome": sem resultado na busca → link montado pelo nome da obra
        if (st.pelonome && !r.length) { const l = linkPeloNome(st, nome); if (l) r = [{ href: l, titulo: nome, pronto: true }]; }
        achados[st.id] = r; if (document.body.contains(vela) && corpo.dataset.tela === "lista") lista(); });
    });
  };
  const fav = (st) => `<span class="sfav" style="background:${st.cor}">${esc(st.sigla)}</span>`;
  const lista = () => {
    corpo.dataset.tela = "lista";
    const pode = !!nome && canFetchSites();
    const auto = SITES_LEITURA.filter(st => !st.manual), manuais = SITES_LEITURA.filter(st => st.manual);
    const ok = auto.filter(st => achados[st.id] && achados[st.id].length);
    const nao = auto.filter(st => achados[st.id] && !achados[st.id].length);
    const pend = auto.filter(st => !achados[st.id]);
    const total = auto.length;
    const sub = !nome ? "Escreva o nome do mangá antes, para o app procurar a obra."
      : !pode ? "Escolha o site para abrir e procurar a obra."
      : pend.length ? `Procurando “${esc(nome)}” e os outros nomes da obra nos sites…`
      : `Achei em ${ok.length} de ${total} sites. Toque no site para escolher.`;
    const linhaOk = (st) => { const r = achados[st.id][0]; return `<button type="button" class="ssite" data-s="${st.id}">${fav(st)}<span class="stx"><b>${esc(st.nome)}${st.rec ? `<span class="srec">Recomendado</span>` : ""}</b><small>${esc(new URL(st.url).hostname)}</small><span class="sachou">✓ ${r.pronto ? "Link pronto pelo nome" : esc(r.titulo)}</span></span>${st.ingles ? `<span class="sling"><b>Site em inglês</b><small>${TRADUCAO_PRONTA ? "Traduzido por IA" : "Tradução por IA em breve"}</small></span>` : ""}${r.capa ? `<span class="sthumb"><img src="${esc(r.capa)}" alt="" referrerpolicy="no-referrer" loading="lazy"></span>` : ""}${siteInfo(st)}</button>${siteAviso(st)}`; };
    const linhaPend = (st) => `<button type="button" class="ssite" data-s="${st.id}">${fav(st)}<span class="stx"><b>${esc(st.nome)}${st.rec ? `<span class="srec">Recomendado</span>` : ""}</b><small>${esc(new URL(st.url).hostname)}</small></span>${pode ? `<span class="sest"><span class="sgira mini"></span>procurando</span>` : ""}${siteInfo(st)}</button>${siteAviso(st)}`;
    const linhaNao = (st) => achados[st.id].falhou
      ? `<button type="button" class="ssite soff" data-s="${st.id}">${fav(st)}<span class="stx"><b>${esc(st.nome)}</b><small>sem resposta · tentar novamente</small>${achados[st.id].erro ? `<small class="serro">${esc(achados[st.id].erro)}</small>` : ""}</span><span class="sest">↻</span>${siteInfo(st)}</button>${siteAviso(st)}`
      : `<button type="button" class="ssite soff" data-s="${st.id}">${fav(st)}<span class="stx"><b>${esc(st.nome)}</b><small>não tem esta obra</small></span><span class="sest">✕</span>${siteInfo(st)}</button>${siteAviso(st)}`;
    corpo.innerHTML = `<h3>Onde você vai ler?</h3><p class="ssub">${sub}</p>
      ${ok.map(linhaOk).join("")}${pend.map(linhaPend).join("")}
      ${manuais.length ? `<div class="ssep">Colar o link da obra</div>${manuais.map(st => `<button type="button" class="ssite" data-s="${st.id}">${fav(st)}<span class="stx"><b>${esc(st.nome)}</b><small>${esc(new URL(st.url).hostname)}</small></span>${siteInfo(st)}</button>${siteAviso(st)}`).join("")}` : ""}
      ${nao.length ? `<div class="ssep">Não encontrado</div>${nao.map(linhaNao).join("")}` : ""}
      <button type="button" class="smanual">Colar o link eu mesmo</button>`;
    corpo.querySelector(".smanual").onclick = () => { fechar(); manual(); };
    corpo.querySelectorAll(".sinfo").forEach(i => i.onclick = (e) => { e.stopPropagation(); const id = i.dataset.i; siteAvisoAberto = siteAvisoAberto === id ? "" : id; corpo.querySelectorAll(".savs").forEach(a => a.classList.toggle("on", a.dataset.av === siteAvisoAberto)); });
    corpo.querySelectorAll(".ssite").forEach(b => b.onclick = () => {
      const st = SITES_LEITURA.find(x => x.id === b.dataset.s), r = achados[st.id];
      if (st.manual) return siteManualTela(st);
      if (r && r.falhou) { delete achados[st.id]; return procurar(st); }
      if (r && r.length === 1) { aplicar(r[0].href); fechar(); return; }
      if (r && r.length > 1) return mostrar(st, r);
      if (r && !r.length) return naoAchou(st, `Não achei “${esc(nome)}” no ${esc(st.nome)}${nomes.length > 1 ? " (procurei também pelos outros nomes da obra)" : ""}.`);
      procurar(st);
    });
    buscarTodos();
  };
  const mostrar = (st, res) => {
    corpo.dataset.tela = "res";
    corpo.innerHTML = `<button type="button" class="svolta">‹ Voltar aos sites</button><h3>${esc(st.nome)}</h3><p class="ssub">Toque na obra certa:</p>
      ${res.map((r, k) => `<button type="button" class="sres" data-k="${k}"><span class="smini">${r.capa ? `<img src="${esc(r.capa)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : ""}</span><span class="stx"><b>${esc(r.titulo)}</b><small>${esc(new URL(r.href).pathname)}</small></span></button>`).join("")}
      <button type="button" class="smanual">Não é nenhuma destas · colar o link</button>`;
    corpo.querySelector(".svolta").onclick = lista;
    corpo.querySelector(".smanual").onclick = () => { fechar(); manual(); };
    corpo.querySelectorAll(".sres").forEach(b => b.onclick = () => { aplicar(res[+b.dataset.k].href); fechar(); });
  };
  const siteManualTela = (st) => {
    corpo.dataset.tela = "nao";
    corpo.innerHTML = `<button type="button" class="svolta">‹ Voltar aos sites</button><h3>${esc(st.nome)}</h3><p class="ssub">O app não consegue procurar neste site. Abra o site, ache a obra e cole o link dela no campo.</p>
      <button type="button" class="ssite sacao" data-a="abrir"><span class="stx"><b>Abrir o site para procurar</b><small>Depois copie o link da obra e cole no campo</small></span></button>
      <button type="button" class="smanual">Colar o link</button>`;
    corpo.querySelector(".svolta").onclick = lista;
    corpo.querySelector('[data-a="abrir"]').onclick = () => { window.open(st.url, "_blank"); fechar(); manual(); };
    corpo.querySelector(".smanual").onclick = () => { fechar(); manual(); };
  };
  const naoAchou = (st, msg) => {
    corpo.dataset.tela = "nao";
    corpo.innerHTML = `<button type="button" class="svolta">‹ Voltar aos sites</button><h3>${esc(st.nome)}</h3><p class="ssub">${msg}</p>
      <button type="button" class="ssite sacao" data-a="abrir"><span class="stx"><b>Abrir o site para procurar</b><small>Depois copie o link da obra e cole no campo</small></span></button>
      <button type="button" class="smanual">Colar o link eu mesmo</button>`;
    corpo.querySelector(".svolta").onclick = lista;
    corpo.querySelector('[data-a="abrir"]').onclick = () => { window.open(nome ? buscaUrl(st) : st.url, "_blank"); fechar(); manual(); };
    corpo.querySelector(".smanual").onclick = () => { fechar(); manual(); };
  };
  const procurar = async (st) => {
    if (!nome) return naoAchou(st, "Escreva o nome do mangá no editor para o app procurar a obra.");
    if (!canFetchSites()) return naoAchou(st, "Nesta versão (navegador) o app não consegue procurar dentro do site.");
    corpo.dataset.tela = "busca";
    corpo.innerHTML = `<button type="button" class="svolta">‹ Voltar aos sites</button><h3>${esc(st.nome)}</h3><div class="sbusca"><span class="sgira"></span>Procurando “${esc(nome)}”…</div>`;
    let cancel = false; corpo.querySelector(".svolta").onclick = () => { cancel = true; lista(); };
    let res = achados[st.id]; if (!res) { try { res = await buscarObra(st, nomes, fetchSite, httpSite); } catch (e) { res = []; } achados[st.id] = res; }
    if (cancel || !document.body.contains(vela)) return;
    if (!res.length && res.falhou) { delete achados[st.id]; return naoAchou(st, `O ${esc(st.nome)} não respondeu agora. Tente de novo daqui a pouco.`); }
    if (!res.length) return naoAchou(st, `Não achei “${esc(nome)}” no ${esc(st.nome)}${nomes.length > 1 ? " (procurei também pelos outros nomes da obra)" : ""}.`);
    if (res.length === 1) { aplicar(res[0].href); fechar(); return; }
    mostrar(st, res);
  };
  lista();
}
// ---------- janela de leitura (o site abre dentro do app; o capítulo acompanha sozinho) ----------
const ANUNCIOS = ["doubleclick.net","googlesyndication.com","googleadservices.com","adservice.google.com","google-analytics.com","googletagmanager.com","googletagservices.com",
  "adnxs.com","criteo.com","criteo.net","taboola.com","outbrain.com","mgid.com","amazon-adsystem.com","adsrvr.org","rubiconproject.com","pubmatic.com","openx.net","casalemedia.com",
  "popads.net","popcash.net","propellerads.com","propellerclick.com","onclickads.net","onclkds.com","adsterra.com","adsterratech.com","highperformanceformat.com","profitablecpmrate.com",
  "exoclick.com","exosrv.com","juicyads.com","trafficjunky.net","trafficstars.com","hilltopads.net","a-ads.com","adcash.com","clickadu.com","admaven.com","ad-maven.com","monetag.com",
  "yandex.ru","mc.yandex.ru","adskeeper.com","adskeeper.co.uk","realsrv.com","bidvertiser.com","revcontent.com","zeropark.com","richpush.co","pushame.com","notix.io","onesignal.com",
  "histats.com","statcounter.com","disqusads.com","cloudfront-ads.net","hotjar.com","clarity.ms","facebook.net","connect.facebook.net","tiktok.com","analytics.tiktok.com"];
const plugLeitor = () => { const C = window.Capacitor; return C && C.isPluginAvailable && C.isPluginAvailable("Leitor") ? capPlugin("Leitor") : null; };
const leitorDisponivel = () => !!((window.estanteNative && window.estanteNative.leitor) || plugLeitor());
let leitorAberto = null;
function capDaUrl(url, it) {
  const m = moldeDe(it);
  if (m) {
    const [a, b] = m.t.split("{n}");
    const esc2 = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const sep = "(?:[.,_:-]|%28|\\()";   // qualquer separador de parte: 311.1, 311-1, 311_1, 311:1, 311(1)
    const r = new RegExp("^" + esc2(a) + "(\\d{1,5})(?:" + sep + "(\\d{1,3})(?:%29|\\))?)?" + esc2(b.replace(/\/$/, "")) + "/?(?:[?#].*)?$", "i");
    const x = String(url).match(r); if (x) return capNum(x[1], x[2]);
    return null;
  }
  try {
    if (!ehPaginaDeObra(fixLink(it.link))) return null;
    const u = new URL(url), o = new URL(fixLink(it.link));
    if (u.hostname.replace(/^www\./, "") !== o.hostname.replace(/^www\./, "")) return null;
    const pre = o.pathname.replace(/\/$/, ""); if (pre && !u.pathname.startsWith(pre)) return null;
    const x = u.pathname.slice(pre.length).match(/(?:^|[/_-])(?:cap[ií]tulo|capitulo|chapter|chap|cap|ch)[-_/.]?(\d{1,5})(?:(?:[-._:]|%28|\()(\d{1,3})(?:%29|\))?)?\/?$/i);
    return x ? capNum(x[1], x[2]) : null;
  } catch (e) { return null; }
}
// "Nanotecnologia Marcial – Capítulo 168 – Nexus Toons" → 168
function capDoTexto(t) {
  let s = String(t || ""); if (s.startsWith('"')) { try { s = JSON.parse(s); } catch (e) {} }
  const x = s.match(/(?:cap[íi]tulo|cap\.?|chapter|chap\.?|ep(?:is[óo]dio)?\.?)\s*#?\s*(\d{1,5}(?:(?:[.,:_-]|\s?\()\d{1,3}\)?)?)(?![\d])/i);
  return x ? capDeTexto(x[1]) : null;
}
const mesmaPagina = (a, b) => { try { const x = new URL(a), y = new URL(b); return x.hostname.replace(/^www\./, "") === y.hostname.replace(/^www\./, "") && x.pathname.replace(/\/$/, "") === y.pathname.replace(/\/$/, ""); } catch (e) { return false; } };
// Na página da obra, procura o link do capítulo n e entra nele (para sites cujo endereço não tem o número)
// Na página da obra, entra no capítulo n. Se a lista estiver numa aba ou for longa (como no Nexus),
// abre a aba "Capítulos", usa a busca de capítulo do próprio site e toca no resultado.
const codigoIrCap = (n) => `(function(n){
var op=location.pathname.replace(/\\/$/,''),t=0,aba=0,busca=0;
var rxN=new RegExp('(^|[^0-9])0*'+n+'(?![0-9.,])');
function txt(e){return ((e.textContent||'')+' '+(e.getAttribute&&((e.getAttribute('title')||'')+' '+(e.getAttribute('aria-label')||''))||'')).replace(/\\s+/g,' ').trim();}
function outraObra(a){var ap=a.pathname||'';var m=/^\\/(manga|mangas|manhwa|manhua|obra|obras|series|serie|comics|comic|titulo|title|webtoon)\\/[^/]+/i.exec(ap);return a.host!==location.host||(m&&ap.indexOf(op+'/')!==0&&ap.replace(/\\/$/,'')!==op);}
function ehCap(s){return s.length<80&&((/cap|chap|ep/i.test(s)&&rxN.test(s))||s===String(n));}
function achar(){
 var as=document.querySelectorAll('a[href]');
 for(var i=0;i<as.length;i++){var a=as[i];if(outraObra(a))continue;if(ehCap(txt(a))){location.href=a.href;return true;}}
 // itens clicáveis que não são links (listas feitas em app)
 var els=document.querySelectorAll('li,div,span,button,p,h3,h4,strong,b'),best=null,bn=1e9;
 for(var j=0;j<els.length;j++){var e=els[j];if(!e.offsetParent&&e.getClientRects().length===0)continue;var s=txt(e);if(ehCap(s)&&/cap/i.test(s)){var k=e.querySelectorAll('*').length;if(k<bn){bn=k;best=e;}}}
 if(best){var c=best.closest('a[href]');if(c&&!outraObra(c)){location.href=c.href;return true;}best.click();return true;}
 return false;}
function abrirAba(){var bs=document.querySelectorAll('button,a,[role=tab],li,div,span');for(var i=0;i<bs.length;i++){var s=txt(bs[i]);if(/^cap[ií]tulos(\\s*\\d+)?$/i.test(s)){bs[i].click();return true;}}return false;}
function buscar(){var ins=document.querySelectorAll('input');for(var i=0;i<ins.length;i++){var p=(ins[i].placeholder||'')+' '+(ins[i].getAttribute('aria-label')||'');if(/cap|chap/i.test(p)){var inp=ins[i];var set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(inp,String(n));inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new Event('change',{bubbles:true}));return true;}}return false;}
function passo(){
 if(achar())return;
 if(!aba&&abrirAba()){aba=1;return setTimeout(passo,700);}
 if(!busca&&buscar()){busca=1;return setTimeout(passo,900);}
 if(++t<20)setTimeout(passo,600);}
passo();return 'ok';})(${JSON.stringify(String(n))})`;
// Limpa propagandas que aparecem por cima da página (camadas de cassino/aposta e quadros de outros sites)
// Só no PC e só em sites muito poluídos (LycanToons): o primeiro clique da página era sequestrado por um anúncio
// (abria a loja e o capítulo não avançava). Aqui o clique num link do próprio site vai direto para ele,
// antes que o anúncio pegue o clique; e abrir janelas novas fica desligado.
const CLIQUE_JS = `(function(){var h=location.hostname.replace(/^www\\./,'');if(!/(^|\\.)lycantoons\\.com$/.test(h)||window.__estClique)return 'nao';window.__estClique=1;
try{window.open=function(){return null};}catch(e){}
window.addEventListener('click',function(ev){
 if(ev.defaultPrevented&&!ev.isTrusted)return;
 if(ev.button||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;
 var a=ev.target&&ev.target.closest?ev.target.closest('a[href]'):null;if(!a)return;
 var u;try{u=new URL(a.getAttribute('href'),location.href);}catch(e){return;}
 if(!/^https?:$/.test(u.protocol))return;
 if(u.hostname.replace(/^www\\./,'')!==h)return;
 if(u.pathname===location.pathname&&u.search===location.search)return;
 ev.preventDefault();ev.stopImmediatePropagation();location.assign(u.href);
},true);return 'ok';})();`;
const LIMPA_JS = `(function(){if(window.__estLimpa)return 'ja';window.__estLimpa=1;
var RX=/(b[oô]nus|dep[oó]sito|cassino|casino|apost(a|e)|\\bbet\\b|slots?\\b|saque|win ?\\d{2,}|jackpot|roleta|tigrinho|fortune ?(tiger|ox|rabbit)|resgate gratuito|indique .{0,20}amigo|cadastre-se)/i;
var host=location.hostname.replace(/^www\\./,'');
var OK=/challenges\\.cloudflare|recaptcha|hcaptcha|youtube|disqus|gstatic/;
var FALSO=/(mais um passo|acesse o captcha|verifique se voc[eê] [eé] humano|verify (that )?you are (a )?human|n[aã]o sou um rob[oô]|i'?m not a robot|clique em permitir|click allow)/i;
var RIGIDO=/(^|\\.)lycantoons\\.com$/.test(host);   // sites muito poluídos: bloqueio mais rígido (só neles)
function captchaDeVerdade(e){var f=e.querySelectorAll('iframe');for(var k=0;k<f.length;k++){if(f[k].src&&OK.test(f[k].src))return true;}return false;}
function fora(src){try{var h=new URL(src,location.href).hostname.replace(/^www\\./,'');return !!h&&h!==host&&h.slice(-host.length-1)!=='.'+host;}catch(e){return false;}}
function limpa(){
 var fr=document.querySelectorAll('iframe');for(var i=0;i<fr.length;i++){var f=fr[i];if(f.src&&fora(f.src)&&!OK.test(f.src)){f.remove();}}
 var c=document.querySelectorAll('body>*,[style*="fixed"],[style*="z-index"],[class*="modal"],[class*="popup"],[class*="overlay"],[id*="popup"],[id*="modal"]');
 for(var j=0;j<c.length;j++){var e=c[j];if(!e.isConnected||e===document.body)continue;var st=getComputedStyle(e);
  if((st.position==='fixed'||st.position==='absolute'||st.position==='sticky')&&(parseInt(st.zIndex)||0)>=10){var t=(e.innerText||'').slice(0,3000);if(RX.test(t)){e.remove();continue;}
   // falso "verifique se é humano" (anúncio): some; o de verdade (Cloudflare/reCAPTCHA) fica
   if(RIGIDO&&FALSO.test(t)&&!captchaDeVerdade(e)){e.remove();continue;}
   // anúncio solto por cima da página: camada fixa, alta, quase sem texto, só com imagem/vídeo/quadro
   if(RIGIDO&&st.position==='fixed'&&(parseInt(st.zIndex)||0)>=100&&t.trim().length<5&&(/^(IMG|VIDEO|IFRAME|CANVAS)$/.test(e.tagName)||e.querySelector('img,video,iframe,canvas'))&&!captchaDeVerdade(e)){e.remove();continue;}}}
 if(RIGIDO){var fs=document.querySelectorAll('iframe');for(var q=0;q<fs.length;q++){var g=fs[q];if(g.src&&!/^about:/.test(g.src))continue;var gs=getComputedStyle(g);if(gs.position==='fixed'||(parseInt(gs.zIndex)||0)>=100)g.remove();}
  var bx=document.querySelectorAll('div,section,aside');for(var r=0;r<bx.length;r++){var d=bx[r];if(!d.isConnected||d.children.length>40)continue;var tt=(d.innerText||'').slice(0,400);if(tt.length<300&&FALSO.test(tt)&&!captchaDeVerdade(d)){var ds=getComputedStyle(d);if(ds.position==='fixed'||ds.position==='absolute'||(parseInt(ds.zIndex)||0)>=10){d.remove();}}}}
 if(document.body&&getComputedStyle(document.body).overflow==='hidden'&&!document.querySelector('[class*="modal"][open]'))document.body.style.overflow='';}
limpa();var tm=0;new MutationObserver(function(){clearTimeout(tm);tm=setTimeout(limpa,250);}).observe(document.documentElement,{childList:true,subtree:true});
return 'ok';})()`;
async function abrirLeitor(id, href, alt = null) {
  const it0 = items.get(id); if (!it0) return false;
  // alt: lendo a mesma obra em outro site (PC, quando o site do card barra o app). O card continua com o site dele.
  const it = alt ? { ...it0, link: alt.link, capTpl: alt.t || "", capSep: alt.s || ".", capUrl: "", capUrlN: 0 } : it0;
  const nat = window.estanteNative && window.estanteNative.leitor, plug = nat ? null : plugLeitor();
  if (!nat && !plug) return false;
  fecharLeitorUI();
  let host = ""; try { host = new URL(href).hostname.replace(/^www\./, ""); } catch (e) {}
  const capIni = Number(it.chapter) || 0;
  // tradução por IA: por enquanto só no PC e só nos sites em inglês
  const podeTraduzir = !!(nat && window.estanteNative && window.estanteNative.fetchBin && SITES_LEITURA.some(x => x.ingles && href.startsWith(x.url)));
  const bar = document.createElement("div"); bar.id = "leitorBar";
  bar.innerHTML = `<button type="button" class="lvolta">‹ Estante</button><span class="ltit"><b>${esc(it.title)}</b><small>${esc(host)}${alt ? " · no lugar do " + esc(alt.de) : ""}</small></span><span class="lcap">${capIni ? "Cap. " + esc(fmtCap(capIni)) : "Lendo"}</span><span class="lescudo" title="Pop-ups e anúncios bloqueados">🛡️<i>0</i></span>${nat ? `<button type="button" class="lfora" title="Se o site travar (verificação de robô, página que não abre), abre este capítulo no seu navegador">Abrir no navegador</button>` : ""}${podeTraduzir ? `<button type="button" class="lfora ltrad" title="Traduz os balões para o português">Traduzir</button><span class="ltradmsg"></span>` : ""}`;
  document.body.appendChild(bar); document.body.classList.add("lendo");
  const obra = fixLink(it.link);
  const st = { id, alt: !!alt, cap: capIni, capIni, urls: {}, hosts: new Set([hostSem(href)]), pronto: false, ultimo: "", nNat: 0, nJs: 0, plug, nat, off: null, irCap: (!moldeDe(it) && capIni > 0 && mesmaPagina(href, obra)) ? capIni : null };
  leitorAberto = st;
  montarMusicaLeitor(bar, st);
  const chip = bar.querySelector(".lcap"), nb = bar.querySelector(".lescudo i");
  // PC: saída de emergência para sites que barram o navegador do app (abre no Chrome / navegador padrão)
  const bFora = bar.querySelector(".lfora");
  if (bFora) bFora.onclick = () => { const u = st.ultimo || href; try { window.open(u, "_blank"); } catch (e) {} };
  // ---------- tradução ----------
  const bTrad = bar.querySelector(".ltrad");
  st.trad = { on: false, rodando: false, mostrando: true, feito: "" };
  const execPag = async (code) => { const v = await nat.executar(code); try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  const rotulo = (t) => { if (bTrad) bTrad.textContent = t; };
  // no PC a janela do site fica por cima do app: o aviso de erro aparece aqui na barra, ao lado do botão
  const avisoBarra = (t, ms = 12000, ok = false) => { const m = bar.querySelector(".ltradmsg"); if (!m) return; m.classList.toggle("ok", !!ok); m.textContent = t; m.title = t; clearTimeout(m._t); if (t) m._t = setTimeout(() => { m.textContent = ""; }, ms); };
  st.traduzirAgora = async () => {
    if (!bTrad || st.trad.rodando || leitorAberto !== st) return;
    const pag = st.ultimo || href;
    st.trad.rodando = true; st.trad.mostrando = true; rotulo("Traduzindo…"); avisoBarra("");
    try {
      const r = await traduzirCapitulo({
        executar: execPag,
        baixarImagem: (src, ref) => window.estanteNative.fetchBin(src, ref),
        token: () => currentUser.getIdToken(),
        progresso: (f, n) => rotulo(`Traduzindo ${f}/${n}`),
        cancelado: () => leitorAberto !== st || (st.ultimo && st.ultimo !== pag),
      });
      st.trad.feito = pag;
      rotulo(r.baloes ? "Ver original" : "Sem balões");
      avisoBarra(`${r.total} páginas · ${r.baloes} balões${r.falhas ? ` · ${r.falhas} sem baixar` : ""}`, 20000, true);
    } catch (e) {
      rotulo("Traduzir"); st.trad.on = false;
      const msg = String((e && e.message) || e);
      avisoBarra(msg === "login" ? "Entre na sua conta para traduzir." : "Não consegui traduzir: " + msg);
    } finally { st.trad.rodando = false; }
  };
  if (bTrad) bTrad.onclick = async () => {
    if (st.trad.rodando) return;
    if (!st.trad.on || st.trad.feito !== (st.ultimo || href)) { st.trad.on = true; return st.traduzirAgora(); }
    st.trad.mostrando = !st.trad.mostrando;
    await mostrarTraducao(execPag, st.trad.mostrando);
    rotulo(st.trad.mostrando ? "Ver original" : "Ver tradução");
  };
  const onEv = (ev) => {
    if (leitorAberto !== st) return;
    if (ev.tipo === "bloqueio") { st.nNat = ev.n; nb.textContent = st.nNat + st.nJs; return; }
    if ((ev.tipo === "url" || ev.tipo === "pagina") && ev.url) {
      // depois que a página abriu, um salto para outro site (propaganda que troca a página) é desfeito
      const h = hostSem(ev.url);
      if (!st.pronto) { if (h) st.hosts.add(h); }
      else if (h && !hostOk(st, h)) { st.nJs++; nb.textContent = st.nNat + st.nJs; if (st.ultimo) executarNoLeitor(st, `location.replace(${JSON.stringify(st.ultimo)})`); return; }
      if (h && hostOk(st, h)) st.ultimo = ev.url;
      if (ev.tipo === "pagina" && ev.sub === "carregou") { st.pronto = true; executarNoLeitor(st, LIMPA_JS); if (window.estanteNative) executarNoLeitor(st, CLIQUE_JS); if (st.trad && st.trad.on && st.traduzirAgora && st.trad.feito !== ev.url) setTimeout(() => st.traduzirAgora(), 1500); }
    }
    if (ev.tipo === "erro") { const sm = bar.querySelector(".ltit small"); if (sm) sm.textContent = `${host} · não carregou (${ev.texto || ev.codigo})`; return; }
    if (ev.tipo === "pagina") {
      if (st.irCap && ev.sub === "carregou" && mesmaPagina(ev.url, obra)) { const n0 = st.irCap; st.irCap = null; executarNoLeitor(st, codigoIrCap(n0)); }
      if (mesmaPagina(ev.url, obra)) return;            // na página da obra, o título não é de capítulo
      const n = capDaUrl(ev.url, alt ? it : (items.get(id) || it)) ?? capDoTexto(ev.texto);
      if (n != null) st.urls[n] = ev.url;
      if (n != null && n !== st.cap) { st.cap = n; chip.textContent = "Cap. " + fmtCap(n); chip.classList.remove("pula"); void chip.offsetWidth; chip.classList.add("pula"); salvarLeitura(st); }
      return;
    }
    const n = capDaUrl(ev.url, alt ? it : (items.get(id) || it));
    if (n != null) st.urls[n] = ev.url;
    if (n != null && n !== st.cap) { st.cap = n; chip.textContent = "Cap. " + fmtCap(n); chip.classList.remove("pula"); void chip.offsetWidth; chip.classList.add("pula"); salvarLeitura(st); }
  };
  if (nat) st.off = nat.ouvir(onEv);
  else {
    const h1 = await plug.addListener("url", (d) => onEv({ tipo: "url", url: d.url }));
    const h2 = await plug.addListener("bloqueio", (d) => onEv({ tipo: "bloqueio", n: d.n }));
    const h3 = await plug.addListener("pagina", (d) => onEv({ tipo: "pagina", sub: d.tipo, url: d.url, texto: d.texto }));
    const h4 = await plug.addListener("erro", (d) => onEv({ tipo: "erro", codigo: d.codigo, texto: d.texto }));
    st.off = () => { try { h1.remove(); h2.remove(); h3.remove(); h4.remove(); } catch (e) {} };
  }
  bar.querySelector(".lvolta").onclick = () => fecharLeitor();
  const topo = Math.ceil(bar.getBoundingClientRect().bottom);
  try { if (nat) await nat.abrir({ url: href, topo, bloquear: ANUNCIOS }); else await plug.abrir({ url: href, topo, bloquear: ANUNCIOS }); }
  catch (e) { fecharLeitorUI(); return false; }
  markSeen(id);
  return true;
}
const hostSem = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
const hostOk = (st, h) => [...st.hosts].some(b => h === b || h.endsWith("." + b) || b.endsWith("." + h));
function executarNoLeitor(st, code) {
  try { if (st.nat && st.nat.executar) st.nat.executar(code); else if (st.plug) st.plug.executar({ code }).catch(() => {}); } catch (e) {}
}
function fecharLeitorUI() {
  const st = leitorAberto; leitorAberto = null;
  pararMusica();
  if (st && st.off) try { st.off(); } catch (e) {}
  const b = $("#leitorBar"); if (b) b.remove(); document.body.classList.remove("lendo");
  return st;
}
// ---------- PC: sites que barram a janela de leitura do app (Manga Dash) ----------
// No PC, o Manga Dash não abre na janela de leitura (verificação de robô): o "Ler" abre direto no Chrome do computador.
const BARRAM_NO_PC = ["md"];
// Liga quando a tradução por IA dos sites em inglês estiver funcionando: a etiqueta passa a dizer "Traduzido por IA"
const TRADUCAO_PRONTA = false;

// Grava o progresso enquanto lê (não espera fechar a janela), para o outro aparelho já receber.
// Só avança: nunca grava um capítulo menor que o que já está salvo (que pode ter vindo do outro aparelho).
function gravarLeitura(st) {
  const it = items.get(st.id); if (!it || !st.cap) return null;
  const atual = Number(it.chapter) || 0;
  const url = !st.alt && st.urls[st.cap] && !mesmaPagina(st.urls[st.cap], fixLink(it.link)) ? st.urls[st.cap] : "";   // lendo em outro site: o card guarda só o capítulo
  if (st.cap > atual) {
    commit(st.id, { chapter: st.cap, lastReadAt: Date.now(), ...(url ? { capUrl: url, capUrlN: st.cap } : {}) });
    return true;
  }
  if (st.cap === atual && url && (url !== it.capUrl || Number(it.capUrlN) !== st.cap)) commit(st.id, { capUrl: url, capUrlN: st.cap });
  return false;
}
function salvarLeitura(st) { clearTimeout(st.tSalva); st.tSalva = setTimeout(() => gravarLeitura(st), 1200); }
async function fecharLeitor() {
  const st = fecharLeitorUI(); if (!st) return;
  clearTimeout(st.tSalva);
  try { if (st.nat) await st.nat.fechar(); else if (st.plug) await st.plug.fechar(); } catch (e) {}
  const it = items.get(st.id); if (!it) return;
  gravarLeitura(st);
  const fim = Number((items.get(st.id) || it).chapter) || 0;
  if (st.capIni !== undefined && fim > st.capIni) toast(`${it.title}: cap. ${fmtCap(st.capIni)} → ${fmtCap(fim)}`);
}
async function leitorVoltar() {
  const st = leitorAberto; if (!st) return false;
  let voltou = false;
  try { voltou = st.nat ? await st.nat.voltar() : !!(await st.plug.voltar()).voltou; } catch (e) {}
  if (!voltou) fecharLeitor();
  return true;
}
function openEditor(id, opt = {}) {
  const it = id ? items.get(id) : null;
  let cover = it ? it.cover || "" : "";
  let coverHD = null;   // Quad HD nova (enviada agora da galeria)
  let catId = it ? it.catId || "" : "", titulo2 = it ? it.titulo2 || "" : "", alias = it ? it.alias || "" : "", catNome = "", catSel = null;
  let confirmDel = false, modo = "ficha", aba = 0, lixeiraCache = null;
  try { modo = localStorage.getItem(ED_MODO_KEY) === "abas" && !opt.ficha ? "abas" : "ficha"; } catch (e) {}
  const stIni = it ? stOf(it) : "lendo", notaIni = it ? parseNota(it.nota) : 0;
  const notaTxt = (n) => n ? fmtNota(n) : "—";   // sem nota: só um traço, para caber a situação ao lado
  openModal(`
    <form id="ed" class="ed" autocomplete="off" novalidate>
      <div class="mhead"><h2>${it ? "Editar mangá" : "Novo mangá"}</h2><button type="button" class="edmodo" id="edModo"></button><button type="button" class="icon-btn" data-x>✕</button></div>
      <div class="edabas">${["Leitura", "Obra", "Capa"].map((a, i) => `<button type="button" data-aba="${i}">${a}</button>`).join("")}</div>
      <div class="mbody">
        <div class="edsec" data-sec="0">
          ${it ? "" : `<div class="ecol"><span class="elbl">Catálogo</span><div id="catBox"></div></div>`}
          <div class="ehero"><div class="cprev" id="cprev"></div><div class="tx"><h4 id="hNome"></h4><small id="hGen"></small><div id="hAnime"></div></div></div>
          <div id="dupBox"></div>
          <div class="edcampos">
            <div class="esep"></div>
            <div class="egrid egrid3">
              <div class="ecol"><span class="elbl">Capítulo</span><div class="estep"><button type="button" data-cap="-1" aria-label="Menos um">−</button><input name="chapter" inputmode="decimal" placeholder="0" value="${it ? fmtCap(it.chapter) : ""}"><button type="button" data-cap="1" aria-label="Mais um">+</button></div>${it && chk[it.id] && Number(chk[it.id].latest) > 0 ? `<span class="esaiu">Saiu até <b>${fmtCap(chk[it.id].latest)}</b></span>` : ""}</div>
              <div class="ecol"><span class="elbl">Nota</span><label class="ednota"><span id="notaTxt" class="${notaIni ? "" : "vazia"}">${notaTxt(notaIni)}</span> ▾<select name="nota" aria-label="Nota"><option value="">Sem nota</option>${NOTAS.map(n => `<option value="${n}" ${notaIni === n ? "selected" : ""}>${fmtNota(n)}</option>`).join("")}</select></label></div>
              <div class="ecol"><span class="elbl">Situação</span><span class="edext" id="edSit">—</span></div>
            </div>
            <div class="ecol"><span class="elbl">Status</span><div class="edst">${Object.entries(STATUS).map(([k, v]) => `<button type="button" class="s-${k} ${k === stIni ? "on" : ""}" data-st="${k}"><i></i>${v.label}</button>`).join("")}</div></div>
            <label class="etg"><span class="t"><b>Privado</b><small>Só você vê este mangá</small></span><input type="checkbox" id="edPriv" ${it && it.privado ? "checked" : ""}><span class="esw"></span></label>
            <div class="hint" id="edPrivDica">${it && bloqueioPublico(it) ? esc(MSG_BLOQ[bloqueioPublico(it)]) : ""}</div>
            <label class="etg"><span class="t"><b>Favorito</b><small>Aparece no filtro ★ Favoritos</small></span><input type="checkbox" id="edFav" ${it && favs.has(it.id) ? "checked" : ""}><span class="esw"></span></label>
            <label class="ecol"><span class="elbl">Comentário · aparece no seu perfil</span><textarea name="comentario" class="einp" maxlength="300" rows="3" placeholder="Ex.: começa lento, fica ótimo a partir do cap. 50">${esc(it ? it.comentario || "" : "")}</textarea></label>
            <div class="emais" id="edTagsBox"><button type="button" class="emh" id="edTagsBtn"><b>Ver tags</b><span class="seta">▾</span></button><div class="emc"><div class="ecol edtags" id="edTags"></div></div></div>
          </div>
        </div>
        <div class="emais ${it ? (opt.mais ? "aberto" : "") : "aberto cad"}" id="edMais">
          <button type="button" class="emh" id="edMaisBtn"><b>Mais opções</b><span class="seta">▾</span></button>
          <div class="emc">
            <div class="edsec" data-sec="1">
              <div class="egrid">
                <label class="ecol"><span class="elbl">Nome que aparece no card</span><input name="title" class="einp" maxlength="120" placeholder="Ex.: One Piece" value="${esc(it ? it.title : "")}"><small class="nomecat" id="nomeCat"></small></label>
                <label class="ecol"><span class="elbl">Link do site onde você lê</span><input name="link" class="einp" inputmode="url" placeholder="https://…" value="${esc(it ? it.link || "" : "")}"></label>
              </div>
              ${it ? `<div class="ecol"><span class="elbl">Catálogo</span><div id="catPick"></div><div id="catBox"><button type="button" class="btn" id="catLink">${catId ? "Trocar vínculo do catálogo" : "Vincular ao catálogo"}</button></div></div>` : `<div id="catPick"></div>`}
            </div>
            <div class="edsec" data-sec="2">
              <div class="ecol"><span class="elbl">Capa</span>
                <div class="ecapa"><div class="cprev" id="cprev2"></div>
                  <div class="ecbtns"><button type="button" class="btn" id="pick">Galeria</button><button type="button" class="btn" id="imgBusca">Buscar imagem</button><button type="button" class="btn" id="colarLink">Colar link</button><button type="button" class="btn lnk" id="rmCover">Remover capa</button></div>
                </div>
                <div class="urlrow hidden" id="urlRow"><input id="imgUrl" inputmode="url" placeholder="Cole o link da imagem"><button type="button" class="btn" id="useUrl">OK</button></div>
                <div id="imgPainel"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="mfoot">
        ${it ? `<button type="button" class="btn lnk" id="del">Excluir</button>` : ""}
        <span class="grow"></span>
        <button type="button" class="btn ghost" data-x>Cancelar</button>
        <button type="submit" class="btn primary" id="edOk">${it ? "Salvar" : "Adicionar"}</button>
      </div>
    </form>`, (root) => {
    const form = root.querySelector("#ed");
    const titleInput = root.querySelector("[name=title]"), chInput = root.querySelector("[name=chapter]");
    const prevs = [root.querySelector("#cprev"), root.querySelector("#cprev2")];
    let status = stIni;
    // ----- modo ficha / abas -----
    const aplicarModo = () => {
      form.classList.toggle("modo-abas", modo === "abas"); form.classList.toggle("modo-ficha", modo === "ficha");
      form.dataset.aba = String(aba);
      root.querySelector("#edModo").innerHTML = `${ED_ICO[modo]}${modo === "ficha" ? "Modo ficha" : "Modo abas"}`;
      root.querySelectorAll("[data-aba]").forEach(b => b.classList.toggle("on", +b.dataset.aba === aba));
    };
    root.querySelector("#edModo").onclick = () => { modo = modo === "ficha" ? "abas" : "ficha"; aba = 0; try { localStorage.setItem(ED_MODO_KEY, modo); } catch (e) {} aplicarModo(); };
    root.querySelectorAll(".edabas [data-aba]").forEach(b => b.onclick = () => { aba = +b.dataset.aba; aplicarModo(); });
    root.querySelector("#edMaisBtn").onclick = () => root.querySelector("#edMais").classList.toggle("aberto");
    aplicarModo();
    montarSites(root, () => [titleInput.value, titulo2, ...String(alias || "").split("|")]);
    // ----- topo: capa, nome, gêneros e anime -----
    const hNome = root.querySelector("#hNome"), hGen = root.querySelector("#hGen"), hAnime = root.querySelector("#hAnime");
    const pintaTopo = () => { hNome.textContent = titleInput.value.trim() || (it ? it.title : "Escolha no catálogo ou escreva o nome"); hNome.classList.toggle("vazio", !titleInput.value.trim()); };
    // ---- tags (opcionais): categorias em lista, abre uma por vez ----
    let tagsSel = limparTags(it && it.tags), tagsGen = [], tagsAberto = "", tagsAviso = "";
    const boxTags = root.querySelector("#edTags");
    const pintaTags = () => {
      const cheio = tagsSel.length >= TAG_MAX;
      boxTags.innerHTML = `<div class="tagtop"><span class="elbl">Tags · opcional</span><span class="tcont ${cheio ? "cheio" : ""}">${tagsSel.length}/${TAG_MAX}</span></div>
        <div class="tesc">${tagsSel.length ? tagsSel.map(t => `<button type="button" class="tsel" style="--c:${TAG_COR[t]}" data-tg="${esc(t)}" aria-label="Tirar ${esc(t)}">${esc(t)}</button>`).join("") : `<span class="tvazio">Nenhuma tag escolhida.</span>`}</div>
        ${tagsAviso ? `<div class="taviso">${esc(tagsAviso)}</div>` : ""}
        <div class="tcats">${gruposDaObra(tagsGen).map(g => { const q = g.t.filter(t => tagsSel.includes(t)).length, ab = tagsAberto === g.n;
          return `<div class="tcat ${ab ? "aberto" : ""}" style="--c:${g.c}"><button type="button" class="tcath" data-tcat="${esc(g.n)}"><i></i>${esc(g.n)}<span class="q">${q ? q + (q > 1 ? " marcadas" : " marcada") : ""}</span><span class="s">${ab ? "▴" : "▾"}</span></button>
            ${ab ? `<div class="topts">${g.t.map(t => { const on = tagsSel.includes(t); return `<button type="button" class="topt ${on ? "on" : (cheio ? "off" : "")}" data-tg="${esc(t)}">${esc(t)}<span class="ck">${on ? "✓" : ""}</span></button>`; }).join("")}</div>` : ""}</div>`; }).join("")}</div>`;
    };
    boxTags.addEventListener("click", (e) => {
      const c = e.target.closest("[data-tcat]"); if (c) { tagsAberto = tagsAberto === c.dataset.tcat ? "" : c.dataset.tcat; tagsAviso = ""; pintaTags(); return; }
      const b = e.target.closest("[data-tg]"); if (!b) return;
      const t = b.dataset.tg;
      if (tagsSel.includes(t)) { tagsSel = tagsSel.filter(x => x !== t); tagsAviso = ""; }
      else if (tagsSel.length >= TAG_MAX) tagsAviso = `Máximo de ${TAG_MAX} tags. Desmarque uma para trocar.`;
      else { tagsSel.push(t); tagsAviso = ""; }
      pintaTags();
    });
    pintaTags();
    root.querySelector("#edTagsBtn").onclick = () => root.querySelector("#edTagsBox").classList.toggle("aberto");   // começa fechado
    const pintaGeneros = (c) => { hGen.textContent = c && (c.generos || []).length ? c.generos.slice(0, 4).join(" · ") : ""; tagsGen = (c && c.generos) || []; pintaTags(); };
    pintaTopo();
    titleInput.addEventListener("input", () => { pintaTopo(); if (!cover) paintCover(); });
    // ----- capítulo, nota e status -----
    root.querySelectorAll("[data-cap]").forEach(b => b.onclick = () => { chInput.value = fmtCap(Math.max(0, Math.floor(parseCap(chInput.value)) + Number(b.dataset.cap))); });
    const notaSel = root.querySelector("[name=nota]"), notaSp = root.querySelector("#notaTxt");
    notaSel.onchange = () => { const n = parseNota(notaSel.value); notaSp.textContent = notaTxt(n); notaSp.classList.toggle("vazia", !n); };
    root.querySelectorAll("[data-st]").forEach(b => b.onclick = () => {
      status = b.dataset.st; root.querySelectorAll("[data-st]").forEach(x => x.classList.toggle("on", x === b));
      if (!it && status === "fila") chInput.value = "0";   // cadastrou como Na fila: começa do zero
    });
    // ----- catálogo -----
    const pick = root.querySelector("#catPick");
    const mostrarEscolha = (c) => {
      pick.innerHTML = c ? `<div class="catchosen">${c.capa ? `<img src="${esc(c.capa)}" alt="" referrerpolicy="no-referrer">` : ""}<div><b>${esc(c.titulo)}</b>${c.titulo2 ? `<small>${esc(c.titulo2)}</small>` : ""}<em>${esc(c.tipo || "")}</em></div><button type="button" class="mini" id="catUnlink" title="Desvincular">✕</button></div>` : "";
      const un = pick.querySelector("#catUnlink"); if (un) un.onclick = () => { catId = ""; titulo2 = ""; alias = ""; catNome = ""; catSel = null; mostrarEscolha(null); pintaGeneros(null); hAnime.innerHTML = ""; dicaNome(); };
      if (c) { catSel = c; catNome = nomePopular(c); pintaGeneros(c); dicaNome(); }
    };
    const dica = root.querySelector("#nomeCat");
    const dicaNome = () => {
      if (!catId || !catNome || norm(titleInput.value) === norm(catNome)) { dica.innerHTML = ""; return; }
      dica.innerHTML = `Nome no catálogo: <b>${esc(catNome)}</b> · <button type="button" class="linkbtn" id="usarCat">Usar este</button>`;
      const u = dica.querySelector("#usarCat"); if (u) u.onclick = () => { titleInput.value = catNome; pintaTopo(); dicaNome(); };
    };
    titleInput.addEventListener("input", dicaNome);
    // mangá repetido: já está na estante ou na lixeira
    const dupBox = root.querySelector("#dupBox");
    const limparDup = () => { dupBox.innerHTML = ""; form.classList.remove("dup"); };
    const mostrarDup = (tipo, x) => {
      form.classList.add("dup");
      dupBox.innerHTML = `<div class="edaviso"><span class="ic">${tipo === "est" ? "✓" : "↺"}</span><span class="tx"><b>${tipo === "est" ? "Este mangá já está na sua estante" : "Este mangá está na sua lixeira"}</b><small>${tipo === "est" ? `Capítulo ${fmtCap(x.chapter)} · ${STATUS[stOf(x)].label}` : "Volta com capítulo, nota e comentário"}</small></span></div>
        <div class="edavbtns"><button type="button" class="btn" id="dupOutro">Escolher outro</button><button type="button" class="btn primary" id="dupOk">${tipo === "est" ? "Abrir" : "Restaurar"}</button></div>`;
      dupBox.querySelector("#dupOutro").onclick = () => { limparDup(); catId = ""; catSel = null; titleInput.value = ""; cover = ""; paintCover(); pintaTopo(); pintaGeneros(null); hAnime.innerHTML = ""; mostrarEscolha(null); const q = root.querySelector("#catQ"); if (q) { q.value = ""; q.focus(); } };
      dupBox.querySelector("#dupOk").onclick = async () => {
        if (tipo === "est") { closeModal(); openEditor(x.id); return; }
        const ok = await restaurarDaLixeira(x); if (ok) closeModal();
      };
    };
    const lerLixeira = async () => {
      if (lixeiraCache) return lixeiraCache;
      try { lixeiraCache = (await getDocs(collection(db, "users", currentUser.uid, "lixeira"))).docs.map(d => ({ id: d.id, ...d.data() })); } catch (e) { lixeiraCache = []; }
      return lixeiraCache;
    };
    const aoEscolher = async (key, c) => {
      limparDup();
      catId = key; catNome = nomePopular(c); titulo2 = nomeSecundario(c, catNome); alias = aliasDe(c);
      titleInput.value = catNome; mostrarEscolha(c); pintaTopo();
      if (idadeDe(c) === "18+") { root.querySelector("#edPriv").checked = true; root.querySelector("#edPrivDica").textContent = "Obra 18+: sugerimos deixar privada. Desmarque se quiser mostrar na sua estante pública."; }
      if (c.capa && (!cover || !it)) { cover = c.capa; paintCover(); }
      preencherAnime(hAnime, key).then(() => preencherSit(sitEl, key));
      if (!it) {
        const naEst = [...items.values()].find(x => x.catId === key);
        if (naEst) { mostrarDup("est", naEst); return; }
        const naLix = (await lerLixeira()).find(x => x.catId === key);
        if (naLix && catId === key) mostrarDup("lix", naLix);
      }
    };
    const sitEl = root.querySelector("#edSit");
    if (catId) { lerCatalogo(catId).then(c => c && mostrarEscolha(c)); preencherAnime(hAnime, catId).then(() => preencherSit(sitEl, catId)); }
    if (!it) { montarBuscaCatalogo(root, "", aoEscolher); lerLixeira(); }
    const cl = root.querySelector("#catLink"); if (cl) cl.onclick = () => montarBuscaCatalogo(root, it.title, aoEscolher);
    // ----- capa -----
    const paintCover = () => {
      prevs.forEach(prev => {
        prev.innerHTML = cover ? `<img src="${esc(cover)}" alt="" referrerpolicy="no-referrer">` : phHTML(titleInput.value || "?", 30);
        const im = prev.querySelector("img");
        if (im) im.onerror = () => { if (prev.id !== "cprev") return; toast("Essa imagem não abriu. Tente outro link ou use uma foto do aparelho.", 4000); cover = ""; paintCover(); };
      });
      root.querySelector("#rmCover").style.display = cover ? "" : "none";
      if (cover && (!it || cover !== it.cover)) carregarVerificador().catch(() => {});   // já vai preparando a verificação
    };
    paintCover();
    [root.querySelector("#cprev"), root.querySelector("#cprev2")].forEach(prev => { if (!prev) return; prev.style.cursor = "zoom-in"; prev.addEventListener("click", () => {
      if (!cover) return;
      const hdAtual = coverHD || (it && cover === it.cover && hdMem.get(it.id) && hdMem.get(it.id).t === it.capaHD ? hdMem.get(it.id).img : null);
      if (hdAtual || !(it && cover === it.cover && Number(it.capaHD) > 0) || !currentUser) { telaCheia(hdAtual || cover); return; }
      (async () => {
        let v = null; try { v = await hdLer(it.id); } catch (e) {}
        if (!(v && v.t === it.capaHD)) { try { const d = await getDoc(doc(db, "users", currentUser.uid, "capasHD", it.id)); const x = d.exists() ? d.data() : null; v = x && x.t === it.capaHD ? x : null; if (v) hdGravar(it.id, { t: v.t, img: v.img }).catch(() => {}); } catch (e) {} }
        telaCheia(v ? v.img : cover);
      })();
    }); });
    const useBlob = async (blob) => {
      try { const [leve, hd] = await Promise.all([imageToCover(blob), imageToCoverHD(blob).catch(() => null)]); cover = leve; coverHD = hd; paintCover(); toast("Capa adicionada!"); }
      catch (e) { toast("Não consegui ler essa imagem."); }
    };
    const useUrl = () => {
      const u = fixLink(root.querySelector("#imgUrl").value);
      if (!u) { toast("Cole um link de imagem válido."); return; }
      if (u.length > 2000) { toast("Link longo demais."); return; }
      cover = u; paintCover(); root.querySelector("#imgUrl").value = ""; root.querySelector("#urlRow").classList.add("hidden");
    };
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelector("#pick").onclick = () => { const f = $("#file"); f.value = ""; f.onchange = () => f.files[0] && useBlob(f.files[0]); f.click(); };
    root.querySelector("#colarLink").onclick = () => { const r = root.querySelector("#urlRow"); r.classList.toggle("hidden"); if (!r.classList.contains("hidden")) root.querySelector("#imgUrl").focus(); };
    root.querySelector("#useUrl").onclick = useUrl;
    root.querySelector("#imgBusca").onclick = () => {
      const pn = root.querySelector("#imgPainel");
      pn.innerHTML = `<div class="sect" style="margin-top:10px"><p class="hint">Capas e imagens de AniList, MangaDex, MyAnimeList, Kitsu, Wallhaven e Danbooru. Toque em uma para usar.</p>
        <div class="urlrow"><input id="ibQ" placeholder="Nome da obra" value="${esc(titleInput.value)}"><button type="button" class="btn" id="ibGo">Buscar</button></div>
        <div id="ibRes" class="ibres"></div></div>`;
      const q = pn.querySelector("#ibQ"), res = pn.querySelector("#ibRes");
      const go = async () => {
        const t = q.value.trim(); if (!t) { q.focus(); return; }
        if (!navigator.onLine) { res.innerHTML = `<p class="hint">Sem internet.</p>`; return; }
        res.innerHTML = `<p class="hint">Buscando…</p>`;
        const vez = (go.vez = (go.vez || 0) + 1);
        const pintar = (l, fim) => {
          if (vez !== go.vez) return;
          res.innerHTML = l.length ? l.map(x => `<button type="button" class="ibopt${x.url === cover ? " on" : ""}" data-u="${esc(x.url)}" title="${esc(x.fonte)} · ${esc(x.nome)}"><img src="${esc(x.thumb || x.url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.ibopt').remove()"><small>${esc(x.fonte)}</small></button>`).join("") + (fim ? "" : `<p class="hint">Buscando mais…</p>`)
            : (fim ? `<p class="hint">Nada encontrado. Tente o nome em inglês, em japonês ou só parte do nome.</p>` : `<p class="hint">Buscando…</p>`);
          res.querySelectorAll("[data-u]").forEach(b => b.onclick = () => { cover = safeCover(b.dataset.u); paintCover(); res.querySelectorAll("[data-u]").forEach(x => x.classList.toggle("on", x === b)); });
        };
        // os outros nomes só entram quando a busca é pelo nome do próprio card
        const outros = norm(t) === norm(titleInput.value) ? [titulo2, ...String(alias || "").split("|"), ...((catSel && catSel.nomes) || []), catSel && catSel.nomeEN] : [];
        try { pintar(await buscaImagens(t, "capa", (l) => pintar(l, false), outros), true); }
        catch (e) { if (vez === go.vez) res.innerHTML = `<p class="err">Não consegui buscar agora. Tente de novo.</p>`; }
      };
      pn.querySelector("#ibGo").onclick = go;
      q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });
      go();
    };
    root.querySelector("#imgUrl").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); useUrl(); } });
    root.querySelector("#rmCover").onclick = () => { cover = ""; paintCover(); };
    const onPaste = (e) => {   // Ctrl+V de uma imagem em qualquer lugar da janela vira capa
      const dt = e.clipboardData; if (!dt) return;
      const img = [...dt.items].find(i => i.type && i.type.startsWith("image/"));
      if (img) { e.preventDefault(); useBlob(img.getAsFile()); }
    };
    document.addEventListener("paste", onPaste);
    prevs.forEach(prev => {
      prev.addEventListener("dragover", (e) => { e.preventDefault(); prev.classList.add("drag"); });
      prev.addEventListener("dragleave", () => prev.classList.remove("drag"));
      prev.addEventListener("drop", (e) => { e.preventDefault(); prev.classList.remove("drag"); const f = e.dataTransfer.files[0]; if (f && f.type.startsWith("image/")) useBlob(f); });
    });
    const del = root.querySelector("#del");
    if (del) del.onclick = () => {
      if (!confirmDel) { confirmDel = true; del.textContent = "Confirmar exclusão?"; del.classList.add("conf"); return; }
      remove(id); closeModal(); toast("Movido para a lixeira (fica lá por 30 dias).", 3500);
    };
    // ----- salvar -----
    let verificando = false;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (verificando || form.classList.contains("dup")) return;
      const fd = new FormData(form);
      const title = String(fd.get("title") || "").trim();
      if (!title) {
        toast(it ? "Escreva o nome do mangá." : "Escolha no catálogo ou escreva o nome do mangá.", 3500);
        if (modo === "abas") { aba = 1; aplicarModo(); } else root.querySelector("#edMais").classList.add("aberto");
        titleInput.focus(); return;
      }
      const chapter = parseCap(fd.get("chapter"));
      const rawLink = String(fd.get("link") || "").trim();
      const link = fixLink(rawLink);
      if (rawLink && !link) { toast("Esse link não parece válido."); return; }
      if (catId && catSel) titulo2 = nomeSecundario(catSel, title);   // nome próprio: embaixo fica o nome conhecido do catálogo
      let capTpl = String(fd.get("capTpl") || ""), capSep = String(fd.get("capSep") || "");
      if (!capTpl && it && it.capTpl && fixLink(it.link) === link) { capTpl = it.capTpl; capSep = it.capSep || "."; }
      const mesmoLink = !!(it && fixLink(it.link) === link);
      const data = { title, chapter, status, link, cover, catId, capTpl: link ? capTpl : "", capSep: link && capTpl ? capSep : "", capUrl: mesmoLink ? (it.capUrl || "") : "", capUrlN: mesmoLink ? (Number(it.capUrlN) || 0) : 0, titulo2: catId ? titulo2 : "", alias: catId ? alias : "",
        nota: parseNota(fd.get("nota")), comentario: String(fd.get("comentario") || "").trim().slice(0, 300), tags: limparTags(tagsSel) };
      const querFav = !!(root.querySelector("#edFav") && root.querySelector("#edFav").checked);
      // capa nova? confere se tem conteúdo adulto (no próprio aparelho)
      let capa18 = !!(it && it.capa18 && cover === it.cover);
      if (cover && (!it || cover !== it.cover)) {
        const sb = root.querySelector("#edOk"), txt = sb.textContent;
        verificando = true; sb.disabled = true; sb.textContent = "Verificando a capa…";
        capa18 = (await verificarImagem(cover)) === "adulto";
        verificando = false; sb.disabled = false; sb.textContent = txt;
        if (!root.isConnected) return;
      }
      data.capa18 = capa18;
      const bloq = bloqueioPublico(data);
      let querPriv = root.querySelector("#edPriv").checked;
      if (bloq && !querPriv) querPriv = true;
      const aviso = bloq ? MSG_BLOQ[bloq] : "";
      if (it) {
        if (!!it.privado !== querPriv) {
          // muda de coleção já com os dados novos (a capa e o nome entram juntos)
          items.set(id, { ...it, ...data }); if (!capa18) delete items.get(id).capa18;
          trocarPrivado(id, querPriv);
        }
        const patch = { ...data };
        if (coverHD && cover.startsWith("data:")) patch.capaHD = salvarCapaHD(id, coverHD);
        else if (cover !== it.cover) patch.capaHD = 0;
        if (chapter !== (Number(it.chapter) || 0)) patch.lastReadAt = Date.now();
        commit(id, patch, it); if (!capa18) { const n = items.get(id); if (n) delete n.capa18; }
        marcarFavorito(id, querFav);
        toast(aviso || "Salvo!", aviso ? 6000 : 2000);
      } else {
        const novo = { ...data, privado: querPriv }; if (!capa18) delete novo.capa18;
        const nid = create(novo);
        if (querFav) marcarFavorito(nid, true);
        if (coverHD && cover.startsWith("data:")) commit(nid, { capaHD: salvarCapaHD(nid, coverHD) }); toast(aviso || (querPriv ? "Adicionado como privado (só você vê)." : "Adicionado à estante!"), aviso ? 6000 : 2000);
      }
      // o botão vira ✓ por um instante e o editor fecha
      const okb = root.querySelector("#edOk");
      if (okb) { okb.disabled = true; okb.innerHTML = `<span>${esc(okb.textContent)}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>`; void okb.offsetWidth; okb.classList.add("salvou"); setTimeout(closeModal, 700); }
      else closeModal();
    });
    if (!it) setTimeout(() => { const q = root.querySelector("#catQ"); if (q) q.focus(); }, 50);
    return () => document.removeEventListener("paste", onPaste);
  });
}

function openGoto(id) {
  const it = items.get(id); if (!it) return;
  openModal(`
    <form id="gt" autocomplete="off">
      <div class="mhead"><h2>${esc(it.title)}</h2><button type="button" class="icon-btn" data-x>✕</button></div>
      <div class="mbody">
        <label class="f">Último capítulo lido<input name="ch" inputmode="decimal" value="${fmtCap(it.chapter)}" style="font-family:Bangers,Impact,sans-serif;font-size:30px;height:58px;letter-spacing:1px;text-align:center"></label>
        <div class="quick">${[1, 5, 10, 20].map(n => `<button type="button" class="btn" data-add="${n}">+${n}</button>`).join("")}</div>
      </div>
      <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="submit" class="btn primary">Salvar</button></div>
    </form>`, (root) => {
    const inp = root.querySelector("[name=ch]");
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelectorAll("[data-add]").forEach(b => b.onclick = () => { inp.value = fmtCap(Math.floor(parseCap(inp.value)) + Number(b.dataset.add)); });
    root.querySelector("#gt").addEventListener("submit", (e) => {
      e.preventDefault();
      const ch = parseCap(inp.value);
      if (ch !== (Number(it.chapter) || 0)) commit(id, { chapter: ch, lastReadAt: Date.now() });
      closeModal();
    });
    setTimeout(() => { inp.focus(); inp.select(); }, 50);
  });
}

// ---------- menu ----------
const isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
if (!isNativeApp && !window.estanteNative) document.documentElement.classList.add("web");
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch (e) {
    const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (x) {}
    ta.remove(); return ok;
  }
}
// ---------- Histórico de leitura ----------
// Cada mês é um documento users/{uid}/leituras/AAAA-MM com { m: { idMangá: { t, c, de, para, n, em, fim } } }:
// n = capítulos avançados no mês (voltar desconta), de/para = de qual capítulo a qual, fim = quando foi concluído.
const HIST_DESDE = Date.parse("2026-12-21T12:00:00-03:00");   // antes disso o app não guardava cada avanço
const MESES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MESES_LONGO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const mesDe = (t) => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
let leitMes = { id: "", m: {} };
function registrarLeitura(old, patch) {
  if (!currentUser || ui.visit || !old) return;
  const de = Number(old.chapter) || 0, para = "chapter" in patch ? Number(patch.chapter) || 0 : de;
  const conclui = patch.status === "concluido" && stOf(old) !== "concluido";
  if (para === de && !conclui) return;
  const agora = Date.now(), k = mesDe(agora), ja = leitMes.id === k ? leitMes.m[old.id] : null;
  const e = { t: String(old.title || "").slice(0, 200), c: String(old.catId || "").slice(0, 120), em: agora };
  if (para !== de) { e.n = increment(Math.floor(para) - Math.floor(de)); e.para = para; if (!ja) e.de = de; }
  if (conclui) e.fim = agora;
  anotarDiario(old.id, Math.floor(para) - Math.floor(de), conclui, agora);
  if (leitMes.id === k) leitMes.m[old.id] = { ...(ja || { de }), ...e, n: ((ja && ja.n) || 0) + (para !== de ? Math.floor(para) - Math.floor(de) : 0) };
  setDoc(doc(db, "users", currentUser.uid, "leituras", k), { m: { [old.id]: e } }, { merge: true }).catch(() => {});
}

// ---------- diário de leitura (dia e hora) e conquistas ----------
let diarioDocs = {};            // { "AAAA-MM": { d: { "DD": {...} } } }
let diarioPronto = false;
let conqCfg = { ganhas: {}, vistas: {} };
let conqCfgPronto = false;
function iniciarDiario(uid) {
  diarioDocs = {}; diarioPronto = false; conqCfg = { ganhas: {}, vistas: {} }; conqCfgPronto = false;
  getDocs(collection(db, "users", uid, "diario")).then(snap => {
    if (!currentUser || currentUser.uid !== uid) return;
    snap.forEach(d => { diarioDocs[d.id] = mesclarDia(diarioDocs[d.id], d.data()); });
    diarioPronto = true; agendarConquistas(2500);
  }).catch(() => { diarioPronto = true; });
  const mk = mesKey(Date.now());
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "diario", mk), (d) => { if (d.exists() && !d.metadata.hasPendingWrites) { diarioDocs[mk] = d.data(); agendarConquistas(3000); } }, () => {}));
  extraUnsubs.push(onSnapshot(doc(db, "users", uid, "config", "conquistas"), (d) => {
    const v = (d.exists() && d.data()) || {};
    conqCfg = { ganhas: v.ganhas || {}, vistas: v.vistas || {} }; conqCfgPronto = true;
    filaConquistas();
  }, () => {}));
}
const mesclarDia = (a, b) => ({ d: { ...((a && a.d) || {}), ...((b && b.d) || {}) } });
// avanço de 1 a MAX_AVANCO capítulos conta como leitura; conclusão fica anotada no dia
function anotarDiario(id, avanco, conclui, agora) {
  if (!currentUser || ui.visit || !id) return;
  const conta = avanco >= 1 && avanco <= MAX_AVANCO;
  if (!conta && !conclui) return;
  const mk = mesKey(agora), dd = diaKey(agora).slice(8), hh = String(new Date(agora).getHours()).padStart(2, "0");
  const e = {};
  if (conta) { e.n = increment(avanco); e.h = { [hh]: increment(avanco) }; e.o = { [id]: increment(avanco) }; }
  if (conclui) e.f = { [id]: 1 };
  // cópia local na hora (as conquistas não esperam o servidor)
  const loc = (diarioDocs[mk] = diarioDocs[mk] || { d: {} }); const dia = (loc.d[dd] = loc.d[dd] || {});
  if (conta) { dia.n = (dia.n || 0) + avanco; dia.h = { ...(dia.h || {}), [hh]: ((dia.h || {})[hh] || 0) + avanco }; dia.o = { ...(dia.o || {}), [id]: ((dia.o || {})[id] || 0) + avanco }; }
  if (conclui) dia.f = { ...(dia.f || {}), [id]: 1 };
  setDoc(doc(db, "users", currentUser.uid, "diario", mk), { d: { [dd]: e } }, { merge: true }).catch(() => {});
  agendarConquistas(2500);
}
let tConq = null;
function agendarConquistas(ms) { clearTimeout(tConq); tConq = setTimeout(() => avaliarConquistas().catch(() => {}), ms); }
async function avaliarConquistas() {
  if (!currentUser) return;
  if (!diarioPronto || !conqCfgPronto || !loaded) { agendarConquistas(3000); return; }
  const uid = currentUser.uid, dias = diasDoDiario(diarioDocs);
  // tipo (mangá, manhwa, manhua) das obras concluídas, pela ficha do catálogo
  const tipos = {};
  const fechadas = new Set(); Object.values(dias).forEach(e => Object.keys(e.f || {}).forEach(id => fechadas.add(id)));
  await Promise.all([...fechadas].map(async id => { const it = items.get(id); if (it && it.catId) { const c = await lerCatalogo(it.catId).catch(() => null); tipos[id] = (c && c.tipo) || ""; } }));
  if (!currentUser || currentUser.uid !== uid) return;
  const ganhou = avaliar(dias, (id) => tipos[id] || "");
  const novas = [...ganhou].filter(k => !conqCfg.ganhas[k]);
  if (novas.length) {
    const agora = Date.now(), add = {}; novas.forEach((k, i) => { add[k] = agora + i; });
    conqCfg.ganhas = { ...conqCfg.ganhas, ...add };
    await setDoc(doc(db, "users", uid, "config", "conquistas"), { ganhas: add }, { merge: true }).catch(() => {});
    filaConquistas();
  }
  publicarResumo(dias);
}
// o que quem visita vê: conquistas, mais lido da semana passada e dias de leitura recentes
function publicarResumo(dias) {
  if (!currentUser || !myProfile || !myProfile.apelido) return;
  const ml = maisLidoSemana(dias, (id) => { const it = items.get(id); return !!it && !it.privado; });
  const semana = ml ? { k: ml.k, id: ml.id, n: ml.n, t: String((items.get(ml.id) || {}).title || "").slice(0, 120) } : null;
  const dias7 = diasRecentes(dias);
  const conq = {}; Object.entries(conqCfg.ganhas || {}).forEach(([k, v]) => { if (conqDe(k)) conq[k] = Number(v) || 1; });
  const igual = JSON.stringify(myProfile.semana || null) === JSON.stringify(semana) && JSON.stringify(myProfile.dias7 || []) === JSON.stringify(dias7) && JSON.stringify(myProfile.conq || {}) === JSON.stringify(conq);
  if (igual) return;
  myProfile = { ...myProfile, semana, dias7, conq };
  updateDoc(doc(db, "perfis", currentUser.uid), { semana, dias7, conq }).catch(() => {});
}
// animação: só quando a pessoa está na estante (nunca no leitor), uma vez para cada conquista
let conqMostrando = false, conqEsperando = false;
function filaConquistas() {
  if (conqMostrando || conqEsperando || !currentUser) return;
  const pend = Object.keys(conqCfg.ganhas || {}).filter(k => conqDe(k) && !conqCfg.vistas[k]).sort((a, b) => conqCfg.ganhas[a] - conqCfg.ganhas[b]);
  if (!pend.length) return;
  conqEsperando = true;
  const uid = currentUser.uid;
  (async () => {
    for (let i = 0; i < 1800; i++) {
      await new Promise(r => setTimeout(r, i ? 2000 : 1200));
      if (!currentUser || currentUser.uid !== uid) { conqEsperando = false; return; }
      if (!document.querySelector("#abertura,#tut,#marcoBd,.marco-bd,.confm,#novBd,#conqBd") && !$("#bd").classList.contains("open") && !leitorAberto && !document.hidden) break;
    }
    conqEsperando = false;
    const k = pend[0]; if (!conqCfg.ganhas[k] || conqCfg.vistas[k]) { filaConquistas(); return; }
    mostrarConquista(k, () => {
      conqCfg.vistas = { ...conqCfg.vistas, [k]: true };
      setDoc(doc(db, "users", uid, "config", "conquistas"), { vistas: { [k]: true } }, { merge: true }).catch(() => {});
      setTimeout(filaConquistas, 400);
    });
  })();
}
let somConq = null;
async function tocarSomConquista() {
  if (!somLigado()) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = (somConq && somConq.ctx) || new Ctx();
    if (ctx.state === "suspended") await ctx.resume();
    if (!somConq || !somConq.buf) { const r = await fetch("sons/conquista.mp3"); const ab = await r.arrayBuffer(); somConq = { ctx, buf: await ctx.decodeAudioData(ab) }; }
    const src = ctx.createBufferSource(); src.buffer = somConq.buf; src.connect(ctx.destination); src.start();
  } catch (e) { try { new Audio("sons/conquista.mp3").play().catch(() => {}); } catch (x) {} }
}
function mostrarConquista(k, aoFechar) {
  const c = conqDe(k); if (!c) { if (aoFechar) aoFechar(); return; }
  conqMostrando = true;
  const bd = document.createElement("div"); bd.id = "conqBd"; bd.className = "conqbd";
  bd.innerHTML = `<div class="conqcx" role="dialog" aria-label="Conquista desbloqueada">
    <div class="conqtit">CONQUISTA DESBLOQUEADA!</div>
    <img class="conqic" src="${c.img}" alt="">
    <div class="conqnm">${esc(c.n)}</div><div class="conqfr">${esc(c.f)}</div>
    <button type="button" class="conqx" aria-label="Fechar">✕</button></div>`;
  document.body.appendChild(bd);
  tocarSomConquista();
  setTimeout(() => bd.classList.add("tranco"), 420);
  const fechar = () => { if (!bd.isConnected) return; bd.remove(); conqMostrando = false; if (aoFechar) aoFechar(); };
  bd.querySelector(".conqx").onclick = fechar;
}
// Mural de conquistas: ganhas em cor, faltantes apagadas (sem cadeado); tocar mostra o nome e a frase (ou como ganhar)
function openMural(uid, apelido) {
  const meu = !uid || (currentUser && uid === currentUser.uid);
  const ganhas = meu ? (conqCfg.ganhas || {}) : ((ui.visit && ui.visit.uid === uid && ui.visit.perfil && ui.visit.perfil.conq) || {});
  const n = CONQ.filter(c => ganhas[c.k]).length;
  openModal(`
    <div class="mhead"><h2>Mural de conquistas${meu ? "" : ` <small class="h2sub">@${esc(apelido || "")}</small>`}</h2><span class="murcnt">${n} de ${CONQ.length}</span><button type="button" class="icon-btn" data-x aria-label="Fechar">✕</button></div>
    <div class="mbody murbody"><div class="murgrade">${CONQ.map(c => `<button type="button" class="muric ${ganhas[c.k] ? "" : "off"}" data-k="${c.k}" aria-label="${esc(c.n)}"><img src="${c.img}" alt=""></button>`).join("")}</div>
    <p class="hint murdica">${meu ? "Toque num ícone para ver como ganhar. As que ainda faltam ficam apagadas." : "Toque num ícone para ver o nome e a frase."}</p></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelectorAll("[data-k]").forEach(b => b.onclick = () => fichaConquista(root, b.dataset.k, !!ganhas[b.dataset.k]));
  }, { wide: true });
}
function fichaConquista(root, k, ganhou) {
  const c = conqDe(k); if (!c) return;
  const o = document.createElement("div"); o.className = "conqficha";
  o.innerHTML = `<div class="cfcx"><button type="button" class="cfx" aria-label="Fechar">✕</button><img class="${ganhou ? "" : "off"}" src="${c.img}" alt=""><b>${esc(c.n)}</b><p>${esc(ganhou ? c.f : c.d)}</p></div>`;
  o.onclick = (e) => { if (e.target === o || e.target.closest(".cfx")) o.remove(); };
  document.body.appendChild(o);
}
let histCache = null;   // { em, docs: { "AAAA-MM": { idMangá: {...} } } }
async function lerHistorico() {
  if (histCache && Date.now() - histCache.em < 30e3) return histCache.docs;
  const docs = {};
  try { (await getDocs(collection(db, "users", currentUser.uid, "leituras"))).forEach(d => { docs[d.id] = (d.data() || {}).m || {}; }); } catch (e) {}
  if (leitMes.id) docs[leitMes.id] = { ...(docs[leitMes.id] || {}), ...leitMes.m };
  histCache = { em: Date.now(), docs }; return docs;
}
// meses de um período, do mais antigo ao mais novo
function mesesDoPeriodo(per, docs) {
  const hoje = new Date(), y = hoje.getFullYear(), m = hoje.getMonth(), out = [];
  const n = { mes: 1, tri: 3, sem: 6 }[per];
  if (n) { for (let i = n - 1; i >= 0; i--) out.push(mesDe(new Date(y, m - i, 1))); return out; }
  if (per === "ano") { for (let i = 0; i <= m; i++) out.push(mesDe(new Date(y, i, 1))); return out; }
  if (typeof per === "number") { for (let i = 0; i < 12; i++) out.push(mesDe(new Date(per, i, 1))); return out; }
  const ks = Object.keys(docs).sort(); if (!ks.length) return [mesDe(Date.now())];
  const [a1, m1] = ks[0].split("-").map(Number);
  for (let d = new Date(a1, m1 - 1, 1); mesDe(d) <= mesDe(Date.now()); d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push(mesDe(d));
  return out;
}
// soma o período: por mangá e por mês
async function resumoPeriodo(per) {
  const docs = await lerHistorico(), meses = mesesDoPeriodo(per, docs);
  const ini = new Date(Number(meses[0].slice(0, 4)), Number(meses[0].slice(5)) - 1, 1).getTime();
  const porMes = meses.map(k => Object.values(docs[k] || {}).reduce((x, e) => x + Math.max(0, Number(e.n) || 0), 0));
  const obras = {};
  for (const k of meses) for (const [id, e] of Object.entries(docs[k] || {})) {
    const o = obras[id] || (obras[id] = { id, t: e.t, c: e.c, n: 0, de: null, para: null, fim: 0 });
    o.n += Number(e.n) || 0; if (o.de == null && e.de != null) o.de = e.de; if (e.para != null) o.para = e.para; if (e.fim) o.fim = e.fim; if (e.t) o.t = e.t;
  }
  const lista = Object.values(obras).map(o => ({ ...o, n: Math.max(0, o.n) })).filter(o => o.n > 0 || o.fim).sort((a, b) => b.n - a.n || (b.fim || 0) - (a.fim || 0));
  // mangás lidos antes do histórico existir: só a data da última leitura
  const antigos = per === "mes" && mesDe(Date.now()) !== mesDe(HIST_DESDE) ? [] : [...items.values()].filter(it => !obras[it.id] && it.lastReadAt && it.lastReadAt < HIST_DESDE && it.lastReadAt >= ini && (typeof per !== "number" || new Date(it.lastReadAt).getFullYear() === per));
  const gen = {};
  for (const o of lista) { if (!o.n) continue; const c = o.c ? await lerCatalogoAtual(o.c) : null; ((c && c.generos) || []).slice(0, 3).forEach(g => gen[g] = (gen[g] || 0) + o.n); }
  const gTop = Object.entries(gen).sort((a, b) => b[1] - a[1])[0];
  return { meses, porMes, lista, antigos, caps: lista.reduce((x, o) => x + o.n, 0), concl: lista.filter(o => o.fim).length, genero: gTop ? gTop[0] : "" };
}
const retroAno = () => { const d = new Date(); return d.getMonth() === 11 ? d.getFullYear() : d.getMonth() === 0 ? d.getFullYear() - 1 : 0; };   // de 1º/12 a 31/1
function openHistorico() {
  let per = "mes";
  openModal(`
    <div class="mhead"><h2>Histórico</h2><button type="button" class="icon-btn" data-x aria-label="Fechar">✕</button></div>
    <div class="mbody hist"><div class="hper">${[["mes", "Este mês"], ["tri", "3 meses"], ["sem", "6 meses"], ["ano", "Este ano"], ["tudo", "Tudo"]].map(([k, v]) => `<button type="button" data-per="${k}" class="${k === per ? "on" : ""}">${v}</button>`).join("")}</div>
    <div id="hCorpo"><div class="hint">Carregando…</div></div></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const corpo = root.querySelector("#hCorpo");
    const desenha = async () => {
      const r = await resumoPeriodo(per); if (!corpo.isConnected) return;
      const mx = Math.max(1, ...r.porMes);
      const capa = (id, t) => { const it = items.get(id), c = it && safeCover(it.cover); return `<span class="hcapa">${c ? `<img src="${esc(c)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc((t || "?").trim().charAt(0).toUpperCase())}</span>`; };
      const ra = retroAno();
      corpo.innerHTML = `
        <div class="hnums"><div><b>${r.caps}</b><span>capítulos lidos</span></div><div><b>${r.lista.filter(o => o.n).length}</b><span>mangás lidos</span></div><div><b>${r.concl}</b><span>${r.concl === 1 ? "concluído" : "concluídos"}</span></div></div>
        ${r.genero ? `<p class="hgen">Gênero mais lido: <b>${esc(r.genero)}</b></p>` : ""}
        ${r.meses.length > 1 ? `<div class="gvtag htag"><span>CAPÍTULOS POR MÊS</span></div>
          <div class="hgraf">${r.meses.slice(-12).map((k, i, a) => { const v = r.porMes[r.porMes.length - a.length + i]; return `<div class="c"><span class="v">${v || ""}</span><div class="b ${v ? "" : "z"}" style="height:${Math.round(v / mx * 62)}px"></div><span class="m">${MESES_CURTO[Number(k.slice(5)) - 1]}</span></div>`; }).join("")}</div>` : ""}
        <div class="gvtag htag"><span>MANGÁS DO PERÍODO</span></div>
        ${r.lista.length || r.antigos.length ? `<div class="hlista">${r.lista.map(o => `<div class="hrow">${capa(o.id, o.t)}<span class="tx">${esc((items.get(o.id) || {}).title || o.t || "")}<small>${o.n ? `cap. ${fmtCap(o.de || 0)} → ${fmtCap(o.para || 0)} · +${o.n}` : "Concluído no período"}</small></span>${o.fim ? `<span class="hfim">Concluído</span>` : ""}</div>`).join("")}
          ${r.antigos.map(it => `<div class="hrow">${capa(it.id, it.title)}<span class="tx">${esc(it.title)}<small class="hant">Antes do histórico: última leitura em ${new Date(it.lastReadAt).toLocaleDateString("pt-BR")}</small></span></div>`).join("")}</div>`
          : `<div class="nvazio">Nenhuma leitura neste período.</div>`}
        ${ra ? `<button type="button" class="hretbt" id="hRet"><span class="tg">${ra}</span><span class="tx">Retrospectiva do ano<small>Seu ano de leitura em resumo</small></span><span class="gvch"></span></button>` : ""}`;
      const rb = corpo.querySelector("#hRet"); if (rb) rb.onclick = () => abrirRetrospectiva(ra);
    };
    root.querySelectorAll("[data-per]").forEach(b => b.onclick = () => { per = b.dataset.per; root.querySelectorAll("[data-per]").forEach(x => x.classList.toggle("on", x === b)); desenha(); });
    desenha();
  }, { reabrir: openHistorico });
}
async function dadosRetro(ano) {
  const r = await resumoPeriodo(ano), docs = await lerHistorico();
  const mais = r.lista.filter(o => o.n)[0];
  let melhor = null;
  for (const o of r.lista) { const it = items.get(o.id), nt = it && parseNota(it.nota); if (nt != null && (!melhor || nt > melhor.nota)) melhor = { t: it.title, nota: nt }; }
  let mf = -1, mfv = 0; r.porMes.forEach((v, i) => { if (v > mfv) { mfv = v; mf = i; } });
  return { ano, caps: r.caps, lidos: r.lista.filter(o => o.n).length, concl: r.concl, mais: mais ? { t: (items.get(mais.id) || {}).title || mais.t, n: mais.n } : null,
    genero: r.genero, melhor, mes: mf >= 0 ? { nome: MESES_LONGO[Number(r.meses[mf].slice(5)) - 1], n: mfv } : null, ap: (myProfile && myProfile.apelido) || "", vazio: !Object.keys(docs).length };
}
async function abrirRetrospectiva(ano) {
  const d = await dadosRetro(ano);
  const old = document.querySelector(".retbd"); if (old) old.remove();
  const bd = document.createElement("div"); bd.className = "retbd telacheia";
  const ln = (a, b) => b ? `<div class="ln">${a}<span>${esc(b)}</span></div>` : "";
  bd.innerHTML = `<div class="retw"><div class="retc">
      <div class="h"><span>SUA ESTANTE</span><br>EM ${ano}</div>
      ${d.ap ? `<div class="ap">@${esc(d.ap)}</div>` : ""}
      <div class="big">${d.caps}</div><div class="lb">capítulos lidos no ano</div>
      <div class="g2"><div><b>${d.lidos}</b><span>${d.lidos === 1 ? "mangá lido" : "mangás lidos"}</span></div><div><b>${d.concl}</b><span>${d.concl === 1 ? "concluído" : "concluídos"}</span></div></div>
      ${ln("Mais lido", d.mais ? `${d.mais.t} · ${d.mais.n} caps.` : "")}${ln("Gênero favorito", d.genero)}${ln("Melhor nota", d.melhor ? `${d.melhor.t} · ${fmtNota(d.melhor.nota)}` : "")}${ln("Mês mais forte", d.mes ? `${d.mes.nome} · ${d.mes.n} caps.` : "")}
      ${ano === 2026 ? `<p class="retobs">O histórico começou em dezembro de 2026, então este ano conta só daí em diante.</p>` : ""}
      <div class="rod2"><span class="logo"><span class="mark">ESTANTE</span> de mangás</span><span>${ano}</span></div>
    </div><div class="reta"><button type="button" class="btn" data-n>Fechar</button></div></div>`;
  bd.onclick = (e) => { if (e.target === bd) bd.remove(); };
  bd.querySelector("[data-n]").onclick = () => bd.remove();
  document.body.appendChild(bd);
}
function openMenu() {
  const u = currentUser || {}, adm = isAdmin(u), ap = myProfile && myProfile.apelido;
  const row = (id, t, sub = "", extra = "") => `<button type="button" class="gvrow" id="${id}"><span class="tx">${t}${sub ? `<small>${sub}</small>` : ""}</span>${extra}<span class="gvch"></span></button>`;
  const sw = (on) => `<span class="gvsw ${on ? "on" : ""}"></span>`;
  const sec = (t, corpo, cls = "") => `<div class="gvsec ${cls}"><div class="gvtag"><span>${t}</span></div>${corpo}</div>`;
  const tema = apar.tema || "sistema";
  openModal(`
    <div class="mhead"><h2>Menu</h2><button type="button" class="icon-btn" data-x aria-label="Fechar">✕</button></div>
    <div class="mbody gvmenu">
      <div class="gvperfil">${avatarHTML(myProfile && myProfile.foto, ap || u.email || "?", "gvav")}
        <div class="gvnm"><div class="gvap">${ap ? "@" + esc(ap) : esc(u.email || "Sua conta")}<span class="gvselo hidden" id="mSelo"></span></div>${ap ? `<div class="gvem">${esc(u.email || "")}</div>` : ""}</div></div>
      ${sec("SUA ESTANTE", row("mHist", "Histórico de leitura", "O que você leu por período") + row("mMarcos", "Seus marcos", "Os mangás que você já concluiu") + row("mMural", "Mural de conquistas", "Os troféus que você ganhou lendo") + row("mLix", "Lixeira", "O que você apagou fica " + LIX_DIAS + " dias")
        + `<div class="gvrow gvrot"><span class="tx">Mangá novo entra<small>Onde ele aparece na Minha ordem</small></span></div>
        <div class="gvseg gvseg2" id="mNovo">${[["fim", "No fim"], ["topo", "No topo"]].map(([k, v]) => `<button type="button" data-novo="${k}" class="${novoEntra() === k ? "on" : ""}">${v}</button>`).join("")}</div>`)}
      ${sec("APARÊNCIA", `<div class="gvrow gvrot"><span class="tx">Tema</span></div>
        <div class="gvseg" id="mTema">${[["claro", "Claro"], ["escuro", "Escuro"], ["sistema", "Do sistema"]].map(([k, v]) => `<button type="button" data-tema="${k}" class="${tema === k ? "on" : ""}">${v}</button>`).join("")}</div>
        ${row("mApar", "Mangás por linha e texto", "Também no botão de quadradinhos da estante")}
        <button type="button" class="gvrow" id="mLeve"><span class="tx">Modo leve<small>Capas mais leves. Só neste aparelho.</small></span>${sw(modoLeve)}</button>`)}
      ${sec("SONS E ABERTURA", `<button type="button" class="gvrow" id="mAbre"><span class="tx">Animação ao abrir o app<small>A abertura com o logo. Só neste aparelho.</small></span>${sw(apar.abertura !== "off")}</button>
        <button type="button" class="gvrow ${apar.abertura === "off" ? "gvdesl" : ""}" id="mAbreSom"><span class="tx">Som da abertura<small>Só toca com a animação ligada</small></span>${sw(apar.aberturaSom !== "off")}</button>
        <button type="button" class="gvrow" id="mSom" aria-pressed="${somLigado()}"><span class="tx">Sons das animações<small>Marcos e conquistas</small></span>${sw(somLigado())}</button>
        ${row("mMus", "Música de fundo", "Toca enquanto você lê no app")}`)}
      ${sec("AJUDA", row("mNov", "Novidades", "O que chegou nas últimas versões") + row("mGuia", "Guia do app") + row("mSupport", "Reportar problema"))}
      ${sec("SEUS DADOS E CONTA", row("mExport", "Salvar cópia da estante", isNativeApp ? "Copia todos os seus mangás para colar onde quiser" : "Um arquivo com todos os seus mangás") + row("mImport", "Restaurar cópia") + row("mSenha", "Trocar senha"))}
      ${adm ? sec("ADMINISTRAÇÃO", `<button type="button" class="gvrow gvcab" id="mAdmCab"><span class="tx">Painel do administrador<small>Só você vê esta parte</small></span><span class="gvval">4 itens</span><span class="gvch"></span></button>
        <div class="gvsub">${row("mAdmin", "Quem pode usar") + row("mReports", "Relatos de problemas") + row("mDen", "Denúncias") + row("mLab", "Laboratório")}</div>`, "gvadm") : ""}
      <div class="gvsair"><button type="button" class="gvrow" id="mOut"><span class="tx">Sair da conta</span></button><button type="button" class="gvrow" id="mDel"><span class="tx">Excluir minha conta</span></button></div>
      <div class="gvrod">Seus mangás sincronizam em todos os aparelhos.
        <div class="l">${window.APP_VERSION ? `<span class="v">Versão 1.${esc(String(window.APP_VERSION))}</span>` : "<span></span>"}<button type="button" id="mCred">Créditos das músicas</button></div></div>
    </div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    eFundador(u.uid).then(t => { const el = root.querySelector("#mSelo"); if (t && el && el.isConnected) { el.textContent = t; el.classList.remove("hidden"); } });
    const ir = (id, fn) => { const b = root.querySelector("#" + id); if (b) b.onclick = () => abrirFilho(fn); };
    ir("mMus", openMusica); ir("mHist", openHistorico); const bNov = root.querySelector("#mNov"); if (bNov) bNov.onclick = () => { closeModal(); mostrarNovidades(NOVIDADES.slice().reverse(), null); }; ir("mMarcos", openMarcos); { const bm = root.querySelector("#mMural"); if (bm) bm.onclick = () => abrirFilho(openMural, currentUser.uid, myProfile && myProfile.apelido); } ir("mLix", openLixeira); ir("mGuia", openGuia); ir("mSupport", openSupport);
    ir("mSenha", openSenha); ir("mDel", openExcluirConta); ir("mCred", openCreditos);
    ir("mAdmin", openAdmin); ir("mReports", openReports); ir("mDen", openDenuncias); ir("mLab", openLab);
    const cab = root.querySelector("#mAdmCab"); if (cab) cab.onclick = () => cab.closest(".gvadm").classList.toggle("aberto");
    root.querySelectorAll("[data-tema]").forEach(b => b.onclick = () => {
      apar.tema = b.dataset.tema; salvarAparencia();
      root.querySelectorAll("[data-tema]").forEach(x => x.classList.toggle("on", x === b));
    });
    root.querySelectorAll("[data-novo]").forEach(b => b.onclick = () => {
      salvarNovoEntra(b.dataset.novo);
      root.querySelectorAll("[data-novo]").forEach(x => x.classList.toggle("on", x === b));
    });
    root.querySelector("#mLeve").onclick = () => {
      const old = document.querySelector(".confm"); if (old) old.remove();
      const cf = document.createElement("div"); cf.className = "confm";
      cf.innerHTML = `<div class="cx"><b>${modoLeve ? "Desativar o Modo leve?" : "Ativar o Modo leve?"}</b><p>O app vai reiniciar para o modo que você escolheu. Leva só alguns segundos.</p><div class="two"><button type="button" class="btn" data-n>Cancelar</button><button type="button" class="btn primary" data-s>Reiniciar</button></div></div>`;
      cf.onclick = (e) => { if (e.target === cf) cf.remove(); };
      cf.querySelector("[data-n]").onclick = () => cf.remove();
      cf.querySelector("[data-s]").onclick = () => { try { if (modoLeve) localStorage.removeItem(MODO_LEVE_KEY); else localStorage.setItem(MODO_LEVE_KEY, "1"); } catch (e) {} location.reload(); };
      document.body.appendChild(cf);
    };
    ir("mApar", openAparencia);
    { const ba = root.querySelector("#mAbre"), bs = root.querySelector("#mAbreSom");
      ba.onclick = () => { const liga = apar.abertura === "off"; apar.abertura = liga ? "on" : "off"; salvarAparencia(); ba.querySelector(".gvsw").classList.toggle("on", liga); bs.classList.toggle("gvdesl", !liga); };
      bs.onclick = () => { if (apar.abertura === "off") return; const liga = apar.aberturaSom === "off"; apar.aberturaSom = liga ? "on" : "off"; salvarAparencia(); bs.querySelector(".gvsw").classList.toggle("on", liga); }; }
    root.querySelector("#mSom").onclick = (e) => {
      const b = e.currentTarget, liga = !somLigado(); definirSom(liga);
      b.setAttribute("aria-pressed", String(liga)); b.querySelector(".gvsw").classList.toggle("on", liga);
    };
    root.querySelector("#mExport").onclick = async () => {
      const data = JSON.stringify({ app: "estante-mangas", exportedAt: new Date().toISOString(), mangas: [...items.values()].map(clean) }, null, 2);
      if (isNativeApp) { toast(await copyText(data) ? "Cópia da estante copiada! Cole num bloco de notas ou mande para você mesmo." : "Não consegui copiar.", 5000); return; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
      a.download = `estante-mangas-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast("Cópia da estante salva!");
    };
    root.querySelector("#mImport").onclick = () => {
      const f = $("#importFile"); f.value = "";
      f.onchange = async () => {
        try {
          const json = JSON.parse(await f.files[0].text());
          const list = Array.isArray(json) ? json : json.mangas;
          if (!Array.isArray(list)) throw new Error("formato");
          let batch = writeBatch(db), n = 0;
          for (const m of list) {
            if (!m || !m.title) continue;
            const id = m.id && /^[\w-]{1,100}$/.test(m.id) ? m.id : doc(col).id;
            batch.set(doc(col, id), clean(m));
            if (++n % 400 === 0) { await batch.commit(); batch = writeBatch(db); }
          }
          await batch.commit();
          toast(`${n} mangás restaurados!`); closeModal();
        } catch (e) { toast("Esse arquivo não é um backup válido."); }
      };
      f.click();
    };
    root.querySelector("#mOut").onclick = (e) => {   // confirmação ali mesmo, no lugar do botão
      const b = e.currentTarget, box = document.createElement("div"); box.className = "gvconf";
      box.innerHTML = `<b>Tem certeza que deseja sair?</b><div class="two"><button type="button" class="btn" data-n>Cancelar</button><button type="button" class="btn primary" data-s>Sair</button></div>`;
      b.replaceWith(box);
      box.querySelector("[data-n]").onclick = () => box.replaceWith(b);
      box.querySelector("[data-s]").onclick = () => { closeModal(); fullSignOut(); };
    };
  }, { reabrir: openMenu, gaveta: true, chave: "menu" });
}
// "Mangá novo entra": no fim ou no topo da "Minha ordem" (da conta, vale em todos os aparelhos)
let cfgPrefs = {};
// favoritos: lista só do dono (config/favs), ninguém mais vê
let favs = new Set();
// ---------- Música de fundo ----------
// lista: até 5 músicas [{k, n, c}] (k = id do catálogo ou de uma música própria deste aparelho); vol 0–100
let musCfg = { lista: [], vol: 30 };
const musErro = {};   // k -> motivo, quando o download falhou
const MUDO_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>`;
function salvarMusica() {
  if (!currentUser) return;
  setDoc(doc(db, "users", currentUser.uid, "config", "musica"), { lista: musCfg.lista.slice(0, 5).map(x => ({ k: String(x.k), n: String(x.n).slice(0, 80), c: String(x.c || "").slice(0, 30) })), vol: Math.round(musCfg.vol) }).catch(() => {});
}
// ☰ › Música de fundo: até 5 itens (música sozinha ou playlist pronta), o volume e como funciona no leitor
const NOTA_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 4v10.6A3.5 3.5 0 1 0 12 18V8h6V4z"/></svg>`;
const PROX_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5l9 7-9 7z"/><rect x="16" y="5" width="3" height="14" rx="1"/></svg>`;
const PLAY_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>`;
const STOP_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>`;
// a 1ª música da playlist que este aparelho ainda precisa (na hora de escolher, só ela baixa)
const primeiraDe = (pl) => pl && pl.m[0];
function animMusicaHTML() {
  return `<div class="m2anim">
    <div class="m2bar"><span class="m2volta">‹ Estante</span><span class="m2tit"><b>Seu mangá</b><small data-sub>site do mangá</small></span><span class="m2cap">Cap. 214</span><span class="m2bol" data-bol>${MUDO_SVG}</span><span class="m2prox off" data-prox>${PROX_SVG}</span><span class="m2tap" data-tap></span></div>
    <div class="m2leg"><b data-t></b><small data-x></small><span class="m2dots"><i></i><i></i><i></i><i></i></span></div></div>`;
}
// animação em loop da seção "No leitor": mostra o toque em cada botão e explica ao lado
function rodarAnimMusica(root) {
  const el = root.querySelector(".m2anim"); if (!el) return () => {};
  const bol = el.querySelector("[data-bol]"), px = el.querySelector("[data-prox]"), tap = el.querySelector("[data-tap]"), sub = el.querySelector("[data-sub]"), tt = el.querySelector("[data-t]"), tx = el.querySelector("[data-x]"), dots = [...el.querySelectorAll(".m2dots i")];
  const passos = [
    { alvo: bol, t: "Toque para ligar a música", x: "O capítulo sempre abre sem música. Um toque e começa a 1.", f: () => { bol.classList.add("on"); bol.innerHTML = NOTA_SVG + "1"; px.classList.remove("off"); sub.textContent = "♪ 1 · Eletrônica · Electric Dream"; } },
    { alvo: px, t: "Pule para a próxima da playlist", x: "Esse botão só aparece quando está tocando uma playlist.", f: () => { sub.textContent = "♪ 1 · Eletrônica · Red Doors 2.0"; } },
    { alvo: bol, t: "Cada toque troca de música", x: "1, 2, 3… na ordem da sua lista.", f: () => { bol.innerHTML = NOTA_SVG + "2"; px.classList.add("off"); sub.textContent = "♪ 2 · JRPG Epic Rock"; } },
    { alvo: bol, t: "Depois da última, fica sem música", x: "Toque de novo para voltar à 1.", f: () => { bol.classList.remove("on"); bol.innerHTML = MUDO_SVG; sub.textContent = "Sem música"; } }];
  const ini = () => { bol.classList.remove("on"); bol.innerHTML = MUDO_SVG; px.classList.add("off"); sub.textContent = "site do mangá"; };
  let i = 0, vivo = true; const ts = new Set();
  const espera = (fn, ms) => { const t = setTimeout(() => { ts.delete(t); if (vivo && el.isConnected) fn(); }, ms); ts.add(t); };
  const passo = () => {
    const p = passos[i]; tt.textContent = p.t; tx.textContent = p.x; dots.forEach((d, k) => d.classList.toggle("on", k === i));
    espera(() => { const r = p.alvo.getBoundingClientRect(), b = tap.parentElement.getBoundingClientRect(), z = b.width / (tap.parentElement.offsetWidth || b.width) || 1;
      tap.style.left = ((r.left - b.left + r.width / 2) / z) + "px"; tap.style.top = ((r.top - b.top + r.height / 2) / z) + "px";
      tap.classList.remove("go"); void tap.offsetWidth; tap.classList.add("go"); espera(p.f, 250); }, 900);
    i++; if (i === passos.length) { i = 0; espera(() => { ini(); passo(); }, 3400); } else espera(passo, 2600);
  };
  ini(); espera(passo, 500);
  return () => { vivo = false; ts.forEach(clearTimeout); };
}
function openMusica() {
  openModal(`
    <div class="mhead"><h2>Música de fundo</h2><button type="button" class="icon-btn" data-x aria-label="Fechar">✕</button></div>
    <div class="mbody m2"><div class="musc"></div>
      <div class="gvsec"><div class="gvtag"><span>VOLUME</span></div><div class="m2vol"><input type="range" min="0" max="100" step="1" value="${Math.round(musCfg.vol)}" id="musVr" aria-label="Volume"><b id="musVv">${Math.round(musCfg.vol)}%</b></div></div>
      <div class="gvsec"><div class="gvtag"><span>NO LEITOR</span></div>${animMusicaHTML()}</div>
    </div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const corpo = root.querySelector(".musc");
    let tocando = "", aberta = {};
    const vr = root.querySelector("#musVr"); let vt = null;
    vr.oninput = () => { musCfg.vol = +vr.value; root.querySelector("#musVv").textContent = vr.value + "%"; volumeMusica(musCfg.vol); clearTimeout(vt); vt = setTimeout(salvarMusica, 600); };
    const pinta = async () => {
      const lista = musCfg.lista || [];
      // estado de cada item: ok (baixada), baixando, erro, longe (música do aparelho que está em outro aparelho)
      const est = await Promise.all(lista.map(async x => { const pl = playlistDe(x.k); const k = pl ? primeiraDe(pl) : x.k;
        return (await guardada(k)) ? "ok" : musicaDe(k) ? (musErro[k] ? "erro" : "baixando") : "longe"; }));
      const salvas = {}; for (const x of lista) { const pl = playlistDe(x.k); if (pl) salvas[pl.id] = await Promise.all(pl.m.map(async id => !!(await guardada(id)))); }
      if (!corpo.isConnected) return;
      const chv = `<span class="gvch" aria-hidden="true"></span>`, fantasma = `<span class="gvch m2fant" aria-hidden="true"></span>`;
      const sub = (x, e) => e === "ok" ? `<small class="ok">${esc(x.c || "Do aparelho")} · ${musicaDe(x.k) ? "Baixada no aparelho" : "Só neste aparelho"}</small>`
        : e === "baixando" ? `<small>${esc(x.c)} · Baixando…</small>`
        : e === "erro" ? `<small class="ruim">Não baixou (${esc(musErro[x.k])}). Toque para tentar de novo.</small>`
        : `<small class="ruim">Está em outro aparelho</small>`;
      corpo.innerHTML = `<div class="gvsec"><div class="gvtag m2lg"><span>SUAS MÚSICAS</span><div class="m2leg2"><em><i style="background:var(--red)"></i>Música</em><em><i style="background:var(--c-fim)"></i>Playlist</em></div></div>
        ${[0, 1, 2, 3, 4].map(i => { const x = lista[i];
          if (!x) return `<div class="gvrow m2vz"><span class="m2n v">${i + 1}</span><span class="tx">Vazio</span><button type="button" class="m2add" data-add>+ Adicionar</button>${fantasma}</div>`;
          const e = est[i], pl = playlistDe(x.k), toca = tocando === x.k;
          const botoes = `${e === "ok" ? `<button type="button" class="m2ib" data-ouvir="${i}" title="${toca ? "Parar" : "Ouvir"}">${toca ? STOP_SVG : PLAY_SVG}</button>` : ""}<button type="button" class="m2ib" data-rm="${i}" title="Tirar da lista">✕</button>`;
          if (pl) {
            const sv = salvas[pl.id] || [];
            return `<div class="gvrow m2pl${aberta[pl.id] ? " aberto" : ""}" data-pl="${pl.id}" data-i="${i}"><span class="m2n pr">${i + 1}</span><span class="tx">${esc(pl.n)}<small>${e === "erro" ? `<span class="ruim">Não baixou.</span> <button type="button" class="m2re" data-re="${i}">Tentar de novo</button>` : `${pl.m.length} músicas · toque para ver a lista`}</small></span>${botoes}${chv}</div>
              <div class="m2sub${aberta[pl.id] ? " on" : ""}">${pl.m.map((id, k) => { const m = musicaDe(id); return `<div><span><b>${k + 1}.</b>${esc(m ? m.n : id)}</span><em class="${sv[k] ? "ok" : ""}">${sv[k] ? "Baixada" : "Baixa quando tocar"}</em></div>`; }).join("")}</div>`;
          }
          return `<div class="gvrow${e === "erro" ? " m2tenta" : ""}" data-i="${i}"><span class="m2n">${i + 1}</span><span class="tx">${esc(x.n)}${sub(x, e)}</span>${botoes}${fantasma}</div>`;
        }).join("")}</div>`;
      corpo.querySelectorAll("[data-add]").forEach(b => b.onclick = () => { pararPrevia(); tocando = ""; abrirFilho(openCatMusica); });
      corpo.querySelectorAll("[data-rm]").forEach(b => b.onclick = (ev) => {
        ev.stopPropagation();
        const x = lista[+b.dataset.rm]; if (!x) return;
        pararPrevia(); tocando = "";
        musCfg.lista = lista.filter((_, i) => i !== +b.dataset.rm); salvarMusica();
        if (!musicaDe(x.k) && !playlistDe(x.k)) apagarGuardada(x.k);   // música própria: some do aparelho também
        pinta();
      });
      corpo.querySelectorAll("[data-ouvir]").forEach(b => b.onclick = async (ev) => {
        ev.stopPropagation();
        const x = lista[+b.dataset.ouvir]; if (!x) return;
        if (tocando === x.k) { pararPrevia(); tocando = ""; return pinta(); }
        const pl = playlistDe(x.k), k = pl ? primeiraDe(pl) : x.k;
        tocando = x.k; pinta();
        if (!(await ouvirPrevia(k, musCfg.vol, () => { tocando = ""; if (corpo.isConnected) pinta(); }))) { tocando = ""; toast("Não consegui tocar essa música."); pinta(); }
      });
      corpo.querySelectorAll("[data-pl]").forEach(el => el.onclick = (ev) => { if (ev.target.closest("button")) return; aberta[el.dataset.pl] = !aberta[el.dataset.pl]; el.classList.toggle("aberto"); const sb = el.nextElementSibling; if (sb) sb.classList.toggle("on"); });
      corpo.querySelectorAll("[data-re]").forEach(bt => bt.onclick = (ev) => { ev.stopPropagation(); const pl = playlistDe((lista[+bt.dataset.re] || {}).k); if (pl) { delete musErro[primeiraDe(pl)]; baixarFaltando(); pinta(); } });
      corpo.querySelectorAll(".m2tenta").forEach(el => el.onclick = (ev) => { if (ev.target.closest("[data-rm]")) return; const x = lista[+el.dataset.i]; if (x) { delete musErro[x.k]; baixarFaltando(); pinta(); } });
      if (est.includes("baixando")) baixarFaltando();
    };
    // baixa o que falta neste aparelho: a música sozinha inteira; da playlist, só a 1ª (as outras baixam ao tocar)
    const baixarFaltando = () => (musCfg.lista || []).forEach(x => {
      const pl = playlistDe(x.k), k = pl ? primeiraDe(pl) : x.k;
      if (!musicaDe(k) || musErro[k]) return;
      baixarMusica(k).then(() => { if (corpo.isConnected) pinta(); }, (e) => { musErro[k] = String((e && e.message) || "sem internet"); if (corpo.isConnected) pinta(); });
    });
    pinta();
    const parar = rodarAnimMusica(root);
    return () => { pararPrevia(); parar(); };
  });
}
function openCatMusica() {
  openModal(`
    <div class="mhead"><h2>Escolher música</h2><button type="button" class="icon-btn" data-x aria-label="Fechar">✕</button></div>
    <div class="mbody m2"><div class="musc"></div><input type="file" accept="audio/*" id="musArq" hidden></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const corpo = root.querySelector(".musc"); let tocando = "";
    const cheia = () => (musCfg.lista || []).length >= 5;
    const pinta = () => {
      const tem = new Set((musCfg.lista || []).map(x => x.k));
      const linha = (k, ouvir, t, sm) => `<div class="gvrow"><button type="button" class="m2ib" data-ouvir="${esc(ouvir)}" data-k="${esc(k)}" title="${tocando === k ? "Parar" : "Ouvir"}">${tocando === k ? STOP_SVG : PLAY_SVG}</button><span class="tx">${esc(t)}<small>${esc(sm)}</small></span>${tem.has(k) ? `<span class="m2feita">✓ Escolhida</span>` : `<button type="button" class="m2esc" data-esc="${esc(k)}" ${cheia() ? "disabled" : ""}>Escolher</button>`}</div>`;
      corpo.innerHTML = `${cheia() ? `<p class="m2dica">Sua lista já tem 5. Tire uma para escolher outra.</p>` : ""}
        <div class="gvsec"><div class="gvtag"><span>PLAYLISTS PRONTAS</span></div>${PLAYLISTS.map(p => linha("pl:" + p.id, p.m[0], p.n, `${p.m.length} músicas · ${p.d}`)).join("")}</div>
        ${CLIMAS.map(c => `<div class="gvsec"><div class="gvtag"><span>${esc(c.toUpperCase())}</span></div>${MUSICAS.filter(m => m.c === c && !m.pl).map(m => linha(m.id, m.id, m.n, m.a)).join("")}</div>`).join("")}
        <div class="gvsec"><div class="gvtag"><span>DO SEU APARELHO</span></div><button type="button" class="gvrow" id="musProp" ${cheia() ? "disabled" : ""}><span class="tx">Escolher uma música do aparelho<small>Fica só neste aparelho</small></span><span class="gvch" aria-hidden="true"></span></button></div>`;
      corpo.querySelectorAll("[data-ouvir]").forEach(b => b.onclick = async () => {
        const k = b.dataset.k, id = b.dataset.ouvir;
        if (tocando === k) { pararPrevia(); tocando = ""; return pinta(); }
        tocando = k; pinta();
        if (!(await ouvirPrevia(id, musCfg.vol, () => { tocando = ""; if (corpo.isConnected) pinta(); }))) { tocando = ""; if (corpo.isConnected) { toast("Essa música ainda não está disponível."); pinta(); } }
      });
      corpo.querySelectorAll("[data-esc]").forEach(b => b.onclick = () => {
        if (cheia()) return;
        const k = b.dataset.esc, pl = playlistDe(k), m = pl ? null : musicaDe(k); if (!pl && !m) return;
        pararPrevia();
        musCfg.lista = [...(musCfg.lista || []), pl ? { k, n: pl.n, c: "Playlist" } : { k: m.id, n: m.n, c: m.c }]; salvarMusica();
        const kb = pl ? primeiraDe(pl) : m.id;
        baixarMusica(kb).catch((e) => { musErro[kb] = String((e && e.message) || "sem internet"); });
        voltarModal();
      });
      const arq = root.querySelector("#musArq");
      corpo.querySelector("#musProp").onclick = () => { if (cheia()) return; pararPrevia(); arq.value = ""; arq.click(); };
      arq.onchange = async () => {
        const f = arq.files && arq.files[0]; if (!f || cheia()) return;
        if (f.size > 60 * 1024 * 1024) { toast("Essa música é grande demais (máximo 60 MB)."); return; }
        try {
          const k = await guardarPropria(f);
          musCfg.lista = [...(musCfg.lista || []), { k, n: (f.name || "Minha música").replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 80), c: "Do aparelho" }]; salvarMusica();
          voltarModal();
        } catch (e) { toast("Não consegui guardar essa música no aparelho."); }
      };
    };
    pinta();
    return () => pararPrevia();
  });
}
// o botão da música no leitor: 1 → 2 → … → sem música → 1. Só passa pelo que este aparelho pode tocar.
// Playlist: toca na ordem da lista, uma atrás da outra; o ⏭ pula para a próxima; depois da última volta à 1ª.
// Cada música da playlist baixa quando vai tocar, e a seguinte já vai baixando enquanto a atual toca.
async function montarMusicaLeitor(bar, st) {
  const lista = (musCfg.lista || []).slice(0, 5); if (!lista.length) return;
  const pode = await Promise.all(lista.map(async x => { const pl = playlistDe(x.k); if (pl) return true; return !!musicaDe(x.k) || !!(await guardada(x.k)); }));
  if (leitorAberto !== st || !bar.isConnected) return;
  const ordem = lista.map((_, i) => i + 1).filter(n => pode[n - 1]);
  if (!ordem.length) return;
  let atual = 0, faixa = 0;   // REGRA: todo capítulo abre com a música desligada; o primeiro toque vai para o 1
  const b = document.createElement("button"); b.type = "button"; b.className = "lmus";
  const px = document.createElement("button"); px.type = "button"; px.className = "lprox"; px.hidden = true; px.title = "Próxima música da playlist"; px.innerHTML = PROX_SVG;
  const cap = bar.querySelector(".lcap"); if (cap) { cap.after(b); b.after(px); } else { bar.appendChild(b); bar.appendChild(px); }
  const sm = bar.querySelector(".ltit small"), orig = sm ? sm.textContent : "";
  const nome = (t) => { if (!sm) return; sm.textContent = t; clearTimeout(sm._mt); sm._mt = setTimeout(() => { if (sm.isConnected) sm.textContent = orig; }, 2000); };
  const plAtual = () => atual ? playlistDe(lista[atual - 1].k) : null;
  const pinta = () => { b.classList.toggle("toca", !!atual); b.classList.toggle("pl", !!plAtual()); b.innerHTML = atual ? NOTA_SVG + String(atual) : MUDO_SVG; b.title = atual ? "Música " + atual + " · toque para trocar" : "Sem música · toque para ligar"; px.hidden = !plAtual(); };
  let vez = 0;
  const tocaFaixa = async (pl, mostrar, tentativas = 0) => {
    const eu = vez, id = pl.m[faixa % pl.m.length], m = musicaDe(id);
    if (mostrar) nome(`♪ ${atual} · ${pl.n} · ${m ? m.n : ""}`);
    if (!(await guardada(id))) {
      try { await baixarMusica(id); } catch (e) {
        if (eu !== vez) return;
        // sem internet: pula para a próxima que já está no aparelho
        if (tentativas < pl.m.length - 1) { faixa = (faixa + 1) % pl.m.length; return tocaFaixa(pl, false, tentativas + 1); }
        nome("Sem internet para baixar a playlist"); return;
      }
    }
    if (eu !== vez || leitorAberto !== st) return;
    const ok = await tocarGuardada(id, musCfg.vol, false, () => { if (eu !== vez || leitorAberto !== st) return; faixa = (faixa + 1) % pl.m.length; vez++; tocaFaixa(pl, true); });
    if (!ok) nome(`Não consegui tocar ${m ? m.n : "a música"}`);
    const prox = pl.m[(faixa + 1) % pl.m.length]; guardada(prox).then(g => { if (!g) baixarMusica(prox).catch(() => {}); });
  };
  const toca = async (mostrar) => {
    const eu = ++vez;
    if (!atual) { pararMusica(); if (mostrar) nome("Sem música"); return; }
    const x = lista[atual - 1], pl = playlistDe(x.k);
    if (pl) { faixa = 0; return tocaFaixa(pl, mostrar); }
    if (mostrar) nome(`♪ ${atual} · ${x.n}`);
    if (!(await guardada(x.k))) {
      try { nome(`Baixando ${x.n}…`); await baixarMusica(x.k); } catch (e) { if (eu === vez) nome(`Não deu para baixar ${x.n}`); return; }
      if (mostrar && eu === vez) nome(`♪ ${atual} · ${x.n}`);
    }
    if (eu !== vez || leitorAberto !== st) return;
    if (!(await tocarGuardada(x.k, musCfg.vol))) nome(`Não consegui tocar ${x.n}`);
  };
  b.onclick = () => { const p = ordem.indexOf(atual); atual = !atual ? ordem[0] : (p >= ordem.length - 1 ? 0 : ordem[p + 1]); pinta(); toca(true); };
  px.onclick = () => { const pl = plAtual(); if (!pl) return; faixa = (faixa + 1) % pl.m.length; vez++; tocaFaixa(pl, true); };
  pinta();
}
// ---------- Novidades ----------
const NOV_INICIO = 170;   // a tela de Novidades nasceu na 1.171: quem nunca viu começa daqui
async function verNovidades(uid) {
  let vista = NOV_INICIO;
  try { const d = await getDoc(doc(db, "users", uid, "config", "novidades")); if (d.exists()) vista = Number((d.data() || {}).vista) || NOV_INICIO; } catch (e) { return; }
  const ver = Number(window.APP_VERSION) || 0;
  const lista = NOVIDADES.filter(n => n.v > vista && (!ver || n.v <= ver));
  if (!lista.length) return;
  // espera a abertura, o tutorial, marcos e janelas abertas saírem da frente
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, i ? 2000 : 2500));
    if (!currentUser || currentUser.uid !== uid) return;
    if (!document.querySelector("#abertura,#tut,#marcoBd,.marco-bd,.confm,#novBd") && !$("#bd").classList.contains("open") && !leitorAberto) break;
    if (i === 119) return;
  }
  mostrarNovidades(lista, () => setDoc(doc(db, "users", uid, "config", "novidades"), { vista: Math.max(...lista.map(n => n.v)) }).catch(() => {}));
}
function mostrarNovidades(lista, aoFechar) {
  if (!lista.length || $("#novBd")) return;
  let i = 0, timer = null;
  const pc = () => window.matchMedia("(min-width:760px)").matches;
  const bd = document.createElement("div"); bd.id = "novBd"; bd.className = "novbd";
  const fechar = () => { clearTimeout(timer); bd.remove(); if (aoFechar) aoFechar(); };
  const pinta = () => {
    clearTimeout(timer); timer = null;
    const n = lista[i], ult = i === lista.length - 1;
    bd.innerHTML = `<div class="nov" role="dialog" aria-label="Novidade no app">
      <div class="ntopo"><span class="ntag">Novidade no app</span><span class="ncont">${i + 1} de ${lista.length}</span><button type="button" class="npula">Pular tudo</button></div>
      <div class="nilu">${n.ilu(pc())}<div class="nv-escuro"></div><div class="nv-balao"></div><span class="nv-toque" hidden></span></div>
      <h2>${esc(n.t)}</h2><p>${esc(n.d)}</p>
      ${n.leg ? `<div class="nv-leg"><span><i class="nv-si nv-v">i</i>Tudo funciona</span><span><i class="nv-si nv-a">i</i>Funciona em parte</span><span><i class="nv-si nv-r">i</i>Só abre o site</span><span><i class="nv-si nv-c">i</i>Em teste</span></div>` : ""}
      <div class="npontos">${lista.length > 1 ? lista.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("") : ""}</div>
      <div class="nbts">${i ? `<button type="button" class="btn nvolta">Voltar</button>` : ""}<button type="button" class="btn nvai">${ult ? "Entendi" : "Próxima"}</button></div></div>`;
    bd.querySelector(".npula").onclick = fechar;
    bd.querySelector(".nvai").onclick = () => { if (ult) fechar(); else { i++; pinta(); } };
    const v = bd.querySelector(".nvolta"); if (v) v.onclick = () => { i--; pinta(); };
    const il = bd.querySelector(".nilu"), ba = bd.querySelector(".nv-balao"), tq = bd.querySelector(".nv-toque");
    const fases = n.fases || [];
    if (!fases.length) return;
    let aceso = null, k = 0;
    // um momento da ilustração: o alvo fica aceso por cima do escurecido e o balão aponta para ele
    const fase = (f) => {
      if (!il.isConnected) return;
      if (f.on) f.on(il);
      if (aceso) { aceso.classList.remove("nv-aceso"); }
      aceso = il.querySelector(f.alvo); if (!aceso) return;
      aceso.classList.add("nv-aceso");
      ba.textContent = f.b; ba.className = "nv-balao nv-" + f.lado; ba.style.left = ""; ba.style.right = "";
      const r = il.getBoundingClientRect(), a = aceso.getBoundingClientRect(), z = r.width / il.offsetWidth || 1;
      const ax = (a.left - r.left) / z, ay = (a.top - r.top) / z, aw = a.width / z, ah = a.height / z, W = il.offsetWidth;
      let bl;
      if (f.lado === "esq") { bl = ax - 14 - ba.offsetWidth; ba.style.top = (ay + ah / 2 - ba.offsetHeight / 2) + "px"; }
      else if (f.lado === "cima") { bl = Math.max(8, ax + aw / 2 - ba.offsetWidth / 2); ba.style.top = (ay - ba.offsetHeight - 16) + "px"; }
      else { bl = Math.max(8, Math.min(W - ba.offsetWidth - 8, ax + aw / 2 - ba.offsetWidth / 2)); ba.style.top = (ay + ah + 14) + "px"; }
      ba.style.left = bl + "px";
      ba.style.setProperty("--sx", Math.max(10, Math.min(ba.offsetWidth - 22, ax + aw / 2 - bl - 6)) + "px");
      const t = f.toque ? il.querySelector(typeof f.toque === "string" ? f.toque : f.alvo) : (fases.length === 1 ? aceso : null);
      if (t) { const q = t.getBoundingClientRect(); tq.hidden = false; tq.style.left = ((q.left - r.left) / z + q.width / z / 2 - 15) + "px"; tq.style.top = ((q.top - r.top) / z + q.height / z / 2 - 15) + "px"; } else tq.hidden = true;
    };
    const prox = () => { timer = setTimeout(() => { ba.classList.add("nv-some"); timer = setTimeout(() => { k = (k + 1) % fases.length; fase(fases[k]); prox(); }, 450); }, fases[k].dur || 3500); };
    requestAnimationFrame(() => { fase(fases[0]); if (fases.length > 1) prox(); });
  };
  document.body.appendChild(bd);
  pinta();
}

function marcarFavorito(id, sim) {
  if (!id || !currentUser) return;
  const antes = favs.has(id); if (antes === !!sim) return;
  if (sim) favs.add(id); else favs.delete(id);
  setDoc(doc(db, "users", currentUser.uid, "config", "favs"), { ids: [...favs].slice(0, 2000) }).catch(() => {});
  if (!ui.visit) renderChips();
}
const novoEntra = () => cfgPrefs.novo === "topo" ? "topo" : "fim";
function salvarNovoEntra(v) {
  cfgPrefs = { ...cfgPrefs, novo: v === "topo" ? "topo" : "fim" };
  if (currentUser) setDoc(doc(db, "users", currentUser.uid, "config", "prefs"), { novo: cfgPrefs.novo }).catch(() => {});
}

// ---------- administrador ----------
function inviteText(email) {
  return `Oi! Te liberei na Estante de Mangás 📚\n\n` +
    `1) Baixe o app: ${downloadUrl || "(link de download)"}\n` +
    `   • Android: EstanteMangas.apk  • PC: EstanteMangas-Setup.exe\n` +
    `2) Abra, toque em "Primeiro acesso" e use o e-mail ${email}\n` +
    `3) Confirme o e-mail pelo link que chegar e pronto!`;
}
async function alternarFundador(uid, nome, bt) {
  const era = await eFundador(uid);
  try {
    if (era) await deleteDoc(doc(db, "fundadores", uid));
    else await setDoc(doc(db, "fundadores", uid), { desde: Date.now(), nome: String(nome || "").slice(0, 60), titulo: uid === currentUser.uid ? "Fundador" : "Membro fundador" });
    fundCache[uid] = era ? false : (uid === currentUser.uid ? "Fundador" : "Membro fundador"); if (bt) bt.classList.toggle("on", !era);
    toast(era ? "Selo retirado." : (uid === currentUser.uid ? "Selo Fundador na sua vitrine!" : "Agora é membro fundador!"), 2500);
  } catch (e) { toast("Não foi possível agora (sem internet ou sem permissão)."); }
}
function openAdmin() {
  let unsubInv = null;
  openModal(`
    <div class="mhead"><h2>👑 Administrador</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody">
      <p class="hint" style="font-size:13.5px">Só os e-mails desta lista conseguem usar o app (você sempre consegue). Ao remover alguém, o perfil some para todos, mas nada é apagado: se liberar de novo, a estante volta inteira.</p>
      <form id="invForm" class="mbody" style="padding:0;gap:10px" autocomplete="off">
        <label class="f">E-mail da pessoa<input name="email" type="email" required placeholder="amigo@gmail.com"></label>
        <label class="f">Nome <span style="font-weight:500;color:var(--muted)">(opcional)</span><input name="nome" maxlength="60" placeholder="Ex.: João"></label>
        <button class="btn primary" type="submit">+ Liberar acesso</button>
      </form>
      <div class="acct" style="justify-content:space-between"><div><b>Você</b><small>Selo "Fundador" na sua vitrine</small></div><button class="mini fundbt" id="fundEu" title="Membro fundador">Fundador</button></div>
      <div style="font-size:13px;font-weight:800;margin-top:6px">Pessoas liberadas <span style="font-weight:600;color:var(--muted)">· toque em "Membro fundador" para dar ou tirar o selo</span></div>
      <div id="invList" class="menu-list"><div class="hint">Carregando…</div></div>
      <button class="btn" id="copyLink">🔗 Copiar link de download</button>
    </div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const list = root.querySelector("#invList");
    unsubInv = onSnapshot(collection(db, "convidados"), (snap) => {
      if (snap.empty) { list.innerHTML = `<div class="hint">Ninguém liberado ainda.</div>`; return; }
      list.innerHTML = snap.docs.map(d => { const v = d.data() || {}; return `
        <div class="acct" style="justify-content:space-between" data-email="${esc(d.id)}">
          <div><b>${esc(v.nome || d.id)}</b><small>${esc(d.id)}</small></div>
          <div style="display:flex;gap:6px;flex:none">
            ${v.uid ? `<button class="mini fundbt" data-inv="fund" data-uid="${esc(v.uid)}" data-nome="${esc(v.nome || d.id)}" title="Membro fundador">Membro fundador</button>` : ""}
            <button class="mini" data-inv="copy" title="Copiar convite">📋</button>
            <button class="mini" data-inv="del" title="Remover acesso" style="color:var(--red)">✕</button>
          </div>
        </div>`; }).join("");
      list.querySelectorAll(".fundbt").forEach(bt => { delete fundCache[bt.dataset.uid]; eFundador(bt.dataset.uid).then(sim => bt.classList.toggle("on", !!sim)); });
    }, () => { list.innerHTML = `<div class="err">Sem permissão. Confira se seu e-mail está certo nas regras do servidor.</div>`; });
    { const eu = root.querySelector("#fundEu"); if (eu) { eFundador(currentUser.uid).then(sim => eu.classList.toggle("on", !!sim)); eu.onclick = () => alternarFundador(currentUser.uid, "Você", eu); } }
    list.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-inv]"); if (!b) return;
      const email = b.closest("[data-email]").dataset.email;
      if (b.dataset.inv === "fund") { await alternarFundador(b.dataset.uid, b.dataset.nome, b); return; }
      if (b.dataset.inv === "copy") { toast(await copyText(inviteText(email)) ? "Convite copiado! Cole no WhatsApp." : "Não consegui copiar."); return; }
      if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Remover?"; b.style.background = "var(--red)"; b.style.color = "#fff"; return; }
      try {
        const cd = await getDoc(doc(db, "convidados", email));
        const uid = cd.exists() ? (cd.data() || {}).uid : null;
        if (uid) await updateDoc(doc(db, "perfis", uid), { oculto: true }).catch(() => {});
        await deleteDoc(doc(db, "convidados", email));
        toast("Acesso removido. O perfil ficou oculto; se liberar de novo, tudo volta.", 4500);
      } catch (x) { toast("Não foi possível remover."); }
    });
    root.querySelector("#invForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = e.target.email.value.trim().toLowerCase();
      const nome = e.target.nome.value.trim().slice(0, 60);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast("E-mail inválido."); return; }
      try {
        await setDoc(doc(db, "convidados", email), { nome, adicionadoEm: Date.now() });
        e.target.reset();
        toast(await copyText(inviteText(email)) ? "Liberado! Convite copiado — cole no WhatsApp." : "Liberado!", 4000);
      } catch (x) { toast("Não foi possível liberar (sem internet ou sem permissão)."); }
    });
    root.querySelector("#copyLink").onclick = async () => toast(await copyText(downloadUrl || "") ? "Link copiado!" : "Link ainda não configurado.");
    return () => { if (unsubInv) unsubInv(); };
  });
}
// ---------- sino de capítulos novos (no topo) ----------
function markSeen(id) { const c = chk[id]; if (c && c.latest != null) { c.seen = c.latest; saveChk(); setTimeout(render, 300); } }
const AVAL_KEY = "estante-aval-visto";
const avalVisto = () => { try { return Number(localStorage.getItem(AVAL_KEY)) || 0; } catch (e) { return 0; } };
function bellList() { return [...items.values()].map(it => ({ it, n: unreadBadge(it) })).filter(x => x.n > 0); }
function novasAvaliacoes() {
  const desde = avalVisto(), out = [];
  for (const [mid, notas] of Object.entries(myAvals)) {
    const it = items.get(mid); if (!it) continue;
    for (const v of Object.values(notas || {})) if ((v.em || 0) > desde && parseNota(v.nota)) out.push({ it, v });
  }
  return out.sort((a, b) => (b.v.em || 0) - (a.v.em || 0));
}
// Notificações ficam numa lista local: tocar marca como lida (sem sumir); "Limpar" esvazia (com Desfazer por 5 s)
const NOTIF_KEY = () => "estante-notif-v1-" + (currentUser ? currentUser.uid : "");
function juntarNotifs() {
  const L = lerJSON(NOTIF_KEY(), {}); L.itens = L.itens || []; L.limpas = L.limpas || [];
  const limpas = new Set(L.limpas);
  const tem = new Map(L.itens.map(x => [x.key, x])), agora = Date.now();
  const por = (x) => { if (tem.has(x.key)) { Object.assign(tem.get(x.key), { titulo: x.titulo, texto: x.texto, capa: x.capa, link: x.link }); return; } if (limpas.has(x.key)) return; const n = { ...x, em: x.em || agora, lida: false }; L.itens.push(n); tem.set(x.key, n); };
  for (const { it, n } of bellList()) {
    const c = chk[it.id];
    por({ key: "cap:" + it.id + ":" + c.latest, tipo: "cap", mid: it.id, titulo: it.title, capa: safeCover(it.cover) || "", link: fixLink(it.link) || "", texto: `+${n} ${n === 1 ? "capítulo novo" : "capítulos novos"} · você parou no ${fmtCap(it.chapter)}` });
  }
  for (const { it, v } of novasAvaliacoes()) por({ key: "aval:" + it.id + ":" + (v.uid || v.apelido) + ":" + (v.em || 0), tipo: "aval", mid: it.id, titulo: it.title, capa: safeCover(it.cover) || "", em: v.em, texto: `@${v.apelido || "?"} deu nota ${fmtNota(parseNota(v.nota))}` });
  if (!forumDnd) for (const f of myAvisos.slice(0, 30)) por({ key: "forum:" + f.id, tipo: "forum", aviso: f.id, sala: f.sala, em: f.em, titulo: `@${f.apelido || "?"} ${f.tipo === "resposta" ? "respondeu você" : "mencionou você"}`, texto: `em ${nomeSala(f.sala)}${f.trecho ? " · " + f.trecho : ""}` });
  for (const x of (lerJSON(AVISO_ANIME_KEY(), {}).lista || [])) { const it = items.get(x.mid); por({ key: x.key, tipo: "anime", mid: x.mid, titulo: x.titulo, capa: it ? safeCover(it.cover) || "" : "", em: x.em, texto: x.texto || "vai ganhar anime" }); }
  if (!forumDnd) for (const [k, v] of Object.entries(forumNovas)) por({ key: "fsala:" + k + ":" + v.desde, tipo: "fsala", sala: k, em: v.ultimo, titulo: nomeSala(k), texto: `${v.n} ${v.n === 1 ? "mensagem nova" : "mensagens novas"}` });
  { const vis = vistoLer(); for (const x of L.itens) if (x.tipo === "fsala" && !x.lida && (vis[x.sala] || 0) > (+x.key.split(":")[2] || 0)) x.lida = true; }
  // capítulo já lido: a notificação continua, mas como lida
  // (só depois que a estante carregou: antes disso o mangá ainda não está na lista e o aviso era marcado como lido sem ninguém ver)
  if (loaded) for (const x of L.itens) if (x.tipo === "cap" && !x.lida) { const it = items.get(x.mid); if (it && !unreadBadge(it)) x.lida = true; }
  L.itens = L.itens.filter(x => agora - (x.em || 0) < 30 * 864e5).sort((p, q) => (q.em || 0) - (p.em || 0)).slice(0, 60);
  salvarJSON(NOTIF_KEY(), L);
  return L;
}
let bellUltimo = null;
function updateBell() {
  if (!$("#bellBtn") || !currentUser) return;
  const n = juntarNotifs().itens.filter(x => !x.lida).length + pedidosRecebidos().length + convitesSala.length;
  $("#bellBtn").classList.remove("hidden");
  // balança quando chega notificação nova e também ao abrir o app, se já houver alguma esperando
  if (loaded && n > 0 && (bellUltimo == null || n > bellUltimo)) { const b = $("#bellBtn"); b.classList.remove("toca"); void b.offsetWidth; b.classList.add("toca"); }
  if (loaded) bellUltimo = n;
  $("#bellBtn").classList.toggle("tem", n > 0);
  $("#bellCnt").textContent = n > 9 ? "9+" : String(n || "");
  $("#bellCnt").classList.toggle("hidden", !n);
}
let bellDesfazer = null;
function openBell() {
  let L = juntarNotifs(), guarda = null, tmr = null;
  const marcar = (key) => { const x = L.itens.find(y => y.key === key); if (x && !x.lida) { x.lida = true; salvarJSON(NOTIF_KEY(), L); updateBell(); } };
  const efetivar = (lista) => {   // depois dos 5 s: limpa também na origem
    lista.forEach(x => { if (x.tipo === "cap") markSeen(x.mid); });
    try { localStorage.setItem(AVAL_KEY, String(Date.now())); } catch (e) {}
    const fs = lista.filter(x => x.tipo === "forum" && x.aviso);
    if (fs.length) { const bt = writeBatch(db); fs.forEach(x => bt.delete(doc(db, "users", currentUser.uid, "avisos", x.aviso))); bt.commit().catch(() => {}); }
    const av = lerJSON(AVISO_ANIME_KEY(), {}); av.lista = []; salvarJSON(AVISO_ANIME_KEY(), av);
    updateBell();
  };
  openModal(`
    <div class="mhead"><h2>Notificações</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody"><div class="nlist" id="nPend"></div><div class="ntabs"><span class="lbl">Novidades</span><span class="qt" id="nQt"></span><button type="button" class="nlimpar" id="nLimpar">Limpar</button></div><div class="nlist" id="nList"></div></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const box = root.querySelector("#nList"), bLimpar = root.querySelector("#nLimpar"), qt = root.querySelector("#nQt");
    // pedidos de amizade e convites para sala: respondem direto aqui
    const pend = root.querySelector("#nPend");
    const pintaPend = () => {
      if (!pend.isConnected) { ouvintesSocial.delete(pintaPend); return; }
      pend.innerHTML = pedidosRecebidos().map(z => { const u = outroDe(z); return `<div class="ni npend">${avatarHTML(null, apDe(z, u), "amav")}<span class="nt"><b>@${esc(apDe(z, u))} quer ser seu amigo</b><small>Pedido de amizade</small></span><span class="nacts"><button type="button" class="btn sm" data-pz="${esc(z.id)}" data-r="0">Recusar</button><button type="button" class="btn primary sm" data-pz="${esc(z.id)}" data-r="1">Aceitar</button></span></div>`; }).join("")
        + convitesSala.map(sx => { const ap = (sx.apelidos || {})[sx.dono] || "?"; return `<div class="ni npend">${avatarHTML(null, ap, "amav")}<span class="nt"><b>@${esc(ap)} te convidou para ${esc(sx.nome)}</b><small>Sala privada · ${(sx.membros || []).length} de ${SALA_MAX} pessoas</small></span><span class="nacts"><button type="button" class="btn sm" data-ps="${esc(sx.id)}" data-r="0">Recusar</button><button type="button" class="btn primary sm" data-ps="${esc(sx.id)}" data-r="1">Entrar</button></span></div>`; }).join("");
      pend.classList.toggle("hidden", !pend.innerHTML);
    };
    pend.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-pz],[data-ps]"); if (!b) return; b.disabled = true;
      const sim = b.dataset.r === "1";
      if (b.dataset.pz) { const z = amizades.find(x => x.id === b.dataset.pz); if (z) await (sim ? aceitarAmizade(z) : desfazerAmizade(z, "Pedido recusado.")); }
      else { const sx = convitesSala.find(x => x.id === b.dataset.ps); if (sx) { await responderConvite(sx, sim); if (sim && minhasSalas.length < SALAS_MAX) { forumEstado.sala = sx.id; } } }
      b.disabled = false;
    });
    ouvintesSocial.add(pintaPend); pintaPend();
    const capa = (x) => x.capa ? `<img src="${esc(x.capa)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="ncapa-v">${x.tipo === "forum" ? "@" : esc((x.titulo || "?").trim().charAt(0).toUpperCase())}</span>`;
    const draw = () => {
      qt.textContent = String(L.itens.length); qt.classList.toggle("hidden", !L.itens.length); bLimpar.disabled = !L.itens.length;
      box.innerHTML = (L.itens.length ? L.itens.map(x => `
        <div class="ntr" data-tk="${esc(x.key)}"><div class="nfundo">Arraste para limpar</div>
        <div class="ni${x.lida ? " lida" : ""}" data-k="${esc(x.key)}" role="button" tabindex="0">
          <span class="ncapa">${capa(x)}</span>
          <span class="nt"><b>${esc(x.titulo || "")}</b><small>${esc(x.texto || "")}</small></span>
          ${x.tipo === "cap" && x.link ? `<a class="mini read" data-ler href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">Ler</a>` : ""}
          <span class="ndot"></span>
          <button type="button" class="nx" data-nx aria-label="Limpar esta notificação">✕</button>
        </div></div>`).join("") : `<div class="nvazio">Nenhuma notificação nova.</div>`)
        + (guarda ? `<div class="ntoast">Notificações limpas.<button type="button" id="nDesf">Desfazer</button></div>` : "");
    };
    draw();
    // limpar uma só (✕ ou arrastando para a direita): igual ao Limpar, mas só daquela
    const limparUma = (key) => {
      const tr = box.querySelector(`.ntr[data-tk="${CSS.escape(key)}"]`);
      const fim = () => {
        const x = L.itens.find(y => y.key === key); if (!x) return;
        L.itens = L.itens.filter(y => y.key !== key); L.limpas = [key, ...L.limpas].slice(0, 300); salvarJSON(NOTIF_KEY(), L);
        if (x.tipo === "cap") markSeen(x.mid);
        if (x.tipo === "forum" && x.aviso) deleteDoc(doc(db, "users", currentUser.uid, "avisos", x.aviso)).catch(() => {});
        if (x.tipo === "anime") { const av = lerJSON(AVISO_ANIME_KEY(), {}); av.lista = (av.lista || []).filter(y => y.key !== key); salvarJSON(AVISO_ANIME_KEY(), av); }
        updateBell(); draw();
      };
      if (!tr) { fim(); return; }
      tr.style.height = tr.offsetHeight + "px"; void tr.offsetHeight; tr.classList.add("nsai"); setTimeout(fim, 220);
    };
    let arrasto = null, arrastouAte = 0;
    box.addEventListener("pointerdown", (e) => {
      const el = e.target.closest(".ntr .ni"); if (!el || e.target.closest("a,button") || e.button > 0) return;
      arrasto = { el, tr: el.parentElement, x0: e.clientX, y0: e.clientY, dx: 0, id: e.pointerId, ativo: false };
    });
    box.addEventListener("pointermove", (e) => {
      const a = arrasto; if (!a || e.pointerId !== a.id) return;
      const dx = e.clientX - a.x0, dy = e.clientY - a.y0;
      if (!a.ativo) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { arrasto = null; return; } if (dx < 8) return; a.ativo = true; try { a.el.setPointerCapture(a.id); } catch (er) {} a.el.classList.remove("nvolta"); }
      a.dx = Math.max(0, dx); a.el.style.transform = `translateX(${a.dx}px)`;
      a.tr.querySelector(".nfundo").textContent = a.dx > a.tr.offsetWidth / 3 ? "Solte para limpar" : "Arraste para limpar";
    });
    const soltar = (e) => {
      const a = arrasto; if (!a || (e && e.pointerId !== a.id)) return; arrasto = null; if (!a.ativo) return;
      arrastouAte = Date.now() + 350; a.el.classList.add("nvolta");
      if (a.dx > a.tr.offsetWidth / 3) { a.el.style.transform = `translateX(${a.tr.offsetWidth}px)`; setTimeout(() => limparUma(a.tr.dataset.tk), 160); }
      else a.el.style.transform = "";
    };
    box.addEventListener("pointerup", soltar); box.addEventListener("pointercancel", soltar);
    box.addEventListener("click", (e) => {
      if (Date.now() < arrastouAte) { e.preventDefault(); return; }
      const bx = e.target.closest("[data-nx]"); if (bx) { e.stopPropagation(); const tr = bx.closest(".ntr"); if (tr) limparUma(tr.dataset.tk); return; }
      if (e.target.id === "nDesf") { const ks = new Set(guarda.map(x => x.key)); L.limpas = L.limpas.filter(k => !ks.has(k)); L.itens = guarda; guarda = null; clearTimeout(tmr); bellDesfazer = null; salvarJSON(NOTIF_KEY(), L); updateBell(); draw(); return; }
      const el = e.target.closest(".ni"); if (!el) return;
      const x = L.itens.find(y => y.key === el.dataset.k); if (!x) return;
      marcar(x.key);
      if (e.target.closest("[data-ler]")) { markSeen(x.mid); draw(); return; }
      if (x.tipo === "forum" || x.tipo === "fsala") { forumEstado.sala = x.sala; abrirFilho(openPeople, "forum"); return; }
      if (x.mid && items.get(x.mid)) { abrirFilho(openInfo, x.mid); return; }
      draw();
    });
    bLimpar.onclick = () => {
      if (!L.itens.length) return;
      box.querySelectorAll(".ni").forEach(n => n.classList.add("sai"));
      setTimeout(() => {
        guarda = L.itens; L.itens = []; L.limpas = [...guarda.map(x => x.key), ...L.limpas].slice(0, 300); salvarJSON(NOTIF_KEY(), L); updateBell(); draw();
        clearTimeout(tmr); const lista = guarda;
        bellDesfazer = () => efetivar(lista);
        tmr = setTimeout(() => { guarda = null; bellDesfazer = null; efetivar(lista); if (box.isConnected) draw(); }, 5000);
      }, 220);
    };
    return () => { if (bellDesfazer) { clearTimeout(tmr); const f = bellDesfazer; bellDesfazer = null; f(); } updateBell(); };
  }, { reabrir: openBell, chave: "bell" });
}

// ---------- lixeira (30 dias) ----------
const LIX_DIAS = 30;
async function limparLixeira(uid) {
  try {
    const snap = await getDocs(collection(db, "users", uid, "lixeira"));
    const limite = Date.now() - LIX_DIAS * 86400000;
    for (const d of snap.docs) if (((d.data() || {}).excluidoEm || 0) < limite) {
      await deleteDoc(doc(db, "users", uid, "lixeira", d.id)).catch(() => {});
      await deleteDoc(doc(db, "users", uid, "avaliacoes", d.id)).catch(() => {});
    }
  } catch (e) {}
}
async function restaurarDaLixeira(x) {
  try {
    const m = { ...x }; delete m.id; delete m.excluidoEm;
    const bt = writeBatch(db); bt.set(doc(m.privado ? colPriv : col, x.id), clean(m)); bt.delete(doc(db, "users", currentUser.uid, "lixeira", x.id)); await bt.commit();
    toast("Restaurado na estante!"); return true;
  } catch (e) { toast("Não foi possível agora. Verifique a internet."); return false; }
}
const ICO_LIXO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/></svg>`;
async function openLixeira() {
  const uid = currentUser.uid;
  openModal(`
    <div class="mhead"><h2>Lixeira</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody"><p class="hint">Mangás excluídos ficam aqui por ${LIX_DIAS} dias e depois somem sozinhos.</p><div id="lxTopo"></div><div id="lxl" class="lxlist"><div class="hint">Carregando…</div></div></div>`, async (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const box = root.querySelector("#lxl"), topo = root.querySelector("#lxTopo");
    let lista = [], conf = null, esv = false, confRest = null;
    const naEstanteJa = (x) => [...items.values()].find(m => (x.catId && m.catId === x.catId) || norm(m.title) === norm(x.title));
    const draw = () => {
      topo.innerHTML = lista.length ? `<div class="lxtopo"><b>Na lixeira</b><span class="qt">${lista.length}</span><button type="button" class="nlimpar ${esv ? "conf" : ""}" id="lxEsv">${esv ? "Apagar todos de vez?" : "Esvaziar lixeira"}</button></div>` : "";
      box.innerHTML = lista.length ? lista.map(x => {
        const dias = Math.max(0, LIX_DIAS - Math.floor((Date.now() - (x.excluidoEm || 0)) / 86400000)), capa = safeCover(x.cover);
        return `<div class="lxi" data-id="${esc(x.id)}">
          <span class="ncapa">${capa ? `<img src="${esc(capa)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc((x.title || "?").trim().charAt(0).toUpperCase())}</span>
          <span class="nt"><b>${esc(x.title)}</b><small>Some sozinho em ${dias} ${dias === 1 ? "dia" : "dias"}</small></span>
          ${confRest === x.id ? `<span class="nt lxsub"><small>Você já tem essa obra na estante. Substituir pela versão da lixeira?</small></span><span class="lxconf"><button type="button" class="btn" data-l="naor">Cancelar</button><button type="button" class="btn primary" data-l="subst">Substituir</button></span>`
            : conf === x.id ? `<span class="lxconf"><button type="button" class="btn" data-l="nao">Não</button><button type="button" class="btn lxdel" data-l="sim">Apagar de vez</button></span>`
            : `<button type="button" class="mini read" data-l="rest">Restaurar</button><button type="button" class="lxlix" data-l="del" title="Apagar de vez" aria-label="Apagar de vez">${ICO_LIXO}</button>`}
        </div>`;
      }).join("") : `<div class="nvazio">A lixeira está vazia.</div>`;
      const ev = topo.querySelector("#lxEsv");
      if (ev) ev.onclick = async () => {
        if (!esv) { esv = true; conf = null; draw(); return; }
        ev.disabled = true;
        try {
          for (let i = 0; i < lista.length; i += 200) {
            const bt = writeBatch(db);
            lista.slice(i, i + 200).forEach(x => { bt.delete(doc(db, "users", uid, "lixeira", x.id)); bt.delete(doc(db, "users", uid, "avaliacoes", x.id)); });
            await bt.commit();
          }
          lista = []; esv = false; toast("Lixeira vazia."); draw();
        } catch (e) { ev.disabled = false; toast("Não foi possível agora. Verifique a internet."); }
      };
    };
    try { lista = (await getDocs(collection(db, "users", uid, "lixeira"))).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.excluidoEm || 0) - (a.excluidoEm || 0)); }
    catch (e) { box.innerHTML = `<div class="err">Não consegui abrir a lixeira agora.</div>`; return; }
    draw();
    box.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-l]"); if (!b) return;
      const id = b.closest("[data-id]").dataset.id, x = lista.find(y => y.id === id); if (!x) return;
      const acao = b.dataset.l;
      if (acao === "del") { conf = id; esv = false; draw(); return; }
      if (acao === "nao") { conf = null; draw(); return; }
      if (acao === "naor") { confRest = null; draw(); return; }
      if (acao === "rest") {
        if (naEstanteJa(x)) { confRest = id; conf = null; esv = false; draw(); return; }
        if (await restaurarDaLixeira(x)) { lista = lista.filter(y => y.id !== id); draw(); } return;
      }
      if (acao === "subst") {
        // troca: a versão da estante vai para a lixeira e a da lixeira volta, no mesmo lugar da estante
        const atual = naEstanteJa(x); if (!atual) { confRest = null; draw(); return; }
        const agora = Date.now(), m = { ...x }; delete m.id; delete m.excluidoEm;
        for (const k of ["ordem", "ordemS", "ordemSt", "createdAt"]) { if (atual[k] != null) m[k] = atual[k]; else delete m[k]; }
        m.updatedAt = agora;
        const velho = { ...clean(atual), ...(atual.privado ? { privado: true } : {}), excluidoEm: agora };
        try {
          clearTimeout(pending.get(atual.id)); pending.delete(atual.id);
          const bt = writeBatch(db);
          bt.set(doc(db, "users", uid, "lixeira", atual.id), velho);
          bt.delete(doc(atual.privado ? colPriv : col, atual.id));
          bt.set(doc(m.privado ? colPriv : col, x.id), clean(m));
          bt.delete(doc(db, "users", uid, "lixeira", x.id));
          await bt.commit();
          lista = [{ id: atual.id, ...velho }, ...lista.filter(y => y.id !== id)]; confRest = null; draw();
          toast("Substituído! A versão que estava na estante foi para a lixeira.", 4000);
        } catch (e2) { toast("Não foi possível agora. Verifique a internet."); }
        return;
      }
      if (acao === "sim") {
        try {
          await deleteDoc(doc(db, "users", uid, "lixeira", id)); await deleteDoc(doc(db, "users", uid, "avaliacoes", id)).catch(() => {});
          lista = lista.filter(y => y.id !== id); conf = null; draw(); toast("Apagado de vez.");
        } catch (x2) { toast("Não foi possível agora. Verifique a internet."); }
      }
    });
  });
}

// ---------- trocar senha ----------
function openSenha() {
  openModal(`
    <form id="sF" autocomplete="off">
      <div class="mhead"><h2>🔑 Trocar senha</h2><button type="button" class="icon-btn" data-x>✕</button></div>
      <div class="mbody">
        <label class="f">Senha atual<input name="a" type="password" autocomplete="current-password" required></label>
        <label class="f">Nova senha<input name="n" type="password" autocomplete="new-password" minlength="6" required></label>
        <label class="f">Repita a nova senha<input name="n2" type="password" autocomplete="new-password" minlength="6" required></label>
        <p class="hint">Esqueceu a senha atual? Saia da conta e use "Esqueci a senha" na tela de entrada.</p>
      </div>
      <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="submit" class="btn primary">Salvar</button></div>
    </form>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelector("#sF").addEventListener("submit", async (e) => {
      e.preventDefault(); const f = e.target;
      if (f.n.value !== f.n2.value) { toast("As senhas novas não são iguais."); return; }
      try {
        await reauthenticateWithCredential(currentUser, EmailAuthProvider.credential(currentUser.email, f.a.value));
        await updatePassword(currentUser, f.n.value);
        closeModal(); toast("Senha trocada! Use a nova nos outros aparelhos.", 4000);
      } catch (x) { toast(/wrong-password|invalid-credential/.test(x.code || "") ? "Senha atual incorreta." : authMsg(x), 4000); }
    });
  });
}

// ---------- excluir a própria conta (afeta só quem exclui) ----------
async function apagarColecao(path) {
  const snap = await getDocs(collection(db, ...path));
  let b = writeBatch(db), n = 0;
  for (const d of snap.docs) { b.delete(doc(db, ...path, d.id)); if (++n % 400 === 0) { await b.commit(); b = writeBatch(db); } }
  await b.commit();
}
function openExcluirConta() {
  openModal(`
    <form id="xF" autocomplete="off">
      <div class="mhead"><h2>⚠️ Excluir minha conta</h2><button type="button" class="icon-btn" data-x>✕</button></div>
      <div class="mbody">
        <p><b>Isso apaga para sempre:</b> sua estante, sua lixeira, seu perfil, seu apelido e as notas que você deu nos mangás de outras pessoas. As estantes dos outros não são alteradas.</p>
        <p class="hint">Quer guardar seus mangás? Antes, use "Salvar cópia da estante" no menu.</p>
        <label class="f">Sua senha<input name="a" type="password" autocomplete="current-password" required></label>
        <label class="f">Digite EXCLUIR para confirmar<input name="c" required placeholder="EXCLUIR"></label>
      </div>
      <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="submit" class="btn danger" id="xGo">Excluir para sempre</button></div>
    </form>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelector("#xF").addEventListener("submit", async (e) => {
      e.preventDefault(); const f = e.target, me = currentUser.uid;
      if (f.c.value.trim().toUpperCase() !== "EXCLUIR") { toast('Digite "EXCLUIR" para confirmar.'); return; }
      const go = root.querySelector("#xGo"); go.disabled = true; go.textContent = "Excluindo…";
      try { await reauthenticateWithCredential(currentUser, EmailAuthProvider.credential(currentUser.email, f.a.value)); }
      catch (x) { go.disabled = false; go.textContent = "Excluir para sempre"; toast("Senha incorreta."); return; }
      try {
        // 1) remove SÓ a minha nota em cada mangá dos outros (o servidor não deixa mexer em mais nada)
        const minhas = await getDocs(collection(db, "users", me, "minhasNotas"));
        for (const d of minhas.docs) {
          const x = d.data() || {};
          await updateDoc(doc(db, "users", x.dono, "avaliacoes", x.manga), { [`notas.${me}`]: deleteField() }).catch(() => {});
        }
        // notas antigas (de antes desta versão): procura nos perfis públicos
        try {
          const ps = await getDocs(query(collection(db, "perfis"), where("publico", "==", true), where("oculto", "==", false)));
          for (const p of ps.docs) {
            if (p.id === me) continue;
            const av = await getDocs(collection(db, "users", p.id, "avaliacoes")).catch(() => null);
            if (!av) continue;
            for (const a of av.docs) if (((a.data() || {}).notas || {})[me])
              await updateDoc(doc(db, "users", p.id, "avaliacoes", a.id), { [`notas.${me}`]: deleteField() }).catch(() => {});
          }
        } catch (x) {}
        // 2) apaga os meus dados
        for (const c of ["minhasNotas", "mangas", "privados", "lixeira", "avaliacoes", "leituras", "diario"]) await apagarColecao(["users", me, c]).catch(() => {});
        if (myProfile && myProfile.apelido) await deleteDoc(doc(db, "apelidos", apKey(myProfile.apelido))).catch(() => {});
        await deleteDoc(doc(db, "perfis", me)).catch(() => {});
        // 3) apaga o login
        await deleteUser(currentUser);
        try { await terminate(db); await clearIndexedDbPersistence(db); } catch (x) {}
        alertaFinal();
      } catch (x) { go.disabled = false; go.textContent = "Excluir para sempre"; toast("Não foi possível concluir. Verifique a internet e tente de novo.", 4500); }
    });
  });
}
function alertaFinal() {
  document.body.innerHTML = `<div class="login"><div class="login-box"><h1 class="logo"><span class="mark">ATÉ</span> logo</h1><p>Sua conta foi excluída. Obrigado por ter usado a Estante de Mangás.</p><button class="gbtn" onclick="location.reload()">Fechar</button></div></div>`;
}

// comentário na estante de alguém: coberto quando a pessoa está à frente de você nessa obra (sem chave: sempre protegido)
function comentarioHTML(it, visit) {
  if (!it.comentario) return `<div class="comment"><span class="hint">Sem resenha.</span></div>`;
  const txt = esc(it.comentario);
  if (visit) {
    const mc = meuCapDe({ c: it.catId, t: it.title }), dela = Number(it.chapter) || 0;
    if (mc != null && dela > mc) return `<div class="comment cspo fspo2" role="button" tabindex="0"><b>Resenha de quem está no cap. ${fmtCap(dela)}</b><small>Você está no ${fmtCap(mc)}. Toque para ver.</small><span class="t">${txt}</span></div>`;
  }
  return `<div class="comment">${txt}</div>`;
}
document.addEventListener("click", (e) => { const c = e.target.closest(".comment.cspo"); if (c && !c.classList.contains("ver")) c.classList.add("ver"); });
// seta das linhas de ação (ponta de quadrinho)
const SETA_INFO = `<svg class="ifseta" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5l11.5 7.5L7 19.5l2.5-7.5z" fill="currentColor" transform="rotate(-4 12 12)"/></svg>`;
// ---------- ⓘ detalhes do mangá (nota, comentário, link, notas dos visitantes) ----------
function avalsOf(mid) { return ui.visit ? (ui.visit.avals[mid] || {}) : (myAvals[mid] || {}); }
function openInfo(mid) {
  const visit = ui.visit, it = source().get(mid); if (!it) return;
  const nota = parseNota(it.nota), lk = fixLink(it.link);
  const me = currentUser.uid, avals = avalsOf(mid);
  const lista = Object.entries(avals).map(([uid, v]) => ({ uid, ...v })).filter(v => parseNota(v.nota)).sort((a, b) => (b.em || 0) - (a.em || 0));
  const m = media(lista.map(v => parseNota(v.nota)));
  const minha = visit ? avals[me] : null;
  const cheio = lista.length >= 10 && !minha;
  const jaTenho = visit && [...items.values()].some(x => (it.catId && x.catId === it.catId) || norm(x.title) === norm(it.title));
  const capa = capaCard(it), dono = visit ? "@" + (visit.apelido || "") : "";
  const n0 = !visit && chk[mid] && chk[mid].latest != null ? acumulados(it) : null;
  const seta = SETA_INFO, linha = (id, t, sub = "", extra = seta, cls = "") => `<button type="button" class="ifacao ${cls}" id="${id}"><span class="tx">${t}${sub ? `<small>${sub}</small>` : ""}</span>${extra}</button>`;
  openModal(`
    <div class="mhead"><h2 class="ifh">${esc(it.title)}${it.titulo2 ? `<small class="h2sub">${esc(it.titulo2)}</small>` : ""}</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody infobody">
      <div class="obra obra2"><span class="rkc o ifcapa" id="ifCapa" role="button" tabindex="0" aria-label="Ver a capa em tela cheia">${capa ? `<img src="${esc(capa)}" alt="" referrerpolicy="no-referrer">` : `<i>${esc((it.title || "?").slice(0, 1))}</i>`}</span>
        <div class="obracol"><div class="obrainfo" id="catInfo">${it.catId ? `<div class="hint">Carregando informações do catálogo…</div>` : ""}</div></div></div>
      ${tagsLinhaHTML(it)}
      <div class="ifsec"><div class="gvtag"><span>${visit ? "LEITURA DE " + esc(dono).toUpperCase() : "SUA LEITURA"}</span></div>
        <div class="iflin"><span>Nota</span><b>${nota ? fmtNota(nota) : "—"}</b></div>
        <div class="iflin"><span>Capítulo</span><b>${fmtCap(it.chapter)}${n0 != null ? ` <small>· ${n0 ? n0 + (n0 === 1 ? " acumulado" : " acumulados") + ` (último: ${fmtCap(chk[mid].latest)})` : "em dia"}</small>` : ""}</b></div>
        <div class="iflin"><span>Status</span><b>${STATUS[stOf(it)].label}</b></div>
        <div class="iflin ifres"><span>${visit ? "Resenha de " + esc(visit.apelido || "") : "Sua resenha"}</span></div>
        ${comentarioHTML(it, visit)}</div>
      <div class="ifsec ifnotas"><div class="ifthead"><div class="gvtag"><span>NOTAS DOS VISITANTES</span></div>${lista.length ? `<small>média ${fmtNota(m)}</small>` : ""}</div>
        ${lista.length ? lista.map((v, i) => `<div class="ifviz ${i >= 2 ? "extra" : ""}" data-uid="${esc(v.uid)}">@${esc(v.apelido || "?")}<span>★ ${fmtNota(parseNota(v.nota))}${!visit ? `<button type="button" class="mini ifrm" data-rm="${esc(v.uid)}" title="Remover esta nota">✕</button>` : ""}</span></div>`).join("")
          + (lista.length > 2 ? `<button type="button" class="ifmais" id="ifMais">Ver mais notas (${lista.length - 2})</button>` : "")
          : `<p class="ifvazio">${visit ? "Ninguém avaliou ainda. Seja o primeiro!" : "Quando alguém visitar seu perfil público, as notas aparecem aqui."}</p>`}
        ${visit ? (!myProfile || !myProfile.apelido ? `<p class="ifvazio">Para avaliar, crie seu apelido em Social › Meu perfil.</p>`
          : cheio ? `<p class="ifvazio">Este mangá já recebeu 10 notas, o limite.</p>`
          : `<div class="ifavaliar"><select id="myNota"><option value="">Sua nota para este mangá…</option>${NOTAS.map(n => `<option value="${n}" ${minha && parseNota(minha.nota) === n ? "selected" : ""}>★ ${fmtNota(n)}</option>`).join("")}</select><button type="button" id="saveNota">${minha ? "Atualizar" : "Avaliar"}</button></div>
             ${minha ? `<button type="button" class="ifmais" id="rmNota">Remover minha nota</button>` : ""}`) : ""}
      </div>
      <div class="ifacoes">
        ${visit ? `${jaTenho ? `<div class="ifacao ifinfo"><span class="tx">Já está na sua estante</span></div>${linha("substShelf", "Substituir pela versão de " + esc(dono), "Fica igual à desta estante")}
            <div class="substconf hidden" id="substConf"><b>Substituir a sua versão?</b><ul><li>Vem: nome, capa, catálogo e site de leitura</li><li>Seu capítulo, nota e comentário são apagados</li><li>Volta para "Na fila", no mesmo lugar da estante</li></ul>
            <div class="substbts"><button type="button" class="btn" id="substNao">Cancelar</button><button type="button" class="btn danger" id="substSim">Substituir</button></div></div>`
            : linha("copyShelf", "Adicionar à minha estante", "Entra em Na fila")}
          ${lk ? `<a class="ifacao" href="${esc(lk)}" target="_blank" rel="noopener noreferrer"><span class="tx">Abrir o site onde ${esc(dono)} lê</span>${seta}</a>` : ""}
          ${safeCover(it.cover) && items.size ? linha("copyImg", "Copiar imagem para um card meu") : ""}
          ${linha("denIt", "Denunciar", "", "", "verm")}`
        : `${lk ? `<a class="ifacao" href="${esc(lk)}" target="_blank" rel="noopener noreferrer" data-seen="${esc(mid)}"><span class="tx">Abrir o site onde você lê</span>${seta}</a>` : ""}
          ${marcoDoItem(mid) ? linha("reverMarco", "Rever a animação do marco " + marcoDoItem(mid)) : ""}
          ${linha("editIt", "Editar este mangá")}
          ${linha("visInfo", it.privado ? "Privado" : "Visível", it.privado ? "Só você vê. Fica fora da estante pública, da vitrine e do ranking." : "Aparece para quem visita sua estante", `<span class="gvsw ${it.privado ? "" : "on"}"></span>`)}`}
      </div>
    </div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelectorAll("[data-seen]").forEach(a => a.addEventListener("click", () => markSeen(a.dataset.seen)));
    const vi = root.querySelector("#visInfo"); if (vi) vi.onclick = () => { trocarPrivado(mid, !it.privado); closeModal(); };
    // capa em tela cheia (na sua estante usa a capa Quad HD, quando tiver)
    const ic = root.querySelector("#ifCapa"); if (ic) ic.onclick = () => { const h = !ui.visit && hdMem.get(it.id); telaCheia((h && h.t === it.capaHD && h.url) || capaCard(it) || it.cover); };
    // notas dos visitantes: mostra as 2 mais recentes; "Ver mais notas" abre as outras e vira "Ver menos notas"
    const vm = root.querySelector("#ifMais"); if (vm) vm.onclick = () => { const box = vm.closest(".ifnotas"), ab = box.classList.toggle("aberto"); vm.textContent = ab ? "Ver menos notas" : `Ver mais notas (${box.querySelectorAll(".ifviz.extra").length})`; };
    const rm2 = root.querySelector("#reverMarco"); if (rm2) rm2.onclick = () => mostrarMarco(marcoDoItem(mid));
    const ci = root.querySelector("#catInfo");
    if (ci) lerCatalogo(it.catId).then(c => completarSinopse(it.catId, c)).then(c => {
      if (!ci.isConnected) return;
      if (!c) { ci.innerHTML = navigator.onLine ? "" : `<div class="hint">Sem internet: gêneros e sinopse aparecem quando conectar.</div>`; return; }
      const idd = idadeDe(c);
      ci.innerHTML = `${idd ? `<div class="idaderow">${seloIdade(idd)}<span>${idd === "Livre" ? "Livre para todos" : "Não recomendado para menores de " + idd.replace("+", " anos")}</span></div>` : ""}
        ${(c.generos || []).length ? `<p class="gentxt">${c.generos.map(esc).join(" · ")}</p>` : ""}
        ${fichaSituacaoHTML(c)}
        ${c.anime && c.anime.st ? animeHTML(c.anime) : ""}
        <div class="sinopse"><span class="sinlbl">Sinopse:</span>${c.sinopse ? `<p>${esc(c.sinopse)}</p>` : `<p class="hint">Sinopse em tradução… tente abrir de novo daqui a pouco.</p>`}</div>`;
    });
    const ed = root.querySelector("#editIt"); if (ed) ed.onclick = () => abrirFilho(openEditor, mid);
    const dn = root.querySelector("#denIt"); if (dn) dn.onclick = () => abrirFilho(openDenuncia, visit, mid, it);
    root.querySelectorAll("[data-rm]").forEach(b => b.onclick = async () => {
      if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Remover?"; return; }
      try { await updateDoc(doc(db, "users", me, "avaliacoes", mid), { [`notas.${b.dataset.rm}`]: deleteField() }); toast("Nota removida."); setTimeout(() => openInfo(mid), 300); }
      catch (e) { toast("Não foi possível remover."); }
    });
    const sv = root.querySelector("#saveNota");
    if (sv) sv.onclick = async () => {
      const n = parseNota(root.querySelector("#myNota").value); if (!n) { toast("Escolha uma nota."); return; }
      sv.disabled = true;
      try {
        await setDoc(doc(db, "users", visit.uid, "avaliacoes", mid), { notas: { [me]: { nota: n, apelido: myProfile.apelido, em: Date.now() } } }, { merge: true });
        setDoc(doc(db, "users", me, "minhasNotas", visit.uid + "_" + mid), { dono: visit.uid, manga: mid, em: Date.now() }).catch(() => {});
        await refreshVisitAval(mid); toast("Nota enviada!"); openInfo(mid);
      } catch (e) { sv.disabled = false; toast(e.code === "permission-denied" ? "Não foi possível avaliar (limite de 10 notas ou perfil ficou privado)." : "Falha ao enviar a nota."); }
    };
    const rn = root.querySelector("#rmNota");
    if (rn) rn.onclick = async () => {
      try { await updateDoc(doc(db, "users", visit.uid, "avaliacoes", mid), { [`notas.${me}`]: deleteField() }); deleteDoc(doc(db, "users", me, "minhasNotas", visit.uid + "_" + mid)).catch(() => {}); await refreshVisitAval(mid); toast("Sua nota foi removida."); openInfo(mid); }
      catch (e) { toast("Não foi possível remover."); }
    };
    // vai o card completo (nome, capa, catálogo, site e o jeito de abrir o capítulo), mas zerado: cap. 0, sem nota, sem comentário, Na fila
    const copia = () => ({ title: it.title, titulo2: it.titulo2 || "", alias: it.alias || "", catId: it.catId || "", cover: safeCover(it.cover), link: fixLink(it.link),
      ...(it.capTpl && fixLink(it.link) ? { capTpl: String(it.capTpl), capSep: String(it.capSep || ".") } : {}), ...(it.capa18 ? { capa18: true } : {}),
      status: "fila", chapter: 0, nota: null, comentario: "" });
    const cp = root.querySelector("#copyShelf");
    if (cp) cp.onclick = () => { create(copia()); toast("Adicionado à sua estante em Na fila!"); openInfo(mid); };
    const cimg = root.querySelector("#copyImg");
    if (cimg) cimg.onclick = () => abrirFilho(openCopiarImagem, it, ui.visit ? ui.visit.apelido : "");
    // já tem a obra: substituir a sua pela desta estante (a sua deixa de existir, sem ir para a lixeira)
    const sb = root.querySelector("#substShelf"), sc = root.querySelector("#substConf");
    if (sb && sc) {
      sb.onclick = () => { sb.classList.add("hidden"); sc.classList.remove("hidden"); };
      root.querySelector("#substNao").onclick = () => { sc.classList.add("hidden"); sb.classList.remove("hidden"); };
      root.querySelector("#substSim").onclick = async (ev) => {
        const minha = [...items.values()].find(x => (it.catId && x.catId === it.catId) || norm(x.title) === norm(it.title));
        if (!minha) { openInfo(mid); return; }
        ev.currentTarget.disabled = true;
        try {
          clearTimeout(pending.get(minha.id)); pending.delete(minha.id);
          await deleteDoc(doc(minha.privado ? colPriv : col, minha.id));
          deleteDoc(doc(db, "users", currentUser.uid, "avaliacoes", minha.id)).catch(() => {});
          items.delete(minha.id);
          // mesmo lugar da estante: herda a posição e a data de quando foi adicionada
          const pos = {}; for (const k of ["ordem", "createdAt"]) if (minha[k] != null) pos[k] = minha[k];
          create({ ...copia(), ...pos, ...(minha.privado ? { privado: true } : {}) });
          toast("Substituído! Agora está igual à versão de @" + (ui.visit ? ui.visit.apelido : "") + ".", 3500); openInfo(mid);
        } catch (e2) { ev.currentTarget.disabled = false; toast("Não foi possível agora. Verifique a internet."); }
      };
    }
  }, { reabrir: () => openInfo(mid), chave: "info:" + mid, info: true });
}

// ---------- 👤 pessoas: seu perfil + busca ----------
const safeFoto = (f) => { f = String(f || ""); return (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(f) && f.length <= 60000) || (/^https:\/\/[^\s"'<>]+$/.test(f) && f.length <= 600) ? f : ""; };
function avatarHTML(foto, apelido, cls = "") {
  const f = safeFoto(foto);
  return f ? `<img class="av ${cls}" src="${esc(f)}" alt="">` : `<span class="av ${cls} avph">${esc((apelido || "?").slice(0, 1).toUpperCase())}</span>`;
}
async function imageToAvatar(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const S = 192, c = document.createElement("canvas"); c.width = S; c.height = S;
    const ctx = c.getContext("2d"); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
    for (const q of [0.88, 0.75, 0.6]) { let o = c.toDataURL("image/webp", q); if (!o.startsWith("data:image/webp")) o = c.toDataURL("image/jpeg", q); if (o.length <= 60000) return o; }
    return c.toDataURL("image/jpeg", 0.5);
  } finally { URL.revokeObjectURL(url); }
}
const perfilData = (patch) => {
  const p = myProfile || {};
  return { apelido: p.apelido || "", publico: !!p.publico, foto: safeFoto(p.foto), oculto: false, atualizadoEm: Date.now(),
    bio: String(p.bio || "").slice(0, 120), cor: CORES[p.cor] ? p.cor : "", banner: safeBanner(p.banner), bannerPos: posBanner(p.bannerPos),
    favoritos: Array.isArray(p.favoritos) ? p.favoritos.filter(x => typeof x === "string" && x.length <= 60).slice(0, 3) : [],
    membroDesde: Number(p.membroDesde) || membroDesdeAuth(),
    conq: (p.conq && typeof p.conq === "object") ? p.conq : {}, semana: (p.semana && typeof p.semana === "object") ? p.semana : null,
    dias7: Array.isArray(p.dias7) ? p.dias7.slice(-14) : [], dest: destLimpo(p.dest), ...patch };
const destLimpo = (d) => { const o = {}; if (d && typeof d === "object") ["um", "joia", "pol"].forEach(k => { if (typeof d[k] === "string" && d[k] && d[k].length <= 60) o[k] = d[k]; }); return o; };
};
function updateMeBtn() {
  const b = $("#peopleBtn"); const f = myProfile && safeFoto(myProfile.foto);
  b.innerHTML = f ? `<img class="av" src="${esc(f)}" alt="">` : "👤";
  b.classList.toggle("hasav", !!f);
}
// Apelido: letras (com acento) e números, 3 a 20. Mostra como a pessoa digitou ("Daniel"),
// mas a checagem de repetido ignora maiúsculas ("Daniel" e "daniel" são o mesmo).
const APELIDO_RE = /^[A-Za-z0-9áàâãéêíóôõúüçÁÀÂÃÉÊÍÓÔÕÚÜÇ]{3,20}$/;
const apKey = (a) => String(a || "").toLowerCase();
// Filtro básico de palavrões/ofensas (compara sem acento e trocando números por letras: 0→o, 1→i, 3→e, 4→a, 5→s, 7→t)
const AP_RUINS_CONTEM = ["caralho","buceta","boceta","viado","traveco","arrombad","vagabund","retardad","estupr","pedofil","nazis","hitler","nigger","nigga","faggot","xoxota","piroca","fuck","porra","merda","bosta","foder","fuder","cuzao","filhodaputa","putaria","prostitut","macacada","escravo","sapatao"];
const AP_RUINS_IGUAL = ["puta","puto","cu","pica","rola","xota","bicha","macaco","crioulo","mongol","fdp","shit","bitch","cunt","whore","slut","retard","penis","vagina","pinto","cacete","corno","otario","idiota","imbecil","burro"];
function apelidoOfensivo(a) {
  const n = norm(a).replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/[^a-z]/g, "");
  return AP_RUINS_CONTEM.some(w => n.includes(w)) || AP_RUINS_IGUAL.some(w => n === w || n === w + "s");
}
// ---------- verificação automática de imagens e nomes (roda no próprio aparelho, nada é enviado) ----------
let nsfwP = null;
function carregarVerificador() {
  if (!nsfwP) nsfwP = new Promise((res, rej) => {
    if (window.EstanteNSFW) return res(window.EstanteNSFW);
    const s = document.createElement("script"); s.src = "nsfw.js";
    s.onload = () => window.EstanteNSFW ? res(window.EstanteNSFW) : rej(new Error("sem verificador"));
    s.onerror = () => rej(new Error("sem verificador"));
    document.head.appendChild(s);
  }).catch(e => { nsfwP = null; throw e; });
  return nsfwP;
}
// abre a imagem (ou 2 quadros do vídeo) de um jeito que o verificador consegue ler
function quadrosDe(src) {
  return new Promise((res, rej) => {
    const remoto = /^https?:/i.test(src);
    const tempo = setTimeout(() => rej(new Error("demorou")), 15000);
    if (ehVideo(src)) {
      const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; if (remoto) v.crossOrigin = "anonymous";
      const quadros = []; let alvo = [];
      const tira = () => { const c = document.createElement("canvas"); c.width = 224; c.height = 224; c.getContext("2d").drawImage(v, 0, 0, 224, 224); quadros.push(c); };
      v.onloadedmetadata = () => { const d = isFinite(v.duration) && v.duration > 0 ? v.duration : 1; alvo = [d * 0.2, d * 0.6]; v.currentTime = alvo.shift(); };
      v.onseeked = () => { try { tira(); } catch (e) { clearTimeout(tempo); rej(e); return; } if (alvo.length) v.currentTime = alvo.shift(); else { clearTimeout(tempo); res(quadros); } };
      v.onerror = () => { clearTimeout(tempo); rej(new Error("video")); };
      v.src = src; return;
    }
    const i = new Image(); if (remoto) i.crossOrigin = "anonymous";
    i.onload = () => { clearTimeout(tempo); res([i]); }; i.onerror = () => { clearTimeout(tempo); rej(new Error("img")); };
    i.src = src;
  });
}
// "adulto" | "ok" | "?" (não deu para verificar: sem internet, site que não deixa ler a imagem…)
async function verificarImagem(src) {
  if (!src) return "ok";
  try {
    const V = await carregarVerificador();
    for (const q of await quadrosDe(src)) {
      const p = await V.classificar(q);
      // bem mais exigente: desenho de mangá (personagem musculoso, sem camisa) confundia o detector
      const explicito = (p.Porn || 0) + (p.Hentai || 0);
      if (explicito >= 0.93 || (p.Porn || 0) >= 0.8) return "adulto";
    }
    return "ok";
  } catch (e) { return "?"; }
}
// nomes de mangá que pedem cuidado: não bloqueia, só deixa privado
const NOME18_CONTEM = ["hentai", "porn", "xxx", "nsfw", "putaria", "pedofil", "estupr", "incest", "lolicon", "shotacon", "milf", "fetich"];
const NOME18_IGUAL = ["sex", "sexo", "sexy", "nude", "nudes", "nua", "nuas", "erotico", "erotica", "erotic", "ero", "r18"];
// capas marcadas como adultas pela regra antiga (menos exigente): confere de novo, uma vez por sessão
let capas18Conferidas = false;
async function reavaliarCapas18() {
  if (capas18Conferidas) return; capas18Conferidas = true;
  for (const it of [...items.values()].filter(x => x.capa18 && x.cover)) {
    const r = await verificarImagem(it.cover);
    const atual = items.get(it.id);
    if (r === "ok" && atual && atual.capa18 && atual.cover === it.cover) { const n = { ...atual }; delete n.capa18; items.set(it.id, n); scheduleWrite(it.id); }
  }
  render();
}
function nomeSuspeito(t) {
  const n = norm(t || "");
  const junto = n.replace(/[^a-z0-9]/g, ""), palavras = n.split(/[^a-z0-9]+/).filter(Boolean);
  return NOME18_CONTEM.some(w => junto.includes(w)) || palavras.some(w => NOME18_IGUAL.includes(w)) || AP_RUINS_CONTEM.some(w => junto.includes(w));
}
// motivo para este mangá não poder ficar público (ou "")
const bloqueioPublico = (it) => it.capa18 ? "capa" : nomeSuspeito(it.title) ? "nome" : "";
const MSG_BLOQ = {
  capa: "Essa capa parece ter conteúdo adulto, então o mangá fica privado. Para deixar público, troque a imagem.",
  nome: "O nome deste mangá parece ter conteúdo adulto, então ele fica privado. Para deixar público, mude o nome.",
};
const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const nomeMes = (m) => { const [a, b] = String(m || "").split("-").map(Number); return a && b ? `${MESES[b - 1]} de ${a}` : ""; };
// 👤 "Social": Meu perfil · Comunidade · Ranking
let socialQ = "", socialAmigos = false;
function openPeople(tab = "perfil", o = {}) {
  socialQ = o.q || "";
  const p = myProfile || {};
  const offline = !navigator.onLine;
  const tabs = `<div class="ctabs">${[["perfil", "Meu perfil"], ["pessoas", "Comunidade"], ["ranking", "Ranking"], ["forum", "Fórum"]].map(([k, l]) => `<button type="button" class="chip ${tab === k ? "on" : ""}" data-tab="${k}">${l}</button>`).join("")}</div>`;
  let corpo = "";
  if (tab === "perfil") corpo = `
      ${p.apelido ? `<div class="vitrine mine">${vitrineHTML(p, soVisiveis(), false, currentUser.uid)}</div>
      <button type="button" class="btn primary" id="vtEdit" style="width:100%">✏️ Editar vitrine</button>
      <p class="hint" style="margin-top:-4px">É assim que as pessoas veem o seu perfil.</p>` : ""}
      <div class="sect">
        <div class="me">
          ${avatarHTML(p.foto, p.apelido, "big")}
          <div class="mebtns">
            <button type="button" class="btn" id="fotoBtn" ${p.apelido ? "" : "disabled"}>📷 ${safeFoto(p.foto) ? "Trocar foto" : "Escolher foto"}</button>
            ${safeFoto(p.foto) ? `<button type="button" class="btn ghost" id="fotoRm">Remover foto</button>` : ""}
            ${p.apelido ? "" : `<small class="hint">Escolha um apelido primeiro.</small>`}
          </div>
        </div>
        <form id="apForm" class="urlrow" autocomplete="off"><input name="ap" maxlength="20" placeholder="seu apelido (ex.: Daniel)" value="${esc(p.apelido || "")}"><button class="btn primary" type="submit">Salvar</button></form>
        <p class="hint">Letras e números, de 3 a 20, sem símbolos. Cada apelido é único (Daniel e daniel contam como o mesmo).</p>
        <label class="switch"><input type="checkbox" id="pubT" ${p.publico ? "checked" : ""} ${p.apelido ? "" : "disabled"}><span class="sl"></span><span>Perfil público <small>${p.publico ? "— outras pessoas podem achar e ver sua estante, e você entra no ranking" : "— ninguém encontra você e você não entra no ranking"}</small></span></label>
      </div>
      ${p.apelido && !offline ? `<div class="amsec" id="amBox"></div>` : ""}`;
  else if (tab === "pessoas") corpo = offline ? `<p class="hint">📴 Sem internet: a busca de pessoas precisa de conexão.</p>` : `
      <div class="sect">
        <div class="pbusca"><div class="search" style="height:42px">🔍<input id="pq" type="search" placeholder="Buscar apelido…" autocomplete="off"></div><button type="button" class="chip pamigos ${socialAmigos ? "on" : ""}" id="pAmigos">Só amigos</button></div>
        <div id="plist" class="menu-list"><div class="hint">Carregando…</div></div>
      </div>`;
  else if (tab === "forum") corpo = offline ? `<p class="hint">📴 Sem internet: o fórum precisa de conexão.</p>` : `<div id="forum" class="forum"><div class="hint" style="padding:16px">Carregando o fórum…</div></div>`;
  else corpo = offline ? `<p class="hint">📴 Sem internet: o ranking precisa de conexão.</p>` : `<div id="rk"><div class="hint">Carregando ranking…</div></div>`;
  openModal(`
    <div class="mhead"><h2>👥 Social</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody ${tab === "forum" ? "mbforum" : ""}">${tabs}${corpo}</div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => openPeople(b.dataset.tab));
    if (tab === "pessoas" && !offline) montarPessoas(root, socialQ);
    if (tab === "ranking" && !offline) montarRanking(root);
    if (tab === "forum") return offline ? undefined : montarForum(root);
    if (tab !== "perfil") return;
    montarAmigos(root);
    const vtm = root.querySelector(".vitrine.mine");
    if (vtm) { ligarVitrine(vtm, soVisiveis(), true); }
    const ve = root.querySelector("#vtEdit"); if (ve) ve.onclick = () => abrirFilho(openVitrineEdit);
    const fb = root.querySelector("#fotoBtn");
    if (fb) fb.onclick = () => abrirFilho(openFotoEdit);
    const fr = root.querySelector("#fotoRm");
    if (fr) fr.onclick = async () => { try { await setDoc(doc(db, "perfis", currentUser.uid), perfilData({ foto: "" })); myProfile = { ...myProfile, foto: "" }; updateMeBtn(); openPeople("perfil"); } catch (x) { toast("Não foi possível remover."); } };
    root.querySelector("#apForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const novo = e.target.ap.value.trim().replace(/^@/, "");
      if (!APELIDO_RE.test(novo)) { toast("Use só letras e números (3 a 20), sem espaços nem símbolos.", 4000); return; }
      if (apelidoOfensivo(novo)) { toast("Esse apelido não é permitido. Escolha outro, sem palavrões ou ofensas.", 4000); return; }
      const atual = myProfile && myProfile.apelido;
      if (novo === atual) { toast("Esse já é o seu apelido."); return; }
      const key = apKey(novo), keyAtual = atual ? apKey(atual) : null;
      let ex;
      try { ex = await getDoc(doc(db, "apelidos", key)); }
      catch (x) { toast("O servidor recusou. Confira se as regras novas foram publicadas no Firebase.", 5000); return; }
      if (ex.exists() && (ex.data() || {}).uid !== currentUser.uid) { toast(`O apelido "${novo}" já está em uso. Tente outro, como ${novo}2.`, 4500); return; }
      try {
        const b = writeBatch(db);
        if (!ex.exists()) b.set(doc(db, "apelidos", key), { uid: currentUser.uid });
        if (keyAtual && keyAtual !== key) b.delete(doc(db, "apelidos", keyAtual));
        b.set(doc(db, "perfis", currentUser.uid), perfilData({ apelido: novo }));
        await b.commit();
        myProfile = { ...(myProfile || {}), apelido: novo, publico: !!(myProfile && myProfile.publico) };
        toast("Apelido salvo: @" + novo); openPeople("perfil");
      } catch (x) { toast(x.code === "permission-denied" ? "O servidor recusou. Confira se as regras novas foram publicadas no Firebase." : "Não foi possível salvar agora. Verifique a internet.", 5000); }
    });
    const pt = root.querySelector("#pubT");
    pt.addEventListener("change", async () => {
      if (!myProfile || !myProfile.apelido) { pt.checked = false; return; }
      try {
        await setDoc(doc(db, "perfis", currentUser.uid), perfilData({ publico: pt.checked }));
        myProfile = { ...myProfile, publico: pt.checked };
        toast(pt.checked ? "Perfil público: agora te encontram na Comunidade." : "Perfil privado: ninguém encontra você."); openPeople("perfil");
      } catch (x) { pt.checked = !pt.checked; toast("Não foi possível alterar agora."); }
    });
  }, { wide: true, reabrir: () => openPeople(tab, { q: socialQ }), chave: "social" });
}
function montarPessoas(root, q0 = "") {
  let perfis = null;
  const plist = root.querySelector("#plist"), pq = root.querySelector("#pq");
  pq.value = q0;
  const draw = () => {
    if (!perfis) return;
    const q = norm(pq.value).replace(/^@/, "");
    // só amigos: quem já aceitou (pedido pendente não conta)
    const amigos = new Set(amizades.filter(z => z.status === "aceita").map(z => outroDe(z)));
    const l = perfis.filter(x => x.uid !== currentUser.uid && (!q || norm(x.apelido).includes(q)) && (!socialAmigos || amigos.has(x.uid)));
    plist.innerHTML = l.length ? l.map(x => `<button class="acct pbtn pcard" data-uid="${esc(x.uid)}" data-ap="${esc(x.apelido)}" style="--vt:${CORES[x.cor] || CORES.roxo}"><span class="pcban">${safeBanner(x.banner) ? midiaBanner(safeBanner(x.banner), x.bannerPos) : ""}</span>${avatarHTML(x.foto, x.apelido)}<div><b>@${esc(x.apelido)}</b><small>Ver estante →</small></div></button>`).join("")
      : `<div class="hint">${socialAmigos && !q ? "Você ainda não tem amigos aqui. Adicione na estante de alguém (Adicionar amigo)." : perfis.length ? "Ninguém com esse apelido." : "Ainda não há perfis públicos."}</div>`;
  };
  getDocs(query(collection(db, "perfis"), where("publico", "==", true), where("oculto", "==", false)))
    .then(snap => {
      perfis = snap.docs.map(d => { const v = d.data() || {}; return { uid: d.id, apelido: String(v.apelido || ""), foto: v.foto || "", banner: v.banner || "", bannerPos: v.bannerPos, cor: v.cor || "" }; }).filter(x => x.apelido);
      perfis.sort((a, b) => a.apelido.localeCompare(b.apelido, "pt-BR", { sensitivity: "base" }));   // sempre em ordem alfabética
      draw();
    })
    .catch(() => { plist.innerHTML = `<div class="err">Não consegui buscar agora. Verifique a internet.</div>`; });
  pq.addEventListener("input", () => { socialQ = pq.value; draw(); });
  const bAm = root.querySelector("#pAmigos");
  if (bAm) bAm.onclick = () => { socialAmigos = !socialAmigos; bAm.classList.toggle("on", socialAmigos); draw(); };
  plist.addEventListener("click", (e) => { const b = e.target.closest("[data-uid]"); if (b) { const x = perfis.find(y => y.uid === b.dataset.uid); openVisit(b.dataset.uid, b.dataset.ap, x && x.foto); } });
}
// ---------- Ranking: Todos os tempos · Em alta · Esta semana · Este mês · Por gênero · Para você ----------
const RK_FILTROS = [["todos", "Todos os tempos"], ["alta", "Em alta"], ["mes", "Este mês"], ["genero", "Por gênero"], ["pv", "✨ Para você"]];
const rkEstado = { f: "todos", barra: 0, g: "Ação", gbarra: 0 };
const RK_GENEROS = ["Ação", "Romance", "Fantasia", "Comédia", "Drama", "Esportes", "Mistério", "Terror"];   // continua onde você parou ao voltar para o Ranking
const rkPC = () => matchMedia("(min-width:1100px)").matches;
const chaveQuem = (k) => String(k || "").replace(/[.\/\[\]*`~]/g, "_");
const naEstante = (x) => [...items.values()].some(it => (x.catId && it.catId === x.catId) || norm(it.title) === norm(x.titulo));
const rkCapaCache = {};
// iniciais no lugar da capa (ex.: "OP" para One Piece), igual aos cards sem capa
const iniciaisDe = (t) => String(t || "?").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "?";
function rkIniciais(img) { const sp = img.closest(".rkc"); if (!sp) return; const i = document.createElement("i"); i.textContent = sp.dataset.ini || "?"; img.replaceWith(i); }
function rkCapa(x, cls = "") {
  const c = String(x.capa || "");
  const ini = esc(iniciaisDe(x.titulo));
  if (c.startsWith("rkcapa:")) return `<span class="rkc ${cls}" data-obra="1" data-ini="${ini}"><img alt="" data-rkc="${esc(c.slice(7))}" ${rkCapaCache[c.slice(7)] ? `src="${esc(rkCapaCache[c.slice(7)])}"` : ""}></span>`;
  return `<span class="rkc ${cls}" data-obra="1" data-ini="${ini}">${c ? `<img src="${esc(c)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<i>${ini}</i>`}</span>`;
}
function rkCarregaCapas(box) {
  box.querySelectorAll("img[data-rkc]:not([src])").forEach(im => {
    const id = im.dataset.rkc;
    getDoc(doc(db, "rkcapas", id)).then(d => { const c = d.exists() ? (d.data() || {}).capa : ""; if (c) { rkCapaCache[id] = c; im.src = c; } }).catch(() => {});
  });
}
// janelinha por cima do Social (Quem lê, ⓘ da obra), sem fechar o Ranking
function abrirFolha(html, onMount) {
  marcarTopo();
  fecharFolha();
  const f = document.createElement("div"); f.className = "rkfolha"; f.innerHTML = `<div class="modal folha">${html}</div>`;
  document.body.appendChild(f);
  f.addEventListener("click", (e) => { if (e.target === f || e.target.closest("[data-fx]")) fecharFolha(); });
  if (onMount) onMount(f.querySelector(".folha"));
}
function fecharFolha() { document.querySelectorAll(".rkfolha").forEach(x => x.remove()); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.querySelector(".rkfolha")) { e.stopImmediatePropagation(); fecharFolha(); } }, true);

async function montarRanking(root) {
  const box = root.querySelector("#rk");
  box.innerHTML = `<div class="rkbar">${RK_FILTROS.map(([k, l]) => `<button type="button" class="chip ${k === "pv" ? "pv" : ""} ${rkEstado.f === k ? "on" : ""}" data-f="${k}">${esc(l)}</button>`).join("")}</div><div class="rkconteudo"><div class="hint">Carregando ranking…</div></div>`;
  const barra = box.querySelector(".rkbar"), area = box.querySelector(".rkconteudo");
  barra.scrollLeft = rkEstado.barra;
  barra.addEventListener("scroll", () => { rkEstado.barra = barra.scrollLeft; }, { passive: true });
  let dados = null;
  const carregar = async () => {
    if (dados) return dados;
    const ler = (id) => getDoc(doc(db, "ranking", id)).then(d => d.exists() ? d.data() : null).catch(() => null);
    const [todos, periodos, quem, atual, generos] = await Promise.all([ler("todos"), ler("periodos"), ler("quem"), ler("atual"), ler("generos")]);
    // antes do primeiro cálculo novo, usa o ranking antigo
    const t = todos || (atual ? { maisLidos: atual.maisLidos || [], melhores: atual.melhores || [], leitores: (atual.leitores || []).map(l => ({ ...l, concluidos: l.lidos })) } : null);
    return (dados = { todos: t, periodos, quem: (quem && quem.mapa) || {}, generos: (generos && generos.lista) || {} });
  };
  const mostra = async () => {
    barra.querySelectorAll("[data-f]").forEach(b => b.classList.toggle("on", b.dataset.f === rkEstado.f));
    const f = rkEstado.f;
    if (f === "pv") { montarParaVoce(area, await carregar().catch(() => ({}))); return; }
    let d; try { d = await carregar(); } catch (e) { area.innerHTML = `<div class="err">Não consegui carregar o ranking agora.</div>`; return; }
    if (rkEstado.f !== f || !area.isConnected) return;
    if (f === "todos") desenharTodos(area, d); else if (f === "genero") desenharGenero(area, d); else desenharPeriodo(area, d, f);
    rkCarregaCapas(area);
  };
  barra.addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]"); if (!b || b.dataset.f === rkEstado.f) return;
    rkEstado.f = b.dataset.f;
    // a barrinha fica onde está; só se ajeita se a opção tocada estiver cortada na borda
    const bl = barra.getBoundingClientRect(), r = b.getBoundingClientRect();
    if (r.left < bl.left) barra.scrollLeft -= (bl.left - r.left) + 8; else if (r.right > bl.right) barra.scrollLeft += (r.right - bl.right) + 8;
    mostra();
  });
  area.addEventListener("click", (e) => {
    const q = e.target.closest("[data-quem]"); if (q) { abrirQuemLe(q.dataset.quem, q.dataset.tit, dados); return; }
    const ad = e.target.closest("[data-add]"); if (ad) { adicionarObra(JSON.parse(ad.dataset.add), ad); return; }
    const pu = e.target.closest("[data-uid]"); if (pu) { openVisit(pu.dataset.uid, pu.dataset.ap, ""); return; }
    const ob = e.target.closest("[data-obra]"); const card = ob && ob.closest("[data-x]");
    if (card) openObra(JSON.parse(card.dataset.x));
  });
  mostra();
}
const rkPos = (i) => `<span class="rkpos ${i < 3 ? "p" + (i + 1) : ""}">${i + 1}</span>`;
const rkJSON = (x) => esc(JSON.stringify({ chave: x.chave || "", catId: x.catId || "", titulo: x.titulo || "", capa: x.capa || "" }));
function rkBotoes(x) {
  const tem = naEstante(x);
  return `<div class="rkacts">${tem ? `<span class="mini rktem">✓ Na sua estante</span>` : `<button type="button" class="mini rkadd" data-add="${rkJSON(x)}">+ Estante</button>`}<button type="button" class="mini" data-quem="${esc(chaveQuem(x.chave))}" data-tit="${esc(x.titulo)}">Quem lê</button></div>`;
}
function desenharTodos(area, d) {
  const t = d.todos;
  if (!t) { area.innerHTML = `<p class="rkcap">O ranking ainda está sendo calculado. Volte daqui a pouco.</p>`; return; }
  const nLeit = rkPC() ? 15 : 10;
  const vazio = `<p class="rkvazio">Ainda sem dados suficientes.</p>`;
  const linhaObra = (x, i, met) => `<div class="rkl m" data-x="${rkJSON(x)}">${rkPos(i)}${rkCapa(x)}<div class="rkt"><b>${esc(x.titulo)}</b>${x.titulo2 ? `<small>${esc(x.titulo2)}</small>` : ""}<span class="rkmet">${met}</span>${rkBotoes(x)}</div></div>`;
  const me = currentUser && currentUser.uid;
  area.innerHTML = `<p class="rkcap">Soma de todas as leituras desde o início · atualiza todo dia 1º</p>
    <div class="rkcols">
      <div class="rktab"><div class="rkth">Os mais lidos da história</div>${(t.maisLidos || []).length ? t.maisLidos.map((x, i) => linhaObra(x, i, `<b>${x.leitores}</b> ${x.leitores === 1 ? "leitor" : "leitores"}`)).join("") : vazio}</div>
      <div class="rktab"><div class="rkth">Os mais bem avaliados</div>${(t.melhores || []).length ? t.melhores.map((x, i) => linhaObra(x, i, `<b>⭐ ${fmtNota(x.media)}</b> · ${x.notas} notas`)).join("") : vazio}</div>
      <div class="rktab"><div class="rkth">Maiores leitores</div>${(t.leitores || []).length ? t.leitores.slice(0, nLeit).map((l, i) => `<button type="button" class="rkl l" data-uid="${esc(l.uid)}" data-ap="${esc(l.apelido)}">${rkPos(i)}<span class="rkav" data-av="${esc(l.uid)}">${avatarHTML("", l.apelido)}</span><span class="rkt"><b><span data-ap-of="${esc(l.uid)}">@${esc(l.apelido)}</span>${l.uid === me ? `<span class="rkvoce">você</span>` : ""}</b><span class="rkmet"><b>${l.concluidos}</b> ${l.concluidos === 1 ? "concluído" : "concluídos"}</span></span></button>`).join("") : vazio}</div>
    </div>
    <p class="rknote">Ranking feito apenas com perfis públicos.</p>`;
  // foto e apelido atuais de cada leitor
  for (const el of area.querySelectorAll("[data-av]")) {
    getDoc(doc(db, "perfis", el.dataset.av)).then(dd => {
      if (!dd.exists() || !el.isConnected) return;
      const pf = dd.data() || {};
      el.innerHTML = avatarHTML(pf.foto, pf.apelido);
      if (pf.apelido) { const b = area.querySelector(`[data-ap-of="${el.dataset.av}"]`); if (b) b.textContent = "@" + pf.apelido; const row = el.closest("[data-ap]"); if (row) row.dataset.ap = pf.apelido; }
    }).catch(() => {});
  }
}
const MESES_CAP = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
function desenharPeriodo(area, d, f) {
  const p = d.periodos || {};
  const agora = new Date();
  const cap = { alta: "Os mais lidos dos últimos 7 dias · atualiza todo dia", semana: "De segunda até hoje · atualiza todo dia",
    mes: `${MESES_CAP[agora.getMonth()]} de ${agora.getFullYear()} até hoje · atualiza todo dia` }[f];
  const lista = p[f] || [];
  area.innerHTML = `<p class="rkcap">${cap}</p>${lista.length ? rkGrade(lista) : `<p class="rkvazio">Ainda não tem leituras neste período.</p>`}`;
  rkPosNoCanto(area);   // a posição fica no canto da capa
}
// Por gênero: abas de texto com sublinhado + grade dos 10 mais lidos do gênero
const rkGrade = (lista) => `<div class="rkgrade">${lista.map((x, i) => `<div class="rkcard" data-x="${rkJSON(x)}">${rkCapa(x, "g")}<span class="rkn ${i < 3 ? "p" + (i + 1) : ""}">${i + 1}</span><b>${esc(x.titulo)}</b></div>`).join("")}</div>`;
const rkPosNoCanto = (el) => el.querySelectorAll(".rkcard").forEach(c => { const n = c.querySelector(".rkn"), cp = c.querySelector(".rkc"); if (n && cp) cp.appendChild(n); });
function desenharGenero(area, d) {
  area.innerHTML = `<div class="rkgbar">${RK_GENEROS.map(g => `<button type="button" class="${g === rkEstado.g ? "on" : ""}" data-g="${esc(g)}">${esc(g)}</button>`).join("")}</div><div class="rkgconteudo"></div>`;
  const gb = area.querySelector(".rkgbar"), cont = area.querySelector(".rkgconteudo");
  gb.scrollLeft = rkEstado.gbarra;
  gb.addEventListener("scroll", () => { rkEstado.gbarra = gb.scrollLeft; }, { passive: true });
  const pinta = () => {
    gb.querySelectorAll("[data-g]").forEach(b => b.classList.toggle("on", b.dataset.g === rkEstado.g));
    const lista = (d.generos || {})[rkEstado.g] || [];
    cont.innerHTML = `<p class="rkcap">Os mais lidos de ${esc(rkEstado.g)} entre todos os leitores · atualiza todo dia</p>${lista.length ? rkGrade(lista) : `<p class="rkvazio">Ainda não tem leituras deste gênero.</p>`}`;
    rkPosNoCanto(cont); rkCarregaCapas(cont);
  };
  gb.addEventListener("click", (e) => {
    const b = e.target.closest("[data-g]"); if (!b || b.dataset.g === rkEstado.g) return;
    rkEstado.g = b.dataset.g;
    const bl = gb.getBoundingClientRect(), r = b.getBoundingClientRect();
    if (r.left < bl.left) gb.scrollLeft -= (bl.left - r.left) + 8; else if (r.right > bl.right) gb.scrollLeft += (r.right - bl.right) + 8;
    pinta();
  });
  pinta();
}
function abrirQuemLe(ch, titulo, dados) {
  const l = ((dados && dados.quem) || {})[ch] || [];
  const cor = { lendo: "var(--c-lendo)", fila: "var(--c-fila)", pausado: "var(--c-pausa)", concluido: "var(--c-fim)" };
  abrirFolha(`<div class="mhead"><h2 class="fh">Quem lê ${esc(titulo || "")}</h2><button type="button" class="icon-btn" data-fx>✕</button></div>
    <div class="mbody">${l.length ? `<div class="menu-list">${l.map(q => `<button type="button" class="rkq" data-uid="${esc(q.uid)}" data-ap="${esc(q.apelido)}"><span class="rkav" data-av="${esc(q.uid)}">${avatarHTML("", q.apelido)}</span><span class="rkt"><b>@${esc(q.apelido)}</b><small>${q.st === "concluido" && q.nota ? "nota " + fmtNota(q.nota) : q.cap ? "cap. " + fmtCap(q.cap) : "&nbsp;"}</small></span><span class="rkst" style="background:${cor[q.st] || "var(--muted)"}">${esc((STATUS[q.st] || {}).label || "")}</span></button>`).join("")}</div>`
      : `<p class="hint">Ninguém com perfil público tem essa obra na estante agora.</p>`}
    <p class="rknote">Toque em alguém para abrir a estante da pessoa. Só aparecem perfis públicos.</p></div>`, (f) => {
    f.querySelectorAll("[data-uid]").forEach(b => b.onclick = () => { fecharFolha(); openVisit(b.dataset.uid, b.dataset.ap, ""); });
    f.querySelectorAll("[data-av]").forEach(el => getDoc(doc(db, "perfis", el.dataset.av)).then(dd => { if (dd.exists() && el.isConnected) el.innerHTML = avatarHTML((dd.data() || {}).foto, (dd.data() || {}).apelido); }).catch(() => {}));
  });
}
// ⓘ de uma obra do ranking (ou do Para você)
// ---------- ficha da obra: situação, último capítulo e aviso de parada ----------
// situação: só o que o MyAnimeList (ou o MangaDex) diz. Aviso "sem capítulo novo" pelo ritmo da obra:
// semanal a partir do dia 31, quinzenal do dia 46, mensal e irregular do dia 61 (sem ritmo conhecido: 61).
const LIMITE_PARADA = { sem: 31, quin: 46, men: 61, irr: 61 };
function tempoDesde(ms) {
  const dias = Math.floor((Date.now() - ms) / 864e5);
  if (dias < 60) return dias === 1 ? "1 dia" : dias + " dias";
  if (dias < 365) { const m = Math.floor(dias / 30), d = dias - m * 30; return `${m} meses${d ? ` e ${d} ${d === 1 ? "dia" : "dias"}` : ""}`; }
  const a = Math.floor(dias / 365), m = Math.floor((dias - a * 365) / 30);
  return `${a} ${a === 1 ? "ano" : "anos"}${m ? ` e ${m} ${m === 1 ? "mês" : "meses"}` : ""}`;
}
// último capítulo e aviso de parada escondidos até a varredura nos sites brasileiros ficar pronta (o MangaDex errava)
const MOSTRAR_CAP_FICHA = true;
function fichaSituacaoHTML(c) {
  if (!MOSTRAR_CAP_FICHA || (c.capV || 0) < 3) c = { ...c, capUlt: "", capUltEm: 0, capFreq: "" };   // só os dados da varredura nos sites
  const sit = c.situacao || "", ult = c.capUlt ? fmtCap(Number(c.capUlt)) : "";
  const txt = sit === "Finished" ? "Mangá finalizado" : sit === "Discontinued" ? "Mangá cancelado" : sit === "On Hiatus" ? "Mangá em hiato" : sit ? "Mangá em andamento" : "";
  if (!txt && !ult) return "";
  const notas = [];
  if (sit === "Discontinued") notas.push("A obra foi encerrada antes do fim." + (c.capUltEm ? ` O último capítulo saiu há ${tempoDesde(c.capUltEm)}.` : ""));
  else if (sit !== "Finished") {
    if (c.capFreq === "irr") notas.push("Lançamentos sem data certa.");
    const dias = c.capUltEm ? (Date.now() - c.capUltEm) / 864e5 : 0;
    if (c.capUltEm && dias >= (LIMITE_PARADA[c.capFreq] || 61)) notas.push(`Sem capítulo novo há ${tempoDesde(c.capUltEm)}.`);
  }
  if (ult && Number(c.capOutros) > Number(c.capUlt)) notas.push(`Em outros idiomas já saiu o cap. ${fmtCap(Number(c.capOutros))}.`);
  return `<div class="fsit">${txt ? `<div><span>Situação:</span> <b>${txt}</b></div>` : ""}${ult ? `<div><span>Último capítulo:</span> <b>${esc(ult)}${sit === "Finished" ? " (final)" : ""}</b></div>` : ""}${notas.length ? `<div class="fnota">${esc(notas.join(" "))}</div>` : ""}</div>`;
}
async function openObra(x) {
  abrirFolha(`<div class="mhead"><h2 class="fh">${esc(x.titulo)}</h2><button type="button" class="icon-btn" data-fx>✕</button></div>
    <div class="mbody"><div class="obra obra2">${rkCapa(x, "o")}<div class="obracol"><div class="obrainfo"><div class="hint">Carregando informações do catálogo…</div></div>
    <div class="obraacts"></div></div></div></div>`, async (f) => {
    f.classList.add("folha-obra");
    rkCarregaCapas(f);
    const acts = f.querySelector(".obraacts");
    const pintaBotao = () => { acts.innerHTML = naEstante(x) ? `<span class="btn" style="opacity:.7">✓ Na sua estante</span>` : `<button type="button" class="btn primary" id="obAdd">+ Adicionar à estante (Na fila)</button>`;
      const b = acts.querySelector("#obAdd"); if (b) b.onclick = async () => { await adicionarObra(x, b); pintaBotao(); }; };
    pintaBotao();
    const inf = f.querySelector(".obrainfo");
    let c = x.catId ? await lerCatalogo(x.catId) : null;
    if (!c && x.catId) c = await catalogoPorChave(x.catId).catch(() => null);
    if (c) c = await completarSinopse(x.catId, c);
    if (!inf.isConnected) return;
    if (!c) { inf.innerHTML = `<p class="hint">Sem informações do catálogo para esta obra.</p>`; return; }
    const idd = idadeDe(c);
    const outros = [...new Set([c.titulo, c.nomeEN, c.titulo2, c.nomePT].filter(n => n && norm(n) !== norm(x.titulo)))].slice(0, 2);
    inf.innerHTML = `${outros.length ? `<p class="obalt">${outros.map(esc).join(" · ")}</p>` : ""}
      ${idd ? `<div class="idaderow">${seloIdade(idd)}<span>${idd === "Livre" ? "Livre para todos" : "Não recomendado para menores de " + idd.replace("+", " anos")}</span></div>` : ""}
      ${(c.generos || []).length ? `<p class="gentxt">${c.generos.map(esc).join(" · ")}</p>` : ""}
      <div id="obSit">${fichaSituacaoHTML(c)}</div>
      ${c.anime && c.anime.st ? animeHTML(c.anime) : ""}
      <div class="sinopse"><span class="sinlbl">Sinopse:</span>${c.sinopse ? `<p>${esc(c.sinopse)}</p>` : `<p class="hint">Sinopse em tradução… tente abrir de novo daqui a pouco.</p>`}</div>`;
    situacaoAoVivo(inf.querySelector("#obSit"), x, c);
    parecidosNaFicha(f, x, c);
  });
}
// ---------- obra que a rotina ainda não conferiu: situação (AniList) e último capítulo (lido na hora nos sites) ----------
const SIT_AL = { RELEASING: "Publishing", FINISHED: "Finished", HIATUS: "On Hiatus", CANCELLED: "Discontinued" };
const aoVivoCache = {};
async function situacaoAoVivo(el, x, c) {
  if (!el || !c) return;
  const temSit = !!c.situacao, temCap = (c.capV || 0) >= 3 && c.capUlt;
  if (temSit && temCap) return;
  const chave = x.catId || c.alId || c.malId || c.titulo;
  let r = aoVivoCache[chave];
  const pinta = (buscando) => {
    if (!el.isConnected) return;
    const c2 = { ...c, situacao: c.situacao || (r && r.sit) || "", ...(temCap ? {} : { capUlt: (r && r.cap) || "", capUltEm: 0, capFreq: "", capV: 4 }) };
    el.innerHTML = fichaSituacaoHTML(c2) + (buscando && !c2.capUlt && c2.situacao !== "Finished" ? `<div class="fsit fsitbusca"><div><span>Último capítulo:</span> <i>procurando…</i></div></div>` : "");
  };
  if (r) { pinta(false); return; }
  r = { sit: "", cap: "" };
  // 1) situação e total de capítulos (quando terminada) pelo AniList
  const m = /^(al|mal)(\d+)$/.exec(x.catId || ""), arg = c.alId ? `id:${+c.alId}` : c.malId ? `idMal:${+c.malId}` : m ? (m[1] === "al" ? `id:${m[2]}` : `idMal:${m[2]}`) : "";
  if (arg) try {
    const j = await httpJSON("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: `query{Media(${arg},type:MANGA){status chapters}}` }) });
    const md = j && j.data && j.data.Media;
    if (md) { r.sit = SIT_AL[md.status] || ""; if (md.status === "FINISHED" && md.chapters > 0) r.cap = String(md.chapters); }
  } catch (e) {}
  pinta(!temCap && !r.cap);
  // 2) em andamento: último capítulo lido agora no Mangá Livre e no MangaFreak (só quando o nome no site bate com a obra)
  if (!temCap && !r.cap && (r.sit || c.situacao) !== "Finished") {
    const nomes = [...new Set([c.titulo, c.nomeEN, c.titulo2, c.nomePT, ...(Array.isArray(c.nomes) ? c.nomes : [])].filter(Boolean))].slice(0, 6);
    const alvos = nomes.map(n => norm(n).replace(/[^a-z0-9]/g, "")).filter(n => n.length >= 3);
    const bate = (t) => { const n = norm(t || "").replace(/[^a-z0-9]/g, ""); return !!n && alvos.some(a => n === a || ((n.includes(a) || a.includes(n)) && Math.min(n.length, a.length) / Math.max(n.length, a.length) >= 0.8)); };
    let max = 0;
    for (const st of SITES_LEITURA.filter(z => z.id === "ml" || z.id === "mf")) {
      try {
        const res = await buscarObra(st, nomes, fetchSite, httpSite);
        const r0 = (res || []).find(o => bate(o.titulo) || bate(o.alt)); if (!r0) continue;
        const cap = capitulosDaObra(await fetchSite(r0.href), r0.href).max;
        if (cap > max) max = cap;
      } catch (e) {}
    }
    if (max > 0) r.cap = String(max);
  }
  aoVivoCache[chave] = r;
  pinta(false);
}
// ---------- "Parecidos com este": recomendações de leitores no AniList (até 10), no fim da ficha da obra ----------
const parecidosCache = {};
async function parecidosDe(x, c) {
  const m = /^(al|mal)(\d+)$/.exec(x.catId || ""), arg = c.alId ? `id:${+c.alId}` : c.malId ? `idMal:${+c.malId}` : m ? (m[1] === "al" ? `id:${m[2]}` : `idMal:${m[2]}`) : "";
  if (!arg) return [];
  if (parecidosCache[arg]) return parecidosCache[arg];
  const j = await httpJSON("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: `query{Media(${arg},type:MANGA){recommendations(sort:RATING_DESC,perPage:15){nodes{rating mediaRecommendation{id idMal type isAdult title{romaji english} coverImage{large} genres}}}}}` }) });
  const nos = (((j && j.data && j.data.Media) || {}).recommendations || {}).nodes || [];
  const lista = nos.filter(n => n && n.rating > 0 && n.mediaRecommendation && n.mediaRecommendation.type === "MANGA" && !n.mediaRecommendation.isAdult).slice(0, 10).map(n => {
    const r = n.mediaRecommendation;
    return { titulo: ((r.title && (r.title.english || r.title.romaji)) || "").trim(), capa: (r.coverImage && r.coverImage.large) || "", catId: r.idMal ? "mal" + r.idMal : "al" + r.id, g: generosPT(r.genres).slice(0, 2) };
  }).filter(o => o.titulo);
  return (parecidosCache[arg] = lista);
}
async function parecidosNaFicha(f, x, c) {
  let lista = []; try { lista = await parecidosDe(x, c); } catch (e) {}
  const mb = f.querySelector(".mbody"); if (!lista.length || !mb || !mb.isConnected || mb.querySelector(".obrapar")) return;
  mb.insertAdjacentHTML("beforeend", `<div class="obrapar"><div class="gvtag"><span>PARECIDOS COM ESTE</span></div><p class="psub">Recomendados por leitores no AniList.</p>
    <div class="prow">${lista.map((o, i) => `<button type="button" class="pit" data-par="${i}"><span class="pcapa">${o.capa ? `<img src="${esc(o.capa)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<i>${esc(o.titulo.slice(0, 1))}</i>`}${naEstante(o) ? `<span class="pest">Na estante</span>` : ""}</span><span class="pt">${esc(o.titulo)}</span>${o.g.length ? `<span class="pg">${esc(o.g.join(" · "))}</span>` : ""}</button>`).join("")}</div></div>`);
  const row = mb.querySelector(".prow");
  arrastarParaOLado(row);
  row.addEventListener("click", (e) => { if (row.dataset.arrastou === "1") return; const b = e.target.closest("[data-par]"); if (b) openObra(lista[+b.dataset.par]); });
}
// no PC: clicar e arrastar com o mouse para o lado (no celular o dedo já desliza sozinho)
function arrastarParaOLado(el) {
  let x0 = 0, s0 = 0, ativo = false;
  const fim = () => { if (!ativo) return; ativo = false; el.classList.remove("arrastando"); setTimeout(() => { el.dataset.arrastou = "0"; }, 0); };
  el.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse" || e.button !== 0) return; ativo = true; x0 = e.clientX; s0 = el.scrollLeft; el.dataset.arrastou = "0"; });
  el.addEventListener("pointermove", (e) => { if (!ativo) return; const dx = e.clientX - x0; if (Math.abs(dx) > 5) { el.dataset.arrastou = "1"; el.classList.add("arrastando"); } el.scrollLeft = s0 - dx; });
  el.addEventListener("pointerup", fim); el.addEventListener("pointerleave", fim);
  el.addEventListener("dragstart", (e) => e.preventDefault());
}
// catálogo a partir da chave (al123 / mal123), quando a obra ainda não está no catálogo do app
async function catalogoPorChave(k) {
  const m = /^(al|mal)(\d+)$/.exec(k || ""); if (!m) return null;
  const arg = m[1] === "al" ? `id:${m[2]}` : `idMal:${m[2]}`;
  const j = await httpJSON("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: `query{Media(${arg},type:MANGA){id idMal title{romaji english} synonyms coverImage{large} genres description(asHtml:false) countryOfOrigin format isAdult}}` }) });
  const md = j && j.data && j.data.Media; if (!md) return null;
  const r = rDeAniList(md); r.key = k;
  return prepararCatalogo(r);
}
const rDeAniList = (m) => ({ key: m.idMal ? "mal" + m.idMal : "al" + m.id, alId: m.id, malId: m.idMal || null,
  original: ((m.title && (m.title.romaji || m.title.english)) || "").trim(), ingles: ((m.title && m.title.english) || "").trim(),
  capa: (m.coverImage && m.coverImage.large) || "", generos: generosPT(m.genres), desc: m.description || "",
  tipo: TIPO[m.countryOfOrigin] || "Mangá", sinonimos: (m.synonyms || []).filter(x => typeof x === "string") });
// "+ Estante" / "Adicionar na fila": entra como Na fila, já ligada ao catálogo
async function adicionarObra(x, btn) {
  if (naEstante(x)) { toast("Essa obra já está na sua estante."); return; }
  if (btn) { btn.disabled = true; btn.textContent = "Adicionando…"; }
  let c = null;
  try { if (x.catId) c = (await lerCatalogo(x.catId)) || (await catalogoPorChave(x.catId)); } catch (e) {}
  const title = (c && nomePopular(c)) || x.titulo;
  const capa = (c && c.capa) || (String(x.capa || "").startsWith("rkcapa:") ? (rkCapaCache[x.capa.slice(7)] || "") : x.capa) || "";
  const data = { title: String(title).slice(0, 120), titulo2: c ? nomeSecundario(c, title) : "", alias: c ? aliasDe(c) : "", catId: c ? x.catId : "",
    cover: safeCover(capa), link: "", status: "fila", chapter: 0, nota: null, comentario: "" };
  const privado = !!((c && idadeDe(c) === "18+") || nomeSuspeito(data.title));
  create(privado ? { ...data, privado: true } : data);
  toast(privado ? "Adicionado em Na fila, como privado (obra 18+)." : "Adicionado à sua estante em Na fila!");
  // troca o "+ Estante" dessa obra em todo lugar que estiver aparecendo
  document.querySelectorAll("[data-add]").forEach(b => { let y = {}; try { y = JSON.parse(b.dataset.add); } catch (e) {}
    if (b === btn || (y.chave && y.chave === x.chave)) { const s = document.createElement("span"); s.className = "mini rktem"; s.textContent = "✓ Na sua estante"; b.replaceWith(s); } });
}

// ---------- Lupa: busca geral no catálogo (nomes em inglês, japonês, português, coreano e chinês) ----------
async function buscaGeral(q) {
  q = String(q || "").replace(/[\u2018\u2019\u201A\u2032`\u00B4]/g, "'").replace(/[\u201C\u201D\u201E]/g, '"').replace(/\s+/g, " ").trim();   // o teclado do celular troca ' por ’
  const [al, md] = await Promise.all([buscaAniList(q).catch(() => []), buscaMangaDex(q).catch(() => [])]);
  const r = al.slice();
  for (const x of md) {
    const igual = r.find(y => (x.alId && y.alId === x.alId) || (x.malId && y.malId === x.malId) || y.key === x.key);
    if (igual) { if (!igual.nomePT) igual.nomePT = x.nomePT; igual.outros = x.outros; continue; }
    r.push(x);   // só o MangaDex tem essa obra
  }
  let fim = r;
  if (!fim.length) { try { fim = await buscaMAL(q); } catch (e) {} }
  return fim.filter(x => !nomeSuspeito(x.original) && !nomeSuspeito(x.ingles || ""));
}
// lista de busca: nome principal e, embaixo, o nome que bateu com a busca (ou o segundo nome da obra)
function nomesBusca(r, q) {
  const nome = r.ingles || r.original;
  const outro = nomeQueBateu(r, q) || [r.original, r.ingles, r.nativo].find(n => n && norm(n) !== norm(nome)) || "";
  return `<b>${esc(nome)}</b>${outro && norm(outro) !== norm(nome) ? `<small>${esc(outro)}</small>` : ""}`;
}
function nomeQueBateu(r, q) {   // quando a busca achou por outro nome (ex.: o nome em português), mostra qual
  const nb = (t) => norm(t).replace(/[\u2018\u2019`\u00B4]/g, "'").replace(/\s+/g, " ").trim();
  const nq = nb(q), vistos = [r.ingles, r.original].map(nb); if (!nq) return "";
  const todos = [r.nomePT, r.nativo, ...(r.sinonimos || []), ...(r.outros || [])].filter(Boolean);
  return todos.find(n => nb(n).includes(nq) && !vistos.includes(nb(n))) || "";
}
function openLupa() {
  openModal(`
    <div class="mhead"><h2>Buscar</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody lupa">
      <div class="lupaq"><input id="lpQ" type="search" placeholder="Nome do mangá, manhwa ou manhua…" autocomplete="off" enterkeyhint="search"></div>
      <div class="lpres" id="lpRes"><p class="hint">Procura no catálogo inteiro, por qualquer nome: inglês, japonês, português, coreano ou chinês.</p></div>
    </div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const inp = root.querySelector("#lpQ"), box = root.querySelector("#lpRes");
    let t = null, seq = 0, lista = [];
    setTimeout(() => inp.focus(), 60);
    const draw = (q) => {
      box.innerHTML = lista.length ? lista.map((r, i) => {
        const nome = r.ingles || r.original, x = { chave: r.key, catId: r.key, titulo: nome, capa: r.capa };
        return `<div class="lpitem" data-i="${i}" role="button" tabindex="0">
          ${r.capa ? `<img src="${esc(r.capa)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="nocapa">?</span>`}
          <span class="ct">${nomesBusca(r, q)}
            <em>${esc(r.tipo || "Mangá")}${r.ano ? " · " + r.ano : ""}${(r.generos || []).length ? " · " + esc(r.generos.slice(0, 3).join(", ")) : ""}</em></span>
          ${naEstante(x) ? `<span class="mini rktem">✓ Na estante</span>` : `<button type="button" class="mini read" data-lpadd="${i}">+ Estante</button>`}
        </div>`;
      }).join("") : `<p class="hint">Nada encontrado com esse nome. Tente outro nome ou parte dele.</p>`;
    };
    const buscar = async () => {
      const q = inp.value.trim(); clearTimeout(t);
      if (q.length < 2) { box.innerHTML = `<p class="hint">Procura no catálogo inteiro, por qualquer nome: inglês, japonês, português, coreano ou chinês.</p>`; return; }
      const meu = ++seq; box.innerHTML = `<p class="hint">Buscando…</p>`;
      const r = await buscaGeral(q).catch(() => []);
      if (meu !== seq || !box.isConnected) return;
      lista = r; draw(q);
    };
    inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(buscar, 750); });   // espera parar de digitar: menos consultas
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscar(); } });
    box.addEventListener("click", async (e) => {
      const add = e.target.closest("[data-lpadd]");
      const el = e.target.closest(".lpitem"); if (!el) return;
      const r = lista[+el.dataset.i]; if (!r) return;
      const nome = r.ingles || r.original;
      const x = { chave: r.key, catId: r.key, titulo: nome, capa: r.capa };
      if (add) {
        add.disabled = true; add.textContent = "Adicionando…";
        try { await prepararCatalogo(r); } catch (er) {}
        await adicionarObra(x, null);
        const s2 = document.createElement("span"); s2.className = "mini rktem"; s2.textContent = "✓ Na estante"; add.replaceWith(s2);
        return;
      }
      try { await prepararCatalogo(r); } catch (er) {}
      openObra(x);
    });
  });
}

// ---------- Para você: 10 sugestões; "Não me interessa" troca por outra ----------
const PV_KEY = () => "estante-pv-v2-" + (currentUser ? currentUser.uid : "");
const PV_PROIBIDOS = ["Ecchi", "Hentai"];
const PV_VARIAR = ["Sports", "Mystery", "Romance", "Comedy", "Slice of Life", "Horror", "Sci-Fi", "Psychological", "Drama", "Supernatural", "Adventure", "Fantasy", "Action"];
const PV_CAMPOS = "id idMal type format isAdult genres countryOfOrigin title{romaji english} synonyms coverImage{large} description(asHtml:false)";
const aniQ = (query) => httpJSON("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query }) });
function pvLer() { try { return JSON.parse(localStorage.getItem(PV_KEY()) || "{}"); } catch (e) { return {}; } }
function pvSalvar(o) { try { localStorage.setItem(PV_KEY(), JSON.stringify(o)); } catch (e) {} }
const pvOk = (m) => m && m.type === "MANGA" && m.format !== "NOVEL" && !m.isAdult && !(m.genres || []).some(g => PV_PROIBIDOS.includes(g)) && (m.coverImage && m.coverImage.large);
// nome mais conhecido: o inglês (Solo Leveling, e não Na Honjaman Level Up); se não tiver, o original
const pvItem = (m) => { const r = rDeAniList(m); return { chave: r.key, catId: r.key, titulo: r.ingles || r.original, capa: r.capa, alId: r.alId, malId: r.malId,
  nomes: [r.ingles, r.original, ...(r.sinonimos || [])].filter(Boolean).slice(0, 12), r }; };
// tudo o que identifica as obras da sua estante: ids do catálogo (AniList e MyAnimeList) e todos os nomes
async function pvMinhaEstante() {
  const ids = new Set(), nomes = new Set();
  const poeNome = (t) => { const n = norm(t).replace(/[^a-z0-9]/g, ""); if (n.length >= 3) nomes.add(n); };
  const meus = [...items.values()];
  for (const it of meus) { if (it.catId) ids.add(it.catId); poeNome(it.title); poeNome(it.titulo2); String(it.alias || "").split("|").forEach(poeNome); }
  const cats = await Promise.all(meus.filter(it => it.catId).slice(0, 80).map(it => lerCatalogo(it.catId).catch(() => null)));
  cats.forEach(c => { if (!c) return; if (c.alId) ids.add("al" + c.alId); if (c.malId) ids.add("mal" + c.malId); [c.titulo, c.titulo2, c.nomeEN, c.nomePT, ...(c.nomes || [])].forEach(poeNome); });
  return { ids, nomes };
}
const pvJaTenho = (x, est) => est.ids.has(x.chave) || (x.alId && est.ids.has("al" + x.alId)) || (x.malId && est.ids.has("mal" + x.malId))
  || [x.titulo, ...(x.nomes || [])].some(t => est.nomes.has(norm(t).replace(/[^a-z0-9]/g, "")));
async function pvMontarFila(dados) {
  const meus = [...items.values()];
  const est = await pvMinhaEstante();
  const jaTenho = (x) => pvJaTenho(x, est);
  // gêneros que você mais lê (pelo catálogo)
  const ligados = meus.filter(it => it.catId).slice(0, 60);
  const cats = await Promise.all(ligados.map(it => lerCatalogo(it.catId).catch(() => null)));
  const porGen = {}; const inv = Object.fromEntries(Object.entries(GENEROS).map(([en, pt]) => [pt, en]));
  cats.forEach(c => (c && c.generos || []).forEach(g => { const en = inv[g]; if (en) porGen[en] = (porGen[en] || 0) + 1; }));
  const principal = [], vistos = new Set();
  const poe = (lista, m) => { if (!pvOk(m)) return; const x = pvItem(m); if (vistos.has(x.chave) || jaTenho(x)) return; vistos.add(x.chave); lista.push(x); };
  // 1) parecidos com o que você avaliou bem
  const sementes = meus.filter(it => it.catId && parseNota(it.nota) >= 8).sort((a, b) => parseNota(b.nota) - parseNota(a.nota)).slice(0, 4);
  if (!sementes.length) sementes.push(...meus.filter(it => it.catId && (stOf(it) === "lendo" || stOf(it) === "concluido")).sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0)).slice(0, 3));
  const recs = [];
  for (const it of sementes) {
    const c = cats[ligados.indexOf(it)] || await lerCatalogo(it.catId).catch(() => null);
    const mm = /^(al|mal)(\d+)$/.exec(it.catId); if (!mm) continue;
    const arg = c && c.alId ? `id:${c.alId}` : mm[1] === "al" ? `id:${mm[2]}` : `idMal:${mm[2]}`;
    try { const j = await aniQ(`query{Media(${arg},type:MANGA){recommendations(perPage:12,sort:RATING_DESC){nodes{mediaRecommendation{${PV_CAMPOS}}}}}}`);
      recs.push(((j.data && j.data.Media && j.data.Media.recommendations && j.data.Media.recommendations.nodes) || []).map(n => n.mediaRecommendation)); } catch (e) {}
  }
  for (let i = 0; i < 12; i++) recs.forEach(l => l[i] && poe(principal, l[i]));   // intercala as sementes
  // 2) bem avaliados e em alta na comunidade
  const comunidade = [...((dados && dados.todos && dados.todos.melhores) || []), ...((dados && dados.periodos && dados.periodos.alta) || [])].filter(x => x.catId && !jaTenho(x) && !vistos.has(x.chave));
  for (const x of comunidade.slice(0, 8)) { vistos.add(x.chave); principal.push({ chave: x.chave, catId: x.catId, titulo: x.titulo, capa: x.capa }); }
  // 3) populares dos gêneros que você mais lê
  const favs = Object.entries(porGen).sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 2);
  for (const g of (favs.length ? favs : ["Action", "Fantasy"])) {
    try { const j = await aniQ(`query{Page(perPage:20){media(type:MANGA,genre:"${g}",isAdult:false,sort:POPULARITY_DESC){${PV_CAMPOS}}}}`); ((j.data && j.data.Page && j.data.Page.media) || []).forEach(m => poe(principal, m)); } catch (e) {}
  }
  // 4) para variar: os 2 gêneros que você quase não lê
  const raros = PV_VARIAR.filter(g => !favs.includes(g)).sort((a, b) => (porGen[a] || 0) - (porGen[b] || 0)).slice(0, 2);
  const variar = [];
  for (const g of raros) {
    try { const j = await aniQ(`query{Page(perPage:15){media(type:MANGA,genre:"${g}",isAdult:false,sort:SCORE_DESC,popularity_greater:20000){${PV_CAMPOS}}}}`); ((j.data && j.data.Page && j.data.Page.media) || []).forEach(m => poe(variar, m)); } catch (e) {}
  }
  return { principal: principal.slice(0, 40), variar: variar.slice(0, 16) };
}
async function montarParaVoce(area, dados) {
  area.innerHTML = `<p class="rkcap">Sugestões pelo que você lê e avalia · atualiza todo dia</p><div class="rkgrade pvg"><div class="hint">Montando suas sugestões…</div></div>`;
  const hoje = new Date().toISOString().slice(0, 10);
  let pv = pvLer();
  if (pv.dia !== hoje || !pv.fila) {
    if (!navigator.onLine) { area.querySelector(".pvg").innerHTML = `<p class="rkvazio">Sem internet: as sugestões precisam de conexão.</p>`; return; }
    let fila;
    try { fila = await pvMontarFila(dados); } catch (e) { fila = null; }
    if (!fila || (!fila.principal.length && !fila.variar.length)) { if (area.isConnected) area.querySelector(".pvg").innerHTML = `<p class="rkvazio">Não consegui montar as sugestões agora. Tente de novo daqui a pouco.</p>`; return; }
    const nao = pv.nao || [];
    // as que você dispensou ficam para o fim da fila (voltam só se acabar o resto)
    const ordena = (l) => [...l.filter(x => !nao.includes(x.chave)), ...l.filter(x => nao.includes(x.chave)).sort((a, b) => nao.indexOf(a.chave) - nao.indexOf(b.chave))];
    const P = ordena(fila.principal), V = ordena(fila.variar);
    const mostra = [...P.slice(0, 8).map(x => ({ ...x, tipo: "p" })), ...V.slice(0, 2).map(x => ({ ...x, tipo: "v" }))];
    if (mostra.length < 10) mostra.push(...P.slice(8, 8 + (10 - mostra.length)).map(x => ({ ...x, tipo: "p" })));
    // as 2 "para variar" ficam no meio e no fim, não juntas
    const vs = mostra.filter(x => x.tipo === "v"), ps = mostra.filter(x => x.tipo === "p");
    const ordem = []; ps.forEach((x, i) => { ordem.push(x); if (i === 3 && vs[0]) ordem.push(vs.shift()); }); ordem.push(...vs);
    const usados = new Set(ordem.map(x => x.chave));
    pv = { dia: hoje, mostra: ordem.slice(0, 10), fila: { p: P.filter(x => !usados.has(x.chave)), v: V.filter(x => !usados.has(x.chave)) }, nao };
    pvSalvar(pv);
  }
  if (!area.isConnected) return;
  // o que entrou na estante (por aqui ou de outro jeito) sai das sugestões e dá lugar a outra
  try {
    const est = await pvMinhaEstante(); let mudou = false;
    pv.mostra = pv.mostra.map(x => { if (!pvJaTenho(x, est)) return x; mudou = true; return pvProxima(pv, x.tipo, est) || null; }).filter(Boolean);
    if (mudou) pvSalvar(pv);
  } catch (e) {}
  if (!area.isConnected) return;
  desenharPV(area, pv);
}
// próxima sugestão da fila do mesmo tipo, pulando o que já está na estante
function pvProxima(pv, tipo, est) {
  const fila = pv.fila[tipo === "v" ? "v" : "p"] || [];
  while (fila.length) { const p = fila.shift(); if (!est || !pvJaTenho(p, est)) return { ...p, tipo }; }
  return null;
}
function desenharPV(area, pv, novo) {
  const g = area.querySelector(".pvg"); if (!g) return;
  g.innerHTML = pv.mostra.map(x => `<div class="rkcard pv ${novo === x.chave ? "entra" : ""}" data-x="${rkJSON(x)}">${rkCapa(x, "g")}<b>${esc(x.titulo)}</b>
    <div class="pvacts">${naEstante(x) ? `<span class="mini rktem">✓ Na fila</span>` : `<button type="button" class="mini rkadd" data-pvadd="${esc(x.chave)}">+ Adicionar na fila</button>`}<button type="button" class="mini pvnao" data-nao="${esc(x.chave)}">Não me interessa</button></div></div>`).join("");
  g.onclick = (e) => {
    const a = e.target.closest("[data-pvadd]");
    if (a) {
      e.stopPropagation(); const i = pv.mostra.findIndex(y => y.chave === a.dataset.pvadd); if (i < 0) return;
      const x = pv.mostra[i];
      adicionarObraPV(x, a).then(() => {
        // adicionada: sai das sugestões e entra outra no lugar (não volta mais)
        const prox = pvProxima(pv, x.tipo);
        if (prox) pv.mostra[i] = prox; else pv.mostra.splice(i, 1);
        pvSalvar(pv);
        const card = a.closest(".rkcard"); if (card) card.classList.add("sai");
        setTimeout(() => desenharPV(area, pv, prox && prox.chave), 220);
      });
      return;
    }
    const n = e.target.closest("[data-nao]"); if (!n) return;
    e.stopPropagation();
    const k = n.dataset.nao, i = pv.mostra.findIndex(y => y.chave === k); if (i < 0) return;
    const sai = pv.mostra[i], fila = pv.fila[sai.tipo === "v" ? "v" : "p"];
    pv.nao = [...(pv.nao || []).filter(y => y !== k), k].slice(-300);
    fila.push(sai);   // volta para o fim da fila: só reaparece depois de todas as outras
    let prox = fila.shift();
    while (prox && prox.chave !== k && naEstante(prox)) prox = fila.shift();
    pv.mostra[i] = prox && prox.chave !== k ? { ...prox, tipo: sai.tipo } : sai;
    pvSalvar(pv);
    const card = n.closest(".rkcard"); card.classList.add("sai");
    setTimeout(() => desenharPV(area, pv, pv.mostra[i].chave), 220);
  };
}
async function adicionarObraPV(x, btn) {
  if (naEstante(x)) return;
  btn.disabled = true; btn.textContent = "Adicionando…";
  try { if (x.r) await prepararCatalogo(x.r); } catch (e) {}
  await adicionarObra({ chave: x.chave, catId: x.catId, titulo: x.titulo, capa: x.capa }, null);
}


// ---------- Fórum: 3 salas, mensagens somem em 7 dias ----------
const FORUM_SALAS = [{ k: "geral", n: "Sala geral", d: "Conversa livre sobre mangás" }, { k: "rec", n: "Sala de recomendações", d: "Peça e dê dicas de leitura" }, { k: "spo", n: "Sala de spoilers", d: "Tudo aqui fica coberto até tocar" }];
const nomeSala = (k) => (FORUM_SALAS.find(x => x.k === k) || {}).n || ((minhasSalas || []).find(x => x.id === k) || {}).nome || "sala privada";
const forumEstado = { sala: null };
const forumPC = () => matchMedia("(min-width:760px)").matches;
// Moderação: palavrões leves passam; pesados ganham asteriscos; ofensas a pessoas não são enviadas
const L = "[\\p{L}\\p{N}]";
const palavra = (src) => new RegExp(`(?<!${L})(?:${src})(?!${L})`, "giu");
const MOD_ASTER = palavra("filh[oa]s? da puta|put[oa]s?|fod[ea]r|fuder|fdp|arrombad[oa]s?|cuz[aã]o|cuz[oõ]es|vsf|vtnc|desgra[cç]ad[oa]s?");
const MOD_BLOQ = [
  [palavra("(?:seu|sua|teu|tua|esse|essa|seus|suas|vai|cara de) macac[oa]s?|crioul[oa]s?|nig+[ae]r|nig+a|negr[oa] imund[oa]|volta pr[ao] senzala"), "ofensa racista"],
  [palavra("viad[oa]s?|bichas?|bichinha|traveco|sapat[aã]o|boiola|baitola|faggot"), "ofensa homofóbica"],
  [palavra("retardad[oa]s?|mongol|mongoloide|aleijad[oa]"), "ofensa capacitista"],
  [palavra("vou te matar|te mato|vou matar voc[eê]|vai morrer|se mata|vai se matar|te pego na sa[ií]da"), "ameaça"],
  [palavra("manda nudes?|manda foto pelad[oa]|nudes"), "assédio"],
  [palavra("nazis\\p{L}*|hitler|heil|pedofil\\p{L}*|estupr\\p{L}*"), "conteúdo proibido"],
];
function moderar(txt) {
  for (const [re, mot] of MOD_BLOQ) { re.lastIndex = 0; if (re.test(txt)) return { erro: `Mensagem não enviada: ${mot}. As regras da comunidade não permitem.` }; }
  let mudou = false;
  const out = txt.replace(MOD_ASTER, (m) => { mudou = true; return m.replace(/(\S)(\S*)/g, (_, a, b) => a + "*".repeat(b.length)); });
  return { texto: out, mudou };
}
const RE_MENCAO = /@([A-Za-z0-9áàâãéêíóôõúüçÁÀÂÃÉÊÍÓÔÕÚÜÇ]{3,20})/g;
const corDe = (uid) => ["#2563eb", "#be185d", "#b91c1c", "#15803d", "#6d28d9", "#0e7490", "#c2410c", "#475569", "#7e22ce", "#0f766e"][[...String(uid || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % 10];
const fotoCache = {};
const vistoKey = () => "estante-forum-visto-" + (currentUser ? currentUser.uid : "");
function vistoLer() { try { return JSON.parse(localStorage.getItem(vistoKey()) || "{}"); } catch (e) { return {}; } }
function vistoMarcar(sala) { const v = vistoLer(); v[sala] = Date.now(); try { localStorage.setItem(vistoKey(), JSON.stringify(v)); } catch (e) {} }
const horaDe = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const diaDe = (ms) => { const d = new Date(ms), h = new Date(); const z = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); const dif = Math.round((z(h) - z(d)) / 864e5); return dif === 0 ? "Hoje" : dif === 1 ? "Ontem" : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };
const REGRAS_HTML = `<ol class="regras">
  <li><b>Respeito acima de tudo.</b> Nada de ofender, ameaçar ou humilhar ninguém, por nenhum motivo.</li>
  <li><b>Spoiler só coberto.</b> Use o botão Spoiler, ou escreva na Sala de spoilers.</li>
  <li><b>Nada de conteúdo adulto</b>, nem links, GIFs ou imagens impróprias.</li>
  <li><b>Não compartilhe dados pessoais</b>, seus ou de outras pessoas: telefone, endereço, escola, redes sociais.</li>
  <li><b>As mensagens somem em 7 dias.</b></li>
  <li><b>Viu algo errado?</b> Toque na mensagem e denuncie.</li>
  <li><b>Quem descumprir as regras poderá ser silenciado</b> por 5 minutos, 1 hora, 24 horas ou 7 dias.</li></ol>`;
function abrirRegras() {
  abrirFolha(`<div class="mhead"><h2 class="fh">Regras da comunidade</h2><button type="button" class="icon-btn" data-fx>✕</button></div><div class="mbody">${REGRAS_HTML}</div>`);
}
// ---------- amigos ----------
const outroDe = (z) => (z.uids || []).find(u => u !== currentUser.uid) || "";
const apDe = (z, uid) => ((z && z.apelidos) || {})[uid] || "?";
const amigos = () => amizades.filter(z => z.status === "aceita");
const amizadeCom = (uid) => amizades.find(z => (z.uids || []).includes(uid));
const pedidosRecebidos = () => amizades.filter(z => z.status === "pendente" && z.de !== currentUser.uid);
async function pedirAmizade(uid, ap) {
  if (!myProfile || !myProfile.apelido) { toast("Crie seu apelido em Meu perfil primeiro.", 3500); return false; }
  if (!uid || uid === currentUser.uid) return false;
  const me = currentUser.uid, ids = [me, uid].sort();
  try {
    await setDoc(doc(db, "amizades", ids.join("_")), { uids: ids, de: me, status: "pendente", apelidos: { [me]: myProfile.apelido, [uid]: String(ap || "?").slice(0, 30) }, em: Date.now() });
    toast("Pedido enviado para @" + ap); return true;
  } catch (e) { toast("Não foi possível enviar agora. Verifique a internet."); return false; }
}
async function aceitarAmizade(z) {
  try { await updateDoc(doc(db, "amizades", z.id), { status: "aceita", [`apelidos.${currentUser.uid}`]: (myProfile && myProfile.apelido) || "?", em: Date.now() }); toast(`Você e @${apDe(z, outroDe(z))} agora são amigos.`); }
  catch (e) { toast("Não foi possível agora. Verifique a internet."); }
}
async function desfazerAmizade(z, msg) {
  try { await deleteDoc(doc(db, "amizades", z.id)); if (msg) toast(msg); } catch (e) { toast("Não foi possível agora. Verifique a internet."); }
}
function pintarAmigoVisita() {
  const el = document.querySelector("#vtAmigo"); if (!el || !ui.visit || !currentUser) return;
  const uid = ui.visit.uid, ap = ui.visit.apelido, z = amizadeCom(uid);
  const selo = document.querySelector("#vtSelo");
  if (selo) selo.innerHTML = uid !== currentUser.uid && z && z.status === "aceita" ? `<span class="amselo"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg>Amigos</span>` : "";
  if (uid === currentUser.uid) { el.innerHTML = ""; return; }
  el.innerHTML = !z ? `<button type="button" class="btn primary" data-am="pedir">Adicionar amigo</button>`
    : z.status === "aceita" ? ``
    : z.de === currentUser.uid ? `<button type="button" class="btn" data-am="cancelar">Pedido enviado · cancelar</button>`
    : `<button type="button" class="btn primary" data-am="aceitar">Aceitar pedido</button>`;
  el.onclick = async (e) => {
    const b = e.target.closest("[data-am]"); if (!b) return; b.disabled = true;
    const a = b.dataset.am;
    if (a === "pedir") await pedirAmizade(uid, ap); else if (a === "cancelar") await desfazerAmizade(z, "Pedido cancelado."); else await aceitarAmizade(z);
    b.disabled = false;
  };
}
// Meu perfil › Amigos: lista, pedidos e busca por @apelido
function montarAmigos(root) {
  const box = root.querySelector("#amBox"); if (!box) return;
  const me = currentUser.uid;
  let sel = null, achados = [], t = null, seq = 0, conf = null;
  box.innerHTML = `<div class="amh"><span>Amigos</span><small id="amN"></small></div>
    <div class="amin"><div class="ambusca"><input id="amQ" placeholder="@apelido" autocomplete="off" autocapitalize="off" spellcheck="false"><div id="amSug" class="amsug"></div></div><div id="amLista" class="amlista"></div></div>`;
  const inp = box.querySelector("#amQ"), sug = box.querySelector("#amSug"), lista = box.querySelector("#amLista");
  const linhaSug = (x) => {
    const z = amizadeCom(x.uid);
    const estado = x.uid === me ? `<small class="amest">Você</small>` : z ? `<small class="amest">${z.status === "aceita" ? "Amigos ✓" : z.de === me ? "Pedido enviado" : "Pediu sua amizade"}</small>`
      : sel === x.uid ? `<button type="button" class="btn primary sm" data-env="${esc(x.uid)}">Enviar pedido</button>` : "";
    return `<div class="amsgi ${sel === x.uid ? "on" : ""}" data-sel="${esc(x.uid)}">${avatarHTML(null, x.ap, "amav")}<b>@${esc(x.ap)}</b>${estado}</div>`;
  };
  const pintaSug = () => { sug.innerHTML = achados.length ? achados.map(linhaSug).join("") : inp.value.trim().length >= 2 ? `<p class="hint" style="padding:8px 10px">Ninguém com esse apelido.</p>` : ""; sug.classList.toggle("hidden", !sug.innerHTML); };
  const buscar = async () => {
    const q = apKey(inp.value.trim().replace(/^@/, "")); clearTimeout(t);
    if (q.length < 2) { achados = []; pintaSug(); return; }
    const meu = ++seq;
    try {
      const sn = await getDocs(query(collection(db, "apelidos"), where(documentId(), ">=", q), where(documentId(), "<", q + ""), limit(8)));
      if (meu !== seq) return;
      achados = sn.docs.map(d => ({ ap: d.id, uid: (d.data() || {}).uid })).filter(x => x.uid);
    } catch (e) {
      try { const d = await getDoc(doc(db, "apelidos", q)); achados = d.exists() ? [{ ap: q, uid: (d.data() || {}).uid }] : []; } catch (e2) { achados = []; }
    }
    sel = null; pintaSug();
  };
  inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(buscar, 350); });
  sug.addEventListener("click", async (e) => {
    const env = e.target.closest("[data-env]");
    if (env) { const x = achados.find(y => y.uid === env.dataset.env); env.disabled = true; if (x && await pedirAmizade(x.uid, x.ap)) { sel = null; inp.value = ""; achados = []; pintaSug(); } else env.disabled = false; return; }
    const r = e.target.closest("[data-sel]"); if (!r || r.dataset.sel === me || amizadeCom(r.dataset.sel)) return;
    sel = r.dataset.sel; pintaSug();
  });
  const pinta = () => {
    if (!box.isConnected) { ouvintesSocial.delete(pinta); return; }
    const ok = amigos(), receb = pedidosRecebidos(), env = amizades.filter(z => z.status === "pendente" && z.de === me);
    box.querySelector("#amN").textContent = ok.length ? String(ok.length) : "";
    lista.innerHTML = receb.map(z => { const u = outroDe(z); return `<div class="amrow">${avatarHTML(null, apDe(z, u), "amav")}<span class="tx"><b>@${esc(apDe(z, u))}</b><small>Quer ser seu amigo</small></span><button type="button" class="btn sm" data-rec="${esc(z.id)}">Recusar</button><button type="button" class="btn primary sm" data-ace="${esc(z.id)}">Aceitar</button></div>`; }).join("")
      + ok.map(z => { const u = outroDe(z), ap = apDe(z, u); return `<div class="amrow" data-vis="${esc(u)}" data-ap="${esc(ap)}">${avatarHTML(null, ap, "amav")}<span class="tx"><b>@${esc(ap)}</b></span>${conf === z.id ? `<button type="button" class="btn sm" data-nao="1">Não</button><button type="button" class="btn sm amdel" data-rm="${esc(z.id)}">Remover amigo</button>` : `<button type="button" class="btn sm ammais" data-conf="${esc(z.id)}" aria-label="Opções">⋯</button>`}</div>`; }).join("")
      + (!ok.length && !receb.length ? `<p class="hint">Você ainda não tem amigos. Busque pelo @apelido acima.</p>` : "")
      + env.map(z => `<p class="hint amenv">Pedido enviado para @${esc(apDe(z, outroDe(z)))} · <button type="button" class="linkbtn" data-can="${esc(z.id)}">cancelar</button></p>`).join("");
  };
  lista.addEventListener("click", async (e) => {
    const g = (k) => { const b = e.target.closest(`[data-${k}]`); return b ? amizades.find(z => z.id === b.dataset[k]) : null; };
    let z;
    if ((z = g("ace"))) { await aceitarAmizade(z); return; }
    if ((z = g("rec"))) { await desfazerAmizade(z, "Pedido recusado."); return; }
    if ((z = g("can"))) { await desfazerAmizade(z, "Pedido cancelado."); return; }
    if ((z = g("rm"))) { conf = null; await desfazerAmizade(z, "Amigo removido."); return; }
    if ((z = g("conf"))) { conf = z.id; pinta(); return; }
    if (e.target.closest("[data-nao]")) { conf = null; pinta(); return; }
    const v = e.target.closest("[data-vis]"); if (v) openVisit(v.dataset.vis, v.dataset.ap);
  });
  ouvintesSocial.add(pinta); pinta();
}
// ---------- salas privadas ----------
const ehPublica = (k) => FORUM_SALAS.some(x => x.k === k);
const salaPriv = (k) => minhasSalas.find(x => x.id === k);
const colMsgs = (k) => ehPublica(k) ? collection(db, "forum", k, "msgs") : collection(db, "salas", k, "msgs");
const todasSalas = () => [...FORUM_SALAS, ...minhasSalas.map(x => ({ k: x.id, n: x.nome, d: `${(x.membros || []).length} ${(x.membros || []).length === 1 ? "pessoa" : "pessoas"}`, priv: true }))];
const SALA_MAX = 15, SALAS_MAX = 3;
function escolherAmigos(titulo, jaNaSala, vagas, botao, aoEscolher, comNome) {
  const lista = amigos().map(z => ({ uid: outroDe(z), ap: apDe(z, outroDe(z)) })).filter(x => !jaNaSala.includes(x.uid));
  const sel = new Set();
  abrirFolha(`<form id="esF" autocomplete="off"><div class="mhead"><h2 class="fh">${titulo}</h2><button type="button" class="icon-btn" data-fx>✕</button></div><div class="mbody">
    ${comNome ? `<label class="ecol"><span class="elbl">Nome da sala</span><input class="einp" name="nome" maxlength="40" placeholder="Ex.: Caçadores de Sábado"></label>` : ""}
    <div class="ecol"><span class="elbl" id="esCnt"></span><div class="eslista">${lista.length ? lista.map(x => `<button type="button" class="eschk" data-u="${esc(x.uid)}"><span class="bx"></span>${avatarHTML(null, x.ap, "amav")}<b>@${esc(x.ap)}</b></button>`).join("") : `<p class="hint">${amigos().length ? "Todos os seus amigos já estão nesta sala." : "Você ainda não tem amigos. Adicione em Meu perfil › Amigos."}</p>`}</div></div>
    ${comNome ? `<p class="hint">Você está em ${minhasSalas.length} de ${SALAS_MAX} salas.</p>` : ""}</div>
    <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-fx>Cancelar</button><button type="submit" class="btn primary">${botao}</button></div></form>`, (f) => {
    const cnt = f.querySelector("#esCnt");
    const conta = () => { cnt.textContent = `Convidar amigos · ${SALA_MAX - vagas + sel.size} de ${SALA_MAX} pessoas`; };
    conta();
    f.querySelectorAll("[data-u]").forEach(b => b.onclick = () => {
      const u = b.dataset.u;
      if (sel.has(u)) sel.delete(u); else { if (sel.size >= vagas) { toast(`A sala pode ter no máximo ${SALA_MAX} pessoas.`); return; } sel.add(u); }
      b.classList.toggle("on", sel.has(u)); b.querySelector(".bx").textContent = sel.has(u) ? "✓" : ""; conta();
    });
    f.querySelector("#esF").addEventListener("submit", async (e) => {
      e.preventDefault();
      const nome = comNome ? String(f.querySelector("[name=nome]").value || "").trim().replace(/\s+/g, " ") : "";
      if (comNome && nome.length < 2) { toast("Dê um nome para a sala."); return; }
      if (comNome && moderar(nome).erro) { toast("Esse nome não é permitido. Escolha outro."); return; }
      const escolhidos = lista.filter(x => sel.has(x.uid));
      if (!comNome && !escolhidos.length) { toast("Escolha pelo menos um amigo."); return; }
      const sb = f.querySelector("[type=submit]"); sb.disabled = true;
      const ok = await aoEscolher(escolhidos, nome); sb.disabled = false;
      if (ok) fecharFolha();
    });
  });
}
function criarSala() {
  if (!myProfile || !myProfile.apelido) { toast("Crie seu apelido em Meu perfil primeiro.", 3500); return; }
  if (minhasSalas.length >= SALAS_MAX) { toast(`Você já está em ${SALAS_MAX} salas. Saia de uma para criar outra.`, 4000); return; }
  escolherAmigos("Criar sala", [], SALA_MAX - 1, "Criar e convidar", async (esc2, nome) => {
    const me = currentUser.uid, apelidos = { [me]: myProfile.apelido };
    esc2.forEach(x => { apelidos[x.uid] = x.ap; });
    try {
      const r = await addDoc(collection(db, "salas"), { nome, dono: me, membros: [me], convidados: esc2.map(x => x.uid), apelidos, criadaEm: Date.now() });
      forumEstado.sala = r.id; toast(esc2.length ? "Sala criada. Os convites foram enviados." : "Sala criada."); return true;
    } catch (e) { toast("Não foi possível criar agora. Verifique a internet."); return false; }
  }, true);
}
function convidarParaSala(s) {
  const ja = [...(s.membros || []), ...(s.convidados || [])], vagas = SALA_MAX - ja.length;
  if (vagas <= 0) { toast(`A sala já tem ${SALA_MAX} pessoas (contando os convites).`); return; }
  escolherAmigos("Convidar amigos", ja, vagas, "Convidar", async (esc2) => {
    const up = { convidados: arrayUnion(...esc2.map(x => x.uid)) };
    esc2.forEach(x => { up[`apelidos.${x.uid}`] = x.ap; });
    try { await updateDoc(doc(db, "salas", s.id), up); toast("Convites enviados."); return true; }
    catch (e) { toast("Não foi possível convidar agora."); return false; }
  });
}
function renomearSala(s) {
  abrirFolha(`<form id="rnF" autocomplete="off"><div class="mhead"><h2 class="fh">Renomear sala</h2><button type="button" class="icon-btn" data-fx>✕</button></div>
    <div class="mbody"><label class="ecol"><span class="elbl">Nome da sala</span><input class="einp" name="nome" maxlength="40" value="${esc(s.nome)}"></label></div>
    <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-fx>Cancelar</button><button type="submit" class="btn primary">Salvar</button></div></form>`, (f) => {
    f.querySelector("#rnF").addEventListener("submit", async (e) => {
      e.preventDefault();
      const nome = String(f.querySelector("[name=nome]").value || "").trim().replace(/\s+/g, " ");
      if (nome.length < 2) { toast("Dê um nome para a sala."); return; }
      if (moderar(nome).erro) { toast("Esse nome não é permitido. Escolha outro."); return; }
      try { await updateDoc(doc(db, "salas", s.id), { nome }); fecharFolha(); toast("Sala renomeada."); } catch (x) { toast("Não foi possível agora."); }
    });
  });
}
async function sairDaSala(s) {
  const me = currentUser.uid, resto = (s.membros || []).filter(u => u !== me);
  try {
    if (s.dono !== me) await updateDoc(doc(db, "salas", s.id), { membros: arrayRemove(me) });
    else if (resto.length) await updateDoc(doc(db, "salas", s.id), { membros: resto, dono: resto[0] });
    else { await apagarSala(s, true); return; }
    toast("Você saiu da sala.");
  } catch (e) { toast("Não foi possível sair agora."); }
}
async function apagarSala(s, quieto) {
  try {
    const sn = await getDocs(collection(db, "salas", s.id, "msgs"));
    for (let i = 0; i < sn.docs.length; i += 400) { const b = writeBatch(db); sn.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
    await deleteDoc(doc(db, "salas", s.id));
    toast(quieto ? "Você saiu e a sala foi apagada." : "Sala apagada.");
  } catch (e) { toast("Não foi possível apagar agora."); }
}
async function responderConvite(s, entrar) {
  const me = currentUser.uid;
  if (entrar && minhasSalas.length >= SALAS_MAX) { toast(`Você já está em ${SALAS_MAX} salas. Saia de uma para entrar nesta.`, 4500); return; }
  if (entrar && (s.membros || []).length >= SALA_MAX) { toast("Essa sala já está cheia."); return; }
  try {
    if (entrar) { await updateDoc(doc(db, "salas", s.id), { membros: arrayUnion(me), convidados: arrayRemove(me), [`apelidos.${me}`]: (myProfile && myProfile.apelido) || "?" }); toast(`Você entrou na sala ${s.nome}.`); }
    else { await updateDoc(doc(db, "salas", s.id), { convidados: arrayRemove(me) }); toast("Convite recusado."); }
  } catch (e) { toast("Não foi possível agora. Verifique a internet."); }
}
const REGRAS_KEY = () => "estante-regras-ok-" + (currentUser ? currentUser.uid : "");
let regrasOk = null;
async function regrasAceitas() {
  if (regrasOk) return true;
  try { if (localStorage.getItem(REGRAS_KEY()) === "1") return (regrasOk = true); } catch (e) {}
  try { const d = await getDoc(doc(db, "users", currentUser.uid, "config", "regras")); if (d.exists() && (d.data() || {}).aceito) { try { localStorage.setItem(REGRAS_KEY(), "1"); } catch (e) {} return (regrasOk = true); } } catch (e) {}
  return false;
}
function pedirRegras(box, depois) {   // primeira entrada no fórum: lê e concorda com as regras
  box.innerHTML = `<div class="faceite"><h3>Regras da comunidade</h3><p class="fhint">Antes de entrar no fórum, leia as regras. Elas valem para todas as salas.</p>${REGRAS_HTML}<button type="button" class="btn primary" id="fAceito">Li e concordo</button></div>`;
  box.querySelector("#fAceito").onclick = () => {
    regrasOk = true; try { localStorage.setItem(REGRAS_KEY(), "1"); } catch (e) {}
    setDoc(doc(db, "users", currentUser.uid, "config", "regras"), { aceito: true }).catch(() => {});
    depois();
  };
}
// sininho de cada sala: as públicas começam desligadas
const SINOS_KEY = () => "estante-forum-sinos-" + (currentUser ? currentUser.uid : "");
// ---------- proteção contra spoiler ----------
// Chave por sala, guardada na conta (config/spoiler { off: { sala: true } }); começa ligada em todas.
let spoOff = {};
const protecaoLigada = (k) => !spoOff[k];
function trocarProtecao(k) {
  const liga = !protecaoLigada(k); spoOff = { ...spoOff };
  if (liga) delete spoOff[k]; else spoOff[k] = true;
  if (currentUser) setDoc(doc(db, "users", currentUser.uid, "config", "spoiler"), { off: spoOff }).catch(() => {});
  return liga;
}
// o meu capítulo na obra do spoiler (null = não tenho essa obra na estante)
function meuCapDe(o) {
  if (!o) return null;
  const t = norm(o.t || ""), it = [...items.values()].find(x => (o.c && x.catId === o.c) || (t && norm(x.title) === t));
  return it ? Number(it.chapter) || 0 : null;
}
function spoilerHTML(m, sala, txt) {
  const gif = m.gif ? `<img class="fgif" src="${esc(m.gif)}" alt="GIF" loading="lazy" referrerpolicy="no-referrer">` : "";
  if (!m.spoiler) return (m.texto ? `<div class="fbal">${txt}</div>` : "") + (gif ? `<div class="fbal">${gif}</div>` : "");
  const so = m.spoObra && m.spoObra.t ? m.spoObra : null, corpo = (m.texto ? `<div>${txt}</div>` : "") + gif;
  const rot = so ? `Spoiler de ${esc(so.t)} até o cap. ${fmtCap(so.cap)}` : "Spoiler";
  if (!protecaoLigada(sala)) return `<div class="fbal"><span class="flib off">${rot}</span>${corpo}</div>`;
  if (so) {
    const mc = meuCapDe(so);
    if (mc != null && mc >= so.cap) return `<div class="fbal"><span class="flib"><i></i>${rot} · você já leu</span>${corpo}</div>`;
    return `<div class="fbal"><span class="fspo fspo2"><b>Spoiler de ${esc(so.t)} · cap. ${fmtCap(so.cap)}</b><small>${mc != null ? `Você está no ${fmtCap(mc)}. Toque para ver.` : "Você não lê essa obra. Toque para ver."}</small><span class="t">${corpo}</span></span></div>`;
  }
  return `<div class="fbal"><span class="fspo fspo2"><b>Spoiler</b><small>Toque para ver.</small><span class="t">${corpo}</span></span></div>`;
}
const sinoLigado = (k) => { const v = lerJSON(SINOS_KEY(), {}); return k in v ? !!v[k] : !ehPublica(k); };   // privadas começam ligadas
function trocarSino(k) { const v = lerJSON(SINOS_KEY(), {}); v[k] = !sinoLigado(k); salvarJSON(SINOS_KEY(), v); return v[k]; }
let forumNovas = {}, forumConferido = 0;
async function conferirSalas(forcar) {   // conta mensagens novas das salas com o sininho ligado
  if (!currentUser || forumDnd || !navigator.onLine || (!forcar && Date.now() - forumConferido < 4 * 60e3)) return;
  forumConferido = Date.now();
  const visto = vistoLer(), novo = {};
  for (const x of todasSalas()) {
    if (!sinoLigado(x.k)) continue;
    try {
      const sn = await getDocs(query(colMsgs(x.k), orderBy("criadoEm", "desc"), limit(20)));
      const ms = sn.docs.map(d => d.data()).filter(m => (m.criadoEm || 0) > (visto[x.k] || 0) && m.uid !== currentUser.uid && !m.apagada);
      if (ms.length) novo[x.k] = { n: ms.length, desde: visto[x.k] || 0, ultimo: ms[0].criadoEm || Date.now() };
    } catch (e) {}
  }
  forumNovas = novo; updateBell();
}
setInterval(() => { if (document.visibilityState === "visible") conferirSalas(); }, 60e3);
const ICO_SINO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;
function montarForum(root) {
  const box = root.querySelector("#forum"), me = currentUser.uid;
  const msgs = { geral: [], rec: [], spo: [] }, unsubs = [], subs = new Map();
  let membrosAberto = false, confirma = "";
  let silAte = 0, espera = 0, esperaT = null, resp = null, spoiler = false, gifAberto = false, rascunho = "", spoSel = null, spoCap = "";
  if (!forumEstado.sala && forumPC()) forumEstado.sala = "geral";
  const naoLidas = (k) => { const v = vistoLer()[k] || 0; return (msgs[k] || []).filter(m => (m.criadoEm || 0) > v && m.uid !== me).length; };
  const salaBtn = (x) => {
      const l = msgs[x.k] || [], u = l[l.length - 1], n = forumEstado.sala === x.k ? 0 : naoLidas(x.k);
      return `<button type="button" class="fsala ${forumEstado.sala === x.k ? "on" : ""}" data-sala="${esc(x.k)}"><b>${esc(x.n)}${x.priv ? `<span class="fpriv">Privada</span>` : ""}${sinoLigado(x.k) ? `<span class="fsinomini">${ICO_SINO}</span>` : ""}${n ? `<span class="fnlid">${n > 99 ? "99+" : n}</span>` : ""}</b><small>${esc(x.d)}</small>${!forumPC() && u ? `<span class="fult">@${esc(u.apelido)}: ${u.apagada ? "mensagem apagada" : u.spoiler ? "Spoiler" : u.gif && !u.texto ? "GIF" : esc(u.texto)}</span>` : ""}</button>`; };
  const salasHTML = () => `<div class="fsalas"><div class="fsalash">Salas</div>${FORUM_SALAS.map(salaBtn).join("")}
    <div class="fsalash fminhas">Minhas salas <small>${minhasSalas.length} de ${SALAS_MAX}</small></div>${todasSalas().filter(x => x.priv).map(salaBtn).join("")}
    ${minhasSalas.length < SALAS_MAX ? `<button type="button" class="btn primary fcriar" data-c="criar">+ Criar sala</button>` : ""}
    <div class="fsalasfoot"><label class="fsw"><input type="checkbox" id="fDnd" ${forumDnd ? "checked" : ""}><span class="fsl"></span><span>Não perturbe<small>Sem avisos do fórum no sino</small></span></label><button type="button" class="fregras" id="fRegras">Regras da comunidade</button></div></div>`;
  const msgHTML = (m) => {
    if (m.apagada) return `<div class="fmsg apagada"><span class="fav" style="background:#bbb"></span><div class="fmc"><div class="fbal">Mensagem apagada pelo administrador.</div></div></div>`;
    const ap = myProfile && myProfile.apelido ? myProfile.apelido.toLowerCase() : "";
    const praMim = (ap && (m.texto || "").toLowerCase().includes("@" + ap)) || (m.resp && m.resp.uid === me);
    const txt = esc(m.texto || "").replace(RE_MENCAO, '<span class="fmen">@$1</span>');
    return `<div class="fmsg ${praMim ? "pramim" : ""}" data-id="${esc(m.id)}"><span class="fav" data-fav="${esc(m.uid)}" style="background:${corDe(m.uid)}">${fotoCache[m.uid] ? `<img src="${esc(fotoCache[m.uid])}" alt="">` : esc((m.apelido || "?").slice(0, 1).toUpperCase())}</span><div class="fmc">
      <div class="fmt"><b>@${esc(m.apelido)}</b><time>${horaDe(m.criadoEm)}</time></div>
      ${m.resp ? `<div class="fcit">Respondendo @${esc(m.resp.apelido)}: ${esc(m.resp.trecho || "")}</div>` : ""}
      ${spoilerHTML(m, forumEstado.sala, txt)}
      </div><div class="facoes"><button type="button" data-a="resp">Responder</button>${m.uid !== me ? `<button type="button" data-a="den">Denunciar</button>` : ""}</div></div>`;
  };
  const listaHTML = () => {
    const l = msgs[forumEstado.sala] || []; let dia = "", out = "";
    for (const m of l) { const d = diaDe(m.criadoEm); if (d !== dia) { dia = d; out += `<div class="fdia">${d}</div>`; } out += msgHTML(m); }
    return out || `<p class="fvazio">Nenhuma mensagem ainda. Comece a conversa!</p>`;
  };
  const podeEscrever = () => !!(myProfile && myProfile.apelido);
  const compHTML = () => {
    if (!podeEscrever()) return `<div class="fcomp"><p class="fhint">Para escrever no fórum, crie seu apelido em Meu perfil.</p></div>`;
    if (silAte > Date.now()) return `<div class="fcomp"><p class="fhint">Você está silenciado no fórum até ${diaDe(silAte) === "Hoje" ? "" : diaDe(silAte) + " às "}${horaDe(silAte)}.</p></div>`;
    const temGif = temBuscaGif(), spo = forumEstado.sala === "spo";
    const meus = [...items.values()].filter(x => x.title).sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0)).slice(0, 300);
    if (spoSel == null) { spoSel = meus[0] ? meus[0].id : ""; spoCap = meus[0] ? fmtCap(meus[0].chapter || 0) : ""; }
    if (spoSel && !items.get(spoSel)) { spoSel = ""; spoCap = ""; }
    const spoBox = `<div class="fspobox ${spo || spoiler ? "on" : ""}"><div class="l">De qual mangá é o spoiler?<small>Quem já passou do capítulo vê direto. Quem está atrás vê coberto.</small></div>
      <div class="frow2"><select id="fSpoObra"><option value="">Outro / sem mangá</option>${meus.map(x => `<option value="${esc(x.id)}" ${x.id === spoSel ? "selected" : ""}>${esc(x.title.slice(0, 60))}</option>`).join("")}</select>
      <span class="ate ${spoSel ? "" : "hidden"}">até o cap.</span><input id="fSpoCap" class="${spoSel ? "" : "hidden"}" inputmode="decimal" maxlength="8" value="${esc(spoCap)}"></div></div>`;
    return `<div class="fcomp">${spoBox}
      ${resp ? `<div class="fresp"><span>Respondendo @${esc(resp.apelido)}</span><button type="button" data-c="cancresp">✕</button></div>` : ""}
      ${gifAberto ? `<div class="fgifbox"><div class="fgifbusca"><input id="fGifQ" placeholder="Buscar GIF (ex.: one piece)" autocomplete="off"><button type="button" class="fbt" data-c="gifbusca">Buscar</button><button type="button" class="fbt" data-c="gif">Fechar</button></div><div class="fgifs" id="fGifs"><p class="fhint">Busque um GIF para enviar.</p></div><p class="fcred">GIFs: Powered by GIPHY · KLIPY</p></div>` : ""}
      <div class="flinha"><textarea id="fTxt" maxlength="500" rows="1" placeholder="${forumPC() ? "Escreva uma mensagem…  (@ para mencionar)" : "Escreva uma mensagem…"}">${esc(rascunho)}</textarea>
        <span class="fextra">${temGif ? `<button type="button" class="fbt ${gifAberto ? "on" : ""}" data-c="gif">GIF</button>` : ""}${spo ? "" : `<button type="button" class="fbt ${spoiler ? "on" : ""}" data-c="spo">Spoiler</button>`}</span>
        <button type="button" class="fbt env" data-c="env" ${espera ? "disabled" : ""}>${espera ? `Aguarde ${espera}s` : "Enviar"}</button></div>
      <div class="finfo"><span class="fst"></span><span class="fextra2">${temGif ? `<button type="button" class="fbt ${gifAberto ? "on" : ""}" data-c="gif">GIF</button>` : ""}${spo ? "" : `<button type="button" class="fbt ${spoiler ? "on" : ""}" data-c="spo">Spoiler</button>`}</span><span class="fcnt">${rascunho.length}/500</span></div></div>`;
  };
  const membrosHTML = (sp) => {
    const sou = sp.dono === me;
    const ms = (sp.membros || []).map(u => { const ap = (sp.apelidos || {})[u] || "?", adm = u === sp.dono;
      return `<div class="fmemb ${adm ? "adm" : ""}">${avatarHTML(null, ap, "amav")}<b>@${esc(ap)}</b>${adm ? `<small>administrador</small>` : ""}${sou && !adm ? (confirma === "rm:" + u ? `<button type="button" class="fmb amdel" data-c="rmsim" data-u="${esc(u)}">Remover</button>` : `<button type="button" class="fmb" data-c="rm" data-u="${esc(u)}" aria-label="Remover">✕</button>`) : ""}</div>`; }).join("");
    const conv = (sp.convidados || []).length ? `<p class="fhint" style="padding:4px 14px 0">Convidados aguardando: ${(sp.convidados || []).map(u => "@" + esc((sp.apelidos || {})[u] || "?")).join(", ")}</p>` : "";
    return `<div class="fmembros">${ms}${conv}<div class="fmacoes">
      ${sou ? `<button type="button" data-c="convidar">+ Convidar amigos</button><button type="button" data-c="renomear">Renomear sala</button>` : ""}
      <button type="button" class="red" data-c="sair">${confirma === "sair" ? (sou && (sp.membros || []).length > 1 ? "Sair mesmo? A sala passa para @" + esc((sp.apelidos || {})[(sp.membros || []).find(u => u !== me)] || "?") : "Sair mesmo?") : "Sair da sala"}</button>
      ${sou ? `<button type="button" class="red" data-c="apagar">${confirma === "apagar" ? "Apagar a sala e as mensagens?" : "Apagar sala"}</button>` : ""}</div></div>`;
  };
  const convHTML = () => {
    const k = forumEstado.sala, sp = salaPriv(k);
    const sino = `<button type="button" class="fsino ${sinoLigado(k) ? "on" : ""}" data-c="sino" title="Avisar no sino">${ICO_SINO}${sinoLigado(k) ? "Avisos ligados" : "Avisos desligados"}</button>`;
    const nMemb = sp ? (sp.membros || []).length : 0;
    const prot = `<button type="button" class="fsino ${protecaoLigada(k) ? "on" : ""}" data-c="prot">Proteção contra spoiler ${protecaoLigada(k) ? "ligada" : "desligada"}</button>`;
    // topo da sala em duas linhas, igual no PC e no celular: nome (e aviso) em cima, botões embaixo
    const volta = forumPC() ? "" : `<button type="button" class="fvoltar" data-c="voltar">‹ Salas</button>`;
    const head = !sp
      ? `<div class="fconvh fconvh2">${forumPC() ? `<div class="l1"><b>${esc(nomeSala(k))}</b><small>Mensagens somem 7 dias depois</small></div>`
          : `<div class="l1">${volta}<small>Mensagens somem 7 dias depois</small></div><b>${esc(nomeSala(k))}</b>`}<div class="l2">${sino}${prot}</div></div>`
      : `<div class="fconvh fconvh2">${forumPC() ? `<div class="l1"><b>${esc(sp.nome)}</b></div>` : `<div class="l1">${volta}</div><b>${esc(sp.nome)}</b>`}
          <div class="l2">${sino}${prot}${forumPC() ? `<button type="button" class="fsino ${membrosAberto ? "on" : ""}" data-c="membros">Membros · ${nMemb}</button>` : ""}</div>
          ${forumPC() ? "" : `<button type="button" class="fmembn" data-c="membros">${nMemb} ${nMemb === 1 ? "membro" : "membros"} ${membrosAberto ? "▴" : "▾"}</button>`}</div>`;
    return `<div class="fconv">${head}${sp && membrosAberto ? membrosHTML(sp) : ""}
    <div class="fmsgs">${listaHTML()}</div>${compHTML()}</div>`; };
  const pintaLista = () => {
    const ms = box.querySelector(".fmsgs"); if (!ms) return;
    const noFim = ms.scrollHeight - ms.scrollTop - ms.clientHeight < 80;
    ms.innerHTML = listaHTML(); carregaFotos(ms);
    grudaNoFim(ms, noFim);
  };
  const desenha = () => {
    const tabs = root.querySelector(".ctabs"), conversa = !!forumEstado.sala;
    root.querySelector(".mbody").classList.toggle("fconversa", conversa && !forumPC());
    if (tabs) tabs.style.display = conversa && !forumPC() ? "none" : "";
    box.innerHTML = forumPC() ? salasHTML() + (conversa ? convHTML() : "") : (conversa ? convHTML() : salasHTML());
    const ms = box.querySelector(".fmsgs"); if (ms) { carregaFotos(ms); grudaNoFim(ms, true); }
    const ta = box.querySelector("#fTxt");
    if (ta) {
      ta.addEventListener("input", () => { rascunho = ta.value; box.querySelectorAll(".fcnt").forEach(c => c.textContent = ta.value.length + "/500"); const st = box.querySelector(".fst"); if (st) { st.textContent = ""; st.className = "fst"; } });
      ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && forumPC()) { e.preventDefault(); enviar(); } });
    }
    const gq = box.querySelector("#fGifQ"); if (gq) gq.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscarGif(); } });
    const dnd = box.querySelector("#fDnd"); if (dnd) dnd.onchange = () => { setDoc(doc(db, "users", me, "config", "forum"), { dnd: dnd.checked }).catch(() => {}); forumDnd = dnd.checked; updateBell(); toast(dnd.checked ? "Não perturbe ligado: o fórum não avisa no sino." : "Avisos do fórum ligados."); };
    const rg = box.querySelector("#fRegras"); if (rg) rg.onclick = abrirRegras;
    if (forumEstado.sala) { vistoMarcar(forumEstado.sala); if (forumNovas[forumEstado.sala]) { delete forumNovas[forumEstado.sala]; updateBell(); } }
  };
  // fica no fim da conversa, inclusive quando os GIFs terminam de carregar
  function grudaNoFim(ms, agora) {
    let grudado = agora;
    if (agora) ms.scrollTop = ms.scrollHeight;
    ms.onscroll = () => { grudado = ms.scrollHeight - ms.scrollTop - ms.clientHeight < 80; };
    ms.querySelectorAll("img").forEach(i => i.addEventListener("load", () => { if (grudado) ms.scrollTop = ms.scrollHeight; }, { once: true }));
  }
  function carregaFotos(el) {
    el.querySelectorAll("[data-fav]").forEach(a => {
      const uid = a.dataset.fav; if (fotoCache[uid] !== undefined) return;
      fotoCache[uid] = "";
      getDoc(doc(db, "perfis", uid)).then(d => { const f = d.exists() ? safeFoto((d.data() || {}).foto) : ""; fotoCache[uid] = f; if (f) box.querySelectorAll(`[data-fav="${uid}"]`).forEach(x => { x.innerHTML = `<img src="${esc(f)}" alt="">`; }); }).catch(() => {});
    });
  }
  const msgDe = (id) => (msgs[forumEstado.sala] || []).find(m => m.id === id);
  async function buscarGif() {
    const q = box.querySelector("#fGifQ"), res = box.querySelector("#fGifs"); if (!q || !res) return;
    const t = q.value.trim(); if (!t) { q.focus(); return; }
    res.innerHTML = `<p class="fhint">Buscando…</p>`;
    try {
      const l = (await buscaGifs(t)).slice(0, 24);
      res.innerHTML = l.length ? l.map(g => `<button type="button" class="fgifopt" data-gifu="${esc(g.thumb || g.url)}"><img src="${esc(g.thumb || g.url)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join("") : `<p class="fhint">Nenhum GIF encontrado.</p>`;
    } catch (e) { res.innerHTML = `<p class="fhint">Não consegui buscar agora.</p>`; }
  }
  const comeca5s = () => {
    espera = 5; clearInterval(esperaT);
    esperaT = setInterval(() => { espera--; const b = box.querySelector('[data-c="env"]'); if (b) { b.disabled = espera > 0; b.textContent = espera > 0 ? `Aguarde ${espera}s` : "Enviar"; } if (espera <= 0) clearInterval(esperaT); }, 1000);
  };
  async function enviar(gif) {
    if (espera || !podeEscrever()) return;
    const ta = box.querySelector("#fTxt"), st = box.querySelector(".fst");
    const bruto = (ta ? ta.value : "").trim().slice(0, 500);
    if (!bruto && !gif) return;
    const r = bruto ? moderar(bruto) : { texto: "", mudou: false };
    if (r.erro) { if (st) { st.className = "fst ferro"; st.textContent = r.erro; } return; }
    const sala = forumEstado.sala;
    const m = { uid: me, apelido: myProfile.apelido, texto: r.texto, spoiler: sala === "spo" || spoiler, criadoEm: Date.now(), ts: serverTimestamp() };
    if (gif) m.gif = String(gif).slice(0, 600);
    if (m.spoiler && spoSel && items.get(spoSel)) {
      const it = items.get(spoSel), cap = parseCap(spoCap);
      m.spoObra = { t: String(it.title).slice(0, 120), cap: Math.min(99999, Math.max(0, Number(cap) || 0)) };
      if (it.catId) m.spoObra.c = String(it.catId).slice(0, 120);
    }
    if (resp) m.resp = { uid: resp.uid, apelido: String(resp.apelido || "").slice(0, 30), trecho: String(resp.trecho || "").slice(0, 120) };
    const b = writeBatch(db);
    b.set(doc(colMsgs(sala)), m);
    b.set(doc(db, "forumUsers", me), { ultima: serverTimestamp() }, { merge: true });
    comeca5s();
    const alvoResp = resp; rascunho = ""; resp = null; spoiler = false; gifAberto = false; spoSel = null; desenha();
    try { await b.commit(); }
    catch (e) {
      toast(e && e.code === "permission-denied" ? "Não foi possível enviar. Espere alguns segundos (ou você pode estar silenciado)." : "Não foi possível enviar. Verifique a internet.", 4500);
      rascunho = bruto; desenha(); return;
    }
    if (r.mudou) toast("Algumas palavras foram suavizadas com asteriscos.", 3200);
    // avisa no sino quem foi mencionado ou respondido
    const trecho = (r.texto || (gif ? "GIF" : "")).slice(0, 120), avisados = new Set([me]);
    const avisa = (uid, tipo) => { if (!uid || avisados.has(uid)) return; avisados.add(uid); addDoc(collection(db, "users", uid, "avisos"), { tipo, de: me, apelido: myProfile.apelido, sala, trecho: m.spoiler ? "Spoiler" : trecho, em: Date.now() }).catch(() => {}); };
    if (alvoResp) avisa(alvoResp.uid, "resposta");
    for (const [, ap] of (r.texto || "").matchAll(RE_MENCAO)) {
      try { const d = await getDoc(doc(db, "apelidos", ap.toLowerCase())); if (d.exists()) avisa((d.data() || {}).uid, "mencao"); } catch (e) {}
    }
  }
  // "de qual mangá é o spoiler?": ao trocar o mangá, o capítulo vira o seu capítulo atual nele
  box.addEventListener("change", (e) => {
    if (e.target.id !== "fSpoObra") return;
    spoSel = e.target.value; const it = items.get(spoSel); spoCap = it ? fmtCap(it.chapter || 0) : "";
    const cap = box.querySelector("#fSpoCap"), ate = box.querySelector(".fspobox .ate");
    if (cap) { cap.value = spoCap; cap.classList.toggle("hidden", !spoSel); } if (ate) ate.classList.toggle("hidden", !spoSel);
  });
  box.addEventListener("input", (e) => { if (e.target.id === "fSpoCap") spoCap = e.target.value; });
  box.addEventListener("click", (e) => {
    const sp = e.target.closest(".fspo"); if (sp && !sp.classList.contains("ver")) { sp.classList.add("ver"); return; }
    const s = e.target.closest("[data-sala]"); if (s) { forumEstado.sala = s.dataset.sala; resp = null; rascunho = ""; gifAberto = false; membrosAberto = false; confirma = ""; desenha(); return; }
    const a = e.target.closest("[data-a]");
    if (a) {
      const m = msgDe(a.closest("[data-id]").dataset.id); if (!m) return;
      if (a.dataset.a === "resp") { resp = { uid: m.uid, apelido: m.apelido, trecho: m.spoiler ? "Spoiler" : (m.texto || "GIF") }; desenha(); const ta = box.querySelector("#fTxt"); if (ta) ta.focus(); }
      if (a.dataset.a === "den") abrirDenunciaForum(m, forumEstado.sala);
      return;
    }
    const g = e.target.closest("[data-gifu]");
    if (g) {
      if (g.disabled) return; g.disabled = true; g.classList.add("conf");
      verificarImagem(g.dataset.gifu).then(r => {
        g.disabled = false; g.classList.remove("conf");
        if (r === "adulto") { toast("Esse GIF parece impróprio e não pode ser enviado.", 4000); g.remove(); return; }
        enviar(g.dataset.gifu);
      });
      return;
    }
    const c = e.target.closest("[data-c]");
    if (c) {
      const k = c.dataset.c;
      const sp = salaPriv(forumEstado.sala);
      if (k === "voltar") { forumEstado.sala = null; membrosAberto = false; confirma = ""; desenha(); }
      else if (k === "criar") criarSala();
      else if (k === "membros") { membrosAberto = !membrosAberto; confirma = ""; desenha(); }
      else if (sp && k === "convidar") convidarParaSala(sp);
      else if (sp && k === "renomear") renomearSala(sp);
      else if (sp && k === "rm") { confirma = "rm:" + c.dataset.u; desenha(); }
      else if (sp && k === "rmsim") { confirma = ""; updateDoc(doc(db, "salas", sp.id), { membros: arrayRemove(c.dataset.u) }).then(() => toast("Membro removido.")).catch(() => toast("Não foi possível agora.")); }
      else if (sp && k === "sair") { if (confirma !== "sair") { confirma = "sair"; desenha(); } else { confirma = ""; membrosAberto = false; forumEstado.sala = forumPC() ? "geral" : null; sairDaSala(sp); } }
      else if (sp && k === "apagar") { if (confirma !== "apagar") { confirma = "apagar"; desenha(); } else { confirma = ""; membrosAberto = false; forumEstado.sala = forumPC() ? "geral" : null; apagarSala(sp); } }
      else if (k === "sino") { const on = trocarSino(forumEstado.sala); toast(on ? `Avisos ligados: o sino avisa as mensagens novas da ${nomeSala(forumEstado.sala)}.` : "Avisos desta sala desligados.", 3200); desenha(); }
      else if (k === "prot") { const on = trocarProtecao(forumEstado.sala); toast(on ? "Proteção contra spoiler ligada nesta sala." : "Proteção contra spoiler desligada: nesta sala você vê tudo aberto.", 3200); desenha(); }
      else if (k === "cancresp") { resp = null; desenha(); }
      else if (k === "spo") { spoiler = !spoiler; box.querySelectorAll('[data-c="spo"]').forEach(x => x.classList.toggle("on", spoiler)); const sb = box.querySelector(".fspobox"); if (sb) sb.classList.toggle("on", spoiler); }
      else if (k === "gif") { gifAberto = !gifAberto; desenha(); const q = box.querySelector("#fGifQ"); if (q) q.focus(); }
      else if (k === "gifbusca") buscarGif();
      else if (k === "env") enviar();
      return;
    }
    const msg = e.target.closest(".fmsg[data-id]");
    if (msg) { box.querySelectorAll(".fmsg.aberta").forEach(x => x !== msg && x.classList.remove("aberta")); msg.classList.toggle("aberta"); }
  });
  // mensagens em tempo real (as 100 mais novas de cada sala, só dos últimos 7 dias)
  const assinar = (x) => {
    if (subs.has(x.k)) return;
    msgs[x.k] = msgs[x.k] || [];
    subs.set(x.k, onSnapshot(query(colMsgs(x.k), orderBy("criadoEm", "desc"), limit(100)), (snap) => {
      const limite = Date.now() - 7 * 864e5;
      msgs[x.k] = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(m => (m.criadoEm || 0) > limite).sort((a, b) => (a.criadoEm || 0) - (b.criadoEm || 0));
      if (!box.isConnected) return;
      if (forumEstado.sala === x.k && box.querySelector(".fmsgs")) { pintaLista(); vistoMarcar(x.k); }
      if (!forumEstado.sala || forumPC()) { const ss = box.querySelector(".fsalas"); if (ss) { const novo = document.createElement("div"); novo.innerHTML = salasHTML(); ss.replaceWith(novo.firstElementChild); const dnd = box.querySelector("#fDnd"); if (dnd) dnd.onchange = () => { setDoc(doc(db, "users", me, "config", "forum"), { dnd: dnd.checked }).catch(() => {}); forumDnd = dnd.checked; updateBell(); }; const rg = box.querySelector("#fRegras"); if (rg) rg.onclick = abrirRegras; } }
    }, () => { if (box.isConnected && forumEstado.sala === x.k) { const ms = box.querySelector(".fmsgs"); if (ms) ms.innerHTML = `<p class="fvazio">Não consegui carregar as mensagens agora.</p>`; } }));
  };
  todasSalas().forEach(assinar);
  const aoMudarSalas = () => {
    if (!box.isConnected) { ouvintesSocial.delete(aoMudarSalas); return; }
    const ks = new Set(todasSalas().map(x => x.k));
    for (const [k, un] of subs) if (!ks.has(k)) { un(); subs.delete(k); delete msgs[k]; }
    todasSalas().forEach(assinar);
    if (forumEstado.sala && !ks.has(forumEstado.sala)) { forumEstado.sala = forumPC() ? "geral" : null; membrosAberto = false; }
    if (regrasOk) desenha();
  };
  ouvintesSocial.add(aoMudarSalas);
  getDoc(doc(db, "forumUsers", me)).then(d => { const t = d.exists() && (d.data() || {}).silenciadoAte; silAte = t && t.toMillis ? t.toMillis() : 0; if (silAte > Date.now() && box.isConnected) desenha(); }).catch(() => {});
  const aoMudarTela = () => { if (box.isConnected && regrasOk) desenha(); };
  const mq = matchMedia("(min-width:760px)"); mq.addEventListener("change", aoMudarTela);
  if (regrasOk) desenha();
  else { box.innerHTML = `<p class="fhint" style="padding:16px">Carregando…</p>`; regrasAceitas().then(ok => { if (!box.isConnected) return; if (ok) desenha(); else pedirRegras(box, desenha); }); }
  return () => { unsubs.forEach(u => u()); subs.forEach(u => u()); ouvintesSocial.delete(aoMudarSalas); clearInterval(esperaT); mq.removeEventListener("change", aoMudarTela); fecharFolha(); setTimeout(() => conferirSalas(true), 500); };
}
const MOTIVOS_FORUM = { ofensa: "Ofensa ou desrespeito", spoiler: "Spoiler sem aviso", improprio: "Conteúdo impróprio", spam: "Spam ou propaganda", outro: "Outro motivo" };
function abrirDenunciaForum(m, sala) {
  abrirFolha(`<form id="fdenF"><div class="mhead"><h2 class="fh">Denunciar mensagem</h2><button type="button" class="icon-btn" data-fx>✕</button></div>
    <div class="mbody"><p class="hint" style="margin-top:0">Mensagem de <b>@${esc(m.apelido)}</b> em ${esc(nomeSala(sala))}. A pessoa não fica sabendo quem denunciou.</p>
      <div class="menu-list">${Object.entries(MOTIVOS_FORUM).map(([k, v], i) => `<label class="chk"><input type="radio" name="m" value="${k}" ${i ? "" : "checked"}> <span>${v}</span></label>`).join("")}</div>
      <label class="f">Detalhes (opcional)<textarea name="t" maxlength="300" rows="2"></textarea></label>
      <div class="mfoot" style="padding:0;border:0"><span class="grow"></span><button type="button" class="btn ghost" data-fx>Cancelar</button><button type="submit" class="btn primary">Enviar denúncia</button></div></div></form>`, (f) => {
    f.querySelector("#fdenF").addEventListener("submit", async (e) => {
      e.preventDefault();
      const me = currentUser.uid, sb = e.target.querySelector("[type=submit]"); sb.disabled = true;
      const den = { de: me, apelidoDe: String((myProfile && myProfile.apelido) || "").slice(0, 30), alvo: m.uid, alvoApelido: String(m.apelido || "").slice(0, 30),
        mangaId: `f-${sala}-${m.id}`.slice(0, 100), titulo: ("Fórum · " + nomeSala(sala)).slice(0, 120), motivo: e.target.m.value, texto: e.target.t.value.trim().slice(0, 300),
        criadoEm: Date.now(), resolvido: false, tipo: "forum", sala, msgId: String(m.id).slice(0, 40), trecho: String(m.texto || (m.gif ? "[GIF] " + m.gif : "")).slice(0, 300) };
      try { await setDoc(doc(db, "denuncias", `${me}_${m.uid}_${den.mangaId}`), den); fecharFolha(); toast("Denúncia enviada. Obrigado por ajudar a manter a comunidade legal!", 4000); }
      catch (x) { sb.disabled = false; toast(x.code === "permission-denied" ? "Você já denunciou esta mensagem." : "Não foi possível enviar agora.", 4000); }
    });
  });
}

// ---------- Tutorial do primeiro acesso ----------

// ---------- marcos de mangás concluídos (1, 5, 10 … 50) ----------
// Cada marco aparece uma vez só, quando a pessoa conclui o mangá que leva a estante até ele.
// Fica salvo na conta (users/{uid}/config/marcos) e no aparelho; dá para rever depois.
const MARCOS_KEY = (uid) => "estante-marcos-" + uid;
let marcosVistos = {};
const plurM = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const nConcluidos = () => { let n = 0; for (const it of items.values()) if (stOf(it) === "concluido") n++; return n; };
function marcosSalvarLocal() { if (currentUser) try { localStorage.setItem(MARCOS_KEY(currentUser.uid), JSON.stringify(marcosVistos)); } catch (e) {} }
async function carregarMarcos(uid) {
  try { marcosVistos = JSON.parse(localStorage.getItem(MARCOS_KEY(uid)) || "{}") || {}; } catch (e) { marcosVistos = {}; }
  try {
    const d = await getDoc(doc(db, "users", uid, "config", "marcos"));
    const v = d.exists() ? (d.data() || {}).vistos || {} : {};
    let mudou = false;
    for (const [n, x] of Object.entries(v)) if (!marcosVistos[n]) { marcosVistos[n] = x; mudou = true; }
    if (mudou) marcosSalvarLocal();
  } catch (e) {}
}
function marcosGravar() {
  marcosSalvarLocal();
  if (currentUser) setDoc(doc(db, "users", currentUser.uid, "config", "marcos"), { vistos: marcosVistos }).catch(() => {});
}
function marcoDoItem(id) { const e = Object.entries(marcosVistos).filter(([, x]) => x && x.item === id).map(([n]) => Number(n)); return e.length ? Math.max(...e) : 0; }
function checarMarco(antes, id) {
  if (ui.visit) return;
  const depois = nConcluidos(); if (depois <= antes) return;
  const novos = MARCOS.filter(m => m.n > antes && m.n <= depois && !marcosVistos[m.n]);
  if (!novos.length) return;
  novos.forEach(m => { marcosVistos[m.n] = { em: Date.now(), item: id }; });
  marcosGravar();
  setTimeout(() => mostrarMarco(novos[novos.length - 1].n), 1300);   // depois do reflexo na capa; passou de vários de uma vez: mostra o maior
}
// Toda janela aberta por cima de outra (ou outra aba da mesma janela) guarda a anterior na pilha,
// para o voltar do celular, o Esc do PC e o "‹ Voltar" sempre voltarem uma etapa, e não para a estante.
function janela(fn) {
  const w = function (...args) {
    const chave = JSON.stringify(args.map(a => (a && typeof a === "object") ? null : a));
    const mesma = navAtual && navAtual.w === w && navAtual.chave === chave;   // a mesma janela se redesenhando
    if ($("#bd").classList.contains("open") && !navManter && navAtual && !mesma) { navPilha.push(navAtual); navManter = true; }
    else if (mesma && !navManter) navManter = true;
    const re = () => w(...args); re.w = w; re.chave = chave;
    navProx = re;
    return fn.apply(this, args);
  };
  return w;
}
openAdmin = janela(openAdmin); openAparencia = janela(openAparencia); openBell = janela(openBell); openCreditos = janela(openCreditos);
openDenuncia = janela(openDenuncia); openDenuncias = janela(openDenuncias); openEditor = janela(openEditor); openExcluirConta = janela(openExcluirConta);
openFotoEdit = janela(openFotoEdit); openGoto = janela(openGoto); openGuia = janela(openGuia); openInfo = janela(openInfo); openLab = janela(openLab);
openLabCorte = janela(openLabCorte); openLixeira = janela(openLixeira); openLupa = janela(openLupa); openMarcos = janela(openMarcos); openMenu = janela(openMenu);
openPeople = janela(openPeople); openReports = janela(openReports); openSenha = janela(openSenha); openSupport = janela(openSupport); openVitrineEdit = janela(openVitrineEdit); openMural = janela(openMural); openComum = janela(openComum);
async function mostrarMarco(n) {
  const m = MARCOS.find(x => x.n === n), c = m && cenaMarco(n); if (!c) return;
  await prepararMarco(n);
  const velho = document.getElementById("marcoBd"); if (velho) velho.remove();
  const bd = document.createElement("div"); bd.id = "marcoBd"; bd.className = "marco-bd";
  bd.innerHTML = `<div class="marco-card" role="dialog" aria-label="${esc(m.titulo)}"><div class="marco-quadro"></div>
    <h4>${esc(m.titulo)}</h4><p class="marco-p1">${esc(m.p1)}</p><p class="marco-p2">${esc(m.p2)}</p>
    <button type="button" class="marco-ok">Valeu!</button></div>`;
  const sr = bd.querySelector(".marco-quadro").attachShadow({ mode: "open" });
  sr.innerHTML = `<style>${c.css}\n:host{display:block}svg{display:block;width:100%;height:100%}</style><svg viewBox="0 0 220 140" xmlns="http://www.w3.org/2000/svg">${c.svg}</svg>`;
  document.body.appendChild(bd);
  tocarMarco(n);
  const t = setTimeout(() => { const p = bd.querySelector(".marco-p2"); if (p) p.classList.add("on"); }, m.atraso);
  const fechar = () => { clearTimeout(t); pararMarco(); document.removeEventListener("keydown", esc2); bd.classList.add("sai"); setTimeout(() => bd.remove(), 220); };
  const esc2 = (e) => { if (e.key === "Escape") fechar(); };
  document.addEventListener("keydown", esc2);
  bd.querySelector(".marco-ok").onclick = fechar;
  bd.addEventListener("click", (e) => { if (e.target === bd) fechar(); });
}
function openMarcos() {
  const total = nConcluidos();
  openModal(`
    <div class="mhead"><h2>Seus marcos</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody">
      <p class="hint">A cada marco de mangás concluídos, uma animação nova. Você tem ${plurM(total, "mangá concluído", "mangás concluídos")}.</p>
      <div class="marcos-lista">${MARCOS.map(m => {
        const ok = total >= m.n;
        return `<button type="button" class="marco-row ${ok ? "" : "bloq"}" ${ok ? `data-n="${m.n}"` : "disabled"}><span class="marco-num">${m.n}</span><span class="marco-txt"><b>${ok ? esc(m.p1) : "Bloqueado"}</b><small>${ok ? "Toque para rever a animação" : `Faltam ${plurM(m.n - total, "mangá concluído", "mangás concluídos")}`}</small></span></button>`;
      }).join("")}</div>
    </div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelectorAll("[data-n]").forEach(b => b.onclick = () => mostrarMarco(Number(b.dataset.n)));
  });
}

// Só para contas criadas a partir do lançamento desta função, com a estante vazia. Fica salvo na conta.
const TUT_DESDE = Date.parse("2026-11-25T14:00:00Z");
const TUT_KEY = (uid) => "estante-tutorial-" + uid;
async function talvezTutorial(uid) {
  try { if (localStorage.getItem(TUT_KEY(uid))) return; } catch (e) {}
  if (membroDesdeAuth() < TUT_DESDE) return;
  try { const d = await getDoc(doc(db, "users", uid, "config", "tutorial")); if (d.exists()) { try { localStorage.setItem(TUT_KEY(uid), "1"); } catch (e) {} return; } } catch (e) { return; }
  // espera a estante carregar e a abertura terminar
  await new Promise(r => setTimeout(r, 1500));
  for (let i = 0; i < 40 && document.getElementById("abertura"); i++) await new Promise(r => setTimeout(r, 150));
  if (!currentUser || currentUser.uid !== uid || items.size || $("#bd").classList.contains("open")) return;
  iniciarTutorial(false);
}
function marcarTutorialVisto() {
  if (!currentUser) return;
  try { localStorage.setItem(TUT_KEY(currentUser.uid), "1"); } catch (e) {}
  setDoc(doc(db, "users", currentUser.uid, "config", "tutorial"), { visto: true }).catch(() => {});
}
const espera = (ms) => new Promise(r => setTimeout(r, ms));
async function esperaEl(sel, ms = 9000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const e = document.querySelector(sel); if (e) return e; await espera(120); } return null; }
const ICO_TUT = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" style="vertical-align:-2px"><path d="M12 6q-4-2-8-1v13q4-1 8 1q4-2 8-1V5q-4-1-8 1z"/><path d="M12 6v13"/></svg>`;
const tic = (t, cls = "") => `<span class="tic ${cls}">${t}</span>`;
function cardDoExemplo() {
  const cards = [...document.querySelectorAll("#grid .card")];
  return cards.find(c => /one piece/i.test(c.textContent)) || cards[0] || null;
}
function uniao(els) {
  const rs = els.filter(Boolean).map(e => e.getBoundingClientRect()); if (!rs.length) return null;
  const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top)), x2 = Math.max(...rs.map(r => r.right)), y2 = Math.max(...rs.map(r => r.bottom));
  return { left: x, top: y, width: x2 - x, height: y2 - y };
}
function iniciarTutorial(rever) {
  if (document.getElementById("tut")) return;
  closeModal();
  let passo = 0, fase2 = false, timers = [], acabou = false, criouExemplo = false;
  const PASSOS = [
    { t: "Bem-vindo à Estante de Mangás!", p: "Em 1 minuto você conhece o essencial. Dá para pular quando quiser." },
    { alvo: () => $("#addBtn"), t: "Adicione seus mangás", p: "Toque aqui para adicionar um mangá à sua estante.",
      prox: async () => {
        openEditor(null, { ficha: true });
        const q = await esperaEl("#catQ", 3000); if (!q) return;
        q.value = "One Piece"; const go = document.querySelector("#catGo"); if (go) go.click();
        await esperaEl("#catRes .catitem", 9000);
      } },
    { alvo: () => document.querySelector("#catBox"), t: "Encontre no catálogo", p: "Encontre seu mangá no catálogo: digite o nome e toque no resultado.",
      prox: async () => {
        const r = document.querySelector("#catRes .catitem");
        if (r) { r.click(); for (let i = 0; i < 80 && !((document.querySelector('#ed [name="title"]') || {}).value || "").trim(); i++) await espera(150); }
        const ch = document.querySelector('#ed [name="chapter"]'); if (ch && !ch.value) ch.value = "1";
        const st = document.querySelector("#ed .edst"); if (st) st.scrollIntoView({ block: "center" });
        await espera(250);
      } },
    { alvo: () => uniao([document.querySelector('#ed [name="chapter"]'), document.querySelector("#ed .edst"), document.querySelector('#ed [name="link"]')]), margem: 10,
      t: "Ajuste sua leitura", p: "Diga em que capítulo você está e escolha o status do seu mangá. Se quiser, cole o link do site onde você lê. Depois, toque em Adicionar.",
      prox: async () => {
        const f = document.querySelector("#ed");
        const jaTem = [...items.values()].some(it => /one piece/i.test(it.title));
        if (f && !jaTem) { criouExemplo = true; f.requestSubmit(); await esperaEl("#grid .card", 4000); await espera(500); }
        else closeModal();
        await espera(200);
      } },
    { alvo: () => cardDoExemplo(), t: "Seu card de leitura", icones: true,
      ul: [tic("−") + "volta um capítulo", tic("+", "pl") + "avança um capítulo", tic("1", "num") + "toque no número para digitar o capítulo", tic("Ler ↗", "ler") + "abre o site onde você lê",
        tic("i", "inf") + "detalhes, sinopse, sua nota e “Editar este mangá”", tic(ICO_TUT) + "deixa este mangá privado: só você vê, mesmo com perfil público"] },
    { alvo: () => $("#bellBtn"), mostraSino: true, t: "Novidades", p: "O sino avisa capítulo novo, menção no fórum, anime anunciado, nova temporada e data de estreia. “Limpar” esvazia a lista." },
    { alvo: () => $("#peopleBtn"), t: "Social", ul: ["<b>Meu perfil</b>: sua vitrine, foto e favoritos", "<b>Comunidade</b>: visite estantes de outros leitores", "<b>Ranking</b> e <b>Fórum</b>"] },
    { alvo: () => $("#peopleBtn"), t: "Sua estante pública", p: "Sua estante é pública: outros leitores podem visitá-la e se inspirar. Prefere só para você? Em Social › Meu perfil, feche o perfil quando quiser." },
    { alvo: () => $("#menuBtn"), t: "Menu", p: "Toque no ☰ para abrir o menu.",
      depois: { alvo: () => uniao([...document.querySelectorAll("#modal .acct, #modal .mit")].filter(b => b.classList.contains("acct") || /Guia|Lixeira|Reportar|senha|backup/i.test(b.textContent))), t: "Menu", p: "Aqui ficam sua conta, a lixeira, os backups e o Guia do app, com tudo explicado para quando precisar.", fim: true },
      abrir: () => openMenu() },
  ];
  const raiz = document.createElement("div"); raiz.id = "tut";
  raiz.innerHTML = `<div class="tut-bloq"></div><div class="tut-foco"></div><div class="tut-bal" role="dialog" aria-live="polite"></div>`;
  document.documentElement.appendChild(raiz);
  const foco = raiz.querySelector(".tut-foco"), bal = raiz.querySelector(".tut-bal");
  const limpa = () => { timers.forEach(clearTimeout); timers = []; raiz.querySelectorAll(".tut-toque,.tut-lista").forEach(x => x.remove()); };
  const fecha = (msg, ms) => {
    if (acabou) return; acabou = true; limpa(); raiz.remove(); window.removeEventListener("resize", posiciona); window.removeEventListener("scroll", posiciona, true);
    if ($("#bd").classList.contains("open") && (document.querySelector("#ed") || document.querySelector("#mGuia"))) closeModal();
    updateBell(); marcarTutorialVisto();
    if (msg) setTimeout(() => toast(msg, ms), 250);
  };
  function posiciona() {
    if (acabou) return;
    const P = fase2 ? PASSOS[passo].depois : PASSOS[passo];
    const W = window.innerWidth, H = window.innerHeight, pc = W >= 1100;
    const seta = bal.querySelector(".tut-seta");
    const el = P.alvo ? P.alvo() : null;
    const r = el ? (el.getBoundingClientRect ? el.getBoundingClientRect() : el) : null;
    if (!r || !r.width) { foco.className = "tut-foco centro"; foco.style.cssText = `left:${W / 2}px;top:${H / 2}px`; bal.style.left = (W - bal.offsetWidth) / 2 + "px"; bal.style.top = Math.max(16, (H - bal.offsetHeight) / 2) + "px"; if (seta) seta.style.display = "none"; return; }
    const m = P.margem || 8, x = r.left, y = r.top, w = r.width, h = r.height;
    foco.className = "tut-foco"; foco.style.cssText = `left:${x - m}px;top:${y - m}px;width:${w + 2 * m}px;height:${h + 2 * m}px`;
    const bw = bal.offsetWidth, bh = bal.offsetHeight; let bx, by;
    const cabeLado = x + w + m + 24 + bw < W || x - m - 24 - bw > 0;
    if (pc && cabeLado) {
      const dir = x + w + m + 24 + bw < W;
      bx = dir ? x + w + m + 24 : x - m - 24 - bw; by = Math.max(16, Math.min(H - bh - 16, y + h / 2 - bh / 2));
      const sy = Math.max(16, Math.min(bh - 30, y + h / 2 - by - 7));
      seta.style.cssText = dir ? `left:-9px;top:${sy}px;transform:rotate(-45deg)` : `right:-9px;top:${sy}px;transform:rotate(135deg)`;
    } else {
      const embaixo = y + h + m + 16 + bh < H - 10;
      bx = Math.max(10, Math.min(W - bw - 10, x + w / 2 - bw / 2)); by = embaixo ? y + h + m + 16 : Math.max(10, y - m - 16 - bh);
      const sx = Math.max(16, Math.min(bw - 30, x + w / 2 - bx - 7));
      seta.style.cssText = embaixo ? `top:-9px;left:${sx}px` : `bottom:-9px;left:${sx}px;transform:rotate(225deg)`;
    }
    bal.style.left = bx + "px"; bal.style.top = by + "px";
    const L = raiz.querySelector(".tut-lista"), sel = document.querySelector('#ed [name="status"]');
    if (L && sel) { const rs = sel.getBoundingClientRect(); L.style.cssText = `left:${rs.left}px;top:${rs.bottom + 4}px;width:${rs.width}px`; }
  }
  function mostra(f2) {
    limpa(); fase2 = !!f2;
    const base = PASSOS[passo], P = fase2 ? base.depois : base;
    if (base.mostraSino) $("#bellBtn").classList.remove("hidden"); else updateBell();
    const fim = P.fim || (!base.depois && passo === PASSOS.length - 1);
    bal.innerHTML = `<div class="tut-pas">Passo ${passo + 1} de ${PASSOS.length}</div><h3>${P.t}</h3>${P.p ? `<p>${P.p}</p>` : ""}${P.ul ? `<ul class="${P.icones ? "icones" : ""}">${P.ul.map(x => `<li>${x}</li>`).join("")}</ul>` : ""}
      <div class="tut-barra">${PASSOS.map((_, i) => `<i class="${i <= passo ? "on" : ""}"></i>`).join("")}</div>
      <div class="tut-acoes">${fim ? "" : `<button type="button" class="tut-pular" data-t="pular">Pular tutorial</button>`}${passo ? `<button type="button" class="tut-bt" data-t="volta">Voltar</button>` : ""}<button type="button" class="tut-bt pri" data-t="prox">${fim ? "Começar" : passo ? "Próximo" : "Vamos lá"}</button></div><span class="tut-seta"></span>`;
    if (P.lista) { const L = document.createElement("div"); L.className = "tut-lista"; L.innerHTML = Object.entries(STATUS).map(([k, v], i) => `<div class="s-${k} ${i ? "" : "on"}"><i></i>${v.label}</div>`).join(""); raiz.appendChild(L); }
    posiciona(); setTimeout(posiciona, 60); setTimeout(posiciona, 450);
    if (base.depois && !fase2) {
      timers.push(setTimeout(() => {
        const el = P.alvo(); if (!el) return; const r = el.getBoundingClientRect();
        const t = document.createElement("span"); t.className = "tut-toque"; t.style.left = (r.left + r.width / 2) + "px"; t.style.top = (r.top + r.height / 2) + "px"; raiz.appendChild(t);
        timers.push(setTimeout(() => abreDepois(), 650));
      }, 1600));
    }
  }
  async function abreDepois() { limpa(); const base = PASSOS[passo]; if (base.abrir) base.abrir(); await espera(350); mostra(true); }
  let ocupado = false;
  bal.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-t]"); if (!b || ocupado) return;
    const a = b.dataset.t, base = PASSOS[passo];
    if (a === "pular") { fecha("Se precisar, o Guia do app fica no menu ☰.", 5000); return; }
    if (a === "volta") {
      if (fase2) { closeModal(); mostra(false); return; }
      // voltar não desfaz o que já foi feito: só mostra o passo anterior
      passo = Math.max(0, passo - 1); mostra(false); return;
    }
    if (base.depois && !fase2) { abreDepois(); return; }
    if (fase2 || passo === PASSOS.length - 1) { fecha("Tudo pronto! Boa leitura.", 4000); return; }
    ocupado = true; b.disabled = true; b.textContent = "…";
    try { if (base.prox) await base.prox(); } catch (x) {}
    ocupado = false; if (acabou) return;
    passo++; mostra(false);
  });
  window.addEventListener("resize", posiciona); window.addEventListener("scroll", posiciona, true);
  mostra(false);
}

// ---------- Guia do app (menu ☰) ----------
const GUIA = [
  ["Adicionar e editar mangá", "adicionar", "<ol><li>Toque em <b>+ Adicionar</b>.</li><li>Escreva o nome e escolha a obra no catálogo.</li><li>Ajuste capítulo, status e site e salve. Para editar depois, toque no <b>ⓘ</b> do card e em <b>Editar este mangá</b>.</li></ol>"],
  ["Tags e Favoritos", "adicionar", "<ol><li>Em <b>Editar mangá</b>, toque em <b>Ver tags</b>, abra uma categoria e marque até 6 (é opcional). Elas aparecem no <b>ⓘ</b> do card, embaixo da capa, para você e para quem visita.</li><li>Ligue <b>Favorito</b> (embaixo do Privado) e o mangá entra no filtro <b>★ Favoritos</b> da estante. Só você vê os seus favoritos.</li></ol>"],
  ["Capítulos e status", "card", "<ol><li>Use <b>−</b> e <b>+</b> para mudar o capítulo, ou toque no número para digitar.</li><li>O <b>+</b> e o <b>−</b> seguem os capítulos que o site tem: se o capítulo vem em partes (175,1 · 175,5 · 175,10…), eles passam por cada parte.</li><li>Para digitar uma parte, use vírgula: <b>175,10</b>.</li><li>O status (Lendo, Na fila, Pausado, Concluído) muda no editor.</li></ol>"],
  ["Site de leitura e Ler", "sino", "<ol><li>No editor, toque em escolher o site: o app procura a obra em todos os sites e mostra onde ela está.</li><li>O botão <b>Ler</b> abre o capítulo em que você está, dentro do app.</li><li>Lendo pelo app, o capítulo do card se atualiza sozinho, e o sino avisa quando sai capítulo novo.</li></ol>"],
  ["Ordenar a estante", "card", "<ol><li>No seletor ao lado da busca: <b>Minha ordem</b>, <b>Melhores notas</b>, <b>Mais acumulados</b> e outros.</li><li><b>Minha ordem</b>: arraste os cards; cada filtro (Todos, Lendo, Pausado…) guarda a sua própria ordem.</li><li><b>Mais acumulados</b>: mostra primeiro os mangás com mais capítulos para ler, com a etiqueta <b>+N CAPÍTULOS</b>.</li><li>Mangá novo entra no fim da Minha ordem. Para mudar: menu ☰ › Sua estante › <b>Mangá novo entra</b> (No fim ou No topo).</li><li>Tocar no logo <b>Estante de Mangás</b> volta ao início (Todos + Minha ordem).</li></ol>"],
  ["Nota e comentário", "nota", "<ol><li>No editor, dê uma nota de 0 a 10 e escreva um comentário curto.</li><li>As notas entram no ranking “Os mais bem avaliados”.</li></ol>"],
  ["Capa", "card", "<ol><li>No editor, na parte da capa: <b>Galeria</b> (foto do aparelho) ou <b>Buscar imagem</b>.</li><li>A capa enviada da galeria fica em alta qualidade (Quad HD).</li><li>Toque na capa, ali no editor, para ver em tela cheia.</li></ol>"],
  ["Catálogo", "info", "<ol><li>Ao escolher a obra no catálogo, vêm capa, nomes, gêneros e sinopse.</li><li>Toque no <b>ⓘ</b> do card para ver tudo, inclusive quantos capítulos você tem acumulados.</li></ol>"],
  ["Buscar no catálogo", "adicionar", "<ol><li>Toque na <b>lupa</b> ao lado do sino.</li><li>Busque por qualquer nome: inglês, japonês, português, coreano ou chinês.</li><li>Toque na obra para ver detalhes ou em <b>+ Estante</b> para adicionar.</li></ol>"],
  ["Anime", "info", "<ol><li>Dentro do mangá aparece <b>Anime anunciado</b> (ainda não estreou) ou <b>Anime disponível</b> (já saiu episódio), conferido no MyAnimeList.</li><li>O link ao lado abre a página do anime no MyAnimeList. Quando sai um anúncio, o sino avisa.</li></ol>"],
  ["Editar: modo ficha ou abas", "card", "<ol><li>No topo da janela de editar, toque em <b>Modo ficha</b> para trocar para <b>Modo abas</b> (Leitura · Obra · Capa).</li><li>O app lembra a sua escolha.</li></ol>"],
  ["Vitrine e foto de perfil", "perfil", "<ol><li>Em Social › <b>Meu perfil</b>, toque em Editar vitrine.</li><li>Escolha capa (imagem ou GIF), cor, bio e até 3 favoritos.</li><li>Quem ajudou a construir o app ganha o selo <b>Membro fundador</b> na vitrine.</li></ol>"],
  ["Comunidade e visitas", "comunidade", "<ol><li>Em Social › <b>Comunidade</b>, veja os leitores.</li><li>Na estante de alguém, adicione um mangá dela à sua (vem completo, com o capítulo zerado).</li><li>Se você já tem a obra, use <b>Substituir pela versão de @fulano</b> ou <b>Copiar imagem para um card meu</b>.</li></ol>"],
  ["Ranking", "ranking", "<ol><li>Em Social › <b>Ranking</b>: Todos os tempos, Em alta (os mais lidos em 7 dias), Este mês e Por gênero.</li><li><b>Para você</b> traz sugestões pelo que você lê.</li></ol>"],
  ["Privacidade", "privacidade", "<ol><li>O ícone de mangá no card deixa aquele mangá privado: só você vê.</li><li>Em Meu perfil, escolha estante pública ou fechada.</li></ol>"],
  ["Fórum e regras", "forum", "<ol><li>Em Social › <b>Fórum</b>: Sala geral, Sala de recomendações e Sala de spoilers.</li><li>Use Spoiler para cobrir revelações e escolha de qual mangá e até qual capítulo: quem já passou desse capítulo vê direto, quem está atrás vê coberto. As mensagens somem em 7 dias.</li><li>No topo de cada sala: <b>Avisos</b> (o sino avisa as mensagens novas) e <b>Proteção contra spoiler</b> (desligada, você vê tudo aberto naquela sala).</li><li>Na estante de alguém, o comentário de quem está à frente de você na obra aparece coberto.</li></ol>"],
  ["Amigos e salas privadas", "comunidade", "<ol><li>Adicione amigos na estante deles (<b>Adicionar amigo</b>) ou em Meu perfil › Amigos, pelo @apelido.</li><li>No Fórum, <b>Criar sala</b> monta uma sala só com amigos: até 15 pessoas, e cada um participa de até 3 salas.</li><li>Quem cria a sala é o administrador: só ele convida, renomeia e remove pessoas.</li></ol>"],
  ["Tema e Modo leve", "menu", "<ol><li>No menu ☰ › Aparência › <b>Tema</b>: Claro, Escuro ou Do sistema.</li><li>No menu ☰ › Aparência, o <b>Modo leve</b> deixa o app mais leve para aparelhos simples ou estantes grandes. Ao trocar, o app reinicia.</li><li>Valem só para o aparelho em que você escolheu.</li></ol>"],
  ["Aparência", "aparencia", "<ol><li>No botão de quadradinhos ao lado dos filtros.</li><li>Toque na estante que mais combina com você e escolha o tamanho do texto.</li><li>Tema, sons e a animação de abertura ficam no menu ☰.</li></ol>"],
  ["Lixeira", "lixeira", "<ol><li>No menu ☰ › Sua estante › <b>Lixeira</b>.</li><li>O que você apagou fica lá por 30 dias e pode ser restaurado.</li><li>Para apagar de vez, use a lixeirinha do mangá ou <b>Esvaziar lixeira</b>.</li></ol>"],
  ["Histórico de leitura", "menu", "<ol><li>No menu ☰ › Sua estante › <b>Histórico de leitura</b>.</li><li>Escolha o período: Este mês, 3 meses, 6 meses, Este ano ou Tudo.</li><li>Veja quantos capítulos leu, os mangás do período e os capítulos por mês.</li><li>De 1º de dezembro a 31 de janeiro aparece a <b>Retrospectiva do ano</b>, com o resumo do seu ano.</li></ol>"],
  ["Conta (senha, excluir)", "menu", "<ol><li>No menu ☰: <b>Trocar senha</b> e <b>Excluir minha conta</b>.</li><li>Excluir apaga a conta e todos os seus dados.</li></ol>"],
  ["Instalar e atualizar", "menu", "<ol><li>Quando sai uma versão nova, aparece um aviso no topo com o botão <b>Atualizar</b>: ele baixa, mostra a porcentagem e reabre o app sozinho.</li><li><b>iPhone:</b> abra danielnsantosdev.github.io/estante-mangas no Safari, toque em Compartilhar e em <b>Adicionar à Tela de Início</b>.</li></ol>"],
];
// ---------- Laboratório (só administrador): ver tudo liberado, sem mexer no progresso ----------
function openLab() {
  const sec = (t) => `<div class="secth">${t}</div>`;
  const bt = (id, ic, t, sub) => `<button type="button" class="mit" id="${id}"><span class="ic">${ic}</span><span class="tx">${t}${sub ? `<small>${sub}</small>` : ""}</span><span class="ch">›</span></button>`;
  openModal(`
    <div class="mhead"><h2>Laboratório</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody menu2">
      <p class="hint">Tudo liberado para você conferir. Nada aqui conta como desbloqueado: seus marcos e o resto do app continuam iguais aos de todo mundo.</p>
      ${sec("Marcos")}
      <div class="lab-marcos">${MARCOS.map(m => `<button type="button" class="lab-m" data-n="${m.n}">${m.n}</button>`).join("")}</div>
      ${bt("labCorte", "⚔️", "Corte no céu", "Ainda sem lugar no app")}
      ${sec("Animações do app")}
      ${bt("labSalto", "⤴️", "Salto do capítulo novo", "No primeiro card da estante")}
      ${bt("labReflexo", "✨", "Reflexo na capa", "No primeiro card da estante")}
      ${bt("labPlacar", "🔢", "Placar do capítulo", "No primeiro card da estante")}
      ${bt("labSino", "🔔", "Sino balançando")}
      ${sec("Abertura e tutorial")}
      ${bt("labAbertura", "📖", "Rever a abertura", "O app recarrega e mostra a abertura")}
      ${bt("labTutorial", "🧭", "Rever o tutorial do primeiro acesso")}
      ${sec("Sites de leitura")}
      ${bt("labSites", "🔎", "Testar a busca nos sites", "Procura “One Piece” em cada site")}
      <div id="labSitesRes" class="hint"></div>
      ${bt("labConf", "📋", "Conferência do último capítulo", "Obras em que o português e o MangaUpdates não batem")}
      ${sec("Avisos")}
      ${bt("labUpd", "📦", "Aviso de atualização", "Simulação: não baixa nada")}
    </div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelectorAll(".lab-m").forEach(b => b.onclick = () => mostrarMarco(Number(b.dataset.n)));
    root.querySelector("#labCorte").onclick = () => abrirFilho(openLabCorte);
    const primeiro = () => { const c = document.querySelector("#grid .card"); if (!c) toast("Adicione um mangá à estante para ver essa animação."); return c; };
    const naEstante = (fn) => { closeModal(); setTimeout(() => { const c = primeiro(); if (c) { c.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() => fn(c), 450); } }, 260); };
    root.querySelector("#labSalto").onclick = () => naEstante((el) => {
      el.classList.remove("salta"); void el.offsetWidth; el.classList.add("salta");
      el.addEventListener("animationend", (e) => { if (e.animationName === "salto") el.classList.remove("salta"); });
    });
    root.querySelector("#labReflexo").onclick = () => naEstante((el) => {
      const cov = el.querySelector(".cover"); if (!cov) return;
      const f = document.createElement("span"); f.className = "reflexo"; cov.appendChild(f); setTimeout(() => f.remove(), 1400);
    });
    root.querySelector("#labPlacar").onclick = () => naEstante((el) => {
      const b = el.querySelector(".chap .num b"); if (!b) return;
      const atual = b.textContent.trim(), n = Number(atual.replace(",", "."));
      const outro = isFinite(n) ? String(Math.floor(n) + 1) : "1";
      rolarNumero(b, atual, outro, 1);
      setTimeout(() => rolarNumero(b, outro, atual, -1), 1400);
    });
    root.querySelector("#labSino").onclick = () => { closeModal(); setTimeout(() => { const b = $("#bellBtn"); if (!b) return; b.classList.remove("hidden"); b.classList.remove("toca"); void b.offsetWidth; b.classList.add("toca"); }, 260); };
    root.querySelector("#labAbertura").onclick = () => { try { sessionStorage.setItem("lab-abertura", "1"); } catch (e) {} location.reload(); };
    root.querySelector("#labTutorial").onclick = () => { closeModal(); setTimeout(() => iniciarTutorial(true), 200); };
    root.querySelector("#labSites").onclick = async () => {
      const out = root.querySelector("#labSitesRes");
      if (!canFetchSites()) { out.textContent = "Só funciona no app do PC ou do celular."; return; }
      out.innerHTML = SITES_LEITURA.map(st => `<div data-r="${st.id}">${esc(st.nome)}: procurando…</div>`).join("");
      for (const st of SITES_LEITURA) {
        let txt; try { const r = await buscarObra(st, "One Piece", fetchPage); txt = r.length ? `achou ${r.length} — ${esc(r[0].titulo)} (${esc(new URL(r[0].href).pathname)})` : "não achou"; } catch (e) { txt = "erro: " + esc(String(e && e.message || e)); }
        const d = out.querySelector(`[data-r="${st.id}"]`); if (d) d.innerHTML = `<b>${esc(st.nome)}:</b> ${txt}`;
      }
    };
    root.querySelector("#labUpd").onclick = () => { closeModal(); setTimeout(simularAviso, 260); };
    root.querySelector("#labConf").onclick = () => abrirFilho(openLabConf);
  });
}
// lista feita pela rotina: diferença de mais de 10 capítulos, status que não bate ou MangaUpdates contando por temporada
function openLabConf() {
  openModal(`
    <div class="mhead"><h2>Conferência do último capítulo</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody"><p class="hint">Carregando…</p></div>`, async (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const body = root.querySelector(".mbody");
    try {
      const [d, dc] = await Promise.all([getDoc(doc(db, "admin", "conferencia")), getDoc(doc(db, "admin", "capas")).catch(() => null)]);
      const l = (d.exists() && d.data().obras) || [];
      const sc = (dc && dc.exists() && dc.data().obras) || [];
      const capasHTML = sc.length ? `<p class="hint" style="margin-top:16px"><b>Sem capa no ranking (${sc.length})</b> · a rotina não achou nenhuma capa com o mesmo nome.</p>` + sc.map(o => `<div class="confit"><b>${esc(o.t || o.chave)}</b><small>${esc(o.chave || "")}</small></div>`).join("") : "";
      body.innerHTML = l.length ? `<p class="hint">${l.length} obra${l.length === 1 ? "" : "s"} para conferir. Atualizada pela rotina ${d.data().em ? tempoDesde(d.data().em) + " atrás" : ""}.</p>`
        + l.map(o => `<div class="confit"><b>${esc(o.t || o.id)}</b>${(o.motivos || []).map(m => `<small>${esc(m)}</small>`).join("")}</div>`).join("")
        : `<p class="hint">Nenhuma obra para conferir agora.</p>`;
      body.innerHTML += capasHTML;
    } catch (e) { body.innerHTML = `<p class="hint">Não deu para abrir a lista (${esc(String(e && e.message || e))}).</p>`; }
  });
}
function openLabCorte() {
  openModal(`
    <div class="mhead"><h2>Corte no céu</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody"><iframe class="lab-frame" src="lab/corte/index.html" title="Corte no céu" allow="autoplay"></iframe></div>`,
    (root) => { root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal); }, { alto: true });
}
function simularAviso() {
  const b = $("#banner"), v = Number(window.APP_VERSION) || 0;
  b.innerHTML = `<span class="updtx">📦 Tem versão nova do app (v1.${v + 1}).</span> <button type="button" class="btn primary updbtn" id="updBtn">Atualizar</button>`;
  b.classList.add("show", "upd");
  const tx = b.querySelector(".updtx"), bt = b.querySelector("#updBtn");
  bt.onclick = () => {
    bt.disabled = true; bt.textContent = "Atualizando…"; let p = 0;
    const iv = setInterval(() => {
      p = Math.min(100, p + 9); tx.textContent = `Baixando a v1.${v + 1}… ${p}%`;
      if (p >= 100) { clearInterval(iv); tx.textContent = "Simulação concluída. No app de verdade, ele reabriria agora."; setTimeout(() => { b.classList.remove("show", "upd"); b.innerHTML = ""; }, 2500); }
    }, 180);
  };
}
function openCreditos() {
  openModal(`
    <div class="mhead"><h2>Créditos das músicas</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody">
      <p class="hint">Músicas usadas nas animações dos marcos, com os devidos créditos aos autores. Os demais sons foram feitos para o app.</p>
      <div class="cred-lista">${CREDITOS_MUSICA.map(c => `<div class="cred"><span class="cred-n">${esc(c.marco)}</span><span class="cred-tx"><b>${esc(c.titulo)}</b><small>${esc(c.autor)}${c.lic ? " · " + esc(c.lic) : ""}</small></span></div>`).join("")}</div>
      <p class="hint">Músicas de fundo do leitor (☰ › Música de fundo):</p>
      <div class="cred-lista">${MUSICAS.map(m => `<div class="cred"><span class="cred-n">${esc(m.c)}</span><span class="cred-tx"><b>${esc(m.n)}</b><small>${esc(m.a)} · ${esc(m.lic)}</small></span></div>`).join("")}</div>
      <p class="hint">Licenças Creative Commons: CC-BY exige o crédito ao autor; CC0 é domínio público. Fonte: OpenGameArt.org.</p>
    </div>`, (root) => { root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal); });
}
function openGuia() {
  openModal(`
    <div class="mhead"><h2>Guia do app</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody guia">
      <div class="gtop"><label class="gbusca"><input id="gq" type="search" placeholder="Busque: como trocar a capa?" autocomplete="off"></label><button type="button" class="btn primary" id="gRever">Rever o tutorial</button></div>
      <div class="secth">Tópicos</div>
      <div class="glista">${GUIA.map(([t, img, tx], i) => `<div class="git" data-i="${i}"><button type="button" class="gith"><span class="gn">${String(i + 1).padStart(2, "0")}</span>${esc(t)}<span class="gch">▾</span></button>
        <div class="gcont"><div class="gimg"><img data-src="guia/${img}.webp" alt=""></div><div class="gtxt">${tx}</div></div></div>`).join("")}</div>
      <p class="hint" id="gVazio" style="display:none;text-align:center">Nada encontrado. Tente outra palavra.</p>
    </div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const abre = (it, sim) => { it.classList.toggle("aberto", sim); const im = it.querySelector("img[data-src]"); if (sim && im) { im.src = im.dataset.src; im.removeAttribute("data-src"); } };
    root.querySelectorAll(".gith").forEach(b => b.onclick = () => { const it = b.parentElement; abre(it, !it.classList.contains("aberto")); });
    const q = root.querySelector("#gq");
    q.oninput = () => {
      const t = norm(q.value.trim()); let n = 0;
      root.querySelectorAll(".git").forEach(it => { const ok = !t || norm(it.textContent).includes(t); it.style.display = ok ? "" : "none"; if (ok) { n++; if (t) abre(it, true); } });
      root.querySelector("#gVazio").style.display = n ? "none" : "";
    };
    root.querySelector("#gRever").onclick = () => { closeModal(); setTimeout(() => iniciarTutorial(true), 200); };
  }, { wide: true });
}

// ---------- vitrine do perfil ----------
const soVisiveis = () => new Map([...items].filter(([, it]) => !it.privado));
const CORES = { roxo: "#7c3aed", azul: "#2563eb", ciano: "#0891b2", verde: "#16a34a", laranja: "#ea580c", vermelho: "#dc2626", rosa: "#db2777", grafite: "#475569" };
const CORES_NOME = { roxo: "Roxo", azul: "Azul", ciano: "Ciano", verde: "Verde", laranja: "Laranja", vermelho: "Vermelho", rosa: "Rosa", grafite: "Grafite" };
const membroDesdeAuth = () => (currentUser && Date.parse(currentUser.metadata && currentUser.metadata.creationTime)) || Date.now();
function safeBanner(b) {
  b = String(b || "");
  if (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(b) && b.length <= 450000) return b;
  if (/^https:\/\/[^\s"'<>]+$/.test(b) && b.length <= 600) return b;
  return "";
}
const ehVideo = (u) => /\.mp4($|\?)/i.test(String(u || ""));
function midiaBanner(u, pos, extra = "") {
  const st = `object-position:50% ${posBanner(pos)}%`;
  return ehVideo(u) ? `<video src="${esc(u)}" autoplay muted loop playsinline preload="auto" style="${st}" ${extra}></video>` : `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer" style="${st}" ${extra}>`;
}
const PC_LARG = 1400;   // abaixo disso a capa fica borrada em telas grandes
const posBanner = (v) => { const n = Number(v); return isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 50; };
const mesAno = (ms) => { if (!ms) return ""; const d = new Date(ms); return `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };
function haQuanto(ms) {
  if (!ms) return "";
  const d = (Date.now() - ms) / 86400000;
  if (d < 1) return "hoje"; if (d < 2) return "ontem"; if (d < 30) return `há ${Math.floor(d)} dias`;
  const m = Math.floor(d / 30.4); return m < 12 ? `há ${m} ${m === 1 ? "mês" : "meses"}` : `há ${Math.floor(m / 12)} ${m < 24 ? "ano" : "anos"}`;
}
function capaMini(it, cls) {
  const cv = safeCover(it.cover);
  return cv ? `<img class="${cls}" src="${esc(cv)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="${cls} vph">${esc((it.title || "?").slice(0, 1).toUpperCase())}</span>`;
}
// ---------- selo "Membro fundador" (o administrador escolhe quem recebe) ----------
const fundCache = {};
// você (administrador) = "Fundador"; quem você marcar = "Membro fundador"
const seloFundador = (titulo) => `<span class="selo-fund" title="${esc(titulo)}"><span class="tx">${[...titulo].map((c, i) => `<i style="--i:${i}">${c === " " ? "&nbsp;" : c}</i>`).join("")}</span></span>`;
async function eFundador(uid) {
  if (!uid) return false;
  if (uid in fundCache) return fundCache[uid];
  try { const d = await getDoc(doc(db, "fundadores", uid)); fundCache[uid] = d.exists() ? ((d.data() || {}).titulo === "Fundador" ? "Fundador" : "Membro fundador") : false; } catch (e) { fundCache[uid] = false; }
  return fundCache[uid];
}
function pintarFundador(root) {
  (root || document).querySelectorAll("[data-fund]").forEach(el => eFundador(el.dataset.fund).then(sim => { if (el.isConnected) el.innerHTML = sim ? seloFundador(sim) : ""; }));
}
function vitrineHTML(p, its, visita, uid) {
  const cor = CORES[p.cor] || CORES.roxo, bn = safeBanner(p.banner);
  const todos = [...its.values()];
  const cnt = { lendo: 0, fila: 0, pausado: 0, concluido: 0 }; todos.forEach(it => { cnt[stOf(it)] = (cnt[stOf(it)] || 0) + 1; });
  const favs = (p.favoritos || []).map(id => its.get(id)).filter(Boolean).slice(0, 3);
  const quem = visita ? `@${esc(p.apelido || "")}` : "Você";
  const verbo = (it) => ({ concluido: "concluiu", fila: "colocou na fila", pausado: "pausou", lendo: `leu até o cap. ${fmtCap(it.chapter)} de` })[stOf(it)] || "atualizou";
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  // em comum (só quando visita)
  const comum = visita ? emComum(its) : [];
  // destaques
  const dest = [];
  const fim = cnt.concluido || 0, marco = MARCOS.filter(m => m.n <= fim).pop();
  if (marco) dest.push(`<div class="vtdest"><span class="vtdico">${marco.n}</span><span class="vtdtx"><small>Marco mais alto</small><b>${marco.n === 1 ? "1º mangá concluído" : `${marco.n} mangás concluídos`}</b><span>${esc(marco.p1)}</span></span></div>`);
  const pd = p.dest || {}, avs = visita ? ((ui.visit && ui.visit.avals) || {}) : (myAvals || {});
  const linhaDest = (id, rot, txt) => { const it = its.get(id); if (!it) return; dest.push(`<button type="button" class="vtdest" data-mid="${esc(it.id)}">${capaMini(it, "vtdc")}<span class="vtdtx"><small>${rot}</small><b>${esc(it.title)}</b>${txt ? `<span>${txt}</span>` : ""}</span></button>`); };
  if (pd.um) { const it = its.get(pd.um); linhaDest(pd.um, "Se for ler um só, leia este", it && it.comentario ? `“${esc(it.comentario)}”` : ""); }
  if (pd.joia) linhaDest(pd.joia, "Joia escondida", "Pouca gente lê, e é muito bom.");
  if (pd.pol) {
    const it = its.get(pd.pol), nt = it && parseNota(it.nota);
    const notas = Object.values((avs[pd.pol]) || {}).map(v => Number(v && v.nota)).filter(n => n > 0);
    const media = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length * 2) / 2 : 0;
    linhaDest(pd.pol, "Opinião polêmica", nt ? `Deu nota ${fmtNota(nt)}.${media ? ` Os amigos deram ${fmtNota(media)}.` : ""}` : "");
  }
  // conquistas
  const ganhas = (visita ? p.conq : conqCfg.ganhas) || {};
  const minhas = CONQ.filter(c => ganhas[c.k]);
  const conqBox = `<div class="vtbox"><div class="vtsec">Conquistas</div>${minhas.length
    ? `<div class="vtconq">${minhas.map(c => `<button type="button" class="vtcq" data-cq="${c.k}" aria-label="${esc(c.n)}"><img src="${c.img}" alt=""></button>`).join("")}</div><button type="button" class="btn vtmural" data-mural>Ver mural</button>`
    : `<div class="vtindigno">Ainda não é digno.</div>`}</div>`;
  // atividade: 2 fixas (mais lido da semana e sequência) + recentes até completar 4
  const fixas = [];
  const sem = p.semana;
  if (sem && sem.k === semanaPassada() && sem.n > 0) {
    const it = its.get(sem.id);
    if (it || sem.t) fixas.push(`<button type="button" class="vtrow"${it ? ` data-mid="${esc(it.id)}"` : ""}>${it ? capaMini(it, "vtrc") : `<span class="vtrc vph">${esc(String(sem.t).slice(0, 1).toUpperCase())}</span>`}<span><em class="vtfx">Mais lido da semana</em><b>${esc(it ? it.title : sem.t)}</b> · ${plural(sem.n, "capítulo", "capítulos")} na semana passada</span></button>`);
  }
  const nd = diasNosUltimos7(p.dias7);
  if (nd >= 3) fixas.push(`<div class="vtrow"><span class="vtrc vtseq">${nd}/7<small>DIAS</small></span><span><em class="vtfx">Sequência de leitura</em>Leu em <b>${nd} dos últimos 7 dias</b></span></div>`);
  const recentes = todos.filter(it => it.updatedAt || it.createdAt).sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)).slice(0, 4 - fixas.length)
    .map(it => `<button type="button" class="vtrow" data-mid="${esc(it.id)}">${capaMini(it, "vtrc")}<span>${quem} ${verbo(it)} <b>${esc(it.title)}</b><small>${haQuanto(it.updatedAt || it.createdAt)}</small></span></button>`);
  const ativ = fixas.concat(recentes);
  return `
  <div class="vt" style="--vt:${cor}">
    <div class="vtban">${bn ? midiaBanner(bn, p.bannerPos) : ""}</div>
    <div class="vtin">
      <div class="vthead">${avatarHTML(p.foto, p.apelido, "vtav")}<div class="vtname"><span class="vtnl"><b>@${esc(p.apelido || "")}</b></span></div>${visita ? `<span class="vtamigo" id="vtAmigo"></span>` : ""}</div>
      ${p.bio ? `<p class="vtbio">${esc(p.bio)}</p>` : ""}
      <div class="vtcnt"><span><i style="background:var(--c-lendo)"></i>${cnt.lendo} lendo</span><span><i style="background:var(--c-fila)"></i>${cnt.fila} na fila</span><span><i style="background:var(--c-pausa)"></i>${plural(cnt.pausado, "pausado", "pausados")}</span><span><i style="background:var(--c-fim)"></i>${plural(cnt.concluido, "concluído", "concluídos")}</span></div>
      ${comum.length ? `<p class="vtcomum">Vocês têm <button type="button" class="vtcomb" data-comum>${plural(comum.length, "mangá em comum", "mangás em comum")}</button></p>` : ""}
      ${favs.length ? `<div class="vtsec">Mangás favoritos</div><div class="vtfavs">${favs.map(it => `<button type="button" class="vtfav" data-mid="${esc(it.id)}">${capaMini(it, "vtfc")}<span>${esc(it.title)}</span></button>`).join("")}</div>` : ""}
    </div>
  </div>
  <div class="vtmais">
    ${dest.length ? `<div class="vtbox"><div class="vtsec">Destaques</div><div class="vtdests">${dest.join("")}</div></div>` : ""}
    ${conqBox}
    ${ativ.length ? `<div class="vtbox"><div class="vtsec">Atividade recente</div>${ativ.join("")}</div>` : ""}
  </div>`;
}
// mangás que a pessoa visitada tem e você também (mesma ficha do catálogo ou mesmo nome)
function emComum(its) {
  const meus = new Set(), meusNomes = new Set();
  items.forEach(it => { if (it.catId) meus.add(it.catId); meusNomes.add(norm(it.title)); });
  return [...its.values()].filter(it => (it.catId && meus.has(it.catId)) || meusNomes.has(norm(it.title)));
}
// liga os cliques (abre o ⓘ do mangá) e calcula os gêneros favoritos pelo catálogo
function ligarVitrine(box, its, fechar) {
  box.querySelectorAll("[data-mid]").forEach(b => b.onclick = () => { const id = b.dataset.mid; if (fechar) abrirFilho(openInfo, id); else openInfo(id); });
  const meu = !!fechar, uidV = meu ? (currentUser && currentUser.uid) : (ui.visit && ui.visit.uid), apV = meu ? (myProfile && myProfile.apelido) : (ui.visit && ui.visit.apelido);
  const ganhas = meu ? (conqCfg.ganhas || {}) : ((ui.visit && ui.visit.perfil && ui.visit.perfil.conq) || {});
  box.querySelectorAll("[data-cq]").forEach(b => b.onclick = () => fichaConquista(null, b.dataset.cq, !!ganhas[b.dataset.cq]));
  box.querySelectorAll("[data-mural]").forEach(b => b.onclick = () => { if (meu) abrirFilho(openMural, uidV, apV); else openMural(uidV, apV); });
  const bc = box.querySelector("[data-comum]");
  if (bc) bc.onclick = () => openComum(its);
  // na vitrine de outra pessoa, capas de obras 18+ ficam borradas
  if (!fechar) box.querySelectorAll("[data-mid]").forEach(b => { const it = its.get(b.dataset.mid); if (it && it.catId) lerCatalogo(it.catId).then(c => { if (c && idadeDe(c) === "18+") b.classList.add("borrado18"); }); });
}
function openComum(its) {
  const l = emComum(its), ap = ui.visit ? ui.visit.apelido : "";
  openModal(`
    <div class="mhead"><h2>Mangás em comum <small class="h2sub">com @${esc(ap)}</small></h2><button type="button" class="icon-btn" data-x aria-label="Fechar">✕</button></div>
    <div class="mbody"><div class="comgrade">${l.map(it => `<button type="button" class="comc" data-mid="${esc(it.id)}">${capaMini(it, "comcap")}<b>${esc(it.title)}</b><small>@${esc(ap)} no cap. ${fmtCap(it.chapter)}</small></button>`).join("")}</div></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelectorAll("[data-mid]").forEach(b => b.onclick = () => abrirFilho(openInfo, b.dataset.mid));
  }, { wide: true });
}
async function bannerDaGaleria(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const W = 2400, H = 680, c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d"); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    const r = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = W / r, h = H / r;
    ctx.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, W, H);
    for (const [s, qs] of [[1, [0.86, 0.76, 0.66]], [0.8, [0.8, 0.68]], [0.6, [0.75, 0.6]]]) {
      let cv = c; if (s < 1) { cv = document.createElement("canvas"); cv.width = W * s; cv.height = H * s; cv.getContext("2d").drawImage(c, 0, 0, cv.width, cv.height); }
      for (const q of qs) { let o = cv.toDataURL("image/webp", q); if (!o.startsWith("data:image/webp")) o = cv.toDataURL("image/jpeg", q); if (o.length <= 450000) return o; }
    }
    throw new Error("grande");
  } finally { URL.revokeObjectURL(url); }
}
// ---------- acervo de imagens dentro do app: AniList + MangaDex + MyAnimeList + Kitsu + Wallhaven + Danbooru ----------
const AL = (query, variables) => httpJSON("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }) });
const okUrl = (u) => typeof u === "string" && /^https:\/\//.test(u) && u.length <= 600;
async function imgAniList(q, tipo) {   // tipo: "banner" (largas) ou "capa" (em pé)
  const j = await AL(`query($q:String){Page(perPage:20){media(search:$q,isAdult:false,sort:SEARCH_MATCH){bannerImage coverImage{extraLarge} title{romaji english}}}}`, { q });
  return ((j.data && j.data.Page && j.data.Page.media) || []).map(m => ({ url: tipo === "banner" ? m.bannerImage : (m.coverImage && m.coverImage.extraLarge), nome: (m.title.english || m.title.romaji || "").trim(), fonte: "AniList" })).filter(x => okUrl(x.url));
}
async function imgKitsu(q, tipo) {
  const out = [];
  const js = await Promise.allSettled(["manga", "anime"].map(t => httpJSON(`https://kitsu.app/api/edge/${t}?filter%5Btext%5D=${encodeURIComponent(q)}&page%5Blimit%5D=20`, { headers: { Accept: "application/vnd.api+json" } })));
  for (const r of js) {
    if (r.status !== "fulfilled") continue;
    for (const d of (r.value.data || [])) {
      const a = d.attributes || {}; if (a.nsfw) continue;
      const im = tipo === "banner" ? a.coverImage : a.posterImage;
      const url = im && (im.original || im.large);
      if (okUrl(url)) out.push({ url, nome: (a.canonicalTitle || "").trim(), fonte: "Kitsu" });
    }
  }
  return out;
}
async function imgMAL(q) {   // várias capas da mesma obra (volumes, edições)
  const j = await httpJSON(`https://api.jikan.moe/v4/manga?q=${encodeURIComponent(q)}&limit=4&sfw=true`);
  const out = [];
  for (const m of (j.data || []).slice(0, 2)) {
    const nome = (m.title_english || m.title || "").trim();
    const capa = m.images && m.images.jpg && m.images.jpg.large_image_url; if (okUrl(capa)) out.push({ url: capa, nome, fonte: "MyAnimeList" });
    try {
      const p = await httpJSON(`https://api.jikan.moe/v4/manga/${m.mal_id}/pictures`);
      for (const f of (p.data || [])) { const u = f.jpg && (f.jpg.large_image_url || f.jpg.image_url); if (okUrl(u)) out.push({ url: u, nome, fonte: "MyAnimeList" }); }
    } catch (e) {}
  }
  return out;
}
async function imgWallhaven(q, tipo) {   // só conteúdo seguro (purity=100), categoria anime
  const j = await httpJSON(`https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&categories=010&purity=100&sorting=relevance${tipo === "banner" ? "&atleast=1920x600" : ""}`);
  return (j.data || []).filter(w => w.purity === "sfw").filter(w => { const r = (w.dimension_x || 1) / (w.dimension_y || 1); return tipo === "banner" ? r >= 1.4 : r <= 0.85; })
    .filter(w => (w.dimension_x || 0) <= 4000).map(w => ({ url: w.path, thumb: w.thumbs && (w.thumbs.large || w.thumbs.small), nome: `${w.dimension_x}×${w.dimension_y}`, fonte: "Wallhaven", hd: (w.dimension_x || 0) >= 1920 }))
    .sort((a, b) => (b.hd ? 1 : 0) - (a.hd ? 1 : 0)).filter(x => okUrl(x.url));
}
async function imgMangaDex(q) {   // só capas (de todos os volumes), só conteúdo seguro
  const j = await httpJSON(`https://api.mangadex.org/manga?title=${encodeURIComponent(q)}&limit=6&contentRating%5B%5D=safe&contentRating%5B%5D=suggestive&order%5Brelevance%5D=desc`);
  const ids = (j.data || []).slice(0, 3).map(m => ({ id: m.id, nome: ((m.attributes && m.attributes.title && (m.attributes.title.en || Object.values(m.attributes.title)[0])) || "").trim() }));
  const out = [];
  const cs = await Promise.allSettled(ids.map(m => httpJSON(`https://api.mangadex.org/cover?manga%5B%5D=${m.id}&limit=40&order%5Bvolume%5D=asc`)));
  cs.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    for (const c of (r.value.data || [])) {
      const f = c.attributes && c.attributes.fileName; if (!f) continue;
      const url = `https://uploads.mangadex.org/covers/${ids[i].id}/${f}`;
      if (okUrl(url)) out.push({ url, thumb: url + ".512.jpg", nome: ids[i].nome + (c.attributes.volume ? " · vol. " + c.attributes.volume : ""), fonte: "MangaDex" });
    }
  });
  return out;
}
async function imgDanbooru(q, tipo) {   // artes de fãs: só a classificação "geral" (sem nada adulto ou sugestivo)
  const tag = q.toLowerCase().trim().replace(/[’']/g, "").replace(/\s+/g, "_");
  const j = await httpJSON(`https://safebooru.donmai.us/posts.json?tags=${encodeURIComponent(tag + " rating:g")}&limit=40`);
  return (Array.isArray(j) ? j : []).filter(p => p.rating === "g" && !p.is_banned && !p.is_deleted && /\.(jpe?g|png|webp)$/i.test(p.file_ext ? "." + p.file_ext : (p.file_url || "")))
    .filter(p => { const r = (p.image_width || 1) / (p.image_height || 1); return tipo === "banner" ? r >= 1.4 : r <= 0.9; })
    .map(p => ({ url: (p.image_width || 0) > 2500 ? (p.large_file_url || p.file_url) : (p.file_url || p.large_file_url), thumb: p.preview_file_url || p.large_file_url, nome: `${p.image_width}×${p.image_height}`, fonte: "Danbooru", hd: (p.image_width || 0) >= 1920 }))
    .filter(x => okUrl(x.url));
}
// uma fonte que demora não pode travar as outras
const comPrazo = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("demorou")), ms))]);
// junta todas as fontes, sem repetir, intercalando para misturar; vai mostrando conforme cada uma responde
async function buscaImagens(q, tipo, aoChegar, outrosNomes = []) {
  // busca também pelos outros nomes da obra (nome alternativo, nomes do catálogo): mais opções sem digitar nada
  const nomes = listaNomes([q, ...outrosNomes]).filter(n => /[a-z]/i.test(n)).slice(0, 3);
  if (!nomes.length) nomes.push(q);
  const tarefas = [];
  nomes.forEach((n, i) => {
    if (tipo === "banner") tarefas.push(imgAniList(n, "banner"), imgWallhaven(n, "banner"), imgKitsu(n, "banner"), imgDanbooru(n, "banner"));
    else { tarefas.push(imgAniList(n, "capa"), imgMangaDex(n), imgKitsu(n, "capa"), imgWallhaven(n, "capa"), imgDanbooru(n, "capa")); if (i === 0) tarefas.push(imgMAL(n)); }
  });
  const listas = tarefas.map(() => null);
  const juntar = () => {
    const ls = listas.filter(Boolean), out = [], vistos = new Set();
    for (let i = 0; i < 60; i++) for (const l of ls) { const x = l[i]; if (x && !vistos.has(x.url)) { vistos.add(x.url); out.push(x); } }
    return tipo === "banner" ? out.sort((a, b) => (b.hd ? 1 : 0) - (a.hd ? 1 : 0)) : out;
  };
  let ok = 0;
  await Promise.allSettled(tarefas.map((t, i) => comPrazo(t, 15000).then(v => { listas[i] = v || []; ok++; if (aoChegar) aoChegar(juntar(), false); })));
  if (!ok) throw new Error("falhou");
  return juntar();
}
// personagens (para a foto de perfil): os dos mangás da estante + busca por nome
async function personagensDaEstante() {
  const mal = [...new Set([...items.values()].map(it => it.catId).filter(k => /^mal\d+$/.test(k || "")).map(k => Number(k.slice(3))))].slice(0, 10);
  const al = [...new Set([...items.values()].map(it => it.catId).filter(k => /^al\d+$/.test(k || "")).map(k => Number(k.slice(2))))].slice(0, 10);
  if (!mal.length && !al.length) return [];
  const campos = `title{romaji english} characters(sort:[ROLE,FAVOURITES_DESC],perPage:8){nodes{name{full} image{large}}}`;
  const j = await AL(`query($m:[Int],$a:[Int]){m:Page(perPage:10){media(idMal_in:$m,type:MANGA){${campos}}} a:Page(perPage:10){media(id_in:$a){${campos}}}}`, { m: mal.length ? mal : [0], a: al.length ? al : [0] });
  const ms = [...((j.data && j.data.m && j.data.m.media) || []), ...((j.data && j.data.a && j.data.a.media) || [])];
  const out = [];
  for (const m of ms) for (const c of ((m.characters && m.characters.nodes) || [])) {
    const u = c.image && c.image.large; if (okUrl(u) && !/default\.jpg/.test(u)) out.push({ url: u, nome: c.name.full, obra: (m.title.english || m.title.romaji || "") });
  }
  return out;
}
async function buscaPersonagens(q) {
  const j = await AL(`query($q:String){Page(perPage:30){characters(search:$q,sort:FAVOURITES_DESC){name{full} image{large} media(perPage:1){nodes{title{romaji english}}}}}}`, { q });
  return ((j.data && j.data.Page && j.data.Page.characters) || []).map(c => ({ url: c.image && c.image.large, nome: c.name.full, obra: ((c.media && c.media.nodes && c.media.nodes[0] && c.media.nodes[0].title) || {}).romaji || "" })).filter(x => okUrl(x.url) && !/default\.jpg/.test(x.url));
}
// ---------- busca de GIFs: GIPHY + KLIPY juntos (chaves vêm do GitHub, em version.js) ----------
const gifKeys = () => { const k = window.GIF_KEYS || {}; return { giphy: String(k.giphy || ""), klipy: String(k.klipy || "") }; };
const temBuscaGif = () => { const k = gifKeys(); return !!(k.giphy || k.klipy); };
function urlGif(o, tamanhos) {
  for (const t of tamanhos) { const f = o && o[t]; if (!f) continue; for (const fm of ["gif", "webp"]) { const u = f[fm] && (f[fm].url || f[fm]); if (typeof u === "string" && /^https:\/\//.test(u)) return u; } }
  return "";
}
async function buscaGiphy(q, key) {
  const j = await httpJSON(`https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&limit=24&rating=pg&lang=pt`);
  return (j.data || []).map(g => {
    const im = g.images || {};
    const full = (im.original && im.original.url) || (im.downsized && im.downsized.url) || "";
    const thumb = (im.fixed_width_downsampled && im.fixed_width_downsampled.url) || (im.fixed_width && im.fixed_width.url) || full;
    const w = Number(im.original && im.original.width) || 0;
    // versão em vídeo da melhor qualidade que existir (muito mais nítida que o .gif)
    const vids = [im["4k"], im.hd, im.original].map(v => v && v.mp4 ? { url: String(v.mp4).split("?")[0], w: Number(v.width) || 0 } : null).filter(v => v && /^https:\/\//.test(v.url) && v.w <= 3840);
    const vid = vids[0] || null, vw = vid ? vid.w : w;
    return { url: full.split("?")[0], thumb, fonte: "GIPHY", w: vw, video: vid ? vid.url : "", hd: vw >= 1000 };
  }).filter(g => /^https:\/\//.test(g.url));
}
async function buscaKlipy(q, key) {
  const cid = encodeURIComponent((currentUser && currentUser.uid) || "anon");
  const j = await httpJSON(`https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/search?q=${encodeURIComponent(q)}&per_page=24&page=1&customer_id=${cid}&locale=pt_BR&content_filter=high`);
  const lista = (j.data && (j.data.data || j.data)) || [];
  return (Array.isArray(lista) ? lista : []).filter(g => g && g.file && g.type !== "ad").map(g => {
    const hdf = g.file.hd && (g.file.hd.mp4 || g.file.hd.gif || g.file.hd.webp); const w = Number(hdf && hdf.width) || 0;
    const mp4 = g.file.hd && g.file.hd.mp4 && g.file.hd.mp4.url;
    return { url: urlGif(g.file, ["hd", "md", "sm"]), thumb: urlGif(g.file, ["sm", "xs", "md"]), fonte: "KLIPY", w, video: typeof mp4 === "string" && /^https:\/\//.test(mp4) ? mp4 : "", hd: w >= 1000 };
  }).filter(g => g.url);
}
async function buscaGifs(q) {
  const k = gifKeys(), tarefas = [];
  if (k.giphy) tarefas.push(buscaGiphy(q, k.giphy));
  if (k.klipy) tarefas.push(buscaKlipy(q, k.klipy));
  const res = await Promise.allSettled(tarefas);
  const listas = res.filter(r => r.status === "fulfilled").map(r => r.value);
  if (!listas.length) throw new Error("falhou");
  const out = [], vistos = new Set();
  for (let i = 0; i < 30; i++) for (const l of listas) { const g = l[i]; if (g && !vistos.has(g.url)) { vistos.add(g.url); out.push(g); } }   // intercala as fontes
  return out.sort((a, b) => (b.hd ? 1 : 0) - (a.hd ? 1 : 0));   // alta resolução primeiro
}
const testaImagem = (u) => new Promise((res) => { const i = new Image(); i.referrerPolicy = "no-referrer"; const t = setTimeout(() => res(false), 12000); i.onload = () => { clearTimeout(t); res(i.naturalWidth > 0); }; i.onerror = () => { clearTimeout(t); res(false); }; i.src = u; });

function openVitrineEdit() {
  const p = myProfile || {};
  const d = { banner: safeBanner(p.banner), pos: posBanner(p.bannerPos), cor: CORES[p.cor] ? p.cor : "roxo", bio: String(p.bio || ""), favoritos: (p.favoritos || []).filter(id => items.has(id)).slice(0, 3), dest: destLimpo(p.dest) };
  const meus = [...items.values()].sort((a, b) => norm(a.title).localeCompare(norm(b.title)));
  openModal(`
    <div class="mhead"><h2>✏️ Editar vitrine</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody vedit">
      <div class="sect vecapa">
        <div class="secth">Capa do perfil</div>
        <div class="vtban edit" id="veBan" style="--vt:${CORES[d.cor]}"></div>
        <div class="vemodo">
          <button type="button" class="btn" data-modo="cat">📚 Catálogo</button>
          <button type="button" class="btn" data-modo="gal">🖼️ Galeria</button>
          <button type="button" class="btn" data-modo="gif">🎞️ GIF</button>
        </div>
        <div id="vePainel"></div>
        <label class="vepos hidden" id="vePosL">Enquadramento <small>(arraste para escolher a parte da imagem que aparece)</small><input type="range" id="vePos" min="0" max="100" step="1"></label>
        <button type="button" class="btn ghost hidden" id="veRm">Remover capa</button>
      </div>
      <div class="sect">
        <div class="secth">Cor do perfil</div>
        <div class="vecores">${Object.keys(CORES).map(k => `<button type="button" class="vecor" data-cor="${k}" title="${CORES_NOME[k]}" style="background:${CORES[k]}"></button>`).join("")}</div>
      </div>
      <div class="sect">
        <div class="secth">Mini-bio <small id="veBioN"></small></div>
        <textarea id="veBio" maxlength="120" rows="2" placeholder="Ex.: Leitor de manhwa de ação. Sempre na fila de algo novo."></textarea>
      </div>
      <div class="sect">
        <div class="secth">Mangás favoritos <small id="veFavN"></small></div>
        <p class="hint">Escolha até 3 mangás da sua estante. Você pode trocar quando quiser.</p>
        <div class="search" style="height:40px">🔍<input id="veFq" type="search" placeholder="Filtrar sua estante…" autocomplete="off"></div>
        <div id="veFavs" class="vefavs"></div>
      </div>
      <div class="sect">
        <div class="secth">Destaques <small>opcionais</small></div>
        <p class="hint">Aparecem na sua vitrine. O "Marco mais alto" entra sozinho. No "Se for ler um só", aparece o comentário que você escreveu no mangá.</p>
        ${[["um", "Se for ler um só, leia este"], ["joia", "Joia escondida"], ["pol", "Opinião polêmica"]].map(([k, t]) => `<label class="vedest">${t}<select data-dest="${k}"><option value="">Nenhum</option>${meus.filter(it => !it.privado).map(it => `<option value="${esc(it.id)}" ${d.dest[k] === it.id ? "selected" : ""}>${esc(it.title)}</option>`).join("")}</select></label>`).join("")}
      </div>
    </div>
    <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="button" class="btn primary" id="veSave">Salvar</button></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const ban = root.querySelector("#veBan"), painel = root.querySelector("#vePainel"), rm = root.querySelector("#veRm");
    setTimeout(() => carregarVerificador().catch(() => {}), 600);
    const showBan = () => {
      ban.style.setProperty("--vt", CORES[d.cor]);
      ban.innerHTML = d.banner ? midiaBanner(d.banner, d.pos) : `<span>Sem capa: fica na cor do perfil</span>`;
      rm.classList.toggle("hidden", !d.banner); root.querySelector("#vePosL").classList.toggle("hidden", !d.banner);
    };
    showBan();
    rm.onclick = () => { d.banner = ""; showBan(); };
    const posI = root.querySelector("#vePos"); posI.value = d.pos;
    posI.addEventListener("input", () => { d.pos = posBanner(posI.value); const im = ban.querySelector("img,video"); if (im) im.style.objectPosition = `50% ${d.pos}%`; });
    const modos = root.querySelectorAll("[data-modo]");
    const marca = (m) => modos.forEach(b => b.classList.toggle("on", b.dataset.modo === m));
    root.querySelector('[data-modo="cat"]').onclick = () => {
      marca("cat");
      const sug = (d.favoritos.map(id => items.get(id)).filter(Boolean)[0] || meus[0] || {}).title || "";
      painel.innerHTML = `<p class="hint">Imagens de AniList, Wallhaven, Kitsu e Danbooru. Busque pelo nome da obra ou do personagem e toque em uma.</p>
        <div class="urlrow"><input id="vbQ" placeholder="Nome da obra (ex.: Eleceed)" value="${esc(sug)}"><button type="button" class="btn" id="vbGo">Buscar</button></div>
        <div id="vbRes" class="vbres"></div>`;
      const q = painel.querySelector("#vbQ"), res = painel.querySelector("#vbRes");
      const buscar = async () => {
        const t = q.value.trim(); if (!t) return;
        if (!navigator.onLine) { res.innerHTML = `<p class="hint">📴 Sem internet.</p>`; return; }
        res.innerHTML = `<p class="hint">Buscando…</p>`;
        try {
          const l = await buscaImagens(t, "banner");
          res.innerHTML = l.length ? l.map(b => `<button type="button" class="vbopt" data-u="${esc(b.url)}" title="${esc(b.nome)}"><img src="${esc(b.thumb || b.url)}" alt="" loading="lazy" referrerpolicy="no-referrer">${b.hd ? `<i class="hdtag">HD</i>` : ""}<small>${esc(b.fonte)} · ${esc(b.nome)}</small></button>`).join("")
            : `<p class="hint">Nenhum banner encontrado para "${esc(t)}". Tente o nome em inglês ou japonês, ou use Galeria/GIF.</p>`;
          res.querySelectorAll("[data-u]").forEach(b => b.onclick = () => { d.banner = safeBanner(b.dataset.u); showBan(); res.querySelectorAll(".vbopt").forEach(x => x.classList.toggle("on", x === b)); });
        } catch (e) { res.innerHTML = `<p class="err">Não consegui buscar agora. Tente de novo.</p>`; }
      };
      painel.querySelector("#vbGo").onclick = buscar;
      q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscar(); } });
      if (sug) buscar();
    };
    root.querySelector('[data-modo="gal"]').onclick = () => {
      marca("gal"); painel.innerHTML = `<p class="hint">Escolha uma imagem do seu PC ou celular. Ela é cortada no formato de capa (bem larga, em alta resolução).</p>`;
      const f = $("#file"); f.value = "";
      f.onchange = async () => {
        if (!f.files[0]) return;
        painel.innerHTML = `<p class="hint">Preparando a imagem…</p>`;
        try {
          const larg = await new Promise(r => { const u = URL.createObjectURL(f.files[0]); const i = new Image(); i.onload = () => { r(i.naturalWidth); URL.revokeObjectURL(u); }; i.onerror = () => r(0); i.src = u; });
          d.banner = await bannerDaGaleria(f.files[0]); showBan();
          painel.innerHTML = larg && larg < PC_LARG ? `<p class="hint">⚠️ Essa imagem tem ${larg} px de largura: no celular fica boa, mas no PC pode ficar borrada. Para ficar nítida em telas grandes, use uma com ${PC_LARG} px ou mais (o Wallhaven, no Catálogo, tem várias).</p>` : `<p class="hint">✅ Imagem pronta (${larg} px). Toque em Salvar.</p>`;
        }
        catch (e) { painel.innerHTML = `<p class="err">Não consegui usar essa imagem. Tente outra.</p>`; }
      };
      f.click();
    };
    root.querySelector('[data-modo="gif"]').onclick = () => {
      marca("gif");
      const busca = temBuscaGif();
      painel.innerHTML = `${busca ? `<div class="urlrow"><input id="vgQ" placeholder="Buscar GIF (ex.: solo leveling)" autocomplete="off"><button type="button" class="btn" id="vgBusca">Buscar</button></div>
        <label class="sohd"><input type="checkbox" id="vgHD" ${window.innerWidth >= 1100 ? "checked" : ""}> Mostrar só os de alta qualidade (ficam nítidos no PC)</label>
        <div id="vgRes" class="vgres"></div>
        <p class="vgcred">GIFs: Powered by GIPHY · KLIPY</p>
        <details class="vglink"><summary>Ou colar o link de um GIF</summary>` : ""}
        <p class="hint">Cole o link de um GIF (ou imagem) de qualquer site. No Giphy: abra o GIF, clique com o botão direito (no celular, segure o dedo) e escolha <b>Copiar endereço da imagem</b>. O link precisa começar com https://</p>
        <div class="urlrow"><input id="vgU" placeholder="https://media.giphy.com/....gif" inputmode="url"><button type="button" class="btn" id="vgGo">Usar</button></div>
        ${busca ? `</details>` : ""}`;
      if (busca) {
        const q = painel.querySelector("#vgQ"), res = painel.querySelector("#vgRes");
        const buscar = async () => {
          const t = q.value.trim(); if (!t) { q.focus(); return; }
          if (!navigator.onLine) { res.innerHTML = `<p class="hint">📴 Sem internet.</p>`; return; }
          res.innerHTML = `<p class="hint">Buscando GIFs…</p>`;
          try {
            const todos = await buscaGifs(t);
            const soHD = painel.querySelector("#vgHD").checked;
            const l = soHD ? todos.filter(g => g.w >= PC_LARG * 0.7) : todos;
            res.innerHTML = l.length ? l.map(g => `<button type="button" class="vgopt" data-u="${esc(g.video || g.url)}" title="${esc(g.fonte)} · ${g.w || "?"} px"><img src="${esc(g.thumb || g.url)}" alt="" loading="lazy" referrerpolicy="no-referrer">${g.w >= PC_LARG * 0.7 ? `<i class="hdtag">HD</i>` : `<i class="hdtag peq">⚠️ pequena p/ PC</i>`}</button>`).join("")
              : `<p class="hint">${todos.length && soHD ? `Nenhum GIF em alta qualidade para "${esc(t)}". Desmarque "só alta qualidade" para ver todos, ou tente outro nome.` : `Nenhum GIF encontrado para "${esc(t)}". Tente em inglês (ex.: "solo leveling anime").`}</p>`;
            res.querySelectorAll("[data-u]").forEach(b => b.onclick = () => {
              const u = safeBanner(b.dataset.u); if (!u || u.startsWith("data:")) return;
              d.banner = u; showBan(); res.querySelectorAll(".vgopt").forEach(x => x.classList.toggle("on", x === b));
            });
          } catch (e) { res.innerHTML = `<p class="err">Não consegui buscar agora (o limite de buscas por hora pode ter acabado). Tente daqui a pouco ou cole um link.</p>`; }
        };
        painel.querySelector("#vgBusca").onclick = buscar;
        painel.querySelector("#vgHD").onchange = buscar;
        q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscar(); } });
        const sug = (d.favoritos.map(id => items.get(id)).filter(Boolean)[0] || meus[0] || {}).title || "";
        if (sug) { q.value = sug; buscar(); }
      }
      const u = painel.querySelector("#vgU");
      const usar = async () => {
        const v = u.value.trim();
        if (!safeBanner(v) || v.startsWith("data:")) { toast("O link precisa começar com https://", 3500); return; }
        painel.querySelector("#vgGo").textContent = "Testando…";
        const ok = await testaImagem(v);
        painel.querySelector("#vgGo").textContent = "Usar";
        if (!ok) { toast("Esse link não abriu uma imagem. Use «Copiar endereço da imagem», não o link da página.", 5000); return; }
        d.banner = v; showBan();
      };
      painel.querySelector("#vgGo").onclick = usar;
      u.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); usar(); } });
    };
    // cor
    const cores = root.querySelectorAll("[data-cor]");
    const marcaCor = () => cores.forEach(b => b.classList.toggle("on", b.dataset.cor === d.cor));
    cores.forEach(b => b.onclick = () => { d.cor = b.dataset.cor; marcaCor(); showBan(); });
    marcaCor();
    // bio
    const bio = root.querySelector("#veBio"), bioN = root.querySelector("#veBioN");
    bio.value = d.bio; const contaBio = () => { bioN.textContent = `${bio.value.length}/120`; }; contaBio();
    bio.addEventListener("input", contaBio);
    // favoritos
    const fq = root.querySelector("#veFq"), fl = root.querySelector("#veFavs"), fn = root.querySelector("#veFavN");
    const drawFavs = () => {
      fn.textContent = `${d.favoritos.length}/3`;
      const q = norm(fq.value);
      const l = meus.filter(it => !q || norm(it.title).includes(q));
      const sel = d.favoritos.map(id => items.get(id)).filter(Boolean);
      const resto = l.filter(it => !d.favoritos.includes(it.id));
      fl.innerHTML = (q ? [] : sel).concat(q ? l : resto).map(it => {
        const on = d.favoritos.includes(it.id);
        return `<button type="button" class="vefav ${on ? "on" : ""}" data-fid="${esc(it.id)}">${capaMini(it, "vtrc")}<span class="vft">${esc(it.title)}</span><b>${on ? "★ " + (d.favoritos.indexOf(it.id) + 1) : "☆"}</b></button>`;
      }).join("") || `<p class="hint">Nada encontrado.</p>`;
      fl.querySelectorAll("[data-fid]").forEach(b => b.onclick = () => {
        const id = b.dataset.fid, i = d.favoritos.indexOf(id);
        if (i >= 0) d.favoritos.splice(i, 1);
        else if (d.favoritos.length >= 3) { toast("Máximo de 3 favoritos. Tire um para colocar outro."); return; }
        else d.favoritos.push(id);
        drawFavs();
      });
    };
    fq.addEventListener("input", drawFavs); drawFavs();
    root.querySelector("#veSave").onclick = async () => {
      const texto = bio.value.replace(/\s+/g, " ").trim().slice(0, 120);
      if (texto && AP_RUINS_CONTEM.some(w => norm(texto).replace(/[^a-z]/g, "").includes(w))) { toast("A mini-bio tem palavras não permitidas.", 4000); return; }
      const dest = {}; root.querySelectorAll("[data-dest]").forEach(sel => { if (sel.value && items.has(sel.value)) dest[sel.dataset.dest] = sel.value; });
      const patch = { banner: d.banner, bannerPos: d.pos, cor: d.cor, bio: texto, favoritos: d.favoritos.slice(0, 3), dest };
      if (d.banner && d.banner !== safeBanner(p.banner)) {
        const sb = root.querySelector("#veSave"); sb.disabled = true; sb.textContent = "Verificando a imagem…";
        const r = await verificarImagem(d.banner);
        sb.disabled = false; sb.textContent = "Salvar";
        if (r === "adulto") { toast("Essa imagem parece ter conteúdo adulto e não pode ser usada na vitrine (todos veem). Escolha outra.", 6000); return; }
      }
      try {
        await setDoc(doc(db, "perfis", currentUser.uid), perfilData(patch));
        myProfile = { ...myProfile, ...patch };
        toast("Vitrine salva!"); openPeople("perfil");
      } catch (x) {
        toast(x.code === "permission-denied" ? "O servidor recusou. As regras novas do Firebase ainda não foram publicadas." : (x.code === "invalid-argument" ? "A imagem da capa ficou grande demais. Tente outra." : "Não foi possível salvar agora. Verifique a internet."), 5000);
      }
    };
  }, { wide: true });
}

function openFotoEdit() {
  const p = myProfile || {};
  let foto = safeFoto(p.foto);
  openModal(`
    <div class="mhead"><h2>📷 Foto de perfil</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody vedit vfoto">
      <div class="sect vecapa">
        <div class="fotoprev" id="fpPrev"></div>
        <div class="vemodo">
          <button type="button" class="btn" data-fm="gal">🖼️ Galeria</button>
          <button type="button" class="btn" data-fm="per">👤 Personagens</button>
          <button type="button" class="btn" data-fm="gif">🎞️ GIF</button>
        </div>
        <button type="button" class="btn ghost" id="fpRm">Remover foto</button>
      </div>
      <div class="sect"><div id="fpPainel"><p class="hint">Escolha de onde vem a foto: da sua galeria, de um personagem ou de um GIF animado.</p></div></div>
    </div>
    <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="button" class="btn primary" id="fpSave">Salvar</button></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const prev = root.querySelector("#fpPrev"), painel = root.querySelector("#fpPainel");
    setTimeout(() => carregarVerificador().catch(() => {}), 600);
    const mostra = () => { prev.innerHTML = avatarHTML(foto, p.apelido, "huge"); root.querySelector("#fpRm").classList.toggle("hidden", !foto); };
    mostra();
    root.querySelector("#fpRm").onclick = () => { foto = ""; mostra(); };
    const modos = root.querySelectorAll("[data-fm]"); const marca = (m) => modos.forEach(b => b.classList.toggle("on", b.dataset.fm === m));
    const grade = (lista, cls) => lista.map(x => `<button type="button" class="${cls}" data-u="${esc(x.url)}" title="${esc(x.nome || "")}"><img src="${esc(x.thumb || x.url)}" alt="" loading="lazy" referrerpolicy="no-referrer">${x.hd ? `<i class="hdtag">HD</i>` : ""}${x.nome ? `<small>${esc(x.nome)}</small>` : ""}</button>`).join("");
    const ligar = (res) => res.querySelectorAll("[data-u]").forEach(b => b.onclick = () => { const u = safeFoto(b.dataset.u); if (!u) return; foto = u; mostra(); res.querySelectorAll("[data-u]").forEach(x => x.classList.toggle("on", x === b)); });
    const busca = (ph, fn, cls, inicial) => {
      painel.innerHTML = `<div class="urlrow"><input id="fpQ" placeholder="${esc(ph)}" autocomplete="off"><button type="button" class="btn" id="fpGo">Buscar</button></div><div id="fpRes" class="fpres"></div>`;
      const q = painel.querySelector("#fpQ"), res = painel.querySelector("#fpRes");
      const go = async (txt) => {
        if (!navigator.onLine) { res.innerHTML = `<p class="hint">📴 Sem internet.</p>`; return; }
        res.innerHTML = `<p class="hint">Buscando…</p>`;
        try { const l = await fn(txt); res.innerHTML = l.length ? grade(l, cls) : `<p class="hint">Nada encontrado. Tente outro nome (em inglês costuma achar mais).</p>`; ligar(res); }
        catch (e) { res.innerHTML = `<p class="err">Não consegui buscar agora. Tente de novo daqui a pouco.</p>`; }
      };
      painel.querySelector("#fpGo").onclick = () => { const t = q.value.trim(); if (t) go(t); else q.focus(); };
      q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); painel.querySelector("#fpGo").click(); } });
      if (inicial) inicial(res, go);
    };
    root.querySelector('[data-fm="gal"]').onclick = () => {
      marca("gal"); painel.innerHTML = `<p class="hint">Escolha uma foto do seu PC ou celular. Ela é cortada em círculo.</p>`;
      const f = $("#file"); f.value = "";
      f.onchange = async () => { if (!f.files[0]) return; try { foto = await imageToAvatar(f.files[0]); mostra(); painel.innerHTML = `<p class="hint">✅ Foto pronta. Toque em Salvar.</p>`; } catch (e) { painel.innerHTML = `<p class="err">Não consegui usar essa imagem.</p>`; } };
      f.click();
    };
    root.querySelector('[data-fm="per"]').onclick = () => {
      marca("per");
      busca("Nome do personagem (ex.: Sung Jinwoo, Luffy)", buscaPersonagens, "fpopt", async (res) => {
        res.innerHTML = `<p class="hint">Carregando personagens dos mangás da sua estante…</p>`;
        try {
          const l = await personagensDaEstante();
          res.innerHTML = l.length ? `<p class="hint fpsub">Dos mangás da sua estante:</p>${grade(l, "fpopt")}` : `<p class="hint">Busque pelo nome do personagem. (Para sugestões automáticas, vincule seus mangás ao catálogo.)</p>`;
          ligar(res);
        } catch (e) { res.innerHTML = `<p class="hint">Busque pelo nome do personagem.</p>`; }
      });
    };
    root.querySelector('[data-fm="gif"]').onclick = () => {
      marca("gif");
      if (!temBuscaGif()) { painel.innerHTML = `<p class="hint">A busca de GIF não está disponível nesta versão.</p>`; return; }
      busca("Buscar GIF (ex.: sung jinwoo)", buscaGifs, "fpopt gif", null);
      painel.insertAdjacentHTML("beforeend", `<p class="vgcred">GIFs: Powered by GIPHY · KLIPY</p>`);
    };
    root.querySelector("#fpSave").onclick = async () => {
      if (foto && foto !== safeFoto(p.foto)) {
        const sb = root.querySelector("#fpSave"); sb.disabled = true; sb.textContent = "Verificando a foto…";
        const r = await verificarImagem(foto);
        sb.disabled = false; sb.textContent = "Salvar";
        if (r === "adulto") { toast("Essa foto parece ter conteúdo adulto e não pode ser usada no perfil (todos veem). Escolha outra.", 6000); return; }
      }
      try { await setDoc(doc(db, "perfis", currentUser.uid), perfilData({ foto })); myProfile = { ...myProfile, foto }; updateMeBtn(); toast("Foto atualizada!"); openPeople("perfil"); }
      catch (x) { toast("Não foi possível salvar a foto. Verifique a internet.", 4000); }
    };
  }, { wide: true });
}

// ---------- copiar a imagem de um card de outra pessoa para um card meu ----------
function openCopiarImagem(de, apelido) {
  const img = safeCover(de.cover); if (!img) return;
  const mesma = (x) => (de.catId && x.catId === de.catId) || norm(x.title) === norm(de.title);
  // a mesma obra vem primeiro (e já marcada); depois o resto em ordem alfabética
  const meus = [...items.values()].sort((a, b) => (mesma(b) ? 1 : 0) - (mesma(a) ? 1 : 0) || a.title.localeCompare(b.title, "pt"));
  let escolhido = (meus.find(mesma) || {}).id || "";
  openModal(`
    <div class="mhead"><h2>Copiar imagem</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody">
      <div class="cimtopo"><img src="${esc(img)}" alt="" referrerpolicy="no-referrer"><p>Imagem do card <b>${esc(de.title)}</b>${apelido ? ` de @${esc(apelido)}` : ""}.<br>Escolha qual card seu vai receber essa imagem.</p></div>
      <input id="cimQ" class="einp" placeholder="Buscar na sua estante" autocomplete="off">
      <div id="cimLista" class="cimlista"></div>
      <div class="cimbts"><button type="button" class="btn" data-x>Cancelar</button><button type="button" class="btn primary" id="cimOk">Trocar a imagem</button></div>
    </div>`, (root) => {
    const lista = root.querySelector("#cimLista"), q = root.querySelector("#cimQ"), ok = root.querySelector("#cimOk");
    const pintar = () => {
      const t = norm(q.value.trim());
      const ls = meus.filter(x => !t || norm(x.title).includes(t) || norm(x.titulo2 || "").includes(t));
      lista.innerHTML = ls.length ? ls.map(x => `<button type="button" class="cimop${x.id === escolhido ? " on" : ""}" data-id="${esc(x.id)}">${safeCover(x.cover) ? `<img src="${esc(safeCover(x.cover))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="cimsem"></span>`}<b>${esc(x.title)}</b>${mesma(x) ? `<small>Mesma obra</small>` : ""}</button>`).join("")
        : `<p class="hint">Nenhum card com esse nome.</p>`;
      lista.querySelectorAll("[data-id]").forEach(b => b.onclick = () => { escolhido = b.dataset.id; lista.querySelectorAll("[data-id]").forEach(x => x.classList.toggle("on", x === b)); ok.disabled = false; });
      ok.disabled = !escolhido;
    };
    q.addEventListener("input", pintar); pintar();
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = voltarModal);
    ok.onclick = async () => {
      const alvo = items.get(escolhido); if (!alvo) return;
      ok.disabled = true; ok.textContent = "Verificando a imagem…";
      if ((await verificarImagem(img)) === "adulto") { ok.disabled = false; ok.textContent = "Trocar a imagem"; toast("Essa imagem parece ter conteúdo adulto e não pode ser usada.", 4500); return; }
      const patch = { cover: img }; commit(alvo.id, patch);
      const n = items.get(alvo.id); if (n && n.capa18) { delete n.capa18; scheduleWrite(alvo.id); }
      toast(`Imagem trocada no card ${alvo.title}!`, 3000); voltarModal();
    };
  });
}

// ---------- estante de outra pessoa (só leitura) ----------
async function refreshVisitAval(mid) {
  if (!ui.visit) return;
  const d = await getDoc(doc(db, "users", ui.visit.uid, "avaliacoes", mid));
  ui.visit.avals[mid] = d.exists() ? ((d.data() || {}).notas || {}) : {};
}
async function openVisit(uid, apelido, foto) {
  const volta = navAtual ? { f: navAtual, pilha: [...navPilha], alto: navAlto } : (ui.visit && ui.visit.volta) || null;
  closeModal();
  ui.visit = { uid, apelido, foto: foto || "", items: new Map(), avals: {}, loading: true, volta };
  $("#visitBack").textContent = volta ? "‹ Voltar" : "← Minha estante";
  ui.filter = "todos"; window.scrollTo(0, 0); render();
  try {
    const [ms, av, pf] = await Promise.all([getDocs(collection(db, "users", uid, "mangas")), getDocs(collection(db, "users", uid, "avaliacoes")), getDoc(doc(db, "perfis", uid))]);
    if (!ui.visit || ui.visit.uid !== uid) return;
    ui.visit.perfil = pf.exists() ? (pf.data() || {}) : { apelido };
    ms.forEach(d => ui.visit.items.set(d.id, { id: d.id, ...d.data() }));
    av.forEach(d => { ui.visit.avals[d.id] = (d.data() || {}).notas || {}; });
    ui.visit.loading = false; render();
  } catch (e) {
    toast("Essa estante não está disponível (o perfil pode ter ficado privado).", 4000); closeVisit();
  }
}
function closeVisit() {
  const v = ui.visit && ui.visit.volta;
  ui.visit = null; ui.filter = "todos"; window.scrollTo(0, 0); render();
  if (v) { navPilha = v.pilha; navAlto = v.alto; navManter = true; v.f(); }
}

// ---------- suporte ----------
function openSupport() {
  openModal(`
    <form id="supF">
      <div class="mhead"><h2>🛠️ Reportar problema</h2><button type="button" class="icon-btn" data-x>✕</button></div>
      <div class="mbody">
        <p class="hint">Conte o que aconteceu e o que você estava fazendo. A versão do app e o tipo de aparelho vão junto automaticamente.</p>
        <label class="f">O que aconteceu?<textarea name="t" maxlength="1000" rows="6" required placeholder="Ex.: ao trocar a capa no celular, o app fechou sozinho."></textarea></label>
      </div>
      <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="submit" class="btn primary">Enviar</button></div>
    </form>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelector("#supF").addEventListener("submit", async (e) => {
      e.preventDefault();
      const texto = e.target.t.value.trim().slice(0, 1000); if (!texto) return;
      const plataforma = isNativeApp ? "Android" : window.estanteNative ? "Windows" : "Navegador";
      try {
        await addDoc(collection(db, "suporte"), { texto, uid: currentUser.uid, email: String(currentUser.email || ""), apelido: (myProfile && myProfile.apelido) || "", versao: String(window.APP_VERSION || 0), plataforma, criadoEm: Date.now(), resolvido: false });
        closeModal(); toast("Enviado! Obrigado por avisar. 🙌", 3500);
      } catch (x) { toast("Não foi possível enviar agora. Tente de novo com internet."); }
    });
  });
}
function openReports() {
  let un = null;
  openModal(`
    <div class="mhead"><h2>🛠️ Relatos</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody"><div id="rlist" class="menu-list"><div class="hint">Carregando…</div></div></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const rl = root.querySelector("#rlist");
    un = onSnapshot(collection(db, "suporte"), (snap) => {
      const l = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.resolvido - b.resolvido) || (b.criadoEm || 0) - (a.criadoEm || 0));
      rl.innerHTML = l.length ? l.map(r => `
        <div class="report ${r.resolvido ? "done" : ""}" data-id="${esc(r.id)}">
          <div class="rmeta">${r.resolvido ? "✅" : "🟠"} <b>${esc(r.apelido ? "@" + r.apelido : r.email)}</b> · ${esc(r.plataforma)} · v1.${esc(r.versao)} · ${new Date(r.criadoEm || 0).toLocaleString("pt-BR")}</div>
          <div class="rtext">${esc(r.texto)}</div>
          <div class="ract">${r.resolvido ? "" : `<button class="mini" data-r="ok">✓ Resolvido</button>`}<button class="mini" data-r="del" style="color:var(--red)">Apagar</button></div>
        </div>`).join("") : `<div class="hint">Nenhum relato. 🎉</div>`;
    }, () => { rl.innerHTML = `<div class="err">Sem permissão para ver os relatos.</div>`; });
    rl.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-r]"); if (!b) return;
      const id = b.closest("[data-id]").dataset.id;
      try {
        if (b.dataset.r === "ok") await updateDoc(doc(db, "suporte", id), { resolvido: true });
        else { if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Apagar?"; return; } await deleteDoc(doc(db, "suporte", id)); }
      } catch (x) { toast("Não foi possível alterar."); }
    });
    return () => { if (un) un(); };
  });
}

// ---------- denúncias ----------
const MOTIVOS_DEN = { capa: "Capa imprópria (conteúdo adulto ou violento)", nome: "Nome ofensivo", comentario: "Comentário ofensivo", spam: "Spam ou propaganda", outro: "Outro motivo" };
function openDenuncia(visit, mid, it) {
  openModal(`
    <form id="denF">
      <div class="mhead"><h2>🚩 Denunciar</h2><button type="button" class="icon-btn" data-x>✕</button></div>
      <div class="mbody">
        <p class="hint" style="margin-top:0">Denunciando <b>${esc(it.title)}</b> na estante de <b>@${esc(visit.apelido)}</b>. A pessoa não fica sabendo quem denunciou.</p>
        <div class="menu-list">${Object.entries(MOTIVOS_DEN).map(([k, v], i) => `<label class="chk"><input type="radio" name="m" value="${k}" ${i ? "" : "checked"}> <span>${v}</span></label>`).join("")}</div>
        <label class="f">Detalhes (opcional)<textarea name="t" maxlength="300" rows="3" placeholder="Conte o que está errado."></textarea></label>
      </div>
      <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="submit" class="btn primary">Enviar denúncia</button></div>
    </form>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelector("#denF").addEventListener("submit", async (e) => {
      e.preventDefault();
      const me = currentUser.uid, sb = e.target.querySelector("[type=submit]"); sb.disabled = true;
      const den = { de: me, apelidoDe: String((myProfile && myProfile.apelido) || "").slice(0, 30), alvo: visit.uid, alvoApelido: String(visit.apelido || "").slice(0, 30),
        mangaId: mid, titulo: String(it.title || "").slice(0, 120), motivo: e.target.m.value, texto: e.target.t.value.trim().slice(0, 300), criadoEm: Date.now(), resolvido: false };
      try { await setDoc(doc(db, "denuncias", `${me}_${visit.uid}_${mid}`), den); closeModal(); toast("Denúncia enviada. Obrigado por ajudar a manter a comunidade legal! 🙌", 4000); }
      catch (x) { sb.disabled = false; toast(x.code === "permission-denied" ? "Você já denunciou este mangá. Ele está em análise." : "Não foi possível enviar agora. Verifique a internet.", 4500); }
    });
  });
}
function openDenuncias() {
  let un = null;
  openModal(`
    <div class="mhead"><h2>🚩 Denúncias</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody"><div id="dlist" class="menu-list"><div class="hint">Carregando…</div></div></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const dl = root.querySelector("#dlist");
    let lista = [];
    un = onSnapshot(collection(db, "denuncias"), (snap) => {
      lista = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.resolvido - b.resolvido) || (b.criadoEm || 0) - (a.criadoEm || 0));
      // quantas pessoas denunciaram o mesmo mangá
      const conta = {}; lista.forEach(r => { const k = r.alvo + "/" + r.mangaId; conta[k] = (conta[k] || 0) + (r.resolvido ? 0 : 1); });
      dl.innerHTML = lista.length ? lista.map(r => r.tipo === "forum" ? `
        <div class="report ${r.resolvido ? "done" : ""}" data-id="${esc(r.id)}">
          <div class="rmeta">${r.resolvido ? "✅" : "🚩"} <b>Fórum · ${esc(nomeSala(r.sala))}</b> · mensagem de <b>@${esc(r.alvoApelido || "?")}</b>${!r.resolvido && conta[r.alvo + "/" + r.mangaId] > 1 ? ` · <b style="color:var(--red)">${conta[r.alvo + "/" + r.mangaId]} denúncias</b>` : ""}</div>
          <div class="rmeta">${esc(MOTIVOS_FORUM[r.motivo] || MOTIVOS_DEN[r.motivo] || r.motivo)} · por @${esc(r.apelidoDe || "?")} · ${new Date(r.criadoEm || 0).toLocaleString("pt-BR")}</div>
          ${r.trecho ? `<div class="rtext">“${esc(r.trecho)}”</div>` : ""}${r.texto ? `<div class="rtext">${esc(r.texto)}</div>` : ""}
          <div class="ract"><button class="mini" data-r="apmsg">Apagar mensagem</button><span class="silwrap"><button class="mini" data-r="sil">Silenciar ▾</button></span>${r.resolvido ? "" : `<button class="mini" data-r="ok">✓ Resolvido</button>`}<button class="mini" data-r="del" style="color:var(--red)">Apagar</button></div>
        </div>` : `
        <div class="report ${r.resolvido ? "done" : ""}" data-id="${esc(r.id)}">
          <div class="rmeta">${r.resolvido ? "✅" : "🚩"} <b>${esc(r.titulo)}</b> · estante de <b>@${esc(r.alvoApelido || "?")}</b>${!r.resolvido && conta[r.alvo + "/" + r.mangaId] > 1 ? ` · <b style="color:var(--red)">${conta[r.alvo + "/" + r.mangaId]} denúncias</b>` : ""}</div>
          <div class="rmeta">${esc(MOTIVOS_DEN[r.motivo] || r.motivo)} · por @${esc(r.apelidoDe || "?")} · ${new Date(r.criadoEm || 0).toLocaleString("pt-BR")}</div>
          ${r.texto ? `<div class="rtext">${esc(r.texto)}</div>` : ""}
          <div class="ract"><button class="mini" data-r="ver">Ver estante</button>${r.resolvido ? "" : `<button class="mini" data-r="ok">✓ Resolvido</button>`}<button class="mini" data-r="del" style="color:var(--red)">Apagar</button></div>
        </div>`).join("") : `<div class="hint">Nenhuma denúncia. 🎉</div>`;
    }, () => { dl.innerHTML = `<div class="err">Sem permissão para ver as denúncias.</div>`; });
    dl.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-r]"); if (!b) return;
      const id = b.closest("[data-id]").dataset.id, r = lista.find(x => x.id === id); if (!r) return;
      try {
        if (b.dataset.r === "ver") { openVisit(r.alvo, r.alvoApelido, ""); return; }
        if (b.dataset.r === "apmsg") {
          if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Apagar mesmo?"; return; }
          await updateDoc(doc(ehPublica(r.sala) ? collection(db, "forum", r.sala, "msgs") : collection(db, "salas", r.sala, "msgs"), r.msgId), { apagada: true, texto: "", gif: deleteField() });
          await updateDoc(doc(db, "denuncias", id), { resolvido: true }).catch(() => {});
          toast("Mensagem apagada."); return;
        }
        if (b.dataset.r === "sil") {
          const w = b.closest(".silwrap"); const aberto = w.querySelector(".silmenu");
          dl.querySelectorAll(".silmenu").forEach(x => x.remove()); if (aberto) return;
          w.insertAdjacentHTML("beforeend", `<div class="silmenu">${[["5 minutos", 5], ["1 hora", 60], ["24 horas", 1440], ["7 dias", 10080]].map(([l, m]) => `<button class="mini" data-r="silt" data-min="${m}">${l}</button>`).join("")}<button class="mini" data-r="silt" data-min="0">Tirar silêncio</button></div>`);
          return;
        }
        if (b.dataset.r === "silt") {
          const min = Number(b.dataset.min);
          await setDoc(doc(db, "forumUsers", r.alvo), { silenciadoAte: min ? new Date(Date.now() + min * 60e3) : deleteField() }, { merge: true });
          dl.querySelectorAll(".silmenu").forEach(x => x.remove());
          toast(min ? `@${r.alvoApelido} silenciado por ${b.textContent}.` : `@${r.alvoApelido} pode escrever de novo.`, 3500); return;
        }
        if (b.dataset.r === "ok") await updateDoc(doc(db, "denuncias", id), { resolvido: true });
        else { if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Apagar?"; return; } await deleteDoc(doc(db, "denuncias", id)); }
      } catch (x) { toast("Não foi possível alterar."); }
    });
    return () => { if (un) un(); };
  });
}

// aviso do card: explica o problema e leva ao editor
function avisoCard(id, tipo) {
  const it = items.get(id); if (!it) return;
  const img = tipo === "warnimg";
  openModal(`
    <div class="mhead"><h2>⚠️ ${img ? "Capa com problema" : "Link com problema"}</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody"><p style="margin:0;line-height:1.5">${img
      ? `A imagem da capa de <b>${esc(it.title)}</b> não abriu. O site de onde ela veio pode ter tirado a imagem do ar. Troque por outra (galeria, link ou “Buscar imagem”).`
      : `O link de <b>${esc(it.title)}</b> não está funcionando há pelo menos 2 dias: a página não existe mais ou o site não responde. Confira o endereço e coloque o link novo.`}</p>
      ${img ? "" : `<p class="hint" style="margin:8px 0 0">Link atual: ${esc(fixLink(it.link))}</p>`}</div>
    <div class="mfoot"><span class="grow"></span><button type="button" class="btn ghost" data-x>Agora não</button><button type="button" class="btn primary" id="avGo">${img ? "Trocar capa" : "Editar link"}</button></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    root.querySelector("#avGo").onclick = () => {
      openEditor(id, { ficha: true, mais: true });
      setTimeout(() => { const el = document.querySelector(img ? "#ed .ecapa" : '#ed [name="link"]'); if (el) { el.scrollIntoView({ block: "center" }); if (!img) el.focus(); } }, 120);
    };
  });
}

// ---------- capas do MangaDex no Android ----------
// dentro do app Android as imagens do MangaDex não abrem pelo WebView; o app baixa pelo caminho nativo e mostra.
// se mesmo assim não abrir, nas listas de busca aparece a inicial da obra no lugar do ícone quebrado.
const capaMD = new Map();
const iniciaisCapa = (img) => { const t = (img.closest("[data-i],.catchosen,.lpitem,.catitem") || {}).textContent || "?"; return esc(t.trim().charAt(0).toUpperCase() || "?"); };
function capaReserva(img) {
  if (!img.isConnected) return;
  if (img.closest(".catitem,.lpitem,.catchosen")) img.outerHTML = `<span class="nocapa">${iniciaisCapa(img)}</span>`;
  else if (img.dataset.md === "tentando") { img.dataset.md = "falhou"; img.dispatchEvent(new Event("error")); }
}
document.addEventListener("error", (e) => {
  const img = e.target; if (!img || img.tagName !== "IMG" || img.dataset.md === "falhou") return;
  const src = img.getAttribute("src") || "";
  const nh = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorHttp;
  if (!/^https:\/\/uploads\.mangadex\.org\//.test(src) || !nh) { if (img.closest(".catitem,.lpitem,.catchosen")) capaReserva(img); else if (img.closest(".rkc")) rkIniciais(img); return; }
  if (img.dataset.md === "tentando") return;
  img.dataset.md = "tentando";
  const ja = capaMD.get(src);
  const job = ja || nh.request({ url: src, method: "GET", responseType: "blob", headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36" } })
    .then(r => { if (r.status >= 400 || typeof r.data !== "string" || r.data.length < 200) throw new Error("capa"); return "data:image/jpeg;base64," + r.data; });
  if (!ja) { capaMD.set(src, job); job.catch(() => capaMD.delete(src)); }
  job.then(d => { if (img.isConnected) { img.dataset.md = "ok"; img.src = d; } }).catch(() => { if (img.closest(".rkc")) rkIniciais(img); else capaReserva(img); });
}, true);

// ---------- eventos ----------
$("#grid").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-act]"); if (!btn) return;
  const id = btn.closest(".card").dataset.id;
  const act = btn.dataset.act;
  if (ui.visit) {                       // estante de outra pessoa: só ver detalhes e abrir o site
    const cv = btn.closest(".cover");
    if (cv && cv.classList.contains("borrado")) { e.preventDefault(); cv.classList.remove("borrado"); return; }   // 18+: primeiro toque revela
    if (act === "info") { e.preventDefault(); openInfo(id); }
    return;
  }
  const it = items.get(id); if (!it) return;
  const c = Number(it.chapter) || 0;
  if (act === "read") {
    if (leitorDisponivel()) {
      e.preventDefault(); const href = btn.getAttribute("href");
      // Manga Dash não abre dentro do app no PC: vai direto para o navegador do computador (Chrome)
      const site = SITES_LEITURA.find(x => String(href || "").startsWith(x.url));
      if (window.estanteNative && site && BARRAM_NO_PC.includes(site.id)) { window.open(href, "_blank"); markSeen(id); return; }   // só no PC; no celular abre no app
      (async () => {
        const ok = await abrirLeitor(id, href);
        if (!ok) window.open(href, "_blank");
      })();
      return;
    }
    markSeen(id); return;
  }
  if (act === "info") { e.preventDefault(); openInfo(id); return; }
  if (act === "warnimg" || act === "warnlink") { e.preventDefault(); e.stopPropagation(); avisoCard(id, act); return; }
  if (act === "vis") { e.preventDefault(); trocarPrivado(id, !it.privado); return; }
  if (act === "plus") commit(id, { chapter: capVizinho(it, 1), lastReadAt: Date.now() });
  else if (act === "minus") { if (c > 0) commit(id, { chapter: capVizinho(it, -1), lastReadAt: Date.now() }); }
  else if (act === "goto") openGoto(id);
  else if (act === "edit") openEditor(id);
});
// ---------- arrastar para ordenar: segurar a capa (clique seguro no PC, toque longo no celular) ----------
// Em qualquer filtro (cada um com a sua ordem), sem busca e só na ordenação "Minha ordem".
const podeArrastar = () => !ui.visit && !ui.q.trim() && loaded;
function flipCards(grid, mover) {
  const cards = [...grid.children], antes = new Map(cards.map(c => [c, c.getBoundingClientRect()]));
  mover();
  for (const c of cards) {
    if (c === arrasto.card) continue;
    const a = antes.get(c), b = c.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
    if (!dx && !dy) continue;
    c.style.transition = "none"; c.style.transform = `translate(${dx}px,${dy}px)`;
    requestAnimationFrame(() => { c.style.transition = "transform .18s ease"; c.style.transform = ""; });
  }
}
function arrastoMover(x, y) {
  const A = arrasto; if (!A) return;
  A.x = x; A.y = y;
  A.clone.style.transform = `translate(${x - A.dx}px,${y - A.dy}px) scale(1.06) rotate(-1.2deg)`;
  // enquanto os cards ainda deslizam, não troca de novo (era isso que fazia tremer)
  if (A.trava && performance.now() < A.trava) return;
  const alvo = document.elementFromPoint(x, y), card = alvo && alvo.closest("#grid > .card");
  if (!card || card === A.card) return;
  // só troca com o dedo/mouse no miolo do card, longe das bordas
  const r = card.getBoundingClientRect();
  if (x < r.left + r.width * 0.15 || x > r.right - r.width * 0.15 || y < r.top + r.height * 0.12 || y > r.bottom - r.height * 0.12) return;
  const grid = $("#grid"), lista = [...grid.children], iA = lista.indexOf(A.card), iB = lista.indexOf(card);
  // o card arrastado toma o lugar do card de baixo (fica onde o dedo está, então não volta)
  flipCards(grid, () => grid.insertBefore(A.card, iA < iB ? card.nextSibling : card));
  A.trava = performance.now() + 190;
}
function arrastoRolar() {
  const A = arrasto; if (!A) return;
  const m = 70, h = window.innerHeight; let v = 0;
  if (A.y < m) v = -Math.ceil((m - A.y) / 5); else if (A.y > h - m) v = Math.ceil((A.y - (h - m)) / 5);
  if (v) { const y0 = window.scrollY; window.scrollBy(0, v); if (window.scrollY !== y0) arrastoMover(A.x, A.y); }
  A.raf = requestAnimationFrame(arrastoRolar);
}
function arrastoIniciar(card, x, y) {
  if (ui.filter === "fav") return;   // em Favoritos não muda a ordem (ela é a mesma do Todos)
  const r = card.getBoundingClientRect(), clone = card.cloneNode(true);
  clone.classList.add("card-voando"); clone.classList.remove("entra");
  clone.style.width = r.width + "px"; clone.style.height = r.height + "px"; clone.style.left = "0px"; clone.style.top = "0px";
  document.body.appendChild(clone);
  card.classList.add("card-vaga");
  const antes = [...$("#grid").children].map(c => c.dataset.id);
  arrasto = { card, clone, dx: x - r.left, dy: y - r.top, x, y, antes, adiado: false, raf: 0 };
  document.body.classList.add("arrastando");
  try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
  arrastoMover(x, y); arrasto.raf = requestAnimationFrame(arrastoRolar);
}
function arrastoSoltar() {
  const A = arrasto; if (!A) return;
  cancelAnimationFrame(A.raf);
  const r = A.card.getBoundingClientRect();
  A.clone.style.transition = "transform .16s ease"; A.clone.style.transform = `translate(${r.left}px,${r.top}px)`;
  setTimeout(() => { A.clone.remove(); A.card.classList.remove("card-vaga"); }, 170);
  document.body.classList.remove("arrastando");
  arrasto = null; arrastouAgora = true; setTimeout(() => { arrastouAgora = false; }, 400);
  const ids = [...$("#grid").children].map(c => c.dataset.id);
  if (ids.join("|") === A.antes.join("|")) { if (A.adiado) render(); return; }
  // grava a posição (de 1000 em 1000) só da ordem do filtro em que arrastou
  const agora = Date.now(), f = ui.filter;
  ids.forEach((id, i) => {
    const it = items.get(id), o = (i + 1) * 1000; if (!it) return;
    if (f === "todos") { if (it.ordem !== o) { items.set(id, { ...it, ordem: o, updatedAt: agora }); scheduleWrite(id); } }
    else if (it.ordemS !== o || it.ordemSt !== f) { items.set(id, { ...it, ordemS: o, ordemSt: f, updatedAt: agora }); scheduleWrite(id); }
  });
  render();
}
$("#grid").addEventListener("pointerdown", (e) => {
  if (arrasto || !podeArrastar() || (e.pointerType === "mouse" && e.button !== 0)) return;
  if (e.target.closest("button, a")) return;
  const cv = e.target.closest(".cover"), card = cv && cv.closest("#grid > .card");
  if (!card || card.classList.contains("esq")) return;
  const x0 = e.clientX, y0 = e.clientY; let x = x0, y = y0;
  const timer = setTimeout(() => {
    fim(); if (!podeArrastar()) return;
    // fora da "Minha ordem": o card dá um sinal de que ia mexer, trava e explica
    if (ui.sort !== "meu") {
      card.classList.remove("card-trava"); void card.offsetWidth; card.classList.add("card-trava");
      setTimeout(() => card.classList.remove("card-trava"), 500);
      try { navigator.vibrate && navigator.vibrate([10, 40, 10]); } catch (x2) {}
      arrastouAgora = true;   // o clique ao soltar não abre o editor
      window.addEventListener("pointerup", () => setTimeout(() => { arrastouAgora = false; }, 400), { once: true });
      toast("", 3500); $("#toast").innerHTML = "Para mover os cards, escolha o filtro <b>Minha ordem</b>.";
      return;
    }
    arrastoIniciar(card, x, y); ligar();
  }, e.pointerType === "mouse" ? 300 : 420);
  const pre = (ev) => { x = ev.clientX; y = ev.clientY; if (Math.hypot(x - x0, y - y0) > 8) fim(); };
  const fim = () => { clearTimeout(timer); window.removeEventListener("pointermove", pre); window.removeEventListener("pointerup", fim); window.removeEventListener("pointercancel", fim); };
  window.addEventListener("pointermove", pre); window.addEventListener("pointerup", fim); window.addEventListener("pointercancel", fim);
  // durante o arraste: segue o dedo/mouse e trava a rolagem da página pelo toque
  const mover = (ev) => arrastoMover(ev.clientX, ev.clientY);
  const travaToque = (ev) => { if (arrasto) ev.preventDefault(); };
  const soltar = () => { window.removeEventListener("pointermove", mover); window.removeEventListener("pointerup", soltar); window.removeEventListener("pointercancel", soltar); window.removeEventListener("touchmove", travaToque); arrastoSoltar(); };
  const ligar = () => { window.addEventListener("pointermove", mover); window.addEventListener("pointerup", soltar); window.addEventListener("pointercancel", soltar); window.addEventListener("touchmove", travaToque, { passive: false }); };
});
// o clique que termina um arraste não abre o editor
$("#grid").addEventListener("click", (e) => { if (arrastouAgora) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
$("#grid").addEventListener("contextmenu", (e) => { if (e.target.closest(".cover") && (arrasto || e.pointerType !== "mouse")) e.preventDefault(); });
$("#chips").addEventListener("click", (e) => { const b = e.target.closest("[data-f]"); if (!b) return; ui.filter = b.dataset.f; render(); });
$("#q").addEventListener("input", (e) => { ui.q = e.target.value; render(); });
$("#sort").addEventListener("change", (e) => { salvarOrdenacao(e.target.value); render(); });
$("#addBtn").addEventListener("click", () => openEditor(null));
$("#empty").addEventListener("click", (e) => { if (e.target.id === "emptyAdd") openEditor(null); });
$("#menuBtn").addEventListener("click", openMenu);
{ const lg = document.querySelector("#appScreen header .logo"); if (lg) { lg.classList.add("logo-inicio"); lg.title = "Início"; lg.addEventListener("click", irParaInicio); } }
$("#peopleBtn").addEventListener("click", () => openPeople("perfil"));
// ---------- Aparência (por aparelho): cards por linha, tamanho do texto e tema ----------
const APAR_KEY = "estante-aparencia-v1";
const APAR = { pc: [4, 6, 8, 12], cel: [2, 3, 4, 5], texto: { normal: ["Normal", 1], grande: ["Grande", 1.15], extra: ["Extra grande", 1.3] }, tema: { sistema: "Do sistema", claro: "Claro", escuro: "Escuro" } };
let apar = {};
try { apar = JSON.parse(localStorage.getItem(APAR_KEY) || "{}") || {}; } catch (e) { apar = {}; }
const modoTela = () => window.matchMedia("(max-width: 520px)").matches ? "cel" : "pc";
function aplicarAparencia() {
  const h = document.documentElement, modo = modoTela();
  const cols = modo === "cel" ? apar.colsCel : apar.colsPC;
  if (cols && APAR[modo].includes(cols)) { h.dataset.cols = cols; h.style.setProperty("--cols", cols); }
  else { delete h.dataset.cols; h.style.removeProperty("--cols"); }
  // cards bem pequenos: esconde o rodapé e compacta (celular 4-5, PC 12)
  h.classList.toggle("dens-alta", !!cols && ((modo === "cel" && cols >= 4) || (modo === "pc" && cols >= 12)));
  const z = (APAR.texto[apar.texto] || APAR.texto.normal)[1];
  document.body.style.zoom = z === 1 ? "" : String(z);
  // alguns navegadores aumentam também a altura "100vh" com o zoom: mede e compensa só quando precisa
  let fator = 1;
  if (z !== 1) { const pr = document.createElement("div"); pr.style.cssText = "position:fixed;top:0;left:0;width:1px;height:100vh;visibility:hidden"; document.body.appendChild(pr); const alt = pr.getBoundingClientRect().height; pr.remove(); if (alt > window.innerHeight * 1.05) fator = z; }
  h.style.setProperty("--z", String(fator));
  if (apar.tema === "claro" || apar.tema === "escuro") h.dataset.tema = apar.tema; else delete h.dataset.tema;
}
const salvarAparencia = () => { try { localStorage.setItem(APAR_KEY, JSON.stringify(apar)); } catch (e) {} aplicarAparencia(); };
aplicarAparencia();
window.matchMedia("(max-width: 520px)").addEventListener("change", aplicarAparencia);
// capas das miniaturas da Aparência: as da própria estante; sem nenhuma, as mais lidas do ranking; sem internet, as iniciais
async function capasDaPrevia() {
  const minhas = [...items.values()].filter(it => it && it.cover && !it.removido).map(it => ({ c: capaCard(it) || it.cover, t: it.title }));
  if (minhas.length) return minhas;
  try {
    const d = await getDoc(doc(db, "ranking", "todos"));
    const l = ((d.exists() && d.data().maisLidos) || []).filter(x => /^https?:/.test(String(x.capa || ""))).slice(0, 24).map(x => ({ c: x.capa, t: x.titulo }));
    if (l.length) return l;
  } catch (e) {}
  return [];
}
function openAparencia() {
  const modo = modoTela(), chaveCols = modo === "cel" ? "colsCel" : "colsPC", padrao = modo === "cel" ? 3 : 6;
  const pc = modo === "pc";
  openModal(`
    <div class="mhead"><h2>Aparência</h2><button type="button" class="icon-btn" data-x>✕</button></div>
    <div class="mbody ap2">
      <p class="ap2h">Vale só para este aparelho. Toque na estante que mais combina com você.</p>
      <div class="ap2sec"><span class="ap2tag">MANGÁS POR LINHA</span>
        <div class="ap2tiles ${pc ? "pc" : ""}" data-k="cols">${APAR[modo].map(n => `<button type="button" class="ap2tile" data-v="${n}"><div class="ap2scr"><div class="ap2g" style="--n:${n}"></div></div><span class="ap2num">${n}<small>${n === padrao ? "padrão" : "por linha"}</small></span></button>`).join("")}</div></div>
      <div class="ap2sec ap2tx"><span class="ap2tag">TAMANHO DO TEXTO</span>
        <div class="ap2tiles t3" data-k="texto">${Object.entries(APAR.texto).map(([k, v]) => `<button type="button" class="ap2tile" data-v="${k}"><div class="ap2card"><span class="ap2cc"></span><span class="ap2ct"><b style="font-size:${(12 * v[1]).toFixed(1)}px"></b><i style="font-size:${(10.5 * v[1]).toFixed(1)}px">Cap. 214</i></span></div><span class="ap2num">${v[0]}</span></button>`).join("")}</div></div>
    </div>
    <div class="mfoot"><button type="button" class="btn ghost" id="aparReset">Voltar ao padrão</button><span class="grow"></span><button type="button" class="btn primary" data-x>Pronto</button></div>`, (root) => {
    root.querySelectorAll("[data-x]").forEach(b => b.onclick = closeModal);
    const marca = () => {
      const atual = { cols: String(apar[chaveCols] || padrao), texto: apar.texto || "normal" };
      root.querySelectorAll(".ap2tiles").forEach(g => g.querySelectorAll(".ap2tile").forEach(b => b.classList.toggle("on", b.dataset.v === atual[g.dataset.k])));
    };
    root.querySelectorAll(".ap2tiles").forEach(g => g.querySelectorAll(".ap2tile").forEach(b => b.onclick = () => {
      const k = g.dataset.k, v = b.dataset.v;
      if (k === "cols") apar[chaveCols] = Number(v); else apar[k] = v;
      salvarAparencia(); marca();
    }));
    root.querySelector("#aparReset").onclick = () => { delete apar[chaveCols]; delete apar.texto; salvarAparencia(); marca(); };
    marca();
    // preenche as miniaturas (repete as capas se forem poucas)
    capasDaPrevia().then(caps => {
      if (!root.isConnected) return;
      const capa = (x) => x && x.c ? `<img src="${esc(x.c)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<i>${esc(iniciaisDe(x && x.t))}</i>`;
      const lista = caps.length ? caps : [{ t: "Minha" }, { t: "Estante" }, { t: "De Mangás" }];
      root.querySelectorAll(".ap2tiles[data-k=cols] .ap2g").forEach(g => {
        const n = Number(g.style.getPropertyValue("--n")), linhas = pc ? ({ 4: 2, 6: 3, 8: 4, 12: 5 })[n] : ({ 2: 2, 3: 3, 4: 4, 5: 5 })[n];
        let h = ""; for (let i = 0; i < n * linhas; i++) h += `<span class="ap2c">${capa(lista[i % lista.length])}</span>`; g.innerHTML = h;
      });
      const um = lista[0];
      root.querySelectorAll(".ap2card").forEach(c => { c.querySelector(".ap2cc").innerHTML = capa(um); c.querySelector("b").textContent = caps.length ? um.t : "Seu mangá"; });
    });
  });
}
$("#aparBtn").addEventListener("click", openAparencia);
// No PC (tela larga), a busca e a ordenação sobem para a barra do logo; no celular ficam embaixo
(function posicionaBusca() {
  const mq = window.matchMedia("(min-width: 1100px)");
  const row = document.querySelector(".tools .row") || document.querySelector(".bar .row");
  const ajusta = () => {
    if (!row) return;
    if (mq.matches) { const sp = document.querySelector(".bar .spacer"); if (row.parentElement !== sp.parentElement) sp.replaceWith(row); row.classList.add("toprow"); }
    else if (row.classList.contains("toprow")) { const sp = document.createElement("div"); sp.className = "spacer"; row.replaceWith(sp); document.querySelector(".tools").prepend(row); row.classList.remove("toprow"); }
  };
  ajusta(); (mq.addEventListener ? mq.addEventListener("change", ajusta) : mq.addListener(ajusta));
})();
$("#bellBtn").addEventListener("click", openBell);
$("#lupaBtn").addEventListener("click", openLupa);
$("#visitBack").addEventListener("click", closeVisit);
window.addEventListener("beforeunload", (e) => { if (leitorAberto) { clearTimeout(leitorAberto.tSalva); gravarLeitura(leitorAberto); } if (pending.size) { for (const id of [...pending.keys()]) { clearTimeout(pending.get(id)); flush(id); } } });
document.addEventListener("visibilitychange", () => { if (document.hidden && leitorAberto) { clearTimeout(leitorAberto.tSalva); gravarLeitura(leitorAberto); } if (document.hidden) for (const id of [...pending.keys()]) { clearTimeout(pending.get(id)); flush(id); } else render(); });

