import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, Divider, useTheme, Snackbar, Dialog, Portal } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { DetailRecoveryState } from '../../components/DetailRecoveryState';
import { isApiError } from '../../api/client';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { decideTimeOff, getTimeOff, listTimeOff, TimeOffType } from '../../api/schedule';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay } from '../../utils/dates';
import { validateRequiredNoteForm, validationResultToMessage } from '../../utils/validation';

type Props = {
  navigation: any;
  route: { params?: { requestId?: string } };
};

const typeIcon = (type: TimeOffType) => ({ vacation: 'beach', sick: 'medical-bag', personal: 'account', day_off: 'run' }[type]);

/**
 * A time-off request for the manager to decide. As a tab (no id) it works
 * through the pending queue; with an id it shows that request. Coverage
 * warnings come from the server: days where approval leaves the location short.
 */
export const TimeOffDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api, tenant } = useWorkspace();
  const requestedId = route.params?.requestId;
  const [decided, setDecided] = useState<string[]>([]);
  const [rejectVisible, setRejectVisible] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [snack, setSnack] = useState('');
  const action = useAction();

  const query = useQuery(async signal => {
    const pending = await listTimeOff(api, { status: 'pending' }, signal);
    const remaining = pending.filter(request => !decided.includes(request.id));
    const id = requestedId ?? remaining[0]?.id;
    return { pendingCount: remaining.length, request: id ? await getTimeOff(api, id, signal) : null };
  }, [api, requestedId, decided]);
  const role = tenant.role === 'owner' ? 'owner' : 'manager';

  if (requestedId && (isApiError(query.error, 404) || isApiError(query.error, 403))) {
    return <DetailRecoveryState kind={isApiError(query.error, 403) ? 'unauthorized' : 'notFound'} role={role} navigation={navigation} />;
  }

  const request = query.data?.request ?? null;
  const pending = request?.status === 'pending';
  const noteCheck = validateRequiredNoteForm({ note: rejectNote }, 5).note;

  const decide = async (decision: 'approve' | 'reject') => {
    if (!request) return;
    const result = await action.run(() => decideTimeOff(api, request.id, { decision, ...(decision === 'reject' ? { note: rejectNote.trim() } : {}) }, randomId()));
    if (!result) return;
    setRejectVisible(false); setRejectNote('');
    setSnack(decision === 'approve' ? t('manager.timeOff.approvedSnack', { type: t(`employee.timeOff.type.${result.type}`) }) : t('manager.timeOff.rejectedSnack'));
    if (requestedId) query.setData(previous => ({ pendingCount: Math.max((previous?.pendingCount ?? 1) - 1, 0), request: { ...request, ...result, coverageWarnings: [] } }));
    else setDecided(previous => [...previous, request.id]);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('manager.timeOff.title')}</Text>
        {query.data && query.data.pendingCount > 0 && <StatusBadge label={t('manager.timeOff.pendingCount', { count: query.data.pendingCount })} variant="warning" />}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          {query.data && !request && (
            <View style={styles.empty}>
              <MaterialCommunityIcons name="check-circle" size={48} color="#2E7D32" />
              <Text variant="titleMedium" style={styles.allReviewed}>{t('manager.timeOff.allReviewed')}</Text>
            </View>
          )}
          {request && <>
            <Card style={styles.card} mode="elevated" elevation={2}>
              <Card.Content>
                <View style={styles.empRow}>
                  <View style={styles.avatar}><Text style={styles.avatarText}>{request.employeeName.charAt(0)}</Text></View>
                  <View style={styles.flex}>
                    <Text variant="titleLarge" style={styles.bold}>{request.employeeName}</Text>
                    {request.submittedAt && (
                      <Text variant="bodySmall" style={styles.muted}>
                        {t('manager.timeOff.requestedAt', {
                          date: new Date(request.submittedAt).toLocaleString(i18n.language === 'ka' ? 'ka-GE' : i18n.language === 'ru' ? 'ru-RU' : 'en-US',
                            { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
                        })}
                      </Text>
                    )}
                    {request.locationName ? <Text variant="bodySmall" style={styles.muted}>{request.locationName}</Text> : null}
                  </View>
                  {!pending && <StatusBadge label={t(`employee.timeOff.status.${request.status}`)} variant={request.status === 'approved' ? 'success' : 'error'} />}
                </View>
              </Card.Content>
            </Card>

            <Card style={styles.card} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('manager.timeOff.requestDetails')}</Text>
                <View style={styles.typeRow}>
                  <MaterialCommunityIcons name={typeIcon(request.type)} size={28} color="#1565C0" />
                  <Text variant="headlineSmall">{t(`employee.timeOff.type.${request.type}`)}</Text>
                </View>
                <View style={styles.dateRow}>
                  <MaterialCommunityIcons name="calendar" size={24} color="#5F5F5F" />
                  <View>
                    <Text variant="titleMedium" style={styles.bold}>
                      {formatDay(request.startDate, i18n.language, { day: 'numeric', month: 'long' })}
                      {' - '}
                      {formatDay(request.endDate, i18n.language, { day: 'numeric', month: 'long', year: 'numeric' })}
                    </Text>
                    <Text variant="bodySmall" style={styles.muted}>{t('manager.timeOff.daysCount', { count: request.days })}</Text>
                  </View>
                </View>
                {request.note ? <>
                  <Divider style={styles.divider} />
                  <Text variant="bodySmall" style={styles.sectionLabel}>{t('manager.timeOff.note')}</Text>
                  <Text variant="bodyMedium">“{request.note}”</Text>
                </> : null}
                {request.managerNote ? <>
                  <Divider style={styles.divider} />
                  <Text variant="bodySmall" style={styles.sectionLabel}>{t('manager.timesheet.decisionNote')}</Text>
                  <Text variant="bodyMedium">{request.managerNote}</Text>
                </> : null}
              </Card.Content>
            </Card>

            {request.coverageWarnings.length > 0 && (
              <Card style={[styles.card, styles.warnCard]}>
                <Card.Content style={styles.warnContent}>
                  <MaterialCommunityIcons name="alert" size={24} color="#E65100" />
                  <View style={styles.flex}>
                    {request.coverageWarnings.map(warning => (
                      <Text key={warning.date} variant="bodySmall" style={styles.warnText}>
                        {t('manager.timeOff.coverageDay', {
                          date: formatDay(warning.date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }),
                          scheduled: warning.scheduled, required: warning.required,
                        })}
                      </Text>
                    ))}
                  </View>
                </Card.Content>
              </Card>
            )}

            <ApiErrorNotice error={action.error} />
            {pending ? (
              <View style={styles.actions}>
                <AppButton icon="check" onPress={() => decide('approve')} loading={action.busy && !rejectVisible} disabled={action.busy}>
                  {t('manager.approvals.approve')}
                </AppButton>
                <AppButton variant="destructive" icon="close" disabled={action.busy} onPress={() => { action.clearError(); setRejectVisible(true); }}>
                  {t('manager.approvals.reject')}
                </AppButton>
              </View>
            ) : requestedId ? (
              <AppButton variant="secondary" onPress={() => navigation.goBack()}>{t('common.back')}</AppButton>
            ) : null}
          </>}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScrollView>

      <Portal>
        <Dialog visible={rejectVisible} onDismiss={action.busy ? undefined : () => setRejectVisible(false)}>
          <Dialog.Title>{t('manager.timeOff.rejectDialogTitle')}</Dialog.Title>
          <Dialog.Content>
            <FormTextInput label={t('manager.approvals.requiredReason')} accessibilityLabel={t('manager.approvals.requiredReason')}
              value={rejectNote} onChangeText={setRejectNote} multiline numberOfLines={3} maxLength={500}
              errorText={rejectNote ? validationResultToMessage(noteCheck) : undefined} />
            <ApiErrorNotice error={action.error} style={styles.dialogError} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setRejectVisible(false)} disabled={action.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="destructive" onPress={() => decide('reject')} loading={action.busy} disabled={!noteCheck.valid}>
              {t('manager.approvals.reject')}
            </AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={2500}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  muted: { color: '#5F5F5F' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  title: { fontWeight: '700', color: '#1A1A1A', flex: 1 },
  scroll: { padding: 16, gap: 12 },
  card: { borderRadius: 16, backgroundColor: '#FFFFFF' },
  warnCard: { backgroundColor: '#FFF3E0' },
  warnContent: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  warnText: { color: '#E65100' },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 8 },
  empRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 22, fontWeight: '700' },
  typeRow: { marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  divider: { marginVertical: 12 },
  actions: { gap: 12 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 64, gap: 16 },
  allReviewed: { fontWeight: '700', color: '#2E7D32' },
  dialogError: { marginTop: 8 },
  spacer: { height: 32 },
});
