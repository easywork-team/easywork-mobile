import React, { useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text, Card, Divider, Dialog, Portal, TextInput, useTheme, Snackbar } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { getShift, respondToShift } from '../../api/schedule';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { formatDay, localDay, splitMinutes } from '../../utils/dates';
import { statusVariant } from './MyScheduleScreen';

type Props = {
  navigation: any;
  route: { params: { shiftId: string } };
};

export const ShiftDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const { shiftId } = route.params;
  const query = useQuery(signal => getShift(api, shiftId, signal), [api, shiftId]);
  const response = useAction();
  const [declineVisible, setDeclineVisible] = useState(false);
  const [declineNote, setDeclineNote] = useState('');
  const [snack, setSnack] = useState('');
  const shift = query.data;

  const handleConfirm = async () => {
    const updated = await response.run(() => respondToShift(api, shiftId, { response: 'confirmed' }, randomId()));
    if (!updated) return;
    query.setData(updated);
    setSnack(t('employee.shift.confirmedBody'));
  };

  const handleDecline = async () => {
    const reason = declineNote.trim();
    if (reason.length < 10) return;
    const updated = await response.run(() => respondToShift(api, shiftId, { response: 'declined', reason }, randomId()));
    if (!updated) return;
    setDeclineVisible(false);
    setDeclineNote('');
    query.setData(updated);
    setSnack(t('employee.shift.declinedBody'));
  };

  const duration = shift?.durationMinutes != null
    ? t('common.durationHoursMinutes', splitMinutes(shift.durationMinutes))
    : shift ? t('common.durationHours', { count: shift.hours }) : '';
  const canRespond = shift?.status === 'scheduled' && shift.response === 'pending';
  const upcoming = shift ? shift.date >= localDay() : false;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!shift}>
          {shift && <>
            <Card style={styles.headerCard} mode="elevated" elevation={2}>
              <Card.Content>
                <View style={styles.badges}>
                  <StatusBadge label={t(`employee.shift.status.${shift.status}`)} variant={statusVariant(shift.status)} />
                  {shift.response !== 'pending' && shift.status === 'scheduled' && (
                    <StatusBadge label={t(`employee.shift.response.${shift.response}`)} variant={shift.response === 'confirmed' ? 'success' : 'error'} />
                  )}
                </View>
                <Text variant="headlineMedium" style={styles.location}>{shift.locationName}</Text>
                {shift.position ? <Text variant="titleMedium" style={styles.role}>{shift.position}</Text> : null}

                <Divider style={styles.divider} />

                <View style={styles.timeGrid}>
                  <InfoCell label={t('employee.shift.date')} value={formatDay(shift.date, i18n.language, { weekday: 'short', day: 'numeric', month: 'long' })} />
                  <InfoCell label={t('employee.shift.time')} value={`${shift.startTime} – ${shift.endTime}`} />
                  {shift.clockIn && <InfoCell label={t('employee.shift.clockIn')} value={shift.clockIn} />}
                  {shift.clockOut && <InfoCell label={t('employee.shift.clockOut')} value={shift.clockOut} />}
                  <InfoCell label={t('employee.shift.duration')} value={duration} />
                  <InfoCell label={t('employee.shift.coverage')} value={String(shift.coverage)} />
                </View>
              </Card.Content>
            </Card>

            <Card style={styles.earningsCard} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.shift.shiftEarnings').toUpperCase()}</Text>
                <Text variant="headlineMedium" style={styles.earningsAmount}>{t('common.currency')}{shift.earnings.toFixed(2)}</Text>
                {shift.overtimeMinutes > 0 && (
                  <View style={styles.overtimeRow}>
                    <MaterialCommunityIcons name="alert" size={16} color="#E65100" />
                    <Text variant="bodySmall" style={styles.overtimeText}>{t('employee.shift.overtimeReview', { count: shift.overtimeMinutes })}</Text>
                  </View>
                )}
              </Card.Content>
            </Card>

            {shift.flagReason && (
              <Card style={[styles.flagCard, styles.flagWarningCard]}>
                <Card.Content style={styles.flagContent}>
                  <MaterialCommunityIcons name="flag" size={24} color="#E65100" />
                  <View style={styles.flagText}>
                    <Text variant="labelMedium" style={styles.flagTitle}>{t(`employee.shift.flag.${shift.flagReason}`)}</Text>
                    <Text variant="bodySmall" style={styles.flagBody}>{shift.flagNote ?? t('employee.shift.managerReviewRequired')}</Text>
                  </View>
                </Card.Content>
              </Card>
            )}

            {(shift.declineReason || shift.timesheet?.decisionNote) && (
              <Card style={styles.flagCard}>
                <Card.Content>
                  <Text variant="labelMedium" style={styles.sectionLabel}>{t('employee.shift.note')}</Text>
                  <Text variant="bodyMedium">{shift.timesheet?.decisionNote ?? shift.declineReason}</Text>
                </Card.Content>
              </Card>
            )}
            <ApiErrorNotice error={response.error} style={styles.notice} />
          </>}
        </QueryBoundary>
        <View style={styles.scrollEnd} />
      </ScrollView>

      {shift?.status === 'active' && (
        <View style={styles.stickyFooter}>
          <AppButton onPress={() => navigation.navigate('ClockOutConfirmation', { shiftId: shift.id })} icon="clock-out" buttonColor="#C62828">
            {t('employee.shift.confirmClockOut')}
          </AppButton>
        </View>
      )}

      {shift?.status === 'scheduled' && upcoming && (
        <View style={styles.stickyFooter}>
          {canRespond && (
            <AppButton onPress={handleConfirm} icon="check" loading={response.busy} disabled={response.busy}>
              {t('employee.shift.confirmShift')}
            </AppButton>
          )}
          {shift.response !== 'declined' && (
            <AppButton variant="secondary" onPress={() => navigation.navigate('SwapRequest', { shiftId: shift.id })} icon="swap-horizontal" disabled={response.busy}>
              {t('employee.shift.requestSwap')}
            </AppButton>
          )}
          {canRespond && (
            <AppButton variant="text" onPress={() => setDeclineVisible(true)} textColor="#C62828" disabled={response.busy}>
              {t('employee.shift.declineShift')}
            </AppButton>
          )}
        </View>
      )}

      {shift?.status === 'auto_applied' && (
        <View style={styles.stickyFooter}>
          <AppButton onPress={() => navigation.navigate('SelfCorrection', { shiftId: shift.id })} icon="pencil">
            {t('employee.shift.correct')}
          </AppButton>
        </View>
      )}

      {shift?.status === 'pending_approval' && (
        <View style={styles.stickyFooter}>
          <AppButton variant="secondary" onPress={() => navigation.navigate('EditRequest', { shiftId: shift.id })} icon="pencil">
            {t('employee.selfCorrection.requestManagerCorrection')}
          </AppButton>
        </View>
      )}

      <Portal>
        <Dialog visible={declineVisible} onDismiss={() => setDeclineVisible(false)}>
          <Dialog.Title>{t('employee.shift.declineShift')}</Dialog.Title>
          <Dialog.Content>
            {shift && <Text variant="bodySmall" style={styles.dialogContext}>
              {shift.startTime} – {shift.endTime} · {formatDay(shift.date, i18n.language, { day: 'numeric', month: 'long' })}
            </Text>}
            <TextInput label={t('employee.shift.declineReason')} value={declineNote} onChangeText={setDeclineNote}
              multiline numberOfLines={3} mode="outlined" maxLength={500} />
            <ApiErrorNotice error={response.error} style={styles.notice} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setDeclineVisible(false)} disabled={response.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="text" onPress={handleDecline} loading={response.busy} disabled={response.busy || declineNote.trim().length < 10} textColor="#C62828">
              {t('employee.shift.decline')}
            </AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const InfoCell: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.timeCell}>
    <Text variant="bodySmall" style={styles.timeLabel}>{label}</Text>
    <Text variant="titleSmall" style={styles.timeValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingBottom: 16, paddingTop: 8 },
  headerCard: { marginHorizontal: 16, marginTop: 8, marginBottom: 8, borderRadius: 20, backgroundColor: '#FFFFFF' },
  badges: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  location: { fontWeight: '700', color: '#1A1A1A', marginTop: 12, marginBottom: 4 },
  role: { color: '#5F5F5F', marginBottom: 8 },
  divider: { marginVertical: 16 },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  timeCell: { minWidth: '45%' },
  timeLabel: { color: '#9E9E9E', marginBottom: 2 },
  timeValue: { fontWeight: '600', color: '#1A1A1A' },
  earningsCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  sectionLabel: { color: '#5F5F5F', letterSpacing: 0, fontSize: 11, marginBottom: 4 },
  earningsAmount: { fontWeight: '700', color: '#1565C0' },
  overtimeRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8 },
  overtimeText: { color: '#E65100', flex: 1 },
  flagCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 14, backgroundColor: '#FFFFFF' },
  flagWarningCard: { backgroundColor: '#FFF8E1' },
  flagContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flagText: { flex: 1 },
  flagTitle: { color: '#E65100', fontWeight: '600' },
  flagBody: { color: '#5F5F5F' },
  notice: { marginHorizontal: 16, marginTop: 8 },
  scrollEnd: { height: 16 },
  stickyFooter: {
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 10, backgroundColor: '#FFFFFF',
    borderTopWidth: 1, borderTopColor: '#F0F0F0', elevation: 8, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
  },
  dialogContext: { color: '#5F5F5F', marginBottom: 8 },
});
