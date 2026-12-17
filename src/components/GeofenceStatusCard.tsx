import React from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { Card, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { AppButton, DecorativeIcon } from './accessibility/AccessibleControls';
import type { GeofenceTracking } from '../geofence/useGeofenceTracking';
import { colors, radii, spacing } from '../theme/tokens';

type State = 'servicesOff' | 'askPermission' | 'blocked' | 'on' | null;

/** What the employee needs to know about automatic clock-in right now. */
export function geofenceCardState(tracking: Pick<GeofenceTracking, 'supported' | 'status' | 'servicesEnabled'>): State {
  const { supported, status, servicesEnabled } = tracking;
  if (!supported || !status || status.access === 'unavailable') return null;
  if (servicesEnabled === false) return 'servicesOff';
  if (status.access === 'always') return 'on';
  if (status.access === 'undetermined' || status.canAskAgain) return 'askPermission';
  return 'blocked';
}

const openLocationSettings = () => (Platform.OS === 'android'
  ? Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => Linking.openSettings())
  : Linking.openSettings());

/**
 * Automatic clock-in status on the employee home screen (VISION FR-01). When
 * location is off or refused, it says so and that the shift is then recorded
 * as a manual entry for the manager to review; the manual button stays usable.
 */
export function GeofenceStatusCard({ tracking }: { tracking: GeofenceTracking }) {
  const { t } = useTranslation();
  const state = geofenceCardState(tracking);
  if (!state) return null;

  if (state === 'on') {
    return (
      <View style={styles.onRow} accessible accessibilityLabel={t('geofence.onBody')}>
        <DecorativeIcon name="map-marker-check" size={18} color={colors.success} />
        <Text variant="bodySmall" style={styles.onText}>{t('geofence.onBody')}</Text>
      </View>
    );
  }

  const content = {
    servicesOff: { icon: 'map-marker-off', title: t('geofence.servicesOffTitle'), body: t('geofence.servicesOffBody'), action: t('geofence.openLocationSettings') },
    askPermission: { icon: 'map-marker-radius', title: t('geofence.askTitle'), body: t('geofence.askBody'), action: t('geofence.allowLocation') },
    blocked: { icon: 'map-marker-alert', title: t('geofence.blockedTitle'), body: t('geofence.blockedBody'), action: t('geofence.openSettings') },
  }[state];
  const onPress = state === 'askPermission' ? () => { tracking.enable(); }
    : state === 'servicesOff' ? () => { openLocationSettings(); } : () => { Linking.openSettings(); };

  return (
    <Card style={[styles.card, state === 'askPermission' ? styles.info : styles.warning]} mode="contained">
      <Card.Content style={styles.content}>
        <View style={styles.header}>
          <DecorativeIcon name={content.icon} size={24} color={state === 'askPermission' ? colors.primary : colors.warning} />
          <Text variant="titleSmall" style={styles.title} accessibilityRole="header">{content.title}</Text>
        </View>
        <Text variant="bodySmall" style={styles.body}>{content.body}</Text>
        <AppButton variant={state === 'askPermission' ? 'primary' : 'secondary'} compact onPress={onPress}
          loading={tracking.enabling} disabled={tracking.enabling} style={styles.button}>
          {content.action}
        </AppButton>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.lg, marginVertical: 6, borderRadius: radii.lg },
  info: { backgroundColor: colors.surfaceInfo },
  warning: { backgroundColor: colors.surfaceWarning },
  content: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontWeight: '700', color: colors.textPrimary },
  body: { color: colors.textSecondary },
  button: { alignSelf: 'flex-start' },
  onRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginHorizontal: spacing.lg, marginVertical: spacing.xs },
  onText: { flex: 1, color: colors.success },
});
