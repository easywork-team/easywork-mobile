import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Card, Text } from 'react-native-paper';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';
import { PendingRoute, WorkspaceNavigator } from '../../navigation/WorkspaceNavigator';
import { routeForDestination } from '../../utils/notificationRouter';
import { useRuntime, useSelectedTenant } from '../../runtime/RuntimeContext';
import { Workspace, WorkspaceContext } from '../../runtime/WorkspaceContext';
import { signOut as signOutRuntime } from '../../runtime/runtime';
import { registerPushDevice } from '../../runtime/push';
import { CurrentUser, latestApplication, Membership } from '../../api/users';
import { isCancelled } from '../../api/client';
import { useQuery } from '../../api/hooks';
import { EmployerApplicationStatusCard } from '../../components/EmployerApplicationStatusCard';
import { StatusBadge } from '../../components/StatusBadge';
import { AppButton, DecorativeIcon } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice } from '../../components/ApiFeedback';
import { AuthScreenLayout, LoadingState } from '../../ui';
import { colors, radii, spacing } from '../../theme/tokens';

type Props = NativeStackScreenProps<RootStackParamList, 'Workspace'>;

const roleKey = (role: Membership['role']) =>
  role === 'owner' ? 'settings.ownerRole' : role === 'manager' ? 'settings.managerRole' : 'onboarding.employee';

/**
 * Membership to select after loading `/users/me`: the requested one, the current one, the only one, or
 * the only one whose organization is not suspended (suspended organizations refuse every request).
 */
export function pickMembership(user: CurrentUser, requested: string | undefined, current: string | undefined): Membership | null {
  const byOrg = (id?: string) => (id ? user.memberships.find(m => m.organizationId === id) : undefined);
  const live = user.memberships.filter(m => m.organizationStatus === 'active');
  return byOrg(requested) ?? byOrg(current) ?? (user.memberships.length === 1 ? user.memberships[0] : null)
    ?? (live.length === 1 ? live[0] : null);
}

/**
 * The signed-in shell: loads the user and memberships, lets the user choose
 * an organization when there is more than one, and renders the role's screens
 * for the selected one (remounted on every switch so no state crosses tenants).
 */
