import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Checkbox, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { colors, radii, spacing } from '../theme/tokens';

const POINTS = ['period', 'amount', 'iban', 'deductions'] as const;

/**
 * The payout terms and the consent a membership needs before it can become
 * active (sent as `acceptPayoutTerms: true`). Consent is never pre-checked.
 */
export function PayoutTermsConsent({ accepted, onChange, showError = false, disabled = false }: {
  accepted: boolean; onChange: (accepted: boolean) => void; showError?: boolean; disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.container}>
      <Text variant="titleSmall" style={styles.title} accessibilityRole="header">{t('payoutTerms.title')}</Text>
      {POINTS.map(point => (
        <View key={point} style={styles.point}>
          <Text style={styles.bullet} importantForAccessibility="no" accessibilityElementsHidden>•</Text>
          <Text variant="bodySmall" style={styles.text}>{t(`payoutTerms.points.${point}`)}</Text>
        </View>
      ))}
      <Checkbox.Item label={t('payoutTerms.consent')} status={accepted ? 'checked' : 'unchecked'} disabled={disabled}
        onPress={() => onChange(!accepted)} position="leading" mode="android" style={styles.checkbox}
        labelStyle={styles.label} labelVariant="bodyMedium" accessibilityLabel={`${t('payoutTerms.consent')}. ${t('payoutTerms.consentHint')}`} />
      {showError && !accepted ? (
        <Text accessibilityRole="alert" variant="bodySmall" style={styles.error}>{t('payoutTerms.required')}</Text>
      ) : (
        <Text variant="bodySmall" style={styles.text}>{t('payoutTerms.consentHint')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm, padding: spacing.md, marginTop: spacing.sm, gap: spacing.xs },
  title: { fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs },
  point: { flexDirection: 'row', gap: spacing.sm },
  bullet: { color: colors.textSecondary },
  text: { flex: 1, color: colors.textSecondary },
  checkbox: { paddingHorizontal: 0, minHeight: 44 },
  label: { textAlign: 'left', color: colors.textPrimary },
  error: { color: colors.destructive },
});
