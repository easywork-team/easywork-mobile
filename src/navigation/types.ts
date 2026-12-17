import { NavigatorScreenParams } from '@react-navigation/native';
import { EmployerApplicationDraft } from '../auth/authTypes';
import type { NotificationDestination } from '../api/notifications';

/** Signed-out flows, registration, invitation links and the signed-in workspace. */
export type RootStackParamList = {
  Login: { logoutWarning?: boolean; restoreFailed?: boolean; invitationWarning?: boolean; sessionExpired?: boolean } | undefined;
  Register: undefined;
  SignUpRoleSelection: undefined;
  EmployeeOnboarding: undefined;
  EmployerApplication: undefined;
  EmployerApplicationReview: { application: EmployerApplicationDraft };
  EmployerApplicationSubmitted: { applicationId: string };
  Invitation: { token?: string } | undefined;
  InvitationResult: { status: 'accepted' | 'declined'; orgName: string; organizationId?: string };
  /** `open`: a tapped notification's destination, opened once `organizationId` is selected. */
  Workspace: { organizationId?: string; open?: { destination: NotificationDestination | null; nonce: number } } | undefined;
};

/** Screens inside the selected organization: role tabs plus detail screens. */
export type WorkspaceStackParamList = {
  EmployeeTabs: NavigatorScreenParams<EmployeeTabParamList> | undefined;
  ManagerTabs: NavigatorScreenParams<ManagerTabParamList> | undefined;
  OwnerTabs: NavigatorScreenParams<OwnerTabParamList> | undefined;
  // Employee screens
  ShiftDetail: { shiftId: string };
  ClockOutConfirmation: { shiftId: string };
  SelfCorrection: { shiftId: string };
  EditRequest: { shiftId: string };
  SwapRequest: { shiftId: string };
  SwapRequestReview: { swapId: string };
  TimeOffRequest: undefined;
  TimeOffHistory: { mode?: 'history' } | undefined;
  BriefingDetail: { briefingId: string };
  NotificationCenter: undefined;
  Complaints: undefined;
  Requests: undefined;
  ConfirmShiftAvailability: { weekStart?: string } | undefined;
  EmployeePenalties: undefined;
  AccountSettings: undefined;
  // Manager screens (staff management)
  ManagerEmployees: undefined;
  EmployeeDetailManager: { employeeId: string };
  CashRequest: undefined;
  LateArrivals: undefined;
  ApprovalsQueue: undefined;
  TimesheetDetail: { shiftId: string };
  TimeOffDetail: { requestId: string };
  // Owner screens
  LocationDetail: { locationId: string };
  PayrollSummary: undefined;
  EmployeePayrollDetail: { employeeId: string; periodId?: string };
  BriefingsOverview: undefined;
  ManagerAssignment: undefined;
};

export type EmployeeTabParamList = {
  EmployeeHome: undefined;
  MySchedule: undefined;
  /** `day`: open the pay period containing this date (from an `earnings` notification). */
  EarningsTab: { day?: string } | undefined;
  BriefingsTab: undefined;
  ProfileTab: undefined;
};

export type ManagerTabParamList = {
  ManagerHome: undefined;
  ApprovalsTab: undefined;
  EmployeesTab: undefined;
  ScheduleTab: undefined;
  ProfileTab: undefined;
};

export type OwnerTabParamList = {
  OwnerHome: undefined;
  OwnerApprovalsTab: undefined;
  OwnerEmployeesTab: undefined;
  PayrollTab: undefined;
  BriefingsOwnerTab: undefined;
  ProfileTab: undefined;
};
