/** Implementasi lokal `firebase/app`: cukup satu app default tanpa koneksi jaringan. */
export type FirebaseApp = {
  name: string;
  options: Record<string, unknown>;
  automaticDataCollectionEnabled: boolean;
};

const apps: FirebaseApp[] = [];

export function initializeApp(options: Record<string, unknown> = {}, name = '[DEFAULT]'): FirebaseApp {
  const existing = apps.find((app) => app.name === name);
  if (existing) return existing;
  const app: FirebaseApp = { name, options: { ...options, mode: 'local' }, automaticDataCollectionEnabled: false };
  apps.push(app);
  return app;
}

export function getApps(): FirebaseApp[] {
  return [...apps];
}

export function getApp(name = '[DEFAULT]'): FirebaseApp {
  return apps.find((app) => app.name === name) ?? initializeApp({}, name);
}

export async function deleteApp(app: FirebaseApp): Promise<void> {
  const index = apps.indexOf(app);
  if (index >= 0) apps.splice(index, 1);
}

export function setLogLevel(): void {}
export function registerVersion(): void {}
export const SDK_VERSION = 'local';
