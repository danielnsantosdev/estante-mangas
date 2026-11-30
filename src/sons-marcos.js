// Sons e trilhas dos marcos (gerado a partir da galeria final aprovada). Cada marco roda isolado.
// fetch() aqui lê do cache que o app preenche antes (arquivos em www/sons/marcoN/).
export const SONS_MARCO = {};
SONS_MARCO[1] = function (fetch) {
let AC=null,REV=null;
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(AC.destination);}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(AC.destination);if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

// zoom para trás: o ar do salão "abre" e afunda (ruído que escurece com cauda longa) + eco com médios, audível no celular
let PROF=false;
function profundidade(t){
  const n=ruido(3.4),f=AC.createBiquadFilter();f.type='lowpass';f.Q.value=.7;f.frequency.setValueAtTime(2600,t);f.frequency.exponentialRampToValueAtTime(180,t+2.6);
  const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.22,t+.35);g.gain.linearRampToValueAtTime(.12,t+1.4);g.gain.exponentialRampToValueAtTime(.001,t+3.3);
  n.connect(f).connect(g).connect(saida(.7,1.3));n.start(t);n.stop(t+3.4);
  [[110,98,.16],[164.8,146.8,.09],[220,196,.05]].forEach(([a,b,v])=>{const o=AC.createOscillator(),og=AC.createGain();o.type='triangle';o.frequency.setValueAtTime(a,t);o.frequency.exponentialRampToValueAtTime(b,t+2.4);
    og.gain.setValueAtTime(0,t);og.gain.linearRampToValueAtTime(v,t+.5);og.gain.exponentialRampToValueAtTime(.001,t+3.4);o.connect(og).connect(saida(.8,1.1));o.start(t);o.stop(t+3.5);});}
// trilhas de teste: A = "Cathedral in the forest" (congusbongus, CC0) · B = "Dark Cavern Ambient" (Paul Wortmann, CC0)
const MUS={};fetch('musica1b.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS.A=b;}).catch(()=>{});
function trilha(t,qual,vol){const bytes=MUS[qual];if(!bytes)return;AC.decodeAudioData(bytes.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.8);g.gain.setValueAtTime(vol,t+3.5);g.gain.linearRampToValueAtTime(vol*.06,t+4.3);g.gain.linearRampToValueAtTime(0,t+7.2);s.connect(g).connect(AC.destination);s.start(t);s.stop(t+7.7);});}
let QUAL=null;
// página virando (o mesmo modelo do marco 25)
function paginaLenta(t){const n=ruido(.75),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.8;f.frequency.setValueAtTime(1500,t);f.frequency.linearRampToValueAtTime(2300,t+.3);f.frequency.linearRampToValueAtTime(1200,t+.7);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.07,t+.08);g.gain.linearRampToValueAtTime(.2,t+.3);g.gain.linearRampToValueAtTime(.08,t+.55);g.gain.linearRampToValueAtTime(.16,t+.66);g.gain.exponentialRampToValueAtTime(.001,t+.75);n.connect(f).connect(g).connect(saida(.7,.35));n.start(t);n.stop(t+.75);}
function sons(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}const a=ctx(),t0=a.currentTime+.02;if(QUAL)trilha(t0,QUAL,QUAL==='A'?.55:.3);paginaLenta(t0+.5);fecha(t0+1.25);toc(t0+3.32);toc(t0+3.38,.35);eco(t0+3.7);if(PROF)profundidade(t0+3.65);}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
QUAL='A';PROF=true;
return { tocar: sons, parar: pararSom };
};
SONS_MARCO[5] = function (fetch) {
let AC=null,REV=null;
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(AC.destination);}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(AC.destination);if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

// livro fechando (versão do marco 5): tapa de papel/capa dura, sem grave de tambor
function fecha5(t){const n=ruido(.15),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=1300;f.Q.value=.7;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.003);g.gain.exponentialRampToValueAtTime(.001,t+.07);n.connect(f).connect(g).connect(saida(.75,.2));n.start(t);n.stop(t+.15);
  const a=ruido(.12),fa=AC.createBiquadFilter();fa.type='highpass';fa.frequency.value=3000;const ga=AC.createGain();ga.gain.setValueAtTime(.25,t+.005);ga.gain.exponentialRampToValueAtTime(.001,t+.1);a.connect(fa).connect(ga).connect(saida(.5,.1));a.start(t);a.stop(t+.12);}
// livro sobre a pilha: arrasta um pouco e assenta (papel e capa, não tambor)
function tupPilha(t){const r=ruido(.18),fr=AC.createBiquadFilter();fr.type='bandpass';fr.frequency.value=2200;fr.Q.value=1.5;const gr=AC.createGain();
  gr.gain.setValueAtTime(0,t-.14);gr.gain.linearRampToValueAtTime(.18,t-.05);gr.gain.linearRampToValueAtTime(0,t);r.connect(fr).connect(gr).connect(saida(.6,.1));r.start(t-.14);r.stop(t+.04);
  const n=ruido(.2),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=700;f.Q.value=.8;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.11);n.connect(f).connect(g).connect(saida(.85,.2));n.start(t);n.stop(t+.2);
  const p=ruido(.1),fp=AC.createBiquadFilter();fp.type='bandpass';fp.frequency.value=2600;fp.Q.value=1;const gp=AC.createGain();gp.gain.setValueAtTime(0,t+.05);gp.gain.linearRampToValueAtTime(.2,t+.06);gp.gain.exponentialRampToValueAtTime(.001,t+.12);p.connect(fp).connect(gp).connect(saida(.5,.1));p.start(t+.05);p.stop(t+.14);}
// vento subindo junto com o zoom
function vuush(t,dur){const n=ruido(dur+.5),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=1.2;f.frequency.setValueAtTime(180,t);f.frequency.exponentialRampToValueAtTime(900,t+dur*.75);f.frequency.exponentialRampToValueAtTime(420,t+dur);
  const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.55,t+dur*.7);g.gain.linearRampToValueAtTime(.0,t+dur+.4);n.connect(f).connect(g).connect(saida(.7,.3));n.start(t);n.stop(t+dur+.5);}
// trovão abafado ao longe + vento de fundo
function trovao(t){const n=ruido(4),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(220,t);f.frequency.exponentialRampToValueAtTime(90,t+3);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.12);g.gain.linearRampToValueAtTime(.55,t+.6);g.gain.linearRampToValueAtTime(.8,t+.9);g.gain.exponentialRampToValueAtTime(.001,t+3.8);n.connect(f).connect(g).connect(saida(1.1,.8));n.start(t);n.stop(t+4);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(48,t);o.frequency.exponentialRampToValueAtTime(36,t+2.5);og.gain.setValueAtTime(0,t);og.gain.linearRampToValueAtTime(.5,t+.15);og.gain.exponentialRampToValueAtTime(.001,t+2.8);o.connect(og).connect(saida(.8,.5));o.start(t);o.stop(t+3);}
function ventoFundo(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=340;f.Q.value=.6;const lfo=AC.createOscillator(),lg=AC.createGain();lfo.frequency.value=.35;lg.gain.value=120;lfo.connect(lg).connect(f.frequency);
  const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.22,t+1);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.8,.3));n.start(t);n.stop(t+dur);lfo.start(t);lfo.stop(t+dur);}
// trilhas neutras de teste (CC0): A "Searching" (yd) · B "Lonelyhood" · C "Overshadow" (James Gargette)
const MUS5={},VOL5={C1:2.2,C2:3.2,C3:4.5};[['C','m5c.mp3']].forEach(([k,f])=>fetch(f).then(r=>r.arrayBuffer()).then(b=>{MUS5[k]=b;}).catch(()=>{}));
function trilha5(t,qual){const b=MUS5.C;if(!b)return;const vol=VOL5[qual];AC.decodeAudioData(b.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol*.7,t+1);g.gain.linearRampToValueAtTime(vol,t+3.2);g.gain.setValueAtTime(vol,t+6.4);g.gain.linearRampToValueAtTime(0,t+8.4);s.connect(g).connect(AC.destination);s.start(t);s.stop(t+8.5);});}
let COMMUS=null;
// página virando (o mesmo modelo do marco 25)
function paginaLenta(t){const n=ruido(.75),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.8;f.frequency.setValueAtTime(1500,t);f.frequency.linearRampToValueAtTime(2300,t+.3);f.frequency.linearRampToValueAtTime(1200,t+.7);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.07,t+.08);g.gain.linearRampToValueAtTime(.2,t+.3);g.gain.linearRampToValueAtTime(.08,t+.55);g.gain.linearRampToValueAtTime(.16,t+.66);g.gain.exponentialRampToValueAtTime(.001,t+.75);n.connect(f).connect(g).connect(saida(.7,.35));n.start(t);n.stop(t+.75);}
function sons(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}const a=ctx(),t0=a.currentTime+.02;if(COMMUS)trilha5(t0,COMMUS);paginaLenta(t0+.5);fecha5(t0+1.25);tupPilha(t0+1.95);vuush(t0+2.6,2.2);ventoFundo(t0+3.2,4.6);}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
COMMUS='C2';
return { tocar: sons, parar: pararSom };
};
SONS_MARCO[10] = function (fetch) {
let AC=null,REV=null;
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(AC.destination);}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(AC.destination);if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

