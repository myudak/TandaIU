/**
 * Simulasi lokasi untuk demo web.
 *
 * Presensi memvalidasi jarak perangkat ke laboratorium (maks. radius lab).
 * Agar demo bisa dicoba dari mana saja, panel demo dapat menyalakan simulasi
 * yang membuat `navigator.geolocation` mengembalikan koordinat laboratorium.
 * Business logic validasi jarak tetap berjalan apa adanya.
 */
import { DEMO_LOCATION_KEY, getDocumentTable, readFlag, writeFlag } from './store';
import { DEMO_LABORATORY } from './seed';

type Listener = (enabled: boolean) => void;
const listeners = new Set<Listener>();

export function isLocationSimulated(): boolean {
  // Default aktif agar presensi bisa dicoba dari mana saja.
  return readFlag(DEMO_LOCATION_KEY, true);
}

export function setLocationSimulated(enabled: boolean): void {
  writeFlag(DEMO_LOCATION_KEY, enabled);
  listeners.forEach((listener) => listener(enabled));
}

export function subscribeToLocationSimulation(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function simulatedCoordinates(): { latitude: number; longitude: number } {
  const stored = getDocumentTable()[`laboratories/${DEMO_LABORATORY.id}`];
  const latitude = typeof stored?.latitude === 'number' ? stored.latitude : DEMO_LABORATORY.latitude;
  const longitude = typeof stored?.longitude === 'number' ? stored.longitude : DEMO_LABORATORY.longitude;
  // Sedikit acak (< 15 m) agar terlihat seperti GPS sungguhan.
  return {
    latitude: latitude + (Math.random() - 0.5) * 0.0002,
    longitude: longitude + (Math.random() - 0.5) * 0.0002,
  };
}

function simulatedPosition(): GeolocationPosition {
  const { latitude, longitude } = simulatedCoordinates();
  const coords = {
    latitude,
    longitude,
    accuracy: 8,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    toJSON() {
      return { latitude, longitude, accuracy: 8 };
    },
  };
  return { coords, timestamp: Date.now(), toJSON: () => ({ coords, timestamp: Date.now() }) } as GeolocationPosition;
}

let installed = false;

export function installLocationSimulation(): void {
  if (installed || typeof navigator === 'undefined' || !navigator.geolocation) return;
  installed = true;
  const geolocation = navigator.geolocation;
  const original = {
    getCurrentPosition: geolocation.getCurrentPosition.bind(geolocation),
    watchPosition: geolocation.watchPosition.bind(geolocation),
    clearWatch: geolocation.clearWatch.bind(geolocation),
  };
  const simulatedWatches = new Map<number, ReturnType<typeof setInterval>>();
  let nextWatchId = 900_000;

  try {
    geolocation.getCurrentPosition = (success, error, options) => {
      if (!isLocationSimulated()) return original.getCurrentPosition(success, error, options);
      setTimeout(() => success(simulatedPosition()), 300);
    };
    geolocation.watchPosition = (success, error, options) => {
      if (!isLocationSimulated()) return original.watchPosition(success, error, options);
      const id = nextWatchId++;
      setTimeout(() => success(simulatedPosition()), 300);
      simulatedWatches.set(id, setInterval(() => success(simulatedPosition()), 5000));
      return id;
    };
    geolocation.clearWatch = (id) => {
      const interval = simulatedWatches.get(id);
      if (interval) {
        clearInterval(interval);
        simulatedWatches.delete(id);
        return;
      }
      original.clearWatch(id);
    };
  } catch {
    return;
  }

  const permissions = navigator.permissions;
  if (permissions?.query) {
    const originalQuery = permissions.query.bind(permissions);
    try {
      permissions.query = ((descriptor: PermissionDescriptor) => {
        if (descriptor?.name === 'geolocation' && isLocationSimulated()) {
          return Promise.resolve({
            state: 'granted',
            name: 'geolocation',
            onchange: null,
            addEventListener() {},
            removeEventListener() {},
            dispatchEvent: () => true,
          } as unknown as PermissionStatus);
        }
        return originalQuery(descriptor);
      }) as Permissions['query'];
    } catch {
      // Beberapa browser membuat objek ini read-only.
    }
  }
}
