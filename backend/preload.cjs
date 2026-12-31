const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('ultra', {
  platform: process.platform,
  call: (method, data) => ipcRenderer.invoke('ultra', method, data),
  onNavigate: (callback) => {
    ipcRenderer.on('navigate', (_, page, opts) => callback(page, opts))
  },
  subscribe: (callback) => {
    const listener = (_, jobs, changed) => callback(jobs, changed)
    ipcRenderer.on('jobs', listener)
    return () => ipcRenderer.removeListener('jobs', listener)
  },
})
