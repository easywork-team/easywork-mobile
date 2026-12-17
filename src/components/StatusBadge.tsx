import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { colors, radii, spacing, typography } from '../theme/tokens';

type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'default';

interface Props {
  label: string;
  variant?: BadgeVariant;
}

const COLORS: Record<BadgeVariant, { bg: string; text: string }> = {
  success: { bg: colors.surfaceSuccess, text: colors.success },
  warning: { bg: colors.surfaceWarning, text: colors.warning },
  error: { bg: colors.surfaceError, text: colors.destructive },
  info: { bg: colors.surfaceInfo, text: colors.primary },
  default: { bg: colors.surfaceMuted, text: colors.textSecondary },
};

export const StatusBadge: React.FC<Props> = ({ label, variant = 'default' }) => {
  const palette = COLORS[variant];
  return (
    <View accessible={false} style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.text }]}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.md,
    alignSelf: 'flex-start',
    minHeight: 24,
    justifyContent: 'center',
  },
  text: {
    ...typography.badge,
  },
});
