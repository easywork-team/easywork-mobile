import { initI18n } from '../../src/i18n';
import { parseShift, Shift } from '../../src/api/schedule';
import type { Location } from '../../src/api/staff';
import { AUTO_CONFIRM_MS, createGeofenceAgent, notificationIds, START_SHIFT_ACTION } from '../../src/geofence/agent';
import { regionId, shiftBounds } from '../../src/geofence/plan';
import { geofenceRequester } from '../../src/runtime/runtime';
import { apiError, FakeApi, reply } from '../support/fakeApi';
import { ids, shift, timesheet } from '../support/fixtures';
import { englishT, fakeLocation, fakeNotifier, memoryGeofenceStore } from '../support/geofenceFakes';
import { signIn, testRuntime } from '../support/render';

beforeAll(async () => { await initI18n(); });

const fenced = (overrides: Record<string, unknown> = {}): Location => ({
  id: ids.location, name: 'Rustaveli', address: 'Rustaveli Ave 1', managerId: null, managerName: null, employeeCount: 4,
  shiftsPerDay: 3, shiftDuration: 8, buffer: 30, minStaffPerDay: 3, latitude: 41.6973, longitude: 44.8015, geofenceRadius: 100,
  ...overrides,
});

const todayShift = (overrides: Record<string, unknown> = {}): Shift => parseShift(shift(overrides));
const { startsAt, endsAt } = shiftBounds(todayShift());
const region = regionId(ids.org, ids.location);

const clocked = (kind: 'in' | 'out') => reply(201, {
  eventId: ids.event, accepted: true, ignoredReason: null, duplicate: false,
  shift: shift(kind === 'in' ? { status: 'active', timesheet: timesheet() } : { status: 'auto_applied', timesheet: timesheet({ status: 'pending' }) }),
});

