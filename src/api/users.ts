import { ApiClient, segment } from './client';
import { bool, fail, instant, items, list, num, oneOf, optInstant, optStr, record, str, uuid } from './contract';
import type { Language } from './auth';
import { SessionManager } from '../auth/session';

export type Role = 'owner' | 'manager' | 'employee';

/** One organization the user belongs to, as returned by `GET /users/me`. */
export type Membership = {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  role: Role;
  /** `onboarding` until name, contact and IBAN are present and the payout terms accepted; `active` afterwards. */
  status: string;
  /** A suspended organization answers 403 `organization_suspended` to its members. */
  organizationStatus: 'active' | 'suspended';
  position: string | null;
  hourlyRate: number;
  locationIds: string[];
  locations: { id: string; name: string }[];
  /** `resource:action:scope` grants of this role, e.g. `shifts:clock:self`. */
  permissions: string[];
  /** When the payout terms were accepted for this membership; null if not yet. */
  payoutTermsAcceptedAt: string | null;
  payoutTermsVersion: string | null;
};

export type CurrentUser = {
  id: string;
  email: string | null;
  phone: string | null;
  firstName: string;
  lastName: string;
  displayName: string;
  initials: string;
  avatarUrl: string | null;
  residence: string | null;
  identificationNumberMasked: string | null;
  hasIban: boolean;
  ibanMasked: string | null;
  language: string;
  profileComplete: boolean;
  /** EasyWork platform operator (the operator console is on the web only). */
  platformOperator: boolean;
  memberships: Membership[];
};

export type ProfilePatch = Partial<{
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  residence: string;
  identificationNumber: string;
  language: Language;
}>;

export function parseMembership(value: unknown): Membership {
  const m = record(value);
  return {
    membershipId: uuid(m.membershipId),
    organizationId: uuid(m.organizationId),
    organizationName: str(m.organizationName),
    role: oneOf(m.role, ['owner', 'manager', 'employee'] as const),
    status: str(m.status),
    organizationStatus: oneOf(m.organizationStatus, ['active', 'suspended'] as const),
    position: optStr(m.position),
    hourlyRate: num(m.hourlyRate),
    locationIds: list(m.locationIds, uuid),
    locations: list(m.locations, item => { const l = record(item); return { id: uuid(l.id), name: str(l.name) }; }),
    permissions: list(m.permissions, str),
    payoutTermsAcceptedAt: optInstant(m.payoutTermsAcceptedAt),
    payoutTermsVersion: optStr(m.payoutTermsVersion),
  };
}

export function parseCurrentUser(value: unknown): CurrentUser {
  const u = record(value);
  const memberships = list(u.memberships, parseMembership);
  if (new Set(memberships.map(m => m.organizationId)).size !== memberships.length) fail();
  return {
    id: uuid(u.id),
    email: optStr(u.email),
    phone: optStr(u.phone),
    firstName: str(u.firstName),
    lastName: str(u.lastName),
    displayName: str(u.displayName),
    initials: str(u.initials),
    avatarUrl: optStr(u.avatarUrl),
    residence: optStr(u.residence),
    identificationNumberMasked: optStr(u.identificationNumberMasked),
    hasIban: bool(u.hasIban),
    ibanMasked: optStr(u.ibanMasked),
    language: str(u.language),
    profileComplete: bool(u.profileComplete),
    platformOperator: bool(u.platformOperator),
    memberships,
  };
}

/** A live membership whose payout terms are not accepted yet (it cannot become active without them). */
export const payoutTermsPending = (membership: Pick<Membership, 'status' | 'payoutTermsAcceptedAt'>) =>
  // Only onboarding needs the consent; members active before payout terms existed are not asked again.
  membership.status === 'onboarding' && membership.payoutTermsAcceptedAt === null;

/** Some membership is still onboarding because the payout terms are not accepted. */
export const awaitingPayoutTerms = (user: Pick<CurrentUser, 'memberships'>) =>
  user.memberships.some(payoutTermsPending);

export const hasPermission = (membership: Pick<Membership, 'permissions'>, permission: string) =>
  membership.permissions.some(granted => granted === permission || granted.startsWith(`${permission}:`));

/**
 * The signed-in person (`/users/me`). These calls carry no organization: the
 * subject comes from the access token. PATCH and PUT set absolute values, so
 * replaying them after a refreshed 401 cannot double an effect.
 */
export class UsersApi {
  constructor(private readonly client: ApiClient, private readonly session: SessionManager) {}

