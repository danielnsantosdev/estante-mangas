// Verificação do site nexusmangas.com (não muda nada no app): grava sinopses/diag-nexusmangas.json
import { buscarObra } from "../src/sites.js";
import fs from "node:fs";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const BASE = "https://www.nexusmangas.com";
async function get(url, extra = {}) {
  await espera(1200);
  const r = await fetch(url, { redirect: "follow", headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9", Accept: "text/html,application/json,*/*", ...extra }, signal: AbortSignal.timeout(25000) });
  const t = await r.text();
  return { status: r.status, final: r.url, tipo: r.headers.get("content-type") || "", tam: t.length, t };
}
const pagina = async (u) => { const r = await get(u); if (r.status >= 400) throw new Error("http " + r.status); return r.t; };
const http = async (u, o = {}) => { const r = await get(u, o.headers || {}); if (r.status >= 400) throw new Error("http " + r.status); return r.t; };
const resumo = (r) => ({ status: r.status, final: r.final, tipo: r.tipo, tam: r.tam, titulo: (r.t.match(/<title>([^<]*)/i) || [])[1] || "", bloqueio: /cloudflare|just a moment|cf-chl|captcha|attention required/i.test(r.t) });
const out = { quando: new Date().toISOString() };
// 1. endereços
for (const [k, u] of [["inicio", BASE], ["antigoNexusToons", "https://nexustoons.com"], ["obra", BASE + "/obra/um-mago-retornado-tem-que-ser-especial"], ["cap1", BASE + "/capitulo/um-mago-retornado-tem-que-ser-especial/1"]]) {
  try { const r = await get(u); out[k] = resumo(r); if (k === "obra" || k === "cap1" || k === "inicio") out[k + "Html"] = r.t.replace(/<style[\s\S]*?<\/style>/gi, "").slice(0, 60000); } catch (e) { out[k] = "erro: " + e.message; }
}
// 2. links de capítulo e scripts/APIs que a página usa
const h = out.obraHtml || "";
out.linksCap = [...new Set([...h.matchAll(/href=["']([^"']*capitulo[^"']*)["']/gi)].map(m => m[1]))].slice(0, 30);
const todo = (out.obraHtml || "") + (out.inicioHtml || "") + (out.cap1Html || "");
out.apis = [...new Set([...todo.matchAll(/["'`]((?:https?:\/\/[^"'`\s]+)?\/api\/[^"'`\s]{1,120})["'`]/gi)].map(m => m[1]))].slice(0, 40);
out.scripts = [...new Set([...todo.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => m[1]))].slice(0, 30);
out.nextData = /__NEXT_DATA__|self\.__next_f/.test(todo);
out.datas = [...new Set(todo.match(/\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}T?[\d:]*|há\s+\d+\s+\w+/gi) || [])].slice(0, 15);
// procura APIs dentro dos scripts (até 8)
out.apisNosScripts = [];
for (const s of out.scripts.slice(0, 8)) {
  try { const r = await get(new URL(s, BASE).href); out.apisNosScripts.push(...[...r.t.matchAll(/["'`](\/api\/[^"'`\s]{1,100}|https?:\/\/api[^"'`\s]{1,100})["'`]/g)].map(m => m[1])); } catch (e) {}
}
out.apisNosScripts = [...new Set(out.apisNosScripts)].slice(0, 60);
// 3. caminhos de busca
out.buscas = {};
for (const c of ["/busca?q=eleceed", "/search?q=eleceed", "/?s=eleceed", "/pesquisa?q=eleceed", "/obras?search=eleceed", "/api/search?q=eleceed", "/api/obras?search=eleceed", "/api/manga/search?q=eleceed"]) {
  try { const r = await get(BASE + c); out.buscas[c] = { ...resumo(r), temEleceed: /eleceed/i.test(r.t.replace(/eleceed["&]?\s*$/, "")) && (r.t.match(/eleceed/gi) || []).length > 2, inicio: r.t.slice(0, 300) }; } catch (e) { out.buscas[c] = "erro: " + e.message; }
}
// 4. a busca que o app faria hoje (modo padrão)
out.buscaDoApp = {};
const st = { id: "nm", nome: "Nexus Mangás", url: BASE };
for (const nomes of [["Eleceed"], ["Um Mago Retornado Tem Que Ser Especial", "A Returner's Magic Should Be Special"], ["Solo Leveling"], ["Omniscient Reader", "Omniscient Reader's Viewpoint"]]) {
  try { const res = await buscarObra(st, nomes, pagina, http); out.buscaDoApp[nomes[0]] = res.length ? res.slice(0, 3) : (res.falhou ? "falhou: " + (res.erro || "") : "não achou"); } catch (e) { out.buscaDoApp[nomes[0]] = "erro: " + e.message; }
}
fs.mkdirSync("sinopses", { recursive: true });
fs.writeFileSync("sinopses/diag-nexusmangas.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ...out, obraHtml: undefined, inicioHtml: undefined, cap1Html: undefined }, null, 1).slice(0, 6000));
