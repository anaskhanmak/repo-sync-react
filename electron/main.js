// Electron main process entry point.

const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');
const store = require('./store');
const secrets = require('./secrets');
const runner = require('./runner');
const ipc = require('./ipc');

const DEV_URL = 'http://localhost:5179';
let win = null;

// Only one RepoSync window at a time.
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

function createWindow() {
  const theme = store.getSettings().theme;
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'RepoSync',
    backgroundColor: theme === 'light' ? '#f8fafc' : '#0b1120',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.once('ready-to-show', () => win.show());

  // Never open new windows; open external links in the default browser instead.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(DEV_URL) && !url.startsWith('file://')) event.preventDefault();
  });

  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  } else {
    win.loadURL(DEV_URL);
  }
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  app.setAppUserModelId('com.reposync.app');
  Menu.setApplicationMenu(null);

  const dataDir = app.getPath('userData');
  store.init(dataDir);
  secrets.init(dataDir);
  runner.init({ emit: send, askOverwrite: ipc.askOverwrite });
  ipc.register();

  createWindow();
});

app.on('window-all-closed', () => {
  runner.cancel(null);
  app.quit();
});
