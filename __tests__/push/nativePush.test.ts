/* Firebase Messaging and notify-kit are mocked at the native-module boundary; the app's push code above them is real. */
jest.mock('@react-native-firebase/app', () => ({ getApps: jest.fn(() => []) }));
jest.mock('@react-native-firebase/messaging', () => {
  const handlers: Record<string, (...args: any[]) => any> = {};
  return {
    handlers,
    getMessaging: jest.fn(() => ({ app: 'default' })),
    getToken: jest.fn(async () => 'fcm-token-1'),
    onTokenRefresh: jest.fn((_m: unknown, listener: (token: string) => void) => { handlers.tokenRefresh = listener; return jest.fn(); }),
    onMessage: jest.fn((_m: unknown, listener: () => void) => { handlers.message = listener; return jest.fn(); }),
    onNotificationOpenedApp: jest.fn((_m: unknown, listener: () => void) => { handlers.opened = listener; return jest.fn(); }),
    getInitialNotification: jest.fn(async () => null),
    setBackgroundMessageHandler: jest.fn((_m: unknown, handler: () => Promise<void>) => { handlers.background = handler; }),
  };
});
jest.mock('react-native-notify-kit', () => {
  const handlers: Record<string, (...args: any[]) => any> = {};
  return {
    __esModule: true,
    handlers,
    AndroidImportance: { HIGH: 4 },
    AuthorizationStatus: { NOT_DETERMINED: -1, DENIED: 0, AUTHORIZED: 1, PROVISIONAL: 2 },
    EventType: { DISMISSED: 0, PRESS: 1, ACTION_PRESS: 2, DELIVERED: 3 },
    TriggerType: { TIMESTAMP: 0 },
    default: {
      createChannel: jest.fn(async () => 'easywork'),
      displayNotification: jest.fn(async () => 'id'),
      createTriggerNotification: jest.fn(async () => 'id'),
      cancelNotification: jest.fn(async () => undefined),
      setNotificationCategories: jest.fn(async () => undefined),
      requestPermission: jest.fn(async () => ({ authorizationStatus: 1 })),
      onBackgroundEvent: jest.fn((handler: () => Promise<void>) => { handlers.background = handler; }),
      onForegroundEvent: jest.fn((handler: () => void) => { handlers.foreground = handler; return jest.fn(); }),
      getInitialNotification: jest.fn(async () => null),
    },
  };
});

import { Platform } from 'react-native';
import { initI18n } from '../../src/i18n';
import type { GeofenceAgent } from '../../src/geofence/agent';
import { ids } from '../support/fixtures';
import { reply } from '../support/fakeApi';
import { signIn, testRuntime } from '../support/render';

type Handlers = Record<string, (...args: any[]) => any>;
const firebaseApp = jest.requireMock('@react-native-firebase/app') as { getApps: jest.Mock };
const messaging = jest.requireMock('@react-native-firebase/messaging') as Record<string, jest.Mock> & { handlers: Handlers };
const notifyKit = jest.requireMock('react-native-notify-kit') as { handlers: Handlers; default: Record<string, jest.Mock> };

const pushData = {
  notificationId: ids.notification, organizationId: ids.org, type: 'schedule_published', key: 'schedule.published', severity: 'info',
  params: JSON.stringify({ weekStart: '2026-05-11' }), destination: JSON.stringify({ kind: 'shift', id: ids.shift }), createdAt: '2026-05-08T10:00:00.000Z',
};

/** A fresh copy of the push modules (installation runs once per process). */
function load() {
  let modules!: { nativePush: typeof import('../../src/runtime/nativePush'); push: typeof import('../../src/runtime/push');
    agent: typeof import('../../src/geofence/agent'); local: typeof import('../../src/runtime/localNotifications') };
  jest.isolateModules(() => {
    modules = {
      nativePush: require('../../src/runtime/nativePush'), push: require('../../src/runtime/push'),
      agent: require('../../src/geofence/agent'), local: require('../../src/runtime/localNotifications'),
    };
  });
  return modules;
}

const settle = () => new Promise<void>(resolve => { setTimeout(resolve, 0); });
const setOS = (os: 'ios' | 'android') => Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });

beforeAll(async () => { await initI18n(); });
afterEach(() => { jest.clearAllMocks(); setOS('ios'); });

describe('without the Firebase project files', () => {
  test('the app still starts, local notifications work and push registration reports unavailable', async () => {
    firebaseApp.getApps.mockReturnValue([]);
    const { nativePush, push, local } = load();
    nativePush.installNativePush();
    nativePush.installNativePush();
    expect(notifyKit.default.onBackgroundEvent).toHaveBeenCalledTimes(1);
    expect(messaging.getMessaging).not.toHaveBeenCalled();
    expect(local.localNotifier()).toBe(nativePush.notifyKitNotifier);
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    await expect(push.registerPushDevice(runtime.users)).resolves.toBe('unavailable');
    expect(api.sent('POST', '/users/me/push-devices')).toHaveLength(0);
  });
});

