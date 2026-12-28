// Conquistas: troféus permanentes ganhos lendo de verdade dentro do app.
// O diário de leitura guarda, por dia, quantos capítulos foram lidos, em que hora e de qual obra.
// Cada mês é um documento users/{uid}/diario/AAAA-MM com { d: { "DD": { n, h: { "HH": n }, o: { idObra: n }, f: { idObra: 1 } } } }
// n = capítulos do dia, h = por hora, o = por obra, f = obras concluídas no dia.

export const CONQ = [
  { k: "coruja", n: "Coruja", f: "Lê muito de madrugada.", d: "Leia mais da metade dos capítulos entre 0h e 6h, em 30 dias (com pelo menos 15 dias de leitura).", img: "conq/coruja.svg" },
  { k: "vampiro", n: "Vampiro", f: "Não vê a luz do sol faz tempo.", d: "Leia 70% ou mais dos capítulos entre 18h e 0h, em 30 dias (com pelo menos 15 dias de leitura).", img: "conq/vampiro.svg" },
  { k: "zumbi", n: "Zumbi", f: "100 capítulos em um único dia. Dormir é para os vivos.", d: "Leia 100 capítulos em um único dia.", img: "conq/zumbi.svg" },
  { k: "polegar", n: "Polegar de atleta", f: "500 capítulos num mês?! Vá descansar um pouco.", d: "Leia 500 capítulos em 30 dias.", img: "conq/polegar.png" },
  { k: "inabalavel", n: "Inabalável", f: "30 dias sem falhar um.", d: "Leia pelo menos 1 capítulo por dia, 30 dias seguidos.", img: "conq/inabalavel.svg" },
  { k: "fiel", n: "Fiel", f: "6 meses com a mesma obra.", d: "Leia a mesma obra todo mês, por 6 meses seguidos.", img: "conq/fiel.svg" },
  { k: "missao", n: "Missão cumprida", f: "Fechou 3 obras no mês.", d: "Conclua 3 obras em 30 dias, lendo capítulos de cada uma nesse período.", img: "conq/missao.svg" },
  { k: "explorador", n: "Explorador", f: "Desbravou 3 novos mundos.", d: "Conclua 1 mangá, 1 manhwa e 1 manhua (Japão, Coreia e China), lendo pelo app.", img: "conq/explorador.svg" },
];
export const conqDe = (k) => CONQ.find(c => c.k === k);

// leitura que conta: avanço de 1 a 10 capítulos de uma vez (marcar capítulo, ler no app).
// Pulos maiores são ajuste de número (cadastro, correção) e não contam.
export const MAX_AVANCO = 10;

