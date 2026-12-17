import type { TFunction } from 'i18next';
import { ApiError } from '../api/client';
import { randomId } from '../api/ids';
import { ClockResult, recordClockEvent, Shift } from '../api/schedule';
import type { Location } from '../api/staff';
import type { TenantRequester } from '../api/tenantScope';
import type { LocalNotifier } from '../runtime/localNotifications';
import { coordinateFields, currentCoordinates, GeofenceCrossing, LocationService } from './location';
import { arrivalShift, buildPlan, departureShift, OrganizationPlan, PlannedShift, prunePlan } from './plan';
import { GeofenceState, GeofenceStore, PendingClock } from './store';

/**
 * Geofence time tracking (VISION FR-01) on the device:
 *
 * - Entering a workplace on a shift day records a pending clock-in (time and
 *   GPS fixed at the crossing) and asks "You've arrived at X. Start your shift?".
 *   Confirming sends it; without an answer it is sent automatically 10 minutes
 *   after the arrival, still with the arrival time.
 * - Leaving sends a geofence clock-out at once. The server then gives the
 *   employee 2 hours to confirm the hours before it applies them minus the
 *   location's non-work buffer.
 * - Events are kept on the device until the server accepts them (offline, app
 *   killed, locked iPhone), and their ids make every resend harmless.
 */

export const AUTO_CONFIRM_MS = 10 * 60e3;

export type MonitoringResult = 'monitoring' | 'idle' | 'noAccess' | 'failed';
export type FlushResult = { sent: number; waiting: number; retryLater: boolean };

export type GeofenceAgentDeps = {
  store: GeofenceStore;
  location: () => LocationService;
  notifier: () => LocalNotifier;
  /** Requests for an organization as the signed-in person; null when nobody is signed in. */
  requester: (organizationId: string) => Promise<TenantRequester | null>;
  /** The notification texts in the person's language (initialises i18n in a background task). */
  translate: () => Promise<TFunction>;
  now?: () => number;
  newId?: () => string;
};

export type GeofenceAgent = {
  /** Saves the organization's upcoming shifts and watches their workplaces when "always" location is allowed. */
  plan(organizationId: string, shifts: Shift[], locations: Location[]): Promise<MonitoringResult>;
  /** Re-applies the saved plan to the OS (after a permission change, for example). */
  syncMonitoring(): Promise<MonitoringResult>;
  handleCrossing(crossing: GeofenceCrossing): Promise<void>;
  /** "Start shift" for a recorded arrival; null when there is none for the shift. */
  confirmArrival(shiftId: string): Promise<ClockResult | null>;
  pendingArrival(shiftId: string): Promise<PendingClock | null>;
  /** Sends every event that is due; keeps the rest. */
  flush(): Promise<FlushResult>;
  /** Sign-out: stops geofencing and forgets the plan and unsent events of this person. */
  clear(): Promise<void>;
};

export const notificationIds = {
  arrival: (shiftId: string) => `geofence-arrival-${shiftId}`,
  autoStart: (shiftId: string) => `geofence-auto-${shiftId}`,
  departure: (shiftId: string) => `geofence-departure-${shiftId}`,
};

export const START_SHIFT_ACTION = 'start-shift';

/** A definitive refusal (the shift is gone, closed or out of window): resending cannot succeed. */
const definitive = (error: unknown) => error instanceof ApiError && error.kind === 'http' && error.status !== undefined &&
  error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);