describe('with Firebase configured', () => {
  beforeEach(() => { firebaseApp.getApps.mockReturnValue([{ name: '[DEFAULT]' }]); });

  test('sign-in asks for notification permission and registers the FCM token; a refused permission registers nothing', async () => {
    const { nativePush, push } = load();
    nativePush.installNativePush();
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.post('/users/me/push-devices', () => reply(204));
    await expect(push.registerPushDevice(runtime.users)).resolves.toBe('registered');
    expect(notifyKit.default.requestPermission).toHaveBeenCalled();
    expect(api.sent('POST', '/users/me/push-devices')[0].body).toEqual({ token: 'fcm-token-1', platform: 'ios' });

    notifyKit.default.requestPermission.mockResolvedValueOnce({ authorizationStatus: 0 });
    await expect(push.registerPushDevice(runtime.users)).resolves.toBe('denied');
    expect(api.sent('POST', '/users/me/push-devices')).toHaveLength(1);
  });

  test('a refreshed token is registered while signed in and ignored after sign-out', async () => {
    const { nativePush, push } = load();
    nativePush.installNativePush();
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.post('/users/me/push-devices', () => reply(204));
    const results: string[] = [];
    const stop = push.watchPushTokenRefresh(runtime.users, () => runtime.session.hasSession(), result => results.push(result));
    messaging.handlers.tokenRefresh('fcm-token-2');
    await settle();
    expect(api.sent('POST', '/users/me/push-devices').map(request => request.body.token)).toEqual(['fcm-token-2']);
    expect(results).toEqual(['registered']);
    api.delete('/auth/session', () => reply(204));
    await runtime.session.logout();
    messaging.handlers.tokenRefresh('fcm-token-3');
    await settle();
    expect(api.sent('POST', '/users/me/push-devices')).toHaveLength(1);
    expect(typeof stop).toBe('function');
  });

  test('Android renders a data-only push from the catalog in the background; iOS leaves it to the system', async () => {
    const { nativePush } = load();
    nativePush.installNativePush();
    setOS('android');
    await messaging.handlers.background({ data: pushData });
    expect(notifyKit.default.createChannel).toHaveBeenCalledWith({ id: 'easywork', name: 'EasyWork notifications', importance: 4 });
    const shown = notifyKit.default.displayNotification.mock.calls[0][0];
    expect(shown).toMatchObject({ id: ids.notification, data: pushData, android: { channelId: 'easywork', pressAction: { id: 'default', launchActivity: 'default' } } });
    expect(shown.title).not.toBe('');
    setOS('ios');
    await messaging.handlers.background({ data: pushData });
    expect(notifyKit.default.displayNotification).toHaveBeenCalledTimes(1);
    // Foreground pushes are shown on both platforms; a non-EasyWork payload is not.
    messaging.handlers.message({ data: pushData });
    messaging.handlers.message({ data: { marketing: 'x' } });
    await settle();
    expect(notifyKit.default.displayNotification).toHaveBeenCalledTimes(2);
  });

  test('taps from either library open the notification destination in its organization', async () => {
    const { nativePush, push } = load();
    const opened: unknown[] = [];
    const unsubscribe = push.pushOpens.subscribe(open => opened.push(open));
    nativePush.installNativePush();
    await notifyKit.handlers.background({ type: 1, detail: { notification: { data: pushData } } });
    messaging.handlers.opened({ data: pushData });
    await settle();
    expect(opened).toEqual([
      { organizationId: ids.org, destination: { kind: 'shift', id: ids.shift } },
      { organizationId: ids.org, destination: { kind: 'shift', id: ids.shift } },
    ]);
    unsubscribe();
  });

  test('a cold start from a notification opens it once navigation subscribes', async () => {
    notifyKit.default.getInitialNotification.mockResolvedValueOnce({ notification: { data: pushData }, pressAction: { id: 'default' } });
    messaging.getInitialNotification.mockResolvedValueOnce({ data: pushData });
    const { nativePush, push } = load();
    nativePush.installNativePush();
    await settle();
    const opened: unknown[] = [];
    push.pushOpens.subscribe(open => opened.push(open));
    await settle();
    expect(opened).toHaveLength(2);
  });

  test('"Start shift" confirms the arrival in the background and a fired auto-start sends due events', async () => {
    const { nativePush, agent } = load();
    const fake = { confirmArrival: jest.fn(async () => null), flush: jest.fn(async () => ({ sent: 1, waiting: 0, retryLater: false })) };
    agent.setGeofenceAgent(fake as unknown as GeofenceAgent);
    nativePush.installNativePush();
    const data = { source: 'geofence', type: 'arrival', shiftId: ids.shift, organizationId: ids.org };
    await notifyKit.handlers.background({ type: 2, detail: { notification: { data }, pressAction: { id: 'start-shift' } } });
    expect(fake.confirmArrival).toHaveBeenCalledWith(ids.shift);
    notifyKit.handlers.foreground({ type: 3, detail: { notification: { data: { ...data, type: 'auto' } } } });
    await settle();
    expect(fake.flush).toHaveBeenCalledTimes(1);
  });

  test('the local notifier shows, schedules and cancels through notify-kit with an iOS action category', async () => {
    const { nativePush } = load();
    const notifier = nativePush.notifyKitNotifier;
    const prompt = { id: 'a', title: 'T', body: 'B', data: { source: 'geofence' }, actions: [{ id: 'start-shift', title: 'Start shift' }] };
    await notifier.show(prompt);
    expect(notifyKit.default.setNotificationCategories).toHaveBeenCalledWith([{ id: 'geofence-arrival', actions: [{ id: 'start-shift', title: 'Start shift' }] }]);
    expect(notifyKit.default.displayNotification.mock.calls[0][0]).toMatchObject({
      ios: { categoryId: 'geofence-arrival' }, android: { actions: [{ title: 'Start shift', pressAction: { id: 'start-shift' } }] },
    });
    await notifier.schedule({ ...prompt, actions: undefined }, 1234);
    expect(notifyKit.default.createTriggerNotification).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', ios: undefined }), { type: 0, timestamp: 1234 });
    await notifier.cancel('a');
    expect(notifyKit.default.cancelNotification).toHaveBeenCalledWith('a');
    notifyKit.default.requestPermission.mockResolvedValueOnce({ authorizationStatus: 2 });
    await expect(notifier.requestPermission()).resolves.toBe(true);
  });
});
