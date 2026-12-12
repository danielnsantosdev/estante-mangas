// Ponte segura: deixa a página pedir ao app o HTML de um site (para conferir capítulos novos).
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("estanteNative", {
  fetchText: (url) => ipcRenderer.invoke("fetch-text", String(url || "")),
  http: (req) => ipcRenderer.invoke("http", req || {}),
  leitor: {
    abrir: (o) => ipcRenderer.invoke("leitor-abrir", o || {}),
    ajustar: (topo) => ipcRenderer.invoke("leitor-ajustar", topo),
    voltar: () => ipcRenderer.invoke("leitor-voltar"),
    fechar: () => ipcRenderer.invoke("leitor-fechar"),
    executar: (code) => ipcRenderer.invoke("leitor-executar", code),
    ouvir: (cb) => {
      const fu = (_e, u) => { try { cb({ tipo: "url", url: u }); } catch (e) {} };
      const fb = (_e, n) => { try { cb({ tipo: "bloqueio", n }); } catch (e) {} };
      const fp = (_e, p) => { try { cb({ ...(p || {}), sub: (p || {}).tipo, tipo: "pagina" }); } catch (e) {} };
      const fe = (_e, p) => { try { cb({ ...(p || {}), tipo: "erro" }); } catch (e) {} };
      ipcRenderer.on("leitor-url", fu); ipcRenderer.on("leitor-bloqueio", fb); ipcRenderer.on("leitor-pagina", fp); ipcRenderer.on("leitor-erro", fe);
      return () => { ipcRenderer.removeListener("leitor-url", fu); ipcRenderer.removeListener("leitor-bloqueio", fb); ipcRenderer.removeListener("leitor-pagina", fp); ipcRenderer.removeListener("leitor-erro", fe); };
    },
  },
  // modo navegador: o capítulo abre no Chrome/Edge da pessoa e o app acompanha o endereço
  navegador: {
    disponivel: () => ipcRenderer.invoke("navegador-disponivel"),
    abrir: (o) => ipcRenderer.invoke("navegador-abrir", o || {}),
    fechar: () => ipcRenderer.invoke("navegador-fechar"),
    aoFechar: (cb) => { const f = () => { try { cb(); } catch (e) {} }; ipcRenderer.on("navegador-fechou", f); return () => ipcRenderer.removeListener("navegador-fechou", f); },
  },
  atualizar: (onProg) => {
    const f = (_e, p) => { try { if (typeof onProg === "function") onProg(p); } catch (e) {} };
    ipcRenderer.on("upd-prog", f);
    return ipcRenderer.invoke("atualizar").finally(() => ipcRenderer.removeListener("upd-prog", f));
  },
});
