const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('api', {
  invoke: (ch, arg) => ipcRenderer.invoke(ch, arg),
  on: (ch, fn) => { const h = (_e, v) => fn(v); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h) } // 返回注销函数，卸载时清监听防泄漏
})
