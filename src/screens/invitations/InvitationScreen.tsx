import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Card, List, Text, TextInput, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';
import { normalizeGeorgianIban } from '../../utils/validation';
import { colors, spacing } from '../../theme/tokens';
import { useOptionalRuntime } from '../../runtime/RuntimeContext';
import { useAction, useQuery } from '../../api/hooks';
import { isApiError } from '../../api/client';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, fieldError } from '../../components/ApiFeedback';
import { PayoutTermsConsent } from '../../components/PayoutTermsConsent';
import { LoadingState } from '../../ui';

type Props = NativeStackScreenProps<RootStackParamList, 'Invitation'>;

type IconProps = { color: string; style?: object };
const DomainIcon = (props: IconProps) => <List.Icon {...props} icon="domain" />;
const LocationIcon = (props: IconProps) => <List.Icon {...props} icon="map-marker" />;
const RoleIcon = (props: IconProps) => <List.Icon {...props} icon="account-hard-hat" />;
const RateIcon = (props: IconProps) => <List.Icon {...props} icon="cash" />;
const ContactIcon = (props: IconProps) => <List.Icon {...props} icon="email" />;

const roleKey = (role: string) => role === 'owner' ? 'settings.ownerRole' : role === 'manager' ? 'settings.managerRole' : 'onboarding.employee';

