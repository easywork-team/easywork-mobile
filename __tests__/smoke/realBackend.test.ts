/**
 * End-to-end check of the app's API modules against a running NestJS backend.
 * Skipped unless EASYWORK_SMOKE_API_URL is set, e.g.
 *   EASYWORK_SMOKE_API_URL=http://127.0.0.1:3200 npx jest __tests__/smoke
 * Owner-only setup (organization, invitation, shift, publication, briefing)
 * goes through the same ApiClient; everything the employee does uses the
 * app's own modules exactly as the screens call them.
 */
import { ApiClient, FetchLike } from '../../src/api/client';
import { createRuntime, AppRuntime, signOut } from '../../src/runtime/runtime';
import { memoryStore } from '../../src/auth/secureStore';
import { randomId } from '../../src/api/ids';
import {
  cancelTimeOff, getAvailability, getShift, listShifts, listTimeOff, recordClockEvent, replaceAvailability, requestTimeOff,
  respondToShift, submitTimesheet,
} from '../../src/api/schedule';
import { acknowledgeBriefing, fileComplaint, getBriefing, listBriefings, listComplaintRecipients, listComplaints } from '../../src/api/briefings';
import { listNotifications, markAllNotificationsRead, markNotificationRead, unreadNotificationCount } from '../../src/api/notifications';
import { decideTimeOff, decideTimesheet, getTimeOff, listAttendanceAlerts, listTimesheets } from '../../src/api/schedule';
import {
  closePayPeriod, closureReasons, createAdvance, createCashRequest, createStaffAdjustment, currentPayPeriod, decideCashRequest,
  exportPayrollCsv, getDashboard, getFinancialSummary, getPayrollDetail, getRewardProgress, listAdvances, listCashRequests, listPayPeriods,
  listPayrollRecords, listStaffAdjustments, myEarnings, updateRewardPolicy,
} from '../../src/api/payroll';
import {
  assignLocationManager, createInvitation, createStaffRequest, decideStaffRequest, getLocation, getStaffMember, listLocations, listStaff, listStaffRequests,
} from '../../src/api/staff';
import { listBriefingsOverview, listAcknowledgments, exportBriefingCompliance } from '../../src/api/briefings';

declare const process: { env: Record<string, string | undefined> };
declare const require: (id: string) => unknown;

type NodeResponse = { statusCode?: number; headers: Record<string, string | string[] | undefined>; on(event: string, listener: (chunk?: Uint8Array) => void): void };
type NodeRequest = { on(event: 'error', listener: (error: Error) => void): void; destroy(error: Error): void; write(body: string): void; end(): void };
type NodeHttp = { request(url: string, options: { method: string; headers: Record<string, string> }, callback: (response: NodeResponse) => void): NodeRequest };

const baseUrl = process.env.EASYWORK_SMOKE_API_URL;
const suite = baseUrl ? describe : describe.skip;

/** Node's http as the app's fetch boundary (the RN Jest environment replaces global fetch). */
const nodeFetch: FetchLike = (input, init) => new Promise((resolve, reject) => {
  const http = require('http') as NodeHttp;
  const request = http.request(input, { method: init.method, headers: init.headers }, response => {
    const chunks: Uint8Array[] = [];
    response.on('data', chunk => { if (chunk) chunks.push(chunk); });
    response.on('end', () => {
      const { Buffer } = require('buffer') as { Buffer: { concat(list: Uint8Array[]): { toString(encoding: string): string } } };
      const text = Buffer.concat(chunks).toString('utf8');
      const status = response.statusCode ?? 0;
      resolve({ ok: status >= 200 && status < 300, status, text: async () => text,
        headers: { get: name => { const value = response.headers[name.toLowerCase()]; return Array.isArray(value) ? value[0] : value ?? null; } } });
    });
  });
  request.on('error', reject);
  init.signal.addEventListener('abort', () => request.destroy(new Error('aborted')));
  if (init.body) request.write(init.body);
  request.end();
});

const runtimeFor = () => createRuntime(baseUrl!, { refresh: memoryStore(), invitation: memoryStore() }, { fetch: nodeFetch, timeoutMs: 20000 });
const tbilisiDay = (offsetDays = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit' })
  .format(new Date(Date.now() + offsetDays * 86400e3));
const mondayOf = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
};

