import type { GeofenceAgent } from '../geofence/agent';
import { START_SHIFT_ACTION } from '../geofence/agent';
import type { NotificationData } from './localNotifications';
import { parsePushData, PushOpen } from './push';

/** A press on a notification or on one of its buttons (`actionId`). */
export type NotificationInteraction = { data: NotificationData | undefined; actionId: string | null };

export type InteractionDeps = { agent: GeofenceAgent | null; open: (open: PushOpen) => void };

/**
 * One place for every tap, whichever library delivered it (FCM for iOS alerts,
 * notify-kit for notifications the app shows itself):
 *
 * - server pushes open their destination in their organization;
 * - "Start shift" on an arrival prompt confirms the recorded arrival without opening the app;
 * - tapping an arrival opens the home screen, where the arrival can be confirmed;
 * - tapping a departure opens the clock-out confirmation of that shift.
 */
export async function handleNotificationInteraction(interaction: NotificationInteraction, deps: InteractionDeps): Promise<void> {
  const data = interaction.data ?? {};
  if (data.source === 'geofence') {
    const { shiftId, organizationId, type } = data;
    if (!shiftId || !organizationId) return;
    if (interaction.actionId === START_SHIFT_ACTION) {
      // A failed send keeps the confirmed arrival on the device; the next flush sends it.
      await deps.agent?.confirmArrival(shiftId).catch(() => null);
      return;
    }
    deps.open({ organizationId, destination: type === 'departure' ? { kind: 'clock_out', id: shiftId } : null });
    return;
  }
  const push = parsePushData(data);
  if (push) deps.open({ organizationId: push.organizationId, destination: push.destination });
}

/** A scheduled notification fired: the arrival it belongs to is due to be sent without confirmation. */
export async function handleNotificationDelivered(data: NotificationData | undefined, agent: GeofenceAgent | null): Promise<void> {
  if (data?.source === 'geofence' && data.type === 'auto') await agent?.flush();
}
