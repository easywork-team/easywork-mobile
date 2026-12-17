import { AuthApi, TokenSet } from '../api/auth';
import { ApiError, isApiError } from '../api/client';

/** Implementations must use platform-protected storage (Keychain/Keystore), never AsyncStorage. */
export interface SecretStore {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  clear(): Promise<void>;
}

type Current = { accessToken: string; refreshToken: string; expiresAt: number };
export type RestoreResult = 'restored' | 'none' | 'offline' | 'expired';

/** Refresh this long before the access token expires so writes rarely meet a 401. */
const EARLY_REFRESH_MS = 30_000;

/** The server answered and rejected the credential; anything else may be transient. */
const definitive = (error: unknown) =>
  error instanceof ApiError && (error.kind === 'contract' || (error.kind === 'http' && error.status !== undefined && error.status < 500));

export const noSession = () => new ApiError('http', 401, 'no_session');

/**
 * Holds the access token in memory and the refresh token in secure storage.
 * Rotations are serialized: concurrent 401s share one refresh, and every
 * rotated token is persisted before it is used. A generation counter stops
 * late results from an older session (or a signed-out one) from being applied.
 */
export class SessionManager {
  private current: Current | null = null;
  private generation = 0;
  private rotation: { generation: number; promise: Promise<Current> } | null = null;
  private storage: Promise<void> = Promise.resolve();
  private closing = false;
  private lossListeners = new Set<() => void>();

  constructor(private readonly auth: AuthApi, private readonly store: SecretStore, private readonly now: () => number = () => Date.now()) {}

  hasSession(): boolean { return this.current !== null && !this.closing; }
  sessionGeneration(): number { return this.generation; }

  onSessionLoss(listener: () => void): () => void {
    this.lossListeners.add(listener);
    return () => { this.lossListeners.delete(listener); };
  }

  private persist(action: () => Promise<void>): Promise<void> {
    const operation = this.storage.then(action);
    this.storage = operation.catch(() => {});
    return operation;
  }

  private async writeIfCurrent(generation: number, token: string): Promise<void> {
    if (generation !== this.generation) throw new Error('Session changed');
    await this.store.write(token);
    if (generation !== this.generation) {
      // A newer session or a sign-out won the race; never leave this token behind.
      await this.store.clear();
      throw new Error('Session changed');
    }
  }

