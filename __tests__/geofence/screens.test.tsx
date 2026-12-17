import React from 'react';
import { Linking } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { NavigationContainer } from '@react-navigation/native';
import { initI18n, changeLanguage } from '../../src/i18n';
import { EmployeeHomeScreen } from '../../src/screens/employee/EmployeeHomeScreen';
import { ClockOutConfirmationScreen } from '../../src/screens/employee/ClockOutConfirmationScreen';
import { BriefingDetailScreen } from '../../src/screens/employee/BriefingsScreen';
import { WorkspaceScreen } from '../../src/screens/shared/WorkspaceScreen';
import { createGeofenceAgent, setGeofenceAgent } from '../../src/geofence/agent';
import { setLocationService, unavailableLocation } from '../../src/geofence/location';
import { regionId, shiftBounds } from '../../src/geofence/plan';
import { parseShift } from '../../src/api/schedule';
import { organizationRequester } from '../../src/api/tenantScope';
import { setLocalNotifier, silentNotifier } from '../../src/runtime/localNotifications';
import type { AppRuntime } from '../../src/runtime/runtime';
import { fakeApi, reply } from '../support/fakeApi';
import { briefing, currentUser, ids, location as locationFixture, ownRecord, payrollList, rewardProgress, shift, timesheet } from '../support/fixtures';
import { englishT, fakeLocation, fakeNotifier, memoryGeofenceStore } from '../support/geofenceFakes';
import { flush, navigationMock, press, pressExact, render, renderInWorkspace, signIn, testRuntime, textOf } from '../support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});

afterEach(() => {
  setGeofenceAgent(null);
  setLocationService(unavailableLocation);
  setLocalNotifier(silentNotifier);
});

const clockedIn = () => reply(201, {
  eventId: ids.event, accepted: true, ignoredReason: null, duplicate: false, shift: shift({ status: 'active', timesheet: timesheet() }),
});

const homeApi = () => fakeApi()
  .get('/shifts', () => ({ items: [shift()] }))
  .get('/locations', () => ({ items: [locationFixture({ latitude: 41.6973, longitude: 44.8015, geofenceRadius: 100 })] }))
  .get('/notifications/unread-count', () => ({ count: 0 }))
  .get('/briefings', () => ({ items: [], pendingCount: 0 }))
  .get('/swap-requests', () => ({ items: [] }))
  .get('/time-off-requests', () => ({ items: [] }))
  .get('/payroll-records', () => payrollList([ownRecord()]))
  .get('/reward-progress', () => rewardProgress())
  .post('/shifts/:id/clock-events', () => clockedIn());

/** Registers geofencing with fakes at the device boundary; requests go through the screen's runtime. */
function installFakeGeofencing(location: ReturnType<typeof fakeLocation>, now = shiftBounds(parseShift(shift())).startsAt - 10 * 60e3) {
  const runtime: { current: AppRuntime | null } = { current: null };
  const notifications = fakeNotifier();
  const store = memoryGeofenceStore();
  setLocationService(location.service);
  setLocalNotifier(notifications.notifier);
  const agent = createGeofenceAgent({
    store, location: () => location.service, notifier: () => notifications.notifier, translate: englishT, now: () => now,
    requester: async organizationId => runtime.current && organizationRequester(runtime.current.client, runtime.current.session, organizationId),
  });
  setGeofenceAgent(agent);
  return { agent, runtime, notifications, store };
}