// 1 — livro deslizando no espaço da estante + toque suave
function desliza(t,dur){const n=ruido(dur+.05),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=2;f.frequency.setValueAtTime(1100,t);f.frequency.linearRampToValueAtTime(1600,t+dur);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.28,t+.06);g.gain.linearRampToValueAtTime(.2,t+dur-.05);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.7,.15));n.start(t);n.stop(t+dur+.05);}
// 2 — energia sombria que sobe com as linhas (graves e médios, sem agudo)
function zumbido(t,dur){const o=AC.createOscillator(),o2=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='sawtooth';o2.type='sawtooth';
  o.frequency.setValueAtTime(55,t);o.frequency.exponentialRampToValueAtTime(98,t+dur);o2.frequency.setValueAtTime(55.6,t);o2.frequency.exponentialRampToValueAtTime(99,t+dur);
  f.type='lowpass';f.Q.value=3;f.frequency.setValueAtTime(160,t);f.frequency.exponentialRampToValueAtTime(520,t+dur);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.16,t+.5);g.gain.linearRampToValueAtTime(.26,t+dur-.15);g.gain.linearRampToValueAtTime(0,t+dur+.1);
  o.connect(f);o2.connect(f);f.connect(g).connect(saida(.8,.35));o.start(t);o2.start(t);o.stop(t+dur+.15);o2.stop(t+dur+.15);
  const n=ruido(dur),fb=AC.createBiquadFilter();fb.type='bandpass';fb.Q.value=1.5;fb.frequency.setValueAtTime(300,t);fb.frequency.exponentialRampToValueAtTime(700,t+dur);const gn=AC.createGain();
  gn.gain.setValueAtTime(0,t);gn.gain.linearRampToValueAtTime(.08,t+.5);gn.gain.linearRampToValueAtTime(.12,t+dur-.1);gn.gain.linearRampToValueAtTime(0,t+dur);n.connect(fb).connect(gn).connect(saida(.8,.3));n.start(t);n.stop(t+dur);}
// brilho do livro: um respiro grave, não sininho
function brilhoLivro(t){const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='triangle';o.frequency.value=196;f.type='lowpass';f.frequency.value=700;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12,t+.25);g.gain.exponentialRampToValueAtTime(.001,t+1.4);o.connect(f).connect(g).connect(saida(.8,.6));o.start(t);o.stop(t+1.5);}
// 3 — rosto virando: whoom grave
function whoom(t){const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(75,t);o.frequency.exponentialRampToValueAtTime(38,t+.9);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.8,t+.12);g.gain.exponentialRampToValueAtTime(.001,t+1.3);o.connect(g).connect(saida(.9,.5));o.start(t);o.stop(t+1.4);
  const n=ruido(1),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(600,t);f.frequency.exponentialRampToValueAtTime(120,t+.8);const gn=AC.createGain();gn.gain.setValueAtTime(0,t);gn.gain.linearRampToValueAtTime(.35,t+.1);gn.gain.exponentialRampToValueAtTime(.001,t+.9);n.connect(f).connect(gn).connect(saida(.8,.4));n.start(t);n.stop(t+1);}
// olhos acendendo: acorde sombrio e dissonante em graves/médios, que fica no ar como aura
function cristal(t){[[55,.3],[58.3,.22],[82.4,.22],[110,.2],[116.5,.15],[164.8,.12],[220,.08],[233,.06]].forEach(([fr,a])=>{const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='sawtooth';o.frequency.value=fr;f.type='lowpass';f.Q.value=1;f.frequency.setValueAtTime(300,t);f.frequency.linearRampToValueAtTime(1150,t+.4);f.frequency.exponentialRampToValueAtTime(260,t+3);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(a,t+.25);g.gain.exponentialRampToValueAtTime(.001,t+3.4);o.connect(f).connect(g).connect(saida(1.1,.6));o.start(t);o.stop(t+3.5);});}
// 4 — pulso de coração com o contorno
function batida(t){[[0,1],[.18,.6]].forEach(([d,v])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(62,t+d);o.frequency.exponentialRampToValueAtTime(42,t+d+.15);g.gain.setValueAtTime(0,t+d);g.gain.linearRampToValueAtTime(.55*v,t+d+.015);g.gain.exponentialRampToValueAtTime(.001,t+d+.25);o.connect(g).connect(saida(.9,.3));o.start(t+d);o.stop(t+d+.3);});}
const MUS10={};['c'].forEach(k=>fetch('m10'+k+'.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS10[k]=b;}).catch(()=>{}));
const ENV10={b:[[0,0],[1.6,.75],[4.1,.85],[8.3,.8],[9.9,0]],c:[[0,0],[.25,.48],[4.1,.56],[8.3,.52],[9.9,0]]};
function trilha10(t,k){const b=MUS10[k];if(!b)return;AC.decodeAudioData(b.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  const e=ENV10[k];g.gain.setValueAtTime(e[0][1],t);e.slice(1).forEach(([x,v])=>g.gain.linearRampToValueAtTime(v,t+x));s.connect(g).connect(AC.destination);s.start(t);s.stop(t+10.2);});}
let COMMUS=null;
function sons(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}const a=ctx(),t0=a.currentTime+.02;if(COMMUS)trilha10(t0+3.3,COMMUS);desliza(t0+1.2,.45);toc(t0+1.66,.6);brilhoLivro(t0+3.0);zumbido(t0+3.3,3.4);whoom(t0+7.15);cristal(t0+7.4);batida(t0+8.5);batida(t0+11.1);}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
COMMUS='c';
return { tocar: sons, parar: pararSom };
};
SONS_MARCO[15] = function (fetch) {
let AC=null,REV=null;
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(AC.destination);}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(AC.destination);if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

// começo neutro: o holofote liga (clique metálico abafado) e fica um ambiente calmo e claro, sem tensão
function holofote(t,dur){
  const c=ruido(.08),fc=AC.createBiquadFilter();fc.type='bandpass';fc.frequency.value=900;fc.Q.value=1.5;const gc=AC.createGain();gc.gain.setValueAtTime(.45,t+.15);gc.gain.exponentialRampToValueAtTime(.001,t+.22);c.connect(fc).connect(gc).connect(saida(.7,.35));c.start(t+.15);c.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(140,t+.15);o.frequency.exponentialRampToValueAtTime(90,t+.3);og.gain.setValueAtTime(.3,t+.15);og.gain.exponentialRampToValueAtTime(.001,t+.35);o.connect(og).connect(saida(.6,.3));o.start(t+.15);o.stop(t+.4);
  const n=ruido(dur),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=300;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.035,t+.8);g.gain.setValueAtTime(.035,t+dur-.3);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.8,.3));n.start(t);n.stop(t+dur);
  [[261.6,.03],[329.6,.022],[392,.018]].forEach(([fr,a])=>{const p=AC.createOscillator(),pg=AC.createGain();p.type='sine';p.frequency.value=fr;pg.gain.setValueAtTime(0,t+.3);pg.gain.linearRampToValueAtTime(a,t+1.3);pg.gain.setValueAtTime(a,t+2.2);pg.gain.linearRampToValueAtTime(0,t+3.1);p.connect(pg).connect(saida(.8,.6));p.start(t+.3);p.stop(t+3.2);});}
// reflexo passando no vidro: um sopro de ar bem suave
function sopro(t){const n=ruido(1),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.8;f.frequency.setValueAtTime(300,t);f.frequency.linearRampToValueAtTime(600,t+.6);f.frequency.linearRampToValueAtTime(350,t+1);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.07,t+.5);g.gain.linearRampToValueAtTime(0,t+1);n.connect(f).connect(g).connect(saida(.7,.4));n.start(t);n.stop(t+1);}
// mão subindo: tecido da capa
function tecido(t){const n=ruido(.4),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=900;f.Q.value=.8;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.2,t+.1);g.gain.linearRampToValueAtTime(0,t+.4);n.connect(f).connect(g).connect(saida(.7,.15));n.start(t);n.stop(t+.4);}
// tensão: drone sombrio crescendo até a mão fechar
function tensao(t,dur){[[41.2,.3],[43.6,.2],[61.7,.15]].forEach(([fr,a])=>{const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='sawtooth';o.frequency.value=fr;f.type='lowpass';f.frequency.setValueAtTime(120,t);f.frequency.exponentialRampToValueAtTime(500,t+dur);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(a,t+dur);g.gain.linearRampToValueAtTime(0,t+dur+.05);o.connect(f).connect(g).connect(saida(.6,.3));o.start(t);o.stop(t+dur+.1);});}
function batida(t,v=1){[[0,1],[.18,.6]].forEach(([d,w])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(62,t+d);o.frequency.exponentialRampToValueAtTime(42,t+d+.15);g.gain.setValueAtTime(0,t+d);g.gain.linearRampToValueAtTime(.55*v*w,t+d+.015);g.gain.exponentialRampToValueAtTime(.001,t+d+.25);o.connect(g).connect(saida(.9,.3));o.start(t+d);o.stop(t+d+.3);});}
// olhos roxos: golpe grave curto
function golpeGrave(t){const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(90,t);o.frequency.exponentialRampToValueAtTime(40,t+.5);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.7,t+.02);g.gain.exponentialRampToValueAtTime(.001,t+.7);o.connect(g).connect(saida(.9,.4));o.start(t);o.stop(t+.8);}
// mão fechando: aperto
function aperto(t){const n=ruido(.12),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=600;f.Q.value=1.2;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.5,t+.01);g.gain.exponentialRampToValueAtTime(.001,t+.1);n.connect(f).connect(g).connect(saida(.8,.1));n.start(t);n.stop(t+.12);}
// RELÂMPAGO + TROVÃO (primeira vez, com impacto)
function trovaoForte(t){
  const c=ruido(.4),fc=AC.createBiquadFilter();fc.type='highpass';fc.frequency.value=300;const gc=AC.createGain();gc.gain.setValueAtTime(0,t);gc.gain.linearRampToValueAtTime(1.2,t+.005);gc.gain.exponentialRampToValueAtTime(.001,t+.35);
  const fl=AC.createBiquadFilter();fl.type='lowpass';fl.frequency.value=3500;c.connect(fc).connect(fl).connect(gc).connect(saida(.9,.6));c.start(t);c.stop(t+.4);
  const n=ruido(5),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(900,t);f.frequency.exponentialRampToValueAtTime(110,t+3.5);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1.3,t+.06);g.gain.linearRampToValueAtTime(.7,t+.5);g.gain.linearRampToValueAtTime(1,t+.9);g.gain.linearRampToValueAtTime(.6,t+1.5);g.gain.exponentialRampToValueAtTime(.001,t+4.8);
  n.connect(f).connect(g).connect(saida(1.1,.9));n.start(t);n.stop(t+5);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(55,t);o.frequency.exponentialRampToValueAtTime(30,t+2);og.gain.setValueAtTime(0,t);og.gain.linearRampToValueAtTime(1,t+.04);og.gain.exponentialRampToValueAtTime(.001,t+2.5);o.connect(og).connect(saida(1,.4));o.start(t);o.stop(t+2.6);}
