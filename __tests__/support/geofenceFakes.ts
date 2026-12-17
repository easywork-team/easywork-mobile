import i18n from 'i18next';
import type { LocalNotification, LocalNotifier } from '../../src/runtime/localNotifications';
import type { Coordinates, LocationService, LocationStatus, Region } from '../../src/geofence/location';
import { emptyGeofenceState, GeofenceState, GeofenceStore } from '../../src/geofence/store';

/** In-memory stand-in for device location: permission, services switch, a fix and the monitored regions. */
export function fakeLocation(options: { status?: LocationStatus; servicesEnabled?: boolean; position?: Coordinates | null } = {}) {
  const state = {
    status: options.status ?? { access: 'always', canAskAgain: true } as LocationStatus,
    servicesEnabled: options.servicesEnabled ?? true,
    position: options.position === undefined ? { latitude: 41.6973, longitude: 44.8015, accuracy: 12 } : options.position,
    regions: [] as Region[],
    monitorCalls: 0,
    /** What the next permission prompts answer. */
    grantWhenInUse: true,
    grantAlways: true,
  };
  const service: LocationService = {
    status: jest.fn(async () => state.status),
    servicesEnabled: jest.fn(async () => state.servicesEnabled),
    requestWhenInUse: jest.fn(async () => {
      if (state.grantWhenInUse) state.status = { access: 'whenInUse', canAskAgain: true };
      else state.status = { access: 'denied', canAskAgain: false };
      return state.grantWhenInUse;
    }),
    requestAlways: jest.fn(async () => {
      if (state.grantAlways) state.status = { access: 'always', canAskAgain: true };
      return state.grantAlways;
    }),
    currentPosition: jest.fn(async () => state.position),
    monitor: jest.fn(async (regions: Region[]) => { state.regions = regions; state.monitorCalls++; }),
  };
  return { service, state };
}

export function fakeNotifier() {
  const shown: LocalNotification[] = [];
  const scheduled: { notification: LocalNotification; at: number }[] = [];
  const cancelled: string[] = [];
  const notifier: LocalNotifier & { granted: boolean } = {
    granted: true,
    requestPermission: jest.fn(async () => notifier.granted),
    show: jest.fn(async (notification: LocalNotification) => { shown.push(notification); }),
    schedule: jest.fn(async (notification: LocalNotification, at: number) => { scheduled.push({ notification, at }); }),
    cancel: jest.fn(async (id: string) => { cancelled.push(id); }),
  };
  return { notifier, shown, scheduled, cancelled };
}

export function memoryGeofenceStore(initial: GeofenceState = emptyGeofenceState()) {
  let state: GeofenceState = JSON.parse(JSON.stringify(initial));
  const store: GeofenceStore & { current: () => GeofenceState } = {
    read: async () => JSON.parse(JSON.stringify(state)),
    write: async next => { state = JSON.parse(JSON.stringify(next)); },
    current: () => state,
  };
  return store;
}

/** The English catalog, as the background task gets it from `initI18n`. */
export const englishT = async () => i18n.getFixedT('en');
