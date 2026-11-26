/**
 * Implementasi lokal subset API `firebase/firestore` (modular v9+).
 *
 * Metro mengarahkan import `firebase/firestore` ke berkas ini (lihat
 * `metro.config.js`), sehingga seluruh service dan hook aplikasi tetap
 * memakai kode aslinya tetapi data dibaca/ditulis ke localStorage.
 */
import {
  commitDocuments,
  getDocumentTable,
  subscribeToDocuments,
  type StoredValue,
} from './store';
import { isSerializedTimestamp, Timestamp } from './timestamp';

export { Timestamp };

type DocumentData = Record<string, any>;

export class FirestoreError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'FirebaseError';
  }
}

// ---------------------------------------------------------------------------
// Instance

export type Firestore = { type: 'firestore'; app: unknown; toJSON(): object };

const defaultFirestore: Firestore = {
  type: 'firestore',
  app: null,
  toJSON: () => ({ type: 'firestore', mode: 'local' }),
};

export function getFirestore(app?: unknown): Firestore {
  if (app && !defaultFirestore.app) defaultFirestore.app = app;
  return defaultFirestore;
}

export function initializeFirestore(app?: unknown): Firestore {
  return getFirestore(app);
}

export function connectFirestoreEmulator(): void {
  // Tidak ada server: emulator tidak diperlukan.
}

export async function enableIndexedDbPersistence(): Promise<void> {}
export async function enableNetwork(): Promise<void> {}
export async function disableNetwork(): Promise<void> {}
export async function terminate(): Promise<void> {}
export async function clearIndexedDbPersistence(): Promise<void> {}
export async function waitForPendingWrites(): Promise<void> {}

// ---------------------------------------------------------------------------
// Sentinels

const SENTINEL = Symbol('tandaiu.fieldValue');

type FieldValueSentinel =
  | { [SENTINEL]: 'serverTimestamp' }
  | { [SENTINEL]: 'delete' }
  | { [SENTINEL]: 'arrayUnion'; elements: unknown[] }
  | { [SENTINEL]: 'arrayRemove'; elements: unknown[] }
  | { [SENTINEL]: 'increment'; operand: number };

function isSentinel(value: unknown): value is FieldValueSentinel {
  return typeof value === 'object' && value !== null && SENTINEL in value;
}

export const serverTimestamp = (): any => ({ [SENTINEL]: 'serverTimestamp' });
export const deleteField = (): any => ({ [SENTINEL]: 'delete' });
export const arrayUnion = (...elements: unknown[]): any => ({ [SENTINEL]: 'arrayUnion', elements });
export const arrayRemove = (...elements: unknown[]): any => ({ [SENTINEL]: 'arrayRemove', elements });
export const increment = (operand: number): any => ({ [SENTINEL]: 'increment', operand });

const DOCUMENT_ID = '__name__';

export class FieldPath {
  readonly segments: string[];
  constructor(...segments: string[]) {
    this.segments = segments;
  }
  toString(): string {
    return this.segments.join('.');
  }
  isEqual(other: FieldPath): boolean {
    return other instanceof FieldPath && other.toString() === this.toString();
  }
}

export function documentId(): FieldPath {
  return new FieldPath(DOCUMENT_ID);
}

// ---------------------------------------------------------------------------
// Serialization (app value <-> stored JSON)

function serialize(value: unknown, now: number): StoredValue | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (value instanceof Timestamp) return { __ts: [value.seconds, value.nanoseconds] };
  if (value instanceof Date) {
    const ts = Timestamp.fromDate(value);
    return { __ts: [ts.seconds, ts.nanoseconds] };
  }
  if (isSentinel(value)) {
    if (value[SENTINEL] === 'serverTimestamp') {
      const ts = Timestamp.fromMillis(now);
      return { __ts: [ts.seconds, ts.nanoseconds] };
    }
    throw new FirestoreError(
      'invalid-argument',
      `FieldValue ${String(value[SENTINEL])} hanya dapat dipakai pada update/merge.`,
    );
  }
  if (value instanceof DocumentReference) return { __ref: value.path };
  if (Array.isArray(value)) {
    return value.map((item) => serialize(item, now) ?? null);
  }
  if (typeof value === 'object') {
    const out: Record<string, StoredValue> = {};
    for (const [key, item] of Object.entries(value as object)) {
      const serialized = serialize(item, now);
      if (serialized !== undefined) out[key] = serialized;
    }
    return out;
  }
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  throw new FirestoreError('invalid-argument', `Nilai tidak didukung: ${String(value)}`);
}

