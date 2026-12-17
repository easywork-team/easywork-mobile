import ReactTestRenderer from 'react-test-renderer';
import { TextInput } from 'react-native-paper';
import { initI18n, changeLanguage } from '../../src/i18n';
import { EmployeeHomeScreen } from '../../src/screens/employee/EmployeeHomeScreen';
import { MyScheduleScreen } from '../../src/screens/employee/MyScheduleScreen';
import { ShiftDetailScreen } from '../../src/screens/employee/ShiftDetailScreen';
import { ClockOutConfirmationScreen } from '../../src/screens/employee/ClockOutConfirmationScreen';
import { SelfCorrectionScreen } from '../../src/screens/employee/SelfCorrectionScreen';
import { EditRequestScreen } from '../../src/screens/employee/EditRequestScreen';
import { addDays, formatDay, localDay, mondayOf } from '../../src/utils/dates';
import { apiError, fakeApi, reply } from '../support/fakeApi';
import { availability, briefing, ids, ownRecord, payrollList, rewardProgress, shift, swap, timeOff, timesheet } from '../support/fixtures';
import { press, renderInWorkspace, textOf } from '../support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});

const homeApi = (shifts: unknown[]) => fakeApi()
  .get('/shifts', () => ({ items: shifts }))
  .get('/notifications/unread-count', () => ({ count: 3 }))
  .get('/briefings', () => ({ items: [briefing()], pendingCount: 1 }))
  .get('/swap-requests', () => ({ items: [swap()] }))
  .get('/time-off-requests', () => ({ items: [timeOff()] }))
  .get('/payroll-records', () => payrollList([ownRecord()]))
  .get('/reward-progress', () => rewardProgress());

