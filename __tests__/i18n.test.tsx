import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { NavigationContainer } from '@react-navigation/native';
import { PaperProvider, TextInput } from 'react-native-paper';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n, { changeLanguage, initI18n, LANGUAGE_STORAGE_KEY, SUPPORTED_LANGUAGES } from '../src/i18n';
import en from '../src/locales/en.json';
import ka from '../src/locales/ka.json';
import ru from '../src/locales/ru.json';
import { LoginScreen } from '../src/screens/auth/LoginScreen';
import { RegisterScreen } from '../src/screens/auth/RegisterScreen';
import { ProfileScreen } from '../src/screens/employee/ProfileScreen';
import { InvitationScreen } from '../src/screens/invitations/InvitationScreen';
import { InvitationResultScreen } from '../src/screens/invitations/InvitationResultScreen';
import { AppNavigator } from '../src/navigation/AppNavigator';
import { render, renderInWorkspace, testRuntime, textOf } from './support/render';
import { apiError } from './support/fakeApi';
import { invitation, membership } from './support/fixtures';
import lightTheme from '../src/theme';

const activeRenderers: ReactTestRenderer.ReactTestRenderer[] = [];

const flattenKeys = (value: unknown, prefix = ''): string[] => {
  if (!value || typeof value !== 'object') {
    return [prefix];
  }

  return Object.entries(value as Record<string, unknown>).flatMap(([key, nested]) =>
    flattenKeys(nested, prefix ? `${prefix}.${key}` : key),
  );
};

const renderWithTheme = async (node: React.ReactElement) => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<PaperProvider theme={lightTheme}>{node}</PaperProvider>);
  });

  activeRenderers.push(renderer!);
  return renderer!;
};

