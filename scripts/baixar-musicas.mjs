// Baixa músicas de uso livre do OpenGameArt para a pasta musicas/ (roda no GitHub, que tem internet).
// Para cada item: lê a página, acha os arquivos de áudio, escolhe um, converte para MP3 112 kbps estéreo
// (mesmo padrão das músicas que já estão no app) e anota autor e licença lidos da página.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const LISTA = JSON.parse(fs.readFileSync("scripts/musicas-baixar.json", "utf8"));
const OGA = "https://opengameart.org";
const rel = [];
const ordem = [".mp3", ".ogg", ".flac", ".wav"];

function limpa(t) { return t.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#039;/g, "'").replace(/\s+/g, " ").trim(); }

for (const it of LISTA) {
  const r = { id: it.id, pagina: it.pagina };
  try {
    if (fs.existsSync(`musicas/${it.id}.mp3`)) { r.ok = true; r.obs = "já existia"; rel.push(r); continue; }
    const res = await fetch(it.pagina.startsWith("http") ? it.pagina : OGA + it.pagina, { headers: { "user-agent": "Mozilla/5.0 (estante-mangas)" } });
    const html = await res.text();
    const titulo = (html.match(/<h2[^>]*>([^<]+)<\/h2>/) || [])[1];
    const autor = (html.match(/Author:[\s\S]*?<a [^>]*>([^<]+)<\/a>/) || [])[1];
    const licBloco = (html.match(/License\(s\):([\s\S]*?)(Collections:|Favorites:|Preview:)/) || [])[1] || "";
    r.titulo = titulo && limpa(titulo); r.autor = autor && limpa(autor); r.licencas = limpa(licBloco);
    const links = [...new Set([...html.matchAll(/href="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"]+?\.(mp3|ogg|flac|wav))"/gi)].map(m => m[1]))];
    r.arquivos = links.map(l => decodeURIComponent(l.split("/").pop()));
    let escolha = null;
    if (it.pick) { const re = new RegExp(it.pick, "i"); escolha = links.find(l => re.test(decodeURIComponent(l.split("/").pop()))); }
    if (!escolha) for (const ext of ordem) { escolha = links.find(l => l.toLowerCase().endsWith(ext)); if (escolha) break; }
    if (!escolha) throw new Error("nenhum arquivo de áudio na página");
    if (/\bSA\b|ShareAlike|CC-BY-SA/i.test(r.licencas) && !/CC0|CC-BY 3\.0|CC-BY 4\.0/.test(r.licencas.replace(/CC-BY-SA[^ ]*/g, ""))) throw new Error("licença só SA: pulei");
    r.escolhido = decodeURIComponent(escolha.split("/").pop());
    const ext = r.escolhido.split(".").pop().toLowerCase();
    const tmp = `/tmp/m_${it.id}.${ext}`;
    const a = await fetch(escolha, { headers: { "user-agent": "Mozilla/5.0 (estante-mangas)" } });
    if (!a.ok) throw new Error("download " + a.status);
    fs.writeFileSync(tmp, Buffer.from(await a.arrayBuffer()));
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", tmp, "-vn", "-ac", "2", "-ar", "44100", "-b:a", "112k", `musicas/${it.id}.mp3`]);
    const dur = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", `musicas/${it.id}.mp3`]).toString().trim();
    r.duracao = Math.round(Number(dur)); r.tamanho = fs.statSync(`musicas/${it.id}.mp3`).size; r.ok = true;
  } catch (e) { r.ok = false; r.erro = String(e.message || e); }
  console.log(JSON.stringify(r));
  rel.push(r);
}
fs.writeFileSync("musicas/relatorio-download.json", JSON.stringify(rel, null, 1));
const falhas = rel.filter(x => !x.ok);
console.log(`\n${rel.length - falhas.length} ok, ${falhas.length} com problema`);
