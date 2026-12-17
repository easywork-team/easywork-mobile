import type { NotificationDestination } from '../api/notifications';
import type { Role } from '../api/users';
import type { WorkspaceStackParamList } from '../navigation/types';

/** A screen of the workspace stack and its parameters. */
export type NotificationRoute = {
  [K in keyof WorkspaceStackParamList]: { name: K; params: WorkspaceStackParamList[K] }
}[keyof WorkspaceStackParamList];

const withId = (destination: NotificationDestination): string | null =>
  typeof destination.id === 'string' && destination.id.trim() ? destination.id : null;

/**
 * Maps a server notification destination (`{ kind, id }`) to a screen the
 * current role may open. Returns `null` for informational notifications and
 * for kinds this role cannot open; the caller then only marks it read.
 */
export function routeForDestination(role: Role, destination: NotificationDestination | null): NotificationRoute | null {
  if (!destination) return null;
  const id = withId(destination);
  if (role === 'employee') {
    switch (destination.kind) {
      case 'shift':
      case 'timesheet':
        return id ? { name: 'ShiftDetail', params: { shiftId: id } } : null;
      case 'clock_out':
        // Local departure prompt (geofence): confirm the hours of that shift.
        return id ? { name: 'ClockOutConfirmation', params: { shiftId: id } } : null;
      case 'schedule':
        return { name: 'EmployeeTabs', params: { screen: 'MySchedule' } };
      case 'time_off_request':
        return { name: 'TimeOffHistory', params: undefined };
      case 'swap_request':
        return id ? { name: 'SwapRequestReview', params: { swapId: id } } : null;
      case 'briefing':
        return id ? { name: 'BriefingDetail', params: { briefingId: id } } : { name: 'EmployeeTabs', params: { screen: 'BriefingsTab' } };
      case 'complaint':
      case 'complaints':
        return { name: 'Complaints', params: undefined };
      case 'earnings':
        // The id is a date (`payroll.paid` sends the period's start date): open that period.
        return id && /^\d{4}-\d{2}-\d{2}$/.test(id)
          ? { name: 'EmployeeTabs', params: { screen: 'EarningsTab', params: { day: id } } }
          : { name: 'EmployeeTabs', params: { screen: 'EarningsTab' } };
      case 'penalties':
        return { name: 'EmployeePenalties', params: undefined };
      default:
        return null;
    }
  }
  switch (destination.kind) {
    case 'shift':
    case 'timesheet':
      return id ? { name: 'TimesheetDetail', params: { shiftId: id } } : { name: 'ApprovalsQueue', params: undefined };
    case 'swap_request':
      return { name: 'ApprovalsQueue', params: undefined };
    case 'time_off_request':
      return id ? { name: 'TimeOffDetail', params: { requestId: id } } : null;
    case 'briefing':
      return role === 'owner' ? { name: 'BriefingsOverview', params: undefined } : null;
    case 'cash_request':
      return role === 'owner' ? { name: 'OwnerTabs', params: { screen: 'OwnerApprovalsTab' } } : { name: 'CashRequest', params: undefined };
    case 'staff_request':
      return role === 'owner' ? { name: 'OwnerTabs', params: { screen: 'OwnerApprovalsTab' } } : null;
    case 'pay_period':
    case 'advance':
      return role === 'owner' ? { name: 'PayrollSummary', params: undefined } : null;
    case 'organization':
      // `employer_application.approved`: the new organization's owner starts on the home tab.
      return role === 'owner' ? { name: 'OwnerTabs', params: { screen: 'OwnerHome' } } : null;
    default:
      return null;
  }
}
