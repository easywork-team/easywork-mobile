import React, { useCallback, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AccessibleActionCard, AccessibleActionRow, AccessibleChip, AccessibleIconButton, DecorativeIcon } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { useQuery } from '../../api/hooks';
import { listAttendanceAlerts, listShifts, listTimeOff, listTimesheets, ShiftStatus } from '../../api/schedule';
import { listCashRequests } from '../../api/payroll';
import { unreadNotificationCount } from '../../api/notifications';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay, localDay } from '../../utils/dates';

type Props = { navigation: any };

const statusVariant = (status: ShiftStatus) =>
  status === 'active' ? 'info' : status === 'pending_approval' ? 'warning' : status === 'approved' ? 'success' : 'default';

/** The manager's day at their assigned locations: staff on shift, late arrivals, approvals, time off and cash. */
export const ManagerHomeScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { tenant, api } = useWorkspace();
  const today = localDay();
  const locations = tenant.locations;
  const [selected, setSelected] = useState<string | undefined>(locations.length === 1 ? locations[0].id : undefined);

  const day = useQuery(async signal => {
    const [shifts, alerts, timesheets, timeOff] = await Promise.all([
      listShifts(api, { from: today, to: today }, signal),
      listAttendanceAlerts(api, { locationId: selected }, signal),
      listTimesheets(api, { status: 'pending', locationId: selected }, signal),
      listTimeOff(api, { status: 'pending', locationId: selected }, signal),
    ]);
    return { shifts: shifts.filter(s => !selected || s.locationId === selected), alerts, pendingTimesheets: timesheets.counts.pending, timeOff };
  }, [api, today, selected]);
  const extras = useQuery(async signal => {
    const [unread, cash] = await Promise.all([unreadNotificationCount(api, signal), listCashRequests(api, { status: 'pending' }, signal)]);
    return { unread, pendingCash: cash.length };
  }, [api]);
  const { reload: reloadDay } = day;
  const { reload: reloadExtras } = extras;
  const refresh = useCallback(() => { reloadDay('refresh'); reloadExtras('refresh'); }, [reloadDay, reloadExtras]);

  const data = day.data;
  const onShift = data?.shifts.filter(s => s.status === 'active').length ?? 0;
  const lateCount = data?.alerts.length ?? 0;
  const pendingTimeOff = data?.timeOff ?? [];
  const unread = extras.data?.unread ?? 0;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text variant="headlineSmall" style={styles.title}>{t('manager.home.title')}</Text>
          <Text variant="bodySmall" style={styles.subtitle}>
            {formatDay(today, i18n.language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </Text>
        </View>
        <AccessibleIconButton icon="bell" color="#1565C0"
          accessibilityLabel={unread > 0 ? t('employee.home.unreadNotifications', { count: unread }) : t('accessibility.labels.notifications')}
          accessibilityHint={t('accessibility.hints.openNotifications')} onPress={() => navigation.navigate('NotificationCenter')}>
          {unread > 0 && <View style={styles.bellBadge}><Text style={styles.bellBadgeText}>{unread > 99 ? '99+' : unread}</Text></View>}
        </AccessibleIconButton>
      </View>

      {locations.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.locationScroll}>
          <AccessibleChip selected={!selected} onPress={() => setSelected(undefined)}>{t('manager.home.allLocations')}</AccessibleChip>
          {locations.map(location => (
            <AccessibleChip key={location.id} selected={selected === location.id} accessibilityLabel={location.name}
              onPress={() => setSelected(location.id)}
              icon={selected === location.id ? SelectedPin : Pin}>
              {location.name}
            </AccessibleChip>
          ))}
        </ScrollView>
      )}
      {locations.length === 0 && <Text variant="bodySmall" style={styles.noLocation}>{t('manager.home.noLocations')}</Text>}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={day.refreshing} onRefresh={refresh} />}>
        <QueryBoundary loading={day.loading} error={day.error} onRetry={() => reloadDay()} hasData={!!data}>
          {data && <>
            <Card style={styles.statsCard}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.statsLabel}>{t('manager.home.staffNow')}</Text>
                <View style={styles.statsRow}>
                  <Stat value={onShift} label={t('manager.home.onShift')} />
                  <View style={styles.statDivider} />
                  <Stat value={data.shifts.length} label={t('manager.home.scheduled')} />
                  <View style={styles.statDivider} />
                  <Stat value={lateCount} label={t('manager.home.late')} warn={lateCount > 0} />
                </View>
              </Card.Content>
            </Card>

            {lateCount > 0 && (
              <AccessibleActionCard cardStyle={[styles.alertCard, styles.alertCardLate]}
                accessibilityLabel={t('manager.home.lateCount', { count: lateCount })} accessibilityHint={t('manager.home.tapToView')}
                onPress={() => navigation.navigate('LateArrivals')}>
                <View style={styles.actionContent}>
                  <MaterialCommunityIcons name="alert" size={28} color="#C62828" />
                  <View style={styles.flex}>
                    <Text variant="titleMedium" style={styles.lateTitle}>{t('manager.home.lateCount', { count: lateCount })}</Text>
                    <Text variant="bodySmall" style={styles.lateBody}>{t('manager.home.tapToView')}</Text>
                  </View>
                  <Text style={styles.alertArrow}>›</Text>
                </View>
              </AccessibleActionCard>
            )}

            <ActionCard icon="check-circle" color="#2E7D32" count={data.pendingTimesheets} title={t('manager.home.pendingApprovals')}
              body={t('manager.home.timesheetsToReview', { count: data.pendingTimesheets })} onPress={() => navigation.navigate('ApprovalsTab')} />
            <ActionCard icon="beach" color="#1565C0" count={pendingTimeOff.length} title={t('manager.home.timeOffRequests')}
              body={t('manager.home.requestsPending', { count: pendingTimeOff.length })} disabled={pendingTimeOff.length === 0}
              onPress={() => navigation.navigate('TimeOffDetail', { requestId: pendingTimeOff[0]?.id })} />
          </>}
        </QueryBoundary>

        {extras.error ? <ApiErrorNotice error={extras.error} onRetry={() => reloadExtras()} style={styles.notice} /> : null}
        <ActionCard icon="cash" color="#1565C0" count={extras.data?.pendingCash ?? 0} title={t('manager.home.cashRequest')}
          body={extras.data?.pendingCash ? t('manager.home.cashPending', { count: extras.data.pendingCash }) : t('manager.home.cashRequestBody')}
          onPress={() => navigation.navigate('CashRequest')} />

        {data && (
          <Card style={styles.scheduleCard} mode="elevated" elevation={1}>
            <Card.Content>
              <Text variant="labelLarge" style={styles.sectionLabel}>{t('manager.home.todayShifts')}</Text>
              {data.shifts.length === 0 && <Text variant="bodySmall" style={styles.muted}>{t('manager.home.noShiftsToday')}</Text>}
              {data.shifts.map(shift => (
                <AccessibleActionRow key={shift.id}
                  accessibilityLabel={`${shift.employeeName}, ${shift.startTime} - ${shift.endTime}, ${shift.position ?? ''}, ${t(`employee.shift.status.${shift.status}`)}`}
                  accessibilityHint={t('accessibility.hints.openTimesheetDetails')}
                  onPress={() => navigation.navigate('TimesheetDetail', { shiftId: shift.id })}>
                  <View style={styles.miniShiftRow}>
                    <View style={styles.miniAvatar}><Text style={styles.miniAvatarText}>{shift.employeeName.charAt(0)}</Text></View>
                    <View style={styles.flex}>
                      <Text variant="bodyMedium" style={styles.bold}>{shift.employeeName}</Text>
                      <Text variant="bodySmall" style={styles.muted}>
                        {shift.startTime} - {shift.endTime}{shift.position ? ` · ${shift.position}` : ''}{locations.length > 1 ? ` · ${shift.locationName}` : ''}
                      </Text>
                    </View>
                    <StatusBadge label={t(`employee.shift.status.${shift.status}`)} variant={statusVariant(shift.status)} />
                  </View>
                </AccessibleActionRow>
              ))}
            </Card.Content>
          </Card>
        )}
        <View style={styles.spacer} />
      </ScrollView>
    </SafeAreaView>
  );
};

