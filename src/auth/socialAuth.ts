import type { SocialProvider } from '../api/auth';
import type { AppRuntime } from '../runtime/runtime';

export type { SocialProvider };

/** A verified identity from Google or Apple: the provider ID token the server checks. */
export type SocialCredential = { idToken: string; email?: string | null; displayName?: string | null };

/**
 * Seam for native Google / Apple sign-in. `index.js` registers the SDK-backed
 * provider (`nativeSocialProvider.ts`) at start-up; tests register fakes. A
 * provider's `signIn` returns the provider ID token (`idToken`), or `null` when
 * the user cancels. The server verifies issuer, audience (GOOGLE_CLIENT_IDS /
 * APPLE_CLIENT_IDS) and signature. Without a registered provider (or without
 * the client ids in the build) the buttons explain that the method is unavailable.
 */
export interface SocialIdentityProvider {
  isAvailable(provider: SocialProvider): boolean;
  signIn(provider: SocialProvider): Promise<SocialCredential | null>;
}

const unconfigured: SocialIdentityProvider = {
  isAvailable: () => false,
  signIn: async () => { throw new SocialSignInUnavailable(); },
};

let current: SocialIdentityProvider = unconfigured;

export class SocialSignInUnavailable extends Error {
  constructor() { super('Social sign-in is not available in this build'); this.name = 'SocialSignInUnavailable'; }
}

export function setSocialIdentityProvider(provider: SocialIdentityProvider | null): void {
  current = provider ?? unconfigured;
}

export function socialSignInAvailable(provider: SocialProvider): boolean {
  return current.isAvailable(provider);
}

function splitName(credential: SocialCredential): { firstName: string; lastName: string } {
  const name = (credential.displayName ?? '').trim();
  if (name) {
    const [first, ...rest] = name.split(/\s+/);
    return { firstName: first.slice(0, 100), lastName: rest.join(' ').slice(0, 100) };
  }
  const local = (credential.email ?? '').split('@')[0]?.trim();
  return { firstName: (local || 'EasyWork').slice(0, 100), lastName: '' };
}

export type SocialOutcome = 'signed_in' | 'registered' | 'cancelled';

/**
 * Google / Apple sign-in and sign-up in one step: a known identity signs in;
 * an unknown one is registered with the provider's name and continues to
 * account-type selection (employee onboarding or employer application).
 */
export async function continueWithSocial(runtime: AppRuntime, provider: SocialProvider): Promise<SocialOutcome> {
  const credential = await current.signIn(provider);
  if (!credential) return 'cancelled';
  let registered = false;
  await runtime.session.signIn(async () => {
    const result = await runtime.auth.socialSession(provider, credential.idToken);
    if (!result.registrationRequired) return result.tokens;
    registered = true;
    const name = splitName({ ...credential, email: credential.email ?? result.email, displayName: credential.displayName ?? result.displayName });
    return runtime.auth.register({ provider, idToken: credential.idToken, ...name });
  });
  return registered ? 'registered' : 'signed_in';
}
