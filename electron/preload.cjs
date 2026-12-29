// Bridge preload minimal avec contextIsolation activé
const {contextBridge} = require('electron');

contextBridge.exposeInMainWorld('ioExpertDesktop', {
  platform: process.platform,
  isDesktopApp: true,
});
