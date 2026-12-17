import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OrganizationPlan } from './plan';

/**
 * A geofence clock event recorded on the device and not yet accepted by the
 * server. Its time, coordinates and ids are fixed when the crossing happens,
 * so a late or repeated delivery (offline, app killed) records the same event once.
 */
export type PendingClock = {
  shiftId: string;
  organizationId: string;
  locationName: string;
  kind: 'in' | 'out';
  occurredAt: string;
  latitude?: number;
  longitude?: number;
  deviceEventId: string;
  idempotencyKey: string;
  /** Arrival only: sent without confirmation from this time on (epoch ms). */
  autoConfirmAt?: number;
  /** Sent as soon as possible: a confirmed arrival, or any departure. */
  confirmed: boolean;
};

export type GeofenceState = {
  plans: Record<string, OrganizationPlan>;
  pending: PendingClock[];
  /**
   * The regions last handed to the OS. Registering fires the current state of
   * every region (inside/outside), so the OS is only called when this changes.
   */
  monitored?: string;
  /** Regions the device was last seen inside; an exit only counts after an entry. */
  inside?: Record<string, boolean>;
};

export interface GeofenceStore {
  read(): Promise<GeofenceState>;
  write(state: GeofenceState): Promise<void>;
}

const KEY = 'easywork.geofence.v1';

export const emptyGeofenceState = (): GeofenceState => ({ plans: {}, pending: [] });

function parse(raw: string | null): GeofenceState {
  if (!raw) return emptyGeofenceState();
  try {
    const value = JSON.parse(raw) as Partial<GeofenceState>;
    return {
      plans: value.plans && typeof value.plans === 'object' ? value.plans : {},
      pending: Array.isArray(value.pending) ? value.pending : [],
      ...(typeof value.monitored === 'string' ? { monitored: value.monitored } : {}),
      ...(value.inside && typeof value.inside === 'object' ? { inside: value.inside } : {}),
    };
  } catch {
    // A corrupt entry is replaced on the next write; nothing in it can be sent safely.
    return emptyGeofenceState();
  }
}

/**
 * Device storage for the plan and the unsent events. It holds shift ids, the
 * workplaces' geofences and, until sent, the coordinates of a crossing; no
 * credentials. Sign-out clears it.
 */
export const asyncStorageGeofenceStore: GeofenceStore = {
  read: async () => parse(await AsyncStorage.getItem(KEY)),
  write: state => AsyncStorage.setItem(KEY, JSON.stringify(state)),
};
