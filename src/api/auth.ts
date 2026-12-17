import { ApiClient } from './client';
import { bool, fail, num, optStr, record, str } from './contract';

export type SocialProvider = 'google' | 'apple';
export type Language = 'ru' | 'ka' | 'en';

/** Access token (short-lived, memory only) and opaque rotating refresh token (Keychain/Keystore). */
export type TokenSet = { accessToken: string; refreshToken: string; expiresIn: number };

export type SocialSessionResult =
  | { registrationRequired: false; tokens: TokenSet }
  | { registrationRequired: true; provider: SocialProvider; email: string | null; displayName: string | null };

export type Registration = {
  firstName: string;
  lastName?: string;
  language?: Language;
} & (
  | { email: string; phone?: string; password: string; provider?: never; idToken?: never }
  | { provider: SocialProvider; idToken: string; email?: never; phone?: never; password?: never }
);

export function parseTokens(value: unknown): TokenSet {
  const body = record(value);
  const accessToken = str(body.accessToken);
  const refreshToken = str(body.refreshToken);
  const expiresIn = num(body.expiresIn);
  if (!accessToken || refreshToken.length < 10 || expiresIn <= 0) fail();
  return { accessToken, refreshToken, expiresIn };
}

/** `/auth/*` operations. Every session is opened with `client: 'mobile'` (bearer audience). */
export class AuthApi {
  constructor(private readonly client: ApiClient) {}

  async passwordSession(identifier: string, password: string): Promise<TokenSet> {
    return parseTokens(await this.client.request('/auth/sessions', {
      method: 'POST', body: { identifier, password, client: 'mobile' },
    }));
  }

  async socialSession(provider: SocialProvider, idToken: string): Promise<SocialSessionResult> {
    const body = record(await this.client.request('/auth/sessions', {
      method: 'POST', body: { provider, idToken, client: 'mobile' },
    }));
    if (bool(body.registrationRequired)) {
      return { registrationRequired: true, provider, email: optStr(body.email), displayName: optStr(body.displayName) };
    }
    return { registrationRequired: false, tokens: parseTokens(body) };
  }

  async register(input: Registration): Promise<TokenSet> {
    return parseTokens(await this.client.request('/auth/registrations', {
      method: 'POST', body: { ...input, client: 'mobile' },
    }));
  }

  async refresh(refreshToken: string): Promise<TokenSet> {
    return parseTokens(await this.client.request('/auth/session-refreshes', { method: 'POST', body: { refreshToken } }));
  }

  /** Revokes the server session behind this access token (its whole refresh family). */
  async logout(accessToken: string): Promise<void> {
    await this.client.request('/auth/session', { method: 'DELETE', accessToken });
  }
}
