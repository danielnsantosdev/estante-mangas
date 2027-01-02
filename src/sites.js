// Sites de leitura sugeridos no editor. É só dado: para uma versão pública, basta esvaziar esta lista.
// rec = recomendado · obs = observações (ⓘ), em branco por enquanto.
export const SITES_LEITURA = [
  { id: "ml", nome: "Mangá Livre", url: "https://mangalivre.to", sigla: "ML", cor: "#e63946", rec: true, obs: "", nv: "v", av: ["Funciona 100% no app.", "Enquanto você lê, o card acompanha o capítulo sozinho, no PC e no celular. E quando sair capítulo novo, o sino te avisa."] },
  { id: "nx", nome: "Nexus Toons", url: "https://nexustoons.com", sigla: "NX", cor: "#141414", obs: "", nv: "a", av: ["Funciona pela metade.", "O card acompanha o capítulo sozinho enquanto você lê, no PC e no celular. Mas o aviso de capítulo novo ainda não está chegando."] },
  // pelonome: se a busca não achar (ou o site barrar), o app monta o link da obra pelo nome: /obra/<nome-com-hífens>
  // molde "nexus": capítulo = /capitulo/<obra>/<número> (fora da pasta /obra/<obra>)
  { id: "nm", nome: "Nexus Mangás", url: "https://www.nexusmangas.com", sigla: "NM", cor: "#0b7a75", obs: "", molde: "nexus", pelonome: true, nv: "a", av: ["Funciona em parte.", "O card acompanha o capítulo sozinho enquanto você lê pelo app. Mas o aviso de capítulo novo não chega neste site. Se o app não achar a obra, ele monta o link pelo nome dela; se abrir a página errada, cole o link certo."] },
  { id: "md", nome: "Manga Dash", url: "https://mangadash.net", sigla: "MD", cor: "#5b3fd0", obs: "", busca: (q) => `/search?q=${enc(q)}`, nv: "a", av: ["Funciona pela metade.", "No celular, o card acompanha o capítulo sozinho enquanto você lê. No PC, o site abre no navegador e o capítulo precisa ser marcado na mão. O aviso de capítulo novo chega nos dois."] },
  { id: "mb", nome: "Mangás Brasuka", url: "https://mangasbrasuka.org", sigla: "MB", cor: "#1f8a4c", obs: "", nv: "c", av: ["Ainda em teste.", "O app ainda não confirmou se acompanha o capítulo sozinho e se avisa capítulo novo neste site."] },
  // api: o site tem busca própria (a mesma que o site usa) → o app procura por ela.
  // capDireto: o capítulo é só o número depois da obra (…/series/obra/104), sem a palavra "capítulo".
  // molde "freak": capítulo = /Read1_<Obra>_<número> (o nome da obra vem da página /Manga/<Obra>)
  { id: "mf", nome: "MangaFreak", url: "https://ww3.mangafreak.me", sigla: "MF", cor: "#0f5c8c", obs: "", busca: (q) => `/Find/${enc(q)}`, molde: "freak", ingles: true, nv: "c", av: ["Em teste: site todo em inglês.", "Ainda não tem tradução para o português. Para quem lê em inglês, funciona: o card acompanha o capítulo sozinho e o sino avisa capítulo novo."] },
  // manual: o site bloqueia leitura automática → o app não procura a obra nem confere capítulo novo; a pessoa cola o link
  // da obra e o "Ler" abre a lista de capítulos (ou o último capítulo lido pelo app).
  { id: "sk", nome: "Sakura Mangás", url: "https://sakuramangas.org", sigla: "SK", cor: "#c2416b", obs: "", manual: true, nv: "r", av: ["O app só abre o site.", "Ele não consegue ler este site: o capítulo precisa ser marcado na mão e não chega aviso de capítulo novo."] },
  { id: "ly", nome: "LycanToons", url: "https://lycantoons.com", sigla: "LY", cor: "#3d2a63", obs: "", api: "lycan", capDireto: true, nv: "v", av: ["Funciona 100% no app.", "Enquanto você lê, o card acompanha o capítulo sozinho, no PC e no celular. E quando sair capítulo novo, o sino te avisa."] },
];