  private toCurrent(tokens: TokenSet): Current {
    return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresAt: this.now() + tokens.expiresIn * 1000 };
  }

  /** Drops the session after a definitive authentication failure and tells listeners. */
  private async lose(generation: number): Promise<void> {
    if (generation !== this.generation) return;
    ++this.generation;
    const hadSession = this.current !== null;
    this.current = null;
    if (hadSession) this.lossListeners.forEach(listener => listener());
    await this.persist(() => this.store.clear()).catch(() => {});
  }

  /**
   * Opens a session with credentials obtained by `obtain` (password, social or
   * registration). A different account may only start after an explicit sign-out.
   */
  async signIn(obtain: () => Promise<TokenSet>): Promise<void> {
    if (this.closing) throw new Error('Session closing');
    if (this.current) throw new Error('Sign out before switching accounts');
    const tokens = await obtain();
    if (this.current) throw new Error('Sign out before switching accounts');
    const generation = ++this.generation;
    try {
      await this.persist(() => this.writeIfCurrent(generation, tokens.refreshToken));
    } catch (error) {
      if (generation === this.generation) await this.persist(() => this.store.clear()).catch(() => {});
      throw error;
    }
    if (generation !== this.generation) throw new Error('Session changed');
    this.current = this.toCurrent(tokens);
  }

  /** Restores a stored session at start-up. A network failure keeps the stored token for a later try. */
  async restore(): Promise<RestoreResult> {
    if (this.closing || this.current) return this.current ? 'restored' : 'none';
    const generation = this.generation;
    await this.storage;
    const token = await this.store.read();
    if (!token || generation !== this.generation) return 'none';
    try {
      await this.rotate(token);
      return 'restored';
    } catch (error) {
      // The session reached its absolute lifetime: sign in again, and say so.
      if (isApiError(error, 401, 'session_expired')) return 'expired';
      return definitive(error) ? 'none' : 'offline';
    }
  }

  refresh(): Promise<Current> {
    if (this.closing) return Promise.reject(new Error('Session closing'));
    if (!this.current) return Promise.reject(noSession());
    return this.rotate(this.current.refreshToken);
  }

  private rotate(token: string): Promise<Current> {
    const generation = this.generation;
    if (this.rotation?.generation === generation) return this.rotation.promise;
    const operation = (async () => {
      try {
        const tokens = await this.auth.refresh(token);
        await this.persist(() => this.writeIfCurrent(generation, tokens.refreshToken));
        if (generation !== this.generation) throw new Error('Session changed');
        this.current = this.toCurrent(tokens);
        return this.current;
      } catch (error) {
        // A rejected refresh token is gone for good (reuse revokes the family);
        // a network failure leaves it valid, so keep it for the next attempt.
        if (definitive(error)) await this.lose(generation);
        throw error;
      }
    })();
    this.rotation = { generation, promise: operation };
    operation.finally(() => { if (this.rotation?.promise === operation) this.rotation = null; }).catch(() => {});
    return operation;
  }

  private async freshToken(): Promise<string> {
    if (!this.current || this.closing) throw noSession();
    if (this.current.expiresAt - this.now() < EARLY_REFRESH_MS) return (await this.refresh()).accessToken;
    return this.current.accessToken;
  }

  /**
   * Runs `request` with a valid access token. After a 401 the session is
   * refreshed once; the request is replayed only when `replay` is set (reads,
   * and writes carrying an Idempotency-Key that the server deduplicates).
   */
  async authorized<T>(request: (accessToken: string) => Promise<T>, options: { replay: boolean }): Promise<T> {
    const generation = this.generation;
    const token = await this.freshToken();
    const ensureCurrent = () => { if (generation !== this.generation || !this.current) throw new ApiError('cancelled'); };
    try {
      const result = await request(token);
      ensureCurrent();
      return result;
    } catch (error) {
      if (!isApiError(error, 401)) throw error;
      ensureCurrent();
      const renewed = this.current!.accessToken === token ? (await this.refresh()).accessToken : this.current!.accessToken;
      if (!options.replay) throw error;
      try {
        const result = await request(renewed);
        ensureCurrent();
        return result;
      } catch (retryError) {
        if (isApiError(retryError, 401)) await this.lose(generation);
        throw retryError;
      }
    }
  }

  /**
   * Clears local credentials first, then revokes the server session. Returns
   * whether the server confirmed; the device is signed out either way.
   */
  async logout(): Promise<{ serverConfirmed: boolean }> {
    if (this.closing) throw new Error('Session closing');
    this.closing = true;
    try {
      // Revoke with the newest credential; an older one may already be rotated.
      if (this.rotation?.generation === this.generation) await this.rotation.promise.catch(() => undefined);
      const old = this.current;
      ++this.generation;
      this.current = null;
      try {
        await this.persist(() => this.store.clear());
      } catch (error) {
        // Keep the session so the user can retry; nothing was revoked yet.
        this.current = old;
        throw error;
      }
      if (!old) return { serverConfirmed: true };
      try {
        await this.auth.logout(old.accessToken);
        return { serverConfirmed: true };
      } catch (error) {
        if (!isApiError(error, 401)) return { serverConfirmed: false };
        try {
          const renewed = await this.auth.refresh(old.refreshToken);
          await this.auth.logout(renewed.accessToken);
          return { serverConfirmed: true };
        } catch (refreshError) {
          // A rejected refresh means the family is already revoked or expired.
          return { serverConfirmed: definitive(refreshError) };
        }
      }
    } finally {
      this.closing = false;
    }
  }
}
