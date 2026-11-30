// Sons das animações dos marcos: liga/desliga, pré-carrega os arquivos e toca junto com a cena.
import { SONS_MARCO, ARQUIVOS_MARCO } from "./sons-marcos.js";

const CHAVE = "estante-som";
const cache = {};
let atual = null;

export function somLigado() {
  try { return localStorage.getItem(CHAVE) !== "0"; } catch (e) { return true; }
}
export function definirSom(ligado) {
  try { localStorage.setItem(CHAVE, ligado ? "1" : "0"); } catch (e) {}
  if (!ligado) pararMarco();
}

async function carregar(n) {
  const lista = ARQUIVOS_MARCO[n] || [];
  await Promise.all(lista.map(async (f) => {
    const k = n + "/" + f;
    if (cache[k]) return;
    const r = await fetch(`sons/marco${n}/${f}`);
    if (!r.ok) throw new Error("sem " + f);
    cache[k] = await r.arrayBuffer();
  }));
}

// espera os arquivos do marco (no máximo 2,5 s; se demorar, a cena abre e toca só o que já tiver)
export async function prepararMarco(n) {
  if (!somLigado() || !SONS_MARCO[n]) return;
  try { await Promise.race([carregar(n), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
}

export function tocarMarco(n) {
  pararMarco();
  if (!somLigado() || !SONS_MARCO[n]) return;
  const lerDoCache = (f) => {
    const b = cache[n + "/" + f];
    return b ? Promise.resolve({ arrayBuffer: () => Promise.resolve(b.slice(0)) }) : Promise.reject(new Error("sem arquivo"));
  };
  try {
    const m = SONS_MARCO[n](lerDoCache);
    atual = m;
    // deixa as músicas do cache chegarem às variáveis do marco antes de tocar
    setTimeout(() => { if (atual === m) try { m.tocar(); } catch (e) {} }, 0);
  } catch (e) {}
}

export function pararMarco() {
  if (atual) { try { atual.parar(); } catch (e) {} atual = null; }
}

// músicas usadas nas animações (créditos)
export const CREDITOS_MUSICA = [
  { marco: "1", titulo: "Cathedral in the forest (ambient loop)", autor: "congusbongus", lic: "CC0", url: "https://opengameart.org/content/cathedral-in-the-forest-ambient-loop" },
  { marco: "5", titulo: "Overshadow", autor: "James Gargette", lic: "CC0", url: "" },
  { marco: "10", titulo: "Ominous Goings-On", autor: "Eric Matyas (soundimage.org)", lic: "CC-BY", url: "https://opengameart.org/content/ominous-goings-on" },
  { marco: "15", titulo: "Rising Tension", autor: "Marcelo Fernández", lic: "CC-BY 4.0", url: "" },
  { marco: "20", titulo: "Dark Ambient Drone", autor: "Tsorthan Grove", lic: "CC-BY 4.0", url: "" },
  { marco: "30", titulo: "Foreboding Ambiance", autor: "Hitctrl", lic: "CC-BY 3.0", url: "" },
  { marco: "35", titulo: "Dark Chamber", autor: "Marcelo Fernández", lic: "CC-BY 3.0", url: "" },
  { marco: "35", titulo: "Dark Ambient", autor: "Alexandr Zhelanov", lic: "CC-BY 3.0", url: "" },
  { marco: "40", titulo: "Eclipse Legion", autor: "vitalezzz", lic: "CC0", url: "" },
  { marco: "45", titulo: "Dark Zen", autor: "Tsorthan Grove", lic: "CC-BY 4.0", url: "" },
  { marco: "50", titulo: "Darkness March", autor: "Alexandr Zhelanov", lic: "CC-BY 4.0", url: "https://opengameart.org/node/83150" },
];