describe('employee home with geofencing', () => {
  test('a manual clock-in carries the device position when location is allowed', async () => {
    const location = fakeLocation({ status: { access: 'whenInUse', canAskAgain: true } });
    const geo = installFakeGeofencing(location);
    const { renderer, api, runtime } = await renderInWorkspace(EmployeeHomeScreen, { api: homeApi() });
    geo.runtime.current = runtime;
    expect(textOf(renderer)).toContain('Turn on automatic clock-in');
    await press(renderer, 'Start shift');
    expect(api.sent('POST', `/shifts/${ids.shift}/clock-events`)[0].body).toEqual({
      kind: 'in', source: 'manual', deviceEventId: expect.any(String), latitude: 41.6973, longitude: 44.8015,
    });
  });

  test('with location refused it explains the manual entry, opens settings, and clocks in without coordinates', async () => {
    const location = fakeLocation({ status: { access: 'denied', canAskAgain: false } });
    installFakeGeofencing(location);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const { renderer, api } = await renderInWorkspace(EmployeeHomeScreen, { api: homeApi() });
    const text = textOf(renderer);
    expect(text).toContain('Location access is off');
    expect(text).toContain('recorded as a manual entry and reviewed by your manager');
    await pressExact(renderer, 'Open settings');
    expect(openSettings).toHaveBeenCalled();
    await press(renderer, 'Start shift');
    const body = api.sent('POST', `/shifts/${ids.shift}/clock-events`)[0].body;
    expect(body).toMatchObject({ kind: 'in', source: 'manual' });
    expect(body).not.toHaveProperty('latitude');
    expect(location.service.currentPosition).not.toHaveBeenCalled();
    openSettings.mockRestore();
  });

  test('says when location services are off', async () => {
    installFakeGeofencing(fakeLocation({ servicesEnabled: false }));
    const { renderer } = await renderInWorkspace(EmployeeHomeScreen, { api: homeApi() });
    expect(textOf(renderer)).toContain('Location services are off');
  });

  test('turning it on asks while-in-use first, then all the time, then notifications, and starts watching the workplace', async () => {
    const location = fakeLocation({ status: { access: 'undetermined', canAskAgain: true } });
    const geo = installFakeGeofencing(location);
    const { renderer } = await renderInWorkspace(EmployeeHomeScreen, { api: homeApi() });
    expect(location.state.regions).toEqual([]);
    await pressExact(renderer, 'Allow location');
    await flush();
    expect(location.service.requestWhenInUse).toHaveBeenCalledTimes(1);
    expect(location.service.requestAlways).toHaveBeenCalledTimes(1);
    expect((location.service.requestWhenInUse as jest.Mock).mock.invocationCallOrder[0])
      .toBeLessThan((location.service.requestAlways as jest.Mock).mock.invocationCallOrder[0]);
    expect(geo.notifications.notifier.requestPermission).toHaveBeenCalled();
    expect(textOf(renderer)).toContain('Automatic clock-in is on');
    expect(location.state.regions).toEqual([{ identifier: regionId(ids.org, ids.location), latitude: 41.6973, longitude: 44.8015, radius: 100 }]);
  });

  test('refusing the first step stops there and keeps the manual flow', async () => {
    const location = fakeLocation({ status: { access: 'undetermined', canAskAgain: true } });
    location.state.grantWhenInUse = false;
    installFakeGeofencing(location);
    const { renderer } = await renderInWorkspace(EmployeeHomeScreen, { api: homeApi() });
    await pressExact(renderer, 'Allow location');
    await flush();
    expect(location.service.requestAlways).not.toHaveBeenCalled();
    expect(textOf(renderer)).toContain('Location access is off');
  });

  test('a recorded arrival is shown and "Start shift" confirms it as a geofence clock-in at the arrival time', async () => {
    const location = fakeLocation();
    const geo = installFakeGeofencing(location);
    const api = homeApi();
    const { runtime } = testRuntime(api);
    await signIn(runtime, api);
    const rustaveli = { id: ids.location, name: 'Rustaveli', address: '', managerId: null, managerName: null, employeeCount: 1,
      shiftsPerDay: 1, shiftDuration: 8, buffer: 30, minStaffPerDay: 1, latitude: 41.6973, longitude: 44.8015, geofenceRadius: 100 };
    await geo.agent.plan(ids.org, [parseShift(shift())], [rustaveli]);
    await geo.agent.handleCrossing({ kind: 'enter', regionId: regionId(ids.org, ids.location) });
    const arrivedAt = geo.store.current().pending[0].occurredAt;

    const screen = await renderInWorkspace(EmployeeHomeScreen, { api });
    geo.runtime.current = screen.runtime;
    expect(textOf(screen.renderer)).toContain('Arrival recorded at');
    expect(textOf(screen.renderer)).toContain('Automatic clock-in is on');
    await press(screen.renderer, 'Start shift');
    const sent = api.sent('POST', `/shifts/${ids.shift}/clock-events`);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({ kind: 'in', source: 'geofence', occurredAt: arrivedAt, latitude: 41.6973, longitude: 44.8015 });
    expect(textOf(screen.renderer)).toContain('Clock-in recorded');
  });
});

