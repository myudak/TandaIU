/**
 * `local` (default): aplikasi berjalan sepenuhnya di browser. Import
 * `firebase/*` diarahkan Metro ke `src/local-backend` (lihat metro.config.js).
 * `firebase`: memakai Firebase asli (butuh variabel EXPO_PUBLIC_FIREBASE_*).
 */
export const isLocalBackend =
  process.env.EXPO_PUBLIC_BACKEND !== 'firebase'
  // Unit test Jest tetap memakai jalur aslinya (tanpa alias Metro).
  && process.env.NODE_ENV !== 'test';