async function setup(options: { signedIn?: boolean; api?: FakeApi; location?: ReturnType<typeof fakeLocation> } = {}) {
  const { runtime, api } = testRuntime(options.api);
  if (options.signedIn !== false) await signIn(runtime, api);
  const location = options.location ?? fakeLocation();
  const notifications = fakeNotifier();
  const store = memoryGeofenceStore();
  const clock = { now: startsAt - 15 * 60e3 };
  let counter = 0;
  const agent = createGeofenceAgent({
    store, location: () => location.service, notifier: () => notifications.notifier,
    requester: geofenceRequester(runtime), translate: englishT, now: () => clock.now,
    newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`,
  });
  return { agent, api, runtime, location, notifications, store, clock };
}

describe('geofence plan', () => {
  test('watches the workplace of upcoming shifts when location is allowed all the time', async () => {
    const { agent, location } = await setup();
    await expect(agent.plan(ids.org, [todayShift()], [fenced()])).resolves.toBe('monitoring');
    expect(location.state.regions).toEqual([{ identifier: region, latitude: 41.6973, longitude: 44.8015, radius: 100 }]);
  });

  test('stops geofencing when "always" access is revoked or location services are off, and when no shift is left', async () => {
    const { agent, location } = await setup();
    await expect(agent.plan(ids.org, [todayShift()], [fenced()])).resolves.toBe('monitoring');
    location.state.status = { access: 'whenInUse', canAskAgain: true };
    await expect(agent.syncMonitoring()).resolves.toBe('noAccess');
    expect(location.state.regions).toEqual([]);
    location.state.status = { access: 'always', canAskAgain: true };
    await expect(agent.syncMonitoring()).resolves.toBe('monitoring');
    location.state.servicesEnabled = false;
    await expect(agent.syncMonitoring()).resolves.toBe('noAccess');
    expect(location.state.regions).toEqual([]);
    location.state.servicesEnabled = true;
    await expect(agent.plan(ids.org, [todayShift({ response: 'declined' })], [fenced()])).resolves.toBe('idle');
    await expect(agent.plan(ids.org, [todayShift()], [fenced({ latitude: null, longitude: null })])).resolves.toBe('idle');
  });

  test('calls the OS only when the watched regions change (registering reports every region again)', async () => {
    const { agent, location } = await setup();
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.syncMonitoring();
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    expect(location.state.monitorCalls).toBe(1);
    await agent.plan(ids.org, [todayShift()], [fenced({ geofenceRadius: 150 })]);
    expect(location.state.monitorCalls).toBe(2);
  });

  test('reports a failure to register geofences instead of throwing', async () => {
    const { agent, location } = await setup();
    (location.service.monitor as jest.Mock).mockRejectedValueOnce(new Error('GEOFENCE_NOT_AVAILABLE'));
    await expect(agent.plan(ids.org, [todayShift()], [fenced()])).resolves.toBe('failed');
  });
});

describe('arrival', () => {
  test('records a pending clock-in with the arrival position and asks to start the shift', async () => {
    const { agent, api, notifications, clock } = await setup();
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    expect(api.sent('POST', `/shifts/${ids.shift}/clock-events`)).toHaveLength(0);
    expect(notifications.shown[0]).toMatchObject({
      id: notificationIds.arrival(ids.shift), title: "You've arrived at Rustaveli",
      data: { source: 'geofence', type: 'arrival', shiftId: ids.shift, organizationId: ids.org },
      actions: [{ id: START_SHIFT_ACTION, title: 'Start shift' }],
    });
    expect(notifications.scheduled[0]).toMatchObject({ at: clock.now + AUTO_CONFIRM_MS, notification: { id: notificationIds.autoStart(ids.shift) } });
    await expect(agent.pendingArrival(ids.shift)).resolves.toMatchObject({
      kind: 'in', occurredAt: new Date(clock.now).toISOString(), latitude: 41.6973, longitude: 44.8015, confirmed: false,
    });
  });

  test('"Start shift" sends a geofence clock-in with the arrival time and position, once', async () => {
    const { agent, api, notifications, clock } = await setup();
    api.post('/shifts/:id/clock-events', () => clocked('in'));
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    const arrivedAt = new Date(clock.now).toISOString();
    clock.now += 3 * 60e3;
    await expect(agent.confirmArrival(ids.shift)).resolves.toMatchObject({ accepted: true });
    const [sent] = api.sent('POST', `/shifts/${ids.shift}/clock-events`);
    expect(sent.body).toEqual({
      kind: 'in', source: 'geofence', occurredAt: arrivedAt, deviceEventId: expect.any(String), latitude: 41.6973, longitude: 44.8015,
    });
    expect(sent.headers['X-Organization-Id']).toBe(ids.org);
    expect(sent.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(notifications.cancelled).toEqual([notificationIds.arrival(ids.shift), notificationIds.autoStart(ids.shift)]);
    // A second crossing of the same arrival (the OS repeats events) records nothing new.
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    expect(api.sent('POST', `/shifts/${ids.shift}/clock-events`)).toHaveLength(1);
    await expect(agent.confirmArrival(ids.shift)).resolves.toBeNull();
  });

  test('without an answer the arrival is sent 10 minutes later with the arrival time', async () => {
    const { agent, api, clock } = await setup();
    api.post('/shifts/:id/clock-events', () => clocked('in'));
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    const arrivedAt = new Date(clock.now).toISOString();
    clock.now += AUTO_CONFIRM_MS - 1000;
    await expect(agent.flush()).resolves.toEqual({ sent: 0, waiting: 1, retryLater: false });
    clock.now += 1000;
    await expect(agent.flush()).resolves.toEqual({ sent: 1, waiting: 0, retryLater: false });
    expect(api.sent('POST', `/shifts/${ids.shift}/clock-events`)[0].body).toMatchObject({ kind: 'in', source: 'geofence', occurredAt: arrivedAt });
  });

  test('ignores a crossing at an unknown place or outside the arrival window', async () => {
    const { agent, notifications, clock } = await setup();
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: 'somewhere-else' });
    clock.now = startsAt - 3 * 3600e3;
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    clock.now = endsAt + 60e3;
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    expect(notifications.shown).toHaveLength(0);
    await expect(agent.pendingArrival(ids.shift)).resolves.toBeNull();
  });

  test('without location permission the arrival is recorded without coordinates', async () => {
    const location = fakeLocation({ status: { access: 'always', canAskAgain: true } });
    const { agent, api } = await setup({ location });
    api.post('/shifts/:id/clock-events', () => clocked('in'));
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    location.state.status = { access: 'denied', canAskAgain: false };
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    await agent.confirmArrival(ids.shift);
    const body = api.sent('POST', `/shifts/${ids.shift}/clock-events`)[0].body;
    expect(body).not.toHaveProperty('latitude');
    expect(body).not.toHaveProperty('longitude');
    expect(location.service.currentPosition).not.toHaveBeenCalled();
  });
});

describe('departure', () => {
  test('sends an unanswered arrival first, then a geofence clock-out, and asks to confirm the hours', async () => {
    const { agent, api, notifications, clock } = await setup();
    api.post('/shifts/:id/clock-events', (request: { body: { kind: 'in' | 'out' } }) => clocked(request.body.kind));
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    // The prompt was never answered and no flush ran in between (an iPhone gets no background run for it).
    clock.now = endsAt + 5 * 60e3;
    await agent.handleCrossing({ kind: 'exit', regionId: region });
    const sent = api.sent('POST', `/shifts/${ids.shift}/clock-events`);
    expect(sent.map(request => [request.body.kind, request.body.source])).toEqual([['in', 'geofence'], ['out', 'geofence']]);
    expect(sent[1].body.occurredAt).toBe(new Date(clock.now).toISOString());
    expect(sent[1].body).toMatchObject({ latitude: 41.6973, longitude: 44.8015 });
    expect(notifications.shown.at(-1)).toMatchObject({
      id: notificationIds.departure(ids.shift), title: "You've left Rustaveli",
      data: { source: 'geofence', type: 'departure', shiftId: ids.shift, organizationId: ids.org },
    });
    // The finished shift is no longer watched.
    await agent.flush();
    await expect(agent.syncMonitoring()).resolves.toBe('idle');
  });

  test('a shift clocked in with the button still gets its geofence clock-out once the device was seen inside', async () => {
    const { agent, api, clock, notifications } = await setup();
    api.post('/shifts/:id/clock-events', () => clocked('out'));
    await agent.plan(ids.org, [todayShift({ status: 'active', timesheet: timesheet() })], [fenced()]);
    // Registering reports "outside" (clocked in on the way): not a departure.
    await agent.handleCrossing({ kind: 'exit', regionId: region });
    expect(api.requests.filter(request => request.path.includes('clock-events'))).toHaveLength(0);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    expect(notifications.shown).toHaveLength(0);
    clock.now = endsAt;
    await agent.handleCrossing({ kind: 'exit', regionId: region });
    expect(api.sent('POST', `/shifts/${ids.shift}/clock-events`).map(request => request.body.kind)).toEqual(['out']);
  });

  test('leaving again before the shift starts drops the arrival instead of clocking out', async () => {
    const { agent, api, notifications, clock } = await setup();
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    clock.now += 5 * 60e3;
    await agent.handleCrossing({ kind: 'exit', regionId: region });
    expect(api.requests.filter(request => request.path.includes('clock-events'))).toHaveLength(0);
    await expect(agent.pendingArrival(ids.shift)).resolves.toBeNull();
    expect(notifications.cancelled).toContain(notificationIds.autoStart(ids.shift));
  });

  test('a departure without a started shift is ignored', async () => {
    const { agent, api, clock } = await setup();
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    clock.now = endsAt + 3600e3;
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    await agent.handleCrossing({ kind: 'exit', regionId: region });
    expect(api.requests.filter(request => request.path.includes('clock-events'))).toHaveLength(0);
  });
});

describe('delivery', () => {
  test('keeps events while offline and resends them with the same ids', async () => {
    const { agent, api } = await setup();
    let attempts = 0;
    api.post('/shifts/:id/clock-events', () => {
      attempts += 1;
      if (attempts === 1) throw new TypeError('Network request failed');
      return clocked('in');
    });
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    await expect(agent.confirmArrival(ids.shift)).rejects.toMatchObject({ kind: 'network' });
    await expect(agent.flush()).resolves.toEqual({ sent: 1, waiting: 0, retryLater: false });
    const [first, second] = api.sent('POST', `/shifts/${ids.shift}/clock-events`);
    expect(second.body.deviceEventId).toBe(first.body.deviceEventId);
    expect(second.headers['Idempotency-Key']).toBe(first.headers['Idempotency-Key']);
  });

  test('drops an event the server refuses for good', async () => {
    const { agent, api } = await setup();
    api.post('/shifts/:id/clock-events', () => apiError(409, 'outside_shift_window'));
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    await expect(agent.confirmArrival(ids.shift)).resolves.toBeNull();
    await expect(agent.flush()).resolves.toEqual({ sent: 0, waiting: 0, retryLater: false });
  });

  test('waits on the device while nobody is signed in', async () => {
    const { agent, api, store } = await setup({ signedIn: false });
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    await expect(agent.confirmArrival(ids.shift)).rejects.toMatchObject({ kind: 'network' });
    expect(api.requests.filter(request => request.path.includes('clock-events'))).toHaveLength(0);
    expect(store.current().pending).toHaveLength(1);
  });

  test('sign-out stops geofencing and forgets the plan and unsent events', async () => {
    const { agent, location, notifications, store } = await setup();
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    await agent.clear();
    expect(location.state.regions).toEqual([]);
    expect(store.current()).toEqual({ plans: {}, pending: [] });
    expect(notifications.cancelled).toContain(notificationIds.arrival(ids.shift));
  });

  test('a missing notification permission or display failure never loses the event', async () => {
    const { agent, notifications, store } = await setup();
    (notifications.notifier.show as jest.Mock).mockRejectedValueOnce(new Error('blocked'));
    await agent.plan(ids.org, [todayShift()], [fenced()]);
    await agent.handleCrossing({ kind: 'enter', regionId: region });
    expect(store.current().pending).toHaveLength(1);
  });
});
