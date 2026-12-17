import ReactTestRenderer from 'react-test-renderer';
import { Share } from 'react-native';
import { initI18n, changeLanguage } from '../../src/i18n';
import { OwnerHomeScreen } from '../../src/screens/owner/OwnerHomeScreen';
import { LocationDetailScreen } from '../../src/screens/owner/LocationDetailScreen';
import { ManagerAssignmentScreen } from '../../src/screens/owner/ManagerAssignmentScreen';
import { OwnerApprovalsScreen } from '../../src/screens/owner/OwnerApprovalsScreen';
import { PayrollScreen } from '../../src/screens/owner/PayrollScreen';
import { EmployeePayrollDetailScreen } from '../../src/screens/owner/EmployeePayrollDetailScreen';
import { BriefingsOwnerScreen } from '../../src/screens/owner/BriefingsOwnerScreen';
import { ManagerEmployeesScreen } from '../../src/screens/manager/ManagerEmployeesScreen';
import { apiError, fakeApi, rawReply, reply } from '../support/fakeApi';
import {
  asRole, briefing, cashRequest, dashboard, financialSummary, ids, location, more, ownRecord, payPeriod, payrollList, payrollRecord,
  staffMember, staffRequest, summary,
} from '../support/fixtures';
import { press, pressExact, renderInWorkspace, textOf, typeInto } from '../support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});
afterEach(() => { jest.restoreAllMocks(); });

const owner = () => ({ memberships: [asRole('owner')] });
const invitationReply = { id: ids.invitation, token: 'secret-token-123456', url: 'https://app.ezywork.ge/invite/secret-token-123456', name: 'Luka Kapanadze',
  role: 'employee', email: 'luka@example.ge', phone: null, locationId: ids.location, positionId: null, employmentType: 'full_time',
  hourlyRate: 0, currency: 'GEL', status: 'pending', expiresAt: new Date().toISOString(), createdAt: new Date().toISOString() };

describe('OwnerHome', () => {
  test('shows month figures per location, the payroll snapshot, approvals and briefing completion', async () => {
    const api = fakeApi()
      .get('/financial-summaries', () => financialSummary())
      .get('/dashboard', () => dashboard())
      .get('/staff-requests', () => ({ items: [staffRequest()] }))
      .get('/cash-requests', () => ({ items: [cashRequest()] }));
    const { renderer, navigation } = await renderInWorkspace(OwnerHomeScreen, { api, user: owner() });
    const text = textOf(renderer);
    expect(text).toContain('25.0%');
    expect(text).toContain('₾10.0k');
    expect(text).toContain('₾2300.00 net · 4 employees');
    expect(text).toContain('Records needing attention: 1');
    expect(text).toContain('Waiting for your decision: 4');
    expect(text).toContain('1 briefings incomplete');
    expect(text).toContain('3 of 4 employees completed');
    expect(api.sent('GET', '/staff-requests')[0].query).toEqual({ status: 'pending' });
    await press(renderer, 'Rustaveli');
    expect(navigation.navigate).toHaveBeenCalledWith('LocationDetail', { locationId: ids.location });
  });
});

