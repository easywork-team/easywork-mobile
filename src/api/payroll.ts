import { ApiError, segment } from './client';
import {
  bool, day, instant, items, list, num, oneOf, optInstant, optNum, optStr, record, str, uuid,
} from './contract';
import { TenantRequester } from './tenantScope';

/** Money leaves the API in GEL with two decimals; amounts here are plain numbers. */

// ─── Pay periods ─────────────────────────────────────────────────────────────

export type PayPeriod = {
  id: string;
  type: 'weekly' | 'biweekly' | 'monthly';
  startDate: string;
  endDate: string;
  days: number;
  /** `paid` is a closed period the owner marked paid. */
  status: PeriodStatus;
  isCurrent: boolean;
  daysLeft: number | null;
  closedAt: string | null;
  closedBy: string | null;
  /** Closed by the server at the end of the period rather than by an owner. */
  closedAutomatically: boolean;
  paidAt: string | null;
};

export const PERIOD_STATUSES = ['open', 'closed', 'paid'] as const;
export type PeriodStatus = typeof PERIOD_STATUSES[number];
/** Closed and paid periods are frozen; only open ones still change. */
export const isPeriodClosed = (period: Pick<PayPeriod, 'status'>) => period.status !== 'open';

export function parsePeriod(value: unknown): PayPeriod {
  const p = record(value);
  return {
    id: uuid(p.id), type: oneOf(p.type, ['weekly', 'biweekly', 'monthly'] as const), startDate: day(p.startDate), endDate: day(p.endDate),
    days: num(p.days), status: oneOf(p.status, PERIOD_STATUSES), isCurrent: bool(p.isCurrent), daysLeft: optNum(p.daysLeft),
    closedAt: optInstant(p.closedAt), closedBy: optStr(p.closedBy), closedAutomatically: bool(p.closedAutomatically), paidAt: optInstant(p.paidAt),
  };
}

/** The period containing today (created by the server on first read). */
export async function currentPayPeriod(api: TenantRequester, signal?: AbortSignal): Promise<PayPeriod> {
  return parsePeriod(await api.request('/pay-periods/current', { signal }));
}

export async function listPayPeriods(api: TenantRequester, signal?: AbortSignal): Promise<PayPeriod[]> {
  return items(await api.request('/pay-periods', { signal }), parsePeriod);
}

export type ClosureReason = { code: 'flagged_records' | 'pending_timesheets' | 'missing_iban' | string; count: number };

/** Server reasons of a refused closure (`409 period_not_closable`), or `null` for any other failure. */
export function closureReasons(error: unknown): ClosureReason[] | null {
  if (!(error instanceof ApiError) || error.code !== 'period_not_closable' || !Array.isArray(error.details.reasons)) return null;
  return error.details.reasons.flatMap(item => {
    const r = item as { code?: unknown; count?: unknown };
    return typeof r?.code === 'string' && typeof r.count === 'number' ? [{ code: r.code, count: r.count }] : [];
  });
}

/**
 * Closes a started period: freezes its records and opens the next one. The
 * server refuses (409 `period_not_closable`, see `closureReasons`) while
 * records are flagged, timesheets are pending or staff who worked lack an IBAN.
 * Closing an already closed period is refused too, so a repeat cannot double.
 */
export async function closePayPeriod(api: TenantRequester, id: string, idempotencyKey: string): Promise<{ period: PayPeriod; nextPeriod: PayPeriod; summary: PayrollSummary }> {
  const r = record(await api.request(`/pay-periods/${segment(id)}/closure`, { method: 'POST', body: {}, idempotencyKey }));
  return { period: parsePeriod(r.period), nextPeriod: parsePeriod(r.nextPeriod), summary: parseSummary(r.summary) };
}

/**
 * The bank payout file (UTF-8 CSV with a BOM): employee, location, IBAN, hours, rate, gross, advances, adjustments, tips, net.
 * Only for a closed period; an open one is refused with 409 `period_not_closed`.
 */
