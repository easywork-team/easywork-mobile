import { segment } from './client';
import {
  bool, clock, day, items, list, num, oneOf, optClock, optInstant, optNum, optStr, record, str, uuid,
} from './contract';
import { TenantRequester } from './tenantScope';

/** Mobile shift lifecycle derived by the server from the timesheet. */
export const SHIFT_STATUSES = ['scheduled', 'active', 'pending_approval', 'auto_applied', 'approved', 'rejected'] as const;
export type ShiftStatus = typeof SHIFT_STATUSES[number];
export type ShiftResponse = 'pending' | 'confirmed' | 'declined';

export type Timesheet = {
  id: string;
  status: 'open' | 'pending' | 'approved' | 'rejected';
  clockIn: string | null;
  clockOut: string | null;
  clockInAt: string | null;
  clockOutAt: string | null;
  recordedClockInAt: string | null;
  recordedClockOutAt: string | null;
  clockInSource: string | null;
  clockOutSource: string | null;
  durationMinutes: number | null;
  hoursWorked: number;
  scheduledHours: number;
  overtimeMinutes: number;
  flags: string[];
  overtimeAcknowledged: boolean;
  autoApplied: boolean;
  correctionMode: string | null;
  correctionNote: string | null;
  decisionNote: string | null;
  confirmationWindowEndsAt: string | null;
  correctionWindowEndsAt: string | null;
  editedAt: string | null;
  rate: number;
  gross: number;
};

export type Shift = {
  id: string;
  membershipId: string;
  employeeName: string;
  position: string | null;
  locationId: string;
  locationName: string;
  date: string;
  startTime: string;
  endTime: string;
  hours: number;
  publication: 'draft' | 'published';
  response: ShiftResponse;
  declineReason: string | null;
  status: ShiftStatus;
  onTimeOff: boolean;
  coverage: number;
  clockIn: string | null;
  clockOut: string | null;
  durationMinutes: number | null;
  overtimeMinutes: number;
  earnings: number;
  autoApplied: boolean;
  flagReason: string | null;
  flagNote: string | null;
  timesheet: Timesheet | null;
};

function parseTimesheet(value: unknown): Timesheet | null {
  if (value === null) return null;
  const t = record(value);
  return {
    id: uuid(t.id),
    status: oneOf(t.status, ['open', 'pending', 'approved', 'rejected'] as const),
    clockIn: optClock(t.clockIn), clockOut: optClock(t.clockOut),
    clockInAt: optInstant(t.clockInAt), clockOutAt: optInstant(t.clockOutAt),
    recordedClockInAt: optInstant(t.recordedClockInAt), recordedClockOutAt: optInstant(t.recordedClockOutAt),
    clockInSource: optStr(t.clockInSource), clockOutSource: optStr(t.clockOutSource),
    durationMinutes: optNum(t.durationMinutes), hoursWorked: num(t.hoursWorked), scheduledHours: num(t.scheduledHours),
    overtimeMinutes: num(t.overtimeMinutes), flags: list(t.flags, str), overtimeAcknowledged: t.overtimeAcknowledged === true,
    autoApplied: bool(t.autoApplied),
    correctionMode: optStr(t.correctionMode), correctionNote: optStr(t.correctionNote), decisionNote: optStr(t.decisionNote),
    confirmationWindowEndsAt: optInstant(t.confirmationWindowEndsAt), correctionWindowEndsAt: optInstant(t.correctionWindowEndsAt),
    editedAt: optInstant(t.editedAt), rate: optNum(t.rate) ?? 0, gross: optNum(t.gross) ?? 0,
  };
}

export function parseShift(value: unknown): Shift {
  const s = record(value);
  return {
    id: uuid(s.id), membershipId: uuid(s.membershipId), employeeName: str(s.employeeName), position: optStr(s.position),
    locationId: uuid(s.locationId), locationName: str(s.locationName), date: day(s.date),
    startTime: clock(s.startTime), endTime: clock(s.endTime), hours: num(s.hours),
    publication: oneOf(s.publication, ['draft', 'published'] as const),
    response: oneOf(s.response, ['pending', 'confirmed', 'declined'] as const), declineReason: optStr(s.declineReason),
    status: oneOf(s.status, SHIFT_STATUSES), onTimeOff: bool(s.onTimeOff), coverage: num(s.coverage),
    clockIn: optClock(s.clockIn), clockOut: optClock(s.clockOut), durationMinutes: optNum(s.durationMinutes),
    overtimeMinutes: num(s.overtimeMinutes), earnings: num(s.earnings), autoApplied: bool(s.autoApplied),
    flagReason: optStr(s.flagReason), flagNote: optStr(s.flagNote), timesheet: parseTimesheet(s.timesheet ?? null),
  };
}

