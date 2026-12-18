const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("nuniSpeech", {
  recognize: (bytes, model) => ipcRenderer.invoke("nuni:asr", bytes, model),
  cancel: () => ipcRenderer.send("nuni:cancel"),
});
contextBridge.exposeInMainWorld("nuniAI", {
  request: async (action, id, prompt, audio) => {
    const result = await ipcRenderer.invoke("nuni:connector", action, id, prompt, audio);
    if (!result.ok) throw Error(result.message);
    return result.value;
  },
});
contextBridge.exposeInMainWorld("nuniExport", {
  run: async (request, progress, backup) => {
    const listener = (_, n, label) => progress(n, label);
    ipcRenderer.on("nuni:progress", listener);
    try {
      return await ipcRenderer.invoke("nuni:render", request, backup);
    } finally {
      ipcRenderer.removeListener("nuni:progress", listener);
    }
  },
  cancel: () => ipcRenderer.send("nuni:stop-render"),
  check: (again) => ipcRenderer.invoke("nuni:check-encoder", again),
});