export async function exportPayrollCsv(api: TenantRequester, periodId: string): Promise<string> {
  const text = await api.request<unknown>(`/pay-periods/${segment(periodId)}/payroll-export`, { responseType: 'text' });
  return str(text).replace(/^\uFEFF/, '');
}

// ─── Payroll records ─────────────────────────────────────────────────────────

export const PAYROLL_STATUSES = ['draft', 'pending', 'flagged', 'approved', 'paid'] as const;
export type PayrollStatus = typeof PAYROLL_STATUSES[number];
/**
 * Georgian Labor Code alerts from worked shifts; informational only.
 * `weekly_hours_exceeded`: the Monday-based week starting `date` had more than `limit` hours.
 * `short_rest`: the working day `date` started less than `limit` hours after the previous one ended.
 */
export type LaborAlert = { code: 'weekly_hours_exceeded' | 'short_rest'; date: string; hours: number; limit: number };
export type PayrollRecord = {
  membershipId: string;
  employeeName: string;
  initials: string;
  locationId: string | null;
  locationName: string | null;
  position: string | null;
  hoursWorked: number;
  hourlyRate: number;
  grossPay: number;
  advances: number;
  bonuses: number;
  deductions: number;
  fines: number;
  penalties: number;
  adjustments: number;
  tips: number;
  netPay: number;
  approvedShifts: number;
  pendingTimesheets: number;
  status: PayrollStatus;
  flags: string[];
  hasIban: boolean;
  /** Full IBAN for owners, masked otherwise. */
  iban: string | null;
  payType: 'hourly' | 'fixed';
  /** Monthly salary in force for fixed pay; null when hourly. */
  monthlySalary: number | null;
  /** The prorated fixed salary earned in the range (part of grossPay); 0 when hourly. */
  salaryAmount: number;
  /** Approved hours beyond 8 in a single shift. */
  overtimeHours: number;
  laborAlerts: LaborAlert[];
  /** When the owner marked this record of a closed period paid. */
  paidAt: string | null;
};

export const LINE_CATEGORIES = ['base_pay', 'bonus', 'penalty', 'advance', 'tip', 'adjustment'] as const;
export type LineCategory = typeof LINE_CATEGORIES[number];
export type LineItem = { id: string; category: LineCategory; date: string; description: string; amount: number };
export type WorkedShift = {
  shiftId: string; date: string; startTime: string; endTime: string; clockIn: string | null; clockOut: string | null;
  position: string | null; locationName: string; hours: number; rate: number; amount: number; status: string;
};

/** The employee's own record with earnings extras: categorized line items, accrued and projected pay. */
export type OwnPayrollRecord = PayrollRecord & {
  accrued: number;
  projected: number;
  upcomingShiftsAmount: number;
  shifts: WorkedShift[];
  lineItems: LineItem[];
  categories: { category: LineCategory; total: number; count: number }[];
};

export type PayrollSummary = {
  employees: number; hours: number; gross: number; advances: number; adjustments: number; tips: number; net: number;
  approvedCount: number; pendingCount: number; flaggedCount: number; draftCount: number; missingIbanCount: number;
};

function parseRecord(value: unknown): PayrollRecord {
  const r = record(value);
  return {
    membershipId: uuid(r.membershipId), employeeName: str(r.employeeName), initials: str(r.initials),
    locationId: r.locationId === null ? null : uuid(r.locationId), locationName: optStr(r.locationName), position: optStr(r.position),
    hoursWorked: num(r.hoursWorked), hourlyRate: num(r.hourlyRate), grossPay: num(r.grossPay), advances: num(r.advances),
    bonuses: num(r.bonuses), deductions: num(r.deductions), fines: num(r.fines), penalties: num(r.penalties),
    adjustments: num(r.adjustments), tips: num(r.tips), netPay: num(r.netPay), approvedShifts: num(r.approvedShifts),
    pendingTimesheets: num(r.pendingTimesheets), status: oneOf(r.status, PAYROLL_STATUSES),
    flags: list(r.flags, str), hasIban: bool(r.hasIban), iban: optStr(r.iban),
    payType: oneOf(r.payType, ['hourly', 'fixed'] as const), monthlySalary: optNum(r.monthlySalary), salaryAmount: num(r.salaryAmount),
    overtimeHours: num(r.overtimeHours), paidAt: optInstant(r.paidAt),
    laborAlerts: list(r.laborAlerts, item => {
      const a = record(item);
      return { code: oneOf(a.code, ['weekly_hours_exceeded', 'short_rest'] as const), date: day(a.date), hours: num(a.hours), limit: num(a.limit) };
    }),
  };
}