// vidro trincando: estalos secos que se espalham
function trinca(t){for(let k=0;k<14;k++){const tt=t+Math.pow(k/14,1.6)*.45+Math.random()*.02,n=ruido(.03),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=1800+Math.random()*1800;f.Q.value=3;const g=AC.createGain();
  const v=.5*(1-k/18);g.gain.setValueAtTime(v,tt);g.gain.exponentialRampToValueAtTime(.001,tt+.02+Math.random()*.02);n.connect(f).connect(g).connect(saida(.7,.35));n.start(tt);n.stop(tt+.05);}
  const r=AC.createOscillator(),rg=AC.createGain(),rf=AC.createBiquadFilter();r.type='triangle';r.frequency.value=740;rf.type='lowpass';rf.frequency.value=1200;rg.gain.setValueAtTime(.08,t);rg.gain.exponentialRampToValueAtTime(.001,t+.8);r.connect(rf).connect(rg).connect(saida(.6,.5));r.start(t);r.stop(t+.9);}
const MUS15={};fetch('m15a.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS15.a=b;}).catch(()=>{});
function trilha15(t){const b=MUS15.a;if(!b)return;AC.decodeAudioData(b.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.28,t+.4);g.gain.linearRampToValueAtTime(.36,t+1.9);g.gain.setValueAtTime(.36,t+2.6);g.gain.linearRampToValueAtTime(0,t+3.45);s.connect(g).connect(AC.destination);s.start(t);s.stop(t+3.5);});}
let COMMUS=null;
function sons(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}const a=ctx(),t0=a.currentTime+.02;if(COMMUS)trilha15(t0+3.3);holofote(t0,5.3);sopro(t0+1.0);tecido(t0+3.0);tensao(t0+3.3,1.9);batida(t0+4.35,.8);golpeGrave(t0+4.7);aperto(t0+5.2);trovaoForte(t0+5.3);trinca(t0+5.45);}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
COMMUS='a';
return { tocar: sons, parar: pararSom };
};
SONS_MARCO[20] = function (fetch) {
let AC=null,REV=null;
let _M=null;function DEST(){if(!_M||_M.context!==AC){_M=AC.createGain();_M.gain.value=1;const c=AC.createDynamicsCompressor();c.threshold.value=-8;c.knee.value=6;c.ratio.value=4;c.attack.value=.003;c.release.value=.2;_M.connect(c).connect(AC.destination);}return _M;}
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(DEST());}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(DEST());if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

const pan=(v)=>{const p=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();if(p.pan)p.pan.value=v;return p;};
const SOME=[.5,.82,1.14,1.46,1.78,2.1];
function tique(t,alto,v=.35){const n=ruido(.02),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=alto?2300:1500;f.Q.value=8;const g=AC.createGain();g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+.02);n.connect(f).connect(g).connect(saida(.8,.4));n.start(t);n.stop(t+.03);}
function sinoTorre(t,v=1){[[.5,.5],[1,1],[1.19,.6],[1.5,.45],[2,.4],[2.51,.22],[3.01,.12],[4.0,.32],[5.43,.2],[6.8,.12],[8.9,.06]].forEach(([r,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=98*r;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.22*a*v,t+.005);g.gain.exponentialRampToValueAtTime(.001,t+(r<1?6:4.5/r));o.connect(g).connect(saida(.7,.7));o.start(t);o.stop(t+6.2);});}
function arena(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=220;f.Q.value=.5;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.07,t+.6);g.gain.setValueAtTime(.07,t+dur-.5);g.gain.linearRampToValueAtTime(.03,t+dur);n.connect(f).connect(g).connect(saida(.8,.5));n.start(t);n.stop(t+dur);}
function feixe(t){const o=AC.createOscillator(),o2=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='sawtooth';o2.type='sawtooth';o.frequency.value=65.4;o2.frequency.value=98;f.type='lowpass';f.frequency.setValueAtTime(120,t);f.frequency.exponentialRampToValueAtTime(600,t+.7);f.frequency.exponentialRampToValueAtTime(250,t+1.4);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.18,t+.5);g.gain.linearRampToValueAtTime(.08,t+.95);g.gain.linearRampToValueAtTime(0,t+1.0);o.connect(f);o2.connect(f);f.connect(g).connect(saida(.7,.6));o.start(t);o2.start(t);o.stop(t+1.1);o2.stop(t+1.1);}
function explosaoFogo(t){const n=ruido(1.2),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(200,t);f.frequency.exponentialRampToValueAtTime(2400,t+.15);f.frequency.exponentialRampToValueAtTime(400,t+1.1);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.06);g.gain.exponentialRampToValueAtTime(.05,t+1.1);n.connect(f).connect(g).connect(saida(1,.5));n.start(t);n.stop(t+1.2);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(70,t);o.frequency.exponentialRampToValueAtTime(35,t+.8);og.gain.setValueAtTime(.8,t);og.gain.exponentialRampToValueAtTime(.001,t+1);o.connect(og).connect(saida(.9,.3));o.start(t);o.stop(t+1.1);}
function fogo(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=500;const lfo=AC.createOscillator(),lg=AC.createGain();lfo.frequency.value=2.3;lg.gain.value=150;lfo.connect(lg).connect(f.frequency);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.3,t+.4);g.gain.setValueAtTime(.3,t+dur-1.5);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.8,.3));n.start(t);n.stop(t+dur);lfo.start(t);lfo.stop(t+dur);
  for(let m=0;m<dur*7;m++){const tt=t+.3+Math.random()*(dur-1),c=ruido(.02),fc=AC.createBiquadFilter();fc.type='bandpass';fc.frequency.value=1200+Math.random()*1300;fc.Q.value=2;const gc=AC.createGain();gc.gain.setValueAtTime(.05+Math.random()*.06,tt);gc.gain.exponentialRampToValueAtTime(.001,tt+.015);c.connect(fc).connect(gc).connect(saida(.7,.2));c.start(tt);c.stop(tt+.03);}}

// leitores sumindo: areia escorrendo contínua e baixa; no meio, um murmúrio de vozes da arena que vai sumindo a cada leitor que desaparece
function areiaContinua(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.7;f.frequency.setValueAtTime(900,t);f.frequency.linearRampToValueAtTime(500,t+dur);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.09,t+.5);g.gain.setValueAtTime(.09,t+dur-.6);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.8,.45));n.start(t);n.stop(t+dur);
  for(let m=0;m<dur*14;m++){const tt=t+.3+Math.random()*(dur-.8),c=ruido(.015),fc=AC.createBiquadFilter();fc.type='bandpass';fc.frequency.value=1100+Math.random()*900;fc.Q.value=2;const gc=AC.createGain();gc.gain.setValueAtTime(.025+Math.random()*.03,tt);gc.gain.exponentialRampToValueAtTime(.001,tt+.012);c.connect(fc).connect(gc).connect(pan(Math.random()*1.6-.8)).connect(saida(.6,.3));c.start(tt);c.stop(tt+.02);}}
function murmurio(t,marcas){const vozes=6;for(let v=0;v<vozes;v++){const n=ruido(3.2),f1=AC.createBiquadFilter(),f2=AC.createBiquadFilter();f1.type='bandpass';f1.Q.value=5;f2.type='bandpass';f2.Q.value=5;
    const lf=AC.createOscillator(),lg=AC.createGain();lf.frequency.value=2.5+Math.random()*2.5;lg.gain.value=180;lf.connect(lg).connect(f1.frequency);f1.frequency.value=480+Math.random()*250;f2.frequency.value=1150+Math.random()*350;
    const g=AC.createGain(),fim=t+marcas[v]+.1;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.05,t+.3);g.gain.linearRampToValueAtTime(.05*Math.pow(.75,v),t+marcas[v]-.2);g.gain.linearRampToValueAtTime(0,fim);
    const mix=AC.createGain();n.connect(f1).connect(mix);n.connect(f2).connect(mix);mix.connect(g).connect(pan((v%2?-1:1)*(.2+.12*v))).connect(saida(.7,.5));n.start(t);n.stop(fim+.05);lf.start(t);lf.stop(fim+.05);}}
