import React, { useCallback } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { TFunction } from 'i18next';
import { AccessibleActionCard } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { useQuery } from '../../api/hooks';
import { getDashboard, getFinancialSummary, listCashRequests } from '../../api/payroll';
import { listStaffRequests } from '../../api/staff';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay } from '../../utils/dates';
import { formatMoney } from '../../utils/money';

type Props = { navigation: any };

/** `₾12.3k` for large amounts, `₾950` otherwise. */
export const compactMoney = (t: TFunction, amount: number) => {
  const sign = amount < 0 ? '−' : '';
  const value = Math.abs(amount);
  return `${sign}${t('common.currency')}${value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(0)}`;
};
const percent = (value: number | null) => (value === null ? '—' : `${value.toFixed(1)}%`);

/** The owner's month: P&L per location, payroll of the current period, approvals and briefing completion. */
export const OwnerHomeScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api, tenant } = useWorkspace();
  const finance = useQuery(signal => getFinancialSummary(api, {}, signal), [api]);
  const overview = useQuery(async signal => {
    const [dashboard, staffRequests, cash] = await Promise.all([
      getDashboard(api, {}, signal), listStaffRequests(api, { status: 'pending' }, signal), listCashRequests(api, { status: 'pending' }, signal),
    ]);
    return { dashboard, staffRequests: staffRequests.length, cash: cash.length };
  }, [api]);
  const { reload: reloadFinance } = finance;
  const { reload: reloadOverview } = overview;
  const refresh = useCallback(() => { reloadFinance('refresh'); reloadOverview('refresh'); }, [reloadFinance, reloadOverview]);

  const totals = finance.data?.totals;
  const dash = overview.data?.dashboard;
  const pendingApprovals = (dash?.pendingTimesheets ?? 0) + (overview.data?.staffRequests ?? 0) + (overview.data?.cash ?? 0);
  const incompleteBriefings = dash?.briefings.filter(b => b.incomplete > 0).length ?? 0;
  const briefingAssigned = dash?.briefings.reduce((n, b) => n + b.assigned, 0) ?? 0;
  const briefingCompleted = dash?.briefings.reduce((n, b) => n + b.completed, 0) ?? 0;
  const month = finance.data ? formatDay(finance.data.from, i18n.language, { month: 'long', year: 'numeric' }) : '';
  const fmt = (value: string) => formatDay(value, i18n.language, { day: 'numeric', month: 'short' });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text variant="headlineSmall" style={styles.title}>{t('owner.home.title')}</Text>
          <Text variant="bodySmall" style={styles.subtitle}>{t('owner.home.subtitleOrg', { organization: tenant.organizationName })}</Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={finance.refreshing || overview.refreshing} onRefresh={refresh} />}>
        <QueryBoundary loading={finance.loading} error={finance.error} onRetry={() => reloadFinance()} hasData={!!finance.data}>
          {totals && (
            <Card style={styles.kpiCard}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.kpiLabel}>{t('owner.home.laborShare')}</Text>
                <Text variant="displayMedium" style={styles.kpiValue}>{percent(totals.laborPercent)}</Text>
                <Text variant="bodySmall" style={styles.kpiSub}>{t('owner.home.revenueSubtitleMonth', { month })}</Text>
                <View style={styles.kpiBar}>
                  <View style={[styles.kpiBarFill, { width: `${Math.min(totals.laborPercent ?? 0, 100)}%` }]} />
                </View>
                <View style={styles.kpiRow}>
                  <KpiItem label={t('owner.finance.labor')} value={compactMoney(t, totals.labor)} />
                  <View style={styles.kpiDivider} />
                  <KpiItem label={t('owner.finance.revenue')} value={compactMoney(t, totals.revenue)} />
                  <View style={styles.kpiDivider} />
                  <KpiItem label={t('owner.finance.profit')} value={compactMoney(t, totals.profit)} highlight />
                </View>
              </Card.Content>
            </Card>
          )}
        </QueryBoundary>

        {overview.error ? <ApiErrorNotice error={overview.error} onRetry={() => reloadOverview()} style={styles.notice} /> : null}
        {dash?.payroll && (
          <AccessibleActionCard cardStyle={[styles.actionCard, dash.payroll.flaggedCount > 0 ? styles.payrollWarn : styles.payrollOk]}
            accessibilityLabel={t('owner.home.payrollTitle', { from: fmt(dash.period.startDate), to: fmt(dash.period.endDate) })}
            accessibilityHint={t('owner.home.payrollBody', { amount: formatMoney(t, dash.payroll.totalNet), count: dash.payroll.employeeCount })}
            onPress={() => navigation.navigate('PayrollTab')}>
            <View style={styles.actionContent}>
              <MaterialCommunityIcons name="credit-card" size={32} color={dash.payroll.flaggedCount > 0 ? '#E65100' : '#2E7D32'} />
              <View style={styles.flex}>
                <Text variant="titleMedium" style={[styles.bold, dash.payroll.flaggedCount > 0 ? styles.warnText : styles.okText]}>
                  {t('owner.home.payrollTitle', { from: fmt(dash.period.startDate), to: fmt(dash.period.endDate) })}
                </Text>
                <Text variant="bodySmall" style={dash.payroll.flaggedCount > 0 ? styles.warnText : styles.okText}>
                  {t('owner.home.payrollBody', { amount: formatMoney(t, dash.payroll.totalNet), count: dash.payroll.employeeCount })}
                </Text>
                {dash.payroll.flaggedCount > 0 && (
                  <Text variant="bodySmall" style={styles.warnText}>{t('owner.home.payrollFlagged', { count: dash.payroll.flaggedCount })}</Text>
                )}
              </View>
              <Text style={styles.arrow}>›</Text>
            </View>
          </AccessibleActionCard>
        )}

        {pendingApprovals > 0 && (
          <OwnerAlert icon="clipboard-list" title={t('owner.home.pendingApprovalsAll', { count: pendingApprovals })}
            body={t('owner.home.pendingApprovalsBody', { timesheets: dash?.pendingTimesheets ?? 0, requests: overview.data?.staffRequests ?? 0, cash: overview.data?.cash ?? 0 })}
            onPress={() => navigation.navigate('OwnerApprovalsTab')} />
        )}
        {dash && dash.briefings.length > 0 && (
          <OwnerAlert icon="book-open-variant"
            title={incompleteBriefings > 0 ? t('owner.home.pendingBriefings', { count: incompleteBriefings }) : t('owner.home.briefingsComplete')}
            body={t('owner.briefings.completedEmployees', { completed: briefingCompleted, assigned: briefingAssigned })}
            onPress={() => navigation.navigate('BriefingsOwnerTab')} />
        )}

        {finance.data && <Text variant="labelLarge" style={styles.sectionHeader}>{t('owner.home.locations')}</Text>}
        {finance.data?.locations.map(location => (
          <AccessibleActionCard key={location.locationId} cardStyle={styles.locationCard}
            accessibilityLabel={`${location.locationName}, ${t('owner.home.laborPercent', { percent: location.laborPercent?.toFixed(1) ?? '—' })}`}
            accessibilityHint={t('owner.home.tapToView')}
            onPress={() => navigation.navigate('LocationDetail', { locationId: location.locationId })}>
            <>
              <View style={styles.locationHeader}>
                <View style={styles.locationName}>
                  <MaterialCommunityIcons name="map-marker" size={16} color="#5F5F5F" />
                  <Text variant="titleMedium" style={styles.bold}>{location.locationName}</Text>
                </View>
                <Text variant="bodySmall" style={styles.muted}>{t('owner.home.laborPercent', { percent: location.laborPercent?.toFixed(1) ?? '—' })}</Text>
              </View>
              <View style={styles.locationRow}>
                <LocationStat label={t('owner.finance.revenue')} value={compactMoney(t, location.revenue)} color="#2E7D32" />
                <LocationStat label={t('owner.finance.expenses')} value={compactMoney(t, location.expenses)} color="#E65100" />
                <LocationStat label={t('owner.finance.labor')} value={compactMoney(t, location.labor)} color="#1565C0" />
                <LocationStat label={t('owner.finance.profit')} value={compactMoney(t, location.profit)} color={location.profit < 0 ? '#C62828' : '#2E7D32'} />
              </View>
            </>
          </AccessibleActionCard>
        ))}
        <View style={styles.spacer} />
      </ScrollView>
    </SafeAreaView>
  );
};

