import React from 'react';
import { StyleSheet, ScrollView, RefreshControl, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQuery } from '../../api/hooks';
import { getRewardProgress } from '../../api/payroll';
import { QueryBoundary } from '../../components/ApiFeedback';
import { PenaltyHistory, PointsList, RewardProgressCard } from '../../components/RewardsPanel';
import { useWorkspace } from '../../runtime/WorkspaceContext';

/** The employee's reward progress, points of the reporting window and money penalties. */
export const EmployeePenaltiesScreen: React.FC = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api } = useWorkspace();
  const progress = useQuery(signal => getRewardProgress(api, undefined, signal), [api]);

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={progress.refreshing} onRefresh={() => progress.reload('refresh')} />}>
        <QueryBoundary loading={progress.loading} error={progress.error} onRetry={() => progress.reload()} hasData={!!progress.data}>
          {progress.data && <>
            <RewardProgressCard progress={progress.data} />
            <Text variant="labelSmall" style={styles.sectionLabel}>{t('employee.points.pointsForPeriod')}</Text>
            <PointsList entries={progress.data.entries} />
          </>}
        </QueryBoundary>
        <Text variant="labelSmall" style={[styles.sectionLabel, styles.penaltiesLabel]}>{t('employee.points.myPenalties')}</Text>
        <PenaltyHistory api={api} />
        <View style={styles.spacer} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16 },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, fontWeight: '600', marginBottom: 10 },
  penaltiesLabel: { marginTop: 20 },
  spacer: { height: 40 },
});
