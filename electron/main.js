// Janela do app no Windows (Electron)
const { app, BrowserWindow, WebContentsView, session, shell, Menu, ipcMain, net } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

// Abre links sempre no Google Chrome (se estiver instalado); senão, no navegador padrão.
function chromePath() {
  const bases = [process.env.LOCALAPPDATA, process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"]].filter(Boolean);
  for (const b of bases) {
    const p = path.join(b, "Google", "Chrome", "Application", "chrome.exe");
    try { if (fs.existsSync(p)) return p; } catch (e) {}
  }
  return null;
}
function openLink(url) {
  if (!/^https?:\/\//i.test(url)) return;
  const chrome = chromePath();
  if (chrome) {
    try { spawn(chrome, [url], { detached: true, stdio: "ignore" }).unref(); return; } catch (e) {}
  }
  shell.openExternal(url);
}

if (!app.requestSingleInstanceLock()) app.quit();
let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 820, minWidth: 380, minHeight: 500,
    backgroundColor: "#f4efe5", autoHideMenuBar: true, title: "Estante de Mangás",
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, preload: path.join(__dirname, "preload.js") },
  });
  // Corretor ortográfico em português do Brasil: botão direito na palavra sublinhada mostra as sugestões
  try { win.webContents.session.setSpellCheckerLanguages(["pt-BR"]); } catch (e) {}
  win.webContents.on("context-menu", (_e, p) => {
    if (!p.isEditable) return;
    const itens = [];
    if (p.misspelledWord) {
      const sug = (p.dictionarySuggestions || []).slice(0, 6);
      if (sug.length) sug.forEach(w => itens.push({ label: w, click: () => win.webContents.replaceMisspelling(w) }));
      else itens.push({ label: "Sem sugestões", enabled: false });
      itens.push({ type: "separator" });
      itens.push({ label: "Adicionar ao dicionário", click: () => { try { win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord); } catch (e) {} } });
      itens.push({ type: "separator" });
    }
    itens.push({ label: "Recortar", role: "cut", enabled: p.editFlags.canCut }, { label: "Copiar", role: "copy", enabled: p.editFlags.canCopy },
      { label: "Colar", role: "paste", enabled: p.editFlags.canPaste }, { type: "separator" }, { label: "Selecionar tudo", role: "selectAll" });
    Menu.buildFromTemplate(itens).popup({ window: win });
  });
  win.maximize();   // abre sempre ocupando a tela toda
  win.loadFile(path.join(__dirname, "..", "www", "index.html"));
  win.webContents.on("did-finish-load", () => { try { win.webContents.setZoomFactor(1); } catch (e) {} });   // estante no tamanho normal
  // Links externos (site do mangá) abrem no navegador normal.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openLink(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("file://")) { e.preventDefault(); openLink(url); }
  });
}
// Busca o HTML de uma página (só http/https, até 3 MB, 15 s) para checar capítulos novos.
ipcMain.handle("fetch-text", async (_e, url) => {
  if (!/^https?:\/\//i.test(url)) throw new Error("url");
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await net.fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept-Language": "pt-BR,pt;q=0.9" } });
    if (!r.ok) throw new Error("http " + r.status);
    const txt = await r.text();
    return txt.slice(0, 3 * 1024 * 1024);
  } finally { clearTimeout(t); }
});
// Tradução: baixa a imagem de uma página do capítulo (até 15 MB, 20 s) para o leitor de balões.
ipcMain.handle("fetch-bin", async (_e, req) => {
  const { url, referer } = req || {};
  if (!/^https?:\/\//i.test(String(url || ""))) throw new Error("url");
  const h = hostDe(url);
  if (ehAnuncio(h)) throw new Error("anúncio " + h);
  const cab = { Accept: "image/avif,image/webp,image/*,*/*;q=0.8", ...(referer ? { Referer: String(referer) } : {}) };
  // 1º pela mesma conexão da janela de leitura (mesmos cookies e identidade da página); 2º pela conexão geral
  const tentativas = [
    () => leitorSessao().fetch(url, { headers: cab }),
    () => net.fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", Accept: cab.Accept } }),
  ];
  let ultimo = null;
  for (const t of tentativas) {
    const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await Promise.race([t(), new Promise((_, rej) => ctrl.signal.addEventListener("abort", () => rej(new Error("tempo"))))]);
      if (!r.ok) throw new Error("http " + r.status);
      const ab = await r.arrayBuffer();
      if (ab.byteLength > 15 * 1024 * 1024) throw new Error("imagem grande demais");
      return { tipo: r.headers.get("content-type") || "image/jpeg", b64: Buffer.from(ab).toString("base64") };
    } catch (e) { ultimo = e; } finally { clearTimeout(tm); }
  }
  throw new Error(String((ultimo && ultimo.message) || ultimo) + " (" + h + ")");
});
// Consultas ao catálogo (AniList, MyAnimeList, MangaDex) e ao tradutor. Só esses endereços são permitidos.
const API_OK = ["graphql.anilist.co", "api.jikan.moe", "api.mangadex.org", "api.mymemory.translated.net", "api.giphy.com", "api.klipy.com", "kitsu.app", "kitsu.io", "wallhaven.cc", "lycantoons.com"];
ipcMain.handle("http", async (_e, req) => {
  const { url, method = "GET", headers = {}, body } = req || {};
  let host = ""; try { host = new URL(url).hostname; } catch (e) {}
  if (!/^https:\/\//i.test(url) || !API_OK.includes(host)) throw new Error("endereço não permitido");
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await net.fetch(url, { method, headers: { "User-Agent": "EstanteDeMangas/1.0", ...headers }, body: body || undefined, signal: ctrl.signal });
    const txt = await r.text();
    if (!r.ok) throw new Error("http " + r.status);
    return txt.slice(0, 3 * 1024 * 1024);
  } finally { clearTimeout(t); }
});
// Atualizar por dentro do app: baixa o instalador novo (GitHub), fecha e reabre já atualizado.
let atualizando = false;
ipcMain.handle("atualizar", async () => {
  if (atualizando) return true; atualizando = true;
  try {
    const { autoUpdater } = require("electron-updater");
    autoUpdater.autoDownload = false; autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.removeAllListeners("download-progress");
    autoUpdater.on("download-progress", (p) => { if (win && !win.isDestroyed()) win.webContents.send("upd-prog", p.percent || 0); });
    const r = await autoUpdater.checkForUpdates();
    if (!r || !r.updateInfo) throw new Error("sem atualização");
    await autoUpdater.downloadUpdate();
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 600);   // instala em silêncio e abre de novo
    return true;
  } catch (e) { atualizando = false; return false; }
});
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
// deixa o som da abertura tocar sem precisar de um clique antes
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.whenReady().then(() => { Menu.setApplicationMenu(null); createWindow(); });
app.on("window-all-closed", () => app.quit());

