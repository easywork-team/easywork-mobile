import React, { useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, Divider, Dialog, Portal, Snackbar, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { DetailRecoveryState } from '../../components/DetailRecoveryState';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { isApiError } from '../../api/client';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { createAdvance, getPayrollDetail } from '../../api/payroll';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay } from '../../utils/dates';
import { formatMoney } from '../../utils/money';
import { LaborAlertsCard } from '../../components/LaborAlertsCard';
import { parseValidMoney, validateMoney, validateNotes, validationResultToMessage } from '../../utils/validation';

type Props = {
  navigation: any;
  route: { params?: { employeeId?: string; periodId?: string } };
};

/** One staff member's payroll for a period: breakdown, approved shifts, advances, adjustments, tips and IBAN. */
export const EmployeePayrollDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const employeeId = route.params?.employeeId ?? '';
  const periodId = route.params?.periodId;
  const query = useQuery(signal => getPayrollDetail(api, employeeId, periodId ? { periodId } : {}, signal), [api, employeeId, periodId]);
  const advance = useAction();
  const key = useRef<string | null>(null);
  const [dialog, setDialog] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [snack, setSnack] = useState('');

  if (!employeeId || isApiError(query.error, 404) || isApiError(query.error, 403)) {
    return <DetailRecoveryState kind={isApiError(query.error, 403) ? 'unauthorized' : 'notFound'} role="owner" navigation={navigation} />;
  }

  const entry = query.data;
  const open = !entry?.period || entry.period.status === 'open';
  const amountCheck = validateMoney(amount, { required: true });
  const reasonCheck = validateNotes(reason, { required: true, maxLength: 500 });
  const fmt = (day: string) => formatDay(day, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });

  const recordAdvance = async () => {
    const value = parseValidMoney(amount);
    if (!amountCheck.valid || !reasonCheck.valid || value === undefined) return;
    key.current ??= randomId();
    const created = await advance.run(() => createAdvance(api, { membershipId: employeeId, amount: value, reason: reason.trim() }, key.current!));
    if (!created) return;
    key.current = null;
    setDialog(false); setAmount(''); setReason('');
    setSnack(created.status === 'approved' ? t('owner.payroll.advanceRecorded', { amount: value.toFixed(2) }) : t('owner.payroll.advanceRequested'));
    query.reload('refresh');
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom', 'left', 'right']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!entry}>
          {entry && <>
            <View style={styles.empHeader}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{entry.initials || entry.employeeName.charAt(0)}</Text></View>
              <View style={styles.flex}>
                <Text variant="titleLarge" style={styles.bold}>{entry.employeeName}</Text>
                <Text variant="bodySmall" style={styles.muted}>{[entry.position, entry.locationName].filter(Boolean).join(' · ')}</Text>
                <Text variant="bodySmall" style={styles.muted}>{formatDay(entry.from, i18n.language, { day: 'numeric', month: 'short' })} – {formatDay(entry.to, i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
              </View>
            </View>

            <Card style={[styles.netCard, styles.netBg]}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.whiteLabel}>{t('owner.payroll.netPayable')}</Text>
                <Text variant="displaySmall" style={styles.netValue}>{formatMoney(t, entry.netPay)}</Text>
                {entry.pendingTimesheets > 0 && (
                  <Text variant="bodySmall" style={styles.whiteLabel}>{t('employee.earnings.pendingTimesheets', { count: entry.pendingTimesheets })}</Text>
                )}
                {entry.paidAt && (
                  <Text variant="bodySmall" style={styles.whiteLabel}>
                    {t('employee.earnings.paidOn', { date: formatDay(entry.paidAt.slice(0, 10), i18n.language, { day: 'numeric', month: 'short' }) })}
                  </Text>
                )}
              </Card.Content>
            </Card>
            <LaborAlertsCard alerts={entry.laborAlerts} />

            <Card style={styles.card} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('owner.payroll.breakdown')}</Text>
                {entry.payType === 'fixed'
                  ? <BreakdownRow label={t('owner.payroll.salaryRow', { salary: (entry.monthlySalary ?? 0).toFixed(2) })} value={entry.grossPay} currency={t('common.currency')} />
                  : <BreakdownRow label={t('owner.payroll.hoursRate', { hours: entry.hoursWorked, rate: entry.hourlyRate.toFixed(2) })} value={entry.grossPay} currency={t('common.currency')} />}
                {entry.overtimeHours > 0 && (
                  <Text variant="bodySmall" style={styles.muted}>{t('employee.earnings.overtime', { hours: entry.overtimeHours })}</Text>
                )}
                {entry.bonuses !== 0 && <BreakdownRow label={t('owner.payroll.bonuses')} value={entry.bonuses} currency={t('common.currency')} />}
                {entry.penalties + entry.fines !== 0 && <BreakdownRow label={t('owner.payroll.penalties')} value={-(entry.penalties + entry.fines)} currency={t('common.currency')} />}
                {entry.deductions !== 0 && <BreakdownRow label={t('employee.earnings.lineCategory.adjustment')} value={-entry.deductions} currency={t('common.currency')} />}
                {entry.advances !== 0 && <BreakdownRow label={t('owner.payroll.advances')} value={-entry.advances} currency={t('common.currency')} />}
                {entry.tips !== 0 && <BreakdownRow label={t('owner.payroll.tips')} value={entry.tips} currency={t('common.currency')} />}
                <Divider style={styles.divider} />
                <View style={styles.totalRow}>
                  <Text variant="titleMedium" style={styles.bold}>{t('employee.earnings.total')}</Text>
                  <Text variant="titleMedium" style={styles.netTotal}>{formatMoney(t, entry.netPay)}</Text>
                </View>
              </Card.Content>
            </Card>

            {entry.shifts.length > 0 && (
              <Card style={styles.card} mode="elevated" elevation={1}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.sectionLabel}>{t('owner.payroll.approvedShifts', { count: entry.shifts.length })}</Text>
                  {entry.shifts.map(shift => (
                    <View key={shift.shiftId}>
                      <View style={styles.shiftRow}>
                        <View style={styles.flex}>
                          <Text variant="bodyMedium" style={styles.semibold}>{fmt(shift.date)}</Text>
                          <Text variant="bodySmall" style={styles.muted}>
                            {shift.clockIn ?? shift.startTime} - {shift.clockOut ?? shift.endTime} · {t('common.durationHoursDecimal', { count: shift.hours })}
                          </Text>
                        </View>
                        <Text variant="bodyMedium" style={styles.positive}>{formatMoney(t, shift.amount)}</Text>
                      </View>
                      <Divider style={styles.faint} />
                    </View>
                  ))}
                </Card.Content>
              </Card>
            )}

            {(entry.advancesList.length > 0 || entry.adjustmentsList.length > 0 || entry.tipsList.length > 0) && (
              <Card style={styles.card} mode="elevated" elevation={1}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.sectionLabel}>{t('owner.payroll.moneyItems')}</Text>
                  {entry.advancesList.map(item => (
                    <MoneyRow key={item.id} date={fmt(item.date)} label={`${t('owner.payroll.advance')} · ${item.reason}`}
                      status={item.status !== 'approved' ? t(`manager.cashRequest.status.${item.status}`) : undefined} value={-item.amount} />
                  ))}
                  {entry.adjustmentsList.map(item => (
                    <MoneyRow key={item.id} date={fmt(item.date)} label={`${t(`owner.payroll.adjustmentType.${item.type}`)} · ${item.reason}`} value={item.amount} />
                  ))}
                  {entry.tipsList.map(item => (
                    <MoneyRow key={item.id} date={fmt(item.date)} label={`${t('owner.payroll.tips')}${item.note ? ` · ${item.note}` : ''}`} value={item.amount} />
                  ))}
                </Card.Content>
              </Card>
            )}

            <Card style={styles.card} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('owner.payroll.bankDetails')}</Text>
                {entry.iban ? <Text variant="bodyMedium" style={styles.iban}>{entry.iban}</Text> : (
                  <View style={styles.missing}>
                    <MaterialCommunityIcons name="alert" size={16} color="#C62828" />
                    <Text variant="bodyMedium" style={styles.negative}>{t('owner.payroll.ibanMissing')}</Text>
                  </View>
                )}
              </Card.Content>
            </Card>

            {open && (
              <AppButton variant="secondary" icon="cash-minus" onPress={() => { advance.clearError(); key.current = null; setDialog(true); }}>
                {t('owner.payroll.recordAdvance')}
              </AppButton>
            )}
          </>}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScrollView>

      <Portal>
        <Dialog visible={dialog} onDismiss={advance.busy ? undefined : () => setDialog(false)}>
          <Dialog.Title>{t('owner.payroll.recordAdvance')}</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodySmall" style={styles.dialogHint}>{t('owner.payroll.advanceHint')}</Text>
            <FormTextInput label={t('manager.cashRequest.amountLabel')} value={amount} onChangeText={value => { key.current = null; setAmount(value); }} keyboardType="decimal-pad"
              style={styles.field} errorText={(amount ? validationResultToMessage(amountCheck) : undefined) ?? fieldError(advance.error, 'amount')} />
            <FormTextInput label={t('manager.employeeDetail.reasonComment')} value={reason} onChangeText={value => { key.current = null; setReason(value); }} multiline numberOfLines={2}
              maxLength={500} errorText={(reason ? validationResultToMessage(reasonCheck) : undefined) ?? fieldError(advance.error, 'reason')} />
            <ApiErrorNotice error={advance.error} style={styles.field} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setDialog(false)} disabled={advance.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="text" onPress={recordAdvance} loading={advance.busy} disabled={!amountCheck.valid || !reasonCheck.valid}>{t('common.save')}</AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const BreakdownRow: React.FC<{ label: string; value: number; currency: string }> = ({ label, value, currency }) => (
  <View style={styles.breakdownRow}>
    <Text variant="bodyMedium" style={styles.breakdownLabel}>{label}</Text>
    <Text variant="bodyMedium" style={[styles.semibold, value > 0 && styles.positive, value < 0 && styles.negative]}>
      {value > 0 ? '+' : value < 0 ? '−' : ''}{currency}{Math.abs(value).toFixed(2)}
    </Text>
  </View>
);

const MoneyRow: React.FC<{ date: string; label: string; value: number; status?: string }> = ({ date, label, value, status }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.breakdownRow}>
      <View style={styles.flex}>
        <Text variant="bodySmall" style={styles.muted}>{date}{status ? ` · ${status}` : ''}</Text>
        <Text variant="bodyMedium" numberOfLines={2}>{label}</Text>
      </View>
      <Text variant="bodyMedium" style={[styles.semibold, value > 0 ? styles.positive : styles.negative]}>{formatMoney(t, value, { signed: true })}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  semibold: { fontWeight: '600' },
  muted: { color: '#5F5F5F' },
  positive: { color: '#2E7D32' },
  negative: { color: '#C62828' },
  scroll: { padding: 16 },
  empHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  netCard: { borderRadius: 20, marginBottom: 12, elevation: 4 },
  netBg: { backgroundColor: '#1565C0' },
  netValue: { fontWeight: '700', color: '#FFFFFF' },
  netTotal: { fontWeight: '700', color: '#1565C0' },
  card: { borderRadius: 16, backgroundColor: '#FFFFFF', marginBottom: 12 },
  whiteLabel: { color: 'rgba(255,255,255,0.7)', letterSpacing: 0, fontSize: 11 },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 8 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  divider: { marginVertical: 8 },
  faint: { opacity: 0.3 },
  shiftRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, gap: 12 },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F5F5F5', gap: 12 },
  breakdownLabel: { color: '#1A1A1A', flex: 1 },
  iban: { fontFamily: 'monospace', color: '#1A1A1A' },
  missing: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dialogHint: { color: '#5F5F5F', marginBottom: 10 },
  field: { marginBottom: 10 },
  spacer: { height: 32 },
});
