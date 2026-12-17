import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

// Safe-area insets are measured natively; the library's mock provides them so the app renders in Jest.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

import App from '../../App';
import { initI18n, changeLanguage } from '../../src/i18n';
import type { GeofenceAgent } from '../../src/geofence/agent';
import { setGeofenceAgent } from '../../src/geofence/agent';
import { handleNotificationDelivered, handleNotificationInteraction } from '../../src/runtime/notificationInteractions';
import { openPush, registerPushDevice, setPushTokenSource, watchPushTokenRefresh } from '../../src/runtime/push';
import { routeForDestination } from '../../src/utils/notificationRouter';
import { createLinkBuffer } from '../../src/navigation/linkBuffer';
import { currentUser, ids, shift, timesheet } from '../support/fixtures';
import { flush, signIn, testRuntime, textOf } from '../support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});

const pushData = {
  notificationId: ids.notification, organizationId: ids.org, type: 'timesheet_auto_applied', key: 'timesheet.auto_applied',
  severity: 'warning', params: '{}', destination: JSON.stringify({ kind: 'timesheet', id: ids.shift }), createdAt: '2026-05-08T10:00:00.000Z',
};

describe('notification interactions', () => {
  const fakeAgent = () => ({ confirmArrival: jest.fn(async () => null), flush: jest.fn(async () => ({ sent: 0, waiting: 0, retryLater: false })) });

  test('a server push opens its destination in its organization; anything else is ignored', async () => {
    const open = jest.fn();
    await handleNotificationInteraction({ data: pushData, actionId: null }, { agent: null, open });
    await handleNotificationInteraction({ data: { title: 'marketing' }, actionId: null }, { agent: null, open });
    await handleNotificationInteraction({ data: undefined, actionId: null }, { agent: null, open });
    expect(open.mock.calls).toEqual([[{ organizationId: ids.org, destination: { kind: 'timesheet', id: ids.shift } }]]);
  });

  test('geofence prompts: arrival opens home, departure opens the clock-out confirmation, "Start shift" confirms', async () => {
    const open = jest.fn();
    const agent = fakeAgent();
    const deps = { agent: agent as unknown as GeofenceAgent, open };
    const data = { source: 'geofence', shiftId: ids.shift, organizationId: ids.org };
    await handleNotificationInteraction({ data: { ...data, type: 'arrival' }, actionId: null }, deps);
    await handleNotificationInteraction({ data: { ...data, type: 'departure' }, actionId: null }, deps);
    await handleNotificationInteraction({ data: { ...data, type: 'arrival' }, actionId: 'start-shift' }, deps);
    await handleNotificationInteraction({ data: { source: 'geofence', type: 'arrival' }, actionId: null }, deps);
    expect(open.mock.calls).toEqual([
      [{ organizationId: ids.org, destination: null }],
      [{ organizationId: ids.org, destination: { kind: 'clock_out', id: ids.shift } }],
    ]);
    expect(agent.confirmArrival).toHaveBeenCalledWith(ids.shift);
    agent.confirmArrival.mockRejectedValueOnce(new Error('offline'));
    await expect(handleNotificationInteraction({ data: { ...data, type: 'arrival' }, actionId: 'start-shift' }, deps)).resolves.toBeUndefined();
  });

  test('only the fired auto-start reminder sends due arrivals', async () => {
    const agent = fakeAgent();
    await handleNotificationDelivered({ source: 'geofence', type: 'arrival' }, agent as unknown as GeofenceAgent);
    await handleNotificationDelivered(pushData, agent as unknown as GeofenceAgent);
    await handleNotificationDelivered(undefined, null);
    expect(agent.flush).not.toHaveBeenCalled();
    await handleNotificationDelivered({ source: 'geofence', type: 'auto' }, agent as unknown as GeofenceAgent);
    expect(agent.flush).toHaveBeenCalledTimes(1);
  });

  test('the departure destination is an employee-only clock-out confirmation', () => {
    expect(routeForDestination('employee', { kind: 'clock_out', id: ids.shift })).toEqual({ name: 'ClockOutConfirmation', params: { shiftId: ids.shift } });
    expect(routeForDestination('employee', { kind: 'clock_out' })).toBeNull();
    expect(routeForDestination('manager', { kind: 'clock_out', id: ids.shift })).toBeNull();
  });

  test('the link buffer also holds opened notifications until navigation subscribes', async () => {
    const buffer = createLinkBuffer<{ id: number }>();
    buffer.receive({ id: 1 });
    const received: number[] = [];
    buffer.subscribe(item => received.push(item.id));
    await Promise.resolve();
    expect(received).toEqual([1]);
  });
});