function deserialize(value: StoredValue): any {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(deserialize);
  if (isSerializedTimestamp(value)) return new Timestamp(value.__ts[0], value.__ts[1]);
  if (typeof (value as { __ref?: unknown }).__ref === 'string' && Object.keys(value).length === 1) {
    return docFromPath(defaultFirestore, (value as { __ref: string }).__ref);
  }
  const out: Record<string, any> = {};
  for (const [key, item] of Object.entries(value)) out[key] = deserialize(item);
  return out;
}

function storedEquals(a: StoredValue | undefined, b: StoredValue | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---------------------------------------------------------------------------
// References

function normalizePath(segments: string[]): string[] {
  const parts = segments.flatMap((segment) => {
    if (typeof segment !== 'string') {
      throw new FirestoreError('invalid-argument', 'Path Firestore harus berupa string.');
    }
    return segment.split('/');
  });
  if (parts.some((part) => part === '')) {
    throw new FirestoreError(
      'invalid-argument',
      `Path Firestore tidak valid: "${segments.join('/')}".`,
    );
  }
  return parts;
}

const AUTO_ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function autoId(): string {
  let id = '';
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    const bytes = new Uint8Array(20);
    cryptoApi.getRandomValues(bytes);
    for (const byte of bytes) id += AUTO_ID_CHARS[byte % AUTO_ID_CHARS.length];
    return id;
  }
  for (let i = 0; i < 20; i += 1) {
    id += AUTO_ID_CHARS[Math.floor(Math.random() * AUTO_ID_CHARS.length)];
  }
  return id;
}

export class DocumentReference<T = DocumentData> {
  readonly type = 'document';
  constructor(
    public readonly firestore: Firestore,
    public readonly path: string,
  ) {}
  get id(): string {
    return this.path.split('/').pop() as string;
  }
  get parent(): CollectionReference<T> {
    return new CollectionReference<T>(this.firestore, this.path.split('/').slice(0, -1).join('/'));
  }
  withConverter(): DocumentReference<T> {
    return this;
  }
  toJSON(): object {
    return { type: 'document', path: this.path };
  }
}

type Constraint =
  | { kind: 'where'; field: string; op: WhereFilterOp; value: unknown }
  | { kind: 'orderBy'; field: string; direction: 'asc' | 'desc' }
  | { kind: 'limit'; count: number }
  | { kind: 'limitToLast'; count: number };

export type QueryConstraint = { readonly type: string; readonly _constraint: Constraint };

export class Query<T = DocumentData> {
  readonly type: 'query' | 'collection' = 'query';
  constructor(
    public readonly firestore: Firestore,
    public readonly collectionPath: string,
    public readonly constraints: readonly Constraint[] = [],
  ) {}
  withConverter(): Query<T> {
    return this;
  }
}

export class CollectionReference<T = DocumentData> extends Query<T> {
  override readonly type = 'collection';
  constructor(firestore: Firestore, path: string) {
    super(firestore, path, []);
  }
  get path(): string {
    return this.collectionPath;
  }
  get id(): string {
    return this.collectionPath.split('/').pop() as string;
  }
  get parent(): DocumentReference | null {
    const parts = this.collectionPath.split('/');
    return parts.length > 1 ? new DocumentReference(this.firestore, parts.slice(0, -1).join('/')) : null;
  }
  override withConverter(): CollectionReference<T> {
    return this;
  }
}

function docFromPath(firestore: Firestore, path: string): DocumentReference {
  return new DocumentReference(firestore, path);
}

function isFirestore(value: unknown): value is Firestore {
  return typeof value === 'object' && value !== null && (value as Firestore).type === 'firestore';
}

export function collection(
  parent: Firestore | DocumentReference | CollectionReference,
  path: string,
  ...pathSegments: string[]
): CollectionReference {
  const base = isFirestore(parent) ? [] : normalizePath([(parent as DocumentReference).path]);
  const parts = [...base, ...normalizePath([path, ...pathSegments])];
  if (parts.length % 2 !== 1) {
    throw new FirestoreError('invalid-argument', `Path koleksi tidak valid: ${parts.join('/')}`);
  }
  const firestore = isFirestore(parent) ? parent : parent.firestore;
  return new CollectionReference(firestore, parts.join('/'));
}

