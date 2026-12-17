import React, { useCallback, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, useTheme, Divider, ProgressBar, Snackbar } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AccessibleActionCard, AccessibleActionRow, AccessibleIconButton, AppButton, DecorativeIcon } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { listShifts, listSwaps, listTimeOff, recordClockEvent, Shift } from '../../api/schedule';
import { unreadNotificationCount } from '../../api/notifications';
import { listBriefings } from '../../api/briefings';
import { ApiError } from '../../api/client';
import { randomId } from '../../api/ids';
import { ApiErrorNotice, apiErrorMessage } from '../../components/ApiFeedback';
import { getRewardProgress, myEarnings } from '../../api/payroll';
import { formatMoney } from '../../utils/money';
import { coordinateFields, Coordinates, currentCoordinates } from '../../geofence/location';
import { geofenceAgent } from '../../geofence/agent';
import { useGeofenceTracking } from '../../geofence/useGeofenceTracking';
import { GeofenceStatusCard } from '../../components/GeofenceStatusCard';
import { addDays, formatDay, localDay, minutesSince, splitMinutes } from '../../utils/dates';

type Props = {
  navigation: any;
};

/** Picks the home cards from the employee's published shifts (sorted by date and start). */
export function pickHomeShifts(shifts: Shift[], today: string) {
  const active = shifts.find(shift => shift.status === 'active');
  const todayShift = shifts.find(shift => shift.date === today && shift.status === 'scheduled' && shift.response !== 'declined');
  const next = shifts.find(shift => shift.date > today && shift.status === 'scheduled' && shift.response !== 'declined');
  return { active, todayShift, next };
}

