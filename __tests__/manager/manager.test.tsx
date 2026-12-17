import ReactTestRenderer from 'react-test-renderer';
import { Linking } from 'react-native';
import { initI18n, changeLanguage } from '../../src/i18n';
import { ManagerHomeScreen } from '../../src/screens/manager/ManagerHomeScreen';
import { ApprovalsScreen } from '../../src/screens/manager/ApprovalsScreen';
import { TimesheetDetailScreen } from '../../src/screens/manager/TimesheetDetailScreen';
import { TimeOffDetailScreen } from '../../src/screens/manager/TimeOffDetailScreen';
import { LateArrivalsScreen } from '../../src/screens/manager/LateArrivalsScreen';
import { CashRequestScreen } from '../../src/screens/manager/CashRequestScreen';
import { ManagerEmployeesScreen } from '../../src/screens/manager/ManagerEmployeesScreen';
import { EmployeeDetailManagerScreen } from '../../src/screens/manager/EmployeeDetailManagerScreen';
import { addDays, localDay } from '../../src/utils/dates';
import { apiError, fakeApi, reply } from '../support/fakeApi';
import {
  asRole, attendanceAlert, cashRequest, ids, more, rewardProgress, shift, staffAdjustment, staffMember, staffRequest, swap,
  timeOff, timesheet, timesheetItem,
} from '../support/fixtures';
import { isDisabled, pressable, press, pressExact, renderInWorkspace, textOf, typeInto } from '../support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});

const twoLocations = [{ id: ids.location, name: 'Rustaveli' }, { id: more.location2, name: 'Vake' }];
const manager = (overrides: Record<string, unknown> = {}) => ({ memberships: [asRole('manager', overrides)] });

describe('ManagerHome', () => {
  test('shows today at the assigned locations and filters every read by the chosen location', async () => {
    const api = fakeApi()
      .get('/shifts', () => ({ items: [shift({ status: 'active' }), shift({ id: ids.shift2, employeeName: 'Luka Kapanadze', locationId: more.location2, locationName: 'Vake' })] }))
      .get('/attendance-alerts', () => ({ items: [attendanceAlert()] }))
      .get('/timesheets', () => ({ items: [timesheetItem()], counts: { pending: 4, approved: 0, rejected: 0 } }))
      .get('/time-off-requests', () => ({ items: [timeOff()] }))
      .get('/notifications/unread-count', () => ({ count: 2 }))
      .get('/cash-requests', () => ({ items: [cashRequest()] }));
    const { renderer, navigation } = await renderInWorkspace(ManagerHomeScreen, { api, user: manager({ locationIds: [ids.location, more.location2], locations: twoLocations }) });
    let text = textOf(renderer);
    expect(text).toContain('1 late arrival');
    expect(text).toContain('4 timesheets to review');
    expect(text).toContain('1 requests pending');
    expect(text).toContain('Luka Kapanadze');
    expect(text).toContain('Pending requests: 1');
    expect(api.sent('GET', '/shifts')[0].query).toEqual({ from: localDay(), to: localDay() });
    expect(api.sent('GET', '/timesheets')[0].query).toEqual({ status: 'pending' });

    await pressExact(renderer, 'Rustaveli');
    text = textOf(renderer);
    expect(text).not.toContain('Luka Kapanadze');
    expect(api.sent('GET', '/timesheets').pop()!.query).toEqual({ status: 'pending', locationId: ids.location });
    expect(api.sent('GET', '/attendance-alerts').pop()!.query).toEqual({ locationId: ids.location });

    await press(renderer, '1 late arrival');
    expect(navigation.navigate).toHaveBeenCalledWith('LateArrivals');
    await press(renderer, 'Time-off requests');
    expect(navigation.navigate).toHaveBeenCalledWith('TimeOffDetail', { requestId: ids.timeOff });
  });
});

