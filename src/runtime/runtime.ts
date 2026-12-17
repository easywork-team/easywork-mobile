import { ApiClient, FetchLike } from '../api/client';
import { AuthApi } from '../api/auth';
import { InvitationsApi } from '../api/invitations';
import { organizationRequester, TenantRequester, TenantScope } from '../api/tenantScope';
import { EmployerApplicationsApi, UsersApi } from '../api/users';
import { PendingInvitation } from '../auth/pendingInvitation';
import { SecretStore, SessionManager } from '../auth/session';
import { geofenceAgent } from '../geofence/agent';
import { unregisterPushDevice } from './push';

/** Every API service the app uses, wired to one base URL and one session. */
export type AppRuntime = {
  client: ApiClient;
  auth: AuthApi;
  session: SessionManager;
  users: UsersApi;
  tenant: TenantScope;
  invitations: InvitationsApi;
  employerApplications: EmployerApplicationsApi;
  pendingInvitation: PendingInvitation;
};

export function createRuntime(baseUrl: string, stores: { refresh: SecretStore; invitation: SecretStore }, options: {
  fetch?: FetchLike; timeoutMs?: number; now?: () => number;
} = {}): AppRuntime {
  const client = new ApiClient(baseUrl, options.timeoutMs, options.fetch);
  const auth = new AuthApi(client);
  const session = new SessionManager(auth, stores.refresh, options.now);
  const tenant = new TenantScope(client, session);
  // A lost session must never leave the previous user's organization selected.
  session.onSessionLoss(() => tenant.select(null));
  return {
    client, auth, session, tenant,
    users: new UsersApi(client, session),
    invitations: new InvitationsApi(client, session),
    employerApplications: new EmployerApplicationsApi(client, session),
    pendingInvitation: new PendingInvitation(stores.invitation),
  };
}

/**
 * Requests for geofence events, which may run in a background task before any
 * screen restored the session. Null when nobody is signed in (or the session
 * cannot be restored right now, e.g. offline): the event then waits on the device.
 */
export function geofenceRequester(runtime: AppRuntime | null): (organizationId: string) => Promise<TenantRequester | null> {
  return async organizationId => {
    if (!runtime) return null;
    if (!runtime.session.hasSession()) await runtime.session.restore();
    if (!runtime.session.hasSession()) return null;
    return organizationRequester(runtime.client, runtime.session, organizationId);
  };
}

/**
 * Signs out: forgets this device's push token and this person's geofences and unsent clock events, clears the
 * selected organization and the pending invitation, then the session. Resolves with whether the server confirmed
 * the revocation.
 */
export async function signOut(runtime: AppRuntime): Promise<{ serverConfirmed: boolean; invitationCleared: boolean }> {
  await unregisterPushDevice(runtime.users);
  // Geofencing is stopped before the session ends; a storage failure must not keep anyone signed in.
  await geofenceAgent()?.clear().catch(() => undefined);
  runtime.tenant.select(null);
  const result = await runtime.session.logout();
  let invitationCleared = true;
  try { await runtime.pendingInvitation.set(undefined); } catch { invitationCleared = false; }
  return { ...result, invitationCleared };
}
