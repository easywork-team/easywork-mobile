import React, { useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text, Card, Dialog, Portal, useTheme, Snackbar } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';
import { DetailRecoveryState } from '../../components/DetailRecoveryState';
import { DecisionTarget, overtimeToAcknowledge, TimesheetDecisionDialog } from '../../components/TimesheetDecisionDialog';
import { isApiError } from '../../api/client';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { editTimesheet, getShift } from '../../api/schedule';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay } from '../../utils/dates';
import { formatMoney } from '../../utils/money';
import { validateNotes, validateTimeRange, validationResultToMessage } from '../../utils/validation';

type Props = {
  navigation: any;
  route: { params?: { shiftId?: string } };
};

const flagIcon: Record<string, string> = {
  auto_clock_in: 'robot', manual_entry: 'pencil', overtime: 'clock-outline', late_edit: 'file-edit', correction: 'wrench',
};

/** A shift's timesheet for the manager: times, pay impact, flags; approve, reject or correct the hours. */
export const TimesheetDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api, tenant } = useWorkspace();
  const shiftId = route.params?.shiftId ?? '';
  const query = useQuery(signal => getShift(api, shiftId, signal), [api, shiftId]);
  const [target, setTarget] = useState<DecisionTarget | null>(null);
  const [editing, setEditing] = useState(false);
  const [clockIn, setClockIn] = useState('');
  const [clockOut, setClockOut] = useState('');
  const [note, setNote] = useState('');
  const [snack, setSnack] = useState('');
  const edit = useAction();
  const role = tenant.role === 'owner' ? 'owner' : 'manager';

  if (!shiftId || isApiError(query.error, 404) || isApiError(query.error, 403)) {
    return <DetailRecoveryState kind={isApiError(query.error, 403) ? 'unauthorized' : 'notFound'} role={role} navigation={navigation} />;
  }

  const shift = query.data;
  const sheet = shift?.timesheet ?? null;
  const pending = sheet?.status === 'pending';
  const minutes = sheet?.durationMinutes ?? 0;
  const overtime = sheet ? overtimeToAcknowledge(sheet) : 0;
  const range = validateTimeRange(clockIn, clockOut, { required: true, allowOvernight: true });
  const noteCheck = validateNotes(note, { maxLength: 500 });
  const canSave = range.start.valid && range.end.valid && noteCheck.valid && !edit.busy;

  const openEdit = () => {
    setClockIn(sheet?.clockIn ?? shift?.startTime ?? ''); setClockOut(sheet?.clockOut ?? shift?.endTime ?? ''); setNote('');
    edit.clearError(); setEditing(true);
  };
  const saveEdit = async () => {
    if (!canSave) return;
    const updated = await edit.run(() => editTimesheet(api, shiftId, { clockIn: clockIn.trim(), clockOut: clockOut.trim(), ...(note.trim() ? { note: note.trim() } : {}) }, randomId()));
    if (!updated) return;
    query.setData(updated);
    setEditing(false);
    setSnack(t('manager.timesheet.editedSnack'));
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom', 'left', 'right']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!shift}>
          {shift && <>
            <Card style={styles.card} mode="elevated" elevation={2}>
              <Card.Content>
                <View style={styles.empRow}>
                  <View style={styles.avatar}><Text style={styles.avatarText}>{shift.employeeName.charAt(0)}</Text></View>
                  <View style={styles.flex}>
                    <Text variant="titleLarge" style={styles.bold}>{shift.employeeName}</Text>
                    <Text variant="bodyMedium" style={styles.muted}>{[shift.position, shift.locationName].filter(Boolean).join(' · ')}</Text>
                  </View>
                  <StatusBadge label={t(`employee.shift.status.${shift.status}`)}
                    variant={shift.status === 'approved' ? 'success' : shift.status === 'rejected' ? 'error' : pending ? 'warning' : 'info'} />
                </View>
              </Card.Content>
            </Card>

            <Card style={styles.card} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('manager.timesheet.shiftData')}</Text>
                <DataRow label={t('employee.shift.date')} value={formatDay(shift.date, i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })} />
                <DataRow label={t('manager.timesheet.scheduled')} value={`${shift.startTime} - ${shift.endTime}`} />
                <DataRow label={t('employee.shift.clockIn')} value={sheet?.clockIn ?? '—'} subValue={sheet?.clockInSource ? t(`manager.timesheet.source.${sheet.clockInSource}`) : undefined} />
                <DataRow label={t('employee.shift.clockOut')} value={sheet?.clockOut ?? '—'} subValue={sheet?.clockOutSource ? t(`manager.timesheet.source.${sheet.clockOutSource}`) : undefined} />
                {sheet && <DataRow label={t('employee.shift.total')} value={t('common.durationHoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })} highlight />}
              </Card.Content>
            </Card>

            {sheet && (
              <Card style={styles.card} mode="elevated" elevation={1}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.sectionLabel}>{t('manager.timesheet.earningsImpact')}</Text>
                  <Text variant="headlineMedium" style={styles.amount}>{formatMoney(t, sheet.gross || shift.earnings)}</Text>
                  <Text variant="bodySmall" style={styles.muted}>
                    {t('manager.timesheet.earningsFormula', { hours: sheet.hoursWorked, rate: sheet.rate.toFixed(2) })}
                  </Text>
                </Card.Content>
              </Card>
            )}

            {shift.flagReason && (
              <Card style={[styles.card, styles.flagCard]}>
                <Card.Content>
                  <Text variant="labelLarge" style={[styles.sectionLabel, styles.warnText]}>{t('manager.timesheet.flagReason')}</Text>
                  <View style={styles.flagRow}>
                    <MaterialCommunityIcons name={flagIcon[shift.flagReason] ?? 'alert'} size={20} color="#E65100" />
                    <Text variant="bodyMedium" style={[styles.flex, styles.warnText]}>
                      {t(`manager.timesheet.flagDescription.${shift.flagReason}`, { count: shift.overtimeMinutes })}
                    </Text>
                  </View>
                  {shift.flagNote ? <Text variant="bodySmall" style={styles.flagNote}>“{shift.flagNote}”</Text> : null}
                </Card.Content>
              </Card>
            )}

            {sheet?.decisionNote ? (
              <Card style={styles.card} mode="elevated" elevation={1}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.sectionLabel}>{t('manager.timesheet.decisionNote')}</Text>
                  <Text variant="bodyMedium">{sheet.decisionNote}</Text>
                </Card.Content>
              </Card>
            ) : null}

            {pending ? (
              <View style={styles.actions}>
                <AppButton icon="check" onPress={() => setTarget({ shiftId, decision: 'approve', overtimeMinutes: overtime })}>
                  {t('manager.approvals.approve')}
                </AppButton>
                <AppButton variant="secondary" icon="pencil" onPress={openEdit}>{t('manager.timesheet.editHours')}</AppButton>
                <AppButton variant="destructive" icon="close" onPress={() => setTarget({ shiftId, decision: 'reject', overtimeMinutes: 0 })}>
                  {t('manager.approvals.reject')}
                </AppButton>
              </View>
            ) : (
              <Text variant="bodySmall" style={styles.hint}>{sheet ? t('manager.timesheet.notPending') : t('manager.timesheet.noTimesheet')}</Text>
            )}
          </>}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScrollView>

      <TimesheetDecisionDialog api={api} target={target} onDismiss={() => setTarget(null)} onDecided={(updated, decision) => {
        setTarget(null);
        query.setData(updated);
        setSnack(decision === 'approve' ? t('manager.timesheet.approvedSnack') : t('manager.timesheet.rejectedSnack'));
      }} />

      <Portal>
        <Dialog visible={editing} onDismiss={edit.busy ? undefined : () => setEditing(false)}>
          <Dialog.Title>{t('manager.timesheet.editHours')}</Dialog.Title>
          <Dialog.Content>
            <View style={styles.timeRow}>
              <FormTextInput label={t('employee.shift.clockIn')} value={clockIn} onChangeText={setClockIn} placeholder="09:00" style={styles.flex}
                keyboardType="numbers-and-punctuation" errorText={validationResultToMessage(range.start) ?? fieldError(edit.error, 'clockIn')} />
              <FormTextInput label={t('employee.shift.clockOut')} value={clockOut} onChangeText={setClockOut} placeholder="17:00" style={styles.flex}
                keyboardType="numbers-and-punctuation" errorText={validationResultToMessage(range.end) ?? fieldError(edit.error, 'clockOut')} />
            </View>
            <FormTextInput label={t('manager.approvals.optionalNote')} value={note} onChangeText={setNote} multiline numberOfLines={2} maxLength={500}
              errorText={validationResultToMessage(noteCheck)} />
            <Text variant="bodySmall" style={styles.muted}>{t('manager.timesheet.editHint')}</Text>
            <ApiErrorNotice error={edit.error} style={styles.error} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setEditing(false)} disabled={edit.busy}>{t('common.cancel')}</AppButton>
            <AppButton onPress={saveEdit} loading={edit.busy} disabled={!canSave}>{t('common.save')}</AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={2000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const DataRow: React.FC<{ label: string; value: string; subValue?: string; highlight?: boolean }> = ({ label, value, subValue, highlight }) => (
  <View style={styles.row}>
    <Text variant="bodySmall" style={styles.rowLabel}>{label}</Text>
    <View style={styles.rowValueBox}>
      <Text variant="bodyMedium" style={[styles.rowValue, highlight && styles.rowHighlight]}>{value}</Text>
      {subValue && <Text style={styles.rowSub}>{subValue}</Text>}
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  muted: { color: '#5F5F5F' },
  scroll: { paddingBottom: 16, paddingTop: 8 },
  card: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  flagCard: { backgroundColor: '#FFF8E1' },
  empRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 22, fontWeight: '700' },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 8 },
  amount: { fontWeight: '700', color: '#1565C0' },
  warnText: { color: '#E65100' },
  flagRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  flagNote: { color: '#5F5F5F', fontStyle: 'italic', marginTop: 8 },
  actions: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  hint: { color: '#9E9E9E', textAlign: 'center', paddingHorizontal: 24, paddingTop: 12 },
  timeRow: { flexDirection: 'row', gap: 8 },
  error: { marginTop: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  rowLabel: { color: '#9E9E9E' },
  rowValueBox: { alignItems: 'flex-end' },
  rowValue: { color: '#1A1A1A', fontWeight: '500' },
  rowHighlight: { color: '#1565C0', fontWeight: '700', fontSize: 16 },
  rowSub: { fontSize: 11, color: '#9E9E9E' },
  spacer: { height: 32 },
});