const Pin = () => <DecorativeIcon name="map-marker" size={14} color="#5F5F5F" />;
const SelectedPin = () => <DecorativeIcon name="map-marker" size={14} color="#1565C0" />;

const Stat = ({ value, label, warn }: { value: number; label: string; warn?: boolean }) => (
  <View style={styles.statItem}>
    <Text variant="displaySmall" style={styles.statValue}>{value}</Text>
    <Text style={[styles.statLabel, warn && styles.statWarn]}>{label}</Text>
  </View>
);

const ActionCard = ({ icon, color, count, title, body, onPress, disabled }: {
  icon: string; color: string; count: number; title: string; body: string; onPress: () => void; disabled?: boolean;
}) => (
  <AccessibleActionCard cardStyle={styles.actionCard} accessibilityLabel={title} accessibilityHint={body}
    disabled={disabled} accessibilityState={{ disabled: !!disabled }} onPress={onPress}>
    <View style={styles.actionContent}>
      <View>
        <MaterialCommunityIcons name={icon} size={28} color={color} />
        {count > 0 && <View style={styles.countBadge}><Text style={styles.countText}>{count}</Text></View>}
      </View>
      <View style={styles.flex}>
        <Text variant="titleMedium" style={styles.semibold}>{title}</Text>
        <Text variant="bodySmall" style={styles.muted}>{body}</Text>
      </View>
      <Text style={styles.actionArrow}>›</Text>
    </View>
  </AccessibleActionCard>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
  semibold: { fontWeight: '600' },
  muted: { color: '#5F5F5F' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontWeight: '700', color: '#1A1A1A' },
  subtitle: { color: '#9E9E9E' },
  bellBadge: { position: 'absolute', top: 0, right: 0, backgroundColor: '#C62828', borderRadius: 8, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
  bellBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  locationScroll: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  noLocation: { color: '#9E9E9E', paddingHorizontal: 20, paddingBottom: 8 },
  scroll: { paddingBottom: 16 },
  notice: { marginHorizontal: 16, marginVertical: 6 },
  statsCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 20, elevation: 4, backgroundColor: '#1565C0' },
  statsLabel: { color: 'rgba(255,255,255,0.7)', letterSpacing: 0, fontSize: 11, marginBottom: 12 },
  statsRow: { flexDirection: 'row', alignItems: 'center' },
  statItem: { flex: 1, alignItems: 'center' },
  statValue: { fontWeight: '700', color: '#FFFFFF' },
  statLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 2 },
  statWarn: { color: '#FFAB40' },
  statDivider: { width: 1, height: 40, backgroundColor: 'rgba(255,255,255,0.3)' },
  alertCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 14, elevation: 2 },
  alertCardLate: { backgroundColor: '#FFEBEE' },
  lateTitle: { color: '#C62828', fontWeight: '700' },
  lateBody: { color: '#C62828' },
  alertArrow: { fontSize: 24, color: '#C62828' },
  actionCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  actionContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  countBadge: { position: 'absolute', top: -4, right: -4, backgroundColor: '#C62828', borderRadius: 8, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  actionArrow: { fontSize: 24, color: '#BDBDBD' },
  scheduleCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 12 },
  miniShiftRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  miniAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#E3F2FD', alignItems: 'center', justifyContent: 'center' },
  miniAvatarText: { fontWeight: '700', color: '#1565C0' },
  spacer: { height: 32 },
});