describe('coordinates on other records', () => {
  test('a manual clock-out carries the device position when location is allowed', async () => {
    setLocationService(fakeLocation({ status: { access: 'whenInUse', canAskAgain: true } }).service);
    const open = shift({ status: 'active', clockIn: '09:02', timesheet: timesheet() });
    const api = fakeApi()
      .get('/shifts/:id', () => open)
      .post('/shifts/:id/clock-events', () => reply(201, {
        eventId: ids.event, accepted: true, ignoredReason: null, duplicate: false,
        shift: { ...open, timesheet: timesheet({ clockOutAt: new Date().toISOString(), clockOutSource: 'manual' }) },
      }))
      .put('/shifts/:id/timesheet', () => shift({ status: 'pending_approval' }));
    const { renderer } = await renderInWorkspace(ClockOutConfirmationScreen, { api, params: { shiftId: ids.shift } });
    await press(renderer, 'Submit timesheet');
    expect(api.sent('POST', `/shifts/${ids.shift}/clock-events`)[0].body).toMatchObject({
      kind: 'out', source: 'manual', latitude: 41.6973, longitude: 44.8015,
    });
  });

  test('a briefing acknowledgment carries the position when allowed, the same on a retry, and none when refused', async () => {
    const location = fakeLocation({ status: { access: 'always', canAskAgain: true } });
    setLocationService(location.service);
    let attempts = 0;
    const api = fakeApi()
      .get('/briefings/:id', () => briefing())
      .put('/briefings/:id/acknowledgment', () => {
        attempts += 1;
        if (attempts === 1) throw new TypeError('Network request failed');
        return { briefingId: ids.briefing, status: 'completed', completedAt: new Date().toISOString(), latitude: 41.6973, longitude: 44.8015, checklistItemIds: [] };
      });
    const { renderer } = await renderInWorkspace(BriefingDetailScreen, { api, params: { briefingId: ids.briefing } });
    expect(textOf(renderer)).toContain('if location access is allowed, your location');
    await press(renderer, 'I wash my hands');
    await press(renderer, 'I wear gloves');
    await press(renderer, 'I have read and understood this briefing.');
    await press(renderer, 'Acknowledge briefing');
    location.state.position = { latitude: 1, longitude: 1, accuracy: 5 };
    await press(renderer, 'Acknowledge briefing');
    const sent = api.sent('PUT', `/briefings/${ids.briefing}/acknowledgment`);
    expect(sent.map(request => request.body)).toEqual([
      { checklistItemIds: [ids.checklist1, ids.checklist2], latitude: 41.6973, longitude: 44.8015, consent: true },
      { checklistItemIds: [ids.checklist1, ids.checklist2], latitude: 41.6973, longitude: 44.8015, consent: true },
    ]);

    setLocationService(fakeLocation({ status: { access: 'denied', canAskAgain: false } }).service);
    const refused = fakeApi()
      .get('/briefings/:id', () => briefing())
      .put('/briefings/:id/acknowledgment', () => ({ briefingId: ids.briefing, status: 'completed', completedAt: new Date().toISOString(), latitude: null, longitude: null, checklistItemIds: [] }));
    const second = await renderInWorkspace(BriefingDetailScreen, { api: refused, params: { briefingId: ids.briefing } });
    await press(second.renderer, 'I wash my hands');
    await press(second.renderer, 'I wear gloves');
    await press(second.renderer, 'I have read and understood this briefing.');
    await press(second.renderer, 'Acknowledge briefing');
    expect(refused.sent('PUT', `/briefings/${ids.briefing}/acknowledgment`)[0].body).toEqual({
      checklistItemIds: [ids.checklist1, ids.checklist2], consent: true,
    });
  });
});

describe('opening a tapped notification', () => {
  test('the workspace selects the notification organization and opens its screen for that role', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.get('/users/me', () => currentUser());
    api.get('/shifts/:id', () => shift({ status: 'active', timesheet: timesheet() }));
    api.get('/shifts', () => ({ items: [] }));
    const navigation = { ...navigationMock(), setParams: jest.fn() };
    const renderer = await render(
      <NavigationContainer>
        <WorkspaceScreen navigation={navigation as never} route={{ key: 'w', name: 'Workspace', params: {
          organizationId: ids.org, open: { destination: { kind: 'clock_out', id: ids.shift }, nonce: 1 },
        } }} />
      </NavigationContainer>,
      runtime,
    );
    await flush(10);
    expect(navigation.setParams).toHaveBeenCalledWith({ open: undefined });
    expect(textOf(renderer)).toContain('Submit timesheet');
  });
});
