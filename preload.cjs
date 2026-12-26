const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("nuniSpeech", {
  recognize: (bytes, model) => ipcRenderer.invoke("nuni:asr", bytes, model),
  cancel: () => ipcRenderer.send("nuni:cancel"),
});
contextBridge.exposeInMainWorld("nuniClipboard", {
  write: (text) => ipcRenderer.invoke("nuni:copy", text),
});
contextBridge.exposeInMainWorld("nuniDialog", {
  confirm: (message) => ipcRenderer.sendSync("nuni:confirm", String(message ?? "")),
});
contextBridge.exposeInMainWorld("nuniFolder", {
  save: (project, folderName) =>
    ipcRenderer.invoke("nuni:save-folder", project, folderName),
  open: () => ipcRenderer.invoke("nuni:open-folder"),
});
let channel = "";
contextBridge.exposeInMainWorld("nuniAI", {
  setChannel: (key) => { if (/^[a-f0-9-]{36}$/.test(key)) channel = key; },
  request: async (action, id, prompt, audio) => {
    const result = await ipcRenderer.invoke("nuni:connector", action, id, prompt, audio, channel);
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