// fogo da aura (1ª versão), mais baixo para o sino aparecer
function explosaoFogo(t){const n=ruido(1.2),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(200,t);f.frequency.exponentialRampToValueAtTime(2000,t+.15);f.frequency.exponentialRampToValueAtTime(400,t+1.1);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.7,t+.06);g.gain.exponentialRampToValueAtTime(.03,t+1.1);n.connect(f).connect(g).connect(saida(1,.5));n.start(t);n.stop(t+1.2);}
function fogo(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=450;const lfo=AC.createOscillator(),lg=AC.createGain();lfo.frequency.value=2.3;lg.gain.value=130;lfo.connect(lg).connect(f.frequency);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.18,t+.4);g.gain.setValueAtTime(.18,t+dur-1.5);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.8,.3));n.start(t);n.stop(t+dur);lfo.start(t);lfo.stop(t+dur);
  for(let m=0;m<dur*5;m++){const tt=t+.3+Math.random()*(dur-1),c=ruido(.02),fc=AC.createBiquadFilter();fc.type='bandpass';fc.frequency.value=1200+Math.random()*1200;fc.Q.value=2;const gc=AC.createGain();gc.gain.setValueAtTime(.03+Math.random()*.04,tt);gc.gain.exponentialRampToValueAtTime(.001,tt+.015);c.connect(fc).connect(gc).connect(saida(.7,.2));c.start(tt);c.stop(tt+.03);}}
// pessoa desaparecendo: um sopro suave que se desfaz (sem batida)
function desaparece(t,k){const n=ruido(1.1),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=1.2;f.frequency.setValueAtTime(1300-k*60,t);f.frequency.exponentialRampToValueAtTime(420,t+1);const g=AC.createGain();
  const vv=.12*Math.pow(.7,k);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vv,t+.25);g.gain.exponentialRampToValueAtTime(.001,t+.9);n.connect(f).connect(g).connect(pan((k%2?-1:1)*(.25+.1*k))).connect(saida(.7,.6));n.start(t);n.stop(t+1.1);}
// pré-som do S: sopro ao contrário que cresce com o relógio acelerando e corta no instante do S
function preS(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=1.4;f.frequency.setValueAtTime(250,t);f.frequency.exponentialRampToValueAtTime(1100,t+dur);const g=AC.createGain();
  g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.28,t+dur);g.gain.setValueAtTime(0,t+dur+.005);n.connect(f).connect(g).connect(saida(.7,.2));n.start(t);n.stop(t+dur+.01);}
// ar da arena que vai sumindo junto com as pessoas
function arenaSome(t){const n=ruido(3),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=220;f.Q.value=.5;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.07,t+.4);g.gain.exponentialRampToValueAtTime(.004,t+2.3);g.gain.linearRampToValueAtTime(0,t+2.8);n.connect(f).connect(g).connect(saida(.8,.5));n.start(t);n.stop(t+3);}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
const MUS20={};['a'].forEach(k=>fetch('m20'+k+'.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS20[k]=b;}).catch(()=>{}));
function trilha20(t,k){const b=MUS20[k];if(!b)return;AC.decodeAudioData(b.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.3,t+.35);g.gain.setValueAtTime(.3,t+1.4);g.gain.linearRampToValueAtTime(0,t+1.95);s.connect(g).connect(DEST());s.start(t);s.stop(t+2.0);});}
let COMMUS=null;
function sons(){pararSom();const a=ctx(),t0=a.currentTime+.02;if(COMMUS)trilha20(t0+3.3,COMMUS);{const g=DEST().gain;g.setValueAtTime(2.4,t0);g.setValueAtTime(2.4,t0+2.2);g.linearRampToValueAtTime(1,t0+2.5);}
  arenaSome(t0);murmurio(t0,[.5,.82,1.14,1.46,1.78,2.1]);[.5,.82,1.14,1.46,1.78,2.1].forEach((d,k)=>desaparece(t0+d,k));
  preS(t0+2.4,1.35);sinoTorre(t0+3.75,1.5);}
COMMUS='a';
return { tocar: sons, parar: pararSom };
};
SONS_MARCO[25] = function (fetch) {
let AC=null,REV=null;
let _M=null;function DEST(){if(!_M||_M.context!==AC){_M=AC.createGain();_M.gain.value=1;const c=AC.createDynamicsCompressor();c.threshold.value=-8;c.knee.value=6;c.ratio.value=4;c.attack.value=.003;c.release.value=.2;_M.connect(c).connect(AC.destination);}return _M;}
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(DEST());}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(DEST());if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

const pan=(v)=>{const p=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();if(p.pan)p.pan.value=v;return p;};
const SOME=[.5,.82,1.14,1.46,1.78,2.1];
function corda(t,fr,v=.4,p=0,dur=2.2){const N=Math.round(AC.sampleRate/fr),L=Math.round(AC.sampleRate*dur),b=AC.createBuffer(1,L,AC.sampleRate),d=b.getChannelData(0),buf=new Float32Array(N);
  for(let i=0;i<N;i++)buf[i]=Math.random()*2-1;let idx=0;for(let i=0;i<L;i++){const nx=(idx+1)%N;const val=(buf[idx]+buf[nx])*.497;d[i]=buf[idx];buf[idx]=val;idx=nx;}
  const s=AC.createBufferSource();s.buffer=b;const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=2200;const g=AC.createGain();g.gain.value=v;s.connect(f).connect(g).connect(pan(p)).connect(saida(.8,.45));s.start(t);}
// escala "in" japonesa em Ré (graves e médios)
const IN=[146.8,155.6,196,220,233.1,293.7,311.1,392,440,466.2];
// 3A — Koto: cada leitor que some é uma nota que desce; feixe = acorde aberto; aura = cordas em trêmulo; S = glissando de cordas que sobe e desce como o contorno do S; olhos = uma nota grave que fica
function v3A(t0){const desce=[9,8,6,5,3,2];SOME.forEach((d,k)=>corda(t0+d,IN[desce[k]],.45,(k%2?-.4:.4)));[0,3,5].forEach((n,k)=>corda(t0+2.4+k*.03,IN[n],.35));
  for(let k=0;k<18;k++)corda(t0+3.0+k*.04,IN[k%2?2:3],.12+k*.008,(k%2?-.3:.3),.6);
  const sCurva=[2,5,7,9,7,5,3,2,3,5,7];sCurva.forEach((n,k)=>corda(t0+3.75+k*.045,IN[n],.32,Math.sin(k/1.7)*.7,1.4));corda(t0+4.75,73.4,.7,0,4);corda(t0+4.76,110,.35,0,3.5);}

// passos macios num piso de pedra polida (neutro)
function passo(t,p){const n=ruido(.06),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=520;f.Q.value=1.4;const g=AC.createGain();g.gain.setValueAtTime(.18,t);g.gain.exponentialRampToValueAtTime(.001,t+.06);n.connect(f).connect(g).connect(pan(p)).connect(saida(.6,.5));n.start(t);n.stop(t+.07);}
// livro deslizando numa prateleira fina e encaixando com um clique preciso
function encaixeLuxo(t){const n=ruido(.45),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=1.8;f.frequency.setValueAtTime(800,t);f.frequency.linearRampToValueAtTime(1150,t+.38);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12,t+.06);g.gain.linearRampToValueAtTime(.08,t+.36);g.gain.linearRampToValueAtTime(0,t+.4);n.connect(f).connect(g).connect(saida(.7,.2));n.start(t);n.stop(t+.45);
  const k=t+.4;[[1,.3],[1.004,.0]].forEach(()=>{});const c=ruido(.03),fc=AC.createBiquadFilter();fc.type='bandpass';fc.frequency.value=1900;fc.Q.value=3;const gc=AC.createGain();gc.gain.setValueAtTime(.35,k);gc.gain.exponentialRampToValueAtTime(.001,k+.025);c.connect(fc).connect(gc).connect(saida(.6,.3));c.start(k);c.stop(k+.03);
  const o=AC.createOscillator(),og=AC.createGain();o.type='triangle';o.frequency.value=330;og.gain.setValueAtTime(.12,k);og.gain.exponentialRampToValueAtTime(.001,k+.25);o.connect(og).connect(saida(.6,.4));o.start(k);o.stop(k+.3);}
// "momento precioso" do cinema: harpa subindo em glissando + coro angelical suave + brilho leve
function harpaGliss(t,notas,int=.055,v=.3){notas.forEach((fr,k)=>corda(t+k*int,fr,v*(.7+.3*k/notas.length),-.5+k/notas.length,2.6));}
function coroAngelical(t,dur,acorde){acorde.forEach((fr,k)=>{const o=AC.createOscillator();o.type='sawtooth';o.frequency.value=fr;const vib=AC.createOscillator(),vg=AC.createGain();vib.frequency.value=5+k*.3;vg.gain.value=fr*.006;vib.connect(vg).connect(o.frequency);
  const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.05,t+dur*.4);g.gain.setValueAtTime(.05,t+dur*.6);g.gain.linearRampToValueAtTime(0,t+dur);
  [[800,1],[1150,.6],[2900,.15]].forEach(([ff,fa])=>{const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=ff;f.Q.value=8;const fg=AC.createGain();fg.gain.value=fa*2.5;o.connect(f).connect(fg).connect(g);});
  g.connect(pan(-.4+k*.27)).connect(saida(.7,.9));o.start(t);vib.start(t);o.stop(t+dur+.05);vib.stop(t+dur+.05);});}
