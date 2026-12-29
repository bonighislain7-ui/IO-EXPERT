// Configuration Capacitor pour empaqueter IO EXPERT en application Android (.apk / .aab)
// Usage :
//   npm install @capacitor/core @capacitor/cli @capacitor/android
//   npm run build
//   npx cap add android
//   npx cap sync android
//   npx cap open android

const config = {
  appId: 'ci.ioexpert.app',
  appName: 'IO EXPERT',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0B1F3A',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#0B1F3A',
      showSpinner: false,
    },
    StatusBar: {
      backgroundColor: '#0B1F3A',
      style: 'LIGHT',
    },
  },
};

export default config;
