/**
 * Lo único que la página puede pedir al programa. Corre aislado: la página no ve Node ni
 * Electron, solo estas dos funciones, y quien atiende comprueba cada petición.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('programa', {
  pedir: (orden, ...datos) => ipcRenderer.invoke('programa', orden, ...datos),
  alMandar: (hacer) => ipcRenderer.on('orden', (_, orden) => hacer(orden)),
});
