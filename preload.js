const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getPrice: () => ipcRenderer.send('get-price'),
  openCoinGecko: () => ipcRenderer.send('open-coingecko'),
  onPriceUpdate: (callback) => {
    ipcRenderer.on('price-update', (event, data) => callback(data));
  },
  onPriceError: (callback) => {
    ipcRenderer.on('price-error', (event, data) => callback(data));
  }
});
