import { ApiError } from '../../src/api/client';
import { memoryStore } from '../../src/auth/secureStore';
import { createRuntime } from '../../src/runtime/runtime';
import { apiError, fakeApi, reply } from '../support/fakeApi';
import { tokens } from '../support/fixtures';
import { BASE_URL } from '../support/render';

function setup(options: { now?: () => number; stored?: string | null } = {}) {
  const api = fakeApi();
  const refresh = memoryStore(options.stored ?? null);
  const runtime = createRuntime(BASE_URL, { refresh, invitation: memoryStore() }, { fetch: api.fetch, now: options.now });
  let generation = 1;
  api.post('/auth/sessions', () => tokens(1));
  api.post('/auth/session-refreshes', () => tokens(++generation));
  return { api, refresh, runtime };
}

const call = (runtime: ReturnType<typeof setup>['runtime'], method: 'GET' | 'POST', path: string, idempotencyKey?: string) =>
  runtime.session.authorized(accessToken => runtime.client.request(path, { method, accessToken, ...(method === 'POST' ? { body: {} } : {}), idempotencyKey }),
    { replay: method === 'GET' || !!idempotencyKey });

describe('session', () => {
  test('password sign-in opens a mobile session and keeps only the refresh token in secure storage', async () => {
    const { api, refresh, runtime } = setup();
    await runtime.session.signIn(() => runtime.auth.passwordSession('nino@example.ge', 'pw'));
    expect(api.sent('POST', '/auth/sessions')[0].body).toEqual({ identifier: 'nino@example.ge', password: 'pw', client: 'mobile' });
    expect(refresh.value).toBe('refresh-token-1');
    expect(runtime.session.hasSession()).toBe(true);
    await expect(runtime.session.signIn(() => runtime.auth.passwordSession('other', 'pw'))).rejects.toThrow('Sign out before switching accounts');
  });

  test('concurrent 401s share one serialized refresh and reads are replayed with the rotated token', async () => {
    const { api, refresh, runtime } = setup();
    await runtime.session.signIn(() => runtime.auth.passwordSession('a', 'b'));
    api.get('/users/me', request => request.headers.Authorization === 'Bearer access-1' ? apiError(401, 'unauthenticated') : { ok: true });
    const results = await Promise.all([call(runtime, 'GET', '/users/me'), call(runtime, 'GET', '/users/me'), call(runtime, 'GET', '/users/me')]);
    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(api.sent('POST', '/auth/session-refreshes')).toHaveLength(1);
    expect(api.sent('POST', '/auth/session-refreshes')[0].body).toEqual({ refreshToken: 'refresh-token-1' });
    expect(refresh.value).toBe('refresh-token-2');
  });

  test('a write without Idempotency-Key is never replayed after a 401; a keyed write is', async () => {
    const { api, runtime } = setup();
    await runtime.session.signIn(() => runtime.auth.passwordSession('a', 'b'));
    api.post('/time-off-requests', request => request.headers.Authorization === 'Bearer access-1' ? apiError(401, 'unauthenticated') : reply(201, { ok: true }));
    await expect(call(runtime, 'POST', '/time-off-requests')).rejects.toMatchObject({ status: 401 });
    expect(api.sent('POST', '/time-off-requests')).toHaveLength(1);
    expect(api.sent('POST', '/auth/session-refreshes')).toHaveLength(1);

    api.post('/timesheet-corrections', request => request.headers.Authorization === 'Bearer access-2' ? apiError(401, 'unauthenticated') : reply(201, { ok: true }));
    await expect(call(runtime, 'POST', '/timesheet-corrections', 'key-12345678')).resolves.toEqual({ ok: true });
    const sent = api.sent('POST', '/timesheet-corrections');
    expect(sent).toHaveLength(2);
    expect(sent.map(r => r.headers['Idempotency-Key'])).toEqual(['key-12345678', 'key-12345678']);
  });

  test('refreshes before the access token expires', async () => {
    let now = 1_000_000;
    const { api, runtime } = setup({ now: () => now });
    await runtime.session.signIn(() => runtime.auth.passwordSession('a', 'b'));
    api.get('/users/me', request => ({ token: request.headers.Authorization }));
    now += 590_000; // 10 s before the 600 s expiry
    await expect(call(runtime, 'GET', '/users/me')).resolves.toEqual({ token: 'Bearer access-2' });
  });

  test('a rejected refresh token ends the session, clears secure storage and notifies listeners', async () => {
    const { api, refresh, runtime } = setup();
    await runtime.session.signIn(() => runtime.auth.passwordSession('a', 'b'));
    const lost = jest.fn();
    runtime.session.onSessionLoss(lost);
    api.post('/auth/session-refreshes', () => apiError(401, 'invalid_refresh'));
    api.get('/users/me', () => apiError(401, 'unauthenticated'));
    await expect(call(runtime, 'GET', '/users/me')).rejects.toMatchObject({ code: 'invalid_refresh' });
    expect(lost).toHaveBeenCalledTimes(1);
    expect(refresh.value).toBeNull();
    expect(runtime.session.hasSession()).toBe(false);
  });

  test('restore rotates the stored token; offline keeps it for a later attempt, a rejected one is dropped', async () => {
    const restored = setup({ stored: 'refresh-token-1' });
    await expect(restored.runtime.session.restore()).resolves.toBe('restored');
    expect(restored.refresh.value).toBe('refresh-token-2');

    const offline = setup({ stored: 'refresh-token-1' });
    offline.api.post('/auth/session-refreshes', () => { throw new TypeError('Network request failed'); });
    await expect(offline.runtime.session.restore()).resolves.toBe('offline');
    expect(offline.refresh.value).toBe('refresh-token-1');

    const revoked = setup({ stored: 'refresh-token-1' });
    revoked.api.post('/auth/session-refreshes', () => apiError(401, 'invalid_refresh'));
    await expect(revoked.runtime.session.restore()).resolves.toBe('none');
    expect(revoked.refresh.value).toBeNull();
  });

  test('logout clears local credentials and revokes the server session', async () => {
    const { api, refresh, runtime } = setup();
    await runtime.session.signIn(() => runtime.auth.passwordSession('a', 'b'));
    api.delete('/auth/session', () => reply(204));
    await expect(runtime.session.logout()).resolves.toEqual({ serverConfirmed: true });
    expect(api.sent('DELETE', '/auth/session')[0].headers.Authorization).toBe('Bearer access-1');
    expect(refresh.value).toBeNull();
    expect(runtime.session.hasSession()).toBe(false);
    await expect(call(runtime, 'GET', '/users/me')).rejects.toBeInstanceOf(ApiError);
  });

  test('logout reports an unconfirmed revocation when the server is unreachable', async () => {
    const { api, refresh, runtime } = setup();
    await runtime.session.signIn(() => runtime.auth.passwordSession('a', 'b'));
    api.delete('/auth/session', () => { throw new TypeError('offline'); });
    await expect(runtime.session.logout()).resolves.toEqual({ serverConfirmed: false });
    expect(refresh.value).toBeNull();
  });

  test('switching organization cancels requests of the previous one', async () => {
    const { api, runtime } = setup();
    await runtime.session.signIn(() => runtime.auth.passwordSession('a', 'b'));
    let release: (value: unknown) => void = () => undefined;
    api.get('/shifts', () => new Promise<unknown>(resolve => { release = resolve; }));
    const membership = {
      membershipId: '33333333-3333-4333-8333-333333333333', organizationId: '22222222-2222-4222-8222-222222222222', organizationName: 'A',
      role: 'employee' as const, status: 'active', position: null, hourlyRate: 10, locationIds: [], locations: [], permissions: [],
      organizationStatus: 'active' as const, payoutTermsAcceptedAt: null, payoutTermsVersion: null,
    };
    runtime.tenant.select(membership);
    const pending = runtime.tenant.request('/shifts');
    await new Promise<void>(resolve => { setTimeout(resolve, 0); });
    expect(api.requests.at(-1)?.headers['X-Organization-Id']).toBe(membership.organizationId);
    runtime.tenant.select({ ...membership, organizationId: '22222222-2222-4222-8222-333333333333' });
    release({ items: [] });
    await expect(pending).rejects.toMatchObject({ kind: 'cancelled' });
  });
});
