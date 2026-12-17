import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, Card, List, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';
import { useRuntime } from '../../runtime/RuntimeContext';
import { useAction } from '../../api/hooks';
import { ApiErrorNotice } from '../../components/ApiFeedback';

type Props = NativeStackScreenProps<RootStackParamList, 'EmployerApplicationReview'>;
type IconProps = { color: string; style?: object };

/** Row icons, defined once so React does not see a new component type on every render. */
const icon = (name: string) => (props: IconProps) => <List.Icon {...props} icon={name} />;
const ICONS = {
  account: icon('account'), email: icon('email'), phone: icon('phone'), domain: icon('domain'), identifier: icon('identifier'),
  mapMarker: icon('map-marker'), factory: icon('factory'), accountGroup: icon('account-group'), comment: icon('comment-text'),
};

export const EmployerApplicationReviewScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const runtime = useRuntime();
  const send = useAction();
  const submitting = send.busy;
  const { application } = route.params;

  const submit = async () => {
    const result = await send.run(() => runtime.employerApplications.create({
      ...application,
      contactFirstName: application.contactFirstName.trim(), contactLastName: application.contactLastName.trim(),
      workEmail: application.workEmail.trim(), phone: application.phone.trim(), companyName: application.companyName.trim(),
      registrationNumber: application.registrationNumber.trim(), address: application.address.trim(),
      country: application.country.trim(), industry: application.industry.trim(),
      employeeCount: application.employeeCount.trim() || undefined, comment: application.comment.trim() || undefined,
    }));
    if (result) navigation.replace('EmployerApplicationSubmitted', { applicationId: result.id });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text variant="headlineSmall" style={styles.title}>{t('onboarding.reviewApplication')}</Text>
        <Text variant="bodyMedium" style={styles.caption}>
          {t('onboarding.reviewCaption')}
        </Text>

        <Card style={styles.card}>
          <Card.Content>
            <List.Item title={`${application.contactFirstName} ${application.contactLastName}`} description={t('onboarding.contactPerson')} left={ICONS.account} />
            <List.Item title={application.workEmail} description={t('onboarding.workEmail')} left={ICONS.email} />
            <List.Item title={application.phone} description={t('common.phone')} left={ICONS.phone} />
            <List.Item title={application.companyName} description={t('onboarding.companyLegalName')} left={ICONS.domain} />
            <List.Item title={application.registrationNumber} description={t('onboarding.registrationNumber')} left={ICONS.identifier} />
            <List.Item title={`${application.address}, ${application.country}`} description={t('onboarding.address')} left={ICONS.mapMarker} />
            <List.Item title={application.industry} description={t('onboarding.industry')} left={ICONS.factory} />
            <List.Item title={application.employeeCount || t('onboarding.notSpecified')} description={t('onboarding.approxEmployees')} left={ICONS.accountGroup} />
            {application.comment ? <List.Item title={application.comment} description={t('onboarding.comment')} left={ICONS.comment} /> : null}
          </Card.Content>
        </Card>

        <ApiErrorNotice error={send.error} />
        <Button mode="contained" onPress={submit} loading={submitting} disabled={submitting} style={styles.button}>
          {t('onboarding.submitApplication')}
        </Button>
        <Button mode="text" onPress={() => navigation.goBack()} disabled={submitting}>
          {t('onboarding.editDetails')}
        </Button>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 32 },
  title: { fontWeight: '700', color: '#1A1A1A' },
  caption: { color: '#5F5F5F', marginTop: 4, marginBottom: 16 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 8 },
  button: { borderRadius: 8, marginTop: 16 },
});
