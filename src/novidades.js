// Tela de Novidades: aparece uma vez, para todo mundo, na primeira abertura depois de atualizar.
// Só entram versões com novidade de verdade (correção pequena não entra). v = número da versão (1.v).
// REGRA: toda tela de Novidades passa por prévia antes de entrar aqui.
// ilu(pc) desenha a ilustração; fases = momentos da transição: o "alvo" fica aceso por cima do escurecido,
// com o balão vermelho apontando para ele. Com mais de uma fase, fica repetindo (dur = tempo de cada momento).

const MUDO = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>`;

export const NOVIDADES = [
  {
    v: 172, t: "Música de fundo: onde fica",
    d: "Toque nas três barrinhas ☰, no canto de cima da estante, e escolha “Música de fundo”. Lá você monta a sua playlist, com até 5 músicas, e ajusta o volume.",
    ilu: () => `<div class="nv-app"><span class="nv-logo">ESTANTE</span><div class="nv-grade">${"<div></div>".repeat(12)}</div></div>
      <div class="nv-gav"><span class="nv-gt">MENU</span>
        <div class="nv-gs">SUA ESTANTE</div><div class="nv-gr"><span>Histórico de leitura</span>›</div><div class="nv-gr"><span>Seus marcos</span>›</div>
        <div class="nv-gs">APARÊNCIA</div><div class="nv-gr"><span>Tema</span></div><div class="nv-gr"><span>Sons das animações</span></div>
        <div class="nv-gr nv-luz" id="nvA1"><span>Música de fundo<small>Toca enquanto você lê no app</small></span>›</div>
        <div class="nv-gs">AJUDA</div><div class="nv-gr"><span>Novidades</span>›</div><div class="nv-gr"><span>Guia do app</span>›</div></div>`,
    fases: [{ alvo: "#nvA1", b: "Toque aqui para montar a sua playlist", lado: "esq" }],
  },
  {
    v: 172, t: "Música de fundo: no leitor",
    d: "Ao abrir um capítulo pelo “Ler”, a música vem sempre desligada, para não tocar alto sem você querer. Para ligar, toque na bolinha ao lado do capítulo: ela vai para o 1 e a primeira música da sua playlist começa a tocar. Cada toque passa para a próxima, e depois da última ela desliga de novo.",
    ilu: (pc) => `<div class="nv-leit"><div class="nv-bar"><span class="nv-volta">‹ Estante</span><span class="nv-tit"><b>Doom Breaker</b><small id="nvSub2">lycantoons.com</small></span><span class="nv-cap">Cap. 112</span><span class="nv-mus nv-mudo" id="nvA2">${MUDO}</span>${pc ? `<span class="nv-fora">Abrir no navegador</span>` : ""}</div>
      <div class="nv-pag"><span class="nv-ttl">Capítulo 112</span><div class="nv-fol">página do mangá</div></div></div>`,
    fases: [
      { alvo: "#nvA2", b: "Ao abrir o capítulo, a música começa desligada 🔇", lado: "baixo", on: (el) => { const m = el.querySelector("#nvA2"); m.classList.add("nv-mudo"); m.innerHTML = MUDO; el.querySelector("#nvSub2").textContent = "lycantoons.com"; } },
      { alvo: "#nvA2", b: "Tocou na bolinha: foi para o 1 e a música começou a tocar ♪", lado: "baixo", toque: true, on: (el) => { const m = el.querySelector("#nvA2"); m.classList.remove("nv-mudo"); m.textContent = "1"; el.querySelector("#nvSub2").textContent = "♪ 1 · Daydream"; } },
    ],
  },
  {
    v: 172, t: "Aviso de cada site",
    d: "Ao editar um mangá, toque em “Escolher site”. Cada site da lista tem uma bolinha colorida no fim da linha: toque nela para saber o que funciona naquele site.",
    leg: true,
    ilu: () => `<div class="nv-sites"><h4>Onde você vai ler?</h4>
      <div class="nv-sl"><span class="nv-sf" style="background:#e63946">ML</span><b>Mangá Livre</b><span class="nv-si nv-v" id="nvA3">i</span></div>
      <div class="nv-sav" id="nvAv3"><b>Funciona 100% no app.</b>Enquanto você lê, o card acompanha o capítulo sozinho, no PC e no celular. E quando sair capítulo novo, o sino te avisa.</div>
      <div class="nv-sl"><span class="nv-sf" style="background:#141414">NX</span><b>Nexus Toons</b><span class="nv-si nv-a">i</span></div>
      <div class="nv-sl"><span class="nv-sf" style="background:#c2416b">SK</span><b>Sakura Mangás</b><span class="nv-si nv-r">i</span></div>
      <div class="nv-sl"><span class="nv-sf" style="background:#0f5c8c">MF</span><b>MangaFreak</b><span class="nv-si nv-c">i</span></div></div>`,
    fases: [
      { alvo: "#nvA3", b: "Toque na bolinha colorida no fim da linha", lado: "baixo", on: (el) => { el.querySelector("#nvAv3").hidden = true; } },
      { alvo: "#nvAv3", b: "Aqui aparece o que funciona neste site", lado: "baixo", toque: "#nvA3", dur: 8000, on: (el) => { el.querySelector("#nvAv3").hidden = false; } },
    ],
  },
  {
    v: 172, t: "Capítulos com parte",
    d: "Alguns sites têm capítulos extras, como o 311.1. Agora o app mostra esse número igual ao site, com ponto. E não importa como o site escreve (311.1, 311,1, 311-1 ou 311 (1)): o card acompanha certinho.",
    ilu: () => `<div class="nv-cpw"><div class="nv-csite"><span class="nv-chost">nexustoons.com</span><span class="nv-cttl" id="nvA4">Capítulo 311.1</span><div class="nv-cfol">página do mangá</div></div>
      <div class="nv-ccard"><div class="nv-ccapa">Omniscient Reader</div><div class="nv-cchap"><span class="nv-cm">−</span><span class="nv-cn"><small>CAPÍTULO</small><b id="nvB4">311.1</b></span><span class="nv-cp">+</span></div></div></div>`,
    fases: [
      { alvo: "#nvA4", b: "No site, você está lendo o capítulo extra 311.1", lado: "baixo" },
      { alvo: "#nvB4", b: "Na estante, o card mostra igual: 311.1", lado: "cima" },
    ],
  },
];