describe('EmployeeHome', () => {
  test('shows today\'s shift, unread count, pending briefing, incoming swap and pending time off from the API', async () => {
    const { renderer, api } = await renderInWorkspace(EmployeeHomeScreen, { api: homeApi([shift()]) });
    const text = textOf(renderer);
    expect(text).toContain('Shift today');
    expect(text).toContain('09:00 - 17:00');
    expect(text).toContain('Rustaveli');
    expect(text).toContain('1 briefings pending');
    expect(text).toContain('Swap request from Luka Kapanadze');
    expect(text).toContain('Good');
    expect(text).toContain('Nino');
    expect(text).toContain('Notifications, 3 unread');
    const shiftsRequest = api.sent('GET', '/shifts')[0];
    expect(shiftsRequest.headers['X-Organization-Id']).toBe(ids.org);
    expect(shiftsRequest.query).toEqual({ from: addDays(localDay(), -1), to: addDays(localDay(), 14) });
    expect(api.sent('GET', '/swap-requests')[0].query).toEqual({ role: 'receiver', status: 'pending_colleague' });
  });

  test('Start shift records one manual clock-in and reuses its keys when retried after a network failure', async () => {
    const api = homeApi([shift()]);
    let attempts = 0;
    api.post('/shifts/:id/clock-events', () => {
      attempts += 1;
      if (attempts === 1) throw new TypeError('Network request failed');
      return reply(201, { eventId: ids.event, accepted: true, ignoredReason: null, duplicate: false, shift: shift({ status: 'active', timesheet: timesheet() }) });
    });
    const { renderer } = await renderInWorkspace(EmployeeHomeScreen, { api });
    await press(renderer, 'Start shift');
    expect(textOf(renderer)).toContain('No connection to the server');
    await press(renderer, 'Start shift');
    const sent = api.sent('POST', `/shifts/${ids.shift}/clock-events`);
    expect(sent).toHaveLength(2);
    expect(sent[0].body).toMatchObject({ kind: 'in', source: 'manual' });
    expect(sent[0].body.deviceEventId).toBe(sent[1].body.deviceEventId);
    expect(sent[0].headers['Idempotency-Key']).toBe(sent[1].headers['Idempotency-Key']);
    expect(sent[0].headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('an active shift offers clock-out confirmation', async () => {
    const { renderer, navigation } = await renderInWorkspace(EmployeeHomeScreen, {
      api: homeApi([shift({ status: 'active', clockIn: '09:02', timesheet: timesheet() })]),
    });
    expect(textOf(renderer)).toContain('CURRENT SHIFT');
    await press(renderer, 'Confirm clock-out');
    expect(navigation.navigate).toHaveBeenCalledWith('ClockOutConfirmation', { shiftId: ids.shift });
  });
});

describe('MySchedule', () => {
  test('lists this week\'s published shifts and saves next-week preferences without dropping chosen slots', async () => {
    const nextMonday = addDays(mondayOf(localDay()), 7);
    const week = availability(nextMonday, { slots: availability(nextMonday).slots.map(s => (s.date === nextMonday && s.slotIndex === 1 ? { ...s, state: 'confirmed' } : s)) });
    const api = fakeApi()
      .get('/shifts', () => ({ items: [shift(), shift({ id: ids.shift2, date: addDays(nextMonday, 1), startTime: '16:00', endTime: '00:00' })] }))
      .get('/availability/:week', () => week)
      .put('/availability/:week', request => ({ ...week, status: 'submitted', preferredDays: request.body.preferredDays }));
    const { renderer } = await renderInWorkspace(MyScheduleScreen, { api });
    expect(textOf(renderer)).toContain('09:00 - 17:00');
    expect(textOf(renderer)).not.toContain('16:00 - 00:00');

    await press(renderer, 'Next');
    expect(textOf(renderer)).toContain('16:00 - 00:00');
    await press(renderer, 'Submit');
    await press(renderer, formatDay(addDays(nextMonday, 2), 'en', { weekday: 'short', day: 'numeric' }));
    await press(renderer, 'Submit');
    const put = api.sent('PUT', `/availability/${nextMonday}`)[0];
    expect(put.body.slots).toEqual([{ date: nextMonday, slotIndex: 1 }]);
    expect(put.body.preferredDays).toEqual([addDays(nextMonday, 2)]);
    expect(textOf(renderer)).toContain('Preferences sent to manager');
  });
});

describe('ShiftDetail', () => {
  test('confirms a pending shift', async () => {
    const api = fakeApi()
      .get('/shifts/:id', () => shift({ date: addDays(localDay(), 1) }))
      .post('/shifts/:id/responses', () => shift({ date: addDays(localDay(), 1), response: 'confirmed' }));
    const { renderer } = await renderInWorkspace(ShiftDetailScreen, { api, params: { shiftId: ids.shift } });
    await press(renderer, 'Confirm shift');
    expect(api.sent('POST', `/shifts/${ids.shift}/responses`)[0].body).toEqual({ response: 'confirmed' });
    expect(textOf(renderer)).toContain('Confirmed');
  });

  test('declining needs a reason of at least 10 characters and sends it', async () => {
    const api = fakeApi()
      .get('/shifts/:id', () => shift({ date: addDays(localDay(), 1) }))
      .post('/shifts/:id/responses', request => shift({ date: addDays(localDay(), 1), response: 'declined', declineReason: request.body.reason }));
    const { renderer } = await renderInWorkspace(ShiftDetailScreen, { api, params: { shiftId: ids.shift } });
    await press(renderer, 'Decline shift');
    const input = renderer.root.findAllByType(TextInput).find(node => node.props.label === 'Reason (minimum 10 characters)')!;
    await ReactTestRenderer.act(async () => { input.props.onChangeText('Too short'); });
    await press(renderer, 'Decline');
    expect(api.sent('POST', `/shifts/${ids.shift}/responses`)).toHaveLength(0);
    await ReactTestRenderer.act(async () => { input.props.onChangeText('Exam at university'); });
    await press(renderer, 'Decline');
    expect(api.sent('POST', `/shifts/${ids.shift}/responses`)[0].body).toEqual({ response: 'declined', reason: 'Exam at university' });
  });

  test('shows a server refusal with its translated code', async () => {
    const api = fakeApi()
      .get('/shifts/:id', () => shift({ date: addDays(localDay(), 1) }))
      .post('/shifts/:id/responses', () => apiError(409, 'already_responded'));
    const { renderer } = await renderInWorkspace(ShiftDetailScreen, { api, params: { shiftId: ids.shift } });
    await press(renderer, 'Confirm shift');
    expect(textOf(renderer)).toContain('You have already answered this shift.');
  });
});

describe('Clock-out and corrections', () => {
  test('clock-out records a manual clock-out event, then submits the timesheet with the adjustment', async () => {
    const open = shift({ status: 'active', clockIn: '09:02', timesheet: timesheet() });
    const api = fakeApi()
      .get('/shifts/:id', () => open)
      .post('/shifts/:id/clock-events', () => reply(201, {
        eventId: ids.event, accepted: true, ignoredReason: null, duplicate: false,
        shift: { ...open, timesheet: timesheet({ clockOutAt: new Date().toISOString(), clockOutSource: 'manual' }) },
      }))
      .put('/shifts/:id/timesheet', () => shift({ status: 'pending_approval' }));
    const { renderer, navigation } = await renderInWorkspace(ClockOutConfirmationScreen, { api, params: { shiftId: ids.shift } });
    await press(renderer, '+5');
    await press(renderer, 'Submit timesheet');
    const event = api.sent('POST', `/shifts/${ids.shift}/clock-events`)[0];
    expect(event.body).toMatchObject({ kind: 'out', source: 'manual' });
    expect(event.headers['Idempotency-Key']).toBeTruthy();
    const put = api.sent('PUT', `/shifts/${ids.shift}/timesheet`)[0];
    expect(put.body).toEqual({ adjustmentMinutes: 5 });
    expect(put.headers['Idempotency-Key']).toBeTruthy();
    expect(navigation.popToTop).toHaveBeenCalled();
  });

  test('self-correction restores the geofence period inside the window', async () => {
    const recordedOut = new Date(Date.now() - 3600e3);
    const auto = shift({
      status: 'auto_applied', autoApplied: true, durationMinutes: 465,
      timesheet: timesheet({
        status: 'pending', autoApplied: true, durationMinutes: 465, recordedClockInAt: new Date(recordedOut.getTime() - 480 * 60e3).toISOString(),
        recordedClockOutAt: recordedOut.toISOString(), correctionWindowEndsAt: new Date(recordedOut.getTime() + 24 * 3600e3).toISOString(),
      }),
    });
    const api = fakeApi()
      .get('/shifts/:id', () => auto)
      .post('/timesheet-corrections', () => reply(201, shift({ status: 'pending_approval', durationMinutes: 480 })));
    const { renderer, navigation } = await renderInWorkspace(SelfCorrectionScreen, { api, params: { shiftId: ids.shift } });
    expect(textOf(renderer)).toContain('7h 45m');
    expect(textOf(renderer)).toContain('8h 00m');
    await press(renderer, 'Restore full period');
    const sent = api.sent('POST', '/timesheet-corrections')[0];
    expect(sent.body).toEqual({ mode: 'restore_geofence', shiftId: ids.shift });
    expect(sent.headers['Idempotency-Key']).toBeTruthy();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('edit request sends requested times and a 20+ character explanation for manager review', async () => {
    const api = fakeApi()
      .get('/shifts/:id', () => shift({ status: 'pending_approval', clockIn: '09:10', clockOut: '17:00', durationMinutes: 470 }))
      .post('/timesheet-corrections', () => reply(201, shift({ status: 'pending_approval' })));
    const { renderer } = await renderInWorkspace(EditRequestScreen, { api, params: { shiftId: ids.shift } });
    const inputs = renderer.root.findAllByType(TextInput);
    const note = inputs.find(node => node.props.label === 'Explanation (minimum 20 characters)')!;
    const clockIn = inputs.find(node => node.props.value === '09:10')!;
    await ReactTestRenderer.act(async () => { clockIn.props.onChangeText('08:55'); note.props.onChangeText('I arrived early for the delivery'); });
    await press(renderer, 'Send correction request');
    expect(api.sent('POST', '/timesheet-corrections')[0].body).toEqual({
      mode: 'manager_review', shiftId: ids.shift, clockIn: '08:55', clockOut: '17:00', note: 'I arrived early for the delivery',
    });
  });
});