describe('push token lifecycle', () => {
  afterEach(() => setPushTokenSource({ getToken: async () => null }));

  test('a token source without refresh support watches nothing; a failed refresh registration is reported', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    expect(watchPushTokenRefresh(runtime.users, () => true)()).toBeUndefined();
    let listener: (token: string) => void = () => undefined;
    setPushTokenSource({ getToken: async () => 'a', onTokenRefresh: next => { listener = next; return () => undefined; } });
    const results: string[] = [];
    watchPushTokenRefresh(runtime.users, () => true, result => results.push(result));
    listener('');
    listener('fcm-token-9');
    await flush();
    expect(results).toEqual(['failed']);
  });

  test('registration reports a failure from the permission prompt instead of throwing', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    setPushTokenSource({ getToken: async () => 'a', requestPermission: async () => { throw new Error('native'); } });
    await expect(registerPushDevice(runtime.users)).resolves.toBe('failed');
  });
});

describe('App', () => {
  // These mount the whole app (navigation, workspace, screens): allow for a loaded CI machine.
  const APP_TIMEOUT_MS = 30_000;
  afterEach(() => setGeofenceAgent(null));

  test('a tapped notification opens its screen once navigation and the session are ready', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.get('/users/me', () => currentUser());
    api.get('/shifts', () => ({ items: [] }));
    api.get('/shifts/:id', () => shift({ status: 'active', timesheet: timesheet() }));
    // Tapped before the app finished starting (cold start): kept until navigation subscribes.
    openPush({ organizationId: ids.org, destination: { kind: 'clock_out', id: ids.shift } });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => { renderer = ReactTestRenderer.create(<App runtime={runtime} />); });
    await flush(20);
    expect(textOf(renderer)).toContain('Submit timesheet');
    await ReactTestRenderer.act(async () => { renderer.unmount(); });
  }, APP_TIMEOUT_MS);

  test('a notification tapped while signed out is dropped', async () => {
    const { runtime } = testRuntime();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => { renderer = ReactTestRenderer.create(<App runtime={runtime} />); });
    await flush(10);
    openPush({ organizationId: ids.org, destination: { kind: 'clock_out', id: ids.shift } });
    await flush(5);
    expect(textOf(renderer)).not.toBe('');
    expect(textOf(renderer)).not.toContain('Submit timesheet');
    await ReactTestRenderer.act(async () => { renderer.unmount(); });
  }, APP_TIMEOUT_MS);

  test('returning to the foreground sends geofence events that waited', async () => {
    const { AppState } = require('react-native');
    const listeners: ((state: string) => void)[] = [];
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: string) => void) => {
      listeners.push(listener);
      return { remove: jest.fn() };
    }) as never);
    const agent = { flush: jest.fn(async () => ({ sent: 0, waiting: 0, retryLater: false })) };
    setGeofenceAgent(agent as unknown as GeofenceAgent);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => { renderer = ReactTestRenderer.create(<App runtime={null} />); });
    await flush(5);
    listeners.forEach(listener => listener('background'));
    listeners.forEach(listener => listener('active'));
    expect(agent.flush).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => { renderer.unmount(); });
    spy.mockRestore();
  }, APP_TIMEOUT_MS);
});
