import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { Text, Card, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { validateEditRequestForm, timeToMinutes, validationResultToMessage } from '../../utils/validation';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { getShift, requestTimesheetCorrection } from '../../api/schedule';
import { randomId } from '../../api/ids';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';
import { formatDay, splitMinutes } from '../../utils/dates';

type Props = {
  navigation: any;
  route: { params: { shiftId: string } };
};

/** Minutes from clock-in to clock-out; a clock-out at or before clock-in is on the next day. */
export function requestedMinutes(clockIn: string, clockOut: string): number | undefined {
  const start = timeToMinutes(clockIn);
  const end = timeToMinutes(clockOut);
  if (start === undefined || end === undefined) return undefined;
  return end > start ? end - start : end + 1440 - start;
}

export const EditRequestScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const { shiftId } = route.params;
  const query = useQuery(signal => getShift(api, shiftId, signal), [api, shiftId]);
  const send = useAction();
  const shift = query.data;
  const [clockIn, setClockIn] = useState('');
  const [clockOut, setClockOut] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const attempt = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    if (!shift) return;
    setClockIn(current => current || (shift.clockIn ?? shift.startTime));
    setClockOut(current => current || (shift.clockOut ?? shift.endTime));
  }, [shift]);

  const formErrors = validateEditRequestForm({ clockIn, clockOut, note }, { allowOvernight: true });
  const canSubmit = formErrors.clockIn.valid && formErrors.clockOut.valid && formErrors.note.valid && !send.busy;
  const showError = (field: keyof typeof formErrors) =>
    (submitted || touched[field] ? validationResultToMessage(formErrors[field]) : undefined) ?? fieldError(send.error, field);
  const minutes = requestedMinutes(clockIn, clockOut);
  const duration = minutes === undefined ? t('validation.invalidDuration') : t('common.durationHoursMinutes', splitMinutes(minutes));

  const handleSubmit = async () => {
    setSubmitted(true);
    if (!canSubmit) return;
    const body = { mode: 'manager_review' as const, shiftId, clockIn: clockIn.trim(), clockOut: clockOut.trim(), note: note.trim() };
    const fingerprint = JSON.stringify(body);
    if (attempt.current?.body !== fingerprint) attempt.current = { body: fingerprint, key: randomId() };
    const key = attempt.current.key;
    const result = await send.run(() => requestTimesheetCorrection(api, body, key));
    if (!result) return;
    Alert.alert(t('employee.editRequest.title'), t('employee.editRequest.sent'));
    navigation.popToTop();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text variant="headlineSmall" style={styles.title}>{t('employee.editRequest.title')}</Text>
          <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!shift}>
            {shift && <>
              <Card style={styles.shiftCard}>
                <Card.Content>
                  <Text variant="labelSmall" style={styles.sectionLabel}>{t('employee.editRequest.currentAutoApplied').toUpperCase()}</Text>
                  <Text variant="titleMedium" style={styles.shiftLocation}>{shift.locationName}</Text>
                  <Text variant="bodySmall" style={styles.muted}>
                    {formatDay(shift.date, i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })} · {shift.startTime} – {shift.endTime}
                  </Text>
                  {shift.durationMinutes !== null && (
                    <Text variant="bodyMedium" style={styles.warningText}>
                      {t('employee.editRequest.autoAppliedValue', { duration: t('common.durationHoursMinutes', splitMinutes(shift.durationMinutes)) })}
                    </Text>
                  )}
                </Card.Content>
              </Card>

              <Card style={styles.formCard} mode="elevated" elevation={1}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.editRequest.requestedTime').toUpperCase()}</Text>
                  <View style={styles.timeRow}>
                    <View style={styles.timeField}>
                      <Text variant="bodySmall" style={styles.fieldLabel}>{t('employee.shift.clockIn')}</Text>
                      <FormTextInput value={clockIn} onChangeText={setClockIn} onBlur={() => setTouched(prev => ({ ...prev, clockIn: true }))}
                        accessibilityLabel={t('employee.shift.clockIn')} style={styles.timeInput} placeholder="09:00"
                        keyboardType="numbers-and-punctuation" dense errorText={showError('clockIn')} />
                    </View>
                    <Text style={styles.timeSep}>–</Text>
                    <View style={styles.timeField}>
                      <Text variant="bodySmall" style={styles.fieldLabel}>{t('employee.shift.clockOut')}</Text>
                      <FormTextInput value={clockOut} onChangeText={setClockOut} onBlur={() => setTouched(prev => ({ ...prev, clockOut: true }))}
                        accessibilityLabel={t('employee.shift.clockOut')} style={styles.timeInput} placeholder="17:00"
                        keyboardType="numbers-and-punctuation" dense errorText={showError('clockOut')} />
                    </View>
                  </View>
                  <View style={styles.calcRow}>
                    <Text variant="bodySmall" style={styles.muted}>{t('employee.editRequest.requested')}</Text>
                    <Text variant="titleSmall" style={styles.calculatedDuration}>{duration}</Text>
                  </View>
                </Card.Content>
              </Card>

              <Card style={styles.formCard} mode="elevated" elevation={1}>
                <Card.Content>
                  <FormTextInput
                    label={t('employee.editRequest.explanationLabel')}
                    value={note}
                    onChangeText={setNote}
                    onBlur={() => setTouched(prev => ({ ...prev, note: true }))}
                    multiline
                    numberOfLines={4}
                    maxLength={500}
                    style={styles.textInput}
                    placeholder={t('employee.editRequest.explanationPlaceholder')}
                    errorText={showError('note')}
                  />
                </Card.Content>
              </Card>

              <ApiErrorNotice error={send.error} style={styles.notice} />
              <AppButton onPress={handleSubmit} disabled={!canSubmit} loading={send.busy} icon="send">
                {t('employee.editRequest.submit')}
              </AppButton>
            </>}
          </QueryBoundary>
          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>

    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 16 },
  title: { fontWeight: '700', color: '#1A1A1A', marginBottom: 16 },
  shiftCard: { borderRadius: 14, backgroundColor: '#FFF8E1', marginBottom: 12, elevation: 1 },
  formCard: { borderRadius: 14, backgroundColor: '#FFFFFF', marginBottom: 12 },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 8 },
  shiftLocation: { fontWeight: '700' },
  muted: { color: '#5F5F5F' },
  warningText: { color: '#E65100', marginTop: 4 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeField: { flex: 1 },
  fieldLabel: { color: '#5F5F5F', marginBottom: 4 },
  timeInput: { backgroundColor: '#FFFFFF' },
  timeSep: { fontSize: 20, color: '#BDBDBD', paddingTop: 20 },
  calcRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F5F5F5' },
  calculatedDuration: { fontWeight: '700', color: '#1565C0' },
  textInput: { backgroundColor: '#FFFFFF' },
  notice: { marginBottom: 12 },
  bottomSpacer: { height: 32 },
});
