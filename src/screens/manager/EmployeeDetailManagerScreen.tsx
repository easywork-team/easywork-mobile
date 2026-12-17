import React, { useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, useTheme, Dialog, Portal, Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { AccessibleChip, AppButton } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';
import { DetailRecoveryState } from '../../components/DetailRecoveryState';
import { PenaltyHistory, PointsList, RewardProgressCard } from '../../components/RewardsPanel';
import { isApiError } from '../../api/client';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { createStaffAdjustment, getRewardProgress, updateRewardPolicy } from '../../api/payroll';
import { listShifts } from '../../api/schedule';
import { createStaffRequest, getStaffMember, StaffMember } from '../../api/staff';
import { TFunction } from 'i18next';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { localDay } from '../../utils/dates';
import { payLine } from '../../utils/money';
import {
  parseValidInteger, parseValidMoney, validateNotes, validatePenaltyForm, validatePeriodSettingsForm, validatePointsForm, validationResultToMessage,
} from '../../utils/validation';

type Props = {
  navigation: any;
  route: { params?: { employeeId?: string } };
};
type DialogKind = 'penalty' | 'points' | 'dismiss' | 'settings' | null;

/** What keeps an onboarding membership from becoming active (and being scheduled). */
function onboardingGaps(t: TFunction, person: Pick<StaffMember, 'hasIban' | 'payoutTermsAcceptedAt'>): string {
  const gaps = [
    ...(!person.hasIban ? [t('manager.employeeDetail.gap.iban')] : []),
    ...(person.payoutTermsAcceptedAt === null ? [t('manager.employeeDetail.gap.terms')] : []),
  ];
  return gaps.length ? gaps.join(', ') : t('manager.employeeDetail.gap.profile');
}

/**
 * One staff member for a manager or owner: contact, today's shift, reward
 * progress and points, penalties; assign a penalty or points, change the
 * organization's reward policy, and request (manager) or perform (owner) a dismissal.
 */
export const EmployeeDetailManagerScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api, tenant } = useWorkspace();
  const employeeId = route.params?.employeeId ?? '';
  const isOwner = tenant.role === 'owner';
  const today = localDay();

  const person = useQuery(signal => getStaffMember(api, employeeId, signal), [api, employeeId]);
  const progress = useQuery(signal => getRewardProgress(api, employeeId, signal), [api, employeeId]);
  const todayShift = useQuery(async signal => (await listShifts(api, { from: today, to: today }, signal)).find(s => s.membershipId === employeeId) ?? null,
    [api, employeeId, today]);
  const [activeTab, setActiveTab] = useState<'penalties' | 'points'>('penalties');
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [amount, setAmount] = useState('');
  const [points, setPoints] = useState('1');
  const [comment, setComment] = useState('');
  const [ppm, setPpm] = useState('');
  const [months, setMonths] = useState<3 | 6 | 12>(6);
  const [touched, setTouched] = useState(false);
  const [penaltyGeneration, setPenaltyGeneration] = useState(0);
  const [snack, setSnack] = useState('');
  const action = useAction();
  const key = useRef<string | null>(null);

  if (!employeeId || isApiError(person.error, 404) || isApiError(person.error, 403)) {
    return <DetailRecoveryState kind={isApiError(person.error, 403) ? 'unauthorized' : 'notFound'} role={isOwner ? 'owner' : 'manager'} navigation={navigation} />;
  }

  const employee = person.data;
  const reward = progress.data;
  const penaltyErrors = validatePenaltyForm({ amount, comment });
  const pointsErrors = validatePointsForm({ points, comment });
  const settingsErrors = validatePeriodSettingsForm({ pointsPerMonth: ppm });
  const dismissError = validateNotes(comment, { maxLength: 500 });

  const open = (kind: DialogKind) => {
    action.clearError(); key.current = null; setTouched(false); setAmount(''); setPoints('1'); setComment('');
    if (kind === 'settings' && reward) { setPpm(String(reward.pointsPerMonth)); setMonths(reward.reportingMonths as 3 | 6 | 12); }
    setDialog(kind);
  };
  const close = () => { if (!action.busy) setDialog(null); };

  const assignPenalty = async () => {
    setTouched(true);
    const value = parseValidMoney(amount);
    if (!penaltyErrors.amount.valid || !penaltyErrors.comment.valid || value === undefined) return;
    key.current ??= randomId();
    const done = await action.run(() => createStaffAdjustment(api, { kind: 'penalty', membershipId: employeeId, amount: value, comment: comment.trim() }, key.current!));
    if (!done) return;
    setDialog(null); setPenaltyGeneration(n => n + 1); progress.reload('refresh');
    setSnack(t('manager.employeeDetail.penaltyAssigned', { amount: value.toFixed(2) }));
  };
  const addPoints = async () => {
    setTouched(true);
    const value = parseValidInteger(points);
    if (!pointsErrors.points.valid || !pointsErrors.comment.valid || value === undefined) return;
    key.current ??= randomId();
    const done = await action.run(() => createStaffAdjustment(api, { kind: 'points', membershipId: employeeId, points: value, comment: comment.trim() }, key.current!));
    if (!done) return;
    setDialog(null); progress.reload('refresh'); setActiveTab('points');
    setSnack(t('manager.employeeDetail.pointsAdded', { count: value }));
  };
  const saveSettings = async () => {
    const value = parseValidInteger(ppm);
    if (!settingsErrors.pointsPerMonth.valid || value === undefined) return;
    const done = await action.run(() => updateRewardPolicy(api, { pointsPerMonth: value, reportingMonths: months }));
    if (!done) return;
    setDialog(null); progress.reload('refresh');
    setSnack(t('manager.employeeDetail.policySaved'));
  };
  const dismiss = async () => {
    if (!dismissError.valid) return;
    const done = await action.run(() => createStaffRequest(api, { type: 'dismiss', membershipId: employeeId, comment: comment.trim() }));
    if (!done) return;
    setDialog(null);
    setSnack(done.status === 'approved' ? t('manager.employeeDetail.dismissedSnack') : t('manager.employeeDetail.dismissRequestSent'));
    if (done.status === 'approved') person.reload('refresh');
  };

  const inactive = employee?.status === 'inactive';
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={person.refreshing} onRefresh={() => { person.reload('refresh'); progress.reload('refresh'); todayShift.reload('refresh'); }} />}>
        <QueryBoundary loading={person.loading} error={person.error} onRetry={() => person.reload()} hasData={!!employee}>
          {employee && (
            <View style={styles.profileCard}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{employee.initials || employee.name.charAt(0)}</Text></View>
              <View style={styles.profileInfo}>
                <Text variant="titleLarge" style={styles.empName}>{employee.name}</Text>
                <Text variant="bodyMedium" style={styles.empMeta}>
                  {[employee.position, employee.locationName].filter(Boolean).join(' · ')}
                </Text>
                <Text variant="bodySmall" style={styles.empMeta}>{payLine(t, employee)}</Text>
                {employee.phone ? <Text variant="bodySmall" style={styles.empContact}>{employee.phone}</Text> : null}
                {employee.email ? <Text variant="bodySmall" style={styles.empContact}>{employee.email}</Text> : null}
                {inactive && <Text variant="bodySmall" style={styles.inactive}>{t('manager.employeeDetail.inactive')}</Text>}
                {employee.status === 'onboarding' && (
                  <Text variant="bodySmall" style={styles.inactive} accessibilityRole="text">
                    {t('manager.employeeDetail.onboardingMissing', { items: onboardingGaps(t, employee) })}
                  </Text>
                )}
              </View>
            </View>
          )}
        </QueryBoundary>

        <QueryBoundary loading={progress.loading} error={progress.error} onRetry={() => progress.reload()} hasData={!!reward}>
          {reward && <>
            <RewardProgressCard progress={reward} title={t('manager.employeeDetail.toReward')}
              action={<AppButton variant="text" compact onPress={() => open('settings')}>{t('settings.settings')}</AppButton>} />
            <View style={styles.statsRow}>
              <StatBox label={t('employee.points.pointsForPeriod')} sub={t('manager.employeeDetail.monthCount', { count: reward.reportingMonths })} value={String(reward.totalPoints)} color="#2E7D32" />
              <StatBox label={t('employee.points.myPenalties')} sub={t('employee.points.filter.current')} value={String(reward.penaltiesThisMonth.count)} color="#C62828" />
              <StatBox label={t('manager.employeeDetail.shifts')} sub={t('manager.employeeDetail.approved')} value={String(reward.autoPoints)} color="#1565C0" />
            </View>
          </>}
        </QueryBoundary>

        {todayShift.data && (
          <View style={styles.shiftCard}>
            <Text variant="labelSmall" style={styles.shiftLabel}>{t('manager.home.todayShifts')}</Text>
            <Text variant="titleMedium" style={styles.bold}>{todayShift.data.startTime} - {todayShift.data.endTime}</Text>
            <Text variant="bodySmall" style={styles.muted}>
              {[todayShift.data.position, todayShift.data.locationName, t(`employee.shift.status.${todayShift.data.status}`)].filter(Boolean).join(' · ')}
            </Text>
          </View>
        )}

        {!inactive && employee && (
          <View style={styles.actionGrid}>
            <AppButton icon="alert" onPress={() => open('penalty')}>{t('manager.employeeDetail.assignPenalty')}</AppButton>
            <AppButton variant="secondary" icon="star-plus" onPress={() => open('points')}>{t('manager.employeeDetail.addPoints')}</AppButton>
            {employee.id !== tenant.membershipId && (
              <AppButton variant="destructive" icon="account-remove" onPress={() => open('dismiss')}>
                {isOwner ? t('manager.employeeDetail.dismissEmployee') : t('manager.employeeDetail.dismissRequest')}
              </AppButton>
            )}
          </View>
        )}

        <View style={styles.tabRow}>
          <AccessibleChip selected={activeTab === 'penalties'} onPress={() => setActiveTab('penalties')}>{t('manager.employeeDetail.penaltiesLabel')}</AccessibleChip>
          <AccessibleChip selected={activeTab === 'points'} onPress={() => setActiveTab('points')}>
            {t('manager.employeeDetail.pointsTab', { count: reward?.totalPoints ?? 0 })}
          </AccessibleChip>
        </View>
        {activeTab === 'penalties' && <PenaltyHistory api={api} membershipId={employeeId} reloadKey={penaltyGeneration} />}
        {activeTab === 'points' && reward && <PointsList entries={reward.entries} />}
        <View style={styles.spacer} />
      </ScrollView>

      <Portal>
        <Dialog visible={dialog === 'penalty'} onDismiss={close}>
          <Dialog.Title>{t('manager.employeeDetail.assignPenalty')}</Dialog.Title>
          <Dialog.Content>
            <FormTextInput label={t('manager.employeeDetail.penaltyAmount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.field}
              errorText={(touched || amount ? validationResultToMessage(penaltyErrors.amount) : undefined) ?? fieldError(action.error, 'amount')} />
            <FormTextInput label={t('manager.employeeDetail.reasonComment')} value={comment} onChangeText={setComment} multiline numberOfLines={3} maxLength={500}
              errorText={(touched || comment ? validationResultToMessage(penaltyErrors.comment) : undefined) ?? fieldError(action.error, 'comment')} />
            <ApiErrorNotice error={action.error} style={styles.field} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={close} disabled={action.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="text" onPress={assignPenalty} loading={action.busy}
              disabled={!penaltyErrors.amount.valid || !penaltyErrors.comment.valid}>{t('manager.employeeDetail.assign')}</AppButton>
          </Dialog.Actions>
        </Dialog>

        <Dialog visible={dialog === 'points'} onDismiss={close}>
          <Dialog.Title>{t('manager.employeeDetail.addPoints')}</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodySmall" style={styles.dialogHint}>{t('manager.employeeDetail.pointsOnlyAdd')}</Text>
            <FormTextInput label={t('manager.employeeDetail.pointsCount')} value={points} onChangeText={setPoints} keyboardType="number-pad" style={styles.field}
              errorText={(touched || points ? validationResultToMessage(pointsErrors.points) : undefined) ?? fieldError(action.error, 'points')} />
            <FormTextInput label={t('manager.employeeDetail.reasonComment')} value={comment} onChangeText={setComment} multiline numberOfLines={3} maxLength={500}
              errorText={touched || comment ? validationResultToMessage(pointsErrors.comment) : undefined} />
            <ApiErrorNotice error={action.error} style={styles.field} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={close} disabled={action.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="text" onPress={addPoints} loading={action.busy}
              disabled={!pointsErrors.points.valid || !pointsErrors.comment.valid}>{t('manager.employeeDetail.add')}</AppButton>
          </Dialog.Actions>
        </Dialog>

        <Dialog visible={dialog === 'settings'} onDismiss={close}>
          <Dialog.Title>{t('manager.employeeDetail.periodSettings')}</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodySmall" style={styles.dialogLabel}>{t('manager.employeeDetail.reportingPeriod')}</Text>
            <View style={styles.periodOptions}>
              {([3, 6, 12] as const).map(option => (
                <AccessibleChip key={option} selected={months === option} onPress={() => setMonths(option)}>
                  {t('manager.employeeDetail.monthCount', { count: option })}
                </AccessibleChip>
              ))}
            </View>
            <FormTextInput label={t('manager.employeeDetail.pointsPerMonth')} value={ppm} onChangeText={setPpm} keyboardType="number-pad"
              errorText={validationResultToMessage(settingsErrors.pointsPerMonth)} />
            <Text variant="bodySmall" style={styles.dialogHint}>
              {t('manager.employeeDetail.thresholdPreview', { count: (parseValidInteger(ppm) ?? 0) * months })}
            </Text>
            <Text variant="bodySmall" style={styles.dialogHint}>{t('manager.employeeDetail.policyScope')}</Text>
            <ApiErrorNotice error={action.error} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={close} disabled={action.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="text" onPress={saveSettings} loading={action.busy} disabled={!settingsErrors.pointsPerMonth.valid}>{t('common.save')}</AppButton>
          </Dialog.Actions>
        </Dialog>

        <Dialog visible={dialog === 'dismiss'} onDismiss={close}>
          <Dialog.Title>{isOwner ? t('manager.employeeDetail.dismissEmployee') : t('manager.employeeDetail.dismissRequest')}</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodySmall" style={styles.dialogHint}>{isOwner ? t('manager.employeeDetail.ownerDismissHint') : t('manager.employeeDetail.managerDismissHint')}</Text>
            <FormTextInput label={t('manager.employeeDetail.reasonOptional')} value={comment} onChangeText={setComment} multiline numberOfLines={3} maxLength={500}
              errorText={validationResultToMessage(dismissError)} />
            <ApiErrorNotice error={action.error} style={styles.field} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={close} disabled={action.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="destructive" onPress={dismiss} loading={action.busy}>
              {isOwner ? t('manager.employeeDetail.dismiss') : t('manager.employeeDetail.sendRequest')}
            </AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const StatBox: React.FC<{ label: string; sub: string; value: string; color: string }> = ({ label, sub, value, color }) => (
  <View style={styles.statBox}>
    <Text variant="headlineSmall" style={[styles.bold, { color }]}>{value}</Text>
    <Text variant="bodySmall" style={styles.statLabel}>{label}</Text>
    <Text variant="labelSmall" style={styles.statSub}>{sub}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  bold: { fontWeight: '700' },
  muted: { color: '#5F5F5F' },
  scroll: { padding: 16 },
  profileCard: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 14, marginBottom: 12 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 24, fontWeight: '700' },
  profileInfo: { flex: 1 },
  empName: { fontWeight: '700', color: '#1A1A1A' },
  empMeta: { color: '#5F5F5F', marginTop: 2 },
  empContact: { color: '#9E9E9E', marginTop: 2 },
  inactive: { color: '#C62828', marginTop: 4, fontWeight: '600' },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  statBox: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 14, padding: 12, alignItems: 'center' },
  statLabel: { color: '#5F5F5F', textAlign: 'center', marginTop: 2 },
  statSub: { color: '#9E9E9E', textAlign: 'center' },
  shiftCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 12 },
  shiftLabel: { color: '#9E9E9E', letterSpacing: 0, fontWeight: '700' },
  actionGrid: { gap: 10, marginBottom: 12 },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  field: { marginBottom: 10 },
  dialogLabel: { color: '#5F5F5F', marginBottom: 8 },
  periodOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  dialogHint: { color: '#5F5F5F', marginTop: 8, marginBottom: 10 },
  spacer: { height: 40 },
});