describe('LocationDetail and manager assignment', () => {
  test('location P&L by category with its manager', async () => {
    const api = fakeApi()
      .get('/locations/:id', () => location({ managerId: ids.manager, managerName: 'Giorgi Manager' }))
      .get('/financial-summaries', () => financialSummary());
    const { renderer } = await renderInWorkspace(LocationDetailScreen, { api, user: owner(), params: { locationId: ids.location } });
    const text = textOf(renderer);
    expect(api.sent('GET', '/financial-summaries')[0].query).toEqual({ locationId: ids.location });
    expect(text).toContain('Manager: Giorgi Manager');
    expect(text).toContain('Food sales');
    expect(text).toContain('Rent');
    expect(text).toContain('+₾4500.00');
    expect(text).toContain('Margin: 45.0%');
  });

  test('an unknown location shows the not-found state', async () => {
    const api = fakeApi().get('/locations/:id', () => apiError(404, 'not_found')).get('/financial-summaries', () => apiError(404, 'not_found'));
    const { renderer } = await renderInWorkspace(LocationDetailScreen, { api, user: owner(), params: { locationId: more.location2 } });
    expect(textOf(renderer)).toContain('Record no longer available');
  });

  test('assigns a manager to a location with PATCH /locations/:id', async () => {
    const api = fakeApi()
      .get('/locations', () => ({ items: [location()] }))
      .get('/staff', () => ({ items: [staffMember({ id: ids.manager, role: 'manager', name: 'Giorgi Manager', initials: 'GM' })] }))
      .patch('/locations/:id', request => location({ managerId: request.body.managerId, managerName: 'Giorgi Manager' }));
    const { renderer } = await renderInWorkspace(ManagerAssignmentScreen, { api, user: owner() });
    expect(api.sent('GET', '/staff')[0].query).toEqual({ role: 'manager' });
    expect(textOf(renderer)).toContain('Unassigned');
    await press(renderer, 'Rustaveli Ave 1');
    await pressExact(renderer, 'Giorgi Manager');
    await pressExact(renderer, 'Save');
    expect(api.sent('PATCH', `/locations/${ids.location}`)[0].body).toEqual({ managerId: ids.manager });
    expect(textOf(renderer)).toContain('Giorgi Manager assigned to Rustaveli');
  });
});

describe('OwnerApprovals', () => {
  test('approves a hire request and shares the invitation link; rejects a cash request with a note and key', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const api = fakeApi()
      .get('/timesheets', () => ({ items: [], counts: { pending: 0, approved: 0, rejected: 0 } }))
      .get('/swap-requests', () => ({ items: [] }))
      .get('/staff-requests', () => ({ items: [staffRequest()] }))
      .get('/cash-requests', () => ({ items: [cashRequest()] }))
      .post('/staff-requests/:id/decisions', () => ({ ...staffRequest({ status: 'approved' }), invitation: invitationReply }))
      .post('/cash-requests/:id/decisions', request => cashRequest({ status: 'rejected', decisionNote: request.body.note }));
    const { renderer } = await renderInWorkspace(OwnerApprovalsScreen, { api, user: owner() });
    await press(renderer, 'Requests (1)');
    expect(textOf(renderer)).toContain('From: Giorgi Manager');
    await press(renderer, 'Accept');
    expect(api.sent('POST', `/staff-requests/${more.staffRequest}/decisions`)[0].body).toEqual({ decision: 'approve' });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: invitationReply.url }));
    expect(textOf(renderer)).toContain('No new requests');

    await press(renderer, 'Advances (1)');
    await pressExact(renderer, 'Reject');
    await typeInto(renderer, 'Reason (optional)', 'Not this week');
    await pressExact(renderer, 'Reject');
    const sent = api.sent('POST', `/cash-requests/${more.cash}/decisions`)[0];
    expect(sent.body).toEqual({ decision: 'reject', note: 'Not this week' });
    expect(sent.headers['Idempotency-Key']).toBeTruthy();
  });
});

