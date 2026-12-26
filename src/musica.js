// Música de fundo do leitor: catálogo de instrumentais de uso livre, músicas guardadas no aparelho e o tocador.
// Cada música do catálogo é baixada uma vez, quando entra na playlist, e fica guardada neste aparelho (IndexedDB).
// Música própria (escolhida do aparelho) fica só no aparelho onde foi escolhida.

const BASE = "https://raw.githubusercontent.com/danielnsantosdev/estante-mangas/main/musicas/";

export const CLIMAS = ["Calmo", "Romance", "Drama", "Ação", "Suspense"];
export const MUSICAS = [
  { id: "harmony", n: "Harmony in the Mists", a: "Tsorthan Grove", c: "Calmo", lic: "CC-BY 4.0" },
  { id: "daydream", n: "Daydream", a: "Tsorthan Grove", c: "Calmo", lic: "CC-BY 4.0" },
  { id: "earlyrain", n: "Early Rain", a: "Pyoescd-Association", c: "Calmo", lic: "CC-BY 4.0" },
  { id: "starfield", n: "Starfield Romance", a: "Yoiyami", c: "Romance", lic: "CC0" },
  { id: "lovetheme", n: "Love Theme", a: "Peter Eastman", c: "Romance", lic: "CC-BY 3.0" },
  { id: "lovesong", n: "Love Song", a: "nene", c: "Romance", lic: "CC0" },
  { id: "yoiyami", n: "Yoiyami Core Theme", a: "Yoiyami", c: "Drama", lic: "CC0" },
  { id: "forgetmenot", n: "Forget Me Not", a: "Kistol", c: "Drama", lic: "CC0" },
  { id: "pianomelody", n: "Piano melody", a: "bramd", c: "Drama", lic: "CC0" },
  { id: "samurai", n: "Samurai", a: "TAD", c: "Ação", lic: "CC-BY 4.0" },
  { id: "blackmoor", n: "Blackmoor Ninjas", a: "Matthew Pablo", c: "Ação", lic: "CC-BY 3.0" },
  { id: "jrpgrock", n: "JRPG Epic Rock", a: "HydroGene", c: "Ação", lic: "CC0" },
  { id: "battlemusic", n: "Battle Music", a: "Peter Eastman", c: "Ação", lic: "CC-BY 3.0" },
  { id: "unsolved", n: "Unsolved Investigation", a: "isaiah658", c: "Suspense", lic: "CC0" },
  { id: "mysterymanor", n: "Mystery Manor", a: "Alexandr Zhelanov", c: "Suspense", lic: "CC-BY 3.0" },
];
export const musicaDe = (id) => MUSICAS.find(m => m.id === id) || null;
export const urlMusica = (id) => BASE + id + ".mp3";

// ---------- guardadas no aparelho ----------
const DB = "estante-musica", ST = "arquivos";
let dbP = null;
function abrirDB() {
  if (!dbP) dbP = new Promise((ok, er) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ST);
      r.onsuccess = () => ok(r.result); r.onerror = () => er(r.error);
    } catch (e) { er(e); }
  });
  return dbP;
}
async function op(modo, fn) {
  const db = await abrirDB();
  return new Promise((ok, er) => { const t = db.transaction(ST, modo); const q = fn(t.objectStore(ST)); t.oncomplete = () => ok(q && q.result); t.onerror = () => er(t.error); });
}
export const guardada = async (k) => { try { return (await op("readonly", s => s.get(k))) || null; } catch (e) { return null; } };
export const guardar = (k, v) => op("readwrite", s => s.put(v, k));
export const apagarGuardada = async (k) => { try { await op("readwrite", s => s.delete(k)); } catch (e) {} };

// baixa uma música do catálogo e guarda neste aparelho; devolve true se deu certo
const baixando = new Map();
export function baixarMusica(id) {
  if (baixando.has(id)) return baixando.get(id);
  const p = (async () => {
    if (await guardada(id)) return true;
    const r = await fetch(urlMusica(id));
    if (!r.ok) throw new Error(r.status === 404 ? "ainda não disponível" : "erro " + r.status);
    const b = await r.blob();
    if (!b.size) throw new Error("arquivo vazio");
    await guardar(id, { blob: b });
    return true;
  })().finally(() => baixando.delete(id));
  baixando.set(id, p);
  return p;
}
// música do próprio aparelho
export async function guardarPropria(arquivo) {
  const id = "p" + Date.now().toString(36);
  await guardar(id, { blob: arquivo, nome: arquivo.name || "Música" });
  return id;
}

// ---------- tocador ----------
let audio = null, tocandoK = "", urlAtual = "";
function soltarUrl() { if (urlAtual) { try { URL.revokeObjectURL(urlAtual); } catch (e) {} urlAtual = ""; } }
export function pararMusica() {
  if (audio) { try { audio.pause(); } catch (e) {} audio.removeAttribute("src"); try { audio.load(); } catch (e) {} }
  soltarUrl(); tocandoK = "";
}
export function volumeMusica(v) { if (audio) audio.volume = Math.max(0, Math.min(1, (Number(v) || 0) / 100)); }
// toca uma música guardada (k = id do catálogo ou da música própria), repetindo até parar
export async function tocarGuardada(k, vol) {
  if (tocandoK === k && audio && !audio.paused) { volumeMusica(vol); return true; }
  const g = await guardada(k);
  if (!g || !g.blob) return false;
  pararMusica();
  if (!audio) { audio = new Audio(); audio.loop = true; audio.preload = "auto"; }
  urlAtual = URL.createObjectURL(g.blob); audio.src = urlAtual; tocandoK = k; volumeMusica(vol);
  try { await audio.play(); return true; } catch (e) { return false; }
}
// prévia do catálogo (▶ Ouvir): toca pela internet, sem guardar
let previa = null, previaUrl = "";
export async function ouvirPrevia(k, vol, aoAcabar) {
  pararPrevia();
  const g = await guardada(k);
  if (g && g.blob) previaUrl = URL.createObjectURL(g.blob);
  else if (!musicaDe(k)) return false;
  const a = new Audio(previaUrl || urlMusica(k)); previa = a; a.volume = Math.max(0.05, (Number(vol) || 30) / 100);
  a.onended = () => { if (previa === a) pararPrevia(); if (aoAcabar) aoAcabar(); };
  try { await a.play(); return true; } catch (e) { if (previa === a) pararPrevia(); return false; }
}
export function pararPrevia() {
  if (previa) { try { previa.pause(); } catch (e) {} previa = null; }
  if (previaUrl) { try { URL.revokeObjectURL(previaUrl); } catch (e) {} previaUrl = ""; }
}
export const previaTocando = () => !!previa;
