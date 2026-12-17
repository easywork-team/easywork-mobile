/** Response bodies shaped exactly like the NestJS controllers return them. */
import { localDay, addDays } from '../../src/utils/dates';

export const ids = {
  user: '11111111-1111-4111-8111-111111111111',
  org: '22222222-2222-4222-8222-222222222222',
  org2: '22222222-2222-4222-8222-333333333333',
  membership: '33333333-3333-4333-8333-333333333333',
  membership2: '33333333-3333-4333-8333-444444444444',
  location: '44444444-4444-4444-8444-444444444444',
  shift: '55555555-5555-4555-8555-555555555555',
  shift2: '55555555-5555-4555-8555-666666666666',
  colleagueShift: '55555555-5555-4555-8555-777777777777',
  colleague: '33333333-3333-4333-8333-777777777777',
  timesheet: '66666666-6666-4666-8666-666666666666',
  briefing: '77777777-7777-4777-8777-777777777777',
  checklist1: '88888888-8888-4888-8888-888888888881',
  checklist2: '88888888-8888-4888-8888-888888888882',
  notification: '99999999-9999-4999-8999-999999999999',
  swap: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  timeOff: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  manager: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  complaint: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  invitation: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  event: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
};

export const tokens = (n = 1) => ({ accessToken: `access-${n}`, refreshToken: `refresh-token-${n}`, expiresIn: 600, tokenType: 'Bearer' });

export const membership = (overrides: Record<string, unknown> = {}) => ({
  membershipId: ids.membership, organizationId: ids.org, organizationName: 'Tbilisi Cafe', role: 'employee', status: 'active',
  position: 'Waiter', hourlyRate: 12.5, locationIds: [ids.location], locations: [{ id: ids.location, name: 'Rustaveli' }],
  permissions: ['shifts:clock:self', 'shifts:read:self'], organizationStatus: 'active', payoutTermsAcceptedAt: '2026-01-10T09:00:00.000Z',
  payoutTermsVersion: '2026-11', ...overrides,
});

export const currentUser = (overrides: Record<string, unknown> = {}) => ({
  id: ids.user, email: 'nino@example.ge', phone: '+995599123456', firstName: 'Nino', lastName: 'Beridze',
  displayName: 'Nino Beridze', initials: 'NB', avatarUrl: null, residence: 'Tbilisi', identificationNumberMasked: '•••789',
  hasIban: true, ibanMasked: 'GE•• •••• 4917', language: 'en', profileComplete: true, platformOperator: false, memberships: [membership()], ...overrides,
});

export const timesheet = (overrides: Record<string, unknown> = {}) => ({
  id: ids.timesheet, status: 'open', clockIn: '09:02', clockOut: null, clockInAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
  clockOutAt: null, recordedClockInAt: null, recordedClockOutAt: null, clockInSource: 'manual', clockOutSource: null,
  durationMinutes: null, hoursWorked: 0, scheduledHours: 8, overtimeMinutes: 0, flags: [], overtimeAcknowledged: false,
  autoApplied: false, correctionMode: null, correctionNote: null, decisionNote: null, decidedAt: null, editedAt: null,
  submittedAt: null, confirmationWindowEndsAt: null, correctionWindowEndsAt: null, rate: 12.5, gross: 0, ...overrides,
});

export const shift = (overrides: Record<string, unknown> = {}) => ({
  id: ids.shift, membershipId: ids.membership, employeeName: 'Nino Beridze', employeeInitials: 'NB', position: 'Waiter', role: 'Waiter',
  locationId: ids.location, locationName: 'Rustaveli', location: 'Rustaveli', date: localDay(), startTime: '09:00', endTime: '17:00',
  hours: 8, slotIndex: 0, rate: 12.5, cost: 100, publication: 'published', publishedAt: new Date().toISOString(), response: 'pending',
  declineReason: null, respondedAt: null, status: 'scheduled', onTimeOff: false, coverage: 3, clockIn: null, clockOut: null,
  durationMinutes: null, overtimeMinutes: 0, earnings: 100, autoApplied: false, flagReason: null, flagNote: null, timesheet: null,
  ...overrides,
});

export const availability = (weekStart: string, overrides: Record<string, unknown> = {}) => {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const times = [['08:00', '16:00'], ['12:00', '20:00'], ['16:00', '00:00']];
  return {
    weekStart, dates, maxSelections: 5, slotsPerDay: 3, status: 'draft', submittedAt: null, preferredDays: [], note: '', selectedCount: 0,
    slots: dates.flatMap(date => times.map(([startTime, endTime], slotIndex) => ({
      date, slotIndex, startTime, endTime, state: date === dates[0] && slotIndex === 0 ? 'occupied' : 'neutral',
    }))),
    ...overrides,
  };
};

