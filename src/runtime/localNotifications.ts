/**
 * Seam for notifications the app shows itself: pushes rendered on Android and
 * in the foreground, and the geofence arrival and departure prompts. The native
 * implementation (react-native-notify-kit) is registered by `nativePush.ts`.
 */

/** Data travels as strings, like an FCM data payload. */
export type NotificationData = Record<string, string>;

export type LocalNotification = {
  id: string;
  title: string;
  body: string;
  data: NotificationData;
  /** Buttons on the notification; the id comes back with the press. */
  actions?: { id: string; title: string }[];
};

export interface LocalNotifier {
  /** Asks for permission to show notifications (Android 13+, iOS); resolves whether they may be shown. */
  requestPermission(): Promise<boolean>;
  show(notification: LocalNotification): Promise<void>;
  /** Shows the notification at `at` (epoch ms). */
  schedule(notification: LocalNotification, at: number): Promise<void>;
  cancel(id: string): Promise<void>;
}

export const silentNotifier: LocalNotifier = {
  requestPermission: async () => false,
  show: async () => undefined,
  schedule: async () => undefined,
  cancel: async () => undefined,
};

let notifier: LocalNotifier = silentNotifier;

export function setLocalNotifier(next: LocalNotifier): void {
  notifier = next;
}

export function localNotifier(): LocalNotifier {
  return notifier;
}
