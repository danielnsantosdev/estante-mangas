// Teste (não muda nada no app): compara o último capítulo em português (sites + aparelhos) com o MangaUpdates.
// Só LÊ o catálogo; o resultado vai para sinopses/diag-mu.json.
import admin from "firebase-admin";
import fs from "node:fs";
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const db = admin.firestore();
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
async function mu(path, body) {
  await espera(1100);
  const r = await fetch("https://api.mangaupdates.com/v1" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) } : { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("http " + r.status);
  return r.json();
}
const cat = (await db.collection("catalogo").get()).docs;
const ap = {}; (await db.collection("capSites").get()).docs.forEach(d => ap[d.id] = d.data() || {});
const alvo = cat.filter(d => { const c = d.data() || {}; return c.capFontes || ap[d.id] || /one piece|stellar sword|eleceed|nano machine|omniscient/i.test(c.titulo || c.nomeEN || ""); }).slice(0, 45);
const out = [];
for (const d of alvo) {
  const c = d.data() || {};
  const nomes = [...new Set([c.nomeEN, c.titulo, c.titulo2, c.nomePT, ...(Array.isArray(c.nomes) ? c.nomes : [])].filter(Boolean))];
  const fontes = { ...(c.capFontes || {}) }; delete fontes.mdx;
  for (const [sid, v] of Object.entries(ap[d.id] || {})) if (v && v.n > 0) fontes["ap_" + sid] = Math.max(fontes["ap_" + sid] || 0, v.n);
  const pt = Object.values(fontes).length ? Math.max(...Object.values(fontes)) : null;
  const linha = { id: d.id, titulo: c.titulo || c.nomeEN, situacao: c.situacao || "", capUlt: c.capUlt || "", pt, fontes, mu: null };
  try {
    let achou = null;
    for (const n of nomes.slice(0, 3)) {
      const s = await mu("/series/search", { search: n, perpage: 8 });
      const alvos = nomes.map(norm);
      achou = (s.results || []).find(x => alvos.includes(norm(x.hit_title)) || alvos.includes(norm(x.record && x.record.title)));
      if (achou) break;
    }
    if (achou) {
      const sr = await mu("/series/" + achou.record.series_id);
      linha.mu = { id: sr.series_id, titulo: sr.title, ultimo: sr.latest_chapter, completo: sr.completed, status: String(sr.status || "").replace(/\s+/g, " ").slice(0, 120), atualizado: sr.last_updated && sr.last_updated.as_string };
    } else linha.mu = { erro: "não achou com o mesmo nome" };
  } catch (e) { linha.mu = { erro: e.message }; }
  if (linha.pt && linha.mu && linha.mu.ultimo) linha.dif = linha.mu.ultimo - linha.pt;
  out.push(linha); console.log(JSON.stringify(linha));
}
fs.mkdirSync("sinopses", { recursive: true });
fs.writeFileSync("sinopses/diag-mu.json", JSON.stringify({ em: new Date().toISOString(), total: out.length, obras: out }, null, 1));