export type ShiftQuery = { from?: string; to?: string; status?: ShiftStatus; response?: ShiftResponse };

/** An employee sees only their own published shifts; managers and owners get their scope. */
export async function listShifts(api: TenantRequester, query: ShiftQuery = {}, signal?: AbortSignal): Promise<Shift[]> {
  return items(await api.request('/shifts', { query, signal }), parseShift);
}

export async function getShift(api: TenantRequester, id: string, signal?: AbortSignal): Promise<Shift> {
  return parseShift(await api.request(`/shifts/${segment(id)}`, { signal }));
}

/** Confirm, or decline with a 10–500 character reason (the manager is notified). */
export async function respondToShift(api: TenantRequester, id: string, response: { response: 'confirmed' } | { response: 'declined'; reason: string }, idempotencyKey: string): Promise<Shift> {
  return parseShift(await api.request(`/shifts/${segment(id)}/responses`, { method: 'POST', body: response, idempotencyKey }));
}

export type ClockEvent = {
  kind: 'in' | 'out';
  source: 'geofence' | 'manual';
  occurredAt?: string;
  /** Stable per physical event so repeated GPS triggers are recorded once. */
  deviceEventId: string;
  latitude?: number;
  longitude?: number;
};
export type ClockResult = { eventId: string; accepted: boolean; ignoredReason: string | null; duplicate: boolean; shift: Shift };

export async function recordClockEvent(api: TenantRequester, shiftId: string, event: ClockEvent, idempotencyKey: string): Promise<ClockResult> {
  const r = record(await api.request(`/shifts/${segment(shiftId)}/clock-events`, { method: 'POST', body: event, idempotencyKey }));
  return {
    eventId: uuid(r.eventId), accepted: bool(r.accepted), ignoredReason: optStr(r.ignoredReason),
    duplicate: bool(r.duplicate), shift: parseShift(r.shift),
  };
}

/** Clock-out confirmation: the recorded clock-out (or now) adjusted by −15…+15 minutes. */
export async function submitTimesheet(api: TenantRequester, shiftId: string, adjustmentMinutes: number, idempotencyKey: string): Promise<Shift> {
  return parseShift(await api.request(`/shifts/${segment(shiftId)}/timesheet`, { method: 'PUT', body: { adjustmentMinutes }, idempotencyKey }));
}

export type TimesheetCorrection =
  | { mode: 'restore_geofence'; shiftId: string }
  | { mode: 'manager_review'; shiftId: string; clockIn: string; clockOut: string; note: string };

export async function requestTimesheetCorrection(api: TenantRequester, correction: TimesheetCorrection, idempotencyKey: string): Promise<Shift> {
  return parseShift(await api.request('/timesheet-corrections', { method: 'POST', body: correction, idempotencyKey }));
}

export type AvailabilitySlot = { date: string; slotIndex: number; startTime: string; endTime: string; state: 'neutral' | 'confirmed' | 'occupied' };
export type Availability = {
  weekStart: string;
  dates: string[];
  maxSelections: number;
  slotsPerDay: number;
  status: 'draft' | 'submitted';
  submittedAt: string | null;
  preferredDays: string[];
  note: string;
  slots: AvailabilitySlot[];
};

function parseAvailability(value: unknown): Availability {
  const a = record(value);
  return {
    weekStart: day(a.weekStart), dates: list(a.dates, day), maxSelections: num(a.maxSelections), slotsPerDay: num(a.slotsPerDay),
    status: oneOf(a.status, ['draft', 'submitted'] as const), submittedAt: optInstant(a.submittedAt),
    preferredDays: list(a.preferredDays, day), note: str(a.note),
    slots: list(a.slots, item => {
      const s = record(item);
      return { date: day(s.date), slotIndex: num(s.slotIndex), startTime: clock(s.startTime), endTime: clock(s.endTime),
        state: oneOf(s.state, ['neutral', 'confirmed', 'occupied'] as const) };
    }),
  };
}

