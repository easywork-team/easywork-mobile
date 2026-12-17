import React, { useState } from 'react';
import { View, StyleSheet, RefreshControl } from 'react-native';
import { Text, Card, Snackbar, TextInput, Dialog, Portal } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AccessibleActionRow, AccessibleChip, AppButton } from '../../components/accessibility/AccessibleControls';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { EmptyState, Screen, ScreenHeader, ScreenScrollView } from '../../ui';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { getAvailability, listShifts, replaceAvailability, Shift, ShiftStatus } from '../../api/schedule';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { addDays, dayToDate, formatDay, localDay, mondayOf, weekDays } from '../../utils/dates';

type Props = { navigation: any };
type WeekFilter = 'current' | 'next' | 'past';

export const statusVariant = (status: ShiftStatus) => {
  switch (status) {
    case 'approved': return 'success';
    case 'pending_approval': return 'warning';
    case 'auto_applied': return 'warning';
    case 'active': return 'info';
    case 'rejected': return 'error';
    default: return 'default';
  }
};

/** Splits shifts into this week, next weeks and history (newest first). */
export function filterShifts(shifts: Shift[], filter: WeekFilter, today: string): Shift[] {
  const monday = mondayOf(today);
  const nextMonday = addDays(monday, 7);
  if (filter === 'current') return shifts.filter(shift => shift.date >= monday && shift.date < nextMonday);
  if (filter === 'next') return shifts.filter(shift => shift.date >= nextMonday);
  return shifts.filter(shift => shift.date < monday).reverse();
}

