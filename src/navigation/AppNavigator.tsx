import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from './types';
import { colors } from '../theme/tokens';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { RoleSelectionScreen } from '../screens/onboarding/RoleSelectionScreen';
import { EmployeeOnboardingScreen } from '../screens/onboarding/EmployeeOnboardingScreen';
import { EmployerApplicationScreen } from '../screens/onboarding/EmployerApplicationScreen';
import { EmployerApplicationReviewScreen } from '../screens/onboarding/EmployerApplicationReviewScreen';
import { EmployerApplicationSubmittedScreen } from '../screens/onboarding/EmployerApplicationSubmittedScreen';
import { InvitationScreen } from '../screens/invitations/InvitationScreen';
import { InvitationResultScreen } from '../screens/invitations/InvitationResultScreen';
import { WorkspaceScreen } from '../screens/shared/WorkspaceScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Sign-in, registration and invitation flows, plus the signed-in workspace
 * (which hosts the role tabs of the selected organization).
 */
export function AppNavigator({ initialRouteName = 'Login', restoreFailed = false, sessionExpired = false, invitationWarning = false }: {
  initialRouteName?: 'Login' | 'Workspace'; restoreFailed?: boolean; sessionExpired?: boolean; invitationWarning?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Stack.Navigator initialRouteName={initialRouteName} screenOptions={{
      headerStyle: { backgroundColor: colors.surface }, headerTintColor: colors.primary,
      headerTitleStyle: { fontWeight: '700', color: colors.textPrimary }, headerShadowVisible: false,
    }}>
      <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }}
        initialParams={restoreFailed || sessionExpired || invitationWarning ? { restoreFailed, sessionExpired, invitationWarning } : undefined} />
      <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
      <Stack.Screen name="SignUpRoleSelection" component={RoleSelectionScreen} options={{ title: t('auth.accountType'), headerBackVisible: false }} />
      <Stack.Screen name="EmployeeOnboarding" component={EmployeeOnboardingScreen} options={{ title: t('auth.employeeOnboarding') }} />
      <Stack.Screen name="EmployerApplication" component={EmployerApplicationScreen} options={{ title: t('auth.companyApplication') }} />
      <Stack.Screen name="EmployerApplicationReview" component={EmployerApplicationReviewScreen} options={{ title: t('auth.review') }} />
      <Stack.Screen name="EmployerApplicationSubmitted" component={EmployerApplicationSubmittedScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Invitation" component={InvitationScreen} options={{ title: t('auth.invitation') }} />
      <Stack.Screen name="InvitationResult" component={InvitationResultScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Workspace" component={WorkspaceScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
