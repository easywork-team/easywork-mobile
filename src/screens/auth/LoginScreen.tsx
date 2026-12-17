import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Text, TextInput } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { LanguageSelector } from '../../components/LanguageSelector';
import { AuthScreenLayout } from '../../ui';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { colors, radii, spacing } from '../../theme/tokens';
import { useOptionalRuntime } from '../../runtime/RuntimeContext';
import { enterWorkspace } from '../../navigation/afterSignIn';
import { apiErrorMessage } from '../../components/ApiFeedback';
import { continueWithSocial, SocialProvider, SocialSignInUnavailable, socialSignInAvailable } from '../../auth/socialAuth';

type Props = Omit<NativeStackScreenProps<RootStackParamList, 'Login'>, 'route'> & {
  route?: NativeStackScreenProps<RootStackParamList, 'Login'>['route'];
};

/** Google / Apple sign-in, plus email (or phone) and password. */
export const LoginScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const runtime = useOptionalRuntime();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    route?.params?.logoutWarning ? t('nativeAuth.logoutError')
      : route?.params?.sessionExpired ? t('errors.codes.session_expired')
        : route?.params?.restoreFailed ? t('nativeAuth.restoreError') : '');
  const [notice, setNotice] = useState('');
  const submitting = useRef(false);

  useEffect(() => {
    if (runtime?.session.hasSession()) enterWorkspace(navigation, runtime);
  }, [navigation, runtime]);

  const run = async (action: () => Promise<'workspace' | 'registered' | 'cancelled'>) => {
    if (submitting.current || !runtime) return;
    submitting.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const outcome = await action();
      if (outcome === 'workspace') enterWorkspace(navigation, runtime);
      else if (outcome === 'registered') navigation.reset({ index: 0, routes: [{ name: 'SignUpRoleSelection' }] });
      else setNotice(t('auth.cancelledLogin'));
    } catch (failure) {
      setError(failure instanceof SocialSignInUnavailable ? t('auth.socialUnavailable')
        : (failure as { code?: string })?.code === 'invalid_credentials' ? t('nativeAuth.loginError') : apiErrorMessage(t, failure));
    } finally { submitting.current = false; setBusy(false); }
  };

  const login = () => run(async () => {
    await runtime!.session.signIn(() => runtime!.auth.passwordSession(identifier.trim(), password));
    setPassword('');
    return 'workspace';
  });

  const social = (provider: SocialProvider) => run(async () => {
    if (!socialSignInAvailable(provider)) throw new SocialSignInUnavailable();
    const outcome = await continueWithSocial(runtime!, provider);
    return outcome === 'signed_in' ? 'workspace' : outcome;
  });

  return (
    <AuthScreenLayout testID="login-screen" keyboardAware>
      <View style={styles.header}>
        <View style={styles.logoBox}>
          <MaterialCommunityIcons name="briefcase" size={40} color={colors.onPrimary} accessibilityElementsHidden importantForAccessibility="no" />
        </View>
        <Text variant="headlineMedium" style={styles.appName}>{t('common.appName')}</Text>
        <Text variant="bodyMedium" style={styles.subtitle}>{t('auth.loginSubtitle')}</Text>
      </View>

      <LanguageSelector />

      <Card style={styles.card}>
        <Card.Content style={styles.cardContent}>
          <Text variant="titleLarge" style={styles.title}>{t('auth.loginTitle')}</Text>
          <AppButton icon="google" onPress={() => social('google')} disabled={busy || !runtime} buttonColor="#1A73E8">
            {t('auth.continueGoogle')}
          </AppButton>
          <AppButton icon="apple" onPress={() => social('apple')} disabled={busy || !runtime} buttonColor="#000000">
            {t('auth.continueApple')}
          </AppButton>
          <Text variant="bodySmall" style={styles.or}>{t('auth.or')}</Text>
          <Text variant="bodyMedium" style={styles.caption}>{t('nativeAuth.loginCaption')}</Text>
          <TextInput label={t('nativeAuth.identifier')} accessibilityLabel={t('nativeAuth.identifier')} value={identifier}
            onChangeText={setIdentifier} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" disabled={busy} mode="outlined" />
          <TextInput label={t('nativeAuth.password')} accessibilityLabel={t('nativeAuth.password')} value={password}
            onChangeText={setPassword} secureTextEntry disabled={busy} mode="outlined" onSubmitEditing={login} />
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {route?.params?.invitationWarning && <Text accessibilityRole="alert" style={styles.error}>{t('nativeAuth.invitationStorageError')}</Text>}
          {!!notice && <Text accessibilityRole="alert">{notice}</Text>}
          {!runtime && <Text accessibilityRole="alert" style={styles.error}>{t('nativeAuth.notConfigured')}</Text>}
          <AppButton onPress={login} loading={busy} disabled={busy || !identifier.trim() || !password || !runtime}>{t('auth.logIn')}</AppButton>
        </Card.Content>
      </Card>

      <View style={styles.footer}>
        <Text variant="bodyMedium" style={styles.footerText}>{t('auth.newToEasyWork')}</Text>
        <AppButton variant="text" disabled={busy} onPress={() => navigation.navigate('Register')}>{t('auth.createAccount')}</AppButton>
      </View>
    </AuthScreenLayout>
  );
};

const styles = StyleSheet.create({
  header: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  logoBox: { width: 80, height: 80, borderRadius: radii.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  appName: { fontWeight: '700', color: colors.primary },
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
