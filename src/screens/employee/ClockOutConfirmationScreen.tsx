import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, Alert } from 'react-native';
import { Text, Card, Divider, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { getShift, recordClockEvent, Shift, submitTimesheet } from '../../api/schedule';
import { randomId } from '../../api/ids';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { clockOf, formatDay, splitMinutes } from '../../utils/dates';
import { coordinateFields, Coordinates, currentCoordinates } from '../../geofence/location';

type Props = {
  navigation: any;
  route: { params: { shiftId: string } };
};

const ADJUSTMENT_LIMIT = 15;

/** The clock-out the server will use: the recorded one if any, otherwise now. */
export function clockOutBase(shift: Shift, now: Date): Date {
  const recorded = shift.timesheet?.recordedClockOutAt ?? shift.timesheet?.clockOutAt;
  return recorded ? new Date(recorded) : now;
}

export const ClockOutConfirmationScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const { shiftId } = route.params;
  const query = useQuery(signal => getShift(api, shiftId, signal), [api, shiftId]);
  const submit = useAction();
  const [adjustment, setAdjustment] = useState(0);
  const [now, setNow] = useState(() => new Date());
  // Keys are fixed per attempt so a retry after a lost response never records twice.
  const clockOutAttempt = useRef<{ key: string; deviceEventId: string; occurredAt: string; coordinates: Coordinates | null } | null>(null);
  const submitAttempt = useRef<{ adjustment: number; key: string } | null>(null);
  const shift = query.data;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const base = shift ? clockOutBase(shift, now) : now;
  const adjustedOut = new Date(base.getTime() + adjustment * 60_000);
  const clockInAt = shift?.timesheet?.clockInAt ? new Date(shift.timesheet.clockInAt) : null;
  const totalMinutes = clockInAt ? Math.max(0, Math.round((adjustedOut.getTime() - clockInAt.getTime()) / 60_000)) : 0;
  const overtimeMinutes = shift ? totalMinutes - Math.round(shift.hours * 60) : 0;
  const confirmBy = shift?.timesheet?.autoApplied ? shift.timesheet.confirmationWindowEndsAt : null;
  const sourceLabel = (source: string | null | undefined) => t(source === 'geofence' ? 'employee.shift.geofence' : 'employee.shift.manual');

  const handleSubmit = async () => {
    if (!shift) return;
    const result = await submit.run(async () => {
      if (shift.timesheet?.status === 'open' && !shift.timesheet.clockOutAt) {
        clockOutAttempt.current ??= {
          key: randomId(), deviceEventId: randomId(), occurredAt: new Date().toISOString(), coordinates: await currentCoordinates(),
        };
        const attempt = clockOutAttempt.current;
        const clocked = await recordClockEvent(api, shift.id, {
          kind: 'out', source: 'manual', deviceEventId: attempt.deviceEventId, occurredAt: attempt.occurredAt,
          ...coordinateFields(attempt.coordinates),
        }, attempt.key);
        query.setData(clocked.shift);
      }
      if (!submitAttempt.current || submitAttempt.current.adjustment !== adjustment) submitAttempt.current = { adjustment, key: randomId() };
      return submitTimesheet(api, shift.id, adjustment, submitAttempt.current.key);
    });
    if (!result) return;
    Alert.alert(t('employee.clockOut.submittedTitle'), t('employee.clockOut.submittedBody'));
    navigation.popToTop();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.clockOut.title')}</Text>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!shift}>
          {shift && <>
            <Card style={styles.mainCard} mode="elevated" elevation={2}>
              <Card.Content>
                <View style={styles.locationRow}>
                  <MaterialCommunityIcons name="map-marker" size={16} color="#5F5F5F" />
                  <Text variant="bodyMedium" style={styles.locationText}>{shift.locationName}</Text>
                </View>
                <Text variant="bodySmall" style={styles.dateText}>
                  {formatDay(shift.date, i18n.language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                </Text>

                <Divider style={styles.divider} />

                <View style={styles.timeRow}>
                  <View style={styles.timeBlock}>
                    <Text variant="bodySmall" style={styles.label}>{t('employee.shift.clockIn')}</Text>
                    <Text variant="headlineMedium" style={styles.timeValue}>{shift.clockIn ?? '—'}</Text>
                    <View style={styles.sourceTag}>
                      <View style={styles.sourceRow}>
                        <MaterialCommunityIcons name="map-marker-radius" size={11} color="#1565C0" />
                        <Text style={styles.sourceText}>{sourceLabel(shift.timesheet?.clockInSource)}</Text>
                      </View>
                    </View>
                  </View>
                  <View style={styles.arrow}>
                    <Text style={styles.arrowText}>→</Text>
                  </View>
                  <View style={styles.timeBlock}>
                    <Text variant="bodySmall" style={styles.label}>{t('employee.shift.clockOut')}</Text>
                    <Text variant="headlineMedium" style={[styles.timeValue, styles.clockOutValue]}>{clockOf(adjustedOut)}</Text>
                    <View style={styles.sourceTag}>
                      <View style={styles.sourceRow}>
                        <MaterialCommunityIcons name="map-marker-radius" size={11} color="#1565C0" />
                        <Text style={styles.sourceText}>{sourceLabel(shift.timesheet?.clockOutSource)}</Text>
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.durationBox}>
                  <Text variant="bodySmall" style={styles.label}>{t('employee.shift.total')}</Text>
                  <Text variant="headlineLarge" style={styles.duration}>
                    {t('common.durationHoursMinutes', splitMinutes(totalMinutes))}
                  </Text>
                </View>

                <View style={styles.adjustRow}>
                  <Text variant="bodyMedium" style={styles.adjustLabel}>{t('employee.clockOut.adjustment')}</Text>
                  <View style={styles.stepper}>
                    <AppButton variant="secondary" compact accessibilityLabel={t('employee.clockOut.earlier')}
                      disabled={adjustment <= -ADJUSTMENT_LIMIT || submit.busy} onPress={() => setAdjustment(Math.max(-ADJUSTMENT_LIMIT, adjustment - 5))}>
                      -5
                    </AppButton>
                    <Text style={styles.stepValue} accessibilityLiveRegion="polite">
                      {t('common.minutesValue', { count: adjustment, sign: adjustment > 0 ? '+' : '' })}
                    </Text>
                    <AppButton variant="secondary" compact accessibilityLabel={t('employee.clockOut.later')}
                      disabled={adjustment >= ADJUSTMENT_LIMIT || submit.busy} onPress={() => setAdjustment(Math.min(ADJUSTMENT_LIMIT, adjustment + 5))}>
                      +5
                    </AppButton>
                  </View>
                </View>
              </Card.Content>
            </Card>

            {overtimeMinutes > 0 && (
              <Card style={[styles.flagCard, styles.overtimeCard]}>
                <Card.Content style={styles.flagContent}>
                  <MaterialCommunityIcons name="alert" size={20} color="#E65100" />
                  <Text variant="bodySmall" style={styles.overtimeText}>{t('employee.shift.overtimeReview', { count: overtimeMinutes })}</Text>
                </Card.Content>
              </Card>
            )}

            <Card style={[styles.flagCard, styles.infoCard]}>
              <Card.Content style={styles.flagContent}>
                <MaterialCommunityIcons name="information" size={20} color="#1565C0" />
                <Text variant="bodySmall" style={styles.infoText}>
                  {confirmBy
                    ? t('employee.clockOut.confirmBy', { time: clockOf(new Date(confirmBy)) })
                    : t('employee.clockOut.manualNotice')}
                </Text>
              </Card.Content>
            </Card>

            <ApiErrorNotice error={submit.error} style={styles.notice} />
            <AppButton onPress={handleSubmit} loading={submit.busy} disabled={submit.busy || !clockInAt} style={styles.submitBtn} icon="send">
              {t('employee.clockOut.submitTimesheet')}
            </AppButton>
          </>}
        </QueryBoundary>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16 },
  title: { fontWeight: '700', color: '#1A1A1A', marginBottom: 16 },
  mainCard: { borderRadius: 20, backgroundColor: '#FFFFFF', marginBottom: 12 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  locationText: { color: '#1A1A1A', fontWeight: '500' },
  sourceRow: { flexDirection: 'row', alignItems: 'center' },
  dateText: { color: '#5F5F5F', marginBottom: 8 },
  divider: { marginVertical: 16 },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  timeBlock: { alignItems: 'center', flex: 1 },
  arrow: { paddingHorizontal: 8 },
  arrowText: { fontSize: 24, color: '#BDBDBD' },
  label: { color: '#9E9E9E', marginBottom: 4 },
  timeValue: { fontWeight: '700', color: '#1A1A1A' },
  clockOutValue: { color: '#1565C0' },
  sourceTag: { backgroundColor: '#E3F2FD', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, marginTop: 4 },
  sourceText: { fontSize: 11, color: '#1565C0' },
  durationBox: { alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F0F0F0' },
  duration: { fontWeight: '700', color: '#1A1A1A' },
  adjustRow: { marginTop: 16 },
  adjustLabel: { color: '#5F5F5F', marginBottom: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  stepValue: { fontSize: 16, fontWeight: '600', color: '#1A1A1A', minWidth: 60, textAlign: 'center' },
  flagCard: { borderRadius: 12, marginBottom: 10 },
  overtimeCard: { backgroundColor: '#FFF3E0' },
  infoCard: { backgroundColor: '#E3F2FD' },
  flagContent: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  overtimeText: { color: '#E65100', flex: 1 },
  infoText: { color: '#1565C0', flex: 1 },
  notice: { marginBottom: 10 },
  submitBtn: { borderRadius: 14, marginTop: 8 },
});
