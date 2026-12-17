import React, { useState } from 'react';
import { View, StyleSheet, Share, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, Divider, Dialog, Portal, Snackbar } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AccessibleActionRow, AccessibleChip, AppButton } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { Screen, ScreenCard, ScreenHeader, ScreenScrollView } from '../../ui';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import {
  closePayPeriod, ClosureReason, closureReasons, exportPayrollCsv, isPeriodClosed, listPayPeriods, listPayrollRecords, PayPeriod, PeriodStatus,
} from '../../api/payroll';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay, localDay } from '../../utils/dates';
import { formatMoney } from '../../utils/money';

type Props = { navigation: any };

const PERIOD_BADGE: Record<PeriodStatus, 'warning' | 'success'> = { open: 'warning', closed: 'success', paid: 'success' };

/**
 * The owner's payroll for a pay period: records with missing-IBAN and flag
 * warnings, period closure (refused with the server's reasons) and the CSV
 * export for the bank. The app never initiates a bank payout itself: the
 * exported file is uploaded to the bank.
 */
export const PayrollScreen: React.FC<Props> = ({ navigation }) => {
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const periods = useQuery(signal => listPayPeriods(api, signal), [api]);
  const [periodId, setPeriodId] = useState<string | undefined>(undefined);
  const records = useQuery(signal => listPayrollRecords(api, periodId ? { periodId } : {}, signal), [api, periodId]);
  const close = useAction();
  const exporting = useAction();
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [snack, setSnack] = useState('');

  const data = records.data;
  const period = data?.period ?? null;
  const summary = data?.summary;
  const today = localDay();
  const closable = !!period && period.status === 'open' && period.startDate <= today;
  const fmt = (day: string, year = false) => formatDay(day, i18n.language, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
  const periodLabel = (p: PayPeriod) => `${fmt(p.startDate)} – ${fmt(p.endDate, true)}`;
  const shownPeriods = (periods.data ?? []).filter(p => p.startDate <= today).sort((a, b) => b.startDate.localeCompare(a.startDate)).slice(0, 6);

  const handleClose = async () => {
    if (!period) return;
    const result = await close.run(() => closePayPeriod(api, period.id, randomId()));
    if (!result) {
      setConfirmVisible(false);
      return;
    }
    setConfirmVisible(false);
    setSnack(t('owner.payroll.closedSnack', { amount: result.summary.net.toFixed(2) }));
    records.reload('refresh'); periods.reload('refresh');
  };
  const failureReasons = closureReasons(close.error);

  // The bank file exists only for a closed period; the server refuses an open one (409 period_not_closed).
  const handleExport = async () => {
    if (!period || !isPeriodClosed(period)) return;
    const csv = await exporting.run(() => exportPayrollCsv(api, period.id));
    if (csv === undefined) return;
    try {
      await Share.share({ title: `payroll-${period.startDate}-${period.endDate}.csv`, message: csv });
    } catch {
      setSnack(t('owner.payroll.shareFailed'));
    }
  };

  return (
    <Screen style={styles.container}>
      <ScreenHeader title={t('owner.payroll.title')} titleStyle={styles.title} style={styles.header}
        right={period ? (
          <StatusBadge label={t(`owner.payroll.status.${period.status}`)} variant={PERIOD_BADGE[period.status]} />
        ) : undefined} />

      {shownPeriods.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.periodScroller} contentContainerStyle={styles.periodRow}>
          {shownPeriods.map(p => (
            <AccessibleChip key={p.id} selected={(periodId ?? period?.id) === p.id} onPress={() => setPeriodId(p.id)}>{periodLabel(p)}</AccessibleChip>
          ))}
        </ScrollView>
      )}

      <ScreenScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={records.refreshing} onRefresh={() => { records.reload('refresh'); periods.reload('refresh'); }} />}>
        <QueryBoundary loading={records.loading} error={records.error} onRetry={() => records.reload()} hasData={!!data}>
          {data && summary && <>
            <ScreenCard style={styles.periodCard}>
              <Text variant="labelSmall" style={styles.sectionLabel}>{t('owner.payroll.period')}</Text>
              <Text variant="titleMedium" style={styles.bold}>{period ? periodLabel(period) : `${fmt(data.from)} – ${fmt(data.to, true)}`}</Text>
              {period && isPeriodClosed(period) && period.closedAutomatically ? (
                <Text variant="bodySmall" style={styles.muted}>{t('owner.payroll.closedAutomatically')}</Text>
              ) : period && isPeriodClosed(period) && period.closedBy ? (
                <Text variant="bodySmall" style={styles.muted}>{t('owner.payroll.closedBy', { name: period.closedBy })}</Text>
              ) : period?.daysLeft ? (
                <Text variant="bodySmall" style={styles.muted}>{t('owner.payroll.daysLeft', { count: period.daysLeft })}</Text>
              ) : null}
            </ScreenCard>

            {summary.missingIbanCount > 0 && (
              <ScreenCard style={[styles.warnCard, styles.warnBg]} contentStyle={styles.warnContent}>
                <MaterialCommunityIcons name="alert" size={24} color="#E65100" />
                <Text variant="bodySmall" style={styles.warnText}>{t('owner.payroll.missingIbanCount', { count: summary.missingIbanCount })}</Text>
              </ScreenCard>
            )}
            {(summary.flaggedCount > 0 || summary.pendingCount > 0) && period?.status === 'open' && (
              <ScreenCard style={[styles.warnCard, styles.infoBg]} contentStyle={styles.warnContent}>
                <MaterialCommunityIcons name="clipboard-alert" size={24} color="#1565C0" />
                <Text variant="bodySmall" style={styles.infoText}>
                  {t('owner.payroll.attention', { flagged: summary.flaggedCount, pending: summary.pendingCount })}
                </Text>
              </ScreenCard>
            )}

            {data.items.length === 0 && <Text variant="bodyMedium" style={styles.empty}>{t('owner.payroll.empty')}</Text>}
            {data.items.map(entry => (
              <AccessibleActionRow key={entry.membershipId}
                accessibilityLabel={`${entry.employeeName}, ${formatMoney(t, entry.netPay)}${entry.hasIban ? '' : `, ${t('owner.payroll.noIban')}`}`}
                accessibilityHint={t('accessibility.hints.openPayrollDetails')}
                onPress={() => navigation.navigate('EmployeePayrollDetail', { employeeId: entry.membershipId, periodId: period?.id })}>
                <Card style={[styles.entryCard, !entry.hasIban && styles.entryCardMissing]} mode="elevated" elevation={1}>
                  <Card.Content>
                    <View style={styles.entryHeader}>
                      <View style={styles.avatar}><Text style={styles.avatarText}>{entry.initials || entry.employeeName.charAt(0)}</Text></View>
                      <View style={styles.entryInfo}>
                        <Text variant="titleSmall" style={styles.bold}>{entry.employeeName}</Text>
                        <Text variant="bodySmall" style={styles.muted}>
                          {entry.payType === 'fixed'
                            ? t('owner.payroll.hoursSalary', { hours: entry.hoursWorked, salary: (entry.monthlySalary ?? 0).toFixed(2) })
                            : t('owner.payroll.hoursRate', { hours: entry.hoursWorked, rate: entry.hourlyRate.toFixed(2) })}
                        </Text>
                        {entry.status === 'paid' && <StatusBadge label={t('owner.payroll.recordStatus.paid')} variant="success" />}
                        {entry.status !== 'approved' && entry.status !== 'paid' && (
                          <Text variant="bodySmall" style={entry.status === 'flagged' ? styles.flagText : styles.muted}>
                            {t(`owner.payroll.recordStatus.${entry.status}`)}
                            {entry.flags.length ? ` · ${entry.flags.map(flag => t(`owner.payroll.flag.${flag}`)).join(', ')}` : ''}
                          </Text>
                        )}
                      </View>
                      <View style={styles.amountBox}>
                        <Text variant="titleMedium" style={styles.netValue}>{formatMoney(t, entry.netPay)}</Text>
                        {!entry.hasIban ? <StatusBadge label={t('owner.payroll.noIban')} variant="error" />
                          : <Text variant="bodySmall" style={styles.mutedLight}>{t('owner.payroll.grossAmount', { amount: entry.grossPay.toFixed(2) })}</Text>}
                      </View>
                    </View>
                  </Card.Content>
                </Card>
              </AccessibleActionRow>
            ))}

            <ScreenCard style={styles.totalCard}>
              <View style={styles.totalRow}>
                <Text variant="titleMedium" style={styles.muted}>{t('owner.payroll.totalGross')}</Text>
                <Text variant="titleMedium" style={styles.bold}>{formatMoney(t, summary.gross)}</Text>
              </View>
              {summary.advances !== 0 && (
                <View style={styles.totalRow}>
                  <Text variant="bodyMedium" style={styles.muted}>{t('owner.payroll.advances')}</Text>
                  <Text variant="bodyMedium">{formatMoney(t, -summary.advances)}</Text>
                </View>
              )}
              {summary.adjustments !== 0 && (
                <View style={styles.totalRow}>
                  <Text variant="bodyMedium" style={styles.muted}>{t('owner.payroll.adjustments')}</Text>
                  <Text variant="bodyMedium">{formatMoney(t, summary.adjustments, { signed: true })}</Text>
                </View>
              )}
              {summary.tips !== 0 && (
                <View style={styles.totalRow}>
                  <Text variant="bodyMedium" style={styles.muted}>{t('owner.payroll.tips')}</Text>
                  <Text variant="bodyMedium">{formatMoney(t, summary.tips, { signed: true })}</Text>
                </View>
              )}
              <Divider style={styles.divider} />
              <View style={styles.totalRow}>
                <Text variant="headlineSmall" style={styles.bold}>{t('owner.payroll.netPayable')}</Text>
                <Text variant="headlineSmall" style={styles.netValue}>{formatMoney(t, summary.net)}</Text>
              </View>
            </ScreenCard>

            {failureReasons && !confirmVisible && <ClosureReasons reasons={failureReasons} />}
            {!failureReasons && !confirmVisible ? <ApiErrorNotice error={close.error} style={styles.notice} /> : null}
            <ApiErrorNotice error={exporting.error} style={styles.notice} />

            <View style={styles.actions}>
              {period?.status === 'open' && (
                <AppButton icon="lock-check" disabled={!closable} onPress={() => { close.clearError(); setConfirmVisible(true); }}>
                  {t('owner.payroll.closePeriod')}
                </AppButton>
              )}
              {period && isPeriodClosed(period) && (
                <AppButton variant="secondary" icon="export" onPress={handleExport} loading={exporting.busy}>{t('owner.payroll.exportCsv')}</AppButton>
              )}
              <Text variant="bodySmall" style={styles.bankNote}>{t('owner.payroll.bankPayoutNote')}</Text>
            </View>
          </>}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScreenScrollView>

      <Portal>
        <Dialog visible={confirmVisible} onDismiss={close.busy ? undefined : () => setConfirmVisible(false)}>
          <Dialog.Title>{t('owner.payroll.confirmCloseTitle')}</Dialog.Title>
          <Dialog.Content>
            <View style={styles.confirmContent}>
              <Text variant="displaySmall" style={styles.confirmAmount}>{formatMoney(t, summary?.net ?? 0)}</Text>
              <Text variant="bodyMedium" style={styles.confirmText}>{t('owner.payroll.payableEmployeesCount', { count: summary?.employees ?? 0 })}</Text>
              <View style={styles.bankBox}>
                <MaterialCommunityIcons name="bank-transfer" size={32} color="#1565C0" />
                <Text variant="bodySmall" style={styles.confirmText}>{t('owner.payroll.confirmCloseBody')}</Text>
              </View>
            </View>
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setConfirmVisible(false)} disabled={close.busy}>{t('common.cancel')}</AppButton>
            <AppButton onPress={handleClose} loading={close.busy}>{t('owner.payroll.closePeriod')}</AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </Screen>
  );
};

