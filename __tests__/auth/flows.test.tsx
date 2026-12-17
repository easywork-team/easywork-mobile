import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert } from 'react-native';
import { TextInput } from 'react-native-paper';
import { NavigationContainer } from '@react-navigation/native';
import { initI18n, changeLanguage } from '../../src/i18n';
import { LoginScreen } from '../../src/screens/auth/LoginScreen';
import { RegisterScreen } from '../../src/screens/auth/RegisterScreen';
import { InvitationScreen } from '../../src/screens/invitations/InvitationScreen';
import { EmployeeOnboardingScreen } from '../../src/screens/onboarding/EmployeeOnboardingScreen';
import { EmployerApplicationReviewScreen } from '../../src/screens/onboarding/EmployerApplicationReviewScreen';
import { WorkspaceScreen } from '../../src/screens/shared/WorkspaceScreen';
import { setSocialIdentityProvider } from '../../src/auth/socialAuth';
import { registerPushDevice, setPushTokenSource } from '../../src/runtime/push';
import { signOut } from '../../src/runtime/runtime';
import { apiError, reply } from '../support/fakeApi';
import { currentUser, ids, invitation, membership, tokens } from '../support/fixtures';
import { flush, navigationMock, press, render, signIn, testRuntime, textOf } from '../support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});
afterEach(() => setSocialIdentityProvider(null));

const typeInto = async (renderer: ReactTestRenderer.ReactTestRenderer, label: string, value: string) => {
  const input = renderer.root.findAllByType(TextInput).find(node => node.props.label === label);
  if (!input) throw new Error(`No input ${label}`);
  await ReactTestRenderer.act(async () => { input.props.onChangeText(value); });
};

describe('Login', () => {
  test('signs in with email and password as a mobile client and enters the workspace', async () => {
    const { runtime, api, stores } = testRuntime();
    api.post('/auth/sessions', () => tokens(1));
    const navigation = navigationMock();
    const renderer = await render(<LoginScreen navigation={navigation as never} />, runtime);
    await typeInto(renderer, 'Email or phone', ' nino@example.ge ');
    await typeInto(renderer, 'Password', 'secret-password');
    await press(renderer, 'Log in');
    expect(api.sent('POST', '/auth/sessions')[0].body).toEqual({ identifier: 'nino@example.ge', password: 'secret-password', client: 'mobile' });
    expect(stores.refresh.value).toBe('refresh-token-1');
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Workspace' }] });
  });

  test('shows a wrong-password message and opens a saved invitation after sign-in', async () => {
    const { runtime, api } = testRuntime();
    api.post('/auth/sessions', () => apiError(401, 'invalid_credentials'));
    const navigation = navigationMock();
    const renderer = await render(<LoginScreen navigation={navigation as never} />, runtime);
    await typeInto(renderer, 'Email or phone', 'nino@example.ge');
    await typeInto(renderer, 'Password', 'wrong');
    await press(renderer, 'Log in');
    expect(textOf(renderer)).toContain('Email or password is incorrect.');

    await runtime.pendingInvitation.set('invite-token-123');
    api.post('/auth/sessions', () => tokens(1));
    await press(renderer, 'Log in');
    expect(navigation.reset).toHaveBeenLastCalledWith({ index: 1, routes: [{ name: 'Workspace' }, { name: 'Invitation', params: { token: 'invite-token-123' } }] });
  });

  test('Google sign-in explains it is unavailable until a provider SDK is installed', async () => {
    const { runtime, api } = testRuntime();
    const renderer = await render(<LoginScreen navigation={navigationMock() as never} />, runtime);
    await press(renderer, 'Continue with Google');
    expect(textOf(renderer)).toContain('Google and Apple sign-in are not available');
    expect(api.requests).toHaveLength(0);
  });

  test('an unknown Google identity is registered with the provider token and sent to account-type selection', async () => {
    setSocialIdentityProvider({ isAvailable: () => true, signIn: async () => ({ idToken: 'google-id-token-xyz', displayName: 'Nino Beridze' }) });
    const { runtime, api } = testRuntime();
    api.post('/auth/sessions', () => ({ registrationRequired: true, provider: 'google', email: 'nino@gmail.com', displayName: 'Nino Beridze' }));
    api.post('/auth/registrations', () => reply(201, tokens(1)));
    const navigation = navigationMock();
    const renderer = await render(<LoginScreen navigation={navigation as never} />, runtime);
    await press(renderer, 'Continue with Google');
    expect(api.sent('POST', '/auth/sessions')[0].body).toEqual({ provider: 'google', idToken: 'google-id-token-xyz', client: 'mobile' });
    expect(api.sent('POST', '/auth/registrations')[0].body).toEqual({
      provider: 'google', idToken: 'google-id-token-xyz', firstName: 'Nino', lastName: 'Beridze', client: 'mobile',
    });
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'SignUpRoleSelection' }] });
  });
});

