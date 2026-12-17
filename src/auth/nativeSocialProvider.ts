import { Platform } from 'react-native';
import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import { appleAuth, appleAuthAndroid } from '@invertase/react-native-apple-authentication';
import { randomId } from '../api/ids';
import type { SocialCredential, SocialIdentityProvider, SocialProvider } from './socialAuth';

/**
 * Public OAuth client identifiers inlined at bundle time (babel.config.js).
 * They are not secrets: the server verifies the ID token's signature, issuer
 * and audience against GOOGLE_CLIENT_IDS / APPLE_CLIENT_IDS.
 */
export type SocialConfig = {
  /** Google "Web application" OAuth client id: the audience of the ID token on both platforms. */
  googleWebClientId: string;
  /** Google iOS OAuth client id (its reversed form is the iOS URL scheme). */
  googleIosClientId: string;
  /** Apple Services ID used for Sign in with Apple on Android (web flow). */
  appleServiceId: string;
  /** HTTPS redirect URI registered for the Services ID (Android web flow). */
  appleRedirectUri: string;
};

export type SocialSdks = {
  os: string;
  google: Pick<typeof GoogleSignin, 'configure' | 'hasPlayServices' | 'signIn'>;
  apple: Pick<typeof appleAuth, 'isSupported' | 'performRequest'> & { Operation: { LOGIN: number }; Scope: { EMAIL: number; FULL_NAME: number } };
  appleAndroid: Pick<typeof appleAuthAndroid, 'isSupported' | 'configure' | 'signIn' | 'ResponseType' | 'Scope'>;
};

const realSdks = (): SocialSdks => ({ os: Platform.OS, google: GoogleSignin, apple: appleAuth as SocialSdks['apple'], appleAndroid: appleAuthAndroid });

const joinName = (...parts: Array<string | null | undefined>) => parts.filter(part => part && part.trim()).join(' ') || null;
/** The user dismissed the native sheet: a cancellation, not a failure. */
const APPLE_CANCELLED = new Set(['1001', 'E_SIGNIN_CANCELLED_ERROR']);

/**
 * Google and Apple sign-in through the native SDKs. Each `signIn` returns the
 * provider ID token (or `null` when the user cancels); everything else is the
 * server's job. Google needs the web client id on both platforms; Apple is
 * native on iOS 13+ and a web flow on Android that needs a Services ID.
 */
export function createNativeSocialProvider(config: SocialConfig, sdks: SocialSdks = realSdks()): SocialIdentityProvider {
  let googleConfigured = false;

  const google = async (): Promise<SocialCredential | null> => {
    if (!googleConfigured) {
      sdks.google.configure({
        webClientId: config.googleWebClientId,
        ...(config.googleIosClientId ? { iosClientId: config.googleIosClientId } : {}),
        offlineAccess: false,
        scopes: ['email', 'profile'],
      });
      googleConfigured = true;
    }
    try {
      if (sdks.os === 'android') await sdks.google.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await sdks.google.signIn();
      if (response.type !== 'success') return null;
      if (!response.data.idToken) throw new Error('Google returned no ID token; check the web client id');
      const { user } = response.data;
      return { idToken: response.data.idToken, email: user.email, displayName: user.name ?? joinName(user.givenName, user.familyName) };
    } catch (error) {
      if (isErrorWithCode(error) && (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS)) return null;
      throw error;
    }
  };

  const apple = async (): Promise<SocialCredential | null> => {
    try {
      if (sdks.os === 'ios') {
        const response = await sdks.apple.performRequest({
          requestedOperation: sdks.apple.Operation.LOGIN,
          requestedScopes: [sdks.apple.Scope.EMAIL, sdks.apple.Scope.FULL_NAME],
        });
        if (!response.identityToken) throw new Error('Apple returned no identity token');
        return {
          idToken: response.identityToken, email: response.email,
          displayName: joinName(response.fullName?.givenName, response.fullName?.familyName),
        };
      }
      sdks.appleAndroid.configure({
        clientId: config.appleServiceId, redirectUri: config.appleRedirectUri,
        responseType: sdks.appleAndroid.ResponseType.ALL, scope: sdks.appleAndroid.Scope.ALL,
        nonce: randomId(), state: randomId(),
      });
      const response = await sdks.appleAndroid.signIn();
      if (!response.id_token) throw new Error('Apple returned no identity token');
      return {
        idToken: response.id_token, email: response.user?.email ?? null,
        displayName: joinName(response.user?.name?.firstName, response.user?.name?.lastName),
      };
    } catch (error) {
      const code = error instanceof Error ? (error as Error & { code?: unknown }).code ?? error.message : undefined;
      if (typeof code === 'string' && APPLE_CANCELLED.has(code)) return null;
      throw error;
    }
  };

  return {
    isAvailable(provider: SocialProvider) {
      if (provider === 'google') return !!config.googleWebClientId && (sdks.os !== 'ios' || !!config.googleIosClientId);
      if (sdks.os === 'ios') return sdks.apple.isSupported;
      return sdks.os === 'android' && sdks.appleAndroid.isSupported && !!config.appleServiceId && /^https:\/\//.test(config.appleRedirectUri);
    },
    signIn: provider => (provider === 'google' ? google() : apple()),
  };
}

/** Bundle-time configuration (empty strings when a variable was not set). */
export const bundledSocialConfig = (): SocialConfig => ({
  googleWebClientId: __EASYWORK_GOOGLE_WEB_CLIENT_ID__,
  googleIosClientId: __EASYWORK_GOOGLE_IOS_CLIENT_ID__,
  appleServiceId: __EASYWORK_APPLE_SERVICE_ID__,
  appleRedirectUri: __EASYWORK_APPLE_REDIRECT_URI__,
});