describe('mobile localization', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    if (i18n.isInitialized) {
      await ReactTestRenderer.act(async () => {
        await i18n.changeLanguage('en');
      });
    }
  });

  afterEach(() => {
    activeRenderers.splice(0).forEach(renderer => {
      ReactTestRenderer.act(() => {
        renderer.unmount();
      });
    });
  });

  test('registration displays localized feedback for a malformed email', async () => {
    await initI18n();
    const renderer = await renderWithTheme(<RegisterScreen navigation={{} as any} />);
    const email = renderer.root.findAllByType(TextInput).find(input => input.props.label === i18n.t('common.email'));
    await ReactTestRenderer.act(async () => { email!.props.onChangeText('not-an-email'); });
    expect(JSON.stringify(renderer.toJSON())).toContain(i18n.t('validation.invalidEmail'));
  });

  test('English, Georgian, and Russian locale files have matching key sets', () => {
    expect(flattenKeys(ka).sort()).toEqual(flattenKeys(en).sort());
    expect(flattenKeys(ru).sort()).toEqual(flattenKeys(en).sort());
  });

  test('Russian is available as a supported language', () => {
    expect(SUPPORTED_LANGUAGES).toEqual(['en', 'ka', 'ru']);
  });

  test('language selection changes current language and persists it', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('ka');
    });

    expect(i18n.language).toBe('ka');
    expect(await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ka');

    await ReactTestRenderer.act(async () => {
      await changeLanguage('ru');
    });

    expect(i18n.language).toBe('ru');
    expect(await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ru');
  });

  test('missing non-English keys fall back to English and missing unknown keys do not render raw keys', async () => {
    await initI18n();
    i18n.addResource('en', 'translation', 'testOnly.englishOnly', 'English fallback');
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage('ka');
    });

    expect(i18n.t('testOnly.englishOnly')).toBe('English fallback');
    expect(i18n.t('testOnly.unknownRawKey')).toBe('');

    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage('ru');
    });

    expect(i18n.t('testOnly.englishOnly')).toBe('English fallback');
    expect(i18n.t('testOnly.unknownRawKey')).toBe('');
  });

  test('login screen renders translated Georgian text', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('ka');
    });

    const renderer = await renderWithTheme(
      <LoginScreen navigation={{ navigate: jest.fn() } as any} />,
    );
    const tree = renderer.toJSON();

    expect(JSON.stringify(tree)).toContain(ka.auth.loginTitle);
    expect(JSON.stringify(tree)).not.toContain('auth.loginTitle');
  });

  test('login screen renders translated Russian text', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('ru');
    });

    const renderer = await renderWithTheme(
      <LoginScreen navigation={{ navigate: jest.fn() } as any} />,
    );
    const tree = renderer.toJSON();

    expect(JSON.stringify(tree)).toContain('Войти');
    expect(JSON.stringify(tree)).toContain('Русский');
    expect(JSON.stringify(tree)).not.toContain('auth.loginTitle');
  });

  test('pay screens localize line categories and closure reasons in every language', async () => {
    await initI18n();
    for (const language of ['en', 'ka', 'ru'] as const) {
      await changeLanguage(language);
      expect(i18n.t('employee.earnings.lineCategory.base_pay')).not.toBe('employee.earnings.lineCategory.base_pay');
      expect(i18n.t('owner.payroll.closureReason.missing_iban', { count: 2 })).toContain('2');
      expect(i18n.t('owner.payroll.bankPayoutNote')).toContain('CSV');
    }
  });

  test('manager time off type labels translate in all supported languages', async () => {
    await initI18n();

    await changeLanguage('en');
    expect(i18n.t('employee.timeOff.type.vacation')).toBe('Vacation');

    await changeLanguage('ka');
    expect(i18n.t('employee.timeOff.type.vacation')).toBe(ka.employee.timeOff.type.vacation);

    await changeLanguage('ru');
    expect(i18n.t('employee.timeOff.type.vacation')).toBe('Отпуск');
  });

  test('registration screen renders translated Georgian text', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('ka');
    });

    const renderer = await renderWithTheme(
      <RegisterScreen navigation={{ navigate: jest.fn() } as any} />,
    );
    const tree = renderer.toJSON();

    expect(JSON.stringify(tree)).toContain(ka.auth.registerTitle);
    expect(JSON.stringify(tree)).not.toContain('auth.signUp');
  });

  test('employee settings screen renders the persisted language selector', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('en');
    });

    const { renderer } = await renderInWorkspace(ProfileScreen);
    const tree = textOf(renderer);

    expect(tree).toContain('Language');
    expect(tree).toContain('Russian');
    expect(tree).toContain('SETTINGS');
  });

  test('manager and owner settings screens render the language selector', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('en');
    });

    const manager = (await renderInWorkspace(ProfileScreen, { user: { memberships: [membership({ role: 'manager' })] } })).renderer;
    const owner = (await renderInWorkspace(ProfileScreen, { user: { memberships: [membership({ role: 'owner' })] } })).renderer;

    expect(textOf(manager)).toContain('Language');
    expect(textOf(manager)).toContain('Russian');
    expect(textOf(manager)).toContain('Manager · Tbilisi Cafe');
    expect(textOf(owner)).toContain('Language');
    expect(textOf(owner)).toContain('Owner · Tbilisi Cafe');
  });

  test('invitation flow renders translated authentication prompt for a signed-out user', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('en');
    });
    const { runtime, api } = testRuntime();
    api.get('/invitations/by-token/:token', () => invitation());

    const renderer = await render(
      <InvitationScreen
        navigation={{ navigate: jest.fn(), replace: jest.fn() } as any}
        route={{ params: { token: 'invite-cafe-tbilisi-nino' } } as any}
      />,
      runtime,
    );

    expect(textOf(renderer)).toContain('Authenticate to continue');
    expect(textOf(renderer)).not.toContain('invitation.authenticateTitle');
  });

  test('invitation result uses the real outcome copy, not demo labels', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
    const result = await renderWithTheme(
      <InvitationResultScreen
        navigation={{ reset: jest.fn() } as any}
        route={{ params: { status: 'accepted', orgName: 'Cafe Tbilisi' } } as any}
      />,
    );
    const resultText = JSON.stringify(result.toJSON());
    expect(resultText).toContain(en.invitation.acceptedTitle);
    expect(resultText).toContain('You joined Cafe Tbilisi');
    expect(resultText).not.toContain('Demo');
  });

  test('an unknown invitation token is reported as an invalid link', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
    const { runtime, api } = testRuntime();
    api.get('/invitations/by-token/:token', () => apiError(404, 'invitation_not_found'));
    const renderer = await render(
      <InvitationScreen
        navigation={{ navigate: jest.fn(), replace: jest.fn() } as any}
        route={{ params: { token: '550e8400-e29b-41d4-a716-446655440000' } } as any}
      />,
      runtime,
    );
    const screenText = textOf(renderer);
    expect(screenText).toContain(en.invitation.invalidLink);
    expect(screenText).not.toContain(en.invitation.expired);
  });

  test('navigation titles use translated labels', async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('ka');
    });

    const renderer = await renderWithTheme(
      <NavigationContainer>
        <AppNavigator />
      </NavigationContainer>,
    );

    expect(JSON.stringify(renderer.toJSON())).not.toContain('Choose account');
    expect(i18n.t('auth.loginTitle')).toBe(ka.auth.loginTitle);
  });
});
