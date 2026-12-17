import React, { useState } from 'react';
import { View, StyleSheet, RefreshControl } from 'react-native';
import { Text, Card, Snackbar } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AccessibleActionRow, AppButton } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { DecisionTarget, overtimeToAcknowledge, TimesheetDecisionDialog } from '../../components/TimesheetDecisionDialog';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { EmptyState, Screen, ScreenHeader, ScreenScrollView } from '../../ui';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { decideSwap, listSwaps, listTimesheets, SwapRequest, TimesheetItem } from '../../api/schedule';
import { TenantRequester } from '../../api/tenantScope';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay } from '../../utils/dates';
import { formatMoney } from '../../utils/money';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { WorkspaceStackParamList } from '../../navigation/types';

type Props = { navigation: NativeStackNavigationProp<WorkspaceStackParamList> };

/** One pending timesheet with approve, edit (detail) and reject. */
export function TimesheetCard({ item, onOpen, onDecide }: {
  item: TimesheetItem; onOpen: () => void; onDecide: (target: DecisionTarget) => void;
}) {
  const { t, i18n } = useTranslation();
  const date = formatDay(item.date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });
  const minutes = item.durationMinutes ?? 0;
  const overtime = overtimeToAcknowledge(item);
  return (
    <Card style={styles.shiftCard} mode="elevated" elevation={1}>
      <Card.Content>
        <AccessibleActionRow accessibilityLabel={`${item.employeeName}, ${date}, ${item.clockIn ?? '—'} - ${item.clockOut ?? '—'}`}
          accessibilityHint={t('accessibility.hints.openTimesheetDetails')} onPress={onOpen}>
          <View style={styles.shiftHeader}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{item.employeeName.charAt(0)}</Text></View>
            <View style={styles.shiftInfo}>
              <Text variant="titleMedium" style={styles.name}>{item.employeeName}</Text>
              <Text variant="bodySmall" style={styles.muted}>{date} · {item.clockIn ?? '—'} - {item.clockOut ?? '—'} · {item.locationName}</Text>
              <Text variant="bodySmall" style={styles.muted}>
                {t('common.durationHoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })} · {formatMoney(t, item.earnings)}
              </Text>
            </View>
            {item.flagReason && <StatusBadge label={t(`employee.shift.flag.${item.flagReason}`)} variant={item.flagReason === 'overtime' ? 'warning' : 'info'} />}
          </View>
        </AccessibleActionRow>
        {overtime > 0 && (
          <View style={styles.overtimeNote}>
            <MaterialCommunityIcons name="alert" size={16} color="#E65100" />
            <Text variant="bodySmall" style={styles.overtimeText}>{t('employee.shift.overtimeReview', { count: overtime })}</Text>
          </View>
        )}
        {item.correctionNote ? <Text variant="bodySmall" style={styles.note}>“{item.correctionNote}”</Text> : null}
        <View style={styles.actionRow}>
          <AppButton compact onPress={() => onDecide({ shiftId: item.shiftId, decision: 'approve', overtimeMinutes: overtime })} style={styles.approveBtn}>
            {t('manager.approvals.approve')}
          </AppButton>
          <AppButton variant="secondary" compact onPress={onOpen} style={styles.editBtn}>{t('common.edit')}</AppButton>
          <AppButton variant="destructive" compact onPress={() => onDecide({ shiftId: item.shiftId, decision: 'reject', overtimeMinutes: 0 })} style={styles.rejectBtn}>
            {t('manager.approvals.reject')}
          </AppButton>
        </View>
      </Card.Content>
    </Card>
  );
}

/** Pending timesheets in scope with the decision dialog; reports outcomes through `onSnack`. */
export function TimesheetQueue({ api, navigation, onSnack, onCount }: {
  api: TenantRequester; navigation: NativeStackNavigationProp<WorkspaceStackParamList>; onSnack: (text: string) => void; onCount?: (count: number) => void;
}) {
  const { t } = useTranslation();
  const query = useQuery(async signal => {
    const result = await listTimesheets(api, { status: 'pending' }, signal);
    onCount?.(result.items.length);
    return result.items;
  }, [api]); // onCount is a display callback, not a load input
  const [target, setTarget] = useState<DecisionTarget | null>(null);
  const items = query.data ?? [];
  return (
    <>
      <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
        {query.data && items.length === 0 && (
          <EmptyState icon="check-circle" iconSize={56} iconColor="#2E7D32" style={styles.empty} titleStyle={styles.emptyTitle}
            title={t('manager.approvals.emptyTitle')} description={t('manager.approvals.emptyBody')} />
        )}
        {items.map(item => (
          <TimesheetCard key={item.id} item={item} onDecide={setTarget}
            onOpen={() => navigation.navigate('TimesheetDetail', { shiftId: item.shiftId })} />
        ))}
      </QueryBoundary>
      <TimesheetDecisionDialog api={api} target={target} onDismiss={() => setTarget(null)} onDecided={(shift, decision) => {
        setTarget(null);
        query.setData(previous => (previous ?? []).filter(item => item.shiftId !== shift.id));
        onCount?.(items.length - 1);
        onSnack(decision === 'approve' ? t('manager.approvals.approvedSnack') : t('manager.approvals.rejectedSnack'));
      }} />
    </>
  );
}

/** Swaps both colleagues agreed to, waiting for the manager's final decision. */
function SwapQueue({ api, onSnack }: { api: TenantRequester; onSnack: (text: string) => void }) {
  const { t, i18n } = useTranslation();
  const query = useQuery(signal => listSwaps(api, { status: 'pending_manager' }, signal), [api]);
  const action = useAction();
  const decide = async (swap: SwapRequest, decision: 'approve' | 'reject') => {
    const done = await action.run(() => decideSwap(api, swap.id, { decision }, randomId()));
    if (!done) return;
    query.setData(previous => (previous ?? []).filter(item => item.id !== swap.id));
    onSnack(decision === 'approve' ? t('manager.approvals.swapApproved') : t('manager.approvals.swapRejected'));
  };
  if (!query.data?.length && !query.error) return null;
  return (
    <>
      <Text variant="labelLarge" style={styles.sectionLabel}>{t('manager.approvals.swaps')}</Text>
      <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
        <ApiErrorNotice error={action.error} style={styles.notice} />
        {(query.data ?? []).map(swap => (
          <Card key={swap.id} style={styles.shiftCard} mode="elevated" elevation={1}>
            <Card.Content>
              <Text variant="titleSmall" style={styles.name}>{swap.requesterName} ↔ {swap.receiverName}</Text>
              <Text variant="bodySmall" style={styles.muted}>
                {formatDay(swap.shiftDate, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })} · {swap.locationName}
              </Text>
              <Text variant="bodySmall" style={styles.muted}>
                {swap.requesterShift.startTime}–{swap.requesterShift.endTime} ↔ {swap.receiverShift.startTime}–{swap.receiverShift.endTime}
              </Text>
              {swap.note ? <Text variant="bodySmall" style={styles.note}>“{swap.note}”</Text> : null}
              <View style={styles.actionRow}>
                <AppButton compact disabled={action.busy} onPress={() => decide(swap, 'approve')} style={styles.approveBtn}>{t('manager.approvals.approveSwap')}</AppButton>
                <AppButton variant="destructive" compact disabled={action.busy} onPress={() => decide(swap, 'reject')} style={styles.approveBtn}>{t('manager.approvals.rejectSwap')}</AppButton>
              </View>
            </Card.Content>
          </Card>
        ))}
      </QueryBoundary>
    </>
  );
}

