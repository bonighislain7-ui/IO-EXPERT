# Guide de distribution : Android (.apk / .aab) et Windows (.exe)

IO EXPERT est livré avec une **PWA immédiatement installable** ainsi que les configurations natives prêtes à compiler pour **Android** et **Windows**.  
Aucun fichier binaire `.apk` ou `.exe` pré-compilé n'est inclus par défaut : la compilation et la signature doivent être exécutées sur votre machine de développement ou votre pipeline CI/CD avec vos propres clés.

---

## 1. Option immédiate : Installer comme PWA

- **Android (Chrome / Edge)** : ouvrir l'application déployée en HTTPS puis appuyer sur **Installer l’application**.
- **iPhone / iPad (Safari)** : appuyer sur **Partager** → **Sur l’écran d’accueil**.
- **Windows / macOS (Chrome / Edge)** : cliquer sur l'icône d'installation dans la barre d'adresse.

---

## 2. Générer un fichier Android `.apk` (ou `.aab` Play Store)

### Méthode recommandée : Capacitor

Le fichier `capacitor.config.ts` est déjà prêt à la racine du projet (`appId: ci.ioexpert.app`).

**Prérequis** : Node.js 20+, Android Studio + Android SDK, JDK 17+.

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap sync android
```

#### Compiler un APK de test (debug)
```bash
cd android
./gradlew assembleDebug
# Sortie : android/app/build/outputs/apk/debug/app-debug.apk
```

#### Compiler un APK / AAB de production signé
1. Créer un keystore (conserver hors Git) :
   ```bash
   keytool -genkey -v -keystore io-expert-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias ioexpert
   ```
2. Dans Android Studio : **Build → Generate Signed Bundle / APK**, sélectionner `io-expert-release.jks` et choisir **APK** (distribution directe) ou **AAB** (Google Play Store).

### Alternative légère : TWA avec Bubblewrap
Si l'application est déjà hébergée en HTTPS (ex. `https://app.ioexpert.ci`), vous pouvez aussi générer un APK léger basé directement sur le `manifest.webmanifest` :
```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=https://app.ioexpert.ci/manifest.webmanifest
bubblewrap build
```

---

## 3. Générer un installateur Windows `.exe` (NSIS)

Les fichiers `electron/main.cjs`, `electron/preload.cjs` et `electron-builder.yml` sont déjà présents dans le projet.

**Mesures de sécurité intégrées** :
- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- Ouverture des liens externes HTTPS dans le navigateur système uniquement.

**Installation et compilation** :
```bash
npm install -D electron electron-builder
npm run build
npx electron-builder --win nsis --config electron-builder.yml
```

Sortie générée :
- `release/IO-EXPERT-Setup-<version>.exe` (installateur français `fr_FR`, raccourcis Bureau et Menu Démarrer, choix du dossier d'installation).

> **Important (base locale vs chemins relatifs)** : avant d'exécuter `electron-builder` pour un usage 100 % hors ligne via `file://`, définissez `base: './'` dans `vite.config.ts` ou démarrez le serveur local sécurisé. Pour un mode multi-appareils synchronisé avec Supabase, vous pouvez également charger votre URL HTTPS de production dans `electron/main.cjs`.

> **Signature Windows (recommandée en production)** : signez l'installateur `.exe` avec un certificat Authenticode (EV ou OV) via les variables `WIN_CSC_LINK` et `WIN_CSC_KEY_PASSWORD` afin d'éviter l'avertissement Windows SmartScreen.

---

## 4. Pipeline de build recommandé (résumé)

| Plateforme | Outil | Commande clé | Fichier produit |
| :--- | :--- | :--- | :--- |
| Web / Mobile immédiat | `vite-plugin-pwa` | `npm run build` | PWA installable + Service Worker |
| Android direct | Capacitor | `./gradlew assembleRelease` | `app-release.apk` |
| Google Play Store | Capacitor | `./gradlew bundleRelease` | `app-release.aab` |
| Windows Desktop | Electron Builder | `npx electron-builder --win nsis` | `IO-EXPERT-Setup.exe` |
