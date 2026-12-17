import React from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Card, Divider, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { DetailRecoveryState } from '../../components/DetailRecoveryState';
import { QueryBoundary } from '../../components/ApiFeedback';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { isApiError } from '../../api/client';
import { useQuery } from '../../api/hooks';
import { getFinancialSummary } from '../../api/payroll';
import { getLocation } from '../../api/staff';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { formatDay } from '../../utils/dates';
import { formatMoney } from '../../utils/money';

type Props = {
  navigation: any;
  route: { params?: { locationId?: string } };
};

/** One location's profit and loss for the current month, its manager and staff count. */
export const LocationDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const locationId = route.params?.locationId ?? '';
  const query = useQuery(async signal => {
    const [location, finance] = await Promise.all([getLocation(api, locationId, signal), getFinancialSummary(api, { locationId }, signal)]);
    return { location, finance, figures: finance.locations.find(item => item.locationId === locationId) ?? null };
  }, [api, locationId]);

  if (!locationId || isApiError(query.error, 404) || isApiError(query.error, 403)) {
    return <DetailRecoveryState kind={isApiError(query.error, 403) ? 'unauthorized' : 'notFound'} role="owner" navigation={navigation} />;
  }

  const data = query.data;
  const figures = data?.figures;
  const currency = t('common.currency');
  const revenueRows = Object.entries(figures?.revenueByCategory ?? {}).filter(([, amount]) => amount !== 0);
  const expenseRows = Object.entries(figures?.expensesByCategory ?? {}).filter(([, amount]) => amount !== 0);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom', 'left', 'right']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!data}>
          {data && <>
            <View style={styles.headerCard}>
              <View style={styles.nameRow}>
                <MaterialCommunityIcons name="map-marker" size={22} color="#5F5F5F" />
                <Text variant="headlineMedium" style={styles.name}>{data.location.name}</Text>
              </View>
              {data.location.address ? <Text variant="bodyMedium" style={styles.address}>{data.location.address}</Text> : null}
              <Text variant="bodySmall" style={styles.address}>
                {t('owner.location.managerLine', { name: data.location.managerName ?? t('owner.managerAssignment.unassigned') })}
                {' · '}{t('owner.location.staffCount', { count: data.location.employeeCount })}
              </Text>
              <Text variant="bodySmall" style={styles.address}>
                {t('owner.location.periodLine', {
                  from: formatDay(data.finance.from, i18n.language, { day: 'numeric', month: 'short' }),
                  to: formatDay(data.finance.to, i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }),
                })}
              </Text>
            </View>

            {figures && <>
              <Card style={[styles.card, styles.profitCard]}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.whiteLabel}>{t('owner.location.profitLoss')}</Text>
                  <Text variant="displaySmall" style={styles.profitValue}>{formatMoney(t, figures.profit)}</Text>
                  <Text variant="bodySmall" style={styles.whiteSub}>
                    {figures.marginPercent === null ? t('owner.location.noRevenue') : t('owner.location.margin', { percent: figures.marginPercent.toFixed(1) })}
                  </Text>
                </Card.Content>
              </Card>

              <Card style={styles.detailCard} mode="elevated" elevation={1}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.sectionLabel}>{t('owner.location.financialReport')}</Text>
                  <PLRow label={t('owner.finance.revenue')} value={figures.revenue} currency={currency} />
                  {revenueRows.map(([category, amount]) => (
                    <PLRow key={`r-${category}`} label={t(`owner.location.revenueCategory.${category}`)} value={amount} subItem currency={currency} />
                  ))}
                  <PLRow label={t('owner.location.totalExpenses')} value={-figures.expenses} currency={currency} />
                  {expenseRows.map(([category, amount]) => (
                    <PLRow key={`e-${category}`} label={t(`owner.location.expenseCategory.${category}`)} value={-amount} subItem currency={currency} />
                  ))}
                  <PLRow label={t('owner.finance.labor')} value={-figures.labor} currency={currency} />
                  <Divider style={styles.divider} />
                  <PLRow label={t('owner.finance.profit')} value={figures.profit} highlight currency={currency} />
                </Card.Content>
              </Card>

              <Card style={styles.detailCard} mode="elevated" elevation={1}>
                <Card.Content>
                  <Text variant="labelLarge" style={styles.sectionLabel}>{t('owner.home.laborShare')}</Text>
                  <Text variant="displaySmall" style={styles.laborValue}>{figures.laborPercent === null ? '—' : `${figures.laborPercent.toFixed(1)}%`}</Text>
                  <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.min(figures.laborPercent ?? 0, 100)}%` }]} /></View>
                  <Text variant="bodySmall" style={styles.hint}>{t('owner.location.recommendedRange')}</Text>
                </Card.Content>
              </Card>
            </>}
            <AppButton variant="secondary" icon="account-tie" onPress={() => navigation.navigate('ManagerAssignment')}>
              {t('owner.managerAssignment.assignManager')}
            </AppButton>
          </>}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScrollView>
    </SafeAreaView>
  );
};

const PLRow: React.FC<{ label: string; value: number; subItem?: boolean; highlight?: boolean; currency: string }> = ({ label, value, subItem, highlight, currency }) => (
  <View style={styles.row}>
    <Text variant={highlight ? 'titleMedium' : 'bodyMedium'} style={[styles.rowLabel, subItem && styles.rowSub, highlight && styles.bold]}>
      {subItem ? `  · ${label}` : label}
    </Text>
    <Text variant={highlight ? 'titleMedium' : 'bodyMedium'} style={[styles.rowValue, value > 0 && styles.positive, value < 0 && styles.negative, highlight && styles.bold]}>
      {value > 0 ? '+' : value < 0 ? '−' : ''}{currency}{Math.abs(value).toFixed(2)}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  bold: { fontWeight: '700' },
  scroll: { padding: 16 },
  headerCard: { marginBottom: 16, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  name: { fontWeight: '700', color: '#1A1A1A', flex: 1 },
  address: { color: '#5F5F5F' },
  card: { borderRadius: 20, marginBottom: 12, elevation: 4 },
  profitCard: { backgroundColor: '#1565C0' },
  profitValue: { fontWeight: '700', color: '#FFFFFF' },
  whiteSub: { color: 'rgba(255,255,255,0.7)' },
  detailCard: { borderRadius: 16, backgroundColor: '#FFFFFF', marginBottom: 12 },
  whiteLabel: { color: 'rgba(255,255,255,0.7)', letterSpacing: 0, fontSize: 11, marginBottom: 4 },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 8 },
  laborValue: { fontWeight: '700', color: '#1565C0' },
  bar: { height: 8, backgroundColor: '#E0E0E0', borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  barFill: { height: 8, borderRadius: 4, backgroundColor: '#1565C0' },
  hint: { color: '#5F5F5F', marginTop: 4 },
  divider: { marginVertical: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, gap: 12 },
  rowLabel: { color: '#1A1A1A', flex: 1 },
  rowSub: { color: '#9E9E9E', fontSize: 13 },
  rowValue: { fontWeight: '500' },
  positive: { color: '#2E7D32' },
  negative: { color: '#C62828' },
  spacer: { height: 32 },
});
