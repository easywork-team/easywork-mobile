import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { LaborAlert } from '../api/payroll';
import { formatDay } from '../utils/dates';
import { DecorativeIcon } from './accessibility/AccessibleControls';
import { colors, radii, spacing } from '../theme/tokens';

/** Georgian Labor Code alerts of a payroll record. Informational: they never block approval or closing. */
export function LaborAlertsCard({ alerts }: { alerts: ReadonlyArray<LaborAlert> }) {
  const { t, i18n } = useTranslation();
  if (alerts.length === 0) return null;
  const day = (value: string) => formatDay(value, i18n.language, { day: 'numeric', month: 'short' });
  return (
    <Card style={styles.card} mode="contained">
      <Card.Content style={styles.content}>
        <View style={styles.row}>
          <DecorativeIcon name="scale-balance" size={20} color={colors.warning} />
          <Text variant="titleSmall" style={styles.title} accessibilityRole="header">{t('laborAlerts.title')}</Text>
        </View>
        {alerts.map(alert => (
          <Text key={`${alert.code}-${alert.date}`} variant="bodySmall" style={styles.item}>
            {t(`laborAlerts.${alert.code}`, { date: day(alert.date), hours: alert.hours, limit: alert.limit })}
          </Text>
        ))}
        <Text variant="bodySmall" style={styles.note}>{t('laborAlerts.note')}</Text>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.lg, marginVertical: 6, borderRadius: radii.lg, backgroundColor: colors.surfaceWarning },
  content: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { fontWeight: '700', color: colors.warning },
  item: { color: colors.textPrimary },
  note: { color: colors.textSecondary, marginTop: spacing.xs },
});