export function WorkspaceScreen({ navigation, route }: Props) {
  const { t } = useTranslation();
  const runtime = useRuntime();
  const tenant = useSelectedTenant();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const pushRegistered = useRef(false);
  const [pendingRoute, setPendingRoute] = useState<PendingRoute | null>(null);
  const requestedOrganization = route.params?.organizationId;
  const requestedOpen = route.params?.open;

  const applyUser = useCallback((next: CurrentUser, requested?: string) => {
    setUser(next);
    const current = runtime.tenant.current();
    const chosen = pickMembership(next, requested, current?.organizationId);
    // Re-select when the membership changed (e.g. onboarding → active) or none is selected.
    if (!chosen) { if (current) runtime.tenant.select(null); return; }
    if (!current || current.organizationId !== chosen.organizationId || current.status !== chosen.status ||
        current.organizationStatus !== chosen.organizationStatus || current.payoutTermsAcceptedAt !== chosen.payoutTermsAcceptedAt ||
        current.role !== chosen.role || current.locationIds.join() !== chosen.locationIds.join()) runtime.tenant.select(chosen);
  }, [runtime]);

  useEffect(() => {
    if (!runtime.session.hasSession()) {
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      return undefined;
    }
    const controller = new AbortController();
    setError(null);
    runtime.users.me(controller.signal).then(next => applyUser(next, requestedOrganization)).catch(failure => {
      if (!isCancelled(failure)) setError(failure);
    });
    return () => controller.abort();
  }, [runtime, navigation, applyUser, requestedOrganization, attempt]);

  // A tapped notification opens its screen once its organization is selected (and only screens of that role).
  useEffect(() => {
    if (!requestedOpen || !tenant || tenant.organizationId !== requestedOrganization) return;
    navigation.setParams({ open: undefined });
    const target = routeForDestination(tenant.role, requestedOpen.destination);
    if (target) setPendingRoute({ route: target, nonce: requestedOpen.nonce });
  }, [navigation, requestedOpen, requestedOrganization, tenant]);

  const routeOpened = useCallback(() => setPendingRoute(null), []);

  // Without a membership, show where an employer application stands (an approval creates the owner membership).
  const withoutMembership = user !== null && user.memberships.length === 0;
  const applications = useQuery(async signal => (withoutMembership ? runtime.employerApplications.mine(signal) : []),
    [runtime, withoutMembership, attempt]);
  const application = latestApplication(applications.data ?? []);

  useEffect(() => {
    if (!tenant || pushRegistered.current) return;
    pushRegistered.current = true;
    registerPushDevice(runtime.users).catch(() => undefined);
  }, [runtime, tenant]);

  const reloadUser = useCallback(async () => {
    try {
      const next = await runtime.users.me();
      applyUser(next);
      return next;
    } catch (failure) {
      if (!isCancelled(failure)) setError(failure);
      return undefined;
    }
  }, [runtime, applyUser]);

  const performSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const result = await signOutRuntime(runtime);
      navigation.reset({ index: 0, routes: [{ name: 'Login', params: {
        ...(result.serverConfirmed ? {} : { logoutWarning: true }), ...(result.invitationCleared ? {} : { invitationWarning: true }),
      } }] });
    } catch {
      setSigningOut(false);
      Alert.alert(t('nativeAuth.logout'), t('nativeAuth.requestError'));
    }
  }, [navigation, runtime, signingOut, t]);

  const confirmSignOut = useCallback(() => Alert.alert(t('accountPreferences.logoutTitle'), t('accountPreferences.logoutMessage'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('nativeAuth.logout'), style: 'destructive', onPress: () => { performSignOut(); } },
  ]), [performSignOut, t]);

  const workspace = useMemo<Workspace | null>(() => user && tenant ? {
    user, tenant, api: runtime.tenant, reloadUser,
    switchOrganization: () => runtime.tenant.select(null),
    signOut: confirmSignOut,
  } : null, [user, tenant, runtime, reloadUser, confirmSignOut]);

  if (workspace && tenant && tenant.organizationStatus === 'suspended') {
    return (
      <AuthScreenLayout contentStyle={styles.center}>
        <Card style={styles.choice}>
          <Card.Content style={styles.noMembership} accessibilityRole="alert">
            <DecorativeIcon name="domain-off" size={32} color={colors.destructive} />
            <Text variant="titleMedium" style={styles.sectionTitle}>{t('workspace.suspendedTitle')}</Text>
            <Text variant="bodyMedium" style={styles.muted}>{t('workspace.suspendedBody', { organization: tenant.organizationName })}</Text>
            {user!.memberships.length > 1 && (
              <AppButton variant="secondary" icon="domain" onPress={() => runtime.tenant.select(null)}>
                {t('tenantRecords.chooseOrganization')}
              </AppButton>
            )}
            <AppButton variant="text" onPress={() => setAttempt(value => value + 1)}>{t('workspace.refresh')}</AppButton>
          </Card.Content>
        </Card>
        <AppButton variant="destructive" onPress={confirmSignOut} loading={signingOut} disabled={signingOut} icon="logout">
          {t('nativeAuth.logout')}
        </AppButton>
      </AuthScreenLayout>
    );
  }

  if (workspace && tenant) {
    return (
      <WorkspaceContext.Provider value={workspace}>
        <WorkspaceNavigator key={`${tenant.organizationId}:${tenant.membershipId}:${tenant.role}`} role={tenant.role}
          pendingRoute={pendingRoute} onRouteOpened={routeOpened} />
      </WorkspaceContext.Provider>
    );
  }

  if (!user) {
    return (
      <AuthScreenLayout contentStyle={styles.center}>
        {error ? <>
          <ApiErrorNotice error={error} onRetry={() => setAttempt(value => value + 1)} />
          <AppButton variant="text" onPress={performSignOut} loading={signingOut}>{t('nativeAuth.logout')}</AppButton>
        </> : <LoadingState label={t('auth.loading')} />}
      </AuthScreenLayout>
    );
  }

  const pendingInvitation = runtime.pendingInvitation.current();
  return (
    <AuthScreenLayout contentStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{user.initials || user.displayName.charAt(0)}</Text></View>
        <Text variant="headlineSmall" style={styles.name}>{user.displayName}</Text>
        {user.email ? <Text variant="bodyMedium" style={styles.muted}>{user.email}</Text> : null}
      </View>

      {user.memberships.length > 0 ? (
        <ScrollView contentContainerStyle={styles.choices}>
          <Text variant="titleMedium" style={styles.sectionTitle}>{t('tenantRecords.chooseOrganization')}</Text>
          {user.memberships.map(membership => (
            <Card key={membership.organizationId} style={styles.choice} mode="outlined" onPress={() => runtime.tenant.select(membership)}
              accessibilityRole="button" accessibilityLabel={[membership.organizationName, t(roleKey(membership.role)),
                membership.organizationStatus === 'suspended' ? t('workspace.suspendedBadge') : ''].filter(Boolean).join(', ')}>
              <Card.Content style={styles.choiceContent}>
                <DecorativeIcon name="domain" size={24} color={colors.primary} />
                <View style={styles.flex}>
                  <Text variant="titleMedium">{membership.organizationName}</Text>
                  <Text variant="bodySmall" style={styles.muted}>
                    {t(roleKey(membership.role))}{membership.locations.length ? ` · ${membership.locations.map(l => l.name).join(', ')}` : ''}
                  </Text>
                  {membership.organizationStatus === 'suspended' && <StatusBadge label={t('workspace.suspendedBadge')} variant="error" />}
                </View>
              </Card.Content>
            </Card>
          ))}
        </ScrollView>
      ) : (
        <Card style={styles.choice}>
          <Card.Content style={styles.noMembership}>
            <Text variant="titleMedium">{t('tenantRecords.noMembership')}</Text>
            <Text variant="bodyMedium" style={styles.muted}>{t('workspace.noMembershipBody')}</Text>
            {application && <EmployerApplicationStatusCard application={application} />}
            {applications.error ? <ApiErrorNotice error={applications.error} onRetry={() => applications.reload()} /> : null}
            {pendingInvitation && (
              <AppButton onPress={() => navigation.navigate('Invitation', { token: pendingInvitation })} icon="email-open">
                {t('workspace.openInvitation')}
              </AppButton>
            )}
            {!user.profileComplete && (
              <AppButton variant="secondary" onPress={() => navigation.navigate('EmployeeOnboarding')} icon="account-edit">
                {t('workspace.completeProfile')}
              </AppButton>
            )}
            {application?.status !== 'submitted' && (
              <AppButton variant="secondary" onPress={() => navigation.navigate('EmployerApplication')} icon="domain-plus">
                {application?.status === 'rejected' ? t('workspace.applyAgain') : t('workspace.applyAsEmployer')}
              </AppButton>
            )}
            <AppButton variant="text" onPress={() => setAttempt(value => value + 1)}>{t('workspace.refresh')}</AppButton>
          </Card.Content>
        </Card>
      )}
      <ApiErrorNotice error={error} onRetry={() => setAttempt(value => value + 1)} />
      <AppButton variant="destructive" onPress={confirmSignOut} loading={signingOut} disabled={signingOut} icon="logout">
        {t('nativeAuth.logout')}
      </AppButton>
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  center: { flexGrow: 1, justifyContent: 'center', gap: spacing.md },
  content: { gap: spacing.md },
  flex: { flex: 1 },
  header: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.md },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  avatarText: { color: colors.onPrimary, fontWeight: '700', fontSize: 28 },
  name: { fontWeight: '700', color: colors.textPrimary, textAlign: 'center' },
  muted: { color: colors.textSecondary },
  sectionTitle: { fontWeight: '700', marginBottom: spacing.sm },
  choices: { gap: spacing.sm },
  choice: { backgroundColor: colors.surface, borderRadius: radii.md },
  choiceContent: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  noMembership: { gap: spacing.md },
});