export const ApprovalsScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { api } = useWorkspace();
  const [snack, setSnack] = useState('');
  const [count, setCount] = useState(0);
  const [generation, setGeneration] = useState(0);

  return (
    <Screen style={styles.container}>
      <ScreenHeader title={t('manager.approvals.title')} titleStyle={styles.title} style={styles.header}
        right={count > 0 ? <View style={styles.countBadge}><Text style={styles.countText}>{count}</Text></View> : undefined} />
      <ScreenScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => setGeneration(n => n + 1)} />}>
        <TimesheetQueue key={`ts-${generation}`} api={api} navigation={navigation} onSnack={setSnack} onCount={setCount} />
        <SwapQueue key={`sw-${generation}`} api={api} onSnack={setSnack} />
        <View style={styles.spacer} />
      </ScreenScrollView>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={2000}>{snack}</Snackbar>
    </Screen>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  title: { ...typography.screenTitle, flex: 1 },
  countBadge: { backgroundColor: colors.destructive, borderRadius: radii.md, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  countText: { color: colors.onPrimary, fontWeight: '700', fontSize: 13 },
  scroll: { paddingBottom: 16 },
  shiftCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: radii.lg, backgroundColor: colors.surface },
  shiftHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 8 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.onPrimary, fontWeight: '700', fontSize: 16 },
  shiftInfo: { flex: 1 },
  name: { fontWeight: '600' },
  muted: { color: colors.textSecondary },
  note: { color: colors.textSecondary, fontStyle: 'italic', marginBottom: spacing.sm },
  overtimeNote: {
    flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: colors.surfaceWarning,
    borderRadius: radii.sm, padding: spacing.sm, marginBottom: spacing.sm,
  },
  overtimeText: { color: '#E65100', flex: 1 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  approveBtn: { flexGrow: 1, flexBasis: '48%' },
  editBtn: { flexGrow: 1, flexBasis: '48%' },
  rejectBtn: { flexGrow: 1, flexBasis: '100%' },
  sectionLabel: { color: colors.textSecondary, marginHorizontal: 20, marginTop: spacing.lg, marginBottom: spacing.xs },
  notice: { marginHorizontal: 16, marginVertical: 6 },
  empty: { paddingVertical: 48, paddingHorizontal: 32 },
  emptyTitle: { fontWeight: '700', color: colors.success },
  spacer: { height: 32 },
});
