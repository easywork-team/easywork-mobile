import React, { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { listNotifications, markAllNotificationsRead, markNotificationRead, ServerNotification } from '../../api/notifications';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { EmptyState } from '../../ui';
import { routeForDestination } from '../../utils/notificationRouter';
import { notificationText } from '../../utils/notificationText';

type Props = { navigation: any };

const severityIcon = (severity: string): { name: string; color: string } => ({
  success: { name: 'check-circle-outline', color: '#2E7D32' },
  warning: { name: 'alert-outline', color: '#E65100' },
  error: { name: 'alert-circle-outline', color: '#C62828' },
} as Record<string, { name: string; color: string }>)[severity] ?? { name: 'bell-outline', color: '#1565C0' };

export const NotificationCenterScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api, tenant } = useWorkspace();
  const query = useQuery(signal => listNotifications(api, {}, signal), [api]);
  const more = useAction();
  const mark = useAction();
  const [routeMissing, setRouteMissing] = useState(false);
  const page = query.data;
  const items = page?.items ?? [];

  const loadMore = async () => {
    if (!page?.nextBefore) return;
    const next = await more.run(() => listNotifications(api, { before: page.nextBefore! }));
    if (!next) return;
    query.setData(previous => ({
      items: [...(previous?.items ?? []), ...next.items.filter(item => !previous?.items.some(existing => existing.id === item.id))],
      unreadCount: next.unreadCount, nextBefore: next.nextBefore,
    }));
  };

  const markAllRead = async () => {
    const done = await mark.run(async () => { await markAllNotificationsRead(api); return true; });
    if (!done) return;
    query.setData(previous => ({ ...previous!, unreadCount: 0, items: (previous?.items ?? []).map(item => ({ ...item, read: true })) }));
  };

  const open = async (notification: ServerNotification) => {
    setRouteMissing(false);
    if (!notification.read) {
      const updated = await mark.run(() => markNotificationRead(api, notification.id));
      if (!updated) return;
      query.setData(previous => ({
        ...previous!, unreadCount: Math.max(0, (previous?.unreadCount ?? 1) - 1),
        items: (previous?.items ?? []).map(item => item.id === updated.id ? updated : item),
      }));
    }
    const route = routeForDestination(tenant.role, notification.destination);
    if (route) navigation.navigate(route.name, route.params);
    else if (notification.destination) setRouteMissing(true);
  };

  const renderItem = ({ item }: { item: ServerNotification }) => {
    const icon = severityIcon(item.severity);
    const text = notificationText(t, i18n, item);
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={text.body ? `${text.title}. ${text.body}` : text.title}
        accessibilityState={{ disabled: mark.busy }}
        accessibilityHint={item.read ? undefined : t('notifications.unreadHint')}
        disabled={mark.busy}
        onPress={() => open(item)}
        style={[styles.item, !item.read && styles.unread]}>
        <MaterialCommunityIcons name={icon.name} size={24} color={icon.color} />
        <View style={styles.itemText}>
          <Text variant="titleSmall" style={[styles.itemTitle, !item.read && styles.bold]}>{text.title}</Text>
          {text.body ? <Text variant="bodySmall" style={styles.itemBody}>{text.body}</Text> : null}
          <Text variant="bodySmall" style={styles.itemTime}>{new Date(item.createdAt).toLocaleString(i18n.language)}</Text>
        </View>
        {!item.read && <View style={styles.dot} accessibilityElementsHidden importantForAccessibility="no" />}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <View style={styles.header}>
        <Text variant="bodyMedium" style={styles.count}>{t('notifications.unreadCount', { count: page?.unreadCount ?? 0 })}</Text>
        <AppButton variant="text" compact onPress={markAllRead} disabled={!page || page.unreadCount === 0 || mark.busy}>
          {t('notifications.markAllRead')}
        </AppButton>
      </View>
      {routeMissing && <Text accessibilityRole="alert" style={styles.routeMissing}>{t('notifications.route.unauthorized')}</Text>}
      <ApiErrorNotice error={mark.error ?? more.error} style={styles.notice} />
      <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!page}>
        <FlatList
          data={items}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}
          ListEmptyComponent={<EmptyState icon="bell-off-outline" iconColor="#BDBDBD" style={styles.empty} title={t('notifications.none')} />}
          ListFooterComponent={page?.nextBefore ? (
            <AppButton variant="text" onPress={loadMore} loading={more.busy} disabled={more.busy}>{t('notifications.nextPage')}</AppButton>
          ) : null}
        />
      </QueryBoundary>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  count: { color: '#5F5F5F' },
  list: { paddingBottom: 24 },
  item: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14, alignItems: 'flex-start', minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E0E0E0' },
  unread: { backgroundColor: '#F3F8FF' },
  itemText: { flex: 1 },
  itemTitle: { color: '#1A1A1A' },
  bold: { fontWeight: '700' },
  itemBody: { color: '#5F5F5F', marginTop: 2 },
  itemTime: { color: '#9E9E9E', marginTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#1565C0', marginTop: 6 },
  routeMissing: { marginHorizontal: 16, color: '#E65100' },
  notice: { marginHorizontal: 16, marginBottom: 8 },
  empty: { paddingTop: 80 },
});
