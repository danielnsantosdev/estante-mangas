// Servidor intermediário da tradução (Cloudflare Workers, plano grátis).
// Guarda a chave do DeepL escondida e só atende quem está logado no app (token do Firebase).
//   GET  /saude      → confere se está no ar e quanto do DeepL grátis já foi usado no mês
//   POST /traduzir   → { textos: ["..."], contexto?: "texto da página", glossario?: {"Nome": "Nome"} } → { traducoes: ["..."] }
const PROJETO = "estante-de-mangas";
const DEEPL = "https://api-free.deepl.com/v2";
const CERTS = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors } });

// ---------- confere o login do Firebase (token assinado pelo Google) ----------
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), c => c.charCodeAt(0));
let certCache = { ate: 0, chaves: {} };
async function certificados() {
  if (Date.now() < certCache.ate) return certCache.chaves;
  const r = await fetch(CERTS); const chaves = await r.json();
  const m = /max-age=(\d+)/.exec(r.headers.get("cache-control") || ""); certCache = { ate: Date.now() + (m ? +m[1] : 3600) * 1000, chaves };
  return chaves;
}
function derDoPem(pem) { return b64u(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")); }
// tira a chave pública de dentro do certificado X.509 (campo SubjectPublicKeyInfo)
function spkiDoCert(der) {
  let i = 0; const len = () => { let l = der[i++]; if (l & 0x80) { const n = l & 0x7f; l = 0; for (let k = 0; k < n; k++) l = (l << 8) | der[i++]; } return l; };
  const entra = () => { i++; return len(); };            // entra numa SEQUENCE
  const pula = () => { i++; const l = len(); i += l; };   // pula um campo
  entra(); entra();                                         // Certificate > TBSCertificate
  if (der[i] === 0xa0) pula();                              // versão
  pula(); pula(); pula(); pula(); pula();                   // serial, algoritmo, emissor, validade, titular
  const ini = i; i++; const l = len(); return der.slice(ini, i + l);
}
async function loginValido(auth) {
  const t = (auth || "").replace(/^Bearer\s+/i, ""); const p = t.split(".");
  if (p.length !== 3) return null;
  const cab = JSON.parse(new TextDecoder().decode(b64u(p[0]))), dados = JSON.parse(new TextDecoder().decode(b64u(p[1])));
  const agora = Date.now() / 1000;
  if (cab.alg !== "RS256" || dados.aud !== PROJETO || dados.iss !== "https://securetoken.google.com/" + PROJETO || !dados.sub || dados.exp < agora || dados.iat > agora + 300) return null;
  const pem = (await certificados())[cab.kid]; if (!pem) return null;
  const chave = await crypto.subtle.importKey("spki", spkiDoCert(derDoPem(pem)), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", chave, b64u(p[2]), new TextEncoder().encode(p[0] + "." + p[1]));
  return ok ? dados.sub : null;
}

// ---------- DeepL ----------
async function traduzir(env, textos, glossario, contexto) {
  // nomes do glossário ficam protegidos (não são traduzidos) e voltam no lugar
  const nomes = Object.keys(glossario || {}).filter(Boolean).sort((a, b) => b.length - a.length);
  const marca = (s) => { let x = s; nomes.forEach((n, k) => { x = x.split(n).join(`<x id="${k}"/>`); }); return x; };
  const volta = (s) => s.replace(/<x id="(\d+)"\s*\/>/g, (_, k) => glossario[nomes[+k]] || nomes[+k]);
  // contexto: o texto da página (e da anterior) para o DeepL entender a cena; não é traduzido e não conta no limite. Tom: automático.
  const corpo = { text: textos.map(marca), source_lang: "EN", target_lang: "PT-BR", tag_handling: "xml", ignore_tags: ["x"], preserve_formatting: true };
  if (contexto) corpo.context = String(contexto).slice(0, 4000);
  const r = await fetch(DEEPL + "/translate", { method: "POST", headers: { Authorization: "DeepL-Auth-Key " + env.DEEPL_KEY, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error("deepl " + r.status);
  const d = await r.json();
  return d.translations.map(t => volta(t.text));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (url.pathname === "/saude") {
      let uso = null;
      try { const r = await fetch(DEEPL + "/usage", { headers: { Authorization: "DeepL-Auth-Key " + env.DEEPL_KEY } }); uso = r.ok ? await r.json() : { erro: r.status }; } catch (e) { uso = { erro: String(e) }; }
      return json({ ok: true, chave: !!env.DEEPL_KEY, deepl: uso });
    }
    if (url.pathname === "/traduzir" && req.method === "POST") {
      let uid = null; try { uid = await loginValido(req.headers.get("Authorization")); } catch (e) { }
      if (!uid) return json({ erro: "login" }, 401);
      let b; try { b = await req.json(); } catch (e) { return json({ erro: "pedido" }, 400); }
      const textos = Array.isArray(b.textos) ? b.textos.map(t => String(t || "").slice(0, 2000)).slice(0, 80) : [];
      if (!textos.length) return json({ traducoes: [] });
      try { return json({ traducoes: await traduzir(env, textos, b.glossario, b.contexto) }); }
      catch (e) { return json({ erro: String(e.message || e) }, 502); }
    }
    return json({ erro: "não encontrado" }, 404);
  }
};
