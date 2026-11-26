/**
 * Data awal mode client-only. Struktur dokumen mengikuti
 * `scripts/seed-firebase-emulator.cjs` agar business logic (service, rules
 * yang dicek di transaksi, hook) bekerja sama seperti terhadap Firestore.
 *
 * Semua akun demo memakai kata sandi `DEMO_PASSWORD`.
 */
import type { AuthUserRecord, DocumentTable, StoredValue } from './store';
import { serializeTimestampMillis } from './timestamp';

export const DEMO_PASSWORD = 'demo1234';

/** Koordinat kira-kira Departemen Informatika UNDIP, Tembalang. */
export const DEMO_LABORATORY = {
  id: 'lab-informatika-1',
  name: 'Laboratorium Komputer Informatika 1',
  latitude: -7.048668,
  longitude: 110.438324,
  radius: 150,
  lantai: 2,
};

const SECOND_LABORATORY = {
  id: 'lab-informatika-2',
  name: 'Laboratorium Rekayasa Perangkat Lunak',
  latitude: -7.048912,
  longitude: 110.437905,
  radius: 120,
  lantai: 3,
};

export type DemoAccount = {
  uid: string;
  email: string;
  name: string;
  role: 'asisten' | 'praktikan';
  description: string;
  parity?: 'ganjil' | 'genap';
  studentCode?: string;
  semester?: number;
};

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    uid: 'demo-asprak-ganjil',
    email: 'asprak.ganjil@tandaiu.demo',
    name: 'Rafi Asprak Ganjil',
    role: 'asisten',
    parity: 'ganjil',
    description: 'Asprak semester ganjil: Dasar Pemrograman A1 & Struktur Data A3',
  },
  {
    uid: 'demo-asprak-genap',
    email: 'asprak.genap@tandaiu.demo',
    name: 'Nadia Asprak Genap',
    role: 'asisten',
    parity: 'genap',
    description: 'Asprak semester genap: Algoritma & Pemrograman B2 & PBO B4',
  },
  {
    uid: 'demo-praktikan-andi',
    email: 'andi@tandaiu.demo',
    name: 'Andi Pratama',
    role: 'praktikan',
    studentCode: '24060124120001',
    semester: 3,
    description: 'Praktikan semester 3, terdaftar di Struktur Data A3',
  },
  {
    uid: 'demo-praktikan-siti',
    email: 'siti@tandaiu.demo',
    name: 'Siti Rahmawati',
    role: 'praktikan',
    studentCode: '24060124120002',
    semester: 3,
    description: 'Praktikan semester 3, terdaftar di Struktur Data A3',
  },
  {
    uid: 'demo-praktikan-budi',
    email: 'budi@tandaiu.demo',
    name: 'Budi Santoso',
    role: 'praktikan',
    studentCode: '24060125120003',
    semester: 1,
    description: 'Praktikan semester 1, terdaftar di Dasar Pemrograman A1',
  },
  {
    uid: 'demo-praktikan-dewi',
    email: 'dewi@tandaiu.demo',
    name: 'Dewi Lestari',
    role: 'praktikan',
    studentCode: '24060124120004',
    semester: 3,
    description: 'Praktikan semester 3, belum didaftarkan ke kelas mana pun',
  },
  {
    uid: 'demo-praktikan-rina',
    email: 'rina@tandaiu.demo',
    name: 'Rina Wulandari',
    role: 'praktikan',
    studentCode: '24060123120005',
    semester: 4,
    description: 'Praktikan semester 4, terdaftar di PBO B4',
  },
  {
    uid: 'demo-praktikan-joko',
    email: 'joko@tandaiu.demo',
    name: 'Joko Susilo',
    role: 'praktikan',
    studentCode: '24060124120006',
    semester: 2,
    description: 'Praktikan semester 2, terdaftar di Algoritma & Pemrograman B2',
  },
];

type DemoClass = {
  id: string;
  courseId: string;
  courseName: string;
  className: string;
  semester: number;
  parity: 'ganjil' | 'genap';
  assistantUid: string;
  dayOfWeek: number;
  laboratoryId: string;
  students: string[];
};

