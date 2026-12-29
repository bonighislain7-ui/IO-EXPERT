// Processus principal Electron sécurisé pour l'installateur Windows (.exe) IO EXPERT
const {app, BrowserWindow, shell} = require('electron');
const path = require('node:path');

const isDev = !app.isPackaged;

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#F6F8FB',
    title: "IO EXPERT — Espace Inspecteur d'Orientation",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Empêcher la navigation vers des domaines externes dans la fenêtre applicative
  win.webContents.setWindowOpenHandler(({url}) => {
    if (/^https:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return {action: 'deny'};
  });

  if (isDev && process.env.IO_EXPERT_DEV_URL) {
    void win.loadURL(process.env.IO_EXPERT_DEV_URL);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
