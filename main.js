const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell } = require('electron');
const path = require('path');

app.setName('BTC Ticker');

let mainWindow = null;
let tray = null;
let priceData = { usd: null, usd_24h_change: null, last_updated: null };
let retryCount = 0;
const MAX_RETRIES = 3;
let refreshInterval = null;
let currentInterval = 60000;
let isFetching = false;

const API_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 220,
    height: 140,
    frame: false,
    title: 'BTC Ticker',
    transparent: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: false,
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');
  mainWindow.setTitle('BTC Ticker');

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
  let iconPath;
  let trayIcon;

  if (app.isPackaged) {
    iconPath = path.join(process.resourcesPath, 'assets', 'tray_icon.png');
  } else {
    iconPath = path.join(__dirname, 'assets', 'tray_icon.png');
  }

  try {
    trayIcon = nativeImage.createFromPath(iconPath);
    if (trayIcon.isEmpty()) {
      iconPath = path.join(__dirname, 'assets', 'icon.png');
      trayIcon = nativeImage.createFromPath(iconPath);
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

function showContextMenu() {
  const intervalSubmenu = [
    { label: '30秒', type: 'radio', checked: currentInterval === 30000, click: () => setRefreshInterval(30) },
    { label: '60秒', type: 'radio', checked: currentInterval === 60000, click: () => setRefreshInterval(60) },
    { label: '2分钟', type: 'radio', checked: currentInterval === 120000, click: () => setRefreshInterval(120) },
    { label: '5分钟', type: 'radio', checked: currentInterval === 300000, click: () => setRefreshInterval(300) }
  ];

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
    {
      label: '刷新间隔',
      submenu: intervalSubmenu
    },
    {
      label: '查看详情',
      click: () => {
        shell.openExternal('https://www.coingecko.com/en/coins/bitcoin');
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

  contextMenu.popup({ window: mainWindow });
}

async function fetchPrice() {
  if (isFetching) {
    return;
  }

  isFetching = true;

  try {
    const response = await fetch(API_URL);

    if (response.status === 429) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('price-error', { message: 'API 限流，请稍后再试', retryCount: 0 });
      }
      isFetching = false;
      return;
    }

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
    retryCount++;

    if (retryCount < MAX_RETRIES) {
      setTimeout(fetchPrice, 30000);
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('price-error', { message: error.message, retryCount });
    }
  } finally {
    isFetching = false;
  }
}

function startPriceRefresh() {
  fetchPrice();
  if (refreshInterval) {
    clearInterval(refreshInterval);
  }
  refreshInterval = setInterval(fetchPrice, currentInterval);
}

function setRefreshInterval(seconds) {
  currentInterval = seconds * 1000;
  if (refreshInterval) {
    clearInterval(refreshInterval);
  }
  refreshInterval = setInterval(fetchPrice, currentInterval);
}

ipcMain.on('get-price', () => {
  fetchPrice();
});

ipcMain.on('show-context-menu', () => {
  showContextMenu();
});

ipcMain.on('set-interval', (event, interval) => {
  setRefreshInterval(interval);
});

ipcMain.on('open-coingecko', () => {
  shell.openExternal('https://www.coingecko.com/en/coins/bitcoin');
});

ipcMain.on('quit-app', () => {
  app.isQuitting = true;
  app.quit();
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
