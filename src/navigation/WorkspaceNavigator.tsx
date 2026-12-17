import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { CommonActions, NavigationHelpers, ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { WorkspaceStackParamList } from './types';
import { EmployeeTabs, ManagerTabs, OwnerTabs } from './roleTabs';
import { Role } from '../api/users';
import type { NotificationRoute } from '../utils/notificationRouter';
import { colors } from '../theme/tokens';
import { ShiftDetailScreen } from '../screens/employee/ShiftDetailScreen';
import { ClockOutConfirmationScreen } from '../screens/employee/ClockOutConfirmationScreen';
import { SelfCorrectionScreen } from '../screens/employee/SelfCorrectionScreen';
import { EditRequestScreen } from '../screens/employee/EditRequestScreen';
import { SwapRequestScreen } from '../screens/employee/SwapRequestScreen';
import { SwapRequestReviewScreen } from '../screens/employee/SwapRequestReviewScreen';
import { TimeOffScreen, TimeOffHistoryScreen } from '../screens/employee/TimeOffScreen';
import { ComplaintsScreen } from '../screens/employee/ComplaintsScreen';
import { RequestsScreen } from '../screens/employee/RequestsScreen';
import { ConfirmShiftAvailabilityScreen } from '../screens/employee/ConfirmShiftAvailabilityScreen';
import { EmployeePenaltiesScreen } from '../screens/employee/EmployeePenaltiesScreen';
import { BriefingDetailScreen } from '../screens/employee/BriefingsScreen';
import { NotificationCenterScreen } from '../screens/shared/NotificationCenterScreen';
import { AccountSettingsScreen } from '../screens/shared/AccountSettingsScreen';
import { ApprovalsScreen } from '../screens/manager/ApprovalsScreen';
import { TimesheetDetailScreen } from '../screens/manager/TimesheetDetailScreen';
import { LateArrivalsScreen } from '../screens/manager/LateArrivalsScreen';
import { TimeOffDetailScreen } from '../screens/manager/TimeOffDetailScreen';
import { ManagerEmployeesScreen } from '../screens/manager/ManagerEmployeesScreen';
import { EmployeeDetailManagerScreen } from '../screens/manager/EmployeeDetailManagerScreen';
import { CashRequestScreen } from '../screens/manager/CashRequestScreen';
import { PayrollScreen } from '../screens/owner/PayrollScreen';
import { LocationDetailScreen } from '../screens/owner/LocationDetailScreen';
import { BriefingsOwnerScreen } from '../screens/owner/BriefingsOwnerScreen';
import { ManagerAssignmentScreen } from '../screens/owner/ManagerAssignmentScreen';
import { EmployeePayrollDetailScreen } from '../screens/owner/EmployeePayrollDetailScreen';

const Stack = createNativeStackNavigator<WorkspaceStackParamList>();

/** A screen to open once, e.g. from a tapped notification; `nonce` tells two taps on the same screen apart. */
export type PendingRoute = { route: NotificationRoute; nonce: number };

const PendingRouteContext = createContext<{ pending: PendingRoute | null; onOpened: () => void }>({
  pending: null, onOpened: () => undefined,
});

/** Runs inside the stack, so it can navigate it once the pending screen is known. */
function PendingRouteOpener({ navigation, children }: { navigation: NavigationHelpers<ParamListBase>; children: React.ReactNode }) {
  const { pending, onOpened } = useContext(PendingRouteContext);
  useEffect(() => {
    if (!pending) return;
    navigation.dispatch(CommonActions.navigate({ name: pending.route.name, params: pending.route.params }));
    onOpened();
  }, [navigation, pending, onOpened]);
  return <>{children}</>;
}

const workspaceLayout = ({ navigation, children }: { navigation: NavigationHelpers<ParamListBase>; children: React.ReactNode }) => (
  <PendingRouteOpener navigation={navigation}>{children}</PendingRouteOpener>
);

const ignoreOpened = () => undefined;

/**
 * Screens of the selected organization. Only the role's own screens are
 * registered, so a deep link or stale route cannot open another role's view.
 * The parent remounts this navigator when the organization changes.
 */
export function WorkspaceNavigator({ role, pendingRoute = null, onRouteOpened = ignoreOpened }: {
  role: Role; pendingRoute?: PendingRoute | null; onRouteOpened?: () => void;
}) {
  const { t } = useTranslation();
  const tabs = role === 'employee' ? 'EmployeeTabs' : role === 'manager' ? 'ManagerTabs' : 'OwnerTabs';
  const pending = useMemo(() => ({ pending: pendingRoute, onOpened: onRouteOpened }), [pendingRoute, onRouteOpened]);
  return (
    <PendingRouteContext.Provider value={pending}>
      <Stack.Navigator initialRouteName={tabs} layout={workspaceLayout} screenOptions={{
        headerStyle: { backgroundColor: colors.surface }, headerTintColor: colors.primary,
        headerTitleStyle: { fontWeight: '700', color: colors.textPrimary }, headerShadowVisible: false,
      }}>
        {role === 'employee' && <>
          <Stack.Screen name="EmployeeTabs" component={EmployeeTabs} options={{ headerShown: false }} />
          <Stack.Screen name="ShiftDetail" component={ShiftDetailScreen} options={{ title: t('navigation.shiftDetail') }} />
          <Stack.Screen name="ClockOutConfirmation" component={ClockOutConfirmationScreen} options={{ title: t('navigation.clockOutConfirmation') }} />
          <Stack.Screen name="SelfCorrection" component={SelfCorrectionScreen} options={{ title: t('navigation.selfCorrection') }} />
          <Stack.Screen name="EditRequest" component={EditRequestScreen} options={{ title: t('navigation.editRequest') }} />
          <Stack.Screen name="SwapRequest" component={SwapRequestScreen} options={{ title: t('navigation.swapRequest') }} />
          <Stack.Screen name="SwapRequestReview" component={SwapRequestReviewScreen} options={{ title: t('navigation.swapRequest') }} />
          <Stack.Screen name="TimeOffRequest" component={TimeOffScreen} options={{ title: t('navigation.timeOffRequest') }} />
          <Stack.Screen name="TimeOffHistory" component={TimeOffHistoryScreen} options={{ title: t('navigation.timeOffHistory') }} />
          <Stack.Screen name="Complaints" component={ComplaintsScreen} options={{ title: t('navigation.complaints') }} />
          <Stack.Screen name="Requests" component={RequestsScreen} options={{ title: t('navigation.requests') }} />
          <Stack.Screen name="ConfirmShiftAvailability" component={ConfirmShiftAvailabilityScreen} options={{ title: t('navigation.confirmShiftAvailability') }} />
          <Stack.Screen name="BriefingDetail" component={BriefingDetailScreen} options={{ title: t('navigation.briefings') }} />
          <Stack.Screen name="EmployeePenalties" component={EmployeePenaltiesScreen} options={{ title: t('navigation.employeePenalties') }} />
        </>}
        {role === 'manager' && <Stack.Screen name="ManagerTabs" component={ManagerTabs} options={{ headerShown: false }} />}
        {role === 'owner' && <Stack.Screen name="OwnerTabs" component={OwnerTabs} options={{ headerShown: false }} />}
        {role !== 'employee' && <>
          <Stack.Screen name="ApprovalsQueue" component={ApprovalsScreen} options={{ title: t('navigation.approvals') }} />
          <Stack.Screen name="TimesheetDetail" component={TimesheetDetailScreen} options={{ title: t('navigation.timesheetDetail') }} />
          <Stack.Screen name="LateArrivals" component={LateArrivalsScreen} options={{ title: t('navigation.lateArrivals') }} />
          <Stack.Screen name="TimeOffDetail" component={TimeOffDetailScreen} options={{ title: t('navigation.timeOffRequest') }} />
          <Stack.Screen name="ManagerEmployees" component={ManagerEmployeesScreen} options={{ title: t('navigation.employees') }} />
          <Stack.Screen name="EmployeeDetailManager" component={EmployeeDetailManagerScreen} options={{ title: t('navigation.employee') }} />
          <Stack.Screen name="CashRequest" component={CashRequestScreen} options={{ title: t('navigation.cashRequest') }} />
        </>}
        {role === 'owner' && <>
          <Stack.Screen name="PayrollSummary" component={PayrollScreen} options={{ title: t('navigation.payrollSummary') }} />
          <Stack.Screen name="LocationDetail" component={LocationDetailScreen} options={{ title: t('navigation.locationDetail') }} />
          <Stack.Screen name="BriefingsOverview" component={BriefingsOwnerScreen} options={{ title: t('navigation.briefings') }} />
          <Stack.Screen name="ManagerAssignment" component={ManagerAssignmentScreen} options={{ title: t('navigation.managerAssignment') }} />
          <Stack.Screen name="EmployeePayrollDetail" component={EmployeePayrollDetailScreen} options={{ title: t('navigation.employeePayrollDetail') }} />
        </>}
        <Stack.Screen name="NotificationCenter" component={NotificationCenterScreen} options={{ title: t('navigation.notifications') }} />
        <Stack.Screen name="AccountSettings" component={AccountSettingsScreen} options={{ title: t('settings.settings') }} />
      </Stack.Navigator>
    </PendingRouteContext.Provider>
  );
}
