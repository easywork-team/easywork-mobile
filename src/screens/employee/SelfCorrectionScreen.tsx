import React, { useRef } from 'react';
import { View, StyleSheet, Alert, ScrollView } from 'react-native';
import { Text, Card, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { getShift, requestTimesheetCorrection, Shift } from '../../api/schedule';
import { randomId } from '../../api/ids';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { formatDay, splitMinutes } from '../../utils/dates';

type Props = {
  navigation: any;
  route: { params: { shiftId: string } };
};

const minutesBetween = (from: string | null | undefined, to: string | null | undefined) =>
  from && to ? Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000)) : null;

/** Auto-applied (buffer deducted) against geofence-recorded minutes, and the open window. */
export function correctionFacts(shift: Shift, now: Date) {
  const ts = shift.timesheet;
  const applied = ts?.durationMinutes ?? null;
  const recorded = minutesBetween(ts?.recordedClockInAt, ts?.recordedClockOutAt);
  const windowEnds = ts?.correctionWindowEndsAt ? Date.parse(ts.correctionWindowEndsAt) : null;
  const restorable = !!ts && ts.status === 'pending' && ts.autoApplied && recorded !== null;
  const remaining = windowEnds !== null ? Math.max(0, Math.floor((windowEnds - now.getTime()) / 60_000)) : 0;
  return { applied, recorded, restorable, withinWindow: restorable && remaining > 0, remaining };
}

