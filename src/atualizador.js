// Atualizador do Android, feito sob medida (sem plugin de terceiros).
// Como funciona:
//  1. lê a lista de arquivos da versão nova no site (arquivos.json, com o tamanho de cada um);
//  2. baixa cada arquivo e grava numa pasta só dela, dentro do app (atual/v<N>);
//     confere o tamanho de cada um — se faltar qualquer coisa, apaga a pasta e nada muda;
//  3. manda o app abrir a partir dessa pasta (função WebView do próprio Capacitor) — ainda em teste;
//  4. a versão nova, ao abrir direito, se confirma (fica oficial). Se não abrir, no próximo início
//     o app volta sozinho para a versão anterior, porque a troca só fica gravada depois da confirmação.
//  Instalar um APK novo faz o Capacitor voltar para a versão que vem dentro dele.
import { registerPlugin } from "@capacitor/core";

const SITE = "https://danielnsantosdev.github.io/estante-mangas/";
const PASTA = "atual";
const CHAVE = "estante_atualizacao_pendente";
const cache = {};
const plugin = (n) => cache[n] || (cache[n] = registerPlugin(n));
const FS = () => plugin("Filesystem");
const WV = () => plugin("WebView");

function paraBase64(buf) {
  const u = new Uint8Array(buf); let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
async function apagar(path) { try { await FS().rmdir({ path, directory: "DATA", recursive: true }); } catch (e) {} }

// baixa a versão `v` inteira; onProg(0..100). Lança erro com mensagem clara se algo falhar.
export async function baixarVersao(v, onProg) {
  const r = await fetch(SITE + "arquivos.json?v=" + v + "&t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error(`lista de arquivos (HTTP ${r.status})`);
  const lista = await r.json();
  if (Number(lista.versao) !== Number(v)) throw new Error(`o site ainda está publicando a v1.${v}, tente em 1 minuto`);
  const arqs = lista.arquivos || [];
  if (!arqs.length) throw new Error("lista de arquivos vazia");
  const total = arqs.reduce((t, a) => t + (a.t || 0), 0) || 1;
  const dir = `${PASTA}/v${v}`;
  await apagar(dir);
  let feito = 0, i = 0;
  const um = async (a) => {
    let ultimo = null;
    for (let tent = 1; tent <= 3; tent++) {   // cada arquivo tenta até 3 vezes
      try {
        const rr = await fetch(SITE + a.p.split("/").map(encodeURIComponent).join("/") + "?v=" + v, { cache: "no-store" });
        if (!rr.ok) throw new Error(`HTTP ${rr.status}`);
        const buf = await rr.arrayBuffer();
        if (a.t && buf.byteLength !== a.t) throw new Error(`veio incompleto (${buf.byteLength} de ${a.t} bytes)`);
        await FS().writeFile({ path: `${dir}/${a.p}`, data: paraBase64(buf), directory: "DATA", recursive: true });
        feito += a.t || buf.byteLength; if (onProg) onProg(feito / total * 100);
        return;
      } catch (e) { ultimo = e; await new Promise(res => setTimeout(res, 600 * tent)); }
    }
    throw new Error(`${a.p}: ${(ultimo && ultimo.message) || ultimo}`);
  };
  const trab = async () => { while (i < arqs.length) await um(arqs[i++]); };
  try { await Promise.all([trab(), trab(), trab(), trab()]); }
  catch (e) { await apagar(dir); throw e; }
  await FS().writeFile({ path: `${dir}/.completa`, data: String(v), directory: "DATA", encoding: "utf8" });
  return (await FS().getUri({ path: dir, directory: "DATA" })).uri.replace(/^file:\/\//, "");
}

// troca para a versão baixada (em teste): o app recarrega a partir da pasta nova
export async function abrirVersao(v, caminho) {
  try { localStorage.setItem(CHAVE, JSON.stringify({ v: Number(v), caminho, em: Date.now() })); } catch (e) {}
  await WV().setServerBasePath({ path: caminho });
}

// chamado logo que o app abre: se esta é a versão que acabou de ser baixada, confirma (fica oficial)
export async function confirmarSeNova() {
  let p = null; try { p = JSON.parse(localStorage.getItem(CHAVE) || "null"); } catch (e) {}
  if (!p) return false;
  const atual = Number(window.APP_VERSION || 0);
  if (atual !== p.v) { try { localStorage.removeItem(CHAVE); } catch (e) {} return false; }   // voltou para a anterior
  await WV().persistServerBasePath();
  try { localStorage.removeItem(CHAVE); } catch (e) {}
  // limpa versões antigas baixadas
  try {
    const { files } = await FS().readdir({ path: PASTA, directory: "DATA" });
    for (const f of files || []) { const nome = f.name || f; if (nome !== `v${p.v}`) await apagar(`${PASTA}/${nome}`); }
  } catch (e) {}
  return true;
}