const parseShiftLine = (value: unknown): WorkedShift => {
  const s = record(value);
  return {
    shiftId: uuid(s.shiftId), date: day(s.date), startTime: str(s.startTime), endTime: str(s.endTime), clockIn: optStr(s.clockIn),
    clockOut: optStr(s.clockOut), position: optStr(s.position), locationName: str(s.locationName), hours: num(s.hours),
    rate: num(s.rate), amount: num(s.amount), status: str(s.status),
  };
};

function parseOwnRecord(value: unknown): OwnPayrollRecord {
  const r = record(value);
  return {
    ...parseRecord(r),
    accrued: num(r.accrued), projected: num(r.projected), upcomingShiftsAmount: num(r.upcomingShiftsAmount),
    shifts: list(r.shifts, parseShiftLine),
    lineItems: list(r.lineItems, item => {
      const l = record(item);
      return { id: uuid(l.id), category: oneOf(l.category, LINE_CATEGORIES), date: day(l.date), description: optStr(l.description) ?? '', amount: num(l.amount) };
    }),
    categories: list(r.categories, item => {
      const c = record(item);
      return { category: oneOf(c.category, LINE_CATEGORIES), total: num(c.total), count: num(c.count) };
    }),
  };
}

function parseSummary(value: unknown): PayrollSummary {
  const s = record(value);
  return {
    employees: num(s.employees), hours: num(s.hours), gross: num(s.gross), advances: num(s.advances), adjustments: num(s.adjustments),
    tips: num(s.tips), net: num(s.net), approvedCount: num(s.approvedCount), pendingCount: num(s.pendingCount),
    flaggedCount: num(s.flaggedCount), draftCount: num(s.draftCount), missingIbanCount: num(s.missingIbanCount),
  };
}

/** A pay period id, or an explicit date range; nothing means the current period. */
export type PayrollRange = { periodId?: string } | { from: string; to: string };

/** The owner's payroll table for a period. */
export async function listPayrollRecords(api: TenantRequester, range: PayrollRange = {}, signal?: AbortSignal): Promise<{
  period: PayPeriod | null; from: string; to: string; items: PayrollRecord[]; summary: PayrollSummary;
}> {
  const r = record(await api.request('/payroll-records', { query: range, signal }));
  return {
    period: r.period === null ? null : parsePeriod(r.period), from: day(r.from), to: day(r.to),
    items: list(r.items, parseRecord), summary: parseSummary(r.summary),
  };
}

/** An employee's own earnings for a period or range (the server scopes `/payroll-records` to self). */
export async function myEarnings(api: TenantRequester, range: PayrollRange = {}, signal?: AbortSignal): Promise<{
  period: PayPeriod | null; from: string; to: string; record: OwnPayrollRecord | null;
}> {
  const r = record(await api.request('/payroll-records', { query: range, signal }));
  const own = list(r.items, parseOwnRecord);
  return { period: r.period === null ? null : parsePeriod(r.period), from: day(r.from), to: day(r.to), record: own[0] ?? null };
}

export type AdvanceItem = { id: string; amount: number; reason: string; date: string; status: string; approvedBy: string | null };
export type AdjustmentItem = { id: string; source: 'payroll' | 'staff'; type: string; amount: number; reason: string; date: string; approvedBy: string };
export type TipItem = { id: string; amount: number; note: string; date: string };
export type PayrollDetail = OwnPayrollRecord & {
  period: PayPeriod | null; from: string; to: string;
  advancesList: AdvanceItem[]; adjustmentsList: AdjustmentItem[]; tipsList: TipItem[];
};