export const MyScheduleScreen: React.FC<Props> = ({ navigation }) => {
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const today = localDay();
  const monday = mondayOf(today);
  const nextMonday = addDays(monday, 7);
  const [weekFilter, setWeekFilter] = useState<WeekFilter>('current');
  const [showPrefsDialog, setShowPrefsDialog] = useState(false);
  const [prefNote, setPrefNote] = useState('');
  const [prefDays, setPrefDays] = useState<string[]>([]);
  const [snack, setSnack] = useState('');
  const preferences = useAction();
  const loadingPreferences = useAction();

  const query = useQuery(signal => listShifts(api, { from: addDays(monday, -28), to: addDays(monday, 27) }, signal), [api, monday]);
  const filteredShifts = filterShifts(query.data ?? [], weekFilter, today);

  const range = (start: string) => `${formatDay(start, i18n.language, { day: 'numeric', month: 'short' })} – ${formatDay(addDays(start, 6), i18n.language, { day: 'numeric', month: 'short' })}`;
  const formatShortDate = (date: string) => formatDay(date, i18n.language, { weekday: 'short', day: 'numeric' });
  const formatMonth = (date: string) => formatDay(date, i18n.language, { month: 'short' });

  const toggleDay = (date: string) => {
    setPrefDays(prev => prev.includes(date) ? prev.filter(day => day !== date) : [...prev, date]);
  };

  const openPreferences = async () => {
    preferences.clearError();
    const current = await loadingPreferences.run(() => getAvailability(api, nextMonday));
    if (!current) return;
    setPrefDays(current.preferredDays);
    setPrefNote(current.note);
    setShowPrefsDialog(true);
  };

  const handleSubmitPrefs = async () => {
    // PUT replaces the whole week, so keep the slots already chosen on the availability grid.
    const saved = await preferences.run(async () => {
      const current = await getAvailability(api, nextMonday);
      return replaceAvailability(api, nextMonday, {
        preferredDays: [...prefDays].sort(),
        slots: current.slots.filter(slot => slot.state === 'confirmed').map(slot => ({ date: slot.date, slotIndex: slot.slotIndex })),
        note: prefNote.trim(),
      });
    });
    if (!saved) return;
    setShowPrefsDialog(false);
    setSnack(t('employee.schedule.preferencesSent'));
  };

  return (
    <Screen style={styles.container}>
      <ScreenHeader
        title={t('employee.schedule.title')}
        titleStyle={styles.title}
        style={styles.header}
        right={(
          <AppButton variant="secondary" compact icon="calendar-plus" onPress={() => navigation.navigate('TimeOffRequest')}>
            {t('employee.schedule.timeOff')}
          </AppButton>
        )}
      />

      <View style={styles.confirmShiftBanner}>
        <View style={styles.confirmShiftLeft}>
          <MaterialCommunityIcons name="clipboard-list" size={22} color="#283593" />
        </View>
        <View style={styles.flex}>
          <Text variant="titleSmall" style={styles.bannerTitle}>
            {t('employee.schedule.confirmBannerTitle', { range: range(nextMonday) })}
          </Text>
          <Text variant="bodySmall" style={styles.bannerBody}>{t('employee.schedule.confirmBannerBody')}</Text>
        </View>
        <AppButton compact onPress={() => navigation.navigate('ConfirmShiftAvailability', { weekStart: nextMonday })}
          buttonColor="#3949AB" style={styles.bannerButton}>
          {t('common.open')}
        </AppButton>
      </View>

      <View style={styles.filterRow}>
        {(['current', 'next', 'past'] as const).map(filter => (
          <AccessibleChip key={filter} selected={weekFilter === filter} onPress={() => setWeekFilter(filter)}>
            {t(`employee.schedule.filter.${filter}`)}
          </AccessibleChip>
        ))}
      </View>

      <ScreenScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          {filteredShifts.length === 0 && (
            <EmptyState
              icon="calendar"
              iconSize={48}
              iconColor="#BDBDBD"
              iconStyle={styles.emptyEmoji}
              style={styles.empty}
              title={t('employee.schedule.emptyTitle')}
              titleStyle={styles.emptyText}
              description={t('employee.schedule.emptyBody')}
              descriptionStyle={styles.emptyBody}
            />
          )}

          {filteredShifts.map(shift => (
            <AccessibleActionRow
              key={shift.id}
              accessibilityLabel={`${formatShortDate(shift.date)}, ${shift.startTime} - ${shift.endTime}, ${shift.locationName}, ${t(`employee.shift.status.${shift.status}`)}`}
              accessibilityHint={t('accessibility.hints.openShiftDetails')}
              onPress={() => navigation.navigate('ShiftDetail', { shiftId: shift.id })}>
              <Card style={styles.shiftCard} mode="elevated" elevation={1}>
                <Card.Content>
                  <View style={styles.shiftHeader}>
                    <View style={styles.dateBadge}>
                      <Text style={styles.dateText}>{dayToDate(shift.date).getDate()}</Text>
                      <Text style={styles.monthText}>{formatMonth(shift.date)}</Text>
                    </View>
                    <View style={styles.shiftInfo}>
                      <Text variant="titleMedium" style={styles.shiftTime}>{shift.startTime} - {shift.endTime}</Text>
                      <Text variant="bodySmall" style={styles.shiftLocation}>{shift.locationName}</Text>
                      <View style={styles.badgeRow}>
                        <StatusBadge label={t(`employee.shift.status.${shift.status}`)} variant={statusVariant(shift.status)} />
                        {shift.status === 'scheduled' && shift.response !== 'pending' && (
                          <StatusBadge label={t(`employee.shift.response.${shift.response}`)} variant={shift.response === 'confirmed' ? 'success' : 'error'} />
                        )}
                        {shift.autoApplied && <StatusBadge label={t('employee.schedule.auto')} variant="warning" />}
                      </View>
                    </View>
                    <View style={styles.earningsBadge}>
                      <Text variant="titleSmall" style={styles.earnings}>{t('common.currency')}{shift.earnings.toFixed(0)}</Text>
                      {shift.position ? <Text variant="bodySmall" style={styles.muted}>{shift.position}</Text> : null}
                    </View>
                  </View>

                  {shift.status === 'scheduled' && shift.response === 'pending' && shift.date >= today && (
                    <View style={styles.actionRow}>
                      <AppButton compact onPress={() => navigation.navigate('ShiftDetail', { shiftId: shift.id })} style={styles.confirmBtn}>
                        {t('employee.shift.confirmShift')}
                      </AppButton>
                      <AppButton variant="secondary" compact onPress={() => navigation.navigate('SwapRequest', { shiftId: shift.id })}>
                        {t('employee.schedule.swap')}
                      </AppButton>
                    </View>
                  )}
                </Card.Content>
              </Card>
            </AccessibleActionRow>
          ))}

          {weekFilter === 'next' && (
            <Card style={[styles.prefsCard, styles.indigo]} mode="elevated" elevation={1}>
              <Card.Content style={styles.prefsContent}>
                <View style={styles.flex}>
                  <Text variant="titleSmall" style={styles.prefsTitle}>{t('employee.schedule.preferencesTitle', { range: range(nextMonday) })}</Text>
                  <Text variant="bodySmall" style={styles.prefsBody}>{t('employee.schedule.preferencesBody')}</Text>
                </View>
                <AppButton compact onPress={openPreferences} loading={loadingPreferences.busy} buttonColor="#3949AB">
                  {t('employee.schedule.submitPreferences')}
                </AppButton>
              </Card.Content>
            </Card>
          )}
          {loadingPreferences.error ? <ApiErrorNotice error={loadingPreferences.error} onRetry={openPreferences} style={styles.prefsCard} /> : null}
        </QueryBoundary>
        <View style={styles.bottomSpacer} />
      </ScreenScrollView>

      <Portal>
        <Dialog visible={showPrefsDialog} onDismiss={() => setShowPrefsDialog(false)}>
          <Dialog.Title>{t('employee.schedule.preferencesTitle', { range: range(nextMonday) })}</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodySmall" style={styles.prompt}>{t('employee.schedule.preferencesPrompt')}</Text>
            <View style={styles.daysRow}>
              {weekDays(nextMonday).map(date => (
                <AccessibleChip key={date} selected={prefDays.includes(date)} accessibilityLabel={formatShortDate(date)} onPress={() => toggleDay(date)}>
                  {formatShortDate(date)}
                </AccessibleChip>
              ))}
            </View>
            <TextInput label={t('employee.schedule.noteOptional')} value={prefNote} onChangeText={setPrefNote}
              mode="outlined" multiline numberOfLines={2} maxLength={500} style={styles.noteInput} />
            <ApiErrorNotice error={preferences.error} style={styles.dialogError} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setShowPrefsDialog(false)} disabled={preferences.busy}>{t('common.cancel')}</AppButton>
            <AppButton onPress={handleSubmitPrefs} loading={preferences.busy} disabled={preferences.busy || prefDays.length === 0}>
              {t('common.submit')}
            </AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </Screen>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12,
  },
  title: { ...typography.screenTitle, flex: 1 },
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, paddingBottom: 8 },
  scroll: { paddingBottom: 16 },
  shiftCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: radii.lg, backgroundColor: colors.surface },
  shiftHeader: { flexDirection: 'row', gap: 12 },
  dateBadge: {
    width: 48, height: 56, borderRadius: radii.md, backgroundColor: colors.surfaceInfo,
    alignItems: 'center', justifyContent: 'center',
  },
  dateText: { fontSize: 20, fontWeight: '700', color: colors.primary, lineHeight: 24 },
  monthText: { fontSize: 11, color: colors.primary, fontWeight: '600' },
  shiftInfo: { flex: 1 },
  shiftTime: { fontWeight: '700', color: colors.textPrimary },
  shiftLocation: { color: colors.textSecondary, marginBottom: spacing.xs },
  badgeRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  earningsBadge: { alignItems: 'flex-end', justifyContent: 'flex-start' },
  earnings: { color: colors.primary, fontWeight: '700' },
  muted: { color: colors.textSecondary },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  confirmBtn: { flex: 1 },
  confirmShiftBanner: {
    flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 10, borderRadius: radii.lg, backgroundColor: '#E8EAF6',
    padding: spacing.md, gap: spacing.md, elevation: 1, shadowColor: '#3949AB', shadowOpacity: 0.1, shadowRadius: 4,
  },
  confirmShiftLeft: { justifyContent: 'center' },
  bannerTitle: { color: '#283593', fontWeight: '700' },
  bannerBody: { color: '#3949AB', marginTop: 2 },
  bannerButton: { borderRadius: 10 },
  prefsCard: { marginHorizontal: spacing.lg, marginVertical: 6, borderRadius: radii.lg },
  indigo: { backgroundColor: '#E8EAF6' },
  prefsContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  prefsTitle: { color: '#3949AB', fontWeight: '600' },
  prefsBody: { color: '#3949AB', marginTop: 2 },
  prompt: { color: colors.textSecondary, marginBottom: 12 },
  daysRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  noteInput: { marginTop: 12 },
  dialogError: { marginTop: 12 },
  empty: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 32 },
  emptyEmoji: { marginBottom: 16 },
  emptyText: { fontWeight: '600', color: colors.textPrimary, marginBottom: spacing.sm, textAlign: 'center' },
  emptyBody: { color: colors.textSecondary, textAlign: 'center' },
  bottomSpacer: { height: 80 },
});