const KpiItem: React.FC<{ label: string; value: string; highlight?: boolean }> = ({ label, value, highlight }) => (
  <View style={styles.kpiItem}>
    <Text style={[styles.kpiItemValue, highlight && styles.kpiHighlight]}>{value}</Text>
    <Text style={styles.kpiItemLabel}>{label}</Text>
  </View>
);

const LocationStat: React.FC<{ label: string; value: string; color: string }> = ({ label, value, color }) => (
  <View style={styles.locationStat}>
    <Text style={[styles.locationStatValue, { color }]}>{value}</Text>
    <Text style={styles.locationStatLabel}>{label}</Text>
  </View>
);

const OwnerAlert: React.FC<{ icon: string; title: string; body: string; onPress: () => void }> = ({ icon, title, body, onPress }) => (
  <AccessibleActionCard cardStyle={styles.alertCard} accessibilityLabel={title} accessibilityHint={body} onPress={onPress}>
    <View style={styles.actionContent}>
      <MaterialCommunityIcons name={icon} size={28} color="#1565C0" />
      <View style={styles.flex}>
        <Text variant="titleSmall" style={styles.semibold}>{title}</Text>
        <Text variant="bodySmall" style={styles.muted}>{body}</Text>
      </View>
      <Text style={styles.alertArrow}>›</Text>
    </View>
  </AccessibleActionCard>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  semibold: { fontWeight: '600' },
  muted: { color: '#5F5F5F' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontWeight: '700', color: '#1A1A1A' },
  subtitle: { color: '#9E9E9E' },
  scroll: { paddingBottom: 16 },
  notice: { marginHorizontal: 16, marginVertical: 6 },
  kpiCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 20, elevation: 4, backgroundColor: '#1565C0' },
  kpiLabel: { color: 'rgba(255,255,255,0.7)', letterSpacing: 0, fontSize: 11, marginBottom: 4 },
  kpiValue: { fontWeight: '700', color: '#FFFFFF', lineHeight: 56 },
  kpiSub: { color: 'rgba(255,255,255,0.7)', marginBottom: 12 },
  kpiBar: { height: 4, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 2, marginBottom: 16 },
  kpiBarFill: { height: 4, backgroundColor: '#FFFFFF', borderRadius: 2 },
  kpiRow: { flexDirection: 'row', alignItems: 'center' },
  kpiItem: { flex: 1, alignItems: 'center' },
  kpiItemValue: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  kpiHighlight: { color: '#69F0AE' },
  kpiItemLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 2 },
  kpiDivider: { width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.3)' },
  actionCard: { marginHorizontal: 16, marginVertical: 6, borderRadius: 16, elevation: 1 },
  payrollOk: { backgroundColor: '#E8F5E9' },
  payrollWarn: { backgroundColor: '#FFF3E0' },
  okText: { color: '#2E7D32' },
  warnText: { color: '#E65100' },
  arrow: { fontSize: 24, color: '#5F5F5F' },
  actionContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionHeader: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4, color: '#9E9E9E', letterSpacing: 0, fontSize: 11 },
  locationCard: { marginHorizontal: 16, marginVertical: 4, borderRadius: 14, backgroundColor: '#FFFFFF' },
  locationHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
  locationName: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  locationRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#F5F5F5', paddingTop: 10 },
  locationStat: { alignItems: 'center', flex: 1 },
  locationStatValue: { fontWeight: '700', fontSize: 15 },
  locationStatLabel: { color: '#9E9E9E', fontSize: 11, marginTop: 2 },
  alertCard: { marginHorizontal: 16, marginVertical: 4, borderRadius: 14, backgroundColor: '#FFFFFF' },
  alertArrow: { fontSize: 24, color: '#BDBDBD' },
  spacer: { height: 32 },
});