describe('Register', () => {
  test('creates an email and password account and continues to account-type selection', async () => {
    const { runtime, api } = testRuntime();
    api.post('/auth/registrations', () => reply(201, tokens(1)));
    const navigation = navigationMock();
    const renderer = await render(<RegisterScreen navigation={navigation as never} />, runtime);
    await typeInto(renderer, 'First name', 'Nino');
    await typeInto(renderer, 'Last name', 'Beridze');
    await typeInto(renderer, 'Email', 'nino@example.ge');
    await typeInto(renderer, 'Password', 'short');
    expect(textOf(renderer)).toContain('Use at least 8 characters.');
    await typeInto(renderer, 'Password', 'long-enough-password');
    await press(renderer, 'Sign up');
    expect(api.sent('POST', '/auth/registrations')[0].body).toEqual({
      firstName: 'Nino', lastName: 'Beridze', email: 'nino@example.ge', password: 'long-enough-password', language: 'en', client: 'mobile',
    });
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'SignUpRoleSelection' }] });
  });
});

describe('Invitation', () => {
  test('signed out: shows the public offer and keeps the token for sign-in', async () => {
    const { runtime, api, stores } = testRuntime();
    api.get('/invitations/by-token/:token', () => invitation());
    const navigation = navigationMock();
    const renderer = await render(<InvitationScreen navigation={navigation as never} route={{ key: 'i', name: 'Invitation', params: { token: 'tok-abc-123' } }} />, runtime);
    expect(api.sent('GET', '/invitations/by-token/tok-abc-123')[0].headers.Authorization).toBeUndefined();
    expect(textOf(renderer)).toContain('Tbilisi Cafe');
    expect(textOf(renderer)).toContain('12.50 GEL/h');
    expect(stores.invitation.value).toBe('tok-abc-123');
    await press(renderer, 'Sign up as employee');
    expect(navigation.navigate).toHaveBeenCalledWith('Register');
  });

  test('signed in: accepting requires a valid Georgian IBAN and the payout terms, and opens the new organization', async () => {
    const { runtime, api, stores } = testRuntime();
    await signIn(runtime, api);
    await runtime.pendingInvitation.set('tok-abc-123');
    api.get('/invitations/by-token/:token', () => invitation());
    api.get('/users/me', () => currentUser({ hasIban: false, ibanMasked: null, memberships: [] }));
    api.post('/invitations/by-token/:token/acceptance', () => ({ status: 'accepted', membershipId: ids.membership, organizationId: ids.org, membershipStatus: 'active' }));
    const navigation = navigationMock();
    const renderer = await render(<InvitationScreen navigation={navigation as never} route={{ key: 'i', name: 'Invitation', params: { token: 'tok-abc-123' } }} />, runtime);
    await typeInto(renderer, 'Payment IBAN', 'GE00XX123');
    await press(renderer, 'Accept invitation');
    expect(textOf(renderer)).toContain('Enter a valid Georgian IBAN');
    expect(api.sent('POST', '/invitations/by-token/tok-abc-123/acceptance')).toHaveLength(0);
    await typeInto(renderer, 'Payment IBAN', 'ge29 nb00 0000 0101 9049 17');
    expect(textOf(renderer)).toContain('You are paid for each pay period after it closes.');
    await press(renderer, 'Accept invitation');
    // The consent is required and never pre-checked.
    expect(textOf(renderer)).toContain('Accept the payout terms to continue.');
    expect(api.sent('POST', '/invitations/by-token/tok-abc-123/acceptance')).toHaveLength(0);
    await press(renderer, 'I have read and accept the payout terms');
    await press(renderer, 'Accept invitation');
    const sent = api.sent('POST', '/invitations/by-token/tok-abc-123/acceptance')[0];
    expect(sent.body).toEqual({ iban: 'GE29NB0000000101904917', acceptPayoutTerms: true });
    expect(sent.headers.Authorization).toBe('Bearer access-1');
    expect(stores.invitation.value).toBeNull();
    expect(navigation.replace).toHaveBeenCalledWith('InvitationResult', { status: 'accepted', orgName: 'Tbilisi Cafe', organizationId: ids.org });
  });

  test('signed in: declines with a comment; an expired link explains itself', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.get('/invitations/by-token/:token', () => invitation());
    api.get('/users/me', () => currentUser());
    api.post('/invitations/by-token/:token/decline', () => ({ status: 'declined' }));
    const navigation = navigationMock();
    const renderer = await render(<InvitationScreen navigation={navigation as never} route={{ key: 'i', name: 'Invitation', params: { token: 'tok-abc-123' } }} />, runtime);
    await typeInto(renderer, 'Comment (optional)', 'Found another job');
    await press(renderer, 'Decline invitation');
    expect(api.sent('POST', '/invitations/by-token/tok-abc-123/decline')[0].body).toEqual({ comment: 'Found another job' });
    expect(navigation.replace).toHaveBeenCalledWith('InvitationResult', expect.objectContaining({ status: 'declined' }));

    api.get('/invitations/by-token/:token', () => invitation({ status: 'expired' }));
    const expired = await render(<InvitationScreen navigation={navigationMock() as never} route={{ key: 'i', name: 'Invitation', params: { token: 'tok-old-123' } }} />, runtime);
    expect(textOf(expired)).toContain('Invitation expired');
  });
});

