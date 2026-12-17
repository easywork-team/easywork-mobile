/**
 * Backend additions the app follows: payout-terms consent, fixed salaries and paid payroll,
 * new notification keys, rate limits, expired sessions, suspended organizations and
 * employer-application decisions.
 */
import ReactTestRenderer from 'react-test-renderer';
import i18n, { initI18n, changeLanguage } from '../src/i18n';
import en from '../src/locales/en.json';
import ru from '../src/locales/ru.json';
import ka from '../src/locales/ka.json';
import { EarningsScreen } from '../src/screens/employee/EarningsScreen';
import { ProfileScreen } from '../src/screens/employee/ProfileScreen';
import { AccountSettingsScreen } from '../src/screens/shared/AccountSettingsScreen';
import { EmployeeDetailManagerScreen } from '../src/screens/manager/EmployeeDetailManagerScreen';
import { PayrollScreen } from '../src/screens/owner/PayrollScreen';
import { WorkspaceScreen, pickMembership } from '../src/screens/shared/WorkspaceScreen';
import { notificationText } from '../src/utils/notificationText';
import { routeForDestination } from '../src/utils/notificationRouter';
import { apiErrorMessage } from '../src/components/ApiFeedback';
import { ApiError, retryAfterSeconds } from '../src/api/client';
import { parseCurrentUser } from '../src/api/users';
import { fakeApi, reply } from './support/fakeApi';
import {
  asRole, currentUser, ids, membership, more, ownRecord, payPeriod, payrollList, payrollRecord, rewardProgress, staffMember,
} from './support/fixtures';
import { LoginScreen } from '../src/screens/auth/LoginScreen';
import { navigationMock, press, render, renderInWorkspace, signIn, testRuntime, textOf, typeInto } from './support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});

const pendingTerms = (overrides: Record<string, unknown> = {}) =>
  currentUser({ memberships: [membership({ status: 'onboarding', payoutTermsAcceptedAt: null, payoutTermsVersion: null })], ...overrides });

describe('payout terms', () => {
  test('an onboarding member with an IBAN sees the prompt and accepts with the IBAN re-entered', async () => {
    const api = fakeApi().put('/users/me/payment-details', () => currentUser());
    const { renderer, workspace } = await renderInWorkspace(AccountSettingsScreen, { api, user: pendingTerms() });
    expect(textOf(renderer)).toContain('To accept the payout terms, enter your IBAN again');
    expect(textOf(renderer)).toContain('Approved advances, fines and deductions are subtracted from the payout.');
    await typeInto(renderer, 'Payment IBAN', 'GE29NB0000000101904917');
    await press(renderer, 'Accept terms and save IBAN');
    expect(api.sent('PUT', '/users/me/payment-details')).toHaveLength(0);
    expect(textOf(renderer)).toContain('Accept the payout terms to continue.');
    await press(renderer, 'I have read and accept the payout terms');
    await press(renderer, 'Accept terms and save IBAN');
    expect(api.sent('PUT', '/users/me/payment-details')[0].body).toEqual({ iban: 'GE29NB0000000101904917', acceptPayoutTerms: true });
    expect(workspace.reloadUser).toHaveBeenCalled();
    expect(textOf(renderer)).toContain('Payout terms accepted.');
  });

  test('without pending terms the IBAN is replaced alone', async () => {
    const api = fakeApi().put('/users/me/payment-details', () => currentUser());
    const { renderer } = await renderInWorkspace(AccountSettingsScreen, { api });
    expect(textOf(renderer)).not.toContain('I have read and accept the payout terms');
    await typeInto(renderer, 'Payment IBAN', 'GE29NB0000000101904917');
    await press(renderer, 'Replace IBAN');
    expect(api.sent('PUT', '/users/me/payment-details')[0].body).toEqual({ iban: 'GE29NB0000000101904917' });
  });

  test('the profile tab prompts for the terms and opens account settings', async () => {
    const { renderer, navigation } = await renderInWorkspace(ProfileScreen, { user: pendingTerms() });
    expect(textOf(renderer)).toContain('Accept the payout terms');
    await press(renderer, 'Review terms');
    expect(navigation.navigate).toHaveBeenCalledWith('AccountSettings');
  });

  test('a manager sees pay type, salary and what keeps a person onboarding', async () => {
    const api = fakeApi()
      .get('/staff/:id', () => staffMember({ status: 'onboarding', payType: 'fixed', monthlySalary: 1500, hourlyRate: 0, payoutTermsAcceptedAt: null }))
      .get('/reward-progress', () => rewardProgress())
      .get('/shifts', () => ({ items: [] }))
      .get('/staff-adjustments', () => ({ items: [], totals: { penaltyCount: 0, penaltyAmount: 0, points: 0 } }));
    const { renderer } = await renderInWorkspace(EmployeeDetailManagerScreen, {
      api, user: { memberships: [asRole('manager')] }, params: { employeeId: ids.membership },
    });
    const text = textOf(renderer);
    expect(text).toContain('Fixed salary · ₾1500.00/month');
    expect(text).toContain('Missing: payout terms');
  });
});