function brilhoLeve(t){const n=ruido(1.2),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=3;f.frequency.setValueAtTime(3500,t);f.frequency.exponentialRampToValueAtTime(6000,t+1);const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.03,t+.4);g.gain.linearRampToValueAtTime(0,t+1.2);n.connect(f).connect(g).connect(saida(.5,.7));n.start(t);n.stop(t+1.2);}
// troca de cena: sopro baixo
function corteCena(t){const n=ruido(.6),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(900,t);f.frequency.exponentialRampToValueAtTime(200,t+.5);const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.1,t+.1);g.gain.exponentialRampToValueAtTime(.001,t+.55);n.connect(f).connect(g).connect(saida(.7,.3));n.start(t);n.stop(t+.6);}
// páginas passando (várias, e a última mais lenta, revelando o desenho)
function folhear(t){for(let k=0;k<4;k++){const tt=t+k*.22,n=ruido(.25),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.8;f.frequency.setValueAtTime(2400,tt);f.frequency.linearRampToValueAtTime(1500,tt+.2);const g=AC.createGain();
    g.gain.setValueAtTime(0,tt);g.gain.linearRampToValueAtTime(.12,tt+.03);g.gain.linearRampToValueAtTime(.05,tt+.12);g.gain.linearRampToValueAtTime(.14,tt+.19);g.gain.exponentialRampToValueAtTime(.001,tt+.25);n.connect(f).connect(g).connect(saida(.7,.3));n.start(tt);n.stop(tt+.26);}}
function paginaLenta(t){const n=ruido(.75),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.8;f.frequency.setValueAtTime(1500,t);f.frequency.linearRampToValueAtTime(2300,t+.3);f.frequency.linearRampToValueAtTime(1200,t+.7);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.07,t+.08);g.gain.linearRampToValueAtTime(.2,t+.3);g.gain.linearRampToValueAtTime(.08,t+.55);g.gain.linearRampToValueAtTime(.16,t+.66);g.gain.exponentialRampToValueAtTime(.001,t+.75);n.connect(f).connect(g).connect(saida(.7,.35));n.start(t);n.stop(t+.75);}
// música de admiração: cordas quentes que crescem (suspensão que resolve), sem metal
function cordasAdmiracao(t){const seq=[[0,[130.8,196,293.7,392]],[1.4,[130.8,196,329.6,392]]];seq.forEach(([d,ac],s)=>{ac.forEach((fr,k)=>{[0,1].forEach(det=>{const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='sawtooth';o.frequency.value=fr*(det?1.004:.996);
  f.type='lowpass';f.frequency.setValueAtTime(500,t+d);f.frequency.linearRampToValueAtTime(1300,t+d+1);const tt=t+d,fim=s?t+d+3.2:t+d+1.5;
  g.gain.setValueAtTime(0,tt);g.gain.linearRampToValueAtTime(.022,tt+(s?.4:.9));g.gain.setValueAtTime(.022,fim-.6);g.gain.linearRampToValueAtTime(0,fim);o.connect(f).connect(g).connect(pan(-.5+k*.33)).connect(saida(.8,.8));o.start(tt);o.stop(fim+.05);});});});
  [65.4].forEach(fr=>{const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=fr;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.2,t+1);g.gain.setValueAtTime(.2,t+3.6);g.gain.linearRampToValueAtTime(0,t+4.6);o.connect(g).connect(saida(.8,.4));o.start(t);o.stop(t+4.7);});}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
function sons(){pararSom();const a=ctx(),t0=a.currentTime+.02;
  passo(t0+.3,-.2);passo(t0+.65,.1);encaixeLuxo(t0+1.15);
  harpaGliss(t0+1.8,[261.6,293.7,329.6,392,440,523.3,587.3,659.3,784]);coroAngelical(t0+2.1,2.2,[523.3,659.3,784]);brilhoLeve(t0+2.5);
  {const g=DEST().gain;g.setValueAtTime(1,t0+3.45);g.linearRampToValueAtTime(1.9,t0+3.7);}corteCena(t0+3.6);paginaLenta(t0+4.9);cordasAdmiracao(t0+5.25);}

return { tocar: sons, parar: pararSom };
};
SONS_MARCO[30] = function (fetch) {
let AC=null,REV=null;
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(AC.destination);}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(AC.destination);if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

const pan=(v)=>{const p=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();if(p.pan)p.pan.value=v;return p;};
const SOME=[.5,.82,1.14,1.46,1.78,2.1];

// salão antigo: ar parado, grave e neutro
function salao(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=320;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.05,t+.8);g.gain.setValueAtTime(.05,t+dur-1);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.8,.6));n.start(t);n.stop(t+dur);}
// passos lentos em pedra, com eco do salão
function passoPedra(t,p){const n=ruido(.08),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=380;f.Q.value=1.2;const g=AC.createGain();g.gain.setValueAtTime(.22,t);g.gain.exponentialRampToValueAtTime(.001,t+.08);n.connect(f).connect(g).connect(pan(p)).connect(saida(.6,.9));n.start(t);n.stop(t+.09);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(90,t);o.frequency.exponentialRampToValueAtTime(55,t+.07);og.gain.setValueAtTime(.15,t);og.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(og).connect(saida(.6,.5));o.start(t);o.stop(t+.1);}
// símbolo do chão acendendo: pedra que "respira"
function simboloSom(t){const n=ruido(.8),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(150,t);f.frequency.exponentialRampToValueAtTime(500,t+.3);f.frequency.exponentialRampToValueAtTime(150,t+.8);const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.18,t+.25);g.gain.exponentialRampToValueAtTime(.001,t+.8);n.connect(f).connect(g).connect(saida(.8,.6));n.start(t);n.stop(t+.8);}
// linha roxa percorrendo o círculo: um sopro que gira em volta de quem ouve
function anelGira(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=2;f.frequency.value=420;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.08,t+.3);g.gain.setValueAtTime(.08,t+dur-.3);g.gain.linearRampToValueAtTime(0,t+dur);
  const p=pan(0);if(p.pan){const lfo=AC.createOscillator(),lg=AC.createGain();lfo.frequency.value=1/dur;lg.gain.value=.9;lfo.connect(lg).connect(p.pan);lfo.start(t);lfo.stop(t+dur);}n.connect(f).connect(g).connect(p).connect(saida(.7,.6));n.start(t);n.stop(t+dur);}
// ASSINATURA DO 30 — canto grave dos mestres: cada par de olhos que acende é uma voz que entra no acorde; a dele é a que faltava (a nota mais grave, que completa)
function voz(t,fr,v,p,fim){const o=AC.createOscillator();o.type='sawtooth';o.frequency.value=fr;const vib=AC.createOscillator(),vg=AC.createGain();vib.frequency.value=4.2+Math.random()*.8;vg.gain.setValueAtTime(0,t);vg.gain.linearRampToValueAtTime(fr*.008,t+1.2);vib.connect(vg).connect(o.frequency);
  const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.7);g.gain.setValueAtTime(v,fim-1.2);g.gain.linearRampToValueAtTime(0,fim);
  [[320,1],[620,.35],[2400,.05]].forEach(([ff,fa])=>{const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=ff;f.Q.value=6;const fg=AC.createGain();fg.gain.value=fa*3;o.connect(f).connect(fg).connect(g);});
  g.connect(pan(p)).connect(saida(.7,.8));o.start(t);vib.start(t);o.stop(fim+.05);vib.stop(fim+.05);}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
// vozes dos mestres (1ª versão)
function voz(t,fr,v,p,fim){const o=AC.createOscillator();o.type='sawtooth';o.frequency.value=fr;const vib=AC.createOscillator(),vg=AC.createGain();vib.frequency.value=4.2+Math.random()*.8;vg.gain.setValueAtTime(0,t);vg.gain.linearRampToValueAtTime(fr*.008,t+1.2);vib.connect(vg).connect(o.frequency);
  const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.7);g.gain.setValueAtTime(v,fim-1.8);g.gain.linearRampToValueAtTime(0,fim);
  [[320,1],[620,.35],[2400,.05]].forEach(([ff,fa])=>{const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=ff;f.Q.value=6;const fg=AC.createGain();fg.gain.value=fa*3;o.connect(f).connect(fg).connect(g);});
  g.connect(pan(p)).connect(saida(.7,.8));o.start(t);vib.start(t);o.stop(fim+.05);vib.stop(fim+.05);}
// FINAL (efeito, não instrumento): o símbolo do chão solta um pulso grave e longo que se espalha pelo salão
function pulsoSimbolo(t){const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(58,t);o.frequency.exponentialRampToValueAtTime(44,t+2.5);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.45,t+.15);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g).connect(saida(.8,.7));o.start(t);o.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(700,t);f.frequency.exponentialRampToValueAtTime(120,t+2.5);const gn=AC.createGain();gn.gain.setValueAtTime(0,t);gn.gain.linearRampToValueAtTime(.16,t+.12);gn.gain.exponentialRampToValueAtTime(.001,t+2.8);
  const p=pan(0);if(p.pan){p.pan.setValueAtTime(0,t);p.pan.linearRampToValueAtTime(-.7,t+1);p.pan.linearRampToValueAtTime(.7,t+2);}n.connect(f).connect(gn).connect(p).connect(saida(.8,.9));n.start(t);n.stop(t+3);}