/** One staff member's breakdown: shifts, line items, advances, adjustments and tips. */
export async function getPayrollDetail(api: TenantRequester, membershipId: string, range: PayrollRange = {}, signal?: AbortSignal): Promise<PayrollDetail> {
  const r = record(await api.request(`/payroll-records/${segment(membershipId)}`, { query: range, signal }));
  return {
    ...parseOwnRecord(r),
    period: r.period === null ? null : parsePeriod(r.period), from: day(r.from), to: day(r.to),
    advancesList: list(r.advancesList, item => {
      const a = record(item);
      return { id: uuid(a.id), amount: num(a.amount), reason: str(a.reason), date: day(a.date), status: str(a.status), approvedBy: optStr(a.approvedBy) };
    }),
    adjustmentsList: list(r.adjustmentsList, item => {
      const a = record(item);
      return { id: uuid(a.id), source: oneOf(a.source, ['payroll', 'staff'] as const), type: str(a.type), amount: num(a.amount), reason: optStr(a.reason) ?? '', date: day(a.date), approvedBy: optStr(a.approvedBy) ?? '' };
    }),
    tipsList: list(r.tipsList, item => {
      const tip = record(item);
      return { id: uuid(tip.id), amount: num(tip.amount), note: optStr(tip.note) ?? '', date: day(tip.date) };
    }),
  };
}

// ─── Advances ────────────────────────────────────────────────────────────────

export type Advance = {
  id: string; membershipId: string; employeeName: string; amount: number; reason: string; date: string;
  status: 'pending' | 'approved' | 'rejected'; createdBy: string; approvedBy: string | null; decisionNote: string | null;
};

function parseAdvance(value: unknown): Advance {
  const a = record(value);
  return {
    id: uuid(a.id), membershipId: uuid(a.membershipId), employeeName: str(a.employeeName), amount: num(a.amount), reason: str(a.reason),
    date: day(a.date), status: oneOf(a.status, ['pending', 'approved', 'rejected'] as const), createdBy: str(a.createdBy),
    approvedBy: optStr(a.approvedBy), decisionNote: optStr(a.decisionNote),
  };
}

/** An owner's advance is approved at once; a manager's waits for an owner. Deducted from the period of its date. */
export async function createAdvance(api: TenantRequester, body: { membershipId: string; amount: number; reason: string; date?: string }, idempotencyKey: string): Promise<Advance> {
  return parseAdvance(await api.request('/advances', { method: 'POST', body, idempotencyKey }));
}

export async function listAdvances(api: TenantRequester, query: { membershipId?: string; status?: Advance['status']; periodId?: string } = {}, signal?: AbortSignal): Promise<Advance[]> {
  return items(await api.request('/advances', { query, signal }), parseAdvance);
}

// ─── Staff adjustments and rewards ───────────────────────────────────────────

export type StaffAdjustment = {
  id: string; membershipId: string; employeeName: string; kind: 'penalty' | 'points'; amount: number | null; points: number | null;
  comment: string; date: string; createdBy: string; createdAt: string | null;
};

function parseStaffAdjustment(value: unknown): StaffAdjustment {
  const a = record(value);
  return {
    id: uuid(a.id), membershipId: uuid(a.membershipId), employeeName: str(a.employeeName), kind: oneOf(a.kind, ['penalty', 'points'] as const),
    amount: optNum(a.amount), points: optNum(a.points), comment: str(a.comment), date: day(a.date), createdBy: str(a.createdBy),
    createdAt: optInstant(a.createdAt),
  };
}

export async function listStaffAdjustments(api: TenantRequester, query: {
  membershipId?: string; kind?: 'penalty' | 'points'; from?: string; to?: string;
} = {}, signal?: AbortSignal): Promise<{ items: StaffAdjustment[]; totals: { penaltyCount: number; penaltyAmount: number; points: number } }> {
  const r = record(await api.request('/staff-adjustments', { query, signal }));
  const totals = record(r.totals);
  return {
    items: list(r.items, parseStaffAdjustment),
    totals: { penaltyCount: num(totals.penaltyCount), penaltyAmount: num(totals.penaltyAmount), points: num(totals.points) },
  };
}

