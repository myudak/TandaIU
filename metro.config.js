// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Mode client-only (default): semua import `firebase/*` diarahkan ke
 * `src/local-backend`, yang menyimpan data di localStorage browser.
 * Set `EXPO_PUBLIC_BACKEND=firebase` untuk kembali memakai Firebase asli.
 */
const useLocalBackend = process.env.EXPO_PUBLIC_BACKEND !== 'firebase';
const localBackendDir = path.resolve(__dirname, 'src/local-backend');
const LOCAL_MODULES = {
  'firebase/app': path.join(localBackendDir, 'app.ts'),
  'firebase/auth': path.join(localBackendDir, 'auth.ts'),
  'firebase/firestore': path.join(localBackendDir, 'firestore.ts'),
  'firebase/functions': path.join(localBackendDir, 'functions.ts'),
};

if (useLocalBackend) {
  const upstreamResolveRequest = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const localModule = LOCAL_MODULES[moduleName];
    if (localModule) {
      return { type: 'sourceFile', filePath: localModule };
    }
    return upstreamResolveRequest
      ? upstreamResolveRequest(context, moduleName, platform)
      : context.resolveRequest(context, moduleName, platform);
  };
}

module.exports = config;
