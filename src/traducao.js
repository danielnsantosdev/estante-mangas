// Tradução por IA dos sites em inglês (protótipo no PC).
// Caminho grátis: o próprio aparelho lê os baloes (Tesseract, roda aqui dentro), o servidor da
// Cloudflare traduz com o DeepL e o app desenha o português por cima de cada balão na janela de leitura.
// Nada de imagem é guardado: só o texto traduzido e a posição dos baloes (cache neste aparelho).

const SERVIDOR = "https://estante-traducao.danielnsantos99.workers.dev";
const TESS_JS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const CACHE = "estante-trad2:";   // trocar o número apaga o cache antigo (leituras feitas com o método anterior)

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

// ---------- lendo os balões de uma página ----------
// 1) acha os balões: áreas brancas fechadas da página (as faixas brancas entre os quadros encostam na borda e ficam de fora)
// 2) lê cada balão separado, ampliado e em preto e branco, no modo "um bloco de texto"
// 3) se a página não tiver balão branco (narração, fundo colorido), lê a página no modo "texto espalhado"
function limpar(t) {
  let s = String(t || "").replace(/-\s*\n\s*/g, "").replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/[|_~`^{}<>\\]/g, "").replace(/\s+([,.!?])/g, "$1");
  return s;
}
// mangá costuma vir todo em maiúsculas: o DeepL traduz melhor em frase normal
function fraseNormal(s) {
  const letras = s.replace(/[^A-Za-z]/g, ""); if (!letras) return s;
  const maius = letras.replace(/[^A-Z]/g, "").length / letras.length;
  if (maius < 0.7) return s;
  return s.toLowerCase().replace(/(^\s*\w|[.!?]\s+\w)/g, c => c.toUpperCase()).replace(/\bi\b/g, "I").replace(/\bi'/g, "I'");
}
function pareceTexto(s) {
  const letras = (s.match(/[A-Za-z]/g) || []).length;
  const palavras = s.split(/\s+/).filter(w => /[A-Za-z]{2,}/.test(w)).length;
  return letras >= 2 && letras / Math.max(1, s.replace(/\s/g, "").length) > 0.6 && palavras >= 1;
}
const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?'\"-:;… ";

async function carregarImagem(dataUrl) { const im = new Image(); im.src = dataUrl; await im.decode(); return im; }

export function acharBaloes(px, w, h) {
  // px: pixels RGBA da página já reduzida (largura até 700)
  const n = w * h, branco = new Uint8Array(n), escuro = new Uint8Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const r = px[q], gg = px[q + 1], b = px[q + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    branco[i] = mn > 212 && mx - mn < 34 ? 1 : 0;
    escuro[i] = (r * 0.3 + gg * 0.59 + b * 0.11) < 110 ? 1 : 0;
  }
  const rot = new Int32Array(n), pilha = new Int32Array(n); let id = 0; const comps = [];
  for (let s0 = 0; s0 < n; s0++) {
    if (!branco[s0] || rot[s0]) continue;
    id++; let topo = 0; pilha[topo++] = s0; rot[s0] = id;
    let area = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, borda = false;
    while (topo) {
      const p = pilha[--topo]; area++;
      const x = p % w, y = (p / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) borda = true;
      if (x > 0 && branco[p - 1] && !rot[p - 1]) { rot[p - 1] = id; pilha[topo++] = p - 1; }
      if (x < w - 1 && branco[p + 1] && !rot[p + 1]) { rot[p + 1] = id; pilha[topo++] = p + 1; }
      if (y > 0 && branco[p - w] && !rot[p - w]) { rot[p - w] = id; pilha[topo++] = p - w; }
      if (y < h - 1 && branco[p + w] && !rot[p + w]) { rot[p + w] = id; pilha[topo++] = p + w; }
    }
    comps.push({ area, x0, x1, y0, y1, borda });
  }
  const tela = w * h, out = [];
  for (const c of comps) {
    if (c.borda) continue;
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    if (c.area < tela * 0.0012 || c.area > tela * 0.22 || bw < 18 || bh < 12) continue;
    if (c.area / (bw * bh) < 0.32) continue;                 // faixas finas (bordas, linhas) não são balão
    let esc = 0; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) esc += escuro[y * w + x];
    const fr = esc / (bw * bh);
    if (fr < 0.008 || fr > 0.45) continue;                   // balão tem texto escuro dentro, mas não é desenho
    out.push({ x: c.x0, y: c.y0, w: bw, h: bh });
  }
  return out;
}
function baloesDaImagem(im) {
  const W = im.naturalWidth, H = im.naturalHeight;
  const k = Math.min(1, 700 / W), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
  return acharBaloes(g.getImageData(0, 0, w, h).data, w, h).map(b => ({ x: b.x / k, y: b.y / k, w: b.w / k, h: b.h / k }));
}

function recorte(im, b, margem) {
  const x = Math.max(0, Math.floor(b.x - margem)), y = Math.max(0, Math.floor(b.y - margem));
  const x2 = Math.min(im.naturalWidth, Math.ceil(b.x + b.w + margem)), y2 = Math.min(im.naturalHeight, Math.ceil(b.y + b.h + margem));
  const cw = x2 - x, ch = y2 - y, esc = cw < 500 ? Math.min(3, 500 / cw) : 1;
  const cv = document.createElement("canvas"); cv.width = Math.round(cw * esc); cv.height = Math.round(ch * esc);
  const g = cv.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high";
  g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(im, x, y, cw, ch, 0, 0, cv.width, cv.height);
  const d = g.getImageData(0, 0, cv.width, cv.height), p = d.data;
  for (let q = 0; q < p.length; q += 4) { const l = p[q] * 0.3 + p[q + 1] * 0.59 + p[q + 2] * 0.11; const v = l < 150 ? 0 : 255; p[q] = p[q + 1] = p[q + 2] = v; }
  g.putImageData(d, 0, 0);
  return { cv, x, y, esc };
}
function caixaDasPalavras(data, rc, minConf) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, ok = 0;
  for (const wd of data.words || []) { if ((wd.confidence || 0) < minConf || !/[A-Za-z]/.test(wd.text || "")) continue; const b = wd.bbox; x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); ok++; }
  if (!ok) return null;
  return { x: rc.x + x0 / rc.esc, y: rc.y + y0 / rc.esc, w: (x1 - x0) / rc.esc, h: (y1 - y0) / rc.esc };
}

async function lerPagina(dataUrl) {
  const w = await leitorDeTexto();
  const im = await carregarImagem(dataUrl);
  const caixas = [];
  const baloes = baloesDaImagem(im);
  if (baloes.length) {
    await w.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: LETRAS, preserve_interword_spaces: "1" });
    for (const b of baloes) {
      const rc = recorte(im, b, Math.max(4, Math.min(b.w, b.h) * 0.04));
      const { data } = await w.recognize(rc.cv);
      const txt = limpar(data.text);
      if (!pareceTexto(txt) || (data.confidence || 0) < 30) continue;
      const tb = caixaDasPalavras(data, rc, 20);
      // cobre o texto (um pouco maior), sem sair do balão
      const c = tb ? { x: tb.x - tb.w * 0.08, y: tb.y - tb.h * 0.12, w: tb.w * 1.16, h: tb.h * 1.24 } : { x: b.x + b.w * 0.12, y: b.y + b.h * 0.12, w: b.w * 0.76, h: b.h * 0.76 };
      const xa = Math.max(c.x, b.x), ya = Math.max(c.y, b.y), xb = Math.min(c.x + c.w, b.x + b.w), yb = Math.min(c.y + c.h, b.y + b.h);
      caixas.push({ x: xa, y: ya, w: xb - xa, h: yb - ya, en: txt });
    }
  }
  if (!caixas.length) {
    // sem balão branco: lê a página inteira no modo "texto espalhado" e junta as linhas próximas
    await w.setParameters({ tessedit_pageseg_mode: "11", tessedit_char_whitelist: LETRAS, preserve_interword_spaces: "1" });
    const { data } = await w.recognize(im);
    const linhas = (data.lines || []).filter(l => (l.confidence || 0) >= 45 && pareceTexto(limpar(l.text)));
    const grupos = [];
    for (const l of linhas.sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
      const b = l.bbox, alt = b.y1 - b.y0;
      const gr = grupos.find(g => b.y0 - g.y1 < alt * 0.9 && b.x0 < g.x1 + alt && b.x1 > g.x0 - alt);
      if (gr) { gr.x0 = Math.min(gr.x0, b.x0); gr.x1 = Math.max(gr.x1, b.x1); gr.y1 = Math.max(gr.y1, b.y1); gr.t += " " + l.text; }
      else grupos.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, t: l.text });
    }
    for (const g of grupos) { const txt = limpar(g.t); if (pareceTexto(txt)) caixas.push({ x: g.x0, y: g.y0, w: g.x1 - g.x0, h: g.y1 - g.y0, en: txt }); }
  }
  return { caixas, nw: im.naturalWidth, nh: im.naturalHeight };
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
      const lida = await lerPagina(dataUrl), caixas = lida.caixas, dim = { nw: lida.nw, nh: lida.nh };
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