suite('real backend smoke', () => {
  jest.setTimeout(120000);
  const run = Date.now().toString(36);
  let owner: AppRuntime;
  let employee: AppRuntime;
  let manager: AppRuntime;
  beforeAll(() => { owner = runtimeFor(); employee = runtimeFor(); manager = runtimeFor(); });
  const ownerCall = <T>(path: string, body?: unknown, method: 'GET' | 'POST' = body === undefined ? 'GET' : 'POST') =>
    owner.tenant.request<T>(path, { method, body });
  let locationId = '';
  let inviteToken = '';
  let shiftId = '';
  let briefingId = '';

  const register = async (runtime: AppRuntime, who: string) => {
    await runtime.session.signIn(() => runtime.auth.register({
      firstName: who, lastName: 'Smoke', email: `${who.toLowerCase()}-${run}@example.ge`, password: 'smoke-password-1', language: 'en',
    }));
    return runtime.users.me();
  };

  test('owner registers, creates an organization with a location and invites an employee', async () => {
    const me = await register(owner, 'Owner');
    expect(me.memberships).toEqual([]);
    const created = await owner.session.authorized(accessToken => owner.client.request<{ organization: { id: string }; location: { id: string } }>('/organizations', {
      method: 'POST', accessToken, body: { name: `Smoke Cafe ${run}`, firstLocation: { name: 'Rustaveli', shiftsPerDay: 3, shiftDuration: 8 } },
    }), { replay: false });
    locationId = created.location.id;
    const ownerMe = await owner.users.me();
    expect(ownerMe.memberships[0]).toMatchObject({ organizationId: created.organization.id, role: 'owner' });
    owner.tenant.select(ownerMe.memberships[0]);
    const invite = await ownerCall<{ token: string }>('/invitations', {
      role: 'employee', name: 'Nino Smoke', email: `employee-${run}@example.ge`, locationId, hourlyRate: 12.5,
    });
    inviteToken = invite.token;
    expect(inviteToken.length).toBeGreaterThan(10);
  });

  test('employee registers, reads the invitation publicly and accepts it with a Georgian IBAN and the payout terms', async () => {
    const offer = await employee.invitations.byToken(inviteToken);
    expect(offer).toMatchObject({ status: 'pending', organizationName: `Smoke Cafe ${run}`, locationName: 'Rustaveli', hourlyRate: 12.5,
      payType: 'hourly', monthlySalary: null });
    await register(employee, 'Employee');
    const accepted = await employee.invitations.accept(inviteToken, { iban: 'GE29NB0000000101904917', acceptPayoutTerms: true });
    // Name, email, the IBAN given on acceptance and the accepted payout terms complete onboarding at once.
    expect(accepted.membershipStatus).toBe('active');
    // Phones are unique per user, so every run uses its own.
    const me = await employee.users.update({ phone: `+99559${String(Date.now()).slice(-7)}`, residence: 'Tbilisi' });
    const membership = me.memberships.find(m => m.organizationId === accepted.organizationId)!;
    expect(membership).toMatchObject({ role: 'employee', locationIds: [locationId], organizationStatus: 'active', payoutTermsVersion: expect.any(String) });
    expect(membership.payoutTermsAcceptedAt).toEqual(expect.any(String));
    expect(me.platformOperator).toBe(false);
    expect(me.hasIban).toBe(true);
    employee.tenant.select(membership);
    await expect(employee.invitations.byToken(inviteToken)).resolves.toMatchObject({ status: 'accepted' });
  });

  test('owner schedules and publishes a shift; the employee sees, confirms, clocks in and out and submits the timesheet', async () => {
    const membershipId = employee.tenant.current()!.membershipId;
    const today = tbilisiDay();
    const shift = await ownerCall<{ id: string; publication: string }>('/shifts', { membershipId, date: today, startTime: '00:00', endTime: '23:00' });
    expect(shift.publication).toBe('draft');
    shiftId = shift.id;
    await ownerCall(`/locations/${locationId}/schedule-weeks/${mondayOf(today)}/publication`, {});

    const mine = await listShifts(employee.tenant, { from: today, to: today });
    expect(mine.map(s => s.id)).toEqual([shiftId]);
    expect(mine[0]).toMatchObject({ status: 'scheduled', response: 'pending', locationName: 'Rustaveli' });
    await expect(respondToShift(employee.tenant, shiftId, { response: 'confirmed' }, randomId())).resolves.toMatchObject({ response: 'confirmed' });

    const clockKey = randomId();
    const deviceEventId = randomId();
    const clockIn = await recordClockEvent(employee.tenant, shiftId, { kind: 'in', source: 'manual', deviceEventId }, clockKey);
    expect(clockIn).toMatchObject({ accepted: true, duplicate: false, shift: { status: 'active' } });
    const replayed = await recordClockEvent(employee.tenant, shiftId, { kind: 'in', source: 'manual', deviceEventId }, clockKey);
    expect(replayed.eventId).toBe(clockIn.eventId);

    const clockOut = await recordClockEvent(employee.tenant, shiftId, {
      kind: 'out', source: 'manual', deviceEventId: randomId(), occurredAt: new Date(Date.now() + 1000).toISOString(),
    }, randomId());
    expect(clockOut.accepted).toBe(true);
    const submitted = await submitTimesheet(employee.tenant, shiftId, 0, randomId());
    expect(submitted.status).toBe('pending_approval');
    expect((await getShift(employee.tenant, shiftId)).timesheet?.status).toBe('pending');
  });

  test('employee submits availability for next week', async () => {
    const nextMonday = mondayOf(tbilisiDay(7));
    const week = await getAvailability(employee.tenant, nextMonday);
    expect(week).toMatchObject({ status: 'draft', slotsPerDay: 3, maxSelections: 5 });
    const saved = await replaceAvailability(employee.tenant, nextMonday, { preferredDays: [nextMonday], slots: [{ date: nextMonday, slotIndex: 1 }], note: 'Mornings off' });
    expect(saved.status).toBe('submitted');
    expect(saved.slots.find(s => s.date === nextMonday && s.slotIndex === 1)?.state).toBe('confirmed');
  });

  test('employee requests time off, sees it and cancels it', async () => {
    const created = await requestTimeOff(employee.tenant, { type: 'vacation', startDate: tbilisiDay(20), endDate: tbilisiDay(22), note: 'Trip' }, randomId());
    expect(created).toMatchObject({ status: 'pending', days: 3 });
    expect((await listTimeOff(employee.tenant)).map(r => r.id)).toContain(created.id);
    await cancelTimeOff(employee.tenant, created.id);
    expect((await listTimeOff(employee.tenant)).map(r => r.id)).not.toContain(created.id);
  });

  test('owner publishes a briefing; the employee acknowledges every checklist item', async () => {
    const draft = await ownerCall<{ id: string }>('/briefings', { title: 'Food safety', content: 'Wash hands.', checklist: ['Hands', 'Gloves'], locationIds: [locationId] });
    briefingId = draft.id;
    await ownerCall(`/briefings/${briefingId}/publication`, {});
    const listed = await listBriefings(employee.tenant);
    expect(listed.pendingCount).toBe(1);
    const briefing = await getBriefing(employee.tenant, briefingId);
    const result = await acknowledgeBriefing(employee.tenant, briefingId, { checklistItemIds: briefing.checklist.map(c => c.id) }, randomId());
    expect(result.completedAt).toBeTruthy();
    expect((await getBriefing(employee.tenant, briefingId)).myStatus).toBe('completed');
  });

  test('employee complains to the owner and reads notifications', async () => {
    const recipients = await listComplaintRecipients(employee.tenant);
    expect(recipients[0]).toMatchObject({ level: 'senior_manager' });
    await fileComplaint(employee.tenant, { recipientId: recipients[0].id, text: 'Smoke test complaint text' });
    expect((await listComplaints(employee.tenant))[0].text).toBe('Smoke test complaint text');

    const page = await listNotifications(employee.tenant);
    expect(page.items.map(n => n.type)).toEqual(expect.arrayContaining(['schedule_published', 'briefing_published']));
    expect(page.unreadCount).toBeGreaterThan(0);
    const read = await markNotificationRead(employee.tenant, page.items[0].id);
    expect(read.read).toBe(true);
    await markAllNotificationsRead(employee.tenant);
    expect(await unreadNotificationCount(employee.tenant)).toBe(0);
    const ownerPage = await listNotifications(owner.tenant);
    expect(ownerPage.items.map(n => n.type)).toEqual(expect.arrayContaining(['invitation_accepted', 'complaint_received']));
  });

  test('owner invites a manager and assigns them to the location; the manager then sees it', async () => {
    const invite = await createInvitation(owner.tenant, { role: 'manager', name: 'Giorgi Smoke', email: `manager-${run}@example.ge`, locationId, payType: 'hourly' });
    expect(invite.url).toContain(invite.token);
    await register(manager, 'Manager');
    // Without the payout terms the membership waits in onboarding, even with an IBAN.
    const accepted = await manager.invitations.accept(invite.token, { iban: 'GE29NB0000000101904917' });
    expect(accepted.membershipStatus).toBe('onboarding');
    let me = await manager.users.me();
    expect(me.memberships[0]).toMatchObject({ status: 'onboarding', payoutTermsAcceptedAt: null });
    // Accepting later goes with the IBAN on the payment-details replacement.
    me = await manager.users.replacePaymentDetails('GE29NB0000000101904917', { acceptPayoutTerms: true });
    expect(me.memberships[0]).toMatchObject({ role: 'manager', locationIds: [], status: 'active' });
    expect(me.memberships[0].payoutTermsAcceptedAt).toEqual(expect.any(String));
    const managerStaff = (await listStaff(owner.tenant, { role: 'manager' })).find(person => person.name === 'Manager Smoke')!;
    const assigned = await assignLocationManager(owner.tenant, locationId, managerStaff.id);
    expect(assigned).toMatchObject({ managerId: managerStaff.id, managerName: 'Manager Smoke' });
    expect((await getLocation(owner.tenant, locationId)).managerId).toBe(managerStaff.id);
    me = await manager.users.me();
    expect(me.memberships[0].locationIds).toEqual([locationId]);
    manager.tenant.select(me.memberships[0]);
    expect(await listAttendanceAlerts(manager.tenant)).toEqual(expect.any(Array));
  });

  test('closing the period is refused while the timesheet is pending; the manager approves it and the employee sees the pay', async () => {
    const period = await currentPayPeriod(owner.tenant);
    const refused = await closePayPeriod(owner.tenant, period.id, randomId()).then(() => null, error => error);
    expect(refused).toMatchObject({ status: 409, code: 'period_not_closable' });
    expect(closureReasons(refused)).toEqual(expect.arrayContaining([{ code: 'pending_timesheets', count: 1 }]));

    const queue = await listTimesheets(manager.tenant, { status: 'pending' });
    expect(queue.items.map(item => item.shiftId)).toEqual([shiftId]);
    const key = randomId();
    const approved = await decideTimesheet(manager.tenant, shiftId, { decision: 'approve', note: 'Smoke ok' }, key);
    expect(approved.timesheet?.status).toBe('approved');
    // The same key replays the stored result instead of failing as already decided.
    await expect(decideTimesheet(manager.tenant, shiftId, { decision: 'approve', note: 'Smoke ok' }, key)).resolves.toMatchObject({ id: shiftId });

    const earnings = await myEarnings(employee.tenant);
    expect(earnings.period?.id).toBe(period.id);
    expect(earnings.record).toMatchObject({ approvedShifts: 1, pendingTimesheets: 0 });
    expect(earnings.record!.lineItems.map(item => item.category)).toContain('base_pay');
    expect(earnings.record!.categories.map(c => c.category)).toEqual(['base_pay', 'bonus', 'penalty', 'advance', 'tip', 'adjustment']);
  });

  test('owner records an advance; manager assigns a penalty and points; both show in pay and rewards', async () => {
    const membershipId = employee.tenant.current()!.membershipId;
    const advance = await createAdvance(owner.tenant, { membershipId, amount: 25, reason: 'Smoke advance' }, randomId());
    expect(advance).toMatchObject({ status: 'approved', amount: 25 });
    const penalty = await createStaffAdjustment(manager.tenant, { kind: 'penalty', membershipId, amount: 5, comment: 'Smoke penalty' }, randomId());
    expect(penalty).toMatchObject({ kind: 'penalty', amount: 5 });
    await createStaffAdjustment(manager.tenant, { kind: 'points', membershipId, points: 3, comment: 'Smoke points' }, randomId());

    const detail = await getPayrollDetail(owner.tenant, membershipId);
    expect(detail.advances).toBe(25);
    expect(detail.penalties).toBe(5);
    expect(detail.advancesList.map(a => a.reason)).toContain('Smoke advance');
    expect(detail.iban).toBe('GE29NB0000000101904917');
    const own = await myEarnings(employee.tenant);
    expect(own.record!.categories.find(c => c.category === 'advance')!.total).toBe(-25);

    const progress = await getRewardProgress(manager.tenant, membershipId);
    expect(progress).toMatchObject({ autoPoints: 1, manualPoints: 3, totalPoints: 4, penaltiesThisMonth: { count: 1, amount: 5 } });
    await expect(getRewardProgress(employee.tenant)).resolves.toMatchObject({ totalPoints: 4 });
  });

  test('manager asks for a hire and for cash; the owner decides both', async () => {
    const request = await createStaffRequest(manager.tenant, {
      type: 'hire', candidateName: 'Luka Smoke', candidateEmail: `luka-${run}@example.ge`, locationId, payType: 'fixed', monthlySalary: 1500, comment: 'Weekend',
    });
    expect(request).toMatchObject({ status: 'pending', invitation: null, payType: 'fixed', monthlySalary: 1500 });
    // A fixed salary takes no hourly rate above 0.
    await expect(createStaffRequest(manager.tenant, {
      type: 'hire', candidateName: 'Bad Smoke', locationId, payType: 'fixed', monthlySalary: 1500, hourlyRate: 10, comment: '',
    } as never)).rejects.toMatchObject({ status: 422 });
    const pending = await listStaffRequests(owner.tenant, { status: 'pending' });
    expect(pending.map(r => r.id)).toContain(request.id);
    const decided = await decideStaffRequest(owner.tenant, request.id, { decision: 'approve' });
    expect(decided.status).toBe('approved');
    expect(decided.invitation?.url).toBeTruthy();

    const cash = await createCashRequest(manager.tenant, { amount: 40, comment: 'Smoke supplies' }, randomId());
    expect(cash).toMatchObject({ status: 'pending', locationName: 'Rustaveli' });
    const ownerView = await listCashRequests(owner.tenant, { status: 'pending' });
    expect(ownerView.map(c => c.id)).toContain(cash.id);
    const rejected = await decideCashRequest(owner.tenant, cash.id, { decision: 'reject', note: 'Next week' }, randomId());
    expect(rejected).toMatchObject({ status: 'rejected', decisionNote: 'Next week' });
    expect((await listCashRequests(manager.tenant))[0]).toMatchObject({ id: cash.id, status: 'rejected' });
  });

  test('manager decides time off with coverage, changes the reward policy and reads staff, penalties and advances', async () => {
    const request = await requestTimeOff(employee.tenant, { type: 'personal', startDate: tbilisiDay(30), endDate: tbilisiDay(30), note: 'Exam' }, randomId());
    const detail = await getTimeOff(manager.tenant, request.id);
    expect(detail).toMatchObject({ status: 'pending', employeeName: 'Employee Smoke', coverageWarnings: [] });
    await expect(decideTimeOff(manager.tenant, request.id, { decision: 'reject', note: 'no' }, randomId())).rejects.toMatchObject({ status: 422 });
    await expect(decideTimeOff(manager.tenant, request.id, { decision: 'reject', note: 'Inventory that day' }, randomId())).resolves.toMatchObject({ status: 'rejected', managerNote: 'Inventory that day' });

    await expect(updateRewardPolicy(manager.tenant, { pointsPerMonth: 10, reportingMonths: 3 })).resolves.toEqual({ pointsPerMonth: 10, reportingMonths: 3, threshold: 30 });
    const membershipId = employee.tenant.current()!.membershipId;
    await expect(getRewardProgress(employee.tenant)).resolves.toMatchObject({ threshold: 30 });
    await expect(getStaffMember(manager.tenant, membershipId)).resolves.toMatchObject({ name: 'Employee Smoke', hasIban: true });
    const penalties = await listStaffAdjustments(employee.tenant, { kind: 'penalty' });
    expect(penalties.totals).toMatchObject({ penaltyCount: 1, penaltyAmount: 5 });
    expect((await listAdvances(owner.tenant, { membershipId })).map(a => a.amount)).toEqual([25]);
    expect((await listLocations(manager.tenant)).map(l => l.id)).toEqual([locationId]);
    expect((await listPayPeriods(owner.tenant)).some(p => p.isCurrent)).toBe(true);
  });

  test('owner reads financial summary, dashboard, payroll and briefing compliance, closes the period and exports it', async () => {
    const finance = await getFinancialSummary(owner.tenant);
    const here = finance.locations.find(l => l.locationId === locationId)!;
    expect(here.labor).toBeGreaterThanOrEqual(0);
    expect(finance.totals.revenue).toBe(0);
    const dash = await getDashboard(owner.tenant);
    expect(dash.payroll).toMatchObject({ employeeCount: expect.any(Number) });
    expect(dash.briefings.map(b => b.id)).toContain(briefingId);

    const overview = await listBriefingsOverview(owner.tenant);
    expect(overview.items.find(b => b.id === briefingId)).toMatchObject({ completed: 1 });
    expect((await listAcknowledgments(owner.tenant, briefingId)).items[0]).toMatchObject({ name: 'Employee Smoke', status: 'completed' });
    expect(await exportBriefingCompliance(owner.tenant, briefingId)).toContain('Employee Smoke');

    const payroll = await listPayrollRecords(owner.tenant);
    expect(payroll.items.find(r => r.employeeName === 'Employee Smoke')).toMatchObject({ advances: 25, hasIban: true });
    const closed = await closePayPeriod(owner.tenant, payroll.period!.id, randomId());
    expect(closed.period.status).toBe('closed');
    expect(closed.nextPeriod.startDate > closed.period.endDate).toBe(true);
    const csv = await exportPayrollCsv(owner.tenant, payroll.period!.id);
    expect(csv.split('\r\n')[0]).toContain('Employee');
    expect(csv).toContain('Employee Smoke');
    await expect(closePayPeriod(owner.tenant, payroll.period!.id, randomId())).rejects.toMatchObject({ status: 409, code: 'period_already_closed' });

    // The owner marks it paid (web dashboard action); the employee sees a paid record and a `payroll.paid` notification.
    await ownerCall(`/pay-periods/${payroll.period!.id}/payment`, {});
    const paid = await myEarnings(employee.tenant, { periodId: payroll.period!.id });
    expect(paid.period?.status).toBe('paid');
    expect(paid.record).toMatchObject({ status: 'paid', payType: 'hourly', salaryAmount: 0, laborAlerts: expect.any(Array) });
    expect(paid.record!.paidAt).toEqual(expect.any(String));
    // Only a positive net pay is announced; the advance and penalty here can outweigh a short shift.
    const notice = (await listNotifications(employee.tenant)).items.find(n => n.key === 'payroll.paid');
    if (paid.record!.netPay > 0) expect(notice?.destination).toEqual({ kind: 'earnings', id: payroll.period!.startDate });
    else expect(notice).toBeUndefined();
  });

  test('push device registration, removal and employer application are accepted', async () => {
    await expect(employee.users.registerPushDevice(`smoke-device-token-${run}`, 'android')).resolves.toBeUndefined();
    await expect(employee.users.unregisterPushDevice(`smoke-device-token-${run}`)).resolves.toBeUndefined();
    const application = await employee.employerApplications.create({
      contactFirstName: 'Employee', contactLastName: 'Smoke', workEmail: `biz-${run}@example.ge`, phone: '+995599000222',
      companyName: 'Smoke LLC', registrationNumber: '404000000', address: 'Rustaveli 1', country: 'Georgia', industry: 'Restaurant',
    });
    expect(application).toMatchObject({ status: 'submitted', decidedAt: null, decisionReason: null, organizationId: null });
    expect((await employee.employerApplications.mine()).map(a => a.id)).toContain(application.id);
  });

  test('refresh rotates, a reused refresh token is rejected, and logout revokes the session', async () => {
    const before = await employee.users.me();
    await employee.session.refresh();
    await expect(employee.users.me()).resolves.toMatchObject({ id: before.id });

    const stolen = await owner.session.refresh();
    const replay = new ApiClient(baseUrl!, 20000, nodeFetch);
    await owner.session.refresh();
    await expect(replay.request('/auth/session-refreshes', { method: 'POST', body: { refreshToken: stolen.refreshToken } }))
      .rejects.toMatchObject({ status: 401, code: 'invalid_refresh' });

    await expect(signOut(employee)).resolves.toMatchObject({ serverConfirmed: true });
    expect(employee.session.hasSession()).toBe(false);
  });
});