export const briefing = (overrides: Record<string, unknown> = {}) => ({
  id: ids.briefing, title: 'Food safety', content: 'Wash hands before every shift.', videoUrl: null, hasVideo: false,
  dueDate: addDays(localDay(), 3), status: 'active', createdBy: 'Giorgi Manager', createdAt: new Date().toISOString(),
  publishedAt: new Date().toISOString(), expiredAt: null, locationIds: [ids.location], locations: [{ id: ids.location, name: 'Rustaveli' }],
  positionIds: [], positions: [], checklist: [{ id: ids.checklist1, text: 'I wash my hands' }, { id: ids.checklist2, text: 'I wear gloves' }],
  myStatus: 'not_started', completedAt: null, ...overrides,
});

export const notification = (overrides: Record<string, unknown> = {}) => ({
  id: ids.notification, type: 'shift_assigned', key: 'shift.assigned', severity: 'info',
  params: { shiftId: ids.shift, locationName: 'Rustaveli', date: '2026-05-11', startTime: '09:00', endTime: '17:00' }, destination: { kind: 'shift', id: ids.shift }, read: false, readAt: null, createdAt: new Date().toISOString(), ...overrides,
});

export const timeOff = (overrides: Record<string, unknown> = {}) => ({
  id: ids.timeOff, membershipId: ids.membership, employeeName: 'Nino Beridze', locationId: ids.location, locationName: 'Rustaveli',
  type: 'vacation', startDate: addDays(localDay(), 10), endDate: addDays(localDay(), 12), days: 3, note: 'Family trip', reason: 'Family trip',
  status: 'pending', managerNote: null, decisionNote: null, decidedAt: null, submittedAt: new Date().toISOString(), ...overrides,
});

export const swap = (overrides: Record<string, unknown> = {}) => ({
  id: ids.swap, status: 'pending_colleague', requesterId: ids.colleague, requesterName: 'Luka Kapanadze', receiverId: ids.membership,
  receiverName: 'Nino Beridze', recipientId: ids.membership, recipientName: 'Nino Beridze', requesterShiftId: ids.colleagueShift,
  receiverShiftId: ids.shift, requesterShift: { id: ids.colleagueShift, date: addDays(localDay(), 2), startTime: '16:00', endTime: '00:00' },
  receiverShift: { id: ids.shift, date: addDays(localDay(), 2), startTime: '08:00', endTime: '16:00' }, originalShift: '16:00–00:00',
  proposedShift: '08:00–16:00', shiftDate: addDays(localDay(), 2), locationId: ids.location, locationName: 'Rustaveli', note: 'Doctor visit',
  colleagueRespondedAt: null, decisionNote: null, decidedAt: null, expiresAt: addDays(localDay(), 2), submittedAt: new Date().toISOString(),
  ...overrides,
});

export const invitation = (overrides: Record<string, unknown> = {}) => ({
  id: ids.invitation, role: 'employee', name: 'Nino Beridze', email: 'nino@example.ge', phone: null, locationId: ids.location,
  positionId: null, employmentType: 'full_time', hourlyRate: 12.5, payType: 'hourly', monthlySalary: null, currency: 'GEL', status: 'pending',
  expiresAt: new Date(Date.now() + 86400e3).toISOString(), createdAt: new Date().toISOString(), organizationId: ids.org,
  organizationName: 'Tbilisi Cafe', locationName: 'Rustaveli', positionName: 'Waiter', ...overrides,
});

// ─── Managers, owners and pay ────────────────────────────────────────────────

export const more = {
  period: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  previousPeriod: 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2',
  nextPeriod: 'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3',
  advance: 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1',
  adjustment: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
  cash: 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1',
  staffRequest: 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2',
  location2: '44444444-4444-4444-8444-555555555555',
  managerMembership: 'cccccccc-cccc-4ccc-8ccc-dddddddddddd',
};

/** `currentUser({ memberships: [asRole('manager')] })` signs in as a manager (or owner) of the test organization. */
export const asRole = (role: 'manager' | 'owner', overrides: Record<string, unknown> = {}) => membership({
  role, membershipId: ids.manager, position: null, hourlyRate: 0,
  permissions: role === 'owner' ? ['payroll:manage:organization', 'staff:manage:organization'] : ['timesheets:decide:team'], ...overrides,
});

export const payPeriod = (overrides: Record<string, unknown> = {}) => ({
  id: more.period, type: 'biweekly', startDate: addDays(localDay(), -6), endDate: addDays(localDay(), 7), days: 14, status: 'open',
  isCurrent: true, daysLeft: 8, closedAt: null, closedBy: null, closedAutomatically: false, paidAt: null, paidBy: null, ...overrides,
});

