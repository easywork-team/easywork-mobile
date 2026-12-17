import { segment } from './client';
import { bool, items, list, num, oneOf, optInstant, optNum, optStr, record, str, uuid } from './contract';
import { TenantRequester } from './tenantScope';
import type { Role } from './users';

export type StaffMember = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  initials: string;
  role: Role;
  status: 'active' | 'onboarding' | 'inactive';
  email: string | null;
  phone: string | null;
  locationId: string | null;
  locationName: string | null;
  managedLocationIds: string[];
  position: string | null;
  hourlyRate: number;
  payType: PayType;
  /** Monthly salary in GEL for fixed pay; null when hourly. */
  monthlySalary: number | null;
  hasIban: boolean;
  ibanMasked: string | null;
  /** Null while the person has not accepted the payout terms (the membership then stays onboarding). */
  payoutTermsAcceptedAt: string | null;
  flags: string[];
};

/** Hourly (paid hours × hourlyRate) or fixed (a monthly salary prorated per pay period). */
export type PayType = 'hourly' | 'fixed';
export const PAY_TYPES = ['hourly', 'fixed'] as const;

function parseStaff(value: unknown): StaffMember {
  const s = record(value);
  return {
    id: uuid(s.id), name: str(s.name), firstName: str(s.firstName), lastName: str(s.lastName), initials: str(s.initials),
    role: oneOf(s.role, ['owner', 'manager', 'employee'] as const), status: oneOf(s.status, ['active', 'onboarding', 'inactive'] as const),
    email: optStr(s.email), phone: optStr(s.phone), locationId: s.locationId === null ? null : uuid(s.locationId),
    locationName: optStr(s.locationName), managedLocationIds: list(s.managedLocationIds, uuid), position: optStr(s.position),
    hourlyRate: num(s.hourlyRate), payType: oneOf(s.payType, PAY_TYPES), monthlySalary: optNum(s.monthlySalary),
    hasIban: bool(s.hasIban), ibanMasked: optStr(s.ibanMasked), payoutTermsAcceptedAt: optInstant(s.payoutTermsAcceptedAt),
    flags: list(s.flags, str),
  };
}

/** Managers see the employees of their locations and themselves; owners see everyone (inactive excluded by default). */
export async function listStaff(api: TenantRequester, query: { role?: Role; locationId?: string; search?: string } = {}, signal?: AbortSignal): Promise<StaffMember[]> {
  return items(await api.request('/staff', { query, signal }), parseStaff);
}

export async function getStaffMember(api: TenantRequester, id: string, signal?: AbortSignal): Promise<StaffMember> {
  return parseStaff(await api.request(`/staff/${segment(id)}`, { signal }));
}

// ─── Hire and dismissal requests ─────────────────────────────────────────────

export type StaffRequest = {
  id: string; type: 'hire' | 'dismiss'; status: 'pending' | 'approved' | 'rejected'; requestedBy: string;
  locationName: string | null; candidateName: string | null; candidateEmail: string | null; candidatePhone: string | null;
  membershipId: string | null; staffName: string | null; comment: string; decisionNote: string | null; createdAt: string | null;
  /** Offer of a hire request; null for dismissals. */
  hourlyRate: number | null; payType: PayType | null; monthlySalary: number | null; positionName: string | null;
};
export type CreatedInvitation = { id: string; token: string; url: string; name: string };

function parseStaffRequest(value: unknown): StaffRequest {
  const r = record(value);
  return {
    id: uuid(r.id), type: oneOf(r.type, ['hire', 'dismiss'] as const), status: oneOf(r.status, ['pending', 'approved', 'rejected'] as const),
    requestedBy: str(r.requestedBy), locationName: optStr(r.locationName), candidateName: optStr(r.candidateName),
    candidateEmail: optStr(r.candidateEmail), candidatePhone: optStr(r.candidatePhone), membershipId: r.membershipId === null ? null : uuid(r.membershipId),
    staffName: optStr(r.staffName), comment: str(r.comment), decisionNote: optStr(r.decisionNote), createdAt: optInstant(r.createdAt),
    hourlyRate: optNum(r.hourlyRate), payType: r.payType === null || r.payType === undefined ? null : oneOf(r.payType, PAY_TYPES),
    monthlySalary: optNum(r.monthlySalary), positionName: optStr(r.positionName),
  };
}