describe('Approvals', () => {
  test('approval of overtime needs the acknowledgment and sends it with an Idempotency-Key reused on retry', async () => {
    let attempts = 0;
    const api = fakeApi()
      .get('/timesheets', () => ({ items: [timesheetItem()], counts: { pending: 1, approved: 0, rejected: 0 } }))
      .get('/swap-requests', () => ({ items: [] }))
      .post('/shifts/:id/timesheet-decisions', () => {
        attempts += 1;
        if (attempts === 1) throw new TypeError('Network request failed');
        return shift({ status: 'approved', timesheet: timesheet({ status: 'approved' }) });
      });
    const { renderer } = await renderInWorkspace(ApprovalsScreen, { api, user: manager() });
    expect(textOf(renderer)).toContain('Nino Beridze');
    await pressExact(renderer, 'Approve');
    expect(textOf(renderer)).toContain('Confirm overtime (60 min) before approval.');
    expect(isDisabled(renderer, 'Approve')).toBe(true);
    await press(renderer, 'Confirm overtime');
    await pressExact(renderer, 'Approve');
    expect(textOf(renderer)).toContain('No connection to the server');
    await pressExact(renderer, 'Approve');
    const sent = api.sent('POST', `/shifts/${ids.shift}/timesheet-decisions`);
    expect(sent).toHaveLength(2);
    expect(sent[1].body).toEqual({ decision: 'approve', overtimeAcknowledged: true });
    expect(sent[0].headers['Idempotency-Key']).toBe(sent[1].headers['Idempotency-Key']);
    expect(textOf(renderer)).toContain('All clear!');
  });

  test('rejection needs a reason of at least five characters; pending swaps are decided too', async () => {
    const api = fakeApi()
      .get('/timesheets', () => ({ items: [timesheetItem({ flags: [], overtimeMinutes: 0 })], counts: { pending: 1, approved: 0, rejected: 0 } }))
      .get('/swap-requests', () => ({ items: [swap({ status: 'pending_manager' })] }))
      .post('/shifts/:id/timesheet-decisions', () => shift({ status: 'rejected' }))
      .post('/swap-requests/:id/decisions', () => swap({ status: 'approved' }));
    const { renderer } = await renderInWorkspace(ApprovalsScreen, { api, user: manager() });
    await pressExact(renderer, 'Reject');
    await typeInto(renderer, 'Reason (required)', 'no');
    await pressExact(renderer, 'Reject');
    expect(api.sent('POST', `/shifts/${ids.shift}/timesheet-decisions`)).toHaveLength(0);
    await typeInto(renderer, 'Reason (required)', 'Left two hours early');
    await pressExact(renderer, 'Reject');
    expect(api.sent('POST', `/shifts/${ids.shift}/timesheet-decisions`)[0].body).toEqual({ decision: 'reject', note: 'Left two hours early' });
    expect(api.sent('GET', '/swap-requests')[0].query).toEqual({ status: 'pending_manager' });
    await press(renderer, 'Approve swap');
    expect(api.sent('POST', `/swap-requests/${ids.swap}/decisions`)[0].body).toEqual({ decision: 'approve' });
  });
});

describe('TimesheetDetail', () => {
  test('shows the timesheet and corrects the hours', async () => {
    const pending = shift({ status: 'pending_approval', flagReason: 'manual_entry', timesheet: timesheet({ status: 'pending', clockIn: '09:10', clockOut: '17:00', durationMinutes: 470, hoursWorked: 7.83, gross: 97.9, clockInSource: 'manual', clockOutSource: 'manual' }) });
    const api = fakeApi()
      .get('/shifts/:id', () => pending)
      .patch('/shifts/:id/timesheet', request => shift({ ...pending, timesheet: timesheet({ status: 'pending', clockIn: request.body.clockIn, clockOut: request.body.clockOut }) }));
    const { renderer } = await renderInWorkspace(TimesheetDetailScreen, { api, user: manager(), params: { shiftId: ids.shift } });
    expect(textOf(renderer)).toContain('Manual entry');
    expect(textOf(renderer)).toContain('₾97.90');
    await press(renderer, 'Edit hours');
    await typeInto(renderer, 'Clock-in', '09:00');
    await typeInto(renderer, 'Note (optional)', 'Forgot to clock in');
    await press(renderer, 'Save');
    expect(api.sent('PATCH', `/shifts/${ids.shift}/timesheet`)[0].body).toEqual({ clockIn: '09:00', clockOut: '17:00', note: 'Forgot to clock in' });
    expect(textOf(renderer)).toContain('Hours updated');
  });

  test('a missing or foreign shift shows the recovery state', async () => {
    const { renderer } = await renderInWorkspace(TimesheetDetailScreen, {
      api: fakeApi().get('/shifts/:id', () => apiError(403, 'forbidden')), user: manager(), params: { shiftId: ids.shift },
    });
    expect(textOf(renderer)).toContain('Access not available');
  });
});

