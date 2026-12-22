// Bateria de testes na conta de teste (cópia da estante do Daniel). Tempo máximo: LIMITE_MIN minutos.
// O que não der tempo fica anotado no relatório como "não deu tempo" e entra primeiro na próxima rodada.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import puppeteer from "puppeteer";
import { db, auth, TESTE_UID } from "./comum.mjs";
import { SITES_LEITURA, buscarObra } from "../../src/sites.js";
const LIMITE_MIN = Number(process.env.LIMITE_MIN || 10), FIM = Date.now() + LIMITE_MIN * 60e3;
const OUT = path.resolve("../../testes"), PRINTS = path.join(OUT, "prints");
fs.mkdirSync(PRINTS, { recursive: true });
const rel = [], erros = [], pulou = [];
const linha = (t = "") => rel.push(t);
const tempo = () => Date.now() < FIM;
const espera = (ms) => new Promise(r => setTimeout(r, ms));
// ---------- servidor local do app (www) ----------
const WWW = path.resolve("../../www");
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => {
  let f = decodeURIComponent(q.url.split("?")[0].split("#")[0]); if (f === "/") f = "/index.html";
  const p = path.join(WWW, f); if (!p.startsWith(WWW) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { "Content-Type": tipos[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r);
}).listen(8080);
const URL0 = "http://localhost:8080";
// ---------- dados da cópia ----------
const ms = [...(await db.collection(`users/${TESTE_UID}/mangas`).get()).docs, ...(await db.collection(`users/${TESTE_UID}/privados`).get()).docs].map(d => ({ id: d.id, ...d.data() }));
linha(`# Bateria de testes — ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`);
linha(`Cópia na conta de teste: **${ms.length} mangás** (${ms.filter(m => m.privado).length} privados). Tempo máximo: ${LIMITE_MIN} min.`);
linha();
// ---------- 1) o app de verdade, logado na conta de teste ----------
const nav = await puppeteer.launch({ headless: "new", args: ["--no-sandbox", "--lang=pt-BR"] });
async function abrirApp(w, h) {
  const pg = await nav.newPage(); await pg.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  pg.on("pageerror", e => erros.push(`${w}px: ${e.message}`));
  pg.on("console", m => { if (m.type() === "error") erros.push(`${w}px console: ${m.text().slice(0, 300)}`); });
  return pg;
}
const print = async (pg, nome) => { await pg.screenshot({ path: path.join(PRINTS, nome + ".png") }); return nome; };
const fecharTudo = async (pg) => { for (let i = 0; i < 4; i++) { await pg.keyboard.press("Escape"); await espera(250); } };
linha("## 1. App na conta de teste");
try {
  const tok = await auth.createCustomToken(TESTE_UID);
  const pg = await abrirApp(1366, 860);
  await pg.goto(`${URL0}/__login.html#${encodeURIComponent(tok)}`);
  await pg.waitForFunction(() => document.title === "ok" || document.title.startsWith("erro"), { timeout: 30000 });
  const tit = await pg.title(); if (tit !== "ok") throw new Error("login: " + tit);
  await pg.goto(`${URL0}/index.html`);
  await pg.waitForSelector(".card", { timeout: 45000 }); await espera(4000); await fecharTudo(pg);
  const nCards = await pg.$$eval(".card", x => x.length);
  linha(`- Estante abriu no PC com **${nCards} cards** na tela. Print: \`pc-estante.png\``); await print(pg, "pc-estante");
  const passos = [
    ["menu", async () => { await pg.click("#menuBtn"); await espera(900); await print(pg, "pc-menu"); await fecharTudo(pg); }],
    ["historico", async () => { await pg.click("#menuBtn"); await espera(700); await pg.click("#mHist"); await espera(2500); await print(pg, "pc-historico"); await fecharTudo(pg); }],
    ["info", async () => { const b = await pg.$(".card [data-act=info]"); if (!b) throw new Error("sem ⓘ no card"); await b.click(); await espera(2500); await print(pg, "pc-info"); await fecharTudo(pg); }],
    ["sino", async () => { await pg.click("#bellBtn"); await espera(1200); await print(pg, "pc-sino"); await fecharTudo(pg); }],
  ];
  for (const [nome, f] of passos) {
    if (!tempo()) { pulou.push("tela: " + nome); continue; }
    try { await f(); linha(`- ${nome}: ok (print \`pc-${nome}.png\`)`); } catch (e) { linha(`- ${nome}: **falhou** — ${e.message}`); }
  }
  if (tempo()) {
    const cel = await abrirApp(390, 844); await cel.goto(`${URL0}/index.html`);
    try { await cel.waitForSelector(".card", { timeout: 45000 }); await espera(3000); await fecharTudo(cel); await print(cel, "cel-estante");
      await cel.click("#menuBtn"); await espera(900); await print(cel, "cel-menu"); linha("- celular: estante e menu ok (prints `cel-estante.png`, `cel-menu.png`)"); }
    catch (e) { linha("- celular: **falhou** — " + e.message); }
  } else pulou.push("telas do celular");
} catch (e) { linha("- **Não consegui abrir o app:** " + e.message); }
linha();
// ---------- 2) mangás sem site: procura em cada site cadastrado ----------
linha("## 2. Mangás sem site de leitura — busca em cada site");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const pagina = async (url) => { await espera(1200); const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9" }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error("http " + r.status); return r.text(); };
const httpf = async (url, opt = {}) => { await espera(1200); const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error("http " + r.status); return r.text(); };
const semSite = ms.filter(m => !m.link);
const sites = SITES_LEITURA.filter(s => !s.manual);
const bloq = {};
if (!semSite.length) linha("- Todos os mangás têm site.");
for (const m of semSite) {
  if (!tempo()) { pulou.push("busca: " + m.title); continue; }
  const nomes = [m.title, m.titulo2, ...String(m.alias || "").split("|")].map(x => String(x || "").trim()).filter(Boolean);
  const res = [];
  for (const st of sites) {
    if (bloq[st.id]) { res.push(`${st.nome}: não testável daqui (${bloq[st.id]})`); continue; }
    try { const r = await buscarObra(st, nomes, pagina, httpf); res.push(r && r.length ? `${st.nome}: **achou** "${r[0].titulo}" → ${r[0].href}` : `${st.nome}: não achou`); }
    catch (e) { if (/40[13]/.test(e.message)) bloq[st.id] = "o site barra os servidores do GitHub"; res.push(`${st.nome}: erro (${e.message})`); }
  }
  linha(`- **${m.title}**${m.privado ? " (privado)" : ""}`); res.forEach(x => linha("  - " + x));
}
linha();
// ---------- fim ----------
if (erros.length) { linha("## Erros de tela"); [...new Set(erros)].slice(0, 30).forEach(e => linha("- " + e)); linha(); }
if (pulou.length) { linha("## Não deu tempo (entra primeiro na próxima rodada)"); pulou.forEach(x => linha("- " + x)); }
else linha("Tudo terminou dentro do tempo.");
fs.writeFileSync(path.join(OUT, "relatorio.md"), rel.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, rel.join("\n"));
console.log(rel.join("\n"));
await nav.close(); srv.close(); process.exit(0);
