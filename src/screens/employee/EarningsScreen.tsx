import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, Divider, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AccessibleActionRow, AccessibleChip, AppButton } from '../../components/accessibility/AccessibleControls';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { QueryBoundary } from '../../components/ApiFeedback';
import { EmptyState } from '../../ui';
import { useQuery } from '../../api/hooks';
import { LINE_CATEGORIES, LineCategory, listPayPeriods, myEarnings, PayrollRange, PeriodStatus } from '../../api/payroll';
import { LaborAlertsCard } from '../../components/LaborAlertsCard';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay } from '../../utils/dates';
import { formatMoney } from '../../utils/money';
import { validateCustomDateRangeForm, validationResultToMessage } from '../../utils/validation';

type Props = { navigation: any; route?: { params?: { day?: string } } };
/** `linked`: the period containing the day a notification pointed at. */
type PeriodKey = 'current' | 'previous' | 'custom' | 'linked';

const PERIOD_BADGE: Record<PeriodStatus, { key: string; variant: 'info' | 'success' }> = {
  open: { key: 'employee.earnings.open', variant: 'info' },
  closed: { key: 'employee.earnings.closed', variant: 'success' },
  paid: { key: 'employee.earnings.paid', variant: 'success' },
};

const categoryIcon: Record<LineCategory, { icon: string; color: string }> = {
  base_pay: { icon: 'briefcase', color: '#1565C0' },
  bonus: { icon: 'gift', color: '#2E7D32' },
  penalty: { icon: 'alert', color: '#E65100' },
  advance: { icon: 'credit-card', color: '#5F5F5F' },
  tip: { icon: 'hand-coin', color: '#2E7D32' },
  adjustment: { icon: 'tune-variant', color: '#5F5F5F' },
};