// Link da obra montado pelo nome (sites "pelonome"): "Um Mago Retornado!" → /obra/um-mago-retornado
export const linkPeloNome = (st, nome) => { const sl = String(nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); return sl ? st.url + "/obra/" + sl : ""; };
// Site cadastrado a partir de um link
export const siteManual = (url) => { const st = siteDe(url); return !!(st && st.manual); };
export function siteDe(url) { try { const h = new URL(url).hostname.replace(/^www\./, ""); return SITES_LEITURA.find(x => new URL(x.url).hostname.replace(/^www\./, "") === h) || null; } catch (e) { return null; } }
// Molde de capítulo para sites "capDireto": página da obra + "/{n}". Só vale para esses sites.
export function moldeDireto(obraUrl) {
  const st = siteDe(obraUrl); if (!st || !(st.capDireto || st.molde)) return null;
  try { const u = new URL(obraUrl); const p = u.pathname.replace(/\/$/, "");
    if (!RX_OBRA.test(p)) return null;
    if (st.molde === "freak") { const nome = p.split("/").pop(); return nome ? { t: u.origin + "/Read1_" + nome + "_{n}", s: "." } : null; }
    if (st.molde === "nexus") { const nome = p.split("/").pop(); return nome ? { t: u.origin + "/capitulo/" + nome + "/{n}", s: "." } : null; }
    return { t: u.origin + p + "/{n}", s: "." }; } catch (e) { return null; }
}

const enc = (s) => encodeURIComponent(s).replace(/%20/g, "+");
// Caminhos de busca mais comuns nesses sites (WordPress de mangá e afins). Tenta um por um, com calma.
const BUSCAS = (q) => [
  `/?s=${enc(q)}&post_type=wp-manga`,
  `/?s=${enc(q)}`,
  `/search?q=${enc(q)}`,
  `/search?query=${enc(q)}`,
  `/busca?q=${enc(q)}`,
  `/pesquisa?q=${enc(q)}`,
  `/mangas?search=${enc(q)}`,
];
// o caminho próprio do site (quando se sabe qual é) vem primeiro
const buscasDo = (site, q) => site.busca ? [site.busca(q), ...BUSCAS(q).filter(c => c !== site.busca(q))] : BUSCAS(q);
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
    const href = u.origin + u.pathname;   // mantém o endereço como o site escreve (com ou sem barra no fim)
    const attrs = m[1] + " " + m[3];
    const titAttr = (attrs.match(/title\s*=\s*["']([^"']+)["']/i) || [])[1];
    const img = (m[4].match(/<img[^>]+(?:data-src|data-lazy-src|src)\s*=\s*["']([^"']+)["']/i) || [])[1];
    const alt = (m[4].match(/<img[^>]+alt\s*=\s*["']([^"']+)["']/i) || [])[1];
    const doEndereco = mm[1].replace(/^\d+[-_]+/, "").replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
    const titulo = limpa(titAttr || m[4]) || limpa(alt) || doEndereco;
    const chave = href.replace(/\/$/, "");
    const v = achados.get(chave) || { href, titulo: "", capa: "" };
    if (titulo.length > v.titulo.length && titulo.length < 140) v.titulo = titulo;
    if (img && !v.capa) { try { v.capa = new URL(img, base).href; } catch (e) {} }
    achados.set(chave, v);
  }
  return [...achados.values()];
}

// Versões curtas de um nome para a busca do site: a 1ª palavra que importa (sem artigos)
// e, se o nome for uma palavra só e comprida, o começo dela.
const MIUDAS = new Set("o a os as um uma the an of and de da do das dos e em no na nos nas to in on my meu minha i is el la los las un una del y le les du des et".split(" "));
function curtosDe(nome) {
  const ws = norm(nome).split(" ").filter(w => /^[a-z0-9]+$/.test(w));
  const out = [];
  const forte = ws.find(w => w.length >= 3 && !MIUDAS.has(w) && !/^\d+$/.test(w));
  if (forte && ws.length > 1) out.push(forte);
  if (ws.length === 1 && ws[0].length >= 8) out.push(ws[0].slice(0, 4));
  return out;
}

