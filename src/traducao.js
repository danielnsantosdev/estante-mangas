// Tradução por IA dos sites em inglês (protótipo no PC).
// Caminho grátis: o próprio aparelho lê os balões (Tesseract, roda aqui dentro), o servidor da
// Cloudflare traduz com o DeepL (com a página inteira como contexto) e o app reescreve cada balão:
// apaga só as letras (o balão, o contorno e o desenho continuam os originais) e escreve o português no lugar.
// Tom: automático (padrão único). Tocar num balão mostra o texto original em inglês.
// Guardado neste aparelho: o recorte do balão já limpo, a posição e o texto (nada é enviado para fora além do texto).

const SERVIDOR = "https://estante-traducao.danielnsantos99.workers.dev";
const TESS_JS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const VERSAO = "v5:";   // trocar apaga o cache antigo (leituras feitas com o método anterior)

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

// ---------- cache (IndexedDB: cabe muito mais que o localStorage) ----------
let dbP = null;
const banco = () => dbP || (dbP = new Promise((ok, erro) => { const r = indexedDB.open("estante-traducao", 1); r.onupgradeneeded = () => r.result.createObjectStore("paginas"); r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); }));
async function cacheLer(k) { try { const db = await banco(); return await new Promise(ok => { const q = db.transaction("paginas").objectStore("paginas").get(VERSAO + k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); } catch (e) { return null; } }
async function cacheGravar(k, v) { try { const db = await banco(); await new Promise(ok => { const q = db.transaction("paginas", "readwrite").objectStore("paginas").put(v, VERSAO + k); q.onsuccess = () => ok(); q.onerror = () => ok(); }); } catch (e) { } }

// ---------- texto ----------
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
// palavra que parece palavra de verdade (filtro de lixo: "V4", "ZR", "SS" ficam de fora)
const CURTAS = new Set(["I", "A", "O", "OH", "AH", "EH", "UH", "HM", "HMM", "MM", "SH", "SHH", "TSK", "PSST", "ZZZ", "OK", "NO", "SO", "TO", "GO", "DO", "BE", "WE", "HE", "ME", "MY", "BY", "UP", "US", "IF", "IN", "IS", "IT", "OF", "ON", "OR", "AN", "AT", "AS", "AM", "HI", "YO", "YA"]);
function palavraBoa(t) {
  const w = String(t || "").replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
  if (!w) return /^[.,!?…-]+$/.test(t);               // pontuação solta ("...", "!!") pode
  if (/\d/.test(t) || !/^[A-Za-z]+(['’-][A-Za-z]+)*$/.test(w)) return false;
  const u = w.toUpperCase();
  if (u.length <= 2) return CURTAS.has(u);
  if (!/[AEIOUY]/.test(u)) return CURTAS.has(u);
  if (/[^AEIOUY]{5,}/.test(u)) return false;          // 5 consoantes seguidas não existe em inglês
  return true;
}
const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?'\"-:;… ";

async function carregarImagem(dataUrl) { const im = new Image(); im.src = dataUrl; await im.decode(); return im; }

// ---------- achando os balões ----------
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

// recorte ampliado e em preto e branco, só para LER o texto
function recorteLeitura(im, b, margem) {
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
  return cv;
}

// O balão limpo: recorte da página original em que só as letras (o que fica "preso" dentro da área branca)
// viram branco. Contorno preto, rabinho e desenho em volta continuam os pixels originais.
// Também devolve a área livre dentro do balão para escrever o português.
export function limparPixels(px, w, h) {
  const n = w * h, branco = new Uint8Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) { const r = px[q], g = px[q + 1], b = px[q + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); branco[i] = mn > 212 && mx - mn < 34 ? 1 : 0; }
  // maior área branca que não encosta na borda do recorte = o balão
  const rot = new Int32Array(n), pilha = new Int32Array(n); let id = 0, melhor = 0, melhorArea = 0;
  for (let s0 = 0; s0 < n; s0++) {
    if (!branco[s0] || rot[s0]) continue;
    id++; let topo = 0, area = 0, borda = false; pilha[topo++] = s0; rot[s0] = id;
    while (topo) {
      const p = pilha[--topo]; area++; const x = p % w, y = (p / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) borda = true;
      if (x > 0 && branco[p - 1] && !rot[p - 1]) { rot[p - 1] = id; pilha[topo++] = p - 1; }
      if (x < w - 1 && branco[p + 1] && !rot[p + 1]) { rot[p + 1] = id; pilha[topo++] = p + 1; }
      if (y > 0 && branco[p - w] && !rot[p - w]) { rot[p - w] = id; pilha[topo++] = p - w; }
      if (y < h - 1 && branco[p + w] && !rot[p + w]) { rot[p + w] = id; pilha[topo++] = p + w; }
    }
    if (!borda && area > melhorArea) { melhorArea = area; melhor = id; }
  }
  if (!melhor) return null;
  const balao = new Uint8Array(n); for (let i = 0; i < n; i++) balao[i] = rot[i] === melhor ? 1 : 0;
  // "fora" = tudo que se alcança pela borda sem atravessar o balão (inclui o contorno preto)
  const fora = new Uint8Array(n); let topo = 0;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const p = y * w + x; if (!balao[p] && !fora[p]) { fora[p] = 1; pilha[topo++] = p; } }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const p = y * w + x; if (!balao[p] && !fora[p]) { fora[p] = 1; pilha[topo++] = p; } }
  while (topo) {
    const p = pilha[--topo], x = p % w, y = (p / w) | 0;
    const viz = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
    for (const v of viz) if (v >= 0 && !balao[v] && !fora[v]) { fora[v] = 1; pilha[topo++] = v; }
  }
  // letras = o que não é balão e não é "fora" → vira branco
  let x0 = w, x1 = 0, y0 = h, y1 = 0, letras = 0;
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    if (balao[i] || !fora[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (!balao[i] && !fora[i]) { px[q] = px[q + 1] = px[q + 2] = 255; px[q + 3] = 255; letras++; }
    else if (balao[i]) { px[q] = px[q + 1] = px[q + 2] = 255; px[q + 3] = 255; }
    else px[q + 3] = 0;   // fora do balão: transparente, o desenho original aparece por baixo   // interior do balão branco limpo (some o "fantasma" das letras)
  }
  // área livre para o texto: retângulo que cabe dentro do balão (linhas do meio, do lado mais estreito)
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, ya = Math.round(y0 + bh * 0.14), yb = Math.round(y1 - bh * 0.14);
  // largura útil: média das linhas do meio (35%–65% da altura), onde o balão é mais largo
  let somaL = 0, somaR = 0, nl = 0;
  for (let y = Math.round(y0 + bh * 0.35); y <= Math.round(y0 + bh * 0.65); y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) { const i = y * w + x; if (balao[i] || !fora[i]) { if (a < 0) a = x; b = x; } }
    if (a >= 0) { somaL += a; somaR += b; nl++; }
  }
  let L = nl ? somaL / nl : x0, R = nl ? somaR / nl : x1;
  const larg = R - L, minimo = bw * 0.6;
  if (larg < minimo) { const c = (L + R) / 2; L = c - minimo / 2; R = c + minimo / 2; }
  const folga = Math.max(2, (R - L) * 0.1);
  return { letras, texto: { x: L + folga, y: ya, w: Math.max(10, R - L - 2 * folga), h: Math.max(10, yb - ya) } };
}
function balaoLimpo(im, b) {
  const m = 8;
  const x = Math.max(0, Math.floor(b.x - m)), y = Math.max(0, Math.floor(b.y - m));
  const x2 = Math.min(im.naturalWidth, Math.ceil(b.x + b.w + m)), y2 = Math.min(im.naturalHeight, Math.ceil(b.y + b.h + m));
  const w = x2 - x, h = y2 - y;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(im, x, y, w, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h);
  const r = limparPixels(d.data, w, h); if (!r || !r.letras) return null;
  g.putImageData(d, 0, 0);
  const img = cv.toDataURL("image/png");   // png: precisa da transparência
  return { x, y, w, h, img, tx: x + r.texto.x, ty: y + r.texto.y, tw: r.texto.w, th: r.texto.h };
}

// texto do balão só com as palavras lidas com segurança, na ordem das linhas
function textoSeguro(data) {
  const todas = [], boas = [];
  for (const l of data.lines || []) {
    const ws = [];
    for (const wd of l.words || []) { const t = String(wd.text || "").trim(); if (!t) continue; todas.push(t); if ((wd.confidence || 0) >= 55 && palavraBoa(t)) { ws.push(t); boas.push(t); } }
    if (ws.length) todas.push("\n"), boas.push("\n");
  }
  const reais = todas.filter(t => t !== "\n" && /[A-Za-z]/.test(t)).length, okReais = boas.filter(t => t !== "\n" && /[A-Za-z]/.test(t)).length;
  if (!okReais || okReais / Math.max(1, reais) < 0.6) return "";
  return limpar(boas.join(" ").replace(/ \n /g, "\n"));
}

async function lerPagina(dataUrl) {
  const w = await leitorDeTexto();
  const im = await carregarImagem(dataUrl);
  const caixas = [];
  const baloes = baloesDaImagem(im);
  if (baloes.length) {
    await w.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: LETRAS, preserve_interword_spaces: "1" });
    for (const b of baloes) {
      const { data } = await w.recognize(recorteLeitura(im, b, Math.max(4, Math.min(b.w, b.h) * 0.04)));
      const txt = textoSeguro(data);
      if (!txt) continue;
      const limpo = balaoLimpo(im, b);
      if (limpo) caixas.push({ ...limpo, en: txt });
      else caixas.push({ x: b.x + b.w * 0.1, y: b.y + b.h * 0.1, w: b.w * 0.8, h: b.h * 0.8, tx: b.x + b.w * 0.14, ty: b.y + b.h * 0.14, tw: b.w * 0.72, th: b.h * 0.72, en: txt });
    }
  } else {
    // página sem nenhum balão branco (narração, fundo colorido): lê no modo "texto espalhado"
    await w.setParameters({ tessedit_pageseg_mode: "11", tessedit_char_whitelist: LETRAS, preserve_interword_spaces: "1" });
    const { data } = await w.recognize(im);
    const grupos = [];
    for (const l of (data.lines || []).filter(l => (l.confidence || 0) >= 55).sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
      const b = l.bbox, alt = b.y1 - b.y0;
      const gr = grupos.find(g => b.y0 - g.y1 < alt * 0.9 && b.x0 < g.x1 + alt && b.x1 > g.x0 - alt);
      if (gr) { gr.x0 = Math.min(gr.x0, b.x0); gr.x1 = Math.max(gr.x1, b.x1); gr.y1 = Math.max(gr.y1, b.y1); gr.l.push(l); }
      else grupos.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, l: [l] });
    }
    for (const g of grupos) {
      const txt = textoSeguro({ lines: g.l }); if (!txt) continue;
      const pad = (g.y1 - g.y0) * 0.1;
      caixas.push({ x: g.x0 - pad, y: g.y0 - pad, w: g.x1 - g.x0 + 2 * pad, h: g.y1 - g.y0 + 2 * pad, tx: g.x0, ty: g.y0, tw: g.x1 - g.x0, th: g.y1 - g.y0, en: txt });
    }
  }
  return { caixas, nw: im.naturalWidth, nh: im.naturalHeight };
}

