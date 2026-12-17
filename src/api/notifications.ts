import { segment } from './client';
import { bool, instant, list, num, optInstant, record, str, uuid } from './contract';
import { TenantRequester } from './tenantScope';

/** Where tapping a notification leads: a resource kind and, usually, its id. */
export type NotificationDestination = { kind: string; id?: string };

export type ServerNotification = {
  id: string;
  type: string;
  /** Catalog key; the text is rendered on the device by `notificationText` from `key` + `params`. */
  key: string;
  severity: 'info' | 'success' | 'warning' | 'error' | string;
  params: Record<string, unknown>;
  destination: NotificationDestination | null;
  read: boolean;
  createdAt: string;
};

export function parseNotification(value: unknown): ServerNotification {
  const n = record(value);
  let destination: NotificationDestination | null = null;
  if (n.destination !== null && n.destination !== undefined) {
    const d = record(n.destination);
    destination = { kind: str(d.kind), ...(typeof d.id === 'string' ? { id: d.id } : {}) };
  }
  const params = n.params !== null && typeof n.params === 'object' && !Array.isArray(n.params) ? n.params as Record<string, unknown> : {};
  return {
    id: uuid(n.id), type: str(n.type), key: str(n.key), severity: str(n.severity), params,
    destination, read: bool(n.read), createdAt: instant(n.createdAt),
  };
}

export type NotificationPage = { items: ServerNotification[]; unreadCount: number; nextBefore: string | null };

/** Newest first; pass `nextBefore` back as `before` for the next page. */
export async function listNotifications(api: TenantRequester, query: { unread?: boolean; before?: string; limit?: number } = {}, signal?: AbortSignal): Promise<NotificationPage> {
  const body = record(await api.request('/notifications', {
    query: { unread: query.unread === undefined ? undefined : String(query.unread), before: query.before, limit: query.limit ?? 30 }, signal,
  }));
  return { items: list(body.items, parseNotification), unreadCount: num(body.unreadCount), nextBefore: optInstant(body.nextBefore) };
}

export async function unreadNotificationCount(api: TenantRequester, signal?: AbortSignal): Promise<number> {
  return num(record(await api.request('/notifications/unread-count', { signal })).count);
}

export async function markNotificationRead(api: TenantRequester, id: string, read = true): Promise<ServerNotification> {
  return parseNotification(await api.request(`/notifications/${segment(id)}`, { method: 'PATCH', body: { read } }));
}

export async function markAllNotificationsRead(api: TenantRequester): Promise<number> {
  return num(record(await api.request('/notifications/read-all', { method: 'POST' })).updated);
}