export const EmployeeHomeScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { user, tenant, api } = useWorkspace();
  const [snack, setSnack] = useState('');
  const clockIn = useAction();
  // One key per clock-in attempt, reused for retries so a lost response never records twice.
  const pendingClock = useRef<{ shiftId: string; key: string; deviceEventId: string; coordinates: Coordinates | null } | null>(null);
  const today = localDay();
  // With profile and IBAN complete, only the payout terms keep the membership onboarding.
  const onboardingCopy = tenant.payoutTermsAcceptedAt === null && user.hasIban && user.profileComplete
    ? { title: 'payoutTerms.promptTitle', body: 'payoutTerms.promptBody' }
    : { title: 'employee.home.onboardingTitle', body: 'employee.home.onboardingBody' };

  const shiftsQuery = useQuery(signal => listShifts(api, { from: addDays(today, -1), to: addDays(today, 14) }, signal), [api, today]);
  const extrasQuery = useQuery(async signal => {
    const [unread, briefings, swaps, timeOff] = await Promise.allSettled([
      unreadNotificationCount(api, signal),
      listBriefings(api, signal),
      listSwaps(api, { role: 'receiver', status: 'pending_colleague' }, signal),
      listTimeOff(api, { status: 'pending' }, signal),
    ]);
    const failed = [unread, briefings, swaps, timeOff].find(result => result.status === 'rejected');
    return {
      unread: unread.status === 'fulfilled' ? unread.value : 0,
      pendingBriefings: briefings.status === 'fulfilled' ? briefings.value.pendingCount : 0,
      incomingSwap: swaps.status === 'fulfilled' ? swaps.value[0] : undefined,
      pendingTimeOff: timeOff.status === 'fulfilled' ? timeOff.value[0] : undefined,
      failure: failed && failed.status === 'rejected' ? failed.reason as unknown : null,
    };
  }, [api]);
  // Pay and reward cards load on their own so a payroll failure never hides the shift card.
  const payQuery = useQuery(async signal => {
    const [earnings, rewards] = await Promise.allSettled([myEarnings(api, {}, signal), getRewardProgress(api, undefined, signal)]);
    const failed = [earnings, rewards].find(result => result.status === 'rejected');
    return {
      record: earnings.status === 'fulfilled' ? earnings.value.record : null,
      rewards: rewards.status === 'fulfilled' ? rewards.value : null,
      failure: failed && failed.status === 'rejected' ? failed.reason as unknown : null,
    };
  }, [api]);
  const { reload: reloadShifts } = shiftsQuery;
  const { reload: reloadExtras } = extrasQuery;
  const { reload: reloadPay } = payQuery;

  const refresh = useCallback(() => { reloadShifts('refresh'); reloadExtras('refresh'); reloadPay('refresh'); }, [reloadShifts, reloadExtras, reloadPay]);

  const { active: activeShift, todayShift, next: nextShift } = pickHomeShifts(shiftsQuery.data ?? [], today);
  const extras = extrasQuery.data;

  const geofence = useGeofenceTracking(api, tenant.organizationId, shiftsQuery.data, todayShift?.id);
  const arrival = todayShift && geofence.pendingArrival?.shiftId === todayShift.id ? geofence.pendingArrival : null;

  const startShift = async (shift: Shift) => {
    const result = await clockIn.run(async () => {
      // An arrival detected by the geofence is confirmed with its own time and position (VISION FR-01).
      const confirmed = arrival?.shiftId === shift.id ? await geofenceAgent()?.confirmArrival(shift.id) : null;
      if (confirmed) return confirmed;
      if (!pendingClock.current || pendingClock.current.shiftId !== shift.id) {
        pendingClock.current = { shiftId: shift.id, key: randomId(), deviceEventId: randomId(), coordinates: await currentCoordinates() };
      }
      const attempt = pendingClock.current;
      return recordClockEvent(api, shift.id, {
        kind: 'in', source: 'manual', deviceEventId: attempt.deviceEventId, ...coordinateFields(attempt.coordinates),
      }, attempt.key);
    });
    if (!result) return;
    pendingClock.current = null;
    setSnack(result.accepted
      ? t('employee.home.clockedIn')
      : apiErrorMessage(t, new ApiError('http', 409, result.ignoredReason ?? undefined)));
    reloadShifts('refresh');
    geofence.refresh();
  };

  const pay = payQuery.data?.record ?? null;
  const rewards = payQuery.data?.rewards ?? null;
  const worked = splitMinutes((pay?.hoursWorked ?? 0) * 60);

  const greetingKey = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'morning';
    if (hour < 18) return 'afternoon';
    return 'evening';
  })();

  const activeDuration = activeShift?.timesheet?.clockInAt ? splitMinutes(minutesSince(activeShift.timesheet.clockInAt)) : null;
  const unread = extras?.unread ?? 0;
  const role = tenant.position ?? t('onboarding.employee');
  const timeOffLabel = extras?.pendingTimeOff ? t('employee.home.pendingTimeOffTitle', {
    start: formatDay(extras.pendingTimeOff.startDate, i18n.language, { day: 'numeric', month: 'short' }),
    end: formatDay(extras.pendingTimeOff.endDate, i18n.language, { day: 'numeric', month: 'short' }),
  }) : '';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>{(user.firstName || user.displayName || 'E').charAt(0)}</Text>
          </View>
          <View>
            <Text variant="bodyMedium" style={styles.greeting}>{t(`employee.home.greeting.${greetingKey}`)}</Text>
            <Text variant="headlineSmall" style={styles.userName}>{user.firstName || user.displayName}</Text>
            <Text variant="bodySmall" style={styles.date}>
              {formatDay(today, i18n.language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </Text>
          </View>
        </View>
        <AccessibleIconButton
          icon="bell"
          accessibilityLabel={unread > 0 ? t('employee.home.unreadNotifications', { count: unread }) : t('accessibility.labels.notifications')}
          accessibilityHint={t('accessibility.hints.openNotifications')}
          onPress={() => navigation.navigate('NotificationCenter')}>
          {unread > 0 ? (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>{unread > 99 ? '99+' : unread}</Text>
            </View>
          ) : null}
        </AccessibleIconButton>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={shiftsQuery.refreshing || extrasQuery.refreshing} onRefresh={refresh} />}
        contentContainerStyle={styles.scroll}>
        {tenant.status === 'onboarding' && (
          <AccessibleActionCard
            cardStyle={[styles.actionCard, styles.onboardingCard]}
            accessibilityLabel={t(onboardingCopy.title)}
            accessibilityHint={t(onboardingCopy.body)}
            onPress={() => navigation.navigate('AccountSettings')}>
            <View style={styles.actionContent}>
              <MaterialCommunityIcons name="account-alert" size={24} color="#E65100" />
              <View style={styles.actionText}>
                <Text variant="titleSmall" style={styles.warningTitle}>{t(onboardingCopy.title)}</Text>
                <Text variant="bodySmall" style={styles.warningBody}>{t(onboardingCopy.body)}</Text>
              </View>
              <Text style={styles.actionArrow}>›</Text>
            </View>
          </AccessibleActionCard>
        )}

        {(activeShift || todayShift) && <GeofenceStatusCard tracking={geofence} />}

        {shiftsQuery.error ? <ApiErrorNotice error={shiftsQuery.error} onRetry={() => reloadShifts()} style={styles.notice} /> : null}
        {clockIn.error ? <ApiErrorNotice error={clockIn.error} style={styles.notice} /> : null}

        {activeShift && (
          <AccessibleActionCard
            cardStyle={styles.activeShiftCard}
            accessibilityLabel={`${activeShift.locationName}, ${t('employee.home.currentShift')}`}
            accessibilityHint={t('accessibility.hints.openShiftDetails')}
            onPress={() => navigation.navigate('ShiftDetail', { shiftId: activeShift.id })}>
            <>
              <View style={styles.activeShiftHeader}>
                <View style={styles.activeIndicator} />
                <Text variant="labelMedium" style={styles.activeLabel}>{t('employee.home.currentShift')}</Text>
              </View>
              <Text variant="titleLarge" style={styles.activeLocation}>{activeShift.locationName}</Text>
              <View style={styles.activeRow}>
                <View>
                  <Text variant="bodySmall" style={styles.activeSubLabel}>{t('employee.shift.clockIn')}</Text>
                  <Text variant="titleMedium" style={styles.activeValue}>{activeShift.clockIn ?? '—'}</Text>
                </View>
                <View>
                  <Text variant="bodySmall" style={styles.activeSubLabel}>{t('employee.shift.duration')}</Text>
                  <Text variant="titleMedium" style={styles.activeValue}>
                    {activeDuration ? t('common.durationHoursMinutes', activeDuration) : '—'}
                  </Text>
                </View>
                <View>
                  <Text variant="bodySmall" style={styles.activeSubLabel}>{t('employee.home.role')}</Text>
                  <Text variant="titleMedium" style={styles.activeValue}>{activeShift.position ?? role}</Text>
                </View>
              </View>
              <Divider style={styles.activeDivider} />
              <AppButton
                onPress={() => navigation.navigate('ClockOutConfirmation', { shiftId: activeShift.id })}
                buttonColor="#C62828"
                textColor="#FFFFFF"
                icon="clock-out"
                style={styles.clockOutHomeBtn}>
                {t('employee.shift.confirmClockOut')}
              </AppButton>
            </>
          </AccessibleActionCard>
        )}

        {!activeShift && todayShift && (
          <Card style={styles.todayCard} mode="elevated" elevation={1}>
            <Card.Content>
              <View style={styles.cardTitleRow}>
                <MaterialCommunityIcons name="calendar" size={20} color="#5F5F5F" />
                <Text variant="titleMedium" style={styles.cardTitle}>{t('employee.home.todayShift')}</Text>
              </View>
              <Text variant="headlineSmall" style={styles.shiftTime}>
                {todayShift.startTime} - {todayShift.endTime}
              </Text>
              <Text variant="bodyMedium" style={styles.shiftLocation}>{todayShift.locationName}</Text>
              <View style={styles.shiftRow}>
                <StatusBadge label={todayShift.position ?? role} variant="info" />
                <StatusBadge label={t('employee.home.coverage', { count: todayShift.coverage })} variant="default" />
              </View>
              {arrival && (
                <View style={styles.arrivalRow} accessibilityRole="alert">
                  <DecorativeIcon name="map-marker-check" size={18} color="#2E7D32" />
                  <Text variant="bodySmall" style={styles.arrivalText}>
                    {t('geofence.arrivalRecorded', {
                      time: new Date(arrival.occurredAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }),
                    })}
                  </Text>
                </View>
              )}
              <AppButton
                icon="clock-in"
                onPress={() => startShift(todayShift)}
                loading={clockIn.busy}
                disabled={clockIn.busy || todayShift.onTimeOff}
                accessibilityHint={t('employee.home.startShiftHint')}
                style={styles.clockInBtn}>
                {t('employee.home.startShift')}
              </AppButton>
              <Text variant="bodySmall" style={styles.unavailableHint}>
                {todayShift.onTimeOff ? t('employee.home.onTimeOff') : t('employee.home.startShiftUnavailable')}
              </Text>
            </Card.Content>
          </Card>
        )}

        {!activeShift && !todayShift && !shiftsQuery.loading && !shiftsQuery.error && (
          <Card style={styles.noShiftCard} mode="elevated" elevation={1}>
            <Card.Content style={styles.noShiftContent}>
              <MaterialCommunityIcons name="star-outline" size={32} color="#5F5F5F" style={styles.noShiftEmoji} />
              <Text variant="titleMedium" style={styles.noShiftText}>{t('employee.home.noShiftToday')}</Text>
              <Text variant="bodySmall" style={styles.muted}>
                {nextShift
                  ? t('employee.home.nextShiftAt', {
                    date: formatDay(nextShift.date, i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }),
                    time: nextShift.startTime,
                  })
                  : t('employee.home.noUpcomingShift')}
              </Text>
            </Card.Content>
          </Card>
        )}

        <View style={styles.quickActions}>
          <AccessibleActionRow
            accessibilityLabel={t('settings.complaints')}
            accessibilityHint={t('accessibility.hints.openComplaints')}
            style={styles.quickActionBtn}
            onPress={() => navigation.navigate('Complaints')}>
            <DecorativeIcon name="email-outline" size={26} color="#1565C0" style={styles.quickActionEmoji} />
            <Text variant="bodySmall" style={styles.quickActionLabel}>{t('settings.complaints')}</Text>
          </AccessibleActionRow>
          <AccessibleActionRow
            accessibilityLabel={t('settings.requests')}
            accessibilityHint={t('accessibility.hints.openRequests')}
            style={styles.quickActionBtn}
            onPress={() => navigation.navigate('Requests')}>
            <DecorativeIcon name="clipboard-list" size={26} color="#1565C0" style={styles.quickActionEmoji} />
            <Text variant="bodySmall" style={styles.quickActionLabel}>{t('settings.requests')}</Text>
          </AccessibleActionRow>
        </View>

        {extras && extras.pendingBriefings > 0 && (
          <AccessibleActionCard
            cardStyle={[styles.actionCard, styles.briefingCard]}
            accessibilityLabel={t('employee.home.pendingBriefings', { count: extras.pendingBriefings })}
            accessibilityHint={t('employee.home.tapToComplete')}
            onPress={() => navigation.navigate('BriefingsTab')}>
            <View style={styles.actionContent}>
              <MaterialCommunityIcons name="clipboard-list" size={24} color="#E65100" />
              <View style={styles.actionText}>
                <Text variant="titleSmall" style={styles.warningTitle}>
                  {t('employee.home.pendingBriefings', { count: extras.pendingBriefings })}
                </Text>
                <Text variant="bodySmall" style={styles.warningBody}>{t('employee.home.tapToComplete')}</Text>
              </View>
              <Text style={styles.actionArrow}>›</Text>
            </View>
          </AccessibleActionCard>
        )}

        {extras?.incomingSwap && (
          <AccessibleActionCard
            cardStyle={[styles.actionCard, styles.swapCard]}
            accessibilityLabel={t('employee.home.swapRequestFrom', { name: extras.incomingSwap.requesterName })}
            accessibilityHint={t('employee.home.tapToView')}
            onPress={() => navigation.navigate('SwapRequestReview', { swapId: extras.incomingSwap!.id })}>
            <View style={styles.actionContent}>
              <MaterialCommunityIcons name="refresh" size={24} color="#3949AB" />
              <View style={styles.actionText}>
                <Text variant="titleSmall" style={styles.swapTitle}>
                  {t('employee.home.swapRequestFrom', { name: extras.incomingSwap.requesterName })}
                </Text>
                <Text variant="bodySmall" style={styles.swapBody}>{t('employee.home.tapToView')}</Text>
              </View>
              <Text style={styles.actionArrow}>›</Text>
            </View>
          </AccessibleActionCard>
        )}

        {extras?.pendingTimeOff && (
          <AccessibleActionCard
            cardStyle={[styles.actionCard, styles.timeOffCard]}
            accessibilityLabel={timeOffLabel}
            accessibilityHint={t('employee.home.pendingManagerApproval')}
            onPress={() => navigation.navigate('TimeOffHistory')}>
            <View style={styles.actionContent}>
              <MaterialCommunityIcons name="beach" size={24} color="#6A1B9A" />
              <View style={styles.actionText}>
                <Text variant="titleSmall" style={styles.timeOffTitle}>{timeOffLabel}</Text>
                <Text variant="bodySmall" style={styles.timeOffBody}>{t('employee.home.pendingManagerApproval')}</Text>
              </View>
              <Text style={styles.actionArrow}>›</Text>
            </View>
          </AccessibleActionCard>
        )}

        {extras?.failure ? <ApiErrorNotice error={extras.failure} onRetry={() => reloadExtras()} style={styles.notice} /> : null}

        {payQuery.data?.failure ? <ApiErrorNotice error={payQuery.data.failure} onRetry={() => reloadPay()} style={styles.notice} /> : null}
        {pay && (
          <AccessibleActionCard
            cardStyle={styles.earningsCard}
            accessibilityLabel={`${t('employee.home.earningsForPeriod')}, ${formatMoney(t, pay.accrued)}`}
            accessibilityHint={t('accessibility.hints.openPayrollDetails')}
            onPress={() => navigation.navigate('EarningsTab')}>
            <>
              <View style={styles.earningsHeader}>
                <Text variant="labelLarge" style={styles.earningsLabel}>{t('employee.home.earningsForPeriod')}</Text>
                <Text style={styles.earningsArrow}>›</Text>
              </View>
              <Text variant="displaySmall" style={styles.earningsAmount}>{formatMoney(t, pay.accrued)}</Text>
              <View style={styles.earningsRow}>
                <View style={styles.earningsStat}>
                  <Text variant="bodySmall" style={styles.muted}>{t('employee.earnings.hoursWorked')}</Text>
                  <Text variant="titleSmall" style={styles.statValue}>{t('common.durationHoursMinutes', { hours: worked.hours, minutes: worked.minutes })}</Text>
                </View>
                <View style={styles.earningsStatDivider} />
                <View style={styles.earningsStat}>
                  <Text variant="bodySmall" style={styles.muted}>{t('employee.earnings.ratePerHour')}</Text>
                  <Text variant="titleSmall" style={styles.statValue}>{formatMoney(t, pay.hourlyRate)}/{t('common.hour')}</Text>
                </View>
                <View style={styles.earningsStatDivider} />
                <View style={styles.earningsStat}>
                  <Text variant="bodySmall" style={styles.muted}>{t('employee.home.forecast')}</Text>
                  <Text variant="titleSmall" style={[styles.statValue, styles.forecast]}>{formatMoney(t, pay.projected)}</Text>
                </View>
              </View>
            </>
          </AccessibleActionCard>
        )}

        {rewards && (
          <AccessibleActionRow
            accessibilityLabel={`${t('employee.home.pointsAndPenalties')}, ${rewards.totalPoints}/${rewards.threshold}`}
            accessibilityHint={t('accessibility.hints.openPointsPenalties')}
            onPress={() => navigation.navigate('EmployeePenalties')}>
            <View style={[styles.progressCard, rewards.rewardReached && styles.progressCardReached]}>
              <View style={styles.progressHeader}>
                <View>
                  <View style={styles.progressTitleRow}>
                    {rewards.rewardReached && <MaterialCommunityIcons name="party-popper" size={12} color="#2E7D32" />}
                    <Text variant="labelSmall" style={[styles.progressTitle, rewards.rewardReached && styles.reached]}>
                      {rewards.rewardReached ? t('employee.points.rewardReached') : t('employee.home.pointsAndPenalties')}
                    </Text>
                  </View>
                  <Text variant="bodySmall" style={styles.progressSub}>
                    {t('employee.home.pointsThreshold', { months: rewards.reportingMonths, threshold: rewards.threshold })}
                  </Text>
                </View>
                <View style={styles.progressRight}>
                  <Text variant="titleMedium" style={[styles.progressPoints, rewards.rewardReached && styles.reached]}>
                    ★ {rewards.totalPoints}/{rewards.threshold}
                  </Text>
                  {rewards.penaltiesThisMonth.count > 0 && (
                    <View style={styles.penaltyTag}>
                      <MaterialCommunityIcons name="alert" size={11} color="#C62828" />
                      <Text style={styles.penaltyTagText}>{t('employee.home.penaltyCountShort', { count: rewards.penaltiesThisMonth.count })}</Text>
                    </View>
                  )}
                </View>
              </View>
              <ProgressBar progress={rewards.progress} color={rewards.rewardReached ? '#2E7D32' : '#1565C0'} style={styles.progressBar} />
              <Text variant="bodySmall" style={styles.progressHint}>
                {rewards.rewardReached ? t('employee.home.allGoalsReached') : t('employee.home.pointsRemaining', { count: rewards.remaining })}
              </Text>
            </View>
          </AccessibleActionRow>
        )}

        <View style={styles.spacer} />
      </ScrollView>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarCircle: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  greeting: { color: '#5F5F5F' },
  userName: { fontWeight: '700', color: '#1A1A1A' },
  date: { color: '#9E9E9E' },
  bellBadge: {
    position: 'absolute', top: 0, right: 0, backgroundColor: '#C62828', borderRadius: 8,
    minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center',
  },
  bellBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  scroll: { paddingBottom: 16 },
  notice: { marginHorizontal: 16, marginVertical: 6 },
  muted: { color: '#5F5F5F' },
  warningTitle: { color: '#E65100', fontWeight: '600' },
  warningBody: { color: '#E65100' },
  swapTitle: { color: '#3949AB', fontWeight: '600' },
  swapBody: { color: '#3949AB' },
  timeOffTitle: { color: '#6A1B9A', fontWeight: '600' },
  timeOffBody: { color: '#6A1B9A' },
  activeShiftCard: {
    marginHorizontal: 16, marginVertical: 6, borderRadius: 20, elevation: 4, shadowColor: '#1565C0', backgroundColor: '#1565C0',
    shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 12,
  },
  activeShiftHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8 },
  activeIndicator: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#69F0AE' },
  activeLabel: { color: 'rgba(255,255,255,0.7)', letterSpacing: 0 },
  activeLocation: { color: '#FFFFFF', fontWeight: '700', marginBottom: 16 },
  activeRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  activeSubLabel: { color: 'rgba(255,255,255,0.6)', marginBottom: 2 },
  activeValue: { color: '#FFFFFF', fontWeight: '600' },
  activeDivider: { backgroundColor: 'rgba(255,255,255,0.2)', marginTop: 16, marginBottom: 12 },
  clockOutHomeBtn: { borderRadius: 12 },
  todayCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  cardTitle: { color: '#5F5F5F', fontWeight: '600' },
  shiftTime: { fontWeight: '700', color: '#1A1A1A', marginBottom: 4 },
  shiftLocation: { color: '#5F5F5F', marginBottom: 8 },
  shiftRow: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  clockInBtn: { borderRadius: 12, marginTop: 4 },
  unavailableHint: { color: '#9E9E9E', marginTop: 8 },
  arrivalRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  arrivalText: { flex: 1, color: '#2E7D32' },
  noShiftCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  noShiftContent: { alignItems: 'center', paddingVertical: 8 },
  noShiftEmoji: { marginBottom: 8 },
  noShiftText: { color: '#1A1A1A', fontWeight: '600', textAlign: 'center' },
  earningsCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF', elevation: 2 },
  earningsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  earningsLabel: { color: '#5F5F5F', letterSpacing: 0, fontSize: 11 },
  earningsArrow: { fontSize: 20, color: '#1565C0' },
  earningsAmount: { fontWeight: '700', color: '#1565C0', marginBottom: 16 },
  earningsRow: { flexDirection: 'row', alignItems: 'center' },
  earningsStat: { flex: 1, alignItems: 'center' },
  earningsStatDivider: { width: 1, height: 32, backgroundColor: '#E0E0E0' },
  statValue: { fontWeight: '600' },
  forecast: { color: '#1565C0' },
  actionCard: { marginHorizontal: 16, marginVertical: 4, borderRadius: 14, elevation: 1 },
  onboardingCard: { backgroundColor: '#FFF8E1' },
  briefingCard: { backgroundColor: '#FFF3E0' },
  swapCard: { backgroundColor: '#E8EAF6' },
  timeOffCard: { backgroundColor: '#F3E5F5' },
  actionContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actionText: { flex: 1 },
  actionArrow: { fontSize: 20, color: '#5F5F5F' },
  quickActions: { flexDirection: 'row', marginHorizontal: 16, marginVertical: 6, gap: 10 },
  quickActionBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: 14, backgroundColor: '#FFFFFF',
    elevation: 1, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4,
  },
  quickActionEmoji: { marginBottom: 4 },
  quickActionLabel: { color: '#1A1A1A', fontWeight: '600' },
  spacer: { height: 8 },
  progressCard: {
    marginHorizontal: 16, marginVertical: 6, backgroundColor: '#EEF3FF', borderRadius: 16, padding: 16,
    elevation: 1, shadowColor: '#1565C0', shadowOpacity: 0.08, shadowRadius: 6,
  },
  progressCardReached: { backgroundColor: '#E8F5E9' },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  progressTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  progressTitle: { color: '#1565C0', fontWeight: '700', letterSpacing: 0, fontSize: 11 },
  reached: { color: '#2E7D32' },
  progressSub: { color: '#5F6E8A', marginTop: 2 },
  progressRight: { alignItems: 'flex-end', gap: 4 },
  progressPoints: { color: '#1565C0', fontWeight: '700' },
  penaltyTag: { backgroundColor: '#FFEBEE', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 3 },
  penaltyTagText: { fontSize: 11, color: '#C62828', fontWeight: '600' },
  progressBar: { height: 10, borderRadius: 6, backgroundColor: '#C5D3F0' },
  progressHint: { color: '#5F6E8A', marginTop: 8 },
});