describe('Onboarding', () => {
  test('employee onboarding saves the profile and the payout IBAN', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.get('/users/me', () => currentUser({ residence: null, identificationNumberMasked: null, hasIban: false, ibanMasked: null, memberships: [] }));
    api.patch('/users/me', () => currentUser({ memberships: [] }));
    api.put('/users/me/payment-details', () => currentUser({ memberships: [] }));
    const navigation = navigationMock();
    const renderer = await render(<EmployeeOnboardingScreen navigation={navigation as never} />, runtime);
    await typeInto(renderer, 'Residence address', 'Vake, Tbilisi');
    await typeInto(renderer, 'Passport or ID number', '01001012345');
    await typeInto(renderer, 'Payment IBAN', 'GE29NB0000000101904917');
    await press(renderer, 'Create employee profile');
    expect(api.sent('PATCH', '/users/me')[0].body).toEqual({
      firstName: 'Nino', lastName: 'Beridze', email: 'nino@example.ge', phone: '+995599123456', residence: 'Vake, Tbilisi', identificationNumber: '01001012345',
    });
    expect(api.sent('PUT', '/users/me/payment-details')[0].body).toEqual({ iban: 'GE29NB0000000101904917' });
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Workspace' }] });
  });

  test('employer application is submitted to the API', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.post('/employer-applications', request => reply(201, {
      id: ids.invitation, status: 'submitted', createdAt: new Date().toISOString(), decidedAt: null, decisionReason: null, organizationId: null, ...request.body,
    }));
    const application = {
      contactFirstName: 'Giorgi', contactLastName: 'Owner', workEmail: 'giorgi@cafe.ge', phone: '+995599000000', companyName: 'Cafe LLC',
      registrationNumber: '404040404', address: 'Rustaveli 1', country: 'Georgia', industry: 'Restaurant', employeeCount: '', comment: '',
    };
    const navigation = navigationMock();
    const renderer = await render(<EmployerApplicationReviewScreen navigation={navigation as never}
      route={{ key: 'r', name: 'EmployerApplicationReview', params: { application } }} />, runtime);
    await press(renderer, 'Submit application');
    expect(api.sent('POST', '/employer-applications')[0].body).toEqual({
      contactFirstName: 'Giorgi', contactLastName: 'Owner', workEmail: 'giorgi@cafe.ge', phone: '+995599000000', companyName: 'Cafe LLC',
      registrationNumber: '404040404', address: 'Rustaveli 1', country: 'Georgia', industry: 'Restaurant',
    });
    expect(navigation.replace).toHaveBeenCalledWith('EmployerApplicationSubmitted', { applicationId: ids.invitation });
  });
});