export function doc(
  parent: Firestore | CollectionReference | DocumentReference,
  path?: string,
  ...pathSegments: string[]
): DocumentReference {
  const firestore = isFirestore(parent) ? parent : parent.firestore;
  let parts: string[];
  if (isFirestore(parent)) {
    if (path === undefined) throw new FirestoreError('invalid-argument', 'Path dokumen wajib diisi.');
    parts = normalizePath([path, ...pathSegments]);
  } else {
    const base = normalizePath([
      parent instanceof CollectionReference ? parent.path : (parent as DocumentReference).path,
    ]);
    parts = [...base, ...(path === undefined ? [autoId()] : normalizePath([path, ...pathSegments]))];
  }
  if (parts.length % 2 !== 0) {
    throw new FirestoreError('invalid-argument', `Path dokumen tidak valid: ${parts.join('/')}`);
  }
  return new DocumentReference(firestore, parts.join('/'));
}

export function refEqual(a: unknown, b: unknown): boolean {
  return (a instanceof DocumentReference && b instanceof DocumentReference && a.path === b.path)
    || (a instanceof CollectionReference && b instanceof CollectionReference && a.path === b.path);
}

// ---------------------------------------------------------------------------
// Query constraints

export type WhereFilterOp =
  | '<' | '<=' | '==' | '!=' | '>=' | '>'
  | 'array-contains' | 'in' | 'array-contains-any' | 'not-in';

function fieldName(field: string | FieldPath): string {
  return field instanceof FieldPath ? field.toString() : field;
}

export function where(field: string | FieldPath, op: WhereFilterOp, value: unknown): QueryConstraint {
  return { type: 'where', _constraint: { kind: 'where', field: fieldName(field), op, value } };
}

export function orderBy(field: string | FieldPath, direction: 'asc' | 'desc' = 'asc'): QueryConstraint {
  return { type: 'orderBy', _constraint: { kind: 'orderBy', field: fieldName(field), direction } };
}

export function limit(count: number): QueryConstraint {
  return { type: 'limit', _constraint: { kind: 'limit', count } };
}

export function limitToLast(count: number): QueryConstraint {
  return { type: 'limitToLast', _constraint: { kind: 'limitToLast', count } };
}

export function query<T>(base: Query<T>, ...constraints: (QueryConstraint | undefined | null)[]): Query<T> {
  const added = constraints
    .filter((item): item is QueryConstraint => Boolean(item))
    .map((item) => item._constraint);
  return new Query<T>(base.firestore, base.collectionPath, [...base.constraints, ...added]);
}

// ---------------------------------------------------------------------------
// Snapshots

export type SnapshotMetadata = { hasPendingWrites: boolean; fromCache: boolean; isEqual(): boolean };
const METADATA: SnapshotMetadata = { hasPendingWrites: false, fromCache: false, isEqual: () => true };

function readField(data: DocumentData | undefined, field: string): any {
  if (!data) return undefined;
  return field.split('.').reduce<any>(
    (value, key) => (value !== null && typeof value === 'object' ? value[key] : undefined),
    data,
  );
}

export class DocumentSnapshot<T = DocumentData> {
  readonly metadata = METADATA;
  constructor(
    public readonly ref: DocumentReference<T>,
    private readonly stored: Record<string, StoredValue> | undefined,
  ) {}
  get id(): string {
    return this.ref.id;
  }
  exists(): boolean {
    return this.stored !== undefined;
  }
  data(): T | undefined {
    return this.stored === undefined ? undefined : (deserialize(this.stored) as T);
  }
  get(field: string | FieldPath): any {
    return readField(this.data() as DocumentData | undefined, fieldName(field));
  }
}

export class QueryDocumentSnapshot<T = DocumentData> extends DocumentSnapshot<T> {
  override data(): T {
    return super.data() as T;
  }
}

export type DocumentChange<T = DocumentData> = {
  type: 'added' | 'modified' | 'removed';
  doc: QueryDocumentSnapshot<T>;
  oldIndex: number;
  newIndex: number;
};