function parseInvitation(value: unknown): CreatedInvitation | null {
  if (value === null || value === undefined) return null;
  const i = record(value);
  return { id: uuid(i.id), token: str(i.token), url: str(i.url), name: str(i.name) };
}

/**
 * What a hire offers: an hourly rate, or a fixed monthly salary (then no hourly
 * rate above 0; the server answers 422 with `fields` otherwise).
 */
export type PayOffer = { payType: 'hourly'; hourlyRate?: number } | { payType: 'fixed'; monthlySalary: number };

export type StaffRequestInput =
  | ({ type: 'hire'; candidateName: string; candidateEmail?: string; candidatePhone?: string; locationId: string; positionId?: string; comment: string } & PayOffer)
  | { type: 'dismiss'; membershipId: string; comment: string };

/**
 * A manager's request waits for an owner; an owner's own request takes effect
 * at once (a hire returns the invitation, a dismissal offboards). Created once:
 * the route has no idempotency key, so a refreshed 401 is not replayed.
 */
export async function createStaffRequest(api: TenantRequester, body: StaffRequestInput): Promise<StaffRequest & { invitation: CreatedInvitation | null }> {
  const r = record(await api.request('/staff-requests', { method: 'POST', body }));
  return { ...parseStaffRequest(r), invitation: parseInvitation(r.invitation) };
}

export async function listStaffRequests(api: TenantRequester, query: { status?: StaffRequest['status'] } = {}, signal?: AbortSignal): Promise<StaffRequest[]> {
  return items(await api.request('/staff-requests', { query, signal }), parseStaffRequest);
}

/** Approving a hire creates the invitation (returned with its link); approving a dismissal offboards. */
export async function decideStaffRequest(api: TenantRequester, id: string, body: { decision: 'approve' | 'reject'; note?: string }): Promise<StaffRequest & { invitation: CreatedInvitation | null }> {
  const r = record(await api.request(`/staff-requests/${segment(id)}/decisions`, { method: 'POST', body }));
  return { ...parseStaffRequest(r), invitation: parseInvitation(r.invitation) };
}

// ─── Invitations ─────────────────────────────────────────────────────────────

/** Owner invitation; the secret link is returned exactly once, to be shared from the device. */
export async function createInvitation(api: TenantRequester, body: {
  role: Role; name: string; email?: string; phone?: string; locationId?: string;
} & PayOffer): Promise<CreatedInvitation> {
  return parseInvitation(await api.request('/invitations', { method: 'POST', body }))!;
}

// ─── Locations ───────────────────────────────────────────────────────────────

export type Location = {
  id: string; name: string; address: string; managerId: string | null; managerName: string | null; employeeCount: number;
  shiftsPerDay: number; shiftDuration: number; buffer: number; minStaffPerDay: number;
  /** Geofence centre and radius in metres; null when the location has no coordinates yet. */
  latitude: number | null; longitude: number | null; geofenceRadius: number | null;
};

function parseLocation(value: unknown): Location {
  const l = record(value);
  return {
    id: uuid(l.id), name: str(l.name), address: str(l.address), managerId: l.managerId === null ? null : uuid(l.managerId),
    managerName: optStr(l.managerName), employeeCount: num(l.employeeCount), shiftsPerDay: num(l.shiftsPerDay),
    shiftDuration: num(l.shiftDuration), buffer: num(l.buffer), minStaffPerDay: num(l.minStaffPerDay),
    latitude: optNum(l.latitude), longitude: optNum(l.longitude), geofenceRadius: optNum(l.geofenceRadius),
  };
}

export async function listLocations(api: TenantRequester, signal?: AbortSignal): Promise<Location[]> {
  return items(await api.request('/locations', { signal }), parseLocation);
}

export async function getLocation(api: TenantRequester, id: string, signal?: AbortSignal): Promise<Location> {
  return parseLocation(await api.request(`/locations/${segment(id)}`, { signal }));
}

/** Assigns (or clears with `null`) the location's manager: an absolute value, so repeating it changes nothing. */
export async function assignLocationManager(api: TenantRequester, locationId: string, managerId: string | null): Promise<Location> {
  return parseLocation(await api.request(`/locations/${segment(locationId)}`, { method: 'PATCH', body: { managerId } }));
}
