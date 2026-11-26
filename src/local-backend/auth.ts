/**
 * Implementasi lokal subset API `firebase/auth`.
 *
 * Akun disimpan di localStorage (bersama seluruh tab), sedangkan sesi login
 * disimpan per-tab di sessionStorage. Dengan begitu satu tab dapat login
 * sebagai Asprak dan tab lain sebagai Praktikan untuk mencoba alur realtime.
 */
import {
  AUTH_SESSION_KEY,
  getAuthUsers,
  readTabJson,
  saveAuthUsers,
  subscribeToAuthUsers,
  writeTabJson,
  type AuthUserRecord,
} from './store';

export class AuthError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? `Firebase: Error (${code}).`);
    this.name = 'FirebaseError';
  }
}

export type UserInfo = {
  providerId: string;
  uid: string;
  email: string | null;
  displayName: string | null;
  phoneNumber: null;
  photoURL: null;
};

export type IdTokenResult = {
  token: string;
  claims: Record<string, unknown>;
  authTime: string;
  issuedAtTime: string;
  expirationTime: string;
  signInProvider: string;
  signInSecondFactor: null;
};

export class User {
  readonly emailVerified = true;
  readonly isAnonymous = false;
  readonly phoneNumber = null;
  readonly photoURL = null;
  readonly tenantId = null;
  readonly providerId = 'firebase';
  readonly metadata: { creationTime: string; lastSignInTime: string };

  constructor(private readonly record: AuthUserRecord) {
    this.metadata = { creationTime: record.createdAt, lastSignInTime: new Date().toISOString() };
  }

  get uid(): string {
    return this.record.uid;
  }
  get email(): string {
    return this.record.email;
  }
  get displayName(): string | null {
    return this.record.displayName;
  }
  get providerData(): UserInfo[] {
    return [{
      providerId: this.record.providerId,
      uid: this.record.email,
      email: this.record.email,
      displayName: this.record.displayName,
      phoneNumber: null,
      photoURL: null,
    }];
  }
  get refreshToken(): string {
    return `local-refresh-${this.record.uid}`;
  }
  async getIdToken(): Promise<string> {
    return `local-token-${this.record.uid}`;
  }
  async getIdTokenResult(): Promise<IdTokenResult> {
    const record = getAuthUsers().find((item) => item.uid === this.record.uid) ?? this.record;
    const now = new Date();
    return {
      token: `local-token-${record.uid}`,
      claims: { ...record.claims, user_id: record.uid, sub: record.uid, email: record.email },
      authTime: now.toISOString(),
      issuedAtTime: now.toISOString(),
      expirationTime: new Date(now.getTime() + 3_600_000).toISOString(),
      signInProvider: record.providerId,
      signInSecondFactor: null,
    };
  }
  async reload(): Promise<void> {}
  async delete(): Promise<void> {
    await deleteUser(this);
  }
  toJSON(): object {
    return { uid: this.uid, email: this.email, displayName: this.displayName };
  }
}

type AuthListener = { next: (user: User | null) => void };

export type Auth = {
  readonly app: unknown;
  readonly name: string;
  readonly config: Record<string, unknown>;
  currentUser: User | null;
  languageCode: string | null;
  settings: { appVerificationDisabledForTesting: boolean };
  useDeviceLanguage(): void;
  signOut(): Promise<void>;
  onAuthStateChanged(next: (user: User | null) => void): () => void;
  authStateReady(): Promise<void>;
};

const listeners = new Set<AuthListener>();

function restoreSession(): User | null {
  const session = readTabJson<{ uid: string }>(AUTH_SESSION_KEY);
  if (!session) return null;
  const record = getAuthUsers().find((item) => item.uid === session.uid);
  return record ? new User(record) : null;
}

const authInstance: Auth = {
  app: null,
  name: '[DEFAULT]',
  config: { mode: 'local' },
  currentUser: restoreSession(),
  languageCode: 'id',
  settings: { appVerificationDisabledForTesting: true },
  useDeviceLanguage() {},
  signOut: () => signOut(authInstance),
  onAuthStateChanged: (next) => onAuthStateChanged(authInstance, next),
  authStateReady: async () => {},
};

function setCurrentUser(user: User | null): void {
  authInstance.currentUser = user;
  writeTabJson(AUTH_SESSION_KEY, user ? { uid: user.uid } : null);
  for (const listener of [...listeners]) {
    try {
      listener.next(user);
    } catch (error) {
      console.error('[local-backend] auth listener error', error);
    }
  }
}

// Jika akun dihapus/di-reset dari tab lain, keluarkan sesi tab ini.
subscribeToAuthUsers(() => {
  const current = authInstance.currentUser;
  if (current && !getAuthUsers().some((item) => item.uid === current.uid)) setCurrentUser(null);
});

export function getAuth(app?: unknown): Auth {
  if (app && !(authInstance as { app: unknown }).app) (authInstance as { app: unknown }).app = app;
  return authInstance;
}

