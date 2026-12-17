import { Platform } from 'react-native';
import { getApps } from '@react-native-firebase/app';
import {
  getInitialNotification as getInitialRemoteMessage, getMessaging, getToken, onMessage, onNotificationOpenedApp,
  onTokenRefresh, RemoteMessage, setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, AuthorizationStatus, EventType, Notification, TriggerType } from 'react-native-notify-kit';
import { initI18n } from '../i18n';
import { geofenceAgent } from '../geofence/agent';
import { LocalNotification, LocalNotifier, NotificationData, setLocalNotifier } from './localNotifications';
import { handleNotificationDelivered, handleNotificationInteraction } from './notificationInteractions';
import { openPush, parsePushData, pushNotificationText, setPushTokenSource } from './push';

/**
 * Native push glue, registered once from `index.js` (outside React, so the
 * background handlers exist before any component mounts):
 *
 * - token: Firebase Cloud Messaging, only when the Firebase project files are
 *   in the build (docs/push.md); otherwise push stays "unavailable";
 * - display: Android pushes are data-only and the app renders them from the
 *   catalog with notify-kit; iOS shows the server's alert itself, and the app
 *   renders a push itself only while it is in the foreground;
 * - taps from both libraries go through `handleNotificationInteraction`.
 */

const CHANNEL_ID = 'easywork';
const ARRIVAL_CATEGORY = 'geofence-arrival';

const firebaseReady = () => getApps().length > 0;

function stringData(data: RemoteMessage['data']): NotificationData {
  const out: NotificationData = {};
  for (const [key, value] of Object.entries(data ?? {})) if (typeof value === 'string') out[key] = value;
  return out;
}

async function ensureChannel(title: string): Promise<void> {
  if (Platform.OS === 'android') await notifee.createChannel({ id: CHANNEL_ID, name: title, importance: AndroidImportance.HIGH });
}

function toNotification(notification: LocalNotification): Notification {
  const actions = notification.actions ?? [];
  return {
    id: notification.id, title: notification.title, body: notification.body, data: notification.data,
    android: {
      channelId: CHANNEL_ID, smallIcon: 'ic_launcher', pressAction: { id: 'default', launchActivity: 'default' },
      // No launchActivity: "Start shift" is handled in the background without opening the app.
      actions: actions.map(action => ({ title: action.title, pressAction: { id: action.id } })),
    },
    ios: actions.length ? { categoryId: ARRIVAL_CATEGORY } : undefined,
  };
}

async function prepare(notification: LocalNotification): Promise<void> {
  const t = (await initI18n()).t;
  await ensureChannel(t('pushSetup.channelName'));
  if (Platform.OS === 'ios' && notification.actions?.length) {
    await notifee.setNotificationCategories([{
      id: ARRIVAL_CATEGORY, actions: notification.actions.map(action => ({ id: action.id, title: action.title })),
    }]);
  }
}

export const notifyKitNotifier: LocalNotifier = {
  requestPermission: async () => {
    const settings = await notifee.requestPermission();
    return settings.authorizationStatus === AuthorizationStatus.AUTHORIZED || settings.authorizationStatus === AuthorizationStatus.PROVISIONAL;
  },
  show: async notification => {
    await prepare(notification);
    await notifee.displayNotification(toNotification(notification));
  },
  schedule: async (notification, at) => {
    await prepare(notification);
    await notifee.createTriggerNotification(toNotification(notification), { type: TriggerType.TIMESTAMP, timestamp: at });
  },
  cancel: id => notifee.cancelNotification(id),
};

/** Renders a server push from its catalog key in the device language. */
async function displayPush(message: RemoteMessage): Promise<void> {
  const data = stringData(message.data);
  const push = parsePushData(data);
  if (!push) return;
  const i18n = await initI18n();
  const text = pushNotificationText(i18n.t, i18n, push);
  await notifyKitNotifier.show({ id: push.id, title: text.title, body: text.body, data });
}

const interact = (data: NotificationData | undefined, actionId: string | null) =>
  handleNotificationInteraction({ data, actionId }, { agent: geofenceAgent(), open: openPush });

let installed = false;

export function installNativePush(): void {
  if (installed) return;
  installed = true;
  setLocalNotifier(notifyKitNotifier);

  const onNotifyKitEvent = async ({ type, detail }: { type: EventType; detail: { notification?: Notification; pressAction?: { id: string } } }) => {
    const data = detail.notification?.data as NotificationData | undefined;
    if (type === EventType.PRESS) await interact(data, null);
    else if (type === EventType.ACTION_PRESS) await interact(data, detail.pressAction?.id ?? null);
    else if (type === EventType.DELIVERED) await handleNotificationDelivered(data, geofenceAgent());
  };
  notifee.onBackgroundEvent(onNotifyKitEvent);
  notifee.onForegroundEvent(event => { onNotifyKitEvent(event).catch(() => undefined); });
  notifee.getInitialNotification().then(initial => {
    if (initial) return interact(initial.notification.data as NotificationData | undefined, initial.pressAction.id === 'default' ? null : initial.pressAction.id);
    return undefined;
  }).catch(() => undefined);

  if (!firebaseReady()) return;
  const messaging = getMessaging();
  setPushTokenSource({
    getToken: () => getToken(messaging),
    requestPermission: () => notifyKitNotifier.requestPermission(),
    onTokenRefresh: listener => onTokenRefresh(messaging, listener),
  });
  // Android delivers data-only pushes here when the app is in the background or closed.
  setBackgroundMessageHandler(messaging, async message => {
    if (Platform.OS === 'android') await displayPush(message);
  });
  onMessage(messaging, message => { displayPush(message).catch(() => undefined); });
  // iOS alerts are shown by the system; their taps arrive through Firebase.
  onNotificationOpenedApp(messaging, message => { interact(stringData(message.data), null).catch(() => undefined); });
  getInitialRemoteMessage(messaging).then(message => {
    if (message) return interact(stringData(message.data), null);
    return undefined;
  }).catch(() => undefined);
}