describe('Owner staff', () => {
  test('an owner invites directly with POST /invitations and shares the link', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const api = fakeApi()
      .get('/staff', () => ({ items: [staffMember(), staffMember({ id: ids.manager, role: 'manager', name: 'Giorgi Manager', position: null })] }))
      .get('/shifts', () => ({ items: [] }))
      .get('/staff-adjustments', () => ({ items: [], totals: { penaltyCount: 0, penaltyAmount: 0, points: 0 } }))
      .post('/invitations', () => reply(201, invitationReply));
    const { renderer } = await renderInWorkspace(ManagerEmployeesScreen, { api, user: owner() });
    expect(api.sent('GET', '/staff')[0].query).toEqual({});
    expect(textOf(renderer)).toContain('Giorgi Manager');
    expect(textOf(renderer)).toContain('Managers');
    await press(renderer, 'Add');
    await typeInto(renderer, 'Full name', 'Luka Kapanadze');
    await press(renderer, 'Phone');
    await typeInto(renderer, 'Phone number', '+995 599 11 22 33');
    await typeInto(renderer, 'Hourly rate, ₾', '12.5');
    await press(renderer, 'Create and share');
    expect(api.sent('POST', '/invitations')[0].body).toEqual({
      role: 'employee', name: 'Luka Kapanadze', locationId: ids.location, payType: 'hourly', hourlyRate: 12.5, phone: '+995599112233',
    });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining(invitationReply.url) }));
  });
});

describe('Payroll', () => {
  const payrollApi = () => fakeApi()
    .get('/pay-periods', () => ({ items: [payPeriod()] }))
    .get('/payroll-records', () => payrollList([payrollRecord(), payrollRecord({ membershipId: ids.colleague, employeeName: 'Luka Kapanadze', hasIban: false, iban: null, status: 'flagged', flags: ['no_iban'] })],
      { summary: summary({ employees: 2, missingIbanCount: 1, flaggedCount: 1 }) }));

  test('lists records with missing IBAN; closing is refused with the server reasons', async () => {
    const api = payrollApi().post('/pay-periods/:id/closure', () => reply(409, { error: {
      code: 'period_not_closable', message: 'The pay period has unresolved items',
      reasons: [{ code: 'flagged_records', count: 1 }, { code: 'missing_iban', count: 1 }],
    } }));
    const { renderer, navigation } = await renderInWorkspace(PayrollScreen, { api, user: owner() });
    let text = textOf(renderer);
    expect(text).toContain('Employees without IBAN: 1');
    expect(text).toContain('Needs attention · no IBAN');
    expect(text).toContain('Payout via bank: export the CSV');
    await pressExact(renderer, 'Close period');
    expect(textOf(renderer)).toContain('Close pay period');
    await pressExact(renderer, 'Close period');
    text = textOf(renderer);
    expect(api.sent('POST', `/pay-periods/${more.period}/closure`)).toHaveLength(1);
    expect(text).toContain('The period cannot be closed yet:');
    expect(text).toContain('Records needing attention: 1');
    expect(text).toContain('Employees who worked without an IBAN: 1');
    await press(renderer, 'Luka Kapanadze');
    expect(navigation.navigate).toHaveBeenCalledWith('EmployeePayrollDetail', { employeeId: ids.colleague, periodId: more.period });
  });

  test('closes the period and exports the CSV through the share sheet', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const csv = '"Employee","Net"\r\n"Nino Beridze","175.00"\r\n';
    let closed = false;
    const api = fakeApi()
      .get('/pay-periods', () => ({ items: [payPeriod(closed ? { status: 'closed' } : {})] }))
      .get('/payroll-records', () => payrollList([payrollRecord()], closed ? { period: payPeriod({ status: 'closed' }) } : {}))
      .post('/pay-periods/:id/closure', () => {
        closed = true;
        return { period: payPeriod({ status: 'closed' }), nextPeriod: payPeriod({ id: more.nextPeriod, isCurrent: false }), summary: summary() };
      })
      .get('/pay-periods/:id/payroll-export', () => rawReply(`\uFEFF${csv}`));
    const { renderer } = await renderInWorkspace(PayrollScreen, { api, user: owner() });
    // The bank file exists only for a closed period.
    expect(textOf(renderer)).not.toContain('Export CSV');
    await pressExact(renderer, 'Close period');
    await pressExact(renderer, 'Close period');
    expect(textOf(renderer)).toContain('Period closed · ₾175.00 to pay');
    await press(renderer, 'Export CSV');
    expect(api.sent('GET', `/pay-periods/${more.period}/payroll-export`)[0].headers.Accept).toContain('text/csv');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: csv, title: expect.stringMatching(/^payroll-.*\.csv$/) }));
  });

  test('employee payroll detail shows the breakdown and records an advance once', async () => {
    const api = fakeApi()
      .get('/payroll-records/:id', () => ({ ...ownRecord(), period: payPeriod(), from: payPeriod().startDate, to: payPeriod().endDate,
        advancesList: [{ id: more.advance, amount: 50, reason: 'Rent help', date: payPeriod().startDate, status: 'approved', approvedBy: 'Owner', createdAt: new Date().toISOString() }],
        adjustmentsList: [], tipsList: [] }))
      .post('/advances', request => reply(201, { id: more.advance, membershipId: ids.membership, employeeId: ids.membership, employeeName: 'Nino Beridze',
        locationId: ids.location, locationName: 'Rustaveli', amount: request.body.amount, reason: request.body.reason, date: payPeriod().startDate,
        status: 'approved', createdBy: 'Owner', approvedBy: 'Owner', decidedBy: 'Owner', decisionNote: null, decidedAt: null, createdAt: new Date().toISOString() }));
    const { renderer } = await renderInWorkspace(EmployeePayrollDetailScreen, { api, user: owner(), params: { employeeId: ids.membership, periodId: more.period } });
    expect(api.sent('GET', `/payroll-records/${ids.membership}`)[0].query).toEqual({ periodId: more.period });
    const text = textOf(renderer);
    expect(text).toContain('GE29NB0000000101904917');
    expect(text).toContain('Advance · Rent help');
    expect(text).toContain('APPROVED SHIFTS (1)');
    await press(renderer, 'Record advance');
    await typeInto(renderer, 'Amount (₾)', '30');
    await typeInto(renderer, 'Reason / comment', 'Taxi');
    await pressExact(renderer, 'Save');
    const sent = api.sent('POST', '/advances')[0];
    expect(sent.body).toEqual({ membershipId: ids.membership, amount: 30, reason: 'Taxi' });
    expect(sent.headers['Idempotency-Key']).toBeTruthy();
    expect(textOf(renderer)).toContain('Advance ₾30.00 recorded');
  });
});

