/** Pengganti `Timestamp` Firestore yang kompatibel untuk mode client-only. */
export class Timestamp {
  constructor(
    public readonly seconds: number,
    public readonly nanoseconds: number,
  ) {}

  static now(): Timestamp {
    return Timestamp.fromMillis(Date.now());
  }

  static fromDate(date: Date): Timestamp {
    return Timestamp.fromMillis(date.getTime());
  }

  static fromMillis(milliseconds: number): Timestamp {
    const seconds = Math.floor(milliseconds / 1000);
    const nanoseconds = Math.round((milliseconds - seconds * 1000) * 1e6);
    return new Timestamp(seconds, nanoseconds);
  }

  toDate(): Date {
    return new Date(this.toMillis());
  }

  toMillis(): number {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
  }

  isEqual(other: Timestamp): boolean {
    return other instanceof Timestamp
      && other.seconds === this.seconds
      && other.nanoseconds === this.nanoseconds;
  }

  valueOf(): string {
    return `${String(this.seconds).padStart(12, '0')}.${String(this.nanoseconds).padStart(9, '0')}`;
  }

  toJSON(): { seconds: number; nanoseconds: number } {
    return { seconds: this.seconds, nanoseconds: this.nanoseconds };
  }

  toString(): string {
    return `Timestamp(seconds=${this.seconds}, nanoseconds=${this.nanoseconds})`;
  }
}

/** Bentuk Timestamp di dalam JSON localStorage. */
export type SerializedTimestamp = { __ts: [number, number] };

export function serializeTimestampMillis(milliseconds: number): SerializedTimestamp {
  const value = Timestamp.fromMillis(milliseconds);
  return { __ts: [value.seconds, value.nanoseconds] };
}

export function isSerializedTimestamp(value: unknown): value is SerializedTimestamp {
  return typeof value === 'object'
    && value !== null
    && Array.isArray((value as SerializedTimestamp).__ts)
    && Object.keys(value).length === 1;
}
