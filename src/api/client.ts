/**
 * HTTP boundary for the EasyWork NestJS API (`/api/v1`). Credentials are
 * supplied per request by the session and are never persisted or logged here.
 * The client itself never retries; replay decisions belong to the session,
 * which only repeats reads and writes protected by an Idempotency-Key.
 */
export type FieldError = { field: string; message: string };
export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'cancelled' | 'contract';

export class ApiError extends Error {
  constructor(
    public readonly kind: ApiErrorKind,
    public readonly status?: number,
    /** Stable server code such as `invalid_credentials` or `slot_occupied`. */
    public readonly code?: string,
    public readonly fields: ReadonlyArray<FieldError> = [],
    public readonly retryAfter?: number,
    /** Human-readable server message; display only as a fallback. */
    public readonly serverMessage?: string,
    /** Extra members of the error envelope, e.g. `reasons` of `period_not_closable`. */
    public readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(code ? `${kind}:${code}` : kind);
    this.name = 'ApiError';
  }

  fieldMessage(field: string): string | undefined {
    return this.fields.find(item => item.field === field || item.field.startsWith(`${field}.`))?.message;
  }
}

export const isApiError = (error: unknown, status?: number, code?: string): error is ApiError =>
  error instanceof ApiError && (status === undefined || error.status === status) && (code === undefined || error.code === code);

/**
 * Seconds to wait after 429 `rate_limited`: the envelope's `retryAfterSeconds`,
 * else the `Retry-After` header; undefined when neither is known.
 */
export function retryAfterSeconds(error: unknown): number | undefined {
  if (!(error instanceof ApiError) || error.status !== 429) return undefined;
  const fromBody = error.details.retryAfterSeconds;
  if (typeof fromBody === 'number' && Number.isFinite(fromBody) && fromBody > 0) return fromBody;
  return error.retryAfter !== undefined && error.retryAfter > 0 ? error.retryAfter : undefined;
}

export const isCancelled = (error: unknown) => error instanceof ApiError && error.kind === 'cancelled';

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type QueryValue = string | number | boolean | null | undefined;

export type RequestOptions = {
  method?: Method;
  body?: unknown;
  query?: Readonly<Record<string, QueryValue>>;
  accessToken?: string;
  organizationId?: string;
  /** Sent as `Idempotency-Key`; the server replays the stored result for a repeat. */
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** `text` returns the raw body (CSV exports) instead of parsing JSON. */
  responseType?: 'json' | 'text';
};

export type FetchLike = (input: string, init: {
  method: string; headers: Record<string, string>; body?: string; signal: AbortSignal;
}) => Promise<{ ok: boolean; status: number; text(): Promise<string>; headers?: { get(name: string): string | null } }>;

const PATH = /^\/[A-Za-z0-9\-._~%:/]*$/;
const CODE = /^[a-z][a-z0-9_]{0,79}$/i;

/** Encodes one path segment taken from data (ids, tokens) so it can never add segments. */
export function segment(value: string): string {
  if (typeof value !== 'string' || !value || value === '.' || value === '..' || value.length > 512) {
    throw new ApiError('contract');
  }
  return encodeURIComponent(value);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFields(value: unknown): FieldError[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => isRecord(item) && typeof item.field === 'string' && typeof item.message === 'string'
    ? [{ field: item.field.slice(0, 120), message: item.message.slice(0, 300) }] : []).slice(0, 50);
}

const ENVELOPE = new Set(['code', 'message', 'fields', 'requestId']);
function extrasOf(error: Record<string, unknown> | undefined): Record<string, unknown> {
  return error ? Object.fromEntries(Object.entries(error).filter(([key]) => !ENVELOPE.has(key))) : {};
}

export class ApiClient {
  private readonly base: string;

  constructor(baseUrl: string, private readonly timeoutMs = 15000, private readonly fetchImpl?: FetchLike) {
    if (!/^https?:\/\/[^/?#@\s]+(\/[^?#@\s]*)?$/i.test(baseUrl)) throw new Error('Invalid API base URL');
    this.base = baseUrl.replace(/\/+$/, '');
  }

  get baseUrl(): string { return this.base; }

  async request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    if (!PATH.test(path) || path.includes('//') || /(^|\/)\.\.?(\/|$)/.test(path)) throw new Error('Invalid API path');
    const method = options.method ?? 'GET';
    const headers: Record<string, string> = { Accept: options.responseType === 'text' ? 'text/csv, application/json' : 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;
    if (options.organizationId) headers['X-Organization-Id'] = options.organizationId;
    if (options.idempotencyKey !== undefined) {
      if (method === 'GET' || !/^[A-Za-z0-9_-]{8,100}$/.test(options.idempotencyKey)) throw new Error('Invalid idempotency key');
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    const query = Object.entries(options.query ?? {})
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
      .join('&');
    const url = `${this.base}/api/v1${path}${query ? `?${query}` : ''}`;

    if (options.signal?.aborted) throw new ApiError('cancelled');
    const controller = new AbortController();
    let timedOut = false;
    const abort = () => controller.abort();
    options.signal?.addEventListener('abort', abort);
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, this.timeoutMs);
    try {
      const fetcher: FetchLike = this.fetchImpl ?? ((input, init) => fetch(input, init));
      const response = await fetcher(url, {
        method, headers, signal: controller.signal,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      });
      if (response.status === 204) return undefined as T;
      const raw = await response.text();
      if (options.responseType === 'text' && response.ok) return raw as T;
      let value: unknown;
      try {
        value = raw ? JSON.parse(raw) : undefined;
      } catch {
        // Proxies may answer with HTML error pages; keep the status for the caller.
        throw new ApiError(response.ok ? 'contract' : 'http', response.status);
      }
      if (!response.ok) {
        const error = isRecord(value) && isRecord(value.error) ? value.error : undefined;
        const code = typeof error?.code === 'string' && CODE.test(error.code) ? error.code : undefined;
        const message = typeof error?.message === 'string' ? error.message.slice(0, 300) : undefined;
        const retryHeader = response.headers?.get?.('Retry-After');
        const retryAfter = retryHeader && /^\d{1,6}$/.test(retryHeader) ? Number(retryHeader) : undefined;
        throw new ApiError('http', response.status, code, parseFields(error?.fields), retryAfter, message, extrasOf(error));
      }
      return value as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (timedOut) throw new ApiError('timeout');
      if (options.signal?.aborted) throw new ApiError('cancelled');
      throw new ApiError('network');
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    }
  }
}
