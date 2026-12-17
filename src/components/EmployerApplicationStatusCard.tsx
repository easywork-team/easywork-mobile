import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { EmployerApplication, EmployerApplicationStatus } from '../api/users';
import { formatDay } from '../utils/dates';
import { DecorativeIcon } from './accessibility/AccessibleControls';
import { StatusBadge } from './StatusBadge';
import { colors, radii, spacing } from '../theme/tokens';

const LOOK: Record<EmployerApplicationStatus, { icon: string; color: string; badge: 'warning' | 'success' | 'error' }> = {
  submitted: { icon: 'clock-outline', color: colors.warning, badge: 'warning' },
  approved: { icon: 'check-circle', color: colors.success, badge: 'success' },
  rejected: { icon: 'close-circle', color: colors.destructive, badge: 'error' },
};

/** Where the applicant's employer application stands (`GET /employer-applications/mine`). */
export function EmployerApplicationStatusCard({ application }: { application: EmployerApplication }) {
  const { t, i18n } = useTranslation();
  const look = LOOK[application.status];
  const day = (iso: string) => formatDay(iso.slice(0, 10), i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <Card style={styles.card} accessibilityRole="summary">
      <Card.Content style={styles.content}>
        <View style={styles.row}>
          <DecorativeIcon name={look.icon} size={24} color={look.color} />
          <Text variant="titleMedium" style={styles.title}>{application.companyName}</Text>
          <StatusBadge label={t(`employerApplication.status.${application.status}`)} variant={look.badge} />
        </View>
        <Text variant="bodyMedium" style={styles.body}>
          {t(`employerApplication.body.${application.status}`, { date: day(application.decidedAt ?? application.createdAt) })}
        </Text>
        {application.status === 'rejected' && application.decisionReason ? (
          <Text variant="bodyMedium" style={styles.reason}>{t('employerApplication.reason', { reason: application.decisionReason })}</Text>
        ) : null}
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radii.md },
  content: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontWeight: '700', color: colors.textPrimary },
  body: { color: colors.textSecondary },
  reason: { color: colors.textPrimary },
});