export const SelfCorrectionScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const { shiftId } = route.params;
  const query = useQuery(signal => getShift(api, shiftId, signal), [api, shiftId]);
  const restore = useAction();
  const key = useRef(randomId());
  const shift = query.data;
  const facts = shift ? correctionFacts(shift, new Date()) : null;
  const format = (minutes: number | null) => minutes === null ? '—' : t('common.durationHoursMinutes', splitMinutes(minutes));

  const handleRestore = async () => {
    const updated = await restore.run(() => requestTimesheetCorrection(api, { mode: 'restore_geofence', shiftId }, key.current));
    if (!updated) return;
    Alert.alert(t('employee.selfCorrection.restoredTitle'), t('employee.selfCorrection.restoredBody', { duration: format(updated.durationMinutes) }));
    navigation.goBack();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.selfCorrection.title')}</Text>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!shift}>
          {shift && facts && <>
            <Card style={styles.shiftCard}>
              <Card.Content>
                <Text variant="bodySmall" style={styles.cardLabel}>{t('employee.shift.shift').toUpperCase()}</Text>
                <Text variant="titleMedium" style={styles.shiftLocation}>{shift.locationName}</Text>
                <Text variant="bodySmall" style={styles.shiftDate}>
                  {formatDay(shift.date, i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })}
                </Text>
              </Card.Content>
            </Card>

            <View style={styles.comparison}>
              <Card style={[styles.compCard, styles.autoCard]}>
                <Card.Content style={styles.compContent}>
                  <MaterialCommunityIcons name="lightning-bolt" size={28} color="#E65100" style={styles.compEmoji} />
                  <Text variant="labelSmall" style={[styles.compLabel, styles.autoText]}>{t('employee.selfCorrection.autoApplied').toUpperCase()}</Text>
                  <Text variant="headlineMedium" style={[styles.compValue, styles.autoText]}>{format(facts.applied)}</Text>
                  <Text variant="bodySmall" style={[styles.compNote, styles.autoText]}>{t('employee.selfCorrection.bufferDeducted')}</Text>
                </Card.Content>
              </Card>

              <View style={styles.vsContainer}>
                <Text style={styles.vsText}>{t('employee.selfCorrection.versus')}</Text>
              </View>

              <Card style={[styles.compCard, styles.actualCard]}>
                <Card.Content style={styles.compContent}>
                  <MaterialCommunityIcons name="shield-check" size={28} color="#2E7D32" style={styles.compEmoji} />
                  <Text variant="labelSmall" style={[styles.compLabel, styles.actualText]}>{t('employee.selfCorrection.actual').toUpperCase()}</Text>
                  <Text variant="headlineMedium" style={[styles.compValue, styles.actualText]}>{format(facts.recorded)}</Text>
                  <Text variant="bodySmall" style={[styles.compNote, styles.actualText]}>{t('employee.selfCorrection.geofenceRecorded')}</Text>
                </Card.Content>
              </Card>
            </View>

            <Card style={[styles.infoCard, facts.withinWindow ? styles.openCard : styles.closedCard]}>
              <Card.Content style={styles.infoContent}>
                <MaterialCommunityIcons name={facts.withinWindow ? 'clock-outline' : 'lock'} size={24} color={facts.withinWindow ? '#1565C0' : '#C62828'} />
                <View style={styles.infoCopy}>
                  <Text variant="bodyMedium" style={[styles.infoTitle, facts.withinWindow ? styles.openText : styles.closedText]}>
                    {facts.withinWindow
                      ? t('employee.selfCorrection.availableFor', { duration: format(facts.remaining) })
                      : t('employee.selfCorrection.windowClosed')}
                  </Text>
                  {facts.withinWindow && (
                    <Text variant="bodySmall" style={styles.infoBody}>{t('employee.selfCorrection.managerApprovalAfterWindow')}</Text>
                  )}
                </View>
              </Card.Content>
            </Card>

            <Text variant="bodySmall" style={styles.explanation}>{t('employee.selfCorrection.explanation')}</Text>
            <ApiErrorNotice error={restore.error} style={styles.notice} />

            {facts.withinWindow ? (
              <View style={styles.buttons}>
                <AppButton onPress={handleRestore} loading={restore.busy} disabled={restore.busy} icon="restore">
                  {t('employee.selfCorrection.restoreFullPeriod', { duration: format(facts.recorded) })}
                </AppButton>
                <AppButton variant="secondary" onPress={() => navigation.goBack()} disabled={restore.busy}>
                  {t('employee.selfCorrection.keepAutoApplied', { duration: format(facts.applied) })}
                </AppButton>
              </View>
            ) : (
              <AppButton onPress={() => navigation.navigate('EditRequest', { shiftId: shift.id })} icon="pencil">
                {t('employee.selfCorrection.requestManagerCorrection')}
              </AppButton>
            )}
          </>}
        </QueryBoundary>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16 },
  title: { fontWeight: '700', color: '#1A1A1A', marginBottom: 16 },
  shiftCard: { borderRadius: 14, backgroundColor: '#FFFFFF', marginBottom: 16, elevation: 1 },
  cardLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 4 },
  shiftLocation: { fontWeight: '700' },
  shiftDate: { color: '#5F5F5F' },
  comparison: { flexDirection: 'row', gap: 8, marginBottom: 16, alignItems: 'center' },
  compCard: { flex: 1, borderRadius: 14, elevation: 1 },
  autoCard: { backgroundColor: '#FFF3E0' },
  actualCard: { backgroundColor: '#E8F5E9' },
  compContent: { alignItems: 'center', paddingVertical: 8 },
  compEmoji: { marginBottom: 4 },
  compLabel: { letterSpacing: 0, fontSize: 10, marginBottom: 4 },
  compValue: { fontWeight: '700' },
  compNote: { textAlign: 'center' },
  autoText: { color: '#E65100' },
  actualText: { color: '#2E7D32' },
  vsContainer: { width: 32, alignItems: 'center' },
  vsText: { color: '#BDBDBD', fontWeight: '700', fontSize: 14 },
  infoCard: { borderRadius: 12, marginBottom: 16 },
  infoContent: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  infoCopy: { flex: 1 },
  infoTitle: { fontWeight: '600' },
  openCard: { backgroundColor: '#E3F2FD' },
  closedCard: { backgroundColor: '#FFEBEE' },
  openText: { color: '#1565C0' },
  closedText: { color: '#C62828' },
  infoBody: { color: '#1565C0' },
  explanation: { color: '#5F5F5F', lineHeight: 20, marginBottom: 24, textAlign: 'center' },
  notice: { marginBottom: 12 },
  buttons: { gap: 12 },
});