/** A money penalty (deducted in the current period) or reward points, dated today by the server. */
export async function createStaffAdjustment(api: TenantRequester, body:
  | { kind: 'penalty'; membershipId: string; amount: number; comment: string }
  | { kind: 'points'; membershipId: string; points: number; comment: string }, idempotencyKey: string): Promise<StaffAdjustment> {
  return parseStaffAdjustment(await api.request('/staff-adjustments', { method: 'POST', body, idempotencyKey }));
}

export type RewardPolicy = { pointsPerMonth: number; reportingMonths: number; threshold: number };
const parsePolicy = (value: unknown): RewardPolicy => {
  const p = record(value);
  return { pointsPerMonth: num(p.pointsPerMonth), reportingMonths: num(p.reportingMonths), threshold: num(p.threshold) };
};

/** Organization-wide; managers and owners may change it. */
export async function updateRewardPolicy(api: TenantRequester, body: { pointsPerMonth?: number; reportingMonths?: 3 | 6 | 12 }): Promise<RewardPolicy> {
  return parsePolicy(await api.request('/organizations/current/reward-policy', { method: 'PATCH', body }));
}

export type RewardEntry = { id: string; source: 'auto' | 'manual'; points: number; comment: string; role: string | null; date: string; createdBy: string | null };
export type RewardProgress = RewardPolicy & {
  membershipId: string; employeeName: string; periodStartMonth: string; periodEndMonth: string;
  autoPoints: number; manualPoints: number; totalPoints: number; progress: number; rewardReached: boolean; remaining: number;
  entries: RewardEntry[]; penaltiesThisMonth: { count: number; amount: number };
};

/** Points toward the reward in the reporting window: one per approved shift plus manual points. Own progress without `membershipId`. */
export async function getRewardProgress(api: TenantRequester, membershipId?: string, signal?: AbortSignal): Promise<RewardProgress> {
  const r = record(await api.request('/reward-progress', { query: { membershipId }, signal }));
  const penalties = record(r.penaltiesThisMonth);
  return {
    ...parsePolicy(r), membershipId: uuid(r.membershipId), employeeName: str(r.employeeName),
    periodStartMonth: str(r.periodStartMonth), periodEndMonth: str(r.periodEndMonth), autoPoints: num(r.autoPoints),
    manualPoints: num(r.manualPoints), totalPoints: num(r.totalPoints), progress: num(r.progress), rewardReached: bool(r.rewardReached),
    remaining: num(r.remaining),
    entries: list(r.entries, item => {
      const e = record(item);
      return { id: uuid(e.id), source: oneOf(e.source, ['auto', 'manual'] as const), points: num(e.points), comment: optStr(e.comment) ?? '',
        role: optStr(e.role), date: day(e.date), createdBy: optStr(e.createdBy) };
    }),
    penaltiesThisMonth: { count: num(penalties.count), amount: num(penalties.amount) },
  };
}

// ─── Cash requests ───────────────────────────────────────────────────────────

export type CashStatus = 'pending' | 'approved' | 'rejected';
export type CashRequest = {
  id: string; managerId: string; managerName: string; locationName: string | null; amount: number; comment: string;
  status: CashStatus; decisionNote: string | null; decidedBy: string | null; submittedAt: string; resolvedAt: string | null;
};

function parseCash(value: unknown): CashRequest {
  const c = record(value);
  return {
    id: uuid(c.id), managerId: uuid(c.managerId), managerName: str(c.managerName), locationName: optStr(c.locationName),
    amount: num(c.amount), comment: str(c.comment), status: oneOf(c.status, ['pending', 'approved', 'rejected'] as const),
    decisionNote: optStr(c.decisionNote), decidedBy: optStr(c.decidedBy), submittedAt: instant(c.submittedAt), resolvedAt: optInstant(c.resolvedAt),
  };
}

