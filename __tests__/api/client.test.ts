import { ApiClient, ApiError, FetchLike, segment } from '../../src/api/client';
import { apiError, fakeApi, reply } from '../support/fakeApi';

describe('ApiClient', () => {
  test('sends JSON with bearer token, organization header, idempotency key and encoded query under /api/v1', async () => {
    const api = fakeApi().post('/shifts/:id/clock-events', () => reply(201, { ok: true }));
    const client = new ApiClient('http://api.test/', 1000, api.fetch);
    await client.request('/shifts/abc/clock-events', {
      method: 'POST', body: { kind: 'in' }, accessToken: 'token', organizationId: 'org-1', idempotencyKey: 'key-12345678',
    });
    const [sent] = api.requests;
    expect(sent.path).toBe('/shifts/abc/clock-events');
    expect(sent.headers).toMatchObject({
      Authorization: 'Bearer token', 'X-Organization-Id': 'org-1', 'Idempotency-Key': 'key-12345678', 'Content-Type': 'application/json',
    });
    expect(sent.body).toEqual({ kind: 'in' });

    await client.request('/shifts', { query: { from: '2026-05-01', status: undefined, q: 'a b&c' } }).catch(() => undefined);
    expect(api.requests[1].query).toEqual({ from: '2026-05-01', q: 'a b&c' });
  });

  test('rejects unsafe paths, base URLs and idempotency keys on reads', async () => {
    const client = new ApiClient('https://api.test', 1000, fakeApi().fetch);
    await expect(client.request('/shifts/../users')).rejects.toThrow('Invalid API path');
    await expect(client.request('//evil.test/x')).rejects.toThrow('Invalid API path');
    await expect(client.request('/shifts?x=1')).rejects.toThrow('Invalid API path');
    await expect(client.request('/shifts', { idempotencyKey: 'key-12345678' })).rejects.toThrow('Invalid idempotency key');
    expect(() => new ApiClient('ftp://api.test')).toThrow('Invalid API base URL');
    expect(() => segment('..')).toThrow(ApiError);
    expect(segment('a/b')).toBe('a%2Fb');
  });

  test('maps the NestJS error envelope to code, field messages and Retry-After', async () => {
    const api = fakeApi()
      .post('/auth/registrations', () => apiError(422, 'validation_failed', [{ field: 'email', message: 'Invalid email' }]))
      .post('/auth/sessions', () => ({ __reply: true, status: 429, body: { error: { code: 'rate_limited', message: 'Slow down' } }, headers: { 'Retry-After': '30' } }));
    const client = new ApiClient('http://api.test', 1000, api.fetch);
    const failure = await client.request('/auth/registrations', { method: 'POST', body: {} }).catch((error: ApiError) => error) as ApiError;
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ kind: 'http', status: 422, code: 'validation_failed' });
    expect(failure.fieldMessage('email')).toBe('Invalid email');
    const limited = await client.request('/auth/sessions', { method: 'POST', body: {} }).catch(error => error);
    expect(limited).toMatchObject({ status: 429, code: 'rate_limited', retryAfter: 30, serverMessage: 'Slow down' });
  });

  test('distinguishes 204, non-JSON error pages, network failures, timeouts and cancellation', async () => {
    const html: FetchLike = async () => ({ ok: false, status: 502, text: async () => '<html>bad gateway</html>' });
    await expect(new ApiClient('http://api.test', 1000, html).request('/shifts')).rejects.toMatchObject({ kind: 'http', status: 502 });

    const empty: FetchLike = async () => ({ ok: true, status: 204, text: async () => '' });
    await expect(new ApiClient('http://api.test', 1000, empty).request('/auth/session', { method: 'DELETE' })).resolves.toBeUndefined();

    const offline: FetchLike = async () => { throw new TypeError('Network request failed'); };
    await expect(new ApiClient('http://api.test', 1000, offline).request('/shifts')).rejects.toMatchObject({ kind: 'network' });

    const hanging: FetchLike = (_url, init) => new Promise((_resolve, rejectRequest) => {
      init.signal.addEventListener('abort', () => rejectRequest(new Error('aborted')));
    });
    await expect(new ApiClient('http://api.test', 10, hanging).request('/shifts')).rejects.toMatchObject({ kind: 'timeout' });

    const controller = new AbortController();
    const pending = new ApiClient('http://api.test', 1000, hanging).request('/shifts', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: 'cancelled' });
  });
});
