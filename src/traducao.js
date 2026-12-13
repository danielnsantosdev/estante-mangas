// Tradução por IA dos sites em inglês (protótipo no PC).
// Caminho grátis: o próprio aparelho lê os baloes (Tesseract, roda aqui dentro), o servidor da
// Cloudflare traduz com o DeepL e o app desenha o português por cima de cada balão na janela de leitura.
// Nada de imagem é guardado: só o texto traduzido e a posição dos baloes (cache neste aparelho).

const SERVIDOR = "https://estante-traducao.danielnsantos99.workers.dev";
const TESS_JS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const CACHE = "estante-trad:";

let tessWorker = null, tessCarregando = null;
async function leitorDeTexto() {
  if (tessWorker) return tessWorker;
  if (!tessCarregando) tessCarregando = (async () => {
    if (!window.Tesseract) await new Promise((ok, erro) => {
      const s = document.createElement("script"); s.src = TESS_JS; s.onload = ok; s.onerror = () => erro(new Error("não carregou o leitor de texto"));
      document.head.appendChild(s);
    });
    tessWorker = await window.Tesseract.createWorker("eng");
    return tessWorker;
  })();
  try { return await tessCarregando; } catch (e) { tessCarregando = null; throw e; }
}

// ---------- lendo os baloes de uma página ----------
function paragrafos(data) {
  if (Array.isArray(data.paragraphs) && data.paragraphs.length) return data.paragraphs;
  const out = []; for (const b of data.blocks || []) for (const p of b.paragraphs || []) out.push(p); return out;
}
function limpar(t) {
  let s = String(t || "").replace(/-\s*\n\s*/g, "").replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/[|_~`^]/g, "").replace(/\s+([,.!?])/g, "$1");
  return s;
}
// mangá costuma vir todo em maiúsculas: o DeepL traduz melhor em frase normal
function fraseNormal(s) {
  const letras = s.replace(/[^A-Za-z]/g, ""); if (!letras) return s;
  const maius = letras.replace(/[^A-Z]/g, "").length / letras.length;
  if (maius < 0.7) return s;
  return s.toLowerCase().replace(/(^\s*\w|[.!?]\s+\w)/g, c => c.toUpperCase()).replace(/\bi\b/g, "I");
}
function pareceTexto(s) {
  const letras = (s.match(/[A-Za-z]/g) || []).length;
  return s.length >= 2 && letras >= 2 && letras / s.length > 0.55;
}
async function lerPagina(dataUrl) {
  const w = await leitorDeTexto();
  const { data } = await w.recognize(dataUrl);
  const caixas = [];
  for (const p of paragrafos(data)) {
    const txt = limpar(p.text); if (!pareceTexto(txt) || (p.confidence || 0) < 35) continue;
    const b = p.bbox; if (!b) continue;
    caixas.push({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0, en: txt });
  }
  return caixas;
}

// ---------- servidor da tradução ----------
async function traduzirTextos(textos, token) {
  if (!textos.length) return [];
  const r = await fetch(SERVIDOR + "/traduzir", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ textos: textos.map(fraseNormal) }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erro || "tradução " + r.status);
  return d.traducoes || [];
}

// ---------- desenhando por cima das páginas (código que roda dentro da página do site) ----------
const PAGINA_JS = `(function(){
  if (window.__estTrad) return true;
  var dados = {}, ligado = true;
  function acha(src){ var L = document.images; for (var i=0;i<L.length;i++){ var im=L[i]; var s=im.currentSrc||im.src||''; if (s===src||im.getAttribute('data-src')===src||im.getAttribute('data-lazy-src')===src) return im; } return null; }
  function cabe(el, box){ var f = parseFloat(el.style.fontSize); var n=0; while ((el.scrollHeight > box.clientHeight + 1 || el.scrollWidth > box.clientWidth + 1) && f > 7 && n < 40){ f -= 0.5; el.style.fontSize = f + 'px'; n++; } }
  function desenha(src){
    var d = dados[src]; if (!d) return; var im = acha(src); if (!im) return;
    if (d.camada && d.camada.parentNode) d.camada.parentNode.removeChild(d.camada);
    var r = im.getBoundingClientRect(); if (r.width < 50) return;
    var esc = r.width / d.nw;
    var c = document.createElement('div'); c.className = 'est-trad';
    c.style.cssText = 'position:absolute;left:'+(r.left+window.scrollX)+'px;top:'+(r.top+window.scrollY)+'px;width:'+r.width+'px;height:'+r.height+'px;pointer-events:none;z-index:2147483000;display:'+(ligado?'block':'none');
    d.caixas.forEach(function(b){
      if (!b.pt) return;
      var pad = 3*esc, bx = document.createElement('div');
      bx.style.cssText = 'position:absolute;left:'+((b.x*esc)-pad)+'px;top:'+((b.y*esc)-pad)+'px;width:'+((b.w*esc)+2*pad)+'px;height:'+((b.h*esc)+2*pad)+'px;background:#fff;border-radius:'+(8*esc+4)+'px;display:flex;align-items:center;justify-content:center;overflow:hidden;box-sizing:border-box;padding:2px';
      var t = document.createElement('div'); t.textContent = b.pt.toUpperCase();
      t.style.cssText = 'font:700 '+Math.max(9, Math.min(22, b.h*esc/2.4))+'px "Comic Neue","Comic Sans MS","Arial Narrow",Arial,sans-serif;line-height:1.08;color:#111;text-align:center;letter-spacing:.2px;word-break:break-word';
      bx.appendChild(t); c.appendChild(bx);
    });
    document.body.appendChild(c); d.camada = c;
    c.querySelectorAll('div > div').forEach(function(t){ cabe(t, t.parentNode); });
  }
  function tudo(){ for (var s in dados) desenha(s); }
  var tm = null; function depois(){ clearTimeout(tm); tm = setTimeout(tudo, 250); }
  window.addEventListener('resize', depois);
  try { new ResizeObserver(depois).observe(document.body); } catch(e) {}
  window.__estTrad = {
    por: function(src, nw, nh, caixas){ dados[src] = { nw: nw, nh: nh, caixas: caixas }; desenha(src); return true; },
    ligar: function(v){ ligado = !!v; for (var s in dados) if (dados[s].camada) dados[s].camada.style.display = ligado ? 'block' : 'none'; return ligado; },
    limpar: function(){ for (var s in dados) if (dados[s].camada && dados[s].camada.parentNode) dados[s].camada.parentNode.removeChild(dados[s].camada); dados = {}; return true; }
  };
  return true;
})()`;

const LISTA_JS = `(function(){
  // As páginas do capítulo ficam todas na mesma pasta do site (ex.: .../black_clover_369/black_clover_369_1.jpg).
  // Pega TODAS as imagens (até as que ainda não carregaram) e fica com a pasta que tem mais imagens:
  // assim capas de outros mangás, banners e anúncios ficam de fora.
  var vistos = {}, todas = [];
  Array.prototype.forEach.call(document.images, function(im){
    var src = im.getAttribute('data-src') || im.getAttribute('data-original') || im.getAttribute('data-lazy-src') || im.getAttribute('data-url') || im.currentSrc || im.src || '';
    if (!/^https?:/i.test(src)) { try { src = new URL(src, location.href).href; } catch(e) { return; } }
    if (vistos[src] || /logo|avatar|icon|sprite|loading|placeholder/i.test(src)) return;
    vistos[src] = 1;
    var r = im.getBoundingClientRect();
    var u; try { u = new URL(src); } catch(e) { return; }
    var pasta = u.host + u.pathname.replace(/[^\\/]*$/, '');
    todas.push({ src: src, pasta: pasta, nw: im.naturalWidth || 0, nh: im.naturalHeight || 0, larg: r.width, topo: r.top + window.scrollY });
  });
  var conta = {}; todas.forEach(function(x){ conta[x.pasta] = (conta[x.pasta] || 0) + 1; });
  var melhor = null; for (var p in conta) if (!melhor || conta[p] > conta[melhor]) melhor = p;
  var out;
  if (melhor && conta[melhor] >= 3) out = todas.filter(function(x){ return x.pasta === melhor; });
  else out = todas.filter(function(x){ return (x.nw >= 400 && x.nh >= 300) || x.larg >= 300; });
  out.sort(function(a,b){ return a.topo - b.topo; });
  return { url: location.href, imgs: out.map(function(x){ return { src: x.src, nw: x.nw, nh: x.nh }; }) };
})()`;

// ---------- o trabalho completo de um capítulo ----------
// executar(code) → valor devolvido pela página; baixarImagem(src, referer) → { tipo, b64 }; token() → login do Firebase
export async function traduzirCapitulo({ executar, baixarImagem, token, progresso, cancelado }) {
  await executar(PAGINA_JS);
  const lista = await executar(LISTA_JS);
  const imgs = (lista && lista.imgs) || [];
  if (!imgs.length) throw new Error("não achei as páginas do capítulo");
  let feitas = 0, baloes = 0, falhas = 0, ultimoErro = "";
  progresso && progresso(0, imgs.length);
  for (const im of imgs) {
    if (cancelado && cancelado()) return { feitas, total: imgs.length, baloes };
    let pagina = null;
    try { pagina = JSON.parse(localStorage.getItem(CACHE + im.src) || "null"); } catch (e) { }
    if (!pagina) {
      let bin;
      try { bin = await baixarImagem(im.src, lista.url); }
      catch (e) { falhas++; ultimoErro = String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""); progresso && progresso(++feitas, imgs.length); continue; }   // pula só esta imagem
      const dataUrl = `data:${bin.tipo || "image/jpeg"};base64,${bin.b64}`;
      const dim = await new Promise((ok) => { const i = new Image(); i.onload = () => ok({ nw: i.naturalWidth, nh: i.naturalHeight }); i.onerror = () => ok({ nw: im.nw, nh: im.nh }); i.src = dataUrl; });
      const caixas = await lerPagina(dataUrl);
      const pt = await traduzirTextos(caixas.map(c => c.en), await token());
      caixas.forEach((c, k) => { c.pt = pt[k] || ""; });
      pagina = { nw: dim.nw, nh: dim.nh, caixas };
      try { localStorage.setItem(CACHE + im.src, JSON.stringify(pagina)); } catch (e) { }
    }
    baloes += pagina.caixas.length;
    await executar(`window.__estTrad && window.__estTrad.por(${JSON.stringify(im.src)}, ${pagina.nw}, ${pagina.nh}, ${JSON.stringify(pagina.caixas)})`);
    feitas++; progresso && progresso(feitas, imgs.length);
  }
  if (falhas && falhas === imgs.length) throw new Error("não consegui baixar as páginas — " + ultimoErro);
  return { feitas, total: imgs.length, baloes, falhas };
}
export const mostrarTraducao = (executar, ligado) => executar(`window.__estTrad ? window.__estTrad.ligar(${ligado ? "true" : "false"}) : false`);
