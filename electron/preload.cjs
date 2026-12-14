// Small bridge: the game page asks the desktop app for an internet link.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deadcity', {
  internetStart: () => ipcRenderer.invoke('internet:start'),
  internetStop: () => ipcRenderer.invoke('internet:stop'),
  internetState: () => ipcRenderer.invoke('internet:state')
});