describe('TimeOffDetail', () => {
  test('works through the pending queue with coverage warnings; rejection sends the reason', async () => {
    const second = 'bbbbbbbb-bbbb-4bbb-8bbb-cccccccccccc';
    const decided = new Set<string>();
    const api = fakeApi()
      .get('/time-off-requests', () => ({ items: [timeOff(), timeOff({ id: second, employeeName: 'Luka Kapanadze' })].filter(r => !decided.has(r.id)) }))
      .get('/time-off-requests/:id', (_request, params) => ({
        ...timeOff(params.id === second ? { id: second, employeeName: 'Luka Kapanadze' } : {}),
        coverageWarnings: params.id === second ? [] : [{ date: addDays(localDay(), 10), scheduled: 2, required: 3 }],
      }))
      .post('/time-off-requests/:id/decisions', (request, params) => {
        decided.add(params.id);
        return { ...timeOff({ id: params.id, status: request.body.decision === 'approve' ? 'approved' : 'rejected' }), coverageWarnings: [] };
      });
    const { renderer } = await renderInWorkspace(TimeOffDetailScreen, { api, user: manager() });
    expect(textOf(renderer)).toContain('2 pending');
    expect(textOf(renderer)).toContain('2 of 3 staff would remain scheduled');
    await pressExact(renderer, 'Approve');
    expect(api.sent('POST', `/time-off-requests/${ids.timeOff}/decisions`)[0].body).toEqual({ decision: 'approve' });
    expect(textOf(renderer)).toContain('Luka Kapanadze');
    await pressExact(renderer, 'Reject');
    await typeInto(renderer, 'Reason (required)', 'Inventory week');
    await pressExact(renderer, 'Reject');
    expect(api.sent('POST', `/time-off-requests/${second}/decisions`)[0].body).toEqual({ decision: 'reject', note: 'Inventory week' });
    expect(textOf(renderer)).toContain('All requests reviewed');
  });
});

describe('LateArrivals', () => {
  test('lists open alerts, calls through the OS and marks an alert noted', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const api = fakeApi()
      .get('/attendance-alerts', () => ({ items: [attendanceAlert()] }))
      .patch('/attendance-alerts/:id', () => attendanceAlert({ alertStatus: 'noted' }));
    const { renderer } = await renderInWorkspace(LateArrivalsScreen, { api, user: manager() });
    expect(textOf(renderer)).toContain('+35 min');
    await press(renderer, 'Call');
    expect(open).toHaveBeenCalledWith('tel:+995599123456');
    await press(renderer, 'WhatsApp');
    expect(open).toHaveBeenCalledWith('whatsapp://send?phone=995599123456');
    await press(renderer, 'Mark');
    expect(api.sent('PATCH', `/attendance-alerts/${ids.shift}`)[0].body).toEqual({ alertStatus: 'noted' });
    expect(textOf(renderer)).toContain('Everyone is on time!');
    open.mockRestore();
  });
});