export class QuerySnapshot<T = DocumentData> {
  readonly metadata = METADATA;
  constructor(
    public readonly query: Query<T>,
    public readonly docs: QueryDocumentSnapshot<T>[],
    private readonly changes: DocumentChange<T>[],
  ) {}
  get size(): number {
    return this.docs.length;
  }
  get empty(): boolean {
    return this.docs.length === 0;
  }
  forEach(callback: (doc: QueryDocumentSnapshot<T>) => void, thisArg?: unknown): void {
    this.docs.forEach((item) => callback.call(thisArg, item));
  }
  docChanges(): DocumentChange<T>[] {
    return this.changes;
  }
}

// ---------------------------------------------------------------------------
// Query evaluation

function comparable(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (value instanceof DocumentReference) return value.path;
  return value;
}

function typeRank(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'boolean') return 1;
  if (typeof value === 'number') return 2;
  if (value instanceof Timestamp || value instanceof Date) return 3;
  if (typeof value === 'string') return 4;
  if (value instanceof DocumentReference) return 5;
  if (Array.isArray(value)) return 7;
  return 8;
}

function compareValues(a: unknown, b: unknown): number {
  const rankA = typeRank(a);
  const rankB = typeRank(b);
  if (rankA !== rankB) return rankA - rankB;
  const left = comparable(a) as any;
  const right = comparable(b) as any;
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (typeof left === 'string' && typeof right === 'string') return left < right ? -1 : left > right ? 1 : 0;
  if (typeof left === 'boolean' && typeof right === 'boolean') return Number(left) - Number(right);
  const jsonA = JSON.stringify(left);
  const jsonB = JSON.stringify(right);
  return jsonA < jsonB ? -1 : jsonA > jsonB ? 1 : 0;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (typeRank(a) !== typeRank(b)) return false;
  if (a === undefined || b === undefined) return false;
  return JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));
}

function valueForField(id: string, path: string, data: DocumentData, field: string): unknown {
  if (field === DOCUMENT_ID) return path;
  return readField(data, field);
}

function normalizeIdOperand(field: string, value: unknown, collectionPath: string): unknown {
  if (field !== DOCUMENT_ID) return value;
  const asPath = (item: unknown) => {
    if (item instanceof DocumentReference) return item.path;
    if (typeof item === 'string') return item.includes('/') ? item : `${collectionPath}/${item}`;
    return item;
  };
  return Array.isArray(value) ? value.map(asPath) : asPath(value);
}

function matches(
  constraint: Extract<Constraint, { kind: 'where' }>,
  id: string,
  path: string,
  data: DocumentData,
  collectionPath: string,
): boolean {
  const actual = valueForField(id, path, data, constraint.field);
  const expected = normalizeIdOperand(constraint.field, constraint.value, collectionPath);
  switch (constraint.op) {
    case '==':
      return valuesEqual(actual, expected);
    case '!=':
      return actual !== undefined && !valuesEqual(actual, expected);
    case '<':
      return actual !== undefined && typeRank(actual) === typeRank(expected) && compareValues(actual, expected) < 0;
    case '<=':
      return actual !== undefined && typeRank(actual) === typeRank(expected) && compareValues(actual, expected) <= 0;
    case '>':
      return actual !== undefined && typeRank(actual) === typeRank(expected) && compareValues(actual, expected) > 0;
    case '>=':
      return actual !== undefined && typeRank(actual) === typeRank(expected) && compareValues(actual, expected) >= 0;
    case 'in':
      return Array.isArray(expected) && expected.some((item) => valuesEqual(actual, item));
    case 'not-in':
      return actual !== undefined && Array.isArray(expected) && !expected.some((item) => valuesEqual(actual, item));
    case 'array-contains':
      return Array.isArray(actual) && actual.some((item) => valuesEqual(item, expected));
    case 'array-contains-any':
      return Array.isArray(actual) && Array.isArray(expected)
        && actual.some((item) => expected.some((wanted) => valuesEqual(item, wanted)));
    default:
      throw new FirestoreError('invalid-argument', `Operator tidak didukung: ${String(constraint.op)}`);
  }
}

