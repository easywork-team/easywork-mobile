import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Dialog, Portal, ProgressBar, Text } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { AccessibleChip, AppButton } from './accessibility/AccessibleControls';
import { FormTextInput } from './forms/FormTextInput';
import { QueryBoundary } from './ApiFeedback';
import { useQuery } from '../api/hooks';
import { listStaffAdjustments, RewardEntry, RewardProgress } from '../api/payroll';
import { TenantRequester } from '../api/tenantScope';
import { formatDay, localDay } from '../utils/dates';
import { formatMoney, monthRange, previousMonthRange } from '../utils/money';
import { validateCustomDateRangeForm, validationResultToMessage } from '../utils/validation';

const monthLabel = (month: string, language: string) => formatDay(`${month}-01`, language, { month: 'short', year: 'numeric' });

/** Points toward the reward in the reporting window, against the organization's threshold. */
export function RewardProgressCard({ progress, title, action }: { progress: RewardProgress; title?: string; action?: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const reached = progress.rewardReached;
  return (
    <View style={[styles.progressCard, reached && styles.progressCardReached]}>
      <View style={styles.progressHeader}>
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            {reached && <MaterialCommunityIcons name="party-popper" size={12} color="#2E7D32" />}
            <Text variant="labelSmall" style={[styles.progressTitle, reached && styles.reached]}>
              {reached ? t('employee.points.rewardReached') : title ?? t('employee.points.rewardProgress')}
            </Text>
          </View>
          <Text variant="bodySmall" style={styles.progressPeriod}>
            {t('employee.points.periodSummary', {
              from: monthLabel(progress.periodStartMonth, i18n.language), to: monthLabel(progress.periodEndMonth, i18n.language),
              months: progress.reportingMonths,
            })}
          </Text>
        </View>
        <Text variant="titleMedium" style={[styles.progressPoints, reached && styles.reached]}>★ {progress.totalPoints}/{progress.threshold}</Text>
        {action}
      </View>
      <ProgressBar progress={progress.progress} color={reached ? '#2E7D32' : '#1565C0'} style={styles.progressBar} />
      <Text variant="bodySmall" style={styles.progressHint}>
        {reached ? t('employee.home.allGoalsReached') : t('employee.points.remainingToReward', { count: progress.remaining })}
      </Text>
    </View>
  );
}

/** Automatic (approved shifts) and manual points of the reporting window, newest first. */
export function PointsList({ entries }: { entries: RewardEntry[] }) {
  const { t, i18n } = useTranslation();
  if (entries.length === 0) return <Text style={styles.emptyHint}>{t('employee.points.noPoints')}</Text>;
  return (
    <>
      {entries.map(entry => (
        <View key={`${entry.source}-${entry.id}`} style={styles.item}>
          <Text variant="titleSmall" style={styles.pointsValue}>+{entry.points}</Text>
          <View style={styles.flex}>
            <Text variant="bodySmall" style={styles.itemText}>
              {entry.source === 'auto' ? t('employee.points.autoShiftComment', { role: entry.role ?? t('onboarding.employee') }) : entry.comment}
            </Text>
            <Text variant="bodySmall" style={styles.itemDate}>
              {formatDay(entry.date, i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })}
              {entry.createdBy ? ` · ${entry.createdBy}` : ''}
            </Text>
          </View>
          {entry.source === 'auto' && (
            <View style={styles.autoTag}><Text style={styles.autoTagText}>{t('employee.points.auto')}</Text></View>
          )}
        </View>
      ))}
    </>
  );
}

type Filter = 'current' | 'last' | 'custom';

/**
 * Money penalties for this month, last month or a chosen range. Without
 * `membershipId` the server returns the caller's own (employee view).
 * Bump `reloadKey` after recording a penalty to refresh the list.
 */
