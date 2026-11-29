// Teste de verdade do atualizador do Android, num celular Android de testes (emulador) no GitHub.
// O APK de teste vem marcado como versão 1; o teste baixa a versão publicada no site por dentro do app,
// confere que o app reabriu nela e que continua nela depois de fechar e abrir de novo.
const { _android } = require("playwright");
const PKG = "com.estante.mangas";
const esperar = (ms) => new Promise(r => setTimeout(r, ms));
async function abrirApp(dev) {
  await dev.shell(`am force-stop ${PKG}`);
  await dev.shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
  const wv = await dev.webView({ pkg: PKG }, { timeout: 90000 });
  const pg = await wv.page();
  await pg.waitForFunction(() => window.APP_VERSION && window.__estanteTesteAtualizar, null, { timeout: 90000 });
  return pg;
}
(async () => {
  const [dev] = await _android.devices();
  if (!dev) throw new Error("nenhum Android conectado");
  let pg = await abrirApp(dev);
  const site = await pg.evaluate(async () => (await (await fetch("https://danielnsantosdev.github.io/estante-mangas/versao.json?t=" + Date.now(), { cache: "no-store" })).json()).versao);
  console.log("versão no app:", await pg.evaluate(() => window.APP_VERSION), "| versão no site:", site);
  await pg.evaluate((v) => { window.__res = "baixando"; window.__estanteTesteAtualizar(v).then(c => { window.__res = "ok " + c; }).catch(e => { window.__res = "ERRO " + (e && e.message || e); }); }, site);
  const t0 = Date.now();
  for (;;) {
    await esperar(2000);
    let st = null;
    try { st = await pg.evaluate(() => [window.APP_VERSION, window.__res]); } catch (e) { console.log("(recarregando…)"); continue; }
    console.log("estado:", JSON.stringify(st));
    if (st[0] === site) break;
    if (String(st[1]).startsWith("ERRO")) throw new Error(st[1]);
    if (Date.now() - t0 > 240000) throw new Error("tempo esgotado esperando a versão nova abrir");
  }
  console.log("✓ abriu a versão nova", site);
  await esperar(6000);   // tempo para a versão nova se confirmar
  pg = await abrirApp(dev);
  const depois = await pg.evaluate(() => window.APP_VERSION);
  if (depois !== site) throw new Error(`depois de fechar e abrir, voltou para a ${depois}`);
  console.log("✓ continua na versão", site, "depois de fechar e abrir o app");
  console.log("SUCESSO");
  process.exit(0);
})().catch((e) => { console.error("FALHOU:", e && e.message || e); process.exit(1); });