function runQuery<T>(target: Query<T>): QueryDocumentSnapshot<T>[] {
  const table = getDocumentTable();
  const prefix = `${target.collectionPath}/`;
  const depth = target.collectionPath.split('/').length + 1;
  let rows: { path: string; id: string; stored: Record<string, StoredValue>; data: DocumentData }[] = [];

  for (const [path, stored] of Object.entries(table)) {
    if (!path.startsWith(prefix) || path.split('/').length !== depth) continue;
    rows.push({ path, id: path.slice(prefix.length), stored, data: deserialize(stored) });
  }

  for (const constraint of target.constraints) {
    if (constraint.kind === 'where') {
      rows = rows.filter((row) => matches(constraint, row.id, row.path, row.data, target.collectionPath));
    }
  }

  const orderings = target.constraints.filter(
    (item): item is Extract<Constraint, { kind: 'orderBy' }> => item.kind === 'orderBy',
  );
  for (const ordering of orderings) {
    if (ordering.field !== DOCUMENT_ID) {
      rows = rows.filter((row) => readField(row.data, ordering.field) !== undefined);
    }
  }
  rows.sort((a, b) => {
    for (const ordering of orderings) {
      const result = compareValues(
        valueForField(a.id, a.path, a.data, ordering.field),
        valueForField(b.id, b.path, b.data, ordering.field),
      );
      if (result !== 0) return ordering.direction === 'desc' ? -result : result;
    }
    return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
  });

  for (const constraint of target.constraints) {
    if (constraint.kind === 'limit') rows = rows.slice(0, constraint.count);
    if (constraint.kind === 'limitToLast') rows = rows.slice(-constraint.count);
  }

  return rows.map(
    (row) => new QueryDocumentSnapshot<T>(new DocumentReference<T>(target.firestore, row.path), row.stored),
  );
}

function snapshotDoc<T>(ref: DocumentReference<T>): DocumentSnapshot<T> {
  return new DocumentSnapshot<T>(ref, getDocumentTable()[ref.path]);
}

// ---------------------------------------------------------------------------
// Writes

type PendingWrite = { path: string; data: Record<string, StoredValue> | null };

function applyFieldValue(current: StoredValue | undefined, value: unknown, now: number): StoredValue | undefined | typeof DELETE {
  if (!isSentinel(value)) return serialize(value, now);
  switch (value[SENTINEL]) {
    case 'delete':
      return DELETE;
    case 'serverTimestamp':
      return serialize(value, now);
    case 'increment': {
      const base = typeof current === 'number' ? current : 0;
      return base + value.operand;
    }
    case 'arrayUnion': {
      const base = Array.isArray(current) ? [...current] : [];
      for (const element of value.elements) {
        const serialized = serialize(element, now) ?? null;
        if (!base.some((item) => storedEquals(item, serialized))) base.push(serialized);
      }
      return base;
    }
    case 'arrayRemove': {
      const base = Array.isArray(current) ? current : [];
      const removals = value.elements.map((element) => serialize(element, now) ?? null);
      return base.filter((item) => !removals.some((removal) => storedEquals(item, removal)));
    }
    default:
      return undefined;
  }
}

const DELETE = Symbol('delete');

function cloneStored<T extends StoredValue>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function setNested(
  target: Record<string, StoredValue>,
  segments: string[],
  value: unknown,
  now: number,
): void {
  let cursor: Record<string, StoredValue> = target;
  for (const segment of segments.slice(0, -1)) {
    const next = cursor[segment];
    if (next === null || typeof next !== 'object' || Array.isArray(next) || isSerializedTimestamp(next)) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as Record<string, StoredValue>;
  }
  const last = segments[segments.length - 1];
  const applied = applyFieldValue(cursor[last], value, now);
  if (applied === DELETE) delete cursor[last];
  else if (applied !== undefined) cursor[last] = applied;
}

function mergeInto(
  target: Record<string, StoredValue>,
  data: DocumentData,
  now: number,
): void {
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    const isPlainObject = typeof value === 'object'
      && value !== null
      && !Array.isArray(value)
      && !(value instanceof Timestamp)
      && !(value instanceof Date)
      && !(value instanceof DocumentReference)
      && !isSentinel(value);
    if (isPlainObject) {
      const existing = target[key];
      const child = existing !== null && typeof existing === 'object' && !Array.isArray(existing)
        && !isSerializedTimestamp(existing)
        ? (existing as Record<string, StoredValue>)
        : {};
      target[key] = child;
      mergeInto(child, value as DocumentData, now);
    } else {
      setNested(target, [key], value, now);
    }
  }
}

function stripSentinelsForSet(data: DocumentData, now: number): Record<string, StoredValue> {
  const out: Record<string, StoredValue> = {};
  mergeInto(out, data, now);
  return out;
}

