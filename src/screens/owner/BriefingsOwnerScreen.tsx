import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, Share, RefreshControl } from 'react-native';
import { Text, Card, ProgressBar, useTheme, Snackbar } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { EmptyState } from '../../ui';
import { useAction, useQuery } from '../../api/hooks';
import { BriefingStats, exportBriefingCompliance, listAcknowledgments, listBriefingsOverview } from '../../api/briefings';
import { TenantRequester } from '../../api/tenantScope';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay, localDay } from '../../utils/dates';

/** Briefing completion across the organization, per-employee compliance and the CSV compliance log. */
export const BriefingsOwnerScreen: React.FC = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api, tenant } = useWorkspace();
  const query = useQuery(signal => listBriefingsOverview(api, signal), [api]);
  const [snack, setSnack] = useState('');
  const summary = query.data?.summary;
  const briefings = (query.data?.items ?? []).filter(briefing => briefing.status !== 'draft');

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.briefings.title')}</Text>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          {summary && (
            <Card style={styles.overviewCard}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.overviewLabel}>{t('owner.briefings.overallCompletion')}</Text>
                <Text variant="displaySmall" style={styles.overviewValue}>{summary.percent}%</Text>
                <ProgressBar progress={summary.assigned > 0 ? summary.completed / summary.assigned : 0} color="#FFFFFF" style={styles.overviewBar} />
                <Text variant="bodySmall" style={styles.overviewSub}>
                  {t('owner.briefings.completedEmployees', { completed: summary.completed, assigned: summary.assigned })}
                </Text>
              </Card.Content>
            </Card>
          )}
          {query.data && briefings.length === 0 && <EmptyState icon="clipboard-list" style={styles.empty} title={t('owner.briefings.empty')} />}
          {briefings.map(briefing => (
            <BriefingCard key={briefing.id} api={api} briefing={briefing} canExport={tenant.role === 'owner'} onSnack={setSnack} />
          ))}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScrollView>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