export function initializeAuth(app?: unknown): Auth {
  return getAuth(app);
}

export function connectAuthEmulator(): void {}

export type Persistence = { type: 'LOCAL' | 'SESSION' | 'NONE' };
export const browserLocalPersistence: Persistence = { type: 'LOCAL' };
export const browserSessionPersistence: Persistence = { type: 'SESSION' };
export const inMemoryPersistence: Persistence = { type: 'NONE' };
export const indexedDBLocalPersistence: Persistence = { type: 'LOCAL' };
export function getReactNativePersistence(): Persistence {
  return { type: 'LOCAL' };
}
export async function setPersistence(): Promise<void> {}

export function onAuthStateChanged(
  _auth: Auth,
  nextOrObserver: ((user: User | null) => void) | { next?: (user: User | null) => void },
  _error?: (error: Error) => void,
): () => void {
  const next = typeof nextOrObserver === 'function'
    ? nextOrObserver
    : (user: User | null) => nextOrObserver.next?.(user);
  const listener: AuthListener = { next };
  listeners.add(listener);
  let fired = false;
  setTimeout(() => {
    if (!fired && listeners.has(listener)) {
      fired = true;
      next(authInstance.currentUser);
    }
  }, 0);
  return () => {
    listeners.delete(listener);
  };
}

export const onIdTokenChanged = onAuthStateChanged;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tick = (ms = 150) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type UserCredential = { user: User; providerId: string | null; operationType: 'signIn' | 'link' };

export async function signInWithEmailAndPassword(
  _auth: Auth,
  email: string,
  password: string,
): Promise<UserCredential> {
  await tick();
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) throw new AuthError('auth/invalid-email');
  const record = getAuthUsers().find((item) => item.email.toLowerCase() === normalized);
  if (!record || record.password !== password) throw new AuthError('auth/invalid-credential');
  const user = new User(record);
  setCurrentUser(user);
  return { user, providerId: null, operationType: 'signIn' };
}

function generateUid(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let uid = 'local-';
  for (let i = 0; i < 22; i += 1) uid += chars[Math.floor(Math.random() * chars.length)];
  return uid;
}

export async function createUserWithEmailAndPassword(
  _auth: Auth,
  email: string,
  password: string,
): Promise<UserCredential> {
  await tick();
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) throw new AuthError('auth/invalid-email');
  if (password.length < 6) throw new AuthError('auth/weak-password');
  if (getAuthUsers().some((item) => item.email.toLowerCase() === normalized)) {
    throw new AuthError('auth/email-already-in-use');
  }
  const record: AuthUserRecord = {
    uid: generateUid(),
    email: email.trim(),
    password,
    displayName: null,
    claims: {},
    providerId: 'password',
    createdAt: new Date().toISOString(),
  };
  saveAuthUsers([...getAuthUsers(), record]);
  const user = new User(record);
  setCurrentUser(user);
  return { user, providerId: null, operationType: 'signIn' };
}

export async function signOut(_auth?: Auth): Promise<void> {
  await tick(50);
  setCurrentUser(null);
}

export async function deleteUser(user: User): Promise<void> {
  saveAuthUsers(getAuthUsers().filter((item) => item.uid !== user.uid));
  if (authInstance.currentUser?.uid === user.uid) setCurrentUser(null);
}

export async function getIdTokenResult(user: User): Promise<IdTokenResult> {
  return user.getIdTokenResult();
}

export async function getIdToken(user: User): Promise<string> {
  return user.getIdToken();
}

export async function sendPasswordResetEmail(_auth: Auth, email: string): Promise<void> {
  await tick();
  if (!EMAIL_PATTERN.test(email.trim())) throw new AuthError('auth/invalid-email');
  // Mode lokal: tidak ada email yang dikirim.
}

export async function updateProfile(
  user: User,
  profile: { displayName?: string | null },
): Promise<void> {
  saveAuthUsers(getAuthUsers().map((item) => (
    item.uid === user.uid && profile.displayName !== undefined
      ? { ...item, displayName: profile.displayName }
      : item
  )));
}

export class GoogleAuthProvider {
  static readonly PROVIDER_ID = 'google.com';
  readonly providerId = 'google.com';
  static credential(idToken?: string | null): { providerId: string; idToken?: string | null } {
    return { providerId: 'google.com', idToken };
  }
  addScope(): this {
    return this;
  }
  setCustomParameters(): this {
    return this;
  }
}

export async function signInWithPopup(): Promise<UserCredential> {
  await tick();
  throw new AuthError(
    'auth/operation-not-allowed',
    'Google Sign-In tidak tersedia pada mode demo client-only.',
  );
}

export const signInWithRedirect = signInWithPopup;
export const signInWithCredential = signInWithPopup;

export async function getRedirectResult(): Promise<null> {
  return null;
}

export type { AuthUserRecord as LocalAuthUserRecord };
export const __localAuth: any = { setCurrentUser };
