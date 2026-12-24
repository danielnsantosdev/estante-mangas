// MyAnimeList (lendo as páginas do próprio site): anime e situação de cada obra do catálogo, conferidos aqui no GitHub
// uma vez para todo mundo. O app só lê o resultado na ficha da obra (campos anime e situacao).
//  - anime.st: "anu" (anunciado, ainda não estreou) | "dis" (já saiu episódio) | null (sem anime)
//  - "dis" e situação "Finished"/"Discontinued" não voltam atrás: não são conferidos de novo
// MODO=diag: confere One Piece e Omniscient Reader e grava o resultado em sinopses/diag-mal.json
const admin = require("firebase-admin");
function lerChave(txt) {
  txt = String(txt || "").replace(/^\uFEFF/, "").trim();
  const tentativas = [
    (t) => t,
    (t) => t.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'"),
    (t) => t.replace(/\\\r?\n/g, "\\n"),                                   // "\" + quebra de linha  ->  \n
    (t) => t.replace(/\r?\n(?=[^"]*"(?:[^"]*"[^"]*")*[^"]*$)/g, "\\n"),     // quebra de linha dentro de aspas -> \n
    (t) => t.replace(/\\(?!["\\/bfnrtu])/g, "\\\\"),                       // barra solta -> barra escapada
  ];
  let t = txt;
  for (const f of tentativas) {
    t = f(t);
    try { return JSON.parse(t); } catch (e) {}
  }
  // última tentativa: todas as correções juntas, a partir do original
  t = tentativas.reduce((acc, f) => f(acc), txt);
  return JSON.parse(t);
}
let sa = {};
try { sa = lerChave(process.env.FIREBASE_SA); }
catch (e) { console.error("A chave FIREBASE_SA não pôde ser lida (" + e.message + "). Gere uma nova chave no Firebase e cole o arquivo .json inteiro no segredo."); process.exit(1); }
if (!sa.project_id || !sa.private_key || !sa.client_email) { console.error("A chave FIREBASE_SA está incompleta. Cole o arquivo .json inteiro, do { ao }."); process.exit(1); }
sa.private_key = String(sa.private_key).replace(/\\n/g, "\n");
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const espera = (ms) => new Promise(r => setTimeout(r, ms));
let ultima = 0; const logDiag = [];
// lê a página do próprio MyAnimeList, com calma (uma página a cada 2,5 s)
async function pagina(path) {
  for (let t = 0; t < 3; t++) {
    const falta = 2500 - (Date.now() - ultima); if (falta > 0) await espera(falta);
    ultima = Date.now();
    try {
      const r = await fetch("https://myanimelist.net" + path, { headers: { "User-Agent": "Mozilla/5.0 (compatible; EstanteDeMangas/1.0; +https://github.com/danielnsantosdev/estante-mangas)", "Accept-Language": "en" }, signal: AbortSignal.timeout(25000) });
      if (r.ok) return r.text();
      if (r.status === 404) return "";
      logDiag.push(`${path}: ${r.status}`);
    } catch (e) { logDiag.push(`${path}: ${e.message}`); }
    await espera(5000 * (t + 1));
  }
  throw new Error("MyAnimeList não respondeu: " + path);
}
const statusDe = (h) => { const m = /Status:<\/span>\s*([^<]+)</.exec(h || ""); return m ? m[1].replace(/\s+/g, " ").trim() : ""; };
function adaptacoes(h) {   // animes que adaptam o mangá ("Adaptation"), nos cartões e na tabela de relacionados
  const ids = [];
  for (const m of (h || "").matchAll(/<div class="relation">\s*Adaptation[\s\S]{0,200}?<div class="title">\s*<a href="https:\/\/myanimelist\.net\/anime\/(\d+)/g)) ids.push(+m[1]);
  for (const m of (h || "").matchAll(/>\s*Adaptation:\s*<\/td>([\s\S]*?)<\/ul>/g)) for (const a of m[1].matchAll(/myanimelist\.net\/anime\/(\d+)/g)) ids.push(+a[1]);
  return [...new Set(ids)];
}
// anime de verdade: TV, ONA, OVA, filme ou especial com 5 min ou mais por episódio. PV (trailer), CM (comercial)
// e Music (clipe) nunca contam; vídeo curto (menos de 5 min) também não.
const TIPOS_ANIME = ["TV", "ONA", "OVA", "Movie", "Special", "TV Special"];
const tipoDe = (h) => ((/Type:<\/span>\s*(?:<a[^>]*>)?\s*([^<]+)</.exec(h || "") || [])[1] || "").trim();
const minutosDe = (h) => { const d = (/Duration:<\/span>\s*([^<]+)</.exec(h || "") || [])[1] || ""; if (!d || /unknown/i.test(d)) return null;
  const hr = +((/(\d+)\s*hr/.exec(d) || [])[1] || 0), mi = +((/(\d+)\s*min/.exec(d) || [])[1] || 0), se = +((/(\d+)\s*sec/.exec(d) || [])[1] || 0); return hr * 60 + mi + se / 60; };
const classifDe = (h) => ((/Rating:<\/span>\s*([^<]+)</.exec(h || "") || [])[1] || "").replace(/\s+/g, " ").trim();
const animeValido = (h) => { const t = tipoDe(h), m = minutosDe(h); return TIPOS_ANIME.includes(t) && (m == null || m >= 5); };
async function conferir(mid) {
  const h = await pagina(`/manga/${mid}`);
  const ids = adaptacoes(h);
  let st = null, aid = 0; const classifs = [];
  for (const id of ids.slice(0, 8)) {
    const ha = await pagina(`/anime/${id}`);
    if (!animeValido(ha)) continue;
    const sa = statusDe(ha), cl = classifDe(ha); if (cl && !/none/i.test(cl)) classifs.push(cl);
    if ((sa === "Currently Airing" || sa === "Finished Airing") && st !== "dis") { st = "dis"; aid = id; }
    if (sa === "Not yet aired" && !st) { st = "anu"; aid = id; }
  }
  return { anime: { st, aid }, situacao: statusDe(h), classifAnime: classifs };
}
// ---------- classificação etária: melhor de 3 (MyAnimeList, AniList e a regra dos gêneros do app) ----------
const IDADES = ["Livre", "10+", "12+", "14+", "16+", "18+"];
function idadeMAL(lista) {   // classificação do anime no MyAnimeList (a mais alta entre as adaptações)
  let melhor = -1;
  for (const r of lista || []) {
    const i = /^Rx/i.test(r) ? 5 : /^R\+/.test(r) || /^R\s*-/.test(r) ? 4 : /^PG-13/i.test(r) ? 2 : /^PG/i.test(r) ? 1 : /^G\b/i.test(r) ? 0 : -1;
    if (i > melhor) melhor = i;
  }
  return melhor < 0 ? "" : IDADES[melhor];
}
const TAG16 = ["Gore", "Torture", "Body Horror", "Cannibalism", "Suicide", "Self-Harm", "Rape", "Sexual Abuse", "Drugs", "Nudity"];
const TAG14 = ["Psychological", "Death Game", "War", "Tragedy", "Crime", "Terrorism", "Survival"];
function idadeAniList(m) {   // tags detalhadas do AniList
  if (!m) return "";
  if (m.isAdult) return "18+";
  const tags = (m.tags || []).filter(t => (t.rank || 0) >= 50).map(t => t.name), gen = m.genres || [];
  if (gen.includes("Ecchi") || tags.some(t => TAG16.includes(t))) return "16+";
  if (gen.some(g => ["Horror", "Psychological", "Thriller"].includes(g)) || tags.some(t => TAG14.includes(t))) return "14+";
  if (gen.some(g => ["Action", "Adventure", "Drama", "Romance", "Supernatural", "Mystery", "Fantasy", "Sci-Fi"].includes(g))) return "12+";
  return gen.length ? "10+" : "";
}
function melhorDe3(votos) {
  const v = votos.filter(x => IDADES.includes(x)); if (!v.length) return "";
  const cont = {}; for (const x of v) cont[x] = (cont[x] || 0) + 1;
  const dois = Object.keys(cont).find(k => cont[k] >= 2); if (dois) return dois;
  const ord = v.map(x => IDADES.indexOf(x)).sort((a, b) => a - b);
  return IDADES[ord[Math.floor(ord.length / 2)]];   // ninguém igual: a do meio (com duas, a mais alta)
}
async function aniListDe(c, mid) {
  const arg = c.alId ? `id:${+c.alId}` : mid ? `idMal:${+mid}` : ""; if (!arg) return null;
  try {
    await espera(1200);
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: `query{Media(${arg},type:MANGA){isAdult genres tags{name rank}}}` }), signal: AbortSignal.timeout(20000) });
    return ((await r.json()).data || {}).Media || null;
  } catch (e) { logDiag.push("AniList: " + e.message); return null; }
}
// ---------- próxima temporada do anime e data de estreia (AniList) ----------
// Segue as continuações (SEQUEL) do anime do mangá; a primeira ainda não lançada é a "próxima".
// Só contam temporadas (TV, TV curta, ONA); filmes e especiais ficam de fora.
const TEMPORADA = ["TV", "TV_SHORT", "ONA"];
async function alAnime(arg) {
  await espera(1300);
  const q = `query{Media(${arg},type:ANIME){id idMal status format startDate{year month day} relations{edges{relationType node{id type format status}}}}}`;
  const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: q }), signal: AbortSignal.timeout(20000) });
  if (r.status === 429) { await espera(60000); return alAnime(arg); }
  const j = await r.json(); return (j.data || {}).Media || null;
}
const dataAL = (d) => d && d.year && d.month && d.day ? `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` : "";
const vizinho = (m, tipo) => ((m.relations || {}).edges || []).find(e => e.relationType === tipo && e.node && e.node.type === "ANIME" && TEMPORADA.includes(e.node.format));
async function proximaTemporada(aidMal) {
  let m = await alAnime(`idMal:${+aidMal}`); if (!m) return null;
  // volta até a 1ª temporada para numerar certo
  for (let i = 0; i < 10; i++) { const p = vizinho(m, "PREQUEL"); if (!p) break; const x = await alAnime(`id:${p.node.id}`); if (!x) break; m = x; }
  for (let n = 1; n <= 12 && m; n++) {
    if (m.status === "NOT_YET_RELEASED") return { n, alId: m.id, data: dataAL(m.startDate) };
    const s = vizinho(m, "SEQUEL"); if (!s) return null;
    m = await alAnime(`id:${s.node.id}`);
  }
  return null;
}
// ---------- último capítulo, data e ritmo de lançamento (MangaDex) ----------
async function mdJSON(path) { await espera(400); const r = await fetch("https://api.mangadex.org" + path, { headers: { "User-Agent": "EstanteDeMangas/1.0" }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error("MangaDex " + r.status); return r.json(); }
async function mangaDexId(c, docId, mid) {
  const m = /^md([0-9a-f]{32})$/.exec(docId); if (m) return m[1].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  if (c.mdId) return c.mdId;
  const nomes = [...new Set([c.nomeEN, c.titulo, c.titulo2].filter(Boolean))].slice(0, 2);
  for (const q of nomes) {
    const j = await mdJSON("/manga?limit=10&title=" + encodeURIComponent(String(q).slice(0, 80)) + "&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica");
    const x = (j.data || []).find(d => { const l = (d.attributes || {}).links || {}; return (mid && String(l.mal) === String(mid)) || (c.alId && String(l.al) === String(c.alId)); });
    if (x) return x.id;
  }
  return "";
}
// MangaDex: só reserva (obras oficiais costumam parar lá)
async function capitulosMangaDex(c, docId, mid) {
  const id = await mangaDexId(c, docId, mid); if (!id) return { mdId: "", lista: [] };
  const j = await mdJSON(`/manga/${id}/feed?limit=100&order[readableAt]=desc&translatedLanguage[]=pt-br&translatedLanguage[]=en&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic`);
  const porCap = new Map();
  for (const ch of j.data || []) { const a = ch.attributes || {}, n = parseFloat(a.chapter), t = Date.parse(a.readableAt || a.publishAt || ""); if (isFinite(n) && isFinite(t) && (!porCap.has(n) || t < porCap.get(n))) porCap.set(n, t); }
  return { mdId: id, lista: [...porCap.entries()].map(([n, t]) => ({ n, t })) };
}
// ---------- varredura nos sites de leitura (os que abrem daqui: Mangá Livre e MangaFreak) ----------
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
async function paginaSite(url) { await espera(1500); const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8", Accept: "text/html,*/*" }, signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error("http " + r.status); return r.text(); }
const MESES = { jan: 0, janeiro: 0, january: 0, fev: 1, fevereiro: 1, feb: 1, february: 1, mar: 2, marco: 2, março: 2, march: 2, abr: 3, abril: 3, apr: 3, april: 3, mai: 4, maio: 4, may: 4, jun: 5, junho: 5, june: 5, jul: 6, julho: 6, july: 6, ago: 7, agosto: 7, aug: 7, august: 7, set: 8, setembro: 8, sep: 8, sept: 8, september: 8, out: 9, outubro: 9, oct: 9, october: 9, nov: 10, novembro: 10, november: 10, dez: 11, dezembro: 11, dec: 11, december: 11 };
function lerData(txt) {
  let m;
  if ((m = /(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/.exec(txt))) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  if ((m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(txt))) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
  if ((m = /(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})/i.exec(txt)) && MESES[m[2].toLowerCase()] != null) return Date.UTC(+m[3], MESES[m[2].toLowerCase()], +m[1]);
  if ((m = /([a-zç]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(txt)) && MESES[m[1].toLowerCase()] != null) return Date.UTC(+m[3], MESES[m[1].toLowerCase()], +m[2]);
  if ((m = /(\d+)\s+(minutos?|horas?|dias?|semanas?|meses|m[eê]s|anos?|minutes?|hours?|days?|weeks?|months?|years?)\s+(?:atr[aá]s|ago)/i.exec(txt)) || (m = /h[aá]\s+(\d+)\s+(minutos?|horas?|dias?|semanas?|meses|m[eê]s|anos?)/i.exec(txt))) {
    const u = m[2].toLowerCase(), q = +m[1];
    const d = /^min/.test(u) ? q / 1440 : /^(hora|hour)/.test(u) ? q / 24 : /^(dia|day)/.test(u) ? q : /^(semana|week)/.test(u) ? q * 7 : /^(m[eê]s|meses|month)/.test(u) ? q * 30 : q * 365;
    return Date.now() - d * 864e5;
  }
  return null;
}
function capitulosDaPagina(html, obraUrl) {
  const base = new URL(obraUrl), path = base.pathname.replace(/\/$/, ""), slug = path.split("/").filter(Boolean).pop() || "";
  const freak = (path.match(/\/Manga\/([^/]+)$/i) || [])[1];
  const links = [];
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), base); } catch (e) { continue; }
    if (u.origin !== base.origin) continue;
    if (!(u.pathname.startsWith(path + "/") || (slug.length >= 4 && u.pathname.includes("/" + slug)) || (freak && u.pathname.startsWith("/Read1_" + freak + "_")))) continue;
    const h = u.pathname.match(/(?:^|[/_-])(?:cap(?:itulo)?|chapter|chap|ch)[-_/.]?(\d{1,5})(?:(?:[-._:]|%28|\()(\d{1,3})(?:%29|\))?)?\/?$/i) || (freak && u.pathname.match(/_(\d{1,5})(?:[.](\d{1,3}))?$/));
    const t = m[2].replace(/<[^>]+>/g, " ").match(/(?:cap[íi]tulo|cap\.|chapter|ch\.)\s*(\d{1,5}(?:(?:[.,:_-]|\s?\()\d{1,3}\)?)?)(?!\d)/i);
    const n = h ? parseFloat(h[1] + (h[2] ? "." + h[2] : "")) : t ? parseFloat(t[1].replace(/\s?\(|[,:_-]/, ".").replace(")", "")) : NaN;
    if (isFinite(n) && n > 0 && n < 100000) links.push({ n, pos: m.index });
  }
  const porCap = new Map();
  links.forEach((l, i) => {
    const fim = Math.min(html.length, l.pos + 900, i + 1 < links.length && links[i + 1].pos > l.pos ? links[i + 1].pos + 400 : l.pos + 900);
    const trecho = html.slice(l.pos, fim).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
    const dt = /datetime=["']([^"']+)["']/.exec(html.slice(l.pos, fim)); const t = dt ? Date.parse(dt[1]) : lerData(trecho);
    const v = porCap.get(l.n); const tt = isFinite(t) && t > 0 && t <= Date.now() + 864e5 ? t : null;
    if (!v) porCap.set(l.n, tt); else if (tt && (!v || tt < v)) porCap.set(l.n, tt);
  });
  return [...porCap.entries()].map(([n, t]) => ({ n, t }));
}
let sitesMod = null;
async function capitulosNosSites(c) {
  if (!sitesMod) sitesMod = await import("../src/sites.js");
  const nomes = [...new Set([c.nomeEN, c.titulo, c.titulo2, c.nomePT, ...(Array.isArray(c.nomes) ? c.nomes : [])].filter(Boolean))].slice(0, 8);
  const http = async (url, opt = {}) => { await espera(1500); const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error("http " + r.status); return r.text(); };
  const out = {};
  for (const st of sitesMod.SITES_LEITURA.filter(x => ["ml", "mf"].includes(x.id))) {
    try {
      const res = await sitesMod.buscarObra(st, nomes, paginaSite, http);
      // só aceita quando o nome no site bate com um dos nomes da obra (evita pegar outra obra parecida)
      const alvos = nomes.map(normNome).filter(n => n.length >= 3), junto = (x) => x.replace(/ /g, "");
      const bate = (t) => { const n = junto(normNome(t)); return !!n && alvos.some(a => { const aj = junto(a); return n === aj || ((n.includes(aj) || aj.includes(n)) && Math.min(n.length, aj.length) / Math.max(n.length, aj.length) >= 0.8); }); };
      const r0 = res.find(r => bate(r.titulo) || bate(r.alt)); if (!r0) continue;
      const lista = capitulosDaPagina(await paginaSite(r0.href), r0.href);
      if (lista.length) out[st.id] = lista;
    } catch (e) { logDiag.push(st.id + ": " + e.message); }
  }
  return out;
}
// MangaUpdates: segunda fonte (lançamentos do mundo todo, quase sempre em inglês). Só aceita a obra com o mesmo nome.
async function muJSON(path, body) {
  await espera(1100);
  const r = await fetch("https://api.mangaupdates.com/v1" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) } : { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("MangaUpdates http " + r.status);
  return r.json();
}
async function mangaUpdates(c) {
  const nomes = [...new Set([c.nomeEN, c.titulo, c.titulo2, c.nomePT, ...(Array.isArray(c.nomes) ? c.nomes : [])].filter(Boolean))];
  const alvos = nomes.map(n => normNome(n).replace(/ /g, "")).filter(n => n.length >= 2);
  let id = c.muId || 0;
  if (!id) {
    for (const n of nomes.slice(0, 3)) {
      const s = await muJSON("/series/search", { search: n, perpage: 8 });
      const ok = (s.results || []).find(x => [x.hit_title, x.record && x.record.title].some(t => alvos.includes(normNome(t).replace(/ /g, ""))));
      if (ok) { id = ok.record.series_id; break; }
    }
  }
  if (!id) return null;
  const sr = await muJSON("/series/" + id);
  const status = String(sr.status || "");
  // quase toda obra coreana lista temporadas no status, mas o "último capítulo" dele costuma ser o total.
  // Só desconfia quando o último é bem menor que o total escrito no status (ex.: Gosu: 231 no total, último 145 = da temporada 2)
  const ultimo = Number(sr.latest_chapter) || 0, total = Number((status.match(/(\d+)\s*Chapters/i) || [])[1]) || 0;
  return { muId: id, ultimo, completo: !!sr.completed, temporadas: total > 0 && ultimo > 0 && ultimo < total * 0.8 };
}
// junta tudo: o que os sites mostram daqui + o que os aparelhos viram nos outros sites (capSites) + MangaDex (reserva)
function ritmoDe(lista) {
  const datas = [...lista].filter(x => x.t).sort((a, b) => b.n - a.n).slice(0, 10).map(x => x.t).sort((a, b) => b - a);
  // intervalos entre capítulos (os do mesmo dia não contam: o site às vezes sobe vários juntos)
  const inter = []; for (let i = 0; i + 1 < datas.length; i++) { const d = (datas[i] - datas[i + 1]) / 864e5; if (d >= 1) inter.push(d); }
  if (inter.length < 3) return "";
  // o ritmo é o intervalo "normal" (o quartil de baixo): as pausas do autor (uma semana sem capítulo) não viram outro ritmo
  const o = [...inter].sort((a, b) => a - b), q1 = o[Math.floor(o.length / 4)], q3 = o[Math.floor(o.length * 3 / 4)];
  if (q3 > 3 * Math.max(q1, 1) && q3 - q1 > 14) return "irr";
  return q1 <= 10 ? "sem" : q1 <= 20 ? "quin" : q1 <= 40 ? "men" : "irr";
}
async function ritmoCapitulos(c, docId, mid, aparelhos) {
  const fontes = await capitulosNosSites(c);   // { ml: [{n,t}], mf: [...] }
  for (const [sid, v] of Object.entries(aparelhos || {})) {   // sites lidos pelos aparelhos (Nexus, Manga Dash, Brasuka, Lycan…)
    if (!v || !(v.n > 0) || fontes[sid]) continue;
    const hn = Array.isArray(v.hn) ? v.hn : [], he = Array.isArray(v.he) ? v.he : [];
    fontes[sid] = hn.length ? hn.map((n, i) => ({ n, t: he[i] || null })) : [{ n: v.n, t: v.em || null }];
  }
  // 1º o português (Mangá Livre, MangaFreak e os sites que os aparelhos leem): vale o MAIOR número
  // 2º o MangaUpdates (sempre comparado); 3º o MangaDex, só se não houver nenhum dos dois
  let mdId = c.mdId || "";
  const mu = await mangaUpdates(c).catch(e => { console.log(docId + " (MangaUpdates): " + e.message); return null; });
  const muOk = mu && mu.ultimo > 0 && !mu.temporadas;
  const temPT = Object.keys(fontes).length > 0;
  if (!temPT && muOk) fontes.mu = [{ n: mu.ultimo, t: null }];
  if (!temPT && !muOk) { const md = await capitulosMangaDex(c, docId, mid).catch(() => ({ lista: [] })); mdId = md.mdId || mdId; if (md.lista.length) fontes.mdx = md.lista; }
  const ultimos = Object.fromEntries(Object.entries(fontes).map(([k, l]) => [k, Math.max(...l.map(x => x.n))]));
  const vals = Object.values(ultimos);
  // conferência: diferença de mais de 10 capítulos, status que não bate ou MangaUpdates contando por temporada
  const pt = temPT ? Math.max(...vals) : 0, conf = [];
  if (temPT && muOk && Math.abs(mu.ultimo - pt) > 10) conf.push(`diferença: português ${pt}, MangaUpdates ${mu.ultimo}`);
  if (mu && mu.temporadas) conf.push(`MangaUpdates conta por temporada (${mu.ultimo || "?"}): número dele ignorado`);
  if (mu && ["Finished", "Publishing"].includes(c.situacao) && mu.completo !== (c.situacao === "Finished")) conf.push(`status: aqui ${c.situacao}, MangaUpdates ${mu.completo ? "completo" : "em andamento"}`);
  const extra = { muId: mu ? mu.muId : (c.muId || 0), muUlt: mu ? mu.ultimo : 0, capConf: conf.length ? { motivos: conf, pt, mu: mu ? mu.ultimo : 0, em: Date.now() } : null,
    capOutros: temPT && muOk && mu.ultimo - pt > 10 ? mu.ultimo : 0 };
  if (!vals.length) return { capEm: Date.now(), capFontes: {}, ...extra };
  const ult = Math.max(...vals);
  // data do último: a mais antiga entre as fontes que têm esse capítulo; sem data, o dia em que foi visto pela 1ª vez
  const datas = Object.values(fontes).flatMap(l => l.filter(x => x.n === ult && x.t).map(x => x.t));
  const ultEm = datas.length ? Math.min(...datas) : (String(c.capUlt) === String(ult) && c.capUltEm ? c.capUltEm : Date.now());
  const melhor = Object.values(fontes).sort((a, b) => b.filter(x => x.t).length - a.filter(x => x.t).length)[0] || [];
  return { ...(mdId ? { mdId } : {}), capUlt: String(ult), capUltEm: ultEm, capFreq: ritmoDe(melhor), capFontes: ultimos, capEm: Date.now(), ...extra };
}
// obra que entrou só pelo MangaDex (ou sem o número do MAL): procura no MyAnimeList pelo nome e só aceita
// quando um dos nomes da obra bate com o título, o nome em inglês ou os sinônimos da página do MAL
const normNome = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u1100-\u11ff\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]+/g, " ").trim();
const nomesDe = (c) => [...new Set([c.titulo, c.titulo2, c.nomeEN, c.nomePT, ...(Array.isArray(c.nomes) ? c.nomes : [])].map(normNome).filter(n => n.length >= 3))];
const nomesPagina = (h) => {
  const out = [];
  const t = /<span itemprop="name"[^>]*>([\s\S]*?)<\/span>/.exec(h || ""); if (t) out.push(t[1].replace(/<br[^>]*>[\s\S]*$/, "").replace(/<[^>]+>/g, ""));
  const h1 = /<h1 class="title-name[^"]*"><strong>([^<]+)<\/strong>/.exec(h || ""); if (h1) out.push(h1[1]);
  const te = /<p class="title-english[^"]*">([^<]+)<\/p>/.exec(h || ""); if (te) out.push(te[1]);
  for (const m of (h || "").matchAll(/<span class="dark_text">(?:English|Synonyms|Japanese|Korean|Chinese|German|French|Spanish):<\/span>\s*([^<]+)</g)) out.push(...m[1].split(/,\s*/));
  return out.map(x => normNome(x.replace(/&#039;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"'))).filter(Boolean);
};
async function acharMalId(c) {
  const nomes = nomesDe(c); if (!nomes.length) return 0;
  const consultas = [...new Set([c.nomeEN, c.titulo, c.titulo2].filter(Boolean).map(x => String(x).slice(0, 60)))].slice(0, 2);
  const vistos = new Set();
  for (const q of consultas) {
    const itens = await prefixo("manga", q);
    const direto = itens.find(x => nomes.includes(normNome(x.name))); if (direto) return +direto.id;
    for (const x of itens.slice(0, 5)) {
      if (vistos.has(x.id)) continue; vistos.add(x.id);
      if (nomesPagina(await pagina(`/manga/${x.id}`)).some(n => nomes.includes(n))) return +x.id;
    }
  }
  return 0;
}
async function prefixo(tipo, q) {
  try { return (JSON.parse(await pagina(`/search/prefix.json?type=${tipo}&v=1&keyword=` + encodeURIComponent(String(q).slice(0, 60)))).categories || []).flatMap(k => k.items || []); }
  catch (e) { logDiag.push(`busca ${tipo} ${q}: ${e.message}`); return []; }
}
// obra que não existe como mangá no MyAnimeList (ex.: webcomic americano): procura o anime direto pelo nome.
// só vale se o nome bater com o título/inglês/sinônimos do anime e se o anime não for história original.
async function animePorNome(c) {
  const nomes = nomesDe(c).filter(n => n.length >= 6); if (!nomes.length) return { st: null, aid: 0 };
  const consultas = [...new Set([c.nomeEN, c.titulo, c.titulo2].filter(Boolean))].slice(0, 2);
  const vistos = new Set(); let achado = null;
  for (const q of consultas) {
    for (const x of (await prefixo("anime", q)).slice(0, 6)) {
      if (vistos.has(x.id)) continue; vistos.add(x.id);
      const h = await pagina(`/anime/${x.id}`);
      const fonte = (/Source:<\/span>\s*([^<]+)</.exec(h) || [])[1] || "";
      if (/original/i.test(fonte) || !nomesPagina(h).some(n => nomes.includes(n)) || !animeValido(h)) continue;
      const sa = statusDe(h);
      if (sa === "Currently Airing" || sa === "Finished Airing") return { st: "dis", aid: +x.id, porNome: true };
      if (sa === "Not yet aired" && !achado) achado = { st: "anu", aid: +x.id, porNome: true };
    }
    if (achado) break;
  }
  return achado || { st: null, aid: 0 };
}
// situação das obras que só existem no MangaDex (chave md + código da obra)
async function situacaoMangaDex(id) {
  const m = /^md([0-9a-f]{32})$/.exec(id); if (!m) return "";
  const u = m[1].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  try {
    const r = await fetch("https://api.mangadex.org/manga/" + u, { headers: { "User-Agent": "EstanteDeMangas/1.0" }, signal: AbortSignal.timeout(20000) });
    const st = ((await r.json()).data || {}).attributes?.status;
    return { ongoing: "Publishing", completed: "Finished", hiatus: "On Hiatus", cancelled: "Discontinued" }[st] || "";
  } catch (e) { logDiag.push("MangaDex " + id + ": " + e.message); return ""; }
}
const VALE = { anu: 20 * 3600e3, nada: 3 * 864e5, sit: 7 * 864e5 };
const precisaAnime = (c) => { if ((c.animeV || 0) < 2) return true; const a = c.anime || null; return !(a && (a.st === "dis" || Date.now() - (c.animeEm || 0) < (a.st === "anu" ? VALE.anu : VALE.nada))); };
const precisa = (c) => {
  const a = c.anime || null, agora = Date.now();
  const animeOk = (c.animeV || 0) >= 2 && a && (a.st === "dis" || agora - (c.animeEm || 0) < (a.st === "anu" ? VALE.anu : VALE.nada));
  const sitOk = c.situacao && (["Finished", "Discontinued"].includes(c.situacao) || agora - (c.situacaoEm || 0) < VALE.sit);
  return !(animeOk && sitOk);
};

(async () => {
  if (process.env.MODO === "diag") {   // grava o resultado do teste em sinopses/diag-mal.json
    const fs = require("fs"), path = require("path"), out = { quando: new Date().toISOString() };
    out.busca = {};
    for (const c of [{ titulo: "The Beginning After the End", nomes: ["O Começo Depois do Fim"] }, { titulo: "One Punch-Man", nomeEN: "One-Punch Man" }]) {
      try { const id = await acharMalId(c); out.busca[c.titulo] = id ? { malId: id, ...(await conferir(id)) } : { malId: 0, anime: await animePorNome(c) }; } catch (e) { out.busca[c.titulo] = "falhou: " + e.message; }
    }
    out.capas = {};
    try {
      const j = await (await fetch("https://api.mangadex.org/manga?limit=3&title=" + encodeURIComponent("Trash of the Count's Family") + "&includes[]=cover_art")).json();
      const m = (j.data || [])[0], cov = m && (m.relationships || []).find(x => x.type === "cover_art"), arq = cov && cov.attributes && cov.attributes.fileName;
      out.capas.obra = m && ((m.attributes.title || {}).en);
      for (const suf of [".512.jpg", ".256.jpg", ""]) {
        const u = `https://uploads.mangadex.org/covers/${m.id}/${arq}${suf}`;
        for (const [nome, hd] of [["sem referer", {}], ["referer localhost", { Referer: "https://localhost/" }], ["referer site", { Referer: "https://danielnsantosdev.github.io/" }]]) {
          try { const r = await fetch(u, { headers: hd, redirect: "manual" }); const b = Buffer.from(await r.arrayBuffer()); out.capas[suf + " " + nome] = `${r.status} ${r.headers.get("content-type")} ${b.length}B ${r.headers.get("location") || ""}`; } catch (e) { out.capas[suf + " " + nome] = "falhou " + e.message; }
        }
      }
      const w = await fetch("https://wsrv.nl/?url=" + encodeURIComponent(`uploads.mangadex.org/covers/${m.id}/${arq}.256.jpg`)); out.capas.wsrv = `${w.status} ${w.headers.get("content-type")} ${(await w.arrayBuffer()).byteLength}B`;
    } catch (e) { out.capas.erro = e.message; }
    try {
      const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: "query($q:String){Page(perPage:3){media(search:$q,type:MANGA,isAdult:false,sort:SEARCH_MATCH){id title{romaji english} coverImage{large}}}}", variables: { q: "Trash of the Count's Family" } }) });
      out.anilist = `${r.status} ${(await r.text()).slice(0, 500)}`;
    } catch (e) { out.anilist = "falhou " + e.message; }
    out.catalogoSemMal = (await db.collection("catalogo").get()).docs.filter(d => !(d.data() || {}).malId && !/^mal\d+$/.test(d.id))
      .map(d => { const c = d.data() || {}; return { id: d.id, titulo: c.titulo, anime: c.anime || null, situacao: c.situacao || "", buscado: !!c.malBuscaEm }; });
    out.prefixoAnime = (await prefixo("anime", "The Beginning After the End")).slice(0, 6).map(x => x.id + " " + x.name);
    out.log = logDiag;
    fs.writeFileSync(path.join(__dirname, "..", "sinopses", "diag-mal.json"), JSON.stringify(out, null, 2));
    console.log(JSON.stringify(out));
    process.exit(0);
  }
  const snap = await db.collection("catalogo").get();
  // primeiro: obras sem o número do MAL (até 10 por rodada; quem não achou tenta de novo depois de 3 dias)
  let docs = snap.docs;
  const semId = docs.filter(d => { const c = d.data() || {}; return !c.malId && !/^mal\d+$/.test(d.id) && Date.now() - (c.malBuscaEm || 0) > 3 * 864e5; }).slice(0, 10);
  for (const d of semId) {
    try {
      const id = await acharMalId(d.data() || {});
      await d.ref.set(id ? { malId: id, malBuscaEm: Date.now() } : { malBuscaEm: Date.now() }, { merge: true });
      console.log(`${d.id}: MyAnimeList ${id || "não encontrado"}`);
    } catch (e) { console.log(d.id + " (busca no MAL): " + e.message); }
  }
  if (semId.length) docs = (await db.collection("catalogo").get()).docs;
  const fila = docs.filter(d => { const c = d.data() || {}; const mid = c.malId || (/^mal(\d+)$/.exec(d.id) || [])[1]; return mid && precisa(c); }).slice(0, 25);
  let n = 0;
  const soNome = docs.filter(d => { const c = d.data() || {}; return !c.malId && !/^mal\d+$/.test(d.id) && c.malBuscaEm && precisaAnime(c); }).slice(0, 10);
  for (const d of soNome) {
    try {
      const a = await animePorNome(d.data() || {});
      const novo = { anime: a, animeEm: Date.now(), animeV: 2 };
      const sit = await situacaoMangaDex(d.id); if (sit) Object.assign(novo, { situacao: sit, situacaoEm: Date.now() });
      await d.ref.set(novo, { merge: true });
      console.log(`${d.id}: anime pelo nome ${a.st || "—"}`); n++;
    } catch (e) { console.log(d.id + " (anime pelo nome): " + e.message); }
  }
  for (const d of fila) {
    const c = d.data() || {}, mid = +(c.malId || /^mal(\d+)$/.exec(d.id)[1]);
    try {
      const r = await conferir(mid);
      await d.ref.set({ anime: r.anime, animeEm: Date.now(), animeV: 2, classifAnime: r.classifAnime, situacao: r.situacao, situacaoEm: Date.now() }, { merge: true });
      console.log(`${d.id}: anime ${r.anime.st || "—"}, situação ${r.situacao || "—"}`); n++;
    } catch (e) { console.log(d.id + ": " + e.message); }
  }
  // classificação etária (melhor de 3): depois que o anime já foi conferido do jeito novo
  const docs2 = (await db.collection("catalogo").get()).docs;
  for (const d of docs2.filter(d => { const c = d.data() || {}; return (c.idadeV || 0) < 2 && ((c.animeV || 0) >= 2 || !(c.malId || /^mal\d+$/.test(d.id))); }).slice(0, 25)) {
    const c = d.data() || {}, mid = c.malId || (/^mal(\d+)$/.exec(d.id) || [])[1] || 0;
    try {
      const base = c.idadeBase || c.idade || "";
      const votos = [idadeMAL(c.classifAnime), idadeAniList(await aniListDe(c, mid)), base];
      const idade = melhorDe3(votos);
      await d.ref.set({ ...(idade ? { idade } : {}), idadeBase: base, idadeVotos: votos, idadeV: 2 }, { merge: true });
      console.log(`${d.id}: idade ${idade || "—"} (votos ${votos.map(v => v || "—").join(" / ")})`);
    } catch (e) { console.log(d.id + " (idade): " + e.message); }
  }
  // próxima temporada do anime e data de estreia (a cada 20 horas, 12 obras por rodada)
  for (const d of docs2.filter(d => { const c = d.data() || {}; return c.anime && c.anime.aid && Date.now() - (c.animeProxEm || 0) > 20 * 3600e3; }).sort((a, b) => ((a.data() || {}).animeProxEm || 0) - ((b.data() || {}).animeProxEm || 0)).slice(0, 12)) {
    const c = d.data() || {};
    try {
      const prox = await proximaTemporada(c.anime.aid);
      await d.ref.set({ animeProx: prox, animeProxEm: Date.now() }, { merge: true });
      console.log(`${d.id}: próxima temporada ${prox ? `${prox.n}ª ${prox.data || "(sem data)"}` : "—"}`);
    } catch (e) { console.log(d.id + " (temporada): " + e.message); }
  }
  // último capítulo, data e ritmo de lançamento (uma vez por dia)
  const aparelhos = {}; (await db.collection("capSites").get()).docs.forEach(x => aparelhos[x.id] = x.data() || {});
  const confAtual = {};
  for (const d of docs2.filter(d => { const c = d.data() || {}; return (c.capV || 0) < 6 || Date.now() - (c.capEm || 0) > 6 * 3600e3; }).sort((a, b) => ((a.data() || {}).capV || 0) - ((b.data() || {}).capV || 0)).slice(0, 15)) {
    const c = d.data() || {}, mid = c.malId || (/^mal(\d+)$/.exec(d.id) || [])[1] || 0;
    try { const r = await ritmoCapitulos(c, d.id, mid, aparelhos[d.id]); r.capV = 6; await d.ref.set(r, { merge: true }); confAtual[d.id] = r.capConf ? { t: c.titulo || c.nomeEN || d.id, ...r.capConf } : null; console.log(`${d.id}: último cap. ${r.capUlt || "—"} (${r.capFreq || "?"}) fontes ${JSON.stringify(r.capFontes || {})}`); }
    catch (e) { console.log(d.id + " (capítulos): " + e.message); }
  }
  // lista de conferência (só o administrador vê, no Laboratório)
  const lista = [];
  for (const d of docs2) { const c = d.data() || {}; const v = d.id in confAtual ? confAtual[d.id] : (c.capConf ? { t: c.titulo || c.nomeEN || d.id, ...c.capConf } : null); if (v) lista.push({ id: d.id, ...v }); }
  lista.sort((a, b) => (b.em || 0) - (a.em || 0));
  await db.doc("admin/conferencia").set({ obras: lista.slice(0, 300), em: Date.now() });
  console.log(`Conferência: ${lista.length} obras na lista.`);
  console.log(`Catálogo: ${snap.size} obras; ${n} conferidas no MyAnimeList.`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
