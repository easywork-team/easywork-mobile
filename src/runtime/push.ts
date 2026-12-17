import { Platform } from 'react-native';
import type { i18n as I18n, TFunction } from 'i18next';
import { UsersApi } from '../api/users';
import type { NotificationDestination, ServerNotification } from '../api/notifications';
import { notificationText, NotificationText } from '../utils/notificationText';
import { createLinkBuffer } from '../navigation/linkBuffer';

/**
 * Seam for push notifications. `nativePush.ts` (registered in `index.js`)
 * supplies the Firebase Cloud Messaging token; builds without the Firebase
 * project files (docs/push.md) keep the default source, which has no token, so
 * nothing is registered.
 *
 * Registration is an upsert keyed by token, so calling it on every sign-in and
 * token refresh is safe. Received pushes are rendered with
 * `pushNotificationText`; a tap is handed to `openPush`, and the app opens the
 * notification's organization and destination.
 */
export interface PushTokenSource {
  getToken(): Promise<string | null>;
  /** Asks to show notifications (iOS, Android 13+); resolves whether they may be shown. */
  requestPermission?(): Promise<boolean>;
  /** Calls `listener` with every new token; returns the unsubscribe function. */
  onTokenRefresh?(listener: (token: string) => void): () => void;
}

let source: PushTokenSource = { getToken: async () => null };

export function setPushTokenSource(next: PushTokenSource): void {
  source = next;
}

const native = () => Platform.OS === 'ios' || Platform.OS === 'android';

/**
 * Registers this device for push after sign-in; failures are reported, never thrown at the UI.
 * `denied` means the person turned notifications off, so the server is not asked to send any.
 */
export async function registerPushDevice(users: UsersApi): Promise<'registered' | 'unavailable' | 'denied' | 'failed'> {
  if (!native()) return 'unavailable';
  try {
    const token = await source.getToken();
    if (!token) return 'unavailable';
    if (source.requestPermission && !(await source.requestPermission())) return 'denied';
    await users.registerPushDevice(token, Platform.OS as 'ios' | 'android');
    return 'registered';
  } catch {
    return 'failed';
  }
}

/**
 * Re-registers whenever Firebase rotates the token while someone is signed in.
 * `onResult` receives each outcome, so a failure is never lost silently.
 */
export function watchPushTokenRefresh(users: UsersApi, signedIn: () => boolean,
  onResult: (result: 'registered' | 'failed') => void = () => undefined): () => void {
  if (!native() || !source.onTokenRefresh) return () => undefined;
  return source.onTokenRefresh(token => {
    if (!token || !signedIn()) return;
    users.registerPushDevice(token, Platform.OS as 'ios' | 'android').then(() => onResult('registered'), () => onResult('failed'));
  });
}

/** A tapped notification: the organization to select and the screen to open there. */
export type PushOpen = { organizationId: string; destination: NotificationDestination | null };

/** Taps wait here until navigation is ready and the session is restored (cold start). */
export const pushOpens = createLinkBuffer<PushOpen>();

export function openPush(open: PushOpen): void {
  pushOpens.receive(open);
}

/** Forgets this device before sign-out so the next person on the phone gets no pushes for the previous one. */
export async function unregisterPushDevice(users: UsersApi): Promise<'unregistered' | 'unavailable' | 'failed'> {
  if (!native()) return 'unavailable';
  try {
    const token = await source.getToken();
    if (!token) return 'unavailable';
    await users.unregisterPushDevice(token);
    return 'unregistered';
  } catch {
    return 'failed';
  }
}

/** A push as the server sends it: FCM data values are strings, `params` and `destination` JSON. */
export type PushNotification = Pick<ServerNotification, 'id' | 'type' | 'key' | 'severity' | 'params' | 'destination' | 'createdAt'> & {
  organizationId: string;
};

const json = (value: string | undefined): unknown => {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
};

/** Parses an FCM data payload; null when it is not an EasyWork notification. */
export function parsePushData(data: Record<string, string | object | undefined> | undefined): PushNotification | null {
  const text = (name: string) => (typeof data?.[name] === 'string' ? data[name] as string : '');
  if (!text('notificationId') || !text('organizationId') || !text('key')) return null;
  const params = json(text('params'));
  const destination = json(text('destination')) as Partial<NotificationDestination> | null;
  return {
    id: text('notificationId'),
    organizationId: text('organizationId'),
    type: text('type'),
    key: text('key'),
    severity: text('severity') || 'info',
    params: params !== null && typeof params === 'object' && !Array.isArray(params) ? params as Record<string, unknown> : {},
    destination: destination && typeof destination.kind === 'string'
      ? { kind: destination.kind, ...(typeof destination.id === 'string' ? { id: destination.id } : {}) }
      : null,
    createdAt: text('createdAt'),
  };
}

/** The local notification's title and body, from the same catalog as the in-app list. */
export function pushNotificationText(t: TFunction, i18n: Pick<I18n, 'exists' | 'language'>, push: PushNotification): NotificationText {
  return notificationText(t, i18n, push);
}