/** A manager asks an owner for petty cash (for their first location unless given). */
export async function createCashRequest(api: TenantRequester, body: { amount: number; comment: string; locationId?: string }, idempotencyKey: string): Promise<CashRequest> {
  return parseCash(await api.request('/cash-requests', { method: 'POST', body, idempotencyKey }));
}

/** Managers see their own requests; owners see everyone's. */
export async function listCashRequests(api: TenantRequester, query: { status?: CashStatus } = {}, signal?: AbortSignal): Promise<CashRequest[]> {
  return items(await api.request('/cash-requests', { query, signal }), parseCash);
}

export type Decision = { decision: 'approve' | 'reject'; note?: string };

export async function decideCashRequest(api: TenantRequester, id: string, body: Decision, idempotencyKey: string): Promise<CashRequest> {
  return parseCash(await api.request(`/cash-requests/${segment(id)}/decisions`, { method: 'POST', body, idempotencyKey }));
}

// ─── Financials and dashboard ────────────────────────────────────────────────

export type Figures = { revenue: number; expenses: number; labor: number; profit: number; marginPercent: number | null; laborPercent: number | null };
export type LocationFigures = Figures & {
  locationId: string; locationName: string; revenueByCategory: Record<string, number>; expensesByCategory: Record<string, number>;
};
export type FinancialSummary = { from: string; to: string; locations: LocationFigures[]; totals: Figures };

const parseFigures = (value: unknown): Figures => {
  const f = record(value);
  return {
    revenue: num(f.revenue), expenses: num(f.expenses), labor: num(f.labor), profit: num(f.profit),
    marginPercent: optNum(f.marginPercent), laborPercent: optNum(f.laborPercent),
  };
};
const amounts = (value: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(record(value)).map(([key, amount]) => [key, num(amount)]));

/** Revenue, expenses, labor and profit per location (owner only); the current month by default. */
export async function getFinancialSummary(api: TenantRequester, query: { locationId?: string; from?: string; to?: string } = {}, signal?: AbortSignal): Promise<FinancialSummary> {
  const r = record(await api.request('/financial-summaries', { query, signal }));
  return {
    from: day(r.from), to: day(r.to), totals: parseFigures(r.totals),
    locations: list(r.locations, item => {
      const l = record(item);
      return { ...parseFigures(l), locationId: uuid(l.locationId), locationName: str(l.locationName),
        revenueByCategory: amounts(l.revenueByCategory), expensesByCategory: amounts(l.expensesByCategory) };
    }),
  };
}

export type DashboardBriefing = { id: string; title: string; dueDate: string | null; assigned: number; completed: number; incomplete: number; percent: number };
export type Dashboard = {
  period: PayPeriod;
  payrollFund: number;
  activeEmployees: number;
  pendingTimesheets: number;
  pendingTimeOff: number;
  briefings: DashboardBriefing[];
  /** Owner only. */
  payroll: { employeeCount: number; totalGross: number; totalNet: number; flaggedCount: number } | null;
};

/** One read for the home screens, scoped to the caller's locations (or one of them). */
export async function getDashboard(api: TenantRequester, query: { locationId?: string } = {}, signal?: AbortSignal): Promise<Dashboard> {
  const r = record(await api.request('/dashboard', { query, signal }));
  const kpis = record(r.kpis);
  const quick = record(r.quickActions);
  const payroll = r.payroll === undefined ? null : record(r.payroll);
  return {
    period: parsePeriod(r.period), payrollFund: num(record(kpis.payrollFund).amount), activeEmployees: num(kpis.activeEmployees),
    pendingTimesheets: num(quick.pendingTimesheets), pendingTimeOff: num(quick.pendingTimeOff),
    briefings: list(r.briefings, item => {
      const b = record(item);
      return { id: uuid(b.id), title: str(b.title), dueDate: optStr(b.dueDate), assigned: num(b.assigned), completed: num(b.completed),
        incomplete: num(b.incomplete), percent: num(b.percent) };
    }),
    payroll: payroll && { employeeCount: num(payroll.employeeCount), totalGross: num(payroll.totalGross), totalNet: num(payroll.totalNet), flaggedCount: num(payroll.flaggedCount) },
  };
}
