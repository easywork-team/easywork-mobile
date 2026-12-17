import React, { useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text, Card, useTheme, Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { StatusBadge } from '../../components/StatusBadge';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { cancelSwap, getSwap, respondToSwap, SwapRequest } from '../../api/schedule';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { formatDay } from '../../utils/dates';

type Props = {
  navigation: any;
  route: { params: { swapId: string } };
};

const statusVariant = (status: SwapRequest['status']) =>
  status === 'approved' ? 'success' : status === 'pending_colleague' || status === 'pending_manager' ? 'warning'
    : status === 'expired' || status === 'cancelled' ? 'default' : 'error';

export const SwapRequestReviewScreen: React.FC<Props> = ({ route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api, tenant } = useWorkspace();
  const { swapId } = route.params;
  const query = useQuery(signal => getSwap(api, swapId, signal), [api, swapId]);
  const action = useAction();
  const [snack, setSnack] = useState('');
  const swap = query.data;
  const isReceiver = swap?.receiverId === tenant.membershipId;
  const isRequester = swap?.requesterId === tenant.membershipId;
  // From the receiver's side "their" shift is the requester's; for the requester it is the reverse.
  const theirShift = swap ? (isRequester ? swap.receiverShift : swap.requesterShift) : null;
  const myShift = swap ? (isRequester ? swap.requesterShift : swap.receiverShift) : null;
  const otherName = swap ? (isRequester ? swap.receiverName : swap.requesterName) : '';

  const respond = async (response: 'accept' | 'decline') => {
    const updated = await action.run(() => respondToSwap(api, swapId, response, randomId()));
    if (!updated) return;
    query.setData(updated);
    setSnack(response === 'accept' ? t('employee.swapReview.acceptedSnack') : t('employee.swapReview.declinedSnack', { name: updated.requesterName }));
  };

  const withdraw = async () => {
    const done = await action.run(async () => { await cancelSwap(api, swapId); return true; });
    if (!done) return;
    setSnack(t('employee.swapReview.cancelledSnack'));
    query.reload('refresh');
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!swap}>
          {swap && theirShift && myShift && <>
            <View style={styles.avatarRow}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarText}>{otherName.charAt(0)}</Text>
              </View>
              <Text variant="headlineSmall" style={styles.title}>
                {isRequester ? t('employee.swapReview.titleOutgoing', { name: swap.receiverName }) : t('employee.swapReview.title', { name: swap.requesterName })}
              </Text>
              <StatusBadge label={t(`employee.swapReview.status.${swap.status}`)} variant={statusVariant(swap.status)} />
            </View>

            <View style={styles.shiftsRow}>
              <Card style={styles.shiftCard}>
                <Card.Content>
                  <Text variant="labelSmall" style={styles.cardLabel}>{t('employee.swapReview.requesterShift')}</Text>
                  <Text variant="titleLarge" style={styles.shiftTime}>{theirShift.startTime} - {theirShift.endTime}</Text>
                  <Text variant="bodySmall" style={styles.muted}>{formatDay(theirShift.date, i18n.language, { day: 'numeric', month: 'short' })}</Text>
                  <Text variant="bodySmall" style={styles.muted}>{swap.locationName}</Text>
                </Card.Content>
              </Card>
              <View style={styles.swapArrow}>
                <MaterialCommunityIcons name="swap-horizontal" size={28} color="#1565C0" />
              </View>
              <Card style={[styles.shiftCard, styles.myShiftCard]}>
                <Card.Content>
                  <Text variant="labelSmall" style={[styles.cardLabel, styles.primary]}>{t('employee.swapReview.yourShift')}</Text>
                  <Text variant="titleLarge" style={[styles.shiftTime, styles.primary]}>{myShift.startTime} - {myShift.endTime}</Text>
                  <Text variant="bodySmall" style={styles.muted}>{formatDay(myShift.date, i18n.language, { day: 'numeric', month: 'short' })}</Text>
                  <Text variant="bodySmall" style={styles.muted}>{swap.locationName}</Text>
                </Card.Content>
              </Card>
            </View>

            {swap.note && (
              <Card style={styles.noteCard}>
                <Card.Content>
                  <Text variant="labelSmall" style={styles.cardLabel}>{t('employee.swapReview.note')}</Text>
                  <Text variant="bodyMedium" style={styles.noteText}>"{swap.note}"</Text>
                </Card.Content>
              </Card>
            )}
            {swap.decisionNote && (
              <Card style={styles.noteCard}>
                <Card.Content>
                  <Text variant="labelSmall" style={styles.cardLabel}>{t('employee.shift.note')}</Text>
                  <Text variant="bodyMedium" style={styles.noteText}>{swap.decisionNote}</Text>
                </Card.Content>
              </Card>
            )}

            <Card style={styles.infoCard}>
              <Card.Content style={styles.infoContent}>
                <MaterialCommunityIcons name="information" size={20} color="#1565C0" />
                <Text variant="bodySmall" style={styles.infoText}>{t('employee.swapReview.managerApprovalRequired')}</Text>
              </Card.Content>
            </Card>

            <ApiErrorNotice error={action.error} style={styles.notice} />
            {isReceiver && swap.status === 'pending_colleague' && (
              <View style={styles.actions}>
                <AppButton onPress={() => respond('accept')} icon="check" loading={action.busy} disabled={action.busy}>
                  {t('employee.swapReview.acceptSwap')}
                </AppButton>
                <AppButton variant="destructive" onPress={() => respond('decline')} disabled={action.busy}>
                  {t('employee.swapReview.decline')}
                </AppButton>
              </View>
            )}
            {isRequester && (swap.status === 'pending_colleague' || swap.status === 'pending_manager') && (
              <View style={styles.actions}>
                <AppButton variant="destructive" onPress={withdraw} loading={action.busy} disabled={action.busy}>
                  {t('employee.swapReview.cancelRequest')}
                </AppButton>
              </View>
            )}
          </>}
        </QueryBoundary>
        <View style={styles.bottomSpacer} />
      </ScrollView>
      <Snackbar visible={!!snack} onDismiss={() => { setSnack(''); }} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16 },
  avatarRow: { alignItems: 'center', gap: 8, marginBottom: 16 },
  avatarCircle: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700', fontSize: 20 },
  title: { fontWeight: '700', color: '#1A1A1A', textAlign: 'center' },
  shiftsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  shiftCard: { flex: 1, borderRadius: 14, backgroundColor: '#FFFFFF' },
  myShiftCard: { backgroundColor: '#E3F2FD' },
  cardLabel: { color: '#9E9E9E', fontSize: 10, letterSpacing: 0, marginBottom: 4 },
  primary: { color: '#1565C0' },
  shiftTime: { fontWeight: '700' },
  muted: { color: '#5F5F5F' },
  swapArrow: { alignItems: 'center' },
  noteCard: { borderRadius: 12, backgroundColor: '#FFFFFF', marginBottom: 12 },
  noteText: { color: '#1A1A1A', marginTop: 4 },
  infoCard: { borderRadius: 12, marginBottom: 12, backgroundColor: '#E3F2FD' },
  infoContent: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  infoText: { color: '#1565C0', flex: 1 },
  notice: { marginBottom: 12 },
  actions: { gap: 10 },
  bottomSpacer: { height: 32 },
});
