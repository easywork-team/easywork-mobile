import { ApiClient, segment } from './client';
import { num, oneOf, optNum, optStr, record, str, uuid } from './contract';
import { SessionManager } from '../auth/session';

export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';

/** What an invitation link offers. The token is a secret: never log it. */
export type Invitation = {
  id: string;
  role: 'owner' | 'manager' | 'employee';
  name: string;
  email: string | null;
  phone: string | null;
  hourlyRate: number;
  /** Hourly (hours × rate) or fixed (a monthly salary prorated per pay period). */
  payType: 'hourly' | 'fixed';
  /** Monthly salary in GEL for fixed pay; null when hourly. */
  monthlySalary: number | null;
  currency: string;
  status: InvitationStatus;
  expiresAt: string | null;
  organizationId: string;
  organizationName: string;
  locationName: string | null;
  positionName: string | null;
};

export function parseInvitation(value: unknown): Invitation {
  const i = record(value);
  return {
    id: uuid(i.id), role: oneOf(i.role, ['owner', 'manager', 'employee'] as const), name: str(i.name),
    email: optStr(i.email), phone: optStr(i.phone), hourlyRate: num(i.hourlyRate),
    payType: oneOf(i.payType, ['hourly', 'fixed'] as const), monthlySalary: optNum(i.monthlySalary), currency: str(i.currency),
    status: oneOf(i.status, ['pending', 'accepted', 'declined', 'revoked', 'expired'] as const), expiresAt: optStr(i.expiresAt),
    organizationId: uuid(i.organizationId), organizationName: str(i.organizationName),
    locationName: optStr(i.locationName), positionName: optStr(i.positionName),
  };
}

export type Acceptance = { membershipId: string; organizationId: string; membershipStatus: string };

export class InvitationsApi {
  constructor(private readonly client: ApiClient, private readonly session: SessionManager) {}

  /** Public: anyone holding the link may read what it offers. */
  async byToken(token: string, signal?: AbortSignal): Promise<Invitation> {
    return parseInvitation(await this.client.request(`/invitations/by-token/${segment(token)}`, { signal }));
  }

  /**
   * Creates the membership. It is active at once only with a name, an IBAN (given
   * here or before) and `acceptPayoutTerms`; otherwise it stays onboarding. One-way.
   */
  async accept(token: string, options: { iban?: string; acceptPayoutTerms?: boolean } = {}): Promise<Acceptance> {
    const body = { ...(options.iban ? { iban: options.iban } : {}), ...(options.acceptPayoutTerms ? { acceptPayoutTerms: true } : {}) };
    const r = record(await this.session.authorized(accessToken => this.client.request(`/invitations/by-token/${segment(token)}/acceptance`, {
      method: 'POST', accessToken, body,
    }), { replay: false }));
    return { membershipId: uuid(r.membershipId), organizationId: uuid(r.organizationId), membershipStatus: str(r.membershipStatus) };
  }

  async decline(token: string, comment?: string): Promise<void> {
    await this.session.authorized(accessToken => this.client.request(`/invitations/by-token/${segment(token)}/decline`, {
      method: 'POST', accessToken, body: comment ? { comment } : {},
    }), { replay: false });
  }
}
