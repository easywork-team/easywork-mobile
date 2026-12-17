import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Avatar, Card, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';
import { EmployeeProfileDraft } from '../../auth/authTypes';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';
import { normalizeGeorgianIban, validateEmployeeProfile } from '../../utils/validation';
import { useRuntime } from '../../runtime/RuntimeContext';
import { useAction, useQuery } from '../../api/hooks';
import { enterWorkspace } from '../../navigation/afterSignIn';
import { payoutTermsPending } from '../../api/users';
import { PayoutTermsConsent } from '../../components/PayoutTermsConsent';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'EmployeeOnboarding'>;
};

/** Employee profile (PATCH /users/me) and payout IBAN (PUT /users/me/payment-details). */
export const EmployeeOnboardingScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const runtime = useRuntime();
  const me = useQuery(signal => runtime.users.me(signal), [runtime]);
  const save = useAction();
  const [submitted, setSubmitted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [draft, setDraft] = useState<EmployeeProfileDraft>({
    firstName: '', lastName: '', email: '', phone: '', residence: '', passportNumber: '', iban: '',
  });
  const user = me.data;

  useEffect(() => {
    if (!user) return;
    setDraft(current => ({
      ...current,
      firstName: current.firstName || user.firstName,
      lastName: current.lastName || user.lastName,
      email: current.email || (user.email ?? ''),
      phone: current.phone || (user.phone ?? ''),
      residence: current.residence || (user.residence ?? ''),
    }));
  }, [user]);

  // Values already stored on the server may stay blank: they are only shown masked.
  // A membership waiting for the payout terms: they are accepted together with the IBAN (the server needs both).
  const termsPending = !!user?.memberships.some(payoutTermsPending);
  const validate = () => {
    const errors = validateEmployeeProfile(draft);
    if (user?.identificationNumberMasked && !draft.passportNumber.trim()) delete errors.passportNumber;
    if (user?.hasIban && !termsPending && !draft.iban.trim()) delete errors.iban;
    return errors;
  };
  const errors = submitted ? validate() : {};
  const update = (field: keyof EmployeeProfileDraft, value: string) => setDraft(current => ({ ...current, [field]: value }));
  const server = (field: string) => fieldError(save.error, field);

  const submit = async () => {
    setSubmitted(true);
    if (Object.keys(validate()).length > 0 || (termsPending && !termsAccepted)) return;
    const saved = await save.run(async () => {
      await runtime.users.update({
        firstName: draft.firstName.trim(), lastName: draft.lastName.trim(), email: draft.email.trim(), phone: draft.phone.trim(),
        residence: draft.residence.trim(), ...(draft.passportNumber.trim() ? { identificationNumber: draft.passportNumber.trim() } : {}),
      });
      const iban = normalizeGeorgianIban(draft.iban);
      if (iban) await runtime.users.replacePaymentDetails(iban, { acceptPayoutTerms: termsPending && termsAccepted });
      return true;
    });
    if (saved) enterWorkspace(navigation, runtime);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Avatar.Text size={64} label={user?.initials || 'EW'} />
            <Text variant="headlineSmall" style={styles.title}>{t('onboarding.employeeProfile')}</Text>
            <Text variant="bodyMedium" style={styles.caption}>{t('onboarding.employeeCaption')}</Text>
          </View>
          <QueryBoundary loading={me.loading} error={me.error} onRetry={() => me.reload()} hasData={!!user}>
            <Card style={styles.card}>
              <Card.Content>
                <FormTextInput label={t('onboarding.firstName')} value={draft.firstName} onChangeText={v => update('firstName', v)} maxLength={100}
                  errorText={errors.firstName ?? server('firstName')} />
                <FormTextInput label={t('onboarding.lastName')} value={draft.lastName} onChangeText={v => update('lastName', v)} maxLength={100}
                  errorText={errors.lastName ?? server('lastName')} />
                <FormTextInput label={t('common.email')} value={draft.email} onChangeText={v => update('email', v)}
                  errorText={errors.email ?? server('email')} keyboardType="email-address" autoCapitalize="none" />
                <FormTextInput label={t('onboarding.phoneNumber')} value={draft.phone} onChangeText={v => update('phone', v)}
                  errorText={errors.phone ?? server('phone')} keyboardType="phone-pad" placeholder="+995 599 123 456" />
                <FormTextInput label={t('onboarding.residenceAddress')} value={draft.residence} onChangeText={v => update('residence', v)} maxLength={200}
                  errorText={errors.residence ?? server('residence')} />
                <FormTextInput label={t('onboarding.passportId')} value={draft.passportNumber} onChangeText={v => update('passportNumber', v)} maxLength={40}
                  helperText={user?.identificationNumberMasked ? t('selfProfile.idOnFile', { value: user.identificationNumberMasked }) : undefined}
                  errorText={errors.passportNumber ?? server('identificationNumber')} />
                <FormTextInput label={t('onboarding.paymentIban')} value={draft.iban} onChangeText={v => update('iban', v.toUpperCase())}
                  helperText={user?.ibanMasked ? t('paymentDetails.current', { value: user.ibanMasked }) : undefined}
                  errorText={errors.iban ?? server('iban')} autoCapitalize="characters" placeholder="GE29NB0000000101904917" />
                {termsPending && (
                  <PayoutTermsConsent accepted={termsAccepted} onChange={setTermsAccepted} showError={submitted} disabled={save.busy} />
                )}
              </Card.Content>
            </Card>
            <ApiErrorNotice error={save.error} style={styles.notice} />
            <AppButton onPress={submit} loading={save.busy} disabled={save.busy} style={styles.submit}>
              {t('onboarding.createEmployeeProfile')}
            </AppButton>
          </QueryBoundary>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 32 },
  header: { alignItems: 'center', marginBottom: 16 },
  title: { color: '#1A1A1A', fontWeight: '700', textAlign: 'center', marginTop: 12 },
  caption: { color: '#5F5F5F', textAlign: 'center', marginTop: 6 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 8, marginBottom: 12 },
  notice: { marginBottom: 12 },
  submit: { borderRadius: 8 },
});
