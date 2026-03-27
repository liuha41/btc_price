const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell } = require('electron');
const path = require('path');

let mainWindow = null;
let tray = null;
let priceData = { usd: null, usd_24h_change: null, last_updated: null };
let retryCount = 0;
const MAX_RETRIES = 3;
let refreshInterval = null;

const API_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 220,
    height: 140,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');

  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  let trayIcon;

  try {
    trayIcon = nativeImage.createFromPath(iconPath);
    if (trayIcon.isEmpty()) {
      trayIcon = nativeImage.createEmpty();
    }
  } catch (e) {
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('BTC Ticker');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示/隐藏',
      click: () => {
        if (mainWindow) {
          if (mainWindow.isVisible()) {
            mainWindow.hide();
          } else {
            mainWindow.show();
          }
        }
      }
    },
    {
      label: '刷新价格',
      click: () => {
        fetchPrice();
      }
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);

  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
      }
    }
  });
}

async function fetchPrice() {
  try {
    const response = await fetch(API_URL);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();

    if (data.bitcoin) {
      priceData = {
        usd: data.bitcoin.usd,
        usd_24h_change: data.bitcoin.usd_24h_change,
        last_updated: new Date()
      };
      retryCount = 0;

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('price-update', priceData);
      }
    }
  } catch (error) {
    console.error('Failed to fetch price:', error);
    retryCount++;

    if (retryCount < MAX_RETRIES) {
      setTimeout(fetchPrice, 30000);
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('price-error', { message: error.message, retryCount });
    }
  }
}

function startPriceRefresh() {
  fetchPrice();
  refreshInterval = setInterval(fetchPrice, 60000);
}

ipcMain.on('get-price', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('price-update', priceData);
  }
});

ipcMain.on('open-coingecko', () => {
  shell.openExternal('https://www.coingecko.com/en/coins/bitcoin');
});

app.whenReady().then(() => {
  createWindow();
  createTray();
  startPriceRefresh();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else if (mainWindow) {
      mainWindow.show();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
  if (refreshInterval) {
    clearInterval(refreshInterval);
  }
});