function BriefingCard({ api, briefing, canExport, onSnack }: {
  api: TenantRequester; briefing: BriefingStats; canExport: boolean; onSnack: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const log = useQuery(async signal => (expanded ? listAcknowledgments(api, briefing.id, signal) : null), [api, briefing.id, expanded]);
  const exporting = useAction();
  const completion = briefing.percent;
  const overdue = briefing.dueDate !== null && briefing.dueDate < localDay() && briefing.incomplete > 0;

  const exportCsv = async () => {
    const csv = await exporting.run(() => exportBriefingCompliance(api, briefing.id));
    if (csv === undefined) return;
    try {
      await Share.share({ title: `briefing-${briefing.id}-compliance.csv`, message: csv });
    } catch {
      onSnack(t('owner.payroll.shareFailed'));
    }
  };

  return (
    <Card style={styles.briefingCard} mode="elevated" elevation={1}>
      <Card.Content>
        <Text variant="titleMedium" style={styles.briefingTitle}>{briefing.title}</Text>
        {briefing.dueDate && (
          <Text variant="bodySmall" style={styles.muted}>
            {t('owner.briefings.dueDate', { date: formatDay(briefing.dueDate, i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }) })}
          </Text>
        )}
        <View style={styles.statsRow}>
          <Stat label={t('owner.briefings.assigned')} value={briefing.assigned} color="#1565C0" />
          <Stat label={t('owner.briefings.completed')} value={briefing.completed} color="#2E7D32" />
          <Stat label={t('owner.briefings.incomplete')} value={briefing.incomplete} color={briefing.incomplete > 0 ? '#C62828' : '#BDBDBD'} />
        </View>
        <ProgressBar progress={briefing.assigned > 0 ? briefing.completed / briefing.assigned : 0}
          color={completion === 100 ? '#2E7D32' : completion > 50 ? '#1565C0' : '#E65100'} style={styles.progressBar} />
        <View style={styles.metaRow}>
          <StatusBadge label={t('owner.briefings.percentComplete', { percent: completion })} variant={completion === 100 ? 'success' : completion > 50 ? 'info' : 'warning'} />
          {briefing.status === 'expired' && <StatusBadge label={t('owner.briefings.expired')} variant="default" />}
          {briefing.hasVideo && <StatusBadge label={t('employee.briefings.video')} variant="info" />}
          {overdue && <StatusBadge label={t('owner.briefings.overdueCount', { count: briefing.incomplete })} variant="error" />}
        </View>
        <View style={styles.actionRow}>
          <AppButton variant="text" compact icon={expanded ? 'chevron-up' : 'account-check'} onPress={() => setExpanded(value => !value)}
            accessibilityState={{ expanded }}>
            {expanded ? t('owner.briefings.hideEmployees') : t('owner.briefings.showEmployees')}
          </AppButton>
          {canExport && (
            <AppButton variant="secondary" compact icon="export" onPress={exportCsv} loading={exporting.busy} accessibilityHint={t('owner.briefings.exportCsvHint')}>
              {t('owner.briefings.exportCsv')}
            </AppButton>
          )}
        </View>
        <ApiErrorNotice error={exporting.error} />
        {expanded && (
          <QueryBoundary loading={log.loading} error={log.error} onRetry={() => log.reload()} hasData={!!log.data}>
            <View style={styles.employeeList}>
              {log.data?.items.map(person => (
                <View key={person.membershipId} style={styles.empRow}>
                  <MaterialCommunityIcons name={person.status === 'completed' ? 'check-circle' : 'timer-sand'} size={16}
                    color={person.status === 'completed' ? '#2E7D32' : '#E65100'} />
                  <Text variant="bodySmall" style={styles.empName}>{person.name}{person.locationName ? ` · ${person.locationName}` : ''}</Text>
                  <Text variant="bodySmall" style={styles.mutedLight}>
                    {person.completedAt
                      ? new Date(person.completedAt).toLocaleDateString(i18n.language === 'ka' ? 'ka-GE' : i18n.language === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short' })
                      : t('employee.briefings.notStarted')}
                  </Text>
                </View>
              ))}
            </View>
          </QueryBoundary>
        )}
      </Card.Content>
    </Card>
  );
}

const Stat: React.FC<{ label: string; value: number; color: string }> = ({ label, value, color }) => (
  <View style={styles.stat}>
    <Text style={[styles.statValue, { color }]}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  muted: { color: '#5F5F5F', marginBottom: 8 },
  mutedLight: { color: '#9E9E9E' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontWeight: '700', color: '#1A1A1A' },
  overviewCard: { marginHorizontal: 16, marginBottom: 12, borderRadius: 20, elevation: 4, backgroundColor: '#1565C0' },
  overviewLabel: { color: 'rgba(255,255,255,0.7)', letterSpacing: 0, fontSize: 11, marginBottom: 4 },
  overviewValue: { fontWeight: '700', color: '#FFFFFF', marginBottom: 8 },
  overviewBar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.3)', marginBottom: 8 },
  overviewSub: { color: 'rgba(255,255,255,0.8)' },
  scroll: { paddingBottom: 16 },
  empty: { paddingVertical: 48 },
  briefingCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  briefingTitle: { fontWeight: '700', marginBottom: 4 },
  statsRow: { flexDirection: 'row', marginBottom: 12, marginTop: 4 },
  stat: { alignItems: 'center', flex: 1 },
  statValue: { fontWeight: '700', fontSize: 20 },
  statLabel: { color: '#9E9E9E', fontSize: 11, marginTop: 2 },
  progressBar: { height: 6, borderRadius: 3, marginBottom: 10 },
  metaRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 8 },
  actionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 },
  employeeList: { borderTopWidth: 1, borderTopColor: '#F5F5F5', paddingTop: 8, gap: 6 },
  empRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  empName: { flex: 1, color: '#1A1A1A' },
  spacer: { height: 32 },
});