// ---------- Janela de leitura (o site abre dentro do app, abaixo da barra desenhada pela página) ----------
let leitor = null, leitorTopo = 0, leitorBase = "", leitorBloq = [], leitorN = 0;
const semWww = (h) => String(h || "").replace(/^www\./, "");
const hostDe = (u) => { try { return new URL(u).hostname; } catch (e) { return ""; } };
const doSite = (h) => { h = semWww(h); return !!leitorBase && (h === leitorBase || h.endsWith("." + leitorBase)); };
const ehAnuncio = (h) => !!h && leitorBloq.some(b => h === b || h.endsWith("." + b));
function leitorAviso(canal, dado) { try { if (win && !win.isDestroyed()) win.webContents.send(canal, dado); } catch (e) {} }
function leitorContar() { leitorN++; leitorAviso("leitor-bloqueio", leitorN); }
function leitorPosicionar() {
  if (!leitor || !win) return;
  const [w, h] = win.getContentSize(); const z = win.webContents.getZoomFactor() || 1;
  const y = Math.round(leitorTopo * z);
  leitor.setBounds({ x: 0, y, width: w, height: Math.max(0, h - y) });
}
function leitorFechar() {
  if (!leitor) return;
  try { win.contentView.removeChildView(leitor); } catch (e) {}
  try { leitor.webContents.close(); } catch (e) {}
  leitor = null;
}
let leitorSessaoPronta = false;
const limparUA = (ua) => String(ua || "").replace(/ Electron\/\S+/, "").replace(/ [^ ]*estante[^ ]*\/\S+/ig, "").replace(/\s+/g, " ").trim();
function leitorSessao() {
  const ses = session.fromPartition("persist:leitor");
  if (!leitorSessaoPronta) {
    leitorSessaoPronta = true;
    // A verificação anti-robô (Cloudflare) roda partes em segundo plano que usam a identidade da sessão,
    // não a da página: a sessão inteira precisa se apresentar como um Chrome comum, senão as duas não batem.
    try { ses.setUserAgent(limparUA(ses.getUserAgent()), "pt-BR,pt;q=0.9,en;q=0.8"); } catch (e) {}
    ses.webRequest.onBeforeRequest((det, cb) => {
      const h = hostDe(det.url);
      if (det.resourceType !== "mainFrame" && ehAnuncio(h)) { leitorContar(); return cb({ cancel: true }); }
      cb({});
    });
  }
  return ses;
}
ipcMain.handle("leitor-abrir", async (_e, o) => {
  const url = String((o && o.url) || "");
  if (!/^https?:\/\//i.test(url) || !win) return false;
  leitorFechar();
  leitorTopo = Number((o && o.topo) || 0); leitorBloq = Array.isArray(o && o.bloquear) ? o.bloquear.map(String) : []; leitorN = 0;
  leitorBase = semWww(hostDe(url));
  leitor = new WebContentsView({ webPreferences: { session: leitorSessao(), contextIsolation: true, nodeIntegration: false, sandbox: true, plugins: true, spellcheck: false } });
  win.contentView.addChildView(leitor);
  leitorPosicionar();
  const wc = leitor.webContents;
  try { wc.setUserAgent(limparUA(wc.getUserAgent())); } catch (e) {}
  wc.setWindowOpenHandler(() => { leitorContar(); return { action: "deny" }; });
  // sites muito poluídos: a página principal nunca sai do próprio site (o anúncio queria levar para uma loja)
  const presoNoSite = () => /(^|\.)lycantoons\.com$/.test(leitorBase);
  wc.on("will-navigate", (e, u) => { const h = hostDe(u); if (doSite(h)) return; if (ehAnuncio(h) || presoNoSite()) { e.preventDefault(); leitorContar(); return; } leitorBase = semWww(h); });
  wc.on("did-fail-load", (_e, cod, desc, _u, main) => { if (main && cod !== -3) leitorAviso("leitor-erro", { codigo: cod, texto: desc }); });
  wc.on("did-navigate", (_e, _u, status) => { if (status >= 400) leitorAviso("leitor-erro", { codigo: status, texto: "HTTP " + status }); });
  wc.on("will-redirect", (e, u) => { const h = hostDe(u); if (ehAnuncio(h) || (presoNoSite() && !doSite(h))) { e.preventDefault(); leitorContar(); } });
  const avisa = (_ev, u) => leitorAviso("leitor-url", u);
  wc.on("did-navigate", avisa); wc.on("did-navigate-in-page", avisa);
  const pagina = (tipo) => wc.executeJavaScript("(function(){var h=document.querySelector('h1,h2');return (document.title||'')+' \\n '+(h?h.textContent:'');})()")
    .then(t => leitorAviso("leitor-pagina", { tipo, url: wc.getURL(), texto: String(t || "") })).catch(() => {});
  wc.on("page-title-updated", () => pagina("titulo"));
  wc.on("did-finish-load", () => pagina("carregou"));
  wc.loadURL(url).catch(() => {});
  return true;
});
ipcMain.handle("leitor-ajustar", (_e, topo) => { leitorTopo = Number(topo || 0); leitorPosicionar(); return true; });
ipcMain.handle("leitor-voltar", () => {
  if (!leitor) return false;
  const wc = leitor.webContents;
  const nh = wc.navigationHistory;
  if (nh ? nh.canGoBack() : wc.canGoBack()) { nh ? nh.goBack() : wc.goBack(); return true; }
  return false;
});
ipcMain.handle("leitor-fechar", () => { leitorFechar(); return true; });
ipcMain.handle("leitor-executar", async (_e, code) => { if (!leitor) return null; try { const v = await leitor.webContents.executeJavaScript(String(code || "")); return v == null ? null : JSON.stringify(v); } catch (e) { return null; } });
app.on("browser-window-created", (_e, w) => { w.on("resize", leitorPosicionar); });
