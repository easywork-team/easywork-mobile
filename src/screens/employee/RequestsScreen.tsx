import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, Snackbar, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AccessiblePressable, AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useQuery } from '../../api/hooks';
import { listTimeOff } from '../../api/schedule';
import { QueryBoundary } from '../../components/ApiFeedback';
import { TimeOffRequestForm, TimeOffRequestList } from './TimeOffScreen';

type Props = { navigation: any };

export const RequestsScreen: React.FC<Props> = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api } = useWorkspace();
  const [view, setView] = useState<'list' | 'form'>('list');
  const [snack, setSnack] = useState('');
  const query = useQuery(signal => listTimeOff(api, {}, signal), [api]);

  if (view === 'form') {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
        <View style={styles.header}>
          <AccessiblePressable
            accessibilityLabel={t('common.back')}
            accessibilityHint={t('accessibility.hints.returnToRequests')}
            onPress={() => setView('list')}>
            <Text variant="bodyMedium" style={styles.back}>← {t('common.back')}</Text>
          </AccessiblePressable>
          <Text variant="headlineSmall" style={styles.title}>{t('employee.requests.newRequest')}</Text>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <TimeOffRequestForm types={['day_off', 'vacation']} onCreated={() => {
            setSnack(t('employee.requests.sent'));
            setView('list');
            query.reload('refresh');
          }}>
            {type => type === 'vacation' ? (
              <Card style={[styles.hintCard, styles.warningCard]}>
                <Card.Content>
                  <View style={styles.hintRow}>
                    <MaterialCommunityIcons name="information" size={18} color="#E65100" />
                    <View style={styles.hintText}>
                      <Text variant="bodySmall" style={styles.warningTitle}>{t('employee.requests.vacationLimits')}</Text>
                      <Text variant="bodySmall" style={styles.warningText}>{t('employee.requests.vacationLimitsBody')}</Text>
                    </View>
                  </View>
                </Card.Content>
              </Card>
            ) : null}
          </TimeOffRequestForm>
          <View style={styles.bottomSpacer} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.requests.title')}</Text>
        <AppButton compact icon="plus" onPress={() => setView('form')}>{t('common.new')}</AppButton>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          <TimeOffRequestList requests={query.data ?? []} onChanged={() => query.reload('refresh')} onResubmit={() => setView('form')} />
        </QueryBoundary>
        <View style={styles.bottomSpacer} />
      </ScrollView>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  back: { color: '#1565C0', fontWeight: '600' },
  title: { fontWeight: '700', color: '#1A1A1A', flexShrink: 1 },
  scroll: { padding: 16, gap: 12 },
  hintCard: { borderRadius: 12 },
  warningCard: { backgroundColor: '#FFF3E0' },
  hintRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  hintText: { flex: 1 },
  warningTitle: { color: '#E65100', fontWeight: '700' },
  warningText: { color: '#E65100' },
  bottomSpacer: { height: 32 },
});
