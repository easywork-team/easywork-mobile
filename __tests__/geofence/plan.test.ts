import { parseShift } from '../../src/api/schedule';
import type { Location } from '../../src/api/staff';
import { ARRIVAL_WINDOW_MS, arrivalShift, buildPlan, departureShift, prunePlan, regionId, shiftBounds } from '../../src/geofence/plan';
import { addDays, localDay } from '../../src/utils/dates';
import { ids, shift, timesheet } from '../support/fixtures';

const fenced: Location = {
  id: ids.location, name: 'Rustaveli', address: '', managerId: null, managerName: null, employeeCount: 1, shiftsPerDay: 2,
  shiftDuration: 8, buffer: 30, minStaffPerDay: 1, latitude: 41.7, longitude: 44.8, geofenceRadius: 150,
};
const morning = parseShift(shift());
const evening = parseShift(shift({ id: ids.shift2, startTime: '18:00', endTime: '02:00' }));
const { startsAt } = shiftBounds(morning);

test('an end at or before the start is the next day', () => {
  const { startsAt: start, endsAt } = shiftBounds(evening);
  expect(endsAt - start).toBe(8 * 3600e3);
});

test('plans published, accepted, unfinished shifts at fenced locations only', () => {
  const plan = buildPlan(ids.org, [
    morning, evening,
    parseShift(shift({ id: ids.colleagueShift, publication: 'draft' })),
    parseShift(shift({ id: ids.colleagueShift, onTimeOff: true })),
    parseShift(shift({ id: ids.colleagueShift, status: 'pending_approval' })),
    parseShift(shift({ id: ids.colleagueShift, date: addDays(localDay(), -3) })),
  ], [fenced], startsAt - 3600e3);
  expect(plan.shifts.map(item => item.shiftId)).toEqual([ids.shift, ids.shift2]);
  expect(plan.regions).toEqual([{
    identifier: regionId(ids.org, ids.location), organizationId: ids.org, locationId: ids.location, locationName: 'Rustaveli',
    latitude: 41.7, longitude: 44.8, radius: 150,
  }]);
});

test('an arrival starts the earliest open shift in its window; a departure ends the latest started one', () => {
  const plan = buildPlan(ids.org, [morning, evening], [fenced], startsAt);
  expect(arrivalShift(plan, ids.location, startsAt - ARRIVAL_WINDOW_MS)?.shiftId).toBe(ids.shift);
  expect(arrivalShift(plan, ids.location, startsAt - ARRIVAL_WINDOW_MS - 1)).toBeNull();
  const started = buildPlan(ids.org, [parseShift(shift({ status: 'active', timesheet: timesheet() })), evening], [fenced], startsAt);
  expect(arrivalShift(started, ids.location, startsAt)).toBeNull();
  expect(departureShift(started, ids.location, startsAt + 3600e3, () => false)?.shiftId).toBe(ids.shift);
  expect(departureShift(plan, ids.location, startsAt + 3600e3, id => id === ids.shift2)?.shiftId).toBe(ids.shift2);
  expect(departureShift(plan, 'elsewhere', startsAt, () => true)).toBeNull();
});

test('pruning drops clocked-out and expired shifts and the regions left without one', () => {
  const plan = buildPlan(ids.org, [morning], [fenced], startsAt);
  expect(prunePlan({ ...plan, shifts: plan.shifts.map(item => ({ ...item, clockedOut: true })) }, startsAt)).toEqual({ shifts: [], regions: [] });
  expect(prunePlan(plan, startsAt + 21 * 3600e3)).toEqual({ shifts: [], regions: [] });
  expect(prunePlan(plan, startsAt)).toEqual(plan);
});
