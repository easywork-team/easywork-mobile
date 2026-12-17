/**
 * The SDK-backed social provider with the two native SDKs faked at their
 * module boundary: client ids are passed to Google, the ID token is returned,
 * cancellation is not an error, and Apple uses the native sheet on iOS and the
 * web flow (Services ID) on Android.
 */
import { createNativeSocialProvider, SocialSdks } from '../../src/auth/nativeSocialProvider';
import { continueWithSocial, setSocialIdentityProvider } from '../../src/auth/socialAuth';
import { fakeApi } from '../support/fakeApi';
import { tokens } from '../support/fixtures';
import { testRuntime } from '../support/render';

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {},
  statusCodes: { SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED', IN_PROGRESS: 'IN_PROGRESS' },
  isErrorWithCode: (error: unknown) => typeof error === 'object' && error !== null && 'code' in error,
}));
jest.mock('@invertase/react-native-apple-authentication', () => ({ appleAuth: {}, appleAuthAndroid: {} }));

const config = { googleWebClientId: 'web-client.apps.googleusercontent.com', googleIosClientId: 'ios-client.apps.googleusercontent.com', appleServiceId: 'ge.easywork.signin', appleRedirectUri: 'https://api.easywork.ge/apple' };
const googleUser = { user: { id: '1', name: 'Nino Beridze', email: 'nino@example.ge', photo: null, familyName: 'Beridze', givenName: 'Nino' }, scopes: [], idToken: 'google-id-token', serverAuthCode: null };

function sdks(os: string, overrides: Partial<SocialSdks> = {}): SocialSdks {
  return {
    os,
    google: { configure: jest.fn(), hasPlayServices: jest.fn(async () => true), signIn: jest.fn(async () => ({ type: 'success' as const, data: googleUser })) },
    apple: {
      isSupported: true, Operation: { LOGIN: 1 }, Scope: { EMAIL: 0, FULL_NAME: 1 },
      performRequest: jest.fn(async () => ({ identityToken: 'apple-id-token', email: 'nino@privaterelay.appleid.com', fullName: { givenName: 'Nino', familyName: 'Beridze' } })),
    } as unknown as SocialSdks['apple'],
    appleAndroid: {
      isSupported: true, ResponseType: { ALL: 'ALL' }, Scope: { ALL: 'ALL' }, configure: jest.fn(),
      signIn: jest.fn(async () => ({ id_token: 'apple-android-token', state: 's', code: 'c', user: { email: 'nino@example.ge', name: { firstName: 'Nino', lastName: 'B' } } })),
    } as unknown as SocialSdks['appleAndroid'],
    ...overrides,
  };
}

afterEach(() => setSocialIdentityProvider(null));

test('Google on Android checks Play services, configures the web client id once and returns the ID token', async () => {
  const fake = sdks('android');
  const provider = createNativeSocialProvider(config, fake);
  expect(provider.isAvailable('google')).toBe(true);
  await expect(provider.signIn('google')).resolves.toEqual({ idToken: 'google-id-token', email: 'nino@example.ge', displayName: 'Nino Beridze' });
  await provider.signIn('google');
  expect(fake.google.configure).toHaveBeenCalledTimes(1);
  expect(fake.google.configure).toHaveBeenCalledWith(expect.objectContaining({ webClientId: config.googleWebClientId, iosClientId: config.googleIosClientId, offlineAccess: false }));
  expect(fake.google.hasPlayServices).toHaveBeenCalled();
});

test('a cancelled Google sheet is not an error; without a web client id Google is unavailable', async () => {
  const fake = sdks('android', {});
  (fake.google.signIn as jest.Mock).mockResolvedValueOnce({ type: 'cancelled', data: null })
    .mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code: 'SIGN_IN_CANCELLED' }))
    .mockRejectedValueOnce(Object.assign(new Error('DEVELOPER_ERROR'), { code: '10' }));
  const provider = createNativeSocialProvider(config, fake);
  await expect(provider.signIn('google')).resolves.toBeNull();
  await expect(provider.signIn('google')).resolves.toBeNull();
  await expect(provider.signIn('google')).rejects.toThrow('DEVELOPER_ERROR');
  expect(createNativeSocialProvider({ ...config, googleWebClientId: '' }, sdks('android')).isAvailable('google')).toBe(false);
  expect(createNativeSocialProvider({ ...config, googleIosClientId: '' }, sdks('ios')).isAvailable('google')).toBe(false);
});

test('Apple uses the native request on iOS and the Services ID web flow on Android', async () => {
  const ios = sdks('ios');
  await expect(createNativeSocialProvider(config, ios).signIn('apple')).resolves.toEqual({
    idToken: 'apple-id-token', email: 'nino@privaterelay.appleid.com', displayName: 'Nino Beridze',
  });
  expect(ios.apple.performRequest).toHaveBeenCalledWith({ requestedOperation: 1, requestedScopes: [0, 1] });

  const android = sdks('android');
  const provider = createNativeSocialProvider(config, android);
  expect(provider.isAvailable('apple')).toBe(true);
  await expect(provider.signIn('apple')).resolves.toEqual({ idToken: 'apple-android-token', email: 'nino@example.ge', displayName: 'Nino B' });
  expect(android.appleAndroid.configure).toHaveBeenCalledWith(expect.objectContaining({ clientId: config.appleServiceId, redirectUri: config.appleRedirectUri }));
  expect(createNativeSocialProvider({ ...config, appleServiceId: '' }, sdks('android')).isAvailable('apple')).toBe(false);

  (android.appleAndroid.signIn as jest.Mock).mockRejectedValueOnce(new Error('E_SIGNIN_CANCELLED_ERROR'));
  await expect(provider.signIn('apple')).resolves.toBeNull();
});

test('the provider\'s Google ID token is what POST /auth/sessions receives; an unknown identity registers with the same token', async () => {
  const api = fakeApi()
    .post('/auth/sessions', () => ({ registrationRequired: true, provider: 'google', email: 'nino@example.ge', displayName: 'Nino Beridze' }))
    .post('/auth/registrations', () => tokens(1));
  const { runtime } = testRuntime(api);
  setSocialIdentityProvider(createNativeSocialProvider(config, sdks('android')));
  await expect(continueWithSocial(runtime, 'google')).resolves.toBe('registered');
  expect(api.sent('POST', '/auth/sessions')[0].body).toEqual({ client: 'mobile', provider: 'google', idToken: 'google-id-token' });
  expect(api.sent('POST', '/auth/registrations')[0].body).toMatchObject({ provider: 'google', idToken: 'google-id-token', firstName: 'Nino', lastName: 'Beridze' });
});
