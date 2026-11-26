/**
 * Penyimpanan lokal untuk mode "client-only".
 *
 * Seluruh dokumen Firestore disimpan sebagai satu objek JSON di localStorage
 * (web) atau memori (native/test). Perubahan disiarkan ke semua listener dan
 * juga ke tab lain lewat event `storage`, sehingga dua tab (mis. Asprak dan
 * Praktikan) tetap sinkron secara realtime seperti Firestore.
 */
import { buildSeedDatabase, type SeedDatabase } from './seed';

export const DB_STORAGE_KEY = 'tandaiu-local-db-v1';
export const AUTH_USERS_KEY = 'tandaiu-local-auth-users-v1';
export const AUTH_SESSION_KEY = 'tandaiu-local-auth-session-v1';
export const DEMO_LOCATION_KEY = 'tandaiu-demo-simulate-location';

export type StoredValue =
  | null
  | boolean
  | number
  | string
  | StoredValue[]
  | { [key: string]: StoredValue };

/** path dokumen (mis. `sessions/abc`) -> data dokumen yang sudah diserialisasi. */
export type DocumentTable = Record<string, Record<string, StoredValue>>;

export type AuthUserRecord = {
  uid: string;
  email: string;
  password: string;
  displayName: string | null;
  claims: Record<string, unknown>;
  providerId: 'password' | 'google.com';
  createdAt: string;
};

type Storage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

const memory = new Map<string, string>();
const memoryStorage: Storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => void memory.set(key, value),
  removeItem: (key) => void memory.delete(key),
};

function resolveStorage(kind: 'local' | 'session'): Storage {
  try {
    const candidate = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
    if (candidate) {
      const probe = '__tandaiu_probe__';
      candidate.setItem(probe, '1');
      candidate.removeItem(probe);
      return candidate;
    }
  } catch {
    // Mode privat / storage diblokir: gunakan memori.
  }
  return memoryStorage;
}

export const persistentStorage = resolveStorage('local');
/** Sesi login disimpan per-tab agar tiap tab dapat memakai akun berbeda. */
export const tabStorage = resolveStorage('session');

function readJson<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: Storage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Kuota penuh: data tetap ada di memori selama tab terbuka.
  }
}

let documents: DocumentTable;
let authUsers: AuthUserRecord[];

function applySeed(seed: SeedDatabase): void {
  documents = seed.documents;
  authUsers = seed.authUsers;
  writeJson(persistentStorage, DB_STORAGE_KEY, documents);
  writeJson(persistentStorage, AUTH_USERS_KEY, authUsers);
}

function load(): void {
  const storedDocuments = readJson<DocumentTable>(persistentStorage, DB_STORAGE_KEY);
  const storedUsers = readJson<AuthUserRecord[]>(persistentStorage, AUTH_USERS_KEY);
  if (storedDocuments && storedUsers) {
    documents = storedDocuments;
    authUsers = storedUsers;
    return;
  }
  applySeed(buildSeedDatabase(Date.now()));
}

load();

type ChangeListener = () => void;
const documentListeners = new Set<ChangeListener>();
const authUserListeners = new Set<ChangeListener>();

export function subscribeToDocuments(listener: ChangeListener): () => void {
  documentListeners.add(listener);
  return () => documentListeners.delete(listener);
}

export function subscribeToAuthUsers(listener: ChangeListener): () => void {
  authUserListeners.add(listener);
  return () => authUserListeners.delete(listener);
}

function notify(listeners: Set<ChangeListener>): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (error) {
      console.error('[local-backend] listener error', error);
    }
  }
}

export function getDocumentTable(): Readonly<DocumentTable> {
  return documents;
}

export function commitDocuments(
  writes: { path: string; data: Record<string, StoredValue> | null }[],
): void {
  if (writes.length === 0) return;
  const next: DocumentTable = { ...documents };
  for (const write of writes) {
    if (write.data === null) delete next[write.path];
    else next[write.path] = write.data;
  }
  documents = next;
  writeJson(persistentStorage, DB_STORAGE_KEY, documents);
  notify(documentListeners);
}

export function getAuthUsers(): readonly AuthUserRecord[] {
  return authUsers;
}

export function saveAuthUsers(next: AuthUserRecord[]): void {
  authUsers = next;
  writeJson(persistentStorage, AUTH_USERS_KEY, authUsers);
  notify(authUserListeners);
}

/** Kembalikan seluruh data demo ke kondisi awal (dipakai panel demo). */
export function resetLocalDatabase(): void {
  applySeed(buildSeedDatabase(Date.now()));
  notify(documentListeners);
  notify(authUserListeners);
}

// Sinkronisasi antar-tab.
if (typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('storage', (event: StorageEvent) => {
    if (event.key === DB_STORAGE_KEY) {
      const next = readJson<DocumentTable>(persistentStorage, DB_STORAGE_KEY);
      if (next) {
        documents = next;
        notify(documentListeners);
      }
    } else if (event.key === AUTH_USERS_KEY) {
      const next = readJson<AuthUserRecord[]>(persistentStorage, AUTH_USERS_KEY);
      if (next) {
        authUsers = next;
        notify(authUserListeners);
      }
    }
  });
}

export function readTabJson<T>(key: string): T | null {
  return readJson<T>(tabStorage, key);
}

export function writeTabJson(key: string, value: unknown): void {
  if (value === null) {
    try {
      tabStorage.removeItem(key);
    } catch {
      // ignore
    }
    return;
  }
  writeJson(tabStorage, key, value);
}

export function readFlag(key: string, fallback = false): boolean {
  try {
    const value = persistentStorage.getItem(key);
    return value === null ? fallback : value === '1';
  } catch {
    return fallback;
  }
}

export function writeFlag(key: string, value: boolean): void {
  try {
    persistentStorage.setItem(key, value ? '1' : '0');
  } catch {
    // ignore
  }
}
