import React, { useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Linking, RefreshControl } from 'react-native';
import { Text, Card, Checkbox, useTheme, Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { acknowledgeBriefing, getBriefing, listBriefings } from '../../api/briefings';
import { randomId } from '../../api/ids';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { EmptyState } from '../../ui';
import { formatDay } from '../../utils/dates';
import { coordinateFields, Coordinates, currentCoordinates } from '../../geofence/location';
import { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import { WorkspaceStackParamList } from '../../navigation/types';

type Props = { navigation: NativeStackNavigationProp<WorkspaceStackParamList> };

export const BriefingsScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api, user, tenant } = useWorkspace();
  const query = useQuery(signal => listBriefings(api, signal), [api]);
  const [activeTab, setActiveTab] = useState<'briefings' | 'invitations'>('briefings');
  const briefings = query.data?.items ?? [];

  // Onboarding progress from what the server knows; document upload has no backend yet.
  const onboardingSteps = useMemo(() => {
    const detailsDone = !!user.firstName && !!(user.email || user.phone) && !!user.residence;
    return [
      { id: 1, label: t('employee.briefings.onboarding.step1.label'), detail: t('employee.briefings.onboarding.step1.detail'), done: true },
      { id: 2, label: t('employee.briefings.onboarding.step2.label'), detail: t('employee.briefings.onboarding.step2.detail'), done: detailsDone },
      { id: 3, label: t('employee.briefings.onboarding.step3.label'), detail: t('employee.briefings.onboarding.step3.detail'), done: false },
      { id: 4, label: t('employee.briefings.onboarding.step4.label'), detail: t('employee.briefings.onboarding.step4.detail'), done: tenant.status === 'active' },
      { id: 5, label: t('employee.briefings.onboarding.step5.label'), detail: t('employee.briefings.onboarding.step5.detail'), done: false },
    ];
  }, [t, user, tenant.status]);
  const firstOpen = onboardingSteps.findIndex(item => !item.done);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.briefings.title')}</Text>
        {activeTab === 'briefings' && query.data && (
          <Text variant="bodySmall" style={styles.subtitle}>{t('employee.briefings.pendingCount', { count: query.data.pendingCount })}</Text>
        )}
      </View>

      <View style={styles.tabRow} accessibilityRole="tablist">
        {(['briefings', 'invitations'] as const).map(tab => (
          <TouchableOpacity key={tab} accessibilityRole="tab" accessibilityState={{ selected: activeTab === tab }}
            style={[styles.tab, activeTab === tab && styles.tabActive]} onPress={() => setActiveTab(tab)}>
            <Text style={[styles.tabLabel, activeTab === tab && styles.tabLabelActive]}>
              {t(tab === 'briefings' ? 'employee.briefings.briefingsTab' : 'employee.briefings.invitationsTab')}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        {activeTab === 'briefings' && (
          <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
            {briefings.length === 0 && <EmptyState icon="clipboard-check-outline" iconColor="#BDBDBD" style={styles.empty} title={t('employee.briefings.empty')} />}
            {briefings.map(briefing => {
              const isCompleted = briefing.myStatus === 'completed';
              const open = () => navigation.navigate('BriefingDetail', { briefingId: briefing.id });
              return (
                <Card
                  key={briefing.id}
                  style={[styles.briefingCard, isCompleted && styles.briefingCardCompleted]}
                  onPress={open}
                  accessibilityRole="button"
                  accessibilityHint={t('employee.briefings.openBriefingHint')}
                  mode="elevated"
                  elevation={1}>
                  <Card.Content>
                    <View style={styles.briefingHeader}>
                      <View style={styles.briefingIcon}>
                        {isCompleted
                          ? <MaterialCommunityIcons name="check-circle" size={24} color="#2E7D32" />
                          : <MaterialCommunityIcons name="clipboard-list" size={24} color="#1565C0" />}
                      </View>
                      <View style={styles.briefingInfo}>
                        <Text variant="titleMedium" style={styles.briefingName}>{briefing.title}</Text>
                        <View style={styles.briefingMeta}>
                          <StatusBadge
                            label={isCompleted ? t('employee.briefings.completed') : briefing.status === 'expired' ? t('employee.briefings.expired') : t('employee.briefings.notStarted')}
                            variant={isCompleted ? 'success' : briefing.status === 'expired' ? 'error' : 'default'}
                          />
                          {briefing.hasVideo && <StatusBadge label={t('employee.briefings.video')} variant="info" />}
                        </View>
                        {briefing.dueDate && !isCompleted ? (
                          <Text variant="bodySmall" style={styles.due}>
                            {t('employee.briefings.dueBy', { date: formatDay(briefing.dueDate, i18n.language, { day: 'numeric', month: 'long' }) })}
                          </Text>
                        ) : null}
                        {isCompleted && briefing.completedAt && (
                          <Text variant="bodySmall" style={styles.completedAt}>
                            {t('employee.briefings.completedOn', { date: new Date(briefing.completedAt).toLocaleDateString(i18n.language) })}
                          </Text>
                        )}
                      </View>
                      <Text style={styles.cardArrow}>›</Text>
                    </View>
                  </Card.Content>
                </Card>
              );
            })}
          </QueryBoundary>
        )}

        {activeTab === 'invitations' && (
          <>
            <Card style={styles.onboardingCard} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.briefings.onboarding.title')}</Text>
                <Text variant="bodySmall" style={styles.onboardingDesc}>{t('employee.briefings.onboarding.description')}</Text>
                {onboardingSteps.map((step, index) => (
                  <View key={step.id}>
                    <View style={styles.stepRow}>
                      <View style={[styles.stepCircle, step.done && styles.stepCircleDone]}>
                        {step.done ? <Text style={styles.stepCheck}>✓</Text> : <Text style={styles.stepNumber}>{step.id}</Text>}
                      </View>
                      <View style={styles.stepInfo}>
                        <Text variant="bodyMedium" style={[styles.stepLabel, !step.done && styles.stepLabelPending]}>{step.label}</Text>
                        <Text variant="bodySmall" style={styles.stepDetail}>{step.detail}</Text>
                        {!step.done && index === firstOpen && step.id === 3 && (
                          <Text variant="bodySmall" style={styles.stepUnavailable}>{t('employee.briefings.onboarding.completeUnavailable')}</Text>
                        )}
                      </View>
                      {!step.done && index === firstOpen && step.id === 2 && (
                        <AppButton compact onPress={() => navigation.navigate('AccountSettings')}>
                          {t('employee.briefings.onboarding.complete')}
                        </AppButton>
                      )}
                    </View>
                    {index < onboardingSteps.length - 1 && <View style={[styles.stepLine, step.done && styles.stepLineDone]} />}
                  </View>
                ))}
              </Card.Content>
            </Card>
            <Card style={styles.infoCard}>
              <Card.Content>
                <View style={styles.infoRow}>
                  <MaterialCommunityIcons name="information" size={20} color="#E65100" />
                  <Text variant="bodySmall" style={styles.infoText}>{t('employee.briefings.onboarding.contractInfo')}</Text>
                </View>
              </Card.Content>
            </Card>
          </>
        )}
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
};

/** One briefing: content, video link, every checklist item and consent before acknowledging. */
export const BriefingDetailScreen: React.FC<NativeStackScreenProps<WorkspaceStackParamList, 'BriefingDetail'>> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api } = useWorkspace();
  const { briefingId } = route.params;
  const query = useQuery(signal => getBriefing(api, briefingId, signal), [api, briefingId]);
  const acknowledge = useAction();
  const key = useRef(randomId());
  // Taken once, so a retry with the same Idempotency-Key sends the same body.
  const position = useRef<{ coordinates: Coordinates | null } | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [consent, setConsent] = useState(false);
  const [snackVisible, setSnackVisible] = useState(false);
  const briefing = query.data;
  const completed = briefing?.myStatus === 'completed';
  const allChecked = !!briefing && briefing.checklist.every(item => checked.has(item.id));
  const canSubmit = !!briefing && briefing.status === 'active' && !completed && allChecked && consent && !acknowledge.busy;

  const toggle = (id: string) => setChecked(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const handleSubmit = async () => {
    if (!briefing || !canSubmit) return;
    const result = await acknowledge.run(async () => {
      position.current ??= { coordinates: await currentCoordinates() };
      return acknowledgeBriefing(api, briefing.id, {
        checklistItemIds: briefing.checklist.map(item => item.id), ...coordinateFields(position.current.coordinates),
      }, key.current);
    });
    if (!result) return;
    query.setData({ ...briefing, myStatus: 'completed', completedAt: result.completedAt });
    setSnackVisible(true);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.detailScroll}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!briefing}>
          {briefing && <>
            <Text variant="headlineSmall" style={styles.briefingTitle}>{briefing.title}</Text>
            <Card style={styles.bodyCard} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="bodyMedium" style={styles.bodyText}>{briefing.content}</Text>
              </Card.Content>
            </Card>

            {briefing.videoUrl && (
              <Card style={styles.videoCard} onPress={() => { Linking.openURL(briefing.videoUrl!).catch(() => undefined); }}
                accessibilityRole="link" accessibilityHint={t('employee.briefings.tapToWatch')}>
                <Card.Content style={styles.videoContent}>
                  <MaterialCommunityIcons name="play-circle" size={40} color="#1565C0" />
                  <View style={styles.flex}>
                    <Text variant="titleSmall" style={styles.videoTitle}>{t('employee.briefings.trainingVideo')}</Text>
                    <Text variant="bodySmall" style={styles.muted}>{t('employee.briefings.tapToWatch')}</Text>
                  </View>
                </Card.Content>
              </Card>
            )}

            {briefing.checklist.length > 0 && (
              <Card style={styles.bodyCard} mode="elevated" elevation={1}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.briefings.checklist')}</Text>
                  {briefing.checklist.map(item => (
                    <Checkbox.Item key={item.id} label={item.text} status={completed || checked.has(item.id) ? 'checked' : 'unchecked'}
                      onPress={() => toggle(item.id)} disabled={completed || briefing.status !== 'active'} position="leading"
                      labelStyle={styles.checkLabel} style={styles.checkItem} />
                  ))}
                </Card.Content>
              </Card>
            )}

            {!completed && briefing.status === 'active' && (
              <Checkbox.Item label={t('employee.briefings.consent')} status={consent ? 'checked' : 'unchecked'}
                onPress={() => setConsent(value => !value)} position="leading" labelStyle={styles.checkLabel} style={styles.checkItem} />
            )}

            <Card style={styles.gpsCard}>
              <Card.Content style={styles.gpsContent}>
                <MaterialCommunityIcons name="map-marker" size={20} color="#1565C0" />
                <Text variant="bodySmall" style={styles.gpsText}>{t('employee.briefings.gpsDisclosure')}</Text>
              </Card.Content>
            </Card>

            <ApiErrorNotice error={acknowledge.error} style={styles.notice} />
            {completed ? (
              <StatusBadge label={t('employee.briefings.completed')} variant="success" />
            ) : briefing.status === 'expired' ? (
              <Text variant="bodyMedium" style={styles.expired}>{t('employee.briefings.expiredBody')}</Text>
            ) : (
              <AppButton onPress={handleSubmit} disabled={!canSubmit} loading={acknowledge.busy} icon="check-circle">
                {t('employee.briefings.acknowledge')}
              </AppButton>
            )}
            <AppButton variant="text" onPress={() => navigation.goBack()}>{t('employee.briefings.backToList')}</AppButton>
          </>}
        </QueryBoundary>
      </ScrollView>
      <Snackbar visible={snackVisible} onDismiss={() => setSnackVisible(false)} duration={3000}>
        {t('employee.briefings.acknowledged')}
      </Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12,
  },
  title: { fontWeight: '700', color: '#1A1A1A' },
  subtitle: { color: '#5F5F5F' },
  tabRow: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 8, backgroundColor: '#F5F5F5', borderRadius: 10, padding: 3 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8, minHeight: 44, justifyContent: 'center' },
  tabActive: { backgroundColor: '#FFFFFF', elevation: 2 },
  tabLabel: { color: '#9E9E9E', fontWeight: '600', fontSize: 14 },
  tabLabelActive: { color: '#1565C0' },
  scroll: { paddingHorizontal: 16, paddingBottom: 16 },
  detailScroll: { padding: 16, gap: 4 },
  empty: { paddingTop: 48 },
  briefingCard: { marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  briefingCardCompleted: { opacity: 0.8, backgroundColor: '#F9FBF9' },
  briefingHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  briefingIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#F5F5F5', alignItems: 'center', justifyContent: 'center' },
  briefingInfo: { flex: 1 },
  briefingName: { fontWeight: '600', color: '#1A1A1A', marginBottom: 6 },
  briefingMeta: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  due: { color: '#E65100', marginTop: 4 },
  completedAt: { color: '#2E7D32', marginTop: 4 },
  cardArrow: { fontSize: 24, color: '#1565C0' },
  briefingTitle: { fontWeight: '700', color: '#1A1A1A', marginBottom: 12 },
  bodyCard: { marginBottom: 12, borderRadius: 16, backgroundColor: '#FFFFFF' },
  bodyText: { lineHeight: 22, color: '#1A1A1A' },
  videoCard: { marginBottom: 12, borderRadius: 16, backgroundColor: '#E3F2FD' },
  videoContent: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  videoTitle: { fontWeight: '600' },
  muted: { color: '#5F5F5F' },
  checkItem: { paddingHorizontal: 0 },
  checkLabel: { textAlign: 'left', color: '#1A1A1A' },
  gpsCard: { borderRadius: 12, marginBottom: 16, backgroundColor: '#E3F2FD' },
  gpsContent: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  gpsText: { color: '#1565C0', flex: 1 },
  notice: { marginBottom: 12 },
  expired: { color: '#C62828' },
  onboardingCard: { marginVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF' },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 4 },
  onboardingDesc: { color: '#5F5F5F', marginBottom: 16 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  stepCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#E0E0E0', alignItems: 'center', justifyContent: 'center' },
  stepCircleDone: { backgroundColor: '#2E7D32' },
  stepCheck: { color: '#FFFFFF', fontWeight: '700' },
  stepNumber: { color: '#9E9E9E', fontWeight: '700', fontSize: 13 },
  stepInfo: { flex: 1 },
  stepLabel: { fontWeight: '600', color: '#1A1A1A' },
  stepLabelPending: { color: '#9E9E9E' },
  stepDetail: { color: '#9E9E9E', fontSize: 12 },
  stepUnavailable: { color: '#9E9E9E', fontSize: 12, marginTop: 2 },
  stepLine: { width: 2, height: 16, backgroundColor: '#E0E0E0', marginLeft: 15, marginVertical: 2 },
  stepLineDone: { backgroundColor: '#2E7D32' },
  infoCard: { marginTop: 8, marginBottom: 6, borderRadius: 14, backgroundColor: '#FFF8E1' },
  infoRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  infoText: { color: '#E65100', flex: 1 },
  bottomSpacer: { height: 32 },
});