// Procura a obra no site por todos os nomes dela (o do card e os do catálogo: inglês, japonês, português…).
// Devolve [{href, titulo, capa}] com os mais parecidos primeiro.
export async function buscarObra(site, nomes, fetchPage, http) {
  const lista0 = (Array.isArray(nomes) ? nomes : [nomes]).map(x => String(x || "").trim()).filter(x => x.length >= 2);
  const vistos = new Set(), lista = [];
  for (const n of lista0) { const k = norm(n); if (k && !vistos.has(k)) { vistos.add(k); lista.push(n); } }
  if (!lista.length) return [];
  const alvos = lista.map(norm);
  // "Nano Machine" e "Nanomachine" contam como o mesmo nome
  const junto = (x) => x.replace(/ /g, "");
  // quase igual (1–2 letras de diferença: "Nano Machine" ≈ "Nano Mashin") também vale
  const pont1 = (tt) => { const t = norm(tt), tj = junto(t); if (!t) return 0; let m = 0; for (const a of alvos) { const aj = junto(a); m = Math.max(m, t === a || tj === aj ? 3 : quaseIgual(tj, aj) || tj.startsWith(aj) || aj.startsWith(tj) ? 2 : tj.includes(aj) || aj.includes(tj) ? 1 : 0); } return m; };
  const pont = (r) => Math.max(pont1(r.titulo), pont1(r.alt));
  // 1º os nomes inteiros (todas as línguas); se nada bater, versões curtas de cada nome
  // ("Nanomachine" → "nano", "Trash of the Count's Family" → "trash", "O Lixo da Família do Conde" → "lixo").
  const cheios = lista.slice(0, 10);
  const curtos = [...new Set(lista.flatMap(curtosDe))].filter(c => !cheios.some(n => norm(n) === c)).slice(0, 8);
  const consultas = [...cheios, ...curtos];
  let respondeu = false, ultimoErro = "";
  const semResposta = () => { const r = []; if (!respondeu) { r.falhou = true; r.erro = ultimoErro; } return r; };
  if (site.api) {
    if (!http) return semResposta();
    for (const q of consultas) {
      let achados; try { achados = await buscaApi(site, q, http); respondeu = true; } catch (e) { ultimoErro = String((e && e.message) || e).slice(0, 120); continue; }
      const bons = achados.filter(r => pont(r) > 0).sort((a, b) => pont(b) - pont(a) || a.titulo.length - b.titulo.length);
      if (bons.length) return bons.slice(0, 8);
    }
    return semResposta();
  }
  // Um caminho de busca só "funciona" se trouxer a obra procurada: alguns sites ignoram a busca
  // e devolvem a página inicial cheia de mangás (era isso que travava o Manga Dash).
  let mortos = new Set();
  for (const q of consultas) {
    const cams = buscasDo(site, q);
    for (let i = 0; i < cams.length; i++) {
      if (mortos.has(i)) continue;
      let html; try { html = await fetchPage(site.url + cams[i]); respondeu = true; } catch (e) { ultimoErro = String((e && e.message) || e).slice(0, 120); mortos.add(i); continue; }
      const achados = extrair(html, site.url);
      if (!achados.length) { mortos.add(i); continue; }
      const bons = achados.filter(r => pont(r) > 0).sort((a, b) => pont(b) - pont(a) || a.titulo.length - b.titulo.length);
      if (bons.length) { await capaDaObra(bons[0], fetchPage); return bons.slice(0, 8); }
    }
  }
  return semResposta();
}
// Dois nomes (já sem espaços) quase iguais: nomes de 6+ letras com até 1 letra diferente a cada 6 (arredondado para cima).
function quaseIgual(a, b) {
  if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 2) return false;
  const lim = Math.ceil(Math.max(a.length, b.length) / 6);
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let menor = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < menor) menor = cur[j]; }
    if (menor > lim) return false; ant = cur;
  }
  return ant[b.length] <= lim;
}