/** The employee's pay for a pay period or date range: net, accrued, projected and categorized line items. */
export const EarningsScreen: React.FC<Props> = ({ route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const linkedDay = route?.params?.day;
  const [period, setPeriod] = useState<PeriodKey>(linkedDay ? 'linked' : 'current');
  // A later notification tap updates the parameter of the already mounted tab.
  useEffect(() => { if (linkedDay) setPeriod('linked'); }, [linkedDay]);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [applied, setApplied] = useState<{ from: string; to: string } | null>(null);
  const [expanded, setExpanded] = useState<LineCategory | null>(null);

  const periods = useQuery(signal => listPayPeriods(api, signal), [api]);
  const current = periods.data?.find(p => p.isCurrent);
  const previous = periods.data?.filter(p => current && p.endDate < current.startDate)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const linked = linkedDay ? periods.data?.find(p => p.startDate <= linkedDay && linkedDay <= p.endDate) : undefined;
  const range: PayrollRange | null = period === 'current' ? {}
    : period === 'previous' ? (previous ? { periodId: previous.id } : null)
      : period === 'linked' ? (linked ? { periodId: linked.id } : null)
        : applied;
  const rangeKey = JSON.stringify(range);
  // `rangeKey` captures `range` (a new object every render).
  const earnings = useQuery(async signal => (range ? myEarnings(api, range, signal) : null), [api, rangeKey]);

  const customErrors = validateCustomDateRangeForm({ from: customFrom, to: customTo });
  const canApply = customErrors.from.valid && customErrors.to.valid;
  const data = earnings.data;
  const own = data?.record ?? null;
  const periodStatus: PeriodStatus = data?.period?.status ?? 'open';
  const open = periodStatus === 'open';
  const fmtDay = (value: string) => formatDay(value, i18n.language, { day: 'numeric', month: 'short' });
  const badge = own?.status === 'paid' || own?.paidAt ? PERIOD_BADGE.paid : PERIOD_BADGE[periodStatus];
  const chips: PeriodKey[] = linkedDay ? ['current', 'previous', 'linked', 'custom'] : ['current', 'previous', 'custom'];
  const chipLabel = (key: PeriodKey) => key === 'linked'
    ? (linked ? t('employee.earnings.range', { from: fmtDay(linked.startDate), to: fmtDay(linked.endDate) }) : fmtDay(linkedDay!))
    : t(`employee.earnings.periodKind.${key}`);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.earnings.title')}</Text>
        {data && <StatusBadge label={t(badge.key)} variant={badge.variant} />}
      </View>

      <View style={styles.periodRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periodScroll}>
          {chips.map(key => (
            <AccessibleChip key={key} selected={period === key} onPress={() => setPeriod(key)}
              style={[styles.periodChip, period === key && styles.periodChipActive]}
              textStyle={period === key ? styles.selectedChipText : undefined}>
              {chipLabel(key)}
            </AccessibleChip>
          ))}
        </ScrollView>
      </View>

      {period === 'custom' && (
        <View style={styles.customDateRow}>
          <FormTextInput label={t('employee.earnings.from')} value={customFrom} onChangeText={setCustomFrom} dense style={styles.customDateInput}
            placeholder="2026-05-01" errorText={customFrom ? validationResultToMessage(customErrors.from) : undefined} />
          <FormTextInput label={t('employee.earnings.to')} value={customTo} onChangeText={setCustomTo} dense style={styles.customDateInput}
            placeholder="2026-05-31" errorText={customTo ? validationResultToMessage(customErrors.to) : undefined} />
          <AppButton compact disabled={!canApply} onPress={() => setApplied({ from: customFrom.trim(), to: customTo.trim() })}>
            {t('employee.points.apply')}
          </AppButton>
        </View>
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={earnings.refreshing} onRefresh={() => earnings.reload('refresh')} />}>
        {!range && period === 'linked' && !periods.data ? (
          <QueryBoundary loading={periods.loading} error={periods.error} onRetry={() => periods.reload()} hasData={false}>{null}</QueryBoundary>
        ) : !range ? (
          <EmptyState icon="calendar-range" iconColor="#BDBDBD" style={styles.empty}
            title={period === 'custom' ? t('employee.earnings.chooseRange')
              : period === 'linked' ? t('employee.earnings.periodNotFound') : t('employee.earnings.noPreviousPeriod')} />
        ) : (
          <QueryBoundary loading={earnings.loading} error={earnings.error} onRetry={() => earnings.reload()} hasData={!!data}>
            {data && (
              <Text variant="bodySmall" style={styles.rangeText}>
                {t('employee.earnings.range', { from: fmtDay(data.from), to: fmtDay(data.to) })}
              </Text>
            )}
            {data && !own && (
              <EmptyState icon="cash-remove" iconColor="#BDBDBD" style={styles.empty} title={t('employee.earnings.noRecord')} />
            )}
            {own && (
              <>
                <Card style={[styles.summaryCard, own.netPay < 0 ? styles.summaryNegative : styles.summaryPositive]}>
                  <Card.Content>
                    <Text variant="labelLarge" style={styles.summaryLabel}>{t('employee.earnings.netPay').toUpperCase()}</Text>
                    <Text variant="displaySmall" style={styles.netAmount}>{formatMoney(t, own.netPay)}</Text>
                    {open && (
                      <Text variant="bodySmall" style={styles.projectedText}>
                        {t('employee.earnings.projectedPeriodEnd', { amount: formatMoney(t, own.projected) })}
                      </Text>
                    )}
                    <View style={styles.summaryRow}>
                      <SummaryItem value={formatMoney(t, own.accrued)} label={t('employee.earnings.accrued')} />
                      <View style={styles.summaryDivider} />
                      <SummaryItem value={t('common.durationHoursDecimal', { count: own.hoursWorked })} label={t('employee.earnings.hoursWorked')} />
                      <View style={styles.summaryDivider} />
                      {own.payType === 'fixed'
                        ? <SummaryItem value={formatMoney(t, own.monthlySalary ?? 0)} label={t('employee.earnings.monthlySalary')} />
                        : <SummaryItem value={formatMoney(t, own.hourlyRate)} label={t('employee.earnings.ratePerHour')} />}
                    </View>
                    {own.payType === 'fixed' && (
                      <Text variant="bodySmall" style={styles.pendingText}>
                        {t('employee.earnings.salaryForRange', { amount: formatMoney(t, own.salaryAmount) })}
                      </Text>
                    )}
                    {own.overtimeHours > 0 && (
                      <Text variant="bodySmall" style={styles.pendingText}>
                        {t('employee.earnings.overtime', { hours: own.overtimeHours })}
                      </Text>
                    )}
                    {own.paidAt && (
                      <Text variant="bodySmall" style={styles.pendingText} accessibilityRole="text">
                        {t('employee.earnings.paidOn', { date: fmtDay(own.paidAt.slice(0, 10)) })}
                      </Text>
                    )}
                    {own.pendingTimesheets > 0 && (
                      <Text variant="bodySmall" style={styles.pendingText}>
                        {t('employee.earnings.pendingTimesheets', { count: own.pendingTimesheets })}
                      </Text>
                    )}
                  </Card.Content>
                </Card>

                <Card style={styles.breakdownCard} mode="elevated" elevation={1}>
                  <Card.Content>
                    <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.earnings.breakdown').toUpperCase()}</Text>
                    {LINE_CATEGORIES.map((key, index) => {
                      const category = own.categories.find(c => c.category === key) ?? { total: 0, count: 0 };
                      const entries = own.lineItems.filter(item => item.category === key);
                      const isExpanded = expanded === key;
                      return (
                        <View key={key}>
                          <AccessibleActionRow
                            accessibilityLabel={`${t(`employee.earnings.lineCategory.${key}`)}, ${formatMoney(t, category.total, { signed: true })}`}
                            accessibilityState={{ expanded: isExpanded, disabled: entries.length === 0 }}
                            disabled={entries.length === 0}
                            onPress={() => setExpanded(prev => (prev === key ? null : key))}>
                            <View style={styles.categoryRow}>
                              <MaterialCommunityIcons name={categoryIcon[key].icon} size={20} color={categoryIcon[key].color} style={styles.categoryIcon} />
                              <Text variant="bodyMedium" style={styles.categoryLabel}>{t(`employee.earnings.lineCategory.${key}`)}</Text>
                              <Text variant="titleSmall" style={[styles.categoryTotal, category.total > 0 && styles.positive, category.total < 0 && styles.negative]}>
                                {formatMoney(t, category.total, { signed: true })}
                              </Text>
                              {entries.length > 0 && <Text style={styles.expandIcon}>{isExpanded ? '▲' : '▼'}</Text>}
                            </View>
                          </AccessibleActionRow>
                          {isExpanded && (
                            <View style={styles.entriesContainer}>
                              {entries.map(entry => (
                                <View key={`${entry.category}-${entry.id}`} style={styles.entryRow}>
                                  <Text variant="bodySmall" style={styles.entryDate}>{fmtDay(entry.date)}</Text>
                                  <Text variant="bodySmall" style={styles.entryName} numberOfLines={2}>{entry.description || '—'}</Text>
                                  <Text variant="bodySmall" style={[styles.entryAmount, entry.amount > 0 && styles.positive, entry.amount < 0 && styles.negative]}>
                                    {formatMoney(t, entry.amount, { signed: true })}
                                  </Text>
                                </View>
                              ))}
                            </View>
                          )}
                          {index < LINE_CATEGORIES.length - 1 && <Divider style={styles.innerDivider} />}
                        </View>
                      );
                    })}
                    <Divider style={styles.totalDivider} />
                    <View style={styles.totalRow}>
                      <Text variant="titleMedium" style={styles.totalTitle}>{t('employee.earnings.total')}</Text>
                      <Text variant="titleMedium" style={[styles.totalTitle, own.netPay < 0 ? styles.negative : styles.netPositive]}>{formatMoney(t, own.netPay)}</Text>
                    </View>
                  </Card.Content>
                </Card>
                <LaborAlertsCard alerts={own.laborAlerts} />
                <Text variant="bodySmall" style={styles.rangeText}>{t('payoutTerms.summary')}</Text>
              </>
            )}
          </QueryBoundary>
        )}
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
};

const SummaryItem: React.FC<{ value: string; label: string }> = ({ value, label }) => (
  <View style={styles.summaryItem}>
    <Text style={styles.summaryValue}>{value}</Text>
    <Text style={styles.summaryItemLabel}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  title: { fontWeight: '700', color: '#1A1A1A', flex: 1, marginRight: 8 },
  periodRow: { paddingBottom: 12 },
  periodScroll: { paddingHorizontal: 16, gap: 8 },
  periodChip: { backgroundColor: '#F5F5F5' },
  periodChipActive: { backgroundColor: '#1565C0' },
  selectedChipText: { color: '#FFFFFF' },
  customDateRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16, gap: 8, marginBottom: 8 },
  customDateInput: { flex: 1, backgroundColor: '#FFFFFF' },
  scroll: { paddingBottom: 16 },
  empty: { paddingVertical: 48 },
  rangeText: { color: '#5F5F5F', marginHorizontal: 20, marginBottom: 4 },
  summaryCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 20, elevation: 4 },
  summaryPositive: { backgroundColor: '#1565C0' },
  summaryNegative: { backgroundColor: '#C62828' },
  summaryLabel: { color: 'rgba(255,255,255,0.7)', letterSpacing: 0, fontSize: 11, marginBottom: 4 },
  netAmount: { fontWeight: '700', color: '#FFFFFF', marginBottom: 4 },
  projectedText: { color: 'rgba(255,255,255,0.8)', marginBottom: 16 },
  pendingText: { color: 'rgba(255,255,255,0.85)', marginTop: 12 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryValue: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  summaryItemLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 2 },
  summaryDivider: { width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.3)' },
  breakdownCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 12 },
  categoryRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 10, minHeight: 44 },
  categoryIcon: { width: 28 },
  categoryLabel: { flex: 1, color: '#1A1A1A', fontWeight: '500' },
  categoryTotal: { fontWeight: '700', color: '#1A1A1A' },
  expandIcon: { fontSize: 11, color: '#9E9E9E' },
  positive: { color: '#2E7D32' },
  negative: { color: '#C62828' },
  entriesContainer: { backgroundColor: '#F9F9F9', borderRadius: 10, padding: 10, marginBottom: 8 },
  entryRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, gap: 6 },
  entryDate: { width: 56, color: '#5F5F5F', fontSize: 12 },
  entryName: { flex: 1, color: '#1A1A1A', fontSize: 12 },
  entryAmount: { width: 80, textAlign: 'right', fontWeight: '600', fontSize: 12, color: '#1A1A1A' },
  innerDivider: { opacity: 0.3 },
  totalDivider: { marginVertical: 12 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  totalTitle: { fontWeight: '700' },
  netPositive: { color: '#1565C0' },
  bottomSpacer: { height: 32 },
});
