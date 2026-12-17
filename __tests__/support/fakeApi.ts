import type { FetchLike } from '../../src/api/client';

export type RecordedRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: any;
};

type Reply = { status?: number; body?: unknown; raw?: string; headers?: Record<string, string> };
type Handler = (request: RecordedRequest, params: Record<string, string>) => Reply | unknown | Promise<Reply | unknown>;

/** `reply(422, body)` from a handler sends that status; any other return value is a 200 JSON body. */
export const reply = (status: number, body?: unknown): Reply & { __reply: true } => ({ status, body, __reply: true });
/** A non-JSON body (CSV exports) sent as-is. */
export const rawReply = (raw: string, status = 200): Reply & { __reply: true } => ({ status, raw, __reply: true });
export const apiError = (status: number, code: string, fields?: { field: string; message: string }[]) =>
  reply(status, { error: { code, message: code, ...(fields ? { fields } : {}) } });

/**
 * In-memory HTTP backend at the `fetch` boundary. Routes are matched on method
 * and `/api/v1`-relative path (`:param` segments); every request is recorded
 * so tests can assert on exactly what the app sent.
 */
export function fakeApi() {
  const routes: { method: string; pattern: RegExp; keys: string[]; handler: Handler }[] = [];
  const requests: RecordedRequest[] = [];

  const on = (method: string, path: string, handler: Handler) => {
    const keys: string[] = [];
    const pattern = new RegExp(`^${path.replace(/:([a-zA-Z]+)/g, (_, key) => { keys.push(key); return '([^/]+)'; })}$`);
    routes.unshift({ method, pattern, keys, handler });
    return api;
  };

  const fetch: FetchLike = async (url, init) => {
    const parsed = new URL(url);
    if (!parsed.pathname.startsWith('/api/v1/')) throw new Error(`Unexpected URL ${url}`);
    const path = parsed.pathname.slice('/api/v1'.length);
    const request: RecordedRequest = {
      method: init.method, path, query: Object.fromEntries(parsed.searchParams.entries()),
      headers: init.headers, body: init.body === undefined ? undefined : JSON.parse(init.body),
    };
    requests.push(request);
    for (const route of routes) {
      const match = route.method === init.method ? route.pattern.exec(path) : null;
      if (!match) continue;
      const params = Object.fromEntries(route.keys.map((key, index) => [key, decodeURIComponent(match[index + 1])]));
      const result = await route.handler(request, params);
      const out: Reply = result && typeof result === 'object' && '__reply' in (result as object) ? result as Reply : { status: 200, body: result };
      const status = out.status ?? 200;
      const text = out.raw ?? (out.body === undefined ? '' : JSON.stringify(out.body));
      return {
        ok: status >= 200 && status < 300, status,
        text: async () => text,
        headers: { get: (name: string) => out.headers?.[name] ?? null },
      };
    }
    const text = JSON.stringify({ error: { code: 'not_found', message: `No fake route for ${init.method} ${path}` } });
    return { ok: false, status: 404, text: async () => text, headers: { get: () => null } };
  };

  const api = {
    fetch,
    requests,
    on,
    get: (path: string, handler: Handler) => on('GET', path, handler),
    post: (path: string, handler: Handler) => on('POST', path, handler),
    put: (path: string, handler: Handler) => on('PUT', path, handler),
    patch: (path: string, handler: Handler) => on('PATCH', path, handler),
    delete: (path: string, handler: Handler) => on('DELETE', path, handler),
    /** Requests matching method and path (exact or RegExp). */
    sent: (method: string, path: string | RegExp) => requests.filter(r => r.method === method && (typeof path === 'string' ? r.path === path : path.test(r.path))),
  };
  return api;
}

export type FakeApi = ReturnType<typeof fakeApi>;