// A partir da página da obra, descobre o "molde" do link de capítulo.
// Ex.: .../manga/black-clover/capitulo-389/  →  { t: ".../manga/black-clover/capitulo-{n}/", s: "-" }
export function moldeCapitulo(html, obraUrl) {
  let base; try { base = new URL(obraUrl); } catch (e) { return null; }
  const direto = moldeDireto(obraUrl); if (direto) return direto;
  const cont = new Map(); let sep = "";
  // só vale capítulo com número no endereço e dentro da página da obra (sites como o Nexus usam códigos: aí não há molde)
  const rx = /^(.*?(?:^|[/_-])(?:cap[ií]tulo|capitulo|chapter|chap|cap|ch|episodio|ep)[-_/.]?)(\d{1,5})(?:([-._])(\d{1,2}))?(\/?)$/i;
  const obraPath = base.pathname.replace(/\/$/, "");
  if (!ehPaginaDeObra(obraUrl)) return null;   // link de busca ou da página inicial: não dá para saber o formato do capítulo
  for (const m of html.matchAll(/href\s*=\s*["']([^"'#?]+)["']/gi)) {
    let u; try { u = new URL(m[1], base); } catch (e) { continue; }
    if (u.origin !== base.origin) continue;
    if (obraPath && !u.pathname.startsWith(obraPath + "/")) continue;
    const mm = u.pathname.match(rx); if (!mm) continue;
    if (mm[3] && !sep) sep = mm[3];
    const t = u.origin + mm[1] + "{n}" + mm[5];
    cont.set(t, (cont.get(t) || 0) + 1);
  }
  if (!cont.size) return null;
  const slug = base.pathname.split("/").filter(Boolean).pop() || "";
  const melhor = [...cont.entries()].sort((a, b) => ((b[0].includes(slug) ? 1000 : 0) + b[1]) - ((a[0].includes(slug) ? 1000 : 0) + a[1]))[0][0];
  return { t: melhor, s: sep || "." };
}
// ---------- capítulos em partes (175.1, 175.5, 175.10 …) ----------
// O número depois do ponto é o NÚMERO DA PARTE, não decimal: 175.10 é a parte 10 (vem depois da 175.9).
// Guardado como capítulo + parte/1000 (175.10 → 175.01; 175.1 → 175.001), o que mantém a ordem certa.
// Valores antigos (uma casa: 175.5 = parte 5) continuam sendo entendidos.
export function capNum(inteiro, parte) {
  const i = Number(inteiro) || 0, pt = Number(parte) || 0;
  return pt > 0 ? Math.round((i + pt / 1000) * 1000) / 1000 : i;
}
export function capPartes(v) {
  v = Number(v) || 0; const i = Math.floor(v + 1e-9), f = v - i;
  const p = Math.round(f * 1000); if (!p) return [i, 0];
  return [i, p % 100 === 0 ? p / 100 : p];   // .1 … .9 redondos = jeito antigo (uma casa: 175.5 = parte 5)
}
// "175,10" / "175.10" / "175-10" / "175:10" / "175 (10)" → parte 10 do capítulo 175 (qualquer separador)
export const PARTE_RX = "(?:\\s*[.,_:\\-]\\s*|\\s*\\(\\s*)(\\d{1,3})\\s*\\)?";
export function capDeTexto(t) {
  const m = String(t ?? "").trim().match(new RegExp("^(\\d{1,5})(?:" + PARTE_RX + ")?"));
  return m ? capNum(m[1], m[2]) : null;
}
// Link direto do capítulo n (ou null)
export function linkCapitulo(molde, n) {
  const [i, pt] = capPartes(n); if (!molde || !molde.t || !(i > 0 || pt > 0)) return null;
  return molde.t.replace("{n}", pt ? i + (molde.s || ".") + pt : String(i));
}

