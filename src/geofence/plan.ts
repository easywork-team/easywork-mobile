import type { Shift } from '../api/schedule';
import type { Location } from '../api/staff';
import { dayToDate } from '../utils/dates';
import type { Region } from './location';

/**
 * Which shifts and workplaces geofencing watches, and how a crossing maps to a
 * shift. Pure functions over the employee's published shifts and their
 * locations' geofences (centre + radius configured by the owner or manager).
 */

/** An arrival counts for a shift from this long before it starts (people come early to change). */
export const ARRIVAL_WINDOW_MS = 2 * 3600e3;
/** The server accepts clock events up to 12 hours after the shift end. */
export const DEPARTURE_WINDOW_MS = 12 * 3600e3;

export type PlannedShift = {
  shiftId: string;
  organizationId: string;
  locationId: string;
  locationName: string;
  /** Epoch ms, from the shift's organization-local date and times on this device's clock. */
  startsAt: number;
  endsAt: number;
  clockedIn: boolean;
  clockedOut: boolean;
};

export type PlannedRegion = Region & { organizationId: string; locationId: string; locationName: string };

export type OrganizationPlan = { shifts: PlannedShift[]; regions: PlannedRegion[] };

export const regionId = (organizationId: string, locationId: string) => `${organizationId}:${locationId}`;

function at(day: string, time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  const date = dayToDate(day);
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}

/** Start and end of a shift; an end at or before the start is on the next day (overnight shift). */
export function shiftBounds(shift: Pick<Shift, 'date' | 'startTime' | 'endTime'>): { startsAt: number; endsAt: number } {
  const startsAt = at(shift.date, shift.startTime);
  let endsAt = at(shift.date, shift.endTime);
  if (endsAt <= startsAt) endsAt += 24 * 3600e3;
  return { startsAt, endsAt };
}

/**
 * Shifts geofencing can still act on: published, not declined, not on time
 * off, not finished, and at a location with a geofence. Regions are the
 * distinct locations of those shifts.
 */
export function buildPlan(organizationId: string, shifts: Shift[], locations: Location[], now: number): OrganizationPlan {
  const fenced = new Map(locations
    .filter(l => l.latitude !== null && l.longitude !== null && (l.geofenceRadius ?? 0) > 0)
    .map(l => [l.id, l]));
  const planned: PlannedShift[] = [];
  for (const shift of shifts) {
    if (shift.publication !== 'published' || shift.response === 'declined' || shift.onTimeOff) continue;
    if (shift.status !== 'scheduled' && shift.status !== 'active') continue;
    if (!fenced.has(shift.locationId)) continue;
    const { startsAt, endsAt } = shiftBounds(shift);
    if (endsAt + DEPARTURE_WINDOW_MS < now) continue;
    planned.push({
      shiftId: shift.id, organizationId, locationId: shift.locationId, locationName: shift.locationName, startsAt, endsAt,
      clockedIn: !!shift.timesheet?.clockInAt, clockedOut: !!shift.timesheet?.clockOutAt,
    });
  }
  const regions: PlannedRegion[] = [];
  for (const locationId of new Set(planned.map(shift => shift.locationId))) {
    const location = fenced.get(locationId)!;
    regions.push({
      identifier: regionId(organizationId, locationId), organizationId, locationId, locationName: location.name,
      latitude: location.latitude!, longitude: location.longitude!, radius: location.geofenceRadius!,
    });
  }
  return { shifts: planned.sort((a, b) => a.startsAt - b.startsAt), regions };
}

/** Drops shifts that can no longer receive a clock event, and regions left without a shift. */
export function prunePlan(plan: OrganizationPlan, now: number): OrganizationPlan {
  const shifts = plan.shifts.filter(shift => shift.endsAt + DEPARTURE_WINDOW_MS >= now && !shift.clockedOut);
  const locations = new Set(shifts.map(shift => shift.locationId));
  return { shifts, regions: plan.regions.filter(region => locations.has(region.locationId)) };
}

/** The shift an arrival at `locationId` starts: the earliest one not yet clocked in whose window is open. */
export function arrivalShift(plan: OrganizationPlan, locationId: string, now: number): PlannedShift | null {
  return plan.shifts.find(shift => shift.locationId === locationId && !shift.clockedIn && !shift.clockedOut &&
    now >= shift.startsAt - ARRIVAL_WINDOW_MS && now <= shift.endsAt) ?? null;
}

/**
 * The shift a departure from `locationId` ends: the latest one already started
 * there (clocked in, or with an arrival still waiting) and not clocked out.
 */
export function departureShift(plan: OrganizationPlan, locationId: string, now: number, arrived: (shiftId: string) => boolean): PlannedShift | null {
  const candidates = plan.shifts.filter(shift => shift.locationId === locationId && !shift.clockedOut &&
    (shift.clockedIn || arrived(shift.shiftId)) && now <= shift.endsAt + DEPARTURE_WINDOW_MS);
  return candidates.length ? candidates[candidates.length - 1] : null;
}