const MUS30={};['f'].forEach(k=>fetch('m30'+k+'.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS30[k]=b;}).catch(()=>{}));
// envelopes a partir da virada (3,4 s): [segundos depois da virada, volume]
const ENV30={
  // versão escolhida: entra na virada, desce devagar até um nível e fica nele até o fim (sem afundar e voltar)
  F:[[0,0],[.5,.2],[2.0,.13],[6.0,.13],[8.0,0]]
};
const GANHO30={s:1.7,f:1};   // a Solemn é mais suave: sobe para aparecer
function trilha30(t,k,v){const b=MUS30[k];if(!b)return;AC.decodeAudioData(b.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  const e=ENV30[v],G=GANHO30[k]||1;g.gain.setValueAtTime(0,t);e.slice(1).forEach(([x,y])=>g.gain.linearRampToValueAtTime(y*G,t+x));s.connect(g).connect(AC.destination);s.start(t);s.stop(t+e[e.length-1][0]+.05);});}
let COMMUS=null,COMV=null,MODO30='nada';
function sons(){pararSom();const a=ctx(),t0=a.currentTime+.02,fim=t0+9;if(COMMUS)trilha30(t0+3.4,COMMUS,COMV);
  salao(t0,9);[.3,.94,1.58,2.22,2.86].forEach((d,k)=>passoPedra(t0+d,.5-k*.12));
  simboloSom(t0+3.5);anelGira(t0+3.6,1.6);
  if(MODO30==='orig'){
  voz(t0+3.8,98,.05,-.7,fim);voz(t0+3.8,147,.04,.7,fim);
  voz(t0+4.15,123.5,.045,-.4,fim);voz(t0+4.15,196,.03,.4,fim);
  voz(t0+4.5,147,.04,-.15,fim);voz(t0+4.5,247,.025,.15,fim);}
  if(MODO30!=='nada')pulsoSimbolo(t0+5.3);}
COMMUS='f';COMV='F';MODO30='nada';
return { tocar: sons, parar: pararSom };
};
SONS_MARCO[35] = function (fetch) {
let AC=null,REV=null;
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(AC.destination);}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(AC.destination);if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

const pan=(v)=>{const p=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();if(p.pan)p.pan.value=v;return p;};
const SOME=[.5,.82,1.14,1.46,1.78,2.1];

// leitores forçando o portão: madeira pesada rangendo sob esforço, sem ceder
function rangido(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=9;f.frequency.value=180;const lfo=AC.createOscillator(),lg=AC.createGain();lfo.frequency.value=2;lg.gain.value=40;lfo.connect(lg).connect(f.frequency);
  const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.2);g.gain.setValueAtTime(.35,t+dur-.3);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.8,.4));n.start(t);n.stop(t+dur);lfo.start(t);lfo.stop(t+dur);
  for(let k=0;k<3;k++){const tt=t+.1+k*.28,o=ruido(.15),fo=AC.createBiquadFilter();fo.type='lowpass';fo.frequency.value=260;const go=AC.createGain();go.gain.setValueAtTime(.25,tt);go.gain.exponentialRampToValueAtTime(.001,tt+.14);o.connect(fo).connect(go).connect(saida(.8,.4));o.start(tt);o.stop(tt+.15);}}
// passos dele chegando (terra batida, calmos)
function passoTerra(t,p){const n=ruido(.1),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=700;f.Q.value=.9;const g=AC.createGain();g.gain.setValueAtTime(.14,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);n.connect(f).connect(g).connect(pan(p)).connect(saida(.6,.4));n.start(t);n.stop(t+.1);}
// ASSINATURA DO 35 — trancas pesadas destravando sozinhas, uma após a outra
function tranca(t,k){const n=ruido(.09),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=650-k*80;f.Q.value=3;const g=AC.createGain();g.gain.setValueAtTime(.55,t);g.gain.exponentialRampToValueAtTime(.001,t+.08);n.connect(f).connect(g).connect(saida(.8,.6));n.start(t);n.stop(t+.09);
  const o=AC.createOscillator(),og=AC.createGain();o.type='triangle';o.frequency.setValueAtTime(140-k*15,t);o.frequency.exponentialRampToValueAtTime(70,t+.1);og.gain.setValueAtTime(.4,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.5));o.start(t);o.stop(t+.18);
  const s=ruido(.12),fs=AC.createBiquadFilter();fs.type='highpass';fs.frequency.value=1800;const gs=AC.createGain();gs.gain.setValueAtTime(0,t-.1);gs.gain.linearRampToValueAtTime(.06,t-.02);gs.gain.linearRampToValueAtTime(0,t);s.connect(fs).connect(gs).connect(saida(.6,.3));s.start(t-.1);s.stop(t+.02);}
// portas enormes se abrindo: pedra/ferro arrastando grave e longo
function portaoAbre(t,dur){const n=ruido(dur+.6),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=220;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.5,t+.2);g.gain.setValueAtTime(.45,t+dur-.2);g.gain.exponentialRampToValueAtTime(.001,t+dur+.6);n.connect(f).connect(g).connect(saida(.9,.6));n.start(t);n.stop(t+dur+.6);
  const r=ruido(dur),fr=AC.createBiquadFilter();fr.type='bandpass';fr.Q.value=12;fr.frequency.setValueAtTime(140,t);fr.frequency.linearRampToValueAtTime(95,t+dur);const gr=AC.createGain();gr.gain.setValueAtTime(0,t);gr.gain.linearRampToValueAtTime(.4,t+.3);gr.gain.linearRampToValueAtTime(0,t+dur);r.connect(fr).connect(gr).connect(saida(.8,.5));r.start(t);r.stop(t+dur);
}
// luz saindo de dentro: corrente de ar morno, sem coro
function arDeDentro(t){const n=ruido(2),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.8;f.frequency.setValueAtTime(300,t);f.frequency.linearRampToValueAtTime(800,t+.8);f.frequency.linearRampToValueAtTime(450,t+2);const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12,t+.6);g.gain.linearRampToValueAtTime(0,t+2);n.connect(f).connect(g).connect(saida(.7,.6));n.start(t);n.stop(t+2);}
function corteCena(t){const n=ruido(.6),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(900,t);f.frequency.exponentialRampToValueAtTime(200,t+.5);const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.1,t+.1);g.gain.exponentialRampToValueAtTime(.001,t+.55);n.connect(f).connect(g).connect(saida(.7,.3));n.start(t);n.stop(t+.6);}
// sala de treino: régua batendo na madeira e as três páginas virando juntas
function reguaSuave(t){const n=ruido(.05),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=380;const g=AC.createGain();g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.001,t+.05);n.connect(f).connect(g).connect(saida(.5,.25));n.start(t);n.stop(t+.06);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(170,t);o.frequency.exponentialRampToValueAtTime(130,t+.07);og.gain.setValueAtTime(.06,t);og.gain.exponentialRampToValueAtTime(.001,t+.1);o.connect(og).connect(saida(.5,.25));o.start(t);o.stop(t+.12);}
function regua(t){const n=ruido(.06),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=600;const g=AC.createGain();g.gain.setValueAtTime(.35,t);g.gain.exponentialRampToValueAtTime(.001,t+.06);n.connect(f).connect(g).connect(pan(-.3)).connect(saida(.7,.35));n.start(t);n.stop(t+.07);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(190,t);o.frequency.exponentialRampToValueAtTime(140,t+.08);og.gain.setValueAtTime(.22,t);og.gain.exponentialRampToValueAtTime(.001,t+.12);o.connect(og).connect(saida(.6,.35));o.start(t);o.stop(t+.14);}
function paginaCurta(t,p){const n=ruido(.3),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.8;f.frequency.setValueAtTime(1700,t);f.frequency.linearRampToValueAtTime(2300,t+.12);f.frequency.linearRampToValueAtTime(1300,t+.28);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.06,t+.04);g.gain.linearRampToValueAtTime(.11,t+.14);g.gain.exponentialRampToValueAtTime(.001,t+.3);n.connect(f).connect(g).connect(pan(p)).connect(saida(.6,.3));n.start(t);n.stop(t+.3);}
function sala(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.035,t+.5);g.gain.setValueAtTime(.035,t+dur-.6);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.7,.5));n.start(t);n.stop(t+dur);}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
const MUS35={};['a2','c1'].forEach(k=>fetch('m35'+k+'.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS35[k]=b;}).catch(()=>{}));
// [início (s), envelope [s depois do início, volume]]
const PLANO35={
  a1:[0,[[0,0],[1.0,.22],[4.3,.22],[4.9,0]]],  c1:[0,[[0,0],[1.0,.22],[4.3,.22],[4.9,0]]],   // durante o portão, some no corte de cena
  a2:[4.6,[[0,0],[.5,.22],[4.0,.22],[5.4,0]]], c2:[4.6,[[0,0],[.5,.22],[4.0,.22],[5.4,0]]]   // entra na virada e segue um pouco depois do fim
};
function trilha35(t0,k){const b=MUS35[k];if(!b)return;const [ini,e]=PLANO35[k],t=t0+ini;AC.decodeAudioData(b.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);e.slice(1).forEach(([x,y])=>g.gain.linearRampToValueAtTime(y,t+x));s.connect(g).connect(AC.destination);s.start(t);s.stop(t+e[e.length-1][0]+.05);});}
let COMMUS=null,REGUA35=true;
function sons(){pararSom();const a=ctx(),t0=a.currentTime+.02;if(COMMUS)COMMUS.split('+').forEach(k=>trilha35(t0,k));
  rangido(t0,.95);passoTerra(t0+1.1,-.2);passoTerra(t0+1.55,.1);
  portaoAbre(t0+2.7,.9);arDeDentro(t0+2.8);
  sala(t0+4.7,4.3);
  if(REGUA35)for(let k=0;k<4;k++)reguaSuave(t0+5.2+k);}