const p2 = (n) => String(n).padStart(2, "0");
export const diaKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const mesKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`; };
const deKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const somaDias = (k, n) => { const d = deKey(k); d.setDate(d.getDate() + n); return diaKey(d); };

// segunda-feira (0h) da semana de uma data
export function segundaDe(t) { const d = new Date(t); d.setHours(12, 0, 0, 0); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return diaKey(d); }
// semana passada: a que fechou na última segunda às 0h
export const semanaPassada = (agora = Date.now()) => somaDias(segundaDe(agora), -7);

// junta os documentos mensais num mapa "AAAA-MM-DD" -> dia
export function diasDoDiario(docs) {
  const out = {};
  for (const [mes, v] of Object.entries(docs || {})) for (const [dd, e] of Object.entries((v && v.d) || {})) if (e) out[`${mes}-${dd}`] = e;
  return out;
}

function janelas(dias, tam, fn) {   // fn(lista de dias da janela) para cada janela que termina num dia com leitura
  const ks = Object.keys(dias).filter(k => (dias[k].n || 0) > 0).sort();
  for (const fim of ks) {
    const lista = []; for (let i = tam - 1; i >= 0; i--) { const k = somaDias(fim, -i); if (dias[k]) lista.push([k, dias[k]]); }
    if (fn(lista)) return true;
  }
  return false;
}
const horas = (e, de, ate) => { let s = 0; for (let h = de; h <= ate; h++) s += Number((e.h || {})[p2(h)]) || 0; return s; };

// tipoDe(idObra) -> "Mangá" | "Manhwa" | "Manhua" | "" (do catálogo)
export function avaliar(dias, tipoDe) {
  const ganhou = new Set();
  const ks = Object.keys(dias).sort();
  const lidos = ks.filter(k => (dias[k].n || 0) > 0);
  // Zumbi
  if (lidos.some(k => dias[k].n >= 100)) ganhou.add("zumbi");
  // Polegar de atleta: 500 em 30 dias
  if (janelas(dias, 30, l => l.reduce((s, [, e]) => s + (e.n || 0), 0) >= 500)) ganhou.add("polegar");
  // Coruja e Vampiro: 30 dias, pelo menos 15 dias de leitura
  const porHora = (de, ate, min) => janelas(dias, 30, l => {
    const comLeitura = l.filter(([, e]) => (e.n || 0) > 0); if (comLeitura.length < 15) return false;
    const tot = comLeitura.reduce((s, [, e]) => s + (e.n || 0), 0), parte = comLeitura.reduce((s, [, e]) => s + horas(e, de, ate), 0);
    return tot > 0 && parte / tot >= min;
  });
  if (porHora(0, 5, 0.5000001)) ganhou.add("coruja");
  if (porHora(18, 23, 0.7)) ganhou.add("vampiro");
  // Inabalável: 30 dias seguidos
  let seq = 0, ant = "";
  for (const k of lidos) { seq = ant && somaDias(ant, 1) === k ? seq + 1 : 1; ant = k; if (seq >= 30) { ganhou.add("inabalavel"); break; } }
  // Fiel: a mesma obra em 6 meses seguidos
  const porMes = {}; for (const k of lidos) { const m = k.slice(0, 7); for (const [id, n] of Object.entries(dias[k].o || {})) if (n > 0) (porMes[m] = porMes[m] || new Set()).add(id); }
  const meses = Object.keys(porMes).sort();
  const prox = (m) => { const [y, mm] = m.split("-").map(Number); return mesKey(new Date(y, mm, 1)); };
  for (const m0 of meses) {
    let cand = new Set(porMes[m0]), m = m0;
    for (let i = 1; i < 6 && cand.size; i++) { m = prox(m); const s = porMes[m]; cand = new Set([...cand].filter(x => s && s.has(x))); if (!s) cand = new Set(); }
    if (cand.size) { ganhou.add("fiel"); break; }
  }
  // obras que tiveram leitura de verdade no app
  const lidaAlgumDia = new Set(); for (const k of lidos) for (const [id, n] of Object.entries(dias[k].o || {})) if (n > 0) lidaAlgumDia.add(id);
  // Missão cumprida: 3 obras concluídas em 30 dias, com capítulos lidos de cada uma nesse período
  const fins = ks.filter(k => Object.keys(dias[k].f || {}).length);
  for (const fim of fins) {
    const janela = []; for (let i = 29; i >= 0; i--) { const k = somaDias(fim, -i); if (dias[k]) janela.push(dias[k]); }
    const lidasJ = new Set(), fechadas = new Set();
    janela.forEach(e => { Object.entries(e.o || {}).forEach(([id, n]) => { if (n > 0) lidasJ.add(id); }); Object.keys(e.f || {}).forEach(id => fechadas.add(id)); });
    if ([...fechadas].filter(id => lidasJ.has(id)).length >= 3) { ganhou.add("missao"); break; }
  }
  // Explorador: concluiu um mangá, um manhwa e um manhua, lendo pelo app
  const tipos = new Set();
  for (const k of fins) for (const id of Object.keys(dias[k].f || {})) if (lidaAlgumDia.has(id)) { const t = tipoDe ? tipoDe(id) : ""; if (t) tipos.add(t); }
  if (tipos.has("Mangá") && tipos.has("Manhwa") && tipos.has("Manhua")) ganhou.add("explorador");
  return ganhou;
}

// mais lido da semana passada (segunda a domingo). pula obras privadas.
export function maisLidoSemana(dias, ok, agora = Date.now()) {
  const ini = semanaPassada(agora), soma = {};
  for (let i = 0; i < 7; i++) { const e = dias[somaDias(ini, i)]; if (e) for (const [id, n] of Object.entries(e.o || {})) if (n > 0 && (!ok || ok(id))) soma[id] = (soma[id] || 0) + n; }
  const top = Object.entries(soma).sort((a, b) => b[1] - a[1])[0];
  return top ? { k: ini, id: top[0], n: top[1] } : null;
}
// dias com leitura nas últimas 2 semanas (quem visita conta os últimos 7)
export function diasRecentes(dias, agora = Date.now()) {
  const hoje = diaKey(agora), out = [];
  for (let i = 13; i >= 0; i--) { const k = somaDias(hoje, -i); if (dias[k] && (dias[k].n || 0) > 0) out.push(k); }
  return out;
}
export function diasNosUltimos7(lista, agora = Date.now()) {
  const hoje = diaKey(agora), ini = somaDias(hoje, -6);
  return (Array.isArray(lista) ? lista : []).filter(k => typeof k === "string" && k >= ini && k <= hoje).length;
}
