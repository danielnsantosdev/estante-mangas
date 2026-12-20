// Teste (não muda nada no app): abre algumas obras em cada site cadastrado e anota se o site deixa ler,
// o último capítulo e se aparecem datas perto dos capítulos. Resultado em sinopses/diag-sites.json.
import { SITES_LEITURA, buscarObra } from "../src/sites.js";
import fs from "node:fs";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const espera = (ms) => new Promise(r => setTimeout(r, ms));
async function pagina(url) {
  await espera(1500);
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8", Accept: "text/html,*/*" }, signal: AbortSignal.timeout(25000) });
  const t = await r.text();
  if (!r.ok) throw new Error("http " + r.status + " " + t.slice(0, 80).replace(/\s+/g, " "));
  return t;
}
const http = async (url, opt = {}) => { await espera(1500); const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error("http " + r.status); return r.text(); };
const DATA = /(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|há\s+\d+\s+\w+|\d+\s+(?:dias?|horas?|semanas?|meses?|anos?)\s+atr[aá]s|(?:jan|fev|feb|mar|abr|apr|mai|may|jun|jul|ago|aug|set|sep|out|oct|nov|dez|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}|datetime=["'][^"']+["'])/gi;
function capitulos(html, obraUrl) {
  const base = new URL(obraUrl), path = base.pathname.replace(/\/$/, ""), slug = path.split("/").filter(Boolean).pop() || "";
  const achados = [];
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), base); } catch (e) { continue; }
    if (u.origin !== base.origin || !(u.pathname.startsWith(path + "/") || (slug.length >= 4 && u.pathname.includes("/" + slug)) || /Read1_/.test(u.pathname))) continue;
    const h = u.pathname.match(/(?:^|[/_-])(?:cap(?:itulo)?|chapter|chap|ch)[-_/.]?(\d{1,5})(?:[-.](\d{1,3}))?\/?$/i) || u.pathname.match(/_(\d{1,5})$/) || u.pathname.match(/\/(\d{1,5})\/?$/);
    const t = m[2].replace(/<[^>]+>/g, " ").match(/(?:cap[íi]tulo|cap\.|chapter|ch\.)\s*(\d{1,5}(?:[.,]\d{1,3})?)/i);
    const n = h ? parseFloat(h[1] + (h[2] ? "." + h[2] : "")) : t ? parseFloat(t[1].replace(",", ".")) : NaN;
    if (isFinite(n)) achados.push({ n, pos: m.index, href: u.href });
  }
  achados.sort((a, b) => b.n - a.n);
  const topo = achados[0];
  let perto = "", datas = [];
  if (topo) {
    const trecho = html.slice(topo.pos, topo.pos + 1500);
    perto = trecho.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 300);
    datas = [...new Set((trecho.match(DATA) || []))].slice(0, 6);
  }
  const todasDatas = [...new Set((html.match(DATA) || []))].slice(0, 8);
  return { capitulosNaPagina: achados.length, ultimo: topo ? topo.n : null, linkUltimo: topo ? topo.href : "", datasPertoDoUltimo: datas, textoPertoDoUltimo: perto, datasNaPagina: todasDatas };
}
const OBRAS = [["Eleceed"], ["Solo Leveling", "Na Honjaman Level Up"], ["Omniscient Reader", "Omniscient Reader's Viewpoint"], ["The Beginning After the End", "O Começo Depois do Fim"], ["Doom Breaker"], ["One Piece"]];
const out = { quando: new Date().toISOString(), sites: {} };
for (const st of SITES_LEITURA.filter(s => !s.manual)) {
  const r = out.sites[st.nome] = {};
  try { await pagina(st.url); r.paginaInicial = "abre"; } catch (e) { r.paginaInicial = "não abre: " + e.message; }
  for (const nomes of OBRAS) {
    const o = r[nomes[0]] = {};
    try {
      const res = await buscarObra(st, nomes, pagina, http);
      if (!res.length) { o.busca = res.falhou ? "busca falhou: " + (res.erro || "") : "não achou"; continue; }
      o.obra = res[0].href; o.titulo = res[0].titulo; if (res[0].ultimo != null) o.ultimoPelaBusca = res[0].ultimo;
      try { Object.assign(o, capitulos(await pagina(res[0].href), res[0].href)); } catch (e) { o.pagina = "não abre: " + e.message; }
    } catch (e) { o.erro = e.message; }
  }
  console.log(st.nome, JSON.stringify(r).slice(0, 400));
}
fs.mkdirSync("sinopses", { recursive: true });
fs.writeFileSync("sinopses/diag-sites.json", JSON.stringify(out, null, 2));