export const payrollRecord = (overrides: Record<string, unknown> = {}) => ({
  membershipId: ids.membership, employeeId: ids.membership, employeeName: 'Nino Beridze', initials: 'NB', locationId: ids.location,
  locationName: 'Rustaveli', position: 'Waiter', employmentType: 'full_time', hoursWorked: 16, hourlyRate: 12.5, grossPay: 200, advances: 50,
  bonuses: 20, deductions: 0, fines: 0, penalties: 10, adjustments: 10, tips: 15, netPay: 175, approvedShifts: 2, pendingTimesheets: 0,
  status: 'approved', flags: [], hasIban: true, iban: 'GE29NB0000000101904917', ibanMasked: 'GE•• •••• 4917', payType: 'hourly',
  monthlySalary: null, salaryAmount: 0, overtimeHours: 0, laborAlerts: [], paidAt: null, ...overrides,
});

export const summary = (overrides: Record<string, unknown> = {}) => ({
  employees: 1, hours: 16, gross: 200, advances: 50, adjustments: 10, tips: 15, net: 175, approvedCount: 1, pendingCount: 0,
  flaggedCount: 0, draftCount: 0, missingIbanCount: 0, ...overrides,
});

export const ownRecord = (overrides: Record<string, unknown> = {}) => ({
  ...payrollRecord(), accrued: 200, projected: 275, upcomingShiftsAmount: 100,
  shifts: [{ shiftId: ids.shift, date: addDays(localDay(), -1), startTime: '09:00', endTime: '17:00', clockIn: '09:00', clockOut: '17:00',
    position: 'Waiter', locationId: ids.location, locationName: 'Rustaveli', hours: 8, rate: 12.5, amount: 100, status: 'approved' }],
  lineItems: [
    { id: ids.shift, category: 'base_pay', date: addDays(localDay(), -1), description: '09:00–17:00 · Waiter', amount: 100 },
    { id: more.adjustment, category: 'bonus', date: addDays(localDay(), -1), description: 'Weekend rush', amount: 20 },
    { id: more.advance, category: 'advance', date: addDays(localDay(), -2), description: 'Rent help', amount: -50 },
  ],
  categories: [
    { category: 'base_pay', total: 200, count: 2 }, { category: 'bonus', total: 20, count: 1 }, { category: 'penalty', total: -10, count: 1 },
    { category: 'advance', total: -50, count: 1 }, { category: 'tip', total: 15, count: 1 }, { category: 'adjustment', total: 0, count: 0 },
  ],
  ...overrides,
});

export const payrollList = (items: unknown[], overrides: Record<string, unknown> = {}) => ({
  period: payPeriod(), from: payPeriod().startDate, to: payPeriod().endDate, items, summary: summary(), ...overrides,
});

export const rewardProgress = (overrides: Record<string, unknown> = {}) => ({
  membershipId: ids.membership, employeeName: 'Nino Beridze', pointsPerMonth: 20, reportingMonths: 6, threshold: 120,
  periodStartMonth: '2026-06', periodEndMonth: '2026-11', autoPoints: 2, manualPoints: 5, totalPoints: 7, progress: 0.058,
  rewardReached: false, remaining: 113,
  entries: [
    { id: ids.shift, source: 'auto', points: 1, comment: 'Waiter', role: 'Waiter', date: addDays(localDay(), -1), createdBy: null },
    { id: more.adjustment, source: 'manual', points: 5, comment: 'Helped with inventory', role: null, date: addDays(localDay(), -3), createdBy: 'Giorgi Manager' },
  ],
  penaltiesThisMonth: { count: 1, amount: 10 }, ...overrides,
});

export const staffAdjustment = (overrides: Record<string, unknown> = {}) => ({
  id: more.adjustment, membershipId: ids.membership, employeeId: ids.membership, employeeName: 'Nino Beridze', kind: 'penalty', amount: 10,
  points: null, comment: 'Late for the shift', date: localDay(), source: 'manual', createdBy: 'Giorgi Manager', createdByUserId: ids.user,
  createdAt: new Date().toISOString(), ...overrides,
});

export const timesheetItem = (overrides: Record<string, unknown> = {}) => ({
  ...timesheet({ status: 'pending', clockIn: '09:00', clockOut: '18:00', durationMinutes: 540, hoursWorked: 9, overtimeMinutes: 60,
    flags: ['overtime'], overtimeAcknowledged: false, gross: 112.5, clockOutAt: new Date().toISOString() }),
  shiftId: ids.shift, membershipId: ids.membership, employeeName: 'Nino Beridze', position: 'Waiter', date: localDay(), locationId: ids.location,
  locationName: 'Rustaveli', scheduledIn: '09:00', scheduledOut: '17:00', flagReason: null, flagNote: null, earnings: 112.5, ...overrides,
});

