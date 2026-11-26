import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  initializeAuth,
  type Persistence,
} from 'firebase/auth';
import * as FirebaseAuth from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { Platform } from 'react-native';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { isLocalBackend } from './backendMode';

// Firebase's React Native runtime exports this API, but its shared types omit it.
const getReactNativePersistence = (
  FirebaseAuth as typeof FirebaseAuth & {
    getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
  }
).getReactNativePersistence;

// Environment variables exported by Expo (EXPO_PUBLIC_*)
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

// Mode client-only tidak memakai emulator maupun project Firebase sungguhan.
const emulatorFlag = isLocalBackend ? undefined : process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR;
const productionFirebaseProjectId = 'presensi-praktikum-80d68';
if (emulatorFlag && emulatorFlag !== 'true' && emulatorFlag !== 'false') {
  throw new Error('EXPO_PUBLIC_USE_FIREBASE_EMULATOR harus bernilai true atau false.');
}

if (emulatorFlag === 'false' && firebaseConfig.projectId !== productionFirebaseProjectId) {
  throw new Error(
    `Firebase Emulator nonaktif, tetapi EXPO_PUBLIC_FIREBASE_PROJECT_ID harus ${productionFirebaseProjectId}.`,
  );
}

if (!__DEV__ && !isLocalBackend) {
  if (emulatorFlag === 'true') {
    throw new Error('Firebase Emulator tidak boleh digunakan pada production build.');
  }
  if (firebaseConfig.projectId !== productionFirebaseProjectId) {
    throw new Error('Production build harus menggunakan Firebase project kelompok TandaIU.');
  }
  if (!firebaseConfig.apiKey || !firebaseConfig.appId) {
    throw new Error(
      'Production membutuhkan EXPO_PUBLIC_FIREBASE_API_KEY, EXPO_PUBLIC_FIREBASE_APP_ID, dan EXPO_PUBLIC_FIREBASE_PROJECT_ID.',
    );
  }
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth =
  Platform.OS === 'web'
    ? getAuth(app)
    : initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage),
      });
export const db = getFirestore(app);
export const functions = getFunctions(app, 'us-central1');

if (emulatorFlag === 'true') {
  if (!__DEV__) {
    throw new Error('Firebase Emulator hanya boleh diaktifkan pada development build.');
  }
  if (firebaseConfig.projectId !== 'demo-tandaiu-rules') {
    throw new Error('Firebase Emulator hanya diizinkan untuk project demo-tandaiu-rules.');
  }
  const emulatorHost = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST?.trim();
  if (!emulatorHost || /:\/\/|\s/.test(emulatorHost)) {
    throw new Error('Isi EXPO_PUBLIC_FIREBASE_EMULATOR_HOST dengan IP LAN laptop tanpa protokol.');
  }

  type EmulatorConnectionState = { authHost?: string; firestoreHost?: string; functionsHost?: string };
  type FirebaseGlobal = typeof globalThis & {
    __tandaiuFirebaseEmulatorConnections?: Map<string, EmulatorConnectionState>;
  };
  const firebaseGlobal = globalThis as FirebaseGlobal;
  const connections = firebaseGlobal.__tandaiuFirebaseEmulatorConnections
    ?? (firebaseGlobal.__tandaiuFirebaseEmulatorConnections = new Map());
  const state = connections.get(app.name) ?? {};

  if (state.authHost && state.authHost !== emulatorHost) {
    throw new Error('Auth Emulator sudah tersambung ke host lain. Restart Expo sebelum mengganti IP.');
  }
  if (!state.authHost) {
    connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
    state.authHost = emulatorHost;
  }

  if (state.firestoreHost && state.firestoreHost !== emulatorHost) {
    throw new Error('Firestore Emulator sudah tersambung ke host lain. Restart Expo sebelum mengganti IP.');
  }
  if (!state.firestoreHost) {
    connectFirestoreEmulator(db, emulatorHost, 8080);
    state.firestoreHost = emulatorHost;
  }
  if (state.functionsHost && state.functionsHost !== emulatorHost) {
    throw new Error('Functions Emulator sudah tersambung ke host lain. Restart Expo sebelum mengganti IP.');
  }
  if (!state.functionsHost) {
    connectFunctionsEmulator(functions, emulatorHost, 5001);
    state.functionsHost = emulatorHost;
  }

  connections.set(app.name, state);
  if (__DEV__) {
    console.info(`[firebase] Emulator aktif: project=${firebaseConfig.projectId}, host=${emulatorHost}`);
  }
}
