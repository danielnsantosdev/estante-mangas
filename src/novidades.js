// Tela de Novidades: aparece uma vez, para todo mundo, na primeira abertura depois de atualizar.
// Só entram versões com novidade de verdade (correção pequena não entra). v = número da versão (1.v).
// ilu = ilustração no estilo do app; a parte nova leva a classe "nvdest" (contorno vermelho) e o anel "nvtoque".

export const NOVIDADES = [
  {
    v: 171, t: "Música de fundo",
    d: "Agora dá para ouvir uma música enquanto lê. Monte sua playlist em ☰ › Música de fundo, com até 5 músicas, e no leitor toque na bolinha ao lado do capítulo para trocar de música.",
    ilu: `<div class="nvbar"><span class="nvvolta">‹ Estante</span><span class="nvtit"><b>Omniscient Reader</b><small>♪ 2 · JRPG Epic Rock</small></span><span class="nvcap">Cap. 311.1</span><span class="nvmus nvdest">2</span></div>
      <div class="nvlista"><div class="nvsl"><span class="nvn">1</span><b>Daydream</b><small>Calmo</small></div><div class="nvsl"><span class="nvn">2</span><b>JRPG Epic Rock</b><small>Ação</small></div><div class="nvsl"><span class="nvn">3</span><b>Unsolved Investigation</b><small>Suspense</small></div></div>
      <span class="nvtoque"></span>`,
  },
  {
    v: 171, t: "Aviso de cada site",
    d: "Na lista “Onde você vai ler?”, cada site agora tem um ⓘ colorido no fim da linha. Toque nele para ver o que funciona naquele site: verde é 100%, amarelo é pela metade, vermelho só abre o site e cinza está em teste.",
    ilu: `<div class="nvmini"><h4>Onde você vai ler?</h4>
      <div class="nvms"><span class="nvmf" style="background:#e63946">ML</span><b>Mangá Livre</b><span class="nvmi v nvdest">i</span></div>
      <div class="nvmav"><b>Funciona 100% no app.</b>O card acompanha o capítulo sozinho e o sino avisa capítulo novo.</div>
      <div class="nvms"><span class="nvmf" style="background:#141414">NX</span><b>Nexus Toons</b><span class="nvmi a">i</span></div>
      <div class="nvms"><span class="nvmf" style="background:#0f5c8c">MF</span><b>MangaFreak</b><span class="nvmi c">i</span></div></div>
      <span class="nvtoque"></span>`,
  },
  {
    v: 171, t: "Capítulos com parte",
    d: "Capítulos extras como o 311.1 agora aparecem sempre com ponto, igual aos sites. E o app entende o capítulo do jeito que cada site escreve: 311.1, 311,1, 311-1 ou 311 (1).",
    ilu: `<div class="nvcapw"><div class="nvsite"><span>nexustoons.com</span><b>Capítulo 311.1</b></div><span class="nvseta">↓</span>
      <div class="nvcard"><div class="nvcapa">Omniscient Reader</div><div class="nvccap"><span><small>CAPÍTULO</small><b class="nvdest">311.1</b></span><span>+</span></div></div></div>`,
  },
];