type SetOptions = { merge?: boolean; mergeFields?: (string | FieldPath)[] };

function buildSet(
  ref: DocumentReference,
  data: DocumentData,
  options: SetOptions | undefined,
  readCurrent: (path: string) => Record<string, StoredValue> | undefined,
  now: number,
): PendingWrite {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new FirestoreError('invalid-argument', 'Data dokumen harus berupa objek.');
  }
  if (options?.merge || options?.mergeFields) {
    const current = cloneStored(readCurrent(ref.path) ?? {});
    if (options.mergeFields) {
      for (const field of options.mergeFields) {
        const name = fieldName(field);
        setNested(current, name.split('.'), readField(data, name), now);
      }
    } else {
      mergeInto(current, data, now);
    }
    return { path: ref.path, data: current };
  }
  return { path: ref.path, data: stripSentinelsForSet(data, now) };
}

function buildUpdate(
  ref: DocumentReference,
  args: unknown[],
  readCurrent: (path: string) => Record<string, StoredValue> | undefined,
  now: number,
): PendingWrite {
  const existing = readCurrent(ref.path);
  if (!existing) {
    throw new FirestoreError('not-found', `No document to update: ${ref.path}`);
  }
  const current = cloneStored(existing);
  const pairs: [string, unknown][] = [];
  if (typeof args[0] === 'string' || args[0] instanceof FieldPath) {
    for (let index = 0; index < args.length; index += 2) {
      pairs.push([fieldName(args[index] as string | FieldPath), args[index + 1]]);
    }
  } else {
    for (const [key, value] of Object.entries((args[0] ?? {}) as DocumentData)) pairs.push([key, value]);
  }
  for (const [field, value] of pairs) {
    if (value === undefined) continue;
    setNested(current, field.split('.'), value, now);
  }
  return { path: ref.path, data: current };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function getDoc<T>(ref: DocumentReference<T>): Promise<DocumentSnapshot<T>> {
  await tick();
  return snapshotDoc(ref);
}
export const getDocFromServer = getDoc;
export const getDocFromCache = getDoc;

export async function getDocs<T>(target: Query<T>): Promise<QuerySnapshot<T>> {
  await tick();
  const docs = runQuery(target);
  return new QuerySnapshot<T>(target, docs, docs.map((item, newIndex) => ({
    type: 'added', doc: item, oldIndex: -1, newIndex,
  })));
}
export const getDocsFromServer = getDocs;
export const getDocsFromCache = getDocs;

const readTable = (path: string) => getDocumentTable()[path];

export async function setDoc(ref: DocumentReference, data: DocumentData, options?: SetOptions): Promise<void> {
  const write = buildSet(ref, data, options, readTable, Date.now());
  await tick();
  commitDocuments([write]);
}

export async function updateDoc(ref: DocumentReference, ...args: unknown[]): Promise<void> {
  await tick();
  commitDocuments([buildUpdate(ref, args, readTable, Date.now())]);
}

export async function deleteDoc(ref: DocumentReference): Promise<void> {
  await tick();
  commitDocuments([{ path: ref.path, data: null }]);
}

export async function addDoc(reference: CollectionReference, data: DocumentData): Promise<DocumentReference> {
  const ref = doc(reference);
  await setDoc(ref, data);
  return ref;
}

// ---------------------------------------------------------------------------
// Transactions & batches

export class Transaction {
  private readonly writes = new Map<string, Record<string, StoredValue> | null>();
  constructor(private readonly now: number) {}

  private read = (path: string): Record<string, StoredValue> | undefined => {
    if (this.writes.has(path)) return this.writes.get(path) ?? undefined;
    return getDocumentTable()[path];
  };

  async get<T>(ref: DocumentReference<T>): Promise<DocumentSnapshot<T>> {
    if (!(ref instanceof DocumentReference)) {
      throw new FirestoreError('invalid-argument', 'Transaction.get hanya menerima DocumentReference.');
    }
    return new DocumentSnapshot<T>(ref, getDocumentTable()[ref.path]);
  }
  set(ref: DocumentReference, data: DocumentData, options?: SetOptions): this {
    const write = buildSet(ref, data, options, this.read, this.now);
    this.writes.set(write.path, write.data);
    return this;
  }
  update(ref: DocumentReference, ...args: unknown[]): this {
    const write = buildUpdate(ref, args, this.read, this.now);
    this.writes.set(write.path, write.data);
    return this;
  }
  delete(ref: DocumentReference): this {
    this.writes.set(ref.path, null);
    return this;
  }
  /** @internal */
  pending(): PendingWrite[] {
    return [...this.writes.entries()].map(([path, data]) => ({ path, data }));
  }
}

export async function runTransaction<T>(
  _firestore: Firestore,
  updateFunction: (transaction: Transaction) => Promise<T>,
): Promise<T> {
  await tick();
  const transaction = new Transaction(Date.now());
  const result = await updateFunction(transaction);
  commitDocuments(transaction.pending());
  return result;
}

export class WriteBatch {
  private readonly transaction = new Transaction(Date.now());
  set(ref: DocumentReference, data: DocumentData, options?: SetOptions): this {
    this.transaction.set(ref, data, options);
    return this;
  }
  update(ref: DocumentReference, ...args: unknown[]): this {
    this.transaction.update(ref, ...args);
    return this;
  }
  delete(ref: DocumentReference): this {
    this.transaction.delete(ref);
    return this;
  }
  async commit(): Promise<void> {
    await tick();
    commitDocuments(this.transaction.pending());
  }
}

export function writeBatch(_firestore: Firestore): WriteBatch {
  return new WriteBatch();
}

// ---------------------------------------------------------------------------
// Realtime listeners

export type Unsubscribe = () => void;

type Observer<S> = {
  next?: (snapshot: S) => void;
  error?: (error: FirestoreError) => void;
  complete?: () => void;
};

export function onSnapshot(target: DocumentReference | Query, ...args: unknown[]): Unsubscribe {
  let rest = args;
  if (rest[0] && typeof rest[0] === 'object' && !('next' in (rest[0] as object))
    && !('error' in (rest[0] as object))) {
    rest = rest.slice(1); // SnapshotListenOptions
  }
  const observer: Observer<any> = typeof rest[0] === 'function'
    ? { next: rest[0] as Observer<any>['next'], error: rest[1] as Observer<any>['error'] }
    : (rest[0] as Observer<any>) ?? {};

  let active = true;
  let lastKey: string | null = null;
  let lastDocs: QueryDocumentSnapshot[] = [];

  const emit = () => {
    if (!active) return;
    try {
      if (target instanceof DocumentReference) {
        const stored = getDocumentTable()[target.path];
        const key = JSON.stringify(stored ?? null);
        if (key === lastKey) return;
        lastKey = key;
        observer.next?.(new DocumentSnapshot(target, stored));
        return;
      }
      const docs = runQuery(target);
      const table = getDocumentTable();
      const key = JSON.stringify(docs.map((item) => [item.ref.path, table[item.ref.path]]));
      if (key === lastKey) return;
      lastKey = key;
      const previous = new Map(lastDocs.map((item, index) => [item.ref.path, { item, index }]));
      const changes: DocumentChange[] = [];
      docs.forEach((item, newIndex) => {
        const before = previous.get(item.ref.path);
        if (!before) changes.push({ type: 'added', doc: item, oldIndex: -1, newIndex });
        else if (!storedEquals(table[item.ref.path], JSON.parse(JSON.stringify((before.item as any).stored ?? null)))) {
          changes.push({ type: 'modified', doc: item, oldIndex: before.index, newIndex });
        }
        previous.delete(item.ref.path);
      });
      for (const { item, index } of previous.values()) {
        changes.push({ type: 'removed', doc: item, oldIndex: index, newIndex: -1 });
      }
      lastDocs = docs;
      observer.next?.(new QuerySnapshot(target, docs, changes));
    } catch (error) {
      active = false;
      unsubscribeStore();
      const firestoreError = error instanceof FirestoreError
        ? error
        : new FirestoreError('internal', error instanceof Error ? error.message : String(error));
      if (observer.error) observer.error(firestoreError);
      else console.error('[local-backend] onSnapshot error', firestoreError);
    }
  };

  const unsubscribeStore = subscribeToDocuments(emit);
  setTimeout(emit, 0);

  return () => {
    active = false;
    unsubscribeStore();
  };
}

export function onSnapshotsInSync(_firestore: Firestore, callback: () => void): Unsubscribe {
  return subscribeToDocuments(callback);
}

// Tipe-tipe yang diimpor sebagai `type` oleh aplikasi.
export type { DocumentData };
export type SetOptionsType = SetOptions;