describe('paid payroll and fixed salaries', () => {
  const periods = () => ({ items: [payPeriod(), payPeriod({ id: more.previousPeriod, startDate: '2026-01-01', endDate: '2026-01-14', isCurrent: false,
    status: 'paid', daysLeft: 0, paidAt: '2026-01-16T10:00:00.000Z' })] });

  test('a notification day opens its period; a paid fixed-salary record shows salary, overtime, labour alerts and the paid date', async () => {
    const paid = ownRecord({
      status: 'paid', paidAt: '2026-01-16T10:00:00.000Z', payType: 'fixed', monthlySalary: 1500, salaryAmount: 700, overtimeHours: 2,
      laborAlerts: [{ code: 'weekly_hours_exceeded', date: '2026-01-05', hours: 46, limit: 40 }],
    });
    const api = fakeApi()
      .get('/pay-periods', periods)
      .get('/payroll-records', () => payrollList([paid], { period: periods().items[1], from: '2026-01-01', to: '2026-01-14' }));
    const { renderer } = await renderInWorkspace(EarningsScreen, { api, params: { day: '2026-01-01' } });
    expect(api.sent('GET', '/payroll-records')[0].query).toEqual({ periodId: more.previousPeriod });
    const text = textOf(renderer);
    expect(text).toContain('Paid');
    expect(text).toContain('Salary/month');
    expect(text).toContain('₾1500.00');
    expect(text).toContain('Salary for these dates: ₾700.00');
    expect(text).toContain('Overtime: 2 h');
    expect(text).toContain('Paid on');
    expect(text).toContain('46 h worked (limit 40 h)');
  });

  test('the owner payroll shows a paid period and paid records and still exports', async () => {
    const period = payPeriod({ status: 'paid', closedAt: '2026-01-15T00:00:00.000Z', closedAutomatically: true, paidAt: '2026-01-16T10:00:00.000Z', daysLeft: 0 });
    const api = fakeApi()
      .get('/pay-periods', () => ({ items: [period] }))
      .get('/payroll-records', () => payrollList([payrollRecord({ status: 'paid', paidAt: '2026-01-16T10:00:00.000Z', payType: 'fixed', monthlySalary: 1500 })], { period }));
    const { renderer } = await renderInWorkspace(PayrollScreen, { api, user: { memberships: [asRole('owner')] } });
    const text = textOf(renderer);
    expect(text).toContain('Closed automatically');
    expect(text).toContain('fixed ₾1500.00/month');
    expect(text).toContain('Export CSV');
    expect(text.match(/Paid/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe('notifications', () => {
  const textFor = (language: string, key: string, params: Record<string, unknown>) =>
    notificationText(i18n.getFixedT(language), { exists: ((k: string) => i18n.exists(k, { lng: language })) as typeof i18n.exists, language }, { key, params });
  const range = { periodId: more.period, startDate: '2026-05-11', endDate: '2026-05-24' };

  test('renders the new payroll, closing and application keys', () => {
    expect(textFor('en', 'payroll.paid', { ...range, net: 420.5 })).toEqual({ title: 'Salary paid', body: 'Mon 11.05 — Sun 24.05: ₾420.50 paid' });
    expect(textFor('en', 'pay_period.closed', { ...range, net: 100, automatic: true }).body).toBe('Mon 11.05 — Sun 24.05: ₾100.00 to be paid (closed automatically)');
    expect(textFor('en', 'pay_period.closed', { ...range, net: 100, automatic: false }).body).toBe('Mon 11.05 — Sun 24.05: ₾100.00 to be paid');
    expect(textFor('en', 'pay_period.auto_close_blocked', { ...range, reasons: [{ code: 'pending_timesheets', count: 2 }, { code: 'new_reason', count: 1 }] }).body)
      .toBe('Mon 11.05 — Sun 24.05: Timesheets waiting for approval: 2, Other blockers: 1');
    expect(textFor('ru', 'payroll.paid', { ...range, net: 10 }).title).toBe('Зарплата выплачена');
    expect(textFor('ka', 'employer_application.approved', { companyName: 'Cafe' }).body).toContain('Cafe');
  });

  test('every notification key the backend sends has a title in all three languages', () => {
    const keys = [
      'advance.approved', 'advance.rejected', 'advance.requested', 'advance.approved_for_employee', 'advance.rejected_for_employee',
      'briefing.published', 'briefing.overdue', 'briefing.completed', 'cash.requested', 'cash.approved', 'cash.rejected',
      'complaint.answered', 'complaint.received', 'invitation.accepted', 'invitation.declined',
      'pay_period.auto_close_blocked', 'pay_period.closed', 'payroll.paid', 'employer_application.approved',
      'payroll_adjustment.bonus', 'payroll_adjustment.fine', 'payroll_adjustment.deduction',
      'schedule.published', 'schedule.reminder', 'shift.assigned', 'shift.changed', 'shift.cancelled', 'shift.declined',
      'staff_adjustment.penalty', 'staff_adjustment.points', 'staff_request.hire', 'staff_request.dismiss', 'staff_request.approved',
      'staff_request.rejected', 'subscription.plan_change_requested', 'subscription.cancellation_requested',
      'swap.accepted', 'swap.declined', 'swap.requested', 'swap.awaiting_approval', 'swap.approved', 'swap.rejected',
      'time_off.requested', 'time_off.approved', 'time_off.rejected',
      'timesheet.approved', 'timesheet.rejected', 'timesheet.edited', 'timesheet.correction_requested',
    ];
    const at = (catalog: unknown, key: string) => key.split('.').reduce<any>((node, part) => node?.[part], (catalog as any).notifications.text);
    for (const catalog of [en, ru, ka]) for (const key of keys) expect([key, typeof at(catalog, key)?.title]).toEqual([key, 'string']);
  });

  test('payroll.paid opens the earnings of its period; an approved application opens the owner home', () => {
    expect(routeForDestination('employee', { kind: 'earnings', id: '2026-05-11' }))
      .toEqual({ name: 'EmployeeTabs', params: { screen: 'EarningsTab', params: { day: '2026-05-11' } } });
    expect(routeForDestination('employee', { kind: 'earnings' })).toEqual({ name: 'EmployeeTabs', params: { screen: 'EarningsTab' } });
    expect(routeForDestination('owner', { kind: 'organization', id: ids.org })).toEqual({ name: 'OwnerTabs', params: { screen: 'OwnerHome' } });
    expect(routeForDestination('manager', { kind: 'organization', id: ids.org })).toBeNull();
  });
});

describe('errors', () => {
  const t = i18n.getFixedT('en');

  test('rate limits say how long to wait, from the envelope or the Retry-After header', () => {
    const body = new ApiError('http', 429, 'rate_limited', [], undefined, 'Too many', { retryAfterSeconds: 125 });
    expect(retryAfterSeconds(body)).toBe(125);
    expect(apiErrorMessage(t, body)).toBe('Too many attempts. Try again in 3 min.');
    expect(apiErrorMessage(t, new ApiError('http', 429, 'rate_limited', [], 20))).toBe('Too many attempts. Try again in 1 min.');
    expect(apiErrorMessage(t, new ApiError('http', 429, 'rate_limited'))).toBe('Too many attempts. Wait a moment and try again.');
    expect(apiErrorMessage(i18n.getFixedT('ru'), body)).toBe('Слишком много попыток. Попробуйте снова через 3 мин.');
  });

  test('sign-in shows how long a rate limit lasts', async () => {
    const { runtime, api } = testRuntime();
    api.post('/auth/sessions', () => reply(429, { error: { code: 'rate_limited', message: 'Too many', retryAfterSeconds: 600 } }));
    const renderer = await render(<LoginScreen navigation={navigationMock() as never} />, runtime);
    await typeInto(renderer, 'Email or phone', 'nino@example.ge');
    await typeInto(renderer, 'Password', 'secret');
    await press(renderer, 'Log in');
    expect(textOf(renderer)).toContain('Try again in 10 min.');
  });

  test('onboarding and suspension codes have their own messages', () => {
    expect(apiErrorMessage(t, new ApiError('http', 409, 'employee_onboarding_incomplete'))).toContain('has not finished onboarding');
    expect(apiErrorMessage(t, new ApiError('http', 403, 'organization_suspended'))).toContain('suspended');
  });

  test('a stored session past its lifetime restores as expired', async () => {
    const { runtime, api, stores } = testRuntime();
    await stores.refresh.write('refresh-token-old');
    api.post('/auth/session-refreshes', () => reply(401, { error: { code: 'session_expired', message: 'Session expired' } }));
    await expect(runtime.session.restore()).resolves.toBe('expired');
    expect(stores.refresh.value).toBeNull();
  });
});

describe('organizations and employer applications', () => {
  test('the only organization that is not suspended is chosen by default', () => {
    const user = parseCurrentUser(currentUser({ memberships: [
      membership({ organizationStatus: 'suspended' }),
      membership({ organizationId: ids.org2, membershipId: ids.membership2, organizationName: 'Batumi Bar' }),
    ] }));
    expect(pickMembership(user, undefined, undefined)?.organizationId).toBe(ids.org2);
  });

  const workspace = async (user: Record<string, unknown>, extra: (api: ReturnType<typeof fakeApi>) => void = () => undefined) => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.get('/users/me', () => currentUser(user));
    extra(api);
    const navigation = { ...navigationMock(), setParams: jest.fn() };
    const renderer = await render(<WorkspaceScreen navigation={navigation as never} route={{ key: 'w', name: 'Workspace', params: undefined } as never} />, runtime);
    return { renderer, api, runtime };
  };

  test('a suspended organization explains itself instead of loading the role screens', async () => {
    const { renderer, api } = await workspace({ memberships: [membership({ organizationStatus: 'suspended' })] });
    expect(textOf(renderer)).toContain('Organization suspended');
    expect(textOf(renderer)).toContain('Tbilisi Cafe is suspended by EasyWork');
    expect(api.sent('GET', '/shifts')).toHaveLength(0);
  });

  test('without a membership a rejected application shows its reason and allows applying again', async () => {
    const application = {
      id: ids.invitation, status: 'rejected', createdAt: '2026-05-01T10:00:00.000Z', decidedAt: '2026-05-03T10:00:00.000Z',
      decisionReason: 'Registration number not found', organizationId: null, contactFirstName: 'Nino', contactLastName: 'Beridze',
      workEmail: 'nino@example.ge', phone: '+995599123456', companyName: 'Nino LLC', registrationNumber: '404', address: 'Tbilisi',
      country: 'Georgia', industry: 'Cafe',
    };
    const { renderer } = await workspace({ memberships: [] }, api => api.get('/employer-applications/mine', () => ({ items: [application] })));
    const text = textOf(renderer);
    expect(text).toContain('Nino LLC');
    expect(text).toContain('Rejected');
    expect(text).toContain('Reason: Registration number not found');
    expect(text).toContain('Apply again');
  });

  test('a submitted application is shown as under review and cannot be sent twice', async () => {
    const { renderer } = await workspace({ memberships: [] }, api => api.get('/employer-applications/mine', () => ({ items: [{
      id: ids.invitation, status: 'submitted', createdAt: '2026-05-01T10:00:00.000Z', decidedAt: null, decisionReason: null, organizationId: null,
      contactFirstName: 'Nino', contactLastName: 'Beridze', workEmail: 'nino@example.ge', phone: '+995599123456', companyName: 'Nino LLC',
      registrationNumber: '404', address: 'Tbilisi', country: 'Georgia', industry: 'Cafe',
    }] })));
    expect(textOf(renderer)).toContain('Under review');
    expect(textOf(renderer)).not.toContain('Apply as an employer');
  });
});
