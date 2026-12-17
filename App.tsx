import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, StatusBar, StyleSheet, Text, View } from 'react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/navigation/AppNavigator';
import lightTheme from './src/theme';
import { initI18n } from './src/i18n';
import { LoadingState } from './src/ui';
import { colors, spacing } from './src/theme/tokens';
import { RootStackParamList } from './src/navigation/types';
import { createLinkBuffer } from './src/navigation/linkBuffer';
import { parseInvitationUrl } from './src/utils/invitationLinks';
import { AppRuntime } from './src/runtime/runtime';
import { appRuntime } from './src/runtime/appRuntime';
import { RuntimeProvider } from './src/runtime/RuntimeContext';
import { pushOpens, watchPushTokenRefresh } from './src/runtime/push';
import { geofenceAgent } from './src/geofence/agent';

const navigationRef = createNavigationContainerRef<RootStackParamList>();

function InvitationHandoffWarning() {
  const { t } = useTranslation();
  return <Text accessibilityRole="alert" style={styles.invitationWarning}>{t('nativeAuth.invitationHandoffError')}</Text>;
}

const linking = {
  prefixes: ['easywork://', 'https://app.ezywork.ge'],
  config: {
    screens: {
      Login: 'login',
      Register: 'signup',
      Invitation: 'invite/:token',
    },
  },
};

export default function App({ runtime = appRuntime }: { runtime?: AppRuntime | null }) {
  const [i18nReady, setI18nReady] = useState(false);
  const [sessionReady, setSessionReady] = useState(!runtime);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [invitationWarning, setInvitationWarning] = useState(false);
  const [navigationReady, setNavigationReady] = useState(false);
  const linkQueue = useRef<Promise<void>>(Promise.resolve());
  const linkBuffer = useMemo(() => createLinkBuffer(), []);

  /** Saves an invitation token in secure storage before navigation, so sign-in or sign-up cannot lose it. */
  const captureInvitation = useCallback(async (url: string) => {
    const invitation = parseInvitationUrl(url);
    if (!invitation.valid || !invitation.token || !runtime) return;
    try {
      await runtime.pendingInvitation.set(invitation.token);
      setInvitationWarning(false);
    } catch {
      setInvitationWarning(true);
    }
  }, [runtime]);

  const appLinking = useMemo(() => ({
    ...linking,
    getInitialURL: async () => {
      // React Navigation's native linker uses the same bound to avoid hanging on Android.
      const url = await Promise.race([
        Linking.getInitialURL(),
        new Promise<null>(resolve => { setTimeout(() => resolve(null), 150); }),
      ]);
      if (!url) return null;
      await captureInvitation(url);
      return url;
    },
    subscribe: (listener: (url: string) => void) => {
      let active = true;
      const unsubscribe = linkBuffer.subscribe(url => {
        const operation = linkQueue.current.then(async () => {
          await captureInvitation(url);
          if (active) listener(url);
        });
        linkQueue.current = operation.catch(() => {});
      });
      return () => { active = false; unsubscribe(); };
    },
  }), [captureInvitation, linkBuffer]);

  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => linkBuffer.receive(url));
    return () => subscription.remove();
  }, [linkBuffer]);

  // A definitive refresh failure (expired, revoked or reused token) returns to sign-in.
  useEffect(() => runtime?.session.onSessionLoss(() => {
    if (navigationRef.isReady()) navigationRef.resetRoot({ index: 0, routes: [{ name: 'Login', params: { sessionExpired: true } }] });
  }), [runtime]);

  useEffect(() => {
    initI18n().finally(() => setI18nReady(true));
  }, []);

  // A tapped notification opens its organization and screen once navigation and the session are ready.
  useEffect(() => {
    if (!navigationReady || !runtime) return undefined;
    let nonce = 0;
    return pushOpens.subscribe(open => {
      if (!runtime.session.hasSession() || !navigationRef.isReady()) return;
      navigationRef.navigate('Workspace', { organizationId: open.organizationId, open: { destination: open.destination, nonce: ++nonce } });
    });
  }, [navigationReady, runtime]);

  // Firebase may rotate the token at any time; the server must always know the current one.
  useEffect(() => (runtime ? watchPushTokenRefresh(runtime.users, () => runtime.session.hasSession()) : undefined), [runtime]);

  // Coming back to the app sends geofence events that waited (offline, locked phone, no background run on iOS).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') geofenceAgent()?.flush().catch(() => undefined);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let active = true;
    if (!runtime) return undefined;
    Promise.allSettled([runtime.session.restore(), runtime.pendingInvitation.restore()]).then(([session, invitation]) => {
      if (!active) return;
      if (session.status === 'rejected' || session.value === 'offline') setRestoreFailed(true);
      if (session.status === 'fulfilled' && session.value === 'expired') setSessionExpired(true);
      if (invitation.status === 'rejected') setInvitationWarning(true);
    }).finally(() => { if (active) setSessionReady(true); });
    return () => { active = false; };
  }, [runtime]);

  if (!i18nReady || !sessionReady) {
    return (
      <SafeAreaProvider>
        <PaperProvider theme={lightTheme}>
          <View style={styles.loadingContainer}>
            <LoadingState label="Loading EasyWork" style={styles.loadingState} labelStyle={styles.loadingLabel} />
          </View>
        </PaperProvider>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <PaperProvider theme={lightTheme}>
        <RuntimeProvider runtime={runtime}>
          <NavigationContainer ref={navigationRef} linking={appLinking} onReady={() => setNavigationReady(true)}>
            <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
            {invitationWarning && <InvitationHandoffWarning />}
            <AppNavigator initialRouteName={runtime?.session.hasSession() ? 'Workspace' : 'Login'}
              restoreFailed={restoreFailed} sessionExpired={sessionExpired} invitationWarning={invitationWarning} />
          </NavigationContainer>
        </RuntimeProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  invitationWarning: { color: colors.destructive, backgroundColor: colors.surfaceError, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  loadingState: { gap: spacing.sm },
  loadingLabel: { color: colors.textSecondary },
});