export function PenaltyHistory({ api, membershipId, reloadKey = 0 }: { api: TenantRequester; membershipId?: string; reloadKey?: number }) {
  const { t, i18n } = useTranslation();
  const today = localDay();
  const [filter, setFilter] = useState<Filter>('current');
  const [dialog, setDialog] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState<{ from: string; to: string } | null>(null);
  const range = filter === 'current' ? monthRange(today) : filter === 'last' ? previousMonthRange(today) : applied ?? monthRange(today);
  const query = useQuery(signal => listStaffAdjustments(api, { membershipId, kind: 'penalty', ...range }, signal),
    [api, membershipId, range.from, range.to, reloadKey]);
  const errors = validateCustomDateRangeForm({ from, to });
  const canApply = errors.from.valid && errors.to.valid;
  const label = (key: Filter) => key === 'custom' && applied ? `${applied.from.slice(5)} – ${applied.to.slice(5)}` : t(`employee.points.filter.${key}`);
  const penalties = query.data?.items ?? [];

  return (
    <>
      <View style={styles.filterRow}>
        {(['current', 'last', 'custom'] as Filter[]).map(key => (
          <AccessibleChip key={key} selected={filter === key}
            onPress={() => { if (key === 'custom') { setFrom(applied?.from ?? ''); setTo(applied?.to ?? ''); setDialog(true); } else setFilter(key); }}>
            {label(key)}
          </AccessibleChip>
        ))}
      </View>
      <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
        {penalties.length > 0 && query.data && (
          <View style={styles.summaryRow}>
            <Text variant="bodySmall" style={styles.itemDate}>{t('employee.points.penaltyCount', { count: query.data.totals.penaltyCount })}</Text>
            <Text variant="titleSmall" style={styles.penaltyValue}>{formatMoney(t, -query.data.totals.penaltyAmount)}</Text>
          </View>
        )}
        {query.data && penalties.length === 0 && <Text style={styles.emptyHint}>{t('employee.points.noPenalties')}</Text>}
        {penalties.map(penalty => (
          <View key={penalty.id} style={styles.item}>
            <View style={styles.penaltyLeft}>
              <Text variant="titleSmall" style={styles.penaltyValue}>{formatMoney(t, -(penalty.amount ?? 0))}</Text>
              <Text variant="bodySmall" style={styles.itemDate}>{formatDay(penalty.date, i18n.language, { day: 'numeric', month: 'short' })}</Text>
            </View>
            <View style={styles.flex}>
              <Text variant="bodySmall" style={styles.itemText}>{penalty.comment}</Text>
              <Text variant="bodySmall" style={styles.itemDate}>{penalty.createdBy}</Text>
            </View>
          </View>
        ))}
      </QueryBoundary>

      <Portal>
        <Dialog visible={dialog} onDismiss={() => setDialog(false)}>
          <Dialog.Title>{t('employee.points.choosePeriod')}</Dialog.Title>
          <Dialog.Content>
            <FormTextInput label={t('employee.points.fromDate')} value={from} onChangeText={setFrom} keyboardType="numbers-and-punctuation"
              placeholder="2026-04-01" style={styles.input} errorText={from ? validationResultToMessage(errors.from) : undefined} />
            <FormTextInput label={t('employee.points.toDate')} value={to} onChangeText={setTo} keyboardType="numbers-and-punctuation"
              placeholder="2026-04-30" errorText={to ? validationResultToMessage(errors.to) : undefined} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setDialog(false)}>{t('common.cancel')}</AppButton>
            <AppButton variant="text" disabled={!canApply}
              onPress={() => { setApplied({ from: from.trim(), to: to.trim() }); setFilter('custom'); setDialog(false); }}>
              {t('employee.points.apply')}
            </AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  progressCard: { backgroundColor: '#EEF3FF', borderRadius: 16, padding: 16, marginBottom: 20 },
  progressCardReached: { backgroundColor: '#E8F5E9' },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  progressTitle: { color: '#1565C0', fontWeight: '700', letterSpacing: 0, fontSize: 11 },
  reached: { color: '#2E7D32' },
  progressPeriod: { color: '#5F6E8A', marginTop: 2 },
  progressPoints: { color: '#1565C0', fontWeight: '700' },
  progressBar: { height: 10, borderRadius: 6, backgroundColor: '#C5D3F0' },
  progressHint: { color: '#5F6E8A', marginTop: 8 },
  item: {
    flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#FFFFFF', borderRadius: 12, padding: 12, marginBottom: 8, gap: 10,
    elevation: 1, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 3,
  },
  pointsValue: { color: '#2E7D32', fontWeight: '700', minWidth: 36 },
  penaltyValue: { color: '#C62828', fontWeight: '700' },
  penaltyLeft: { minWidth: 72 },
  itemText: { color: '#1A1A1A' },
  itemDate: { color: '#9E9E9E' },
  autoTag: { backgroundColor: '#E3F2FD', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },
  autoTagText: { fontSize: 10, color: '#1565C0', fontWeight: '600' },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 12 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingHorizontal: 4 },
  emptyHint: { color: '#9E9E9E', textAlign: 'center', paddingVertical: 16 },
  input: { marginBottom: 10 },
});
