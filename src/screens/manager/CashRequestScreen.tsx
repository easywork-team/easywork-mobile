import React, { useRef, useState } from 'react';
import { View, StyleSheet, RefreshControl } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { AccessibleChip, AppButton } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';
import { parseValidMoney, validateCashRequestForm, validationResultToMessage } from '../../utils/validation';
import { FormSection, ListSectionLabel, Screen, ScreenScrollView } from '../../ui';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { CashStatus, createCashRequest, listCashRequests } from '../../api/payroll';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatMoney } from '../../utils/money';

const statusBg = (status: CashStatus) => (status === 'approved' ? '#E8F5E9' : status === 'rejected' ? '#FFEBEE' : '#FFF8E1');
const statusColor = (status: CashStatus) => (status === 'approved' ? '#2E7D32' : status === 'rejected' ? '#C62828' : '#E65100');

/** The manager asks the owner for petty cash and follows earlier requests. */
export const CashRequestScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { api, tenant } = useWorkspace();
  const [amount, setAmount] = useState('');
  const [comment, setComment] = useState('');
  const [locationId, setLocationId] = useState(tenant.locations[0]?.id);
  const [submitted, setSubmitted] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const history = useQuery(signal => listCashRequests(api, {}, signal), [api]);
  const create = useAction();
  const key = useRef<string | null>(null);

  const formErrors = validateCashRequestForm({ amount, comment });
  const canSubmit = formErrors.amount.valid && formErrors.comment.valid && !create.busy;
  const showError = (field: keyof typeof formErrors) =>
    (attempted || touched[field] ? validationResultToMessage(formErrors[field]) : undefined) ?? fieldError(create.error, field);

  const handleSubmit = async () => {
    setAttempted(true);
    const parsed = parseValidMoney(amount);
    if (!canSubmit || parsed === undefined) return;
    key.current ??= randomId();
    const request = await create.run(() => createCashRequest(api, { amount: parsed, comment: comment.trim(), ...(locationId ? { locationId } : {}) }, key.current!));
    if (!request) return;
    key.current = null;
    history.setData(previous => [request, ...(previous ?? [])]);
    setAmount(''); setComment(''); setAttempted(false); setTouched({}); setSubmitted(true);
  };
  const edit = (setter: (value: string) => void) => (value: string) => { key.current = null; setSubmitted(false); setter(value); };

  return (
    <Screen style={styles.container}>
      <ScreenScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={history.refreshing} onRefresh={() => history.reload('refresh')} />}>
        {submitted && (
          <View style={styles.successBanner} accessibilityRole="alert">
            <MaterialCommunityIcons name="check-circle" size={18} color="#2E7D32" />
            <Text variant="bodyMedium" style={styles.successText}>{t('manager.cashRequest.sent')}</Text>
          </View>
        )}

        <FormSection style={styles.formCard} title={t('manager.cashRequest.newRequest')} titleVariant="titleMedium" titleStyle={styles.formTitle}>
          {tenant.locations.length > 1 && (
            <View style={styles.locationRow}>
              {tenant.locations.map(location => (
                <AccessibleChip key={location.id} selected={locationId === location.id} onPress={() => setLocationId(location.id)}>{location.name}</AccessibleChip>
              ))}
            </View>
          )}
          <FormTextInput label={t('manager.cashRequest.amountLabel')} value={amount} onChangeText={edit(setAmount)}
            onBlur={() => setTouched(prev => ({ ...prev, amount: true }))} keyboardType="decimal-pad" style={styles.input} errorText={showError('amount')} />
          <FormTextInput label={t('manager.cashRequest.commentLabel')} value={comment} onChangeText={edit(setComment)}
            onBlur={() => setTouched(prev => ({ ...prev, comment: true }))} multiline numberOfLines={3} maxLength={500} style={styles.input} errorText={showError('comment')} />
          <ApiErrorNotice error={create.error} style={styles.input} />
          <AppButton icon="send" onPress={handleSubmit} loading={create.busy} disabled={!canSubmit} style={styles.submitBtn}>
            {t('manager.cashRequest.submit')}
          </AppButton>
        </FormSection>

        <ListSectionLabel style={styles.historyLabel}>{t('manager.cashRequest.history')}</ListSectionLabel>
        <QueryBoundary loading={history.loading} error={history.error} onRetry={() => history.reload()} hasData={!!history.data}>
          {history.data?.length === 0 && <Text style={styles.emptyHint}>{t('manager.cashRequest.emptyHistory')}</Text>}
          {(history.data ?? []).map(request => (
            <View key={request.id} style={styles.historyCard}>
              <View style={styles.historyHeader}>
                <Text variant="titleMedium" style={styles.historyAmount}>{formatMoney(t, request.amount)}</Text>
                <View style={[styles.statusBadge, { backgroundColor: statusBg(request.status) }]}>
                  <Text style={[styles.statusText, { color: statusColor(request.status) }]}>{t(`manager.cashRequest.status.${request.status}`)}</Text>
                </View>
              </View>
              <Text variant="bodySmall" style={styles.historyComment}>{request.comment}</Text>
              {request.decisionNote ? <Text variant="bodySmall" style={styles.historyComment}>{request.decidedBy ? `${request.decidedBy}: ` : ''}{request.decisionNote}</Text> : null}
              <Text variant="bodySmall" style={styles.historyDate}>
                {new Date(request.submittedAt).toLocaleString(i18n.language === 'ka' ? 'ka-GE' : i18n.language === 'ru' ? 'ru-RU' : 'en-US',
                  { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                {request.locationName ? ` · ${request.locationName}` : ''}
              </Text>
            </View>
          ))}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScreenScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16 },
  successBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#E8F5E9', borderRadius: 12, padding: 12, marginBottom: 14 },
  successText: { color: '#2E7D32', fontWeight: '600', flex: 1 },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, elevation: 2, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, marginBottom: 20 },
  formTitle: { fontWeight: '700', color: '#1A1A1A', marginBottom: 12 },
  locationRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  input: { marginBottom: 10 },
  submitBtn: { marginTop: 4 },
  historyLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 12 },
  historyCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 10, elevation: 1, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 3 },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  historyAmount: { fontWeight: '700', color: '#1A1A1A' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  statusText: { fontSize: 12, fontWeight: '600' },
  historyComment: { color: '#5F5F5F', marginBottom: 4, lineHeight: 18 },
  historyDate: { color: '#9E9E9E' },
  emptyHint: { color: '#9E9E9E', textAlign: 'center', paddingVertical: 20 },
  spacer: { height: 40 },
});