const CLASSES: DemoClass[] = [
  {
    id: 'class-dasar-pemrograman-a1',
    courseId: 'dasar-pemrograman',
    courseName: 'Dasar Pemrograman',
    className: 'A1',
    semester: 1,
    parity: 'ganjil',
    assistantUid: 'demo-asprak-ganjil',
    dayOfWeek: 1,
    laboratoryId: DEMO_LABORATORY.id,
    students: ['demo-praktikan-budi'],
  },
  {
    id: 'class-struktur-data-a3',
    courseId: 'struktur-data',
    courseName: 'Struktur Data',
    className: 'A3',
    semester: 3,
    parity: 'ganjil',
    assistantUid: 'demo-asprak-ganjil',
    dayOfWeek: 3,
    laboratoryId: DEMO_LABORATORY.id,
    students: ['demo-praktikan-andi', 'demo-praktikan-siti'],
  },
  {
    id: 'class-algoritma-b2',
    courseId: 'algoritma-dan-pemrograman',
    courseName: 'Algoritma dan Pemrograman',
    className: 'B2',
    semester: 2,
    parity: 'genap',
    assistantUid: 'demo-asprak-genap',
    dayOfWeek: 2,
    laboratoryId: SECOND_LABORATORY.id,
    students: ['demo-praktikan-joko'],
  },
  {
    id: 'class-pbo-b4',
    courseId: 'pemrograman-berorientasi-objek',
    courseName: 'Pemrograman Berorientasi Objek',
    className: 'B4',
    semester: 4,
    parity: 'genap',
    assistantUid: 'demo-asprak-genap',
    dayOfWeek: 4,
    laboratoryId: SECOND_LABORATORY.id,
    students: ['demo-praktikan-rina'],
  },
];

export type SeedDatabase = { documents: DocumentTable; authUsers: AuthUserRecord[] };

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

