/* The native location SDKs are mocked at the module boundary; everything above them is real. */
jest.mock('expo-location', () => ({
  PermissionStatus: { GRANTED: 'granted', UNDETERMINED: 'undetermined', DENIED: 'denied' },
  Accuracy: { Balanced: 3 },
  GeofencingEventType: { Enter: 1, Exit: 2 },
  getForegroundPermissionsAsync: jest.fn(),
  getBackgroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  requestBackgroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(async () => true),
  getCurrentPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(async () => null),
  startGeofencingAsync: jest.fn(async () => undefined),
  stopGeofencingAsync: jest.fn(async () => undefined),
  hasStartedGeofencingAsync: jest.fn(async () => true),
}));
jest.mock('expo-task-manager', () => {
  const tasks = new Map();
  return { tasks, defineTask: (name: string, task: unknown) => { tasks.set(name, task); } };
});

import { crossingOf, expoLocationService, GEOFENCE_TASK, installGeofencing } from '../../src/geofence/nativeGeofence';
import { geofenceAgent, setGeofenceAgent } from '../../src/geofence/agent';
import { locationService, setLocationService, unavailableLocation } from '../../src/geofence/location';

type Task = (body: { data: unknown; error: unknown }) => Promise<void>;
const mockLocation = jest.requireMock('expo-location') as Record<string, jest.Mock>;
const mockTasks = (jest.requireMock('expo-task-manager') as { tasks: Map<string, Task> }).tasks;

const permission = (granted: boolean, status: string, canAskAgain = true) => ({ granted, status, canAskAgain });

afterEach(() => {
  jest.clearAllMocks();
  setGeofenceAgent(null);
  setLocationService(unavailableLocation);
});

describe('expo location service', () => {
  test('maps the two permission steps to an access level', async () => {
    mockLocation.getForegroundPermissionsAsync.mockResolvedValueOnce(permission(false, 'undetermined'));
    await expect(expoLocationService.status()).resolves.toEqual({ access: 'undetermined', canAskAgain: true });
    mockLocation.getForegroundPermissionsAsync.mockResolvedValueOnce(permission(false, 'denied', false));
    await expect(expoLocationService.status()).resolves.toEqual({ access: 'denied', canAskAgain: false });
    mockLocation.getForegroundPermissionsAsync.mockResolvedValue(permission(true, 'granted'));
    mockLocation.getBackgroundPermissionsAsync.mockResolvedValueOnce(permission(false, 'denied'));
    await expect(expoLocationService.status()).resolves.toEqual({ access: 'whenInUse', canAskAgain: true });
    mockLocation.getBackgroundPermissionsAsync.mockResolvedValueOnce(permission(true, 'granted'));
    await expect(expoLocationService.status()).resolves.toEqual({ access: 'always', canAskAgain: true });
  });

  test('asks in two steps: while in use, then all the time', async () => {
    mockLocation.requestForegroundPermissionsAsync.mockResolvedValueOnce(permission(true, 'granted'));
    mockLocation.requestBackgroundPermissionsAsync.mockResolvedValueOnce(permission(false, 'denied'));
    await expect(expoLocationService.requestWhenInUse()).resolves.toBe(true);
    await expect(expoLocationService.requestAlways()).resolves.toBe(false);
    await expect(expoLocationService.servicesEnabled()).resolves.toBe(true);
  });

  test('takes a fresh fix with its accuracy, or the last known one after the timeout', async () => {
    mockLocation.getCurrentPositionAsync.mockResolvedValueOnce({ coords: { latitude: 41.7, longitude: 44.8, accuracy: 8 } });
    await expect(expoLocationService.currentPosition(1000)).resolves.toEqual({ latitude: 41.7, longitude: 44.8, accuracy: 8 });
    expect(mockLocation.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 3 });

    mockLocation.getCurrentPositionAsync.mockReturnValueOnce(new Promise(() => undefined));
    mockLocation.getLastKnownPositionAsync.mockResolvedValueOnce({ coords: { latitude: 41.6, longitude: 44.7, accuracy: null } } as never);
    await expect(expoLocationService.currentPosition(5)).resolves.toEqual({ latitude: 41.6, longitude: 44.7, accuracy: null });

    mockLocation.getCurrentPositionAsync.mockReturnValueOnce(new Promise(() => undefined));
    await expect(expoLocationService.currentPosition(5)).resolves.toBeNull();
  });

  test('starts geofencing for enter and exit, and stops it with no regions', async () => {
    const region = { identifier: 'org:loc', latitude: 41.7, longitude: 44.8, radius: 100 };
    await expoLocationService.monitor([region]);
    expect(mockLocation.startGeofencingAsync).toHaveBeenCalledWith(GEOFENCE_TASK, [{ ...region, notifyOnEnter: true, notifyOnExit: true }]);
    await expoLocationService.monitor([]);
    expect(mockLocation.stopGeofencingAsync).toHaveBeenCalledWith(GEOFENCE_TASK);
    mockLocation.hasStartedGeofencingAsync.mockResolvedValueOnce(false);
    await expoLocationService.monitor([]);
    expect(mockLocation.stopGeofencingAsync).toHaveBeenCalledTimes(1);
  });
});

test('maps the task payload to a crossing', () => {
  expect(crossingOf({ eventType: 1, region: { identifier: 'r' } })).toEqual({ kind: 'enter', regionId: 'r' });
  expect(crossingOf({ eventType: 2, region: { identifier: 'r' } })).toEqual({ kind: 'exit', regionId: 'r' });
  expect(crossingOf({ eventType: 3, region: { identifier: 'r' } })).toBeNull();
  expect(crossingOf({ eventType: 1, region: {} })).toBeNull();
  expect(crossingOf(undefined)).toBeNull();
});

test('installation registers the service, the agent and a background task that forwards crossings', async () => {
  const agent = installGeofencing(null);
  expect(locationService()).toBe(expoLocationService);
  expect(geofenceAgent()).toBe(agent);
  const handle = jest.spyOn(agent, 'handleCrossing').mockResolvedValue(undefined);
  const task = mockTasks.get(GEOFENCE_TASK)!;
  await task({ data: { eventType: 1, region: { identifier: 'org:loc' } }, error: null });
  await task({ data: { eventType: 2, region: { identifier: 'org:loc' } }, error: { message: 'failed' } });
  await task({ data: {}, error: null });
  expect(handle).toHaveBeenCalledTimes(1);
  expect(handle).toHaveBeenCalledWith({ kind: 'enter', regionId: 'org:loc' });
});