COMMUS='c1+a2';REGUA35=false;
return { tocar: sons, parar: pararSom };
};
SONS_MARCO[40] = function (fetch) {
let AC=null,REV=null;
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(AC.destination);}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(AC.destination);if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
// 1 — páginas e livro fechando
function farfalhar(t){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=3800;f.Q.value=.9;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);for(let k=0;k<6;k++){const tt=t+k*.07;g.gain.linearRampToValueAtTime(.35+Math.random()*.25,tt+.015);g.gain.linearRampToValueAtTime(.05,tt+.06);}g.gain.linearRampToValueAtTime(0,t+.48);
  n.connect(f).connect(g).connect(saida(.6,.15));n.start(t);n.stop(t+.5);}
function fecha(t){const n=ruido(.25),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(300,t+.15);const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.004);g.gain.exponentialRampToValueAtTime(.001,t+.18);n.connect(f).connect(g).connect(saida(.9,.25));n.start(t);n.stop(t+.25);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);og.gain.setValueAtTime(.9,t);og.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(og).connect(saida(.8,.2));o.start(t);o.stop(t+.2);}
// 2 — livro na estante (madeira)
function toc(t,v=1){[[520,.5],[1180,.25],[2100,.12]].forEach(([fr,a])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=fr;g.gain.setValueAtTime(a*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(g).connect(saida(.7,.35));o.start(t);o.stop(t+.12);});
  const n=ruido(.03),f=AC.createBiquadFilter();f.type='highpass';f.frequency.value=2500;const g=AC.createGain();g.gain.setValueAtTime(.4*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(g).connect(saida(.6,.2));n.start(t);n.stop(t+.03);}
// 3 — eco grave no salão vazio
function eco(t){const o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=55;o2.type='sine';o2.frequency.value=82.4;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.35,t+.6);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g);o2.connect(g);g.connect(saida(.8,.9));o.start(t);o2.start(t);o.stop(t+3.3);o2.stop(t+3.3);
  const n=ruido(3),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=400;const ng=AC.createGain();ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(.12,t+.8);ng.gain.linearRampToValueAtTime(0,t+3);n.connect(f).connect(ng).connect(saida(.6,.8));n.start(t);n.stop(t+3);}

const pan=(v)=>{const p=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();if(p.pan)p.pan.value=v;return p;};
const SOME=[.5,.82,1.14,1.46,1.78,2.1];

// noite aberta: ar quase parado (neutro)
function noite(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=260;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.04,t+.8);g.gain.setValueAtTime(.04,t+dur-1);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.8,.5));n.start(t);n.stop(t+dur);}
// ASSINATURA DO 40 — passo que ecoa longe: cada pisada se repete cada vez mais distante, abafada e espalhada
let ECO=null;
function eco(){if(ECO)return ECO;const ent=AC.createGain(),dl=AC.createDelay(2),fb=AC.createGain(),lp=AC.createBiquadFilter();dl.delayTime.value=.33;fb.gain.value=.62;lp.type='lowpass';lp.frequency.value=1100;
  ent.connect(dl);dl.connect(lp).connect(fb).connect(dl);const sp=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();const lfo=AC.createOscillator(),lg=AC.createGain();lfo.frequency.value=1.5;lg.gain.value=.8;if(sp.pan){lfo.connect(lg).connect(sp.pan);lfo.start();}
  const sg=AC.createGain();sg.gain.value=.9;lp.connect(sp).connect(sg).connect(saida(1,.7));return ECO=ent;}
function passoEco(t,k){// pisada natural em pedra/terra: sola + leve arrasto, sem "tablado"
  const e=eco(),out=saida(.8,.3);const n=ruido(.09),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=1400;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.3,t+.006);g.gain.exponentialRampToValueAtTime(.001,t+.08);n.connect(f).connect(g);g.connect(out);g.connect(e);n.start(t);n.stop(t+.09);
  const r=ruido(.12),fr=AC.createBiquadFilter();fr.type='bandpass';fr.frequency.value=2200;fr.Q.value=.8;const gr=AC.createGain();gr.gain.setValueAtTime(0,t+.03);gr.gain.linearRampToValueAtTime(.05,t+.06);gr.gain.exponentialRampToValueAtTime(.001,t+.14);r.connect(fr).connect(gr).connect(out);r.start(t+.03);r.stop(t+.15);}
// holofotes acendendo: o "clank" grave de refletor de estádio, um de cada lado e um de cima
function holofoteLiga(t,p){const n=ruido(.12),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=500;f.Q.value=1.5;const g=AC.createGain();g.gain.setValueAtTime(.5,t);g.gain.exponentialRampToValueAtTime(.001,t+.1);n.connect(f).connect(g).connect(pan(p)).connect(saida(.8,.7));n.start(t);n.stop(t+.12);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(75,t);o.frequency.exponentialRampToValueAtTime(45,t+.25);og.gain.setValueAtTime(.4,t);og.gain.exponentialRampToValueAtTime(.001,t+.35);o.connect(og).connect(pan(p)).connect(saida(.8,.6));o.start(t);o.stop(t+.36);
  const h=ruido(1.6),fh=AC.createBiquadFilter();fh.type='bandpass';fh.frequency.value=320;fh.Q.value=4;const gh=AC.createGain();gh.gain.setValueAtTime(0,t+.05);gh.gain.linearRampToValueAtTime(.025,t+.3);gh.gain.linearRampToValueAtTime(0,t+1.6);h.connect(fh).connect(gh).connect(pan(p)).connect(saida(.6,.3));h.start(t+.05);h.stop(t+1.6);}
// câmera se afastando: ar abrindo
function abre(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=.8;f.frequency.setValueAtTime(700,t);f.frequency.exponentialRampToValueAtTime(250,t+dur);const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12,t+dur*.4);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.7,.6));n.start(t);n.stop(t+dur);}
// multidão: sussurros que se espalham de perto para longe enquanto os olhos acendem, e depois silêncio respeitoso
function sussurros(t,dur){for(let k=0;k<26;k++){const q=k/26,tt=t+q*dur,n=ruido(.5),f1=AC.createBiquadFilter();f1.type='bandpass';f1.frequency.value=1800+Math.random()*1500;f1.Q.value=3;const g=AC.createGain();
  const v=.05*(1-q*.6);g.gain.setValueAtTime(0,tt);g.gain.linearRampToValueAtTime(v,tt+.08);g.gain.linearRampToValueAtTime(v*.6,tt+.25);g.gain.linearRampToValueAtTime(0,tt+.45);
  const lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=4500-q*3000;n.connect(f1).connect(lp).connect(g).connect(pan(Math.random()*1.8-.9)).connect(saida(.6,.6+q*.3));n.start(tt);n.stop(tt+.5);}
  const n=ruido(dur+1),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=500;f.Q.value=.7;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.05,t+dur*.6);g.gain.linearRampToValueAtTime(0,t+dur+1);n.connect(f).connect(g).connect(saida(.6,.7));n.start(t);n.stop(t+dur+1);}
// olhos dele: um grave fundo e curto, com o eco devolvendo de longe
function olhos40(t){const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(65,t);o.frequency.exponentialRampToValueAtTime(42,t+.8);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.5,t+.05);g.gain.exponentialRampToValueAtTime(.001,t+1.2);const out=saida(.9,.5);o.connect(g);g.connect(out);g.connect(eco());o.start(t);o.stop(t+1.3);}
// aplauso sério: palmas lentas e firmes, começam com poucos e crescem sem euforia, longe
function palma(t,p,v){const n=ruido(.03),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=1100+Math.random()*900;f.Q.value=1.6;const lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=3200;const g=AC.createGain();
  g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+.025);n.connect(f).connect(lp).connect(g).connect(pan(p)).connect(saida(.7,.75));n.start(t);n.stop(t+.03);}
function aplausoSerio(t,dur){const pessoas=28;for(let k=0;k<pessoas;k++){const entra=t+Math.pow(k/pessoas,1.4)*dur*.55,ritmo=.52+Math.random()*.1,p=Math.random()*1.8-.9,v=.07+Math.random()*.05;
  for(let tt=entra;tt<t+dur;tt+=ritmo*(.97+Math.random()*.06)){const sai=Math.max(0,(tt-(t+dur*.65))/(dur*.35));palma(tt,p,v*(1-sai*.9));}}}
// trilha: "Eclipse Legion" (vitalezzz, CC0) — trecho escolhido para o grande impacto cair junto com os olhos dele
let MUS_BYTES=null;fetch('musica40.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS_BYTES=b;}).catch(()=>{});
function trilha(t,vol=.55){if(!MUS_BYTES)return;AC.decodeAudioData(MUS_BYTES.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.8);g.gain.setValueAtTime(vol,t+8.6);g.gain.linearRampToValueAtTime(0,t+10.2);s.connect(g).connect(AC.destination);s.start(t);s.stop(t+10.3);});}
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;ECO=null;}}
function sons(){pararSom();const a=ctx(),t0=a.currentTime+.02;
  trilha(t0);noite(t0,10.2);[.5,1.1,1.7,2.3,2.9].forEach((d,k)=>passoEco(t0+d,k));
  holofoteLiga(t0+3.5,-.7);holofoteLiga(t0+3.75,.7);holofoteLiga(t0+4.0,0);abre(t0+3.9,1.8);
  sussurros(t0+4.9,1.8);olhos40(t0+6.9);}