export async function getAvailability(api: TenantRequester, weekStart: string, signal?: AbortSignal): Promise<Availability> {
  return parseAvailability(await api.request(`/availability/${segment(weekStart)}`, { signal }));
}

/** Full weekly replacement: preferred days, at most `maxSelections` slots and a note. */
export async function replaceAvailability(api: TenantRequester, weekStart: string, body: {
  preferredDays: string[]; slots: { date: string; slotIndex: number }[]; note: string;
}): Promise<Availability> {
  return parseAvailability(await api.request(`/availability/${segment(weekStart)}`, { method: 'PUT', body }));
}

export const TIME_OFF_TYPES = ['vacation', 'sick', 'personal', 'day_off'] as const;
export type TimeOffType = typeof TIME_OFF_TYPES[number];
export type TimeOffStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type TimeOffRequest = {
  id: string; membershipId: string; employeeName: string; locationName: string | null; type: TimeOffType; startDate: string; endDate: string; days: number; note: string;
  status: TimeOffStatus; managerNote: string | null; decidedAt: string | null; submittedAt: string | null;
  warnings: { code: string }[];
};

function parseTimeOff(value: unknown): TimeOffRequest {
  const r = record(value);
  return {
    id: uuid(r.id), membershipId: uuid(r.membershipId), employeeName: str(r.employeeName), locationName: optStr(r.locationName),
    type: oneOf(r.type, TIME_OFF_TYPES), startDate: day(r.startDate), endDate: day(r.endDate),
    days: num(r.days), note: str(r.note), status: oneOf(r.status, ['pending', 'approved', 'rejected', 'cancelled'] as const),
    managerNote: optStr(r.managerNote), decidedAt: optInstant(r.decidedAt), submittedAt: optInstant(r.submittedAt),
    warnings: Array.isArray(r.warnings) ? list(r.warnings, w => ({ code: str(record(w).code) })) : [],
  };
}

export async function listTimeOff(api: TenantRequester, query: { status?: TimeOffStatus; locationId?: string } = {}, signal?: AbortSignal): Promise<TimeOffRequest[]> {
  return items(await api.request('/time-off-requests', { query, signal }), parseTimeOff);
}

/** Creates once per Idempotency-Key, so a refreshed 401 is replayed safely. */
export async function requestTimeOff(api: TenantRequester, body: { type: TimeOffType; startDate: string; endDate: string; note: string }, idempotencyKey: string): Promise<TimeOffRequest> {
  return parseTimeOff(await api.request('/time-off-requests', { method: 'POST', body, idempotencyKey }));
}

export async function cancelTimeOff(api: TenantRequester, id: string): Promise<void> {
  await api.request(`/time-off-requests/${segment(id)}`, { method: 'DELETE' });
}

export type SwapCandidate = { membershipId: string; name: string; initials: string; position: string | null; shift: { id: string; date: string; startTime: string; endTime: string } };
export type SwapStatus = 'pending_colleague' | 'pending_manager' | 'approved' | 'rejected' | 'declined' | 'expired' | 'cancelled';
export type SwapRequest = {
  id: string; status: SwapStatus; requesterId: string; requesterName: string; receiverId: string; receiverName: string;
  requesterShift: { id: string; date: string; startTime: string; endTime: string };
  receiverShift: { id: string; date: string; startTime: string; endTime: string };
  shiftDate: string; locationName: string; note: string | null; decisionNote: string | null; submittedAt: string | null;
};

const shiftRef = (value: unknown) => {
  const s = record(value);
  return { id: uuid(s.id), date: day(s.date), startTime: clock(s.startTime), endTime: clock(s.endTime) };
};