export function buildSeedDatabase(now: number): SeedDatabase {
  const documents: DocumentTable = {};
  const add = (collection: string, id: string, data: Record<string, StoredValue>) => {
    documents[`${collection}/${id}`] = data;
  };
  const ts = (millis: number) => serializeTimestampMillis(millis);
  const iso = (millis: number) => new Date(millis).toISOString();
  const createdAt = iso(now - 30 * DAY);
  const accountById = new Map(DEMO_ACCOUNTS.map((account) => [account.uid, account]));

  const authUsers: AuthUserRecord[] = DEMO_ACCOUNTS.map((account) => ({
    uid: account.uid,
    email: account.email,
    password: DEMO_PASSWORD,
    displayName: account.name,
    claims: account.parity ? { assistantSemesterParity: account.parity } : {},
    providerId: 'password',
    createdAt,
  }));

  for (const account of DEMO_ACCOUNTS) {
    add('users', account.uid, {
      uid: account.uid,
      name: account.name,
      email: account.email,
      role: account.role,
      authProvider: 'password',
      ...(account.studentCode ? { studentCode: account.studentCode } : {}),
    });
    if (account.role === 'praktikan' && account.semester) {
      add('studentDirectory', account.uid, {
        name: account.name,
        studentCode: account.studentCode ?? '',
        semester: account.semester,
        semesterParity: account.semester % 2 ? 'ganjil' : 'genap',
      });
    }
  }

  for (const lab of [DEMO_LABORATORY, SECOND_LABORATORY]) {
    add('laboratories', lab.id, {
      name: lab.name,
      latitude: lab.latitude,
      longitude: lab.longitude,
      radius: lab.radius,
      lantai: lab.lantai,
      isActive: true,
      createdAt,
      updatedAt: createdAt,
    });
  }

  for (const item of CLASSES) {
    add('courseCatalog', item.courseId, { semester: item.semester, semesterParity: item.parity });
    add('classes', item.id, {
      courseId: item.courseId,
      className: item.className,
      createdAt,
      semester: item.semester,
      semesterParity: item.parity,
      assistantUid: item.assistantUid,
    });
    const scheduleId = `schedule-${item.id}`;
    const lab = item.laboratoryId === DEMO_LABORATORY.id ? DEMO_LABORATORY : SECOND_LABORATORY;
    add('schedules', scheduleId, {
      classId: item.id,
      courseId: item.courseId,
      dayOfWeek: item.dayOfWeek,
      startTime: '08:00',
      endTime: '10:00',
      laboratoryId: item.laboratoryId,
      room: lab.name,
      jumlahPertemuan: 14,
      semesterParity: item.parity,
      assistantUid: item.assistantUid,
    });

    for (const uid of item.students) {
      const student = accountById.get(uid);
      if (!student) continue;
      add('enrollments', `${item.id}_${uid}`, {
        praktikanId: uid,
        praktikanName: student.name,
        studentCode: student.studentCode ?? '',
        classId: item.id,
        courseId: item.courseId,
        semester: item.semester,
        createdAt,
      });
    }

    // Pertemuan: 2 sudah ditutup, 1 sedang dibuka, 1 nanti hari ini, 1 minggu depan.
    const windows: { key: string; status: 'terjadwal' | 'dibuka' | 'ditutup'; start: number; duration: number }[] = [
      { key: 'p1', status: 'ditutup', start: now - 14 * DAY, duration: 2 * HOUR },
      { key: 'p2', status: 'ditutup', start: now - 7 * DAY, duration: 2 * HOUR },
      { key: 'p3', status: 'dibuka', start: now - 30 * 60_000, duration: 4 * HOUR },
      { key: 'p4', status: 'terjadwal', start: now + 2 * HOUR, duration: 2 * HOUR },
      { key: 'p5', status: 'terjadwal', start: now + 7 * DAY, duration: 2 * HOUR },
    ];

    for (const window of windows) {
      const sessionId = `session-${item.id}-${window.key}`;
      add('sessions', sessionId, {
        classId: item.id,
        courseId: item.courseId,
        practicumName: item.courseName,
        className: item.className,
        startsAt: ts(window.start),
        endsAt: ts(window.start + window.duration),
        status: window.status,
        lecturerId: item.parity === 'ganjil' ? 'dos-01' : 'dos-02',
        lecturer: item.parity === 'ganjil'
          ? 'Nurul Hidayati, S.Kom., M.Kom.'
          : 'Dimas Setiawan, S.Kom., M.Cs.',
        semester: item.semester,
        semesterParity: item.parity,
        assistantUid: item.assistantUid,
        scheduleId,
        laboratoryId: item.laboratoryId,
      });

      if (window.status !== 'ditutup') continue;

      item.students.forEach((uid, index) => {
        const student = accountById.get(uid);
        if (!student) return;
        // Siti izin pada pertemuan 2; selainnya hadir.
        if (uid === 'demo-praktikan-siti' && window.key === 'p2') {
          add('permits', `${sessionId}_${uid}`, {
            sessionId,
            studentId: uid,
            studentName: student.name,
            reason: 'Sakit demam, surat dokter menyusul.',
            status: 'approved',
            createdAt: iso(window.start - DAY),
            reviewedAt: iso(window.start - 20 * HOUR),
            reviewedBy: item.assistantUid,
          });
          return;
        }
        const offsetLat = (index + 1) * 0.00012;
        add('attendances', `${sessionId}_${uid}`, {
          sessionId,
          praktikanId: uid,
          praktikanName: student.name,
          attendedAt: ts(window.start + (5 + index * 4) * 60_000),
          status: 'hadir',
          attendanceMethod: index % 2 === 0 ? 'location' : 'qr',
          latitude: lab.latitude + offsetLat,
          longitude: lab.longitude,
          accuracyMeters: 12 + index * 3,
          distanceMeters: Math.round(offsetLat * 111_320 * 10) / 10,
          laboratoryId: lab.id,
          laboratoryName: lab.name,
          radiusMeters: lab.radius,
        });
      });
    }
  }

  // Ulasan pasca-praktikum untuk sesi yang sudah ditutup.
  const reviewSeeds = [
    { sessionId: 'session-class-struktur-data-a3-p1', uid: 'demo-praktikan-andi', comment: 'Materi linked list dijelaskan dengan jelas dan asprak sangat membantu.', sentiment: 'positif' },
    { sessionId: 'session-class-struktur-data-a3-p1', uid: 'demo-praktikan-siti', comment: 'Komputer di lab sering error dan lambat, jadi praktikum kurang efektif.', sentiment: 'negatif' },
    { sessionId: 'session-class-dasar-pemrograman-a1-p2', uid: 'demo-praktikan-budi', comment: 'Seru, tapi waktunya agak kurang untuk latihan.', sentiment: 'netral' },
  ];
  for (const review of reviewSeeds) {
    const student = accountById.get(review.uid);
    add('reviews', `${review.sessionId}_${review.uid}`, {
      sessionId: review.sessionId,
      studentId: review.uid,
      studentName: student?.name ?? '',
      comment: review.comment,
      sentiment: review.sentiment,
      sentimentSource: 'model',
      createdAt: iso(now - 13 * DAY),
    });
  }

  // Izin yang menunggu review untuk pertemuan berikutnya.
  add('permits', 'session-class-struktur-data-a3-p4_demo-praktikan-andi', {
    sessionId: 'session-class-struktur-data-a3-p4',
    studentId: 'demo-praktikan-andi',
    studentName: 'Andi Pratama',
    reason: 'Ada lomba mewakili fakultas di luar kota.',
    status: 'pending',
    createdAt: iso(now - 3 * HOUR),
  });

  return { documents, authUsers };
}