// ---------- servidor da tradução ----------
async function traduzirTextos(textos, token, contexto) {
  if (!textos.length) return [];
  const r = await fetch(SERVIDOR + "/traduzir", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ textos: textos.map(fraseNormal), contexto: fraseNormal(contexto || "").slice(0, 4000) }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erro || "tradução " + r.status);
  return d.traducoes || [];
}

// ---------- desenhando por cima das páginas (código que roda dentro da página do site) ----------
const PAGINA_JS = `(function(){
  if (window.__estTrad) return true;
  try { var st = document.createElement('style'); st.textContent = "@font-face{font-family:'EstanteLetreiro';src:url('https://cdn.jsdelivr.net/fontsource/fonts/comic-neue@latest/latin-700-normal.woff2') format('woff2');font-weight:700}.est-trad .est-b{position:absolute;pointer-events:auto;cursor:pointer}.est-trad .est-b img{position:absolute;inset:0;width:100%;height:100%;display:block}.est-trad .est-t{position:absolute;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden}.est-trad .est-t span{font-family:'EstanteLetreiro','Comic Neue','Comic Sans MS','Arial Narrow',Arial,sans-serif;font-weight:700;color:#111;line-height:1.1;word-break:normal;overflow-wrap:normal;hyphens:none;white-space:normal;display:block;max-width:100%;margin:0;padding:0;letter-spacing:normal;text-transform:none;text-shadow:none}.est-trad .est-b.en .est-t span{font-style:italic;color:#333}"; document.head.appendChild(st); } catch(e) {}
  var dados = {}, ligado = true;
  function acha(src){ var L = document.images; for (var i=0;i<L.length;i++){ var im=L[i]; var s=im.currentSrc||im.src||''; if (s===src||im.getAttribute('data-src')===src||im.getAttribute('data-lazy-src')===src||im.getAttribute('data-original')===src) return im; } return null; }
  function grande(sp, box){ var a = sp.getBoundingClientRect(), b = box.getBoundingClientRect(); return a.height > b.height + 1 || sp.scrollWidth > box.clientWidth + 1 || a.width > b.width + 1; }
  function cabe(sp, box){ var f = parseFloat(sp.style.fontSize); var n=0; while (grande(sp, box) && f > 6 && n < 80){ f -= 0.5; sp.style.fontSize = f + 'px'; n++; } }
  var esperandoFonte = false;
  function desenha(src){
    var d = dados[src]; if (!d) return; var im = acha(src); if (!im) return;
    if (d.camada && d.camada.parentNode) d.camada.parentNode.removeChild(d.camada);
    var r = im.getBoundingClientRect(); if (r.width < 50) return;
    var e = r.width / d.nw;
    var c = document.createElement('div'); c.className = 'est-trad';
    // presa no mesmo "pai" da imagem, na mesma posição dela: rola junto com a página
    var pai = im.offsetParent || document.body;
    var pr = pai.getBoundingClientRect();
    var esq = r.left - pr.left + pai.scrollLeft - (pai.clientLeft || 0), topo = r.top - pr.top + pai.scrollTop - (pai.clientTop || 0);
    if (pai === document.body || pai === document.documentElement) { esq = r.left + window.scrollX; topo = r.top + window.scrollY; }
    else if (getComputedStyle(pai).position === 'static') pai.style.position = 'relative';
    c.style.cssText = 'position:absolute;left:'+esq+'px;top:'+topo+'px;width:'+r.width+'px;height:'+r.height+'px;pointer-events:none;z-index:2147483000;display:'+(ligado?'block':'none');
    d.caixas.forEach(function(b){
      if (!b.pt) return;
      var bx = document.createElement('div'); bx.className = 'est-b';
      bx.style.cssText = 'left:'+(b.x*e)+'px;top:'+(b.y*e)+'px;width:'+(b.w*e)+'px;height:'+(b.h*e)+'px;' + (b.img ? '' : 'background:#fff;border-radius:'+(10*e+4)+'px');
      if (b.img) { var ig = document.createElement('img'); ig.src = b.img; ig.alt = ''; bx.appendChild(ig); }
      var t = document.createElement('div'); t.className = 'est-t';
      t.style.cssText = 'left:'+((b.tx-b.x)*e)+'px;top:'+((b.ty-b.y)*e)+'px;width:'+(b.tw*e)+'px;height:'+(b.th*e)+'px';
      var sp = document.createElement('span'); sp.textContent = b.pt.toUpperCase();
      sp.style.fontSize = Math.max(9, Math.min(24, b.th*e/2.6)) + 'px';
      t.appendChild(sp); bx.appendChild(t);
      bx.title = 'Toque para ver o original';
      bx.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); var en = bx.classList.toggle('en'); sp.textContent = en ? b.en : b.pt.toUpperCase(); sp.style.fontSize = Math.max(9, Math.min(24, b.th*e/2.6)) + 'px'; cabe(sp, t); });
      c.appendChild(bx);
    });
    pai.appendChild(c); d.camada = c;
    c.querySelectorAll('.est-t').forEach(function(t){ cabe(t.firstChild, t); });
    if (!esperandoFonte && document.fonts && document.fonts.status !== 'loaded') { esperandoFonte = true; document.fonts.ready.then(function(){ esperandoFonte = false; depois(); }); }
  }
  function tudo(){ for (var s in dados) desenha(s); }
  var tm = null; function depois(){ clearTimeout(tm); tm = setTimeout(tudo, 250); }
  window.addEventListener('resize', depois);
  try { new ResizeObserver(depois).observe(document.body); } catch(e) {}
  try { document.fonts && document.fonts.load("700 16px EstanteLetreiro").then(depois); } catch(e) {}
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

// ---------- o trabalho completo de um capítulo ----------
// executar(code) → valor devolvido pela página; baixarImagem(src, referer) → { tipo, b64 }; token() → login do Firebase
export async function traduzirCapitulo({ executar, baixarImagem, token, progresso, cancelado }) {
  await executar(PAGINA_JS);
  const lista = await executar(LISTA_JS);
  const imgs = (lista && lista.imgs) || [];
  if (!imgs.length) throw new Error("não achei as páginas do capítulo");
  let feitas = 0, baloes = 0, falhas = 0, ultimoErro = "", anterior = "";
  progresso && progresso(0, imgs.length);
  for (const im of imgs) {
    if (cancelado && cancelado()) return { feitas, total: imgs.length, baloes, falhas };
    let pagina = await cacheLer(im.src);
    if (!pagina) {
      let bin;
      try { bin = await baixarImagem(im.src, lista.url); }
      catch (e) { falhas++; ultimoErro = String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""); progresso && progresso(++feitas, imgs.length); continue; }   // pula só esta imagem
      const dataUrl = `data:${bin.tipo || "image/jpeg"};base64,${bin.b64}`;
      const lida = await lerPagina(dataUrl);
      const textos = lida.caixas.map(c => c.en);
      // contexto: o texto da página anterior + o desta página (o DeepL entende a cena; isso não conta no limite)
      const pt = await traduzirTextos(textos, await token(), (anterior + "\n" + textos.join("\n")).trim());
      lida.caixas.forEach((c, k) => { c.pt = pt[k] || ""; });
      pagina = { nw: lida.nw, nh: lida.nh, caixas: lida.caixas };
      await cacheGravar(im.src, pagina);
    }
    anterior = pagina.caixas.map(c => c.en).join("\n");
    baloes += pagina.caixas.length;
    await executar(`window.__estTrad && window.__estTrad.por(${JSON.stringify(im.src)}, ${pagina.nw}, ${pagina.nh}, ${JSON.stringify(pagina.caixas)})`);
    feitas++; progresso && progresso(feitas, imgs.length);
  }
  if (falhas && falhas === imgs.length) throw new Error("não consegui baixar as páginas — " + ultimoErro);
  return { feitas, total: imgs.length, baloes, falhas };
}
export const mostrarTraducao = (executar, ligado) => executar(`window.__estTrad ? window.__estTrad.ligar(${ligado ? "true" : "false"}) : false`);
