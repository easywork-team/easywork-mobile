import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Shift } from '../api/schedule';
import { listLocations } from '../api/staff';
import type { TenantRequester } from '../api/tenantScope';
import { localNotifier } from '../runtime/localNotifications';
import { geofenceAgent, MonitoringResult } from './agent';
import { LocationStatus, locationService } from './location';
import type { PendingClock } from './store';

export type GeofenceTracking = {
  /** False when this build has no geofencing (tests, unsupported platforms): the screen shows the manual flow only. */
  supported: boolean;
  status: LocationStatus | null;
  servicesEnabled: boolean | null;
  monitoring: MonitoringResult | null;
  /** An arrival recorded for `shiftId` and not yet sent. */
  pendingArrival: PendingClock | null;
  enabling: boolean;
  /** Two-step request: location while in use, then "all the time", then notifications for the prompts. */
  enable(): Promise<void>;
  refresh(): void;
};

/**
 * Keeps the geofences in step with the employee's shifts on the home screen:
 * saves the plan for this organization, re-checks permission and location
 * services whenever the app returns to the foreground (a revoked permission
 * stops geofencing), and exposes a recorded arrival for `shiftId`.
 */
export function useGeofenceTracking(api: TenantRequester, organizationId: string, shifts: Shift[] | undefined, shiftId: string | undefined): GeofenceTracking {
  const agent = geofenceAgent();
  const [status, setStatus] = useState<LocationStatus | null>(null);
  const [servicesEnabled, setServicesEnabled] = useState<boolean | null>(null);
  const [monitoring, setMonitoring] = useState<MonitoringResult | null>(null);
  const [pendingArrival, setPendingArrival] = useState<PendingClock | null>(null);
  const [enabling, setEnabling] = useState(false);
  const [generation, setGeneration] = useState(0);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const refresh = useCallback(() => setGeneration(value => value + 1), []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => subscription.remove();
  }, [refresh]);

  useEffect(() => {
    if (!agent) return undefined;
    let active = true;
    const location = locationService();
    (async () => {
      const [nextStatus, enabled] = await Promise.all([location.status(), location.servicesEnabled()]);
      if (!active) return;
      setStatus(nextStatus);
      setServicesEnabled(enabled);
      if (shifts) {
        const locations = await listLocations(api);
        const result = await agent.plan(organizationId, shifts, locations);
        if (active) setMonitoring(result);
      }
      await agent.flush();
      const arrival = shiftId ? await agent.pendingArrival(shiftId) : null;
      if (active) setPendingArrival(arrival);
    })().catch(() => {
      // Geofencing is an addition to the manual button; a failure here leaves the manual flow in place.
      if (active) setMonitoring('failed');
    });
    return () => { active = false; };
  }, [agent, api, organizationId, shifts, shiftId, generation]);

  const enable = useCallback(async () => {
    if (!agent || enabling) return;
    setEnabling(true);
    try {
      const location = locationService();
      let current = await location.status();
      if (current.access === 'undetermined' || (current.access === 'denied' && current.canAskAgain)) {
        await location.requestWhenInUse();
        current = await location.status();
      }
      if (current.access === 'whenInUse') await location.requestAlways();
      await localNotifier().requestPermission();
    } catch {
      // The refreshed status below shows what was granted; the manual button keeps working either way.
      if (mounted.current) setMonitoring('failed');
    } finally {
      if (mounted.current) setEnabling(false);
      refresh();
    }
  }, [agent, enabling, refresh]);

  return { supported: !!agent, status, servicesEnabled, monitoring, pendingArrival, enabling, enable, refresh };
}