  async me(signal?: AbortSignal): Promise<CurrentUser> {
    return parseCurrentUser(await this.session.authorized(accessToken =>
      this.client.request('/users/me', { accessToken, signal }), { replay: true }));
  }

  async update(patch: ProfilePatch): Promise<CurrentUser> {
    return parseCurrentUser(await this.session.authorized(accessToken =>
      this.client.request('/users/me', { method: 'PATCH', accessToken, body: patch }), { replay: true }));
  }

  /**
   * Full replacement of the payout IBAN; the negotiated rate is never client-editable.
   * `acceptPayoutTerms` records acceptance of the current payout terms on every
   * membership that has none (the server takes it only together with the IBAN).
   */
  async replacePaymentDetails(iban: string, options: { acceptPayoutTerms?: boolean } = {}): Promise<CurrentUser> {
    const body = options.acceptPayoutTerms ? { iban, acceptPayoutTerms: true } : { iban };
    return parseCurrentUser(await this.session.authorized(accessToken =>
      this.client.request('/users/me/payment-details', { method: 'PUT', accessToken, body }), { replay: true }));
  }

  /** Upserts this device's push token (keyed by token, so a repeat is harmless). */
  async registerPushDevice(token: string, platform: 'ios' | 'android'): Promise<void> {
    await this.session.authorized(accessToken =>
      this.client.request('/users/me/push-devices', { method: 'POST', accessToken, body: { token, platform } }), { replay: true });
  }

  /** Stops pushes to this device for the signed-in person; an unknown token is not an error. */
  async unregisterPushDevice(token: string): Promise<void> {
    await this.session.authorized(accessToken =>
      this.client.request(`/users/me/push-devices/${segment(token)}`, { method: 'DELETE', accessToken }), { replay: true });
  }
}

/** Employer applications submitted from the sign-up flow (reviewed by EasyWork operators). */
export type EmployerApplicationInput = {
  contactFirstName: string;
  contactLastName: string;
  workEmail: string;
  phone: string;
  companyName: string;
  registrationNumber: string;
  address: string;
  country: string;
  industry: string;
  employeeCount?: string;
  comment?: string;
};
export type EmployerApplicationStatus = 'submitted' | 'approved' | 'rejected';
export type EmployerApplication = EmployerApplicationInput & {
  id: string; status: EmployerApplicationStatus; createdAt: string;
  decidedAt: string | null;
  /** Why an EasyWork operator rejected it. */
  decisionReason: string | null;
  /** The organization created on approval (the applicant is its owner). */
  organizationId: string | null;
};

function parseApplication(value: unknown): EmployerApplication {
  const a = record(value);
  return {
    id: uuid(a.id), status: oneOf(a.status, ['submitted', 'approved', 'rejected'] as const), createdAt: instant(a.createdAt),
    decidedAt: optInstant(a.decidedAt), decisionReason: optStr(a.decisionReason),
    organizationId: a.organizationId === null || a.organizationId === undefined ? null : uuid(a.organizationId),
    contactFirstName: str(a.contactFirstName), contactLastName: str(a.contactLastName), workEmail: str(a.workEmail),
    phone: str(a.phone), companyName: str(a.companyName), registrationNumber: str(a.registrationNumber),
    address: str(a.address), country: str(a.country), industry: str(a.industry),
    ...(typeof a.employeeCount === 'string' ? { employeeCount: a.employeeCount } : {}),
    ...(typeof a.comment === 'string' ? { comment: a.comment } : {}),
  };
}

export class EmployerApplicationsApi {
  constructor(private readonly client: ApiClient, private readonly session: SessionManager) {}

  /** Submitted once; a 401 refreshes the session but is not replayed (no idempotency key on this route). */
  async create(input: EmployerApplicationInput): Promise<EmployerApplication> {
    const body = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined && value !== ''));
    return parseApplication(await this.session.authorized(accessToken =>
      this.client.request('/employer-applications', { method: 'POST', accessToken, body }), { replay: false }));
  }

  async mine(signal?: AbortSignal): Promise<EmployerApplication[]> {
    return items(await this.session.authorized(accessToken =>
      this.client.request('/employer-applications/mine', { accessToken, signal }), { replay: true }), parseApplication);
  }
}

/** The most recent application, which decides what the applicant sees. */
export function latestApplication(applications: ReadonlyArray<EmployerApplication>): EmployerApplication | null {
  return applications.reduce<EmployerApplication | null>((latest, a) => (!latest || a.createdAt > latest.createdAt ? a : latest), null);
}
