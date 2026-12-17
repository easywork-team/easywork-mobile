import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, Linking, RefreshControl } from 'react-native';
import { Text, Card, useTheme, Snackbar } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { useAction, useQuery } from '../../api/hooks';
import { AttendanceAlert, listAttendanceAlerts, noteAttendanceAlert } from '../../api/schedule';
import { useWorkspace } from '../../runtime/WorkspaceContext';

/** Digits (and a leading +) for `tel:` and WhatsApp links. */
const dialable = (phone: string) => phone.replace(/[^\d+]/g, '');

/** Open late-arrival alerts of the last 24 hours; calling and WhatsApp stay device actions. */
export const LateArrivalsScreen: React.FC = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api } = useWorkspace();
  const query = useQuery(signal => listAttendanceAlerts(api, { alertStatus: 'open' }, signal), [api]);
  const note = useAction();
  const [snack, setSnack] = useState('');
  const alerts = query.data ?? [];

  const markNoted = async (alert: AttendanceAlert) => {
    const done = await note.run(() => noteAttendanceAlert(api, alert.id));
    if (!done) return;
    query.setData(previous => (previous ?? []).filter(item => item.id !== alert.id));
    setSnack(t('manager.lateArrivals.notedSnack'));
  };
  const open = (url: string) => { Linking.openURL(url).catch(() => setSnack(t('manager.lateArrivals.cannotOpen'))); };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom', 'left', 'right']}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('manager.lateArrivals.title')}</Text>
        <View style={styles.countBadge}><Text style={styles.countText}>{alerts.length}</Text></View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          <ApiErrorNotice error={note.error} style={styles.notice} />
          {query.data && alerts.length === 0 && (
            <View style={styles.empty}>
              <MaterialCommunityIcons name="check-circle" size={48} color="#2E7D32" style={styles.emptyIcon} />
              <Text variant="titleMedium" style={styles.emptyTitle}>{t('manager.lateArrivals.emptyTitle')}</Text>
              <Text variant="bodySmall" style={styles.muted}>{t('manager.lateArrivals.emptyBody')}</Text>
            </View>
          )}
          {alerts.map(alert => (
            <Card key={alert.id} style={styles.card} mode="elevated" elevation={1}>
              <Card.Content>
                <View style={styles.empRow}>
                  <View style={styles.avatar}><Text style={styles.avatarText}>{alert.employeeName.charAt(0)}</Text></View>
                  <View style={styles.empInfo}>
                    <Text variant="titleMedium" style={styles.bold}>{alert.employeeName}</Text>
                    <Text variant="bodySmall" style={styles.muted}>{[alert.position, alert.locationName].filter(Boolean).join(' · ')}</Text>
                  </View>
                  <View style={styles.lateTag}>
                    <Text style={styles.lateText}>{t('common.minutesValue', { sign: '+', count: alert.minutesLate })}</Text>
                  </View>
                </View>
                <View style={styles.infoRow}>
                  <View>
                    <Text variant="bodySmall" style={styles.infoLabel}>{t('manager.lateArrivals.scheduled')}</Text>
                    <Text variant="titleSmall" style={styles.bold}>{alert.scheduledStart}</Text>
                  </View>
                  <View>
                    <Text variant="bodySmall" style={styles.infoLabel}>{t('manager.lateArrivals.status')}</Text>
                    <Text variant="titleSmall" style={styles.statusText}>
                      {alert.clockIn ? t('manager.lateArrivals.statusValue.late_clock_in', { time: alert.clockIn }) : t('manager.lateArrivals.statusValue.not_registered')}
                    </Text>
                  </View>
                </View>
                <View style={styles.actionRow}>
                  <AppButton compact icon="phone" style={styles.contactBtn} disabled={!alert.phone}
                    onPress={() => alert.phone && open(`tel:${dialable(alert.phone)}`)}>
                    {t('manager.lateArrivals.call')}
                  </AppButton>
                  <AppButton variant="secondary" compact disabled={!alert.phone}
                    onPress={() => alert.phone && open(`whatsapp://send?phone=${dialable(alert.phone).replace(/^\+/, '')}`)}>
                    WhatsApp
                  </AppButton>
                  <AppButton variant="text" compact disabled={note.busy} onPress={() => markNoted(alert)}>{t('manager.lateArrivals.mark')}</AppButton>
                </View>
                {!alert.phone && <Text variant="bodySmall" style={styles.muted}>{t('manager.lateArrivals.noPhone')}</Text>}
              </Card.Content>
            </Card>
          ))}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScrollView>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={2000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  bold: { fontWeight: '700' },
  muted: { color: '#5F5F5F' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  title: { fontWeight: '700', color: '#1A1A1A', flex: 1 },
  countBadge: { backgroundColor: '#C62828', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  countText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  scroll: { paddingBottom: 16 },
  notice: { marginHorizontal: 16, marginVertical: 6 },
  card: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  empRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#C62828', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700', fontSize: 18 },
  empInfo: { flex: 1 },
  lateTag: { backgroundColor: '#FFEBEE', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  lateText: { color: '#C62828', fontWeight: '700', fontSize: 14 },
  infoRow: { flexDirection: 'row', gap: 16, marginBottom: 12 },
  infoLabel: { color: '#9E9E9E', marginBottom: 2 },
  statusText: { fontWeight: '700', color: '#C62828' },
  actionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  contactBtn: { flex: 1 },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { fontWeight: '600', color: '#2E7D32' },
  spacer: { height: 32 },
});