describe('Workspace', () => {
  const renderWorkspace = async (runtime: ReturnType<typeof testRuntime>['runtime'], navigation = navigationMock()) => {
    const renderer = await render(
      <NavigationContainer><WorkspaceScreen navigation={navigation as never} route={{ key: 'w', name: 'Workspace', params: undefined }} /></NavigationContainer>,
      runtime,
    );
    await flush(10);
    return renderer;
  };

  test('with several memberships the user chooses the organization; requests then carry its id', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.get('/users/me', () => currentUser({ memberships: [membership(), membership({ organizationId: ids.org2, membershipId: ids.membership2, organizationName: 'Batumi Bar', role: 'manager' })] }));
    api.get('/shifts', () => ({ items: [] }));
    const renderer = await renderWorkspace(runtime);
    expect(textOf(renderer)).toContain('Choose an organization');
    expect(textOf(renderer)).toContain('Batumi Bar, Manager');
    await press(renderer, 'Tbilisi Cafe');
    await flush(10);
    expect(runtime.tenant.current()?.organizationId).toBe(ids.org);
    expect(api.sent('GET', '/shifts')[0].headers['X-Organization-Id']).toBe(ids.org);
  });

  test('without memberships offers the saved invitation and the employer application; signs out', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { runtime, api, stores } = testRuntime();
    await signIn(runtime, api);
    await runtime.pendingInvitation.set('tok-abc-123');
    api.get('/users/me', () => currentUser({ memberships: [] }));
    api.delete('/auth/session', () => reply(204));
    const navigation = navigationMock();
    const renderer = await renderWorkspace(runtime, navigation);
    expect(textOf(renderer)).toContain('You do not have an active organization membership.');
    await press(renderer, 'Open saved invitation');
    expect(navigation.navigate).toHaveBeenCalledWith('Invitation', { token: 'tok-abc-123' });
    await press(renderer, 'Sign out');
    const confirm = alert.mock.calls[0][2]!.find(button => button.style === 'destructive')!;
    await ReactTestRenderer.act(async () => { confirm.onPress!(); });
    await flush();
    expect(api.sent('DELETE', '/auth/session')).toHaveLength(1);
    expect(stores.refresh.value).toBeNull();
    expect(stores.invitation.value).toBeNull();
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Login', params: {} }] });
    alert.mockRestore();
  });
});

describe('Push registration', () => {
  test('registers the device token when a push source provides one', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    api.post('/users/me/push-devices', () => reply(204));
    await expect(registerPushDevice(runtime.users)).resolves.toBe('unavailable');
    setPushTokenSource({ getToken: async () => 'fcm-device-token-123' });
    await expect(registerPushDevice(runtime.users)).resolves.toBe('registered');
    expect(api.sent('POST', '/users/me/push-devices')[0].body).toEqual({ token: 'fcm-device-token-123', platform: 'ios' });
    setPushTokenSource({ getToken: async () => null });
  });

  test('sign-out forgets the device token before revoking the session', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    setPushTokenSource({ getToken: async () => 'fcm-device-token/123' });
    api.delete('/users/me/push-devices/fcm-device-token%2F123', () => reply(204));
    api.delete('/auth/session', () => reply(204));
    await signOut(runtime);
    expect(api.sent('DELETE', '/users/me/push-devices/fcm-device-token%2F123')).toHaveLength(1);
    expect(api.sent('DELETE', '/auth/session')).toHaveLength(1);
    setPushTokenSource({ getToken: async () => null });
  });

  test('sign-out still completes when forgetting the device fails', async () => {
    const { runtime, api } = testRuntime();
    await signIn(runtime, api);
    setPushTokenSource({ getToken: async () => 'fcm-device-token-123' });
    api.delete('/users/me/push-devices/fcm-device-token-123', () => apiError(503, 'unavailable'));
    api.delete('/auth/session', () => reply(204));
    await expect(signOut(runtime)).resolves.toMatchObject({ serverConfirmed: true });
    setPushTokenSource({ getToken: async () => null });
  });
});
