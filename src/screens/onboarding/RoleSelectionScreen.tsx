import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar, Card, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';
import { useRuntime } from '../../runtime/RuntimeContext';
import { useQuery } from '../../api/hooks';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { enterWorkspace } from '../../navigation/afterSignIn';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'SignUpRoleSelection'>;
};

/** After registration: employee onboarding or an employer application. */
export const RoleSelectionScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const runtime = useRuntime();
  const me = useQuery(signal => runtime.users.me(signal), [runtime]);
  const account = me.data;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <Avatar.Text size={64} label={account?.initials || 'EW'} />
        <Text variant="headlineSmall" style={styles.title}>{t('onboarding.roleQuestion')}</Text>
        <Text variant="bodyMedium" style={styles.caption}>
          {t('onboarding.roleCaption', { email: account?.email ?? account?.displayName ?? '' })}
        </Text>
      </View>

      <Card style={styles.card} onPress={() => navigation.navigate('EmployeeOnboarding')} accessibilityRole="button">
        <Card.Content style={styles.row}>
          <Avatar.Icon size={48} icon="account" />
          <View style={styles.copy}>
            <Text variant="titleMedium" style={styles.optionTitle}>{t('onboarding.employee')}</Text>
            <Text variant="bodyMedium" style={styles.optionText}>{t('onboarding.employeeRoleBody')}</Text>
          </View>
        </Card.Content>
      </Card>

      <Card style={styles.card} onPress={() => navigation.navigate('EmployerApplication')} accessibilityRole="button">
        <Card.Content style={styles.row}>
          <Avatar.Icon size={48} icon="domain" />
          <View style={styles.copy}>
            <Text variant="titleMedium" style={styles.optionTitle}>{t('onboarding.employer')}</Text>
            <Text variant="bodyMedium" style={styles.optionText}>{t('onboarding.employerRoleBody')}</Text>
          </View>
        </Card.Content>
      </Card>

      <AppButton variant="text" onPress={() => enterWorkspace(navigation, runtime)}>{t('onboarding.skipForNow')}</AppButton>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  header: { alignItems: 'center', paddingVertical: 24 },
  title: { color: '#1A1A1A', fontWeight: '700', textAlign: 'center', marginTop: 16 },
  caption: { color: '#5F5F5F', textAlign: 'center', marginTop: 6 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 8, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1 },
  optionTitle: { fontWeight: '700', color: '#1A1A1A' },
  optionText: { color: '#5F5F5F', marginTop: 4 },
});