// O molde só vale se o capítulo ficar "dentro" da página da obra (protege contra moldes errados já salvos)
export function moldeValido(molde, obraUrl) {
  if (!ehPaginaDeObra(obraUrl)) return false;
  try { const t = new URL(molde.t.replace("{n}", "1")), o = new URL(obraUrl);
    if (t.hostname !== o.hostname) return false;
    // MangaFreak: o capítulo fica fora da pasta da obra, mas é exatamente o molde que o próprio app monta
    const st = siteDe(obraUrl); if (st && (st.molde === "freak" || st.molde === "nexus")) { const d = moldeDireto(obraUrl); return !!d && d.t === molde.t; }
    return t.pathname.startsWith(o.pathname.replace(/\/$/, "") + "/"); } catch (e) { return false; }
}

// Página de uma obra de verdade (e não a busca ou a página inicial do site)
export function ehPaginaDeObra(url) {
  try { const u = new URL(url); const p = u.pathname.replace(/\/$/, "");
    if (!p || p === "") return false;
    if (/[?&](s|q|search|busca|pesquisa)=/i.test(u.search)) return false;
    if (/\/(search|busca|pesquisa|procurar)(\/|$)/i.test(p)) return false;
    return true; } catch (e) { return false; }
}

// ---------- sites com busca própria ----------
const UA_PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
// Faz a mesma consulta que a caixa de busca do site faz. Devolve [{href, titulo, alt, capa, ultimo}]
async function buscaApi(site, q, http) {
  if (site.api === "lycan") {
    const txt = await http(site.url + "/api/series", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/plain, */*", "Accept-Language": "pt-BR,pt;q=0.9", "User-Agent": UA_PC, Origin: site.url, Referer: site.url + "/" }, body: JSON.stringify({ search: q, limit: 12 }) });
    const d = JSON.parse(txt); const lista = (d && d.series) || [];
    return lista.filter(x => x && x.slug).map(x => ({ href: site.url + "/series/" + x.slug, titulo: limpa(x.title || x.original_title || x.slug), alt: limpa(x.original_title || ""), capa: x.coverUrl || "", ultimo: capDoNome((x.last_chapters || [])[0]) }));
  }
  return [];
}
const capDoNome = (t) => { const m = String(t || "").match(/(\d{1,5}(?:(?:[.,:_-]|\s?\()\d{1,3}\)?)?)(?!\d)/); return m ? capDeTexto(m[1]) : null; };
// Último capítulo da obra pela busca própria do site (para o aviso de capítulo novo). null se não der.
export async function ultimoCapApi(obraUrl, http) {
  const site = siteDe(obraUrl); if (!site || !site.api || !http) return null;
  let slug = ""; try { slug = new URL(obraUrl).pathname.replace(/\/$/, "").split("/").pop(); } catch (e) { return null; }
  if (!slug) return null;
  const q = slug.replace(/-\d{6,}$/, "").replace(/-/g, " ");
  const r = await buscaApi(site, q, http);
  const x = r.find(o => o.href.replace(/\/$/, "").endsWith("/" + slug));
  return x ? x.ultimo : null;
}

// Capa pela página da obra (imagem de compartilhamento), para sites que não mostram capa na busca
async function capaDaObra(r, fetchPage) {
  if (!r || r.capa || !fetchPage) return;
  try {
    const html = await fetchPage(r.href);
    const m = html.match(/<meta[^>]+(?:property|name)\s*=\s*["'](?:og:image|twitter:image)["'][^>]*content\s*=\s*["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*(?:property|name)\s*=\s*["'](?:og:image|twitter:image)["']/i);
    if (m) r.capa = new URL(m[1].replace(/&amp;/g, "&"), r.href).href;
    if (/^\d+\s/.test(r.titulo)) { const t = html.match(/<meta[^>]+property\s*=\s*["']og:title["'][^>]*content\s*=\s*["']([^"']+)["']/i); if (t) r.titulo = limpa(t[1]).replace(/\s*[-|–].*$/, "") || r.titulo; }
  } catch (e) { }
}
