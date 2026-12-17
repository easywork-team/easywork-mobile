import React, { useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, Share, RefreshControl } from 'react-native';
import { Text, Card, Dialog, Portal, Snackbar, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { AccessibleChip, AppButton } from '../../components/accessibility/AccessibleControls';
import { TimesheetQueue } from '../manager/ApprovalsScreen';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { CashRequest, decideCashRequest, listCashRequests } from '../../api/payroll';
import { decideStaffRequest, listStaffRequests, StaffRequest } from '../../api/staff';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { validateNotes, validationResultToMessage } from '../../utils/validation';
import { formatMoney, payLine } from '../../utils/money';
import { colors, radii, spacing, typography } from '../../theme/tokens';

type Tab = 'timesheets' | 'requests' | 'cash';
type Props = { navigation: any };
type Rejecting = { kind: 'request'; item: StaffRequest } | { kind: 'cash'; item: CashRequest } | null;

const shortDate = (iso: string | null, language: string) =>
  iso ? new Date(iso).toLocaleDateString(language === 'ka' ? 'ka-GE' : language === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short' }) : '';

/** Owner approvals: timesheets, managers' hire/dismissal requests and cash requests. */
export const OwnerApprovalsScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api, tenant } = useWorkspace();
  const [activeTab, setActiveTab] = useState<Tab>('timesheets');
  const [timesheetCount, setTimesheetCount] = useState(0);
  const [generation, setGeneration] = useState(0);
  const [rejecting, setRejecting] = useState<Rejecting>(null);
  const [note, setNote] = useState('');
  const [snack, setSnack] = useState('');
  const requests = useQuery(signal => listStaffRequests(api, { status: 'pending' }, signal), [api, generation]);
  const cash = useQuery(signal => listCashRequests(api, { status: 'pending' }, signal), [api, generation]);
  const action = useAction();
  const cashKeys = useRef(new Map<string, string>());
  const noteCheck = validateNotes(note, { maxLength: 500 });

  const keyFor = (id: string, decision: string) => {
    const k = `${id}:${decision}`;
    if (!cashKeys.current.has(k)) cashKeys.current.set(k, randomId());
    return cashKeys.current.get(k)!;
  };

  const decideRequest = async (request: StaffRequest, decision: 'approve' | 'reject', reason?: string) => {
    const result = await action.run(() => decideStaffRequest(api, request.id, { decision, ...(reason ? { note: reason } : {}) }));
    if (!result) return;
    setRejecting(null); setNote('');
    requests.setData(previous => (previous ?? []).filter(item => item.id !== request.id));
    setSnack(decision === 'approve' ? t('owner.approvals.requestApproved') : t('owner.approvals.requestRejected'));
    if (result.invitation) {
      Share.share({ message: t('manager.employees.inviteMessage', { organization: tenant.organizationName, url: result.invitation.url }), url: result.invitation.url })
        .catch(() => setSnack(t('manager.employees.shareFailed', { url: result.invitation!.url })));
    }
  };
  const decideCash = async (request: CashRequest, decision: 'approve' | 'reject', reason?: string) => {
    const result = await action.run(() => decideCashRequest(api, request.id, { decision, ...(reason ? { note: reason } : {}) }, keyFor(request.id, decision)));
    if (!result) return;
    setRejecting(null); setNote('');
    cash.setData(previous => (previous ?? []).filter(item => item.id !== request.id));
    setSnack(decision === 'approve' ? t('owner.approvals.cashApproved') : t('owner.approvals.cashRejected'));
  };
  const confirmReject = () => {
    if (!rejecting || !noteCheck.valid) return;
    if (rejecting.kind === 'request') decideRequest(rejecting.item, 'reject', note.trim());
    else decideCash(rejecting.item, 'reject', note.trim());
  };

  const counts: Record<Tab, number> = { timesheets: timesheetCount, requests: requests.data?.length ?? 0, cash: cash.data?.length ?? 0 };
  const tabLabel = (tab: Tab) => (counts[tab] > 0 ? `${t(`owner.approvals.tab.${tab}`)} (${counts[tab]})` : t(`owner.approvals.tab.${tab}`));

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}><Text variant="headlineSmall" style={styles.title}>{t('navigation.approvals')}</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroller} contentContainerStyle={styles.tabRow}>
        {(['timesheets', 'requests', 'cash'] as Tab[]).map(tab => (
          <AccessibleChip key={tab} selected={activeTab === tab} onPress={() => setActiveTab(tab)}>{tabLabel(tab)}</AccessibleChip>
        ))}
      </ScrollView>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => setGeneration(n => n + 1)} />}>
        <ApiErrorNotice error={rejecting ? null : action.error} style={styles.notice} />
        <View style={activeTab === 'timesheets' ? undefined : styles.hidden}>
          <TimesheetQueue key={generation} api={api} navigation={navigation} onSnack={setSnack} onCount={setTimesheetCount} />
        </View>

        {activeTab === 'requests' && (
          <QueryBoundary loading={requests.loading} error={requests.error} onRetry={() => requests.reload()} hasData={!!requests.data}>
            {requests.data?.length === 0 && (
              <View style={styles.emptyBox}>
                <MaterialCommunityIcons name="clipboard-list" size={56} color="#1565C0" />
                <Text variant="titleMedium" style={styles.emptyTitle}>{t('owner.approvals.noNewRequests')}</Text>
              </View>
            )}
            {(requests.data ?? []).map(request => (
              <Card key={request.id} style={styles.card} mode="elevated" elevation={1}>
                <Card.Content>
                  <View style={styles.reqHeader}>
                    <View style={[styles.reqTypeBadge, request.type === 'dismiss' ? styles.dismissBg : styles.hireBg]}>
                      <Text style={[styles.reqTypeText, request.type === 'dismiss' ? styles.dismissText : styles.hireText]}>
                        {request.type === 'dismiss' ? t('owner.approvals.dismissal') : t('owner.approvals.hire')}
                      </Text>
                    </View>
                    <Text variant="bodySmall" style={styles.reqDate}>{shortDate(request.createdAt, i18n.language)}</Text>
                  </View>
                  <Text variant="titleSmall" style={styles.reqManager}>{t('owner.approvals.fromManager', { name: request.requestedBy })}</Text>
                  <Text variant="bodyMedium" style={styles.reqEmployee}>
                    {request.type === 'dismiss'
                      ? t('owner.approvals.employeeName', { name: request.staffName ?? '—' })
                      : [request.candidateName, request.candidateEmail ?? request.candidatePhone].filter(Boolean).join(' · ')}
                  </Text>
                  {request.locationName ? <Text variant="bodySmall" style={styles.reqManager}>{request.locationName}</Text> : null}
                  {request.type === 'hire' && request.payType ? (
                    <Text variant="bodySmall" style={styles.reqManager}>
                      {payLine(t, { payType: request.payType, monthlySalary: request.monthlySalary, hourlyRate: request.hourlyRate ?? 0 })}
                    </Text>
                  ) : null}
                  {request.comment ? <Text variant="bodySmall" style={styles.reqComment}>{request.comment}</Text> : null}
                  <View style={styles.actionRow}>
                    <AppButton variant={request.type === 'dismiss' ? 'destructive' : 'primary'} compact disabled={action.busy}
                      onPress={() => decideRequest(request, 'approve')} style={styles.half}>
                      {request.type === 'dismiss' ? t('manager.employeeDetail.dismiss') : t('owner.approvals.accept')}
                    </AppButton>
                    <AppButton variant="secondary" compact disabled={action.busy} style={styles.half}
                      onPress={() => { action.clearError(); setNote(''); setRejecting({ kind: 'request', item: request }); }}>
                      {t('manager.approvals.reject')}
                    </AppButton>
                  </View>
                </Card.Content>
              </Card>
            ))}
          </QueryBoundary>
        )}

        {activeTab === 'cash' && (
          <QueryBoundary loading={cash.loading} error={cash.error} onRetry={() => cash.reload()} hasData={!!cash.data}>
            {cash.data?.length === 0 && (
              <View style={styles.emptyBox}>
                <MaterialCommunityIcons name="credit-card" size={56} color="#1565C0" />
                <Text variant="titleMedium" style={styles.emptyTitle}>{t('owner.approvals.noCashRequests')}</Text>
              </View>
            )}
            {(cash.data ?? []).map(request => (
              <Card key={request.id} style={styles.card} mode="elevated" elevation={1}>
                <Card.Content>
                  <View style={styles.reqHeader}>
                    <Text variant="titleLarge" style={styles.cashAmount}>{formatMoney(t, request.amount)}</Text>
                    <Text variant="bodySmall" style={styles.reqDate}>{shortDate(request.submittedAt, i18n.language)}</Text>
                  </View>
                  <Text variant="titleSmall" style={styles.reqManager}>
                    {t('owner.approvals.fromManager', { name: request.managerName })}{request.locationName ? ` · ${request.locationName}` : ''}
                  </Text>
                  <Text variant="bodySmall" style={styles.reqComment}>{request.comment}</Text>
                  <View style={styles.actionRow}>
                    <AppButton compact disabled={action.busy} onPress={() => decideCash(request, 'approve')} style={styles.half}>{t('manager.approvals.approve')}</AppButton>
                    <AppButton variant="destructive" compact disabled={action.busy} style={styles.half}
                      onPress={() => { action.clearError(); setNote(''); setRejecting({ kind: 'cash', item: request }); }}>
                      {t('manager.approvals.reject')}
                    </AppButton>
                  </View>
                </Card.Content>
              </Card>
            ))}
          </QueryBoundary>
        )}
        <View style={styles.spacer} />
      </ScrollView>

      <Portal>
        <Dialog visible={!!rejecting} onDismiss={action.busy ? undefined : () => setRejecting(null)}>
          <Dialog.Title>{rejecting?.kind === 'cash' ? t('owner.approvals.rejectCash') : t('owner.approvals.rejectRequest')}</Dialog.Title>
          <Dialog.Content>
            <FormTextInput label={t('manager.employeeDetail.reasonOptional')} value={note} onChangeText={setNote} multiline numberOfLines={2} maxLength={500}
              errorText={note ? validationResultToMessage(noteCheck) : undefined} />
            <ApiErrorNotice error={action.error} style={styles.dialogError} />
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setRejecting(null)} disabled={action.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="destructive" onPress={confirmReject} loading={action.busy} disabled={!noteCheck.valid}>{t('manager.approvals.reject')}</AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={2500}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 },
  title: typography.screenTitle,
  tabScroller: { flexGrow: 0 },
  tabRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  scroll: { paddingBottom: 16 },
  hidden: { display: 'none' },
  notice: { marginHorizontal: 16, marginVertical: 6 },
  card: { marginHorizontal: 16, marginVertical: 6, borderRadius: radii.lg, backgroundColor: colors.surface },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  half: { flexGrow: 1, flexBasis: '45%' },
  emptyBox: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyTitle: { color: '#9E9E9E', fontWeight: '600' },
  reqHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  reqTypeBadge: { paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radii.md },
  hireBg: { backgroundColor: '#E8F5E9' },
  dismissBg: { backgroundColor: '#FFEBEE' },
  reqTypeText: { ...typography.badge, fontSize: 12 },
  hireText: { color: '#2E7D32' },
  dismissText: { color: '#C62828' },
  reqDate: { color: colors.textMuted },
  reqManager: { color: colors.textSecondary, marginBottom: spacing.xs },
  reqEmployee: { fontWeight: '600', color: colors.textPrimary, marginBottom: spacing.xs },
  reqComment: { color: '#757575', fontStyle: 'italic', marginBottom: 8 },
  cashAmount: { fontWeight: '700', color: '#1A1A1A' },
  dialogError: { marginTop: 8 },
  spacer: { height: 32 },
});
