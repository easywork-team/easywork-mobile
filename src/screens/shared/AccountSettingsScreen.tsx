import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Card, Snackbar, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { LanguageSelector } from '../../components/LanguageSelector';
import { ApiErrorNotice, fieldError } from '../../components/ApiFeedback';
import { useAction } from '../../api/hooks';
import { payoutTermsPending, ProfilePatch } from '../../api/users';
import { PayoutTermsConsent } from '../../components/PayoutTermsConsent';
import { colors } from '../../theme/tokens';
import { useRuntime } from '../../runtime/RuntimeContext';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { normalizeGeorgianIban, validateEmail, validatePhone, validationMessage } from '../../utils/validation';

/** Profile (PATCH /users/me) and payout IBAN (PUT /users/me/payment-details). */
export function AccountSettingsScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { user, reloadUser } = useWorkspace();
  const runtime = useRuntime();
  const profile = useAction();
  const payment = useAction();
  const [snack, setSnack] = useState('');
  const [draft, setDraft] = useState({
    firstName: user.firstName, lastName: user.lastName, email: user.email ?? '', phone: user.phone ?? '',
    residence: user.residence ?? '', identificationNumber: '',
  });
  const [iban, setIban] = useState('');
  const [ibanTouched, setIbanTouched] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  // Payout terms are accepted with `PUT /users/me/payment-details`, which needs the IBAN in the same request.
  const termsPending = user.memberships.some(payoutTermsPending);

  const emailCheck = validateEmail(draft.email);
  const phoneCheck = validatePhone(draft.phone);
  const idTooShort = draft.identificationNumber.trim().length > 0 && draft.identificationNumber.trim().length < 5;
  const profileValid = !!draft.firstName.trim() && emailCheck.valid && phoneCheck.valid && !idTooShort;
  const normalizedIban = normalizeGeorgianIban(iban);
  const update = (field: keyof typeof draft) => (value: string) => setDraft(current => ({ ...current, [field]: value }));
  const serverError = (field: string) => fieldError(profile.error, field);

  const saveProfile = async () => {
    if (!profileValid) return;
    const patch: ProfilePatch = { firstName: draft.firstName.trim(), lastName: draft.lastName.trim() };
    if (draft.email.trim()) patch.email = draft.email.trim();
    if (draft.phone.trim()) patch.phone = draft.phone.trim();
    if (draft.residence.trim()) patch.residence = draft.residence.trim();
    if (draft.identificationNumber.trim()) patch.identificationNumber = draft.identificationNumber.trim();
    const saved = await profile.run(() => runtime.users.update(patch));
    if (!saved) return;
    setDraft(current => ({ ...current, identificationNumber: '' }));
    await reloadUser();
    setSnack(t('selfProfile.saved'));
  };

  const savePayment = async () => {
    setIbanTouched(true);
    if (!normalizedIban || (termsPending && !termsAccepted)) return;
    const saved = await payment.run(() => runtime.users.replacePaymentDetails(normalizedIban, { acceptPayoutTerms: termsPending }));
    if (!saved) return;
    setIban(''); setIbanTouched(false); setTermsAccepted(false);
    await reloadUser();
    setSnack(termsPending ? t('payoutTerms.accepted') : t('paymentDetails.saved'));
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Card style={styles.card}>
            <Card.Content>
              <Text variant="titleMedium" style={styles.cardTitle}>{t('settings.personalData')}</Text>
              <FormTextInput label={t('onboarding.firstName')} value={draft.firstName} onChangeText={update('firstName')} maxLength={100}
                errorText={!draft.firstName.trim() ? t('validation.firstNameRequired') : serverError('firstName')} />
              <FormTextInput label={t('onboarding.lastName')} value={draft.lastName} onChangeText={update('lastName')} maxLength={100}
                errorText={serverError('lastName')} />
              <FormTextInput label={t('common.email')} value={draft.email} onChangeText={update('email')} keyboardType="email-address" autoCapitalize="none"
                errorText={!emailCheck.valid ? validationMessage(emailCheck) : serverError('email')} />
              <FormTextInput label={t('common.phone')} value={draft.phone} onChangeText={update('phone')} keyboardType="phone-pad"
                errorText={!phoneCheck.valid ? validationMessage(phoneCheck) : serverError('phone')} />
              <FormTextInput label={t('onboarding.residenceAddress')} value={draft.residence} onChangeText={update('residence')} maxLength={200}
                errorText={serverError('residence')} />
              <FormTextInput label={t('onboarding.passportId')} value={draft.identificationNumber} onChangeText={update('identificationNumber')} maxLength={40}
                helperText={user.identificationNumberMasked ? t('selfProfile.idOnFile', { value: user.identificationNumberMasked }) : undefined}
                errorText={idTooShort ? t('validation.passportRequired') : serverError('identificationNumber')} />
              <ApiErrorNotice error={profile.error} style={styles.notice} />
              <AppButton onPress={saveProfile} loading={profile.busy} disabled={!profileValid || profile.busy} style={styles.button}>
                {t('common.save')}
              </AppButton>
            </Card.Content>
          </Card>

          <Card style={styles.card}>
            <Card.Content>
              <Text variant="titleMedium" style={styles.cardTitle}>{t('settings.paymentInfo')}</Text>
              <Text variant="bodySmall" style={styles.muted}>
                {user.ibanMasked ? t('paymentDetails.current', { value: user.ibanMasked }) : t('paymentDetails.none')}
              </Text>
              <FormTextInput label={t('onboarding.paymentIban')} value={iban} onChangeText={value => setIban(value.toUpperCase())}
                onBlur={() => setIbanTouched(true)} autoCapitalize="characters" autoCorrect={false} placeholder="GE29NB0000000101904917"
                errorText={(ibanTouched && iban && !normalizedIban ? t('validation.georgianIbanRequired') : undefined) ?? fieldError(payment.error, 'iban')} />
              {termsPending && <>
                <Text variant="bodySmall" style={styles.termsNote} accessibilityRole="alert">
                  {user.hasIban ? t('payoutTerms.reenterIban') : t('payoutTerms.enterIban')}
                </Text>
                <PayoutTermsConsent accepted={termsAccepted} onChange={setTermsAccepted} showError={ibanTouched && !!iban} disabled={payment.busy} />
              </>}
              <ApiErrorNotice error={payment.error} style={styles.notice} />
              <AppButton onPress={savePayment} loading={payment.busy} disabled={!iban || payment.busy} style={styles.button}>
                {termsPending ? t('payoutTerms.acceptAndSave') : t('paymentDetails.replace')}
              </AppButton>
            </Card.Content>
          </Card>

          <Card style={styles.card}>
            <Card.Content>
              <LanguageSelector showHint />
            </Card.Content>
          </Card>
          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12 },
  cardTitle: { fontWeight: '700', marginBottom: 8 },
  muted: { color: '#5F5F5F', marginBottom: 8 },
  termsNote: { color: colors.warning, marginTop: 8 },
  notice: { marginTop: 8 },
  button: { marginTop: 12 },
  bottomSpacer: { height: 24 },
});