return { tocar: sons, parar: pararSom };
};
SONS_MARCO[45] = function (fetch) {
let AC=null,REV=null;
let _M=null;function DEST(){if(!_M||_M.context!==AC){_M=AC.createGain();_M.gain.value=1.8;const c=AC.createDynamicsCompressor();c.threshold.value=-8;c.knee.value=6;c.ratio.value=4;c.attack.value=.003;c.release.value=.2;_M.connect(c).connect(AC.destination);}return _M;}
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(DEST());}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(DEST());if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
const pan=(v)=>{const p=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();if(p.pan)p.pan.value=v;return p;};
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
// respiração da meditação: grave contínuo que "respira" devagar (neutro, calmo)
function respira(t,dur){[55,82.5].forEach((fr,i)=>{const o=AC.createOscillator(),g=AC.createGain(),l=AC.createOscillator(),lg=AC.createGain();o.type='sine';o.frequency.value=fr;
  l.frequency.value=.25;lg.gain.value=.018;l.connect(lg).connect(g.gain);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.035-i*.01,t+1.2);g.gain.setValueAtTime(.035-i*.01,t+dur-1.2);g.gain.linearRampToValueAtTime(0,t+dur);
  o.connect(g).connect(saida(.9,.3));o.start(t);l.start(t);o.stop(t+dur+.1);l.stop(t+dur+.1);});}
// cada onda embaixo dele: um sopro grave que vem e vai
function onda(t,v){const n=ruido(1.4),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(250,t);f.frequency.linearRampToValueAtTime(650,t+.6);f.frequency.linearRampToValueAtTime(250,t+1.3);
  const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.07*v,t+.6);g.gain.linearRampToValueAtTime(0,t+1.35);n.connect(f).connect(g).connect(saida(.8,.45));n.start(t);n.stop(t+1.4);}
// a virada (som de destaque do 45): a energia sobe do chão até acima dele — sub grave que cresce + ar subindo
function elevacao(t){const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(38,t);o.frequency.exponentialRampToValueAtTime(62,t+1.6);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.32,t+1.2);g.gain.exponentialRampToValueAtTime(.001,t+3.2);o.connect(g).connect(saida(.9,.5));o.start(t);o.stop(t+3.3);
  const n=ruido(2.6),f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=1.2;f.frequency.setValueAtTime(180,t);f.frequency.exponentialRampToValueAtTime(1100,t+1.6);f.frequency.exponentialRampToValueAtTime(500,t+2.5);
  const gn=AC.createGain();gn.gain.setValueAtTime(0,t);gn.gain.linearRampToValueAtTime(.09,t+1.3);gn.gain.linearRampToValueAtTime(0,t+2.6);n.connect(f).connect(gn).connect(saida(.8,.6));n.start(t);n.stop(t+2.6);}
const MUS45={};fetch('m45z.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS45.z=b;}).catch(()=>{});
function trilha45(t){const b=MUS45.z;if(!b)return;AC.decodeAudioData(b.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.2,t+.8);g.gain.setValueAtTime(.2,t+5.2);g.gain.linearRampToValueAtTime(0,t+7);s.connect(g).connect(DEST());s.start(t);s.stop(t+7.1);});}
let COMMUS=null;
function sons(){pararSom();const a=ctx(),t0=a.currentTime+.02;
  respira(t0,7.5);
  for(let k=0;k<8;k++){const tt=t0+.4+k*.8;onda(tt,tt-t0<3.6?1:.6);}
  elevacao(t0+3.55);
  if(COMMUS)trilha45(t0+3.6);}
COMMUS='z';
return { tocar: sons, parar: pararSom };
};
SONS_MARCO[50] = function (fetch) {
let AC=null,REV=null;
function ctx(){ if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();
  // sala: eco gerado (ruído que vai sumindo)
  const L=AC.sampleRate*3.2,b=AC.createBuffer(2,L,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<L;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/L,3.2);}
  REV=AC.createConvolver();REV.buffer=b;const rg=AC.createGain();rg.gain.value=.55;REV.connect(rg).connect(AC.destination);}
  if(AC.state==='suspended')AC.resume(); return AC;}
const ruido=(dur)=>{const b=AC.createBuffer(1,AC.sampleRate*dur,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const s=AC.createBufferSource();s.buffer=b;return s;};
function saida(vol,rev){const g=AC.createGain();g.gain.value=vol;g.connect(AC.destination);if(rev){const r=AC.createGain();r.gain.value=rev;g.connect(r).connect(REV);}return g;}
const pan=(v)=>{const p=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();if(p.pan)p.pan.value=v;return p;};
function pararSom(){if(AC){try{AC.close();}catch(e){}AC=null;REV=null;}}
// salão do trono: ar grave e amplo, quase silêncio (começo neutro)
function salaoTrono(t,dur){const n=ruido(dur),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=260;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.05,t+.8);g.gain.setValueAtTime(.05,t+dur-1);g.gain.linearRampToValueAtTime(0,t+dur);n.connect(f).connect(g).connect(saida(.9,.6));n.start(t);n.stop(t+dur);}
// passos firmes e lentos, com eco de salão grande
function passoTrono(t,p,v){const n=ruido(.09),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=300;f.Q.value=1;const g=AC.createGain();g.gain.setValueAtTime(.18*v,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);n.connect(f).connect(g).connect(pan(p)).connect(saida(.6,1));n.start(t);n.stop(t+.1);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(75,t);o.frequency.exponentialRampToValueAtTime(48,t+.09);og.gain.setValueAtTime(.16*v,t);og.gain.exponentialRampToValueAtTime(.001,t+.11);o.connect(og).connect(saida(.6,.6));o.start(t);o.stop(t+.12);}
// cada mestre se ajoelhando: tecido do manto + joelho na pedra, abafado
function ajoelha(t,p){const n=ruido(.5),f=AC.createBiquadFilter();f.type='bandpass';f.frequency.setValueAtTime(900,t);f.frequency.linearRampToValueAtTime(500,t+.3);f.Q.value=.7;const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.05,t+.12);g.gain.exponentialRampToValueAtTime(.001,t+.45);n.connect(f).connect(g).connect(pan(p)).connect(saida(.6,.5));n.start(t);n.stop(t+.47);
  const k=t+.45,o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.setValueAtTime(85,k);o.frequency.exponentialRampToValueAtTime(50,k+.1);og.gain.setValueAtTime(.14,k);og.gain.exponentialRampToValueAtTime(.001,k+.14);o.connect(og).connect(saida(.6,.7));o.start(k);o.stop(k+.16);}
// destaque do 50: quando os olhos dele acendem, o trono e a montanha de livros respondem — impacto grave e um ronco de pedra que se espalha
function dominio(t){const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.setValueAtTime(55,t);o.frequency.exponentialRampToValueAtTime(30,t+2.5);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.55,t+.04);g.gain.exponentialRampToValueAtTime(.001,t+3);o.connect(g).connect(saida(.9,.7));o.start(t);o.stop(t+3.1);
  const n=ruido(3.5),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(180,t);f.frequency.linearRampToValueAtTime(90,t+3.4);const gn=AC.createGain();gn.gain.setValueAtTime(0,t);gn.gain.linearRampToValueAtTime(.28,t+.15);gn.gain.exponentialRampToValueAtTime(.001,t+3.4);
  const l=AC.createOscillator(),lg=AC.createGain();l.frequency.value=7;lg.gain.value=.08;l.connect(lg).connect(gn.gain);n.connect(f).connect(gn).connect(saida(.9,.6));n.start(t);l.start(t);n.stop(t+3.5);l.stop(t+3.5);}
const MUS50={};['d2'].forEach(k=>fetch('m50'+k+'.mp3').then(r=>r.arrayBuffer()).then(b=>{MUS50[k]=b;}).catch(()=>{}));
// entra na virada, cresce até o "domínio" (olhos dele) e segue um pouco depois do fim
function trilha50(t,k){const b=MUS50[k];if(!b)return;AC.decodeAudioData(b.slice(0)).then(buf=>{const s=AC.createBufferSource();s.buffer=buf;const g=AC.createGain();
  // desde o começo: entra mais baixa na caminhada, cresce na virada e chega ao máximo no "domínio"; segue um pouco depois do fim
  if(k==='d2'){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.5,t+.4);g.gain.linearRampToValueAtTime(.8,t+2.4);g.gain.setValueAtTime(.8,t+8);g.gain.linearRampToValueAtTime(0,t+10.8);}else{g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.32,t+.6);g.gain.setValueAtTime(.32,t+3.3);g.gain.linearRampToValueAtTime(.5,t+4.2);g.gain.linearRampToValueAtTime(.75,t+5.2);g.gain.setValueAtTime(.75,t+8);g.gain.linearRampToValueAtTime(0,t+10.8);}s.connect(g).connect(AC.destination);s.start(t);s.stop(t+10.9);});}
let COMMUS=null;
function sons(){pararSom();const a=ctx(),t0=a.currentTime+.02;
  salaoTrono(t0,9);
  for(let k=0;k<9;k++)passoTrono(t0+.3+k*.3,(k%2?.12:-.12),.75+k*.03);
  [[4.0,-.6],[4.05,.6],[4.25,-.35],[4.3,.35],[4.5,-.12],[4.55,.12]].forEach(([d,p])=>ajoelha(t0+d,p));
  dominio(t0+5.2);
  if(COMMUS)trilha50(t0,COMMUS);}
COMMUS='d2';
return { tocar: sons, parar: pararSom };
};
export const ARQUIVOS_MARCO = {"1": ["musica1b.mp3"], "5": ["m5c.mp3"], "10": ["m10c.mp3"], "15": ["m15a.mp3"], "20": ["m20a.mp3"], "25": [], "30": ["m30f.mp3"], "35": ["m35a2.mp3", "m35c1.mp3"], "40": ["musica40.mp3"], "45": ["m45z.mp3"], "50": ["m50d2.mp3"]};