/** An invitation link: public details; accept with a Georgian IBAN or decline with a comment once signed in. */
export const InvitationScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const runtime = useOptionalRuntime();
  const token = route.params?.token ?? runtime?.pendingInvitation.current();
  const signedIn = runtime?.session.hasSession() ?? false;
  const [iban, setIban] = useState('');
  const [ibanError, setIbanError] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsTouched, setTermsTouched] = useState(false);
  const [declineComment, setDeclineComment] = useState('');
  const [handoffError, setHandoffError] = useState(false);
  const respond = useAction();
  const me = useQuery(async signal => (signedIn && runtime ? runtime.users.me(signal) : null), [runtime, signedIn]);
  const query = useQuery(async signal => {
    if (!runtime || !token) return null;
    return runtime.invitations.byToken(token, signal);
  }, [runtime, token]);
  const invitation = query.data;

  // Keep the link across sign-in, registration and restarts until it is answered.
  useEffect(() => {
    if (!runtime || !token || runtime.pendingInvitation.current() === token) return;
    runtime.pendingInvitation.set(token).catch(() => setHandoffError(true));
  }, [runtime, token]);

  const finish = async (status: 'accepted' | 'declined', organizationId?: string) => {
    await runtime?.pendingInvitation.set(undefined).catch(() => setHandoffError(true));
    navigation.replace('InvitationResult', { status, orgName: invitation?.organizationName ?? '', organizationId });
  };

  const accept = async () => {
    if (!runtime || !token || !invitation) return;
    const normalized = normalizeGeorgianIban(iban);
    const ibanMissing = !normalized && !(iban.trim() === '' && me.data?.hasIban);
    if (ibanMissing) setIbanError(t('validation.invitationIbanRequired'));
    setTermsTouched(true);
    if (ibanMissing || !termsAccepted) return;
    const result = await respond.run(() => runtime.invitations.accept(token, { iban: normalized ?? undefined, acceptPayoutTerms: true }));
    if (result) await finish('accepted', result.organizationId);
  };

  const decline = async () => {
    if (!runtime || !token) return;
    const done = await respond.run(async () => { await runtime.invitations.decline(token, declineComment.trim() || undefined); return true; });
    if (done) await finish('declined');
  };

  const goToAuth = (signup: boolean) => navigation.navigate(signup ? 'Register' : 'Login');

  const message = (title: string, body: string, tone: 'error' | 'info' = 'error') => (
    <Card style={styles.card}>
      <Card.Content>
        <Text variant="titleMedium" style={tone === 'error' ? styles.errorTitle : styles.cardTitle}>{title}</Text>
        <Text variant="bodyMedium" style={styles.body}>{body}</Text>
        {signedIn
          ? <AppButton onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Workspace' }] })}>{t('invitation.toWorkspace')}</AppButton>
          : <AppButton onPress={() => goToAuth(false)}>{t('auth.logIn')}</AppButton>}
      </Card.Content>
    </Card>
  );

  const renderState = () => {
    if (!runtime) return message(t('invitation.detailsUnavailable'), t('nativeAuth.notConfigured'));
    if (!token) return message(t('invitation.invalidLink'), t('invitation.requestNewLink'));
    if (query.loading) return <LoadingState label={t('auth.loading')} style={styles.loading} />;
    if (query.error) {
      if (isApiError(query.error, 404)) return message(t('invitation.invalidLink'), t('invitation.requestNewLink'));
      return <ApiErrorNotice error={query.error} onRetry={() => query.reload()} />;
    }
    if (!invitation) return null;
    if (invitation.status !== 'pending') {
      const title = invitation.status === 'expired' ? t('invitation.expired')
        : invitation.status === 'revoked' ? t('invitation.revoked') : t('invitation.alreadyProcessed');
      return message(title, invitation.status === 'expired' || invitation.status === 'revoked'
        ? t('invitation.requestNewLink') : t('invitation.alreadyProcessedBody', { status: t(`invitation.status.${invitation.status}`) }));
    }

    return (
      <>
        <Card style={styles.card}>
          <Card.Content>
            <List.Item title={invitation.organizationName} description={t('invitation.organization')} left={DomainIcon} />
            {invitation.locationName && <List.Item title={invitation.locationName} description={t('invitation.location')} left={LocationIcon} />}
            <List.Item title={invitation.positionName ?? t(roleKey(invitation.role))} description={t('invitation.role')} left={RoleIcon} />
            {invitation.payType === 'fixed' && invitation.monthlySalary !== null && (
              <List.Item title={`${invitation.monthlySalary.toFixed(2)} ${invitation.currency}/${t('common.month')}`}
                description={t('invitation.offeredSalary')} left={RateIcon} />
            )}
            {invitation.payType === 'hourly' && invitation.hourlyRate > 0 && (
              <List.Item title={`${invitation.hourlyRate.toFixed(2)} ${invitation.currency}/${t('common.hour')}`} description={t('invitation.offeredRate')}
                left={RateIcon} />
            )}
            {(invitation.email || invitation.phone) && (
              <List.Item title={invitation.email ?? invitation.phone ?? ''} description={t('invitation.invitedEmail')} left={ContactIcon} />
            )}
          </Card.Content>
        </Card>

        {!signedIn ? (
          <Card style={styles.card}>
            <Card.Content>
              <Text variant="titleMedium" style={styles.cardTitle}>{t('invitation.authenticateTitle')}</Text>
              <Text variant="bodyMedium" style={styles.body}>{t('invitation.authenticateBody')}</Text>
              <View style={styles.actions}>
                <AppButton onPress={() => goToAuth(false)}>{t('auth.logIn')}</AppButton>
                <AppButton variant="secondary" onPress={() => goToAuth(true)}>{t('invitation.signupEmployee')}</AppButton>
              </View>
            </Card.Content>
          </Card>
        ) : (
          <>
            <Card style={styles.card}>
              <Card.Content>
                <Text variant="titleMedium" style={styles.cardTitle}>{t('invitation.paymentAccount')}</Text>
                <Text variant="bodyMedium" style={styles.body}>
                  {me.data?.ibanMasked ? t('invitation.paymentBodySaved', { value: me.data.ibanMasked }) : t('invitation.paymentBody')}
                </Text>
                <TextInput label={t('invitation.paymentIban')} value={iban}
                  onChangeText={value => { setIbanError(''); setIban(value.toUpperCase()); }}
                  autoCapitalize="characters" autoCorrect={false} mode="outlined" style={styles.input}
                  error={Boolean(ibanError || fieldError(respond.error, 'iban'))} placeholder="GE29NB0000000101904917" />
                {(ibanError || fieldError(respond.error, 'iban')) ? <Text style={styles.errorText}>{ibanError || fieldError(respond.error, 'iban')}</Text> : null}
                <PayoutTermsConsent accepted={termsAccepted} onChange={setTermsAccepted} showError={termsTouched} disabled={respond.busy} />
                <AppButton style={styles.button} onPress={accept} loading={respond.busy} disabled={respond.busy}>
                  {t('invitation.acceptInvitation')}
                </AppButton>
              </Card.Content>
            </Card>
            <Card style={styles.card}>
              <Card.Content>
                <Text variant="titleMedium" style={styles.cardTitle}>{t('invitation.declineSectionTitle')}</Text>
                <TextInput label={t('invitation.declineComment')} value={declineComment} onChangeText={setDeclineComment}
                  mode="outlined" multiline numberOfLines={3} maxLength={500} style={styles.input} />
                <AppButton variant="destructive" style={styles.button} onPress={decline} disabled={respond.busy}>
                  {t('invitation.declineInvitation')}
                </AppButton>
              </Card.Content>
            </Card>
            <ApiErrorNotice error={respond.error} />
          </>
        )}
      </>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text variant="headlineSmall" style={styles.title}>{t('invitation.title')}</Text>
        </View>
        {handoffError && <Text accessibilityRole="alert" style={styles.errorText}>{t('nativeAuth.invitationHandoffError')}</Text>}
        {renderState()}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 32, gap: 12 },
  header: { marginBottom: 4 },
  title: { fontWeight: '700', color: '#1A1A1A' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 8 },
  cardTitle: { fontWeight: '700', color: '#1A1A1A', marginBottom: 6 },
  errorTitle: { fontWeight: '700', color: colors.destructive, marginBottom: 6 },
  body: { color: '#5F5F5F', marginBottom: 10 },
  input: { backgroundColor: '#FFFFFF', marginTop: 8 },
  button: { marginTop: 12 },
  actions: { gap: spacing.sm },
  errorText: { color: colors.destructive, marginTop: 6 },
  loading: { paddingVertical: spacing.xxl },
});