/** Why the server refused to close the period, one line per blocker. */
export function ClosureReasons({ reasons }: { reasons: ClosureReason[] }) {
  const { t } = useTranslation();
  return (
    <View style={styles.reasons} accessibilityRole="alert">
      <Text variant="titleSmall" style={styles.reasonTitle}>{t('owner.payroll.notClosable')}</Text>
      {reasons.map(reason => (
        <View key={reason.code} style={styles.reasonRow}>
          <MaterialCommunityIcons name="close-circle" size={16} color={colors.destructive} />
          <Text variant="bodySmall" style={styles.reasonText}>
            {t(`owner.payroll.closureReason.${['flagged_records', 'pending_timesheets', 'missing_iban'].includes(reason.code) ? reason.code : 'other'}`, { count: reason.count })}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  bold: { fontWeight: '700' },
  muted: { color: colors.textSecondary },
  mutedLight: { color: '#9E9E9E' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  title: { ...typography.screenTitle, flex: 1 },
  periodScroller: { flexGrow: 0 },
  periodRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  periodCard: { marginHorizontal: 16, marginBottom: 4, borderRadius: radii.md, backgroundColor: colors.background, elevation: 0 },
  sectionLabel: { ...typography.sectionLabel, fontSize: 10, marginBottom: 2 },
  scroll: { paddingBottom: 16 },
  notice: { marginHorizontal: 16, marginVertical: 6 },
  warnCard: { marginHorizontal: spacing.lg, marginVertical: 6, borderRadius: radii.md },
  warnBg: { backgroundColor: '#FFF3E0' },
  infoBg: { backgroundColor: colors.surfaceInfo },
  warnContent: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  warnText: { color: '#E65100', flex: 1 },
  infoText: { color: '#1565C0', flex: 1 },
  empty: { color: colors.textSecondary, textAlign: 'center', paddingVertical: 32 },
  entryCard: { marginHorizontal: spacing.lg, marginVertical: 4, borderRadius: radii.lg, backgroundColor: colors.surface },
  entryCardMissing: { borderWidth: 1, borderColor: '#FFCDD2' },
  entryHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.onPrimary, fontWeight: '700', fontSize: 14 },
  entryInfo: { flex: 1 },
  flagText: { color: '#E65100' },
  amountBox: { alignItems: 'flex-end' },
  netValue: { fontWeight: '700', color: '#1565C0' },
  totalCard: { marginHorizontal: spacing.lg, marginVertical: spacing.sm, borderRadius: radii.lg, backgroundColor: colors.surface, elevation: 2 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 2 },
  divider: { marginVertical: 8 },
  actions: { paddingHorizontal: 16, gap: 10 },
  bankNote: { color: colors.textSecondary, textAlign: 'center' },
  reasons: { marginHorizontal: 16, marginVertical: 6, padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surfaceError, gap: 6 },
  reasonTitle: { color: colors.destructive, fontWeight: '700' },
  reasonRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  reasonText: { color: colors.destructive, flex: 1 },
  confirmContent: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  confirmAmount: { fontWeight: '700', color: '#1565C0', textAlign: 'center' },
  confirmText: { color: '#5F5F5F', textAlign: 'center', flexShrink: 1 },
  bankBox: { alignItems: 'center', backgroundColor: colors.surfaceInfo, borderRadius: radii.md, padding: spacing.lg, width: '100%', gap: spacing.sm },
  spacer: { height: 32 },
});