export const staffMember = (overrides: Record<string, unknown> = {}) => ({
  id: ids.membership, userId: ids.user, name: 'Nino Beridze', firstName: 'Nino', lastName: 'Beridze', initials: 'NB', avatarUrl: null,
  role: 'employee', status: 'active', email: 'nino@example.ge', phone: '+995599123456', locationId: ids.location, locationName: 'Rustaveli',
  managedLocationIds: [], positionId: null, position: 'Waiter', departmentId: null, department: null, employmentType: 'full_time',
  hourlyRate: 12.5, payType: 'hourly', monthlySalary: null, startDate: '2026-01-10', endedAt: null, hasIban: true, iban: 'GE•• •••• 4917',
  ibanMasked: 'GE•• •••• 4917', payoutTermsAcceptedAt: '2026-01-10T09:00:00.000Z', payoutTermsVersion: '2026-11', flags: [],
  ...overrides,
});

export const staffRequest = (overrides: Record<string, unknown> = {}) => ({
  id: more.staffRequest, type: 'hire', status: 'pending', requestedBy: 'Giorgi Manager', locationId: ids.location, locationName: 'Rustaveli',
  candidateName: 'Luka Kapanadze', candidateEmail: 'luka@example.ge', candidatePhone: null, positionId: null, positionName: null,
  hourlyRate: 11.5, payType: 'hourly', monthlySalary: null, membershipId: null, staffName: null,
  comment: 'Weekend help', decisionNote: null, decidedAt: null, invitationId: null, createdAt: new Date().toISOString(), ...overrides,
});

export const cashRequest = (overrides: Record<string, unknown> = {}) => ({
  id: more.cash, managerId: ids.manager, managerName: 'Giorgi Manager', locationId: ids.location, locationName: 'Rustaveli', amount: 80,
  comment: 'Cleaning supplies', status: 'pending', decisionNote: null, decidedBy: null, submittedAt: new Date().toISOString(),
  resolvedAt: null, ...overrides,
});

export const location = (overrides: Record<string, unknown> = {}) => ({
  id: ids.location, name: 'Rustaveli', address: 'Rustaveli Ave 1', latitude: null, longitude: null, geofenceRadius: 100, shiftsPerDay: 3,
  shiftDuration: 8, buffer: 15, minStaffPerDay: 3, managerId: null, managerName: null, employeeCount: 4, ...overrides,
});

const figures = { revenue: 10000, expenses: 3000, labor: 2500, profit: 4500, marginPercent: 45, laborPercent: 25 };
export const financialSummary = (overrides: Record<string, unknown> = {}) => ({
  from: `${localDay().slice(0, 7)}-01`, to: `${localDay().slice(0, 7)}-28`,
  locations: [{ locationId: ids.location, locationName: 'Rustaveli', ...figures,
    revenueByCategory: { food_sales: 7000, drink_sales: 3000, delivery: 0, banquet: 0, other: 0 },
    expensesByCategory: { products: 2000, alcohol: 0, rent: 1000, utilities: 0, equipment: 0, marketing: 0, other: 0 } }],
  totals: figures, monthly: [], ...overrides,
});

export const dashboard = (overrides: Record<string, unknown> = {}) => ({
  role: 'owner', locationIds: [ids.location], period: payPeriod(), previousPeriod: { startDate: '2026-01-01', endDate: '2026-01-14' },
  kpis: { payrollFund: { amount: 2500, previousAmount: 2000, changePercent: 25 }, activeEmployees: 4, pendingTimesheets: 2 },
  weekStaffing: { weekStart: localDay(), days: [] },
  briefings: [{ id: ids.briefing, title: 'Food safety', dueDate: null, assigned: 4, completed: 3, incomplete: 1, percent: 75 }],
  quickActions: { pendingTimesheets: 2, pendingTimeOff: 1, activeBriefings: 1 }, badges: { pendingTimesheets: 2, briefingsAttention: 1 },
  payroll: { items: [], employeeCount: 4, totalGross: 2500, totalNet: 2300, flaggedCount: 1 }, ...overrides,
});

export const attendanceAlert = (overrides: Record<string, unknown> = {}) => ({
  id: ids.shift, shiftId: ids.shift, membershipId: ids.membership, name: 'Nino Beridze', employeeName: 'Nino Beridze', phone: '+995 599 123 456',
  role: 'Waiter', position: 'Waiter', locationId: ids.location, locationName: 'Rustaveli', date: localDay(), scheduledStart: '09:00',
  scheduledEnd: '17:00', clockIn: null, minutesLate: 35, status: 'not_registered', alertStatus: 'open', notedAt: null, ...overrides,
});
