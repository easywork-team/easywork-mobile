import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { initI18n } from '../i18n';
import { localNotifier } from '../runtime/localNotifications';
import type { AppRuntime } from '../runtime/runtime';
import { geofenceRequester } from '../runtime/runtime';
import { createGeofenceAgent, GeofenceAgent, setGeofenceAgent } from './agent';
import { Coordinates, GeofenceCrossing, LocationService, locationService, setLocationService } from './location';
import { asyncStorageGeofenceStore } from './store';

/**
 * Native location through expo-location (OS geofencing: GeofencingClient on
 * Android, region monitoring on iOS) and expo-task-manager, which runs the
 * geofencing task even when the app was closed: Android starts a headless JS
 * task, iOS relaunches the app in the background.
 */

export const GEOFENCE_TASK = 'easywork-geofence';

const toCoordinates = (position: Location.LocationObject | null): Coordinates | null => position ? {
  latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy ?? null,
} : null;

export const expoLocationService: LocationService = {
  status: async () => {
    const foreground = await Location.getForegroundPermissionsAsync();
    if (!foreground.granted) {
      return { access: foreground.status === Location.PermissionStatus.UNDETERMINED ? 'undetermined' : 'denied', canAskAgain: foreground.canAskAgain };
    }
    const background = await Location.getBackgroundPermissionsAsync();
    return { access: background.granted ? 'always' : 'whenInUse', canAskAgain: background.canAskAgain };
  },
  servicesEnabled: () => Location.hasServicesEnabledAsync(),
  requestWhenInUse: async () => (await Location.requestForegroundPermissionsAsync()).granted,
  requestAlways: async () => (await Location.requestBackgroundPermissionsAsync()).granted,
  currentPosition: async timeoutMs => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); });
    try {
      const fix = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), timeout]);
      return toCoordinates(fix ?? await Location.getLastKnownPositionAsync({ maxAge: 120_000 }));
    } finally {
      clearTimeout(timer);
    }
  },
  monitor: async regions => {
    if (!regions.length) {
      if (await Location.hasStartedGeofencingAsync(GEOFENCE_TASK)) await Location.stopGeofencingAsync(GEOFENCE_TASK);
      return;
    }
    await Location.startGeofencingAsync(GEOFENCE_TASK, regions.map(region => ({ ...region, notifyOnEnter: true, notifyOnExit: true })));
  },
};

type GeofencingTaskData = { eventType: Location.GeofencingEventType; region: Location.LocationRegion };

/** Maps the task payload to a crossing; null for anything else. */
export function crossingOf(data: unknown): GeofenceCrossing | null {
  const { eventType, region } = (data ?? {}) as Partial<GeofencingTaskData>;
  if (!region?.identifier) return null;
  if (eventType === Location.GeofencingEventType.Enter) return { kind: 'enter', regionId: region.identifier };
  if (eventType === Location.GeofencingEventType.Exit) return { kind: 'exit', regionId: region.identifier };
  return null;
}

/** Registers the location service, the agent and the background task; call once from `index.js`. */
export function installGeofencing(runtime: AppRuntime | null): GeofenceAgent {
  setLocationService(expoLocationService);
  const agent = createGeofenceAgent({
    store: asyncStorageGeofenceStore,
    location: locationService,
    notifier: localNotifier,
    requester: geofenceRequester(runtime),
    translate: async () => (await initI18n()).t,
  });
  setGeofenceAgent(agent);
  TaskManager.defineTask(GEOFENCE_TASK, async ({ data, error }) => {
    if (error) return;
    const crossing = crossingOf(data);
    if (crossing) await agent.handleCrossing(crossing);
  });
  return agent;
}
