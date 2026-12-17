import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Text, TextInput } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { LanguageSelector } from '../../components/LanguageSelector';
import { AuthScreenLayout } from '../../ui';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { colors, radii, spacing } from '../../theme/tokens';
import { useOptionalRuntime } from '../../runtime/RuntimeContext';
import { apiErrorMessage, fieldError } from '../../components/ApiFeedback';
import { validateEmail, validationMessage } from '../../utils/validation';
import { continueWithSocial, SocialProvider, SocialSignInUnavailable, socialSignInAvailable } from '../../auth/socialAuth';
import { enterWorkspace } from '../../navigation/afterSignIn';
import { Language } from '../../api/auth';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Register'>;
};

const MIN_PASSWORD = 8;

/** Sign-up with Google / Apple or with email and password, then account-type selection. */
export const RegisterScreen: React.FC<Props> = ({ navigation }) => {
  const { t, i18n } = useTranslation();
  const runtime = useOptionalRuntime();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const submitting = useRef(false);
  const emailValidation = validateEmail(email, { required: true });
  const passwordShort = password.length > 0 && password.length < MIN_PASSWORD;
  const valid = !!firstName.trim() && emailValidation.valid && password.length >= MIN_PASSWORD;

  const run = async (action: () => Promise<'role' | 'workspace' | 'cancelled'>) => {
    if (submitting.current || !runtime) return;
    submitting.current = true; setBusy(true); setError(null); setNotice('');
    try {
      const outcome = await action();
      if (outcome === 'role') navigation.reset({ index: 0, routes: [{ name: 'SignUpRoleSelection' }] });
      else if (outcome === 'workspace') enterWorkspace(navigation, runtime);
      else setNotice(t('auth.cancelledSignup'));
    } catch (failure) { setError(failure); } finally { submitting.current = false; setBusy(false); }
  };

  const register = () => run(async () => {
    if (!valid) return 'cancelled';
    const language = (['ru', 'ka', 'en'] as const).find(code => code === i18n.language) as Language | undefined;
    await runtime!.session.signIn(() => runtime!.auth.register({
      firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), password, ...(language ? { language } : {}),
    }));
    setPassword('');
    return 'role';
  });

  const social = (provider: SocialProvider) => run(async () => {
    if (!socialSignInAvailable(provider)) throw new SocialSignInUnavailable();
    const outcome = await continueWithSocial(runtime!, provider);
    return outcome === 'registered' ? 'role' : outcome === 'signed_in' ? 'workspace' : 'cancelled';
  });

  const errorText = error instanceof SocialSignInUnavailable ? t('auth.socialUnavailable')
    : (error as { code?: string } | null)?.code === 'account_exists' ? t('auth.accountExists')
      : error ? apiErrorMessage(t, error) : '';

  return (
    <AuthScreenLayout testID="register-screen" keyboardAware>
      <View style={styles.header}>
        <View style={styles.logoBox}>
          <MaterialCommunityIcons name="account-plus" size={38} color={colors.onPrimary} accessibilityElementsHidden importantForAccessibility="no" />
        </View>
        <Text variant="headlineMedium" style={styles.appName}>{t('auth.registerTitle')}</Text>
        <Text variant="bodyMedium" style={styles.subtitle}>{t('auth.registerSubtitle')}</Text>
      </View>

      <LanguageSelector />

      <Card style={styles.card}>
        <Card.Content style={styles.cardContent}>
          <Text variant="titleLarge" style={styles.title}>{t('auth.signUp')}</Text>
          <AppButton icon="google" onPress={() => social('google')} disabled={busy || !runtime} buttonColor="#1A73E8">
            {t('auth.continueGoogle')}
          </AppButton>
          <AppButton icon="apple" onPress={() => social('apple')} disabled={busy || !runtime} buttonColor="#000000">
            {t('auth.continueApple')}
          </AppButton>
          <Text variant="bodySmall" style={styles.or}>{t('auth.or')}</Text>
          <Text variant="bodyMedium" style={styles.caption}>{t('nativeAuth.registerCaption')}</Text>

          <TextInput label={t('onboarding.firstName')} accessibilityLabel={t('onboarding.firstName')} value={firstName}
            onChangeText={setFirstName} disabled={busy} mode="outlined" maxLength={100} />
          <TextInput label={t('onboarding.lastName')} accessibilityLabel={t('onboarding.lastName')} value={lastName}
            onChangeText={setLastName} disabled={busy} mode="outlined" maxLength={100} />
          <TextInput label={t('common.email')} accessibilityLabel={t('common.email')} value={email} onChangeText={setEmail}
            autoCapitalize="none" keyboardType="email-address" disabled={busy} mode="outlined" error={!!email && !emailValidation.valid} />
          {!!email && !emailValidation.valid && <Text accessibilityRole="alert" style={styles.error}>{validationMessage(emailValidation)}</Text>}
          {!!fieldError(error, 'email') && <Text accessibilityRole="alert" style={styles.error}>{fieldError(error, 'email')}</Text>}
          <TextInput label={t('nativeAuth.password')} accessibilityLabel={t('nativeAuth.password')} value={password}
            onChangeText={setPassword} secureTextEntry disabled={busy} mode="outlined" error={passwordShort} />
          {passwordShort && <Text accessibilityRole="alert" style={styles.error}>{t('auth.passwordTooShort', { count: MIN_PASSWORD })}</Text>}
          {!!errorText && <Text accessibilityRole="alert" style={styles.error}>{errorText}</Text>}
          {!!notice && <Text accessibilityRole="alert">{notice}</Text>}
          {!runtime && <Text accessibilityRole="alert" style={styles.error}>{t('nativeAuth.notConfigured')}</Text>}
          <AppButton onPress={register} loading={busy} disabled={busy || !runtime || !valid}>{t('auth.signUp')}</AppButton>
        </Card.Content>
      </Card>

      <View style={styles.footer}>
        <Text variant="bodyMedium" style={styles.footerText}>{t('auth.alreadyHaveAccount')}</Text>
        <AppButton variant="text" onPress={() => navigation.navigate('Login')} disabled={busy}>{t('auth.logIn')}</AppButton>
      </View>
    </AuthScreenLayout>
  );
};

const styles = StyleSheet.create({
  header: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  logoBox: { width: 80, height: 80, borderRadius: radii.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  appName: { fontWeight: '700', color: colors.primary, textAlign: 'center' },
  subtitle: { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radii.md, marginTop: spacing.lg },
  cardContent: { gap: 12 },
  title: { fontWeight: '700', color: colors.textPrimary },
  or: { color: colors.textMuted, textAlign: 'center' },
  caption: { color: colors.textSecondary },
  error: { color: colors.destructive },
  footer: { alignItems: 'center', marginTop: spacing.xxl, paddingBottom: spacing.lg },
  footerText: { color: colors.textSecondary },
});
