import { isLocalBackend } from '../lib/backendMode';

export const ATTENDANCE_WEB_ORIGIN = 'https://presensi-praktikum-80d68.web.app';
export const ATTENDANCE_WEB_PATH = '/praktikan/attendance';

/**
 * Mode client-only di-deploy ke domain sendiri (mis. Vercel), jadi link
 * presensi memakai origin halaman saat ini agar bisa dibuka di deployment yang sama.
 */
function attendanceWebOrigin(): string {
  if (isLocalBackend && typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    return window.location.origin;
  }
  return ATTENDANCE_WEB_ORIGIN;
}

export function createAttendanceLink(sessionId: string): string {
  const normalizedSessionId = sessionId.trim();
  if (!normalizedSessionId) return '';

  const url = new URL(ATTENDANCE_WEB_PATH, attendanceWebOrigin());
  url.searchParams.set('sessionId', normalizedSessionId);
  return url.toString();
}

export function parseAttendanceLink(value: string): string | null {
  try {
    const url = new URL(value);
    const allowedOrigins = new Set([ATTENDANCE_WEB_ORIGIN, attendanceWebOrigin()]);
    if (!allowedOrigins.has(url.origin) || url.pathname !== ATTENDANCE_WEB_PATH) {
      return null;
    }

    const sessionId = url.searchParams.get('sessionId')?.trim();
    return sessionId || null;
  } catch {
    return null;
  }
}
