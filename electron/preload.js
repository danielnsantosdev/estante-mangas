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
    ouvir: (cb) => {
      const fu = (_e, u) => { try { cb({ tipo: "url", url: u }); } catch (e) {} };
      const fb = (_e, n) => { try { cb({ tipo: "bloqueio", n }); } catch (e) {} };
      ipcRenderer.on("leitor-url", fu); ipcRenderer.on("leitor-bloqueio", fb);
      return () => { ipcRenderer.removeListener("leitor-url", fu); ipcRenderer.removeListener("leitor-bloqueio", fb); };
    },
  },
  atualizar: (onProg) => {
    const f = (_e, p) => { try { if (typeof onProg === "function") onProg(p); } catch (e) {} };
    ipcRenderer.on("upd-prog", f);
    return ipcRenderer.invoke("atualizar").finally(() => ipcRenderer.removeListener("upd-prog", f));
  },
});
