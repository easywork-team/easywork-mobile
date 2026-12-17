import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ApiError, retryAfterSeconds } from '../api/client';
import { errorKey } from '../api/hooks';
import { AppButton, DecorativeIcon } from './accessibility/AccessibleControls';
import { LoadingState } from '../ui/feedback/FeedbackStates';
import { colors, radii, spacing } from '../theme/tokens';

/** A localized message for a failure: the server's stable code when known, otherwise its category. */
export function apiErrorMessage(t: TFunction, error: unknown): string {
  // Sign-in, registration and invitation limits: say how long to wait (rounded up to whole minutes).
  const wait = retryAfterSeconds(error);
  if (wait !== undefined) return t('errors.rateLimitedFor', { minutes: Math.max(1, Math.ceil(wait / 60)) });
  if (error instanceof ApiError && error.code) {
    const key = `errors.codes.${error.code}`;
    const text = t(key);
    if (text && text !== key) return text;
  }
  return t(errorKey(error));
}

/** Server validation message for one form field, if the last failure named it. */
export function fieldError(error: unknown, field: string): string | undefined {
  return error instanceof ApiError ? error.fieldMessage(field) : undefined;
}

/** Inline failure with an optional retry; announced to screen readers as an alert. */
export function ApiErrorNotice({ error, onRetry, style }: { error: unknown; onRetry?: () => void; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <View accessibilityRole="alert" style={[styles.notice, style]}>
      <DecorativeIcon name="alert-circle-outline" size={20} color={colors.destructive} />
      <Text variant="bodySmall" style={styles.text}>{apiErrorMessage(t, error)}</Text>
      {onRetry && <AppButton variant="text" compact onPress={onRetry}>{t('common.retry')}</AppButton>}
    </View>
  );
}

/** Loading, error and content for a whole screen section. */
export function QueryBoundary({ loading, error, onRetry, children, hasData }: {
  loading: boolean; error: unknown; onRetry: () => void; hasData: boolean; children: React.ReactNode;
}) {
  const { t } = useTranslation();
  if (loading && !hasData) return <LoadingState label={t('auth.loading')} style={styles.loading} />;
  if (error && !hasData) return <ApiErrorNotice error={error} onRetry={onRetry} style={styles.block} />;
  return <>{error ? <ApiErrorNotice error={error} onRetry={onRetry} style={styles.block} /> : null}{children}</>;
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md,
    borderRadius: radii.md, backgroundColor: colors.surfaceError,
  },
  text: { flex: 1, color: colors.destructive },
  loading: { paddingVertical: spacing.xxl },
  block: { marginHorizontal: spacing.lg, marginVertical: spacing.sm },
});
