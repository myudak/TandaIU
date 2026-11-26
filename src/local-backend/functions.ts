/**
 * Implementasi lokal `firebase/functions`.
 *
 * Cloud Functions di repo ini hanya mengirim push notification (trigger
 * Firestore), jadi pada mode client-only tidak ada fungsi yang dijalankan.
 */
export type Functions = { region: string };

export function getFunctions(_app?: unknown, region = 'us-central1'): Functions {
  return { region };
}

export function connectFunctionsEmulator(): void {}

export function httpsCallable(_functions: Functions, name: string) {
  return async (): Promise<never> => {
    const error = new Error(`Cloud Function "${name}" tidak tersedia pada mode client-only.`);
    (error as Error & { code: string }).code = 'functions/unavailable';
    throw error;
  };
}