describe('CashRequest', () => {
  test('creates a request once per attempt and shows it in the history', async () => {
    const api = fakeApi()
      .get('/cash-requests', () => ({ items: [cashRequest({ status: 'approved', decisionNote: 'OK', decidedBy: 'Owner Smoke' })] }))
      .post('/cash-requests', request => reply(201, cashRequest({ id: 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c2', amount: request.body.amount, comment: request.body.comment })));
    const { renderer } = await renderInWorkspace(CashRequestScreen, { api, user: manager() });
    expect(textOf(renderer)).toContain('Owner Smoke: OK');
    await typeInto(renderer, 'Amount (₾)', '45.50');
    await typeInto(renderer, 'Comment / purpose', 'Napkins');
    await press(renderer, 'Send request');
    const sent = api.sent('POST', '/cash-requests')[0];
    expect(sent.body).toEqual({ amount: 45.5, comment: 'Napkins', locationId: ids.location });
    expect(sent.headers['Idempotency-Key']).toBeTruthy();
    expect(textOf(renderer)).toContain('Request sent to owner');
    expect(textOf(renderer)).toContain('₾45.50');
  });
});

describe('Staff', () => {
  test('a manager lists the team and requests a hire from the owner', async () => {
    const api = fakeApi()
      .get('/staff', () => ({ items: [staffMember(), staffMember({ id: ids.manager, role: 'manager', name: 'Giorgi Manager' })] }))
      .get('/shifts', () => ({ items: [shift({ status: 'active' })] }))
      .get('/staff-adjustments', () => ({ items: [staffAdjustment()], totals: { penaltyCount: 1, penaltyAmount: 10, points: 0 } }))
      .post('/staff-requests', request => reply(201, { ...staffRequest({ candidateName: request.body.candidateName }), invitation: null }));
    const { renderer, navigation } = await renderInWorkspace(ManagerEmployeesScreen, { api, user: manager() });
    const text = textOf(renderer);
    expect(api.sent('GET', '/staff')[0].query).toEqual({ role: 'employee' });
    expect(text).toContain('Nino Beridze');
    expect(text).not.toContain('Giorgi Manager');
    expect(text).not.toContain('Managers');
    expect(text).toContain('09:00–17:00 · ');
    await press(renderer, 'Add');
    await typeInto(renderer, 'Full name', 'Luka Kapanadze');
    await typeInto(renderer, 'Email address', 'luka@example.ge');
    await typeInto(renderer, 'Hourly rate, ₾', '11,50');
    await typeInto(renderer, 'Comment (optional)', 'Weekend help');
    await press(renderer, 'Submit');
    expect(api.sent('POST', '/staff-requests')[0].body).toEqual({
      type: 'hire', candidateName: 'Luka Kapanadze', candidateEmail: 'luka@example.ge', locationId: ids.location, payType: 'hourly', hourlyRate: 11.5,
      comment: 'Weekend help',
    });
    expect(textOf(renderer)).toContain('Add request sent to owner');
    await press(renderer, 'Nino Beridze');
    expect(navigation.navigate).toHaveBeenCalledWith('EmployeeDetailManager', { employeeId: ids.membership });
  });

  test('a hire can offer a fixed monthly salary; server field errors are shown and onboarding gaps are flagged', async () => {
    const api = fakeApi()
      .get('/staff', () => ({ items: [staffMember({ status: 'onboarding', payoutTermsAcceptedAt: null })] }))
      .get('/shifts', () => ({ items: [] }))
      .get('/staff-adjustments', () => ({ items: [], totals: { penaltyCount: 0, penaltyAmount: 0, points: 0 } }))
      .post('/staff-requests', () => apiError(422, 'validation_failed', [{ field: 'monthlySalary', message: 'Salary is too high for this plan' }]));
    const { renderer } = await renderInWorkspace(ManagerEmployeesScreen, { api, user: manager() });
    expect(textOf(renderer)).toContain('Terms not accepted');
    await press(renderer, 'Add');
    await press(renderer, 'Fixed salary');
    await typeInto(renderer, 'Full name', 'Luka Kapanadze');
    await typeInto(renderer, 'Email address', 'luka@example.ge');
    await typeInto(renderer, 'Monthly salary (₾)', '1500');
    await press(renderer, 'Submit');
    expect(api.sent('POST', '/staff-requests')[0].body).toEqual({
      type: 'hire', candidateName: 'Luka Kapanadze', candidateEmail: 'luka@example.ge', locationId: ids.location, payType: 'fixed', monthlySalary: 1500,
      comment: '',
    });
    expect(textOf(renderer)).toContain('Salary is too high for this plan');
  });

  test('employee detail: penalty and points with idempotency keys, reward policy and a dismissal request', async () => {
    const api = fakeApi()
      .get('/staff/:id', () => staffMember())
      .get('/reward-progress', () => rewardProgress())
      .get('/shifts', () => ({ items: [] }))
      .get('/staff-adjustments', () => ({ items: [staffAdjustment()], totals: { penaltyCount: 1, penaltyAmount: 10, points: 0 } }))
      .post('/staff-adjustments', request => reply(201, staffAdjustment({ ...request.body })))
      .patch('/organizations/current/reward-policy', request => ({ pointsPerMonth: request.body.pointsPerMonth, reportingMonths: request.body.reportingMonths, threshold: 90 }))
      .post('/staff-requests', () => reply(201, { ...staffRequest({ type: 'dismiss', membershipId: ids.membership, staffName: 'Nino Beridze' }), invitation: null }));
    const { renderer } = await renderInWorkspace(EmployeeDetailManagerScreen, { api, user: manager(), params: { employeeId: ids.membership } });
    expect(api.sent('GET', '/reward-progress')[0].query).toEqual({ membershipId: ids.membership });
    expect(textOf(renderer)).toContain('nino@example.ge');
    expect(textOf(renderer)).toContain('Late for the shift');

    await press(renderer, 'Assign penalty');
    await typeInto(renderer, 'Penalty amount (₾)', '15');
    await typeInto(renderer, 'Reason / comment', 'Phone during service');
    await press(renderer, 'Assign');
    const penalty = api.sent('POST', '/staff-adjustments')[0];
    expect(penalty.body).toEqual({ kind: 'penalty', membershipId: ids.membership, amount: 15, comment: 'Phone during service' });
    expect(penalty.headers['Idempotency-Key']).toBeTruthy();
    expect(api.sent('GET', '/staff-adjustments').length).toBeGreaterThanOrEqual(2);

    await press(renderer, 'Add points');
    await typeInto(renderer, 'Point count', '3');
    await typeInto(renderer, 'Reason / comment', 'Great feedback');
    await press(renderer, 'Add');
    expect(api.sent('POST', '/staff-adjustments')[1].body).toEqual({ kind: 'points', membershipId: ids.membership, points: 3, comment: 'Great feedback' });

    await press(renderer, 'Settings');
    await press(renderer, '3 mo.');
    await typeInto(renderer, 'Target points per month', '30');
    await press(renderer, 'Save');
    expect(api.sent('PATCH', '/organizations/current/reward-policy')[0].body).toEqual({ pointsPerMonth: 30, reportingMonths: 3 });

    await press(renderer, 'Dismissal request');
    await press(renderer, 'Send request');
    expect(api.sent('POST', '/staff-requests')[0].body).toEqual({ type: 'dismiss', membershipId: ids.membership, comment: '' });
    expect(textOf(renderer)).toContain('Dismissal request sent to owner');
  });

  test('an employee outside the manager\'s locations shows the unauthorized state', async () => {
    const api = fakeApi()
      .get('/staff/:id', () => apiError(403, 'forbidden'))
      .get('/reward-progress', () => apiError(403, 'forbidden'))
      .get('/shifts', () => ({ items: [] }));
    const { renderer } = await renderInWorkspace(EmployeeDetailManagerScreen, { api, user: manager(), params: { employeeId: ids.colleague } });
    expect(textOf(renderer)).toContain('Access not available');
    expect(textOf(renderer)).not.toContain('nino@example.ge');
  });
});

test('pressable helper sanity: a disabled approve has no handler', async () => {
  const api = fakeApi().get('/timesheets', () => ({ items: [], counts: { pending: 0, approved: 0, rejected: 0 } })).get('/swap-requests', () => ({ items: [] }));
  const { renderer } = await renderInWorkspace(ApprovalsScreen, { api, user: manager() });
  expect(() => pressable(renderer, 'Approve swap')).toThrow();
});
