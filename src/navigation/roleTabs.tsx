import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { createRoleTabBarIcon, createRoleTabScreenOptions, RoleTabRoute } from '../ui';
import { EmployeeTabParamList, ManagerTabParamList, OwnerTabParamList } from './types';
import { EmployeeHomeScreen } from '../screens/employee/EmployeeHomeScreen';
import { MyScheduleScreen } from '../screens/employee/MyScheduleScreen';
import { EarningsScreen } from '../screens/employee/EarningsScreen';
import { BriefingsScreen } from '../screens/employee/BriefingsScreen';
import { ProfileScreen } from '../screens/employee/ProfileScreen';
import { ManagerHomeScreen } from '../screens/manager/ManagerHomeScreen';
import { ApprovalsScreen } from '../screens/manager/ApprovalsScreen';
import { ManagerEmployeesScreen } from '../screens/manager/ManagerEmployeesScreen';
import { TimeOffDetailScreen } from '../screens/manager/TimeOffDetailScreen';
import { OwnerHomeScreen } from '../screens/owner/OwnerHomeScreen';
import { OwnerApprovalsScreen } from '../screens/owner/OwnerApprovalsScreen';
import { PayrollScreen } from '../screens/owner/PayrollScreen';
import { BriefingsOwnerScreen } from '../screens/owner/BriefingsOwnerScreen';


const EmpTab = createBottomTabNavigator<EmployeeTabParamList>();
const MgrTab = createBottomTabNavigator<ManagerTabParamList>();
const OwnTab = createBottomTabNavigator<OwnerTabParamList>();

type EmployeeTabRoute = RoleTabRoute & { name: keyof EmployeeTabParamList };
type ManagerTabRoute = RoleTabRoute & { name: keyof ManagerTabParamList };
type OwnerTabRoute = RoleTabRoute & { name: keyof OwnerTabParamList };

export const employeeTabRoutes: EmployeeTabRoute[] = [
  { name: 'EmployeeHome', component: EmployeeHomeScreen, icon: 'home', labelKey: 'navigation.home' },
  { name: 'MySchedule', component: MyScheduleScreen, icon: 'calendar-month', labelKey: 'navigation.schedule' },
  { name: 'EarningsTab', component: EarningsScreen, icon: 'cash', labelKey: 'navigation.earnings' },
  { name: 'BriefingsTab', component: BriefingsScreen, icon: 'clipboard-list', labelKey: 'navigation.briefings' },
  { name: 'ProfileTab', component: ProfileScreen, icon: 'account', labelKey: 'navigation.profile' },
];

export const managerTabRoutes: ManagerTabRoute[] = [
  { name: 'ManagerHome', component: ManagerHomeScreen, icon: 'home', labelKey: 'navigation.home' },
  { name: 'ApprovalsTab', component: ApprovalsScreen, icon: 'check-circle', labelKey: 'navigation.approvals' },
  { name: 'EmployeesTab', component: ManagerEmployeesScreen, icon: 'account-group', labelKey: 'navigation.employees' },
  { name: 'ScheduleTab', component: TimeOffDetailScreen, icon: 'beach', labelKey: 'navigation.timeOff' },
  { name: 'ProfileTab', component: ProfileScreen, icon: 'account-tie', labelKey: 'navigation.profile' },
];

export const ownerTabRoutes: OwnerTabRoute[] = [
  { name: 'OwnerHome', component: OwnerHomeScreen, icon: 'home', labelKey: 'navigation.home' },
  { name: 'OwnerApprovalsTab', component: OwnerApprovalsScreen, icon: 'check-circle', labelKey: 'navigation.approvals' },
  { name: 'OwnerEmployeesTab', component: ManagerEmployeesScreen, icon: 'account-group', labelKey: 'navigation.employees' },
  { name: 'PayrollTab', component: PayrollScreen, icon: 'credit-card', labelKey: 'navigation.payroll' },
  { name: 'BriefingsOwnerTab', component: BriefingsOwnerScreen, icon: 'clipboard-list', labelKey: 'navigation.briefings' },
  { name: 'ProfileTab', component: ProfileScreen, icon: 'domain', labelKey: 'navigation.profile' },
];

export function EmployeeTabs() {
  const { t } = useTranslation();
  return (
    <EmpTab.Navigator screenOptions={createRoleTabScreenOptions({ includeShadow: true })}>
      {employeeTabRoutes.map(route => (
        <EmpTab.Screen key={route.name} name={route.name} component={route.component}
          options={{ tabBarIcon: createRoleTabBarIcon(route, t) }} />
      ))}
    </EmpTab.Navigator>
  );
}

export function ManagerTabs() {
  const { t } = useTranslation();
  return (
    <MgrTab.Navigator screenOptions={createRoleTabScreenOptions()}>
      {managerTabRoutes.map(route => (
        <MgrTab.Screen key={route.name} name={route.name} component={route.component}
          options={{ tabBarIcon: createRoleTabBarIcon(route, t) }} />
      ))}
    </MgrTab.Navigator>
  );
}

export function OwnerTabs() {
  const { t } = useTranslation();
  return (
    <OwnTab.Navigator screenOptions={createRoleTabScreenOptions()}>
      {ownerTabRoutes.map(route => (
        <OwnTab.Screen key={route.name} name={route.name} component={route.component}
          options={{ tabBarIcon: createRoleTabBarIcon(route, t) }} />
      ))}
    </OwnTab.Navigator>
  );
}
