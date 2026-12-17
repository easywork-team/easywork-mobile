import { ApiClient, ApiError, RequestOptions } from './client';
import { isUuid } from './contract';
import { Membership } from './users';
import { SessionManager } from '../auth/session';

export type Tenant = Readonly<Membership>;
export type TenantRequestOptions = Omit<RequestOptions, 'accessToken' | 'organizationId'>;

/** What tenant-scoped API functions need: one authenticated request bound to the selected organization. */
export interface TenantRequester {
  request<T = unknown>(path: string, options?: TenantRequestOptions): Promise<T>;
}

/**
 * The selected organization. Every request carries `X-Organization-Id`; the
 * server resolves role and scope from the live membership on each call.
 * Switching organization aborts in-flight requests and late results are
 * rejected as cancelled, so a screen can never receive another tenant's data.
 */
export class TenantScope implements TenantRequester {
  private generation = 0;
  private controller = new AbortController();
  private context: Tenant | null = null;
  private listeners = new Set<(tenant: Tenant | null) => void>();

  constructor(private readonly client: ApiClient, private readonly session: SessionManager) {}

  select(membership: Membership | null): void {
    if (membership && (!isUuid(membership.organizationId) || !isUuid(membership.membershipId) ||
        !['owner', 'manager', 'employee'].includes(membership.role))) throw new Error('Invalid tenant context');
    this.controller.abort();
    this.controller = new AbortController();
    this.generation++;
    this.context = membership ? Object.freeze({ ...membership }) : null;
    this.listeners.forEach(listener => listener(this.context));
  }

  current(): Tenant | null { return this.context; }
  scopeGeneration(): number { return this.generation; }

  subscribe(listener: (tenant: Tenant | null) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  async request<T = unknown>(path: string, options: TenantRequestOptions = {}): Promise<T> {
    const tenant = this.context;
    if (!tenant) throw new Error('No selected organization');
    const generation = this.generation;
    const tenantSignal = this.controller.signal;
    const combined = new AbortController();
    const abort = () => combined.abort();
    if (options.signal?.aborted || tenantSignal.aborted) throw new ApiError('cancelled');
    options.signal?.addEventListener('abort', abort);
    tenantSignal.addEventListener('abort', abort);
    const method = options.method ?? 'GET';
    // After a refreshed 401 only reads, full replacements (PUT) and writes the
    // server deduplicates by Idempotency-Key are sent again.
    const replay = method === 'GET' || method === 'PUT' || options.idempotencyKey !== undefined;
    const stale = () => generation !== this.generation || options.signal?.aborted;
    try {
      const result = await this.session.authorized(accessToken => {
        if (stale()) throw new ApiError('cancelled');
        return this.client.request<T>(path, { ...options, accessToken, organizationId: tenant.organizationId, signal: combined.signal });
      }, { replay });
      if (stale()) throw new ApiError('cancelled');
      return result;
    } catch (error) {
      if (stale()) throw new ApiError('cancelled');
      throw error;
    } finally {
      options.signal?.removeEventListener('abort', abort);
      tenantSignal.removeEventListener('abort', abort);
    }
  }
}

/**
 * Requests bound to one organization outside the selected-tenant flow, for work
 * that runs without the workspace on screen (geofence events in the background).
 */
export function organizationRequester(client: ApiClient, session: SessionManager, organizationId: string): TenantRequester {
  if (!isUuid(organizationId)) throw new Error('Invalid organization');
  return {
    request<T = unknown>(path: string, options: TenantRequestOptions = {}): Promise<T> {
      const method = options.method ?? 'GET';
      const replay = method === 'GET' || method === 'PUT' || options.idempotencyKey !== undefined;
      return session.authorized(accessToken => client.request<T>(path, { ...options, accessToken, organizationId }), { replay });
    },
  };
}
