import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';
import { EmployerApplicationDraft } from '../../auth/authTypes';
import { useRuntime } from '../../runtime/RuntimeContext';
import { useQuery } from '../../api/hooks';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { validateEmployerApplication } from '../../utils/validation';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'EmployerApplication'>;
};

export const EmployerApplicationScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const runtime = useRuntime();
  const me = useQuery(signal => runtime.users.me(signal), [runtime]);
  const [submitted, setSubmitted] = useState(false);
  const [draft, setDraft] = useState<EmployerApplicationDraft>({
    contactFirstName: '',
    contactLastName: '',
    workEmail: '',
    phone: '',
    companyName: '',
    registrationNumber: '',
    address: '',
    country: 'Georgia',
    industry: '',
    employeeCount: '',
    comment: '',
  });
  useEffect(() => {
    const user = me.data;
    if (!user) return;
    setDraft(current => ({
      ...current,
      contactFirstName: current.contactFirstName || user.firstName,
      contactLastName: current.contactLastName || user.lastName,
      workEmail: current.workEmail || (user.email ?? ''),
      phone: current.phone || (user.phone ?? ''),
    }));
  }, [me.data]);

  const errors = submitted ? validateEmployerApplication(draft) : {};
  const update = (field: keyof EmployerApplicationDraft, value: string) =>
    setDraft(current => ({ ...current, [field]: value }));

  const review = () => {
    setSubmitted(true);
    if (Object.keys(validateEmployerApplication(draft)).length > 0) return;
    navigation.navigate('EmployerApplicationReview', { application: draft });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text variant="headlineSmall" style={styles.title}>{t('onboarding.companyApplication')}</Text>
            <Text variant="bodyMedium" style={styles.caption}>
              {t('onboarding.companyApplicationCaption')}
            </Text>
          </View>

          <Card style={styles.card}>
            <Card.Content>
              <Text variant="titleMedium" style={styles.section}>{t('onboarding.contactPerson')}</Text>
              <FormTextInput label={t('onboarding.firstName')} value={draft.contactFirstName} onChangeText={v => update('contactFirstName', v)} errorText={errors.contactFirstName} />
              <FormTextInput label={t('onboarding.lastName')} value={draft.contactLastName} onChangeText={v => update('contactLastName', v)} errorText={errors.contactLastName} />
              <FormTextInput label={t('onboarding.workEmail')} value={draft.workEmail} onChangeText={v => update('workEmail', v)} errorText={errors.workEmail} keyboardType="email-address" autoCapitalize="none" />
              <FormTextInput label={t('onboarding.phoneNumber')} value={draft.phone} onChangeText={v => update('phone', v)} errorText={errors.phone} keyboardType="phone-pad" />

              <Text variant="titleMedium" style={styles.section}>{t('onboarding.company')}</Text>
              <FormTextInput label={t('onboarding.companyLegalName')} value={draft.companyName} onChangeText={v => update('companyName', v)} errorText={errors.companyName} />
              <FormTextInput label={t('onboarding.registrationNumber')} value={draft.registrationNumber} onChangeText={v => update('registrationNumber', v)} errorText={errors.registrationNumber} />
              <FormTextInput label={t('onboarding.companyAddress')} value={draft.address} onChangeText={v => update('address', v)} errorText={errors.address} />
              <FormTextInput label={t('onboarding.country')} value={draft.country} onChangeText={v => update('country', v)} errorText={errors.country} />
              <FormTextInput label={t('onboarding.industry')} value={draft.industry} onChangeText={v => update('industry', v)} errorText={errors.industry} />
              <FormTextInput label={t('onboarding.approxEmployees')} value={draft.employeeCount} onChangeText={v => update('employeeCount', v)} keyboardType="number-pad" />
              <FormTextInput label={t('onboarding.additionalInfo')} value={draft.comment} onChangeText={v => update('comment', v)} multiline numberOfLines={3} />
            </Card.Content>
          </Card>

          <Button mode="contained" onPress={review} style={styles.submit}>{t('onboarding.reviewApplication')}</Button>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 32 },
  header: { marginBottom: 16 },
  title: { fontWeight: '700', color: '#1A1A1A' },
  caption: { color: '#5F5F5F', marginTop: 4 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 8 },
  section: { color: '#1A1A1A', fontWeight: '700', marginTop: 12, marginBottom: 8 },
  submit: { borderRadius: 8, marginTop: 16 },
});
