/**
 * Seam for device location. `index.js` registers the native implementation
 * (`expoLocation.ts`); tests and builds without it use `unavailableLocation`,
 * so every caller degrades to "no coordinates, no geofencing".
 */

export type Coordinates = { latitude: number; longitude: number; accuracy: number | null };

/**
 * `always`: geofencing works in the background. `whenInUse`: coordinates only.
 * `denied`/`undetermined`: no location. `unavailable`: no location support in this build.
 */
export type LocationAccess = 'always' | 'whenInUse' | 'denied' | 'undetermined' | 'unavailable';

export type LocationStatus = { access: LocationAccess; canAskAgain: boolean };

/** A circular geofence; `identifier` comes back with every crossing. */
export type Region = { identifier: string; latitude: number; longitude: number; radius: number };

export type GeofenceCrossing = { kind: 'enter' | 'exit'; regionId: string };

export interface LocationService {
  status(): Promise<LocationStatus>;
  servicesEnabled(): Promise<boolean>;
  /** Asks for location while the app is in use; resolves whether it was granted. */
  requestWhenInUse(): Promise<boolean>;
  /** Second step: "Allow all the time" (Android 10+ settings page, iOS "Always"). */
  requestAlways(): Promise<boolean>;
  /** A fresh fix, or the last known one when no fix arrives within `timeoutMs`. */
  currentPosition(timeoutMs: number): Promise<Coordinates | null>;
  /** Replaces the monitored regions; an empty list stops geofencing. */
  monitor(regions: Region[]): Promise<void>;
}

export const unavailableLocation: LocationService = {
  status: async () => ({ access: 'unavailable', canAskAgain: false }),
  servicesEnabled: async () => false,
  requestWhenInUse: async () => false,
  requestAlways: async () => false,
  currentPosition: async () => null,
  monitor: async () => undefined,
};

let service: LocationService = unavailableLocation;

export function setLocationService(next: LocationService): void {
  service = next;
}

export function locationService(): LocationService {
  return service;
}

const POSITION_TIMEOUT_MS = 4000;

/**
 * The device position when the person has allowed location and location
 * services are on; otherwise null. It never asks for permission: clock events
 * and briefing acknowledgments are recorded with or without coordinates.
 */
export async function currentCoordinates(location: LocationService = service, timeoutMs = POSITION_TIMEOUT_MS): Promise<Coordinates | null> {
  try {
    const { access } = await location.status();
    if (access !== 'always' && access !== 'whenInUse') return null;
    if (!(await location.servicesEnabled())) return null;
    return await location.currentPosition(timeoutMs);
  } catch {
    // A failed fix is not an error for the person: the event is recorded without coordinates.
    return null;
  }
}

/**
 * The request fields for coordinates. The API stores latitude and longitude
 * only; accuracy stays on the device (the contract has no field for it).
 */
export function coordinateFields(coordinates: Coordinates | null): { latitude?: number; longitude?: number } {
  return coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {};
}