describe('BriefingsOwner', () => {
  test('shows completion, per-employee compliance and exports the compliance CSV', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const stats = { assigned: 2, completed: 1, incomplete: 1, percent: 50 };
    const api = fakeApi()
      .get('/briefings', () => ({ items: [{ ...briefing(), myStatus: undefined, stats }], summary: { active: 1, assigned: 2, completed: 1, percent: 50 } }))
      .get('/briefings/:id/acknowledgments', () => ({ briefingId: ids.briefing, assigned: 2, completed: 1, items: [
        { membershipId: ids.membership, name: 'Nino Beridze', initials: 'NB', locationId: ids.location, locationName: 'Rustaveli', position: 'Waiter', status: 'completed', completedAt: new Date().toISOString(), latitude: null, longitude: null },
        { membershipId: ids.colleague, name: 'Luka Kapanadze', initials: 'LK', locationId: ids.location, locationName: 'Rustaveli', position: null, status: 'not_completed', completedAt: null, latitude: null, longitude: null },
      ] }))
      .get('/briefings/:id/compliance-export', () => rawReply('"Employee","Status"\r\n'));
    const { renderer } = await renderInWorkspace(BriefingsOwnerScreen, { api, user: owner() });
    expect(textOf(renderer)).toContain('1 of 2 employees completed');
    await press(renderer, 'Show employees');
    expect(textOf(renderer)).toContain('Luka Kapanadze · Rustaveli');
    await press(renderer, 'Export CSV');
    expect(api.sent('GET', `/briefings/${ids.briefing}/compliance-export`)).toHaveLength(1);
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: '"Employee","Status"\r\n' }));
  });
});
