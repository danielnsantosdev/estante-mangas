// Sites de leitura sugeridos no editor. É só dado: para uma versão pública, basta esvaziar esta lista.
// rec = recomendado · obs = observações (ⓘ), em branco por enquanto.
export const SITES_LEITURA = [
  { id: "ml", nome: "Mangá Livre", url: "https://mangalivre.to", sigla: "ML", cor: "#e63946", rec: true, obs: "" },
  { id: "nx", nome: "Nexus Toons", url: "https://nexustoons.com", sigla: "NX", cor: "#141414", obs: "" },
  { id: "md", nome: "Manga Dash", url: "https://mangadash.net", sigla: "MD", cor: "#5b3fd0", obs: "" },
];

const enc = (s) => encodeURIComponent(s).replace(/%20/g, "+");
// Caminhos de busca mais comuns nesses sites (WordPress de mangá e afins). Tenta um por um, com calma.
const BUSCAS = (q) => [
  `/?s=${enc(q)}&post_type=wp-manga`,
  `/?s=${enc(q)}`,
  `/search?q=${enc(q)}`,
  `/busca?q=${enc(q)}`,
  `/pesquisa?q=${enc(q)}`,
];
// Página de obra: /manga/slug/, /obra/slug, /series/slug, /comics/slug, /titulo/slug …
const RX_OBRA = /^\/(?:manga|mangas|obra|obras|series|serie|comics|comic|titulo|title|webtoon|manhwa)\/([^/?#]+)\/?$/i;
const limpa = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&#8217;/g, "’").replace(/&#8211;/g, "–").replace(/\s+/g, " ").trim();
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function extrair(html, base) {
  const achados = new Map();
  for (const m of html.matchAll(/<a\b([^>]*?)href\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[2], base); } catch (e) { continue; }
    if (u.origin !== new URL(base).origin) continue;
    const mm = u.pathname.match(RX_OBRA); if (!mm) continue;
    const href = u.origin + u.pathname.replace(/\/?$/, "/");
    const attrs = m[1] + " " + m[3];
    const titAttr = (attrs.match(/title\s*=\s*["']([^"']+)["']/i) || [])[1];
    const img = (m[4].match(/<img[^>]+(?:data-src|data-lazy-src|src)\s*=\s*["']([^"']+)["']/i) || [])[1];
    const alt = (m[4].match(/<img[^>]+alt\s*=\s*["']([^"']+)["']/i) || [])[1];
    const titulo = limpa(titAttr || m[4]) || limpa(alt) || mm[1].replace(/[-_]+/g, " ");
    const v = achados.get(href) || { href, titulo: "", capa: "" };
    if (titulo.length > v.titulo.length && titulo.length < 140) v.titulo = titulo;
    if (img && !v.capa) { try { v.capa = new URL(img, base).href; } catch (e) {} }
    achados.set(href, v);
  }
  return [...achados.values()];
}

// Procura a obra no site. Devolve [{href, titulo, capa}] com os mais parecidos primeiro.
export async function buscarObra(site, titulo, fetchPage) {
  const q = String(titulo || "").trim(); if (!q) return [];
  const alvo = norm(q);
  for (const cam of BUSCAS(q)) {
    let html; try { html = await fetchPage(site.url + cam); } catch (e) { continue; }
    const lista = extrair(html, site.url);
    if (!lista.length) continue;
    const pont = (r) => { const t = norm(r.titulo); return t === alvo ? 3 : t.startsWith(alvo) ? 2 : t.includes(alvo) || alvo.includes(t) ? 1 : 0; };
    const bons = lista.filter(r => pont(r) > 0).sort((a, b) => pont(b) - pont(a) || a.titulo.length - b.titulo.length);
    if (bons.length) return bons.slice(0, 8);
  }
  return [];
}
