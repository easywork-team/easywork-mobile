import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, useWindowDimensions, Alert, RefreshControl } from 'react-native';
import { Text, Card, useTheme, Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { validateTimeOffForm, validationResultToMessage } from '../../utils/validation';
import { AccessibleChip, AppButton } from '../../components/accessibility/AccessibleControls';
import { colors, radii, spacing } from '../../theme/tokens';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { cancelTimeOff, listTimeOff, requestTimeOff, TimeOffRequest, TimeOffType } from '../../api/schedule';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';
import { EmptyState } from '../../ui';
import { addDays, formatDay, localDay } from '../../utils/dates';

type Props = { navigation: any; route?: { params?: { mode?: 'history' } } };

export const typeIcon = (type: TimeOffType) => ({ vacation: 'beach', sick: 'medical-bag', personal: 'account', day_off: 'run' }[type]);
const typeIconColor = (type: TimeOffType) => ({ vacation: '#1565C0', sick: '#C62828', personal: '#5F5F5F', day_off: '#2E7D32' }[type]);
const statusVariant = (status: TimeOffRequest['status']) =>
  ({ pending: 'warning', approved: 'success', rejected: 'error', cancelled: 'default' } as const)[status];

export const getTimeOffLayout = (width: number) => ({
  compact: width < 380,
  dateFieldsStacked: width < 380,
});

/** Request form shared by Time off and Requests; resolves with the created request. */
export function TimeOffRequestForm({ types, onCreated, children }: {
  types: TimeOffType[];
  onCreated: (request: TimeOffRequest) => void;
  children?: (type: TimeOffType) => React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const layout = getTimeOffLayout(width);
  const { t } = useTranslation();
  const { api } = useWorkspace();
  const tomorrow = addDays(localDay(), 1);
  const [type, setType] = useState<TimeOffType>(types[0]);
  const [startDate, setStartDate] = useState(tomorrow);
  const [endDate, setEndDate] = useState(tomorrow);
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const create = useAction();

  const formErrors = validateTimeOffForm({ startDate, endDate, note });
  const canSubmit = formErrors.startDate.valid && formErrors.endDate.valid && formErrors.note.valid && !create.busy;
  const showError = (field: keyof typeof formErrors) =>
    (submitted || touched[field] ? validationResultToMessage(formErrors[field]) : undefined) ?? fieldError(create.error, field);

  const handleSubmit = async () => {
    setSubmitted(true);
    if (!canSubmit) return;
    const request = await create.run(() => requestTimeOff(api, { type, startDate: startDate.trim(), endDate: endDate.trim(), note: note.trim() }, randomId()));
    if (!request) return;
    setNote(''); setSubmitted(false); setTouched({});
    onCreated(request);
  };

  return (
    <>
      <Card style={styles.typeCard} mode="elevated" elevation={1}>
        <Card.Content>
          <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.timeOff.typeLabel').toUpperCase()}</Text>
          <View style={[styles.typeRow, layout.compact && styles.typeRowCompact]}>
            {types.map(option => (
              <AccessibleChip
                key={option}
                selected={type === option}
                onPress={() => setType(option)}
                accessibilityLabel={t(`employee.timeOff.type.${option}`)}
                style={[styles.typeOption, layout.compact && styles.typeOptionCompact]}
                textStyle={styles.typeLabel}>
                <MaterialCommunityIcons name={typeIcon(option)} size={20} color={type === option ? typeIconColor(option) : '#9E9E9E'} />
                {' '}{t(`employee.timeOff.type.${option}`)}
              </AccessibleChip>
            ))}
          </View>
        </Card.Content>
      </Card>

      {children?.(type)}

      <Card style={styles.dateCard} mode="elevated" elevation={1}>
        <Card.Content>
          <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.timeOff.period').toUpperCase()}</Text>
          <View style={[styles.dateRow, layout.dateFieldsStacked && styles.dateRowStacked]}>
            <View style={styles.dateField}>
              <Text variant="bodySmall" style={styles.dateLabel}>{t('employee.timeOff.start')}</Text>
              <FormTextInput value={startDate} onChangeText={setStartDate} onBlur={() => setTouched(prev => ({ ...prev, startDate: true }))}
                accessibilityLabel={t('employee.timeOff.start')} style={styles.dateInput} placeholder={t('employee.timeOff.datePlaceholder')}
                dense errorText={showError('startDate')} />
            </View>
            <View style={styles.dateField}>
              <Text variant="bodySmall" style={styles.dateLabel}>{t('employee.timeOff.end')}</Text>
              <FormTextInput value={endDate} onChangeText={setEndDate} onBlur={() => setTouched(prev => ({ ...prev, endDate: true }))}
                accessibilityLabel={t('employee.timeOff.end')} style={styles.dateInput} placeholder={t('employee.timeOff.datePlaceholder')}
                dense errorText={showError('endDate')} />
            </View>
          </View>
        </Card.Content>
      </Card>

      <Card style={styles.noteCard} mode="elevated" elevation={1}>
        <Card.Content>
          <FormTextInput label={t('employee.timeOff.noteOptional')} value={note} onChangeText={setNote}
            onBlur={() => setTouched(prev => ({ ...prev, note: true }))} multiline numberOfLines={3} maxLength={500}
            style={styles.noteInput} errorText={showError('note')} />
        </Card.Content>
      </Card>

      <ApiErrorNotice error={create.error} />
      <AppButton onPress={handleSubmit} loading={create.busy} disabled={!canSubmit} accessibilityState={{ disabled: !canSubmit }} icon="send">
        {t('employee.timeOff.submitRequest')}
      </AppButton>
    </>
  );
}

/** The employee's requests with status, manager note and cancellation of pending ones. */
export function TimeOffRequestList({ requests, onChanged, onResubmit }: {
  requests: TimeOffRequest[]; onChanged: () => void; onResubmit?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const cancel = useAction();

  const confirmCancel = (request: TimeOffRequest) => Alert.alert(t('employee.timeOff.cancelTitle'), t('employee.timeOff.cancelBody'), [
    { text: t('common.back'), style: 'cancel' },
    {
      text: t('employee.timeOff.cancelRequest'), style: 'destructive', onPress: () => {
        cancel.run(async () => { await cancelTimeOff(api, request.id); return true; }).then(done => { if (done) onChanged(); });
      },
    },
  ]);

  if (requests.length === 0) {
    return <EmptyState icon="clipboard-list" iconColor="#BDBDBD" style={styles.empty} title={t('employee.requests.empty')} />;
  }
  return (
    <>
      <ApiErrorNotice error={cancel.error} />
      {requests.map(request => (
        <Card key={request.id} style={styles.requestCard} mode="elevated" elevation={1}>
          <Card.Content>
            <View style={styles.requestHeader}>
              <MaterialCommunityIcons name={typeIcon(request.type)} size={28} color={typeIconColor(request.type)} />
              <View style={styles.requestInfo}>
                <Text variant="titleMedium" style={styles.requestType}>{t(`employee.timeOff.type.${request.type}`)}</Text>
                <Text variant="bodySmall" style={styles.requestDates}>
                  {formatDay(request.startDate, i18n.language, { day: 'numeric', month: 'short' })}
                  {' – '}
                  {formatDay(request.endDate, i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
                {request.note ? <Text variant="bodySmall" style={styles.requestNote}>{request.note}</Text> : null}
              </View>
              <StatusBadge label={t(`employee.timeOff.status.${request.status}`)} variant={statusVariant(request.status)} />
            </View>
            {request.managerNote ? (
              <View style={styles.managerNote}>
                <View style={styles.managerNoteRow}>
                  <MaterialCommunityIcons name="message-reply-text" size={14} color="#5F5F5F" />
                  <Text variant="bodySmall" style={styles.managerNoteText}>{request.managerNote}</Text>
                </View>
              </View>
            ) : null}
            {request.status === 'pending' && (
              <AppButton variant="destructive" compact onPress={() => confirmCancel(request)} disabled={cancel.busy} style={styles.resubmitBtn}>
                {t('employee.timeOff.cancelRequest')}
              </AppButton>
            )}
            {request.status === 'rejected' && onResubmit && (
              <AppButton variant="secondary" compact onPress={onResubmit} style={styles.resubmitBtn}>
                {t('employee.timeOff.resubmit')}
              </AppButton>
            )}
          </Card.Content>
        </Card>
      ))}
    </>
  );
}

export function TimeOffHistoryScreen({ navigation }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api } = useWorkspace();
  const query = useQuery(signal => listTimeOff(api, {}, signal), [api]);
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.timeOff.historyTitle')}</Text>
        <AppButton compact onPress={() => navigation.navigate('TimeOffRequest')} icon="plus">{t('common.new')}</AppButton>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          <TimeOffRequestList requests={query.data ?? []} onChanged={() => query.reload('refresh')}
            onResubmit={() => navigation.navigate('TimeOffRequest')} />
        </QueryBoundary>
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
}

export const TimeOffScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const [snackVisible, setSnackVisible] = useState(false);
  if (route?.params?.mode === 'history') return <TimeOffHistoryScreen navigation={navigation} route={route} />;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.timeOff.requestTitle')}</Text>
        <AppButton variant="text" onPress={() => navigation.navigate('TimeOffHistory')}>{t('employee.timeOff.history')}</AppButton>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TimeOffRequestForm types={['vacation', 'sick', 'personal', 'day_off']} onCreated={() => {
          setSnackVisible(true);
          navigation.navigate('TimeOffHistory');
        }} />
        <View style={styles.bottomSpacer} />
      </ScrollView>
      <Snackbar visible={snackVisible} onDismiss={() => setSnackVisible(false)} duration={3000}>
        {t('employee.timeOff.requestSent')}
      </Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontWeight: '700', color: '#1A1A1A', flexShrink: 1 },
  scroll: { padding: spacing.lg, gap: spacing.md },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 12 },
  typeCard: { borderRadius: radii.lg, backgroundColor: colors.surface },
  typeRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  typeRowCompact: { flexDirection: 'column' },
  typeOption: { minHeight: 48, justifyContent: 'center' },
  typeOptionCompact: { width: '100%' },
  typeLabel: { fontSize: 12 },
  dateCard: { borderRadius: 16, backgroundColor: '#FFFFFF' },
  dateRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  dateRowStacked: { flexDirection: 'column', alignItems: 'stretch' },
  dateField: { flex: 1 },
  dateLabel: { color: '#5F5F5F', marginBottom: 4 },
  dateInput: { backgroundColor: '#FFFFFF' },
  noteCard: { borderRadius: 16, backgroundColor: '#FFFFFF' },
  noteInput: { backgroundColor: '#FFFFFF' },
  requestCard: { marginBottom: 10, borderRadius: 16, backgroundColor: '#FFFFFF' },
  requestHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  requestInfo: { flex: 1 },
  requestType: { fontWeight: '600' },
  requestDates: { color: '#5F5F5F' },
  requestNote: { color: '#9E9E9E', marginTop: 2 },
  managerNote: { backgroundColor: '#F5F5F5', borderRadius: 8, padding: 8, marginTop: 8 },
  managerNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  managerNoteText: { color: '#5F5F5F', flex: 1 },
  resubmitBtn: { marginTop: 8, alignSelf: 'flex-start' },
  empty: { paddingTop: 48 },
  bottomSpacer: { height: 32 },
});
