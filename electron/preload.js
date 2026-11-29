// Ponte segura: deixa a página pedir ao app o HTML de um site (para conferir capítulos novos).
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("estanteNative", {
  fetchText: (url) => ipcRenderer.invoke("fetch-text", String(url || "")),
  http: (req) => ipcRenderer.invoke("http", req || {}),
  atualizar: (onProg) => {
    const f = (_e, p) => { try { if (typeof onProg === "function") onProg(p); } catch (e) {} };
    ipcRenderer.on("upd-prog", f);
    return ipcRenderer.invoke("atualizar").finally(() => ipcRenderer.removeListener("upd-prog", f));
  },
});