export function createGeofenceAgent(deps: GeofenceAgentDeps): GeofenceAgent {
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? randomId;
  let queue: Promise<unknown> = Promise.resolve();

  /** Every operation reads and writes the stored state in turn, foreground and background alike. */
  const exclusive = <T>(operation: () => Promise<T>): Promise<T> => {
    const run = queue.then(operation);
    queue = run.catch(() => undefined);
    return run;
  };

  const regionsOf = (state: GeofenceState) => Object.values(state.plans).flatMap(plan => plan.regions);

  /**
   * Hands the plan's regions to the OS when "always" location and location
   * services are on, and stops geofencing otherwise (Android drops geofences
   * when location is switched off, so they are registered again once it is
   * back). The OS is called only when the wanted regions change: registering
   * reports every region's current state as a crossing.
   */
  async function monitor(state: GeofenceState): Promise<{ result: MonitoringResult; state: GeofenceState }> {
    const location = deps.location();
    const regions = regionsOf(state).map(({ identifier, latitude, longitude, radius }) => ({ identifier, latitude, longitude, radius }));
    try {
      let result: MonitoringResult = 'idle';
      let wanted: typeof regions = [];
      if (regions.length) {
        const [{ access }, servicesOn] = await Promise.all([location.status(), location.servicesEnabled()]);
        result = access === 'always' && servicesOn ? 'monitoring' : 'noAccess';
        if (result === 'monitoring') wanted = regions;
      }
      const key = JSON.stringify(wanted);
      if (key === (state.monitored ?? '[]')) return { result, state };
      await location.monitor(wanted);
      return { result, state: { ...state, monitored: key } };
    } catch {
      return { result: 'failed', state };
    }
  }

  /** Applies the plan to the OS and saves what was registered. */
  async function monitorAndSave(state: GeofenceState): Promise<MonitoringResult> {
    const { result, state: next } = await monitor(state);
    if (next !== state) await deps.store.write(next);
    return result;
  }

  function prune(state: GeofenceState): GeofenceState {
    const plans: Record<string, OrganizationPlan> = {};
    for (const [organizationId, plan] of Object.entries(state.plans)) {
      const pruned = prunePlan(plan, now());
      if (pruned.shifts.length) plans[organizationId] = pruned;
    }
    return { ...state, plans };
  }

  const markShift = (state: GeofenceState, shiftId: string, change: Partial<PlannedShift>): GeofenceState => ({
    ...state,
    plans: Object.fromEntries(Object.entries(state.plans).map(([id, plan]) => [id, {
      ...plan, shifts: plan.shifts.map(shift => shift.shiftId === shiftId ? { ...shift, ...change } : shift),
    }])),
  });

  async function send(event: PendingClock): Promise<{ result: ClockResult } | 'drop' | 'retry'> {
    const api = await deps.requester(event.organizationId).catch(() => null);
    if (!api) return 'retry';
    try {
      const result = await recordClockEvent(api, event.shiftId, {
        kind: event.kind, source: 'geofence', occurredAt: event.occurredAt, deviceEventId: event.deviceEventId,
        ...(event.latitude !== undefined && event.longitude !== undefined ? { latitude: event.latitude, longitude: event.longitude } : {}),
      }, event.idempotencyKey);
      return { result };
    } catch (error) {
      return definitive(error) ? 'drop' : 'retry';
    }
  }

  /** Sends due events in the order they happened; stops at the first one that must wait for the network. */
  async function flushLocked(): Promise<FlushResult & { results: Map<string, ClockResult> }> {
    let state = await deps.store.read();
    const results = new Map<string, ClockResult>();
    const keep: PendingClock[] = [];
    let sent = 0;
    let retryLater = false;
    const ordered = [...state.pending].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    for (const event of ordered) {
      const due = event.confirmed || (event.autoConfirmAt !== undefined && now() >= event.autoConfirmAt);
      if (retryLater || !due) { keep.push(event); continue; }
      const outcome = await send(event);
      if (outcome === 'retry') { retryLater = true; keep.push(event); continue; }
      if (outcome !== 'drop') {
        sent++;
        results.set(`${event.shiftId}:${event.kind}`, outcome.result);
        state = markShift(state, event.shiftId, event.kind === 'in' ? { clockedIn: true } : { clockedOut: true });
      }
    }
    state = prune({ ...state, pending: keep });
    await deps.store.write(state);
    return { sent, waiting: keep.length, retryLater, results };
  }

  async function notify(show: (notifier: LocalNotifier, t: TFunction) => Promise<void>): Promise<void> {
    try {
      await show(deps.notifier(), await deps.translate());
    } catch {
      // The event itself is stored and sent; a missing prompt only loses the shortcut.
    }
  }

  const cancelArrivalPrompts = (shiftId: string) => notify(async notifier => {
    await notifier.cancel(notificationIds.arrival(shiftId));
    await notifier.cancel(notificationIds.autoStart(shiftId));
  });

  async function crossingLocked(crossing: GeofenceCrossing): Promise<void> {
    let state = prune(await deps.store.read());
    const region = regionsOf(state).find(item => item.identifier === crossing.regionId);
    if (!region) return;
    // Registering a region reports "outside" too: an exit only counts once the device was seen inside.
    const wasInside = state.inside?.[crossing.regionId] === true;
    state = { ...state, inside: { ...state.inside, [crossing.regionId]: crossing.kind === 'enter' } };
    await deps.store.write(state);
    if (crossing.kind === 'exit' && !wasInside) return;
    const plan = state.plans[region.organizationId];
    const arrived = (shiftId: string) => state.pending.some(event => event.shiftId === shiftId && event.kind === 'in');
    const at = now();

    if (crossing.kind === 'enter') {
      const shift = arrivalShift(plan, region.locationId, at);
      if (!shift || arrived(shift.shiftId)) return;
      const coordinates = await currentCoordinates(deps.location());
      const autoConfirmAt = at + AUTO_CONFIRM_MS;
      state = { ...state, pending: [...state.pending, {
        shiftId: shift.shiftId, organizationId: shift.organizationId, locationName: shift.locationName, kind: 'in',
        occurredAt: new Date(at).toISOString(), ...coordinateFields(coordinates), deviceEventId: newId(), idempotencyKey: newId(),
        autoConfirmAt, confirmed: false,
      }] };
      await deps.store.write(state);
      const data = { source: 'geofence', shiftId: shift.shiftId, organizationId: shift.organizationId };
      await notify(async (notifier, t) => {
        await notifier.show({
          id: notificationIds.arrival(shift.shiftId), title: t('geofence.arrivalTitle', { location: shift.locationName }),
          body: t('geofence.arrivalBody'), data: { ...data, type: 'arrival' },
          actions: [{ id: START_SHIFT_ACTION, title: t('geofence.startShift') }],
        });
        await notifier.schedule({
          id: notificationIds.autoStart(shift.shiftId), title: t('geofence.autoStartedTitle', { location: shift.locationName }),
          body: t('geofence.autoStartedBody'), data: { ...data, type: 'auto' },
        }, autoConfirmAt);
      });
      return;
    }

    const shift = departureShift(plan, region.locationId, at, arrived);
    if (!shift) return;
    const waiting = state.pending.find(event => event.shiftId === shift.shiftId && event.kind === 'in' && !event.confirmed);
    if (waiting && !shift.clockedIn && at < shift.startsAt) {
      // Left again before the shift began (a coffee before work): that arrival did not start the shift.
      state = { ...state, pending: state.pending.filter(event => event !== waiting) };
      await deps.store.write(state);
      await cancelArrivalPrompts(shift.shiftId);
      return;
    }
    if (state.pending.some(event => event.shiftId === shift.shiftId && event.kind === 'out')) return;
    const coordinates = await currentCoordinates(deps.location());
    state = {
      ...state,
      // The person was there: an unanswered arrival is sent before the departure.
      pending: [...state.pending.map(event => event === waiting ? { ...event, confirmed: true } : event), {
        shiftId: shift.shiftId, organizationId: shift.organizationId, locationName: shift.locationName, kind: 'out',
        occurredAt: new Date(at).toISOString(), ...coordinateFields(coordinates), deviceEventId: newId(), idempotencyKey: newId(),
        confirmed: true,
      }],
    };
    await deps.store.write(state);
    if (waiting) await cancelArrivalPrompts(shift.shiftId);
    await flushLocked();
    await notify((notifier, t) => notifier.show({
      id: notificationIds.departure(shift.shiftId), title: t('geofence.departureTitle', { location: shift.locationName }),
      body: t('geofence.departureBody'),
      data: { source: 'geofence', type: 'departure', shiftId: shift.shiftId, organizationId: shift.organizationId },
    }));
  }

  return {
    plan: (organizationId, shifts, locations) => exclusive(async () => {
      const state = await deps.store.read();
      const plan = buildPlan(organizationId, shifts, locations, now());
      const plans = { ...state.plans };
      if (plan.shifts.length) plans[organizationId] = plan; else delete plans[organizationId];
      const next = prune({ ...state, plans });
      await deps.store.write(next);
      return monitorAndSave(next);
    }),

    syncMonitoring: () => exclusive(async () => monitorAndSave(prune(await deps.store.read()))),

    handleCrossing: crossing => exclusive(async () => {
      await crossingLocked(crossing);
      await flushLocked();
      await monitorAndSave(prune(await deps.store.read()));
    }),

    confirmArrival: shiftId => exclusive(async () => {
      const state = await deps.store.read();
      const waiting = state.pending.find(event => event.shiftId === shiftId && event.kind === 'in');
      if (!waiting) return null;
      await deps.store.write({ ...state, pending: state.pending.map(event => event === waiting ? { ...event, confirmed: true } : event) });
      await cancelArrivalPrompts(shiftId);
      const outcome = await flushLocked();
      const result = outcome.results.get(`${shiftId}:in`);
      if (result) return result;
      if (outcome.retryLater) throw new ApiError('network');
      return null;
    }),

    pendingArrival: shiftId => exclusive(async () =>
      (await deps.store.read()).pending.find(event => event.shiftId === shiftId && event.kind === 'in') ?? null),

    flush: () => exclusive(async () => {
      const { sent, waiting, retryLater } = await flushLocked();
      return { sent, waiting, retryLater };
    }),

    clear: () => exclusive(async () => {
      const state = await deps.store.read();
      await deps.store.write({ plans: {}, pending: [] });
      try {
        await deps.location().monitor([]);
      } catch {
        // Nothing is left to match a crossing against, so a geofence that could not be removed records nothing.
      }
      for (const event of state.pending) await cancelArrivalPrompts(event.shiftId);
    }),
  };
}

let agent: GeofenceAgent | null = null;

/** Registered by `index.js` with the native location service; null in tests and unsupported builds. */
export function setGeofenceAgent(next: GeofenceAgent | null): void {
  agent = next;
}

export function geofenceAgent(): GeofenceAgent | null {
  return agent;
}