function parseSwap(value: unknown): SwapRequest {
  const w = record(value);
  return {
    id: uuid(w.id),
    status: oneOf(w.status, ['pending_colleague', 'pending_manager', 'approved', 'rejected', 'declined', 'expired', 'cancelled'] as const),
    requesterId: uuid(w.requesterId), requesterName: str(w.requesterName), receiverId: uuid(w.receiverId), receiverName: str(w.receiverName),
    requesterShift: shiftRef(w.requesterShift), receiverShift: shiftRef(w.receiverShift), shiftDate: day(w.shiftDate),
    locationName: str(w.locationName), note: optStr(w.note), decisionNote: optStr(w.decisionNote), submittedAt: optInstant(w.submittedAt),
  };
}

/** Colleagues with a published shift at the same location on the same day: name and that shift only. */
export async function listSwapCandidates(api: TenantRequester, shiftId: string, signal?: AbortSignal): Promise<SwapCandidate[]> {
  return items(await api.request('/swap-candidates', { query: { shiftId }, signal }), item => {
    const c = record(item);
    return { membershipId: uuid(c.membershipId), name: str(c.name), initials: str(c.initials), position: optStr(c.position), shift: shiftRef(c.shift) };
  });
}

export async function requestSwap(api: TenantRequester, body: { shiftId: string; receiverShiftId: string; note: string }, idempotencyKey: string): Promise<SwapRequest> {
  return parseSwap(await api.request('/swap-requests', { method: 'POST', body, idempotencyKey }));
}

export async function listSwaps(api: TenantRequester, query: { role?: 'requester' | 'receiver'; status?: SwapStatus; locationId?: string } = {}, signal?: AbortSignal): Promise<SwapRequest[]> {
  return items(await api.request('/swap-requests', { query, signal }), parseSwap);
}

export async function getSwap(api: TenantRequester, id: string, signal?: AbortSignal): Promise<SwapRequest> {
  return parseSwap(await api.request(`/swap-requests/${segment(id)}`, { signal }));
}

/** The colleague accepts (on to the manager) or declines (closed). */
export async function respondToSwap(api: TenantRequester, id: string, response: 'accept' | 'decline', idempotencyKey: string): Promise<SwapRequest> {
  return parseSwap(await api.request(`/swap-requests/${segment(id)}/responses`, { method: 'POST', body: { response }, idempotencyKey }));
}

export async function cancelSwap(api: TenantRequester, id: string): Promise<void> {
  await api.request(`/swap-requests/${segment(id)}`, { method: 'DELETE' });
}


// ─── Manager and owner: approvals and attendance ─────────────────────────────

/** A row of the approval queue: the timesheet with its shift, employee and location. */
export type TimesheetItem = Timesheet & {
  shiftId: string; membershipId: string; employeeName: string; position: string | null; date: string;
  locationId: string; locationName: string; scheduledIn: string; scheduledOut: string;
  flagReason: string | null; flagNote: string | null; earnings: number;
};

function parseTimesheetItem(value: unknown): TimesheetItem {
  const r = record(value);
  return {
    ...parseTimesheet(r)!,
    shiftId: uuid(r.shiftId), membershipId: uuid(r.membershipId), employeeName: str(r.employeeName), position: optStr(r.position),
    date: day(r.date), locationId: uuid(r.locationId), locationName: str(r.locationName), scheduledIn: clock(r.scheduledIn),
    scheduledOut: clock(r.scheduledOut), flagReason: optStr(r.flagReason), flagNote: optStr(r.flagNote), earnings: num(r.earnings),
  };
}

/** Submitted timesheets in scope (open ones are excluded) with per-status counts. */
export async function listTimesheets(api: TenantRequester, query: {
  status?: 'pending' | 'approved' | 'rejected'; locationId?: string; membershipId?: string; from?: string; to?: string;
} = {}, signal?: AbortSignal): Promise<{ items: TimesheetItem[]; counts: { pending: number; approved: number; rejected: number } }> {
  const r = record(await api.request('/timesheets', { query, signal }));
  const counts = record(r.counts);
  return { items: list(r.items, parseTimesheetItem), counts: { pending: num(counts.pending), approved: num(counts.approved), rejected: num(counts.rejected) } };
}

export type TimesheetDecision = { decision: 'approve' | 'reject'; note?: string; overtimeAcknowledged?: boolean };

/**
 * Approves (overtime needs `overtimeAcknowledged`) or rejects (note of at least
 * five characters) a pending timesheet. The key is kept per attempt so a retry
 * after a lost response returns the stored result instead of failing.
 */
export async function decideTimesheet(api: TenantRequester, shiftId: string, decision: TimesheetDecision, idempotencyKey: string): Promise<Shift> {
  return parseShift(await api.request(`/shifts/${segment(shiftId)}/timesheet-decisions`, { method: 'POST', body: decision, idempotencyKey }));
}

/** Manager correction of a pending timesheet's clock-in/out (local HH:MM); hours and flags are recomputed and the employee is notified. */
export async function editTimesheet(api: TenantRequester, shiftId: string, body: { clockIn: string; clockOut: string; note?: string }, idempotencyKey: string): Promise<Shift> {
  return parseShift(await api.request(`/shifts/${segment(shiftId)}/timesheet`, { method: 'PATCH', body, idempotencyKey }));
}

export type CoverageWarning = { date: string; scheduled: number; required: number };
export type TimeOffDetail = TimeOffRequest & { coverageWarnings: CoverageWarning[] };

/** A request with, for a pending one seen by a manager, the days approval would leave under the minimum staffing. */
export async function getTimeOff(api: TenantRequester, id: string, signal?: AbortSignal): Promise<TimeOffDetail> {
  const r = record(await api.request(`/time-off-requests/${segment(id)}`, { signal }));
  return {
    ...parseTimeOff(r),
    coverageWarnings: Array.isArray(r.coverageWarnings) ? list(r.coverageWarnings, item => {
      const w = record(item);
      return { date: day(w.date), scheduled: num(w.scheduled), required: num(w.required) };
    }) : [],
  };
}

/** Approve, or reject with a reason of at least five characters; the employee is notified. */
export async function decideTimeOff(api: TenantRequester, id: string, body: { decision: 'approve' | 'reject'; note?: string }, idempotencyKey: string): Promise<TimeOffRequest> {
  return parseTimeOff(await api.request(`/time-off-requests/${segment(id)}/decisions`, { method: 'POST', body, idempotencyKey }));
}

/** The manager's final step on a swap the colleague accepted; approval reassigns both shifts. */
export async function decideSwap(api: TenantRequester, id: string, body: { decision: 'approve' | 'reject'; note?: string }, idempotencyKey: string): Promise<SwapRequest> {
  return parseSwap(await api.request(`/swap-requests/${segment(id)}/decisions`, { method: 'POST', body, idempotencyKey }));
}

export type AttendanceAlert = {
  id: string; shiftId: string; membershipId: string; employeeName: string; phone: string | null; position: string | null;
  locationId: string; locationName: string; date: string; scheduledStart: string; scheduledEnd: string; clockIn: string | null;
  minutesLate: number; status: 'late_clock_in' | 'not_registered'; alertStatus: 'open' | 'noted';
};

function parseAlert(value: unknown): AttendanceAlert {
  const a = record(value);
  return {
    id: uuid(a.id), shiftId: uuid(a.shiftId), membershipId: uuid(a.membershipId), employeeName: str(a.employeeName), phone: optStr(a.phone),
    position: optStr(a.position), locationId: uuid(a.locationId), locationName: str(a.locationName), date: day(a.date),
    scheduledStart: clock(a.scheduledStart), scheduledEnd: clock(a.scheduledEnd), clockIn: optClock(a.clockIn), minutesLate: num(a.minutesLate),
    status: oneOf(a.status, ['late_clock_in', 'not_registered'] as const), alertStatus: oneOf(a.alertStatus, ['open', 'noted'] as const),
  };
}

/** Late arrivals in the last 24 hours (open ones by default). */
export async function listAttendanceAlerts(api: TenantRequester, query: { alertStatus?: 'open' | 'noted' | 'all'; locationId?: string } = {}, signal?: AbortSignal): Promise<AttendanceAlert[]> {
  return items(await api.request('/attendance-alerts', { query, signal }), parseAlert);
}

/** Marks an alert noted (idempotent on the server); calling or messaging happens on the device. */
export async function noteAttendanceAlert(api: TenantRequester, id: string): Promise<AttendanceAlert> {
  return parseAlert(await api.request(`/attendance-alerts/${segment(id)}`, { method: 'PATCH', body: { alertStatus: 'noted' } }));
}
